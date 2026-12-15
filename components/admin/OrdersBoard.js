import { useEffect, useRef, useState } from "react";
import { Icon, Switch, toast } from "./ui";

// Οθόνη παραγγελιών: νέες με ήχο, αποδοχή με χρόνο, εκτύπωση 80mm, ροή κατάστασης.

const eur = (c) => (c / 100).toFixed(2).replace(".", ",") + " €";
const hhmm = (iso) => new Date(iso).toLocaleTimeString("el-GR", { timeZone: "Europe/Athens", hour: "2-digit", minute: "2-digit" });
const ago = (iso) => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? "τώρα" : m < 60 ? `${m}′` : `${Math.floor(m / 60)}ω ${m % 60}′`; };
const NEXT = {
  pickup: { new: "accepted", accepted: "ready", ready: "done" },
  delivery: { new: "accepted", accepted: "out", out: "done" },
};
const LABEL = { new: "Νέα", accepted: "Ετοιμάζεται", ready: "Έτοιμη", out: "Στον δρόμο", done: "Ολοκληρώθηκε", cancelled: "Ακυρώθηκε" };
const BTN = { accepted: "Αποδοχή", ready: "Έτοιμη", out: "Έφυγε για διανομή", done: "Ολοκληρώθηκε" };
const COLS = [
  ["new", "Νέες", "warn"],
  ["accepted", "Σε ετοιμασία", ""],
  ["ready_out", "Έτοιμες / στον δρόμο", "ok"],
];

// Οι browsers επιτρέπουν ήχο μόνο μετά από ένα κλικ στη σελίδα: το πρώτο κλικ «ξεκλειδώνει» τον ήχο.
export function unlockAudio() {
  try {
    const ctx = beep.ctx || (beep.ctx = new (window.AudioContext || window.webkitAudioContext)());
    if (ctx.state === "suspended") ctx.resume();
    return ctx.state;
  } catch { return "none"; }
}
export function audioLocked() {
  try { return !beep.ctx || beep.ctx.state !== "running"; } catch { return true; }
}

// Δυνατό «κουδούνισμα» τύπου τηλεφώνου (δύο τόνοι που εναλλάσσονται γρήγορα).
export function beep() {
  try {
    const ctx = beep.ctx || (beep.ctx = new (window.AudioContext || window.webkitAudioContext)());
    if (ctx.state === "suspended") ctx.resume();
    const out = ctx.createDynamicsCompressor();
    out.threshold.value = -6; out.ratio.value = 4;
    out.connect(ctx.destination);
    const now = ctx.currentTime;
    // δύο ριπές των ~0,9″ με μικρό κενό
    [0, 1.1].forEach((start) => {
      for (let i = 0; i < 18; i++) {
        const t = now + start + i * 0.05;
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.type = "square"; o.frequency.value = i % 2 ? 1046 : 1397;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.9, t + 0.005);
        g.gain.setValueAtTime(0.9, t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.055);
      }
    });
  } catch {}
}

