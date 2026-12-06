import { useEffect, useState } from "react";
import { Card, Switch, toast } from "./ui";

// Back office POS: εκτυπωτές & δρομολόγηση ανά κατηγορία ή/και κωδικό είδους, έλεγχος ανοιχτών δελτίων.
async function api(body) {
  const r = await fetch("/api/admin/pos" + (body && body.get ? body.get : ""), body && !body.get ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Σφάλμα");
  return j;
}

export default function PosSettings() {
  const [d, setD] = useState(null);
  const [edit, setEdit] = useState(null);
  const [notes, setNotes] = useState(null);
  const load = async () => { try { setD(await api()); } catch (e) { toast(e.message, "bad"); } };
  useEffect(() => { load(); }, []);
  if (!d) return <Card title="POS">Φόρτωση…</Card>;
  const catName = (id) => (d.cats.find((c) => c.id === id) || { name: id }).name;

  async function save() {
    try { await api({ action: "save_printer", printer: edit }); setEdit(null); toast("Αποθηκεύτηκε"); load(); } catch (e) { toast(e.message, "bad"); }
  }
  async function checkNotes() {
    try { const j = await api({ get: "?notes=1" }); setNotes(j.notes || []); if (j.notesErr) toast(j.notesErr, "bad"); } catch (e) { toast(e.message, "bad"); }
  }
  const inp = { width: "100%" };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <Card title="POS · ασύρματη παραγγελιοληψία" sub="Οθόνη σερβιτόρου: pos.psitopoleiopapachristou.gr — σύνδεση με τους χρήστες των Κρατήσεων.">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", fontSize: 14 }}>
          <span>Πάροχος παραστατικών: <b>Wrapp</b> {d.wrapp.staging ? <span style={{ color: "#b45309" }}>· ΔΟΚΙΜΑΣΤΙΚΟ περιβάλλον (staging)</span> : <span style={{ color: "#15803d" }}>· πραγματικός λογαριασμός</span>}</span>
          {!d.wrapp.staging && (
            <Switch checked={!!d.pos.live} label="Έκδοση πραγματικών δελτίων/αποδείξεων από το POS" onChange={async (v) => {
              if (v && !confirm("Το POS θα εκδίδει ΠΡΑΓΜΑΤΙΚΑ δελτία παραγγελίας και αποδείξεις στο myDATA. Συνέχεια;")) return;
              try { await api({ action: "save_pos", pos: { live: v } }); load(); } catch (e) { toast(e.message, "bad"); }
            }} />
          )}
        </div>
      </Card>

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
            <Switch checked={edit.active !== false} label="Ενεργός" onChange={(v) => setEdit({ ...edit, active: v })} />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="adm-btn" onClick={save}>Αποθήκευση</button>
            <button className="adm-btn ghost" onClick={() => setEdit(null)}>Άκυρο</button>
            {edit.id && <button className="adm-btn ghost" style={{ marginLeft: "auto", color: "#b91c1c" }} onClick={async () => { if (!confirm("Διαγραφή εκτυπωτή;")) return; try { await api({ action: "delete_printer", id: edit.id }); setEdit(null); load(); } catch (e) { toast(e.message, "bad"); } }}>Διαγραφή</button>}
          </div>
        </Card>
      )}

      <Card title="Ασφάλεια · ανοιχτά δελτία παραγγελίας" sub="Κάθε δελτίο πρέπει να κλείσει με απόδειξη μέσα σε 24 ώρες — αλλιώς ο πάροχος σταματά όλη τη διαβίβαση.">
        <button className="adm-btn sm" onClick={checkNotes}>Έλεγχος τώρα</button>
        {notes && (notes.length === 0
          ? <div style={{ marginTop: 10, color: "#15803d", fontWeight: 700 }}>✓ Κανένα ανοιχτό δελτίο</div>
          : <div style={{ marginTop: 10 }}>{notes.map((n) => <div key={n.id} style={{ color: n.age_h > 12 ? "#b91c1c" : "inherit" }}>ΜΑΡΚ {n.mark} · {n.age_h} ώρες</div>)}</div>)}
      </Card>

      <Card title="Πράκτορας εκτυπώσεων (υπολογιστής Windows στο μαγαζί)" sub="Παίρνει τα δελτία από το cloud και τα στέλνει στους εκτυπωτές μέσω δικτύου. Δεν χρειάζεται εγκατάσταση.">
        {!d.agent.key ? (
          <button className="adm-btn" onClick={async () => { try { await api({ action: "agent_key" }); load(); } catch (e) { toast(e.message, "bad"); } }}>Δημιουργία πράκτορα</button>
        ) : (
          <div style={{ display: "grid", gap: 8, fontSize: 14 }}>
            <div>Κατάσταση: {d.agent.seen && Date.now() - new Date(d.agent.seen).getTime() < 30000
              ? <b style={{ color: "#15803d" }}>● σε λειτουργία</b>
              : <b style={{ color: "#b91c1c" }}>● εκτός{d.agent.seen ? " (τελευταία " + new Date(d.agent.seen).toLocaleString("el-GR") + ")" : ""}</b>}</div>
            <ol style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
              <li>Στον υπολογιστή του μαγαζιού κατέβασε: <a className="adm-btn sm" href={"/api/pos-agent?script=1&key=" + encodeURIComponent(d.agent.key)}>⬇ Πρόγραμμα εκτυπώσεων</a></li>
              <li>Δεξί κλικ στο αρχείο → <b>«Run with PowerShell»</b>. Μένει ανοιχτό ένα παράθυρο — μην το κλείνεις.</li>
              <li>Βάλε την <b>IP του εκτυπωτή</b> παραπάνω (Επεξεργασία). Τη βρίσκεις τυπώνοντας «self-test»: κλειστός εκτυπωτής, κράτα πατημένο το FEED και άναψέ τον.</li>
            </ol>
            <button className="adm-btn ghost sm" style={{ justifySelf: "start" }} onClick={async () => { if (!confirm("Νέο κλειδί; Το παλιό πρόγραμμα θα σταματήσει να δουλεύει.")) return; await api({ action: "agent_key" }); load(); }}>Νέο κλειδί</button>
          </div>
        )}
      </Card>

      <Card title="Τελευταίες εκτυπώσεις (ουρά)" right={<button className="adm-btn ghost sm" onClick={load}>Ανανέωση</button>}>
        {d.jobs.length ? d.jobs.map((j) => (
          <div key={j.id} style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center", padding: "3px 0" }}>
            <span>#{j.id} · {j.kind} · {j.title} · <b style={{ color: j.status === "done" ? "#15803d" : j.status === "error" ? "#b91c1c" : "inherit" }}>{{ queued: "σε αναμονή", printing: "τυπώνεται", done: "τυπώθηκε", error: "σφάλμα" }[j.status] || j.status}</b>{j.error ? " — " + j.error : ""} · {new Date(j.created_at).toLocaleString("el-GR")}</span>
            {j.status === "error" && <button className="adm-btn ghost sm" onClick={async () => { await api({ action: "retry_job", id: j.id }); load(); }}>Ξανά</button>}
          </div>)) : <div style={{ color: "var(--a-mute)" }}>Καμία.</div>}
      </Card>
    </div>
  );
}
