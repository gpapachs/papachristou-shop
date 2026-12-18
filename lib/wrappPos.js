// POS εστίασης μέσω Wrapp: Δελτία Παραγγελίας Εστίασης (8.6) ανά τραπέζι → Απόδειξη (11.1) που τα συσχετίζει.
// Κανόνες (Wrapp / Α.1112/2025):
//  • Κάθε 8.6 πρέπει να συσχετιστεί με παραστατικό εσόδων μέσα σε 24 ώρες, αλλιώς αναστέλλεται ΟΛΗ η διαβίβαση.
//  • Η συσχέτιση γίνεται ΑΠΟ την απόδειξη: correlated_invoices = [ΜΑΡΚ των 8.6].
//  • Το API δέχεται και λάθος/ανύπαρκτους ΜΑΡΚ χωρίς σφάλμα → ΠΑΝΤΑ επαλήθευση με list_open_catering_order_notes.
//  • Ακύρωση 8.6: νέο μηδενικό 8.6 συσχετισμένο με το αρχικό (μερική ακύρωση δεν υπάρχει).
import { wrappCall as rawCall, wrappIsStaging } from "./wrapp";

// Ποιος λογαριασμός Wrapp εξυπηρετεί το ταμείο:
//  • pos.live = false → δοκιμαστικός (WRAPP_BASE / WRAPP_API_KEY — staging)
//  • pos.live = true  → ο ΠΡΑΓΜΑΤΙΚΟΣ λογαριασμός (WRAPP_LIVE_*), ο ίδιος με τις αποδείξεις/τιμολόγια του site
// Η τιμή διαβάζεται από τις ρυθμίσεις (cache 15″), ώστε ΚΑΘΕ κλήση του POS να πηγαίνει στο σωστό περιβάλλον.
let _live = { v: false, at: 0 };
export const liveCredsOk = () => !!(process.env.WRAPP_LIVE_API_KEY && process.env.WRAPP_LIVE_EMAIL);
export async function posLive(force) {
  if (!force && Date.now() - _live.at < 3000) return _live.v;
  const { getOrderSettings } = await import("./orders");
  const cfg = await getOrderSettings().catch(() => ({}));
  _live = { v: !!(cfg && cfg.pos && cfg.pos.live) && liveCredsOk(), at: Date.now() };
  return _live.v;
}
// Δοκιμαστικό ταμείο = όχι live ΚΑΙ ο προεπιλεγμένος λογαριασμός είναι staging
export async function posStaging() { return !(await posLive()) && wrappIsStaging(); }
async function wrappCall(path, opts = {}) { return rawCall(path, opts, await posLive()); }
// Για τον έλεγχο μετάβασης: κλήσεις ρητά στον πραγματικό λογαριασμό
export const liveCall = (path, opts = {}) => rawCall(path, opts, true);

const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

// items: [{ name, qty, price (τελική τιμή μονάδας με ΦΠΑ, €), vat (%) }]
// Τιμολόγιο πώλησης (1.1) αντί για απόδειξη: παροχή υπηρεσιών εστίασης σε επιτηδευματία (χονδρική)
export const INVOICE_CLS = { cls: "category1_3", ctype: "E3_561_001" };
export function lines(items, { order, invoice }) {
  return items.map((it, i) => {
    const gross = r2(it.price * it.qty);
    const net = r2(gross / (1 + it.vat / 100));
    return {
      line_number: i + 1,
      name: String(it.name).slice(0, 200),
      quantity: it.qty,
      quantity_type: 1,
      unit_price: r2(net / it.qty),
      net_total_price: net,
      vat_rate: it.vat,
      vat_total: r2(gross - net),
      subtotal: gross,
      // το 8.6 δεν χαρακτηρίζει έσοδο· η απόδειξη ναι
      classification_category: order ? "category1_95" : invoice ? INVOICE_CLS.cls : (it.cls || "category1_1"),
      classification_type: order ? "_" : invoice ? INVOICE_CLS.ctype : (it.ctype || "E3_561_003"),
    };
  });
}

