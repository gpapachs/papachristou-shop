// Έκδοση αποδείξεων λιανικής (11.1) μέσω Wrapp για τις online παραγγελίες.
// Vercel: WRAPP_API_KEY, WRAPP_EMAIL (και προαιρετικά WRAPP_BASE=https://staging.wrapp.ai/api/v1 για δοκιμές).
// Το κλειδί είναι το ίδιο με του FastOrder — ΔΕΝ πατάμε ποτέ «Νέο κλειδί» στη Wrapp.

// Άδεια καταλληλότητας του παρόχου (όπως τυπώνεται στις αποδείξεις της Wrapp)
import { vatOf, classOf, feeFiscal, prodOf } from "./fiscal";

export const WRAPP_LICENSE = "2025_02_129WRAPP_001_WRAPP_V1_18022025";

const BASE = () => (process.env.WRAPP_BASE || "https://wrapp.ai/api/v1").replace(/\/$/, "");
// Κανονικό (live) περιβάλλον για τις αποδείξεις του site — ανεξάρτητο από το WRAPP_BASE (που μένει demo για POS/δοκιμές)
const LIVE_BASE = () => (process.env.WRAPP_LIVE_BASE || "https://wrapp.ai/api/v1").replace(/\/$/, "");
const baseFor = (live) => (live ? LIVE_BASE() : BASE());
const credsFor = (live) => (live && process.env.WRAPP_LIVE_API_KEY && process.env.WRAPP_LIVE_EMAIL
  ? { email: process.env.WRAPP_LIVE_EMAIL, api_key: process.env.WRAPP_LIVE_API_KEY }
  : { email: process.env.WRAPP_EMAIL, api_key: process.env.WRAPP_API_KEY });
const cache = {};

export function wrappConfigured() {
  return !!(process.env.WRAPP_API_KEY && process.env.WRAPP_EMAIL);
}
export function wrappIsStaging() {
  return /staging/.test(BASE());
}

