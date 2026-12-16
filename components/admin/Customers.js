import { useEffect, useState } from "react";
import { Card, toast } from "./ui";

// Πελάτες online παραγγελιών (φτιάχνονται αυτόματα από το τηλέφωνο ή με λογαριασμό)
const eur = (c) => ((c || 0) / 100).toFixed(2).replace(".", ",") + " €";
const day = (iso) => (iso ? new Date(iso).toLocaleDateString("el-GR", { timeZone: "Europe/Athens" }) : "—");

export default function Customers() {
  const [q, setQ] = useState("");
  const [list, setList] = useState(null);
  const [sel, setSel] = useState(null);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    const t = setTimeout(() => {
      fetch("/api/admin/customers?q=" + encodeURIComponent(q)).then((r) => r.json()).then((j) => setList(j.customers || [])).catch(() => setList([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  function exportData() {
    const blob = new Blob([JSON.stringify(sel, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `pelatis_${sel.customer.phone || sel.customer.id}.json`; a.click();
  }
  async function erase() {
    if (!window.confirm(`Διαγραφή των στοιχείων του πελάτη «${sel.customer.name || sel.customer.phone}»;\nΟι παραγγελίες μένουν ανώνυμες για τα λογιστικά. Δεν αναιρείται.`)) return;
    const r = await fetch("/api/admin/customers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: sel.customer.id, action: "erase" }) });
    if (r.ok) { toast("✓ Τα στοιχεία του πελάτη διαγράφηκαν"); setSel(null); setQ(q + " "); setTimeout(() => setQ(q), 50); } else toast("Απέτυχε", "bad");
  }


  async function open(id) {
    const j = await (await fetch("/api/admin/customers?id=" + id)).json();
    setSel(j); setNotes(j.customer?.notes || "");
  }
  async function saveNotes() {
    const r = await fetch("/api/admin/customers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: sel.customer.id, notes }) });
    if (r.ok) toast("✓ Η σημείωση αποθηκεύτηκε"); else toast("Απέτυχε", "bad");
  }

  return (
    <div className="adm-grid" style={{ gridTemplateColumns: "minmax(0,1.2fr) minmax(0,1fr)", alignItems: "start" }}>
      <Card title={list ? `Πελάτες (${list.length})` : "Πελάτες"}>
        <input className="adm-in" style={{ width: "100%", marginBottom: 10 }} placeholder="Αναζήτηση: όνομα, τηλέφωνο, email…" value={q} onChange={(e) => setQ(e.target.value)} />
        {!list && <p style={{ opacity: 0.6 }}>Φόρτωση…</p>}
        {list && list.length === 0 && <p style={{ fontSize: 13, color: "var(--a-mute)" }}>Δεν υπάρχουν πελάτες ακόμα. Δημιουργούνται αυτόματα με την πρώτη online παραγγελία.</p>}
        {list && list.map((c) => (
          <div key={c.id} className="adm-li" style={{ cursor: "pointer", background: sel?.customer?.id === c.id ? "rgba(221,167,162,.08)" : undefined, borderRadius: 8, padding: "9px 8px" }} onClick={() => open(c.id)}>
            <span>
              <b>{c.name || "—"}</b> {c.has_account && <span className="adm-pill ok" style={{ fontSize: 10.5 }}>λογαριασμός</span>}
              <div style={{ fontSize: 12.5, color: "var(--a-mute)" }}>{c.phone}{c.email ? " · " + c.email : ""}</div>
            </span>
            <span style={{ textAlign: "right", fontSize: 13 }}>
              <b>{c.orders_count}</b> παρ. · {eur(c.total_cents)}
              <div style={{ fontSize: 12, color: "var(--a-mute)" }}>τελευταία {day(c.last_order_at)}</div>
            </span>
          </div>
        ))}
      </Card>

      {sel && sel.customer && (
        <Card title={sel.customer.name || sel.customer.phone} sub={`Πελάτης από ${day(sel.customer.created_at)}${sel.customer.has_account ? " · έχει λογαριασμό" : ""}`}>
          <div className="adm-row" style={{ gap: 8, marginBottom: 10 }}>
            <a className="adm-btn sm" href={"tel:" + sel.customer.phone}>☎ {sel.customer.phone}</a>
            {sel.customer.email && <a className="adm-btn ghost sm" href={"mailto:" + sel.customer.email}>✉ {sel.customer.email}</a>}
          </div>
          {(sel.customer.addresses || []).map((a, i) => <div key={i} style={{ fontSize: 13.5 }}>📍 {a.street} {a.number}{a.area ? ", " + a.area : ""}{a.floor ? ` · όρ. ${a.floor}` : ""}{a.bell ? ` · ${a.bell}` : ""}</div>)}
          <label className="adm-lbl" style={{ marginTop: 12 }}>Σημειώσεις καταστήματος (δεν τις βλέπει ο πελάτης)
            <textarea className="adm-in" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={saveNotes} placeholder="π.χ. χτυπάτε το 2ο κουδούνι, προτιμά τραπέζι έξω" />
            <span style={{ fontSize: 11.5, color: "var(--a-mute)" }}>Μη γράφεις εδώ στοιχεία υγείας (π.χ. αλλεργίες) — είναι ευαίσθητα δεδομένα. Αλλεργίες σημειώνονται μόνο στα σχόλια της συγκεκριμένης παραγγελίας.</span>
          </label>
          <div className="adm-row" style={{ marginTop: 10, gap: 8 }}>
            <button className="adm-btn ghost sm" onClick={exportData}>⬇ Εξαγωγή στοιχείων (αίτημα πρόσβασης)</button>
            <button className="adm-btn danger sm" onClick={erase}>Διαγραφή πελάτη (αίτημα διαγραφής)</button>
          </div>
          <h4 style={{ margin: "16px 0 6px", fontSize: 14 }}>Παραγγελίες ({sel.orders.length})</h4>
          {sel.orders.map((o) => (
            <div key={o.id} className="adm-li">
              <span style={{ fontSize: 13 }}><b>#{o.code}</b> · {day(o.created_at)} · {o.items.map((l) => `${l.qty}× ${l.name}`).join(", ")}</span>
              <b style={{ whiteSpace: "nowrap" }}>{eur(o.total_cents)}</b>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