function totals(ls) {
  const net = r2(ls.reduce((s, l) => s + l.net_total_price, 0));
  const vat = r2(ls.reduce((s, l) => s + l.vat_total, 0));
  const total = r2(net + vat);
  return { net_total_amount: net, vat_total_amount: vat, total_amount: total, payable_total_amount: total };
}

// Wrapp payment_method_type: 0 μετρητά, 3 κάρτα, 7 IRIS
export const PAYCODE = { cash: 0, card: 3, iris: 7 };

const pick = (j) => ({
  id: j.id, mark: j.my_data_mark, uid: j.my_data_uid, series: j.series, num: j.num,
  table_id: j.catering_table_id || (j.catering_table && j.catering_table.id) || null,
  total: j.total_amount, url: j.wrapp_invoice_url, qr: j.my_data_qr_url, auth: j.authentication_code || null,
  status: j.status || null,
  card: j.card_number ? `${j.card_type || ""} ${j.card_number}`.trim() : null, txn: j.transaction_id || null,
});
const PENDING = new Set(["pending", "processing", "in_progress", "waiting"]);
const FAILED = new Set(["failed", "error", "cancelled", "canceled", "aborted", "rejected", "declined"]);
export const invoiceState = (x) => (x.status && PENDING.has(String(x.status).toLowerCase()) ? "pending" : x.status && FAILED.has(String(x.status).toLowerCase()) ? "failed" : x.mark ? "done" : "pending");

// ---------- τερματικά καρτών (συνδεδεμένο POS μέσω Wrapp) ----------
export async function posDevices() {
  const j = await wrappCall("/pos_devices");
  return (Array.isArray(j) ? j : j.data || j.pos_devices || []).map((d) => ({ id: d.id, name: d.name, terminal_id: d.terminal_id, merchant_id: d.merchant_id, pos_type: d.pos_type || null }));
}
export async function createPosDevice({ name, pos_type = "viva", terminal_id, merchant_id }) {
  return wrappCall("/pos_devices", { method: "POST", body: JSON.stringify({ name, pos_type, terminal_id, ...(merchant_id ? { merchant_id } : {}) }) });
}
export async function getInvoice(id) {
  const j = await wrappCall(`/invoices/${encodeURIComponent(id)}`);
  return pick(j.data || j);
}
export async function abortPosSession(invoiceId) {
  return wrappCall(`/pos_sessions/${encodeURIComponent(invoiceId)}/abort_session`, { method: "POST", body: "{}" });
}

// Νέο δελτίο παραγγελίας: tableId για υπάρχον ανοιχτό τραπέζι, ή tableName για άνοιγμα νέου
export async function issueOrderNote({ bookId, tableId, tableName, items, externalId }) {
  const ls = lines(items, { order: true });
  const body = {
    invoice_type_code: "8.6",
    billing_book_id: bookId,
    payment_method_type: 0,
    ...(tableId ? { catering_table_id: tableId } : { catering_table_name: tableName }),
    counterpart: { name: tableName || "Τραπέζι", vat: "", city: "", street: "", number: "", postal_code: "" },
    ...totals(ls),
    invoice_lines: ls,
    ...(externalId ? { external_id: externalId } : {}),
  };
  const j = await wrappCall("/invoices", { method: "POST", body: JSON.stringify(body) });
  return { ...pick(j), sent: body };
}

// Ακύρωση ολόκληρου δελτίου (εκδίδει μηδενικό 8.6 συσχετισμένο με το αρχικό)
export async function cancelOrderNote({ bookId, mark, tableId }) {
  const j = await wrappCall("/invoices/cancel_catering_order_note", {
    method: "POST",
    body: JSON.stringify({ billing_book_id: bookId, correlated_invoices: [mark], ...(tableId ? { catering_table_id: tableId } : {}) }),
  });
  return pick(j);
}

