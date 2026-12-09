import { useEffect, useState } from "react";
import { Icon, toast } from "./ui";
import { OrdersTable } from "./OrdersBoard";

// Ιστορικό online παραγγελιών: αναζήτηση με πελάτη, ημερομηνίες από–έως, κατάσταση, τρόπο, πληρωμή.
const eur = (c) => (c / 100).toFixed(2).replace(".", ",") + " €";
const day = (d) => d.toLocaleDateString("en-CA", { timeZone: "Europe/Athens" });
const shift = (n) => day(new Date(Date.now() + n * 864e5));
const PRESETS = [["Σήμερα", 0, 0], ["Χθες", -1, -1], ["7 μέρες", -6, 0], ["30 μέρες", -29, 0], ["90 μέρες", -89, 0]];

export default function OrdersHistory() {
  const [from, setFrom] = useState(shift(-6));
  const [to, setTo] = useState(shift(0));
  const [q, setQ] = useState("");
  const [st, setSt] = useState("all");
  const [method, setMethod] = useState("all");
  const [pay, setPay] = useState("all");
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);

  async function load(f = from, t = to) {
    setBusy(true);
    try {
      const r = await fetch(`/api/admin/orders?from=${f}&to=${t}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setD(j);
    } catch (e) { toast("Δεν φορτώθηκε το ιστορικό: " + e.message, "bad"); }
    setBusy(false);
  }
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  async function act(o, body, msg) {
    try {
      const r = await fetch("/api/admin/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: o.id, ...body }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      if (msg) toast(msg);
      load();
      return j.order;
    } catch (e) { toast("Απέτυχε: " + e.message, "bad"); }
  }
  const open = (o, extra) => { const w = window.open(`/admin/print?id=${o.id}${extra}`, "_blank", "width=460,height=820"); if (!w) toast("Ο browser μπλόκαρε το παράθυρο.", "bad"); };
  const print = (o) => open(o, `&auto=1${o.printed_at ? "&copy=" + encodeURIComponent("ΕΠΑΝΕΚΤΥΠΩΣΗ") : ""}`);
  const pdf = (o) => open(o, "&pdf=1&auto=1");

  const norm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const term = norm(q.trim());
  const digits = q.replace(/\D/g, "");
  const rows = ((d && d.orders) || []).filter((o) =>
    (!term || norm(o.name).includes(term) || norm(o.code).includes(term) || (digits.length >= 3 && String(o.phone || "").replace(/\D/g, "").includes(digits)) || norm(o.address && o.address.street).includes(term) || norm(o.email).includes(term))
    && (st === "all" || (st === "pending" ? !["done", "cancelled"].includes(o.status) : o.status === st))
    && (method === "all" || o.method === method)
    && (pay === "all" || o.payment === pay)
  );
  const valid = rows.filter((o) => o.status !== "cancelled");
  const sum = valid.reduce((n, o) => n + o.total_cents, 0);
  const refunds = rows.filter((o) => o.refund && o.refund.viva).reduce((n, o) => n + (o.refund.amount_cents || o.total_cents), 0);

  function csv() {
    const H = ["Παραγγελία", "Ημερομηνία", "Ώρα", "Πελάτης", "Τηλέφωνο", "Email", "Τρόπος", "Διεύθυνση", "Πληρωμή", "Κατάσταση", "Ποσό", "Απόδειξη", "Επιστροφή"];
    const cell = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const L = { new: "Νέα", accepted: "Σε ετοιμασία", ready: "Έτοιμη", out: "Στον δρόμο", done: "Ολοκληρώθηκε", cancelled: "Ακυρώθηκε" };
    const lines = [H.join(";")].concat(rows.map((o) => {
      const dt = new Date(o.created_at);
      const a = o.address || {};
      return [o.code, dt.toLocaleDateString("el-GR", { timeZone: "Europe/Athens" }), dt.toLocaleTimeString("el-GR", { timeZone: "Europe/Athens", hour: "2-digit", minute: "2-digit" }), o.name, o.phone, o.email,
        o.method === "delivery" ? "Διανομή" : "Παραλαβή", o.method === "delivery" ? `${a.street || ""} ${a.number || ""}${a.area ? ", " + a.area : ""}` : "", o.payment === "card" ? "Κάρτα" : "Μετρητά",
        L[o.status] || o.status, (o.total_cents / 100).toFixed(2).replace(".", ","), o.receipt && o.receipt.mark ? `${o.receipt.series} ${o.receipt.num}` : "", o.refund && o.refund.viva ? "Ναι" : ""].map(cell).join(";");
    }));
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `paraggelies_${from}_${to}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  return (
    <div className="ob">
      <header className="ob-head">
        <div><h2><span className="ob-hi"><Icon name="clock" size={18} /></span>Ιστορικό παραγγελιών</h2><small style={{ textTransform: "none" }}>Αναζήτηση σε όλες τις online παραγγελίες</small></div>
        <div className="ob-tools"><button className="ob-tb" onClick={csv} disabled={!rows.length}>⬇ Excel (CSV)</button></div>
      </header>

      <div className="ob-filters">
        <div className="ob-presets">{PRESETS.map(([l, a, b]) => <button key={l} className={from === shift(a) && to === shift(b) ? "on" : ""} onClick={() => { const f = shift(a), t = shift(b); setFrom(f); setTo(t); load(f, t); }}>{l}</button>)}</div>
        <label>Από<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>Έως<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        <button className="ob-b green" style={{ width: "auto" }} onClick={() => load()} disabled={busy}>{busy ? "…" : "🔍 Αναζήτηση"}</button>
      </div>
      <div className="ob-search">
        <span className="ob-sw"><Icon name="search" size={16} /><input placeholder="Πελάτης: όνομα, τηλέφωνο, email, διεύθυνση ή #παραγγελία" value={q} onChange={(e) => setQ(e.target.value)} /></span>
        <select value={st} onChange={(e) => setSt(e.target.value)}><option value="all">Όλες οι καταστάσεις</option><option value="pending">Εκκρεμείς</option><option value="done">Ολοκληρωμένες</option><option value="cancelled">Ακυρωμένες</option></select>
        <select value={method} onChange={(e) => setMethod(e.target.value)}><option value="all">Διανομή & παραλαβή</option><option value="delivery">Μόνο διανομή</option><option value="pickup">Μόνο παραλαβή</option></select>
        <select value={pay} onChange={(e) => setPay(e.target.value)}><option value="all">Όλες οι πληρωμές</option><option value="card">Κάρτα</option><option value="cash">Μετρητά</option></select>
      </div>

      <div className="ob-kpis">
        <div className="ob-kpi am"><span className="ob-ki"><Icon name="receipt" size={16} /></span><div><small>Παραγγελίες</small><b>{valid.length}</b></div></div>
        <div className="ob-kpi or"><span className="ob-ki"><Icon name="euro" size={16} /></span><div><small>Τζίρος</small><b>{eur(sum)}</b></div></div>
        <div className="ob-kpi gd"><span className="ob-ki"><Icon name="trend" size={16} /></span><div><small>Μέση παραγγελία</small><b>{eur(valid.length ? Math.round(sum / valid.length) : 0)}</b></div></div>
        <div className="ob-kpi pk"><span className="ob-ki"><Icon name="clock" size={16} /></span><div><small>Ακυρωμένες / επιστροφές</small><b>{rows.length - valid.length} · {eur(refunds)}</b></div></div>
      </div>

      <section className="ob-sec">
        <div className="ob-sec-h"><h3><span className="ob-dot gr" />Αποτελέσματα</h3><small>{rows.length} παραγγελίες</small></div>
        {!d ? <p className="ob-empty">Φόρτωση…</p> : <OrdersTable rows={rows.slice().sort((a, b) => b.created_at.localeCompare(a.created_at))} act={act} print={print} pdf={pdf} cfg={d.cfg} empty="Δεν βρέθηκαν παραγγελίες με αυτά τα φίλτρα." />}
      </section>
    </div>
  );
}
