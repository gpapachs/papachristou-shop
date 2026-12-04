import { useEffect, useState } from "react";
import { siteProps } from "../../lib/siteProps";
import { SHOP } from "../../lib/site";
import { formatPrice } from "../../lib/format";
import SiteShell from "../../components/SiteShell";
import { PageHead } from "../../components/SiteSections";

export const getServerSideProps = siteProps;

const STEPS = {
  pickup: ["new", "accepted", "ready", "done"],
  delivery: ["new", "accepted", "out", "done"],
};
const L = {
  el: {
    title: "Η παραγγελία σου", no: "Παραγγελία", awaiting_payment: "Η πληρωμή δεν ολοκληρώθηκε", new: "Τη λάβαμε!", accepted: "Ετοιμάζεται",
    ready: "Είναι έτοιμη για παραλαβή", out: "Έρχεται!", done: "Ολοκληρώθηκε", cancelled: "Ακυρώθηκε",
    s_new: "Στάλθηκε", s_accepted: "Ετοιμάζεται", s_ready: "Έτοιμη", s_out: "Στον δρόμο", s_done: "Ολοκληρώθηκε",
    eta: "Υπολογισμένος χρόνος", min: "λεπτά", wanted: "Για τις", paid: "Πληρώθηκε με κάρτα", cash: "Πληρωμή με μετρητά",
    pickup: "Παραλαβή από το κατάστημα", delivery: "Διανομή", fee: "Διανομή", total: "Σύνολο",
    awaitingText: "Η παραγγελία ΔΕΝ στάλθηκε στο κατάστημα γιατί η πληρωμή δεν ολοκληρώθηκε. Κάνε ξανά την παραγγελία ή πάρε μας τηλέφωνο.",
    newText: "Η παραγγελία έφτασε στο κατάστημα. Η σελίδα ενημερώνεται μόνη της.", again: "Νέα παραγγελία", call: "Πάρε μας τηλέφωνο",
    notFound: "Δεν βρέθηκε η παραγγελία.", receipt: "Η απόδειξή σου",
    accTitle: "Θες λογαριασμό; Μόνο email και κωδικός", accSub: "Την επόμενη φορά τα στοιχεία σου θα είναι έτοιμα και θα βλέπεις το ιστορικό σου.", accPw: "Κωδικός (6+ χαρακτήρες)", accBtn: "Δημιουργία", accDone: "Ο λογαριασμός σου είναι έτοιμος.", myAcc: "Ο λογαριασμός μου →",
  },
  en: {
    title: "Your order", no: "Order", awaiting_payment: "Payment not completed", new: "We got it!", accepted: "Being prepared",
    ready: "Ready for pickup", out: "On the way!", done: "Completed", cancelled: "Cancelled",
    s_new: "Sent", s_accepted: "Preparing", s_ready: "Ready", s_out: "On the way", s_done: "Done",
    eta: "Estimated time", min: "minutes", wanted: "For", paid: "Paid by card", cash: "Cash payment",
    pickup: "Pickup from the shop", delivery: "Delivery", fee: "Delivery", total: "Total",
    awaitingText: "The order was NOT sent to the shop because the payment was not completed. Please order again or call us.",
    newText: "Your order reached the shop. This page updates automatically.", again: "New order", call: "Call us",
    notFound: "Order not found.", receipt: "Your receipt",
    accTitle: "Want an account? Just email and password", accSub: "Next time your details will be ready and you'll see your order history.", accPw: "Password (6+ characters)", accBtn: "Create", accDone: "Your account is ready.", myAcc: "My account →",
  },
};