// Απόδειξη που κλείνει δελτία: marks = ΜΑΡΚ όλων των (μη ακυρωμένων) 8.6 που εξοφλεί
export async function issueTableReceipt({ bookId, tableId, marks, items, payment = "cash", externalId, posDeviceId, alreadyCorrelated = [], inv }) {
  if (!marks || !marks.length) throw new Error("Η απόδειξη τραπεζιού χρειάζεται τουλάχιστον έναν ΜΑΡΚ δελτίου.");
  // Ασφάλεια 1: κάθε ΜΑΡΚ πρέπει να είναι ανοιχτό δελτίο ΑΥΤΟΥ του τραπεζιού (η Wrapp δέχεται σιωπηλά και λάθος ΜΑΡΚ)
  const before = (await openOrderNotes()).filter((n) => n.table_id === tableId);
  const openMarks = new Set(before.map((n) => String(n.mark)));
  // (μερική πληρωμή: ΜΑΡΚ που έκλεισαν από προηγούμενη ΔΙΚΗ ΜΑΣ απόδειξη του ίδιου τραπεζιού επιτρέπονται)
  const known = new Set(alreadyCorrelated.map(String));
  const bad = marks.filter((m) => !openMarks.has(String(m)) && !known.has(String(m)));
  if (bad.length) throw new Error("Οι ΜΑΡΚ " + bad.join(", ") + " δεν είναι ανοιχτά δελτία του τραπεζιού — η απόδειξη ΔΕΝ εκδόθηκε.");
  const ls = lines(items, { order: false, invoice: !!inv });
  const body = {
    invoice_type_code: inv ? "1.1" : "11.1",
    billing_book_id: inv ? inv.bookId : bookId,
    payment_method_type: PAYCODE[payment] != null ? PAYCODE[payment] : 0,
    ...(inv ? { counterpart: counterpartOf(inv) } : {}),
    catering_table_id: tableId,
    correlated_invoices: marks,
    ...totals(ls),
    invoice_lines: ls,
    ...(posDeviceId ? { pos_device_id: posDeviceId } : {}),
    ...(externalId ? { external_id: externalId } : {}),
  };
  const j = await wrappCall("/invoices", { method: "POST", body: JSON.stringify(body) });
  // Ασφάλεια 2: επαλήθευση ότι τα δελτία έκλεισαν πραγματικά
  const after = (await openOrderNotes()).filter((n) => n.table_id === tableId);
  const stillOpen = after.filter((n) => marks.map(String).includes(String(n.mark)));
  return { ...pick(j), sent: body, verified: stillOpen.length === 0, still_open: stillOpen, remaining_on_table: after.length };
}

// Απόδειξη χωρίς τραπέζι (πάγκος / πακέτο / τηλεφωνική παραλαβή): δεν υπάρχει δελτίο 8.6
export async function issueCounterReceipt({ bookId, items, payment = "cash", externalId, notes, posDeviceId, inv }) {
  const ls = lines(items, { order: false, invoice: !!inv });
  const body = {
    invoice_type_code: inv ? "1.1" : "11.1",
    billing_book_id: inv ? inv.bookId : bookId,
    ...(inv ? { counterpart: counterpartOf(inv) } : {}),
    payment_method_type: PAYCODE[payment] != null ? PAYCODE[payment] : 0,
    ...totals(ls),
    invoice_lines: ls,
    ...(notes ? { notes: String(notes).slice(0, 200) } : {}),
    ...(externalId ? { external_id: externalId } : {}),
    ...(posDeviceId ? { pos_device_id: posDeviceId } : {}),
  };
  const j = await wrappCall("/invoices", { method: "POST", body: JSON.stringify(body) });
  return { ...pick(j), sent: body, verified: true };
}

// Αντισυμβαλλόμενος τιμολογίου
export function counterpartOf(inv) {
  const c = inv.counterpart || {};
  return {
    name: String(c.name || "").slice(0, 200), vat: String(c.vat || "").replace(/\D/g, ""), country_code: "GR",
    city: String(c.city || "").slice(0, 80), street: String(c.street || "").slice(0, 120), number: String(c.number || "0").slice(0, 20), postal_code: String(c.postal_code || "").slice(0, 10),
  };
}
// Στοιχεία επιχείρησης από το ΑΦΜ (Wrapp → ΑΑΔΕ)
export async function vatSearch(vat) {
  const v = String(vat || "").replace(/\D/g, "");
  if (v.length !== 9) throw new Error("Το ΑΦΜ θέλει 9 ψηφία.");
  const j = await wrappCall(`/vat_search?vat=${v}&country_code=EL`);
  const d = (j && (j.data && j.data.attributes ? j.data.attributes : j.data || j)) || {};
  return {
    vat: d.vat_no || v, name: d.name || "", city: d.city || "", street: d.address || d.street || "", number: d.street_number || d.number || "",
    postal_code: d.postal_code || d.zip_code || "", doy: d.tax_office || d.doy || "", activity: d.activity || d.main_activity || "", raw_keys: Object.keys(d).slice(0, 30),
  };
}

