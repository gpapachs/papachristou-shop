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
  const [history, setHistory] = useState(false);
  const [open, setOpen] = useState(null);
  const seen = useRef(null);
  const frame = useRef(null);

  useEffect(() => {
    try { setSound(localStorage.getItem("adm_sound") === "1"); setAutoPrint(localStorage.getItem("adm_autoprint") !== "0"); } catch {}
  }, []);

  async function load() {
    try {
      const r = await fetch("/api/admin/orders" + (history ? "?days=14" : ""));
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setD(j); setErr("");
      const news = j.orders.filter((o) => o.status === "new");
      onNew && onNew(news.length);
      if (seen.current) {
        const fresh = news.filter((o) => !seen.current.has(o.id));
        if (fresh.length) {
          toast(`🔔 Νέα παραγγελία #${fresh[0].code} · ${eur(fresh[0].total_cents)}`);
          if (localStorage.getItem("adm_autoprint") !== "0") fresh.filter((o) => !o.printed_at).forEach((o, i) => setTimeout(() => print(o), i * 2500));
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
  }, [history]);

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
  function print(o) {
    const f = frame.current;
    if (!f) return;
    f.onload = () => {
      try { f.contentWindow.focus(); f.contentWindow.print(); } catch {}
      fetch("/api/admin/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: o.id, action: "printed" }) }).catch(() => {});
    };
    // Αν έχει ήδη τυπωθεί, το νέο χαρτί γράφει «ΑΝΤΙΓΡΑΦΟ» ώστε να ξεχωρίζει από το πρωτότυπο
    f.src = `/admin/print?id=${o.id}${o.printed_at ? "&copy=" + encodeURIComponent("ΕΠΑΝΕΚΤΥΠΩΣΗ") : ""}&t=${Date.now()}`;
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
  const finished = d.orders.filter((o) => ["done", "cancelled"].includes(o.status));
  const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Athens" });
  const today = d.orders.filter((o) => new Date(o.created_at).toLocaleDateString("en-CA", { timeZone: "Europe/Athens" }) === todayStr && o.status !== "cancelled");
  const col = (k) => active.filter((o) => (k === "ready_out" ? ["ready", "out"].includes(o.status) : o.status === k)).sort((a, b) => a.created_at.localeCompare(b.created_at));

  return (
    <div className="adm-stack">
      <iframe ref={frame} title="print" style={{ position: "fixed", width: 0, height: 0, border: 0, left: -10, top: -10 }} />

      <div className="adm-card" style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center" }}>
        <Switch checked={d.cfg.enabled} onChange={enable} label={<b>Online παραγγελίες</b>} />
        {d.cfg.enabled && (paused
          ? <span className="adm-pill warn">Παύση έως {hhmm(d.cfg.paused_until)} <button className="adm-btn ghost sm" onClick={() => pause(0)}>Συνέχεια</button></span>
          : <span className="adm-row" style={{ gap: 6 }}><span style={{ fontSize: 13, color: "var(--a-mute)" }}>Πολύς φόρτος; Παύση:</span>{[15, 30, 60].map((m) => <button key={m} className="adm-btn ghost sm" onClick={() => pause(m)}>{m}′</button>)}</span>)}
        <span style={{ marginLeft: "auto", display: "flex", gap: 14, flexWrap: "wrap" }}>
          <Switch checked={sound} onChange={(v) => { setSound(v); try { localStorage.setItem("adm_sound", v ? "1" : "0"); } catch {} window.dispatchEvent(new Event("adm-sound")); if (v) beep(); }} label="Ήχος" />
          <Switch checked={autoPrint} onChange={(v) => { setAutoPrint(v); try { localStorage.setItem("adm_autoprint", v ? "1" : "0"); } catch {} }} label="Αυτόματη εκτύπωση" />
        </span>
      </div>

      <div className="adm-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
        <div className="adm-card adm-kpi"><b>{today.length}</b><span>παραγγελίες σήμερα</span></div>
        <div className="adm-card adm-kpi"><b>{eur(today.reduce((n, o) => n + o.total_cents, 0))}</b><span>τζίρος σήμερα</span></div>
        <div className="adm-card adm-kpi"><b>{today.filter((o) => o.method === "delivery").length} / {today.filter((o) => o.method === "pickup").length}</b><span>διανομή / παραλαβή</span></div>
        <div className="adm-card adm-kpi"><b>{d.awaiting}</b><span>ανολοκλήρωτες πληρωμές κάρτας (δεν ήρθαν)</span></div>
      </div>

      <div className="adm-ord-cols">
        {COLS.map(([k, title, cls]) => {
          const list = col(k);
          return (
            <section key={k} className="adm-ord-col">
              <h3>{title} <span className={"adm-pill " + cls}>{list.length}</span></h3>
              {list.length === 0 && <p style={{ fontSize: 13, color: "var(--a-mute)" }}>—</p>}
              {list.map((o) => <OrderCard key={o.id} o={o} act={act} print={print} open={open === o.id} toggle={() => setOpen(open === o.id ? null : o.id)} cfg={d.cfg} />)}
            </section>
          );
        })}
      </div>

      <div className="adm-card">
        <div className="adm-row" style={{ justifyContent: "space-between" }}>
          <h3 style={{ margin: 0, color: "var(--a-title)", fontSize: 16.5 }}>Ολοκληρωμένες / ακυρωμένες</h3>
          <Switch checked={history} onChange={setHistory} label="Τελευταίες 14 μέρες" />
        </div>
        {finished.length === 0 && <p style={{ fontSize: 13, color: "var(--a-mute)" }}>—</p>}
        {finished.map((o) => (
          <div key={o.id} className="adm-li">
            <span><b>#{o.code}</b> · {new Date(o.created_at).toLocaleDateString("el-GR", { timeZone: "Europe/Athens", day: "2-digit", month: "2-digit" })} {hhmm(o.created_at)} · {o.name} · {o.method === "delivery" ? "Διανομή" : "Παραλαβή"} · {o.payment === "card" ? "Κάρτα" : "Μετρητά"}</span>
            <span className="adm-row" style={{ gap: 8 }}>
              <span className={"adm-pill " + (o.status === "cancelled" ? "bad" : "ok")}>{LABEL[o.status]}</span>
              <b>{eur(o.total_cents)}</b>
              <button className="adm-btn ghost icon" title={o.printed_at ? "Ξανά εκτύπωση (αντίγραφο)" : "Εκτύπωση"} onClick={() => print(o)}>🖨</button>
              <button className="adm-btn ghost sm" title="PDF" onClick={() => pdf(o)}>📄</button>
            </span>
          </div>
        ))}
      </div>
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

function OrderCard({ o, act, print, open, toggle, cfg }) {
  const [eta, setEta] = useState(o.method === "delivery" ? cfg.delivery_time_min : cfg.prep_min);
  const next = (NEXT[o.method] || NEXT.pickup)[o.status];
  const late = o.status === "new" && Date.now() - new Date(o.created_at) > 5 * 60000;
  return (
    <div className={"adm-ord" + (o.status === "new" ? " new" : "") + (late ? " late" : "")}>
      <div className="adm-ord-h" onClick={toggle}>
        <b className="adm-ord-code">#{o.code}</b>
        <span className="adm-pill">{o.method === "delivery" ? "🛵 Διανομή" : "🛍 Παραλαβή"}</span>
        <span className={"adm-pill " + (o.payment === "card" ? (o.paid ? "ok" : "bad") : "")}>{o.payment === "card" ? (o.paid ? "💳 Πληρωμένη" : "💳 Απλήρωτη") : "💶 Μετρητά"}</span>
        <span style={{ marginLeft: "auto", fontSize: 12.5, color: "var(--a-mute)" }}>{hhmm(o.created_at)} · {ago(o.created_at)}</span>
      </div>
      {o.wanted_at && <div className="adm-pill warn" style={{ margin: "4px 0" }}>⏰ Για τις {o.wanted_at}</div>}
      <div style={{ fontSize: 14, margin: "6px 0" }}>
        {o.items.map((l, i) => <div key={i}><b>{l.qty}×</b> {l.name}{l.note ? <i style={{ opacity: 0.7 }}> — {l.note}</i> : null}</div>)}
      </div>
      {o.notes && <div style={{ fontSize: 13.5, background: "rgba(233,184,114,.12)", borderRadius: 8, padding: "6px 8px", margin: "6px 0" }}>📝 {o.notes}</div>}
      <div style={{ fontSize: 13.5, color: "var(--a-mute)" }}>
        <b style={{ color: "var(--cream)" }}>{o.name}</b> · <a href={"tel:" + o.phone}>{o.phone}</a>
        {o.method === "delivery" && o.address && (
          <div>📍 {o.address.street} {o.address.number}{o.address.area ? `, ${o.address.area}` : ""}{o.address.floor ? ` · όρ. ${o.address.floor}` : ""}{o.address.bell ? ` · κουδ. ${o.address.bell}` : ""}{o.address.notes ? ` · ${o.address.notes}` : ""}
            {" "}<a href={o.address.lat != null ? `https://www.google.com/maps?q=${o.address.lat},${o.address.lng}` : `https://www.google.com/maps/search/${encodeURIComponent(`${o.address.street} ${o.address.number}, Τρίκαλα`)}`} target="_blank" rel="noreferrer">χάρτης ↗</a>
            {o.address.lat == null && <span style={{ color: "var(--a-warn)" }}> · δεν εντοπίστηκε στον χάρτη</span>}
          </div>
        )}
        {o.receipt && (
          <div style={{ marginTop: 4 }}>
            {o.receipt.mark
              ? <a className="adm-pill ok" href={o.receipt.url} target="_blank" rel="noreferrer">🧾 {o.receipt.series}{o.receipt.num} · ΜΑΡΚ {o.receipt.mark}{o.receipt.staging ? " (δοκιμή)" : ""}</a>
              : o.receipt.pending ? <span className="adm-pill warn">🧾 Σε αναμονή ΑΑΔΕ</span>
              : <span className="adm-pill bad" title={o.receipt.error}>🧾 Απόδειξη: {o.receipt.error}</span>}
          </div>
        )}
        {o.method === "delivery" && o.courier && (
          <div style={{ marginTop: 4 }}>
            {o.courier.sent_at
              ? <span className="adm-pill ok">🛵 Στο DeliveryMan · {hhmm(o.courier.sent_at)}</span>
              : <span className="adm-pill bad" title={o.courier.error}>DeliveryMan: {o.courier.error}</span>}
          </div>
        )}
      </div>
      <div className="adm-row" style={{ justifyContent: "space-between", marginTop: 8 }}>
        <b style={{ fontFamily: "var(--font-head)", fontSize: 18 }}>{eur(o.total_cents)}</b>
        {o.eta_min && o.status !== "new" && <span style={{ fontSize: 12.5, color: "var(--a-mute)" }}>~{o.eta_min}′ από αποδοχή</span>}
      </div>
      <div className="adm-row" style={{ marginTop: 10, gap: 6 }}>
        {o.status === "new" && (
          <select className="adm-in" style={{ width: 92, padding: "7px 8px" }} value={eta} onChange={(e) => setEta(Number(e.target.value))} title="Χρόνος">
            {[10, 15, 20, 25, 30, 40, 45, 50, 60, 75, 90].map((m) => <option key={m} value={m}>{m}′</option>)}
          </select>
        )}
        {next && <button className="adm-btn sm" style={{ flex: 1 }} onClick={() => act(o, { action: "status", status: next, ...(o.status === "new" ? { eta_min: eta } : {}) }, `#${o.code}: ${LABEL[next]}`)}>{BTN[next]}</button>}
        {o.method === "delivery" && cfg.deliveryman && !(o.courier && o.courier.sent_at) && !["new", "done", "cancelled"].includes(o.status) && (
          <button className="adm-btn ghost sm" title="Αποστολή στο DeliveryMan" onClick={() => sendCourier(o, act)}>🛵 DeliveryMan</button>
        )}
        {cfg.wrapp && !(o.receipt && (o.receipt.mark || o.receipt.pending)) && o.status !== "new" && (o.payment === "cash" || o.paid) && (
          <button className="adm-btn ghost sm" title="Έκδοση απόδειξης λιανικής" onClick={() => { if (window.confirm(`Έκδοση απόδειξης για #${o.code} (${eur(o.total_cents)}, ${o.payment === "card" ? "κάρτα" : "μετρητά"});`)) act(o, { action: "receipt" }, `🧾 Απόδειξη #${o.code}`); }}>🧾 Απόδειξη</button>
        )}
        <button className="adm-btn ghost icon" title={o.printed_at ? "Ξανά εκτύπωση" : "Εκτύπωση"} onClick={() => print(o)}>🖨</button>
        <button className="adm-btn ghost sm" title="PDF: φόρμα παραγγελίας (και απόδειξη, αν έχει εκδοθεί) — διάλεξε «Αποθήκευση ως PDF»" onClick={() => pdf(o)}>📄 PDF</button>
        {open && <button className="adm-btn danger sm" onClick={() => { const r = window.prompt(`Ακύρωση #${o.code}; Λόγος (προαιρετικό):${o.payment === "card" && o.paid ? "\n\nΠΡΟΣΟΧΗ: πληρώθηκε με κάρτα — η επιστροφή χρημάτων γίνεται από το Viva." : ""}`); if (r !== null) act(o, { action: "status", status: "cancelled", reason: r }, `#${o.code} ακυρώθηκε`); }}>Ακύρωση</button>}
        {!open && <button className="adm-btn ghost icon" title="Περισσότερα" onClick={toggle}>⋯</button>}
      </div>
    </div>
  );
}
