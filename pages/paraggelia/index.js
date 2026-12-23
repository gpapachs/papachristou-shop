import VivaBadge from "../../components/VivaBadge";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import { getSiteContent } from "../../lib/store";
import { getMenuLite } from "../../lib/menuPublic";
import { mergeSite, SHOP } from "../../lib/site";
import { resolveLang, catName, prodName, prodNote } from "../../lib/i18n";
import { getOrderSettings } from "../../lib/orders";
import { formatPrice } from "../../lib/format";
import SiteShell from "../../components/SiteShell";
import { PageHead } from "../../components/SiteSections";
import CategoryNav from "../../components/CategoryNav";

// Online παραγγελία: κατάλογος με τιμές παραγγελίας → καλάθι → στοιχεία → μετρητά ή κάρτα (Viva)

export async function getServerSideProps({ req, query }) {
  const lang = resolveLang(req, query);
  const [menu, saved, cfg] = await Promise.all([getMenuLite(), getSiteContent().catch(() => null), getOrderSettings().catch(() => ({ enabled: false }))]);
  const site = mergeSite(saved);
  site.ordersOn = !!cfg.enabled;
  // Χωρίς τις μεγάλες φωτογραφίες κατηγοριών: η σελίδα φορτώνει πιο γρήγορα
  const data = {
    categories: menu.categories.filter((c) => !c.off).map(({ photos, ...c }) => c),
    products: menu.products.filter((p) => p.only !== "table" && !p.posOnly && !(menu.categories.find((c) => c.id === p.categoryId) || {}).off).map((p) => ({ id: p.id, categoryId: p.categoryId, name: p.name, nameEn: p.nameEn || "", note: p.note || "", noteEn: p.noteEn || "", available: !!p.available && !p.orderOff, priceDeliveryCents: p.priceDeliveryCents || 0, priceHomeCents: p.priceHomeCents || 0, image: p.image || null })),
  };
  return { props: { data, lang, site, payFail: query.pay === "fail" } };
}

