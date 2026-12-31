import { features, xSplit, xName, xPrice } from "../lib/posFeatures";
import Head from "next/head";
import DayReport from "../components/DayReport";
import { TableShape, DecorShape, FloorBase } from "../lib/floorDraw";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
const Floor3D = dynamic(() => import("../components/admin/Floor3D"), { ssr: false, loading: () => <div className="pos-center">Φόρτωση 3D…</div> });

// POS εστίασης — οθόνη σερβιτόρου (κινητό). Τραπέζια → παραγγελία (γύροι = δελτία 8.6) → πληρωμή (απόδειξη 11.1).
const eur = (c) => (Number(c || 0) / 100).toFixed(2).replace(".", ",") + " €";
const mins = (iso) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
const REASONS = ["Λάθος καταχώρηση", "Άλλαξε γνώμη ο πελάτης", "Δεν υπάρχει το είδος", "Καθυστέρηση"];

// δικαίωμα του χρήστη (ο server το ελέγχει ούτως ή άλλως)
const can = (user, p) => !user || !user.perms || user.perms.includes(p);
// Εκτυπωτής ΔΕΠΑ/αποδείξεων για ΑΥΤΗ τη συσκευή (αν οριστεί υπερισχύει του καναλιού)
const devPrinter = () => { try { return localStorage.getItem("pos_dev_printer") || ""; } catch { return ""; } };
const devPrinterDepa = () => { try { return localStorage.getItem("pos_dev_printer_depa") || ""; } catch { return ""; } };
let DEV_ID = "";
const devId = () => {
  if (DEV_ID) return DEV_ID;
  try { DEV_ID = localStorage.getItem("pos_dev_id") || ""; if (!DEV_ID) { DEV_ID = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("pos_dev_id", DEV_ID); } } catch { DEV_ID = DEV_ID || Math.random().toString(36).slice(2); }
  return DEV_ID;
};
// Ζωντανή ανανέωση με έξυπνο ρυθμό: κάθε 3″ όσο κάποιος χρησιμοποιεί τη συσκευή (2′ από το τελευταίο άγγιγμα),
// κάθε 12″ όταν είναι αδρανής, καθόλου όταν η οθόνη είναι κρυφή — για να μη «καίμε» αιτήματα του server/βάσης.
let LAST_ACT = Date.now();
if (typeof window !== "undefined") ["pointerdown", "keydown", "touchstart"].forEach((ev) => window.addEventListener(ev, () => { LAST_ACT = Date.now(); }, { passive: true, capture: true }));
function useLivePoll(fn, deps = []) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    let alive = true, t = null;
    const loop = () => {
      if (!alive) return;
      const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
      if (!hidden) { try { ref.current(); } catch (e) {} }
      t = setTimeout(loop, Date.now() - LAST_ACT < 120000 ? 3000 : 12000);
    };
    t = setTimeout(loop, 3000);
    return () => { alive = false; clearTimeout(t); };
  }, deps);
}
// Ανανέωση όταν η συσκευή «ξυπνά» / ξαναγίνεται ορατή (οι χρονομετρητές παγώνουν στο παρασκήνιο)
function useWake(fn) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    const go = () => { if (document.visibilityState === "visible") ref.current(); };
    document.addEventListener("visibilitychange", go); window.addEventListener("focus", go); window.addEventListener("online", go);
    return () => { document.removeEventListener("visibilitychange", go); window.removeEventListener("focus", go); window.removeEventListener("online", go); };
  }, []);
}
// Κλείδωμα της ανοιχτής παραγγελίας σε αυτή τη συσκευή (heartbeat κάθε 7″)
function useCartLock(id, mode) {
  const [by, setBy] = useState(null);
  const modeRef = useRef(mode); modeRef.current = mode;
  const force = useRef(false);
  const beat = useRef(null);
  beat.current = async () => {
    if (!id || String(id).startsWith("tmp")) return;
    try { const r = await api("lock", { ticket_id: id, mode: modeRef.current, force: force.current }); force.current = false; setBy(r.ok ? null : r.by); } catch (e) {}
  };
  useEffect(() => {
    setBy(null);
    if (!id) return;
    beat.current();
    const t = setInterval(() => { if (document.visibilityState !== "hidden") beat.current(); }, 10000);
    return () => { clearInterval(t); try { fetch("/api/pos/unlock", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", "x-pos-dev": devId() }, body: JSON.stringify({ ticket_id: id }) }); } catch (e) {} };
  }, [id]);
  useEffect(() => { if (id) beat.current(); }, [mode]);
  useWake(() => beat.current());
  return { by, take: () => { force.current = true; beat.current(); } };
}
// Ειδοποίηση όταν οι εκτυπώσεις δεν βγαίνουν (εκτυπωτής χωρίς χαρτί/εκτός, ή κανένα PapaPrint σε λειτουργία)
function PrintAlert({ p }) {
  if (!p || (!p.errors.length && !p.waiting)) return null;
  return (
    <div className="printalert">
      ⚠ {p.errors.length ? <>Δεν τυπώνει: <b>{p.errors.map((e) => e.name).join(", ")}</b> ({p.errors[0].error}). </> : null}
      {p.waiting ? <><b>{p.waiting}</b> χαρτιά περιμένουν — έλεγξε ότι τρέχει το PapaPrint (πράσινο εικονίδιο). </> : null}
      Αν χρειαστεί, επανεκτύπωση από την παραγγελία.
    </div>
  );
}
function LockBar({ lk }) {
  if (!lk.by) return null;
  return (
    <div className="lockbar">🔒 Το {lk.by.mode === "pay" ? "πληρώνει" : "έχει ανοιχτό"} ο/η <b>{lk.by.name}</b> σε άλλη συσκευή — μόνο προβολή
      {lk.by.mode !== "pay" && <button onClick={lk.take}>Πάρ' το</button>}
    </div>
  );
}
async function api(action, body, method) {
  const r = await fetch(`/api/pos/${action}${method === "GET" && body ? "?" + new URLSearchParams(body) : ""}`, {
    method: method || "POST",
    headers: { "Content-Type": "application/json", "x-pos-printer": devPrinter(), "x-pos-printer-depa": devPrinterDepa(), "x-pos-dev": devId() },
    body: method === "GET" ? undefined : JSON.stringify(body || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && action !== "login") throw Object.assign(new Error(j.error || "Σύνδεση ξανά."), { auth: true });
  if (r.status === 410) throw Object.assign(new Error(j.error || "Η παραγγελία έκλεισε."), { gone: true });
  if (!r.ok) throw new Error(j.error || "Σφάλμα");
  return j;
}

// ---------- πληρωμή με κάρτα σε τερματικό (Viva μέσω Wrapp): αναμονή ολοκλήρωσης ----------
let TERM_SET = null;
// Δελτίο 8.6 στο παρασκήνιο: η κουζίνα έχει ήδη τυπώσει, ο σερβιτόρος δεν περιμένει την ΑΑΔΕ
const NOTE_BUSY = {};
function issueNoteBg(cartId, onErr, tries = 3) {
  if (!cartId || NOTE_BUSY[cartId]) return;
  NOTE_BUSY[cartId] = Date.now();
  api("issue-note", { ticket_id: cartId })
    .then((r) => { delete NOTE_BUSY[cartId]; if (r && r.busy) setTimeout(() => issueNoteBg(cartId, onErr, tries), 4000); })
    .catch((e) => { delete NOTE_BUSY[cartId]; if (tries > 1) setTimeout(() => issueNoteBg(cartId, onErr, tries - 1), 3000); else if (onErr) onErr(e); });
}
// δίχτυ ασφαλείας: τραπέζια με είδη χωρίς ΜΑΡΚ για >20'' → ξαναδοκιμή
function retryNotes(j, onErr) {
  for (const o of (j && j.open) || []) if (o.nf && (!o.nf_at || Date.now() - new Date(o.nf_at).getTime() > 20000)) issueNoteBg(o.id, onErr, 1);
}

function waitTerminal(cartId, total, payment, ticketNo) {
  return new Promise((resolve) => (TERM_SET ? TERM_SET({ cartId, total, payment, ticketNo, resolve, t0: Date.now() }) : resolve({ state: "failed" })));
}
// κλήση πληρωμής: αν η Wrapp στείλει το ποσό στο τερματικό, περιμένουμε την ολοκλήρωση
async function payApi(action, body) {
  // Αν μόλις στάλθηκε στην κουζίνα, το δελτίο 8.6 εκδίδεται ακόμα — περιμένουμε αυτόματα (έως ~25″) αντί για μήνυμα λάθους
  let r;
  for (let i = 0; ; i++) {
    try { r = await api(action, (body && (body.payment === "card" || body.payment === "iris")) ? { ...body, term: curTerm() } : body); break; }
    catch (e) { if (i < 12 && /Εκδίδεται ακόμα δελτίο/.test(e.message || "")) { await new Promise((ok) => setTimeout(ok, 2000)); continue; } throw e; }
  }
  if (!r.pending) return r;
  const fr = await waitTerminal(body.ticket_id, r.total, body.payment, r.ticket_no);
  if (fr.state === "done") return { ...fr, receipt: true, view: null };
  const how = body.payment === "iris" ? "IRIS" : "κάρτα";
  throw Object.assign(new Error(fr.state === "aborted" ? `Η πληρωμή με ${how} ακυρώθηκε — δεν κόπηκε απόδειξη.` : `Η πληρωμή με ${how} δεν ολοκληρώθηκε` + (fr.status ? " (" + fr.status + ")" : "") + " — δεν κόπηκε απόδειξη."), { cardFail: true });
}
function TerminalWait() {
  const [t, setT] = useState(null);
  const [, tick] = useState(0);
  const [abortBusy, setAbortBusy] = useState(false);
  useEffect(() => { TERM_SET = setT; return () => { TERM_SET = null; }; }, []);
  useEffect(() => {
    if (!t) return;
    let alive = true;
    const finish = (r) => { if (!alive) return; alive = false; setT(null); setAbortBusy(false); t.resolve(r); };
    // η αναμονή έκλεισε αλλού (π.χ. το ολοκλήρωσε ο server όσο το κινητό ήταν εκτός σύνδεσης) → τι έγινε πραγματικά;
    const outcome = async () => {
      try {
        const o = await api("pay-outcome", { ticket_id: t.cartId, ticket_no: t.ticketNo, since: t.t0 - 5000 });
        if (o.state === "done") finish({ ...o, state: "done" });
        else if (o.state === "failed") finish(o);
        else finish({ state: "failed", status: "η αναμονή έκλεισε — έλεγξε το τραπέζι" });
      } catch (e) { finish({ state: "failed", status: "έλεγξε το τραπέζι" }); }
    };
    let inflight = false;
    const poll = async () => {
      if (inflight) return; inflight = true;
      try {
        const r = await api("pay-status", { ticket_id: t.cartId });
        if (r.state === "done" || r.state === "failed") finish(r);
        else if (r.state === "none") await outcome();
      } catch (e) { if (e.gone) await outcome(); }
      inflight = false;
    };
    const iv = setInterval(() => { poll(); tick((x) => x + 1); }, 1000);
    t.finish = finish;
    return () => { alive = false; clearInterval(iv); };
  }, [t]);
  if (!t) return null;
  const secs = Math.round((Date.now() - t.t0) / 1000);
  return (
    <div className="pos-kpw" style={{ zIndex: 90, alignItems: "center" }}>
      <div className="rg-modal term">
        <div className="mh">{t.payment === "iris" ? "📲 Πληρωμή IRIS" : "💳 Πληρωμή με κάρτα"}</div>
        <div className="mt">{eur(t.total)}</div>
        <div className="term-wait"><span className="term-dot" /> {t.payment === "iris" ? "Ο πελάτης σκανάρει το QR στο τερματικό…" : "Περιμένω τον πελάτη στο τερματικό…"} {secs}″</div>
        <button className="pos-btn big x-cancel" disabled={abortBusy} onClick={async () => {
          setAbortBusy(true);
          try { const r = await api("pay-abort", { ticket_id: t.cartId }); if (t.finish) t.finish(r.paid ? { ...r, state: "done" } : { state: "aborted" }); }
          catch (e) { setAbortBusy(false); }
        }}>{abortBusy ? "Ακύρωση…" : "✕ Ακύρωση πληρωμής"}</button>
      </div>
    </div>
  );
}

// Ρυθμίσεις εμφάνισης ανά συσκευή (αποθηκεύονται στη συσκευή)
// Χρωματικά θέματα (κλάση th-<κλειδί> στο .pos)
const THEMES = [
  ["ember", "Κάρβουνο", "#1a1614", "#e8692c"],
  ["navy", "Νύχτα", "#0e1420", "#3b82f6"],
  ["wine", "Κρασί", "#1a1013", "#c2415d"],
  ["dark", "Πράσινο", "#0f1512", "#2f9e5f"],
  ["cream", "Κρεμ", "#f6f1ea", "#c2562a"],
  ["light", "Λευκό", "#f4f6f5", "#1f8a4c"],
  ["taverna", "Ψητοπωλείο", "#f6f2ea", "#b5502a"],
  ["black", "Μαύρο παστέλ", "#000000", "#F0997B"],
  ["cards", "Κάρτες", "#eef1f6", "#f28c18"],
  ["pro", "Επίσημο λευκό", "#e9ecef", "#1f2937"],
  ["prodark", "Επίσημο σκούρο", "#0f1419", "#3b82f6"],
  ["deep", "Μπλε Pro", "#0a1020", "#4c7cf3"],
  ["graphite", "Γραφίτης", "#1e293b", "#3b82f6"],
  ["navygold", "Navy & χρυσό", "#0f2a4a", "#b08d57"],
  ["minimal", "Λευκό minimal", "#ffffff", "#111827"],
  ["premium", "Σκούρο premium", "#0b0d10", "#14b8a6"],
];
// εικονίδιο κατηγορίας από το όνομα (για τα θέματα με μεγάλα κουμπιά κατηγοριών)
const CAT_IC = [[/ΚΑΦΕ|COFFEE|ESPRESSO/, "☕"], [/ΑΝΑΨΥΚ|SOFT|ΑΝΑΨ/, "🥤"], [/ΝΕΡ/, "💧"], [/ΜΠΥΡ|BEER/, "🍺"], [/ΚΡΑΣ|ΟΙΝ|WINE/, "🍷"], [/ΤΣΙΠΟΥΡ|ΟΥΖ|ΠΟΤ|ΑΠΟΣΤ/, "🥃"],
  [/ΓΛΥΚ|DESSERT/, "🍰"], [/ΠΑΓΩΤ/, "🍨"], [/ΣΑΛΑΤ/, "🥗"], [/ΣΟΥΒΛ|ΚΑΛΑΜΑΚ/, "🍢"], [/ΠΙΤ|ΤΥΛΙΧΤ|ΓΥΡ/, "🥙"], [/ΠΑΤΑΤ/, "🍟"], [/ΜΠΙΦΤ|ΜΠΕΡΓΚ|BURGER/, "🍔"],
  [/ΚΟΤΟΠ|ΚΟΤΟ|CHICKEN/, "🍗"], [/ΨΗΤ|ΚΡΕΑΤ|ΣΧΑΡ|ΜΠΡΙΖ|ΠΑΪΔ|ΠΑΙΔ|ΚΟΝΤΟΣΟΥΒΛ/, "🍖"], [/ΟΡΕΚΤ|ΜΕΖ|ΣΥΝΟΔ|ΑΛΟΙΦ|ΣΑΛΤΣ|ΝΤΙΠ/, "🥟"], [/ΤΥΡ|ΣΑΓΑΝ/, "🧀"],
  [/ΨΑΡ|ΘΑΛΑΣ/, "🐟"], [/ΜΑΓΕΙΡ|ΦΑΓΗΤ|ΠΙΑΤ/, "🍲"], [/ΖΥΜΑΡ|ΠΑΣΤ|ΜΑΚΑΡ/, "🍝"], [/ΠΙΤΣ|PIZZA/, "🍕"], [/ΨΩΜ|ΑΡΤΟ/, "🍞"], [/ΠΑΙΔ|KIDS/, "🧒"], [/ΠΡΟΣΦ|ΜΕΝΟΥ|COMBO/, "⭐"], [/ΧΥΜ|ΡΟΦΗΜ/, "🧃"], [/ΤΣΑ/, "🍵"]];
const catIcon = (n) => { const u = upEl(n); const m = CAT_IC.find(([re]) => re.test(u)); return m ? m[1] : "🍽"; };
// Θέμα από το διαχειριστικό: "" = ελεύθερο · "proany" = Επίσημο σκούρο/λευκό ανά συσκευή · αλλιώς σταθερό
const PRO2 = ["prodark", "pro", "graphite", "navygold", "minimal", "premium"];
const SKIN_L = { graphite: 1, navygold: 1, minimal: 1 };
const effTheme = (ui) => { const f = FEAT.force_theme; if (!f) return ui.theme; if (f === "proany") return ui.proPick && PRO2.includes(ui.theme) ? ui.theme : "prodark"; return f; };
const themeList = () => { const f = FEAT.force_theme; if (!f) return THEMES; if (f === "proany") return THEMES.filter((t) => PRO2.includes(t[0])); return []; };
const LIGHT = { cream: 1, light: 1, black: 1, taverna: 1, cards: 1, pro: 1, graphite: 1, navygold: 1, minimal: 1 }; // το «Μαύρο παστέλ» κρατά τα παστέλ χρώματα του ανοιχτού θέματος
const HUES = [18, 205, 140, 280, 45, 340, 175, 100, 240, 0];
// κεφαλαία χωρίς τόνους (τα διαλυτικά μένουν), για το θέμα «Κάρτες»
const upEl = (t) => String(t || "").normalize("NFD").replace(/[\u0301\u0384]/g, "").normalize("NFC").toLocaleUpperCase("el-GR");
const nameFor = (ui, t) => (ui && ui.theme === "cards" ? upEl(t) : t);
function catNameOf(catalog, id) { const c = catalog && catalog.cats.find((x) => x.id === id); return c ? c.name : ""; }
// Χρώμα πλακιδίου από το προϊόν (όπως στο FastOrder) με αναγνώσιμο κείμενο
function tileStyle(catalog, it) {
  const st = catSt(catalog, it.cat);
  const m = /^#([0-9a-f]{6})$/i.exec(it.color || "");
  if (!m) return st;
  const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return { ...st, background: it.color, borderColor: "rgba(0,0,0,.18)", "--tx": lum > 0.6 ? "#14181f" : "#ffffff", "--pc": it.color };
}
function catName(catalog, id) { const c = catalog && catalog.cats.find((x) => x.id === id); return c ? upEl(c.name) : ""; }
// Χρώμα κατηγορίας: από το διαχειριστικό (Κατάλογος → κατηγορία → χρώμα), αλλιώς αυτόματο
function hexHue(hex) { const m = /^#([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return null; const n = parseInt(m[1], 16); const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 210; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = Math.round(h * 60); return h < 0 ? h + 360 : h; }
function catCol(catalog, id) { const c = catalog && catalog.cats.find((x) => x.id === id); return c && /^#[0-9a-f]{6}$/i.test(c.color || "") ? c.color : null; }
function catHue(catalog, id) { const cc = catCol(catalog, id); if (cc) return hexHue(cc); const i = catalog ? catalog.cats.findIndex((c) => c.id === id) : 0; return HUES[(i < 0 ? 0 : i) % HUES.length]; }
const lumOf = (hex) => { const m = /^#([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return null; const n = parseInt(m[1], 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
const catSt = (catalog, id) => { const cc = catCol(catalog, id); if (!cc) return { "--h": catHue(catalog, id) }; const l = lumOf(cc); return { "--h": catHue(catalog, id), "--cc": cc, "--ctx": l > 0.62 ? "#111827" : "#ffffff" }; };
const UI_DEFAULT = { layout: "tiles", size: "m", theme: "dark", prices: true, cols: 0, catColor: false };
function useUi() {
  const key = MODE === "counter" ? "pos_ui_c3" : "pos_ui_m4";
  const def = MODE === "counter" ? { ...UI_DEFAULT, theme: "pro" } : { ...UI_DEFAULT, theme: "pro", catColor: true };
  const [ui, setUi] = useState(def);
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(key) || "null"); if (v) { if (!v.pro1) { if (v.theme === "cards") v.theme = "pro"; v.pro1 = 1; localStorage.setItem(key, JSON.stringify(v)); } setUi({ ...def, ...v }); } } catch (e) {} }, []);
  const set = (patch) => setUi((u) => { const n = { ...u, ...patch }; try { localStorage.setItem(key, JSON.stringify(n)); } catch (e) {} return n; });
  return [ui, set];
}

// Δύο εφαρμογές: /pos (κινητό σερβιτόρου, πάντα στενή διάταξη) και /tameio (ταμείο, πάντα φαρδιά διάταξη)
let MODE = "mobile";
// Τρεις κατάλογοι τιμών: τραπέζι / πακέτο / delivery — η τιμή εξαρτάται από την τρέχουσα παραγγελία
let _curT = null;
const chanOf = (t) => (!t ? (MODE === "counter" ? "pack" : "table") : t.kind === "table" ? "table" : t.customer && (t.customer.type === "delivery" || t.customer.platform) ? "dlv" : "pack");
const prc = (it, t = _curT) => { const ch = chanOf(t); return ch === "table" ? it.price : ch === "dlv" ? (it.pDl || it.pPk || it.price) : (it.pPk || it.price); };
let FEAT = features({}); // παραμετρικές λειτουργίες από το διαχειριστικό (POS → 🎛 Λειτουργίες)
const setFeat = (F) => { if (F && typeof F === "object") FEAT = { ...features({}), ...F }; };
// Τερματικά καρτών του ταμείου + λειτουργία (live/δοκιμαστικό), από το floor
let TERMS = [], TERM_DEF = null, POS_LIVE = null;
let EDITING = new Set();
const setCfg = (c) => { if (!c) return; TERMS = c.terms || []; TERM_DEF = c.term_default || null; POS_LIVE = c.live; EDITING = new Set(c.editing || []); };
const curTerm = () => { let t = null; try { t = localStorage.getItem("pos_term"); } catch {} return TERMS.some((x) => String(x.id) === String(t)) ? t : TERM_DEF; };
function TermPick() {
  const [t, setT] = useState(curTerm());
  if (TERMS.length < 2) return null;
  return (
    <div className="term-pick">
      <span>Τερματικό:</span>
      {TERMS.map((x) => <button key={x.id} className={String(t) === String(x.id) ? "on" : ""} onClick={() => { try { localStorage.setItem("pos_term", x.id); } catch {} setT(x.id); }}>{x.name}</button>)}
    </div>
  );
}
function TestBanner() {
  if (POS_LIVE !== false) return null;
  return <div className="test-banner">🧪 ΔΟΚΙΜΑΣΤΙΚΟ — τα παραστατικά δεν έχουν φορολογική ισχύ</div>;
}
function useWide() { return MODE === "counter"; }

// Ειδοποίηση εισερχόμενης κλήσης (από το modem μέσω του προγράμματος αναγνώρισης κλήσεων)
function CallBanner({ onOrder, onErr }) {
  const [call, setCall] = useState(null);
  const [info, setInfo] = useState(null);
  const seen = useRef(new Set());
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const { calls } = await api("calls", null, "GET");
        const c = (calls || []).find((x) => !x.handled && Date.now() - new Date(x.at).getTime() < 180000 && !seen.current.has(x.id));
        if (c && alive && (!call || call.id !== c.id)) {
          setCall(c); setInfo(null);
          try { const i = await api("caller", { number: c.number }, "GET"); if (alive) setInfo(i); } catch (e) {}
          try { new Audio("data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=").play().catch(() => {}); } catch (e) {}
        }
      } catch (e) { if (e.auth) onErr(e); }
    };
    tick(); const t = setInterval(tick, 3000);
    return () => { alive = false; clearInterval(t); };
  }, [call && call.id]);
  if (!call) return null;
  const close = async () => { seen.current.add(call.id); setCall(null); try { await api("call-done", { id: call.id }); } catch (e) {} };
  const c = info && info.customer;
  return (
    <div className="pos-call">
      <div className="ci">📞</div>
      <div className="cb">
        <div className="cn">{call.number}{c && c.name ? ` · ${c.name}` : ""}</div>
        <div className="cs">
          {info ? (c ? [c.address, c.orders_count ? `${c.orders_count} online παραγγελίες` : null, c.notes].filter(Boolean).join(" · ") || "Γνωστός πελάτης" : "Νέος αριθμός") : "Αναζήτηση πελάτη…"}
          {info && info.reservations && info.reservations.length > 0 && <> · 📅 κράτηση {info.reservations[0].res_date.slice(5).split("-").reverse().join("/")} {String(info.reservations[0].res_time).slice(0, 5)} ({info.reservations[0].party_size} άτ.)</>}
          {info && info.orders && info.orders[0] && <div className="co">Τελευταία: {info.orders[0].items}</div>}
        </div>
      </div>
      <button className="pos-btn" onClick={() => { seen.current.add(call.id); const cc = call; setCall(null); onOrder({ phone: cc.number, name: (c && c.name) || "", address: (c && c.address) || "", notes: "", call_id: cc.id }); }}>Νέα παραγγελία</button>
      <button className="x-close sq" onClick={close} aria-label="Κλείσιμο">✕</button>
    </div>
  );
}

// Φόρμα πελάτη για τηλεφωνική παραγγελία (με αναζήτηση από το τηλέφωνο)
function PhoneForm({ init, onCancel, onOpen, onErr }) {
  const [f, setF] = useState({ phone: "", name: "", address: "", notes: "", type: "pickup", ...(init || {}) });
  const [hist, setHist] = useState(null);
  useEffect(() => {
    const d = String(f.phone || "").replace(/\D/g, "");
    if (d.length < 10) { setHist(null); return; }
    const t = setTimeout(async () => {
      try {
        const i = await api("caller", { number: d }, "GET");
        setHist(i);
        if (i.customer) setF((x) => ({ ...x, name: x.name || i.customer.name || "", address: x.address || i.customer.address || "" }));
      } catch (e) {}
    }, 350);
    return () => clearTimeout(t);
  }, [f.phone]);
  return (
    <Sheet title="Τηλεφωνική παραγγελία" onClose={onCancel}>
      <div className="pos-chips">
        <button className={f.type === "pickup" ? "on" : ""} onClick={() => setF({ ...f, type: "pickup" })}>🛍 Παραλαβή</button>
        <button className={f.type === "delivery" ? "on" : ""} onClick={() => setF({ ...f, type: "delivery" })}>🛵 Διανομή</button>
      </div>
      <input className="dnote" inputMode="tel" placeholder="Τηλέφωνο" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
      <input className="dnote" placeholder="Όνομα" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      {f.type === "delivery" && <input className="dnote" placeholder="Διεύθυνση, όροφος, κουδούνι" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />}
      <input className="dnote" placeholder="Σημειώσεις (π.χ. ώρα παραλαβής)" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
      {hist && hist.orders && hist.orders.length > 0 && <div className="pos-hint" style={{ textAlign: "left" }}>Τελευταίες: {hist.orders.map((o) => o.items).join(" | ")}</div>}
      <button className="pos-btn big" disabled={!f.phone && !f.name} onClick={async () => { try { const j = await api("counter", { kind: "phone", customer: f, call_id: f.call_id }); onOpen(j.ticket_id); } catch (e) { onErr(e); } }}>Άνοιγμα παραγγελίας</button>
    </Sheet>
  );
}

export function PosApp({ mode = "mobile" }) {
  MODE = mode;
  return <Pos />;
}

function Pos() {
  const [ui, setUi] = useUi();
  const [user, setUser] = useState(undefined);
  useEffect(() => { if (user) { try { localStorage.setItem("pos_trusted", "1"); } catch {} } }, [user]);
  const [toast, setToast] = useState(null);
  const say = (m, bad) => { setToast({ m, bad }); setTimeout(() => setToast(null), bad ? 4500 : 2200); };
  const [ticketId, setTicketId] = useState(null);
  const [phoneForm, setPhoneForm] = useState(null);
  const [ext, setExt] = useState(null);

  useEffect(() => { api("me", null, "GET").then((j) => { setFeat(j.F); setUser(j.user); }).catch(() => setUser(null)); }, []);
  const onErr = (e) => { if (e.auth) setUser(null); say(e.message, true); };

  // Κουμπί «πίσω» (Android/browser): κλείνει παράθυρο → βγαίνει από τραπέζι → ζητά επιβεβαίωση για έξοδο
  const navRef = useRef({});
  navRef.current = { ticketId, phoneForm };
  const [exitAsk, setExitAsk] = useState(false);
  const exitRef = useRef(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const arm = () => { try { history.pushState({ posGuard: 1 }, ""); } catch {} };
    arm();
    const onPop = () => {
      if (exitRef.current) return;
      const n = navRef.current;
      const ov = [...document.querySelectorAll(".pos-sheet-back,.pos-kpw")].pop();
      if (ov) { ov.dispatchEvent(new MouseEvent("click", { bubbles: true })); arm(); return; }
      if (n.phoneForm) { setPhoneForm(null); arm(); return; }
      if (n.ticketId) { setTicketId(null); arm(); return; }
      arm(); setExitAsk(true);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const doExit = () => { exitRef.current = true; setExitAsk(false); try { history.go(-2); } catch {} setTimeout(() => { try { window.close(); } catch {} }, 400); };

  return (
    <div lang="el" className={(() => { const th = effTheme(ui); return "pos th-" + th + (th === "pro" ? " th-cards" : th === "prodark" ? " th-pro th-cards" : SKIN_L[th] ? " th-pro th-cards th-sk" : th === "premium" ? " th-pro th-prodark th-cards th-sk" : "") + (LIGHT[th] ? " light" : ""); })()}>
      <Head>
        <title>{MODE === "counter" ? "Ταμείο — Παπαχρήστου" : "POS — Παπαχρήστου"}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
      </Head>
      {user === undefined ? <div className="pos-center">Φόρτωση…</div>
        : !user ? <Login onIn={setUser} />
        : MODE === "counter" ? <Register user={user} ui={ui} setUi={setUi} ext={ext} setExt={setExt} onPhone={(init) => setPhoneForm(init || {})} say={say} onErr={onErr} onOut={async () => { await api("logout"); setUser(null); }} />
        : ticketId ? <Ticket id={ticketId} user={user} ui={ui} setUi={setUi} onBack={() => setTicketId(null)} say={say} onErr={onErr} />
        : <Floor user={user} onOpen={setTicketId} onPhone={() => setPhoneForm({})} say={say} onErr={onErr} onOut={async () => { await api("logout"); setUser(null); }} />}
      {exitAsk && (
        <div className="pos-kpw pos-exit" onClick={() => setExitAsk(false)}>
          <div className="rg-modal" style={{ maxWidth: 360, textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: "0 0 8px" }}>Έξοδος από την εφαρμογή;</h3>
            <div className="tt-hint" style={{ marginBottom: 12 }}>Πάτησες «πίσω». Θέλεις σίγουρα να βγεις;</div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="pos-btn ex-stay" style={{ flex: 1 }} onClick={() => setExitAsk(false)}>✓ Μένω</button>
              <button className="pos-ghost ex-go" style={{ flex: 1 }} onClick={doExit}>🚪 Έξοδος</button>
            </div>
          </div>
        </div>
      )}
      {FEAT.update_banner && <UpdateBanner />}
      {user && <TestBanner />}
      {user && FEAT.kds_enabled && FEAT.ready_notify && (can(user, "tables") || can(user, "register")) && <ReadyWatch user={user} />}
      {user && MODE === "counter" && <CallBanner onOrder={(init) => setPhoneForm(init)} onErr={onErr} />}
      {phoneForm && MODE === "counter" && <CustomerForm init={phoneForm} onCancel={() => setPhoneForm(null)} onOpen={(id) => { setPhoneForm(null); setExt({ id, tab: "deliv" }); }} onSaved={(id) => { setPhoneForm(null); setExt({ id, tab: "deliv" }); }} onErr={onErr} />}
      {phoneForm && MODE !== "counter" && <PhoneForm init={phoneForm} onCancel={() => setPhoneForm(null)} onOpen={(id) => { setPhoneForm(null); if (MODE === "counter") setExt({ id, tab: "deliv" }); else setTicketId(id); }} onErr={onErr} />}
      {user && <TerminalWait />}
      {user && <CoversHost />}
      {toast && <div className={"pos-toast" + (toast.bad ? " bad" : "")}>{toast.m}</div>}
      <style jsx global>{CSS}</style>
    </div>
  );
}

function Login({ onIn }) {
  const [u, setU] = useState(""), [p, setP] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const [pinMode, setPinMode] = useState(() => { try { return localStorage.getItem("pos_trusted") === "1"; } catch { return false; } });
  const [pin, setPin] = useState("");
  async function go(e) {
    e.preventDefault(); setBusy(true); setErr("");
    try { const j = await api("login", { username: u, password: p }); try { localStorage.setItem("pos_trusted", "1"); } catch {} onIn(j.user); } catch (x) { setErr(x.message); }
    setBusy(false);
  }
  async function goPin(v) {
    if (busy || v.length < 4) return;
    setBusy(true); setErr("");
    try { const j = await api("pin-login", { pin: v }); onIn(j.user); } catch (x) { setErr(x.message); setPin(""); }
    setBusy(false);
  }
  const press = (k) => {
    if (busy) return;
    if (k === "⌫") return setPin((x) => x.slice(0, -1));
    if (k === "OK") return goPin(pin);
    const v = (pin + k).slice(0, 6); setPin(v); if (v.length === 6) goPin(v);
  };
  if (pinMode) return (
    <div className="pos-login pin-login">
      <div className="pos-logo">ΠΑΠΑΧΡΗΣΤΟΥ <small>POS</small></div>
      <div className="pin-dots">{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={i < pin.length ? "on" : i < 4 ? "" : "opt"} />)}</div>
      {err && <div className="pos-err">{err}</div>}
      <div className="pin-pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "OK"].map((k) => <button key={k} type="button" disabled={busy || (k === "OK" && pin.length < 4)} className={k === "OK" ? "ok" : k === "⌫" ? "bk" : ""} onClick={() => press(k)}>{busy && k === "OK" ? "…" : k}</button>)}
      </div>
      <button type="button" className="pos-ghost" style={{ marginTop: 10 }} onClick={() => { setPinMode(false); setErr(""); }}>Σύνδεση με όνομα χρήστη & κωδικό</button>
    </div>
  );
  return (
    <form className="pos-login" onSubmit={go}>
      <div className="pos-logo">ΠΑΠΑΧΡΗΣΤΟΥ <small>POS</small></div>
      <input placeholder="Όνομα χρήστη" value={u} onChange={(e) => setU(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" />
      <input placeholder="Κωδικός" type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" />
      {err && <div className="pos-err">{err}</div>}
      <button className="pos-btn big" disabled={busy}>{busy ? "…" : "Σύνδεση"}</button>
      <div className="pos-hint">Ίδια στοιχεία με τις Κρατήσεις</div>
      <button type="button" className="pos-ghost" style={{ marginTop: 6 }} onClick={() => { setPinMode(true); setErr(""); }}>🔢 Σύνδεση με SmartPIN</button>
    </form>
  );
}

// ---------------- Τραπέζια ----------------
function Floor({ user, onOpen, onPhone, say, onErr, onOut }) {
  const [dp, setDp] = useState(false);
  const wide = useWide();
  const [f, setF] = useState(null);
  const [area, setArea] = useState(null);
  const [view, setViewRaw] = useState(() => { try { return localStorage.getItem("pos_floor_view") || null; } catch { return null; } }); // map | grid (θυμάται ανά συσκευή)
  const setView = (v) => { setViewRaw(v); try { localStorage.setItem("pos_floor_view", v); } catch {} };
  const [, tick] = useState(0);
  const boxRef = useRef(null);
  const [boxW, setBoxW] = useState(800);
  const RS = useResSeat(f, onOpen, onErr);
  async function load() { try { const j = await api("floor", null, "GET"); setFeat(j.cfg && j.cfg.F); setCfg(j.cfg); setF(j); retryNotes(j, onErr); setArea((a) => a || (j.areas[0] && j.areas[0].id)); } catch (e) { onErr(e); } }
  useEffect(() => { load(); }, []);
  useLivePoll(() => { load(); tick((x) => x + 1); });
  useWake(load);
  useEffect(() => { const m = () => boxRef.current && setBoxW(boxRef.current.clientWidth); m(); window.addEventListener("resize", m); return () => window.removeEventListener("resize", m); }, [f, area, view, wide]);
  if (!f) return <div className="pos-center">Φόρτωση τραπεζιών…</div>;
  const mode = view || (wide ? "map" : "grid");
  const tableOpen = f.open.filter((t) => t.table_id);
  const counter = f.open.filter((t) => !t.table_id);
  const openBy = new Map(tableOpen.map((t) => [t.table_id, t]));
  const ar = f.areas.find((a) => a.id === area) || f.areas[0];
  const tables = f.tables.filter((t) => !ar || t.area_id === ar.id);
  async function openPlain(t) { try { const j = await api("open", { table_id: t.id }); if (!(await askCovers(j, t.name))) return; onOpen(j.ticket_id); } catch (e) { onErr(e); } }
  const open = (t) => RS.tryOpen(t, openPlain);
  async function takeaway() { try { const j = await api("counter", { kind: "counter" }); onOpen(j.ticket_id); } catch (e) { onErr(e); } }
  const scale = ar && ar.width ? boxW / ar.width : 1;
  return (
    <div className={"pos-page" + (wide ? " wide" : "")}>
      <div className="fl-head">
        <header className="pos-top fl-top">
          <div className="fl-title"><b>Τραπέζια</b><div className="pos-sub">{tableOpen.length} ανοιχτά · 👤 {user.name}</div></div>
          <div className="fl-icons">
            <button className="pos-ghost" onClick={() => setDp(true)} title="Εκτυπωτής συσκευής">🖨</button>
            <button className="pos-ghost fl-out" onClick={onOut} title="Έξοδος">🚪</button>
          </div>
        </header>
        <div className="fl-acts">
          <button className="fl-a pk" onClick={takeaway}><i>🛍</i>Πακέτο</button>
          <button className="fl-a ph" onClick={onPhone}><i>📞</i>Τηλεφωνική</button>
          {FEAT.kds_enabled && FEAT.kds_button && can(user, "kds") && <button className="fl-a kd" onClick={() => { location.href = "/kds"; }}><i>👨‍🍳</i>KDS</button>}
        </div>
      </div>
      <PrintAlert p={f.print} />
      <HealthBar f={f} user={user} />
      {RS.ui}
      {dp && (
        <div className="pos-kpw" onClick={() => setDp(false)}>
          <div className="rg-modal" onClick={(e) => e.stopPropagation()} style={{ textAlign: "left" }}>
            <DevicePrinter />
            <button className="pos-btn x-cancel" style={{ marginTop: 12 }} onClick={() => setDp(false)}>OK</button>
          </div>
        </div>
      )}
      {counter.length > 0 && (
        <div className="pos-counter fl-orders">
          {counter.map((t) => (
            <button key={t.id} className={t.customer && t.customer.type === "delivery" ? "dl" : "pk"} onClick={() => onOpen(t.id)}>
              <b>{t.table_name}</b><span>{eur(t.due)} · {mins(t.opened_at)}′{t.customer && t.customer.type === "delivery" ? " · 🛵" : ""}</span>
            </button>
          ))}
        </div>
      )}
      <div className="pos-tabs">
        {f.areas.map((a) => <button key={a.id} className={ar && ar.id === a.id ? "on" : ""} onClick={() => setArea(a.id)}>{a.name}</button>)}
        <span style={{ flex: 1 }} />
        {FEAT.res_enabled && (f.res || []).length > 0 && <button className="rs-btn" onClick={RS.openList}>📅 {RS.pendingN}/{f.res.length}</button>}
        <button onClick={() => setView(mode === "map" ? "grid" : "map")}>{mode === "map" ? "▦ Λίστα" : "🗺 Χάρτης"}</button>
      </div>
      {mode === "map" && ar ? (
        <div ref={boxRef} className="pos-map">
          <svg viewBox={fitBox(ar, tables)} preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: "auto", maxHeight: "calc(100dvh - 230px)", display: "block" }}>
            <FloorBase area={ar} />
            {(ar.decor || []).filter((d) => d.type === "zone").concat((ar.decor || []).filter((d) => d.type !== "zone")).map((d) => <DecorShape key={d.id || d.x + "_" + d.y} d={d} />)}
            {tables.map((t) => {
              const o = openBy.get(t.id);
              const rv = !o && RS.resBy.get(t.id);
              const stc = tcOn() ? (!o && rv ? ["#dcfce7", "#7c3aed", "#4c1d95"] : TC_SVG[tcSt(o, t.id)]) : !o ? (rv ? ["#ede9fe", "#7c3aed", "#4c1d95"] : ["#ffffff", "#475569", "#111827"]) : o.drafts ? ["#dbeafe", "#1d4ed8", "#1e3a8a"] : o.due > 0 ? ["#fde68a", "#b45309", "#78350f"] : ["#bbf7d0", "#15803d", "#14532d"];
              return <TableShape key={t.id} t={{ ...t, x: t.x ?? 100, y: t.y ?? 100 }} finish={o || rv || tcOn() ? null : t.finish} fill={stc[0]} stroke={stc[1]} textColor={stc[2]} sw={o || rv || tcOn() ? 3 : 2}
                line2={o ? (o.lock ? "🔒 " + o.lock.name : eur(o.due) + " · " + mins(o.opened_at) + "′") : rv ? "📅 " + rv.time + " · " + rv.party : t.seats + " θ."} onClick={() => open(t)} />;
            })}
          </svg>
        </div>
      ) : (
        <div className="pos-grid">
          {tables.map((t) => {
            const o = openBy.get(t.id);
            return (
              <button key={t.id} className={"pos-table" + (tcOn() ? " tc tc-" + tcSt(o, t.id) : o ? " busy st-" + (o.drafts ? "draft" : o.due > 0 ? "busy" : "paid") : "")} onClick={() => open(t)}>
                <span className="tn">{t.name}</span>{o && o.lock && <span className="tlock">🔒 {o.lock.name}{o.lock.mode === "pay" ? " · πληρώνει" : ""}</span>}
                {o ? <>{tcOn() && tcSt(o, t.id) === "depa" && <span className="tdepa">⚠ ΔΕΠΑ σε εκκρεμότητα</span>}<span className="tt">{eur(o.due)}</span><span className="tm">{mins(o.opened_at)}′{o.drafts ? ` · ${o.drafts} πρόχ.` : ""}</span></>
                   : RS.resBy.get(t.id) ? <span className="tm rs-badge">📅 {RS.resBy.get(t.id).time} · {RS.resBy.get(t.id).name} ({RS.resBy.get(t.id).party})</span>
                   : <span className="tm">{t.seats} θέσεις</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------- Ταμείο: κάτοψη σάλας (Τ2) ----------------
// Χάρτης τραπεζιών (ίδιο σχέδιο με το Πλάνο του back office) — κοινός για ταμείο/κινητό
// Νέα έκδοση: ελέγχει κάθε 2′ και όταν η οθόνη ξαναγίνεται ενεργή· αν άλλαξε, δείχνει κουμπί ανανέωσης
// «Έτοιμο» από την κουζίνα (KDS) → ειδοποίηση στο κινητό του σερβιτόρου που έστειλε (στο ταμείο: όλα)
function ReadyWatch({ user }) {
  const [list, setList] = useState([]);
  const seen = useRef(null);
  useEffect(() => {
    try { seen.current = new Set(JSON.parse(localStorage.getItem("pos_ready_seen") || "[]")); } catch { seen.current = new Set(); }
    let alive = true;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const j = await api("ready", null, "GET");
        if (!alive) return;
        const mine = (j.list || []).filter((e) => !seen.current.has(e.id) && (MODE === "counter" ? e.chan !== "table" || true : e.waiter === user.name));
        if (mine.length) {
          setList((cur) => { const ids = new Set(cur.map((x) => x.id)); const add = mine.filter((x) => !ids.has(x.id)); if (add.length && FEAT.ready_vibrate) { try { navigator.vibrate && navigator.vibrate([180, 80, 180]); } catch {} } return [...cur, ...add]; });
        }
      } catch {}
    };
    tick();
    const t = setInterval(tick, Math.max(3, FEAT.ready_poll_sec || 8) * 1000);
    return () => { alive = false; clearInterval(t); };
  }, [user && user.name]);
  const dismiss = (id) => { seen.current.add(id); try { localStorage.setItem("pos_ready_seen", JSON.stringify([...seen.current].slice(-200))); } catch {} setList((l) => l.filter((x) => x.id !== id)); };
  if (!list.length) return null;
  return (
    <div className="ready-wrap">
      {list.slice(-4).map((e) => (
        <button key={e.id} className="ready-card" onClick={() => dismiss(e.id)}>
          <b>🍽 {e.table} — ΕΤΟΙΜΟ</b>
          <span>{e.items.join(", ")}</span>
          <small>πάτα για απόκρυψη</small>
        </button>
      ))}
    </div>
  );
}

function HealthBar({ f, user }) {
  const [hide, setHide] = useState("");
  if (!f || !can(user, "x") || !FEAT.health_bar) return null;
  const list = (f.health || []).filter((i) => i.level !== "low" && i.key !== "stuck" && i.key !== "perr");
  const sig = list.map((i) => i.key).join(",");
  if (!list.length || hide === sig) return null;
  return (
    <div className="hb-bar" onClick={() => setHide(sig)}>
      🚨 {list.map((i) => <span key={i.key}>{i.text}</span>)}<small>πάτα για απόκρυψη</small>
    </div>
  );
}

function UpdateBanner() {
  const [nw, setNw] = useState(false);
  useEffect(() => {
    const mine = process.env.NEXT_PUBLIC_APP_COMMIT;
    if (!mine) return;
    const chk = () => fetch("/api/version", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (j.commit && j.commit !== mine) setNw(true); }).catch(() => {});
    chk();
    const t = setInterval(chk, 120000);
    const v = () => document.visibilityState === "visible" && chk();
    document.addEventListener("visibilitychange", v); window.addEventListener("focus", chk);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", v); window.removeEventListener("focus", chk); };
  }, []);
  if (!nw) return null;
  return <button onClick={() => location.reload()} style={{ position: "fixed", left: "50%", bottom: 16, transform: "translateX(-50%)", zIndex: 9999, background: "#15803d", color: "#fff", border: 0, borderRadius: 999, padding: "12px 22px", fontWeight: 900, fontSize: 16, boxShadow: "0 8px 24px rgba(0,0,0,.3)" }}>🔄 Νέα έκδοση — πάτα για ενημέρωση</button>;
}

// «Τελείωσε» (86): σήμανση/επαναφορά ειδών — κρύβονται από POS και site μέχρι να επανέλθουν (αυτόματα κάθε πρωί)
// «Τελείωσε» / «Επαναφορά» μέσα στα έξτρα του είδους
function SoldToggle({ it, user, onChanged, say, onErr }) {
  const [busy, setBusy] = useState(false);
  if (!FEAT.soldout_enabled || !can(user, "soldout")) return null;
  const go = async () => {
    if (busy) return; setBusy(true);
    try { await api("soldout", { item_id: it.id, on: !it.soldout }); say(it.soldout ? `✓ «${it.name}» — διαθέσιμο ξανά` : `🚫 «${it.name}» — ΤΕΛΕΙΩΣΕ`); await onChanged(); } catch (e) { onErr(e); }
    setBusy(false);
  };
  return <button className={"pos-btn so-tg" + (it.soldout ? " back" : "")} disabled={busy} onClick={go}>{it.soldout ? "✓ Επαναφορά (υπάρχει ξανά)" : "🚫 Τελείωσε"}</button>;
}

function SoldOutPanel({ catalog, onClose, onChanged, say, onErr }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(null);
  if (!catalog) return null;
  const sold = catalog.items.filter((i) => i.soldout);
  const t = q.trim().toLowerCase();
  const found = t.length >= 2 ? catalog.items.filter((i) => !i.soldout && i.name.toLowerCase().includes(t)).slice(0, 12) : [];
  async function set(it, on) {
    setBusy(it.id);
    try { await api("soldout", { item_id: it.id, on }); say(on ? `🚫 «${it.name}» — ΤΕΛΕΙΩΣΕ` : `✓ «${it.name}» — διαθέσιμο ξανά`); await onChanged(); if (on) setQ(""); } catch (e) { onErr(e); }
    setBusy(null);
  }
  return (
    <div className="pos-kpw" onClick={onClose}>
      <div className="rg-modal tt-modal" onClick={(e) => e.stopPropagation()}>
        <div className="tt-h"><b>🚫 Τελείωσαν</b><span>{sold.length ? sold.length + " είδη" : ""}</span><button className="tt-x" onClick={onClose}>✕</button></div>
        <div className="tt-hint">Όσα σημειώσεις εδώ κρύβονται από το POS και την online παραγγελία. Επανέρχονται αυτόματα κάθε πρωί, ή πατάς «Υπάρχει ξανά».</div>
        <input className="tt-in" placeholder="🔍 Γράψε είδος που τελείωσε…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        {found.map((it) => (
          <div key={it.id} className="tt-line"><span>{it.name}</span><button className="tt-cxb" disabled={busy === it.id} onClick={() => set(it, true)}>🚫 Τελείωσε</button></div>
        ))}
        <div style={{ marginTop: 12 }}>
          {!sold.length && <div className="pos-empty" style={{ padding: 16 }}>Όλα τα είδη είναι διαθέσιμα 👌</div>}
          {sold.map((it) => (
            <div key={it.id} className="tt-line so-row"><span><b>{it.name}</b></span><button className="so-back" disabled={busy === it.id} onClick={() => set(it, false)}>✓ Υπάρχει ξανά</button></div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ✏️ Κατάλογος από το POS: όνομα κατηγορίας (και σύντομο όνομα για τα κουμπιά του ταμείου), ενεργό/ανενεργό κατηγορία & είδος
function CatEditor({ onClose, onChanged, say, onErr }) {
  const [d, setD] = useState(null);
  const [open, setOpen] = useState(null);
  const [ed, setEd] = useState({});
  const [busy, setBusy] = useState(null);
  const [q, setQ] = useState("");
  useEffect(() => { api("cat-admin", null, "GET").then(setD).catch(onErr); }, []);
  const run = async (key, action, body, msg) => {
    setBusy(key);
    try { const r = await api(action, body); setD(r); if (msg) say(msg); await onChanged(); } catch (e) { onErr(e); }
    setBusy(null);
  };
  const saveName = (c) => { const e = ed[c.id] || {}; const body = { cat_id: c.id }; if (e.name != null) body.name = e.name; if (e.posName != null) body.posName = e.posName; run("n" + c.id, "cat-edit", body, "✓ Αποθηκεύτηκε"); setEd((x) => { const n = { ...x }; delete n[c.id]; return n; }); };
  const t = q.trim().toLowerCase();
  return (
    <div className="pos-kpw" onClick={onClose}>
      <div className="rg-modal tt-modal ce-modal" onClick={(e) => e.stopPropagation()}>
        <div className="tt-h"><b>✏️ Κατάλογος</b><span>{d ? d.cats.length + " κατηγορίες" : ""}</span><button className="tt-x" onClick={onClose}>✕</button></div>
        <div className="tt-hint">Άλλαξε όνομα κατηγορίας ή βάλε <b>σύντομο όνομα για το ταμείο</b> (π.χ. «Αναψυκτικά» → «Αναψ.»). Ό,τι γίνει <b>ανενεργό</b> κρύβεται από POS, κατάλογο και online παραγγελία μέχρι να το ενεργοποιήσεις ξανά.</div>
        <input className="tt-in" placeholder="🔍 Βρες είδος…" value={q} onChange={(e) => setQ(e.target.value)} />
        {!d ? <div className="pos-empty" style={{ padding: 16 }}>Φόρτωση…</div> : t.length >= 2 ? (
          <div style={{ marginTop: 8 }}>{d.items.filter((it) => it.name.toLowerCase().includes(t)).slice(0, 30).map((it) => <ItemRow key={it.id} it={it} busy={busy} run={run} cat={d.cats.find((c) => c.id === it.cat)} />)}</div>
        ) : d.cats.map((c) => {
          const e = ed[c.id] || {}; const dirty = e.name != null || e.posName != null;
          const its = d.items.filter((it) => it.cat === c.id); const offN = its.filter((it) => !it.on).length;
          return (
            <div key={c.id} className={"ce-cat" + (c.off ? " off" : "")}>
              <div className="ce-row">
                <button className="ce-exp" onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? "▾" : "▸"}</button>
                <div className="ce-names">
                  <input className="tt-in" value={e.name != null ? e.name : c.name} onChange={(ev) => setEd({ ...ed, [c.id]: { ...e, name: ev.target.value } })} aria-label="Όνομα κατηγορίας" />
                  <input className="tt-in ce-short" value={e.posName != null ? e.posName : c.posName} placeholder="Σύντομο όνομα στο ταμείο (προαιρετικό)" onChange={(ev) => setEd({ ...ed, [c.id]: { ...e, posName: ev.target.value } })} />
                </div>
                {dirty && <button className="so-back" disabled={busy === "n" + c.id} onClick={() => saveName(c)}>✓ Αποθήκευση</button>}
                <button className={"ce-sw" + (c.off ? "" : " on")} disabled={busy === "c" + c.id} onClick={() => run("c" + c.id, "cat-edit", { cat_id: c.id, off: !c.off }, c.off ? `✓ «${c.name}» ενεργή` : `«${c.name}» ανενεργή`)}>{c.off ? "Ανενεργή" : "Ενεργή"}</button>
              </div>
              <div className="ce-meta">{its.length} είδη{offN ? ` · ${offN} ανενεργά` : ""}</div>
              {open === c.id && <div className="ce-items">{its.map((it) => <ItemRow key={it.id} it={it} busy={busy} run={run} />)}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
function ItemRow({ it, busy, run, cat }) {
  return (
    <div className={"tt-line ce-it" + (it.on ? "" : " off")}>
      <span>{it.name}{cat ? <i> · {cat.name}</i> : null}{it.soldout ? <i> · τελείωσε</i> : null}</span>
      <button className={"ce-sw" + (it.on ? " on" : "")} disabled={busy === "i" + it.id} onClick={() => run("i" + it.id, "item-active", { item_id: it.id, on: !it.on }, it.on ? `«${it.name}» ανενεργό` : `✓ «${it.name}» ενεργό`)}>{it.on ? "Ενεργό" : "Ανενεργό"}</button>
    </div>
  );
}

// Απόλυτη ποσότητα για είδος που δεν έχει ακόμη id στον server (πατήματα σε αναμονή ή «στον αέρα»):
// εφαρμόζεται ΜΕΤΑ το προηγούμενο αίτημα, πάνω στη γραμμή που βρήκε ο server — ώστε η διαγραφή να μην «ξαναζωντανεύει».
const lineKey = (l) => l.item_id + "|" + JSON.stringify((l.extras || []).map((e) => e.name));
async function applyDq(dqs, id) {
  let last = null;
  if (!dqs.length || !id) return null;
  const view = await api("ticket", { id }, "GET");
  for (const [key, d] of dqs) {
    const ln = view.lines.find((l) => l.status === "draft" && !l.notes && lineKey(l) === key);
    if (ln) last = await api("draft", { ticket_id: id, line_id: ln.id, qty: d.qty });
    else if (d.qty > 0 && d.job) last = await api("add", { ticket_id: id, item_id: d.job.item_id, extras: d.job.extras, qty: d.qty });
  }
  return last;
}

// Επεξεργασία πρόχειρου είδους πριν την αποστολή: έξτρα και (με δικαίωμα) τιμή
function LineEdit({ id, line, catalog, user, onClose, onSaved, onErr, before, table }) {
  const it = catalog && catalog.items.find((x) => x.id === line.item_id);
  const gs = it ? (it.extras || []).map((gid) => catalog.groups.find((g) => g.id === gid)).filter(Boolean) : [];
  const init = {};
  for (const g of gs) init[g.id] = g.options.flatMap((o) => { const e = (line.extras || []).find((e) => e.group === g.name && (e.base || e.name) === o.name); return e ? Array(Math.max(1, Math.min(9, e.qty || 1))).fill(e.mod ? e.mod + "|" + o.id : o.id) : []; });
  const [sel, setSel] = useState(init);
  const [price, setPrice] = useState(null); // null = αυτόματη
  const [why, setWhy] = useState(line.disc_reason || "");
  const [busy, setBusy] = useState(false);
  const canPrice = can(user, "price");
  const changedX = JSON.stringify(sel) !== JSON.stringify(init);
  const auto = it ? prc(it) + gs.reduce((a, g) => a + (sel[g.id] || []).reduce((b, v) => b + xCents(g, v), 0), 0) : line.price_cents;
  const shown = changedX ? auto : line.price_cents;
  const missing = gs.filter((g) => g.required && !(sel[g.id] || []).length);
  const pc = price == null ? null : Math.round(parseFloat(String(price).replace(",", ".")) * 100);
  const base = line.orig_cents != null ? line.orig_cents : (changedX ? auto : line.price_cents);
  const priceOk = price == null || (pc >= 0 && pc <= 100000 && (pc >= base || why.trim()));
  const setPct = (p) => setPrice(((Math.round(base * (100 - p) / 100)) / 100).toFixed(2).replace(".", ","));
  const toggle = (g, o) => { setSel({ ...sel, [g.id]: xToggle(g, sel[g.id], o) }); };
  async function save() {
    setBusy(true);
    try {
      if (before) await before();
      const body = { ticket_id: id, line_id: line.id };
      if (changedX) body.extras = xOut(sel);
      if (price != null) { body.price_cents = pc; body.reason = why; }
      if (!body.extras && body.price_cents == null) { onClose(); return; }
      onSaved(await api("draft", body));
    } catch (e) { onErr(e); }
    setBusy(false);
  }
  return (
    <div className="pos-kpw" onClick={onClose}>
      <div className="rg-modal tt-modal" onClick={(e) => e.stopPropagation()}>
        <div className="tt-h"><b>{line.name}</b><span>{line.qty} × {eur(price != null && priceOk ? pc : shown)}</span><button className="tt-x" onClick={onClose}>✕</button></div>
        {table && FEAT.fire_enabled && (
          <button className={"le-hold" + (line.hold ? " on" : "")} onClick={async () => { try { if (before) await before(); onSaved(await api("draft", { ticket_id: id, line_id: line.id, hold: !line.hold })); } catch (e) { onErr(e); } }}>
            {line.hold ? "⏸ Βγαίνει ΑΡΓΟΤΕΡΑ (με Fire) — πάτα για να βγει τώρα" : "⏸ Να βγει αργότερα (π.χ. κυρίως μετά τα ορεκτικά)"}
          </button>
        )}
        {gs.length === 0 && <div className="tt-hint">Αυτό το είδος δεν έχει έξτρα.</div>}
        {gs.length > 0 && <ModBar />}
        {gs.map((g, gi) => (
          <div key={g.id} className="xg xcol" style={{ marginBottom: 10, "--gh": XG_HUES[gi % XG_HUES.length] }}>
            <XgHead g={g} />
            <div className="pos-chips" style={{ flexWrap: "wrap", padding: 0 }}>
              <XChips g={g} cur={sel[g.id]} pick={(o) => toggle(g, o)} />
            </div>
          </div>
        ))}
        {canPrice && (
          <div className="le-price">
            <div><b>Τιμή μονάδας</b>{line.orig_cents != null && <small> · αρχική {eur(line.orig_cents)}</small>}</div>
            <div className="le-row">
              <input inputMode="decimal" placeholder={(shown / 100).toFixed(2).replace(".", ",")} value={price == null ? "" : price} onChange={(e) => setPrice(e.target.value === "" ? null : e.target.value)} />
              <span>€</span>
              {line.orig_cents != null && <button onClick={() => setPrice((line.orig_cents / 100).toFixed(2).replace(".", ","))}>↺ Αρχική</button>}
            </div>
            <div className="le-disc">
              {(FEAT.discounts || []).map((p) => <button key={p} onClick={() => setPct(p)}>−{p}%</button>)}
              {FEAT.comp_enabled && <button className="treat" onClick={() => { setPrice("0,00"); if (!why) setWhy("Κέρασμα"); }}>🎁 Κέρασμα</button>}
            </div>
            {price != null && pc < base && (
              <>
                <div className="tt-reasons">{["Κέρασμα", "Τακτικός πελάτης", "Παράπονο / καθυστέρηση", "Προσωπικό"].map((x) => <button key={x} className={why === x ? "on" : ""} onClick={() => setWhy(x)}>{x}</button>)}</div>
                <input className="tt-in" placeholder="Λόγος έκπτωσης / κεράσματος…" value={why} onChange={(e) => setWhy(e.target.value)} />
              </>
            )}
            {!priceOk && <div className="tt-warn">{pc < base && !why.trim() ? "Γράψε λόγο για την έκπτωση / το κέρασμα." : "Γράψε έγκυρη τιμή (π.χ. 8,50)."}</div>}
          </div>
        )}
        <div className="dr-acts" style={{ marginTop: 14 }}>
          <button className="dr-cx" onClick={onClose}>✕ Άκυρο</button>
          <button className="rg-send dr-go" disabled={busy || missing.length > 0 || !priceOk} onClick={save}>{busy ? "…" : missing.length ? `Διάλεξε: ${missing.map((g) => g.name).join(", ")}` : "✓ ΑΠΟΘΗΚΕΥΣΗ"}</button>
        </div>
      </div>
    </div>
  );
}

// Τα ΔΕΠΑ (8.6) που είναι ανοιχτά στο τραπέζι και θα συσχετιστούν με την απόδειξη
// Κολλημένα παραστατικά: ΔΕΠΑ που δεν εκδόθηκε / πληρωμή τερματικού σε εκκρεμότητα → χειροκίνητη επανάληψη
function StuckBar({ v, setV, onErr }) {
  const [busy, setBusy] = useState("");
  if (!v || !v.ticket) return null;
  const now = Date.now();
  const noNote = (v.rounds || []).filter((r) => r.status === "sent" && !r.note_mark && now - new Date(r.sent_at).getTime() > 12000);
  const pend = v.ticket.pending;
  if (!noNote.length && !pend) return null;
  const id = v.ticket.id;
  const go = async (k, fn) => { if (busy) return; setBusy(k); try { await fn(); } catch (e) { onErr && onErr(e); } try { setV(await api("ticket", { id }, "GET")); } catch {} setBusy(""); };
  return (
    <div className="stuck-bar">
      {noNote.length > 0 && v.ticket.kind === "table" && (
        <div><b>⚠ Δεν εκδόθηκε ΔΕΠΑ</b> ({noNote.length} {noNote.length === 1 ? "γύρος" : "γύροι"})
          <button disabled={!!busy} onClick={() => go("n", () => api("issue-note", { ticket_id: id }))}>{busy === "n" ? "…" : "⟳ Ξαναστείλε ΔΕΠΑ"}</button>
        </div>
      )}
      {pend && (
        <div><b>💳 Πληρωμή {eur(pend.total)} σε εκκρεμότητα στο τερματικό</b>
          <button disabled={!!busy} onClick={() => go("s", async () => { const r = await api("pay-status", { ticket_id: id }); if (r.state === "pending") throw new Error("Ακόμα σε εξέλιξη στο τερματικό."); if (r.state === "failed") throw new Error("Η πληρωμή δεν ολοκληρώθηκε: " + (r.status || "")); })}>{busy === "s" ? "…" : "⟳ Έλεγχος / έκδοση απόδειξης"}</button>
          <button className="x" disabled={!!busy} onClick={() => { if (confirm("Ακύρωση της πληρωμής στο τερματικό; Αν ο πελάτης έχει ήδη πληρώσει, πάτα πρώτα «Έλεγχος».")) go("a", () => api("pay-abort", { ticket_id: id })); }}>{busy === "a" ? "…" : "✕ Ακύρωση"}</button>
        </div>
      )}
    </div>
  );
}

function DepaChips({ v, small }) {
  if (!v || !v.ticket || v.ticket.kind !== "table") return null;
  const live = (v.rounds || []).filter((r) => r.status === "sent" && (v.lines || []).some((l) => l.round_id === r.id && l.status === "sent" && l.qty - (l.paid_qty || 0) - (l.comp_qty || 0) > 0));
  if (!live.length) return null;
  return (
    <div className={"depa-chips" + (small ? " sm" : "")} title="ΔΕΠΑ που θα συσχετιστούν με την απόδειξη">
      <span>ΔΕΠΑ</span>
      {live.map((r) => <i key={r.id} className={r.note_mark ? "" : "wait"} title={r.note_mark ? "ΜΑΡΚ " + r.note_mark : "Εκδίδεται…"}>{r.note_mark ? "#" + (r.note_num ?? String(r.note_mark).slice(-4)) : "⏳"}</i>)}
    </div>
  );
}

function useFloorView(def = "map") {
  const [v, setV] = useState(() => { try { return localStorage.getItem("pos_floor_view") || def; } catch { return def; } });
  return [v, (x) => { setV(x); try { localStorage.setItem("pos_floor_view", x); } catch {} }];
}

// ===== Κρατήσεις της ημέρας στον χάρτη / άνοιγμα τραπεζιού από κράτηση =====
const athMin = () => { const [h, m] = new Date().toLocaleTimeString("en-GB", { timeZone: "Europe/Athens", hour: "2-digit", minute: "2-digit", hour12: false }).split(":").map(Number); return h * 60 + m; };
const tMin = (t) => { const [h, m] = String(t || "0:0").split(":").map(Number); return h * 60 + (m || 0); };
function useResSeat(f, onTicket, onErr) {
  const [ask, setAsk] = useState(null);
  const [list, setList] = useState(false);
  const res = FEAT.res_enabled ? (f && f.res) || [] : [];
  const now = athMin();
  const openIds = new Set(((f && f.open) || []).filter((t) => t.table_id).map((t) => t.table_id));
  const resBy = new Map();
  for (const r of res) {
    if (r.status === "seated") continue;
    const d = tMin(r.time) - now;
    if (d < -FEAT.res_show_after_min) continue;
    for (const id of r.table_ids || []) { const cur = resBy.get(id); if (!cur || tMin(cur.time) > tMin(r.time)) resBy.set(id, { ...r, inMin: d }); }
  }
  const seat = async (r, tid) => { try { const j = await api("seat", { res_id: r.id, table_id: tid }); setAsk(null); setList(false); onTicket(j.ticket_id); } catch (e) { onErr(e); } };
  const pendingN = res.filter((r) => r.status !== "seated").length;
  const tryOpen = (t, plain) => { const r = !openIds.has(t.id) && resBy.get(t.id); if (r && r.inMin <= FEAT.res_ask_min) setAsk({ t, r, plain }); else plain(t); };
  const ui = <>
    {ask && (
      <div className="pos-kpw" onClick={() => setAsk(null)}>
        <div className="rg-modal rs-ask" onClick={(e) => e.stopPropagation()}>
          <h3>📅 Κράτηση στο {ask.t.name}</h3>
          <div className="rs-card"><b>{ask.r.time}</b> · {ask.r.name || "—"} · <b>{ask.r.party} άτομα</b>{ask.r.notes ? <div className="rs-n">📝 {ask.r.notes}</div> : null}</div>
          <button className="rs-yes" onClick={() => seat(ask.r, ask.t.id)}>✓ Ήρθε η κράτηση — άνοιγμα τραπεζιού</button>
          <button className="rs-no" onClick={() => { const a = ask; setAsk(null); a.plain(a.t); }}>Άλλος πελάτης — απλό άνοιγμα</button>
          <button className="pos-ghost" onClick={() => setAsk(null)}>Άκυρο</button>
        </div>
      </div>
    )}
    {list && f && <ResList f={f} openIds={openIds} onSeat={seat} onClose={() => setList(false)} />}
  </>;
  return { resBy, ui, pendingN, tryOpen, openList: () => setList(true) };
}
function ResList({ f, openIds, onSeat, onClose }) {
  const tname = new Map(f.tables.map((t) => [t.id, t.name]));
  const free = f.tables.filter((t) => !openIds.has(t.id));
  const [pick, setPick] = useState({});
  const now = athMin();
  return (
    <div className="pos-kpw" onClick={onClose}>
      <div className="rg-modal rs-list" onClick={(e) => e.stopPropagation()}>
        <h3>📅 Κρατήσεις σήμερα ({f.res.length})</h3>
        {!f.res.length && <div className="tt-hint">Δεν υπάρχουν κρατήσεις για σήμερα.</div>}
        {f.res.map((r) => {
          const ft = (r.table_ids || []).find((id) => !openIds.has(id));
          const sel = pick[r.id] ?? ft ?? "";
          const late = r.status !== "seated" && tMin(r.time) < now - FEAT.res_late_min;
          return (
            <div key={r.id} className={"rs-row" + (r.status === "seated" ? " done" : "") + (late ? " late" : "")}>
              <div className="rs-t"><b>{r.time}</b><small>{r.party} άτ.</small></div>
              <div className="rs-m">
                <b className="rs-nm">{(r.name || "—").replace(/[_\s·:]+$/, "")}</b>{r.phone ? <a className="rs-ph" href={"tel:" + r.phone}>📞 {r.phone}</a> : null}
                <div className="rs-tb">{(r.table_ids || []).length ? "🪑 " + r.table_ids.map((id) => tname.get(id) || id).join(", ") : "χωρίς τραπέζι"}{late ? " · ⏰ αργεί" : ""}</div>
                {r.notes ? <div className="rs-n">📝 {r.notes}</div> : null}
              </div>
              {r.status === "seated" ? <span className="rs-ok">✓ ήρθε</span> : (
                <div className="rs-act">
                  <select value={sel} onChange={(e) => setPick((p) => ({ ...p, [r.id]: Number(e.target.value) || "" }))}>
                    <option value="">Τραπέζι…</option>
                    {free.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.seats})</option>)}
                  </select>
                  <button disabled={!sel} onClick={() => onSeat(r, sel)}>🪑 Ήρθε</button>
                </div>
              )}
            </div>
          );
        })}
        <button className="pos-ghost" style={{ marginTop: 10 }} onClick={onClose}>Κλείσιμο</button>
      </div>
    </div>
  );
}

// ===== Παραγγελίες πλατφορμών (Wolt / efood / box) =====
function PlatformBtn({ onCreated, onErr }) {
  const PLAT = (FEAT.platforms || []).filter((p) => p.on).map((p) => [p.id, p.label, p.color]);
  const [open, setOpen] = useState(false);
  const [inbox, setInbox] = useState([]);
  const [fm, setFm] = useState({ platform: PLAT[0] ? PLAT[0][0] : "", pcode: "", name: "", notes: "", cap: null });
  const [busy, setBusy] = useState(false);
  const load = () => api("platform-inbox", null, "GET").then((j) => setInbox(j.list || [])).catch(() => {});
  useEffect(() => { load(); const t = setInterval(() => document.visibilityState === "visible" && load(), Math.max(5, FEAT.platform_poll_sec || 15) * 1000); return () => clearInterval(t); }, []);
  const prev = useRef(0);
  useEffect(() => { if (inbox.length > prev.current) { try { navigator.vibrate && navigator.vibrate(200); } catch {} } prev.current = inbox.length; }, [inbox.length]);
  async function create() {
    if (busy) return; setBusy(true);
    try {
      const j = await api("counter", { kind: "counter", customer: { platform: fm.platform, pcode: fm.pcode, name: fm.name, notes: fm.notes, pay: "paid", type: "pickup" } });
      if (fm.cap) await api("platform-done", { id: fm.cap }).catch(() => {});
      setOpen(false); setFm({ platform: fm.platform, pcode: "", name: "", notes: "", cap: null }); load(); onCreated(j.ticket_id);
    } catch (e) { onErr(e); }
    setBusy(false);
  }
  return <>
    <button className={"pend plat" + (inbox.length ? " has" : "")} onClick={() => { setOpen(true); load(); }}>🛵 {PLAT.map((p) => p[1]).join(" / ") || "Πλατφόρμες"}{inbox.length ? <i>{inbox.length}</i> : null}</button>
    {open && (
      <div className="pos-kpw" onClick={() => setOpen(false)}>
        <div className="rg-modal pl-modal" onClick={(e) => e.stopPropagation()}>
          <h3>🛵 Παραγγελία πλατφόρμας</h3>
          <div className="pl-chips">{PLAT.map(([k, l, c]) => <button key={k} className={fm.platform === k ? "on" : ""} style={fm.platform === k ? { background: c, borderColor: c } : { borderColor: c, color: c }} onClick={() => setFm({ ...fm, platform: k })}>{l}</button>)}</div>
          <div className="pl-row">
            <label>Κωδικός παραγγελίας<input value={fm.pcode} onChange={(e) => setFm({ ...fm, pcode: e.target.value })} placeholder="π.χ. 4F2A" /></label>
            <label>Όνομα πελάτη<input value={fm.name} onChange={(e) => setFm({ ...fm, name: e.target.value })} placeholder="προαιρετικό" /></label>
          </div>
          <label className="pl-n">Σημείωση<input value={fm.notes} onChange={(e) => setFm({ ...fm, notes: e.target.value })} placeholder="π.χ. χωρίς κρεμμύδι, ώρα παραλαβής 21:40" /></label>
          <button className="pl-go" disabled={busy} onClick={create}>➤ Άνοιγμα — μετά βάζεις τα είδη από το μενού</button>
          <div className="pl-inbox">
            <b>📥 Ήρθαν από τον εικονικό εκτυπωτή (τελ. {FEAT.platform_inbox_hours} ώρες)</b>
            {!inbox.length && <div className="tt-hint">Τίποτα ακόμη. Όταν το tablet της πλατφόρμας τυπώνει στον υπολογιστή του ταμείου, οι παραγγελίες εμφανίζονται εδώ.</div>}
            {inbox.map((c) => (
              <div key={c.id} className={"pl-cap" + (fm.cap === c.id ? " on" : "")}>
                <div className="pl-cap-h"><span>{(c.label || "?").toUpperCase()}</span> {new Date(c.at).toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit" })}
                  <button onClick={() => setFm({ ...fm, platform: PLAT.some((p) => p[0] === c.label) ? c.label : fm.platform, cap: c.id })}>Χρήση</button>
                  <button className="x" onClick={async () => { await api("platform-done", { id: c.id }).catch(onErr); load(); }}>✓ Έγινε</button>
                </div>
                <pre>{c.text}</pre>
              </div>
            ))}
          </div>
          <button className="pos-ghost" onClick={() => setOpen(false)}>Κλείσιμο</button>
        </div>
      </div>
    )}
  </>;
}

// Έξτρα: μέσα στη λίστα (κάτω από το είδος) ή σε αναδυόμενο παράθυρο — Λειτουργίες → Εμφάνιση έξτρα
function xWrap(key, close, node) {
  if (FEAT.extras_view !== "modal") return node;
  return <div key={key + "-xm"} className="pos-kpw xm-wrap" onClick={close}><div className="xmodal" onClick={(e) => e.stopPropagation()}>{node}</div></div>;
}

// ===== Άτομα κατά το άνοιγμα τραπεζιού =====
let _coversAsk = null; // (ticketId, tableName) => Promise<void>
function CoversHost() {
  const [q, setQ] = useState(null);
  const [n, setN] = useState("");
  useEffect(() => { _coversAsk = (id, name) => new Promise((done) => { setN(""); setQ({ id, name, done }); }); return () => { _coversAsk = null; }; }, []);
  if (!q) return null;
  const finish = async (k) => { const cur = q; setQ(null); if (k > 0) { try { await api("covers", { ticket_id: cur.id, n: k }); } catch (e) {} } cur.done(true); };
  const cancel = () => { const cur = q; setQ(null); cur.done(false); }; // Άκυρο: δεν μπαίνει στο τραπέζι (το άδειο καλάθι δεν φαίνεται ως ανοιχτό)
  const max = Math.min(FEAT.covers_max || 20, 20);
  return (
    <div className="pos-kpw" onClick={cancel}>
      <div className="rg-modal cv-modal" onClick={(e) => e.stopPropagation()}>
        <h3>👥 Πόσα άτομα; <small>{q.name}</small></h3>
        <div className="cv-grid">{Array.from({ length: Math.min(12, max) }, (_, i) => i + 1).map((k) => <button key={k} onClick={() => finish(k)}>{k}</button>)}</div>
        <div className="cv-row">
          <input inputMode="numeric" placeholder="άλλο…" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, "").slice(0, 2))} />
          <button className="cv-ok" disabled={!Number(n)} onClick={() => finish(Number(n))}>OK</button>
        </div>
        <div className="cv-foot">
          <button className="cv-cancel" onClick={cancel}>✕ Άκυρο</button>
          <button className="cv-skip" onClick={() => finish(0)}>Χωρίς άτομα</button>
        </div>
      </div>
    </div>
  );
}
const askCovers = async (j, name) => { if (j && j.fresh && FEAT.covers_ask && _coversAsk) return (await _coversAsk(j.ticket_id, name)) !== false; return true; };

// Χρώμα τραπεζιού (traffic): free | occ | depa (στάλθηκαν είδη χωρίς εκδομένο ΔΕΠΑ)
const tcOn = () => FEAT.table_colors !== "classic";
// πράσινο ελεύθερο · ροζ ανοιχτό από σερβιτόρο (χωρίς σταλμένα είδη) · κόκκινο κατειλημμένο · κίτρινο εκκρεμές ΔΕΠΑ
const tcSt = (o, tid) => (!o ? (tid != null && EDITING.has(tid) ? "draft" : "free") : o.nf && (!o.nf_at || Date.now() - new Date(o.nf_at).getTime() >= (FEAT.depa_wait_sec ?? 8) * 1000) ? "depa" : !o.total && !o.due && !o.paid ? "draft" : "occ");
const TC_SVG = { free: ["#dcfce7", "#16a34a", "#14532d"], occ: ["#fee2e2", "#dc2626", "#7f1d1d"], depa: ["#fef3c7", "#d97706", "#78350f"], draft: ["#fce7f3", "#db2777", "#831843"] };
// ---- Τροποποιητές έξτρα: πατάς «Χωρίς» και μετά το έξτρα → «Χωρίς λεμόνι» ----
// κατάλογος: κρατιέται στη συσκευή → το τραπέζι ανοίγει αμέσως, ανανεώνεται στο παρασκήνιο
let _catMem = null;
const catLoad = () => { if (_catMem) return _catMem; try { const c = JSON.parse(localStorage.getItem("pos_cat_v1") || "null"); if (c && c.items) _catMem = c; } catch {} return _catMem; };
const catSave = (c) => { _catMem = c; try { localStorage.setItem("pos_cat_v1", JSON.stringify(c)); } catch {} return c; };
const catSig = (c) => JSON.stringify([c.cats.map((k) => k.id + k.name + (k.color || "")), c.items.map((i) => i.id + (i.soldout ? "!" : ""))]);
const catFetch = () => api("catalog", null, "GET").then(catSave);
let XMOD = null;
const xHas = (cur, o) => (cur || []).find((v) => xSplit(v).id === o.id);
const xFavBump = (id) => { try { const m = JSON.parse(localStorage.getItem("pos_xfav_v1") || "{}"); m[id] = (m[id] || 0) + 1; localStorage.setItem("pos_xfav_v1", JSON.stringify(m)); } catch {} };
const xQtyOn = (g) => FEAT.xqty_enabled !== false && g.multi;
const xCount = (cur, o) => (cur || []).filter((v) => xSplit(v).id === o.id).length;
const xToggle = (g, cur, o) => {
  cur = cur || [];
  if (o.__dec) { const i = cur.map((v) => xSplit(v).id).lastIndexOf(o.id); return i < 0 ? cur : cur.filter((_, j) => j !== i); }
  // ποσότητα: ξανά πάτημα σε επιλεγμένο (χωρίς τροποποιητή) → +1 (έως 9)
  if (!XMOD && xQtyOn(g)) { const ex0 = xHas(cur, o); if (ex0) return xCount(cur, o) >= 9 ? cur : [...cur, ex0]; }
  if (!xHas(cur, o)) xFavBump(o.id);
  const key = XMOD ? XMOD + "|" + o.id : o.id; const ex = xHas(cur, o); XMOD = null;
  if (ex && xQtyOn(g)) return ex === key ? cur : cur.map((v) => (xSplit(v).id === o.id ? key : v));
  if (ex) return ex === key ? cur.filter((v) => v !== ex) : cur.map((v) => (v === ex ? key : v));
  return g.multi ? [...cur, key] : [key];
};
const xCents = (g, v) => { const { mod, id } = xSplit(v); const o = g.options.find((x) => x.id === id); return o ? xPrice(mod, o.price_cents, FEAT) : 0; };
const xLabel = (cur, o) => { const v = xHas(cur, o); const m = v ? xSplit(v).mod : null; return m ? xName(m, o.name) : o.name; };
const xOut = (sel) => Object.entries(sel).flatMap(([group, ids]) => ids.map((v) => { const { mod, id } = xSplit(v); return { group, option: id, ...(mod ? { mod } : {}) }; }));
// Κουμπιά επιλογών έξτρα: δωρεάν πρώτα / με χρέωση μετά, σύντομα ονόματα, τιμή στη γωνία, ποσότητα (2×), σειρά κατά χρήση
const xShortFix = (g) => { const suf = {}; for (const o of g.options) { const m = /\s*(\([^()]+\))\s*$/.exec(o.name); if (m) suf[m[1]] = (suf[m[1]] || 0) + 1; } const common = Object.entries(suf).filter(([, n]) => n >= 3).map(([k]) => k); return (n) => { for (const c of common) if (n.endsWith(c)) return n.slice(0, -c.length).trim(); return n; }; };
function XChips({ g, cur, pick }) {
  if (FEAT.xchips_v2 === false) return g.options.map((o) => <button key={o.id} className={xHas(cur, o) ? "on" + (xSplit(xHas(cur, o)).mod ? " xm" : "") : ""} onClick={() => pick(o)}><span className="xon">{xLabel(cur, o)}</span>{(xHas(cur, o) ? xCents(g, xHas(cur, o)) : o.price_cents) ? <span className="xp">+{eur(xHas(cur, o) ? xCents(g, xHas(cur, o)) : o.price_cents)}</span> : null}</button>);
  const sh = xShortFix(g);
  let fav = {}; try { fav = JSON.parse(localStorage.getItem("pos_xfav_v1") || "{}"); } catch {}
  const ord = g.options.map((o, i) => [o, i]).sort((a, b) => (FEAT.xsort_usage !== false ? (fav[b[0].id] || 0) - (fav[a[0].id] || 0) : 0) || a[1] - b[1]).map(([o]) => o);
  const free = ord.filter((o) => !o.price_cents), paid = ord.filter((o) => o.price_cents);
  const split = free.length > 0 && paid.length > 0;
  const btn = (o) => {
    const v = xHas(cur, o); const n = xCount(cur, o); const c = v ? xCents(g, v) : o.price_cents;
    const m = v ? xSplit(v).mod : null;
    return (
      <button key={o.id} className={"xc2" + (v ? " on" + (m ? " xm" : "") : "")} onClick={() => pick(o)} title={o.name}>
        <span className="xon">{m ? xName(m, sh(o.name)) : sh(o.name)}</span>
        {c ? <small className="xp2">+{eur(c * Math.max(1, n))}</small> : null}
        {n > 1 && <b className="xq">{n}×</b>}
        {v && xQtyOn(g) && <span className="xdec" role="button" aria-label="Λιγότερο" onClick={(e) => { e.stopPropagation(); pick({ ...o, __dec: 1 }); }}>−</span>}
      </button>
    );
  };
  if (!split) return ord.map(btn);
  return [<div key="_f" className="xsub">Δωρεάν</div>, ...free.map(btn), <div key="_p" className="xsub">Με χρέωση</div>, ...paid.map(btn)];
}
function ModBar() {
  const [, f] = useState(0);
  if (!FEAT.xmods_enabled || !(FEAT.xmods || []).length) return null;
  return <div className="xmods">{FEAT.xmods.map((m) => <button key={m} className={XMOD === m ? "on" : ""} onClick={() => { XMOD = XMOD === m ? null : m; f((x) => x + 1); }}>{m}</button>)}<i>{XMOD ? `πάτα έξτρα → «${XMOD} …»` : ""}</i></div>;
}
// Έξτρα: κάθε ομάδα με δικό της χρώμα, καθαρή κεφαλίδα (υποχρεωτικό / ένα / πολλά)
const XG_HUES = [212, 150, 28, 280, 340, 190, 95];
function XgHead({ g }) {
  return <div className="xgn xgh"><b>{g.name}</b>{g.required && <i className="rq">υποχρεωτικό</i>}<i>{g.multi ? "πολλές επιλογές" : "μία επιλογή"}</i></div>;
}
// το πλάνο «κόβεται» γύρω από τα τραπέζια/διακοσμητικά ώστε να πιάνει όλη την οθόνη
function fitBox(area, tables) {
  const W = area.width || 1000, H = area.height || 700;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y, w, h, m) => { x0 = Math.min(x0, x - w / 2 - m); y0 = Math.min(y0, y - h / 2 - m); x1 = Math.max(x1, x + w / 2 + m); y1 = Math.max(y1, y + h / 2 + m); };
  (tables || []).forEach((t) => add(+t.x || 0, +t.y || 0, +t.w || 80, +t.h || 80, 34));
  (area.decor || []).forEach((d) => add(+d.x || 0, +d.y || 0, +d.w || 40, d.type === "plant" || d.type === "column" || d.type === "door" ? +d.w || 40 : +d.h || 40, 6));
  if (!isFinite(x0)) return `-10 -10 ${W + 20} ${H + 20}`;
  x0 = Math.max(-10, x0); y0 = Math.max(-10, y0); x1 = Math.min(W + 10, x1); y1 = Math.min(H + 10, y1);
  return `${Math.round(x0)} ${Math.round(y0)} ${Math.round(x1 - x0)} ${Math.round(y1 - y0)}`;
}
// «άπλωμα» του πλάνου στις αναλογίες της οθόνης: μεγαλώνουν οι αποστάσεις, όχι τα τραπέζια (δεν παραμορφώνονται)
function spreadLayout(area, tables, aspect) {
  const vb = fitBox(area, tables).split(" ").map(Number);
  if (!aspect || !tables || !tables.length) return { area, tables, vb: vb.join(" ") };
  const [bx, by, bw, bh] = vb;
  const cx = tables.map((t) => +t.x || 0), cy = tables.map((t) => +t.y || 0);
  const cx0 = Math.min(...cx), cx1 = Math.max(...cx), cy0 = Math.min(...cy), cy1 = Math.max(...cy);
  let sx = 1, sy = 1;
  if (aspect > bw / bh && cx1 > cx0) sx = Math.max(1, (bh * aspect - (bw - (cx1 - cx0))) / (cx1 - cx0));
  else if (aspect < bw / bh && cy1 > cy0) sy = Math.max(1, (bw / aspect - (bh - (cy1 - cy0))) / (cy1 - cy0));
  sx = Math.min(sx, 2.5); sy = Math.min(sy, 2.5);
  if (sx === 1 && sy === 1) return { area, tables, vb: vb.join(" ") };
  const X = (x) => cx0 + (x - cx0) * sx, Y = (y) => cy0 + (y - cy0) * sy;
  const big = new Set(["wall", "greenwall", "window", "zone", "slats", "shelf", "bar", "label", "mirror"]);
  const decor = (area.decor || []).map((d) => ({ ...d, x: X(+d.x || 0), y: Y(+d.y || 0), w: big.has(d.type) && !(+d.rot % 180) ? (+d.w || 40) * sx : big.has(d.type) && +d.rot % 180 ? (+d.w || 40) * sy : d.w, h: big.has(d.type) && !(+d.rot % 180) ? (+d.h || 40) * sy : d.h }));
  const t2 = tables.map((t) => ({ ...t, x: X(+t.x || 0), y: Y(+t.y || 0) }));
  const a2 = { ...area, decor, width: (area.width || 1000) * sx + 40, height: (area.height || 700) * sy + 40 };
  return { area: a2, tables: t2, vb: fitBox(a2, t2) };
}
function useAspect() {
  const ref = useRef(null);
  const [asp, setAsp] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); if (r.width && r.height) setAsp(Math.round((r.width / r.height) * 100) / 100); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  return [ref, asp];
}
function FloorMap({ area: area0, tables: tables0, openBy, onPick, resBy }) {
  const [boxRef, asp] = useAspect();
  const { area, tables, vb } = useMemo(() => spreadLayout(area0, tables0, asp), [area0, tables0, asp]);
  return (
    <div ref={boxRef} className="pos-map" style={{ margin: 6, height: "calc(100dvh - 150px)" }}>
      <svg viewBox={vb} preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: "100%", display: "block" }}>
        <FloorBase area={area} />
        {(area.decor || []).filter((d) => d.type === "zone").concat((area.decor || []).filter((d) => d.type !== "zone")).map((d, i) => <DecorShape key={d.id || i} d={d} />)}
        {tables.map((t) => {
          const o = openBy.get(t.id);
          const rv = !o && resBy && resBy.get(t.id);
          const stc = tcOn() ? (!o && rv ? ["#dcfce7", "#7c3aed", "#4c1d95"] : TC_SVG[tcSt(o, t.id)]) : !o ? (rv ? ["#ede9fe", "#7c3aed", "#4c1d95"] : ["#ffffff", "#475569", "#111827"]) : o.drafts ? ["#dbeafe", "#1d4ed8", "#1e3a8a"] : o.due > 0 ? ["#fde68a", "#b45309", "#78350f"] : ["#bbf7d0", "#15803d", "#14532d"];
          return <TableShape key={t.id} t={{ ...t, x: t.x ?? 100, y: t.y ?? 100 }} finish={o || rv || tcOn() ? null : t.finish} fill={stc[0]} stroke={stc[1]} textColor={stc[2]} sw={o || rv || tcOn() ? 3 : 2}
            line2={o ? (o.lock ? "🔒 " + o.lock.name : eur(o.due) + " · " + mins(o.opened_at) + "′") : rv ? "📅 " + rv.time + " · " + rv.party : t.seats + " θ."} onClick={() => onPick(t)} />;
        })}
      </svg>
    </div>
  );
}

// ===== Ενέργειες τραπεζιού: μεταφορά / ένωση, ακύρωση είδους / ΔΕΠΑ / ολόκληρου τραπεζιού =====
const CX_REASONS = ["Λάθος παραγγελία", "Δεν το ήθελε ο πελάτης", "Άργησε / έφυγε ο πελάτης", "Πρόβλημα στο φαγητό"];
function TableTools({ id, user, start = "move", onClose, onChanged, onMoved, onVoided, say, onErr }) {
  const [tab, setTab] = useState(start);
  const [v, setV] = useState(null);
  const [fl, setFl] = useState(null);
  const [area, setArea] = useState(null);
  const [pick, setPick] = useState(null);   // τραπέζι-στόχος
  const [part, setPart] = useState(null);   // null = όλο το τραπέζι · { κλειδί: ποσότητα } = επιλεγμένα είδη
  const [cx, setCx] = useState(null);       // { kind: line|round|all, line?, round?, qty }
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api("ticket", { id }, "GET").then(setV).catch(onErr);
  useEffect(() => { load(); api("floor", null, "GET").then((f) => { setFl(f); }).catch(onErr); }, [id]);
  async function run(fn) { if (busy) return; setBusy(true); try { await fn(); } catch (e) { onErr(e); } setBusy(false); }
  if (!v || !fl) return <div className="pos-kpw" onClick={onClose}><div className="rg-modal tt-modal" onClick={(e) => e.stopPropagation()}>Φόρτωση…</div></div>;
  const me = v.ticket;
  const openBy = new Map(fl.open.filter((t) => t.table_id).map((t) => [t.table_id, t]));
  const ar = fl.areas.find((a) => a.id === area) || fl.areas.find((a) => fl.tables.some((t) => t.id === me.table_id && t.area_id === a.id)) || fl.areas[0];
  const sent = v.lines.filter((l) => l.status === "sent");
  const rounds = v.rounds.filter((r) => r.status === "sent").map((r, i) => ({ ...r, n: i + 1, ls: sent.filter((l) => l.round_id === r.id) })).filter((r) => r.ls.length);
  const anyPaid = sent.some((l) => l.paid_qty > 0 || l.comp_qty > 0);
  const eurL = (ls) => eur(ls.reduce((a, l) => a + l.qty * l.price_cents, 0));
  const tgtOpen = pick && openBy.get(pick.id);
  const lockedR = new Set(rounds.filter((r) => r.ls.some((l) => l.paid_qty > 0 || l.comp_qty > 0)).map((r) => r.id));
  const movable = v.lines.filter((l) => l.qty > 0 && (l.status === "draft" || (!lockedR.has(l.round_id) && l.qty - l.paid_qty - l.comp_qty > 0)));
  const partN = part ? Object.values(part).reduce((a, q) => a + q, 0) : 0;
  const partSum = part ? movable.reduce((a, l) => a + (part[l.id] || 0) * l.price_cents, 0) : 0;
  return (
    <div className="pos-kpw" onClick={onClose}>
      <div className="rg-modal tt-modal" onClick={(e) => e.stopPropagation()}>
        <div className="tt-h"><b>{me.table_name}</b><span>{eur(v.due)} υπόλοιπο</span><button className="tt-x" onClick={onClose}>✕</button></div>
        <div className="tt-tabs">
          {can(user, "tables") && <button className={tab === "move" ? "on" : ""} onClick={() => setTab("move")}>⇄ Μεταφορά / Ένωση</button>}
          {(can(user, "cancel_sent") || can(user, "void_order")) && <button className={tab === "cancel" ? "on cx" : "cx"} onClick={() => setTab("cancel")}>✕ Ακυρώσεις</button>}
        </div>

        {tab === "move" && (
          <>
            <div className="tt-areas" style={{ marginBottom: 6 }}>
              <button className={!part ? "on" : ""} onClick={() => setPart(null)}>Όλο το τραπέζι</button>
              <button className={part ? "on" : ""} onClick={() => setPart({})}>Επιλεγμένα είδη</button>
            </div>
            {part && (
              <div className="tt-round" style={{ marginBottom: 8 }}>
                <div className="tt-rh"><span>Τι μεταφέρεται</span><b>{partN} τμχ · {eur(partSum)}</b></div>
                {movable.map((l) => {
                  const max = l.status === "draft" ? l.qty : l.qty - l.paid_qty - l.comp_qty, q = part[l.id] || 0;
                  return (
                    <div key={l.id} className="tt-line">
                      <span>{l.name}{l.status === "draft" && <i> · πρόχειρο</i>} <i>(έως {max})</i></span>
                      <div className="pos-step"><button onClick={() => setPart({ ...part, [l.id]: Math.max(0, q - 1) })}>−</button><button className="qn" onClick={() => setPart({ ...part, [l.id]: q === max ? 0 : max })}>{q}</button><button className="ps-p" onClick={() => setPart({ ...part, [l.id]: Math.min(max, q + 1) })}>+</button></div>
                    </div>
                  );
                })}
                {!movable.length && <div className="tt-line"><i>Δεν υπάρχουν είδη που μπορούν να μεταφερθούν.</i></div>}
              </div>
            )}
            <div className="tt-hint">{part ? <>Μετά πάτα το τραπέζι που θα πάνε (άδειο ή ανοιχτό).</> : <>Πάτα <b className="g">άδειο</b> τραπέζι για <b>μεταφορά</b> ή <b className="o">ανοιχτό</b> για <b>ένωση</b>.</>} Τα ΔΕΠΑ ακυρώνονται και ξαναβγαίνουν με το σωστό τραπέζι.</div>
            <div className="tt-areas">{fl.areas.map((a) => <button key={a.id} className={ar && ar.id === a.id ? "on" : ""} onClick={() => { setArea(a.id); setPick(null); }}>{a.name}</button>)}</div>
            <div className="tt-grid">
              {fl.tables.filter((t) => ar && t.area_id === ar.id).map((t) => {
                const o = openBy.get(t.id), mine = t.id === me.table_id;
                return (
                  <button key={t.id} disabled={mine} className={"tt-t " + (mine ? "me" : o ? "open" : "free") + (pick && pick.id === t.id ? " sel" : "")} onClick={() => setPick(t)}>
                    <b>{t.name}</b><span>{mine ? "αυτό" : o ? eur(o.due) + (o.lock ? " · 🔒" : "") : t.seats + " θέσεις"}</span>
                  </button>
                );
              })}
            </div>
            {pick && (
              <div className={"tt-conf " + (tgtOpen ? "o" : "g")}>
                {part
                  ? <>Μεταφορά <b>{partN} ειδών ({eur(partSum)})</b> από το <b>{me.table_name}</b> στο <b>{pick.name}</b>{tgtOpen ? ` (ανοιχτό, ${eur(tgtOpen.due)})` : ""}.</>
                  : tgtOpen
                  ? <>Ένωση: όλα τα είδη του <b>{me.table_name}</b> πάνε στο <b>{pick.name}</b> ({eur(tgtOpen.due)}) και το {me.table_name} κλείνει.{anyPaid && <div className="tt-warn">Το {me.table_name} έχει μερική πληρωμή — μετέφερε τα απλήρωτα με «Επιλεγμένα είδη» ή κάνε την ένωση ανάποδα.</div>}</>
                  : <>Μεταφορά: το <b>{me.table_name}</b> πάει στο <b>{pick.name}</b> με όλα τα είδη του.{anyPaid && <div className="tt-warn">Έχει μερική πληρωμή — μετέφερε τα απλήρωτα με «Επιλεγμένα είδη».</div>}</>}
                <div className="tt-acts">
                  <button className="pos-btn x-cancel" onClick={() => setPick(null)}>Άκυρο</button>
                  <button className="pos-btn big pay" disabled={busy || (part ? !partN : anyPaid)} onClick={() => run(async () => {
                    const r = await api("move", { ticket_id: id, table_id: pick.id, ...(part ? { sel: part } : {}) });
                    say((r.mode === "merge" ? `Ενώθηκε με ${r.to} ✓` : `Μεταφέρθηκε στο ${r.to} ✓`) + (r.note ? " · " + r.note : ""));
                    onMoved && onMoved(r.closed ? r.target_id : r.ticket_id, r.closed ? "merge" : r.mode === "move" ? "move" : "split");
                  })}>{busy ? "…" : part ? "⇄ ΜΕΤΑΦΟΡΑ ΕΙΔΩΝ" : tgtOpen ? "⇄ ΕΝΩΣΗ" : "⇄ ΜΕΤΑΦΟΡΑ"}</button>
                </div>
              </div>
            )}
          </>
        )}

        {tab === "cancel" && !cx && (
          <div className="tt-cx">
            {!rounds.length && <div className="pos-empty">Δεν έχουν σταλεί είδη.</div>}
            {rounds.map((r) => (
              <div key={r.id} className="tt-round">
                <div className="tt-rh">
                  <span>Γύρος {r.n} · {new Date(r.sent_at).toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit" })}{r.note_num ? ` · ΔΕΠΑ ${r.note_num}` : r.note_mark ? " · ΔΕΠΑ" : " · χωρίς ΔΕΠΑ ακόμα"}</span>
                  <b>{eurL(r.ls)}</b>
                  {can(user, "cancel_sent") && <button className="tt-cxb" disabled={r.ls.some((l) => l.paid_qty > 0 || l.comp_qty > 0)} onClick={() => { setCx({ kind: "round", round: r }); setReason(""); }}>Ακύρωση ΔΕΠΑ</button>}
                </div>
                {r.ls.map((l) => {
                  const left = l.qty - l.paid_qty - l.comp_qty;
                  return (
                    <div key={l.id} className="tt-line">
                      <span><b>{l.qty}×</b> {l.name}{l.paid_qty > 0 && <i> · πληρωμένα {l.paid_qty}</i>}{l.from_table && <i> · από {l.from_table}</i>}</span>
                      <span>{eur(l.qty * l.price_cents)}</span>
                      {can(user, "cancel_sent") && left > 0 && <button className="tt-cxb sm" onClick={() => { setCx({ kind: "line", line: l, qty: 1, max: left }); setReason(""); }}>− Ακύρωση</button>}
                    </div>
                  );
                })}
              </div>
            ))}
            {can(user, "void_order") && rounds.length > 0 && (
              <button className="pos-btn big danger" style={{ width: "100%", marginTop: 10 }} disabled={anyPaid} title={anyPaid ? "Έχει μερική πληρωμή" : ""} onClick={() => { setCx({ kind: "all" }); setReason(""); }}>
                ✕ Ακύρωση ολόκληρου τραπεζιού {anyPaid ? "(έχει μερική πληρωμή)" : `· ${eur(v.total)}`}
              </button>
            )}
          </div>
        )}

        {tab === "cancel" && cx && (
          <div className="tt-cx">
            <div className="tt-conf o">
              {cx.kind === "line" && <>Ακύρωση <b>{cx.line.name}</b> — πόσα;
                <div className="pos-step" style={{ margin: "8px 0" }}><button onClick={() => setCx({ ...cx, qty: Math.max(1, cx.qty - 1) })}>−</button><button className="qn">{cx.qty}</button><button className="ps-p" onClick={() => setCx({ ...cx, qty: Math.min(cx.max, cx.qty + 1) })}>+</button></div></>}
              {cx.kind === "round" && <>Ακύρωση ολόκληρου του <b>Γύρου {cx.round.n}</b> ({cx.round.ls.map((l) => `${l.qty}× ${l.name}`).join(", ")}) — {eurL(cx.round.ls)}. Βγαίνει ακυρωτικό ΔΕΠΑ.</>}
              {cx.kind === "all" && <>Ακύρωση <b>όλου του {me.table_name}</b> ({eur(v.total)}). Ακυρώνονται όλα τα ΔΕΠΑ και το τραπέζι κλείνει χωρίς απόδειξη.</>}
              <div className="tt-reasons">{CX_REASONS.map((x) => <button key={x} className={reason === x ? "on" : ""} onClick={() => setReason(x)}>{x}</button>)}</div>
              <input className="tt-in" placeholder="Λόγος ακύρωσης…" value={reason} onChange={(e) => setReason(e.target.value)} />
              <div className="tt-acts">
                <button className="pos-btn x-cancel" onClick={() => setCx(null)}>Πίσω</button>
                <button className="pos-btn big danger" disabled={busy || !reason.trim()} onClick={() => run(async () => {
                  if (cx.kind === "line" || cx.kind === "round") {
                    const nv = cx.kind === "line" ? await api("cancel", { ticket_id: id, line_id: cx.line.id, qty: cx.qty, reason }) : await api("cancel-round", { ticket_id: id, round_id: cx.round.id, reason });
                    if (nv.closed) { say(`Ακυρώθηκε · το ${me.table_name} άδειασε και έκλεισε ✓`); onVoided && onVoided(); return; }
                    setV(nv); onChanged && onChanged(nv); say(cx.kind === "line" ? "Ακυρώθηκε ✓" : "Ακυρώθηκε το ΔΕΠΑ ✓");
                  }
                  else { await api("void-table", { ticket_id: id, reason }); say(`Ακυρώθηκε το ${me.table_name} ✓`); onVoided && onVoided(); return; }
                  setCx(null);
                })}>{busy ? "…" : "✕ ΑΚΥΡΩΣΗ"}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function CounterFloor({ user, onOpen, onPhone, onErr, onOut }) {
  const [fv, setFv] = useFloorView("map");
  const [f, setF] = useState(null);
  const [tab, setTab] = useState(null); // area id | "pack" | "phone"
  const [, tick] = useState(0);
  async function load() { try { const j = await api("floor", null, "GET"); setFeat(j.cfg && j.cfg.F); setCfg(j.cfg); setF(j); retryNotes(j, onErr); setTab((a) => a || (j.areas[0] ? j.areas[0].id : "pack")); } catch (e) { onErr(e); } }
  useEffect(() => { load(); }, []);
  useLivePoll(() => { load(); tick((x) => x + 1); });
  useWake(load);
  if (!f) return <div className="pos-center">Φόρτωση…</div>;
  const tableOpen = f.open.filter((t) => t.table_id);
  const openBy = new Map(tableOpen.map((t) => [t.table_id, t]));
  const isPhone = (t) => !t.table_id && t.customer;
  const packs = f.open.filter((t) => !t.table_id && !t.customer);
  const phones = f.open.filter(isPhone);
  const total = f.open.reduce((a, t) => a + t.due, 0);
  const st = (o) => (!o ? "free" : o.drafts ? "draft" : o.due > 0 ? "busy" : "paid");
  const lbl = (o) => (!o ? "" : o.drafts ? `${o.drafts} πρόχειρα` : o.due > 0 ? eur(o.due) : "εξοφλήθηκε");
  async function open(t) { try { const j = await api("open", { table_id: t.id }); onOpen(j.ticket_id); } catch (e) { onErr(e); } }
  async function takeaway() { try { const j = await api("counter", { kind: "counter" }); onOpen(j.ticket_id); } catch (e) { onErr(e); } }
  const ar = f.areas.find((a) => a.id === tab);
  const card = (t) => (
    <button key={t.id} className={"cf-t " + st(t)} onClick={() => onOpen(t.id)}>
      <span className="n">{t.table_name}</span>
      <span className="v">{lbl(t) || eur(0)}</span>
      <span className="m">{mins(t.opened_at)}′{t.customer ? " · " + (t.customer.type === "delivery" ? "🛵 " : "🛍 ") + (t.customer.name || "") : ""}</span>
    </button>
  );
  return (
    <div className="pos-page cf">
      <header className="cf-bar">
        <div className="cf-tabs">
          {f.areas.map((a) => {
            const n = tableOpen.filter((t) => f.tables.some((x) => x.id === t.table_id && x.area_id === a.id)).length;
            return <button key={a.id} className={tab === a.id ? "on" : ""} onClick={() => setTab(a.id)}>{a.name}{n ? <i>{n}</i> : null}</button>;
          })}
          <button className={tab === "pack" ? "on" : ""} onClick={() => setTab("pack")}>Πακέτα{packs.length ? <i>{packs.length}</i> : null}</button>
          <button className={tab === "phone" ? "on" : ""} onClick={() => setTab("phone")}>Τηλεφωνικές{phones.length ? <i>{phones.length}</i> : null}</button>
          {ar && <button onClick={() => setFv(fv === "map" ? "grid" : "map")}>{fv === "map" ? "▦ Λίστα" : "🗺 Χάρτης"}</button>}
        </div>
        <div className="cf-act">
          <button className="pos-btn" onClick={takeaway}>+ Πακέτο</button>
          <button className="pos-btn" onClick={onPhone}>+ Τηλεφωνική</button>
          <button className="pos-ghost" onClick={onOut} title={user.name}>Έξοδος</button>
        </div>
      </header>
      {ar && fv === "map" ? <FloorMap area={ar} tables={f.tables.filter((t) => t.area_id === ar.id)} openBy={openBy} onPick={open} /> :
      <div className="cf-grid">
        {ar ? f.tables.filter((t) => t.area_id === ar.id).map((t) => {
          const o = openBy.get(t.id);
          return (
            <button key={t.id} className={"cf-t " + (tcOn() ? "tc tc-" + tcSt(o, t.id) : st(o))} onClick={() => open(t)}>
              <span className="n">{t.name}</span>{o && o.lock && <span className="tlock">🔒 {o.lock.name}{o.lock.mode === "pay" ? " · πληρώνει" : ""}</span>}
              {o && tcOn() && tcSt(o, t.id) === "depa" && <span className="tdepa">⚠ ΔΕΠΑ σε εκκρεμότητα</span>}<span className="v">{o ? lbl(o) : t.seats + " θέσεις"}</span>
              {o && <span className="m">{mins(o.opened_at)}′{o.waiter ? " · " + o.waiter : ""}</span>}
            </button>
          );
        }) : (tab === "pack" ? packs : phones).map(card)}
        {!ar && !(tab === "pack" ? packs : phones).length && <div className="cf-empty">{tab === "pack" ? "Κανένα ανοιχτό πακέτο." : "Καμία ανοιχτή τηλεφωνική."}</div>}
      </div>}
      <footer className="cf-foot">
        <span>Ανοιχτά <b>{f.open.length}</b></span>
        <span>Σύνολο ανοιχτών <b>{eur(total)}</b></span>
        <span className="cf-leg"><i className="busy" />σε εξέλιξη <i className="draft" />μη σταλμένα <i className="paid" />εξοφλημένα</span>
      </footer>
    </div>
  );
}

// ---------------- Λογαριασμός τραπεζιού ----------------
function Ticket({ id, user, ui, setUi, onBack, say, onErr }) {
  const [openX, setOpenX] = useState(null); // είδος με ανοιχτά έξτρα: { id, pick }
  const [showUi, setShowUi] = useState(false);
  const wide = useWide();
  const [v, setV] = useState(null);
  _curT = v ? v.ticket : null;
  const [cat, setCat] = useState(null);
  const [q, setQ] = useState("");
  const [srch, setSrch] = useState(false);
  // σταθερή κεφαλίδα (μπάρα + καρτέλες): μετράμε το ύψος της για να «κολλάνε» από κάτω οι κατηγορίες
  const headRef = useRef(null);
  const [hdrH, setHdrH] = useState(62);
  useEffect(() => {
    const el = headRef.current; if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setHdrH(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el); return () => ro.disconnect();
  });
  const [catalog, setCatalog] = useState(null);
  const [view, setView] = useState("menu"); // menu | bill
  const [sheet, setSheet] = useState(null); // drafts | cancel{line} | pay | note{line}
  const [tools, setTools] = useState(null);
  const [menu, setMenu] = useState(false); // μενού «Ενέργειες» στον λογαριασμό
  const [le, setLe] = useState(null);       // επεξεργασία πρόχειρου είδους
  const [so, setSo] = useState(false);      // «Τελείωσαν»
  const [ce, setCe] = useState(false);      // ✏️ κατάλογος
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === "visible") catFetch().then((c) => setCatalog((o) => (o && catSig(o) === catSig(c) ? o : c))).catch(() => {}); }, 15000); return () => clearInterval(t); }, []);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [kp, setKp] = useState(null); // { line, val } αριθμητικό πληκτρολόγιο
  const [sure, setSure] = useState(false);

  async function run(fn) {
    if (busyRef.current) return; busyRef.current = true; setBusy(true);
    try { await fn(); } catch (e) { onErr(e); }
    busyRef.current = false; setBusy(false);
  }
  // Γρήγορη προσθήκη: το πάτημα φαίνεται αμέσως, ο server ενημερώνεται μαζεμένα λίγο μετά
  const pend = useRef(new Map()); // key → { item_id, extras, qty }
  const pq = useRef(new Map()); // line_id → νέα ποσότητα
  const dq = useRef(new Map()); // κλειδί είδους → { qty, job } (απόλυτη ποσότητα για γραμμή χωρίς id ακόμα)
  const flushT = useRef(null);
  const flushing = useRef(null);
  async function flush() {
    clearTimeout(flushT.current); flushT.current = null;
    if (flushing.current) { await flushing.current; }
    if (!pend.current.size && !pq.current.size && !dq.current.size) return;
    const jobs = [...pend.current.values()].filter((j) => j.qty > 0); pend.current.clear();
    const qs = [...pq.current.entries()]; pq.current.clear();
    const dqs = [...dq.current.entries()]; dq.current.clear();
    flushing.current = (async () => {
      let last = null;
      try { last = (await applyDq(dqs, id)) || last; } catch (e) { onErr(e); }
      for (const [lid, qty] of qs) {
        try { last = await api("draft", { ticket_id: id, line_id: lid, qty }); }
        catch (e) { onErr(e); }
      }
      for (const j of jobs) {
        try { last = await api("add", { ticket_id: id, item_id: j.item_id, extras: j.extras, qty: j.qty }); }
        catch (e) { onErr(e); }
      }
      if (!pend.current.size && !pq.current.size && !dq.current.size) { if (last) setV(last); else { flushing.current = null; reload(); } }
    })();
    await flushing.current; flushing.current = null;
  }
  useEffect(() => () => { if (pend.current.size) flush(); }, []);
  async function reload() { if (pend.current.size || pq.current.size || dq.current.size || flushing.current) return; try { const nv = await api("ticket", { id }, "GET"); if (nv.ticket && nv.ticket.status && nv.ticket.status !== "open") { say("Η παραγγελία έκλεισε από άλλη συσκευή"); onBack(); return; } setV(nv); } catch (e) { if (e.gone) { say("Η παραγγελία έκλεισε από άλλη συσκευή"); onBack(); } else onErr(e); } }
  useEffect(() => {
    reload();
    { const c0 = catLoad(); if (c0) { setCatalog(c0); setCat((x) => x || (c0.cats[0] && c0.cats[0].id)); } catFetch().then((c) => { setCatalog(c); setCat((x) => (x && c.cats.some((k) => k.id === x) ? x : c.cats[0] && c.cats[0].id)); }).catch((e) => { if (!c0) onErr(e); }); }
  }, [id]);
  useLivePoll(() => reload(), [id]);
  useWake(reload);
  const lk = useCartLock(id, sheet && sheet.k === "pay" ? "pay" : "edit");

  const drafts = v ? v.lines.filter((l) => l.status === "draft") : [];
  const sent = v ? v.lines.filter((l) => l.status === "sent") : [];
  const items = useMemo(() => {
    if (!catalog) return [];
    const s = q.trim().toLowerCase();
    const tbl = v && v.ticket && v.ticket.kind === "table";
    const fit = (i) => !i.only || (i.only === "table") === !!tbl;
    return (s ? catalog.items.filter((i) => i.name.toLowerCase().includes(s) || i.id.toLowerCase() === s) : catalog.items.filter((i) => i.cat === cat)).filter(fit);
  }, [catalog, cat, q, v && v.ticket && v.ticket.kind]);

  if (!v) return <div className="pos-center">Φόρτωση…</div>;
  const draftQty = drafts.reduce((a, l) => a + l.qty, 0);
  const draftSum = drafts.reduce((a, l) => a + l.qty * l.price_cents, 0);

  const groupsOf = (it) => (it.extras || []).map((gid) => catalog.groups.find((g) => g.id === gid)).filter(Boolean);
  const addNow = (it, extras) => {
    try { navigator.vibrate && navigator.vibrate(12); } catch (e) {}
    const chosen = [];
    for (const g of groupsOf(it)) for (const e of (extras || []).filter((x) => x.group === g.id)) { const o = g.options.find((x) => x.id === e.option); const md = e.mod && (FEAT.xmods || []).includes(e.mod) ? e.mod : null; if (o) chosen.push({ group: g.name, name: xName(md, o.name), price_cents: xPrice(md, o.price_cents, FEAT), ...(md ? { mod: md, base: o.name } : {}) }); }
    const sig = JSON.stringify(chosen.map((e) => e.name));
    const key = it.id + "|" + sig;
    const pj = pend.current.get(key) || { item_id: it.id, extras: extras || [], qty: 0 };
    pj.qty += 1; pend.current.set(key, pj);
    setV((cur) => {
      const lines = cur.lines.slice();
      const i = lines.findIndex((l) => l.status === "draft" && l.item_id === it.id && !l.notes && JSON.stringify((l.extras || []).map((e) => e.name)) === sig);
      if (i >= 0) lines[i] = { ...lines[i], qty: lines[i].qty + 1 };
      else lines.push({ id: "tmp-" + key, item_id: it.id, name: it.name, qty: 1, price_cents: prc(it) + chosen.reduce((a, e) => a + e.price_cents, 0), extras: chosen, notes: null, status: "draft", paid_qty: 0, comp_qty: 0, tmp: true });
      return { ...cur, lines };
    });
    clearTimeout(flushT.current); flushT.current = setTimeout(flush, 450);
  };
  const add = (it) => {
    if (it.soldout) { if (FEAT.soldout_enabled && can(user, "soldout")) { setOpenX({ id: it.id, pick: {} }); return; } say(`🚫 Το «${it.name}» έχει τελειώσει`, true); return; }
    if (openX) { const same = openX.id === it.id; setOpenX(null); if (same) return; }
    favBump(it.id);
    if (groupsOf(it).some((g) => g.required)) setOpenX({ id: it.id, pick: {} }); else addNow(it);
  };
  const toggleX = (it) => setOpenX((o) => (o && o.id === it.id ? null : { id: it.id, pick: {} }));
  // Άμεση αλλαγή ποσότητας πρόχειρης γραμμής (0 = αφαίρεση)
  const setQty = (l, qty) => {
    qty = Math.max(0, Math.min(999, Math.round(Number(qty) || 0)));
    try { navigator.vibrate && navigator.vibrate(8); } catch (e) {}
    if (String(l.id).startsWith("tmp-")) { const k = String(l.id).slice(4); const j = pend.current.get(k); pend.current.delete(k); dq.current.set(k, { qty, job: j || (dq.current.get(k) || {}).job || null }); }
    else { pq.current.set(l.id, qty); if (!l.notes) pend.current.delete(l.item_id + "|" + JSON.stringify((l.extras || []).map((e) => e.name))); } // η απόλυτη ποσότητα περιέχει ήδη τα «σε αναμονή» πατήματα
    setV((cur) => ({ ...cur, lines: qty > 0 ? cur.lines.map((x) => (x.id === l.id ? { ...x, qty } : x)) : cur.lines.filter((x) => x.id !== l.id) }));
    clearTimeout(flushT.current); flushT.current = setTimeout(flush, 450);
  };
  const clearAll = () => run(async () => {
    clearTimeout(flushT.current); pend.current.clear(); pq.current.clear(); dq.current.clear();
    if (flushing.current) await flushing.current;
    setV((cur) => ({ ...cur, lines: cur.lines.filter((x) => x.status !== "draft") }));
    setV(await api("clear", { ticket_id: id })); setSheet(null); say("Αφαιρέθηκαν όλα τα πρόχειρα");
  });
  const setDraft = (l, qty, notes) => run(async () => { await flush(); const cur = String(l.id).startsWith("tmp-") ? null : l.id; if (!cur) { await reload(); return; } setV(await api("draft", { ticket_id: id, line_id: cur, qty, notes })); });
  const send = () => run(async () => { await flush(); const r = await api("send", { ticket_id: id }); if (r.note_pending) issueNoteBg(id, onErr); setSheet(null); say("Στάλθηκε ✓"); onBack(); });

  return (
    <div className="pos-page" style={{ "--hdr": hdrH + "px" }}>
      <div className="tk-head" ref={headRef}>
      <header className="pos-top">
        <button className="pos-ghost tb-back" onClick={onBack}>‹ Τραπέζια</button>
        {(wide || view === "menu") && <div className="pos-top-tools">
          <button className={"pos-ghost" + (srch || q ? " on" : "")} onClick={() => { if (srch || q) { setQ(""); setSrch(false); } else setSrch(true); }} title="Αναζήτηση">🔍</button>
          {FEAT.soldout_enabled && can(user, "soldout") && <button className="pos-ghost" onClick={() => setSo(true)} title="Τελείωσαν">🚫</button>}
          {can(user, "catalog") && <button className="pos-ghost" onClick={() => setCe(true)} title="Κατάλογος: ονόματα, ενεργό/ανενεργό">✏️</button>}
          <button className={"pos-ghost" + (showUi ? " on" : "")} onClick={() => setShowUi((x) => !x)} title="Εμφάνιση">⚙</button>
        </div>}
        <div style={{ textAlign: "right" }}><b>{v.ticket.table_name}</b><div className="pos-sub">Υπόλοιπο {eur(v.due)}</div><DepaChips v={v} small /></div>
      </header>
      <div style={{ padding: "0 10px" }}><StuckBar v={v} setV={setV} onErr={onErr} /></div>
      <LockBar lk={lk} />
      {v.ticket.customer && (
        <div className="pos-cust">{v.ticket.customer.type === "delivery" ? "🛵 Διανομή" : "🛍 Παραλαβή"} · <b>{v.ticket.customer.name}</b> {v.ticket.customer.phone && <a href={"tel:" + v.ticket.customer.phone}>{v.ticket.customer.phone}</a>}{v.ticket.customer.address ? " · " + v.ticket.customer.address : ""}{v.ticket.customer.notes ? " · " + v.ticket.customer.notes : ""}
          {v.ticket.customer.type === "delivery" && v.ticket.kind !== "table" && <DmLine t={{ id: v.ticket.id, customer: v.ticket.customer, ticket_no: v.ticket.ticket_no }} onErr={onErr} />}</div>
      )}
      {!wide && <div className="pos-tabs two">
        <button className={"tb-menu" + (view === "menu" ? " on" : "")} onClick={() => setView("menu")}>🍽 Παραγγελία</button>
        <button className={"tb-bill" + (view === "bill" ? " on" : "")} onClick={() => setView("bill")}>🧾 Λογαριασμός ({sent.reduce((a, l) => a + l.qty - l.paid_qty - l.comp_qty, 0)})</button>
      </div>}
      </div>
      <div className={wide ? "pos-split" : ""}>
      <div className={wide ? "col menu" : ""}>

      {(wide || view === "menu") && (
        <>
          <div className="pos-menuhead">
            {(srch || q) && (
              <div className="pos-search">
                <input autoFocus placeholder="🔍 Αναζήτηση ή κωδικός…" value={q} onChange={(e) => setQ(e.target.value)} />
                <button className="pos-ghost" onClick={() => { setQ(""); setSrch(false); }} title="Κλείσιμο αναζήτησης">✕</button>
              </div>
            )}
            {showUi && (
              <div className="pos-ui">
                <div className="pos-chips"><span className="lbl">Είδη</span>
                  {[["tiles", "Πλακίδια"], ["list", "Λίστα"]].map(([k, l]) => <button key={k} className={ui.layout === k ? "on" : ""} onClick={() => setUi({ layout: k })}>{l}</button>)}</div>
                <div className="pos-chips"><span className="lbl">Μέγεθος</span>
                  {[["s", "Μικρό"], ["m", "Μεσαίο"], ["l", "Μεγάλο"]].map(([k, l]) => <button key={k} className={ui.size === k ? "on" : ""} onClick={() => setUi({ size: k })}>{l}</button>)}</div>
                <div className="pos-chips"><span className="lbl">Θέμα</span>
                  {!themeList().length ? <span className="lbl" style={{ opacity: .7 }}>ορίζεται από το διαχειριστικό</span> : null}
                  {themeList().map(([k, l, bg, ac]) => <button key={k} className={"sw" + (effTheme(ui) === k ? " on" : "")} onClick={() => setUi({ theme: k, proPick: 1 })}><i style={{ background: bg, borderColor: ac }}><b style={{ background: ac }} /></i>{l}</button>)}</div>
                <div className="pos-chips"><span className="lbl">Επιλογές</span>
                  <button className={ui.catColor ? "on" : ""} onClick={() => setUi({ catColor: !ui.catColor })}>Χρώμα ανά κατηγορία</button>
                  <button className={ui.prices ? "on" : ""} onClick={() => setUi({ prices: !ui.prices })}>Τιμές</button></div>
              </div>
            )}
            <div className="pos-mh-row">
              {!q && catalog ? (
                <div className={"pos-cats one1 rows" + (FEAT.m_cat_rows || 2)}>{catalog.cats.map((c) => <button key={c.id} data-ic={catIcon(c.name)} style={catSt(catalog, c.id)} className={cat === c.id ? "on" : ""} onClick={() => { setCat(c.id); setOpenX(null); }}>{nameFor(ui, c.name)}</button>)}</div>
              ) : <div style={{ flex: 1 }} />}
            </div>
          </div>
          <div className={"pos-items " + (ui.layout === "tiles" ? "tiles" : "list") + " sz-" + ui.size + (ui.catColor ? " catc" : "")}>
            {items.map((it) => {
              const inDraft = drafts.filter((l) => l.item_id === it.id).reduce((a, l) => a + l.qty, 0);
              const gs = catalog ? groupsOf(it) : [];
              const isOpen = openX && openX.id === it.id;
              const tile = (
                <div key={it.id} className={"pos-tile" + (isOpen ? " open" : "") + (gs.length ? " hasx" : "") + (it.color ? " pc" : "") + (it.soldout ? " sold" : "")} data-c={catName(catalog, it.cat)} style={tileStyle(catalog, it)}>
                  <button className="tmain" onClick={() => add(it)}>
                    <span className="in">{nameFor(ui, it.name)}</span>
                    {ui.prices && <span className="tpr"><span className="tl">Τιμή:</span><span className="ip">{eur(prc(it))}</span></span>}
                    
                    {inDraft > 0 && <span className="badge">{inDraft}</span>}
                  </button>
                  {(gs.length > 0 || (FEAT.soldout_enabled && can(user, "soldout"))) && <button className={"tplus" + (isOpen ? " op" : "")} onClick={() => toggleX(it)} aria-label="Έξτρα">{isOpen ? "−" : "＋"}</button>}
                </div>
              );
              if (!isOpen) return tile;
              const sel = openX.pick;
              const toggle = (g, o) => {
                const next = xToggle(g, sel[g.id], o);
                setOpenX({ ...openX, pick: { ...sel, [g.id]: next } });
              };
              const missing = gs.filter((g) => g.required && !(sel[g.id] || []).length);
              const extra = gs.reduce((a, g) => a + (sel[g.id] || []).reduce((b, v) => b + xCents(g, v), 0), 0);
              return [tile, xWrap(it.id, () => setOpenX(null), (
                <div key={it.id + "-x"} className={"pos-xbox xs-" + (FEAT.extras_style || "chips")}>
                  <div className="xh"><b>{it.name}</b> · {it.soldout ? <span className="so-lbl">ΤΕΛΕΙΩΣΕ</span> : "έξτρα"}</div>
                  {gs.length > 0 && <ModBar />}
                  {gs.map((g, gi) => (
                    <div key={g.id} className="xg xcol" style={{ "--gh": XG_HUES[gi % XG_HUES.length] }}>
                      <XgHead g={g} />
                      <div className="pos-chips">
                        <XChips g={g} cur={sel[g.id]} pick={(o) => toggle(g, o)} />
                      </div>
                    </div>
                  ))}
                  <div className="xa">
                    <button className="pos-btn x-close" onClick={() => setOpenX(null)}>✕ Κλείσιμο</button>
                    <SoldToggle it={it} user={user} say={say} onErr={onErr} onChanged={async () => { setCatalog(await catFetch()); }} />
                    {!it.soldout && <button className="pos-btn" disabled={busy || missing.length > 0} onClick={() => {
                      const extras = xOut(sel);
                      addNow(it, extras); setOpenX({ id: it.id, pick: {} });
                    }}>{missing.length ? `Διάλεξε: ${missing.map((g) => g.name).join(", ")}` : `Προσθήκη · ${eur(prc(it) + extra)}`}</button>}
                  </div>
                </div>
              ))];
            })}
            {!items.length && <div className="pos-empty">Τίποτα εδώ.</div>}
          </div>
          <div className="pos-bar">
            <button className="rg-send m" disabled={!draftQty} onClick={() => { flush(); setSheet({ k: "drafts" }); }}>
              {draftQty ? <>➤ ΑΠΟΣΤΟΛΗ <i>{draftQty}</i> <span>{eur(draftSum)}</span></> : "Πάτα είδη για να τα προσθέσεις"}
            </button>
          </div>
        </>
      )}

      </div>
      <div className={wide ? "col bill" : ""}>
      {(wide || view === "bill") && (
        <>
          <div className="pos-bill">
            {wide && <div className="pos-billh">Λογαριασμός · <b>{eur(v.due)}</b> υπόλοιπο</div>}
            {v.rounds.filter((r) => r.status === "sent").map((r, i) => {
              const ls = sent.filter((l) => l.round_id === r.id);
              if (!ls.length) return null;
              return (
                <div key={r.id} className="pos-round">
                  <div className="rh" style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ flex: 1 }}>Γύρος {i + 1} · {new Date(r.sent_at).toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit" })} · {r.waiter}{ls.some((l) => l.nf) && <b title="Εκδίδεται το δελτίο 8.6" style={{ marginLeft: 6 }}>⏳ 8.6</b>}</span>
                    {v.ticket.kind === "table" && <button className="pos-mini" style={{ width: "auto", padding: "0 10px" }} title="Εκτύπωση ΔΕΠΑ (8.6) για τον πελάτη" onClick={() => run(async () => { await api("print-depa", { ticket_id: id, round_id: r.id }); say("Τυπώνεται το ΔΕΠΑ 🧾"); })}>🧾 ΔΕΠΑ</button>}</div>
                  {ls.map((l) => {
                    const left = l.qty - l.paid_qty - l.comp_qty;
                    return (
                      <div key={l.id} className={"pos-line" + (left === 0 ? " paid" : "")}>
                        <div className="ln"><b>{l.qty}×</b> {l.name}{l.held && <span className="held-tag">⏸ αναμονή</span>}{(l.extras || []).length > 0 && <div className="lext">+ {l.extras.map((e) => e.name).join(", ")}</div>}{l.notes && <div className="lnote">📝 {l.notes}</div>}{l.paid_qty > 0 && <div className="lpaid">πληρωμένα {l.paid_qty}</div>}</div>
                        <div className="lp">{eur(l.qty * l.price_cents)}</div>
                        {left > 0 && <button className="pos-mini" onClick={() => setSheet({ k: "cancel", line: l, qty: 1, reason: "" })}>−</button>}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {!sent.length && <div className="pos-empty">Δεν έχει σταλεί τίποτα ακόμα.</div>}
            {v.receipts.length > 0 && (
              <div className="pos-round">
                <div className="rh">Αποδείξεις</div>
                {v.receipts.map((r) => (
                  <div key={r.id} className="pos-line"><div className="ln">{r.payment === "card" ? "💳" : "💶"} Απόδειξη {r.receipt_num || ""}{r.verified === false && <div className="lerr">⚠ ΔΕΝ επιβεβαιώθηκε το κλείσιμο δελτίων</div>}</div><div className="lp">{eur(r.total_cents)}</div></div>
                ))}
              </div>
            )}
          </div>
          {sent.some((l) => l.held) && (
            <button className="fire-bar" disabled={busy} onClick={() => run(async () => { setV(await api("fire", { ticket_id: id })); say("🔥 Στάλθηκαν στην κουζίνα"); })}>
              🔥 FIRE · {sent.filter((l) => l.held).reduce((a, l) => a + l.qty, 0)} είδη σε αναμονή <small>{sent.filter((l) => l.held).map((l) => l.name).join(", ")}</small>
            </button>
          )}
          <div className="pos-bar rg-tact">
            {menu && <div className="rg-menu-bg" onClick={() => setMenu(false)} />}
            {menu && (
              <div className="rg-menu">
                <button className="m-bill" disabled={busy || v.due <= 0} onClick={() => { setMenu(false); run(async () => { const r = await api("bill", { ticket_id: id }); say(`Λογαριασμός ${eur(r.total)} → εκτύπωση ✓`); }); }}>🧾 Λογαριασμός<small>εκτύπωση για τον πελάτη</small></button>
                <button className="m-rep" disabled={!sent.length && !(v.ticket.kind !== "table" && drafts.length)} onClick={() => { setMenu(false); setSheet({ k: "reprint" }); }}>🖨 Επανεκτύπωση<small>κουζίνα / ΔΕΠΑ</small></button>
                {v.ticket.kind === "table" && can(user, "tables") && <button className="m-move" disabled={!sent.length && !drafts.length} onClick={() => { setMenu(false); setTools("move"); }}>⇄ Μεταφορά<small>/ ένωση τραπεζιών</small></button>}
                {v.ticket.kind === "table" && (can(user, "cancel_sent") || can(user, "void_order")) && <button className="m-cx" disabled={!sent.length} onClick={() => { setMenu(false); setTools("cancel"); }}>✕ Ακυρώσεις<small>είδος / ΔΕΠΑ / τραπέζι</small></button>}
              </div>
            )}
            <div className="rg-tbar m">
              {v.due > 0
                ? <button className="rg-pay" disabled={v.ticket.kind === "table" && sent.some((l) => l.nf)} onClick={() => setSheet({ k: "pay", sel: {}, payment: "cash" })}>{v.ticket.kind === "table" && sent.some((l) => l.nf) ? "Εκδίδεται ΔΕΠΑ…" : "💳 Πληρωμή · " + eur(v.due)}</button>
                : !sent.length && !drafts.length
                  ? <button className="pos-btn big ghost" onClick={() => run(async () => { await api("void", { ticket_id: id }); onBack(); })}>Άδειο τραπέζι — κλείσιμο</button>
                  : <button className="pos-btn big ghost" disabled>Εξοφλημένο</button>}
              {sent.length > 0 && <button className={"rg-more" + (menu ? " on" : "")} onClick={() => setMenu((m) => !m)}>{menu ? "✕" : "☰"}<span>{menu ? "Κλείσιμο" : "Ενέργειες"}</span></button>}
            </div>
          </div>
        </>
      )}

      </div>
      </div>

      {sheet && sheet.k === "drafts" && (
        <Sheet title={`Νέος γύρος · ${v.ticket.table_name}`} onClose={() => setSheet(null)}>
          {drafts.map((l) => (
            <div key={l.id} className="pos-dline">
              <div className="dn">{l.name}{(l.extras || []).length > 0 && <div className="lext">+ {l.extras.map((e) => e.name).join(", ")}</div>}<div className="ip">{eur(l.price_cents)}{l.orig_cents != null && <s style={{ marginLeft: 6, opacity: .6 }}>{eur(l.orig_cents)}</s>}</div>
                <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {FEAT.line_edit && <button className="le-btn" onClick={() => setLe(l)}>✎ Έξτρα{can(user, "price") ? " / Τιμή" : ""}</button>}
                  {FEAT.fire_enabled && v.ticket.kind === "table" && !String(l.id).startsWith("tmp-") && <button className={"le-btn hold" + (l.hold ? " on" : "")} onClick={() => run(async () => { await flush(); setV(await api("draft", { ticket_id: id, line_id: l.id, hold: !l.hold })); })}>{l.hold ? "⏸ ΑΡΓΟΤΕΡΑ" : "⏸ Αργότερα"}</button>}
                </span>
                <input className="dnote" placeholder="σχόλιο (π.χ. χωρίς κρεμμύδι)" defaultValue={l.notes || ""} onBlur={(e) => { if ((e.target.value || "") !== (l.notes || "")) setDraft(l, undefined, e.target.value); }} />
              </div>
              <div className="pos-step">
                <button onClick={() => setQty(l, l.qty - 1)}>−</button>
                <button className="qn" onClick={() => setKp({ line: l, val: "" })}>{l.qty}</button>
                <button className="ps-p" onClick={() => setQty(l, l.qty + 1)}>+</button>
                <button className="del" onClick={() => setQty(l, 0)} title="Αφαίρεση">🗑</button>
              </div>
            </div>
          ))}
          <div className="pos-sum">Σύνολο γύρου <b>{eur(draftSum)}</b></div>
          <div className="dr-acts">
            <button className={"dr-cx" + (sure ? " sure" : "")} disabled={busy || !drafts.length} onClick={() => { if (!sure) { setSure(true); setTimeout(() => setSure(false), 3000); } else { setSure(false); clearAll(); } }}>{sure ? "Πάτα ξανά" : "✕ Ακύρωση"}<small>{sure ? "για αφαίρεση όλων" : "όλων των ειδών"}</small></button>
            <button className="rg-send dr-go" disabled={busy || !drafts.length} onClick={send}>{busy ? "Αποστολή…" : "➤ ΑΠΟΣΤΟΛΗ"}</button>
          </div>
        </Sheet>
      )}

      {kp && (
        <div className="pos-kpw" onClick={() => setKp(null)}>
          <div className="pos-kp" onClick={(e) => e.stopPropagation()}>
            <div className="kh">{kp.line.name}</div>
            <div className="kv">{kp.val || <span>{kp.line.qty}</span>}</div>
            <div className="kg">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"].map((k) => (
                <button key={k} onClick={() => setKp((o) => ({ ...o, val: k === "C" ? "" : k === "⌫" ? o.val.slice(0, -1) : (o.val + k).replace(/^0+/, "").slice(0, 3) }))}>{k}</button>
              ))}
            </div>
            <div className="ka">
              <button className="pos-btn x-cancel" onClick={() => setKp(null)}>Άκυρο</button>
              <button className="pos-btn" onClick={() => { const n = kp.val === "" ? kp.line.qty : Number(kp.val); const cur = drafts.find((x) => x.item_id === kp.line.item_id && x.id === kp.line.id) || kp.line; setQty(cur, n); setKp(null); }}>OK{kp.val === "0" ? " (αφαίρεση)" : ""}</button>
            </div>
          </div>
        </div>
      )}

      {so && <SoldOutPanel catalog={catalog} say={say} onErr={onErr} onClose={() => setSo(false)} onChanged={async () => setCatalog(await catFetch())} />}
      {ce && <CatEditor say={say} onErr={onErr} onClose={() => setCe(false)} onChanged={async () => { const c = await catFetch(); setCatalog(c); setCat((x) => (x && c.cats.some((k) => k.id === x) ? x : c.cats[0] && c.cats[0].id)); }} />}
      {le && <LineEdit id={id} line={le} catalog={catalog} user={user} table={v.ticket.kind === "table"} before={flush} onErr={onErr} onClose={() => setLe(null)} onSaved={(nv) => { setV(nv); setLe(null); say("Αποθηκεύτηκε ✓"); }} />}
      {tools && <TableTools id={id} user={user} start={tools} say={say} onErr={onErr} onClose={() => { setTools(null); reload(); }}
        onChanged={(nv) => setV(nv)} onMoved={(nid, mode) => { setTools(null); if (mode === "merge") onBack(); else reload(); }} onVoided={() => { setTools(null); onBack(); }} />}
      {sheet && sheet.k === "cancel" && (() => {
        const l = sheet.line, max = l.qty - l.paid_qty - l.comp_qty;
        return (
          <Sheet title={`Ακύρωση · ${l.name}`} onClose={() => setSheet(null)}>
            <div className="pos-row">Ποσότητα
              <div className="pos-step"><button onClick={() => setSheet({ ...sheet, qty: Math.max(1, sheet.qty - 1) })}>−</button><b>{sheet.qty}</b><button className="ps-p" onClick={() => setSheet({ ...sheet, qty: Math.min(max, sheet.qty + 1) })}>+</button></div>
            </div>
            <div className="pos-sub" style={{ margin: "10px 0 6px" }}>Λόγος (υποχρεωτικό)</div>
            <div className="pos-chips">{REASONS.map((r) => <button key={r} className={sheet.reason === r ? "on" : ""} onClick={() => setSheet({ ...sheet, reason: r })}>{r}</button>)}</div>
            <input className="dnote" placeholder="ή γράψε λόγο…" value={REASONS.includes(sheet.reason) ? "" : sheet.reason} onChange={(e) => setSheet({ ...sheet, reason: e.target.value })} />
            <div className="pos-hint">Το δελτίο του γύρου ακυρώνεται και ξαναβγαίνει με τα υπόλοιπα. Στην κουζίνα τυπώνεται μόνο η ακύρωση.</div>
            <button className="pos-btn big danger" disabled={busy || !sheet.reason.trim()} onClick={() => run(async () => { const nv = await api("cancel", { ticket_id: id, line_id: l.id, qty: sheet.qty, reason: sheet.reason }); setSheet(null); if (nv.closed) { say("Ακυρώθηκε · το τραπέζι έκλεισε"); onBack(); return; } setV(nv); say("Ακυρώθηκε"); })}>
              {busy ? "…" : `Ακύρωση ${sheet.qty} τμχ`}
            </button>
          </Sheet>
        );
      })()}

      {sheet && sheet.k === "extras" && (() => {
        const it = sheet.it;
        const gs = (it.extras || []).map((gid) => catalog.groups.find((g) => g.id === gid)).filter(Boolean);
        const sel = sheet.pick;
        const toggle = (g, o) => {
          const next = xToggle(g, sel[g.id], o);
          setSheet({ ...sheet, pick: { ...sel, [g.id]: next } });
        };
        const missing = gs.filter((g) => g.required && !(sel[g.id] || []).length);
        const extra = gs.reduce((a, g) => a + (sel[g.id] || []).reduce((b, v) => b + xCents(g, v), 0), 0);
        return (
          <Sheet title={it.name} onClose={() => setSheet(null)}>
            {gs.length > 0 && <ModBar />}
            {gs.map((g, gi) => (
              <div key={g.id} className="xg xcol" style={{ marginBottom: 6, "--gh": XG_HUES[gi % XG_HUES.length] }}>
                <XgHead g={g} />
                <div className="pos-chips">
                  <XChips g={g} cur={sel[g.id]} pick={(o) => toggle(g, o)} />
                </div>
              </div>
            ))}
            <SoldToggle it={it} user={user} say={say} onErr={onErr} onChanged={async () => { setCatalog(await catFetch()); setSheet(null); }} />
            {!it.soldout && <button className="pos-btn big" disabled={busy || missing.length > 0} onClick={() => {
              const extras = xOut(sel);
              setSheet(null); addNow(it, extras);
            }}>{missing.length ? `Διάλεξε: ${missing.map((g) => g.name).join(", ")}` : `Προσθήκη · ${eur(prc(it) + extra)}`}</button>}
          </Sheet>
        );
      })()}

      {sheet && sheet.k === "reprint" && (
        <Sheet title="Επανεκτύπωση παραγγελίας" onClose={() => setSheet(null)}>
          <div className="pos-sub" style={{ marginBottom: 8 }}>Σε ποιο πόστο; (τυπώνονται όλα τα σταλμένα είδη του πόστου με την ένδειξη ΕΠΑΝΕΚΤΥΠΩΣΗ)</div>
          <ReprintChooser ticketId={id} onDone={() => setSheet(null)} say={say} onErr={onErr} />
        </Sheet>
      )}
      {sheet && sheet.k === "pay" && (() => {
        const open = sent.filter((l) => l.qty - l.paid_qty - l.comp_qty > 0);
        const selAmt = open.reduce((a, l) => a + (sheet.sel[l.id] || 0) * l.price_cents, 0);
        const partial = Object.values(sheet.sel).some((x) => x > 0) && selAmt < v.due;
        const amount = partial ? selAmt : v.due;
        const setSel = (l, n) => setSheet({ ...sheet, sel: { ...sheet.sel, [l.id]: Math.max(0, Math.min(l.qty - l.paid_qty - l.comp_qty, n)) } });
        async function doPay() {
          const body = partial
            ? { ticket_id: id, payment: sheet.payment, invoice: sheet.invoice || null, sel: open.filter((l) => sheet.sel[l.id] > 0).map((l) => ({ line_id: l.id, qty: sheet.sel[l.id] })) }
            : { ticket_id: id, payment: sheet.payment, invoice: sheet.invoice || null, all: true };
          const r = await payApi("pay", body);
          if (r.verified === false) say("⚠ Η απόδειξη βγήκε αλλά δεν επιβεβαιώθηκε το κλείσιμο δελτίων — ενημέρωσε τον διαχειριστή.", true);
          else say(`Απόδειξη ${eur(r.total)} ✓`);
          setSheet(null);
          if (r.closed) onBack(); else if (r.view) setV(r.view); else reload();
        }
        return (
          <Sheet title="Πληρωμή" onClose={() => setSheet(null)}>
            {drafts.length > 0 && (
              <div className="pay-warn">
                <b>⚠ {drafts.reduce((a, l) => a + l.qty, 0)} είδη δεν έχουν σταλεί</b>
                <span>{drafts.map((l) => `${l.qty}× ${l.name}`).join(", ")}</span>
                <div>Στείλ' τα (βγαίνει ΔΕΠΑ) ή αφαίρεσέ τα, και μετά πληρωμή.</div>
                <div className="dr-acts" style={{ marginTop: 8 }}>
                  <button className="dr-cx" onClick={() => setSheet({ k: "drafts" })}>✎ Έλεγχος</button>
                  <button className="rg-send dr-go" disabled={busy} onClick={() => run(async () => { await flush(); const rr = await api("send", { ticket_id: id }); if (rr.note_pending) issueNoteBg(id, onErr); say("Στάλθηκε ✓ — περίμενε το ΔΕΠΑ και ξαναπάτα Πληρωμή"); setSheet(null); await reload(); })}>➤ ΑΠΟΣΤΟΛΗ</button>
                </div>
              </div>
            )}
            <div className="pos-sub" style={{ marginBottom: 6 }}>Όλο τον λογαριασμό ή διάλεξε τι πληρώνει (π.χ. 1 από τις 4 Coca Cola):</div>
            {open.map((l) => {
              const left = l.qty - l.paid_qty - l.comp_qty;
              return (
                <div key={l.id} className="pos-dline">
                  <div className="dn">{l.name}{(l.extras || []).length > 0 && <div className="lext">+ {l.extras.map((e) => e.name).join(", ")}</div>}<div className="ip">{eur(l.price_cents)} · απομένουν {left}</div></div>
                  <div className="pos-step"><button onClick={() => setSel(l, (sheet.sel[l.id] || 0) - 1)}>−</button><b>{sheet.sel[l.id] || 0}</b><button className="ps-p" onClick={() => setSel(l, (sheet.sel[l.id] || 0) + 1)}>+</button></div>
                </div>
              );
            })}
            <div className="pay-modes">
              <button className={"pm-cash" + (sheet.payment === "cash" ? " on" : "")} onClick={() => setSheet({ ...sheet, payment: "cash" })}>💶 Μετρητά</button>
              <button className={"pm-card" + (sheet.payment === "card" ? " on" : "")} onClick={() => setSheet({ ...sheet, payment: "card" })}>💳 Κάρτα</button>
            </div>
            {sheet.payment === "card" && <TermPick />}
            {can(user, "invoice") && <InvoicePicker value={sheet.invoice} onChange={(inv) => setSheet((s) => s && { ...s, invoice: inv })} onErr={onErr} />}
            <button className={"pay-go" + (partial ? " part" : "")} disabled={busy || amount <= 0 || drafts.length > 0} onClick={() => run(doPay)}>
              {busy ? "Έκδοση…" : drafts.length ? "Στείλε πρώτα τα νέα είδη" : `${sheet.invoice ? "📄 Τιμολόγιο · " : "✓ "}${partial ? "Μερική πληρωμή" : "Εξόφληση"} · ${eur(amount)}`}
            </button>
          </Sheet>
        );
      })()}
    </div>
  );
}

// DeliveryMan: κατάσταση + αποστολή ως πρόχειρο (draft)
function DmLine({ t, onErr }) {
  const dm0 = (t.customer && t.customer.dm) || null;
  const [dm, setDm] = useState(dm0);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDm(dm0); }, [JSON.stringify(dm0)]);
  async function go() {
    setBusy(true);
    try { await api("deliveryman", { ticket_id: t.id }); setDm({ sent_at: new Date().toISOString(), draft: true }); }
    catch (e) { setDm({ error: e.message }); onErr && onErr(e); }
    setBusy(false);
  }
  const sent = dm && dm.sent_at;
  return (
    <div className="dm-line" onClick={(e) => e.stopPropagation()}>
      {sent ? <span className="dm-ok">✓ DeliveryMan · στα πρόχειρα {new Date(dm.sent_at).toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit" })}</span>
        : dm && dm.error ? <span className="dm-err">⚠ DeliveryMan: {dm.error}</span>
        : <span className="dm-no">DeliveryMan: δεν έχει σταλεί</span>}
      <button className="ob-mini" disabled={busy} onClick={go}>{busy ? "…" : sent ? "↻ Ξανά" : "🛵 Στείλε στο DeliveryMan"}</button>
    </div>
  );
}

// Επιλογή εκτυπωτή ΔΕΠΑ/αποδείξεων/λογαριασμού για αυτή τη συσκευή
function DevicePrinter() {
  const [posts, setPosts] = useState(null);
  const [v, setV] = useState(devPrinter());
  const [vd, setVd] = useState(devPrinterDepa());
  useEffect(() => { api("posts", null, "GET").then((j) => setPosts(j.list || [])).catch(() => setPosts([])); }, []);
  const opts = (posts || []).filter((p) => !p.summary).map((p) => <option key={p.id} value={p.id}>{p.name}</option>);
  const sel = { padding: 10, borderRadius: 10, fontSize: 15 };
  return (
    <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
      <label style={{ display: "grid", gap: 6 }}>
        <span style={{ fontWeight: 700 }}>🧾 Αποδείξεις & λογαριασμοί από αυτή τη συσκευή</span>
        <select style={sel} value={v} onChange={(e) => { setV(e.target.value); try { localStorage.setItem("pos_dev_printer", e.target.value); } catch {} }}>
          <option value="">Όπως ορίζεται ανά κανάλι (διαχειριστικό)</option>{opts}
        </select>
      </label>
      <label style={{ display: "grid", gap: 6 }}>
        <span style={{ fontWeight: 700 }}>📄 ΔΕΠΑ από αυτή τη συσκευή</span>
        <select style={sel} value={vd} onChange={(e) => { setVd(e.target.value); try { localStorage.setItem("pos_dev_printer_depa", e.target.value); } catch {} }}>
          <option value="">Ίδιος με τις αποδείξεις</option>{opts}
        </select>
      </label>
    </div>
  );
}

// Τιμολόγιο (1.1) αντί για απόδειξη: ΑΦΜ → στοιχεία από την ΑΑΔΕ (μέσω Wrapp) → επεξεργάσιμα
function InvoicePicker({ value, onChange, onErr }) {
  const [open, setOpen] = useState(!!value);
  const [vat, setVat] = useState((value && value.vat) || "");
  const [f, setF] = useState(value || null);
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState([]);
  useEffect(() => { if (open && !recent.length) api("inv-customers", null, "GET").then((j) => setRecent(j.list || [])).catch(() => {}); }, [open]);
  async function find(v) {
    const x = String(v || vat).replace(/\D/g, "");
    if (x.length !== 9) return onErr(new Error("Το ΑΦΜ θέλει 9 ψηφία."));
    setBusy(true);
    try { const r = await api("vat", { vat: x }); const nf = { vat: x, name: r.name || "", street: r.street || "", number: r.number || "", postal_code: r.postal_code || "", city: r.city || "", doy: r.doy || "", activity: r.activity || "" }; setF(nf); onChange(nf.name ? nf : null); }
    catch (e) { onErr(e); setF({ vat: x, name: "", street: "", number: "", postal_code: "", city: "", doy: "", activity: "" }); }
    setBusy(false);
  }
  const set = (k, val) => { const nf = { ...f, [k]: val }; setF(nf); onChange(nf.name && nf.vat ? nf : null); };
  const inp = { padding: "9px 10px", borderRadius: 9, border: "1px solid #cbd5e1", fontSize: 15, width: "100%", boxSizing: "border-box" };
  if (!open) return <button className="inv-open" onClick={() => setOpen(true)}>📄 Τιμολόγιο αντί για απόδειξη</button>;
  return (
    <div className="inv-box">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}><b style={{ flex: 1, color: "#92400e" }}>📄 Τιμολόγιο πώλησης</b><button className="inv-x" onClick={() => { setOpen(false); setF(null); onChange(null); }}>✕ Απόδειξη</button></div>
      <div style={{ display: "flex", gap: 6 }}>
        <input style={inp} inputMode="numeric" placeholder="ΑΦΜ πελάτη (9 ψηφία)" value={vat} onChange={(e) => setVat(e.target.value.replace(/\D/g, "").slice(0, 9))} onKeyDown={(e) => e.key === "Enter" && find()} />
        <button className="inv-find" disabled={busy || vat.length !== 9} onClick={() => find()}>{busy ? "…" : "🔍 Αναζήτηση"}</button>
      </div>
      {!f && recent.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{recent.slice(0, 6).map((c) => <button key={c.vat} className="pos-btn ghost" style={{ padding: "5px 9px", fontSize: 13 }} onClick={() => { setVat(c.vat); const nf = { vat: c.vat, name: c.name, street: c.street || "", number: c.number || "", postal_code: c.postal_code || "", city: c.city || "", doy: c.doy || "", activity: c.activity || "" }; setF(nf); onChange(nf); }}>{c.name}</button>)}</div>}
      {f && <>
        <input style={inp} placeholder="Επωνυμία *" value={f.name} onChange={(e) => set("name", e.target.value)} />
        <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 6 }}><input style={inp} placeholder="Οδός" value={f.street} onChange={(e) => set("street", e.target.value)} /><input style={inp} placeholder="Αριθμός" value={f.number} onChange={(e) => set("number", e.target.value)} /></div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 6 }}><input style={inp} placeholder="ΤΚ" value={f.postal_code} onChange={(e) => set("postal_code", e.target.value)} /><input style={inp} placeholder="Πόλη" value={f.city} onChange={(e) => set("city", e.target.value)} /></div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 6 }}><input style={inp} placeholder="ΔΟΥ" value={f.doy} onChange={(e) => set("doy", e.target.value)} /><input style={inp} placeholder="Δραστηριότητα" value={f.activity} onChange={(e) => set("activity", e.target.value)} /></div>
        {!f.name && <div style={{ color: "#b91c1c", fontSize: 13 }}>Συμπλήρωσε επωνυμία για να βγει τιμολόγιο.</div>}
      </>}
    </div>
  );
}

// Επανεκτύπωση απόδειξης (ΑΝΤΙΓΡΑΦΟ) — π.χ. αν χάθηκε στον εκτυπωτή
function ReceiptReprint({ onClose, say, onErr }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(null);
  useEffect(() => { api("receipts", null, "GET").then((j) => setList(j.list || [])).catch((e) => { onErr(e); setList([]); }); }, []);
  const PN = { cash: "Μετρητά", card: "Κάρτα", iris: "IRIS" };
  async function go(r) {
    setBusy(r.id);
    try { await api("print-receipt", { ticket_id: r.ticket_id, receipt_id: r.id, copy: true }); say("Τυπώνεται αντίγραφο απόδειξης 🧾"); onClose(); } catch (e) { onErr(e); }
    setBusy(null);
  }
  return (
    <div className="pos-kpw" onClick={onClose}>
      <div className="rg-modal pl" onClick={(e) => e.stopPropagation()}>
        <div className="mh">🧾 Επανεκτύπωση απόδειξης</div>
        <div className="pl-list">
          {list == null && <div className="pos-empty" style={{ padding: 20 }}>Φόρτωση…</div>}
          {list && !list.length && <div className="pos-empty" style={{ padding: 20 }}>Δεν υπάρχουν αποδείξεις τις τελευταίες 36 ώρες.</div>}
          {(list || []).map((r) => (
            <div key={r.id} className="pl-row">
              <div className="pl-info">
                <div><b>{r.table || "#" + r.ticket_id}</b> <span className="pos-sub">· {new Date(r.at).toLocaleString("el-GR", { timeZone: "Europe/Athens", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · {PN[r.payment] || r.payment}</span></div>
                <div className="pl-items">{r.num ? "Αρ. " + r.num + " · " : ""}{r.mark ? "ΜΑΡΚ " + r.mark : "χωρίς ΜΑΡΚ"}</div>
              </div>
              <b className="pl-tot">{eur(r.total)}</b>
              <div className="pl-acts"><button className="pos-btn" disabled={!!busy} onClick={() => go(r)}>{busy === r.id ? "…" : "🖨 Εκτύπωση"}</button></div>
            </div>
          ))}
        </div>
        <button className="pos-btn x-close" onClick={onClose}>✕ Κλείσιμο</button>
      </div>
    </div>
  );
}

// Επανεκτύπωση παραγγελίας: ο χρήστης διαλέγει πόστο (εκτυπωτή) ή όλα
function ReprintChooser({ ticketId, onDone, say, onErr, deliv }) {
  const [posts, setPosts] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api("posts", null, "GET").then((j) => setPosts(j.list || [])).catch((e) => { onErr(e); setPosts([]); }); }, []);
  async function go(pid, mode) {
    setBusy(true);
    try { const r = await api("reprint", { ticket_id: ticketId, printer_id: pid || null, mode: mode || null }); say(`Επανεκτύπωση ✓ (${r.n} είδη)`); onDone(); } catch (e) { onErr(e); }
    setBusy(false);
  }
  if (!posts) return <div className="pos-sub">Φόρτωση…</div>;
  return (
    <div className="rp-grid">
      <button className="pos-btn big" disabled={busy} onClick={() => go(null)}>{deliv ? "🖨 Συγκεντρωτικό + πόστα (όπως ορίζεται)" : "🖨 Όλα τα πόστα"}</button>
      <button className="pos-btn big" disabled={busy} onClick={() => go(null, "summary")}>🧾 Μόνο συγκεντρωτικό</button>
      {posts.map((p) => <button key={p.id} className="pos-btn big ghost" disabled={busy} onClick={() => go(p.id)}>{p.name}{p.summary ? " (συγκεντρωτικός)" : ""}</button>)}
    </div>
  );
}

// ================= ΤΑΜΕΙΟ: μοιρασμένη οθόνη (αριστερά κατάλογος, δεξιά παραγγελία) =================
const EMPTY_V = { ticket: null, lines: [], rounds: [], due: 0 };
// «Συχνά» (νέα διάταξη): μετρητής πατημάτων ανά είδος σε αυτή τη συσκευή, τελευταίες 14 ημέρες
const favBump = (id) => { try { const d = Math.floor(Date.now() / 864e5); const m = JSON.parse(localStorage.getItem("pos_fav_v1") || "{}"); const r = m[id] || {}; r[d] = (r[d] || 0) + 1; for (const k of Object.keys(r)) if (d - k > 14) delete r[k]; m[id] = r; localStorage.setItem("pos_fav_v1", JSON.stringify(m)); } catch {} };
const favTop = (items, n) => { try { const d = Math.floor(Date.now() / 864e5); const m = JSON.parse(localStorage.getItem("pos_fav_v1") || "{}"); const sc = (id) => Object.entries(m[id] || {}).reduce((a, [k, v]) => a + (d - k <= 14 ? v : 0), 0); return items.map((i) => [i, sc(i.id)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, n).map(([i]) => i); } catch { return []; } };
const PAY_OPTS = [["cash", "💶 Μετρητά"], ["card", "💳 Κάρτα"], ["iris", "📲 IRIS"]];

function Register({ user, ui, setUi, ext, setExt, onPhone, say, onErr, onOut }) {
  const [tab, setTab] = useState("take"); // deliv | take | tables
  const [cur, setCur] = useState(null);   // ανοιχτός λογαριασμός (null = νέα παραγγελία πάγκου)
  const curRef = useRef(null);
  const [v, setV] = useState(EMPTY_V);
  _curT = v && v.ticket ? v.ticket : { kind: "pack" };
  const [f, setF] = useState(null);
  const [area, setArea] = useState(null);
  const [fv, setFv] = useFloorView("map");
  const RS = useResSeat(f, (id) => { pick(id, "tables"); }, (e) => onErr(e));
  const [tt, setTt] = useState(null); // ενέργειες τραπεζιού: "move" | "cancel"
  const [menu, setMenu] = useState(false); // μενού ενεργειών τραπεζιού (ταμείο)
  const [le, setLe] = useState(null);       // επεξεργασία πρόχειρου είδους
  const [so, setSo] = useState(false);      // «Τελείωσαν»
  const [ce, setCe] = useState(false);      // ✏️ κατάλογος
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === "visible") catFetch().then((c) => setCatalog((o) => (o && catSig(o) === catSig(c) ? o : c))).catch(() => {}); }, 15000); return () => clearInterval(t); }, []);
  useEffect(() => { setMenu(false); }, [cur]);
  const [catalog, setCatalog] = useState(null);
  const [cat, setCat] = useState(null);
  const [q, setQ] = useState("");
  const [rsrch, setRsrch] = useState(false);
  const [openX, setOpenX] = useState(null);
  const [kp, setKp] = useState(null);
  const [sure, setSure] = useState(false);
  const [payFor, setPayFor] = useState(null);   // { service } → παράθυρο πληρωμής
  const [askPrint, setAskPrint] = useState(null); // { ticket_id, total, payment }
  const [thm, setThm] = useState(false); // παράθυρο επιλογής θέματος
  const [tools, setTools] = useState(false); // ☰ εργαλεία (νέα διάταξη)
  const L2 = !!ui.lay2;
  const [day, setDay] = useState(false); // ταμείο ημέρας (Χ / Ζ)
  const [rcp, setRcp] = useState(false); // επανεκτύπωση απόδειξης
  const [cxd, setCxd] = useState(null);  // ακύρωση διανομής (επιβεβαίωση)
  const [rp, setRp] = useState(false);   // επανεκτύπωση: επιλογή πόστου
  const [disp, setDisp] = useState(null);         // διανομή: { t } → παράθυρο «κοπή απόδειξης;»
  const [openCards, setOpenCards] = useState({});
  const [pendList, setPendList] = useState(false); // λίστα παραγγελιών σε αναμονή
  const [cardFail, setCardFail] = useState(null);  // { msg, cartId, retry(payment) } — κάρτα που δεν πέρασε
  const [hold, setHold] = useState(null);
  const [hist, setHist] = useState(null);   // παραγγελίες πακέτου ημέρας
  const [cx, setCx] = useState(null);
  const [payConf, setPayConf] = useState(null);
  const [pane, setPane] = useState("menu"); // κινητό/tablet όρθιο: menu | order
  // καρτέλες εργασίας take away (ανοιχτές παραγγελίες σε αυτό το ταμείο) — όχι «σε αναμονή»
  const [wtabs, setWtabsS] = useState([]);
  const wtRef = useRef([]);
  useEffect(() => { try { const a = JSON.parse(localStorage.getItem("pos_wtabs") || "[]"); wtRef.current = a; setWtabsS(a); } catch (e) {} }, []);
  const setWtabs = (fn) => { const n = typeof fn === "function" ? fn(wtRef.current) : fn; wtRef.current = n; setWtabsS(n); try { localStorage.setItem("pos_wtabs", JSON.stringify(n)); } catch (e) {} };
  const addTab = (id) => id && setWtabs((a) => (a.includes(id) ? a : [...a, id]));
  const dropTab = (id) => setWtabs((a) => a.filter((x) => x !== id)); // πληρωμή από αναμονή: επιβεβαίωση { t, payment }       // id προς ακύρωση (επιβεβαίωση)          // παράθυρο «σε αναμονή» με σχόλιο: { note }
  const [busy, setBusy] = useState(false);
  const pend = useRef(new Map()), pq = useRef(new Map()), dq = useRef(new Map()), flushT = useRef(null), flushing = useRef(null), creating = useRef(null);
  const [, tick] = useState(0);

  async function loadFloor() { try { const j = await api("floor", null, "GET"); setFeat(j.cfg && j.cfg.F); setCfg(j.cfg); setF(j); retryNotes(j, onErr); setArea((a) => a || (j.areas[0] && j.areas[0].id)); } catch (e) { onErr(e); } }
  useEffect(() => {
    loadFloor();
    { const c0 = catLoad(); if (c0) { setCatalog(c0); setCat((x) => x || (c0.cats[0] && c0.cats[0].id)); } catFetch().then((c) => { setCatalog(c); setCat((x) => (x && c.cats.some((k) => k.id === x) ? x : c.cats[0] && c.cats[0].id)); }).catch((e) => { if (!c0) onErr(e); }); }
  }, []);
  useLivePoll(() => { loadFloor(); reload(); tick((x) => x + 1); });
  useWake(() => { loadFloor(); reload(); });
  const lk = useCartLock(cur, payFor || payConf ? "pay" : "edit");
  // εξωτερικό άνοιγμα (π.χ. από τηλεφωνική φόρμα / κλήση)
  useEffect(() => { if (ext) { pick(ext.id, ext.tab || "deliv"); setExt(null); } }, [ext]);

  async function reload() {
    const id = curRef.current;
    if (!id || pend.current.size || pq.current.size || dq.current.size || flushing.current) return;
    try { const nv = await api("ticket", { id }, "GET"); if (curRef.current === id) { if (nv.ticket.status !== "open") { setCurId(null); } else setV(nv); } } catch (e) { if (e.gone) { dropTab(id); if (curRef.current === id) setCurId(null); } else onErr(e); }
  }
  function setCurId(id) { curRef.current = id; setCur(id); if (!id) setV(EMPTY_V); }
  async function pick(id, t) {
    await flush();
    const prev = curRef.current;
    if (prev && prev !== id && !v.lines.length) { api("void", { ticket_id: prev }).catch(() => {}); dropTab(prev); }
    if (t) setTab(t);
    setOpenX(null); setQ("");
    setCurId(id);
    if (id) { try { const nv = await api("ticket", { id }, "GET"); setV(nv); if (nv.ticket && nv.ticket.kind === "counter") addTab(id); } catch (e) { if (e.gone) { dropTab(id); setCurId(null); } onErr(e); } }
    loadFloor();
  }
  async function ensureId() {
    if (curRef.current) return curRef.current;
    if (!creating.current) creating.current = api("counter", { kind: "counter" }).then((j) => { curRef.current = j.ticket_id; setCur(j.ticket_id); addTab(j.ticket_id); return j.ticket_id; }).finally(() => { creating.current = null; });
    return creating.current;
  }
  async function flush() {
    clearTimeout(flushT.current); flushT.current = null;
    if (flushing.current) await flushing.current;
    if (!pend.current.size && !pq.current.size && !dq.current.size) return;
    const jobs = [...pend.current.values()].filter((j) => j.qty > 0); pend.current.clear();
    const qs = [...pq.current.entries()]; pq.current.clear();
    const dqs = [...dq.current.entries()]; dq.current.clear();
    flushing.current = (async () => {
      let last = null;
      try {
        const id = jobs.length || dqs.some(([, d]) => d.qty > 0 && d.job) ? await ensureId() : curRef.current;
        try { last = (await applyDq(dqs, id)) || last; } catch (e) { onErr(e); }
        for (const [lid, qty] of qs) { try { last = await api("draft", { ticket_id: id, line_id: lid, qty }); } catch (e) { onErr(e); } }
        for (const j of jobs) { try { last = await api("add", { ticket_id: id, item_id: j.item_id, extras: j.extras, qty: j.qty }); } catch (e) { onErr(e); } }
      } catch (e) { onErr(e); }
      if (!pend.current.size && !pq.current.size && !dq.current.size && last) setV(last);
    })();
    await flushing.current; flushing.current = null;
  }
  const later = () => { clearTimeout(flushT.current); flushT.current = setTimeout(flush, 400); };

  const groupsOf = (it) => (it.extras || []).map((gid) => catalog.groups.find((g) => g.id === gid)).filter(Boolean);
  function addNow(it, extras) {
    try { navigator.vibrate && navigator.vibrate(12); } catch (e) {}
    const chosen = [];
    for (const g of groupsOf(it)) for (const e of (extras || []).filter((x) => x.group === g.id)) { const o = g.options.find((x) => x.id === e.option); const md = e.mod && (FEAT.xmods || []).includes(e.mod) ? e.mod : null; if (o) chosen.push({ group: g.name, name: xName(md, o.name), price_cents: xPrice(md, o.price_cents, FEAT), ...(md ? { mod: md, base: o.name } : {}) }); }
    const sig = JSON.stringify(chosen.map((e) => e.name));
    const key = it.id + "|" + sig;
    const pj = pend.current.get(key) || { item_id: it.id, extras: extras || [], qty: 0 };
    pj.qty += 1; pend.current.set(key, pj);
    setV((c) => {
      const lines = c.lines.slice();
      const i = lines.findIndex((l) => l.status === "draft" && l.item_id === it.id && !l.notes && JSON.stringify((l.extras || []).map((e) => e.name)) === sig);
      if (i >= 0) lines[i] = { ...lines[i], qty: lines[i].qty + 1 };
      else lines.push({ id: "tmp-" + key, item_id: it.id, name: it.name, qty: 1, price_cents: prc(it) + chosen.reduce((a, e) => a + e.price_cents, 0), extras: chosen, notes: null, status: "draft", paid_qty: 0, comp_qty: 0 });
      return { ...c, lines };
    });
    later();
  }
  function setQty(l, qty) {
    qty = Math.max(0, Math.min(999, Math.round(Number(qty) || 0)));
    if (String(l.id).startsWith("tmp-")) { const k = String(l.id).slice(4); const j = pend.current.get(k); pend.current.delete(k); dq.current.set(k, { qty, job: j || (dq.current.get(k) || {}).job || null }); }
    else { pq.current.set(l.id, qty); if (!l.notes) pend.current.delete(l.item_id + "|" + JSON.stringify((l.extras || []).map((e) => e.name))); } // η απόλυτη ποσότητα περιέχει ήδη τα «σε αναμονή» πατήματα
    setV((c) => ({ ...c, lines: qty > 0 ? c.lines.map((x) => (x.id === l.id ? { ...x, qty } : x)) : c.lines.filter((x) => x.id !== l.id) }));
    later();
  }
  async function clearAll() {
    clearTimeout(flushT.current); pend.current.clear(); pq.current.clear(); dq.current.clear();
    if (flushing.current) await flushing.current;
    setV((c) => ({ ...c, lines: c.lines.filter((x) => x.status !== "draft") }));
    if (curRef.current) { try { setV(await api("clear", { ticket_id: curRef.current })); } catch (e) { onErr(e); } }
  }
  function tapItem(it) {
    if (it.soldout) { if (FEAT.soldout_enabled && can(user, "soldout")) { setOpenX({ id: it.id, pick: {} }); return; } say(`🚫 Το «${it.name}» έχει τελειώσει`, true); return; }
    if (openX) { const same = openX.id === it.id; setOpenX(null); if (same) return; }
    if (groupsOf(it).some((g) => g.required)) setOpenX({ id: it.id, pick: {} }); else addNow(it);
  }

  async function sendOnly() {
    setBusy(true);
    try { await flush(); const cid = curRef.current; const r = await api("send", { ticket_id: cid }); if (r.note_pending) issueNoteBg(cid, onErr); say("Στάλθηκε στην κουζίνα ✓"); setCurId(null); setPane("menu"); loadFloor(); }
    catch (e) { onErr(e); }
    setBusy(false);
  }
  async function checkout(payment, svcOverride) {
    const service = svcOverride !== undefined ? svcOverride : payFor && payFor.service;
    const rcOnly = !!(payFor && payFor.rcOnly);
    setBusy(true);
    try {
      await flush();
      const id = curRef.current;
      if (!id) throw new Error("Δεν υπάρχουν είδη.");
      setPayFor(null);
      const r = await payApi("checkout", { ticket_id: id, service, payment, invoice: (payFor && payFor.invoice) || null });
      setPane("menu");
      if (kind === "deliv") { if (!r.nothing) askOrPrint({ ticket_id: r.ticket_no, total: r.total, payment }, r); setCurId(null); loadFloor(); setBusy(false); return; }
      if (!r.nothing && rcOnly) { try { if (!r.printed) await api("print-receipt", { ticket_id: r.ticket_no }); say("Πληρώθηκε ✓ · τυπώνεται μόνο η απόδειξη 🧾"); } catch (e) { onErr(e); } }
      else if (!r.nothing) askOrPrint({ ticket_id: r.ticket_no, total: r.total, payment }, r);
      if (r.closed) { dropTab(id); setCurId(null); if (tab === "tables") setTab("tables"); } else if (r.view) setV(r.view); else reload();
      loadFloor();
    } catch (e) {
      if (e.cardFail) { const cid = curRef.current; setCardFail({ msg: e.message, cartId: cid, retry: (p) => checkoutRef.current(p, service) }); reload(); }
      else onErr(e);
    }
    setBusy(false);
  }
  // Μερική πληρωμή τραπεζιού: πρώτα στέλνονται όσα δεν έχουν σταλεί, μετά διαλέγεις τι πληρώνεται
  async function toPartial() {
    setBusy(true);
    try {
      await flush();
      const id = curRef.current;
      if (v.lines.some((l) => l.status === "draft")) { const r = await api("send", { ticket_id: id }); if (r.note_pending) issueNoteBg(id, onErr); }
      await reload();
      setPayFor((p) => p && { ...p, mode: "part", sel: {} });
    } catch (e) { onErr(e); }
    setBusy(false);
  }
  async function partialPay(payment) {
    const sel = Object.entries((payFor && payFor.sel) || {}).filter(([, q]) => q > 0).map(([line_id, qty]) => ({ line_id, qty }));
    if (!sel.length) return say("Διάλεξε τι πληρώνει.", true);
    setBusy(true);
    try {
      const id = curRef.current;
      setPayFor(null);
      const r = await payApi("pay", { ticket_id: id, payment, sel, invoice: (payFor && payFor.invoice) || null });
      if (r.verified === false) say("⚠ Η απόδειξη βγήκε αλλά δεν επιβεβαιώθηκε το κλείσιμο δελτίων — ενημέρωσε τον διαχειριστή.", true);
      if (!r.nothing) askOrPrint({ ticket_id: r.ticket_no, total: r.total, payment }, r);
      if (r.closed) { dropTab(id); setCurId(null); say("Το τραπέζι εξοφλήθηκε και έκλεισε ✓"); } else if (r.view) setV(r.view); else reload();
      loadFloor();
    } catch (e) {
      if (e.cardFail) { setCardFail({ msg: e.message, cartId: curRef.current, retry: (p) => partialPay(p) }); reload(); }
      else onErr(e);
    }
    setBusy(false);
  }
  const checkoutRef = useRef(null);
  checkoutRef.current = (p, svc) => checkout(p, svc);
  async function register() { // διανομή: καταχώρηση χωρίς απόδειξη → στην κουζίνα και στην οθόνη διανομών
    setBusy(true);
    try { await flush(); if (v.lines.some((l) => l.status === "draft")) await api("send", { ticket_id: curRef.current }); say("Καταχωρήθηκε ✓"); setCurId(null); setPane("menu"); loadFloor(); }
    catch (e) { onErr(e); }
    setBusy(false);
  }
  // μετά την πληρωμή: με αυτόματη εκτύπωση η απόδειξη έχει ήδη σταλεί στον εκτυπωτή — αλλιώς ρωτάμε
  function askOrPrint(a, r) {
    if ((f && f.cfg && f.cfg.autoprint !== false) || (r && r.printed)) { setTimeout(() => say("🧾 Τυπώνεται η απόδειξη"), 1200); return; }
    setAskPrint(a);
  }
  async function doDispatch(payment, rcOnly) {
    const t = disp && disp.t; if (!t) return;
    setBusy(true);
    try {
      if (curRef.current === t.id) await flush();
      setDisp(null);
      const r = await payApi("dispatch", { ticket_id: t.id, payment, noPrint: !!rcOnly, invoice: (disp && disp.invoice) || null });
      setDisp(null);
      if (r.receipt && rcOnly) { try { if (!r.printed) await api("print-receipt", { ticket_id: r.ticket_no }); say("Τυπώνεται μόνο η απόδειξη 🧾"); } catch (e) { onErr(e); } }
      else if (r.receipt) askOrPrint({ ticket_id: r.ticket_no, total: r.total, payment }, r);
      else say(t.customer && t.customer.type === "pickup" ? "Παραδόθηκε ✓" : "Στάλθηκε στον διανομέα 🛵");
      if (r.dm && r.dm.ok) setTimeout(() => say("DeliveryMan ✓ στα πρόχειρα"), 1800);
      if (r.dm && r.dm.error) onErr(new Error("DeliveryMan: " + r.dm.error));
      if (curRef.current === t.id) setCurId(null);
      loadFloor();
    } catch (e) { onErr(e); }
    setBusy(false);
  }
  async function doHold(print) {
    const note = (hold && hold.note) || "";
    setBusy(true);
    try {
      await flush();
      const id = curRef.current;
      if (id && (note || (tk && tk.note))) await api("note", { ticket_id: id, note });
      if (id && print === true) { try { await api("bill", { ticket_id: id, parked: true }); } catch (e) { onErr(e); } }
      setHold(null); setPane("menu");
      if (id) dropTab(id);
      pick(null);
      say("Σε αναμονή ⏸" + (note ? " · " + note : ""));
    } catch (e) { onErr(e); }
    setBusy(false);
  }
  async function openHist() { setHist({ loading: true, list: [] }); try { const j = await api("history", null, "GET"); setHist({ list: j.list }); } catch (e) { onErr(e); setHist(null); } }
  async function histAct(t, act) {
    setBusy(true);
    try {
      if (act === "reopen") { const rr = await api("reopen", { ticket_id: t.id }); setHist(null); await pick(rr.cart_id, "take"); }
      else if (act === "cancel") { const r = await api("cancel-order", { ticket_id: t.id, reason: "Ακύρωση παραγγελίας" }); setCx(null); say(r.credits && r.credits.length ? "Ακυρώθηκε με πιστωτικό ✓" : "Ακυρώθηκε"); await openHist(); }
      else if (act === "print") { await api("print-receipt", { ticket_id: t.id, copy: true }); say("Τυπώνεται αντίγραφο απόδειξης 🧾"); }
      loadFloor();
    } catch (e) { onErr(e); }
    setBusy(false);
  }
  async function payParked(t, payment, service, printYes) {
    setBusy(true);
    try {
      setPayConf(null);
      const r = await payApi("checkout", { ticket_id: t.id, service, payment });
      setPayConf(null); setPendList(false); dropTab(t.id);
      if (!r.nothing && printYes) { await api("print-receipt", { ticket_id: r.ticket_no }); say("Πληρώθηκε ✓ · τυπώνεται η απόδειξη 🧾"); }
      else if (!r.nothing) say("Πληρώθηκε ✓ " + eur(r.total));
      loadFloor();
    } catch (e) { onErr(e); }
    setBusy(false);
  }
  async function printIt(yes) {
    const a = askPrint; setAskPrint(null);
    if (yes && a) { try { await api("print-receipt", { ticket_id: a.ticket_id }); say("Τυπώνεται η απόδειξη 🧾"); } catch (e) { onErr(e); } }
  }

  if (!f || !catalog) return <div className="pos-center">Φόρτωση…</div>;
  const isDeliv = (t) => !t.table_id && t.customer;
  const opens = { deliv: f.open.filter(isDeliv), take: f.open.filter((t) => !t.table_id && !t.customer), tables: f.open.filter((t) => t.table_id) };
  const tk = v.ticket;
  const openTake = new Map(opens.take.map((t) => [t.id, t]));
  const tabsShown = wtabs.filter((id) => openTake.has(id) || id === cur);
  const parked = opens.take.filter((t) => t.id !== cur && !wtabs.includes(t.id) && (t.items || []).length);
  const kind = tk ? (tk.table_id ? "tables" : tk.customer ? "deliv" : "take") : "take";
  const drafts = v.lines.filter((l) => l.status === "draft");
  const sent = v.lines.filter((l) => l.status === "sent" && l.qty - l.paid_qty - l.comp_qty > 0);
  const draftSum = drafts.reduce((a, l) => a + l.qty * l.price_cents, 0);
  const total = (v.due || 0) + draftSum;
  const showTables = tab === "tables" && !(cur && kind === "tables");
  const s = q.trim().toLowerCase();
  const tblMode = kind === "tables" || (!cur && tab === "tables");
  const fitK = (i) => !i.only || (i.only === "table") === tblMode;   // μόνο τραπέζι / μόνο πακέτο
  const items = (s ? catalog.items.filter((i) => i.name.toLowerCase().includes(s) || i.id.toLowerCase() === s) : catalog.items.filter((i) => i.cat === cat)).filter(fitK);
  const openBy = new Map(opens.tables.map((t) => [t.table_id, t]));
  const ar = f.areas.find((a) => a.id === area) || f.areas[0];
  const st = (o) => (!o ? "free" : o.drafts ? "draft" : o.due > 0 ? "busy" : "paid");

  return (
    <div className={"rg pane-" + pane + (showTables ? " full" : "") + (L2 ? " lay2" : "")}>
      <PrintAlert p={f && f.print} />
      <HealthBar f={f} user={user} />
      {RS.ui}
      <div className="rg-left">
        <div className="rg-modes">
          {[["deliv", "🛵 DELIVERY"], ["take", "🛍 TAKE AWAY"], ["tables", "🍽 ΤΡΑΠΕΖΙΑ"]].map(([k, l]) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => { setTab(k); if (k === "take" && kind !== "take") pick(null); if (k === "deliv" && kind !== "deliv") pick(null); if (k === "tables" && kind !== "tables") pick(null); }}>
              {l}{opens[k].length ? <i>{opens[k].length}</i> : null}
            </button>
          ))}
          {L2 ? (<>
            <div className="rg-tsearch"><input placeholder="🔍 Αναζήτηση είδους / κωδικός" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setRsrch(false)} />{q && <button onClick={() => setQ("")} aria-label="Καθάρισμα">✕</button>}</div>
            <button className={"rg-out rg-tbtn" + (tools ? " on" : "")} onClick={() => setTools((x) => !x)} title="Εργαλεία" aria-label="Εργαλεία">☰</button>
            {tools && <div className="rg-menu-bg" style={{ zIndex: 40 }} onClick={() => setTools(false)} />}
            {tools && <div className="rg-tools" onClick={() => setTools(false)}>
          {FEAT.kds_enabled && FEAT.kds_button && can(user, "kds") && <button className="rg-kds tl-i" onClick={() => window.open("/kds", "papa_kds")} title="Οθόνη κουζίνας (KDS)">👨‍🍳 KDS</button>}
          {can(user, "x") && <button className="rg-out tl-i" onClick={() => setDay(true)} title="Ταμείο ημέρας · Χ / Ζ" aria-label="Ταμείο ημέρας">📊</button>}
          {can(user, "reprint_receipt") && <button className="rg-out tl-i" onClick={() => setRcp(true)} title="Επανεκτύπωση απόδειξης" aria-label="Επανεκτύπωση απόδειξης">🧾</button>}
          {FEAT.soldout_enabled && can(user, "soldout") && <button className="rg-out tl-i" onClick={() => setSo(true)} title="Τελείωσαν (86)" aria-label="Τελείωσαν">🚫</button>}
          {can(user, "catalog") && <button className="rg-out tl-i" onClick={() => setCe(true)} title="Κατάλογος: ονόματα, ενεργό/ανενεργό" aria-label="Κατάλογος">✏️</button>}
          <button className="rg-out tl-i" onClick={() => setThm(true)} title="Θέμα εμφάνισης" aria-label="Θέμα εμφάνισης">🎨</button>
          <button className="rg-out tl-i" onClick={onOut} title={user.name}>⏻</button>
              <div className="tl-who">{user.name}</div>
            </div>}
          </>) : (<>
          {FEAT.kds_enabled && FEAT.kds_button && can(user, "kds") && <button className="rg-kds" onClick={() => window.open("/kds", "papa_kds")} title="Οθόνη κουζίνας (KDS)">👨‍🍳 KDS</button>}
          {can(user, "x") && <button className="rg-out" onClick={() => setDay(true)} title="Ταμείο ημέρας · Χ / Ζ" aria-label="Ταμείο ημέρας">📊</button>}
          {can(user, "reprint_receipt") && <button className="rg-out" onClick={() => setRcp(true)} title="Επανεκτύπωση απόδειξης" aria-label="Επανεκτύπωση απόδειξης">🧾</button>}
          {FEAT.soldout_enabled && can(user, "soldout") && <button className="rg-out" onClick={() => setSo(true)} title="Τελείωσαν (86)" aria-label="Τελείωσαν">🚫</button>}
          {can(user, "catalog") && <button className="rg-out" onClick={() => setCe(true)} title="Κατάλογος: ονόματα, ενεργό/ανενεργό" aria-label="Κατάλογος">✏️</button>}
          <button className="rg-out" onClick={() => setThm(true)} title="Θέμα εμφάνισης" aria-label="Θέμα εμφάνισης">🎨</button>
          <button className="rg-out" onClick={onOut} title={user.name}>⏻</button>
          </>)}
        </div>

        <div className="rg-strip">
          {tab === "deliv" && <>
            <button className="add" onClick={() => onPhone()}>＋ Νέα τηλεφωνική / διανομή</button>
            {cur && <button className="on" onClick={() => pick(null)}>‹ Όλα τα delivery ({opens.deliv.length})</button>}
          </>}
          {tab === "take" && <>
            {tabsShown.map((id) => { const t = openTake.get(id); return (
              <button key={id} className={"wtab" + (cur === id ? " on" : "")} onClick={() => cur !== id && pick(id, "take")}>
                {(t && t.table_name) || (tk && tk.id === id && tk.table_name) || (t && (t.day_no || t.ticket_no) ? "#" + (t.day_no || t.ticket_no) : "Νέα παραγγελία")}{t && t.note ? " · " + t.note : ""}{t ? " · " + eur(t.total + (t.dsum || 0)) : cur === id && total ? " · " + eur(total) : ""}
              </button>
            ); })}
            {!cur && <button className="wtab on">Νέα παραγγελία</button>}
            <button className="add" onClick={() => pick(null)}>＋ Νέα</button>
            {FEAT.platforms_enabled && (FEAT.platforms || []).some((p) => p.on) && <PlatformBtn onCreated={(id) => pick(id, "take")} onErr={onErr} />}
            <button className={"pend hold" + (parked.length ? " has" : "")} onClick={() => setPendList(true)}>⏸ Σε αναμονή{parked.length ? <i>{parked.length}</i> : null}</button>
            <button className="pend" onClick={openHist}>✅ Ολοκληρωμένες</button>

          </>}
          {tab === "tables" && (showTables
            ? <>{f.areas.map((a) => <button key={a.id} className={ar && ar.id === a.id ? "on" : ""} onClick={() => setArea(a.id)}>{a.name}</button>)}
                {FEAT.res_enabled && (f.res || []).length > 0 && <button className="rs-btn" style={{ marginLeft: "auto" }} onClick={RS.openList}>📅 Κρατήσεις {RS.pendingN}/{f.res.length}</button>}
                <span className="fv-seg" style={{ marginLeft: (f.res || []).length ? 0 : "auto" }}>
                  {[["grid", "▦ Λίστα"], ["map", "🗺 Χάρτης"], ["3d", "🧊 3D"]].map(([k, l]) => <button key={k} className={fv === k ? "on" : ""} onClick={() => setFv(k)}>{l}</button>)}
                </span></>
            : <button className="on" onClick={() => pick(null)}>‹ Τραπέζια · {tk && tk.table_name}</button>)}
        </div>

        {showTables && ar && fv === "3d" ? (
          <Floor3D pos area={ar} tables={f.tables.filter((t) => t.area_id === ar.id)} status={(t) => tcSt(openBy.get(t.id), t.id)} onPick={(t) => RS.tryOpen(t, async (t) => { try { const j = await api("open", { table_id: t.id }); if (!(await askCovers(j, t.name))) return; pick(j.ticket_id, "tables"); } catch (e) { onErr(e); } })} />
        ) : showTables && ar && fv === "map" ? (
          <FloorMap area={ar} tables={f.tables.filter((t) => t.area_id === ar.id)} openBy={openBy} resBy={RS.resBy} onPick={(t) => RS.tryOpen(t, async (t) => { try { const j = await api("open", { table_id: t.id }); if (!(await askCovers(j, t.name))) return; pick(j.ticket_id, "tables"); } catch (e) { onErr(e); } })} />
        ) : showTables ? (
          <div className="cf-grid">
            {f.tables.filter((t) => !ar || t.area_id === ar.id).map((t) => {
              const o = openBy.get(t.id);
              return (
                <button key={t.id} className={"cf-t " + (tcOn() ? "tc tc-" + tcSt(o, t.id) : st(o)) + (!o && RS.resBy.get(t.id) ? " rsv" : "")} onClick={() => RS.tryOpen(t, async (t) => { try { const j = await api("open", { table_id: t.id }); if (!(await askCovers(j, t.name))) return; pick(j.ticket_id, "tables"); } catch (e) { onErr(e); } })}>
                  <span className="n">{t.name}</span>{o && o.lock && <span className="tlock">🔒 {o.lock.name}{o.lock.mode === "pay" ? " · πληρώνει" : ""}</span>}
                  {o && tcOn() && tcSt(o, t.id) === "depa" && <span className="tdepa">⚠ ΔΕΠΑ σε εκκρεμότητα</span>}<span className="v">{o ? (o.drafts ? `${o.drafts} πρόχειρα` : o.due > 0 ? eur(o.due) : "εξοφλήθηκε") : t.seats + " θέσεις"}</span>
                  {!o && RS.resBy.get(t.id) && <span className="m rs-badge">📅 {RS.resBy.get(t.id).time} · {RS.resBy.get(t.id).name} ({RS.resBy.get(t.id).party})</span>}
                  {o && <span className="m">{mins(o.opened_at)}′{o.waiter ? " · " + o.waiter : ""}</span>}
                </button>
              );
            })}
          </div>
        ) : tab === "deliv" && !cur ? (
          <div className="dv2">
            {(() => {
              const L = opens.deliv;
              const del = L.filter((t) => (t.customer || {}).type !== "pickup").length;
              const unpaid = L.filter((t) => !(t.total > 0 && t.due === 0 && !t.dsum && t.paid > 0)).length;
              const sum = L.reduce((a, t) => a + t.total + (t.dsum || 0), 0);
              return (
                <div className="ob-kpis">
                  <div className="ob-kpi pk"><span className="ob-ki">🧾</span><div><small>Ανοιχτές</small><b>{L.length}</b></div></div>
                  <div className="ob-kpi vi"><span className="ob-ki">🛵</span><div><small>Delivery / Παραλαβή</small><b>{del} / {L.length - del}</b></div></div>
                  <div className="ob-kpi am"><span className="ob-ki">💶</span><div><small>Απλήρωτες</small><b>{unpaid}</b></div></div>
                  <div className="ob-kpi or"><span className="ob-ki">€</span><div><small>Σύνολο ανοιχτών</small><b>{eur(sum)}</b></div></div>
                </div>
              );
            })()}
            {!opens.deliv.length && <div className="ob-empty" style={{ padding: 40 }}>Καμία ανοιχτή παραγγελία. Πάτα «＋ Νέα τηλεφωνική / διανομή».</div>}
            <div className="ob-grid">
            {opens.deliv.slice().sort((a, b) => (a.stage === "out") - (b.stage === "out") || new Date(a.opened_at) - new Date(b.opened_at)).map((t) => {
              const c = t.customer || {};
              const pickup = c.type === "pickup";
              const paid = t.total > 0 && t.due === 0 && !t.dsum && t.paid > 0;
              const many = (t.items || []).length > 4;
              const exp = !!openCards[t.id];
              const age = mins(t.opened_at);
              const stage = t.drafts > 0 ? ["new", "ΝΕΑ · " + t.drafts + " μη σταλμένα"] : t.stage === "out" ? ["out", (pickup ? "ΠΑΡΑΔΟΘΗΚΕ" : "ΣΤΟΝ ΔΙΑΝΟΜΕΑ") + (t.dispatched_at ? " · " + mins(t.dispatched_at) + "′" : "")] : ["accepted", "ΣΤΗΝ ΚΟΥΖΙΝΑ"];
              return (
                <div key={t.id} className={"ob-card " + (pickup ? "m-pick" : "m-del") + (t.drafts > 0 ? " new" : "") + (age >= 30 && t.stage !== "out" ? " late" : "")}>
                  <div className={"ob-method " + (pickup ? "pick" : "del")}>{pickup ? "🛍 ΠΑΡΑΛΑΒΗ από κατάστημα" : "🛵 DELIVERY · Διανομή"}</div>
                  <div className="ob-card-h" onClick={() => pick(t.id)} style={{ cursor: "pointer" }}>
                    <b className="ob-code">{t.ticket_no ? "#" + (t.day_no || t.ticket_no) : t.table_name}</b>
                    <span className="ob-time">{new Date(t.opened_at).toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit" })}</span>
                    <span className={"ob-badge " + stage[0]}>{stage[1]}</span>
                    <span className="ob-ago">{age}′</span>
                  </div>
                  {c.name && <div className="ob-name">{c.name}</div>}
                  <div className="ob-meta">
                    {c.phone && <div>📞 <a href={"tel:" + c.phone}>{c.phone}</a></div>}
                    {!pickup && (c.address || c.floor) && <div>📍 {[c.address, c.area, c.floor && "Όρ. " + c.floor].filter(Boolean).join(" · ")}</div>}
                    <div>{paid ? "✅ Πληρωμένη" : <span className="ob-warn">💶 Απλήρωτη</span>}</div>
                  </div>
                  {c.notes && <div className="ob-notes">📝 {c.notes}</div>}
                  {!pickup && <DmLine t={t} onErr={onErr} />}
                  <div className={"ob-items" + (many && !exp ? " clip" : "")} onClick={() => many && setOpenCards((o) => ({ ...o, [t.id]: !o[t.id] }))}>
                    {(t.items || []).map((it, i) => (
                      <div key={i} className={it.draft ? "draft" : ""}><b>{it.qty}×</b> {it.name}{it.extras && it.extras.length ? <i> + {it.extras.join(", ")}</i> : null}{it.notes ? <i> » {it.notes}</i> : null}</div>
                    ))}
                    {!(t.items || []).length && <i>Χωρίς είδη ακόμα</i>}
                  </div>
                  {many && <button className="ob-mini" style={{ alignSelf: "flex-start" }} onClick={() => setOpenCards((o) => ({ ...o, [t.id]: !o[t.id] }))}>{exp ? "▲ Σύμπτυξη" : `▼ Όλα τα είδη (${t.items.length})`}</button>}
                  <div className="ob-total"><b>{eur(t.total + (t.dsum || 0))}</b><span /></div>
                  <div className="ob-acts">
                    {t.stage !== "out"
                      ? <button className="ob-b green" disabled={busy || !(t.items || []).length} onClick={() => setDisp({ t: { ...t, due: t.due + (t.dsum || 0) } })}>{pickup ? "🛍 Παράδοση" : "🛵 Σε διανομέα"}</button>
                      : t.due > 0 ? <button className="ob-b teal" disabled={busy} onClick={() => setDisp({ t, settle: true })}>💶 Εξόφληση</button> : null}
                    <button className="ob-b slate" onClick={() => pick(t.id)}>✎ Άνοιγμα παραγγελίας</button>
                    {(t.items || []).length > 0 && <button className="ob-b slate" onClick={() => setRp(t.id)}>🖨 Επανεκτύπωση</button>}
                    <button className={"ob-b " + (cxd === t.id ? "red" : "slate")} disabled={busy} onClick={async () => {
                      if (cxd !== t.id) { setCxd(t.id); setTimeout(() => setCxd((x) => (x === t.id ? null : x)), 3500); return; }
                      setCxd(null); setBusy(true);
                      try {
                        if (t.ticket_no) { const r = await api("cancel-order", { ticket_id: t.ticket_no, reason: "Ακύρωση παραγγελίας" }); say(r.credits && r.credits.length ? `Ακυρώθηκε · πιστωτικό ✓ (${r.credits.length})` : "Ακυρώθηκε"); }
                        else { await api("void", { ticket_id: t.id }); say("Ακυρώθηκε"); }
                        if (curRef.current === t.id) setCurId(null);
                        loadFloor();
                      } catch (e) { onErr(e); }
                      setBusy(false);
                    }}>{cxd === t.id ? (t.paid > 0 ? "Πάτα ξανά — ακύρωση + πιστωτικό" : "Πάτα ξανά για ακύρωση") : (t.paid > 0 ? "✕ Ακύρωση + πιστωτικό" : "✕ Ακύρωση")}</button>
                  </div>
                </div>
              );
            })}
            </div>
          </div>
        ) : (
          <div className={L2 ? "rg-body2" : "rg-body1"}>
            <div className={"rg-cats " + (L2 ? "hrow" : "two2")} style={{ "--cols": Math.max(1, Math.ceil(catalog.cats.length / 2)) }}>
              {catalog.cats.map((c) => <button key={c.id} data-ic={catIcon(c.name)} style={catSt(catalog, c.id)} className={!s && cat === c.id ? "on" : ""} onClick={() => { setCat(c.id); setQ(""); setOpenX(null); }}>{nameFor(ui, c.name)}</button>)}
              {!L2 && <button className={"rg-sbtn" + (rsrch || q ? " on" : "")} title="Αναζήτηση" onClick={() => { if (rsrch || q) { setQ(""); setRsrch(false); } else setRsrch(true); }}>{rsrch || q ? "✕" : "🔍"}</button>}
            </div>
            <div className="rg-main">
            {!L2 && (rsrch || q) && <div className="rg-srow"><input autoFocus className="rg-search" placeholder="🔍 Αναζήτηση / κωδικός" value={q} onChange={(e) => setQ(e.target.value)} /></div>}
            {L2 && !s && (() => { const fv2 = favTop(catalog.items.filter((i) => !i.soldout).filter(fitK), 8); return fv2.length ? <div className="rg-fav"><span>★ Συχνά</span>{fv2.map((it) => <button key={it.id} style={tileStyle(catalog, it)} onClick={() => tapItem(it)}>{nameFor(ui, it.name)}<b>{eur(prc(it))}</b></button>)}</div> : null; })()}
            <div className={"pos-items tiles sz-m catc cols" + (ui.cols || 7)}>
              {items.map((it) => {
                const inDraft = drafts.filter((l) => l.item_id === it.id).reduce((a, l) => a + l.qty, 0);
                const gs = groupsOf(it);
                const isOpen = openX && openX.id === it.id;
                const tile = (
                  <div key={it.id} className={"pos-tile" + (isOpen ? " open" : "") + (gs.length ? " hasx" : "") + (it.color ? " pc" : "") + (it.soldout ? " sold" : "")} data-c={catName(catalog, it.cat)} style={tileStyle(catalog, it)}>
                    <button className="tmain" onClick={() => tapItem(it)}>
                      <span className="in">{nameFor(ui, it.name)}</span>
                      <span className="tpr"><span className="tl">Τιμή:</span><span className="ip">{eur(prc(it))}</span></span>
                      
                      {inDraft > 0 && <span className="badge">{inDraft}</span>}
                    </button>
                    {(gs.length > 0 || (FEAT.soldout_enabled && can(user, "soldout"))) && <button className={"tplus" + (isOpen ? " op" : "")} onClick={() => setOpenX((o) => (o && o.id === it.id ? null : { id: it.id, pick: {} }))} aria-label="Έξτρα">{isOpen ? "−" : "＋"}</button>}
                  </div>
                );
                if (!isOpen) return tile;
                const sel = openX.pick;
                const toggle = (g, o) => {
                  const next = xToggle(g, sel[g.id], o);
                  setOpenX({ ...openX, pick: { ...sel, [g.id]: next } });
                };
                const missing = gs.filter((g) => g.required && !(sel[g.id] || []).length);
                const extra = gs.reduce((a, g) => a + (sel[g.id] || []).reduce((b, v) => b + xCents(g, v), 0), 0);
                return [tile, xWrap(it.id, () => setOpenX(null), (
                  <div key={it.id + "-x"} className={"pos-xbox xs-" + (FEAT.extras_style || "chips")}>
                    <div className="xh"><b>{it.name}</b> · {it.soldout ? <span className="so-lbl">ΤΕΛΕΙΩΣΕ</span> : "έξτρα"}</div>
                    {gs.length > 0 && <ModBar />}
                    {gs.map((g, gi) => (
                      <div key={g.id} className="xg xcol" style={{ "--gh": XG_HUES[gi % XG_HUES.length] }}>
                        <XgHead g={g} />
                        <div className="pos-chips"><XChips g={g} cur={sel[g.id]} pick={(o) => toggle(g, o)} /></div>
                      </div>
                    ))}
                    <div className="xa">
                      <button className="pos-btn x-close" onClick={() => setOpenX(null)}>✕ Κλείσιμο</button>
                      <SoldToggle it={it} user={user} say={say} onErr={onErr} onChanged={async () => { setCatalog(await catFetch()); setOpenX(null); }} />
                      {!it.soldout && <button className="pos-btn" disabled={missing.length > 0} onClick={() => { const extras = xOut(sel); addNow(it, extras); setOpenX(null); }}>
                        {missing.length ? `Διάλεξε: ${missing.map((g) => g.name).join(", ")}` : `Προσθήκη · ${eur(prc(it) + extra)}`}
                      </button>}
                    </div>
                  </div>
                ))];
              })}
              {!items.length && <div className="pos-empty">Τίποτα εδώ.</div>}
            </div>
            </div>
          </div>
        )}
        {L2 && (() => {
          const depa = opens.tables.filter((o) => tcOn() && tcSt(o, o.table_id) === "depa").length;
          return (
            <div className="rg-status">
              {depa > 0 && <button className="st-depa" onClick={() => { setTab("tables"); pick(null); }}>⚠ ΔΕΠΑ σε εκκρεμότητα · {depa}</button>}
              {parked.length > 0 && <button className="st-park" onClick={() => { setTab("take"); setPendList(true); }}>⏸ Σε αναμονή · {parked.length}</button>}
              <button onClick={() => { setTab("tables"); pick(null); }}>🍽 Ανοιχτά τραπέζια · {opens.tables.length}</button>
              <button onClick={() => { setTab("deliv"); pick(null); }}>🛵 Delivery · {opens.deliv.length}</button>
              <span className="st-sp" />
              <span className="st-who">{user.name}</span>
            </div>
          );
        })()}
      </div>

      {!(showTables || (tab === "deliv" && !cur)) && (
        <button className="rg-mbar" onClick={() => setPane("order")}>
          <span>🧾 Παραγγελία{tk ? " · " + tk.table_name : ""}</span>
          <b>{drafts.reduce((a, l) => a + l.qty, 0) + sent.reduce((a, l) => a + l.qty - l.paid_qty - l.comp_qty, 0)} τμχ · {eur(total)} ›</b>
        </button>
      )}
      <div className="rg-right">
        <LockBar lk={lk} />
        <button className="rg-back" onClick={() => setPane("menu")}>‹ Κατάλογος</button>
        <div className="rg-oh">
          <b>{tk ? tk.table_name : tab === "deliv" ? "Διάλεξε παραγγελία" : tab === "tables" ? "Διάλεξε τραπέζι" : "Νέα παραγγελία"}</b>
          {cur && kind === "tables" && <DepaChips v={v} />}
          {cur && <StuckBar v={v} setV={setV} onErr={onErr} />}
          {tk && !tk.table_id && <button className="rg-edit" onClick={() => onPhone({ ...(tk.customer || {}), type: (tk.customer && tk.customer.type) || "delivery", ticket_id: tk.id })}>✎ {tk.customer ? "Στοιχεία πελάτη" : "Προσθήκη πελάτη"}</button>}
          {tk && tk.customer && <div className="pos-sub">{tk.customer.phone ? <a href={"tel:" + tk.customer.phone}>{tk.customer.phone}</a> : null}{tk.customer.address ? " · " + tk.customer.address : ""}{tk.customer.floor ? " · " + tk.customer.floor : ""}{tk.customer.notes ? " · " + tk.customer.notes : ""}</div>}
        </div>
        <div className="rg-lines">
          {sent.map((l) => (
            <div key={l.id} className="rg-l sent">
              <div className="nm">{l.name}{(l.extras || []).length > 0 && <div className="lext">+ {l.extras.map((e) => e.name).join(", ")}</div>}<div className="pos-sub">{l.held ? <span className="held-tag">⏸ αναμονή</span> : "σταλμένο"}</div></div>
              <div className="q">{l.qty - l.paid_qty - l.comp_qty}</div>
              <div className="pr">{eur((l.qty - l.paid_qty - l.comp_qty) * l.price_cents)}</div>
            </div>
          ))}
          {drafts.map((l) => (
            <div key={l.id} className="rg-l">
              <div className={"nm" + (FEAT.line_edit ? " le-nm" : "")} onClick={() => FEAT.line_edit && setLe(l)} title="Έξτρα / τιμή">{l.hold && <span className="held-tag">⏸ αργότερα</span>}{l.name}{(l.extras || []).length > 0 && <div className="lext">+ {l.extras.map((e) => e.name).join(", ")}</div>}<div className="pos-sub">{eur(l.price_cents)}{l.orig_cents != null && <s style={{ marginLeft: 6, opacity: .6 }}>{eur(l.orig_cents)}</s>} <span className="le-tag">✎ αλλαγή</span></div></div>
              <div className="pos-step">
                <button onClick={() => setQty(l, l.qty - 1)}>−</button>
                <button className="qn" onClick={() => setKp({ line: l, val: "" })}>{l.qty}</button>
                <button className="ps-p" onClick={() => setQty(l, l.qty + 1)}>+</button>
              </div>
              <div className="pr">{eur(l.qty * l.price_cents)}</div>
              <button className="rg-del" onClick={() => setQty(l, 0)} aria-label="Διαγραφή">🗑</button>
            </div>
          ))}
          {!sent.length && !drafts.length && <div className="pos-empty" style={{ padding: 30 }}>Πάτα είδη αριστερά για να μπουν στην παραγγελία.</div>}
        </div>
        <div className="rg-foot">
          {drafts.length > 0 && <button className={"rg-clear" + (sure ? " sure" : "")} onClick={() => { if (!sure) { setSure(true); setTimeout(() => setSure(false), 3000); } else { setSure(false); clearAll(); } }}>{sure ? "Πάτα ξανά για αφαίρεση όλων" : "🗑 Αφαίρεση όλων"}</button>}
          <div className="rg-total"><span>Σύνολο</span><b>{eur(total)}</b></div>
          {cur && (sent.length > 0 || drafts.length > 0) && kind !== "tables" && (
            <div className="rg-mini">
              <button disabled={busy} onClick={async () => { try { await flush(); } catch {} setRp(true); }}>🖨 Επανεκτύπωση</button>
              <button disabled={busy || !(v.due > 0)} onClick={async () => { setBusy(true); try { await flush(); const r = await api("bill", { ticket_id: curRef.current }); say(`Λογαριασμός ${eur(r.total)} → εκτύπωση ✓`); } catch (e) { onErr(e); } setBusy(false); }}>🧾 Λογαριασμός</button>
            </div>
          )}
          {kind === "tables" && cur ? (() => {
            const nfp = sent.some((l) => l.nf);
            const block = !sent.length ? "Πρώτα αποστολή (ΔΕΠΑ)" : drafts.length ? "Στείλε πρώτα τα νέα" : nfp ? "Εκδίδεται ΔΕΠΑ…" : null;
            const go = (fn) => async () => { setMenu(false); await fn(); };
            return (
              <div className="rg-tact">
                {menu && <div className="rg-menu-bg" onClick={() => setMenu(false)} />}
                {menu && (
                  <div className="rg-menu">
                    <button className="m-pay" disabled={busy || !total || !!block} onClick={go(async () => setPayFor({ service: null, label: "Κλείσιμο " + (tk ? tk.table_name : ""), table: true, mode: "all", sel: {} }))}>💳 Πληρωμή / Κλείσιμο{block ? <small>{block}</small> : <small>{eur(v.due || total)}</small>}</button>
                    <button className="m-bill" disabled={busy || !(v.due > 0)} onClick={go(async () => { setBusy(true); try { await flush(); const rr = await api("bill", { ticket_id: curRef.current }); say(`Λογαριασμός ${eur(rr.total)} → εκτύπωση ✓`); } catch (e) { onErr(e); } setBusy(false); })}>🧾 Λογαριασμός<small>εκτύπωση για τον πελάτη</small></button>
                    <button className="m-rep" disabled={busy || (!sent.length && !(tk && tk.kind !== "table" && drafts.length))} onClick={go(async () => { try { await flush(); } catch {} setRp(true); })}>🖨 Επανεκτύπωση<small>κουζίνα / ΔΕΠΑ</small></button>
                    {can(user, "tables") && <button className="m-move" disabled={busy || (!sent.length && !drafts.length)} onClick={go(async () => { await flush(); setTt("move"); })}>⇄ Μεταφορά / Ένωση<small>σε άλλο τραπέζι</small></button>}
                    {(can(user, "cancel_sent") || can(user, "void_order")) && <button className="m-cx" disabled={busy || !sent.length} onClick={go(async () => { await flush(); setTt("cancel"); })}>✕ Ακυρώσεις<small>είδος / ΔΕΠΑ / τραπέζι</small></button>}
                  </div>
                )}
                {sent.some((l) => l.held) && (
                  <button className="fire-bar" disabled={busy} onClick={async () => { setBusy(true); try { setV(await api("fire", { ticket_id: curRef.current })); say("🔥 Στάλθηκαν στην κουζίνα"); } catch (e) { onErr(e); } setBusy(false); }}>
                    🔥 FIRE · {sent.filter((l) => l.held).reduce((a, l) => a + l.qty, 0)} σε αναμονή <small>{sent.filter((l) => l.held).map((l) => l.name).join(", ")}</small>
                  </button>
                )}
                <div className="rg-tbar">
                  <button className="rg-send" disabled={busy || !drafts.length} onClick={sendOnly}>➤ ΑΠΟΣΤΟΛΗ{drafts.length ? <i>{drafts.reduce((a, l) => a + l.qty, 0)}</i> : null}</button>
                  {L2 && <button className="rg-tpay" disabled={busy || !total || !!block} title={block || ""} onClick={() => setPayFor({ service: null, label: "Κλείσιμο " + (tk ? tk.table_name : ""), table: true, mode: "all", sel: {} })}>💳<span>Πληρωμή</span></button>}
                  <button className={"rg-more" + (menu ? " on" : "")} onClick={() => setMenu((m) => !m)}>{menu ? "✕" : "☰"}<span>{menu ? "Κλείσιμο" : "Ενέργειες"}</span></button>
                </div>
              </div>
            );
          })() : kind === "deliv" && cur ? (
            <>
              <button className="pos-btn big rg-reg" disabled={busy || (!drafts.length && !sent.length)} onClick={register}>✓ ΚΑΤΑΧΩΡΗΣΗ {drafts.length ? "(χωρίς απόδειξη)" : ""}</button>
              <div className="rg-acts" style={{ marginTop: 8 }}>
                <button className="pos-btn big pay" disabled={busy || !total} onClick={() => setPayFor({ service: null, label: "Προπληρωμή · " + (tk ? tk.table_name : ""), only: ["card", "iris"] })}>💳 Κάρτα / IRIS τώρα</button>
                <button className="pos-btn big dv-go" disabled={busy || (!drafts.length && !sent.length)} onClick={() => setDisp({ t: { id: cur, customer: tk && tk.customer, due: total } })}>{tk && tk.customer && tk.customer.type === "pickup" ? "🛍 Παράδοση" : "🛵 Σε διανομέα"}</button>
              </div>
            </>
          ) : (
            L2 ? (<>
            <div className="rg-q2">
              <button className="q-cash" disabled={busy || !total} onClick={() => checkout("cash", "pack")}>💶 Μετρητά<small>πακέτο · {eur(total)}</small></button>
              <button className="q-card" disabled={busy || !total} onClick={() => checkout("card", "pack")}>💳 Κάρτα<small>πακέτο · {eur(total)}</small></button>
            </div>
            <div className="rg-q3">
              <button className="q-hold" disabled={busy || !v.lines.length} onClick={() => setHold({ note: (tk && tk.note) || "" })}>⏸ Αναμονή</button>
              <button className="q-inv" disabled={busy || !total} onClick={() => setPayFor({ service: "pack", label: "ΠΑΚΕΤΟ · τυπώνεται παραγγελία" })}>⋯ IRIS / Τιμολόγιο</button>
              {f && f.cfg && f.cfg.hand && <button className="q-hand" disabled={busy || !total} onClick={() => setPayFor({ service: "hand", label: "ΣΤΟ ΧΕΡΙ · χωρίς χαρτί" })}>🤲 Στο χέρι</button>}
              <button className="q-rc" disabled={busy || !total} onClick={() => setPayFor({ service: "hand", rcOnly: true, label: "ΜΟΝΟ ΑΠΟΔΕΙΞΗ · χωρίς χαρτί παραγγελίας" })}>🧾 Μόνο απόδειξη</button>
            </div>
            </>) : <>
            <button className="pos-btn big rg-hold full" disabled={busy || !v.lines.length} onClick={() => setHold({ note: (tk && tk.note) || "" })}>⏸ ΑΝΑΜΟΝΗ</button>
            <div className="rg-acts">
              <button className="pos-btn big rg-pack" style={f && f.cfg && f.cfg.hand ? undefined : { gridColumn: "1/-1" }} disabled={busy || !total} onClick={() => setPayFor({ service: "pack", label: "ΠΑΚΕΤΟ · τυπώνεται παραγγελία" })}>🛍 ΠΑΚΕΤΟ</button>
              {f && f.cfg && f.cfg.hand && <button className="pos-btn big rg-hand" disabled={busy || !total} onClick={() => setPayFor({ service: "hand", label: "ΣΤΟ ΧΕΡΙ · χωρίς χαρτί" })}>🤲 ΣΤΟ ΧΕΡΙ</button>}
            </div>
            <button className="pos-btn big pl-print" style={{ width: "100%", marginTop: 8 }} disabled={busy || !total} onClick={() => setPayFor({ service: "hand", rcOnly: true, label: "ΜΟΝΟ ΑΠΟΔΕΙΞΗ · χωρίς χαρτί παραγγελίας" })}>🧾 ΜΟΝΟ ΑΠΟΔΕΙΞΗ</button>
            </>
          )}
        </div>
      </div>

      {so && <SoldOutPanel catalog={catalog} say={say} onErr={onErr} onClose={() => setSo(false)} onChanged={async () => setCatalog(await catFetch())} />}
      {ce && <CatEditor say={say} onErr={onErr} onClose={() => setCe(false)} onChanged={async () => { const c = await catFetch(); setCatalog(c); setCat((x) => (x && c.cats.some((k) => k.id === x) ? x : c.cats[0] && c.cats[0].id)); }} />}
      {le && cur && <LineEdit id={cur} line={le} catalog={catalog} user={user} table={kind === "tables"} before={flush} onErr={onErr} onClose={() => setLe(null)} onSaved={(nv) => { setV(nv); setLe(null); say("Αποθηκεύτηκε ✓"); }} />}
      {tt && cur && <TableTools id={cur} user={user} start={tt} say={say} onErr={onErr} onClose={() => { setTt(null); reload(); }}
        onChanged={(nv) => setV(nv)}
        onMoved={async (nid, mode) => { setTt(null); if (mode === "merge") { const old = cur; setCurId(null); dropTab(old); await pick(nid, "tables"); } else reload(); loadFloor(); }}
        onVoided={() => { setTt(null); const old = cur; setCurId(null); dropTab(old); loadFloor(); }} />}
      {thm && (
        <div className="pos-kpw" onClick={() => setThm(false)}>
          <div className="rg-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ margin: "4px 0 12px" }}><DevicePrinter /></div>
            <div className="mh">Διάταξη ταμείου · αυτή η συσκευή</div>
            <div className="rg-themes">
              <button className={!L2 ? "on" : ""} onClick={() => setUi({ lay2: false })}>Κλασική</button>
              <button className={L2 ? "on" : ""} onClick={() => setUi({ lay2: true })}>✨ Νέα (δοκιμαστική)</button>
            </div>
            <div className="mh">Στήλες προϊόντων</div>
            <div className="rg-themes">
              {[5, 6, 7, 8].map((n) => <button key={n} className={(ui.cols || 7) === n ? "on" : ""} onClick={() => setUi({ cols: n })}>{n} στήλες</button>)}
            </div>
            <div className="mh">Θέμα εμφάνισης · αυτό το ταμείο{!themeList().length ? " (ορίζεται από το διαχειριστικό)" : ""}</div>
            <div className="rg-themes">
              {themeList().map(([k, l, bg, ac]) => (
                <button key={k} className={effTheme(ui) === k ? "on" : ""} onClick={() => setUi({ theme: k, proPick: 1 })}>
                  <i style={{ background: bg }}><b style={{ background: ac }} /></i>{l}
                </button>
              ))}
            </div>
            <button className="pos-btn x-cancel" onClick={() => setThm(false)}>Κλείσιμο</button>
          </div>
        </div>
      )}
      {rp && (rp !== true || cur) && (
        <div className="pos-kpw" onClick={() => setRp(false)}>
          <div className="rg-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mh">🖨 Επανεκτύπωση · {rp === true ? (tk ? tk.table_name : "") : ((f && f.open.find((x) => x.id === rp)) || {}).table_name || ""}</div>
            <ReprintChooser deliv={rp !== true || (tk && tk.kind !== "table")} ticketId={rp === true ? cur : rp} onDone={() => setRp(false)} say={say} onErr={onErr} />
            <button className="pos-btn x-cancel" onClick={() => setRp(false)}>Άκυρο</button>
          </div>
        </div>
      )}
      {day && (
        <div className="pos-kpw" onClick={() => setDay(false)}>
          <div className="rg-modal" style={{ width: "min(1100px,96vw)", maxHeight: "92vh", overflow: "auto", textAlign: "left", background: "#f3f4f6", color: "#111827" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div className="mh" style={{ margin: 0 }}>📊 Ταμείο ημέρας</div>
              <button className="pos-btn x-cancel" style={{ width: "auto", padding: "8px 16px" }} onClick={() => { setDay(false); loadFloor(); }}>Κλείσιμο</button>
            </div>
            <DayReport canZ={can(user, "z")} call={async (a, b) => (a === "view" ? api("day", null, "GET") : api("day-" + (a === "reprint" ? "reprint" : a), b || {}))} />
          </div>
        </div>
      )}
      {payFor && (
        <div className="pos-kpw" onClick={() => !busy && setPayFor(null)}>
          <div className="rg-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mh">{payFor.label}</div>
            {payFor.table && (
              <div className="rg-paymode">
                <button className={payFor.mode !== "part" ? "on" : ""} disabled={busy} onClick={() => setPayFor({ ...payFor, mode: "all", sel: {} })}>Ολική πληρωμή<small>κλείνει το τραπέζι</small></button>
                <button className={payFor.mode === "part" ? "on" : ""} disabled={busy} onClick={toPartial}>Μερική πληρωμή<small>διαλέγεις τι πληρώνει</small></button>
              </div>
            )}
            {payFor.mode === "part" ? (() => {
              const open = v.lines.filter((l) => l.status === "sent" && l.qty - l.paid_qty - l.comp_qty > 0);
              const sel = payFor.sel || {};
              const leftOf = (l) => l.qty - l.paid_qty - l.comp_qty;
              const setQ = (l, n) => setPayFor({ ...payFor, sel: { ...sel, [l.id]: Math.max(0, Math.min(leftOf(l), n)) } });
              const amount = open.reduce((a, l) => a + (sel[l.id] || 0) * l.price_cents, 0);
              return (
                <>
                  <div className="rg-partlist">
                    {open.map((l) => (
                      <div key={l.id} className="rg-pl">
                        <div className="pn">{l.name}{(l.extras || []).length > 0 && <div className="lext">+ {l.extras.map((e) => e.name).join(", ")}</div>}<div className="ip">{eur(l.price_cents)} · απομένουν {leftOf(l)}</div></div>
                        <div className="pos-step"><button onClick={() => setQ(l, (sel[l.id] || 0) - 1)}>−</button><b>{sel[l.id] || 0}</b><button className="ps-p" onClick={() => setQ(l, (sel[l.id] || 0) + 1)}>+</button><button className="pall" onClick={() => setQ(l, leftOf(l))}>όλα</button></div>
                      </div>
                    ))}
                    {!open.length && <div className="pos-sub">Δεν υπάρχουν είδη για πληρωμή.</div>}
                  </div>
                  <div className="mt">{eur(amount)} <small style={{ fontSize: 15, opacity: 0.6 }}>από {eur(v.due || 0)}</small></div>
                  {can(user, "invoice") && <InvoicePicker value={payFor.invoice} onChange={(inv) => setPayFor((p) => p && { ...p, invoice: inv })} onErr={onErr} />}
                  <div className="rg-paygrid">
                    {PAY_OPTS.map(([k, l]) => <button key={k} className={"pay-" + k} disabled={busy || amount <= 0} onClick={() => partialPay(k)}>{busy ? "…" : l}</button>)}
                    <div style={{ gridColumn: "1/-1" }}><TermPick /></div>
                  </div>
                </>
              );
            })() : (
              <>
                <div className="mt">{eur(total)}</div>
                {can(user, "invoice") && <InvoicePicker value={payFor.invoice} onChange={(inv) => setPayFor((p) => p && { ...p, invoice: inv })} onErr={onErr} />}
                <div className="rg-paygrid">
                  {PAY_OPTS.filter(([k]) => !payFor.only || payFor.only.includes(k)).map(([k, l]) => <button key={k} className={"pay-" + k} disabled={busy} onClick={() => checkout(k)}>{busy ? "…" : l}</button>)}
                  <div style={{ gridColumn: "1/-1" }}><TermPick /></div>
                </div>
              </>
            )}
            <button className="pos-btn x-cancel" disabled={busy} onClick={() => setPayFor(null)}>Άκυρο</button>
          </div>
        </div>
      )}
      {payConf && (
        <div className="pos-kpw" style={{ zIndex: 75 }} onClick={() => !busy && setPayConf(null)}>
          <div className="rg-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mh">{payConf.t.table_name}{payConf.t.note ? " · " + payConf.t.note : ""} · {({ cash: "💶 Μετρητά", card: "💳 Κάρτα", iris: "📲 IRIS" })[payConf.payment]}</div>
            <div className="mt">{eur(payConf.t.total + (payConf.t.dsum || 0))}</div>
            <div className="mt" style={{ fontSize: 24 }}>Η απόδειξη εκδίδεται στο myDATA — να τυπωθεί και χαρτί;</div>
            <div className="rg-acts">
              <button className="pos-btn big p-no" disabled={busy} onClick={() => payParked(payConf.t, payConf.payment, null, false)}>{busy ? "…" : "Έκδοση χωρίς χαρτί"}</button>
              <button className="pos-btn big p-yes" disabled={busy} onClick={() => payParked(payConf.t, payConf.payment, null, true)}>{busy ? "…" : "🧾 Έκδοση + εκτύπωση"}</button>
            </div>
            <button className="pos-btn x-cancel" disabled={busy} onClick={() => setPayConf(null)}>Άκυρο</button>
          </div>
        </div>
      )}
      {hold && (
        <div className="pos-kpw" onClick={() => !busy && setHold(null)}>
          <div className="rg-modal hold-m" onClick={(e) => e.stopPropagation()}>
            <div className="mh">⏸ Σε αναμονή · {tk ? tk.table_name : "νέα παραγγελία"}</div>
            <label className="cfm-f on"><span>📝 Σχόλιο (π.χ. όνομα πελάτη) — τυπώνεται στο χαρτί της παραγγελίας</span>
              <input autoFocus inputMode="none" value={hold.note} onChange={(e) => setHold({ note: e.target.value })} onKeyDown={(e) => e.key === "Enter" && doHold()} placeholder="προαιρετικό" /></label>
            <div className="rg-acts">
              <button className="pos-btn big x-cancel" disabled={busy} onClick={() => setHold(null)}>Άκυρο</button>
              <button className="pos-btn big rg-hold" disabled={busy} onClick={() => doHold()}>{busy ? "…" : "⏸ Σε αναμονή"}</button>
              <button className="pos-btn big pl-print" disabled={busy} onClick={() => doHold(true)}>{busy ? "…" : "Αναμονή + Εκτύπωση"}</button>
            </div>
          </div>
          <div onClick={(e) => e.stopPropagation()} className="osk-wrap">
            <Osk startUpper value={hold.note} onChange={(val) => setHold({ note: val })} onOk={doHold} onClose={() => {}} />
          </div>
        </div>
      )}
      {hist && (
        <div className="pos-kpw" onClick={() => !busy && setHist(null)}>
          <div className="rg-modal pl" onClick={(e) => e.stopPropagation()}>
            <div className="mh">✅ Ολοκληρωμένες · παραγγελίες πακέτου σήμερα</div>
            <div className="pl-list">
              {hist.loading && <div className="pos-empty" style={{ padding: 30 }}>Φόρτωση…</div>}
              {!hist.loading && !hist.list.length && <div className="pos-empty" style={{ padding: 30 }}>Καμία παραγγελία πακέτου σήμερα.</div>}
              {hist.list.map((t) => {
                const rc = t.receipts.length > 0, voided = t.status === "void";
                return (
                  <div key={t.id} className={"pl-row" + (voided ? " void" : rc ? " ok" : " warn")}>
                    <div className="pl-info">
                      <div><b>{t.table_name}</b>{t.note ? <b className="pl-note"> · {t.note}</b> : null} <span className="pos-sub">· {new Date(t.opened_at).toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit" })} · {t.waiter}</span></div>
                      <div className="pl-items list">{t.items.length ? t.items.map((x, i) => <div key={i}><b>{x.qty}×</b> {x.name}{(x.extras || []).map((e, j) => <div key={j} className="plx">+ {e}</div>)}</div>) : "—"}</div>
                      <div className="pl-st">
                        {voided ? <><span className="b-due">ΑΚΥΡΩΘΗΚΕ</span>{(t.credits || []).map((c, i) => <span key={i} className="b-out">ΠΙΣΤΩΤΙΚΟ · {eur(c.total)}{c.mark ? " · ΜΑΡΚ " + c.mark : ""}</span>)}</>
                          : rc ? t.receipts.map((r, i) => <span key={i} className="b-paid">🧾 ΑΠΟΔΕΙΞΗ · {({ cash: "Μετρητά", card: "Κάρτα", iris: "IRIS" })[r.payment] || r.payment} · {eur(r.total)}{r.mark ? " · ΜΑΡΚ " + r.mark : ""}</span>)
                          : <span className="b-new">ΧΩΡΙΣ ΑΠΟΔΕΙΞΗ{t.status === "open" ? " · ανοιχτή" : ""}</span>}
                      </div>
                    </div>
                    <b className="pl-tot">{eur(t.total)}</b>
                    {!voided && (
                      <div className="pl-acts two">
                        {rc ? <>
                          <button className="pos-btn ghost" disabled={busy} onClick={() => histAct(t, "print")}>🧾 Επανεκτύπωση</button>
                          <button className={"pos-btn " + (cx === t.id ? "danger" : "x-cancel")} disabled={busy} onClick={() => (cx === t.id ? histAct(t, "cancel") : (setCx(t.id), setTimeout(() => setCx(null), 3500)))}>{busy && cx === t.id ? "…" : cx === t.id ? "Πάτα ξανά — έκδοση πιστωτικού" : "✕ Ακύρωση με πιστωτικό"}</button>
                        </> : <>
                          <button className="pos-btn ghost" disabled={busy} onClick={() => histAct(t, "reopen")}>↩ Επαναφορά / τροποποίηση</button>
                          <button className={"pos-btn " + (cx === t.id ? "danger" : "x-cancel")} disabled={busy} onClick={() => (cx === t.id ? histAct(t, "cancel") : (setCx(t.id), setTimeout(() => setCx(null), 3500)))}>{cx === t.id ? "Πάτα ξανά για ακύρωση" : "✕ Ακύρωση"}</button>
                        </>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <button className="pos-btn x-close" disabled={busy} onClick={() => setHist(null)}>✕ Κλείσιμο</button>
          </div>
        </div>
      )}
      {cardFail && (
        <div className="pos-kpw" style={{ zIndex: 80, alignItems: "center" }}>
          <div className="rg-modal">
            <div className="mh">⚠ {cardFail.msg}</div>
            <div className="mt" style={{ fontSize: 22 }}>Τι θέλεις να κάνεις;</div>
            <div className="rg-paygrid">
              {PAY_OPTS.map(([k, l]) => <button key={k} className={"pay-" + k} disabled={busy} onClick={() => { const f = cardFail; setCardFail(null); f.retry(k); }}>{l}</button>)}
            </div>
            {!v.lines.some((l) => l.status === "sent") && cardFail.cartId === curRef.current && (
              <button className="pos-btn big x-cancel" disabled={busy} onClick={async () => {
                const id = cardFail.cartId; setCardFail(null);
                try { if (id) await api("void", { ticket_id: id }); } catch (e) {}
                dropTab(id); setCurId(null); setPane("menu"); loadFloor(); say("Η παραγγελία ακυρώθηκε");
              }}>✕ Ακύρωση παραγγελίας</button>
            )}
            <button className="pos-btn ghost" onClick={() => setCardFail(null)}>‹ Επιστροφή στην παραγγελία</button>
          </div>
        </div>
      )}
      {rcp && <ReceiptReprint onClose={() => setRcp(false)} say={say} onErr={onErr} />}
      {pendList && (
        <div className="pos-kpw" onClick={() => !busy && setPendList(false)}>
          <div className="rg-modal pl" onClick={(e) => e.stopPropagation()}>
            <div className="mh">⏸ Παραγγελίες σε αναμονή ({parked.length})</div>
            <div className="pl-list">
              {!parked.length && <div className="pos-empty" style={{ padding: 30 }}>Δεν υπάρχουν εκκρεμότητες.</div>}
              {parked.slice().sort((a, b) => new Date(a.opened_at) - new Date(b.opened_at)).map((t) => (
                <div key={t.id} className="pl-row">
                  <div className="pl-info">
                    <div><b>{t.table_name}</b>{t.note ? <b className="pl-note"> · {t.note}</b> : null} <span className="pos-sub">· {mins(t.opened_at)}′ · {t.waiter}</span></div>
                    <div className="pl-items list">{(t.items || []).length ? t.items.map((x, i) => <div key={i}><b>{x.qty}×</b> {x.name}{(x.extras || []).map((e, j) => <div key={j} className="plx">+ {e}</div>)}</div>) : "χωρίς είδη"}</div>
                  </div>
                  <b className="pl-tot">{eur(t.total + (t.dsum || 0))}</b>
                  <div className="pl-acts park">
                    <button className="pos-btn pl-restore" disabled={busy} onClick={() => { setPendList(false); pick(t.id, "take"); }}>↩ Επαναφορά</button>
                    <button className="pos-btn pl-print" disabled={busy || !(t.items || []).length} onClick={async () => { try { await api("bill", { ticket_id: t.id, parked: true }); say("Τυπώνεται 🖨"); } catch (e) { onErr(e); } }}>Εκτύπωση</button>
                  </div>
                  <div className="pl-pays" style={{ gridTemplateColumns: `repeat(${PAY_OPTS.length},1fr)` }}>
                    {PAY_OPTS.map(([k, l]) => <button key={k} className={"pos-btn pay-" + k} disabled={busy || !(t.items || []).length} onClick={() => setPayConf({ t, payment: k })}>{l}</button>)}
                  </div>
                </div>
              ))}
            </div>
            <button className="pos-btn x-close" disabled={busy} onClick={() => setPendList(false)}>✕ Κλείσιμο</button>
          </div>
        </div>
      )}
      {disp && (
        <div className="pos-kpw" onClick={() => !busy && setDisp(null)}>
          <div className="rg-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mh">{disp.settle ? "Εξόφληση" : disp.t.customer && disp.t.customer.type === "pickup" ? "Παράδοση" : "Αποστολή σε διανομέα"} · {(disp.t.customer && (disp.t.customer.name || disp.t.customer.phone)) || "#" + disp.t.id}</div>
            {disp.t.due > 0 ? <>
              <div className="mt" style={{ fontSize: 26 }}>{disp.settle ? "Τρόπος πληρωμής" : "Κοπή απόδειξης τώρα;"} · {eur(disp.t.due)}</div>
              <div className="rg-paygrid">{PAY_OPTS.map(([k, l]) => <button key={k} className={"pay-" + k} disabled={busy} onClick={() => doDispatch(k, disp.rcOnly)}>{busy ? "…" : l}</button>)}</div>
              {can(user, "invoice") && <InvoicePicker value={disp.invoice} onChange={(inv) => setDisp((d) => d && { ...d, invoice: inv })} onErr={onErr} />}
              {!disp.settle && <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "8px 0", fontWeight: 700, fontSize: 15 }}><input type="checkbox" style={{ width: 22, height: 22 }} checked={!!disp.rcOnly} onChange={(e) => setDisp({ ...disp, rcOnly: e.target.checked })} /> 🧾 Μόνο απόδειξη (χωρίς χαρτί παραγγελίας)</label>}
              {!disp.settle && <button className="pos-btn big ghost" disabled={busy} onClick={() => doDispatch(null)}>Όχι τώρα — απόδειξη αργότερα</button>}
            </> : <>
              <div className="mt" style={{ fontSize: 24 }}>Έχει πληρωθεί ✓</div>
              <button className="pos-btn big" disabled={busy} onClick={() => doDispatch(null)}>{disp.t.customer && disp.t.customer.type === "pickup" ? "🛍 Παραδόθηκε" : "🛵 Στάλθηκε"}</button>
            </>}
            <button className="pos-btn x-cancel" disabled={busy} onClick={() => setDisp(null)}>Άκυρο</button>
          </div>
        </div>
      )}
      {askPrint && (
        <div className="pos-kpw">
          <div className="rg-modal">
            <div className="mh">Εξοφλήθηκε ✓ · {eur(askPrint.total)} · η απόδειξη εκδόθηκε στο myDATA</div>
            <div className="mt" style={{ fontSize: 24 }}>Η απόδειξη εκδίδεται στο myDATA — να τυπωθεί και χαρτί;</div>
            <div className="rg-acts">
              <button className="pos-btn big p-no" onClick={() => printIt(false)}>Χωρίς χαρτί</button>
              <button className="pos-btn big p-yes" onClick={() => printIt(true)}>🧾 Τύπωσε χαρτί</button>
            </div>
          </div>
        </div>
      )}
      {kp && (
        <div className="pos-kpw" onClick={() => setKp(null)}>
          <div className="pos-kp" onClick={(e) => e.stopPropagation()}>
            <div className="kh">{kp.line.name}</div>
            <div className="kv">{kp.val || <span>{kp.line.qty}</span>}</div>
            <div className="kg">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"].map((k) => (
                <button key={k} onClick={() => setKp((o) => ({ ...o, val: k === "C" ? "" : k === "⌫" ? o.val.slice(0, -1) : (o.val + k).replace(/^0+/, "").slice(0, 3) }))}>{k}</button>
              ))}
            </div>
            <div className="ka">
              <button className="pos-btn x-cancel" onClick={() => setKp(null)}>Άκυρο</button>
              <button className="pos-btn" onClick={() => { const n = kp.val === "" ? kp.line.qty : Number(kp.val); setQty(kp.line, n); setKp(null); }}>OK{kp.val === "0" ? " (αφαίρεση)" : ""}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ================= Φόρμα πελάτη (ταμείο): παράθυρο στο κέντρο + πληκτρολόγιο οθόνης =================
const TONOS = { α: "ά", ε: "έ", η: "ή", ι: "ί", ο: "ό", υ: "ύ", ω: "ώ", Α: "Ά", Ε: "Έ", Η: "Ή", Ι: "Ί", Ο: "Ό", Υ: "Ύ", Ω: "Ώ" };
const KB = {
  el: [["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"], ["ς", "ε", "ρ", "τ", "υ", "θ", "ι", "ο", "π", "΄"], ["α", "σ", "δ", "φ", "γ", "η", "ξ", "κ", "λ"], ["⇧", "ζ", "χ", "ψ", "ω", "β", "ν", "μ", "⌫"]],
  en: [["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"], ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"], ["a", "s", "d", "f", "g", "h", "j", "k", "l"], ["⇧", "z", "x", "c", "v", "b", "n", "m", "⌫"]],
  sym: [["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"], ["-", "/", ":", ";", "(", ")", "€", "&", "@", "\""], [".", ",", "?", "!", "'", "#", "+", "*", "="], ["⇧", "_", "%", "<", ">", "[", "]", "|", "⌫"]],
  num: [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["+", "0", "⌫"]],
};
const ROW_HUE = [262, 18, 160, 205];

function Osk({ numeric, value, onChange, onOk, onClose, startUpper }) {
  const [lang, setLang] = useState("el");
  const [shift, setShift] = useState(!!startUpper);
  const [acc, setAcc] = useState(false);
  useEffect(() => { setShift(!!startUpper && !value); }, [startUpper]);
  const layout = numeric ? KB.num : KB[lang];
  const press = (k) => {
    try { navigator.vibrate && navigator.vibrate(6); } catch (e) {}
    if (k === "⌫") return onChange(value.slice(0, -1));
    if (k === "⇧") return setShift((x) => !x);
    if (k === "΄") return setAcc((x) => !x);
    let ch = shift ? k.toLocaleUpperCase("el-GR") : k;
    if (k === "ς" && shift) ch = "Σ";
    if (acc && TONOS[ch]) ch = TONOS[ch];
    setAcc(false);
    if (shift) setShift(false);
    onChange(value + ch);
  };
  return (
    <div className={"osk" + (numeric ? " num" : "")} onMouseDown={(e) => e.preventDefault()}>
      {layout.map((row, ri) => (
        <div key={ri} className="osk-row" style={{ "--h": ROW_HUE[ri % 4] }}>
          {row.map((k) => (
            <button key={k} className={"osk-k" + (k === "⇧" ? " sh" + (shift ? " on" : "") : "") + (k === "⌫" ? " bs" : "") + (k === "΄" ? " ac" + (acc ? " on" : "") : "")} onClick={() => press(k)}>
              {shift && k.length === 1 && k !== "΄" ? (k === "ς" ? "Σ" : k.toLocaleUpperCase("el-GR")) : k}
            </button>
          ))}
        </div>
      ))}
      <div className="osk-row last">
        {!numeric && <button className="osk-k fn" onClick={() => setLang((l) => (l === "sym" ? "el" : "sym"))}>{lang === "sym" ? "ΑΒΓ" : "#+="}</button>}
        {!numeric && <button className="osk-k fn lang" onClick={() => setLang((l) => (l === "el" ? "en" : "el"))}>{lang === "en" ? "🇬🇷 ΕΛ" : "🇬🇧 EN"}</button>}
        {!numeric && <button className="osk-k space" onClick={() => press(" ")}>κενό</button>}
        <button className="osk-k fn" onClick={onClose}>⌄</button>
        <button className="osk-k ok" onClick={onOk}>Επόμενο ➜</button>
      </div>
    </div>
  );
}

function CustomerForm({ init, onCancel, onOpen, onSaved, onErr }) {
  const edit = !!(init && init.ticket_id);
  const [f, setF] = useState({ phone: "", name: "", address: "", floor: "", notes: "", type: "delivery", ...(init || {}) });
  const [fld, setFld] = useState(null);
  const [hist, setHist] = useState(null);
  const [busy, setBusy] = useState(false);
  const refs = useRef({});
  const FIELDS = [["phone", "📞 Τηλέφωνο", true], ["name", "🙂 Όνομα"], ["address", "📍 Διεύθυνση"], ["area", "🗺 Περιοχή"], ["floor", "🏢 Όροφος / κουδούνι"], ["notes", "📝 Σημειώσεις"]];
  useEffect(() => {
    const d = String(f.phone || "").replace(/\D/g, "");
    if (d.length < 10) { setHist(null); return; }
    const t = setTimeout(async () => {
      try {
        const i = await api("caller", { number: d }, "GET");
        setHist(i);
        if (i.customer) setF((x) => ({ ...x, name: x.name || i.customer.name || "", address: x.address || i.customer.address || "" }));
      } catch (e) {}
    }, 350);
    return () => clearTimeout(t);
  }, [f.phone]);
  const next = () => {
    const i = FIELDS.findIndex(([k]) => k === fld);
    const n = FIELDS[i + 1];
    if (n) { setFld(n[0]); try { refs.current[n[0]].focus(); } catch (e) {} } else setFld(null);
  };
  async function save(empty) {
    setBusy(true);
    try {
      const c = empty ? { type: f.type, phone: f.phone || "" } : f;
      if (edit) { await api("customer", { ticket_id: init.ticket_id, customer: c }); onSaved(init.ticket_id); }
      else { const j = await api("counter", { kind: "phone", customer: c, call_id: f.call_id }); onOpen(j.ticket_id); }
    } catch (e) { onErr(e); }
    setBusy(false);
  }
  const cur = FIELDS.find(([k]) => k === fld);
  return (
    <div className={"cfm-back" + (fld ? " kb" : "")} onClick={onCancel}>
      <div className="cfm" onClick={(e) => e.stopPropagation()}>
        <div className="cfm-h"><b>{edit ? "Στοιχεία πελάτη" : "Νέα τηλεφωνική παραγγελία"}</b><button className="x-close sq" onClick={onCancel} aria-label="Κλείσιμο">✕</button></div>
        <div className="cfm-type">
          <button className={f.type === "delivery" ? "on" : ""} onClick={() => setF({ ...f, type: "delivery" })}>🛵 Διανομή</button>
          <button className={f.type === "pickup" ? "on" : ""} onClick={() => setF({ ...f, type: "pickup" })}>🛍 Παραλαβή</button>
        </div>
        <div className="cfm-type">
          <button className={(f.pay || "cash") === "cash" ? "on" : ""} onClick={() => setF({ ...f, pay: "cash" })}>💶 Μετρητά</button>
          <button className={f.pay === "card" ? "on" : ""} onClick={() => setF({ ...f, pay: "card" })}>💳 Κάρτα</button>
        </div>
        <div className="cfm-grid">
          {FIELDS.map(([k, l, num]) => (
            <label key={k} className={"cfm-f" + (fld === k ? " on" : "") + (k === "notes" || k === "address" ? " wide" : "")}>
              <span>{l}</span>
              <input ref={(el) => (refs.current[k] = el)} inputMode="none" autoComplete="off" value={f[k] || ""} placeholder={num ? "69…" : ""}
                onFocus={() => setFld(k)} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        {hist && hist.orders && hist.orders.length > 0 && <div className="cfm-hist">Προηγούμενες: {hist.orders.map((o) => o.items).join(" | ")}</div>}
        <div className="cfm-acts">
          {!edit && <button className="pos-btn big ghost" disabled={busy} onClick={() => save(true)}>{f.phone ? `Μόνο με τηλέφωνο (${f.phone})` : "Χωρίς στοιχεία (προσωρινός)"}</button>}
          <button className="pos-btn big" disabled={busy} onClick={() => save(false)}>{busy ? "…" : edit ? "💾 Αποθήκευση" : "✓ Άνοιγμα παραγγελίας"}</button>
        </div>
      </div>
      {cur && (
        <div onClick={(e) => e.stopPropagation()} className="osk-wrap">
          <Osk key={fld} numeric={!!cur[2]} startUpper={fld === "name" || fld === "address"} value={f[fld] || ""} onChange={(val) => setF((x) => ({ ...x, [fld]: val }))} onOk={next} onClose={() => setFld(null)} />
        </div>
      )}
    </div>
  );
}

function Sheet({ title, children, onClose }) {
  return (
    <div className="pos-sheet-back" onClick={onClose}>
      <div className="pos-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sh"><b>{title}</b><button className="x-close sq" onClick={onClose} aria-label="Κλείσιμο">✕</button></div>
        <div className="sb">{children}</div>
      </div>
    </div>
  );
}

const CSS = `
.pos{--bg:#0f1512;--card:#18211c;--line:#26332b;--txt:#eef3ef;--mute:#9db0a4;--acc:#2f9e5f;--x:#4aa3ff;--sheet:#141c17;--press:#22312a;--rose:#c0807b;--bad:#e5484d;--warn:#f5a524;
  min-height:100dvh;background:var(--bg);color:var(--txt);font:16px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;-webkit-tap-highlight-color:transparent}
.pos *{box-sizing:border-box} .pos button{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation}
.pos-center{min-height:100dvh;display:flex;align-items:center;justify-content:center;color:var(--mute)}
.pos-login{max-width:360px;margin:0 auto;min-height:100dvh;display:flex;flex-direction:column;justify-content:center;gap:12px;padding:24px}
.pos-logo{font-weight:900;font-size:26px;letter-spacing:1px;text-align:center;margin-bottom:12px} .pos-logo small{color:var(--acc);font-size:14px;vertical-align:middle}
.pos-login input,.pos-search input,.dnote{width:100%;background:var(--card);border:1px solid var(--line);color:var(--txt);border-radius:12px;padding:14px;font-size:16px}
.pos-err,.lerr{color:var(--bad);font-size:14px} .pos-hint{color:var(--mute);font-size:13px;text-align:center;margin:8px 0}
.pos-btn{border:0;border-radius:14px;background:var(--acc);color:#fff;font-weight:800;padding:12px 16px}
.pos-btn.big{width:100%;padding:16px;font-size:17px} .pos-btn:disabled{opacity:.45}
.pos-btn.pay{background:#1f7ae0} .pos-btn.danger{background:var(--bad)} .pos-btn.ghost{background:var(--card);color:var(--mute)}
.pos-ghost{background:transparent;border:1px solid var(--line);border-radius:10px;padding:8px 12px;color:var(--mute)}
.pos-page{display:flex;flex-direction:column;min-height:100dvh;padding-bottom:calc(92px + env(safe-area-inset-bottom))}
.dm-line{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px;margin:4px 0}
.dm-line button{border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:5px 10px;font-weight:700;font-size:13px;color:#1f2937}
.dm-ok{color:#15803d;font-weight:700} .dm-err{color:#b91c1c;font-weight:700} .dm-no{color:#6b7280}
.printalert{position:fixed;left:50%;transform:translateX(-50%);bottom:12px;z-index:80;max-width:min(720px,94vw);background:#b91c1c;color:#fff;padding:10px 14px;border-radius:12px;font-size:14.5px;box-shadow:0 6px 24px rgba(0,0,0,.25)}
.pin-login{max-width:340px}
.pin-dots{display:flex;gap:12px;justify-content:center;margin:14px 0 8px}
.pin-dots span{width:16px;height:16px;border-radius:50%;border:2px solid #475569;display:inline-block}
.pin-dots span.on{background:#1f2937;border-color:#1f2937}
.pin-dots span.opt{border-style:dashed;opacity:.45}
.pin-pad{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:6px}
.pin-pad button{font-size:26px;font-weight:800;padding:16px 0;border-radius:14px;border:1px solid #cbd5e1;background:#fff;color:#111827}
.pin-pad button.ok{background:#1f2937;color:#fff;border:0;font-size:20px}
.pin-pad button.bk{font-size:22px}
.pin-pad button:active{transform:scale(.97)}
.tlock{display:block;font-size:11.5px;font-weight:800;color:#b45309;margin-top:2px}
.lockbar{position:sticky;top:0;z-index:30;background:#fef3c7;border:1px solid #f59e0b;color:#78350f;padding:8px 12px;font-size:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.lockbar button{margin-left:auto;border:0;background:#78350f;color:#fff;border-radius:8px;padding:6px 12px;font-weight:800}
.pl-acts.park{grid-template-columns:1fr 1fr !important}
.pl-items.list{display:grid;gap:3px;margin-top:4px;font-size:14px}
.pl-items.list .plx{padding-left:22px;font-size:12.5px;opacity:.75}
.pl-pays{grid-column:1/-1;display:grid;gap:8px;margin-top:8px}
.pl-pays .pos-btn{padding:20px 6px;font-size:18px;font-weight:900;color:#fff;border-radius:14px}
.pos-btn.pl-restore{background:#f59e0b !important;color:#1f2937 !important;font-weight:800;border:0}
.pos-btn.pl-print{background:#1f2937 !important;color:#fff !important;font-weight:800;border:0}
.pos-topacts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.pos-topacts .pos-btn{background:#1f2937!important;color:#fff!important;padding:9px 12px;font-size:14px;border-radius:10px;white-space:nowrap}
.pos-topacts .pos-ghost{padding:8px 10px;font-size:14px;white-space:nowrap;color:var(--txt,#1f2937)}
.pos-top{position:sticky;top:0;z-index:5;display:flex;justify-content:space-between;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top)) 14px 10px;background:var(--bg);border-bottom:1px solid var(--line)}
.pos-sub{color:var(--mute);font-size:13px}
.pos-tabs{display:flex;gap:8px;padding:10px 14px;overflow-x:auto} .pos-tabs button,.pos-cats button,.pos-chips button{flex:none;background:var(--card);border:1px solid var(--line);border-radius:999px;padding:9px 16px;color:var(--mute);font-weight:700}
.pos-tabs.two button{flex:1;border-radius:12px} .pos-tabs button.on,.pos-cats button.on,.pos-chips button.on{background:var(--acc);border-color:var(--acc);color:#fff}
.pos-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:10px;padding:6px 14px}
.pos-table{aspect-ratio:1;border-radius:16px;border:1px solid var(--line);background:var(--card);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px}
.pos-table .tn{font-weight:900;font-size:18px} .pos-table .tt{font-weight:800;color:#fff} .pos-table .tm{font-size:12px;color:var(--mute)}
.pos-table.busy{background:#3a2a1a;border-color:var(--warn)} .pos-table.busy .tm{color:#f8d6a0}
.pos-search{padding:4px 14px 0} .pos-cats{display:flex;gap:8px;overflow-x:auto;padding:10px 14px}
.pos-items{display:flex;flex-direction:column;gap:6px;padding:4px 14px}
.pos-item{position:relative;display:flex;justify-content:space-between;align-items:center;gap:10px;text-align:left;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 14px;min-height:58px}
.pos-item:active{background:var(--press)} .pos-item .in{font-weight:700} .pos-item .ip,.ip{color:var(--mute);font-size:14px;white-space:nowrap}
.xmark{color:var(--x)} .badge{position:absolute;top:-6px;left:-6px;background:var(--acc);color:#fff;border-radius:999px;min-width:24px;height:24px;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:900}
.pos-empty{color:var(--mute);text-align:center;padding:30px}
.pos-bar{position:fixed;left:0;right:0;bottom:0;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:linear-gradient(transparent,var(--bg) 30%)}
.pos-bill{padding:6px 14px;display:flex;flex-direction:column;gap:12px}
.pos-round{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:8px 12px}
.pos-round .rh{color:var(--mute);font-size:12.5px;padding:4px 0 6px;border-bottom:1px solid var(--line)}
.pos-line{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--line)} .pos-line:last-child{border-bottom:0}
.pos-line .ln{flex:1} .pos-line .lp{white-space:nowrap;font-weight:700} .pos-line.paid{opacity:.5}
.lnote{color:#f8d6a0;font-size:13px} .lext{color:#9fd8ff;font-size:13px;font-weight:600} .lpaid{color:#7fd1a1;font-size:12.5px}
.pos-mini{width:40px;height:40px;border-radius:12px;border:1px solid var(--line);background:#2a1d1d;color:#ffb4b4;font-size:22px;font-weight:900}
.pos-sheet-back{position:fixed;inset:0;z-index:20;background:rgba(0,0,0,.6);display:flex;align-items:flex-end}
.pos-sheet{width:100%;max-height:88dvh;display:flex;flex-direction:column;background:var(--sheet);border-radius:20px 20px 0 0;border-top:1px solid var(--line)}
.pos-sheet .sh{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid var(--line)}
.pos-sheet .sb{overflow:auto;padding:12px 16px calc(16px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:8px}
.pos-dline{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)} .pos-dline .dn{flex:1;font-weight:700}
.dnote{margin-top:6px;padding:10px;font-size:14px}
.pos-step{display:flex;align-items:center;gap:10px} .pos-step button{width:42px;height:42px;border-radius:12px;border:1px solid var(--line);background:var(--card);font-size:22px;font-weight:900} .pos-step b{min-width:22px;text-align:center;font-size:18px}
.pos-row{display:flex;justify-content:space-between;align-items:center}
.pos-sum{display:flex;justify-content:space-between;padding:10px 0;font-size:17px}
.pos-chips{display:flex;flex-wrap:wrap;gap:8px}
.pos-page.wide .pos-grid{grid-template-columns:repeat(auto-fill,minmax(120px,1fr))}
.pos-map{position:relative;margin:6px 14px 14px;background:var(--sheet);border:1px solid var(--line);border-radius:16px;overflow:hidden}
.pos-mt{position:absolute;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-radius:10px;border:2px solid #3a4a40;background:var(--card);padding:2px;overflow:hidden}
.pos-mt.round{border-radius:50%} .pos-mt .tn{font-weight:900;font-size:14px;line-height:1.1} .pos-mt .tt{font-size:11.5px;font-weight:800;color:#fff} .pos-mt .tm{font-size:11px;color:var(--mute)}
.pos-mt.busy{background:#3a2a1a;border-color:var(--warn)}
.pos-counter{display:flex;gap:8px;overflow-x:auto;padding:10px 14px 0}
.pos-counter button{flex:none;display:flex;flex-direction:column;align-items:flex-start;gap:2px;background:#1c2a3a;border:1px solid #2f5f9e;border-radius:12px;padding:8px 12px}
.pos-counter span{font-size:12.5px;color:#a8c8ef}
.pos-cust{margin:8px 14px 0;padding:10px 12px;border-radius:12px;background:#1c2a3a;border:1px solid #2f5f9e;font-size:14px} .pos-cust a{color:#9fd8ff}
.pos-split{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(280px,1fr);gap:0;flex:1;min-height:0}
.pos-split .col{position:relative;display:flex;flex-direction:column;min-height:calc(100dvh - 70px);padding-bottom:90px}
.pos-split .col.bill{border-left:1px solid var(--line);background:var(--sheet)}
.pos-split .pos-bar{position:absolute;left:0;right:0;bottom:0}
.pos-billh{padding:8px 2px;font-size:15px;color:var(--mute)}

.pos-call{position:fixed;top:calc(10px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:40;width:min(680px,94vw);display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;background:#12304f;border:2px solid #4aa3ff;box-shadow:0 12px 40px rgba(0,0,0,.5);animation:posring 1s ease-in-out 3}
.pos-call .ci{font-size:28px} .pos-call .cb{flex:1;min-width:0} .pos-call .cn{font-weight:900;font-size:18px} .pos-call .cs{font-size:13.5px;color:#cfe6ff} .pos-call .co{color:#9fc4ea;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@keyframes posring{0%,100%{transform:translateX(-50%)}25%{transform:translateX(calc(-50% - 6px))}75%{transform:translateX(calc(-50% + 6px))}}
.pos-menuhead{position:sticky;top:var(--hdr,62px);z-index:4;background:var(--bg);padding-bottom:4px;border-bottom:1px solid var(--line)}
.pos-search{display:flex;gap:8px;align-items:center} .pos-search input{flex:1}
.pos-ui{display:grid;gap:8px;padding:10px 14px 0} .pos-ui .lbl{color:var(--mute);font-size:13px;align-self:center;min-width:64px}
.pos-items.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(var(--tile,150px),1fr));gap:10px;padding:12px 14px}
.pos-items.tiles.sz-s{--tile:120px} .pos-items.tiles.sz-m{--tile:150px} .pos-items.tiles.sz-l{--tile:190px}
.pos-tile{position:relative;display:flex;border-radius:18px;background:var(--card);border:1px solid var(--line);overflow:visible;min-height:var(--th,92px)}
.sz-s .pos-tile{--th:74px} .sz-l .pos-tile{--th:118px}
.pos-tile .tmain{flex:1;display:flex;flex-direction:column;justify-content:space-between;align-items:flex-start;gap:6px;text-align:left;background:transparent;border:0;padding:12px;border-radius:18px;min-width:0}
.pos-tile .tmain:active{background:rgba(127,127,127,.18)} .pos-tile:active{transform:scale(.97)} .pos-tile{transition:transform 60ms} .pos button{-webkit-user-select:none;user-select:none}
.pos-tile .in{font-weight:800;line-height:1.2;font-size:var(--fs,15px);word-break:break-word} .sz-s .pos-tile{--fs:13.5px} .sz-l .pos-tile{--fs:17px}
.pos-tile .ip{color:var(--mute);font-size:13.5px;font-weight:700}
.pos-tile .tplus{flex:none;width:44px;border:0;border-left:1px dashed var(--line);background:color-mix(in srgb,var(--x) 12%,transparent);color:var(--x);font-size:24px;font-weight:900;border-radius:0 18px 18px 0}
.pos-tile.open{border-color:var(--x);box-shadow:0 0 0 2px color-mix(in srgb,var(--x) 35%,transparent)}
.pos-items.list{display:flex;flex-direction:column;gap:6px;padding:8px 14px}
.pos-items.list .pos-tile{min-height:0;border-radius:14px} .pos-items.list .pos-tile .tmain{flex-direction:row;align-items:center;padding:14px} .pos-items.list .pos-tile .tplus{border-radius:0 14px 14px 0}
.pos-items.list.sz-s .pos-tile .tmain{padding:10px 12px} .pos-items.list.sz-l .pos-tile .tmain{padding:18px 14px}
.pos-xbox{grid-column:1/-1;background:var(--card);border:2px solid var(--x);border-radius:18px;padding:12px 14px;display:grid;gap:10px}
.pos-xbox .xh{font-size:15px} .pos-xbox .xgn{color:var(--mute);font-size:13px;margin-bottom:6px} .pos-xbox .xa{display:flex;justify-content:flex-end;gap:8px}
.pos.light{--bg:#f4f6f5;--card:#ffffff;--line:#dfe5e1;--txt:#14201a;--mute:#5d6f65;--acc:#1f8a4c}
.pos.light .pos-table.busy,.pos.light .pos-mt.busy{background:#fff1dc} .pos.light .pos-table.busy .tt,.pos.light .pos-mt .tt{color:#7a4a10}
.pos.light .pos-sheet{background:#fff} .pos.light .pos-split .col.bill{background:#fbfcfb} .pos.light .pos-map{background:#eef2ef}
.pos.light .pos-mini{background:#fdecec;color:#b42318} .pos.light .pos-toast{background:#14201a}
.pos.light .pos-counter button,.pos.light .pos-cust{background:#e8f1fd;border-color:#9cc3f5;color:#14201a} .pos.light .pos-counter span{color:#2f5f9e}
.pos.light .lnote{color:#9a5b00} .pos.light .lext{color:#1e6fd0} .pos.light .lpaid{color:#1f8a4c}
.pos-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(96px + env(safe-area-inset-bottom));z-index:30;background:var(--press);border:1px solid var(--acc);color:#fff;padding:10px 16px;border-radius:12px;font-weight:700;max-width:92vw;text-align:center}
.pos.th-ember{--bg:#141110;--card:#211b18;--line:#352a24;--txt:#f6efe9;--mute:#b5a59a;--acc:#e8692c;--x:#f2b33d;--sheet:#1b1614;--press:#2e2420}
.pos.th-navy{--bg:#0b111c;--card:#141d2e;--line:#22304a;--txt:#eef3fb;--mute:#97a6bf;--acc:#3b82f6;--x:#2dd4bf;--sheet:#101828;--press:#1b2740}
.pos.th-wine{--bg:#140c0f;--card:#21151a;--line:#3a222b;--txt:#f8eef1;--mute:#bba1aa;--acc:#c2415d;--x:#e9b44c;--sheet:#1a1014;--press:#2e1c23}
.pos.th-cream{--bg:#f6f1ea;--card:#fffdf9;--line:#e6dccd;--txt:#2a1f17;--mute:#7a6a5c;--acc:#c2562a;--x:#1f6fb2;--sheet:#fffaf3;--press:#f1e6d6}
.pos.th-light{--x:#1e6fd0;--sheet:#fbfcfb;--press:#e9efeb}
.pos.light .pos-toast{color:#fff;background:#2a1f17}
.pos-items.catc .pos-tile{background:hsl(var(--h) 38% 15%);border-color:hsl(var(--h) 45% 28%)}
.pos-items .pos-tile.pc .in,.pos-items .pos-tile.pc .ip,.pos-items .pos-tile.pc .tl,.pos-items .pos-tile.pc .tcat,.pos.light .pos-items.catc .pos-tile.pc .in{color:var(--tx)!important} .pos-items .pos-tile.pc .tcat,.pos-items .pos-tile.pc .tl{opacity:.75} .pos-items .pos-tile.pc .tplus{color:var(--tx);border-left-color:rgba(0,0,0,.2);background:rgba(0,0,0,.08)}
.pos-items.tiles.cols5{grid-template-columns:repeat(5,minmax(0,1fr))} .pos-items.tiles.cols6{grid-template-columns:repeat(6,minmax(0,1fr))} .pos-items.tiles.cols7{grid-template-columns:repeat(7,minmax(0,1fr))} .pos-items.tiles.cols8{grid-template-columns:repeat(8,minmax(0,1fr))}
.pos-items.catc .pos-tile .ip{color:hsl(var(--h) 60% 78%)}
.pos.light .pos-items.catc .pos-tile{background:hsl(var(--h) 70% 93%);border-color:hsl(var(--h) 55% 80%)} .pos.light .pos-items.catc .pos-tile .in{color:hsl(var(--h) 45% 22%)}
.pos.light .pos-items.catc .pos-tile .ip{color:hsl(var(--h) 55% 32%)}
.pos-chips button.sw{display:inline-flex;align-items:center;gap:6px}
.pos-chips button.sw i{width:18px;height:18px;border-radius:50%;border:2px solid;display:inline-flex;align-items:center;justify-content:center} .pos-chips button.sw i b{width:7px;height:7px;border-radius:50%}
.cf{padding-bottom:0}
.cf-bar{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top)) 16px 10px;background:var(--card);border-bottom:1px solid var(--line)}
.cf-tabs{display:flex;gap:6px;flex:1;overflow-x:auto} .cf-tabs button{flex:none;border:0;background:transparent;color:var(--mute);font-weight:800;padding:10px 16px;border-radius:10px;display:flex;align-items:center;gap:8px}
.cf-tabs button.on{background:var(--txt);color:var(--bg)} .cf-tabs i{font-style:normal;font-size:12px;background:var(--acc);color:#fff;border-radius:999px;padding:1px 7px}
.cf-act{display:flex;gap:8px}
.cf-grid{flex:1;display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:12px;padding:16px;align-content:start}
.cf-t{min-height:104px;border-radius:14px;border:1px solid var(--line);background:var(--card);display:flex;flex-direction:column;align-items:flex-start;justify-content:space-between;padding:12px;text-align:left;gap:4px}
.cf-t:active{transform:scale(.97)} .cf-t .n{font-weight:900;font-size:17px} .cf-t .v{font-weight:800;font-size:16px} .cf-t .m{font-size:12.5px;opacity:.8}
.cf-t.free .v{color:var(--mute);font-weight:600;font-size:13px}
.cf-t.busy{background:#E1F5EE;border:2px solid #5DCAA5;color:#085041} .cf-t.draft{background:#FAEEDA;border:2px solid #EF9F27;color:#633806} .cf-t.paid{background:#E6F1FB;border:2px solid #85B7EB;color:#0C447C}
.pos:not(.light) .cf-t.busy{background:#0b3a2d;border-color:#1D9E75;color:#9FE1CB} .pos:not(.light) .cf-t.draft{background:#3d2a08;border-color:#BA7517;color:#FAC775} .pos:not(.light) .cf-t.paid{background:#0c2a4a;border-color:#378ADD;color:#B5D4F4}
.cf-empty{grid-column:1/-1;color:var(--mute);padding:30px;text-align:center}
.cf-foot{position:sticky;bottom:0;display:flex;gap:22px;align-items:center;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:var(--card);border-top:1px solid var(--line);color:var(--mute);font-size:14px} .cf-foot b{color:var(--txt)}
.cf-leg{margin-left:auto;display:flex;gap:6px;align-items:center;font-size:12.5px} .cf-leg i{width:12px;height:12px;border-radius:4px;display:inline-block;margin-left:8px} .cf-leg i.busy{background:#5DCAA5} .cf-leg i.draft{background:#EF9F27} .cf-leg i.paid{background:#85B7EB}
.pos-step button.qn{width:auto;min-width:48px;padding:0 8px;font-size:18px;background:transparent;border-style:dashed}
.pos-step button.del{border-color:transparent;background:transparent;font-size:18px}
.pos-step button:active{transform:scale(.92)}
.pos-kpw{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.5);display:flex;align-items:flex-end;justify-content:center}
.pos-kp{width:min(420px,100%);background:var(--sheet);border-radius:20px 20px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom));display:grid;gap:12px}
.pos-kp .kh{font-weight:800;color:var(--mute)} .pos-kp .kv{font-size:40px;font-weight:900;text-align:center;padding:6px;border:1px solid var(--line);border-radius:14px;background:var(--card)} .pos-kp .kv span{opacity:.35}
.pos-kp .kg{display:grid;grid-template-columns:repeat(3,1fr);gap:8px} .pos-kp .kg button{height:60px;border-radius:14px;border:1px solid var(--line);background:var(--card);font-size:24px;font-weight:800} .pos-kp .kg button:active{background:var(--press);transform:scale(.96)}
.pos-kp .ka{display:grid;grid-template-columns:1fr 2fr;gap:8px}
.pos.light .pos-table.st-busy,.pos.light .pos-mt.st-busy{background:#E1F5EE;border:2px solid #5DCAA5} .pos.light .st-busy .tn,.pos.light .st-busy .tt,.pos.light .st-busy .tm{color:#085041}
.pos.light .pos-table.st-draft,.pos.light .pos-mt.st-draft{background:#FAEEDA;border:2px solid #EF9F27} .pos.light .st-draft .tn,.pos.light .st-draft .tt,.pos.light .st-draft .tm{color:#633806}
.pos.light .pos-table.st-paid,.pos.light .pos-mt.st-paid{background:#E6F1FB;border:2px solid #85B7EB} .pos.light .st-paid .tn,.pos.light .st-paid .tt,.pos.light .st-paid .tm{color:#0C447C}
.pos.light .pos-cats button.on,.pos.light .pos-tabs button.on{background:#2C2C2A;border-color:#2C2C2A;color:#fff}
.rg{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,22%);height:100dvh;overflow:hidden}
.rg-left{overflow-y:auto;border-right:1px solid var(--line);display:flex;flex-direction:column}
.rg-modes{position:sticky;top:0;z-index:6;display:flex;gap:8px;padding:calc(8px + env(safe-area-inset-top)) 10px 8px;background:var(--card);border-bottom:1px solid var(--line)}
.rg-modes button{flex:1;border:2px solid var(--line);background:var(--bg);border-radius:14px;padding:16px 8px;font-weight:900;font-size:17px;letter-spacing:.3px;display:flex;align-items:center;justify-content:center;gap:8px}
.rg-modes button.on{background:#2C2C2A;border-color:#2C2C2A;color:#fff} .rg-modes i{font-style:normal;font-size:12px;background:#D85A30;color:#fff;border-radius:999px;padding:1px 8px}
.rg-modes .rg-out{flex:none;width:52px;font-size:20px}
.rg-strip{display:flex;gap:8px;padding:8px 10px;overflow-x:auto;border-bottom:1px solid var(--line);min-height:56px;align-items:center}
.rg-strip button{flex:none;border:1px solid var(--line);background:var(--card);border-radius:12px;padding:10px 14px;font-weight:700;color:var(--txt)}
.rg-strip button.on{background:#E1F5EE;border:2px solid #5DCAA5;color:#085041} .rg-strip button.add{border-style:dashed;color:var(--acc)}
.rg-cats{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px;padding:10px}
.rg-cats button{min-height:58px;border-radius:14px;border:2px solid hsl(var(--h) 55% 80%);background:hsl(var(--h) 70% 93%);color:hsl(var(--h) 45% 22%);font-weight:900;font-size:16px;padding:8px}
.pos:not(.light) .rg-cats button{background:hsl(var(--h) 38% 16%);border-color:hsl(var(--h) 45% 30%);color:hsl(var(--h) 60% 85%)}
.rg-cats button.on{background:hsl(var(--h) 55% 45%);border-color:hsl(var(--h) 55% 38%);color:#fff;box-shadow:0 0 0 3px hsl(var(--h) 60% 80%)}
.rg-search{grid-column:1/-1;width:100%;background:var(--card);border:1px solid var(--line);color:var(--txt);border-radius:12px;padding:12px;font-size:15px}
.rg-right{display:flex;flex-direction:column;min-height:0;background:var(--sheet)}
.rg-oh{padding:calc(14px + env(safe-area-inset-top)) 16px 12px;border-bottom:1px solid var(--line);font-size:19px} .rg-oh a{color:var(--x)}
.rg-lines{flex:1;overflow-y:auto;padding:4px 12px}
.rg-l{display:grid;grid-template-columns:minmax(0,1fr) auto 74px 36px;gap:8px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)}
.rg-l.sent{grid-template-columns:minmax(0,1fr) 40px 74px 36px;opacity:.65} .rg-l.sent .q{text-align:center;font-weight:900}
.rg-l .nm{font-weight:800;line-height:1.2} .rg-l .pr{text-align:right;font-weight:800}
.rg-l .pos-step{gap:6px} .rg-l .pos-step button{width:40px;height:40px}
.rg-del{border:0;background:transparent;font-size:18px;width:36px;height:40px;border-radius:10px} .rg-del:active{background:#FCEBEB}
.rg-foot{border-top:1px solid var(--line);padding:10px 12px calc(12px + env(safe-area-inset-bottom));background:var(--card)}
.rg-clear{width:100%;border:1px dashed var(--line);background:transparent;color:var(--mute);border-radius:12px;padding:10px;font-weight:700;margin-bottom:8px} .rg-clear.sure{background:#FCEBEB;border-color:#E24B4A;color:#A32D2D}
.rg-total{display:flex;justify-content:space-between;align-items:baseline;margin:2px 4px 10px} .rg-total span{color:var(--mute);font-weight:700} .rg-total b{font-size:34px;font-weight:900}
.rg-acts{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.rg-acts .pos-btn.big{padding:20px 8px;font-size:19px;font-weight:900}
.rg-pack{background:#1D9E75 !important;color:#fff !important} .rg-hand{background:#0F6E56 !important;color:#fff !important}
.rg-modal{width:min(560px,94vw);margin:auto;background:var(--sheet);border-radius:22px;padding:20px;display:grid;gap:14px;align-self:center}
.rg-modal .mh{font-weight:900;font-size:18px;color:var(--mute);text-align:center} .rg-modal .mt{font-weight:900;font-size:44px;text-align:center}
.rg-paygrid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.rg-paygrid button{border:0;border-radius:18px;padding:28px 8px;font-size:20px;font-weight:900;color:#fff} .rg-paygrid button:active{transform:scale(.96)}
.pay-cash{background:#1D9E75} .pay-card{background:#185FA5} .pay-iris{background:#534AB7}
.pos-kpw:has(.rg-modal){align-items:center}
.rg-mbar,.rg-back{display:none}
@media (max-width:900px){
 .rg{grid-template-columns:1fr;height:100dvh}
 .rg-left{border-right:0;padding-bottom:76px}
 .rg.pane-order .rg-left{display:none} .rg.pane-menu .rg-right{display:none}
 .rg-right{height:100dvh}
 .rg-mbar{display:flex;position:fixed;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom));z-index:20;justify-content:space-between;align-items:center;gap:10px;border:0;border-radius:16px;padding:16px 18px;background:#1D9E75;color:#fff;font-size:16px;box-shadow:0 8px 24px rgba(0,0,0,.25)}
 .rg.pane-order .rg-mbar{display:none}
 .rg-back{display:block;margin:calc(8px + env(safe-area-inset-top)) 12px 0;align-self:flex-start;border:1px solid var(--line);background:var(--card);color:var(--txt);border-radius:12px;padding:10px 14px;font-weight:800}
 .rg-oh{padding-top:10px}
 .rg-modes{gap:6px;padding:calc(6px + env(safe-area-inset-top)) 6px 6px}
 .rg-modes button{padding:12px 4px;font-size:13px;border-radius:12px} .rg-modes .rg-out{width:40px;font-size:16px}
 .rg-cats{grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:6px;padding:8px} .rg-cats button{min-height:48px;font-size:14px}
 .pos-items.tiles{--tile:130px;gap:8px;padding:8px}
 .dv-board{grid-template-columns:1fr;padding:8px} .dv2{padding:8px} .dv2 .ob-kpis{grid-template-columns:1fr 1fr}
 .rg-l{grid-template-columns:minmax(0,1fr) auto 64px 32px;gap:6px} .rg-l .pos-step button{width:36px;height:36px}
 .rg-total b{font-size:28px}
 .rg-acts .pos-btn.big{padding:16px 6px;font-size:16px}
 .rg-paygrid{grid-template-columns:1fr} .rg-paygrid button{padding:18px}
 .rg-modal .mt{font-size:34px}
 .pl-acts{grid-template-columns:1fr 1fr} .pl-acts.two{grid-template-columns:1fr}
 .pl-row{padding:10px}
 .cf-grid{grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:8px;padding:8px}
}
@media (max-width:420px){.rg-modes button{font-size:12px}.pos-items.tiles{--tile:110px}}
.cfm-back{position:fixed;inset:0;z-index:70;background:rgba(20,16,30,.45);display:flex;align-items:center;justify-content:center;padding:16px;transition:padding .15s}
.cfm-back.kb{align-items:flex-start;padding-top:calc(12px + env(safe-area-inset-top))}
.cfm{width:min(760px,96vw);background:var(--card);color:var(--txt);border-radius:24px;padding:18px 20px;display:grid;gap:14px;box-shadow:0 20px 60px rgba(0,0,0,.25)}
.cfm-h{display:flex;justify-content:space-between;align-items:center;font-size:20px}
.cfm-type{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.cfm-type button{border:2px solid var(--line);background:var(--bg);border-radius:14px;padding:14px;font-weight:900;font-size:17px}
.cfm-type button.on{background:#FAECE7;border-color:#F0997B;color:#712B13}
.cfm-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.cfm-f{display:grid;gap:4px} .cfm-f.wide{grid-column:1/-1} .cfm-f span{font-size:13px;font-weight:800;color:var(--mute)}
.cfm-f input{width:100%;border:2px solid var(--line);background:var(--bg);color:var(--txt);border-radius:14px;padding:14px;font-size:18px;font-weight:700;caret-color:#D85A30}
.cfm-f.on input{border-color:#7F77DD;box-shadow:0 0 0 4px #EEEDFE;background:#fff}
.cfm-hist{font-size:13px;color:var(--mute);background:var(--bg);border-radius:12px;padding:8px 10px}
.cfm-acts{display:grid;grid-template-columns:1fr 1.4fr;gap:10px} .cfm-acts .pos-btn.big{padding:16px 8px}
.osk-wrap{position:fixed;left:0;right:0;bottom:0;z-index:71;display:flex;justify-content:center;padding:0 8px calc(8px + env(safe-area-inset-bottom))}
.osk{width:min(980px,100%);background:#FBF7F2;border-radius:24px 24px 18px 18px;padding:12px;display:grid;gap:8px;box-shadow:0 -10px 40px rgba(0,0,0,.18);user-select:none;-webkit-user-select:none}
.osk.num{width:min(380px,100%)}
.osk-row{display:flex;gap:7px;justify-content:center}
.osk-k{flex:1;max-width:84px;height:58px;border:0;border-radius:14px;background:hsl(var(--h,40) 80% 94%);color:hsl(var(--h,40) 45% 25%);font-size:22px;font-weight:800;box-shadow:0 3px 0 hsl(var(--h,40) 45% 78%);transition:transform 50ms}
.osk.num .osk-k{max-width:none;height:64px;font-size:26px}
.osk-k:active{transform:translateY(3px);box-shadow:none}
.osk-k.sh,.osk-k.ac{background:#FAEEDA;color:#633806;box-shadow:0 3px 0 #EF9F27} .osk-k.sh.on,.osk-k.ac.on{background:#EF9F27;color:#fff}
.osk-k.bs{background:#FAECE7;color:#993C1D;box-shadow:0 3px 0 #F0997B;max-width:110px}
.osk-row.last .osk-k{max-width:none;font-size:16px}
.osk-k.fn{flex:0 0 84px;background:#EEEDFE;color:#3C3489;box-shadow:0 3px 0 #AFA9EC} .osk-k.lang{flex:0 0 96px}
.osk-k.space{flex:4;background:#fff;color:#888;box-shadow:0 3px 0 #D3D1C7}
.osk-k.ok{flex:0 0 150px;background:#1D9E75;color:#fff;box-shadow:0 3px 0 #0F6E56;font-size:17px}
.rg-edit{margin-left:10px;border:1px solid var(--line);background:var(--card);color:var(--txt);border-radius:10px;padding:6px 10px;font-size:13px;font-weight:700}
@media (max-width:600px){.cfm-grid{grid-template-columns:1fr}.osk-k{height:48px;font-size:18px}.osk-k.ok{flex:0 0 110px}}
.dv-board{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px;padding:12px;align-content:start}
.dv-card{background:var(--card);border:2px solid #FAC775;border-radius:18px;padding:12px 14px;display:flex;flex-direction:column;gap:8px}
.dv-card.out{border-color:#85B7EB;background:color-mix(in srgb,#E6F1FB 55%,var(--card))} .dv-card.late{border-color:#F09595;box-shadow:0 0 0 3px #FCEBEB}
.dv-top{display:flex;justify-content:space-between;align-items:center;cursor:pointer;font-size:18px} .dv-age{font-weight:900;color:var(--mute)}
.dv-addr{font-weight:700;font-size:15px} .dv-addr span{color:var(--mute);font-weight:600} .dv-note{font-size:13px;color:#854F0B}
.dv-badges{display:flex;flex-wrap:wrap;gap:6px} .dv-badges span{font-size:11.5px;font-weight:900;border-radius:999px;padding:3px 9px}
.b-new{background:#FAEEDA;color:#633806} .b-kit{background:#FAECE7;color:#712B13} .b-out{background:#E6F1FB;color:#0C447C} .b-paid{background:#E1F5EE;color:#085041} .b-due{background:#F1EFE8;color:#444441}
.dv-items{display:grid;gap:3px;font-size:15px;cursor:default} .dv-items.clip{max-height:118px;overflow:hidden;cursor:pointer;-webkit-mask-image:linear-gradient(#000 70%,transparent);mask-image:linear-gradient(#000 70%,transparent)}
.dv-it.draft{color:#854F0B} .dv-it .lext{font-size:13px}
.dv-more{border:0;background:var(--bg);border-radius:10px;padding:6px;font-weight:800;color:var(--mute)}
.dv-foot{display:flex;align-items:center;gap:8px;margin-top:auto} .dv-tot{font-size:22px;font-weight:900;margin-right:auto}
.dv-go{background:#D85A30} .rg-reg{width:100%;background:#1D9E75;padding:20px 8px !important;font-size:19px !important;font-weight:900}
.rg-strip button.hold{background:#FAEEDA;border-color:#EF9F27;color:#633806} .rg-strip button.hold:disabled{opacity:.4}
.rg-strip button.pend{display:flex;align-items:center;gap:8px} .rg-strip button.pend.has{background:#EEEDFE;border-color:#AFA9EC;color:#3C3489}
.rg-strip button.pend i{font-style:normal;font-size:12px;background:#534AB7;color:#fff;border-radius:999px;padding:1px 8px}
.rg-curlbl{margin-left:auto;font-size:14px;color:var(--mute);white-space:nowrap}
.rg-modal.pl{width:min(900px,96vw);max-height:90dvh;grid-template-rows:auto 1fr auto}
.pl-list{overflow-y:auto;display:grid;gap:10px;align-content:start}
.pl-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 14px;align-items:center;border:2px solid var(--line);border-radius:16px;padding:12px 14px;background:var(--card)}
.pl-items{font-size:14px;color:var(--mute);margin-top:2px} .pl-tot{font-size:22px;font-weight:900}
.pl-acts{grid-column:1/-1;display:grid;grid-template-columns:1.2fr 1fr 1fr 1fr;gap:8px} .pl-acts .pos-btn{padding:14px 6px;font-weight:900;color:#fff} .pl-acts .pos-btn.ghost{color:var(--txt)}
.rg-hold{background:#E24B4A !important;color:#fff !important} .rg-hold.full{width:100%;margin-bottom:10px;padding:16px 8px !important;font-size:18px !important;font-weight:900}
.rg-modal.hold-m{align-self:flex-start;margin-top:calc(40px + env(safe-area-inset-top))} .pl-note{color:#854F0B}
.pos.th-black{--bg:#000;--card:#141414;--line:#2b2b2b;--txt:#f4f1ec;--mute:#a19d97;--acc:#5DCAA5;--x:#85B7EB;--sheet:#0b0b0b;--press:#242424}
.pos.th-black .pos-sheet{background:#111} .pos.th-black .pos-split .col.bill{background:#0b0b0b} .pos.th-black .pos-map{background:#0b0b0b}
.pos.th-black .pos-cats button.on,.pos.th-black .pos-tabs button.on,.pos.th-black .rg-modes button.on,.pos.th-black .cf-tabs button.on{background:#F4F1EC;border-color:#F4F1EC;color:#000}
.pos.th-black .cfm-f.on input{background:#1c1c1c;box-shadow:0 0 0 4px #3C3489} .pos.th-black .cfm{box-shadow:0 20px 60px rgba(0,0,0,.7)}
.pos.th-black .pos-toast{background:#1c1c1c;color:#fff} .pos.th-black .lnote{color:#FAC775} .pos.th-black .lext{color:#85B7EB} .pos.th-black .lpaid{color:#5DCAA5}
.pos.th-black .dv-card.out{background:#0c1a2a} .pos.th-black .dv-note,.pos.th-black .dv-it.draft,.pos.th-black .pl-note{color:#FAC775}
.pos.th-black .rg-strip button.on{background:#E1F5EE} .pos.th-black .rg-del:active{background:#3a1c1c}
.pos.th-black .rg-modes button{background:#141414}
.pl-acts.two{grid-template-columns:1fr 1fr} .pl-acts.two .pos-btn.ghost{color:var(--txt)} .pl-acts .pos-btn.danger{color:#fff}
.pl-row.ok{border-color:#5DCAA5} .pl-row.warn{border-color:#EF9F27} .pl-row.void{opacity:.55}
.pl-st{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px} .pl-st span{font-size:12px;font-weight:900;border-radius:999px;padding:3px 9px}
.rg-strip button.pend.hold{background:#FAEEDA;border-color:#EF9F27;color:#633806}
.x-close{background:#E24B4A !important;color:#fff !important;border:0 !important;font-weight:900}
.x-close.sq{width:44px;height:44px;border-radius:12px;font-size:20px;display:inline-flex;align-items:center;justify-content:center}
.rg-strip button.wtab{border-radius:12px 12px 4px 4px;border-bottom:3px solid var(--line);font-weight:800}
.rg-strip button.wtab.on{background:#E1F5EE;border:2px solid #5DCAA5;border-bottom:4px solid #1D9E75;color:#085041}
.tt-modal{width:min(760px,96vw);max-height:92vh;overflow:auto;text-align:left;background:#fff;color:#111827}
.tt-h{display:flex;align-items:center;gap:10px;margin-bottom:10px}.tt-h b{font-size:20px;flex:1}.tt-h span{font-weight:800;color:#b45309}
.tt-x{border:0;background:#f1f5f9;border-radius:10px;width:38px;height:38px;font-size:18px;cursor:pointer;color:#111827}
.tt-tabs{display:flex;gap:8px;margin-bottom:10px}.tt-tabs button{flex:1;padding:11px;border-radius:12px;border:2px solid #cbd5e1;background:#fff;font-weight:900;font-size:15px;cursor:pointer;color:#111827}
.tt-tabs button.on{background:#1d4ed8;border-color:#1d4ed8;color:#fff}.tt-tabs button.cx.on{background:#b91c1c;border-color:#b91c1c}
.tt-hint{font-size:13.5px;color:#475569;margin:2px 0 8px}.tt-hint .g{color:#15803d}.tt-hint .o{color:#b45309}
.tt-areas{display:flex;gap:6px;margin-bottom:8px}.tt-areas button{padding:7px 14px;border-radius:999px;border:1px solid #cbd5e1;background:#fff;font-weight:800;cursor:pointer;color:#111827}.tt-areas button.on{background:#111827;color:#fff}
.tt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px}
.tt-t{display:grid;gap:2px;padding:10px 6px;border-radius:12px;border:2px solid #cbd5e1;background:#fff;cursor:pointer;color:#111827;text-align:center}
.tt-t b{font-size:15px}.tt-t span{font-size:12px;color:#475569}
.tt-t.free{border-color:#86efac;background:#f0fdf4}.tt-t.open{border-color:#fdba74;background:#fff7ed}.tt-t.me{opacity:.45;cursor:default}
.tt-t.sel{outline:4px solid #1d4ed8;outline-offset:1px}
.tt-conf{margin-top:12px;padding:12px;border-radius:14px;font-size:15px;line-height:1.4}.tt-conf.g{background:#dcfce7}.tt-conf.o{background:#fff1e6}
.tt-warn{margin-top:6px;color:#b91c1c;font-weight:800;font-size:13.5px}
.tt-acts{display:grid;grid-template-columns:1fr 2fr;gap:8px;margin-top:10px}
.tt-round{border:1px solid #e5e7eb;border-radius:12px;margin-bottom:8px;overflow:hidden}
.tt-rh{display:flex;align-items:center;gap:8px;padding:8px 10px;background:#f8fafc;font-weight:800;font-size:13.5px}.tt-rh span{flex:1}
.tt-line{display:flex;align-items:center;gap:8px;padding:7px 10px;border-top:1px solid #f1f5f9;font-size:14px}.tt-line span:first-child{flex:1}.tt-line i{color:#64748b;font-size:12px}
.tt-cxb{border:0;border-radius:9px;padding:7px 10px;background:#fee2e2;color:#991b1b;font-weight:900;cursor:pointer;white-space:nowrap}.tt-cxb.sm{padding:5px 8px;font-size:12.5px}.tt-cxb:disabled{opacity:.4}
.tt-reasons{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 6px}.tt-reasons button{padding:6px 10px;border-radius:999px;border:1px solid #fca5a5;background:#fff;font-size:13px;cursor:pointer;color:#111827}.tt-reasons button.on{background:#b91c1c;color:#fff;border-color:#b91c1c}
.tt-in{width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid #cbd5e1;font-size:15px}
.rg-mini.tt-row button{font-weight:900}.rg-mini.tt-row button.cx,.tt-cxg{color:#b91c1c !important}
/* ===== Θέμα «Μπλε Pro» (σκούρο μπλε, μεγάλες κάρτες) ===== */
.pos.th-deep{--bg:#0a1020;--card:#141c2f;--line:#232e47;--txt:#eef2fb;--mute:#8b97b3;--acc:#4c7cf3;--x:#6d93ff;--sheet:#0e1628;--press:#1b2540;--ok:#4cc35a;font-family:Inter,"Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;background:var(--bg);color:var(--txt)}
.pos.th-deep .rg-left{background:var(--bg);border-right:1px solid var(--line)}
.pos.th-deep .rg-modes{background:#0d1426;border-bottom:1px solid var(--line)}
.pos.th-deep .rg-modes button{background:var(--card);border:1px solid var(--line);color:#c9d3ea;border-radius:14px;font-weight:800}
.pos.th-deep .rg-modes button.on{background:linear-gradient(180deg,#1f2f5c,#18264a);border-color:var(--acc);color:#fff;box-shadow:inset 0 0 0 1px rgba(76,124,243,.35)}
.pos.th-deep .rg-modes i{background:var(--acc)}
.pos.th-deep .rg-strip{border-bottom:1px solid var(--line)}
.pos.th-deep .rg-strip button{background:var(--card);border-color:var(--line);color:var(--txt)}
.pos.th-deep .rg-strip button.on,.pos.th-deep .rg-strip button.wtab.on{background:#1f2f5c;border:1px solid var(--acc);border-bottom:3px solid var(--acc);color:#fff}
.pos.th-deep .rg-strip button.hold,.pos.th-deep .rg-strip button.pend.hold{background:#2a2312;border-color:#a37a1c;color:#f5c451}
.pos.th-deep .rg-strip button.pend.has{background:#221f45;border-color:#6c63d9;color:#c9c4ff}
.pos.th-deep .rg-cats{grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;padding:14px;border-bottom:1px solid var(--line)}
.pos.th-deep .rg-cats button,.pos.th-deep .pos-cats button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:96px;border-radius:16px;border:1px solid var(--line);background:var(--card);color:#dfe6f6;font-weight:800;font-size:14.5px;text-transform:uppercase;letter-spacing:.02em;box-shadow:none;line-height:1.15;text-align:center}
.pos.th-deep .rg-cats button::before,.pos.th-deep .pos-cats button::before{content:attr(data-ic);font-size:28px;line-height:1;width:auto;height:auto;background:none;border-radius:0}
.pos.th-deep .rg-cats button.on,.pos.th-deep .pos-cats button.on{background:linear-gradient(180deg,#5b8cff,#3f6fe6);border-color:#7aa2ff;color:#fff;box-shadow:0 6px 18px rgba(76,124,243,.35)}
.pos.th-deep .pos-cats{gap:10px;padding:10px 12px}.pos.th-deep .pos-cats button{flex:none;min-width:110px;min-height:78px;font-size:12.5px}
.pos.th-deep .rg-search,.pos.th-deep .pos-search input{background:#111a2d;border:1px solid var(--line);color:var(--txt);border-radius:12px}
.pos.th-deep .pos-items.tiles{gap:14px;padding:14px}
.pos.th-deep .pos-tile,.pos.th-deep .pos-items.catc .pos-tile,.pos.th-deep .pos-items .pos-tile.pc{background:var(--card)!important;border:1px solid var(--line)!important;border-radius:16px;min-height:128px;box-shadow:0 1px 0 rgba(255,255,255,.02) inset}
.pos.th-deep .pos-tile .tmain{padding:16px 16px 14px;position:relative}
.pos.th-deep .pos-tile .in,.pos.th-deep .pos-items .pos-tile.pc .in{color:#f3f6fd!important;font-weight:800;font-size:15.5px;text-transform:uppercase;letter-spacing:.01em;padding-right:22px}
.pos.th-deep .pos-tile .tpr{width:100%;display:flex;justify-content:flex-end;align-items:flex-end}
.pos.th-deep .pos-tile .tl{display:none}
.pos.th-deep .pos-tile .ip,.pos.th-deep .pos-items.catc .pos-tile .ip,.pos.th-deep .pos-items .pos-tile.pc .ip{color:#fff!important;font-size:21px;font-weight:800;font-variant-numeric:tabular-nums}
.pos.th-deep .pos-tile::after{content:attr(data-c);position:absolute;left:16px;bottom:15px;font-size:11.5px;font-weight:700;color:#7f8bab;letter-spacing:.04em;max-width:45%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;pointer-events:none}
.pos.th-deep .pos-tile .tplus,.pos.th-deep .pos-items .pos-tile.pc .tplus{position:absolute;top:12px;right:12px;width:26px;height:26px;border:1px solid #2f3d60;border-radius:7px;background:#1b2747;color:#8fb0ff!important;font-size:15px;line-height:24px;padding:0}
.pos.th-deep .pos-tile.hasx .in{padding-right:34px}
.pos.th-deep .pos-tile.pc{border-left:5px solid var(--pc)!important}
.pos.th-deep .pos-tile .badge{background:var(--acc)}
.pos.th-deep .pos-tile.open{border-color:var(--acc)!important;box-shadow:0 0 0 2px rgba(76,124,243,.4)}
.pos.th-deep .pos-tile .tmain:active{background:#1b2540}
.pos.th-deep .rg-right{background:#0d1426;border-left:1px solid var(--line)}
.pos.th-deep .rg-oh{background:#0d1426;color:#fff;font-weight:800}
.pos.th-deep .rg-lines{padding:10px 12px}
.pos.th-deep .rg-l{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 12px;margin-bottom:10px}
.pos.th-deep .rg-l.sent{opacity:.8;border-style:dashed}
.pos.th-deep .rg-l,.pos.th-deep .rg-l.sent{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"nm pr" "st dl";row-gap:10px}
.pos.th-deep .rg-l .nm{grid-area:nm;font-size:15.5px}.pos.th-deep .rg-l .pr{grid-area:pr;align-self:start}
.pos.th-deep .rg-l .pos-step,.pos.th-deep .rg-l .q{grid-area:st;justify-self:start}.pos.th-deep .rg-l .rg-del{grid-area:dl;justify-self:end;background:transparent;border:0;font-size:18px}
.pos.th-deep .rg-l.sent .q::before{content:"× ";color:var(--mute)}
.pos.th-deep .rg-acts .pos-btn{display:flex;align-items:center;justify-content:center;text-align:center}
.pos.th-deep .rg-mini.tt-row button.cx,.pos.th-deep .tt-cxg{color:#f87171 !important}
.pos.th-deep .rg-l .nm{color:#f3f6fd}.pos.th-deep .rg-l .pr{color:#fff;font-size:16px}
.pos.th-deep .pos-step button{background:#1b2540;border:1px solid #2a3758;color:#dbe4ff;border-radius:10px}
.pos.th-deep .pos-step button.qn{background:transparent;border:0;color:#fff}
.pos.th-deep .rg-del{color:#8b97b3}
.pos.th-deep .rg-foot{background:#0d1426;border-top:1px solid var(--line)}
.pos.th-deep .rg-total b{color:#fff}
.pos.th-deep .rg-mini button{background:var(--card);border:1px solid var(--line);color:#dfe6f6;border-radius:12px}
.pos.th-deep .rg-acts .pos-btn{border-radius:14px}
.pos.th-deep .pos-btn.pay,.pos.th-deep .rg-acts .pos-btn.pay{background:var(--ok);color:#06210c}
.pos.th-deep .pos-btn.ghost{background:var(--card);border:1px solid var(--line);color:#dfe6f6}
.pos.th-deep .rg-acts .pos-btn.big.ghost:not(:disabled){background:linear-gradient(180deg,#5b8cff,#3f6fe6);border-color:#7aa2ff;color:#fff}
.pos.th-deep .cf-grid .pos-tbl,.pos.th-deep .pos-grid .pos-tbl{background:var(--card);border-color:var(--line)}
.depa-chips{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-top:6px}.depa-chips.sm{justify-content:flex-end;margin-top:4px}
.depa-chips span{font-size:11.5px;font-weight:900;color:#0f766e;letter-spacing:.04em}
.depa-chips i{font-style:normal;font-size:12.5px;font-weight:800;padding:2px 8px;border-radius:999px;background:#ccfbf1;color:#115e59;border:1px solid #5eead4;font-variant-numeric:tabular-nums}
.depa-chips i.wait{background:#fef3c7;color:#92400e;border-color:#fcd34d}
.le-btn{margin-top:6px;border:1px solid #93c5fd;background:#eff6ff;color:#1d4ed8;border-radius:10px;padding:6px 10px;font-weight:800;font-size:13px;cursor:pointer}
.le-nm{cursor:pointer}.le-tag{font-size:11.5px;font-weight:800;color:#2563eb;margin-left:4px}
.le-price{margin-top:6px;padding:10px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0}.le-price small{color:#64748b}
.le-row{display:flex;align-items:center;gap:8px;margin-top:6px}.le-row input{width:120px;padding:10px;border-radius:10px;border:1px solid #cbd5e1;font-size:18px;font-weight:800}
.le-disc{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.le-disc button{border:1px solid #fcd34d;background:#fffbeb;color:#92400e;border-radius:10px;padding:7px 12px;font-weight:900;cursor:pointer}.le-disc button.treat{border-color:#f9a8d4;background:#fdf2f8;color:#9d174d}
.le-row button{border:1px solid #cbd5e1;background:#fff;border-radius:10px;padding:8px 10px;font-weight:800;cursor:pointer;color:#111827}
.pay-warn{background:#fff7ed;border:2px solid #fb923c;border-radius:14px;padding:10px 12px;margin-bottom:10px;color:#7c2d12;display:grid;gap:3px;font-size:14px}.pay-warn b{font-size:15.5px}.pay-warn span{font-weight:700}
.pay-modes{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0}
.pos .pay-modes button{min-height:60px;border-radius:14px;font-size:18px;font-weight:900!important;cursor:pointer;background:#fff}
.pos .pay-modes .pm-cash{border:2px solid #16a34a;color:#15803d!important}.pos .pay-modes .pm-cash.on{background:#16a34a;color:#fff!important;box-shadow:0 4px 12px rgba(22,163,74,.35)}
.pos .pay-modes .pm-card{border:2px solid #2563eb;color:#1d4ed8!important}.pos .pay-modes .pm-card.on{background:#2563eb;color:#fff!important;box-shadow:0 4px 12px rgba(37,99,235,.35)}
.pos .pay-go{width:100%;min-height:66px;margin-top:10px;border:0;border-radius:16px;background:#16a34a;color:#fff!important;font-size:20px;font-weight:900!important;box-shadow:0 6px 16px rgba(22,163,74,.35);cursor:pointer}
.pos .pay-go.part{background:#0d9488;box-shadow:0 6px 16px rgba(13,148,136,.35)}.pos .pay-go:disabled{background:#cbd5e1;color:#64748b!important;box-shadow:none}
.pos .inv-open{width:100%;margin:6px 0;min-height:50px;border-radius:14px;border:2px dashed #d97706;background:#fffbeb;color:#92400e!important;font-weight:900!important;font-size:16px;cursor:pointer}
.inv-box{border:2px solid #d97706;background:#fffbeb;border-radius:14px;padding:10px;margin:6px 0;display:grid;gap:6px;text-align:left;color:#111827}
.inv-box input{background:#fff;color:#111827}
.pos .inv-x{border:1px solid #fca5a5;background:#fff;color:#b91c1c!important;border-radius:10px;padding:6px 10px;font-weight:800!important;cursor:pointer}
.pos .inv-find{flex:none;border:0;border-radius:10px;padding:0 14px;background:#d97706;color:#fff!important;font-weight:900!important;font-size:15px;cursor:pointer}.pos .inv-find:disabled{background:#fcd34d;color:#78350f!important}
.pos-tile.sold{opacity:.45;filter:grayscale(1)}.pos-tile.sold::before{content:"ΤΕΛΕΙΩΣΕ";position:absolute;z-index:3;top:50%;left:50%;transform:translate(-50%,-50%) rotate(-12deg);background:#dc2626;color:#fff;font-weight:900;font-size:13px;padding:3px 10px;border-radius:6px;letter-spacing:.05em;pointer-events:none}
.so-row{background:#fef2f2;border-radius:10px;margin-bottom:6px}.pos .so-back{border:0;border-radius:10px;padding:8px 12px;background:#16a34a;color:#fff!important;font-weight:900!important;cursor:pointer;white-space:nowrap}
.ready-wrap{position:fixed;top:calc(8px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:9998;display:grid;gap:6px;width:min(460px,94vw)}
.pos .ready-card{display:grid;gap:2px;text-align:left;border:0;border-radius:14px;padding:12px 14px;background:#16a34a;color:#fff!important;box-shadow:0 10px 24px rgba(0,0,0,.3);cursor:pointer;animation:rdy .35s ease-out}
.ready-card b{font-size:17px}.ready-card span{font-size:14px;font-weight:700}.ready-card small{opacity:.8;font-size:11.5px}@keyframes rdy{from{transform:translateY(-20px);opacity:0}}
.pos .fire-bar{display:flex;flex-direction:column;align-items:center;width:100%;margin:0 0 8px;border:0;border-radius:14px;padding:10px;background:linear-gradient(135deg,#ea580c,#dc2626);color:#fff!important;font-weight:900!important;font-size:17px;cursor:pointer;box-shadow:0 6px 16px rgba(234,88,12,.35)}
.fire-bar small{font-weight:700;font-size:12px;opacity:.9}
.held-tag{display:inline-block;margin:0 6px;padding:1px 7px;border-radius:999px;background:#ffedd5;color:#9a3412;font-size:11.5px;font-weight:900}
.pos .le-btn.hold{border-color:#fdba74;background:#fff7ed;color:#9a3412}.pos .le-btn.hold.on{background:#ea580c;color:#fff!important;border-color:#ea580c}
.pos .le-hold{width:100%;margin-bottom:10px;border:2px dashed #fdba74;background:#fff7ed;color:#9a3412!important;border-radius:12px;padding:10px;font-weight:900!important;cursor:pointer}.pos .le-hold.on{background:#ea580c;color:#fff!important;border-style:solid}
.pos .rg-modes .rg-kds{flex:0 0 auto;border:0;border-radius:12px;padding:0 14px;background:linear-gradient(135deg,#ea580c,#c2410c);color:#fff!important;font-weight:900!important;cursor:pointer;white-space:nowrap}
.rs-ask{max-width:440px}.rs-ask h3,.rs-list h3{margin:0 0 10px}
.rs-card{background:#f5f3ff;border:2px solid #c4b5fd;color:#4c1d95;border-radius:12px;padding:12px;margin-bottom:12px;font-size:16px}
.rs-n{font-size:13.5px;margin-top:4px;color:#6d28d9}
.pos .rs-yes{width:100%;border:0;border-radius:12px;padding:14px;background:#7c3aed;color:#fff!important;font-weight:900!important;font-size:16px;margin-bottom:8px;cursor:pointer}
.pos .rs-no{width:100%;border:2px solid var(--line);border-radius:12px;padding:12px;background:var(--bg);font-weight:800;margin-bottom:8px;cursor:pointer}
.rs-list{max-width:640px;max-height:86vh;overflow:auto}
.rs-row{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 12px;align-items:start;border:1px solid var(--line);border-left:5px solid #7c3aed;border-radius:12px;padding:10px 12px;margin-bottom:8px}
.rs-row.done{opacity:.55;border-left-color:#16a34a}.rs-row.late{border-left-color:#dc2626;background:rgba(220,38,38,.05)}
.rs-t{display:grid;text-align:center;min-width:58px}.rs-t b{font-size:19px}.rs-t small{opacity:.7}
.rs-m{min-width:0;display:grid;gap:3px;overflow-wrap:anywhere}.rs-nm{font-size:16px}.rs-ph{font-size:14px;font-weight:700;text-decoration:none;color:#2563eb;justify-self:start;background:rgba(37,99,235,.08);border-radius:8px;padding:2px 8px}.rs-tb{font-size:12.5px;opacity:.75}.rs-n{font-size:13px;color:#6d28d9;white-space:pre-wrap}
.rs-act{grid-column:1/-1;display:flex;gap:8px;align-items:stretch}.rs-act select{flex:1;min-width:0;border:1px solid var(--line);border-radius:10px;padding:10px;background:var(--bg);color:inherit;font-size:15px}.rs-ok{grid-column:1/-1}
.rs-list{width:min(640px,94vw);box-sizing:border-box;overflow-x:hidden}
.pos .rs-act button{border:0;border-radius:10px;padding:9px 12px;background:#7c3aed;color:#fff!important;font-weight:900!important;cursor:pointer}.pos .rs-act button:disabled{opacity:.4}
.rs-ok{color:#16a34a;font-weight:900}
.pos .rs-btn{background:#7c3aed!important;color:#fff!important;border-color:#7c3aed!important;font-weight:900!important}
.rs-badge{color:#6d28d9!important;font-weight:800}
.pos .cf-t.rsv{border-color:#a78bfa;background:#f5f3ff}
.pos .pos-tabs.two button.tb-menu{background:#e0ecff;border:2px solid #3b82f6;color:#1e3a8a}
.pos .pos-tabs.two button.tb-bill{background:#dcfce7;border:2px solid #22c55e;color:#14532d}
.pos .pos-tabs.two button.tb-menu.on{background:#2563eb;border-color:#2563eb;color:#fff}
.pos .pos-tabs.two button.tb-bill.on{background:#16a34a;border-color:#16a34a;color:#fff}
.pos .pos-top button.pos-ghost.tb-back{background:#fff7ed;border:2px solid #f97316;color:#9a3412;font-weight:800}
.pos:not(.light) .pos-tabs.two button.tb-menu:not(.on){background:#13254a;color:#bfdbfe} .pos:not(.light) .pos-tabs.two button.tb-bill:not(.on){background:#0f3d22;color:#bbf7d0}
.pos:not(.light) .pos-top button.pos-ghost.tb-back{background:#3b1d0a;color:#fed7aa}
.pos button.tc.tc-free{background:#dcfce7;border:2px solid #22c55e;color:#14532d}
.pos button.tc.tc-occ{background:#fee2e2;border:2px solid #ef4444;color:#7f1d1d}
.pos button.tc.tc-depa{background:#fef3c7;border:2px solid #f59e0b;color:#78350f;animation:tcpulse 1.6s ease-in-out infinite}
.pos button.tc.tc-free .tn,.pos button.tc.tc-free .tt,.pos button.tc.tc-free .tm,.pos button.tc.tc-free .n,.pos button.tc.tc-free .v,.pos button.tc.tc-free .m{color:#14532d}
.pos button.tc.tc-occ .tn,.pos button.tc.tc-occ .tt,.pos button.tc.tc-occ .tm,.pos button.tc.tc-occ .n,.pos button.tc.tc-occ .v,.pos button.tc.tc-occ .m{color:#7f1d1d}
.pos button.tc.tc-depa .tn,.pos button.tc.tc-depa .tt,.pos button.tc.tc-depa .tm,.pos button.tc.tc-depa .n,.pos button.tc.tc-depa .v,.pos button.tc.tc-depa .m{color:#78350f}
.pos button.tc .rs-badge{color:#6d28d9 !important}
.pos button.tc .tdepa{font-size:11.5px;font-weight:800;color:#92400e;background:#fde68a;border-radius:8px;padding:1px 6px}
.pos:not(.light) button.tc.tc-free{background:#0f3d22;border-color:#22c55e;color:#bbf7d0}
.pos:not(.light) button.tc.tc-occ{background:#4a1414;border-color:#ef4444;color:#fecaca}
.pos:not(.light) button.tc.tc-depa{background:#4a3505;border-color:#f59e0b;color:#fde68a}
.pos:not(.light) button.tc.tc-free *:not(.rs-badge){color:#bbf7d0} .pos:not(.light) button.tc.tc-occ *{color:#fecaca} .pos:not(.light) button.tc.tc-depa *:not(.tdepa){color:#fde68a}
.pos:not(.light) button.tc .rs-badge{color:#c4b5fd !important}
@keyframes tcpulse{0%,100%{box-shadow:0 0 0 0 rgba(245,158,11,.0)}50%{box-shadow:0 0 0 5px rgba(245,158,11,.35)}}
.pos .pend.plat{border-color:#00a3e0!important;color:#0369a1}.pos .pend.plat.has{background:#00a3e0!important;color:#fff!important;animation:rdy .5s}
.pl-modal{max-width:560px;max-height:88vh;overflow:auto}.pl-modal h3{margin:0 0 10px}
.pl-chips{display:flex;gap:8px;margin-bottom:10px}.pos .pl-chips button{flex:1;border:2px solid;border-radius:12px;padding:12px;background:var(--bg);font-weight:900!important;font-size:16px;cursor:pointer}.pos .pl-chips button.on{color:#fff!important}
.pl-row{display:flex;gap:8px}.pl-row label,.pl-n{flex:1;display:grid;gap:4px;font-size:12.5px;font-weight:800;margin-bottom:8px}
.pl-row input,.pl-n input{border:1px solid var(--line);border-radius:10px;padding:10px;font-size:15px;background:var(--bg);color:inherit}
.pos .pl-go{width:100%;border:0;border-radius:12px;padding:14px;background:#16a34a;color:#fff!important;font-weight:900!important;font-size:16px;cursor:pointer;margin:4px 0 12px}
.pl-inbox{border-top:1px solid var(--line);padding-top:10px;margin-bottom:10px;display:grid;gap:8px}
.pl-cap{border:1px solid var(--line);border-radius:10px;padding:8px}.pl-cap.on{border:2px solid #16a34a}
.pl-cap-h{display:flex;gap:8px;align-items:center;font-size:13px}.pl-cap-h span{font-weight:900}.pos .pl-cap-h button{margin-left:auto;border:0;border-radius:8px;padding:6px 10px;background:#0369a1;color:#fff!important;font-weight:800!important;cursor:pointer}.pos .pl-cap-h button.x{margin-left:0;background:#64748b}
.pl-cap pre{white-space:pre-wrap;font-size:11.5px;max-height:160px;overflow:auto;margin:6px 0 0;background:var(--bg);padding:6px;border-radius:8px}
.hb-bar{display:grid;gap:3px;margin:8px 10px;padding:10px 12px;border-radius:12px;background:#7f1d1d;color:#fff;font-weight:800;font-size:13.5px;cursor:pointer}.hb-bar small{opacity:.7;font-weight:600}
.pos .so-tg{background:#dc2626!important;border-color:#dc2626!important;color:#fff!important;font-weight:900!important}.pos .so-tg.back{background:#16a34a!important;border-color:#16a34a!important}
.so-lbl{background:#dc2626;color:#fff;border-radius:6px;padding:1px 8px;font-weight:900;font-size:12px}
.cv-modal{max-width:420px}.cv-modal h3{margin:0 0 12px}.cv-modal h3 small{font-weight:700;opacity:.6;margin-left:6px}
.cv-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.pos .cv-grid button{min-height:64px;border-radius:14px;border:2px solid var(--line);background:var(--bg);font-size:24px;font-weight:900!important;cursor:pointer}
.cv-row{display:flex;gap:8px;margin-top:10px}.cv-row input{flex:1;min-width:0;border:1px solid var(--line);border-radius:12px;padding:12px;font-size:18px;background:var(--bg);color:inherit}
.pos .cv-ok{border:0;border-radius:12px;padding:0 18px;background:#16a34a;color:#fff!important;font-weight:900!important}.pos .cv-skip{border:2px solid var(--line);border-radius:12px;padding:0 14px;background:var(--bg);font-weight:800}
.xm-wrap{z-index:60;align-items:center!important;justify-content:center!important;padding:2vh 0}.xmodal{width:min(680px,96vw);max-height:92dvh;overflow:auto;margin:auto;border-radius:18px}.xmodal .pos-xbox .xa{position:sticky;bottom:-12px;background:var(--card);padding:10px 0 4px;margin-top:4px;z-index:2;border-top:1px solid var(--line)}.xmodal .pos-xbox{box-shadow:0 20px 50px rgba(0,0,0,.35)}
.pos .pos-xbox.xs-big .pos-chips{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;flex-wrap:wrap;overflow:visible}
.pos .pos-xbox.xs-big .pos-chips button{min-height:64px;font-size:16px;font-weight:800;border-radius:14px;white-space:normal}
.pos .pos-xbox.xs-big .xa .pos-btn{min-height:56px;font-size:17px}
.pos .pos-xbox.xs-list .pos-chips{display:grid;grid-template-columns:1fr;gap:4px;overflow:visible}
.pos .pos-xbox.xs-list .pos-chips button{display:flex;justify-content:flex-start;align-items:center;gap:10px;border-radius:10px;min-height:46px;font-size:15px;text-align:left;white-space:normal}
.pos .pos-xbox.xs-list .pos-chips button::before{content:"";flex:none;width:20px;height:20px;border-radius:6px;border:2px solid currentColor;opacity:.6}
.pos .pos-xbox.xs-list .pos-chips button.on::before{content:"✓";display:grid;place-items:center;opacity:1;font-size:14px;font-weight:900}
.pos .pos-xbox.xs-compact .pos-chips button{min-height:30px;padding:4px 10px;font-size:13px}
.pos .pos-xbox.xs-compact{padding:8px 10px;gap:6px}
.pos .xg.xcol{background:hsl(var(--gh) 70% 97%);border:1.5px solid hsl(var(--gh) 55% 82%);border-radius:14px;padding:8px 10px 10px}
.pos .xg.xcol .xgh{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 8px;color:hsl(var(--gh) 60% 28%)!important;font-size:14px}
.pos .xg.xcol .xgh b{font-size:15px;font-weight:900;text-transform:uppercase;letter-spacing:.02em;border-left:5px solid hsl(var(--gh) 65% 50%);padding-left:7px}
.pos .xg.xcol .xgh i{font-style:normal;font-size:11.5px;font-weight:800;background:hsl(var(--gh) 60% 90%);color:hsl(var(--gh) 60% 30%);border-radius:999px;padding:2px 8px}
.pos .xg.xcol .xgh i.rq{background:#fee2e2;color:#b91c1c}
.pos .xg.xcol .pos-chips button{background:#fff;border:2px solid hsl(var(--gh) 50% 78%);color:#1f2937;display:inline-flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap}
.pos .xg.xcol .pos-chips button .xp{font-size:.82em;font-weight:900;background:hsl(var(--gh) 70% 92%);color:hsl(var(--gh) 65% 30%);border-radius:8px;padding:1px 6px}
.pos .xg.xcol .pos-chips button.on{background:hsl(var(--gh) 65% 45%);border-color:hsl(var(--gh) 65% 38%);color:#fff;box-shadow:0 2px 8px hsl(var(--gh) 60% 40% / .35)}
.pos .xg.xcol .pos-chips button.on .xon::before{content:"✓ ";font-weight:900}
.pos .xg.xcol .pos-chips button.on .xp{background:rgba(255,255,255,.25);color:#fff}
.pos:not(.light) .xg.xcol{background:hsl(var(--gh) 35% 14%);border-color:hsl(var(--gh) 40% 30%)}
.pos:not(.light) .xg.xcol .xgh{color:hsl(var(--gh) 70% 80%)!important}
.pos:not(.light) .xg.xcol .pos-chips button:not(.on){background:hsl(var(--gh) 30% 20%);border-color:hsl(var(--gh) 40% 38%);color:#e5e7eb}
.pos:not(.light) .xg.xcol .pos-chips button:not(.on) .xp{background:hsl(var(--gh) 40% 30%);color:hsl(var(--gh) 80% 85%)}
.pos .pos-xbox{gap:8px}
.term-pick{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0 10px;font-size:13px;font-weight:800}
.pos .term-pick button{border:2px solid #93c5fd;background:#eff6ff;color:#1d4ed8!important;border-radius:999px;padding:6px 12px;font-weight:800!important;cursor:pointer}.pos .term-pick button.on{background:#2563eb;color:#fff!important;border-color:#2563eb}
.test-banner{position:sticky;top:0;z-index:30;background:repeating-linear-gradient(45deg,#f59e0b,#f59e0b 12px,#fbbf24 12px,#fbbf24 24px);color:#111;font-weight:900;text-align:center;padding:5px 8px;font-size:13px}
.stuck-bar{display:grid;gap:6px;margin:6px 0;padding:8px 10px;border-radius:12px;background:#fef2f2;border:2px solid #fca5a5;color:#991b1b;font-size:13.5px}
.stuck-bar>div{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.pos .stuck-bar button{border:0;border-radius:10px;padding:8px 12px;background:#dc2626;color:#fff!important;font-weight:900!important;cursor:pointer}.pos .stuck-bar button.x{background:#64748b}
.dr-acts{display:grid;grid-template-columns:1fr 1.6fr;gap:10px;margin-top:6px}
.pos .dr-cx{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;min-height:64px;border:0;border-radius:16px;background:#dc2626;color:#fff!important;font-size:18px;font-weight:900!important;box-shadow:0 6px 16px rgba(220,38,38,.3);cursor:pointer}
.pos .dr-cx small{font-size:12px;font-weight:700;opacity:.9}.pos .dr-cx.sure{background:#7f1d1d;animation:drp .5s ease-in-out infinite alternate}
@keyframes drp{to{box-shadow:0 0 0 6px rgba(220,38,38,.35)}}
.pos .dr-cx:disabled{background:#cbd5e1;color:#64748b!important;box-shadow:none}
.pos .dr-go{min-height:64px;font-size:20px}
.rg-tact{position:relative}
.pos .rg-send,.pos .rg-more,.pos .rg-menu button{color:#fff!important;font-weight:900!important;font-family:inherit}
.pos .rg-send:disabled{color:#64748b!important}
.rg-tbar.m{grid-template-columns:1fr 104px}.rg-tbar.m>:only-child{grid-column:1/-1}.rg-tbar.m>.pos-btn{margin:0}
.rg-pay{min-height:64px;border:0;border-radius:16px;background:linear-gradient(135deg,#1d4ed8,#2563eb);color:#fff!important;font-size:20px;font-weight:900!important;box-shadow:0 6px 16px rgba(37,99,235,.35);cursor:pointer}
.rg-pay:disabled{background:#cbd5e1;color:#64748b!important;box-shadow:none}
.rg-send.m{width:100%;min-height:64px;font-size:19px}.rg-send.m span{font-weight:800;opacity:.9}
.pos-bar{z-index:20}
.rg-tbar{display:grid;grid-template-columns:1fr 128px;gap:10px}
.rg-send{display:flex;align-items:center;justify-content:center;gap:10px;min-height:68px;border:0;border-radius:16px;background:#16a34a;color:#fff;font-size:21px;font-weight:900;letter-spacing:.03em;box-shadow:0 6px 16px rgba(22,163,74,.35);cursor:pointer}
.rg-send i{font-style:normal;background:#fff;color:#15803d;border-radius:999px;padding:2px 10px;font-size:15px}
.rg-send:disabled{background:#cbd5e1;color:#64748b;box-shadow:none;cursor:default}
.rg-more{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:68px;border:0;border-radius:16px;background:#1e3a8a;color:#fff;font-size:24px;font-weight:900;cursor:pointer}
.rg-more span{font-size:12.5px;font-weight:800;letter-spacing:.02em}.rg-more.on{background:#111827}
.rg-menu-bg{position:fixed;inset:0;z-index:40;background:rgba(15,23,42,.25)}
.rg-menu{position:absolute;left:0;right:0;bottom:calc(100% + 10px);z-index:41;display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:12px;border-radius:18px;background:#fff;box-shadow:0 18px 40px rgba(15,23,42,.35)}
.rg-menu button{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:3px;min-height:74px;padding:10px 14px;border:0;border-radius:14px;color:#fff;font-size:17px;font-weight:900;text-align:left;cursor:pointer}
.rg-menu button small{font-size:12.5px;font-weight:700;opacity:.85}
.rg-menu button:disabled{opacity:.38;cursor:default}
.rg-menu .m-pay{grid-column:1/-1;min-height:84px;font-size:21px;background:linear-gradient(135deg,#1d4ed8,#2563eb)}
.rg-menu .m-bill{background:#d97706}.rg-menu .m-rep{background:#0f766e}.rg-menu .m-move{background:#7c3aed}.rg-menu .m-cx{background:#dc2626}
.x-cancel{background:#F7C1C1 !important;color:#791F1F !important;border:0 !important;font-weight:800}
.p-yes{background:#1D9E75 !important;color:#fff !important;font-size:20px !important} .p-no{background:#E24B4A !important;color:#fff !important;font-size:20px !important}
.rg-modal.term{text-align:center} .term-wait{display:flex;align-items:center;justify-content:center;gap:10px;font-weight:800;color:var(--mute)}
.term-dot{width:14px;height:14px;border-radius:50%;background:#378ADD;animation:termp 1s ease-in-out infinite} @keyframes termp{0%,100%{opacity:.25;transform:scale(.8)}50%{opacity:1;transform:scale(1.15)}}
.pos-toast.bad{border-color:var(--bad);background:#3a1c1c}

.rg-themes{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.rg-themes button{display:flex;align-items:center;gap:10px;min-height:56px;padding:8px 12px;border-radius:14px;border:2px solid var(--line);background:var(--card);color:var(--txt);font-weight:800;text-align:left}
.rg-themes button.on{border-color:var(--acc);box-shadow:0 0 0 3px color-mix(in srgb,var(--acc) 25%,transparent)}
.rg-themes i{flex:none;width:32px;height:32px;border-radius:10px;border:1px solid rgba(127,127,127,.35);display:flex;align-items:flex-end;justify-content:flex-end;padding:4px}
.rg-themes i b{width:12px;height:12px;border-radius:50%}
/* ---- Θέμα «Ψητοπωλείο» (χρώματα λογότυπου, Roboto Slab + Commissioner όπως το site) ---- */
.pos.th-taverna{--bg:#f6f2ea;--card:#ffffff;--line:#e6ded2;--txt:#2a2626;--mute:#6e6763;--acc:#b5502a;--x:#2d55a8;--sheet:#fffdf9;--press:#f1e8dc;--bad:#a3221a;--warn:#8a5a00;--ink:#2a2626;--slab:var(--nf-slab),'Roboto Slab',Georgia,serif;
  font-family:var(--nf-comm),'Commissioner',system-ui,sans-serif}
.pos.th-taverna .pos-logo,.pos.th-taverna .rg-oh b,.pos.th-taverna .rg-total b,.pos.th-taverna .cf-t .n,.pos.th-taverna .rg-modal .mt,.pos.th-taverna .dv-tot,.pos.th-taverna .pos-tile .ip,.pos.th-taverna .pos-table .tn,.pos.th-taverna .pos-mt .tn{font-family:var(--slab)}
.pos.th-taverna .rg-oh b{font-size:24px;font-weight:700} .pos.th-taverna .rg-total b{font-weight:700}
.pos.th-taverna .rg-modes{background:var(--ink);border-bottom:0}
.pos.th-taverna .rg-modes button{background:transparent;border:1px solid #4a4443;color:#f6f2ea;border-radius:12px;font-weight:800}
.pos.th-taverna .rg-modes button.on{background:#f6f2ea;border-color:#f6f2ea;color:var(--ink)} .pos.th-taverna .rg-modes i{background:var(--acc)}
.pos.th-taverna .rg-strip button{border-radius:10px}
.pos.th-taverna .rg-strip button.on{background:var(--ink);border:1px solid var(--ink);color:#f6f2ea} .pos.th-taverna .rg-strip button.add{border-color:var(--acc)}
.pos.th-taverna .rg-cats button{min-height:48px;border:1px solid var(--line);background:var(--card);color:var(--txt);font-weight:700;font-size:15px;border-radius:10px;display:flex;align-items:center;justify-content:center;gap:8px}
.pos.th-taverna .rg-cats button::before{content:"";flex:none;width:9px;height:9px;border-radius:50%;background:hsl(var(--h) 55% 42%)}
.pos.th-taverna .rg-cats button.on{background:var(--ink);border-color:var(--ink);color:#f6f2ea;box-shadow:none}
.pos.th-taverna .pos-cats button.on,.pos.th-taverna .pos-tabs button.on,.pos.th-taverna .cf-tabs button.on{background:var(--ink);border-color:var(--ink);color:#f6f2ea}
.pos.th-taverna .pos-tile,.pos.th-taverna .pos-items.catc .pos-tile{background:var(--card);border:1px solid var(--line);border-radius:14px}
.pos.th-taverna .pos-tile .tmain::before{content:"";width:22px;height:4px;border-radius:2px;background:hsl(var(--h) 55% 42%)}
.pos.th-taverna .pos-items.catc .pos-tile .in{color:var(--txt);font-weight:700} .pos.th-taverna .pos-items.catc .pos-tile .ip,.pos.th-taverna .pos-tile .ip{color:var(--txt);font-size:15px}
.pos.th-taverna .pos-tile:has(.badge){border:2px solid var(--acc)} .pos.th-taverna .pos-tile .badge{background:var(--acc)}
.pos.th-taverna .pos-tile.open{border-color:var(--x)}
.pos.th-taverna .cf-t{border-radius:14px}
.pos.th-taverna .cf-t.busy{background:#fbe3e1;border:2px solid #a3221a;color:var(--txt)} .pos.th-taverna .cf-t.busy .v{color:var(--txt)}
.pos.th-taverna .cf-t.draft{background:#fcefd2;border:2px solid #b07a12;color:#6b4600}
.pos.th-taverna .cf-t.paid{background:#e3f1e8;border:2px solid #2f7d4f;color:#1f5c38}
.pos.th-taverna .cf-t.free .v{color:#2f7d4f;font-weight:700}
.pos.th-taverna .cf-leg i.busy{background:#a3221a} .pos.th-taverna .cf-leg i.draft{background:#b07a12} .pos.th-taverna .cf-leg i.paid{background:#2f7d4f}
.pos.th-taverna .pos-table.st-busy,.pos.th-taverna .pos-mt.st-busy{background:#fbe3e1;border:2px solid #a3221a} .pos.th-taverna .st-busy .tn,.pos.th-taverna .st-busy .tt,.pos.th-taverna .st-busy .tm{color:#7a1a14}
.pos.th-taverna .pos-table.st-draft,.pos.th-taverna .pos-mt.st-draft{background:#fcefd2;border:2px solid #b07a12} .pos.th-taverna .st-draft .tn,.pos.th-taverna .st-draft .tt,.pos.th-taverna .st-draft .tm{color:#6b4600}
.pos.th-taverna .pos-table.st-paid,.pos.th-taverna .pos-mt.st-paid{background:#e3f1e8;border:2px solid #2f7d4f} .pos.th-taverna .st-paid .tn,.pos.th-taverna .st-paid .tt,.pos.th-taverna .st-paid .tm{color:#1f5c38}
.pos.th-taverna .rg-right{background:var(--card)}
.pos.th-taverna .rg-l:not(.sent){background:#fbe7d9;border-bottom:0;border-radius:10px;padding:8px 8px;margin:6px 0} .pos.th-taverna .rg-l:not(.sent) .pos-sub{color:#8e3c1e}
.pos.th-taverna .rg-l .pos-step button{background:var(--card)}
.pos.th-taverna .pos-btn{border-radius:12px} .pos.th-taverna .pos-btn.pay{background:var(--acc)}
.pos.th-taverna .pos-btn.ghost{background:var(--card);color:var(--txt);border:1px solid var(--line)}
.pos.th-taverna .rg-pack{background:#2f7d4f !important} .pos.th-taverna .rg-hand{background:var(--ink) !important}
.pos.th-taverna .dv-go{background:var(--acc)} .pos.th-taverna .dv-card{border:1px solid var(--line);border-radius:14px} .pos.th-taverna .dv-card.late{border:2px solid #a3221a;box-shadow:none}
.pos.th-taverna .dv-card.out{border-color:#9db4e0;background:#f3f6fc}
.pos.th-taverna .pos-toast{background:var(--ink);color:#f6f2ea}

/* ---- θέμα «Κάρτες»: κατηγορίες σε χρωματιστά chips, είδη σε λευκές κάρτες με τιμή & μπάρα κατηγορίας ---- */
.tpr{display:contents} .tl,.tcat{display:none}
.pos.th-cards{--bg:#eef1f6;--card:#ffffff;--line:#e2e6ee;--txt:#1c2230;--mute:#6b7385;--acc:#f28c18;--x:#7c3aed;--sheet:#ffffff;--press:#f4f6fa;--bad:#dc2626;--warn:#b45309}
.pos.th-cards .pos-cats,.pos.th-cards .rg-cats{display:flex;flex-wrap:wrap;gap:8px;padding:10px 12px}
.pos.th-cards .pos-cats{flex-wrap:nowrap;overflow-x:auto}
.pos.th-cards .pos-cats button,.pos.th-cards .rg-cats button{flex:none;min-height:38px;display:inline-flex;align-items:center;gap:7px;padding:7px 14px;border-radius:10px;background:#fff;border:2px solid hsl(var(--h) 62% 60%);color:#2a3142;font-weight:800;font-size:13px;text-transform:uppercase;letter-spacing:.02em;box-shadow:0 1px 2px rgba(20,30,50,.06)}
.pos.th-cards .pos-cats button::before,.pos.th-cards .rg-cats button::before{content:"";width:8px;height:8px;border-radius:50%;background:hsl(var(--h) 62% 50%);flex:none}
.pos.th-cards .pos-cats button.on,.pos.th-cards .rg-cats button.on{background:hsl(var(--h) 62% 52%);border-color:hsl(var(--h) 62% 52%);color:#fff;box-shadow:0 2px 8px hsl(var(--h) 60% 50% / .35)}
.pos.th-cards .pos-cats button.on::before,.pos.th-cards .rg-cats button.on::before{background:#fff}
.pos.th-cards .rg-search{flex:1 1 200px;min-height:38px}
.pos.th-cards .pos-items.tiles{--tile:168px;gap:12px;padding:12px}
.pos.th-cards .pos-tile,.pos.th-cards .pos-items.catc .pos-tile{background:#fff;border:1.5px solid hsl(var(--h) 70% 82%);border-radius:10px;box-shadow:0 2px 6px rgba(20,30,50,.07);min-height:112px;overflow:hidden}
.pos.th-cards .pos-tile .tmain{padding:10px 10px 0;gap:4px;justify-content:flex-start}
.pos.th-cards .pos-tile .in,.pos.th-cards .pos-items.catc .pos-tile .in{color:#1c2230;font-weight:900;font-size:13.5px;text-transform:uppercase;line-height:1.2;padding-right:22px;min-height:2.4em}
.pos.th-cards .tpr{display:flex;align-items:baseline;justify-content:space-between;width:100%;margin-top:auto}
.pos.th-cards .tl{display:inline;color:#8a91a1;font-size:12px}
.pos.th-cards .pos-tile .ip,.pos.th-cards .pos-items.catc .pos-tile .ip{color:#f28c18;font-weight:900;font-size:16px}
.pos.th-cards .tcat{display:block;align-self:stretch;margin:6px -10px 0;background:hsl(var(--h) 72% 52%);color:#fff;font-size:10.5px;font-weight:900;text-transform:uppercase;text-align:center;letter-spacing:.06em;padding:4px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pos.th-cards .pos-tile .tplus{position:absolute;top:6px;right:6px;width:24px;height:24px;border-radius:50%;border:0;background:#5b6b8a;color:#fff;font-size:15px;line-height:24px;padding:0;z-index:2}
.pos.th-cards .pos-tile .badge{top:6px;left:auto;right:34px;min-width:22px;height:22px;font-size:12px} .pos.th-cards .pos-tile:not(.hasx) .badge{right:6px} .pos.th-cards .pos-tile:has(.badge){border-color:var(--acc)}
.pos.th-cards .pos-tile.open{border-color:var(--x);box-shadow:0 0 0 2px rgba(124,58,237,.25)}
.pos.th-cards .pos-items.list .pos-tile{min-height:0} .pos.th-cards .pos-items.list .tcat{display:none} .pos.th-cards .pos-items.list .pos-tile .tmain{padding:12px} .pos.th-cards .pos-items.list .tpr{width:auto;margin:0 0 0 auto;gap:6px}
@media (max-width:900px){.pos-items.tiles.cols5,.pos-items.tiles.cols6,.pos-items.tiles.cols7,.pos-items.tiles.cols8{grid-template-columns:repeat(auto-fill,minmax(var(--tile,150px),1fr))} .pos.th-cards .pos-items.tiles{--tile:150px;gap:10px;padding:10px} .pos.th-cards .rg-cats{flex-wrap:nowrap;overflow-x:auto}}
@media (max-width:420px){.pos.th-cards .pos-items.tiles{grid-template-columns:1fr 1fr}}

.rg-paymode{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0 10px}
.rg-paymode button{display:flex;flex-direction:column;align-items:center;gap:2px;padding:12px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--txt);font-weight:800;font-size:15px}
.rg-paymode button small{font-weight:500;font-size:12px;color:var(--mute)} .rg-paymode button.on{background:var(--acc);border-color:var(--acc);color:#fff} .rg-paymode button.on small{color:rgba(255,255,255,.8)}
.rg-partlist{max-height:46vh;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:4px 10px;margin-bottom:8px}
.rg-pl{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)} .rg-pl:last-child{border-bottom:0} .rg-pl .pn{font-weight:700;min-width:0}
.rg-pl .pall{width:auto!important;padding:0 10px;font-size:13px!important;font-weight:700!important}
.rp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin:8px 0}
.pos-mini-acts{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:8px 12px 0}
.rg-mini{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px} .rg-mini button{padding:9px 6px;border-radius:9px;border:1px solid var(--line);background:var(--card);color:var(--txt);font-weight:800;font-size:14px}
/* ---- θέμα «Επίσημο»: πάνω στις «Κάρτες», ουδέτερα γκρι, λευκές κάρτες με λεπτή χρωματιστή λωρίδα, σκούρος τόνος ---- */
.pos.th-pro{--bg:#e9ecef;--card:#ffffff;--line:#d3d8de;--txt:#111827;--mute:#5f6875;--acc:#1f2937;--x:#334155;--sheet:#ffffff;--press:#eef1f4;font-family:"Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif}
.pos.th-pro .pos-cats button,.pos.th-pro .rg-cats button{border-radius:6px;border:1px solid var(--line);background:#f8f9fa;color:#1f2937;font-weight:600;letter-spacing:.01em;box-shadow:none;min-height:40px}
.pos.th-pro .pos-cats button::before,.pos.th-pro .rg-cats button::before{width:4px;height:16px;border-radius:2px;background:#94a3b8}
.pos.th-pro .pos-cats button.on,.pos.th-pro .rg-cats button.on{background:#1f2937;border-color:#1f2937;color:#fff;box-shadow:none}
.pos.th-pro .pos-cats button.on::before,.pos.th-pro .rg-cats button.on::before{background:#cbd5e1}
.pos.th-pro .pos-items.tiles{gap:8px;padding:10px}
.pos.th-pro .pos-tile,.pos.th-pro .pos-items.catc .pos-tile,.pos.th-pro .pos-items .pos-tile.pc{background:#fff!important;border:1px solid var(--line)!important;border-left:6px solid var(--pc,#94a3b8)!important;border-radius:6px;box-shadow:0 1px 2px rgba(17,24,39,.06);min-height:96px}
.pos.th-pro .pos-tile .in,.pos.th-pro .pos-items.catc .pos-tile .in,.pos.th-pro .pos-items .pos-tile.pc .in{color:#111827!important;font-weight:650;font-size:13.5px;text-transform:none;letter-spacing:0;min-height:2.5em}

.pos.th-pro .tl{display:none!important}
.pos.th-pro .pos-xbox .xa .pos-btn:not(.x-close),.pos.th-pro .pos-btn.pay,.pos.th-pro .pos-btn.big:not(.ghost):not(.x-cancel){background:#1f2937;color:#fff!important}
.pos.th-pro .pos-xbox .xa .pos-btn:disabled{opacity:.5}
.pos.th-pro .tpr{justify-content:flex-end}
.pos.th-pro .pos-tile .ip,.pos.th-pro .pos-items.catc .pos-tile .ip,.pos.th-pro .pos-items .pos-tile.pc .ip{color:#111827!important;font-weight:700;font-size:15px;font-variant-numeric:tabular-nums}
.pos.th-pro .pos-tile .tplus,.pos.th-pro .pos-items .pos-tile.pc .tplus{width:24px;height:24px;border-radius:4px;background:#f1f3f5;border:1px solid var(--line);color:#334155!important;font-size:15px;line-height:22px}
.pos.th-pro .pos-tile:has(.badge){border-color:#1f2937!important}
.pos.th-pro .pos-tile .badge{background:#1f2937;border-radius:4px}
.pos.th-pro .pos-tile .tmain:active,.pos.th-pro .pos-tile:active{background:#f1f3f5}
.pos.th-pro .pos-tile.open{border-color:#334155!important;box-shadow:0 0 0 2px rgba(51,65,85,.25)}
/* ===== Επίσημο σκούρο (th-pro + th-cards χωρίς light) ===== */
.pos.th-pro.th-prodark{--bg:#0f1419;--card:#1a2129;--line:#2c3540;--txt:#e5e7eb;--mute:#94a3b8;--acc:#3b82f6;--x:#94a3b8;--sheet:#161c23;--press:#222b35;color:var(--txt);background:var(--bg)}
.pos.th-prodark .pos-cats button,.pos.th-prodark .rg-cats button{background:hsl(var(--h,210) 30% 15%)!important;border:2px solid hsl(var(--h,210) 65% 55%)!important;color:hsl(var(--h,210) 80% 85%)!important}
.pos.th-prodark .pos-cats button::before,.pos.th-prodark .rg-cats button::before{background:hsl(var(--h,210) 70% 60%)!important}
.pos.th-prodark .pos-cats button.on,.pos.th-prodark .rg-cats button.on{background:hsl(var(--h,210) 65% 48%)!important;border-color:hsl(var(--h,210) 65% 48%)!important;color:#fff!important;box-shadow:0 2px 10px hsl(var(--h,210) 60% 45% / .45)!important}
.pos.th-prodark .pos-cats button.on::before,.pos.th-prodark .rg-cats button.on::before{background:#fff!important}
.pos.th-prodark .pos-tile,.pos.th-prodark .pos-items.catc .pos-tile,.pos.th-prodark .pos-items .pos-tile.pc{background:#1a2129!important;border-color:#2c3540!important;box-shadow:none}
.pos.th-prodark .pos-items.catc .pos-tile{background:hsl(var(--h,210) 30% 18%)!important;border-color:hsl(var(--h,210) 45% 32%)!important}
.pos.th-prodark .pos-tile .in,.pos.th-prodark .pos-items.catc .pos-tile .in,.pos.th-prodark .pos-items .pos-tile.pc .in,.pos.th-prodark .pos-tile .ip,.pos.th-prodark .pos-items.catc .pos-tile .ip,.pos.th-prodark .pos-items .pos-tile.pc .ip{color:#f1f5f9!important}
.pos.th-prodark .pos-tile.pc{--tx:#f1f5f9!important}
.pos.th-prodark .pos-tile .tplus,.pos.th-prodark .pos-items .pos-tile.pc .tplus{background:#2c3540;border-color:#3b4652;color:#e5e7eb!important}
.pos.th-prodark .pos-tile:has(.badge){border-color:#e5e7eb!important}
.pos.th-prodark .pos-tile .badge{background:#e5e7eb;color:#0f1419}
.pos.th-prodark .pos-tile .tmain:active,.pos.th-prodark .pos-tile:active{background:#222b35}
.pos.th-prodark .pos-tile.open{border-color:#94a3b8!important;box-shadow:0 0 0 2px rgba(148,163,184,.3)}
.pos.th-prodark .pos-xbox .xa .pos-btn:not(.x-close),.pos.th-prodark .pos-btn.pay,.pos.th-prodark .pos-btn.big:not(.ghost):not(.x-cancel){background:#e5e7eb;color:#0f1419!important}
.pos.th-prodark .tl{color:#94a3b8}
.pos.th-prodark input,.pos.th-prodark select,.pos.th-prodark textarea{background:#161c23;color:#e5e7eb;border-color:#2c3540}
.pos.th-prodark .rg-modal,.pos.th-prodark .pos-sheet{background:var(--sheet);color:var(--txt)}
.pos.th-prodark .pos-top .pos-top-tools button.on{background:#13254a;border-color:#3b82f6}
.pos .tk-head{position:sticky;top:0;z-index:6;background:var(--bg)}
.pos .tk-head .pos-top{position:static}
.pos .tk-head .pos-tabs{padding-top:6px;padding-bottom:6px}
.pos:not(.light) .pos-top button.pos-ghost.tb-back{background:var(--card)!important;border-color:#64748b!important;color:var(--txt)!important}
.pos.th-prodark .pos-cats button,.pos.th-prodark .rg-cats button{background:#1a2129!important}
.pos.th-prodark .pos-items.catc .pos-tile{background:#1a2129!important;border-color:#2c3540!important;border-left:6px solid hsl(var(--h,210) 65% 55%)!important}
/* Επίσημο σκούρο: ορατότητα επιλογών, μπάρες, χρώμα είδους από την καρτέλα του */
.pos.th-prodark .pos-chips button,.pos.th-prodark .pos-tabs button:not(.tb-menu):not(.tb-bill){background:#1a2129;border-color:#2c3540;color:#cbd5e1}
.pos.th-prodark .pos-chips button.on,.pos.th-prodark .pos-tabs button.on:not(.tb-menu):not(.tb-bill){background:#3b82f6!important;border-color:#3b82f6!important;color:#fff!important}
.pos.th-prodark .rg-send:disabled{background:#1a2129!important;border:1px solid #2c3540;color:#94a3b8!important}
.pos.th-prodark .pos-bar{background:linear-gradient(transparent,#0f1419 30%)}
.pos .pos-top .tb-back{white-space:nowrap}
.pos .pos-top .pos-sub{white-space:nowrap}
.pos.th-prodark .pos-items .pos-tile.pc,.pos.th-prodark .pos-items.catc .pos-tile.pc{background:color-mix(in srgb,var(--pc) 38%,#141a21)!important;border-color:color-mix(in srgb,var(--pc) 60%,#141a21)!important;border-left:6px solid var(--pc)!important}
.pos.th-prodark .pos-items .pos-tile.pc .tplus{background:rgba(0,0,0,.35);border-color:rgba(255,255,255,.18)}
/* Επίσημο λευκό: χρώματα ανά κατηγορία (ορίζονται στο διαχειριστικό) */
.pos.th-pro:not(.th-prodark) .pos-cats button,.pos.th-pro:not(.th-prodark) .rg-cats button{background:#fff!important;border:2px solid var(--cc,hsl(var(--h) 60% 55%))!important;color:#1f2937!important}
.pos.th-pro:not(.th-prodark) .pos-cats button::before,.pos.th-pro:not(.th-prodark) .rg-cats button::before{background:var(--cc,hsl(var(--h) 60% 50%))!important}
.pos.th-pro:not(.th-prodark) .pos-cats button.on,.pos.th-pro:not(.th-prodark) .rg-cats button.on{background:var(--cc,hsl(var(--h) 60% 48%))!important;border-color:var(--cc,hsl(var(--h) 60% 48%))!important;color:#fff!important;box-shadow:0 2px 8px rgba(0,0,0,.15)!important}
.pos.th-pro:not(.th-prodark) .pos-cats button.on::before,.pos.th-pro:not(.th-prodark) .rg-cats button.on::before{background:#fff!important}
.pos.th-pro:not(.th-prodark) .pos-items.catc .pos-tile:not(.pc){background:color-mix(in srgb,var(--cc,hsl(var(--h) 60% 50%)) 10%,#fff)!important;border-left:6px solid var(--cc,hsl(var(--h) 60% 50%))!important}
.pos.th-prodark .pos-cats button,.pos.th-prodark .rg-cats button{border-color:var(--cc,hsl(var(--h,210) 65% 55%))!important}
.pos.th-prodark .pos-cats button.on,.pos.th-prodark .rg-cats button.on{background:var(--cc,hsl(var(--h,210) 65% 48%))!important;border-color:var(--cc,hsl(var(--h,210) 65% 48%))!important}
.pos.th-prodark .pos-items.catc .pos-tile:not(.pc){border-left-color:var(--cc,hsl(var(--h,210) 65% 55%))!important}
/* Κατηγορίες σε 2 σειρές με μεγάλα κουμπιά (υπερισχύει των θεμάτων) */
.pos .rg-cats.two2{display:grid!important;grid-template-columns:repeat(var(--cols),minmax(0,1fr)) 56px!important;grid-template-rows:repeat(2,auto);grid-auto-flow:row;gap:10px!important;padding:10px 12px!important}
.pos .rg-cats.two2 button{min-height:78px!important;font-size:19px!important;padding:10px 8px!important;border-radius:16px!important;line-height:1.15;white-space:normal;word-break:break-word;display:flex;align-items:center;justify-content:center;text-align:center}
.pos.th-deep .rg-cats.two2 button{min-height:96px!important;flex-direction:column}
.pos .rg-cats.two2 .rg-search{grid-column:1/-1!important;font-size:16px}
.pos .rg-cats.two2 .rg-sbtn{grid-row:1/3!important;grid-column:-2/-1!important;min-width:52px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--txt);font-size:20px;cursor:pointer}
.pos .rg-cats.two2 .rg-sbtn.on{background:#3b82f6;border-color:#3b82f6;color:#fff}
.pos .rg-srow{padding:0 12px 8px}.pos .rg-srow .rg-search{width:100%;box-sizing:border-box}

/* Ποσότητες: μεγάλα − (κόκκινο) και + (πράσινο), καλάθι μπλε */
.pos .pos-step button:first-child:not(.qn),.pos .pos-step button.ps-p,.pos .pos-step button.del,.pos .pos-step button.rg-del{width:48px!important;height:48px!important;border-radius:12px!important;font-size:26px!important;font-weight:900!important;color:#fff!important;border:0!important;display:flex;align-items:center;justify-content:center;padding:0!important;box-shadow:0 2px 5px rgba(0,0,0,.18)}
.pos .pos-step button:first-child:not(.qn){background:#dc2626!important}
.pos .pos-step button.ps-p{background:#16a34a!important}
.pos .pos-step button.del,.pos .pos-step button.rg-del{background:#2563eb!important;font-size:22px!important}
.pos .pos-step button:active{transform:scale(.93)}
.pos .pos-step .qn{min-width:40px;font-size:19px!important;font-weight:900!important}
.pos .rg-l{grid-template-columns:minmax(0,1fr) auto 70px 32px}

/* τροποποιητές έξτρα (μωβ) */
.pos .xmods{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 8px;border-radius:12px;background:color-mix(in srgb,#7c3aed 8%,var(--card));border:1.5px dashed #a78bfa}
.pos .xmods span{font-weight:800;font-size:13px;opacity:.8}
.pos .xmods button{border:2px solid #8b5cf6;background:var(--card);color:var(--txt);border-radius:999px;padding:7px 14px;font-weight:900;font-size:14px;cursor:pointer}
.pos .xmods button.on{background:#7c3aed;border-color:#7c3aed;color:#fff!important}
.pos .xmods i{font-style:normal;font-size:12.5px;font-weight:700;color:#6d28d9}
.pos:not(.light) .xmods i{color:#c4b5fd}
.pos .xg.xcol .pos-chips button.on.xm{background:#6d28d9!important;border-color:#5b21b6!important;color:#fff!important}

/* αυτόματο χρώμα γραμμάτων: σκούρο φόντο → ανοιχτά γράμματα (και αντίστροφα) */
.pos.th-pro:not(.th-prodark) .pos-items .pos-tile.pc .in,.pos.th-pro:not(.th-prodark) .pos-items .pos-tile.pc .ip,.pos.th-pro:not(.th-prodark) .pos-items.catc .pos-tile.pc .in,.pos.th-pro:not(.th-prodark) .pos-items.catc .pos-tile.pc .ip{color:var(--tx,#111827)!important}
.pos .pos-cats button.on,.pos .rg-cats button.on{color:var(--ctx,#fff)!important}
.pos .pos-cats button.on::before,.pos .rg-cats button.on::before{background:var(--ctx,#fff)!important}

.pos .ex-stay{background:#16a34a!important;color:#fff!important;min-height:52px;font-size:17px}
.pos .ex-go{border:2px solid #ef4444!important;color:#b91c1c!important;background:#fff!important;min-height:52px;font-size:17px;font-weight:800}
.pos:not(.light) .ex-go{background:transparent!important;color:#fca5a5!important}
/* σκούρα κουμπιά → πάντα ανοιχτά γράμματα */
.pos .pos-btn:not(.ghost):not(.x-cancel):not(.x-close):not(.ex-go){color:#fff!important}

.pos button.tc.tc-draft{background:#fce7f3;border:2px solid #ec4899;color:#831843}
.pos button.tc.tc-draft .tn,.pos button.tc.tc-draft .tt,.pos button.tc.tc-draft .tm,.pos button.tc.tc-draft .n,.pos button.tc.tc-draft .v,.pos button.tc.tc-draft .m{color:#831843}
.pos:not(.light) button.tc.tc-draft{background:#4a1530;border-color:#ec4899;color:#fbcfe8}.pos:not(.light) button.tc.tc-draft *{color:#fbcfe8}
/* ===== Επαγγελματικά θέματα ταμείου (th-sk): Γραφίτης · Navy & χρυσό · Λευκό minimal · Σκούρο premium ===== */
.pos.th-pro.th-graphite{--bg:#f1f5f9;--card:#ffffff;--line:#e2e8f0;--txt:#0f172a;--mute:#64748b;--acc:#3b82f6;--sheet:#ffffff;--press:#eef2f7;--sk-bar:#1e293b;--sk-btx:#e2e8f0;--sk-acc:#3b82f6;--sk-atx:#fff;--sk-pay:#16a34a;--sk-ptx:#fff;--sk-tile:#fff;--sk-tl:#e2e8f0;--sk-tx:#0f172a;--sk-side:#ffffff;--sk-z1:#ffffff;--sk-z2:#f1f5f9}
.pos.th-pro.th-navygold{--bg:#f8f5ef;--card:#ffffff;--line:#e7dfcf;--txt:#0f2a4a;--mute:#6b7280;--acc:#b08d57;--sheet:#fffdf8;--press:#f3eee3;--sk-bar:#0f2a4a;--sk-btx:#f8f5ef;--sk-acc:#b08d57;--sk-atx:#0f2a4a;--sk-pay:#0f2a4a;--sk-ptx:#f8f5ef;--sk-tile:#fff;--sk-tl:#e7dfcf;--sk-tx:#0f2a4a;--sk-side:#fffdf8;--sk-z1:#fffdf8;--sk-z2:#f5efe2}
.pos.th-pro.th-minimal{--bg:#ffffff;--card:#ffffff;--line:#e5e7eb;--txt:#111827;--mute:#6b7280;--acc:#111827;--sheet:#ffffff;--press:#f3f4f6;--sk-bar:#ffffff;--sk-btx:#111827;--sk-acc:#111827;--sk-atx:#fff;--sk-pay:#111827;--sk-ptx:#fff;--sk-tile:#fafafa;--sk-tl:#e5e7eb;--sk-tx:#111827;--sk-side:#ffffff;--sk-z1:#ffffff;--sk-z2:#f6f7f8}
.pos.th-pro.th-prodark.th-premium{--bg:#111418;--card:#1b1f24;--line:#2a3038;--txt:#e5e7eb;--mute:#9aa3ad;--acc:#14b8a6;--sheet:#15191e;--press:#232830;--sk-bar:#0b0d10;--sk-btx:#e5e7eb;--sk-acc:#14b8a6;--sk-atx:#042f2e;--sk-pay:#14b8a6;--sk-ptx:#042f2e;--sk-tile:#1b1f24;--sk-tl:#2a3038;--sk-tx:#f1f5f9;--sk-side:#15191e;--sk-z1:#1b1f24;--sk-z2:#21262d}
.pos.th-sk .rg-modes{background:var(--sk-bar)!important;border-bottom:1px solid color-mix(in srgb,var(--sk-btx) 14%,var(--sk-bar))!important}
.pos.th-sk .rg-modes button{background:color-mix(in srgb,var(--sk-btx) 7%,var(--sk-bar))!important;border:1px solid color-mix(in srgb,var(--sk-btx) 22%,var(--sk-bar))!important;color:var(--sk-btx)!important;border-radius:10px}
.pos.th-sk .rg-modes button.on{background:var(--sk-acc)!important;border-color:var(--sk-acc)!important;color:var(--sk-atx)!important}
.pos.th-sk .rg-right{background:var(--sk-side)!important}
.pos.th-sk .rg-left,.pos.th-sk .rg-strip{border-color:var(--line)!important}
.pos.th-sk .pos-tile,.pos.th-sk .pos-items .pos-tile:not(.pc),.pos.th-sk .pos-items.catc .pos-tile:not(.pc){background:var(--sk-tile)!important;border:1px solid var(--sk-tl)!important;border-left:6px solid var(--cc,hsl(var(--h,210) 60% 52%))!important;box-shadow:0 1px 2px rgba(0,0,0,.05)}
.pos.th-sk .pos-tile:not(.pc) .in,.pos.th-sk .pos-tile:not(.pc) .ip{color:var(--sk-tx)!important}
.pos.th-sk .rg-pay,.pos.th-sk .pos-btn.pay,.pos.th-sk .pos-xbox .xa .pos-btn:not(.x-close),.pos.th-sk .pos-btn.big:not(.ghost):not(.x-cancel){background:var(--sk-pay)!important;color:var(--sk-ptx)!important;box-shadow:none!important}
.pos.th-sk .pos-chips button.on,.pos.th-sk .pos-tabs button.on:not(.tb-menu):not(.tb-bill){background:var(--sk-acc)!important;border-color:var(--sk-acc)!important;color:var(--sk-atx)!important}
.pos.th-sk .rg-lines .rg-l:nth-child(odd){background:var(--sk-z1)!important}
.pos.th-sk .rg-lines .rg-l:nth-child(even){background:var(--sk-z2)!important}
.pos.th-sk .rg-total b{color:var(--txt)}
.pos.th-sk .rg-strip button.on,.pos.th-sk .rg-strip button.wtab.on{background:color-mix(in srgb,var(--sk-acc) 14%,var(--card))!important;border-color:var(--sk-acc)!important;color:var(--txt)!important}
.pos.th-navygold .rg-total b,.pos.th-navygold .rg-curlbl{color:#0f2a4a}
.pos.th-navygold .rg-modes button.on{font-weight:900}
.pos.th-minimal .rg-modes{border-bottom:1px solid #e5e7eb!important}
.pos.th-minimal .pos-tile,.pos.th-minimal .pos-items .pos-tile:not(.pc){box-shadow:none!important}
.pos.th-premium .pos-tile .tplus{background:rgba(255,255,255,.06)}
.pos.th-premium .rg-send:disabled{background:#1b1f24!important;border-color:#2a3038!important}
.pos.th-premium .pos-bar{background:linear-gradient(transparent,#111418 30%)}
.ce-modal{max-width:640px}
.ce-cat{border:1px solid var(--line,#e5e7eb);border-radius:12px;padding:8px;margin-top:8px}
.ce-cat.off{opacity:.6;background:repeating-linear-gradient(45deg,transparent 0 8px,rgba(127,127,127,.08) 8px 16px)}
.ce-row{display:flex;align-items:center;gap:8px}
.ce-names{flex:1;display:flex;flex-direction:column;gap:4px;min-width:0}
.ce-names .tt-in{padding:7px 9px;font-size:14px}.ce-names .ce-short{font-size:13px;opacity:.9}
.pos .ce-exp{border:0;background:transparent;color:inherit;font-size:18px;width:28px;cursor:pointer}
.ce-meta{font-size:12px;opacity:.65;margin:4px 0 0 36px}
.ce-items{margin:6px 0 0 28px}
.ce-it.off span{opacity:.55;text-decoration:line-through}
.pos .ce-sw{border:0;border-radius:999px;padding:7px 12px;min-width:92px;font-weight:900!important;cursor:pointer;background:#e5e7eb;color:#374151!important;white-space:nowrap}
.pos .ce-sw.on{background:#16a34a;color:#fff!important}
.pos .ce-sw:disabled{opacity:.5}
.pos:not(.light) .ce-modal .tt-in{background:#161c23;color:#e5e7eb;border-color:#2c3540}
.pos:not(.light) .ce-sw:not(.on){background:#374151;color:#e5e7eb!important}
/* κουμπιά κατηγοριών & λειτουργιών: τα ονόματα να χωράνε (όχι κόψιμο στη μέση) */
@media (max-width:700px){.pos .rg-cats.two2{grid-template-columns:repeat(var(--cols),minmax(112px,1fr)) 56px!important;overflow-x:auto}.pos .rg-cats.two2 button{white-space:nowrap;word-break:normal}}
@media (max-width:820px){.pos .rg-modes button{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px!important;padding-left:4px;padding-right:4px}}
/* ===== Νέα διάταξη ταμείου (ui.lay2) ===== */
.rg.lay2 .rg-left{position:relative}
.rg.lay2 .rg-modes{align-items:stretch}
.rg.lay2 .rg-modes button:not(.rg-out):not(.rg-kds){padding:12px 8px;font-size:15px}
.rg.lay2 .rg-tbtn{font-size:22px!important}
.rg-tools{position:absolute;right:10px;top:64px;z-index:41;background:var(--sheet,#fff);color:var(--txt);border:1px solid var(--line);border-radius:14px;box-shadow:0 14px 40px rgba(0,0,0,.25);padding:8px;display:grid;grid-template-columns:1fr 1fr;gap:6px;width:min(360px,92vw)}
.rg-tools .tl-i{width:auto!important;height:auto!important;min-height:52px;display:flex!important;align-items:center;gap:8px;justify-content:flex-start!important;padding:8px 12px!important;border:1px solid var(--line)!important;border-radius:10px!important;background:var(--card)!important;color:var(--txt)!important;font-size:18px!important;flex:none}
.rg-tools .tl-i::after{content:attr(title);font-size:13px;font-weight:700}
.rg-tools .rg-kds.tl-i::after{content:""}
.rg-tools .tl-who{grid-column:1/-1;font-size:12px;opacity:.6;text-align:center;padding-top:2px}
.rg-body1{display:contents}
.rg-body2{flex:1;min-height:0;display:grid;grid-template-columns:168px minmax(0,1fr)}
.rg-main{min-width:0;overflow-y:auto}
.pos .rg-cats.vcol{display:flex!important;flex-direction:column;gap:6px!important;padding:8px!important;overflow-y:auto;border-right:1px solid var(--line);background:var(--card)}
.pos .rg-cats.vcol button{min-height:54px!important;font-size:15px!important;text-align:left;justify-content:flex-start;padding:8px 10px!important;border-radius:10px!important;white-space:normal;word-break:normal;line-height:1.15;flex:none}
.pos .rg-cats.vcol .rg-sbtn{order:-1;min-height:44px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--txt);font-size:16px;cursor:pointer}
.pos .rg-cats.vcol .rg-sbtn.on{background:#3b82f6;border-color:#3b82f6;color:#fff}
.rg-fav{display:flex;gap:6px;padding:8px 10px 0;overflow-x:auto;align-items:center}
.rg-fav span{font-size:12px;font-weight:800;opacity:.7;white-space:nowrap}
.pos .rg-fav button{flex:none;display:flex;flex-direction:column;align-items:flex-start;gap:2px;border:1px solid var(--line);border-left:5px solid var(--pc,var(--cc,hsl(var(--h,210) 60% 52%)));border-radius:8px;background:var(--card);color:var(--txt);padding:6px 10px;font-weight:700;font-size:13px;cursor:pointer;max-width:170px;text-align:left}
.pos .rg-fav button b{font-size:12px;opacity:.75}
.rg-status{display:flex;gap:6px;align-items:center;padding:6px 8px;border-top:1px solid var(--line);background:var(--card);overflow-x:auto;flex:none;position:sticky;bottom:0;z-index:5}
.pos .rg-status button{flex:none;border:1px solid var(--line);border-radius:999px;background:var(--bg);color:var(--txt);padding:6px 12px;font-weight:700;font-size:13px;cursor:pointer;white-space:nowrap}
.pos .rg-status .st-depa{background:#fef3c7;border-color:#f59e0b;color:#633806}
.pos .rg-status .st-park{background:#ede9fe;border-color:#a78bfa;color:#3c3489}
.rg-status .st-sp{flex:1}.rg-status .st-who{font-size:12px;opacity:.6;white-space:nowrap}
.rg.lay2 .rg-left{display:flex;flex-direction:column;overflow:hidden}
.rg.lay2 .rg-left>.cf-grid,.rg.lay2 .rg-left>.dv2,.rg.lay2 .rg-left>.pos-map{flex:1;overflow-y:auto}
/* δεξιά στήλη σαν απόδειξη */
.rg.lay2 .rg-oh b{font-size:20px;letter-spacing:.01em}
.rg.lay2 .rg-lines .rg-l{border-bottom:1px dashed var(--line);border-radius:0!important}
.rg.lay2 .rg-total{border-top:2px solid var(--txt);padding-top:8px;margin-top:4px}
.rg.lay2 .rg-total b{font-size:38px;font-variant-numeric:tabular-nums}
.rg-q2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.pos .rg-q2 button{min-height:76px;border:0;border-radius:14px;color:#fff!important;font-size:20px;font-weight:900!important;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;cursor:pointer}
.pos .rg-q2 button small{font-size:12px;font-weight:700;opacity:.9}
.pos .rg-q2 .q-cash{background:#16a34a}.pos .rg-q2 .q-card{background:#2563eb}
.pos .rg-q2 button:disabled{opacity:.45}
.rg-q3{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.pos .rg-q3 button{flex:1 1 45%;min-height:42px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--txt)!important;font-weight:700!important;font-size:13px;cursor:pointer}
.pos .rg-q3 button:disabled{opacity:.45}
.rg.lay2 .rg-tbar{grid-template-columns:1fr 92px 92px}
.pos .rg-tpay{border:0;border-radius:16px;background:#2563eb;color:#fff!important;font-size:22px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;cursor:pointer}
.pos .rg-tpay span{font-size:12px;font-weight:800}.pos .rg-tpay:disabled{opacity:.4}
@media (max-width:900px){.rg-body2{grid-template-columns:120px minmax(0,1fr)}.pos .rg-cats.vcol button{font-size:13px!important;min-height:46px!important}}
@media (max-width:700px){.rg-body2{display:flex;flex-direction:column}.pos .rg-cats.vcol{flex-direction:row;overflow-x:auto;border-right:0;border-bottom:1px solid var(--line)}.pos .rg-cats.vcol button{min-width:110px;text-align:center;justify-content:center}.rg.lay2 .rg-tbar{grid-template-columns:1fr 70px 70px}}
/* Έξτρα σε παράθυρο: τα κουμπιά πάντα ορατά & σταθερά κάτω, πιο μικρά κουμπιά επιλογών */
.pos .xmodal{overflow:hidden!important;display:flex;max-height:calc(100dvh - 16px)!important}
.pos .xmodal .pos-xbox{flex:1;min-height:0;max-height:calc(100dvh - 16px);overflow-y:auto;overscroll-behavior:contain;padding-bottom:0!important}
.pos .xmodal .pos-xbox .xh{position:sticky;top:-12px;z-index:3;background:var(--card);margin:-12px -14px 0;padding:12px 14px 6px}
.pos .xmodal .pos-xbox .xa{position:sticky!important;bottom:0!important;margin:0 -14px!important;padding:8px 14px calc(8px + env(safe-area-inset-bottom))!important;display:grid!important;grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:8px;box-shadow:0 -6px 14px rgba(0,0,0,.08)}
.pos .xmodal .pos-xbox .xa .pos-btn{min-height:52px!important;font-size:15px!important;padding:6px 8px!important;line-height:1.15;margin:0}
@media (max-width:700px){
 .xm-wrap{padding:8px 0!important}
 .pos .xmodal{width:96vw!important}
 .pos .xmodal .pos-xbox{padding:12px 10px 0!important;gap:8px!important}
 .pos .xmodal .pos-xbox .xh{margin:-12px -10px 0;padding:12px 10px 6px;font-size:15px}
 .pos .xmodal .pos-xbox .xa{margin:0 -10px!important;padding-left:10px!important;padding-right:10px!important}
 .pos .xmodal .xmods{padding:6px 8px!important;gap:6px!important;flex-wrap:nowrap!important;overflow-x:auto}
 .pos .xmodal .xmods span{font-size:12px}.pos .xmodal .xmods i{display:none}
 .pos .xmodal .xmods button{min-height:36px!important;padding:4px 12px!important;font-size:14px!important;flex:none}
 .pos .xmodal .xg.xcol{padding:6px 8px 8px!important}
 .pos .xmodal .xg.xcol .xgh{margin-bottom:6px}
 .pos .xmodal .pos-xbox .pos-chips{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:6px!important}
 .pos .xmodal .pos-xbox .pos-chips button{min-height:46px!important;font-size:13px!important;font-weight:800!important;padding:4px 4px!important;border-radius:10px!important;line-height:1.15;white-space:normal;gap:2px!important}
 .pos .xmodal .pos-xbox .pos-chips button .xp{font-size:11px!important;padding:0 4px!important}
}
/* Έξτρα v2: δωρεάν/χρέωση, τιμή στη γωνία, ποσότητα */
.pos .pos-chips .xsub{grid-column:1/-1;flex-basis:100%;font-size:11.5px;font-weight:900;text-transform:uppercase;letter-spacing:.04em;opacity:.7;margin:2px 0 -2px}
.pos .pos-chips button.xc2{position:relative;padding-top:14px!important;padding-bottom:8px!important}
.pos .pos-chips button.xc2 .xp2{position:absolute;top:3px;right:6px;font-size:11px;font-weight:800;opacity:.75;line-height:1}
.pos .pos-chips button.xc2.on .xp2{opacity:.95}
.pos .pos-chips button.xc2 .xq{position:absolute;top:-8px;left:-6px;background:#dc2626;color:#fff;border-radius:999px;font-size:12px;padding:1px 7px;box-shadow:0 0 0 2px var(--card)}
.pos .pos-chips button.xc2 .xdec{position:absolute;bottom:-8px;left:-6px;width:24px;height:24px;border-radius:50%;background:#fff;color:#b91c1c;border:2px solid #dc2626;font-weight:900;line-height:19px;font-size:16px;text-align:center}
/* lay2: κατηγορίες πάνω (ολόκληρα ονόματα) + χρωματιστά δευτερεύοντα κουμπιά πληρωμής */
.rg.lay2 .rg-body2{display:flex!important;flex-direction:column}
.pos .rg-cats.hrow{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:6px!important;padding:8px!important;border-bottom:1px solid var(--line);background:var(--card);flex:none;max-height:none;overflow:visible}
.pos .rg-cats.hrow button{min-height:48px!important;font-size:14px!important;padding:6px 8px!important;border-radius:10px!important;white-space:normal;word-break:normal;line-height:1.15;text-align:center}
.pos .rg-cats.hrow .rg-sbtn{min-height:48px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--txt);font-size:18px;cursor:pointer}
.pos .rg-cats.hrow .rg-sbtn.on{background:#3b82f6;border-color:#3b82f6;color:#fff}
.rg.lay2 .rg-main{flex:1;min-height:0}
.pos .rg-q3 button{border:0!important;color:#fff!important;min-height:48px!important;font-size:14px!important}
.pos .rg-q3 .q-hold{background:#d97706}
.pos .rg-q3 .q-inv{background:#7c3aed}
.pos .rg-q3 .q-hand{background:#0d9488}
.pos .rg-q3 .q-rc{background:#475569}
@media (max-width:700px){.pos .rg-cats.hrow{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:minmax(110px,max-content);overflow-x:auto}}
.rg-tsearch{flex:1 1 260px;min-width:160px;max-width:460px;position:relative;display:flex;align-items:center;margin:0 4px}
.pos .rg-tsearch input{width:100%;height:48px;border-radius:12px;border:1px solid color-mix(in srgb,var(--sk-btx,#94a3b8) 30%,transparent);background:var(--card);color:var(--txt);font-size:16px;padding:0 40px 0 14px;outline:none}
.pos .rg-tsearch input:focus{border-color:#3b82f6;box-shadow:0 0 0 3px rgba(59,130,246,.25)}
.pos .rg-tsearch button{position:absolute;right:6px;border:0;background:transparent;color:var(--txt);font-size:18px;cursor:pointer;width:32px;height:32px}
/* Κινητό: σε ΟΛΑ τα παράθυρα το περιεχόμενο κυλάει και τα κουμπιά ενεργειών μένουν σταθερά κάτω */
@media (max-width:760px){
 .pos .pos-kpw .rg-modal,.pos .pos-kpw .pos-kp{max-height:calc(100dvh - 12px);overflow-y:auto;overscroll-behavior:contain;align-content:start}
 .pos .rg-modal>:is(.rg-acts,.tt-acts,.pl-acts,.dr-acts,.cfm-acts,.cv-foot,.ob-acts,.fl-acts,.rg-foot),
 .pos .rg-modal>.pos-btn:last-child,.pos .rg-modal>.so-back:last-child{position:sticky;bottom:-20px;z-index:3;margin:0 -20px -20px!important;padding:10px 20px calc(10px + env(safe-area-inset-bottom))!important;background:var(--sheet);box-shadow:0 -8px 16px -8px rgba(0,0,0,.18)}
 .pos .rg-modal>.pos-btn:last-child,.pos .rg-modal>.so-back:last-child{width:calc(100% + 40px);border-radius:0!important}
 .pos .pos-kp>:is(.rg-acts,.tt-acts,.pl-acts,.dr-acts,.cfm-acts,.cv-foot,.ob-acts,.fl-acts),
 .pos .pos-kp>.pos-btn:last-child{position:sticky;bottom:calc(-16px - env(safe-area-inset-bottom));z-index:3;margin:0 -16px calc(-16px - env(safe-area-inset-bottom))!important;padding:10px 16px calc(10px + env(safe-area-inset-bottom))!important;background:var(--sheet);box-shadow:0 -8px 16px -8px rgba(0,0,0,.18)}
 .pos .pos-sheet{max-height:calc(100dvh - 12px)}
}
/* Έξτρα: η γραμμή «Τροποποίηση» και οι ομάδες δεν συμπιέζονται· τιμή στη γωνία χωρίς να πέφτει πάνω στο όνομα */
.pos .xmodal .pos-xbox{grid-auto-rows:max-content}
.pos .xmodal .pos-xbox>*{min-height:max-content}
.pos .xmodal .xmods{overflow-y:hidden}
.pos .xmodal .xmods button{height:auto!important;line-height:1.2}
@media (max-width:700px){.pos .xmodal .pos-xbox .pos-chips button.xc2{padding:19px 4px 6px!important}.pos .xmodal .pos-xbox .pos-chips button.xc2 .xp2{top:4px;right:6px;font-size:10.5px}}
/* παράθυρα: πάντα μέσα στο ορατό ύψος (χωρίς να κρύβονται κάτω από τη μπάρα του browser) */
.pos .pos-kpw{height:100dvh;bottom:auto}
/* Κινητό, λίστα τραπεζιών: 4 σε κάθε σειρά */
@media (max-width:640px){
 .pos .cf-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:6px!important;padding:8px 6px!important}
 .pos .cf-t{min-height:74px;padding:7px 6px;border-radius:11px;gap:2px}
 .pos .cf-t .n{font-size:15px} .pos .cf-t .v{font-size:12.5px} .pos .cf-t.free .v{font-size:11px} .pos .cf-t .m{font-size:10.5px}
 .pos .cf-t .tlock,.pos .cf-t .tdepa{font-size:10px;line-height:1.15}
}
/* Τροποποιητές: χωρίς τίτλο, σε 2η σειρά αν χρειαστεί (όχι κύλιση) */
.pos .xmodal .xmods{flex-wrap:wrap!important;overflow:visible!important}
.pos .xmodal .xmods button{flex:1 1 auto!important;min-width:0}
/* Κινητό, λίστα τραπεζιών (σερβιτόροι): 4 σε κάθε σειρά */
@media (max-width:640px){
 .pos .pos-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:6px!important;padding:6px!important}
 .pos .pos-grid .pos-table{min-height:70px!important;padding:7px 5px!important;border-radius:11px!important;gap:2px!important}
 .pos .pos-grid .pos-table .tn{font-size:15px!important} .pos .pos-grid .pos-table .tt{font-size:12.5px!important} .pos .pos-grid .pos-table .tm{font-size:10.5px!important;line-height:1.15}
 .pos .pos-grid .pos-table .tlock,.pos .pos-grid .pos-table .tdepa{font-size:10px!important;line-height:1.15}
}
.rg.full{grid-template-columns:1fr!important}.rg.full>.rg-right{display:none!important}
.pos .fv-seg{display:inline-flex;gap:4px}
.pos .f3-b{border:1px solid var(--line);background:var(--card);color:var(--txt);border-radius:10px;padding:7px 12px;font-weight:800;cursor:pointer}
.pos .f3-b.on{background:#3b82f6;border-color:#3b82f6;color:#fff}
/* Γραμμές παραγγελίας ταμείου: εναλλασσόμενες αποχρώσεις */
.pos .rg-lines{padding:4px 8px}
.pos .rg-lines .rg-l{padding:10px 8px;border-radius:10px;border-bottom:0;margin-bottom:3px}
.pos .rg-lines .rg-l:nth-child(odd){background:color-mix(in srgb,var(--txt) 4%,transparent)}
.pos .rg-lines .rg-l:nth-child(even){background:color-mix(in srgb,#3b82f6 9%,transparent)}
.pos.th-pro:not(.th-prodark) .rg-lines .rg-l:nth-child(odd){background:#ffffff}
.pos.th-pro:not(.th-prodark) .rg-lines .rg-l:nth-child(even){background:#eaf1fb}
.pos.th-prodark .rg-lines .rg-l:nth-child(odd){background:#1a2129}
.pos.th-prodark .rg-lines .rg-l:nth-child(even){background:#202a36}
.pos .rg-modes button:not(.rg-out):not(.rg-kds){min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:clamp(12px,1.15vw,17px)!important;padding-left:6px!important;padding-right:6px!important}
.pos .rg-modes button i{flex:none}
/* Τραπέζια (κινητό): νέα κεφαλίδα */
.pos .fl-head{position:sticky;top:0;z-index:6;background:var(--bg);border-bottom:1px solid var(--line)}
.pos .fl-head .fl-top{position:static;border-bottom:0;padding-bottom:6px}
.pos .fl-title b{font-size:20px}
.pos .fl-icons{display:flex;gap:8px}
.pos .fl-icons button{width:44px;height:44px;padding:0!important;border-radius:12px;font-size:19px;display:flex;align-items:center;justify-content:center}
.pos .fl-icons .fl-out{color:#dc2626!important;border-color:#fca5a5!important}
.pos .fl-acts{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:8px;padding:0 14px 10px}
.pos .fl-a{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:56px;min-width:0;overflow:hidden;padding:6px 4px;border-radius:14px;border:0;font-weight:900!important;font-size:14px;line-height:1.1;white-space:nowrap;text-overflow:ellipsis;color:#fff!important;cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,.15)}
.pos .fl-a i{font-style:normal;font-size:20px;line-height:1}
.pos .fl-a.pk{background:#ea580c}.pos .fl-a.ph{background:#2563eb}.pos .fl-a.kd{background:#7c3aed}
.pos .fl-a:active{transform:scale(.97)}
.pos .fl-orders{display:flex;gap:8px;overflow-x:auto;padding:10px 14px 0;scrollbar-width:none}
.pos .fl-orders button{flex:none;display:grid;text-align:left;gap:2px;min-width:150px;border-radius:12px;padding:8px 12px;border:2px solid #f97316;background:color-mix(in srgb,#f97316 10%,var(--card));color:var(--txt)}
.pos .fl-orders button.dl{border-color:#2563eb;background:color-mix(in srgb,#2563eb 10%,var(--card))}
.pos .fl-orders button b{font-size:15px}.pos .fl-orders button span{font-size:13px;opacity:.8}
/* Επίσημο σκούρο: «ΜΟΝΟ ΑΠΟΔΕΙΞΗ» και πληκτρολόγιο οθόνης */
.pos.th-prodark .pos-btn.pl-print{background:#475569!important;border:1px solid #64748b!important;color:#fff!important}
.pos.th-prodark .osk{background:#161c23;box-shadow:0 -10px 40px rgba(0,0,0,.6);border:1px solid #2c3540}
.pos.th-prodark .osk-k{background:hsl(var(--h,40) 22% 22%)!important;color:hsl(var(--h,40) 75% 88%)!important;box-shadow:0 3px 0 hsl(var(--h,40) 25% 12%)!important}
.pos.th-prodark .osk-k.sh,.pos.th-prodark .osk-k.ac{background:#3d2a08!important;color:#FAC775!important}
.pos.th-prodark .osk-k.sh.on,.pos.th-prodark .osk-k.ac.on{background:#EF9F27!important;color:#111!important}
.pos.th-prodark .osk-k.bs{background:#4a1d12!important;color:#fbb7a0!important}
.pos.th-prodark .osk-k.fn{background:#26234a!important;color:#c7c2ff!important}
.pos.th-prodark .osk-k.space{background:#2c3540!important;color:#cbd5e1!important}
.pos.th-prodark .osk-k.ok{background:#1D9E75!important;color:#fff!important}
/* «＋» στα είδη: μεγαλύτερο, στρογγυλό, με το χρώμα του είδους/κατηγορίας */
.pos.th-pro .pos-tile .tplus,.pos.th-pro .pos-items .pos-tile.pc .tplus,.pos.th-pro .pos-items.catc .pos-tile .tplus{width:46px!important;height:46px!important;border-radius:50%!important;border:2px solid rgba(255,255,255,.9)!important;background:var(--pc,var(--cc,hsl(var(--h,210) 60% 48%)))!important;color:transparent!important;font-size:0!important;font-weight:900!important;line-height:0!important;display:flex;align-items:center;justify-content:center;padding:0!important;box-shadow:0 2px 6px rgba(0,0,0,.25);top:6px;right:6px}
.pos.th-pro .pos-tile .in,.pos.th-pro .pos-items.catc .pos-tile .in,.pos.th-pro .pos-items .pos-tile.pc .in{padding-right:54px!important;box-sizing:border-box;overflow-wrap:anywhere}
.pos.th-pro .pos-tile .tplus,.pos.th-pro .pos-items .pos-tile.pc .tplus,.pos.th-pro .pos-items.catc .pos-tile .tplus{font-size:0!important;line-height:0!important;color:transparent!important;position:absolute}
.pos.th-pro .pos-tile .tplus::before,.pos.th-pro .pos-tile .tplus::after{content:""!important;position:absolute;left:50%;top:50%;width:22px;height:4px;margin:-2px 0 0 -11px;border-radius:2px;background:#fff}
.pos.th-pro .pos-tile .badge,.pos.th-pro .pos-tile:not(.hasx) .badge{top:14px!important;right:60px!important;left:auto!important;min-width:30px!important;height:30px!important;padding:0 8px!important;border-radius:15px!important;font-size:16px!important;font-weight:900!important;line-height:30px!important;z-index:3;background:#dc2626!important;color:#fff!important;box-shadow:0 2px 6px rgba(0,0,0,.25)}
.pos.th-pro .pos-tile:not(.hasx) .badge{right:10px!important}
.pos.th-pro .pos-tile .tplus::after{transform:rotate(90deg)}.pos.th-pro .pos-tile .tplus.op::after{display:none}
/* Επίσημο λευκό: τα είδη κρατούν το χρώμα από την καρτέλα τους */
.pos.th-pro:not(.th-prodark) .pos-items .pos-tile.pc,.pos.th-pro:not(.th-prodark) .pos-items.catc .pos-tile.pc{background:var(--pc)!important;border-color:color-mix(in srgb,var(--pc) 65%,#000)!important;border-left:6px solid color-mix(in srgb,var(--pc) 55%,#000)!important}
.pos.th-pro .pos-tile .tplus,.pos.th-pro .pos-items .pos-tile.pc .tplus,.pos.th-pro .pos-items.catc .pos-tile .tplus{background:color-mix(in srgb,var(--pc,var(--cc,hsl(var(--h,210) 60% 48%))) 55%,#1f2937)!important}
/* Κινητό: κατηγορίες σε μία σειρά, μικρά κουμπιά (οριζόντιο σύρσιμο) */
.pos .pos-cats.one1{display:flex!important;flex-wrap:nowrap!important;overflow-x:auto;gap:6px!important;padding:6px 10px!important;scrollbar-width:none}
.pos .pos-cats.one1::-webkit-scrollbar{display:none}
.pos .pos-cats.one1 button{flex:none!important;min-height:34px!important;min-width:0!important;font-size:13.5px!important;font-weight:800;padding:6px 12px!important;border-radius:999px!important;display:inline-flex!important;flex-direction:row!important;align-items:center;gap:5px;white-space:nowrap}
.pos.th-deep .pos-cats.one1 button::before{font-size:15px!important}
.pos .cv-modal{width:min(460px,94vw);box-sizing:border-box;overflow:hidden}
.pos .cv-modal .cv-grid{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:8px}
.pos .cv-modal .cv-grid button{min-width:0}
.pos .cv-modal .cv-row{display:flex;gap:8px}.pos .cv-modal .cv-row input{flex:1;min-width:0}
.pos .cv-foot{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}
.pos .cv-foot button{min-height:48px;border-radius:12px;font-weight:900!important;font-size:15px;cursor:pointer}
.pos .cv-foot .cv-cancel{background:#fee2e2;border:2px solid #ef4444;color:#b91c1c!important}
.pos .cv-foot .cv-skip{background:var(--card);border:2px solid var(--line);color:inherit}
.pos .pos-mh-row{display:flex;gap:6px;align-items:flex-start;padding:6px 10px 4px 0}
.pos .pos-top-tools{display:flex;gap:6px;margin:0 auto 0 8px}.pos .pos-top-tools button{width:42px;height:40px;padding:0!important;border-radius:10px;font-size:17px;display:flex;align-items:center;justify-content:center}.pos .pos-top-tools button.on{background:#e0ecff;border-color:#3b82f6}
.pos .pos-mh-row .pos-cats.one1{flex:1;min-width:0;padding:0 0 0 10px!important}
.pos .pos-cats.one1.rows2,.pos .pos-cats.one1.rows3{display:grid!important;grid-auto-flow:column;grid-auto-columns:max-content;grid-template-rows:repeat(2,auto);overflow-x:auto}
.pos .pos-cats.one1.rows3{grid-template-rows:repeat(3,auto)}
.pos .pos-mh-tools{display:grid;grid-auto-flow:column;grid-template-rows:repeat(2,34px);gap:6px;flex:none}
.pos .pos-mh-tools.rows1{grid-template-rows:34px}.pos .pos-mh-tools.rows3{grid-template-rows:repeat(3,34px)}
.pos .pos-mh-tools button{width:38px;height:34px;padding:0!important;min-height:0;border-radius:10px;font-size:16px;display:flex;align-items:center;justify-content:center}
.pos .pos-menuhead .pos-search{padding:6px 10px 0}
@media (max-width:700px){.pos .rg-cats.two2 button{min-height:60px!important;font-size:15px!important}}
`;

export default function MobilePos() { return <PosApp mode="mobile" />; }
