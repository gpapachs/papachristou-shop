import { useEffect, useState } from "react";
import { Card, toast } from "./ui";

// Πελάτες (online παραγγελίες + εισαγωγή FastOrder): λίστα, καρτέλα πελάτη σε παράθυρο με επεξεργασία
const eur = (c) => ((c || 0) / 100).toFixed(2).replace(".", ",") + " €";
const day = (iso) => (iso ? new Date(iso).toLocaleDateString("el-GR", { timeZone: "Europe/Athens" }) : "—");
const inp = { padding: "8px 10px", borderRadius: 9, border: "1px solid #cbd5e1", fontSize: 14, width: "100%", boxSizing: "border-box", background: "#fff", color: "#111827" };
const cbox = (c, bg) => ({ background: bg || "#fff", border: "1px solid #e5e7eb", borderTop: `5px solid ${c}`, borderRadius: 12, padding: 14 });
const H = ({ c, children }) => <div style={{ fontWeight: 900, color: c, marginBottom: 8, fontSize: 15 }}>{children}</div>;
const L = ({ t, children }) => <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 700, color: "#475569" }}>{t}{children}</label>;
const ST = { new: ["Νέα", "#b45309"], accepted: ["Σε ετοιμασία", "#1d4ed8"], ready: ["Έτοιμη", "#0f766e"], out: ["Στον δρόμο", "#7c3aed"], done: ["Ολοκληρώθηκε", "#15803d"], cancelled: ["Ακυρώθηκε", "#b91c1c"] };

export default function Customers() {
  const [q, setQ] = useState("");
  const [list, setList] = useState(null);
  const [sel, setSel] = useState(null);

  const load = () => fetch("/api/admin/customers?q=" + encodeURIComponent(q)).then((r) => r.json()).then((j) => setList(j.customers || [])).catch(() => setList([]));
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [q]);

  async function open(id) {
    const j = await (await fetch("/api/admin/customers?id=" + id)).json();
    if (j.customer) setSel(j); else toast(j.error || "Δεν βρέθηκε", "bad");
  }

  return (
    <>
      <Card title={list ? `Πελάτες (${list.length}${list.length === 200 ? "+" : ""})` : "Πελάτες"} sub="Πάτα έναν πελάτη για την καρτέλα του — εκεί αλλάζεις στοιχεία, διευθύνσεις και σημειώσεις.">
        <input className="adm-in" style={{ width: "100%", marginBottom: 10 }} placeholder="Αναζήτηση: όνομα, τηλέφωνο, email…" value={q} onChange={(e) => setQ(e.target.value)} />
        {!list && <p style={{ opacity: 0.6 }}>Φόρτωση…</p>}
        {list && list.length === 0 && <p style={{ fontSize: 13, color: "var(--a-mute)" }}>Δεν βρέθηκαν πελάτες.</p>}
        {list && list.map((c) => (
          <div key={c.id} className="adm-li" style={{ cursor: "pointer", borderRadius: 8, padding: "9px 8px" }} onClick={() => open(c.id)}>
            <span>
              <b>{c.name || "—"}</b> {c.has_account && <span className="adm-pill ok" style={{ fontSize: 10.5 }}>λογαριασμός</span>}
              <div style={{ fontSize: 12.5, color: "var(--a-mute)" }}>{c.phone}{c.email ? " · " + c.email : ""}{(c.addresses || [])[0] ? " · 📍 " + [c.addresses[0].street, c.addresses[0].number].filter(Boolean).join(" ") : ""}</div>
            </span>
            <span style={{ textAlign: "right", fontSize: 13 }}>
              <b>{c.orders_count || 0}</b> παρ. · {eur(c.total_cents)}
              <div style={{ fontSize: 12, color: "var(--a-mute)" }}>τελευταία {day(c.last_order_at)}</div>
            </span>
          </div>
        ))}
      </Card>
      {sel && <CustomerDialog data={sel} onClose={() => setSel(null)} onSaved={() => { load(); open(sel.customer.id); }} onErased={() => { setSel(null); load(); }} />}
    </>
  );
}

