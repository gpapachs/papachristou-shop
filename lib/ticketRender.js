// Δελτία κουζίνας ως ΕΙΚΟΝΑ (για γραμματοσειρά Roboto στον θερμικό εκτυπωτή) — παραμετρικό πρότυπο.
// Διάταξη → SVG (Roboto) → resvg → ασπρόμαυρο raster → ESC/POS «GS v 0».
import path from "path";
import fs from "fs";
import M from "./robotoMetrics.json";

export const PRINT_DEFAULTS = {
  font: "roboto",          // roboto (εικόνα) | printer (γραμματοσειρά του εκτυπωτή, πιο γρήγορο)
  uppercase: true,         // κεφαλαία χωρίς τόνους
  table_size: 60,          // μέγεθος τραπεζιού
  header_size: 24,         // σερβιτόρος / γύρος / ώρα
  item_size: 36,           // είδη
  item_weight: "Black",    // Regular | Bold | Black
  extras_size: 28,
  notes_size: 28,
  item_gap: 16,            // κενό ανάμεσα στα είδη (px)
  show_waiter: true,
  show_round: true,
  show_time: true,
  show_date: false,
  show_prices: false,
  group_by_category: false, // είδη χωρισμένα ανά κατηγορία
  separators: true,
  header_text: "",
  footer_text: "",
  copies: 1,
  feed: 3,
};

const WIDTH = 576; // 80mm, 203 dpi
const PAD = 6;
const FAM = { Regular: "PPRegular", Bold: "PPBold", Black: "PPBlack" };
const STRIP = { ά: "α", έ: "ε", ή: "η", ί: "ι", ϊ: "ι", ΐ: "ι", ό: "ο", ύ: "υ", ϋ: "υ", ΰ: "υ", ώ: "ω", Ά: "Α", Έ: "Ε", Ή: "Η", Ί: "Ι", Ϊ: "Ι", Ό: "Ο", Ύ: "Υ", Ϋ: "Υ", Ώ: "Ω" };