export default function OrdersBoard({ onNew }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [sound, setSound] = useState(false);
  const [autoPrint, setAutoPrint] = useState(true);
  const [st, setSt] = useState("pending"); // pending | done | cancelled | all
  const [open, setOpen] = useState(null);
  const [q, setQ] = useState("");
  const [flt, setFlt] = useState("all");
  const seen = useRef(null);
  const frame = useRef(null);

  useEffect(() => {
    try { setSound(localStorage.getItem("adm_sound") === "1"); setAutoPrint(localStorage.getItem("adm_autoprint") !== "0"); } catch {}
  }, []);

  async function load() {
    try {
      const r = await fetch("/api/admin/orders");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setD(j); setErr("");
      const news = j.orders.filter((o) => o.status === "new");
      onNew && onNew(news.length);
      if (seen.current) {
        const fresh = news.filter((o) => !seen.current.has(o.id));
        if (fresh.length) {
          toast(`🔔 Νέα παραγγελία #${fresh[0].code} · ${eur(fresh[0].total_cents)}`);
          if (localStorage.getItem("adm_autoprint") !== "0") fresh.filter((o) => !o.printed_at).forEach((o, i) => setTimeout(() => print(o), i * 5000));
        }
      }
      seen.current = new Set(j.orders.map((o) => o.id));
    } catch (e) { setErr(e.message); }
  }
  useEffect(() => {
    load();
    const iv = setInterval(load, 10000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Τιμολόγιο αντί για απόδειξη: ΑΦΜ → στοιχεία ΑΑΔΕ → επιβεβαίωση
  async function invoice(o) {
    const vat = (window.prompt(`Τιμολόγιο για #${o.code} (${eur(o.total_cents)}). ΑΦΜ πελάτη (9 ψηφία):`) || "").replace(/\D/g, "");
    if (!vat) return;
    if (vat.length !== 9) return toast("Το ΑΦΜ θέλει 9 ψηφία", "bad");
    let b = { vat };
    try { const r = await fetch("/api/admin/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: o.id, action: "vat", vat }) }); const j = await r.json(); if (r.ok) b = { ...j, vat }; } catch (e) {}
    const name = window.prompt("Επωνυμία:", b.name || "");
    if (!name) return;
    const addr = window.prompt("Διεύθυνση (οδός αριθμός, ΤΚ, πόλη):", [[b.street, b.number].filter(Boolean).join(" "), b.postal_code, b.city].filter(Boolean).join(", "));
    const [st = "", pc = "", city = ""] = String(addr || "").split(",").map((x) => x.trim());
    const m = st.match(/^(.*?)\s+(\d+\S*)$/);
    const buyer = { vat, name, street: m ? m[1] : st, number: m ? m[2] : "", postal_code: pc, city, doy: b.doy || "", activity: b.activity || "" };
    if (!window.confirm(`Έκδοση ΤΙΜΟΛΟΓΙΟΥ (1.1) για #${o.code}\n${name} · ΑΦΜ ${vat}\nΣύνολο ${eur(o.total_cents)};`)) return;
    return act(o, { action: "invoice", buyer }, `📄 Τιμολόγιο #${o.code}`);
  }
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
  // Εκτύπωση σε ΔΥΟ ξεχωριστές εργασίες (ξεχωριστό χαρτί): πρώτα το δελτίο παραγγελίας, μετά η απόδειξη (αν υπάρχει).
  function print(o) {
    const f = frame.current;
    if (!f) return;
    const cp = o.printed_at ? "&copy=" + encodeURIComponent("ΕΠΑΝΕΚΤΥΠΩΣΗ") : "";
    const hasReceipt = !!(o.receipt && o.receipt.mark);
    const jobs = ["order"].concat(hasReceipt ? ["receipt"] : []);
    let k = 0;
    f.onload = () => {
      try { f.contentWindow.focus(); f.contentWindow.print(); } catch {}
      k += 1;
      if (k < jobs.length) {
        // το print() επιστρέφει όταν σταλεί η εργασία· μικρή παύση ώστε ο εκτυπωτής να κόψει το πρώτο χαρτί
        setTimeout(() => { f.src = `/admin/print?id=${o.id}&only=${jobs[k]}${cp}&t=${Date.now()}`; }, 600);
      } else {
        f.onload = null;
        fetch("/api/admin/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: o.id, action: "printed" }) }).catch(() => {});
      }
    };
    f.src = `/admin/print?id=${o.id}&only=${jobs[0]}${cp}&t=${Date.now()}`;
  }
  function pdf(o, only) {
    const w = window.open(`/admin/print?id=${o.id}&pdf=1&auto=1${only ? "&only=" + only : ""}`, "_blank", "width=460,height=820");
    if (!w) toast("Ο browser μπλόκαρε το παράθυρο.", "bad");
  }
  async function pause(minutes) {
    await fetch("/api/admin/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "pause", minutes }) });
    toast(minutes ? `Παύση online παραγγελιών για ${minutes}′` : "✓ Οι online παραγγελίες συνεχίζονται");
    load();
  }
  async function enable(on) {
    await fetch("/api/admin/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "enable", on }) });
    toast(on ? "✓ Οι online παραγγελίες άνοιξαν" : "Οι online παραγγελίες έκλεισαν");
    load();
  }

  if (err && !d) return <p style={{ color: "var(--a-bad)" }}>Δεν φορτώθηκαν οι παραγγελίες: {err}</p>;
  if (!d) return <p style={{ opacity: 0.6 }}>Φόρτωση…</p>;

  const paused = d.cfg.paused_until && new Date(d.cfg.paused_until) > new Date();
  const active = d.orders.filter((o) => !["done", "cancelled"].includes(o.status));
  const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Athens" });
  const isToday = (o) => new Date(o.created_at).toLocaleDateString("en-CA", { timeZone: "Europe/Athens" }) === todayStr;
  const doneToday = d.orders.filter((o) => o.status === "done" && isToday(o));
  const cancToday = d.orders.filter((o) => o.status === "cancelled" && isToday(o));
  const today = d.orders.filter((o) => new Date(o.created_at).toLocaleDateString("en-CA", { timeZone: "Europe/Athens" }) === todayStr && o.status !== "cancelled");
  const turnover = today.reduce((n, o) => n + o.total_cents, 0);
  const qq = q.trim().toLowerCase();
  const match = (o) => (!qq || [o.code, o.name, o.phone, o.address && o.address.street].some((x) => String(x || "").toLowerCase().includes(qq)))
    && (flt === "all" || (flt === "delivery" || flt === "pickup" ? o.method === flt : flt === "ready_out" ? ["ready", "out"].includes(o.status) : o.status === flt));
  const shown = active.filter(match).sort((a, b) => (a.status === "new") - (b.status === "new") || a.created_at.localeCompare(b.created_at)).sort((a, b) => (b.status === "new") - (a.status === "new"));
  const finShown = (st === "done" ? doneToday : st === "cancelled" ? cancToday : st === "all" ? [...doneToday, ...cancToday] : []).filter(match).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const dateLine = new Date().toLocaleDateString("el-GR", { timeZone: "Europe/Athens", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const KPI = [
    ["euro", "Τζίρος σήμερα", eur(turnover), "or"],
    ["receipt", "Παραγγελίες σήμερα", today.length, "am"],
    ["clock", "Ενεργές τώρα", active.length, "pk"],
    ["bag", "Διανομή / Παραλαβή", `${today.filter((o) => o.method === "delivery").length} / ${today.filter((o) => o.method === "pickup").length}`, "vi"],
    ["trend", "Μέση παραγγελία", eur(today.length ? Math.round(turnover / today.length) : 0), "gd"],
  ];

  return (
    <div className="ob">
      <iframe ref={frame} title="print" style={{ position: "fixed", width: 0, height: 0, border: 0, left: -10, top: -10 }} />

      <header className="ob-head">
        <div>
          <h2><span className="ob-hi"><Icon name="cart" size={18} /></span>Διαχείριση Παραγγελιών</h2>
          <small>{dateLine}</small>
        </div>
        <div className="ob-tools">
          <Switch checked={d.cfg.enabled} onChange={enable} label={<b>Online παραγγελίες</b>} />
          {d.cfg.enabled && (paused
            ? <span className="ob-chip warn">Παύση έως {hhmm(d.cfg.paused_until)} <button className="ob-mini" onClick={() => pause(0)}>Συνέχεια</button></span>
            : <span className="ob-chip">Παύση: {[15, 30, 60].map((m) => <button key={m} className="ob-mini" onClick={() => pause(m)}>{m}′</button>)}</span>)}
          <Switch checked={sound} onChange={(v) => { setSound(v); try { localStorage.setItem("adm_sound", v ? "1" : "0"); } catch {} window.dispatchEvent(new Event("adm-sound")); if (v) beep(); }} label="Ήχος" />
          <Switch checked={autoPrint} onChange={(v) => { setAutoPrint(v); try { localStorage.setItem("adm_autoprint", v ? "1" : "0"); } catch {} }} label="Αυτόματη εκτύπωση" />
        </div>
      </header>

      <div className="ob-kpis">
        {KPI.map(([ic, l, v, c]) => (
          <div key={l} className={"ob-kpi " + c}>
            <span className="ob-ki"><Icon name={ic} size={16} /></span>
            <div><small>{l}</small><b>{v}</b></div>
          </div>
        ))}
      </div>
      {d.awaiting > 0 && <p className="ob-note">💳 {d.awaiting} πληρωμές κάρτας ξεκίνησαν αλλά δεν ολοκληρώθηκαν (δεν είναι παραγγελίες).</p>}

      <div className="ob-seg">
        {[["pending", "Εκκρεμείς", active.length, "pk"], ["done", "Ολοκληρωμένες σήμερα", doneToday.length, "gr"], ["cancelled", "Ακυρωμένες σήμερα", cancToday.length, "gy"], ["all", "Όλες σήμερα", active.length + doneToday.length + cancToday.length, ""]].map(([k, l, n, c]) => (
          <button key={k} className={(st === k ? "on " : "") + c} onClick={() => setSt(k)}>{l}<i>{n}</i></button>
        ))}
      </div>

      <div className="ob-search">
        <span className="ob-sw"><Icon name="search" size={16} /><input placeholder="Αναζήτηση: #παραγγελία, όνομα, τηλέφωνο, διεύθυνση…" value={q} onChange={(e) => setQ(e.target.value)} /></span>
        <select value={flt} onChange={(e) => setFlt(e.target.value)}>
          <option value="all">Όλα τα στάδια / τρόποι</option><option value="new">Νέες</option><option value="accepted">Σε ετοιμασία</option><option value="ready_out">Έτοιμες / στον δρόμο</option><option value="delivery">Διανομή</option><option value="pickup">Παραλαβή</option>
        </select>
      </div>

      {(st === "pending" || st === "all") && <section className="ob-sec">
        <div className="ob-sec-h"><h3><span className="ob-dot" />Εκκρεμείς Παραγγελίες</h3><small>{shown.length} παραγγελίες</small></div>
        {shown.length === 0 && <p className="ob-empty">Δεν υπάρχουν ενεργές παραγγελίες.</p>}
        <div className="ob-grid">
          {shown.map((o) => <OrderCard key={o.id} o={o} act={act} print={print} pdf={pdf} open={open === o.id} toggle={() => setOpen(open === o.id ? null : o.id)} cfg={d.cfg} />)}
        </div>
      </section>}
      {st !== "pending" && (
        <section className="ob-sec">
          <div className="ob-sec-h">
            <h3><span className={"ob-dot " + (st === "cancelled" ? "gy" : "gr")} />{st === "done" ? "Ολοκληρωμένες σήμερα" : st === "cancelled" ? "Ακυρωμένες σήμερα" : "Ολοκληρωμένες & ακυρωμένες σήμερα"}</h3>
            <span className="ob-sum">Σύνολο: <b>{eur(finShown.filter((o) => o.status !== "cancelled").reduce((n, o) => n + o.total_cents, 0))}</b></span>
          </div>
          <OrdersTable rows={finShown} act={act} print={print} pdf={pdf} cfg={d.cfg} empty="Καμία ακόμα σήμερα." />
          <p className="ob-note" style={{ margin: "8px 0 0" }}>Για προηγούμενες μέρες: καρτέλα «Ιστορικό».</p>
        </section>
      )}

    </div>
  );
}


// Πίνακας παραγγελιών (ολοκληρωμένες / ακυρωμένες / ιστορικό)
export function OrdersTable({ rows, act, print, pdf, cfg, empty }) {
  return (
    <div className="ob-tw">
      <table className="ob-t">
        <thead><tr><th>#</th><th>Ημ/νία</th><th>Πελάτης</th><th>Τρόπος</th><th>Πληρωμή</th><th>Κατάσταση</th><th className="r">Ποσό</th><th className="r"></th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={8} className="ob-empty">{empty || "—"}</td></tr>}
          {rows.map((o) => (
            <tr key={o.id}>
              <td><b>#{o.code}</b></td>
              <td>{new Date(o.created_at).toLocaleDateString("el-GR", { timeZone: "Europe/Athens", day: "2-digit", month: "2-digit", year: "2-digit" })} {hhmm(o.created_at)}</td>
              <td>{o.name}<div style={{ fontSize: 12, color: "#7b8794" }}>{o.phone}</div></td>
              <td><span className={"ob-mt " + (o.method === "delivery" ? "del" : "pick")}>{o.method === "delivery" ? "🛵 Delivery" : "🛍 Παραλαβή"}</span></td>
              <td>{o.payment === "card" ? "Κάρτα" : "Μετρητά"}</td>
              <td><span className={"ob-badge " + o.status}>{LABEL[o.status] || o.status}</span>{o.refund && o.refund.viva ? <span className="ob-mt del" style={{ marginLeft: 6 }}>↩ επιστροφή</span> : null}{o.refund && o.refund.credit && !o.refund.credit.mark ? <button className="ob-mini" style={{ marginLeft: 6 }} title={o.refund.credit.error} onClick={() => act(o, { action: "credit" }, `🧾 Πιστωτικό #${o.code}`)}>Πιστωτικό ξανά</button> : null}{o.receipt && o.receipt.mark ? <div style={{ fontSize: 11.5, color: "#7b8794" }}>🧾 {o.receipt.series} {o.receipt.num}</div> : null}</td>
              <td className="r"><b>{eur(o.total_cents)}</b></td>
              <td className="r" style={{ whiteSpace: "nowrap" }}>
                <button className="ob-tb" title={o.printed_at ? "Ξανά εκτύπωση (αντίγραφο)" : "Εκτύπωση"} onClick={() => print(o)}>🖨 Εκτύπωση</button>
                <button className="ob-tb" title="PDF — διάλεξε «Αποθήκευση ως PDF»" onClick={() => pdf(o)}>📄 PDF</button>
                {o.payment === "card" && o.paid && !(o.refund && o.refund.viva) && cfg.viva_refund && <button className="ob-tb red" title="Επιστροφή χρημάτων στην κάρτα" onClick={() => {
                  const credit = o.receipt && o.receipt.mark ? ` και πιστωτικό για την απόδειξη ${o.receipt.series} ${o.receipt.num}` : "";
                  if (window.confirm(`ΕΠΙΣΤΡΟΦΗ ${eur(o.total_cents)} στην κάρτα για την #${o.code}${credit};`)) act(o, { action: "refund", reason: "Επιστροφή" }, `↩ #${o.code}: επιστράφηκαν ${eur(o.total_cents)}`);
                }}>↩ Επιστροφή χρημάτων</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Ακύρωση: για πληρωμένη κάρτα προσφέρει επιστροφή χρημάτων (Viva) + πιστωτικό 11.4 αν υπάρχει απόδειξη
function cancelOrder(o, act, cfg) {
  const paidCard = o.payment === "card" && o.paid && !(o.refund && o.refund.viva);
  const r = window.prompt(`${o.status === "new" ? "Απόρριψη" : "Ακύρωση"} #${o.code}; Λόγος (προαιρετικό, π.χ. «δεν προλαβαίνουμε»):`);
  if (r === null) return;
  if (paidCard && cfg.viva_refund) {
    const card = o.receipt && o.receipt.pay && o.receipt.pay.card ? ` ****${o.receipt.pay.card}` : "";
    const credit = o.receipt && o.receipt.mark ? `\n• Πιστωτικό λιανικής (11.4) για την απόδειξη ${o.receipt.series} ${o.receipt.num}` : "";
    if (!window.confirm(`ΕΠΙΣΤΡΟΦΗ ΧΡΗΜΑΤΩΝ\n\n• ${eur(o.total_cents)} πίσω στην κάρτα${card} μέσω Viva${credit}\n• Η παραγγελία #${o.code} ακυρώνεται\n\nΣυνέχεια;`)) return;
    return act(o, { action: "refund", reason: r }, `↩ #${o.code}: επιστράφηκαν ${eur(o.total_cents)}`);
  }
  if (paidCard && !window.confirm(`Η #${o.code} πληρώθηκε με κάρτα. Η αυτόματη επιστροφή δεν είναι ενεργή (λείπουν τα κλειδιά Viva) — θα πρέπει να κάνεις την επιστροφή από τη Viva.\n\nΑκύρωση της παραγγελίας;`)) return;
  return act(o, { action: "status", status: "cancelled", reason: r }, `#${o.code} ακυρώθηκε`);
}
function RefundInfo({ o, act }) {
  const f = o.refund;
  if (!f) return null;
  return (
    <div className="ob-rc">
      {f.viva && <span>↩ Επιστράφηκαν {eur(f.amount_cents || o.total_cents)} στην κάρτα{f.viva.transaction_id ? ` · Viva ${f.viva.transaction_id}` : ""}</span>}
      {f.credit && (f.credit.mark
        ? <div><a href={f.credit.url} target="_blank" rel="noreferrer">🧾 Πιστωτικό {f.credit.series} {f.credit.num} · ΜΑΡΚ {f.credit.mark}</a></div>
        : <div className="ob-bad">Πιστωτικό: {f.credit.error} <button className="ob-mini" onClick={() => act(o, { action: "credit" }, `🧾 Πιστωτικό #${o.code}`)}>Ξανά</button></div>)}
    </div>
  );
}

async function sendCourier(o, act) {
  const v = window.prompt(`Αποστολή #${o.code} στο DeliveryMan.\nΣε πόσα λεπτά θα είναι έτοιμη για παραλαβή;`, String(o.eta_min ? Math.max(0, o.eta_min - 15) : 15));
  if (v === null) return;
  const r = await act(o, { action: "courier", ready_in: Number(v) || 0 }, `🛵 #${o.code} στάλθηκε στο DeliveryMan`);
  if (!r) {
    const ll = window.prompt("Αν το πρόβλημα είναι η διεύθυνση, επικόλλησε συντεταγμένες από Google Maps (π.χ. 39.5555, 21.7680) ή πάτα Άκυρο:");
    if (ll) { const [lat, lng] = ll.split(",").map((x) => parseFloat(x)); if (!isNaN(lat) && !isNaN(lng)) act(o, { action: "courier", lat, lng, ready_in: Number(v) || 0 }, `🛵 #${o.code} στάλθηκε στο DeliveryMan`); }
  }
}

function OrderCard({ o, act, print, pdf, open, toggle, cfg }) {
  const [eta, setEta] = useState(o.method === "delivery" ? cfg.delivery_time_min : cfg.prep_min);
  const next = (NEXT[o.method] || NEXT.pickup)[o.status];
  const late = o.status === "new" && Date.now() - new Date(o.created_at) > 5 * 60000;
  const canReceipt = cfg.wrapp && !(o.receipt && (o.receipt.mark || o.receipt.pending)) && o.status !== "new" && (o.payment === "cash" || o.paid);
  const canCourier = o.method === "delivery" && cfg.deliveryman && !(o.courier && o.courier.sent_at) && !["new", "done", "cancelled"].includes(o.status);
  const a = o.address || {};
  return (
    <div className={"ob-card " + (o.method === "delivery" ? "m-del" : "m-pick") + (o.status === "new" ? " new" : "") + (late ? " late" : "")}>
      <div className={"ob-method " + (o.method === "delivery" ? "del" : "pick")}>{o.method === "delivery" ? "🛵 DELIVERY · Διανομή" : "🛍 ΠΑΡΑΛΑΒΗ από κατάστημα"}</div>
      <div className="ob-card-h">
        <b className="ob-code">#{o.code}</b>
        <span className="ob-time">{hhmm(o.created_at)}</span>
        <span className={"ob-badge " + o.status}>{LABEL[o.status]}</span>
        <span className="ob-ago">{ago(o.created_at)}</span>
      </div>
      <div className="ob-name">{o.name}</div>
      <div className="ob-meta">
        <div>📞 <a href={"tel:" + o.phone}>{o.phone}</a></div>
        {o.method === "delivery"
          ? <div>📍 {a.street} {a.number}{a.area ? `, ${a.area}` : ""}{a.floor ? ` · όρ. ${a.floor}` : ""}{a.bell ? ` · κουδ. ${a.bell}` : ""}{a.notes ? ` · ${a.notes}` : ""}{" "}
              <a href={a.lat != null ? `https://www.google.com/maps?q=${a.lat},${a.lng}` : `https://www.google.com/maps/search/${encodeURIComponent(`${a.street} ${a.number}, Τρίκαλα`)}`} target="_blank" rel="noreferrer">χάρτης ↗</a>
              {a.lat == null && <span className="ob-warn"> · εκτός χάρτη</span>}</div>
          : <div>🛍 Παραλαβή από το κατάστημα</div>}
        <div>{o.payment === "card" ? (o.paid ? "💳 Κάρτα · πληρωμένη" : <span className="ob-warn">💳 Κάρτα · απλήρωτη</span>) : "💶 Μετρητά"}</div>
        {o.wanted_at && <div className="ob-warn">⏰ Για τις {o.wanted_at}</div>}
      </div>
      <div className="ob-items">
        {o.items.map((l, i) => <div key={i}><b>{l.qty}×</b> {l.name}{l.note ? <i> — {l.note}</i> : null}</div>)}
      </div>
      {o.notes && <div className="ob-notes">📝 {o.notes}</div>}
      {o.receipt && (
        <div className="ob-rc">
          {o.receipt.mark
            ? <a href={o.receipt.url} target="_blank" rel="noreferrer">🧾 {o.receipt.series} {o.receipt.num} · ΜΑΡΚ {o.receipt.mark}{o.receipt.staging ? " (δοκιμή)" : ""}</a>
            : o.receipt.pending ? <span className="ob-warn">🧾 Σε αναμονή ΑΑΔΕ</span>
            : <span className="ob-bad" title={o.receipt.error}>🧾 {o.receipt.error}</span>}
        </div>
      )}
      <RefundInfo o={o} act={act} />
      {o.method === "delivery" && o.courier && (
        <div className="ob-rc">{o.courier.sent_at ? <span>🛵 Στο DeliveryMan{o.courier.draft ? " (πρόχειρη — πάτα «Έτοιμο» εκεί)" : ""} · {hhmm(o.courier.sent_at)}</span> : <span className="ob-bad" title={o.courier.error}>DeliveryMan: {o.courier.error}</span>}</div>
      )}
      <div className="ob-total">
        <b>{eur(o.total_cents)}</b>
        {o.eta_min && o.status !== "new" ? <small>~{o.eta_min}′ από αποδοχή</small> : <span />}
        <button className="ob-tb" title="PDF: φόρμα παραγγελίας (και απόδειξη) — διάλεξε «Αποθήκευση ως PDF»" onClick={() => pdf(o)}>📄 PDF</button>
      </div>
      <div className="ob-acts">
        {canCourier && <button className="ob-b light" onClick={() => sendCourier(o, act)}>🛵 Ανάθεση σε DeliveryMan</button>}
        {next && (
          <div className="ob-row">
            {o.status === "new" && (
              <select value={eta} onChange={(e) => setEta(Number(e.target.value))} title="Χρόνος">
                {[10, 15, 20, 25, 30, 40, 45, 50, 60, 75, 90].map((m) => <option key={m} value={m}>{m}′</option>)}
              </select>
            )}
            <button className="ob-b green" onClick={() => act(o, { action: "status", status: next, ...(o.status === "new" ? { eta_min: eta } : {}) }, `#${o.code}: ${LABEL[next]}`)}>✓ {BTN[next]}</button>
          </div>
        )}
        {canReceipt && <button className="ob-b teal" onClick={() => { if (window.confirm(`Έκδοση απόδειξης για #${o.code} (${eur(o.total_cents)}, ${o.payment === "card" ? "κάρτα" : "μετρητά"});`)) act(o, { action: "receipt" }, `🧾 Απόδειξη #${o.code}`).then((r) => { if (r && r.method === "delivery" && r.courier && r.courier.error) window.alert(`#${o.code}: ΔΕΝ στάλθηκε στο DeliveryMan\n\n${r.courier.error}`); else if (r && r.courier && r.courier.sent_at && !(o.courier && o.courier.sent_at)) toast(`🛵 #${o.code} στάλθηκε στο DeliveryMan${r.courier.draft ? " (πρόχειρη)" : ""}`); }); }}>🧾 Έκδοση απόδειξης</button>}
        {canReceipt && <button className="ob-b slate" onClick={() => invoice(o)}>📄 Τιμολόγιο</button>}
        <button className="ob-b slate" onClick={() => print(o)}>🖨 {o.printed_at ? "Επανεκτύπωση" : "Εκτύπωση"}</button>
        <button className="ob-b red" onClick={() => cancelOrder(o, act, cfg)}>{(o.status === "new" ? "Απόρριψη" : "Ακύρωση") + (o.payment === "card" && o.paid && cfg.viva_refund ? " + επιστροφή χρημάτων" : "")}</button>
      </div>
    </div>
  );
}