function CustomerDialog({ data, onClose, onSaved, onErased }) {
  const c0 = data.customer;
  const [f, setF] = useState(() => ({ name: c0.name || "", phone: c0.phone || "", email: c0.email || "", notes: c0.notes || "", addresses: (c0.addresses || []).map((a) => ({ ...a })) }));
  const [busy, setBusy] = useState(false);
  const [mapI, setMapI] = useState(0);
  const dirty = JSON.stringify(f) !== JSON.stringify({ name: c0.name || "", phone: c0.phone || "", email: c0.email || "", notes: c0.notes || "", addresses: (c0.addresses || []).map((a) => ({ ...a })) });
  const orders = data.orders || [];
  const spent = orders.filter((o) => o.status !== "cancelled").reduce((a, o) => a + (o.total_cents || 0), 0);
  const setA = (i, k, v) => setF({ ...f, addresses: f.addresses.map((a, j) => (j === i ? { ...a, [k]: v } : a)) });

  async function save() {
    setBusy(true);
    try {
      const r = await fetch("/api/admin/customers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c0.id, action: "save", customer: f }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Απέτυχε");
      toast("✓ Ο πελάτης αποθηκεύτηκε"); onSaved();
    } catch (e) { toast(e.message, "bad"); }
    setBusy(false);
  }
  function exportData() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `pelatis_${c0.phone || c0.id}.json`; a.click();
  }
  async function erase() {
    if (!window.confirm(`Διαγραφή των στοιχείων του πελάτη «${c0.name || c0.phone}»;\nΟι παραγγελίες μένουν ανώνυμες για τα λογιστικά. Δεν αναιρείται.`)) return;
    const r = await fetch("/api/admin/customers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c0.id, action: "erase" }) });
    if (r.ok) { toast("✓ Τα στοιχεία του πελάτη διαγράφηκαν"); onErased(); } else toast("Απέτυχε", "bad");
  }
  const close = () => { if (!dirty || window.confirm("Υπάρχουν αλλαγές που δεν αποθηκεύτηκαν. Κλείσιμο;")) onClose(); };

  return (
    <div onClick={close} style={{ position: "fixed", inset: 0, background: "rgba(17,24,39,.55)", zIndex: 90, display: "grid", placeItems: "center", padding: 12 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#f8fafc", color: "#111827", borderRadius: 16, padding: 18, width: "min(920px,100%)", maxHeight: "92vh", overflow: "auto", display: "grid", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ fontSize: 21, fontWeight: 900, flex: 1 }}>👤 {f.name || c0.phone} <span style={{ fontSize: 13.5, color: "#6b7280", fontWeight: 600 }}>· πελάτης από {day(c0.created_at)}{c0.has_account ? " · έχει λογαριασμό" : ""}</span></div>
          <button onClick={save} disabled={busy || !dirty} style={{ padding: "10px 16px", borderRadius: 10, border: 0, background: dirty ? "#15803d" : "#94a3b8", color: "#fff", fontWeight: 800, fontSize: 15 }}>{busy ? "…" : "💾 Αποθήκευση"}</button>
          <button onClick={close} style={{ padding: "10px 14px", borderRadius: 10, border: "1px solid #d1d5db", background: "#fff", fontWeight: 800 }}>✕</button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 10 }}>
          {[["Παραγγελίες", String(Math.max(c0.orders_count || 0, orders.length)), "σύνολο", "#1d4ed8", "#eff6ff"], ["Αξία", eur(Math.max(c0.total_cents || 0, spent)), "συνολικά", "#15803d", "#f0fdf4"], ["Μέσος όρος", eur((Math.max(c0.total_cents || 0, spent)) / Math.max(1, Math.max(c0.orders_count || 0, orders.length))), "ανά παραγγελία", "#7c3aed", "#faf5ff"], ["Τελευταία", day(c0.last_order_at), "παραγγελία", "#b45309", "#fffbeb"]].map(([l, v, sub, col, bg]) => (
            <div key={l} style={{ background: bg, border: `1px solid ${col}33`, borderLeft: `6px solid ${col}`, borderRadius: 12, padding: "10px 12px" }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: col, textTransform: "uppercase" }}>{l}</div>
              <div style={{ fontSize: 21, fontWeight: 900, color: col }}>{v}</div>
              <div style={{ fontSize: 12, color: "#6b7280" }}>{sub}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 12 }}>
          <div style={cbox("#1d4ed8", "#f8faff")}>
            <H c="#1d4ed8">📇 Στοιχεία</H>
            <div style={{ display: "grid", gap: 8 }}>
              <L t="Όνομα"><input style={inp} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></L>
              <L t="Τηλέφωνο"><div style={{ display: "flex", gap: 6 }}><input style={inp} inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /><a className="adm-btn sm" href={"tel:" + f.phone} style={{ whiteSpace: "nowrap" }}>☎</a></div></L>
              <L t="Email"><input style={inp} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></L>
            </div>
          </div>
          <div style={cbox("#b45309", "#fffdf7")}>
            <H c="#b45309">📝 Σημειώσεις καταστήματος</H>
            <textarea style={{ ...inp, minHeight: 96 }} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="π.χ. χτυπάτε το 2ο κουδούνι, προτιμά τραπέζι έξω" />
            <div style={{ fontSize: 11.5, color: "#6b7280", marginTop: 4 }}>Δεν τις βλέπει ο πελάτης. Μη γράφεις στοιχεία υγείας (π.χ. αλλεργίες) — αυτά μόνο στα σχόλια της παραγγελίας.</div>
          </div>
        </div>

        <div style={cbox("#0f766e", "#f6fffd")}>
          <div style={{ display: "flex", alignItems: "center" }}><H c="#0f766e">📍 Διευθύνσεις ({f.addresses.length})</H><span style={{ flex: 1 }} />
            <button className="adm-btn ghost sm" onClick={() => setF({ ...f, addresses: [...f.addresses, { street: "", number: "", area: "", floor: "", bell: "", notes: "" }] })}>+ Διεύθυνση</button></div>
          {!f.addresses.length && <div style={{ color: "#6b7280", fontSize: 13.5 }}>Καμία διεύθυνση.</div>}
          {f.addresses.length > 0 && <AddrMap a={f.addresses[Math.min(mapI, f.addresses.length - 1)]} />}
          {f.addresses.length > 1 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "6px 0" }}>{f.addresses.map((a, i) => <button key={i} className={"adm-btn sm " + (i === mapI ? "" : "ghost")} onClick={() => setMapI(i)}>🗺 {[a.street, a.number].filter(Boolean).join(" ") || "—"}</button>)}</div>}
          {f.addresses.map((a, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 0.7fr 1.3fr 1fr 1.2fr auto", gap: 6, padding: "8px 0", borderTop: i ? "1px solid #e2e8f0" : 0, alignItems: "end" }}>
              <L t="Οδός"><input style={inp} value={a.street || ""} onChange={(e) => setA(i, "street", e.target.value)} /></L>
              <L t="Αρ."><input style={inp} value={a.number || ""} onChange={(e) => setA(i, "number", e.target.value)} /></L>
              <L t="Περιοχή"><input style={inp} value={a.area || ""} onChange={(e) => setA(i, "area", e.target.value)} /></L>
              <L t="Όροφος"><input style={inp} value={a.floor || ""} onChange={(e) => setA(i, "floor", e.target.value)} /></L>
              <L t="Κουδούνι"><input style={inp} value={a.bell || ""} onChange={(e) => setA(i, "bell", e.target.value)} /></L>
              <button className="adm-btn ghost sm" title="Αφαίρεση" onClick={() => setF({ ...f, addresses: f.addresses.filter((_, j) => j !== i) })}>🗑</button>
              <div style={{ gridColumn: "1/-1" }}><input style={inp} placeholder="Οδηγίες (π.χ. δίπλα στο φαρμακείο)" value={a.notes || ""} onChange={(e) => setA(i, "notes", e.target.value)} /></div>
            </div>
          ))}
        </div>

        <OrdersBox title="🧾 Online παραγγελίες" c="#7c3aed" bg="#faf7ff" rows={orders.map((o) => ({ key: "o" + o.id, no: "#" + o.code, at: o.created_at, total: o.total_cents, cancelled: o.status === "cancelled", o }))}
          empty={c0.orders_count ? `Καμία online παραγγελία (τα ${c0.orders_count} παραγγελίες / ${eur(c0.total_cents)} είναι από το FastOrder).` : "Καμία online παραγγελία."}
          detail={(r) => { const o = r.o; const st = ST[o.status] || [o.status, "#64748b"]; return (<>
            <div style={{ marginBottom: 6 }}><span style={{ color: st[1], fontWeight: 800 }}>{st[0]}</span> · {o.method === "delivery" ? "🛵 Διανομή" : "🛍 Παραλαβή"} · {o.payment === "card" ? "💳 Κάρτα" : "💶 Μετρητά"}{o.receipt && o.receipt.mark ? ` · ΜΑΡΚ ${o.receipt.mark}` : ""}</div>
            {(o.items || []).map((l, i) => <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderTop: i ? "1px dashed #e5e7eb" : 0 }}><span><b>{l.qty}×</b> {l.name}{(l.options || l.extras || []).map((e, j) => <div key={j} style={{ color: "#6b7280", paddingLeft: 22, fontSize: 12.5 }}>+ {e.name || e}</div>)}</span><span>{eur(l.total_cents)}</span></div>)}
            {o.delivery_fee_cents > 0 && <div style={{ display: "flex", justifyContent: "space-between" }}><span>Κόστος διανομής</span><span>{eur(o.delivery_fee_cents)}</span></div>}
            {o.notes && <div style={{ marginTop: 4, color: "#92400e" }}>📝 {o.notes}</div>}
          </>); }} />

        <OrdersBox title="☎ Τηλεφωνικές / ταμείου" c="#be185d" bg="#fff7fb" rows={(data.phone_orders || []).map((t) => ({ key: "t" + t.id, no: t.no ? "#" + t.no : "#" + t.id, at: t.at, total: t.total_cents, cancelled: t.status === "void", t }))}
          empty="Καμία τηλεφωνική παραγγελία με αυτό το τηλέφωνο."
          detail={(r) => { const t = r.t; return (<>
            <div style={{ marginBottom: 6 }}>{t.type === "delivery" ? "🛵 Διανομή" : "🛍 Παραλαβή"} · {t.status === "closed" ? <b style={{ color: "#15803d" }}>Ολοκληρώθηκε</b> : t.status === "void" ? <b style={{ color: "#b91c1c" }}>Ακυρώθηκε</b> : <b style={{ color: "#b45309" }}>Ανοιχτή</b>}{t.payment ? " · " + ({ cash: "💶 Μετρητά", card: "💳 Κάρτα", iris: "IRIS" }[t.payment] || t.payment) : ""}{t.waiter ? " · " + t.waiter : ""}{t.marks.length ? " · ΜΑΡΚ " + t.marks.join(", ") : ""}</div>
            {t.address && <div style={{ color: "#6b7280" }}>📍 {t.address}</div>}
            {t.items.length ? t.items.map((l, i) => <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderTop: i ? "1px dashed #e5e7eb" : 0 }}><span><b>{l.qty}×</b> {l.name}{l.extras.map((e, j) => <div key={j} style={{ color: "#6b7280", paddingLeft: 22, fontSize: 12.5 }}>+ {e}</div>)}</span><span>{eur(l.total_cents)}</span></div>) : <div style={{ color: "#6b7280" }}>Δεν κόπηκε απόδειξη — δεν υπάρχουν γραμμές.</div>}
            {t.note && <div style={{ marginTop: 4, color: "#92400e" }}>📝 {t.note}</div>}
          </>); }} />

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <button className="adm-btn ghost sm" onClick={exportData}>⬇ Εξαγωγή στοιχείων (αίτημα πρόσβασης)</button>
          <button className="adm-btn danger sm" onClick={erase}>Διαγραφή πελάτη (αίτημα διαγραφής)</button>
        </div>
      </div>
    </div>
  );
}