export default function Status({ site, lang }) {
  const t = L[lang] || L.el;
  const [o, setO] = useState(null);
  const [err, setErr] = useState("");
  const [me, setMe] = useState(undefined);
  const [acc, setAcc] = useState({ email: "", password: "", msg: "", busy: false });

  useEffect(() => {
    const id = new URLSearchParams(location.search).get("id");
    let stop = false;
    const load = () => fetch("/api/orders/" + id).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error); if (!stop) setO(j); }).catch((e) => setErr(t.notFound));
    load();
    fetch("/api/account/me").then((r) => r.json()).then((j) => setMe(j.me)).catch(() => setMe(null));
    const iv = setInterval(load, 15000);
    return () => { stop = true; clearInterval(iv); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const steps = o ? STEPS[o.method] || STEPS.pickup : [];
  const idx = o ? steps.indexOf(o.status) : -1;

  return (
    <SiteShell lang={lang} site={site}>
      <PageHead title={t.title} desc={t.title} path="/paraggelia/katastasi" />
      <div className="od-wrap" style={{ maxWidth: 640 }}>
        {!o && !err && <p className="od-muted" style={{ padding: "60px 0" }}>…</p>}
        {err && <div className="od-err" style={{ marginTop: 40 }}>{err}</div>}
        {o && (
          <div className="od-status">
            <div className="od-kicker">{t.no} #{o.code}</div>
            <h1>{t[o.status] || o.status}</h1>
            {o.status === "awaiting_payment" && <p className="od-err">{t.awaitingText}</p>}
            {o.status === "new" && <p className="od-muted">{t.newText}</p>}
            {idx >= 0 && (
              <ol className="od-steps">
                {steps.map((s, i) => <li key={s} className={i <= idx ? "on" : ""}><span>{i + 1}</span>{t["s_" + s]}</li>)}
              </ol>
            )}
            {o.eta_min && ["accepted", "out"].includes(o.status) && <p className="od-eta">{t.eta}: <b>~{o.eta_min} {t.min}</b></p>}
            {o.wanted_at && <p className="od-eta">{t.wanted} <b>{o.wanted_at}</b></p>}

            <div className="od-cart" style={{ marginTop: 18 }}>
              <div className="od-muted small" style={{ marginBottom: 8 }}>
                {o.method === "delivery" ? `${t.delivery}: ${o.address?.street || ""} ${o.address?.number || ""}${o.address?.area ? ", " + o.address.area : ""}` : t.pickup}
                {" · "}{o.payment === "card" ? (o.paid ? "✓ " + t.paid : "💳") : t.cash}
              </div>
              {o.items.map((l, i) => (
                <div key={i} className="od-cline"><b>{l.qty}×</b><span className="od-cname">{l.name}</span><span>{formatPrice(l.total_cents, lang)}</span></div>
              ))}
              {o.delivery_fee_cents > 0 && <div className="od-sum"><span>{t.fee}</span><span>{formatPrice(o.delivery_fee_cents, lang)}</span></div>}
              <div className="od-sum od-total"><span>{t.total}</span><span>{formatPrice(o.total_cents, lang)}</span></div>
            </div>
            {me === null && o.status !== "awaiting_payment" && (
              <form className="od-acc" style={{ marginTop: 18 }} onSubmit={async (e) => {
                e.preventDefault(); setAcc({ ...acc, busy: true, msg: "" });
                const r = await fetch("/api/account/claim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order_id: o.id, email: acc.email, password: acc.password }) });
                const j = await r.json().catch(() => ({}));
                if (r.ok) { setMe({}); } else setAcc({ ...acc, busy: false, msg: j.error || "Σφάλμα" });
              }}>
                <b style={{ fontSize: 16 }}>{t.accTitle}</b>
                <small className="od-muted">{t.accSub}</small>
                <div className="od-fields" style={{ marginTop: 6 }}>
                  <input type="email" required placeholder="Email" value={acc.email} onChange={(e) => setAcc({ ...acc, email: e.target.value })} className="od-l grow" style={{ flex: "1 1 200px" }} />
                  <input type="password" required minLength={6} placeholder={t.accPw} value={acc.password} onChange={(e) => setAcc({ ...acc, password: e.target.value })} className="od-l grow" style={{ flex: "1 1 160px" }} />
                  <button className="od-btn sm" disabled={acc.busy}>{t.accBtn}</button>
                </div>
                {acc.msg && <div className="od-err">{acc.msg}</div>}
              </form>
            )}
            {me && me !== undefined && Object.keys(me).length === 0 && <p className="od-muted" style={{ marginTop: 14 }}>✓ {t.accDone} <a href="/logariasmos" className="od-link">{t.myAcc}</a></p>}
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 18 }}>
              <a className="od-btn" href="/paraggelia">{t.again}</a>
              <a className="od-btn ghost" href={"tel:+30" + SHOP.phone}>☎ {t.call}</a>
              {o.receipt_url && <a className="od-btn ghost" href={o.receipt_url} target="_blank" rel="noreferrer">🧾 {t.receipt}</a>}
            </div>
          </div>
        )}
      </div>
    </SiteShell>
  );
}
