// Μετατροπή δελτίων σε εντολές ESC/POS για θερμικούς εκτυπωτές (HPRT TP80C κ.ά., 80mm, 48 χαρακτήρες).
// Ελληνικά: κεφαλαία χωρίς τόνους (καθαρά στην κουζίνα), σε κωδικοσελίδα CP737 (ESC t 14) ή ISO-8859-7 (ESC t 15).
const ESC = 0x1b, GS = 0x1d;
const W = 48;

const STRIP = { "Ά": "Α", "Έ": "Ε", "Ή": "Η", "Ί": "Ι", "Ϊ": "Ι", "Ό": "Ο", "Ύ": "Υ", "Ϋ": "Υ", "Ώ": "Ω" };
const GREEK_UP = "ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ";

function encode(str, cp) {
  const s = String(str || "").toLocaleUpperCase("el-GR").replace(/[ΆΈΉΊΪΌΎΫΏ]/g, (c) => STRIP[c] || c).replace(/ς/g, "Σ");
  const out = [];
  for (const ch of s) {
    const code = ch.charCodeAt(0);
    if (code < 0x80) { out.push(code); continue; }
    const gi = GREEK_UP.indexOf(ch);
    if (gi >= 0) {
      if (cp === "iso8859-7") out.push(0xc1 + gi + (gi >= 17 ? 1 : 0)); // ISO-8859-7: Α=0xC1… (0xD2 κενό πριν το Σ)
      else out.push(0x80 + gi); // CP737: Α=0x80 … Ω=0x97
      continue;
    }
    if (ch === "€") { out.push(...Buffer.from("EUR")); continue; }
    if (ch === "·" || ch === "•") { out.push(0x2d); continue; }
    if (ch === "–" || ch === "—") { out.push(0x2d); continue; }
    out.push(0x3f); // ?
  }
  return out;
}

const pad = (a, b, w = W) => { const sa = String(a), sb = String(b); const n = Math.max(1, w - sa.length - sb.length); return sa + " ".repeat(n) + sb; };
function wrap(text, w) {
  const words = String(text).split(/\s+/); const lines = []; let cur = "";
  for (const wd of words) { if ((cur + " " + wd).trim().length > w) { if (cur) lines.push(cur); cur = wd; } else cur = (cur + " " + wd).trim(); }
  if (cur) lines.push(cur);
  return lines;
}