// Χάρτης διεύθυνσης (πόλη προεπιλογή: Τρίκαλα)
function AddrMap({ a }) {
  const q = [[a.street, a.number].filter(Boolean).join(" "), a.area, /τρ[ιί]καλ/i.test(a.area || "") ? "" : "Τρίκαλα"].filter(Boolean).join(", ");
  if (!a.street) return null;
  const src = a.lat && a.lng ? `https://maps.google.com/maps?q=${a.lat},${a.lng}&z=17&output=embed` : `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=17&output=embed`;
  return (
    <div style={{ margin: "6px 0 10px" }}>
      <iframe title="Χάρτης" src={src} style={{ width: "100%", height: 260, border: 0, borderRadius: 10 }} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
      <a href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q)} target="_blank" rel="noreferrer" style={{ fontSize: 12.5 }}>Άνοιγμα στους χάρτες ↗</a>
    </div>
  );
}

// Λίστα παραγγελιών: μόνο αριθμός · ημερομηνία · ποσό — πάτημα ανοίγει τις λεπτομέρειες
function OrdersBox({ title, c, bg, rows, detail, empty }) {
  const [open, setOpen] = useState(null);
  const sum = rows.filter((r) => !r.cancelled).reduce((a, r) => a + (r.total || 0), 0);
  return (
    <div style={cbox(c, bg)}>
      <div style={{ display: "flex", alignItems: "baseline" }}><H c={c}>{title} ({rows.length})</H><span style={{ flex: 1 }} /><b style={{ color: c }}>{eur(sum)}</b></div>
      {!rows.length && <div style={{ color: "#6b7280", fontSize: 13.5 }}>{empty}</div>}
      {rows.map((r) => (
        <div key={r.key} style={{ borderTop: "1px solid #e5e7eb" }}>
          <div onClick={() => setOpen(open === r.key ? null : r.key)} style={{ display: "flex", gap: 10, padding: "8px 2px", cursor: "pointer", fontSize: 14, opacity: r.cancelled ? 0.55 : 1, textDecoration: r.cancelled ? "line-through" : "none" }}>
            <b style={{ minWidth: 64 }}>{r.no}</b>
            <span style={{ flex: 1, color: "#475569" }}>{r.at ? new Date(r.at).toLocaleString("el-GR", { timeZone: "Europe/Athens", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"}</span>
            <b style={{ fontVariantNumeric: "tabular-nums" }}>{eur(r.total)}</b>
            <span style={{ color: c, width: 14 }}>{open === r.key ? "▾" : "▸"}</span>
          </div>
          {open === r.key && <div style={{ background: "#fff", border: `1px solid ${c}33`, borderRadius: 10, padding: 10, margin: "0 0 8px", fontSize: 13.5 }}>{detail(r)}</div>}
        </div>
      ))}
    </div>
  );
}