const up = (s, t) => (t.uppercase ? String(s || "").replace(/[άέήίϊΐόύϋΰώΆΈΉΊΪΌΎΫΏ]/g, (c) => STRIP[c] || c).toLocaleUpperCase("el-GR") : String(s || ""));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function width(str, size, weight) {
  const m = M[weight] || M.Regular;
  let w = 0;
  for (const ch of str) w += m.w[ch] != null ? m.w[ch] : m.w["Ο"] || 600;
  return (w / m.upm) * size;
}
function wrap(str, size, weight, maxW) {
  const words = String(str).split(/\s+/).filter(Boolean);
  const lines = []; let cur = "";
  for (const wd of words) {
    const tryS = cur ? cur + " " + wd : wd;
    if (width(tryS, size, weight) <= maxW || !cur) cur = tryS;
    else { lines.push(cur); cur = wd; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}
const eur = (c) => (Number(c || 0) / 100).toFixed(2).replace(".", ",");

// Διάταξη δελτίου → λίστα στοιχείων με θέσεις
const PAYNAME = { cash: "ΜΕΤΡΗΤΑ", card: "ΚΑΡΤΑ", iris: "IRIS" };
// Φορολογικά παραστατικά κατά Α.1112/2025: απόδειξη λιανικής (11.1) και ΔΕΠΑ (8.6).
// Το QR τυπώνεται από τον εκτυπωτή (ESC/POS) στο τέλος· στην προεπισκόπηση μπαίνει πλαίσιο θέσης.
export const DEPA_NOTICE_EL = "ΤΟ ΠΑΡΟΝ ΕΙΝΑΙ ΠΛΗΡΟΦΟΡΙΑΚΟ ΣΤΟΙΧΕΙΟ ΚΑΙ ΔΕΝ ΑΠΟΤΕΛΕΙ ΝΟΜΙΜΗ ΦΟΡΟΛΟΓΙΚΗ ΑΠΟΔΕΙΞΗ/ΤΙΜΟΛΟΓΙΟ.";
export const DEPA_NOTICE_EN = "THE PRESENT DOCUMENT IS ISSUED ONLY FOR INFORMATION PURPOSES AND DOES NOT STAND FOR A VALID TAX RECEIPT/INVOICE.";
export const TX_FAIL_PROVIDER = "Απώλεια Διασύνδεσης Παρόχου – ΑΑΔΕ - Transmission Failure_2";
function layoutFiscal(job, tpl) {
  const t = { ...PRINT_DEFAULTS, ...(tpl || {}), uppercase: false };
  const b = job.body || {};
  const isDepa = job.kind === "depa";
  const els = [];
  let y = 8;
  const S = 26, SS = 22, XS = 19;
  const text = (s, size, weight = "Regular", opt = {}) => {
    const x0 = PAD + (opt.indent || 0), maxW = WIDTH - PAD - x0 - (opt.right || 0);
    for (const ln of wrap(String(s || ""), size, weight, maxW)) {
      y += size * 1.05;
      const w = width(ln, size, weight);
      const x = opt.align === "center" ? (WIDTH - w) / 2 : opt.align === "right" ? WIDTH - PAD - w : x0;
      els.push({ k: "t", x, y, s: ln, size, weight });
      y += size * 0.22;
    }
  };
  const lr = (l, r, size, weight = "Regular", rw8 = weight) => {
    const rw = width(r, size, rw8) + 12;
    const y0 = y; text(l, size, weight, { right: rw }); const y1 = y;
    els.push({ k: "t", x: WIDTH - PAD - width(r, size, rw8), y: y0 + size * 1.05, s: r, size, weight: rw8 });
    y = Math.max(y1, y0 + size * 1.27);
  };
  const cols = (vals, xs, size, weight = "Regular") => { // στήλες δεξιά στοιχισμένες στα xs
    y += size * 1.05;
    vals.forEach((v, i) => { const w = width(v, size, weight); els.push({ k: "t", x: i === 0 ? PAD : xs[i] - w, y, s: v, size, weight }); });
    y += size * 0.3;
  };
  const rule = (h = 2) => { y += 8; els.push({ k: "r", y, h }); y += h + 6; };

  const testBanner = () => { const y0 = y; text("ΔΟΚΙΜΑΣΤΙΚΗ ΕΚΤΥΠΩΣΗ · ΧΩΡΙΣ ΦΟΡΟΛΟΓΙΚΗ ΙΣΧΥ", XS, "Black", { align: "center" }); els.push({ k: "box", y0: y0 + 2, y1: y + 4 }); y += 8; };
  if (b.test) testBanner();
  if (b.copy) { const y0 = y; text("*** ΑΝΤΙΓΡΑΦΟ ***", S, "Black", { align: "center" }); els.push({ k: "box", y0: y0 + 2, y1: y + 4 }); y += 8; }
  // α–γ: στοιχεία εκδότη
  const is = b.issuer || {};
  if (is.title) text(is.title, 32, "Black", { align: "center" });
  if (is.name) text(is.name, is.title ? SS : 30, is.title ? "Bold" : "Black", { align: "center" });
  if (is.activity) text(is.activity, XS, "Regular", { align: "center" });
  if (is.address) text(is.address, XS, "Regular", { align: "center" });
  const ids = [is.afm && "ΑΦΜ " + is.afm, is.doy && "ΔΟΥ " + is.doy].filter(Boolean).join(" · ");
  if (ids) text(ids, XS, "Bold", { align: "center" });
  else text("ΑΦΜ —  (συμπληρώστε στις Ρυθμίσεις POS)", XS, "Regular", { align: "center" });
  if (is.phone) text("Τηλ. " + is.phone, XS, "Regular", { align: "center" });
  rule();

  // δ–στ: τύπος, σειρά/αριθμός, ημερομηνία & ώρα (η ώρα με έντονα)
  text(isDepa ? "8.6 ΔΕΛΤΙΟ ΠΑΡΑΓΓΕΛΙΑΣ ΕΣΤΙΑΣΗΣ" : b.doc === "1.1" ? "1.1 ΤΙΜΟΛΟΓΙΟ ΠΩΛΗΣΗΣ" : "11.1 ΑΠΟΔΕΙΞΗ ΛΙΑΝΙΚΗΣ ΠΩΛΗΣΗΣ", isDepa ? 25 : S, "Black", { align: "center" });
  const when = new Date(b.at || Date.now());
  const dt = when.toLocaleDateString("el-GR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Athens" });
  const tm = when.toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Europe/Athens" });
  lr("Σειρά " + (b.series || "—") + "   Αρ. " + (b.num != null ? b.num : "—"), "", SS, "Bold");
  lr("Ημ/νία " + dt, "Ώρα " + tm, SS, "Regular", "Black");
  if (b.otype) { const y0 = y; text(b.otype, SS, "Black", { align: "center" }); els.push({ k: "box", y0: y0 + 2, y1: y + 4 }); y += 6; }
  if (b.cancel) {
    y += 4; const y0 = y; text("ΑΚΥΡΩΤΙΚΟ ΔΕΛΤΙΟ", S + 4, "Black", { align: "center" }); els.push({ k: "box", y0: y0 + 2, y1: y + 4 }); y += 8;
    if (b.cancels) text("Ακυρώνει ΜΑΡΚ " + b.cancels, XS, "Bold", { align: "center" });
    if (b.reason) text("Λόγος: " + b.reason, XS, "Regular", { align: "center" });
  }
  if (isDepa) lr("Α/Α Τραπεζιού", String(b.table || "—"), S, "Bold", "Black");
  else if (b.table) text(b.table, XS, "Regular");
  if (b.waiter) text("Σερβιτόρος: " + b.waiter, XS, "Regular");
  if (b.buyer) {
    rule();
    text("ΣΤΟΙΧΕΙΑ ΠΕΛΑΤΗ", XS, "Black");
    text(b.buyer.name, SS, "Bold");
    text("ΑΦΜ " + b.buyer.vat + (b.buyer.doy ? " · ΔΟΥ " + b.buyer.doy : ""), XS, "Bold");
    if (b.buyer.activity) text(b.buyer.activity, XS - 1, "Regular");
    const addr = [[b.buyer.street, b.buyer.number].filter(Boolean).join(" "), b.buyer.postal_code, b.buyer.city].filter(Boolean).join(", ");
    if (addr) text(addr, XS - 1, "Regular");
  }
  rule();

  // ζ–η: είδη & ποσότητες (στο ΔΕΠΑ χωρίς αξίες γραμμής, ώστε να μη σχηματίζεται σύνολο)
  if (b.old) text("(δελτίο προ αναβάθμισης — χωρίς αναλυτικά στοιχεία)", XS, "Regular");
  for (const l of b.lines || []) {
    if (isDepa) lr(`${b.cancel ? "− " : ""}${l.qty} x ${l.name}`, `ΦΠΑ ${l.vat}%`, SS, "Regular");
    else {
      lr(`${l.qty} x ${l.name}`, eur(l.qty * l.price_cents), SS + 2, "Regular");
      const g = l.qty * l.price_cents, n = Math.round(g / (1 + (Number(l.vat) || 0) / 100));
      text(`${l.qty} x ${eur(l.price_cents)} · Καθ. ${eur(n)} · ΦΠΑ ${l.vat}% ${eur(g - n)}`, XS - 1, "Bold", { indent: 24 });
    }
  }
  rule();
  if (!isDepa) {
    lr("ΣΥΝΟΛΟ", eur(b.total_cents) + " €", 40, "Black");
    y += 4;
    { const y0 = y; text("ΠΛΗΡΩΜΗ: " + (PAYNAME[b.payment] || b.payment || ""), SS + 2, "Black", { align: "center" }); els.push({ k: "box", y0: y0 + 2, y1: y + 4 }); y += 6; }
    if (b.card) text("Κάρτα " + b.card + (b.txn ? " · Συναλλ. " + b.txn : ""), XS, "Regular");
    rule();
  }

  // θ–ι: καθαρές αξίες & ΦΠΑ ανά συντελεστή
  // (στο ΔΕΠΑ ΚΑΜΙΑ αξία — ούτε ανάλυση ΦΠΑ, ώστε να μη σχηματίζεται σύνολο)
  if (!isDepa) {
    const v = b.vat || {};
    const X = [0, 250, 410, WIDTH - PAD];
    text("ΑΝΑΛΥΣΗ ΦΠΑ", XS, "Black");
    cols(["ΦΠΑ %", "Καθαρή", "ΦΠΑ", "Σύνολο"], X, XS, "Bold");
    for (const r of Object.keys(v).sort((a, c) => a - c)) cols([r + "%", eur(v[r].net), eur(v[r].vat), eur(v[r].gross)], X, XS, "Bold");
    const tn = Object.values(v).reduce((a, x) => a + x.net, 0), tv = Object.values(v).reduce((a, x) => a + x.vat, 0);
    cols(["Σύνολα", eur(tn), eur(tv), eur(tn + tv)], X, XS, "Black");
    rule();
  }

  if (isDepa) {
    text(DEPA_NOTICE_EL, XS, "Black", { align: "center" });
    y += 2;
    text(DEPA_NOTICE_EN, XS - 2, "Bold", { align: "center" });
    rule();
  }

  // στοιχεία ηλεκτρονικής έκδοσης (Αρ. 7 παρ. 5-6)
  if (b.mark) text("ΜΑΡΚ " + b.mark, SS, "Black", { align: "center" });
  else text(TX_FAIL_PROVIDER, XS, "Bold", { align: "center" });
  if (b.uid) { text("Αναγνωριστικό Παραστατικού (UID)", XS - 2, "Regular", { align: "center" }); text(b.uid, XS - 2, "Bold", { align: "center" }); }
  if (b.auth) { text("Κωδικός Αυθεντικοποίησης", XS - 2, "Regular", { align: "center" }); text(b.auth, XS - 2, "Bold", { align: "center" }); }
  const pv = b.provider || {};
  y += 4;
  text("Πάροχος Ηλ. Έκδοσης: " + (pv.name || "WRAPP AE") + (pv.url ? " · " + pv.url : ""), XS - 2, "Regular", { align: "center" });
  text("Αρ. Άδειας ΥΠΑΗΕΣ: " + (pv.license || "—"), XS - 2, "Regular", { align: "center" });
  if (!isDepa && b.footer) { y += 6; text(b.footer, S, "Bold", { align: "center" }); }
  if (b.test) { y += 6; testBanner(); }
  if (job.preview && b.qr) { // θέση QR στην προεπισκόπηση
    y += 10; const sz = 170, x0 = (WIDTH - sz) / 2;
    els.push({ k: "qrbox", x: x0, y, s: sz }); y += sz;
    text("QR ΑΑΔΕ (τυπώνεται από τον εκτυπωτή)", XS - 4, "Regular", { align: "center" });
  }
  y += 8;
  return { els, height: Math.ceil(y), tpl: t };
}
const layoutReceipt = layoutFiscal;

// Αναφορές ταμείου (Χ / Ζ): τίτλος, ενότητες με γραμμές «αριστερά ... δεξιά»
function layoutReport(job) {
  const b = job.body || {};
  const els = [];
  let y = 8;
  const text = (s, size, weight = "Regular", opt = {}) => {
    for (const ln of wrap(String(s || ""), size, weight, WIDTH - 2 * PAD - (opt.right || 0))) {
      y += size * 1.05;
      const w = width(ln, size, weight);
      const x = opt.align === "center" ? (WIDTH - w) / 2 : opt.align === "right" ? WIDTH - PAD - w : PAD;
      els.push({ k: "t", x, y, s: ln, size, weight });
      y += size * 0.22;
    }
  };
  const row = (l, r, size = 24, weight = "Bold") => {
    const rw = width(r, size, weight);
    const lines = wrap(String(l || ""), size, weight, WIDTH - 2 * PAD - rw - 12);
    lines.forEach((ln, i) => {
      y += size * 1.05;
      els.push({ k: "t", x: PAD, y, s: ln, size, weight });
      if (i === lines.length - 1) els.push({ k: "t", x: WIDTH - PAD - rw, y, s: r, size, weight });
      y += size * 0.22;
    });
  };
  const rule = () => { y += 8; els.push({ k: "r", y, h: 3 }); y += 9; };
  text(b.title, 38, "Black", { align: "center" });
  if (b.sub) text(b.sub, 24, "Bold", { align: "center" });
  for (const sec of b.sections || []) {
    rule();
    text(sec.h, 26, "Black");
    for (const [l, r] of sec.rows || []) row(l, r);
  }
  rule();
  const when = new Date(b.at || Date.now()).toLocaleString("el-GR", { timeZone: "Europe/Athens" });
  text(`Εκτύπωση: ${when}${b.waiter ? " · " + b.waiter : ""}`, 20, "Regular", { align: "center" });
  y += 10;
  return { els, height: Math.ceil(y), tpl: { ...PRINT_DEFAULTS } };
}

export function layoutTicket(job, tpl) {
  if (job.kind === "receipt" || job.kind === "depa") return layoutFiscal(job, tpl);
  if (job.kind === "report") return layoutReport(job);
  const t = { ...PRINT_DEFAULTS, ...(tpl || {}) };
  const body = job.body || {};
  const els = [];
  let y = 8;
  const text = (s, size, weight = "Regular", opt = {}) => {
    const x0 = PAD + (opt.indent || 0), maxW = WIDTH - PAD - x0 - (opt.right || 0);
    for (const ln of wrap(up(s, t), size, weight, maxW)) {
      y += size * 1.05;
      const w = width(ln, size, weight);
      const x = opt.align === "center" ? (WIDTH - w) / 2 : opt.align === "right" ? WIDTH - PAD - w : x0;
      els.push({ k: "t", x, y, s: ln, size, weight, inv: opt.inv });
      y += size * 0.22;
    }
  };
  const rule = (thick = 3) => { if (!t.separators) { y += 6; return; } y += 8; els.push({ k: "r", y, h: thick }); y += thick + 6; };
  const gap = (n) => { y += n; };
  const when = new Date(body.at || job.created_at || Date.now());
  const tm = when.toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Athens" });
  const dt = when.toLocaleDateString("el-GR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Athens" });

  if (t.header_text) text(t.header_text, t.header_size, "Bold", { align: "center" });
  if (job.kind === "cancel") { gap(4); const y0 = y; text("*** ΑΚΥΡΩΣΗ ***", Math.round(t.item_size * 1.1), "Black", { align: "center", inv: true }); els.push({ k: "box", y0: y0 + 2, y1: y + 2 }); gap(6); }
  if (job.kind === "test") text("ΔΟΚΙΜΗ ΕΚΤΥΠΩΣΗΣ", t.header_size, "Bold", { align: "center" });
  if (body.otype) { gap(4); const y0 = y; text(body.otype, Math.round(t.table_size * 0.7), "Black", { align: "center" }); els.push({ k: "box", y0: y0 + 4, y1: y + 6 }); gap(10); }
  text(body.table || job.title || "", t.table_size, "Black", { align: "center" });
  if (body.note) { gap(2); text(body.note, Math.round(t.table_size * 0.6), "Black", { align: "center" }); }
  if (body.service) { gap(4); const y0 = y; text(body.service, Math.round(t.table_size * 0.75), "Black", { align: "center" }); els.push({ k: "box", y0: y0 + 4, y1: y + 6 }); gap(8); }
  const meta = [t.show_waiter && body.waiter, t.show_round && body.round ? "Γύρος " + body.round : null].filter(Boolean).join(" · ");
  const right = [t.show_date && dt, t.show_time && tm].filter(Boolean).join(" ");
  if (meta || right) {
    y += t.header_size * 1.05;
    if (meta) els.push({ k: "t", x: PAD, y, s: up(meta, t), size: t.header_size, weight: "Regular" });
    if (right) els.push({ k: "t", x: WIDTH - PAD - width(up(right, t), t.header_size, "Bold"), y, s: up(right, t), size: t.header_size, weight: "Bold" });
    y += t.header_size * 0.25;
  }
  if (body.customer) {
    const c = body.customer, B = Math.max(30, t.header_size + 12), G = 12;
    gap(14);
    if (c.name) { text(c.name, B, "Black"); gap(G); }
    if (c.address) { text(c.address, B, "Black"); gap(G); }
    if (c.area) { text(c.area, B, "Black"); gap(G); }
    if (c.phone) { text("ΤΗΛ " + c.phone, B, "Black"); gap(G); }
    if (c.floor) { text("Όροφος/κουδ. " + c.floor, B - 6, "Bold"); gap(G); }
    if (c.notes) { text("» " + c.notes, t.header_size + 4, "Bold"); gap(G); }
  }
  rule(4);
  let lines = body.lines || [];
  const grp = t.group_by_category || body.group;
  if (grp && lines.some((l) => l.cat)) lines = lines.map((l, i) => ({ ...l, _i: i })).sort((a, b) => (a.cat_ord ?? 999) - (b.cat_ord ?? 999) || a._i - b._i);
  let lastCat = null;
  lines.forEach((l, i) => {
    if (grp && l.cat && l.cat !== lastCat) {
      if (i) gap(t.item_gap);
      text("— " + l.cat + " —", t.header_size + 2, "Bold");
      lastCat = l.cat;
    }
    if (i) gap(t.item_gap + (body.customer ? 10 : 0));
    const qty = `${l.qty}`;
    const qW = width(qty + "  ", t.item_size, t.item_weight);
    const priceTxt = (t.show_prices || body.prices) && l.price_cents ? eur(l.price_cents * l.qty) : "";
    const pW = priceTxt ? width(priceTxt, t.item_size * 0.7, "Bold") + 10 : 0;
    const first = y;
    // ποσότητα στα αριστερά, όνομα με εσοχή (κρέμεται)
    y += t.item_size * 1.05;
    els.push({ k: "t", x: PAD, y, s: qty, size: t.item_size, weight: t.item_weight });
    y = first;
    text(l.name, t.item_size, t.item_weight, { indent: qW, right: pW });
    if (priceTxt) els.push({ k: "t", x: WIDTH - PAD - width(priceTxt, t.item_size * 0.7, "Bold"), y: first + t.item_size * 1.0, s: priceTxt, size: t.item_size * 0.7, weight: "Bold" });
    for (const e of l.extras || []) text("+ " + e, t.extras_size, "Bold", { indent: qW });
    if (l.notes) text("» " + l.notes, t.notes_size, "Bold", { indent: qW, inv: false });
  });
  if (body.reason) { gap(10); text("Λόγος: " + body.reason, t.notes_size, "Bold"); }
  if (Array.isArray(body.olist) && body.olist.length) { rule(4); gap(4); text("ΠΑΡΑΓΓΕΛΙΕΣ", t.header_size + 2, "Black"); body.olist.forEach((o) => { gap(6); text("• " + o, t.notes_size, "Bold"); }); gap(4); }
  rule(4);
  if (body.fee_cents) { text("Κόστος διανομής " + eur(body.fee_cents) + " €", Math.round(t.item_size * 0.8), "Bold", { align: "right" }); gap(4); }
  if (body.total_cents != null) {
    const tot = "ΣΥΝΟΛΟ " + eur(body.total_cents) + " €";
    text(tot, Math.round(t.table_size * 0.7), "Black", { align: "right" });
    gap(6);
  }
  // τρόπος πληρωμής στο κάτω μέρος (διανομές / τηλεφωνικές)
  const cpay = body.customer;
  if (cpay && (cpay.pay || cpay.type === "delivery")) {
    const P = cpay.pay === "card" ? "ΠΛΗΡΩΜΗ: ΚΑΡΤΑ" : cpay.pay === "paid" ? "ΠΛΗΡΩΜΕΝΗ" : "ΠΛΗΡΩΜΗ: ΜΕΤΡΗΤΑ";
    gap(10); const y0 = y; text(P, Math.round(t.table_size * 0.6), "Black", { align: "center" }); els.push({ k: "box", y0: y0 + 4, y1: y + 6 }); gap(14);
  }
  if (body.footnote) text(body.footnote, t.header_size, "Bold", { align: "center" });
  if (body.msg) {
    gap(8); rule(3); gap(10);
    String(body.msg).split(/\n/).forEach((ln, i) => { if (!ln.trim()) { gap(8); return; } text(ln.trim(), i === 0 ? Math.round(t.item_size * 1.05) : Math.round(t.header_size * 1.05), i === 0 ? "Black" : "Bold", { align: "center" }); gap(2); });
    gap(8); rule(3);
  }
  if (t.footer_text) text(t.footer_text, t.header_size, "Regular", { align: "center" });
  y += 10;
  return { els, height: Math.ceil(y), tpl: t };
}