const T = {
  el: {
    title: "Online παραγγελία", kicker: "ΠΑΡΑΛΑΒΗ ή ΔΙΑΝΟΜΗ",
    openNow: "Δεχόμαστε παραγγελίες τώρα", closed: "Κλειστά τώρα", opensAt: "ανοίγουμε στις", paused: "Προσωρινή παύση παραγγελιών",
    off: "Οι online παραγγελίες ανοίγουν σύντομα. Μέχρι τότε, πάρε μας τηλέφωνο!", call: "Τηλέφωνο",
    cart: "Το καλάθι σου", empty: "Το καλάθι είναι άδειο. Πρόσθεσε κάτι νόστιμο!", items: "τεμ.", subtotal: "Προϊόντα", fee: "Διανομή", total: "Σύνολο",
    next: "Συνέχεια", back: "Πίσω στο καλάθι", unavailable: "Μη διαθέσιμο",
    how: "Πώς θα το πάρεις;", pickup: "Παραλαβή", pickupSub: "από το κατάστημα", delivery: "Διανομή", deliverySub: "στην πόρτα σου",
    area: "Περιοχή", chooseArea: "Διάλεξε περιοχή", min: "ελάχ.", free: "δωρεάν", street: "Οδός", number: "Αριθμός", floor: "Όροφος", bell: "Κουδούνι / όνομα", addrNotes: "Οδηγίες για τον διανομέα (π.χ. είσοδος από το πλάι)", itemNote: "Σχόλιο", itemNotePh: "π.χ. χωρίς κρεμμύδι, καλοψημένο",
    saved: "Αποθηκευμένες διευθύνσεις",
    when: "Πότε;", asap: "Το συντομότερο", later: "Αργότερα σήμερα", minutes: "λεπτά περίπου",
    you: "Τα στοιχεία σου", name: "Ονοματεπώνυμο", phone: "Κινητό", email: "Email (για την απόδειξη της κάρτας)", privacyNote: "Με την παραγγελία αποδέχεσαι τους", termsLink: "όρους παραγγελιών", privacyAnd: "· Τα στοιχεία σου χρησιμοποιούνται μόνο για την παραγγελία:", privacyLink: "Προσωπικά δεδομένα", notes: "Σχόλια για όλη την παραγγελία",
    pay: "Πληρωμή", card: "Κάρτα online", cardSub: "ασφαλής πληρωμή μέσω Viva", cash: "Μετρητά", cashSubP: "στην παραλαβή", cashSubD: "στον διανομέα",
    place: "Ολοκλήρωση παραγγελίας", placeCard: "Πληρωμή με κάρτα", wait: "Μια στιγμή…",
    account: "Έχεις λογαριασμό; Σύνδεση",
    accTitle: "Φτιάξε λογαριασμό (προαιρετικό)", accSub: "Βλέπεις τις παραγγελίες σου, ξαναπαραγγέλνεις με ένα κλικ και δεν ξαναγράφεις διεύθυνση.", accPw: "Κωδικός (τουλάχιστον 6 χαρακτήρες)", hello: "Γεια σου", myAccount: "Ο λογαριασμός μου", signin: "Σύνδεση / Νέος λογαριασμός",
    payFail: "Η πληρωμή με κάρτα δεν ολοκληρώθηκε. Η παραγγελία δεν στάλθηκε — δοκίμασε ξανά ή διάλεξε μετρητά.",
    minOrder: "Ελάχιστη παραγγελία", addMore: "Πρόσθεσε ακόμα",
    terms: "Οι τιμές περιλαμβάνουν ΦΠΑ. Η νόμιμη απόδειξη εκδίδεται από το κατάστημα.",
  },
  en: {
    title: "Order online", kicker: "PICKUP or DELIVERY",
    openNow: "Taking orders now", closed: "Closed now", opensAt: "we open at", paused: "Orders temporarily paused",
    off: "Online ordering opens soon. Until then, give us a call!", call: "Call",
    cart: "Your order", empty: "Your cart is empty. Add something tasty!", items: "items", subtotal: "Items", fee: "Delivery", total: "Total",
    next: "Continue", back: "Back to cart", unavailable: "Unavailable",
    how: "How would you like it?", pickup: "Pickup", pickupSub: "from the shop", delivery: "Delivery", deliverySub: "to your door",
    area: "Area", chooseArea: "Choose area", min: "min.", free: "free", street: "Street", number: "No.", floor: "Floor", bell: "Doorbell / name", addrNotes: "Directions for the driver (e.g. side entrance)", itemNote: "Note", itemNotePh: "e.g. no onion, well done",
    saved: "Saved addresses",
    when: "When?", asap: "As soon as possible", later: "Later today", minutes: "minutes approx.",
    you: "Your details", name: "Full name", phone: "Mobile", email: "Email (for the card receipt)", privacyNote: "By ordering you accept our", termsLink: "ordering terms", privacyAnd: "· Your details are used only for your order:", privacyLink: "Privacy", notes: "Notes for the whole order",
    pay: "Payment", card: "Card online", cardSub: "secure payment via Viva", cash: "Cash", cashSubP: "on pickup", cashSubD: "to the driver",
    place: "Place order", placeCard: "Pay by card", wait: "One moment…",
    account: "Have an account? Sign in",
    accTitle: "Create an account (optional)", accSub: "See your orders, reorder in one tap and skip typing your address.", accPw: "Password (at least 6 characters)", hello: "Hi", myAccount: "My account", signin: "Sign in / Create account",
    payFail: "The card payment was not completed. Your order was not sent — please try again or choose cash.",
    minOrder: "Minimum order", addMore: "Add",
    terms: "Prices include VAT. The legal receipt is issued by the shop.",
  },
};

const CART_KEY = "papachristou_cart_v1";
const NOTES_KEY = "papachristou_cart_notes_v1";