// Πιστωτικό λιανικής 11.4: ολική επιστροφή/ακύρωση απόδειξης 11.1 (συσχέτιση με το ΜΑΡΚ της)
export async function issueCreditNote({ bookId, items, payment = "cash", correlated = [], notes }) {
  const ls = lines(items, { order: false });
  const body = {
    invoice_type_code: "11.4",
    billing_book_id: bookId,
    payment_method_type: PAYCODE[payment] != null ? PAYCODE[payment] : 0,
    correlated_invoices: correlated.filter(Boolean),
    ...totals(ls),
    invoice_lines: ls,
    ...(notes ? { notes: String(notes).slice(0, 200) } : {}),
  };
  const j = await wrappCall("/invoices", { method: "POST", body: JSON.stringify(body) });
  return { ...pick(j), sent: body };
}

// Ανοιχτά (ασυσχέτιστα) δελτία — η ΜΟΝΗ αξιόπιστη επαλήθευση ότι έγινε η συσχέτιση
export async function openOrderNotes() {
  const j = await wrappCall("/invoices/list_open_catering_order_notes");
  const list = Array.isArray(j) ? j : (j && (j.data || j.invoices)) || [];
  const now = Date.now();
  return list.map((n) => ({
    id: n.id, mark: n.my_data_mark, table_id: n.catering_table_id, issued_at: n.issued_at,
    age_h: n.issued_at ? Math.round(((now - new Date(n.issued_at).getTime()) / 36e5) * 10) / 10 : null,
  }));
}

// Νέο τραπέζι Wrapp (ανοιχτό) με όνομα — για μεταφορά δελτίων
export async function createOpenTable(name) {
  const t = await wrappCall("/catering_tables", { method: "POST", body: JSON.stringify({ name: String(name).slice(0, 60) }) });
  const id = t && (t.id || (t.data && t.data.id));
  if (!id) throw new Error("Η Wrapp δεν δημιούργησε τραπέζι.");
  try { await wrappCall("/catering_tables/open_table", { method: "POST", body: JSON.stringify({ id }) }); } catch (e) { if (!/open/i.test(String(e.message))) throw e; }
  return id;
}
// Μεταφορά ανοιχτών 8.6 από τραπέζι σε τραπέζι (όλα ή συγκεκριμένοι ΜΑΡΚ). Επαληθεύεται μετά με openOrderNotes.
export async function transferNotes(currentTable, targetTable, marks) {
  const qs = new URLSearchParams({ current_table: String(currentTable), target_table: String(targetTable) });
  (marks || []).forEach((m) => qs.append("marks[]", String(m)));
  return wrappCall(`/catering_tables/transfer?${qs}`);
}

export async function closeTable(tableId) {
  return wrappCall(`/catering_tables/${tableId}/close`, { method: "POST", body: "{}" });
}

export async function billingBooks() {
  const list = await wrappCall("/billing_books");
  return (Array.isArray(list) ? list : []).map((b) => ({ id: b.id, name: b.name, series: b.series, type: b.invoice_type_code, number: b.number }));
}

export async function createBillingBook({ name, series, type, number = 0 }) {
  return wrappCall("/billing_books", { method: "POST", body: JSON.stringify({ name, series, invoice_type_code: type, number }) });
}

// Τραπέζια εστίασης της Wrapp (για καθάρισμα ανοιχτών που ξέμειναν από το ταμείο)
export async function listTables() {
  const j = await wrappCall("/catering_tables");
  const list = Array.isArray(j) ? j : (j && (j.data || j.catering_tables)) || [];
  return list.map((t) => ({ id: t.id, name: t.name, status: t.status || (t.open === true ? "open" : t.open === false ? "closed" : null), raw: Object.keys(t) }));
}