export function renderJob(job, printer = {}, tpl = {}) {
  const cp = printer.codepage || "cp737";
  const cpNum = Number(printer.codepage_num) || (cp === "iso8859-7" ? 15 : 14);
  const b = [];
  const raw = (...x) => b.push(...x);
  const txt = (s) => b.push(...encode(s, cp));
  const nl = () => b.push(0x0a);
  const body = job.body || {};
  raw(ESC, 0x40);            // init
  raw(ESC, 0x74, cpNum);     // κωδικοσελίδα
  const time = new Date(body.at || job.created_at || Date.now()).toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Athens" });

  if (job.kind === "cancel") {
    raw(ESC, 0x61, 1, GS, 0x21, 0x11); raw(GS, 0x42, 1); txt(" *** ΑΚΥΡΩΣΗ *** "); raw(GS, 0x42, 0); nl(); raw(GS, 0x21, 0x00);
  }
  // κεφαλίδα: τραπέζι μεγάλα
  raw(ESC, 0x61, 1); raw(GS, 0x21, 0x11); txt(body.table || job.title || ""); nl(); raw(GS, 0x21, 0x00);
  if (body.olist && body.otype) { raw(ESC, 0x61, 1, ESC, 0x45, 1); for (const p of wrap(body.otype, W)) { txt(p); nl(); } raw(ESC, 0x45, 0); }
  if (body.olist && body.note) { raw(ESC, 0x61, 1, GS, 0x21, 0x01); for (const p of wrap(body.note, W)) { txt(p); nl(); } raw(GS, 0x21, 0x00); }
  raw(ESC, 0x61, 0);
  raw(GS, 0x21, 0x01);
  txt(pad(`${body.waiter || ""}${body.round ? " - ΓΥΡΟΣ " + body.round : ""}`, time)); nl();
  raw(GS, 0x21, 0x00);
  txt("=".repeat(W)); nl();
  // γραμμές: ποσότητα + είδος σε ΔΙΠΛΟ πλάτος & ύψος (24 χαρ./γραμμή), κενό ανάμεσα στα είδη
  const W2 = W / 2;
  let lines = body.lines || [];
  const grp = (tpl.group_by_category || body.group) && lines.some((l) => l.cat);
  if (grp) lines = lines.map((l, i) => ({ ...l, _i: i })).sort((a, b) => (a.cat_ord ?? 999) - (b.cat_ord ?? 999) || a._i - b._i);
  let lastCat = null;
  lines.forEach((l, idx) => {
    if (grp && l.cat !== lastCat) { if (idx) nl(); raw(GS, 0x21, 0x01, ESC, 0x45, 1); txt("-- " + l.cat + " --"); nl(); raw(ESC, 0x45, 0, GS, 0x21, 0x00); lastCat = l.cat; }
    if (idx) nl();
    raw(GS, 0x21, 0x11, ESC, 0x45, 1);
    const head = `${l.qty} `;
    wrap(l.name, W2 - head.length).forEach((p, i) => { txt((i ? " ".repeat(head.length) : head) + p); nl(); });
    raw(ESC, 0x45, 0);
    if (body.prices && l.price_cents) { raw(GS, 0x21, 0x00, ESC, 0x61, 2); txt(((l.price_cents * l.qty) / 100).toFixed(2).replace(".", ",") + " €"); nl(); raw(ESC, 0x61, 0); }
    // έξτρα & σχόλια σε διπλό ύψος, με εσοχή
    raw(GS, 0x21, 0x01);
    for (const e of l.extras || []) for (const p of wrap("  + " + e, W)) { txt(p); nl(); }
    if (l.notes) { raw(ESC, 0x45, 1); for (const p of wrap("  >> " + l.notes, W)) { txt(p); nl(); } raw(ESC, 0x45, 0); }
    raw(GS, 0x21, 0x00);
  });
  if (body.reason) { nl(); raw(GS, 0x21, 0x01); txt("ΛΟΓΟΣ: " + body.reason); nl(); raw(GS, 0x21, 0x00); }
  if (Array.isArray(body.olist) && body.olist.length) { txt("-".repeat(W)); nl(); raw(ESC, 0x45, 1); txt("ΠΑΡΑΓΓΕΛΙΕΣ"); nl(); raw(ESC, 0x45, 0); for (const o of body.olist) for (const p of wrap("* " + o, W)) { txt(p); nl(); } }
  if (body.fee_cents) { raw(ESC, 0x61, 2, GS, 0x21, 0x01); txt("Κόστος διανομής " + (body.fee_cents / 100).toFixed(2).replace(".", ",") + " €"); nl(); raw(GS, 0x21, 0x00, ESC, 0x61, 0); }
  if (body.total_cents != null && (body.olist || body.prices)) { raw(ESC, 0x61, 2, GS, 0x21, 0x11); txt("ΣΥΝΟΛΟ " + (body.total_cents / 100).toFixed(2).replace(".", ",") + " €"); nl(); raw(GS, 0x21, 0x00, ESC, 0x61, 0); }
  if (body.msg) { txt("-".repeat(W)); nl(); raw(ESC, 0x61, 1); String(body.msg).split(/\n/).forEach((ln, k) => { if (k === 0) raw(GS, 0x21, 0x11); else raw(GS, 0x21, 0x00, ESC, 0x45, 1); for (const p of wrap(ln.trim(), k === 0 ? Math.floor(W / 2) : W)) { txt(p); nl(); } raw(GS, 0x21, 0x00, ESC, 0x45, 0); }); raw(ESC, 0x61, 0); }
  txt("=".repeat(W)); nl();
  raw(0x0a, 0x0a, 0x0a);
  raw(GS, 0x56, 0x42, 0x00); // κοπή
  return Buffer.from(b);
}