// Τιμή ανά τρόπο: delivery = priceHomeCents αν οριστεί, αλλιώς τιμή πακέτου
let _DEL = false;
const up = (p) => (_DEL && p.priceHomeCents > 0 ? p.priceHomeCents : p.priceDeliveryCents);

export default function Order({ data, lang, site, payFail }) {
  const t = T[lang] || T.el;
  const router = useRouter();
  const en = lang === "en";
  const [cfg, setCfg] = useState(null);
  const [cart, setCart] = useState({});
  const [inotes, setInotes] = useState({}); // σχόλιο ανά προϊόν
  const [openNote, setOpenNote] = useState(null);
  const [pv, setPv] = useState(null); // προεπισκόπηση προϊόντος
  const [step, setStep] = useState("menu"); // menu | checkout
  const [sheet, setSheet] = useState(false); // καλάθι σε κινητό
  const [f, setF] = useState({ create_account: false, password: "", method: "pickup", area: "", street: "", number: "", floor: "", bell: "", addr_notes: "", when: "", name: "", phone: "", email: "", notes: "", payment: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(payFail ? t.payFail : "");

  useEffect(() => {
    try { const c = JSON.parse(localStorage.getItem(CART_KEY) || "{}"); if (c && typeof c === "object") setCart(c); } catch {}
    try { const n = JSON.parse(localStorage.getItem(NOTES_KEY) || "{}"); if (n && typeof n === "object") setInotes(n); } catch {}
    const preview = new URLSearchParams(location.search).get("preview") === "1";
    fetch("/api/orders").then((r) => r.json()).then((c) => {
      // ?preview=1: δοκιμή της σελίδας πριν ανοίξουν οι παραγγελίες (ο server δεν δέχεται παραγγελία)
      if (preview && !c.enabled) c = { ...c, enabled: true, open: true, preview: true, slots: ["20:00", "20:15", "20:30"] };
      setCfg(c);
      setF((x) => ({
        ...x,
        method: c.pickup ? "pickup" : "delivery",
        payment: c.card ? "card" : "cash",
        name: c.me?.name || x.name, phone: c.me?.phone || x.phone, email: c.me?.email || x.email,
        ...(c.delivery && c.me?.addresses?.[0] ? pickAddr(c.me.addresses[0]) : {}),
      }));
    }).catch(() => setCfg({ enabled: false }));
  }, []);
  useEffect(() => { try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {} }, [cart]);
  useEffect(() => { try { localStorage.setItem(NOTES_KEY, JSON.stringify(inotes)); } catch {} }, [inotes]);

  const products = data.products;
  const visibleCats = useMemo(() => data.categories.filter((c) => products.some((p) => p.categoryId === c.id)), [data, products]);
  const navCats = useMemo(() => visibleCats.map((c) => ({ id: c.id, name: catName(c, lang) })), [visibleCats, lang]);

  const lines = Object.entries(cart).map(([id, qty]) => ({ p: products.find((x) => x.id === id), qty })).filter((l) => l.p && l.p.available && l.qty > 0);
  const count = lines.reduce((n, l) => n + l.qty, 0);
  _DEL = f.method === "delivery";
  const subtotal = lines.reduce((n, l) => n + l.qty * up(l.p), 0);
  const zone = cfg?.zones?.find((z) => z.name === f.area);
  const isDel = f.method === "delivery";
  const fee = isDel && zone ? (zone.free_above_cents && subtotal >= zone.free_above_cents ? 0 : zone.fee_cents || 0) : 0;
  const minNeeded = isDel ? (zone ? zone.min_cents || 0 : 0) : cfg?.pickup_min_cents || 0;
  const total = subtotal + fee;
  const canOrder = cfg && cfg.enabled && (cfg.open || (cfg.slots || []).length > 0);

  const setQty = (id, q) => setCart((c) => { const n = { ...c }; if (q <= 0) delete n[id]; else n[id] = Math.min(50, q); return n; });
  const set = (patch) => setF((x) => ({ ...x, ...patch }));

  async function submit(e) {
    e.preventDefault();
    setErr("");
    if (subtotal < minNeeded) { setErr(`${t.minOrder}: ${formatPrice(minNeeded, lang)}`); return; }
    setBusy(true);
    try {
      const r = await fetch("/api/orders", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lang, create_account: !cfg.me && f.create_account, password: f.create_account ? f.password : "", method: f.method, payment: f.payment, name: f.name, phone: f.phone, email: f.email, notes: f.notes, website: f.website,
          wanted_at: f.when || null,
          address: isDel ? { street: f.street, number: f.number, area: f.area, floor: f.floor, bell: f.bell, notes: f.addr_notes } : null,
          items: lines.map((l) => ({ id: l.p.id, qty: l.qty, ...(inotes[l.p.id] && inotes[l.p.id].trim() ? { note: inotes[l.p.id].trim() } : {}) })),
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Σφάλμα");
      if (j.pay_url) { window.location.href = j.pay_url; return; }
      setCart({}); setInotes({});
      try { localStorage.removeItem(CART_KEY); } catch {}
      router.push(`/paraggelia/katastasi?id=${j.order.id}`);
    } catch (e2) {
      setErr(e2.message);
      setBusy(false);
    }
  }

  const statusPill = !cfg ? null : !cfg.enabled ? null : cfg.open
    ? <span className="od-pill ok">● {t.openNow}</span>
    : <span className="od-pill bad">● {cfg.reason === "paused" ? t.paused : t.closed}{cfg.opensAt ? ` · ${t.opensAt} ${cfg.opensAt}` : ""}</span>;

  const CartBox = (
    <div className="od-cart">
      <h3>{t.cart}</h3>
      {lines.length === 0 && <p className="od-muted">{t.empty}</p>}
      {lines.map((l) => (
        <div key={l.p.id} className="od-cline" style={{ flexWrap: "wrap" }}>
          <Qty q={l.qty} onChange={(q) => setQty(l.p.id, q)} small />
          <span className="od-cname">{prodName(l.p, lang)}
            {openNote !== l.p.id && (
              <button type="button" className="od-inote" onClick={() => setOpenNote(l.p.id)}>
                {inotes[l.p.id] ? `✎ ${inotes[l.p.id]}` : `+ ${t.itemNote}`}
              </button>
            )}
          </span>
          <span>{formatPrice(l.qty * up(l.p), lang)}</span>
          {openNote === l.p.id && (
            <input className="od-inote-in" autoFocus maxLength={120} placeholder={t.itemNotePh} value={inotes[l.p.id] || ""}
              onChange={(e) => setInotes({ ...inotes, [l.p.id]: e.target.value })}
              onBlur={() => setOpenNote(null)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setOpenNote(null); } }} />
          )}
        </div>
      ))}
      {lines.length > 0 && (
        <>
          <div className="od-sum"><span>{t.subtotal}</span><span>{formatPrice(subtotal, lang)}</span></div>
          {isDel && zone && <div className="od-sum"><span>{t.fee}</span><span>{fee ? formatPrice(fee, lang) : t.free}</span></div>}
          <div className="od-sum od-total"><span>{t.total}</span><span>{formatPrice(total, lang)}</span></div>
          {minNeeded > subtotal && <p className="od-warn">{t.minOrder} {formatPrice(minNeeded, lang)} · {t.addMore} {formatPrice(minNeeded - subtotal, lang)}</p>}
          {step === "menu" && (
            <button className="od-btn" disabled={!canOrder} onClick={() => { setStep("checkout"); setSheet(false); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
              {t.next} · {formatPrice(total, lang)}
            </button>
          )}
        </>
      )}
    </div>
  );

  return (
    <SiteShell lang={lang} site={site}>
      <PageHead title={`${t.title} — ${en ? SHOP.nameEn : SHOP.name}`} desc={en ? "Order souvlaki, kontosouvli and grilled plates online for pickup or delivery in Trikala." : "Παράγγειλε online κοντοσούβλι, σουβλάκια και μερίδες για παραλαβή ή διανομή στα Τρίκαλα."} path="/paraggelia" />

      <div className="od-wrap">
        <header className="od-head">
          <div className="od-acct">
            {cfg?.me
              ? <a href="/logariasmos" className="od-acct-me"><span className="av">{(cfg.me.name || "?").trim().charAt(0).toUpperCase()}</span><span><small>{t.hello}</small><b>{cfg.me.name?.split(" ")[0]}</b></span><em>{t.myAccount} ›</em></a>
              : <>
                  <a href="/logariasmos?next=/paraggelia" className="od-acct-b">👤 {en ? "Sign in" : "Σύνδεση"}</a>
                  <a href="/logariasmos?mode=register&next=/paraggelia" className="od-acct-b solid">{en ? "Sign up" : "Εγγραφή"}</a>
                </>}
          </div>
          <div className="od-kicker">{t.kicker}</div>
          <h1>{t.title}</h1>
          <div className="od-headrow">
            {statusPill}

          </div>
          {cfg && (en ? cfg.note_en || cfg.note : cfg.note) && <p className="od-note">{en ? cfg.note_en || cfg.note : cfg.note}</p>}
          {cfg && !cfg.enabled && (
            <div className="od-off"><span style={{ flex: "1 1 220px", minWidth: 0 }}>{t.off}</span> <a href={"tel:+30" + SHOP.phone} className="od-btn sm">☎ {SHOP.phone}</a></div>
          )}
          {err && step === "menu" && <div className="od-err">{err}</div>}
        </header>

        {step === "menu" && (
          <div className="od-grid">
            <div>
              <CategoryNav categories={navCats} />
              {visibleCats.map((cat) => (
                <section key={cat.id} id={"cat-" + cat.id} className="od-cat">
                  <h2>{catName(cat, lang)}</h2>
                  {products.filter((p) => p.categoryId === cat.id).map((p) => {
                    const q = cart[p.id] || 0;
                    const note = prodNote(p, lang);
                    return (
                      <div key={p.id} className={"od-item" + (p.available ? "" : " off") + (q ? " in" : "")}>
                        <button type="button" className="od-thumb" onClick={() => setPv(p)} aria-label={prodName(p, lang)}>
                          {p.image ? <img src={p.image} alt="" loading="lazy" /> : <span className="od-noimg" />}
                        </button>
                        <div className="od-body" role="button" tabIndex={0} style={{ cursor: "pointer" }} onClick={() => setPv(p)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setPv(p))}>
                          <div className="od-name">{prodName(p, lang)}</div>
                          {note && <div className="od-more">{lang === "en" ? "Description ›" : "Περιγραφή ›"}</div>}
                          <div className="od-price">{p.available ? formatPrice(up(p), lang) : t.unavailable}</div>
                        </div>
                        {p.available && cfg?.enabled && <Qty q={q} onChange={(n) => setQty(p.id, n)} />}
                      </div>
                    );
                  })}
                </section>
              ))}
            </div>
            <aside className="od-side">{CartBox}</aside>
          </div>
        )}

        {step === "checkout" && (
          <form className="od-grid" onSubmit={submit}>
            <div className="od-form">
              <button type="button" className="od-back" onClick={() => setStep("menu")}>← {t.back}</button>

              <fieldset>
                <legend>{t.how}</legend>
                <div className="od-seg">
                  {cfg.pickup && <Choice on={f.method === "pickup"} onClick={() => set({ method: "pickup" })} title={t.pickup} sub={`${t.pickupSub} · ~${cfg.prep_min}′`} />}
                  {cfg.delivery && <Choice on={f.method === "delivery"} onClick={() => set({ method: "delivery" })} title={t.delivery} sub={`${t.deliverySub} · ~${cfg.delivery_time_min}′`} />}
                </div>
                {isDel && (
                  <div className="od-fields">
                    {cfg.me?.addresses?.length > 0 && (
                      <div className="od-chips" aria-label={t.saved}>
                        {cfg.me.addresses.map((a, i) => (
                          <button type="button" key={i} className={"od-chip" + (a.street === f.street && a.number === f.number ? " on" : "")} onClick={() => set(pickAddr(a))}>
                            {a.street} {a.number}{a.area ? ", " + a.area : ""}
                          </button>
                        ))}
                      </div>
                    )}
                    <label className="od-l full">{t.area}
                      <select required value={f.area} onChange={(e) => set({ area: e.target.value })}>
                        <option value="">{t.chooseArea}</option>
                        {cfg.zones.map((z) => (
                          <option key={z.name} value={z.name}>
                            {z.name} — {z.fee_cents ? formatPrice(z.fee_cents, lang) : t.free}{z.min_cents ? ` · ${t.min} ${formatPrice(z.min_cents, lang)}` : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="od-l grow">{t.street}<input required value={f.street} onChange={(e) => set({ street: e.target.value })} autoComplete="address-line1" /></label>
                    <label className="od-l sm">{t.number}<input required value={f.number} onChange={(e) => set({ number: e.target.value })} /></label>
                    <label className="od-l sm">{t.floor}<input value={f.floor} onChange={(e) => set({ floor: e.target.value })} /></label>
                    <label className="od-l grow">{t.bell}<input value={f.bell} onChange={(e) => set({ bell: e.target.value })} /></label>
                    <label className="od-l full">{t.addrNotes}<input value={f.addr_notes} maxLength={160} onChange={(e) => set({ addr_notes: e.target.value })} /></label>
                  </div>
                )}
              </fieldset>

              <fieldset>
                <legend>{t.when}</legend>
                <div className="od-seg">
                  {cfg.open && <Choice on={!f.when} onClick={() => set({ when: "" })} title={t.asap} sub={`~${isDel ? cfg.delivery_time_min : cfg.prep_min} ${t.minutes}`} />}
                  {(cfg.slots || []).length > 0 && (
                    <label className={"od-choice" + (f.when ? " on" : "")}>
                      <b>{t.later}</b>
                      <select value={f.when} onChange={(e) => set({ when: e.target.value })} required={!cfg.open}>
                        <option value="">—</option>
                        {cfg.slots.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </label>
                  )}
                </div>
              </fieldset>

              <fieldset>
                <legend>{t.you}</legend>
                <div className="od-fields">
                  <label className="od-l grow">{t.name}<input required value={f.name} onChange={(e) => set({ name: e.target.value })} autoComplete="name" /></label>
                  <label className="od-l grow">{t.phone}<input required type="tel" inputMode="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} autoComplete="tel" placeholder="69…" /></label>
                  <label className="od-l full">{t.email}<input type="email" value={f.email} required={f.payment === "card" || f.create_account} onChange={(e) => set({ email: e.target.value })} autoComplete="email" /></label>
                  <label className="od-l full">{t.notes}<textarea rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
                  <p className="od-muted small" style={{ flex: "1 1 100%", margin: 0 }}>{t.privacyNote} <a href={lang === "en" ? "/oroi?lang=en" : "/oroi"} target="_blank" rel="noreferrer">{t.termsLink}</a> {t.privacyAnd} <a href={lang === "en" ? "/aporrito?lang=en" : "/aporrito"} target="_blank" rel="noreferrer">{t.privacyLink}</a></p>
                  {!cfg.me && (
                    <div className="od-acc">
                      <label className="od-acc-h">
                        <input type="checkbox" checked={f.create_account} onChange={(e) => set({ create_account: e.target.checked })} />
                        <span><b>{t.accTitle}</b><small>{t.accSub}</small></span>
                      </label>
                      {f.create_account && (
                        <label className="od-l full">{t.accPw}<input type="password" minLength={6} required value={f.password} onChange={(e) => set({ password: e.target.value })} autoComplete="new-password" /></label>
                      )}
                      <a href="/logariasmos?next=/paraggelia" className="od-link small">{t.account}</a>
                    </div>
                  )}
                  <input className="od-hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set({ website: e.target.value })} aria-hidden="true" />
                </div>
              </fieldset>

              <fieldset>
                <legend>{t.pay}</legend>
                <div className="od-seg">
                  {cfg.card && <Choice on={f.payment === "card"} onClick={() => set({ payment: "card" })} title={"💳 " + t.card} sub={<VivaBadge lang={lang} small />} />}
                  {cfg.cash && <Choice on={f.payment === "cash"} onClick={() => set({ payment: "cash" })} title={"💶 " + t.cash} sub={isDel ? t.cashSubD : t.cashSubP} />}
                </div>
              </fieldset>

              {err && <div className="od-err">{err}</div>}
              <button className="od-btn big" disabled={busy || lines.length === 0}>
                {busy ? t.wait : `${f.payment === "card" ? t.placeCard : t.place} · ${formatPrice(total, lang)}`}
              </button>
              <p className="od-muted small">{t.terms}</p>
            </div>
            <aside className="od-side">{CartBox}</aside>
          </form>
        )}
      </div>

      {step === "menu" && count > 0 && (
        <button className="od-bar" onClick={() => setSheet(true)}>
          <span className="od-badge">{count}</span> {t.cart} <b>{formatPrice(total, lang)}</b>
        </button>
      )}
      {pv && (() => {
        const q = cart[pv.id] || 0;
        const note = prodNote(pv, lang);
        return (
          <div className="mn-modal" role="dialog" aria-modal="true" aria-label={prodName(pv, lang)} onClick={() => setPv(null)}>
            <div className="mn-sheet" onClick={(e) => e.stopPropagation()}>
              <button className="mn-x" onClick={() => setPv(null)} aria-label="Κλείσιμο">✕</button>
              {pv.image ? <img src={pv.image} alt={prodName(pv, lang)} /> : <div className="mn-noimg" aria-hidden="true" />}
              <div className="mn-sheet-body">
                <div className="mn-line">
                  <h3>{prodName(pv, lang)}</h3>
                  <span className="mn-price">{pv.available ? formatPrice(up(pv), lang) : t.unavailable}</span>
                </div>
                {note && <p>{note}</p>}
                {pv.available && cfg?.enabled && (
                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}><Qty q={q} onChange={(n) => setQty(pv.id, n)} /></div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
      {sheet && (
        <div className="od-sheet" onClick={() => setSheet(false)}>
          <div className="od-sheet-in" onClick={(e) => e.stopPropagation()}>
            <button className="od-x" onClick={() => setSheet(false)} aria-label="Κλείσιμο">✕</button>
            {CartBox}
          </div>
        </div>
      )}
    </SiteShell>
  );
}

function pickAddr(a) { return { area: a.area || "", street: a.street || "", number: a.number || "", floor: a.floor || "", bell: a.bell || "", method: "delivery" }; }

function Choice({ on, onClick, title, sub }) {
  return (
    <button type="button" className={"od-choice" + (on ? " on" : "")} onClick={onClick} aria-pressed={on}>
      <b>{title}</b>{sub && <span>{sub}</span>}
    </button>
  );
}

function Qty({ q, onChange, small }) {
  if (!q) return <button type="button" className="od-add" onClick={() => onChange(1)} aria-label="+">+</button>;
  return (
    <span className={"od-qty" + (small ? " sm" : "")}>
      <button type="button" onClick={() => onChange(q - 1)} aria-label="−">−</button>
      <b>{q}</b>
      <button type="button" onClick={() => onChange(q + 1)} aria-label="+">+</button>
    </span>
  );
}
