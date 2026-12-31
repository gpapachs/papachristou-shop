import { useEffect, useState } from "react";
import { Card, Switch, toast } from "./ui";
import PosDocs from "./PosDocs";
import FloorPlan from "./FloorPlan";
import PosFeatures from "./PosFeatures";

// Back office POS: εκτυπωτές & δρομολόγηση ανά κατηγορία ή/και κωδικό είδους, έλεγχος ανοιχτών δελτίων.
async function api(body) {
  const r = await fetch("/api/admin/pos" + (body && body.get ? body.get : ""), body && !body.get ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Σφάλμα");
  return j;
}

// Ανά κανάλι: πού βγαίνουν ΔΕΠΑ/αποδείξεις και τι χαρτιά κουζίνας τυπώνονται
function ChannelCard({ d, load }) {
  const prs = d.printers || [];
  const P = d.pos || {};
  const [fb, setFb] = useState(() => ({ ...(P.fiscal_by || {}) }));
  const [kb, setKb] = useState(() => JSON.parse(JSON.stringify(P.kitchen_by || {})));
  const [busy, setBusy] = useState(false);
  const sig = JSON.stringify([P.fiscal_by || {}, P.kitchen_by || {}]);
  useEffect(() => { setFb({ ...(P.fiscal_by || {}) }); setKb(JSON.parse(JSON.stringify(P.kitchen_by || {}))); }, [sig]);
  const CH = [["table", "🍽 Τραπέζια"], ["counter", "🛍 Πακέτο / πάγκος"], ["phone", "🛵 Τηλεφωνικές / Delivery"]];
  const def = prs.find((p) => p.is_default) || prs[0];
  const sel = { padding: "7px 8px", borderRadius: 8, border: "1px solid #d1d5db", width: "100%" };
  async function save() {
    setBusy(true);
    try { await api({ action: "save_pos", pos: { fiscal_by: fb, kitchen_by: kb } }); toast("Αποθηκεύτηκε"); load(); } catch (e) { toast(e.message, "bad"); }
    setBusy(false);
  }
  return (
    <Card title="Ανά κανάλι: ΔΕΠΑ / αποδείξεις & χαρτιά κουζίνας" sub="Κάθε συσκευή (ταμείο ή κινητό) μπορεί να έχει και δικό της εκτυπωτή για ΔΕΠΑ/αποδείξεις — ορίζεται από τη συσκευή (🖨 στο κινητό, 🎨 στο ταμείο) και υπερισχύει του καναλιού."
      right={<button className="adm-btn sm" disabled={busy} onClick={save}>{busy ? "…" : "Αποθήκευση"}</button>}>
      <div style={{ display: "grid", gap: 10 }}>
        {CH.map(([k, l]) => {
          const km = kb[k] || {};
          return (
            <div key={k} style={{ border: "1px solid #e5e7eb", borderRadius: 10, padding: 10, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10, alignItems: "end" }}>
              <b style={{ gridColumn: "1/-1" }}>{l}</b>
              <label style={{ display: "grid", gap: 4, fontSize: 13 }}>ΔΕΠΑ / αποδείξεις / λογαριασμός
                <select style={sel} value={fb[k] || ""} onChange={(e) => setFb({ ...fb, [k]: e.target.value ? Number(e.target.value) : undefined })}>
                  <option value="">Προεπιλογή ({def ? def.name : "—"})</option>
                  {prs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Χαρτιά κουζίνας
                <select style={sel} value={km.mode || "posts"} onChange={(e) => setKb({ ...kb, [k]: { ...km, mode: e.target.value } })}>
                  <option value="posts">Ανά πόστο (όπως η δρομολόγηση)</option>
                  <option value="summary">Μόνο ένα συγκεντρωτικό</option>
                  <option value="none">Κανένα</option>
                </select>
              </label>
              {km.mode === "summary" && (
                <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Συγκεντρωτικό σε
                  <select style={sel} value={km.printer || ""} onChange={(e) => setKb({ ...kb, [k]: { ...km, printer: e.target.value ? Number(e.target.value) : undefined } })}>
                    <option value="">Συγκεντρωτικός εκτυπωτής / προεπιλογή</option>
                    {prs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
              )}
              {km.mode === "summary" && (
                <div style={{ gridColumn: "1/-1", fontSize: 13 }}>
                  <div style={{ marginBottom: 4 }}>Εκτός από το συγκεντρωτικό, τύπωσε και στα πόστα:</div>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                    {prs.filter((p) => !(p.categories || []).includes("__all__")).map((p) => {
                      const on = (km.posts || []).map(Number).includes(p.id);
                      return (
                        <label key={p.id} style={{ display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
                          <input type="checkbox" checked={on} onChange={() => setKb({ ...kb, [k]: { ...km, posts: on ? (km.posts || []).map(Number).filter((x) => x !== p.id) : [...(km.posts || []).map(Number), p.id] } })} />
                          {p.name}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

// Ποιο είδος τυπώνεται πού: εκτυπωτής ανά κατηγορία, με εξαίρεση ανά είδος
function RoutingCard({ d, load }) {
  const prs = d.printers.filter((p) => !(p.categories || []).includes("__all__"));
  const init = () => {
    const cat = {}, item = {};
    for (const p of prs) { (p.categories || []).forEach((c) => { if (!cat[c]) cat[c] = p.id; }); (p.items || []).forEach((i) => { if (!item[i]) item[i] = p.id; }); }
    return { cat, item };
  };
  const [m, setM] = useState(init);
  const [paper, setPaper] = useState(() => ({ ...(d.pos.paper_of || {}) }));
  const [paperI, setPaperI] = useState(() => ({ ...(d.pos.paper_item || {}) }));
  const [open, setOpen] = useState({});
  const [busy, setBusy] = useState(false);
  const sig = JSON.stringify([d.printers, d.pos.paper_of || {}, d.pos.paper_item || {}]);   // μόνο όταν αλλάξουν πραγματικά (όχι στην αυτόματη ανανέωση της ουράς)
  useEffect(() => { setM(init()); setPaper({ ...(d.pos.paper_of || {}) }); setPaperI({ ...(d.pos.paper_item || {}) }); }, [sig]);
  const def = prs.find((p) => p.is_default) || prs[0];
  const nm = (id) => (prs.find((p) => p.id === id) || {}).name || "—";
  const effCat = (c) => m.cat[c] || (def && def.id);
  async function save() {
    setBusy(true);
    try {
      for (const p of prs) {
        const categories = Object.keys(m.cat).filter((c) => m.cat[c] === p.id);
        const items = Object.keys(m.item).filter((i) => m.item[i] === p.id);
        const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
        if (same(categories, p.categories || []) && same(items, p.items || [])) continue;
        await api({ action: "save_printer", printer: { ...p, categories, items } });
      }
      const po = Object.fromEntries(Object.entries(paper).filter(([, n]) => Number(n) > 1));
      const pi = Object.fromEntries(Object.entries(paperI).filter(([, n]) => Number(n) > 0));
      await api({ action: "save_pos", pos: { paper_of: po, paper_item: pi } });
      toast("Η δρομολόγηση αποθηκεύτηκε"); load();
    } catch (e) { toast(e.message, "bad"); }
    setBusy(false);
  }
  if (!prs.length) return null;
  const sel = { padding: "6px 8px", borderRadius: 8, border: "1px solid var(--a-line, #d1d5db)", minWidth: 150 };
  return (
    <Card title="Ποιο είδος τυπώνει πού" sub={`Διάλεξε εκτυπωτή για κάθε κατηγορία· άνοιξε την κατηγορία για να αλλάξεις ένα συγκεκριμένο είδος. Ό,τι δεν έχει οριστεί πάει στον «${def ? def.name : "—"}». «Χαρτί»: στον ίδιο εκτυπωτή, διαφορετικό νούμερο = ξεχωριστό χαρτί (π.χ. Κουζίνα: Σαλάτες χαρτί 1, Ορεκτικά & Αλοιφές χαρτί 2).`}
      right={<button className="adm-btn sm" disabled={busy} onClick={save}>{busy ? "…" : "Αποθήκευση"}</button>}>
      <div style={{ display: "grid", gap: 6 }}>
        {d.cats.map((c) => {
          const its = d.items.filter((i) => i.cat === c.id);
          const ov = its.filter((i) => m.item[i.id]).length;
          return (
            <div key={c.id} style={{ border: "1px solid var(--a-line, #e5e7eb)", borderRadius: 10, padding: "8px 10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <button type="button" className="adm-btn ghost sm" onClick={() => setOpen({ ...open, [c.id]: !open[c.id] })}>{open[c.id] ? "▾" : "▸"}</button>
                <b style={{ flex: 1, minWidth: 140 }}>{c.name} <span style={{ fontWeight: 400, fontSize: 12.5, color: "var(--a-mute)" }}>{its.length} είδη{ov ? ` · ${ov} με δικό τους εκτυπωτή` : ""}</span></b>
                <select style={sel} value={m.cat[c.id] || ""} onChange={(e) => setM({ ...m, cat: { ...m.cat, [c.id]: e.target.value ? Number(e.target.value) : undefined } })}>
                  <option value="">Προεπιλογή ({def ? def.name : "—"})</option>
                  {prs.map((p) => <option key={p.id} value={p.id}>{p.name}{p.active ? "" : " (ανενεργός)"}</option>)}
                </select>
                <select style={{ ...sel, minWidth: 96 }} title="Στον ίδιο εκτυπωτή, κατηγορίες με διαφορετικό χαρτί τυπώνονται σε ξεχωριστό δελτίο" value={paper[c.id] || 1} onChange={(e) => setPaper({ ...paper, [c.id]: Number(e.target.value) })}>
                  {[1, 2, 3, 4].map((n) => <option key={n} value={n}>Χαρτί {n}</option>)}
                </select>
              </div>
              {open[c.id] && (
                <div style={{ display: "grid", gap: 4, margin: "8px 0 2px 40px" }}>
                  {its.map((i) => (
                    <div key={i.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13.5 }}>
                      <span style={{ flex: 1, minWidth: 160 }}>{i.name}</span>
                      <select style={{ ...sel, fontWeight: m.item[i.id] ? 700 : 400 }} value={m.item[i.id] || ""} onChange={(e) => setM({ ...m, item: { ...m.item, [i.id]: e.target.value ? Number(e.target.value) : undefined } })}>
                        <option value="">Όπως η κατηγορία ({nm(effCat(c.id))})</option>
                        {prs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                      <select style={{ ...sel, minWidth: 96, fontWeight: paperI[i.id] ? 700 : 400 }} value={paperI[i.id] || ""} onChange={(e) => setPaperI({ ...paperI, [i.id]: e.target.value ? Number(e.target.value) : undefined })}>
                        <option value="">Χαρτί όπως η κατηγορία ({paper[c.id] || 1})</option>
                        {[1, 2, 3, 4].map((n) => <option key={n} value={n}>Χαρτί {n}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export default function PosSettings({ itemsView, sub }) {
  const [d, setD] = useState(null);
  const [edit, setEdit] = useState(null);
  const [notes, setNotes] = useState(null);
  const [xg, setXg] = useState(null); // ομάδα έξτρα υπό επεξεργασία
  const [tab0, setTab] = useState(() => { try { return localStorage.getItem("adm_pos_tab") || "general"; } catch { return "general"; } });
  // sub: η καρτέλα ορίζεται απ' έξω (διαχειριστικό POS) · "status" = μόνο η κάρτα κατάστασης
  const tab = sub ? (sub === "status" ? "general" : sub) : tab0;
  const only = sub === "status";
  const go = (t) => { setTab(t); try { localStorage.setItem("adm_pos_tab", t); } catch {} };
  const [pr, setPr] = useState(null); // πρότυπο εκτύπωσης
  const [prev, setPrev] = useState({ order: null, cancel: null });
  async function preview(tpl) {
    const get = async (kind) => {
      const r = await fetch("/api/admin/pos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "preview", kind, print: tpl }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Αποτυχία προεπισκόπησης");
      return URL.createObjectURL(await r.blob());
    };
    try { setPrev({ order: await get("order"), cancel: await get("cancel") }); } catch (e) { toast(e.message, "bad"); }
  }
  useEffect(() => { if (d && !pr) { setPr(d.print); preview(d.print); } }, [d]);
  const load = async () => { try { setD(await api()); } catch (e) { toast(e.message, "bad"); } };
  useEffect(() => { load(); }, []);
  if (!d) return <Card title="POS">Φόρτωση…</Card>;
  const catName = (id) => (id === "__all__" ? "ΟΛΑ (συγκεντρωτικός)" : (d.cats.find((c) => c.id === id) || { name: id }).name);

  async function save() {
    try { await api({ action: "save_printer", printer: edit }); setEdit(null); toast("Αποθηκεύτηκε"); load(); } catch (e) { toast(e.message, "bad"); }
  }
  async function checkNotes() {
    try { const j = await api({ get: "?notes=1" }); setNotes(j.notes || []); if (j.notesErr) toast(j.notesErr, "bad"); } catch (e) { toast(e.message, "bad"); }
  }
  const inp = { width: "100%" };

  const TABS = [["general", "⚙️ Γενικά & πάροχος"], ["docs", "📄 Παραστατικά"], ["printers", "🖨️ Εκτυπωτές"], ["ticket", "🧾 Δελτίο κουζίνας"], ["extras", "➕ Έξτρα"], ["floor", "🗺 Πλάνο τραπεζιών"], ["features", "🎛 Λειτουργίες"], ...(itemsView ? [["items", "🍖 Είδη"]] : [])];
  const fiscal = d.pos.fiscal === "viva" ? "viva" : "wrapp";
  return (
    <div style={{ display: "grid", gap: 16 }}>
      {!sub && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", position: "sticky", top: 0, zIndex: 5, background: "var(--a-bg, #f6f7f9)", padding: "4px 0" }}>
        {TABS.map(([k, l]) => <button key={k} type="button" className={"adm-btn" + (tab === k ? "" : " ghost")} onClick={() => go(k)}>{l}</button>)}
      </div>}
      {tab === "docs" && <PosDocs />}
      {tab === "general" && (<>
      {!only && <><Card title="Πάροχος παραστατικών ταμείου" sub="Ποιος εκδίδει τα δελτία παραγγελίας (8.6), τις αποδείξεις (11.1) και τα πιστωτικά του ταμείου τραπεζιών.">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 10 }}>
          {[["wrapp", "Wrapp", "Δελτία, αποδείξεις και τερματικό καρτών (κάρτα / IRIS με αποστολή ποσού στο τερματικό)."], ["viva", "Viva Fiscal", "Δελτία, αποδείξεις και πιστωτικά από τη Viva. Προς το παρόν πληρωμή μόνο με μετρητά — το τερματικό καρτών δεν έχει συνδεθεί με το ταμείο μέσω Viva."]].map(([k, l, sub]) => (
            <button key={k} type="button" onClick={async () => {
              if (k === fiscal) return;
              if (!confirm(`Αλλαγή παρόχου ταμείου σε ${l};\n\nΚάνε την αλλαγή όταν ΔΕΝ υπάρχουν ανοιχτά τραπέζια: τα δελτία ενός τραπεζιού πρέπει να κλείσουν με απόδειξη από τον ίδιο πάροχο.`)) return;
              try { await api({ action: "save_pos", pos: { fiscal: k } }); toast("Πάροχος: " + l); load(); } catch (e) { toast(e.message, "bad"); }
            }} style={{ textAlign: "left", padding: 14, borderRadius: 12, cursor: "pointer", border: fiscal === k ? "2px solid #1f2937" : "1px solid var(--a-line, #e5e7eb)", background: fiscal === k ? "#f3f4f6" : "#fff" }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>{fiscal === k ? "● " : "○ "}{l}</div>
              <div style={{ fontSize: 13, color: "var(--a-mute)", marginTop: 4 }}>{sub}</div>
            </button>
          ))}
        </div>
        {fiscal === "viva" && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10, marginTop: 12 }}>
            {[["viva_series_86", "Σειρά δελτίων 8.6", "ΔΠ-VIVA"], ["viva_series_111", "Σειρά αποδείξεων 11.1", "ΑΛΠ-ΤΑΜ"], ["viva_series_114", "Σειρά πιστωτικών 11.4", "ΠΑΛΠ-ΤΑΜ"]].map(([k, l, ph]) => (
              <label key={k} className="adm-lbl">{l}<input className="adm-in" defaultValue={d.pos[k] || ""} placeholder={ph} onBlur={async (e) => { const v = e.target.value.trim(); if (v === (d.pos[k] || "")) return; try { await api({ action: "save_pos", pos: { [k]: v || undefined } }); toast("Αποθηκεύτηκε"); load(); } catch (er) { toast(er.message, "bad"); } }} /></label>
            ))}
            <div style={{ gridColumn: "1/-1", fontSize: 12.5, color: "var(--a-mute)" }}>Οι σειρές πρέπει να είναι διαφορετικές από της Wrapp και από τις online αποδείξεις (ΑΛΠ-VIVA). Η αρίθμηση ξεκινά από το 1.</div>
          </div>
        )}
      </Card></>}
      <Card title="POS · ασύρματη παραγγελιοληψία" sub="Κινητό: mobile.psitopoleiopapachristou.gr · Ταμείο: tameio.psitopoleiopapachristou.gr · Διαχειριστικό POS: pos.psitopoleiopapachristou.gr — σύνδεση με τους χρήστες των Κρατήσεων.">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", fontSize: 14 }}>
          <span>Πάροχος παραστατικών: <b>{fiscal === "viva" ? "Viva Fiscal" : "Wrapp"}</b> {fiscal === "viva" ? null : d.wrapp.staging ? <span style={{ color: "#b45309" }}>· ΔΟΚΙΜΑΣΤΙΚΟ περιβάλλον (staging)</span> : <span style={{ color: "#15803d" }}>· πραγματικός λογαριασμός</span>}</span>
          {fiscal === "viva" && (
            <Switch checked={!!d.pos.live} label="Έκδοση πραγματικών δελτίων/αποδείξεων από το POS" onChange={async (v) => {
              if (v && !confirm("Το POS θα εκδίδει ΠΡΑΓΜΑΤΙΚΑ δελτία παραγγελίας και αποδείξεις στο myDATA. Συνέχεια;")) return;
              try { await api({ action: "save_pos", pos: { live: v } }); load(); } catch (e) { toast(e.message, "bad"); }
            }} />
          )}
        </div>
      </Card>

      {!only && <>
      {fiscal !== "viva" && <GoLiveCard d={d} load={load} toast={toast} />}

      <TerminalsCard d={d} load={load} toast={toast} />

      <FiscalCard d={d} load={load} api={api} />
      </>}

      </>)}
      {tab === "printers" && (<>
      <ChannelCard d={d} load={load} />
      <RoutingCard d={d} load={load} />
      <Card title="Εκτυπωτές & δρομολόγηση" sub="Κάθε είδος πάει στον εκτυπωτή που έχει τον κωδικό του· αλλιώς σε αυτόν που έχει την κατηγορία του· αλλιώς στον προεπιλεγμένο."
        right={<button className="adm-btn sm" onClick={() => setEdit({ name: "", host: "", port: 9100, categories: [], items: [], is_default: false, active: true })}>+ Εκτυπωτής</button>}>
        <div style={{ display: "grid", gap: 10 }}>
          {d.printers.map((p) => (
            <div key={p.id} style={{ border: "1px solid var(--a-line, #e5e7eb)", borderRadius: 12, padding: 12, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <b>{p.name}</b> {p.is_default && <span style={{ fontSize: 12, background: "#dcfce7", color: "#166534", borderRadius: 6, padding: "2px 6px", marginLeft: 6 }}>προεπιλογή</span>}
                {!p.active && <span style={{ fontSize: 12, color: "#b91c1c", marginLeft: 6 }}>ανενεργός</span>}
                <div style={{ fontSize: 13, color: "var(--a-mute)" }}>
                  {p.host ? `${p.host}:${p.port}` : "χωρίς διεύθυνση δικτύου"} ·{" "}
                  {p.categories.length || p.items.length
                    ? [p.categories.length ? "Κατηγορίες: " + p.categories.map(catName).join(", ") : "", p.items.length ? "Κωδικοί: " + p.items.join(", ") : ""].filter(Boolean).join(" · ")
                    : p.is_default ? "όλα τα υπόλοιπα είδη" : "—"}
                </div>
              </div>
              <button className="adm-btn ghost sm" onClick={async () => { try { await api({ action: "test_print", id: p.id }); toast("Μπήκε δοκιμή στην ουρά"); load(); } catch (e) { toast(e.message, "bad"); } }}>Δοκιμή</button>
              <button className="adm-btn ghost sm" onClick={() => setEdit({ ...p })}>Επεξεργασία</button>
            </div>
          ))}
        </div>
      </Card>

      {edit && (
        <Card title={edit.id ? "Επεξεργασία εκτυπωτή" : "Νέος εκτυπωτής"}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10 }}>
            <label className="adm-lbl">Όνομα<input className="adm-in" style={inp} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="π.χ. Ψησταριά" /></label>
            <label className="adm-lbl">IP στο δίκτυο του μαγαζιού<input className="adm-in" style={inp} value={edit.host || ""} onChange={(e) => setEdit({ ...edit, host: e.target.value })} placeholder="192.168.1.50" /></label>
            <label className="adm-lbl">Θύρα<input className="adm-in" style={inp} value={edit.port || 9100} onChange={(e) => setEdit({ ...edit, port: e.target.value })} /></label>
            <label className="adm-lbl">Ελληνικά (κωδικοσελίδα)<select className="adm-in" style={inp} value={edit.codepage || "cp737"} onChange={(e) => setEdit({ ...edit, codepage: e.target.value })}><option value="cp737">CP737 (συνήθως)</option><option value="iso8859-7">ISO-8859-7</option></select></label>
            <label className="adm-lbl">Αριθμός σελίδας (αν βγαίνουν «κινέζικα»)<input className="adm-in" style={inp} value={edit.codepage_num || ""} placeholder={edit.codepage === "iso8859-7" ? "15" : "14"} onChange={(e) => setEdit({ ...edit, codepage_num: e.target.value })} /></label>
          </div>
          <div style={{ margin: "12px 0 6px", fontWeight: 700 }}>Κατηγορίες που τυπώνει</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {d.cats.map((c) => {
              const on = (edit.categories || []).includes(c.id);
              return <button key={c.id} type="button" className={"adm-btn sm" + (on ? "" : " ghost")} onClick={() => setEdit({ ...edit, categories: on ? edit.categories.filter((x) => x !== c.id) : [...(edit.categories || []), c.id] })}>{on ? "✓ " : ""}{c.name}</button>;
            })}
          </div>
          <label className="adm-lbl" style={{ marginTop: 12 }}>Κωδικοί ειδών (χωρισμένοι με κόμμα) — υπερισχύουν της κατηγορίας
            <input className="adm-in" style={inp} value={Array.isArray(edit.items) ? edit.items.join(", ") : edit.items} onChange={(e) => setEdit({ ...edit, items: e.target.value })} placeholder="π.χ. f001, f014" />
          </label>
          <details style={{ marginTop: 6, fontSize: 13 }}><summary style={{ cursor: "pointer", color: "var(--a-mute)" }}>Λίστα κωδικών ειδών</summary>
            <div style={{ columns: 2, marginTop: 6 }}>{d.items.map((i) => <div key={i.id}><code>{i.id}</code> {i.name}</div>)}</div>
          </details>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, margin: "12px 0" }}>
            <Switch checked={!!edit.is_default} label="Προεπιλογή (ό,τι δεν ταιριάζει αλλού)" onChange={(v) => setEdit({ ...edit, is_default: v })} />
            <Switch checked={(edit.categories || []).includes("__all__")} label="Συγκεντρωτικός (τυπώνει ΟΛΗ την παραγγελία, επιπλέον)" onChange={(v) => setEdit({ ...edit, categories: v ? [...(edit.categories || []).filter((x) => x !== "__all__"), "__all__"] : (edit.categories || []).filter((x) => x !== "__all__") })} />
            <Switch checked={edit.active !== false} label="Ενεργός" onChange={(v) => setEdit({ ...edit, active: v })} />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="adm-btn" onClick={save}>Αποθήκευση</button>
            <button className="adm-btn ghost" onClick={() => setEdit(null)}>Άκυρο</button>
            {edit.id && <button className="adm-btn ghost" style={{ marginLeft: "auto", color: "#b91c1c" }} onClick={async () => { if (!confirm("Διαγραφή εκτυπωτή;")) return; try { await api({ action: "delete_printer", id: edit.id }); setEdit(null); load(); } catch (e) { toast(e.message, "bad"); } }}>Διαγραφή</button>}
          </div>
        </Card>
      )}

      </>)}
      {tab === "ticket" && (<>
      {pr && (
        <Card title="Τι τυπώνεται στο δελτίο κουζίνας" sub="Όλα παραμετρικά. Πάτα «Προεπισκόπηση» για να δεις το αποτέλεσμα πριν το αποθηκεύσεις.">
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap", alignItems: "flex-start" }}>
            <div style={{ flex: "1 1 320px", display: "grid", gap: 10 }}>
              <label className="adm-lbl">Γραμματοσειρά
                <select className="adm-in" value={pr.font} onChange={(e) => setPr({ ...pr, font: e.target.value })}>
                  <option value="roboto">Roboto (εικόνα — καθαρά ελληνικά, μεγέθη ελεύθερα)</option>
                  <option value="printer">Του εκτυπωτή (πιο γρήγορο, απλό κείμενο)</option>
                </select>
              </label>
              {pr.font === "roboto" && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 8 }}>
                  {[["table_size", "Τραπέζι"], ["header_size", "Σερβιτόρος/ώρα"], ["item_size", "Είδη"], ["extras_size", "Έξτρα"], ["notes_size", "Σχόλια"], ["item_gap", "Κενό ανάμεσα σε είδη"]].map(([k, l]) => (
                    <label key={k} className="adm-lbl">{l}<input className="adm-in" type="number" min="0" max="120" value={pr[k]} onChange={(e) => setPr({ ...pr, [k]: e.target.value })} /></label>
                  ))}
                  <label className="adm-lbl">Πάχος ειδών
                    <select className="adm-in" value={pr.item_weight} onChange={(e) => setPr({ ...pr, item_weight: e.target.value })}><option value="Regular">Κανονικά</option><option value="Bold">Έντονα</option><option value="Black">Πολύ έντονα</option></select>
                  </label>
                </div>
              )}
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 18px" }}>
                {[["uppercase", "Κεφαλαία"], ["show_waiter", "Σερβιτόρος"], ["show_round", "Αριθμός γύρου"], ["show_time", "Ώρα"], ["show_date", "Ημερομηνία"], ["show_prices", "Τιμές"], ["separators", "Διαχωριστικές γραμμές"], ["group_by_category", "Χωρισμός ανά κατηγορία"]].map(([k, l]) => (
                  <Switch key={k} checked={!!pr[k]} label={l} onChange={(v) => setPr({ ...pr, [k]: v })} />
                ))}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 8 }}>
                <label className="adm-lbl">Κείμενο πάνω<input className="adm-in" value={pr.header_text} onChange={(e) => setPr({ ...pr, header_text: e.target.value })} placeholder="π.χ. ΚΟΥΖΙΝΑ" /></label>
                <label className="adm-lbl">Κείμενο κάτω<input className="adm-in" value={pr.footer_text} onChange={(e) => setPr({ ...pr, footer_text: e.target.value })} /></label>
                <label className="adm-lbl">Αντίγραφα<input className="adm-in" type="number" min="1" max="3" value={pr.copies} onChange={(e) => setPr({ ...pr, copies: e.target.value })} /></label>
                <label className="adm-lbl">Κενές γραμμές πριν την κοπή<input className="adm-in" type="number" min="0" max="10" value={pr.feed} onChange={(e) => setPr({ ...pr, feed: e.target.value })} /></label>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="adm-btn ghost" onClick={() => preview(pr)}>Προεπισκόπηση</button>
                <button className="adm-btn" onClick={async () => { try { const j = await api({ action: "save_print", print: pr }); setPr(j.print); toast("Αποθηκεύτηκε — τα επόμενα δελτία τυπώνονται έτσι"); preview(j.print); } catch (e) { toast(e.message, "bad"); } }}>Αποθήκευση</button>
              </div>
            </div>
            {pr.font === "roboto" && (
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                {prev.order && <img src={prev.order} alt="Προεπισκόπηση δελτίου" style={{ width: 260, border: "1px solid #ddd", boxShadow: "0 2px 10px rgba(0,0,0,.08)", background: "#fff" }} />}
                {prev.cancel && <img src={prev.cancel} alt="Προεπισκόπηση ακύρωσης" style={{ width: 260, border: "1px solid #ddd", boxShadow: "0 2px 10px rgba(0,0,0,.08)", background: "#fff", alignSelf: "flex-start" }} />}
              </div>
            )}
          </div>
        </Card>
      )}

      </>)}
      {tab === "floor" && <FloorPlan />}
      {tab === "features" && <PosFeatures d={d} api={api} load={load} />}
      {tab === "items" && itemsView && <div style={{ marginTop: 4 }}>{itemsView()}</div>}
      {tab === "extras" && (<>
      <Card title="Έξτρα προϊόντων" sub="Ομάδες επιλογών (π.χ. Ψήσιμο, Σάλτσες +0,50€, Χωρίς…). Ο σερβιτόρος τις διαλέγει όταν προσθέτει το είδος και τυπώνονται στην κουζίνα."
        right={<button className="adm-btn sm" onClick={() => setXg({ name: "", multi: true, required: false, active: true, options: [{ name: "", price_cents: 0 }], categories: [], items: [] })}>+ Ομάδα έξτρα</button>}>
        {(d.extras || []).length ? (
          <div style={{ display: "grid", gap: 8 }}>
            {d.extras.map((g) => (
              <div key={g.id} style={{ border: "1px solid var(--a-line, #e5e7eb)", borderRadius: 12, padding: 10, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <b>{g.name}</b> <span style={{ fontSize: 12, color: "var(--a-mute)" }}>{g.multi ? "πολλαπλή επιλογή" : "μία επιλογή"}{g.required ? " · υποχρεωτικό" : ""}{g.active === false ? " · ανενεργή" : ""}</span>
                  <div style={{ fontSize: 13, color: "var(--a-mute)" }}>{g.options.map((o) => o.name + (o.price_cents ? ` +${(o.price_cents / 100).toFixed(2).replace(".", ",")}€` : "")).join(" · ")}</div>
                  <div style={{ fontSize: 12.5, color: "var(--a-mute)" }}>Σε: {[...g.categories.map(catName), ...g.items].join(", ") || "— (δεν έχει αντιστοιχιστεί)"}</div>
                </div>
                <button className="adm-btn ghost sm" onClick={() => setXg(JSON.parse(JSON.stringify(g)))}>Επεξεργασία</button>
              </div>
            ))}
          </div>
        ) : <div style={{ color: "var(--a-mute)", fontSize: 14 }}>Δεν υπάρχουν έξτρα ακόμα.</div>}
      </Card>

      {xg && (
        <Card title={xg.id ? "Επεξεργασία έξτρα" : "Νέα ομάδα έξτρα"}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10 }}>
            <label className="adm-lbl">Όνομα ομάδας<input className="adm-in" style={inp} value={xg.name} onChange={(e) => setXg({ ...xg, name: e.target.value })} placeholder="π.χ. Σάλτσες" /></label>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, margin: "10px 0" }}>
            <Switch checked={!!xg.multi} label="Πολλαπλή επιλογή" onChange={(v) => setXg({ ...xg, multi: v })} />
            <Switch checked={!!xg.required} label="Υποχρεωτική επιλογή" onChange={(v) => setXg({ ...xg, required: v })} />
            <Switch checked={xg.active !== false} label="Ενεργή" onChange={(v) => setXg({ ...xg, active: v })} />
          </div>
          <div style={{ fontWeight: 700, margin: "6px 0" }}>Επιλογές</div>
          <div style={{ display: "grid", gap: 6 }}>
            {xg.options.map((o, i) => (
              <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input className="adm-in" style={{ flex: 1 }} value={o.name} placeholder="π.χ. Τζατζίκι / Χωρίς κρεμμύδι / Καλοψημένο" onChange={(e) => { const op = [...xg.options]; op[i] = { ...o, name: e.target.value }; setXg({ ...xg, options: op }); }} />
                <input className="adm-in" style={{ width: 90 }} value={o.price_cents ? (o.price_cents / 100).toString().replace(".", ",") : ""} placeholder="+€ 0" onChange={(e) => { const op = [...xg.options]; op[i] = { ...o, price_cents: Math.round(parseFloat(String(e.target.value).replace(",", ".") || "0") * 100) || 0 }; setXg({ ...xg, options: op }); }} />
                <button className="adm-btn ghost sm" onClick={() => setXg({ ...xg, options: xg.options.filter((_, j) => j !== i) })}>✕</button>
              </div>
            ))}
            <button className="adm-btn ghost sm" style={{ justifySelf: "start" }} onClick={() => setXg({ ...xg, options: [...xg.options, { name: "", price_cents: 0 }] })}>+ Επιλογή</button>
          </div>
          <div style={{ margin: "12px 0 6px", fontWeight: 700 }}>Σε ποιες κατηγορίες</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {d.cats.map((c) => { const on = xg.categories.includes(c.id); return <button key={c.id} type="button" className={"adm-btn sm" + (on ? "" : " ghost")} onClick={() => setXg({ ...xg, categories: on ? xg.categories.filter((x) => x !== c.id) : [...xg.categories, c.id] })}>{on ? "✓ " : ""}{c.name}</button>; })}
          </div>
          <label className="adm-lbl" style={{ marginTop: 10 }}>και/ή σε κωδικούς ειδών (με κόμμα)
            <input className="adm-in" style={inp} value={Array.isArray(xg.items) ? xg.items.join(", ") : xg.items} onChange={(e) => setXg({ ...xg, items: e.target.value })} placeholder="π.χ. f001, f002" />
          </label>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button className="adm-btn" onClick={async () => {
              const groups = [...(d.extras || []).filter((g) => g.id !== xg.id), xg];
              try { await api({ action: "save_extras", groups }); setXg(null); toast("Αποθηκεύτηκε"); load(); } catch (e) { toast(e.message, "bad"); }
            }}>Αποθήκευση</button>
            <button className="adm-btn ghost" onClick={() => setXg(null)}>Άκυρο</button>
            {xg.id && <button className="adm-btn ghost" style={{ marginLeft: "auto", color: "#b91c1c" }} onClick={async () => { if (!confirm("Διαγραφή ομάδας έξτρα;")) return; await api({ action: "save_extras", groups: d.extras.filter((g) => g.id !== xg.id) }); setXg(null); load(); }}>Διαγραφή</button>}
          </div>
        </Card>
      )}

      </>)}
      {tab === "general" && !only && (<>
      <Card title="Ασφάλεια · ανοιχτά δελτία παραγγελίας" sub="Κάθε δελτίο πρέπει να κλείσει με απόδειξη μέσα σε 24 ώρες — αλλιώς ο πάροχος σταματά όλη τη διαβίβαση.">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="adm-btn sm" onClick={checkNotes}>Έλεγχος τώρα</button>
          {notes && notes.length > 0 && <button className="adm-btn ghost sm" style={{ color: "#b91c1c" }} onClick={async () => {
            if (!confirm("Να ακυρωθούν όλα τα ανοιχτά δελτία που ΔΕΝ ανήκουν σε τραπέζι ανοιχτό τώρα στο ταμείο (π.χ. από δοκιμές); Για καθένα εκδίδεται ακύρωση 8.6.")) return;
            try { const j = await api({ action: "cancel_stale_notes" }); toast(`Ακυρώθηκαν ${j.cancelled.length}${j.kept.length ? ` · έμειναν ${j.kept.length} (ανοιχτά τραπέζια)` : ""}${j.failed.length ? ` · απέτυχαν ${j.failed.length}` : ""}`, j.failed.length ? "bad" : undefined); checkNotes(); } catch (e) { toast(e.message, "bad"); }
          }}>Ακύρωση ορφανών δελτίων</button>}
        </div>
        {notes && (notes.length === 0
          ? <div style={{ marginTop: 10, color: "#15803d", fontWeight: 700 }}>✓ Κανένα ανοιχτό δελτίο</div>
          : <div style={{ marginTop: 10 }}>{notes.map((n) => <div key={n.id} style={{ color: n.age_h > 12 ? "#b91c1c" : "inherit" }}>ΜΑΡΚ {n.mark} · {n.age_h} ώρες</div>)}</div>)}
      </Card>

      </>)}
      {tab === "printers" && (<>
      <Card title="Πράκτορας εκτυπώσεων (υπολογιστής Windows στο μαγαζί)" sub="Παίρνει τα δελτία από το cloud και τα στέλνει στους εκτυπωτές του δικτύου. Αρκεί ένας υπολογιστής· αν τρέχει σε δύο, τυπώνει όποιος προλάβει (χωρίς διπλά) — αν κλείσει ο ένας, συνεχίζει ο άλλος.">
        {!d.agent.key ? (
          <button className="adm-btn" onClick={async () => { try { await api({ action: "agent_key" }); load(); } catch (e) { toast(e.message, "bad"); } }}>Δημιουργία πράκτορα</button>
        ) : (
          <div style={{ display: "grid", gap: 8, fontSize: 14 }}>
            {(() => {
              const pcs = Object.entries(d.agent.pcs || {}).sort((a, b) => (a[1].seen < b[1].seen ? 1 : -1));
              const on = (x) => x && Date.now() - new Date(x.seen).getTime() < 150000; // καρδιοχτύπι κάθε 60″ + έλεγχος έως 30″
              const any = pcs.some(([, x]) => on(x));
              return (
                <div style={{ display: "grid", gap: 6 }}>
                  <div style={{ fontSize: 15 }}>Κατάσταση: {any ? <b style={{ color: "#15803d" }}>● οι εκτυπώσεις τρέχουν</b> : <b style={{ color: "#b91c1c" }}>● ΔΕΝ τρέχει πουθενά — τα χαρτιά μένουν στην ουρά</b>}</div>
                  {pcs.map(([pc, x]) => (
                    <div key={pc} style={{ fontSize: 13.5 }}>{on(x) ? "🟢" : "🔴"} <b>{pc}</b>{x.exe ? (x.v ? " · έκδοση " + x.v : " · παλιά έκδοση — ξανακατέβασε την εγκατάσταση") : " (PowerShell)"} · {on(x) ? "σε λειτουργία" : "τελευταία " + new Date(x.seen).toLocaleString("el-GR")}
                      {x.cid ? <div style={{ marginLeft: 22, color: /^OK/.test(x.cid) ? "#15803d" : "#b45309" }}>📞 Αναγνώριση κλήσης: {x.cid}</div> : null}</div>
                  ))}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                    <a className="adm-btn" href="papaprint://start" title="Ανοίγει το πρόγραμμα εκτυπώσεων σε ΑΥΤΟΝ τον υπολογιστή (αν έχει εγκατασταθεί)">▶ Εκκίνηση εκτυπώσεων σε αυτόν τον υπολογιστή</a>
                    <a className="adm-btn ghost" href={"/api/pos-agent?script=exe&key=" + encodeURIComponent(d.agent.key)}>⬇ Εγκατάσταση (PapaPrint.exe)</a>
                  </div>
                  <ol style={{ margin: "4px 0 0", paddingLeft: 18, lineHeight: 1.6, fontSize: 13.5 }}>
                    <li>Κατέβασε το <b>PapaPrint-egkatastasi.bat</b> στον υπολογιστή και κάνε διπλό κλικ (αν βγει μπλε παράθυρο: «Περισσότερες πληροφορίες» → «Εκτέλεση οπωσδήποτε»).</li>
                    <li>Φτιάχνεται το πρόγραμμα, μπαίνει στην <b>Εκκίνηση των Windows</b> και ανοίγει με <b>πράσινο εικονίδιο</b> δίπλα στο ρολόι (κόκκινο = χωρίς σύνδεση).</li>
                    <li>Αν σταματήσει, πάτα εδώ «▶ Εκκίνηση» από τον ίδιο υπολογιστή (ο browser θα ρωτήσει «Άνοιγμα PapaPrint;» → Άνοιγμα).</li>
                  </ol>
                  <details style={{ fontSize: 13 }}><summary style={{ cursor: "pointer", color: "var(--a-mute)" }}>Παλιό πρόγραμμα PowerShell</summary>
                    <a className="adm-btn ghost sm" style={{ marginTop: 6 }} href={"/api/pos-agent?script=1&key=" + encodeURIComponent(d.agent.key)}>⬇ papachristou-print-agent.ps1</a>
                  </details>
                </div>
              );
            })()}
            <div style={{ marginTop: 6, paddingTop: 10, borderTop: "1px solid var(--a-line, #e5e7eb)" }}>
              <b>📞 Αναγνώριση κλήσεων (modem)</b>
              <div style={{ color: "var(--a-mute)", margin: "4px 0 8px" }}>Είναι πλέον μέσα στο PapaPrint (έκδοση 2.0): στον υπολογιστή με το modem, εγκατέστησε το PapaPrint και βρίσκει μόνο του τη θύρα. Η κατάσταση φαίνεται παραπάνω, κάτω από κάθε υπολογιστή. Αν η θύρα είναι πιασμένη από το FastOrder, ξαναδοκιμάζει κάθε 30″.</div>
              <details style={{ fontSize: 13 }}><summary style={{ cursor: "pointer", color: "var(--a-mute)" }}>Παλιό πρόγραμμα PowerShell</summary>
                <a className="adm-btn ghost sm" style={{ marginTop: 6 }} href={"/api/pos-agent?script=cid&key=" + encodeURIComponent(d.agent.key)}>⬇ Πρόγραμμα αναγνώρισης κλήσεων</a>
              </details>
            </div>
            <div style={{ borderTop: "1px solid var(--a-line, #e5e7eb)", paddingTop: 10, display: "grid", gap: 6 }}>
              <b>🖨 Εικονικός εκτυπωτής (δοκιμή efood / box / Wolt)</b>
              <div style={{ fontSize: 13, opacity: .8 }}>Η συσκευή της πλατφόρμας «τυπώνει» στο PC· το πρόγραμμα περνάει τα δεδομένα αυτούσια στον εκτυπωτή και κρατά αντίγραφο εδώ για να δούμε τη μορφή.</div>
              <a className="adm-btn sm" style={{ justifySelf: "start" }} href={"/api/pos-agent?script=capture&key=" + encodeURIComponent(d.agent.key)}>⬇ Πρόγραμμα εικονικού εκτυπωτή</a>
              {(d.captures || []).length > 0 && <div style={{ display: "grid", gap: 8 }}>
                {d.captures.map((c) => (
                  <details key={c.id} style={{ border: "1px solid var(--a-line, #e5e7eb)", borderRadius: 10, padding: 8 }}>
                    <summary style={{ cursor: "pointer", fontSize: 13 }}><b>{c.label || "συσκευή"}</b> · {new Date(c.at).toLocaleString("el-GR")} · από {c.src} · {c.size} bytes · {c.codepage}{c.raster ? " · ⚠ περιέχει εικόνα" : " · κείμενο ✓"}</summary>
                    <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, margin: "8px 0 0", maxHeight: 360, overflow: "auto", background: "rgba(127,127,127,.08)", padding: 8, borderRadius: 8 }}>{c.preview || "(χωρίς κείμενο — μάλλον εικόνα)"}</pre>
                  </details>
                ))}
              </div>}
            </div>
            <button className="adm-btn ghost sm" style={{ justifySelf: "start" }} onClick={async () => { if (!confirm("Νέο κλειδί; Τα παλιά προγράμματα θα σταματήσουν να δουλεύουν.")) return; await api({ action: "agent_key" }); load(); }}>Νέο κλειδί</button>
          </div>
        )}
      </Card>

      <Card title="Ουρά εκτυπώσεων" sub="Ό,τι περιμένει ή απέτυχε μπορείς να το ξαναστείλεις ή να το σβήσεις. Αυτόματη ανανέωση κάθε 10″."
        right={<div style={{ display: "flex", gap: 6 }}>
          <button className="adm-btn ghost sm" onClick={load}>Ανανέωση</button>
          <button className="adm-btn ghost sm" style={{ color: "#b91c1c" }} onClick={async () => { if (!confirm("Να σβηστούν ΟΛΑ όσα περιμένουν ή απέτυχαν; Δεν θα τυπωθούν.")) return; try { await api({ action: "clear_queue" }); toast("Η ουρά καθάρισε"); load(); } catch (e) { toast(e.message, "bad"); } }}>🗑 Καθαρισμός ουράς</button>
        </div>}>
        <QueueAuto load={load} />
        {(() => {
          const pname = (id) => (d.printers.find((p) => p.id === id) || {}).name || "—";
          const waiting = d.jobs.filter((j) => j.status === "queued" || j.status === "error").length;
          return (<>
            <div style={{ fontSize: 13, marginBottom: 8, color: waiting ? "#b45309" : "var(--a-mute)" }}>{waiting ? `${waiting} σε αναμονή / με σφάλμα` : "Δεν περιμένει τίποτα."}</div>
            {d.jobs.length ? d.jobs.map((j) => (
              <div key={j.id} style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center", padding: "5px 0", borderTop: "1px solid var(--a-line, #eee)", flexWrap: "wrap" }}>
                <span style={{ flex: 1, minWidth: 220 }}>#{j.id} · <b>{pname(j.printer_id)}</b> · {j.kind} · {j.title} · <b style={{ color: j.status === "done" ? "#15803d" : j.status === "error" ? "#b91c1c" : j.status === "queued" ? "#b45309" : "inherit" }}>{{ queued: "σε αναμονή", printing: "τυπώνεται", done: "τυπώθηκε", error: "σφάλμα" }[j.status] || j.status}</b>{j.error ? " — " + j.error : ""} · {new Date(j.created_at).toLocaleString("el-GR")}</span>
                {j.status === "error" && <button className="adm-btn ghost sm" onClick={async () => { await api({ action: "retry_job", id: j.id }); load(); }}>Ξανά</button>}
                {(j.status === "queued" || j.status === "error") && <button className="adm-btn ghost sm" style={{ color: "#b91c1c" }} onClick={async () => { try { await api({ action: "delete_job", id: j.id }); load(); } catch (e) { toast(e.message, "bad"); } }}>Διαγραφή</button>}
              </div>)) : <div style={{ color: "var(--a-mute)" }}>Καμία.</div>}
          </>);
        })()}
      </Card>
      </>)}
    </div>
  );
}


function QueueAuto({ load }) {
  useEffect(() => { const t = setInterval(load, 10000); return () => clearInterval(t); }, []);
  return null;
}

const fiscalOf = (d) => (d.pos && d.pos.fiscal) || "wrapp";

// 🚦 Μετάβαση του ταμείου σε πραγματικό λογαριασμό Wrapp (live): έλεγχος, μπλοκ, τερματικό, διακόπτης
function GoLiveCard({ d, load, toast }) {
  const [ck, setCk] = useState(null);
  const [busy, setBusy] = useState(false);
  const [nb, setNb] = useState({});
  const run = async () => { setBusy(true); try { setCk(await api({ action: "golive_check" })); } catch (e) { toast(e.message, "bad"); } setBusy(false); };
  useEffect(() => { run(); }, []);
  const live = !!d.pos.live;
  const setK = async (k, v) => { try { await api({ action: "golive_set", set: { [k]: v } }); await run(); } catch (e) { toast(e.message, "bad"); } };
  const LK = { "8.6": "book_86", "11.1": "book_111", "11.4": "book_114", "1.1": "book_11" };
  const SUG = { "8.6": "ΔΠ-ΤΑΜ", "11.1": "ΑΛΠ-ΤΑΜ", "11.4": "ΠΛΠ-ΤΑΜ", "1.1": "ΤΠΥ-ΤΑΜ" };
  const col = { ok: "#15803d", warn: "#b45309", block: "#b91c1c" };
  return (
    <Card title={live ? "🟢 Ταμείο σε LIVE — πραγματικά παραστατικά" : "🚦 Μετάβαση ταμείου σε live (πραγματικά παραστατικά)"}
      sub="Το ταμείο (ΔΕΠΑ 8.6, αποδείξεις 11.1, πιστωτικά 11.4, τιμολόγια 1.1) περνά στον πραγματικό λογαριασμό Wrapp — τον ίδιο με τις online αποδείξεις. Με δικές του σειρές, ώστε να μη μπερδεύεται με FastOrder και site."
      right={<button className="adm-btn sm ghost" disabled={busy} onClick={run}>{busy ? "Έλεγχος…" : "↻ Έλεγχος"}</button>}>
      {!ck ? <div>Έλεγχος…</div> : (
        <div style={{ display: "grid", gap: 12, fontSize: 14 }}>
          <div style={{ display: "grid", gap: 4 }}>
            {ck.items.map((i) => <div key={i.key} style={{ color: col[i.level] }}>{i.ok ? "✓" : i.level === "warn" ? "!" : "✗"} {i.text}</div>)}
          </div>
          {ck.books.length > 0 && (
            <div style={{ display: "grid", gap: 8 }}>
              <b>Μπλοκ (σειρές) του ταμείου στον πραγματικό λογαριασμό</b>
              {Object.entries(LK).map(([t, k]) => {
                const opts = ck.books.filter((b) => b.type === t);
                return (
                  <div key={t} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    <span style={{ minWidth: 190 }}>{t} · {ck.types[t]}</span>
                    <select className="adm-in" style={{ maxWidth: 320 }} disabled={live} value={ck.live_cfg[k] || ""} onChange={(e) => setK(k, e.target.value)}>
                      <option value="">— διάλεξε —</option>
                      {opts.map((b) => <option key={b.id} value={b.id}>{b.name} · σειρά {b.series || "—"} · #{b.number ?? 0}</option>)}
                    </select>
                    {!live && !ck.live_cfg[k] && (
                      <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <input className="adm-in" style={{ width: 110 }} placeholder={SUG[t]} value={nb[t] || ""} onChange={(e) => setNb({ ...nb, [t]: e.target.value.toUpperCase() })} />
                        <button className="adm-btn sm ghost" onClick={async () => {
                          const series = (nb[t] || SUG[t]).trim();
                          if (!confirm(`Δημιουργία ΝΕΟΥ μπλοκ ${t} στον ΠΡΑΓΜΑΤΙΚΟ λογαριασμό Wrapp με σειρά «${series}» (αρίθμηση από 1);`)) return;
                          try { await api({ action: "golive_create_book", type: t, series, name: "Ταμείο POS · " + ck.types[t] }); toast("Δημιουργήθηκε"); await run(); } catch (e) { toast(e.message, "bad"); }
                        }}>＋ Νέο μπλοκ</button>
                      </span>
                    )}
                  </div>
                );
              })}
              <div style={{ fontSize: 12.5, color: "var(--a-mute)" }}>Διάλεξε μπλοκ που ΔΕΝ χρησιμοποιεί το FastOrder ή το site — αλλιώς φτιάξε νέα (π.χ. σειρές ΔΠ-ΤΑΜ, ΑΛΠ-ΤΑΜ). Αν δεν είσαι σίγουρος ποια είναι του FastOrder, ρώτα τη Wrapp/τον λογιστή.</div>
            </div>
          )}
          {ck.devices && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <span style={{ minWidth: 190 }}>Τερματικό Viva (live)</span>
              <select className="adm-in" style={{ maxWidth: 320 }} value={ck.live_cfg.card_device || ""} onChange={(e) => setK("card_device", e.target.value)}>
                <option value="">— χωρίς τερματικό —</option>
                {ck.devices.map((x) => <option key={x.id} value={x.id}>{x.name} · Terminal {x.terminal_id}</option>)}
              </select>
              {!ck.devices.length && <span style={{ fontSize: 12.5, color: "#b45309" }}>Δεν υπάρχει δηλωμένο τερματικό στον πραγματικό λογαριασμό — δήλωσέ το από την πλατφόρμα της Wrapp ή μετά τη μετάβαση από την κάρτα «Τερματικά καρτών».</span>}
            </div>
          )}
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", borderTop: "1px solid var(--a-line,#e5e7eb)", paddingTop: 10 }}>
            {live ? (
              <button className="adm-btn ghost" onClick={async () => {
                if (!confirm("Λειτουργία ΔΟΚΙΜΩΝ: το ταμείο θα εκδίδει δοκιμαστικά παραστατικά (χωρίς φορολογική ισχύ) και θα δείχνει πορτοκαλί λωρίδα «ΔΟΚΙΜΑΣΤΙΚΟ».\n\nΚάν' το μόνο χωρίς ανοιχτά τραπέζια. Για να γυρίσεις, πάτα «🟢 Μετάβαση σε LIVE».")) return;
                try { await api({ action: "save_pos", pos: { live: false } }); toast("Ταμείο σε δοκιμαστικό"); load(); run(); } catch (e) { toast(e.message, "bad"); }
              }}>🧪 Λειτουργία δοκιμών</button>
            ) : (
              <button className="adm-btn" disabled={!ck.ready} onClick={async () => {
                if (!confirm("ΜΕΤΑΒΑΣΗ ΣΕ LIVE\n\nΑπό τώρα κάθε αποστολή στην κουζίνα εκδίδει ΠΡΑΓΜΑΤΙΚΟ ΔΕΠΑ και κάθε εξόφληση ΠΡΑΓΜΑΤΙΚΗ απόδειξη/τιμολόγιο στο myDATA.\n\nΣυνέχεια;")) return;
                try { await api({ action: "save_pos", pos: { live: true } }); toast("🟢 Ταμείο σε LIVE"); load(); run(); } catch (e) { toast(e.message, "bad"); }
              }}>🟢 Μετάβαση σε LIVE</button>
            )}
            {!live && !ck.ready && <span style={{ color: "#b91c1c", fontSize: 13 }}>Διόρθωσε πρώτα τα κόκκινα (✗).</span>}
          </div>
        </div>
      )}
    </Card>
  );
}

// Τερματικά καρτών (Viva κ.ά.) συνδεδεμένα μέσω Wrapp: η πληρωμή με κάρτα στέλνει το ποσό στο τερματικό
function TerminalsCard({ d, load, toast }) {
  const [devs, setDevs] = useState(null);
  const [err, setErr] = useState("");
  const [f, setF] = useState({ name: "Viva ταμείο", terminal_id: "", merchant_id: "" });
  const [busy, setBusy] = useState(false);
  async function fetchDevs() { setErr(""); try { const j = await api({ action: "pos_devices" }); setDevs(j.devices || []); if (j.error) setErr(j.error); } catch (e) { setErr(e.message); } }
  useEffect(() => { fetchDevs(); }, []);
  const isLive = !!d.pos.live && fiscalOf(d) !== "viva";
  const cur = (isLive ? (d.pos.live_cfg || {}).card_device : d.pos.card_device) || "";
  const saveDev = (id) => (isLive ? api({ action: "golive_set", set: { card_device: id } }) : api({ action: "save_pos", pos: { card_device: id } }));
  const enabled = (isLive ? (d.pos.live_cfg || {}).card_devices : d.pos.card_devices) || [];
  const saveList = (list) => (isLive ? api({ action: "golive_set", set: { card_devices: list } }) : api({ action: "save_pos", pos: { card_devices: list } }));
  const toggleDev = async (x, on) => { const list = on ? [...enabled.filter((e) => e.id !== x.id), { id: x.id, name: x.name, terminal_id: x.terminal_id }] : enabled.filter((e) => e.id !== x.id); try { await saveList(list); toast(on ? "Ενεργό στο ταμείο: " + x.name : "Αφαιρέθηκε: " + x.name); load(); } catch (e) { toast(e.message, "bad"); } };
  return (
    <Card title={"Τερματικά καρτών (Viva μέσω Wrapp)" + (isLive ? " · LIVE" : " · δοκιμαστικό")} sub="Με «Κάρτα» στο ταμείο/κινητό το ποσό πάει αυτόματα στο τερματικό· η απόδειξη ολοκληρώνεται μόλις πληρωθεί.">
      <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
        {err && <div style={{ color: "#b91c1c" }}>Wrapp: {err}</div>}
        {devs === null ? <div>Φόρτωση…</div> : !devs.length ? <div style={{ opacity: .75 }}>Δεν υπάρχει δηλωμένο τερματικό στη Wrapp.</div> : (
          <div style={{ display: "grid", gap: 6 }}>
            {devs.map((x) => (
              <label key={x.id} style={{ display: "flex", gap: 8, alignItems: "center", border: "1px solid var(--a-line, #e5e7eb)", borderRadius: 10, padding: 8 }}>
                <input type="radio" name="carddev" checked={cur === x.id} onChange={async () => { try { await saveDev(x.id); toast("Προεπιλεγμένο τερματικό: " + x.name); load(); } catch (e) { toast(e.message, "bad"); } }} />
                <span style={{ marginLeft: "auto", order: 2, display: "flex", gap: 4, alignItems: "center", fontSize: 12.5 }} onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" checked={enabled.some((e) => e.id === x.id) || cur === x.id} disabled={cur === x.id} onChange={(e) => toggleDev(x, e.target.checked)} /> στο ταμείο
                </span>
                <span><b>{x.name}</b> · Terminal {x.terminal_id}{x.merchant_id ? " · Merchant " + x.merchant_id : ""}{x.pos_type ? " · " + x.pos_type : ""}</span>
              </label>
            ))}
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
              <input type="radio" name="carddev" checked={!cur} onChange={async () => { await saveDev(null); load(); }} /> Χωρίς τερματικό (η κάρτα καταγράφεται χωρίς σύνδεση)
            </label>
          </div>
        )}
        {cur && <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" checked={!!d.pos.iris_terminal} onChange={async (e) => { try { await api({ action: "save_pos", pos: { iris_terminal: e.target.checked } }); load(); } catch (er) { toast(er.message, "bad"); } }} />
          <span>Και το <b>IRIS</b> μέσω τερματικού (ο πελάτης σκανάρει QR στο τερματικό Viva) <span style={{ opacity: .65 }}>— δοκιμαστικό</span></span>
        </label>}
        <details>
          <summary style={{ cursor: "pointer" }}>+ Δήλωση τερματικού Viva στη Wrapp</summary>
          <div style={{ display: "grid", gap: 8, marginTop: 8, maxWidth: 420 }}>
            <input className="adm-in" placeholder="Όνομα (π.χ. Viva ταμείο)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <input className="adm-in" placeholder="Terminal ID (από την εφαρμογή/λογαριασμό Viva)" value={f.terminal_id} onChange={(e) => setF({ ...f, terminal_id: e.target.value })} />
            <input className="adm-in" placeholder="Merchant ID (Viva)" value={f.merchant_id} onChange={(e) => setF({ ...f, merchant_id: e.target.value })} />
            <button className="adm-btn sm" style={{ justifySelf: "start" }} disabled={busy || !f.terminal_id || !f.merchant_id} onClick={async () => {
              setBusy(true);
              try { await api({ action: "add_pos_device", ...f, pos_type: "viva" }); toast("Δηλώθηκε στη Wrapp"); await fetchDevs(); } catch (e) { toast(e.message, "bad"); }
              setBusy(false);
            }}>Δήλωση</button>
          </div>
        </details>
      </div>
    </Card>
  );
}

// Φορολογικά παραστατικά (απόδειξη 11.1 / ΔΕΠΑ 8.6) κατά Α.1112/2025
function FiscalCard({ d, load, api }) {
  const [is, setIs] = useState(d.issuer || {});
  const [pv, setPv] = useState(d.provider || {});
  const [footer, setFooter] = useState(d.pos.receipt_footer || "Ευχαριστούμε!");
  const [omsgOn, setOmsgOn] = useState(!!d.pos.order_msg_on);
  const [omsg, setOmsg] = useState(d.pos.order_msg || "");
  const [auto, setAuto] = useState(!!d.pos.depa_auto);
  const [rcAuto, setRcAuto] = useState(d.pos.receipt_autoprint !== false);
  const [hand, setHand] = useState(!!d.pos.hand_enabled);
  const [img, setImg] = useState({});
  const show = async () => {
    const get = async (kind) => { const r = await fetch("/api/admin/pos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "preview", kind }) }); if (!r.ok) throw new Error("Αποτυχία προεπισκόπησης"); return URL.createObjectURL(await r.blob()); };
    try { setImg({ receipt: await get("receipt"), depa: await get("depa") }); } catch (e) { toast(e.message, "bad"); }
  };
  useEffect(() => { show(); }, []);
  const F = (k, label, o = {}) => (
    <label style={{ display: "grid", gap: 3, fontSize: 12.5 }}>{label}
      <input className="adm-in" value={(o.src || is)[k] || ""} placeholder={o.ph || ""} onChange={(e) => (o.set || setIs)({ ...(o.src || is), [k]: e.target.value })} />
    </label>
  );
  const save = async () => {
    try { await api({ action: "save_pos", pos: { issuer: is, provider: pv, receipt_footer: footer, order_msg_on: omsgOn, order_msg: omsg, depa_auto: auto, receipt_autoprint: rcAuto, hand_enabled: hand } }); toast("Αποθηκεύτηκε"); await load(); show(); } catch (e) { toast(e.message, "bad"); }
  };
  const test = async (kind) => { try { await api({ action: "fiscal_test", kind }); toast("Στάλθηκε δοκιμαστική εκτύπωση"); } catch (e) { toast(e.message, "bad"); } };
  return (
    <Card title="Φορολογικά παραστατικά — Απόδειξη & ΔΕΠΑ (ΑΑΔΕ)" sub="Μορφή κατά Α.1112/2025: στοιχεία εκδότη, σειρά/αριθμός, ώρα, ΦΠΑ ανά συντελεστή, ΜΑΡΚ, UID, κωδ. αυθεντικοποίησης, QR και στοιχεία παρόχου. Το ΔΕΠΑ δεν δείχνει σύνολο και έχει την υποχρεωτική φράση.">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 8 }}>
        {F("title", "Διακριτικός τίτλος")}
        {F("name", "Επωνυμία")}
        {F("activity", "Δραστηριότητα")}
        {F("address", "Διεύθυνση εγκατάστασης")}
        {F("afm", "ΑΦΜ")}
        {F("doy", "ΔΟΥ")}
        {F("phone", "Τηλέφωνο")}
      </div>
      <div style={{ fontWeight: 700, fontSize: 13, margin: "12px 0 4px" }}>Πάροχος ηλεκτρονικής έκδοσης</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 8 }}>
        {F("name", "Επωνυμία παρόχου", { src: pv, set: setPv })}
        {F("license", "Αρ. άδειας ΥΠΑΗΕΣ", { src: pv, set: setPv, ph: "ζητήστε τον από τη Wrapp" })}
        {F("url", "Ιστότοπος παρόχου", { src: pv, set: setPv })}
        <label style={{ display: "grid", gap: 3, fontSize: 12.5 }}>Υποσέλιδο απόδειξης<input className="adm-in" value={footer} onChange={(e) => setFooter(e.target.value)} /></label>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, fontWeight: 700 }}><input type="checkbox" checked={omsgOn} onChange={(e) => setOmsgOn(e.target.checked)} /> Μήνυμα στο χαρτί παραγγελίας (πακέτο / delivery)</label>
        <label style={{ display: "grid", gap: 3, fontSize: 12.5 }}>Κείμενο μηνύματος (κάθε γραμμή χωριστά · η 1η με μεγάλα γράμματα)<textarea className="adm-in" rows={5} value={omsg} onChange={(e) => setOmsg(e.target.value)} placeholder={"ΚΑΛΗ ΧΡΟΝΙΑ!\nΕυχαριστούμε που μας προτιμήσατε"} /></label>
      </div>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginTop: 10 }}>
        <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Αυτόματη εκτύπωση ΔΕΠΑ για τον πελάτη σε κάθε αποστολή γύρου τραπεζιού
      </label>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginTop: 8 }}>
        <input type="checkbox" checked={rcAuto} onChange={(e) => setRcAuto(e.target.checked)} /> <b>Εκτύπωση απόδειξης σε κάθε πληρωμή</b> — αυτόματα, χωρίς ερώτηση (ταμείο, κινητό, κάρτα, διανομές). Κλειστό = ρωτά αν θα τυπωθεί.
      </label>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginTop: 8 }}>
        <input type="checkbox" checked={hand} onChange={(e) => setHand(e.target.checked)} /> Κουμπί «🤲 ΣΤΟ ΧΕΡΙ» στο ταμείο (πακέτο χωρίς χαρτί παραγγελίας)
      </label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <button className="adm-btn sm" onClick={save}>Αποθήκευση</button>
        <button className="adm-btn sm ghost" onClick={() => test("receipt")}>🖨 Δοκιμή απόδειξης</button>
        <button className="adm-btn sm ghost" onClick={() => test("depa")}>🖨 Δοκιμή ΔΕΠΑ</button>
      </div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 12, alignItems: "flex-start" }}>
        {img.receipt && <figure style={{ margin: 0 }}><figcaption style={{ fontSize: 12, marginBottom: 4 }}>Απόδειξη 11.1</figcaption><img src={img.receipt} alt="" style={{ width: 300, border: "1px solid rgba(127,127,127,.4)", background: "#fff" }} /></figure>}
        {img.depa && <figure style={{ margin: 0 }}><figcaption style={{ fontSize: 12, marginBottom: 4 }}>ΔΕΠΑ 8.6</figcaption><img src={img.depa} alt="" style={{ width: 300, border: "1px solid rgba(127,127,127,.4)", background: "#fff" }} /></figure>}
      </div>
    </Card>
  );
}