async function jwt(live) {
  const base = baseFor(live);
  const c = cache[base];
  if (c && c.jwt && Date.now() - c.at < 20 * 36e5) return c.jwt;
  const r = await fetch(`${base}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(credsFor(live)),
  });
  const j = await r.json().catch(() => ({}));
  const token = j && j.data && j.data.attributes && j.data.attributes.jwt;
  if (!r.ok || !token) throw new Error("Wrapp" + (live ? " (live)" : "") + ": αποτυχία σύνδεσης (" + r.status + ") " + errText(j));
  cache[base] = { jwt: token, at: Date.now() };
  return token;
}

function errText(j) {
  if (!j) return "";
  const one = (e) => (typeof e === "string" ? e : [e.code, e.title || e.message || e.detail, e.source && e.source.pointer].filter(Boolean).join(" · "));
  if (Array.isArray(j.errors)) { const t = j.errors.map(one).filter(Boolean).join("; "); if (t) return t; }
  if (j.errors && typeof j.errors === "object") return Object.entries(j.errors).map(([k, v]) => `${k}: ${[].concat(v).join(", ")}`).join("; ");
  const t = j.error || j.message || j.code;
  if (t) return typeof t === "string" ? t : JSON.stringify(t).slice(0, 300);
  return JSON.stringify(j).slice(0, 300);
}

export async function wrappCall(path, opts = {}, live = false) { return call(path, opts, live); }
async function call(path, opts = {}, live = false) {
  const token = await jwt(live);
  const base = baseFor(live);
  const r = await fetch(`${base}${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${token}`, ...(opts.headers || {}) },
  });
  const j = await r.json().catch(() => null);
  if (r.status === 401) cache[base] = null;
  if (!r.ok) throw new Error(`Wrapp${live ? " (live)" : ""} (${r.status}): ${errText(j) || "σφάλμα"}`);
  return j;
}

export async function listBillingBooks(live = false) {
  const list = await call("/billing_books", {}, live);
  return (Array.isArray(list) ? list : []).map((b) => ({ id: b.id, name: b.name, series: b.series, type: b.invoice_type_code, number: b.number }));
}

const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

// Γραμμές με ΦΠΑ: οι τιμές μας είναι τελικές (με ΦΠΑ) → σπάμε σε καθαρό + ΦΠΑ ανά γραμμή
const athens = (iso) => { try { return new Date(iso).toLocaleString("el-GR", { timeZone: "Europe/Athens", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
export function payDetails(p) {
  return ["Πληρωμή με κάρτα μέσω Viva Wallet (e-POS)", `Κωδ. συναλλαγής: ${p.tx}`, p.card ? `Κάρτα: **** ${p.card}` : "", p.at ? `Ημ/νία πληρωμής: ${athens(p.at)}` : ""].filter(Boolean).join("\n");
}

export function buildReceipt(order, cfg, productCategory) {
  const lines = [];
  let n = 1;
  for (const it of order.items || []) {
    const gross = r2((it.total_cents || 0) / 100);
    const p = prodOf(productCategory, it.id);
    const rate = vatOf(p, cfg, "pack"); // online = πακέτο / διανομή
    const cl = classOf(p, cfg);
    const net = r2(gross / (1 + rate / 100));
    lines.push({
      line_number: n++, name: String(it.name).slice(0, 200), quantity: it.qty,
      unit_price: r2(net / it.qty), net_total_price: net, vat_rate: rate, vat_total: r2(gross - net), subtotal: gross,
      classification_category: cl.cat, classification_type: cl.type,
    });
  }
  if (order.delivery_fee_cents > 0) {
    const gross = r2(order.delivery_fee_cents / 100);
    const fee = feeFiscal(cfg);
    const rate = fee.vat;
    const net = r2(gross / (1 + rate / 100));
    lines.push({
      line_number: n++, name: "Κόστος Διανομής", quantity: 1, unit_price: net, net_total_price: net, vat_rate: rate,
      vat_total: r2(gross - net), subtotal: gross, classification_category: fee.cat, classification_type: fee.type,
    });
  }
  const net = r2(lines.reduce((s, l) => s + l.net_total_price, 0));
  const vat = r2(lines.reduce((s, l) => s + l.vat_total, 0));
  const total = r2(lines.reduce((s, l) => s + l.subtotal, 0));
  return {
    invoice_type_code: "11.1",
    billing_book_id: cfg.wrapp_book_id,
    external_id: `site-${order.code}-${String(order.id).slice(0, 8)}`,
    payment_method_type: order.payment === "card" ? 3 : 0,
    net_total_amount: net, vat_total_amount: vat, total_amount: total, payable_total_amount: total,
    invoice_lines: lines,
    notes: `Online παραγγελία #${order.code}` + (order.pay && order.pay.tx ? ` · Viva ${order.pay.tx}` : ""),
    ...(order.pay && order.pay.tx ? { payment_details: payDetails(order.pay) } : {}),
    ...(cfg.wrapp_email_customer && order.email ? { customer_emails: [order.email], email_locale: "el" } : {}),
  };
}

export async function issueReceipt(order, cfg, productCategory) {
  if (!wrappConfigured()) throw new Error("Δεν έχουν μπει τα στοιχεία της Wrapp στο Vercel (WRAPP_API_KEY, WRAPP_EMAIL).");
  const live = !!cfg.wrapp_live;
  const book = live ? cfg.wrapp_book_id_live : cfg.wrapp_book_id;
  if (!book) throw new Error(live ? "Διάλεξε σειρά κανονικών αποδείξεων (live, μπλοκ 11.1) στις Ρυθμίσεις παραγγελιών." : "Διάλεξε σειρά αποδείξεων (μπλοκ 11.1) στις Ρυθμίσεις παραγγελιών.");
  if (order.payment === "card" && !order.paid) throw new Error("Η πληρωμή με κάρτα δεν έχει επιβεβαιωθεί.");
  const body = buildReceipt(order, { ...cfg, wrapp_book_id: book }, productCategory);
  const j = await call("/invoices", { method: "POST", body: JSON.stringify(body) }, live);
  if (j && j.status === "pending") return { pending: true, invoice_id: j.invoice_id, external_id: body.external_id };
  return {
    provider: "wrapp",
    invoice_id: j.id, mark: j.my_data_mark, uid: j.my_data_uid, qr_url: j.my_data_qr_url, series: j.series, num: j.num,
    auth: j.authentication_code || null, license: WRAPP_LICENSE,
    url: j.wrapp_invoice_url, url_en: j.wrapp_invoice_url_en,
    issued_at: j.issued_at_datetime || new Date().toISOString(),
    external_id: body.external_id, total: body.total_amount, staging: !live && wrappIsStaging(), live, ...(order.pay ? { pay: order.pay } : {}),
    // οι γραμμές όπως στάλθηκαν (για την εκτύπωση της απόδειξης)
    lines: body.invoice_lines.map((l) => ({ name: l.name, qty: l.quantity, unit: Math.round((l.subtotal / l.quantity) * 100), total: Math.round(l.subtotal * 100), vat: l.vat_rate, net: Math.round(l.net_total_price * 100), vat_amt: Math.round(l.vat_total * 100), cls: l.classification_category, ctype: l.classification_type })),
  };
}

// Πιστωτικό στοιχείο λιανικής (11.4) για ολική ακύρωση απόδειξης του site — συσχέτιση με τον ΜΑΡΚ της
export async function issueSiteCredit(order, cfg) {
  const rc = order.receipt || {};
  if (!rc.mark) throw new Error("Η παραγγελία δεν έχει απόδειξη.");
  if (rc.doc === "1.1") throw new Error("Η παραγγελία έχει ΤΙΜΟΛΟΓΙΟ — η ακύρωση γίνεται με πιστωτικό τιμολόγιο (5.1) από τη Wrapp, όχι αυτόματα.");
  const live = !!rc.live;
  let book = live ? cfg.wrapp_credit_book_live : cfg.wrapp_credit_book;
  if (!book) {
    const books = await listBillingBooks(live).catch(() => []);
    const b = books.find((x) => x.type === "11.4");
    if (!b) throw new Error("Λείπει μπλοκ πιστωτικών λιανικής (11.4) στη Wrapp.");
    book = b.id;
  }
  const src = Array.isArray(rc.lines) ? rc.lines : [];
  if (!src.length) throw new Error("Δεν βρέθηκαν οι γραμμές της απόδειξης.");
  const lines = src.map((l, i) => ({
    line_number: i + 1, name: String(l.name).slice(0, 200), quantity: l.qty,
    unit_price: r2(l.net / 100 / l.qty), net_total_price: r2(l.net / 100), vat_rate: l.vat, vat_total: r2(l.vat_amt / 100), subtotal: r2(l.total / 100),
    classification_category: l.cls || "category1_1", classification_type: l.ctype || "E3_561_003",
  }));
  const net = r2(lines.reduce((a, l) => a + l.net_total_price, 0));
  const vat = r2(lines.reduce((a, l) => a + l.vat_total, 0));
  const total = r2(net + vat);
  const body = {
    invoice_type_code: "11.4", billing_book_id: book,
    payment_method_type: order.payment === "card" ? 3 : 0,
    correlated_invoices: [rc.mark],
    net_total_amount: net, vat_total_amount: vat, total_amount: total, payable_total_amount: total,
    invoice_lines: lines,
    notes: `Ακύρωση online παραγγελίας #${order.code}` + (rc.series ? ` · απόδειξη ${rc.series} ${rc.num}` : ""),
  };
  const j = await call("/invoices", { method: "POST", body: JSON.stringify(body) }, live);
  return { mark: j.my_data_mark, series: j.series, num: j.num, uid: j.my_data_uid, url: j.wrapp_invoice_url, invoice_id: j.id, total, live, issued_at: j.issued_at_datetime || new Date().toISOString() };
}

// Τιμολόγιο πώλησης (1.1) για online παραγγελία, αντί για απόδειξη — πάντα μέσω Wrapp
export async function issueSiteInvoice(order, cfg, productCategory, buyer) {
  if (!wrappConfigured()) throw new Error("Δεν έχουν μπει τα στοιχεία της Wrapp στο Vercel.");
  const live = !!cfg.wrapp_live;
  let book = live ? cfg.wrapp_inv_book_live : cfg.wrapp_inv_book;
  if (!book) {
    const books = await listBillingBooks(live);
    book = (books.find((b) => b.type === "1.1") || {}).id;
    if (!book && !live && wrappIsStaging()) { const nb = await call("/billing_books", { method: "POST", body: JSON.stringify({ name: "Τιμολόγια site", series: "ΤΠΥ-W", invoice_type_code: "1.1", number: 0 }) }, false); book = nb.id || (nb.data && nb.data.id); }
  }
  if (!book) throw new Error("Λείπει μπλοκ τιμολογίων πώλησης (1.1) στη Wrapp — δημιούργησέ το πρώτα.");
  if (order.payment === "card" && !order.paid) throw new Error("Η πληρωμή με κάρτα δεν έχει επιβεβαιωθεί.");
  const body = buildReceipt(order, { ...cfg, wrapp_book_id: book }, productCategory);
  body.invoice_type_code = "1.1";
  body.external_id = body.external_id.replace(/^site-/, "site-inv-");
  body.invoice_lines = body.invoice_lines.map((l) => ({ ...l, classification_category: "category1_3", classification_type: "E3_561_001" }));
  body.counterpart = { name: String(buyer.name || "").slice(0, 200), vat: String(buyer.vat || "").replace(/\D/g, ""), country_code: "GR", city: buyer.city || "", street: buyer.street || "", number: buyer.number || "0", postal_code: buyer.postal_code || "" };
  delete body.customer_emails;
  const j = await call("/invoices", { method: "POST", body: JSON.stringify(body) }, live);
  return {
    provider: "wrapp", doc: "1.1", buyer,
    invoice_id: j.id, mark: j.my_data_mark, uid: j.my_data_uid, qr_url: j.my_data_qr_url, series: j.series, num: j.num,
    auth: j.authentication_code || null, license: WRAPP_LICENSE, url: j.wrapp_invoice_url,
    issued_at: j.issued_at_datetime || new Date().toISOString(), external_id: body.external_id, total: body.total_amount,
    staging: !live && wrappIsStaging(), live, ...(order.pay ? { pay: order.pay } : {}),
    lines: body.invoice_lines.map((l) => ({ name: l.name, qty: l.quantity, unit: Math.round((l.subtotal / l.quantity) * 100), total: Math.round(l.subtotal * 100), vat: l.vat_rate, net: Math.round(l.net_total_price * 100), vat_amt: Math.round(l.vat_total * 100), cls: l.classification_category, ctype: l.classification_type })),
  };
}