export function ticketSvg(job, tpl) {
  const { els, height } = layoutTicket(job, tpl);
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}"><rect width="100%" height="100%" fill="#fff"/>`];
  for (const e of els) {
    if (e.k === "r") parts.push(`<rect x="0" y="${e.y}" width="${WIDTH}" height="${e.h}" fill="#000"/>`);
    else if (e.k === "qrbox") parts.push(`<rect x="${e.x}" y="${e.y}" width="${e.s}" height="${e.s}" fill="none" stroke="#000" stroke-width="3" stroke-dasharray="10 6"/><text x="${WIDTH / 2}" y="${e.y + e.s / 2 + 12}" text-anchor="middle" font-family="PPBlack" font-size="36">QR</text>`);
    else if (e.k === "box") parts.push(`<rect x="0" y="${e.y0}" width="${WIDTH}" height="${e.y1 - e.y0}" fill="#000"/>`);
  }
  for (const e of els) {
    if (e.k !== "t") continue;
    const inBox = els.some((b) => b.k === "box" && e.y > b.y0 && e.y <= b.y1 + 4);
    parts.push(`<text x="${e.x.toFixed(1)}" y="${e.y.toFixed(1)}" font-family="${FAM[e.weight] || FAM.Regular}" font-size="${e.size}" fill="${inBox ? "#fff" : "#000"}">${esc(e.s)}</text>`);
  }
  parts.push("</svg>");
  return { svg: parts.join(""), height };
}

