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
export function layoutTicket(job, tpl) {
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
  text(body.table || job.title || "", t.table_size, "Black", { align: "center" });
  const meta = [t.show_waiter && body.waiter, t.show_round && body.round ? "Γύρος " + body.round : null].filter(Boolean).join(" · ");
  const right = [t.show_date && dt, t.show_time && tm].filter(Boolean).join(" ");
  if (meta || right) {
    y += t.header_size * 1.05;
    if (meta) els.push({ k: "t", x: PAD, y, s: up(meta, t), size: t.header_size, weight: "Regular" });
    if (right) els.push({ k: "t", x: WIDTH - PAD - width(up(right, t), t.header_size, "Bold"), y, s: up(right, t), size: t.header_size, weight: "Bold" });
    y += t.header_size * 0.25;
  }
  if (body.customer) {
    const c = body.customer;
    text([c.type === "delivery" ? "ΔΙΑΝΟΜΗ" : "ΠΑΡΑΛΑΒΗ", c.name].filter(Boolean).join(" · "), t.header_size + 4, "Bold");
    if (c.phone) text("Τηλ. " + c.phone, t.header_size, "Regular");
    if (c.address) text(c.address, t.header_size + 2, "Bold");
    if (c.notes) text("» " + c.notes, t.header_size, "Regular");
  }
  rule(4);
  (body.lines || []).forEach((l, i) => {
    if (i) gap(t.item_gap);
    const qty = `${l.qty}`;
    const qW = width(qty + "  ", t.item_size, t.item_weight);
    const priceTxt = t.show_prices && l.price_cents ? eur(l.price_cents * l.qty) : "";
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
  rule(4);
  if (t.footer_text) text(t.footer_text, t.header_size, "Regular", { align: "center" });
  y += 10;
  return { els, height: Math.ceil(y), tpl: t };
}

export function ticketSvg(job, tpl) {
  const { els, height } = layoutTicket(job, tpl);
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}"><rect width="100%" height="100%" fill="#fff"/>`];
  for (const e of els) {
    if (e.k === "r") parts.push(`<rect x="0" y="${e.y}" width="${WIDTH}" height="${e.h}" fill="#000"/>`);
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
  for (let i = 0; i < (Number(t.feed) || 3); i++) out.push(0x0a);
  out.push(0x1d, 0x56, 0x42, 0x00);
  const one = Buffer.from(out);
  const copies = Math.max(1, Math.min(3, Number(t.copies) || 1));
  return copies === 1 ? one : Buffer.concat(Array(copies).fill(one));
}