let fontFiles = null;
function fonts() {
  if (!fontFiles) {
    const dir = path.join(process.cwd(), "fonts");
    fontFiles = ["Roboto-Regular.ttf", "Roboto-Bold.ttf", "Roboto-Black.ttf"].map((f) => path.join(dir, f)).filter((f) => fs.existsSync(f));
  }
  return fontFiles;
}

async function rasterize(svg) {
  const { Resvg } = await import("@resvg/resvg-js");
  const r = new Resvg(svg, { font: { fontFiles: fonts(), loadSystemFonts: false, defaultFontFamily: "PPRegular" }, background: "#ffffff" });
  return r.render();
}

export async function ticketPng(job, tpl) {
  const { svg } = ticketSvg(job, tpl);
  return (await rasterize(svg)).asPng();
}

// Εικόνα → ESC/POS raster (GS v 0), σε λωρίδες των 128 γραμμών
export async function ticketEscPos(job, tpl) {
  const t = { ...PRINT_DEFAULTS, ...(tpl || {}) };
  const { svg } = ticketSvg(job, t);
  const img = await rasterize(svg);
  const w = img.width, h = img.height, px = img.pixels; // RGBA
  const bpr = Math.ceil(w / 8);
  const out = [0x1b, 0x40];
  for (let y0 = 0; y0 < h; y0 += 128) {
    const rows = Math.min(128, h - y0);
    out.push(0x1d, 0x76, 0x30, 0x00, bpr & 0xff, bpr >> 8, rows & 0xff, rows >> 8);
    for (let y = y0; y < y0 + rows; y++) {
      for (let bx = 0; bx < bpr; bx++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = bx * 8 + bit;
          if (x >= w) continue;
          const i = (y * w + x) * 4;
          const lum = px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11;
          if (lum < 140) byte |= 0x80 >> bit;
        }
        out.push(byte);
      }
    }
  }
  const isRc = job.kind === "receipt" || job.kind === "depa";
  const qr = isRc && job.body && job.body.qr ? Buffer.from(String(job.body.qr), "utf8") : null;
  if (qr && qr.length < 700) {
    // QR myDATA με την εντολή του εκτυπωτή (GS ( k), στο κέντρο
    const n = qr.length + 3;
    out.push(0x1b, 0x61, 0x01);
    out.push(0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00); // model 2
    out.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x06);       // μέγεθος κουκκίδας
    out.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31);       // διόρθωση M
    out.push(0x1d, 0x28, 0x6b, n & 0xff, n >> 8, 0x31, 0x50, 0x30, ...qr);
    out.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30);
    out.push(0x0a);
    out.push(0x1b, 0x61, 0x00);
  }
  for (let i = 0; i < (Number(t.feed) || 3); i++) out.push(0x0a);
  out.push(0x1d, 0x56, 0x42, 0x00);
  const one = Buffer.from(out);
  const copies = isRc ? 1 : Math.max(1, Math.min(3, Number(t.copies) || 1));
  return copies === 1 ? one : Buffer.concat(Array(copies).fill(one));
}
