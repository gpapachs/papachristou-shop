import { features, xName, xPrice } from "./posFeatures";
// POS εστίασης — λογική server.
// Ροή: τραπέζι → πρόχειρες γραμμές → «Αποστολή» = γύρος = Δελτίο Παραγγελίας (8.6) → πληρωμή = Απόδειξη (11.1)
// με τους ΜΑΡΚ των δελτίων που εξοφλεί. Κανόνες για λίγα ακυρωτικά:
//  • Πριν την αποστολή οι γραμμές είναι πρόχειρες (καμία συναλλαγή με την ΑΑΔΕ).
//  • Ακύρωση μετά την αποστολή: ακυρώνεται όλο το δελτίο του γύρου και ξαναβγαίνει με τα υπόλοιπα (μόνο αν ο γύρος δεν έχει πληρωθεί καθόλου).
//  • Μερική πληρωμή: ΔΕΝ «σπάμε» δελτία· κάθε απόδειξη φέρει τους ΜΑΡΚ των γύρων που αγγίζει (και ξανά στις επόμενες).
import { db, getOrderSettings } from "./orders";
import { getMenu, saveMenu } from "./store";
import * as W from "./wrappPos";
import * as V from "./vivaPos";
import { sendToDeliveryman, deliverymanConfigured, geocode } from "./deliveryman";
import { wrappIsStaging, WRAPP_LICENSE } from "./wrapp";
import { vatOf, classOf } from "./fiscal";

const S = () => db();
const cents = (x) => Math.round(Number(x || 0));

async function settings() {
  const cfg = await getOrderSettings();
  let pos = cfg.pos || {};
  // Live: μπλοκ και τερματικό του ΠΡΑΓΜΑΤΙΚΟΥ λογαριασμού (pos.live_cfg) αντί για τα δοκιμαστικά
  if (pos.live && W.liveCredsOk()) {
    const lc = pos.live_cfg || {};
    pos = { ...pos, book_86: lc.book_86 || null, book_111: lc.book_111 || null, book_114: lc.book_114 || null, book_11: lc.book_11 || null, card_device: lc.card_device || null, card_devices: lc.card_devices || [], iris_terminal: !!lc.iris_terminal };
  }
  return { cfg, pos, F: features(pos) };
}
const feat = async () => (await settings()).F;

// Πάροχος παραστατικών του ταμείου: Wrapp (προεπιλογή) ή Viva Fiscal
const isViva = (pos) => pos.fiscal === "viva";
function vivaGuard(pos, payment) {
  if (!pos.live) throw new Error("Το POS δεν είναι ενεργό σε πραγματικό λογαριασμό (Ρυθμίσεις → POS).");
  if (payment && payment !== "cash") throw new Error("Με πάροχο Viva το τερματικό καρτών δεν έχει συνδεθεί ακόμα με το ταμείο — πληρωμή μόνο με μετρητά, ή άλλαξε πάροχο σε Wrapp (Ρυθμίσεις → POS).");
}

// Ασφάλεια: σε πραγματικό λογαριασμό Wrapp μόνο αν ενεργοποιηθεί ρητά από το διαχειριστικό
export async function wrappBooks() {
  const { pos } = await settings();
  const stg = await W.posStaging();
  if (!stg && !pos.live) throw new Error("Το POS δεν είναι ενεργό σε πραγματικό λογαριασμό (Ρυθμίσεις → POS).");
  let book86 = pos.book_86, book111 = pos.book_111;
  // Στον πραγματικό λογαριασμό ΜΟΝΟ τα μπλοκ που διαλέχτηκαν ρητά (ο λογαριασμός έχει και τα μπλοκ του FastOrder / του site)
  if (!stg && (!book86 || !book111)) throw new Error("Live: δεν έχουν οριστεί τα μπλοκ 8.6 / 11.1 του ταμείου (Διαχειριστικό → POS → Μετάβαση σε live).");
  if (!book86 || !book111) {
    const books = await W.billingBooks();
    book86 = book86 || (books.find((b) => b.type === "8.6") || {}).id;
    book111 = book111 || (books.find((b) => b.type === "11.1") || {}).id;
  }
  if (!book86 || !book111) throw new Error("Λείπουν μπλοκ 8.6 / 11.1 στη Wrapp.");
  return { book86, book111 };
}

// Μπλοκ πιστωτικών λιανικής 11.4 (στο δοκιμαστικό δημιουργείται αυτόματα)
async function creditBook() {
  const { pos } = await settings();
  const stg = await W.posStaging();
  if (!stg && !pos.live) throw new Error("Το POS δεν είναι ενεργό σε πραγματικό λογαριασμό (Ρυθμίσεις → POS).");
  if (pos.book_114) return pos.book_114;
  if (!stg) throw new Error("Live: δεν έχει οριστεί μπλοκ πιστωτικών λιανικής 11.4 (Διαχειριστικό → POS → Μετάβαση σε live).");
  const books = await W.billingBooks();
  const b = books.find((x) => x.type === "11.4");
  if (b) return b.id;
  if (!stg) throw new Error("Λείπει μπλοκ πιστωτικών λιανικής (11.4) στη Wrapp — δημιούργησέ το πρώτα.");
  const nb = await W.createBillingBook({ name: "Πιστωτικά λιανικής POS", series: "ΠΛΠ", type: "11.4", number: 0 });
  return nb.id;
}

// Μπλοκ τιμολογίων πώλησης 1.1 (στο δοκιμαστικό δημιουργείται αυτόματα)
async function invoiceBook() {
  const { pos } = await settings();
  const stg = await W.posStaging();
  if (!stg && !pos.live) throw new Error("Το POS δεν είναι ενεργό σε πραγματικό λογαριασμό (Ρυθμίσεις → POS).");
  if (pos.book_11) return pos.book_11;
  if (!stg) throw new Error("Live: δεν έχει οριστεί μπλοκ τιμολογίων 1.1 του ταμείου (Διαχειριστικό → POS → Μετάβαση σε live).");
  const books = await W.billingBooks();
  const b = books.find((x) => x.type === "1.1");
  if (b) return b.id;
  if (!stg) throw new Error("Λείπει μπλοκ τιμολογίων πώλησης (1.1) στη Wrapp — δημιούργησέ το πρώτα.");
  const nb = await W.createBillingBook({ name: "Τιμολόγια POS", series: "ΤΠΥ", type: "1.1", number: 0 });
  return nb.id;
}
// Πελάτες τιμολογίων (για γρήγορη επανάληψη): menu.id = "inv_customers", κλειδί το ΑΦΜ
export async function invoiceCustomers(q) {
  const { data } = await (await S()).from("menu").select("data").eq("id", "inv_customers").maybeSingle();
  const all = Object.values((data && data.data) || {});
  const n = String(q || "").toLowerCase();
  return all.filter((c) => !n || c.vat.includes(n) || String(c.name || "").toLowerCase().includes(n)).sort((a, b) => (b.used || "").localeCompare(a.used || "")).slice(0, 20);
}
async function rememberInvoiceCustomer(c) {
  const s = await S();
  const { data } = await s.from("menu").select("data").eq("id", "inv_customers").maybeSingle();
  const all = (data && data.data) || {};
  all[c.vat] = { ...all[c.vat], ...c, used: new Date().toISOString() };
  await s.from("menu").upsert({ id: "inv_customers", data: all, updated_at: new Date().toISOString() });
}
export async function lookupVat(vat) {
  const { pos } = await settings();
  if (isViva(pos)) throw new Error("Τα τιμολόγια γίνονται μέσω Wrapp — άλλαξε πάροχο POS σε Wrapp.");
  const prev = (await invoiceCustomers(vat)).find((c) => c.vat === String(vat).replace(/\D/g, ""));
  try { const r = await W.vatSearch(vat); return { ...prev, ...Object.fromEntries(Object.entries(r).filter(([, v]) => v)), found: true }; }
  catch (e) { if (prev) return { ...prev, found: true, cached: true }; throw e; }
}
function cleanInvoice(inv) {
  if (!inv) return null;
  const c = inv.counterpart || inv;
  const vat = String(c.vat || "").replace(/\D/g, "");
  if (vat.length !== 9) throw new Error("Τιμολόγιο: το ΑΦΜ θέλει 9 ψηφία.");
  if (!String(c.name || "").trim()) throw new Error("Τιμολόγιο: λείπει η επωνυμία.");
  return { vat, name: String(c.name).trim(), city: c.city || "", street: c.street || "", number: c.number || "", postal_code: c.postal_code || "", doy: c.doy || "", activity: c.activity || "" };
}

async function event(ticketId, kind, who, data) {
  await (await S()).from("pos_events").insert({ ticket_id: ticketId, kind, who, data });
}

// ---------- έξτρα (ομάδες επιλογών ανά κατηγορία ή/και κωδικό είδους) ----------
// menu.id = "pos_extras" → { groups: [{ id, name, multi, required, options:[{ id, name, price_cents }], categories:[], items:[], active }] }
export async function extrasGroups() {
  const { data } = await (await S()).from("menu").select("data").eq("id", "pos_extras").maybeSingle();
  return (data && data.data && data.data.groups) || [];
}
export async function saveExtrasGroups(groups) {
  const clean = (groups || []).map((g, i) => ({
    id: String(g.id || "g" + Date.now().toString(36) + i),
    name: String(g.name || "Έξτρα").slice(0, 60),
    multi: !!g.multi, required: !!g.required, active: g.active !== false,
    options: (g.options || []).filter((o) => o && String(o.name || "").trim()).map((o, j) => ({ id: String(o.id || "o" + j + Date.now().toString(36)), name: String(o.name).trim().slice(0, 60), price_cents: Math.max(0, Math.round(Number(o.price_cents) || 0)) })),
    categories: (g.categories || []).map(String),
    items: (Array.isArray(g.items) ? g.items : String(g.items || "").split(/[,\s]+/)).map((x) => String(x).trim()).filter(Boolean),
  }));
  await (await S()).from("menu").upsert({ id: "pos_extras", data: { groups: clean }, updated_at: new Date().toISOString() });
  return clean;
}

// ---------- κατάλογος & χάρτης ----------
// ---------- «Τελείωσε» (86): το είδος γίνεται μη διαθέσιμο παντού (POS, site) μέχρι να επανέλθει ----------
// Λίστα στο menu.id = "pos_soldout" → { ids: { productId: { by, at } } }· τα είδη επανέρχονται αυτόματα κάθε πρωί (cron).
export async function soldOutList() {
  const { data } = await (await S()).from("menu").select("data").eq("id", "pos_soldout").maybeSingle();
  return (data && data.data && data.data.ids) || {};
}
export async function setSoldOut(itemId, on, who) {
  if (on && !(await feat()).soldout_enabled) throw new Error("Η λειτουργία «Τελείωσε» είναι απενεργοποιημένη (Διαχειριστικό → POS → Λειτουργίες).");
  const s = await S();
  const menu = await getMenu();
  const p = (menu.products || []).find((x) => x.id === String(itemId));
  if (!p) throw new Error("Άγνωστο είδος.");
  const ids = await soldOutList();
  if (on) { if (p.available === false && !ids[p.id]) throw new Error("Το είδος είναι ήδη μη διαθέσιμο από το back office."); ids[p.id] = { by: who.name, at: new Date().toISOString(), name: p.name }; }
  else delete ids[p.id];
  p.available = !on;
  await saveMenu(menu);
  await s.from("menu").upsert({ id: "pos_soldout", data: { ids }, updated_at: new Date().toISOString() });
  await s.from("pos_events").insert({ ticket_id: null, kind: on ? "soldout" : "soldout_back", who: who.name, data: { item: p.id, name: p.name } }).then(() => {}, () => {});
  _cat = null;
  return { ok: true, ids };
}
// ---------- Κατάλογος από το POS: όνομα κατηγορίας / όνομα στο ταμείο, ενεργό-ανενεργό είδος & κατηγορία ----------
export async function catAdmin() {
  const [menu, sold] = await Promise.all([getMenu(), soldOutList().catch(() => ({}))]);
  return {
    cats: (menu.categories || []).map((c) => ({ id: c.id, name: c.name, posName: c.posName || "", off: !!c.off })),
    items: (menu.products || []).map((p) => ({ id: p.id, name: p.name, cat: p.categoryId, on: p.available !== false, soldout: !!sold[p.id] })),
  };
}
export async function catEdit(catId, b, who) {
  const menu = await getMenu();
  const c = (menu.categories || []).find((x) => x.id === String(catId));
  if (!c) throw new Error("Άγνωστη κατηγορία.");
  const ch = {};
  if (typeof b.name === "string") { const n = b.name.trim().slice(0, 60); if (!n) throw new Error("Το όνομα δεν μπορεί να είναι κενό."); if (n !== c.name) { ch.name = [c.name, n]; c.name = n; } }
  if (typeof b.posName === "string") { const n = b.posName.trim().slice(0, 30); if (n !== (c.posName || "")) { ch.posName = [c.posName || "", n]; if (n) c.posName = n; else delete c.posName; } }
  if (typeof b.off === "boolean" && b.off !== !!c.off) { ch.off = b.off; if (b.off) c.off = true; else delete c.off; }
  if (!Object.keys(ch).length) return catAdmin();
  await saveMenu(menu);
  await (await S()).from("pos_events").insert({ ticket_id: null, kind: "cat_edit", who: who.name, data: { cat: c.id, ...ch } }).then(() => {}, () => {});
  _cat = null;
  return catAdmin();
}
export async function itemActive(itemId, on, who) {
  const menu = await getMenu();
  const p = (menu.products || []).find((x) => x.id === String(itemId));
  if (!p) throw new Error("Άγνωστο είδος.");
  p.available = !!on;
  await saveMenu(menu);
  // αν ήταν «Τελείωσε», βγαίνει από τη λίστα 86 — τώρα ορίζεται χειροκίνητα
  const ids = await soldOutList().catch(() => ({}));
  if (ids[p.id]) { delete ids[p.id]; await (await S()).from("menu").upsert({ id: "pos_soldout", data: { ids }, updated_at: new Date().toISOString() }); }
  await (await S()).from("pos_events").insert({ ticket_id: null, kind: on ? "item_on" : "item_off", who: who.name, data: { item: p.id, name: p.name } }).then(() => {}, () => {});
  _cat = null;
  return catAdmin();
}
export async function restoreSoldOut() {
  if (!(await feat()).soldout_reset_nightly) return { restored: 0, disabled: true };
  const ids = await soldOutList();
  const keys = Object.keys(ids);
  if (!keys.length) return { restored: 0 };
  const menu = await getMenu();
  for (const p of menu.products || []) if (ids[p.id]) p.available = true;
  await saveMenu(menu);
  await (await S()).from("menu").upsert({ id: "pos_soldout", data: { ids: {} }, updated_at: new Date().toISOString() });
  _cat = null;
  return { restored: keys.length };
}

export async function catalog() {
  const [{ cfg }, menu, sold] = await Promise.all([settings(), getMenu(), soldOutList().catch(() => ({}))]);
  const offCat = new Set((menu.categories || []).filter((c) => c.off).map((c) => c.id));
  const cats = (menu.categories || []).filter((c) => !c.off).map((c) => ({ id: c.id, name: (c.posName || "").trim() || c.name, ...(/^#[0-9a-f]{6}$/i.test(c.color || "") ? { color: c.color } : {}) }));
  const groups = (await extrasGroups()).filter((g) => g.active !== false && (g.options || []).length);
  const groupsFor = (p) => groups.filter((g) => (g.items || []).includes(p.id) || (g.categories || []).includes(p.categoryId)).map((g) => g.id);
  const items = (menu.products || [])
    .filter((p) => !offCat.has(p.categoryId) && (p.available !== false || sold[p.id]) && (p.priceTableCents > 0 || p.priceDeliveryCents > 0))
    // 3 κατάλογοι: price = τραπέζι · pPk = πακέτο (priceDeliveryCents) · pDl = delivery (priceHomeCents, κενό = ίδια με πακέτο)
    .map((p) => ({ id: p.id, name: p.name, cat: p.categoryId, price: p.priceTableCents || p.priceDeliveryCents, pPk: p.priceDeliveryCents || p.priceTableCents, pDl: p.priceHomeCents || p.priceDeliveryCents || p.priceTableCents, ...(sold[p.id] && p.available === false ? { soldout: true } : {}), vat: vatOf(p, cfg, "table"), vatP: vatOf(p, cfg, "pack"), cls: classOf(p, cfg), extras: groupsFor(p), ...(p.only === "table" || p.only === "pack" ? { only: p.only } : {}), ...(p.color ? { color: p.color } : {}) }));
  return { cats, items, groups };
}

// ================== ΑΝΟΙΧΤΕΣ ΠΑΡΑΓΓΕΛΙΕΣ = «ΚΑΛΑΘΙΑ» (pos_carts, κλειδί uuid) ==================
// Ό,τι δεν έχει πληρωθεί ζει στο καλάθι (είδη με κατάσταση draft/sent) — χωρίς αρίθμηση.
//  • Αριθμημένη παραγγελία (pos_tickets) δημιουργείται μόνο όταν κάτι πάει στην κουζίνα ή πληρώνεται.
//  • Γραμμές (pos_lines) γράφονται μόνο τη στιγμή της πληρωμής = ό,τι γράφει η απόδειξη.
//  • Γύροι (pos_rounds), εκτυπώσεις, ιστορικό: μόνο πραγματικά γεγονότα, δεν σβήνονται ποτέ.
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const left = (it) => it.qty - (it.paid_qty || 0) - (it.comp_qty || 0);

async function getCart(id) {
  const { data } = await (await S()).from("pos_carts").select("*").eq("id", String(id)).maybeSingle();
  if (!data) throw Object.assign(new Error("Η παραγγελία δεν είναι πια ανοιχτή."), { gone: true });
  return data;
}
// Ασφαλής αλλαγή καλαθιού (έλεγχος έκδοσης — δύο συσκευές ταυτόχρονα)
async function mutateCart(id, fn) {
  const s = await S();
  for (let i = 0; i < 6; i++) {
    const c = await getCart(id);
    const patch = await fn(c);
    if (!patch) return c;
    const { data } = await s.from("pos_carts").update({ ...patch, ver: c.ver + 1, updated_at: new Date().toISOString() }).eq("id", c.id).eq("ver", c.ver).select("*");
    if (data && data.length) return data[0];
    await new Promise((r) => setTimeout(r, 60 + Math.random() * 120));
  }
  throw new Error("Η παραγγελία αλλάζει ταυτόχρονα από άλλη συσκευή — δοκίμασε ξανά.");
}
const cartLabel = (c) => {
  if (c.kind === "table") return c.label;
  const cu = c.customer;
  if (cu && cu.platform && (cu.plabel || PLATFORMS[cu.platform])) return (cu.plabel || PLATFORMS[cu.platform]) + " " + (cu.pcode ? "#" + cu.pcode : c.day_no || c.ticket_id || "") + (cu.name ? " · " + cu.name : "");
  const who = cu && (cu.name || cu.phone) ? " · " + (cu.name || cu.phone) : "";
  if (c.ticket_id) return (c.kind === "phone" ? "ΤΗΛ " : "ΠΑΚΕΤΟ ") + (c.day_no || c.ticket_id) + who;
  return (c.kind === "phone" ? "ΤΗΛ" : "Νέα παραγγελία") + who;
};
const evc = (c, kind, who, data) => (c.ticket_id ? event(c.ticket_id, kind, who, data) : null);

// Αριθμημένη παραγγελία: μόνο όταν χρειαστεί (κουζίνα / πληρωμή)
async function ensureTicket(c, who) {
  if (c.ticket_id) return c;
  const s = await S();
  // αύξων αριθμός ημέρας (κοινός με τις online παραγγελίες, ξεκινά από 1 κάθε μέρα)
  let dayNo = null;
  try { const r = await s.rpc("next_day_no", { p_name: "orders" }); if (!r.error) dayNo = r.data; } catch {}
  const { data, error } = await s.from("pos_tickets").insert({
    ...(dayNo ? { day_no: dayNo } : {}),
    kind: c.kind, table_id: c.table_id, table_name: c.label || "ΠΑΚΕΤΟ", waiter: c.waiter || who.name,
    customer: c.customer, note: c.note, stage: c.stage || "new", opened_at: c.opened_at, wrapp_table_id: c.wrapp_table_id || null,
  }).select("id").single();
  if (error) { const again = await getCart(c.id); if (again.ticket_id) return again; throw new Error(error.message); }
  const nc = await mutateCart(c.id, (x) => (x.ticket_id ? null : { ticket_id: data.id, ...(dayNo ? { day_no: dayNo } : {}) }));
  if (nc.ticket_id !== data.id) { // άλλη συσκευή πρόλαβε — η δική μας εγγραφή δεν χρησιμοποιείται
    await s.from("pos_tickets").update({ status: "void", closed_at: new Date().toISOString() }).eq("id", data.id);
    return nc;
  }
  const label = cartLabel(nc);
  await s.from("pos_tickets").update({ table_name: label }).eq("id", data.id);
  if (nc.kind !== "table") await s.from("pos_carts").update({ label }).eq("id", nc.id);
  await event(data.id, "open", who.name, { kind: nc.kind, table: nc.kind === "table" ? nc.label : null, customer: nc.customer || null });
  return { ...nc, label };
}

// ---------- χάρτης / ανοιχτές ----------
// ---------- κλείδωμα παραγγελίας ανά συσκευή (ποιος την έχει ανοιχτή / ποιος πληρώνει) ----------
const LOCK_TTL = 30000;
const lockId = (cartId) => "pos_lock_" + cartId;
async function readLock(cartId) {
  const { data } = await (await S()).from("menu").select("data").eq("id", lockId(cartId)).maybeSingle();
  const l = data && data.data;
  return l && Date.now() - Number(l.at || 0) < LOCK_TTL ? l : null;
}
export async function lockCart(cartId, who, mode, force) {
  if (!who.dev) return { ok: true };
  const l = await readLock(cartId);
  if (l && l.dev !== who.dev && (!force || l.mode === "pay")) return { ok: false, by: { name: l.name, mode: l.mode } };
  await (await S()).from("menu").upsert({ id: lockId(cartId), data: { dev: who.dev, name: who.name, mode: mode === "pay" ? "pay" : "edit", at: Date.now() }, updated_at: new Date().toISOString() });
  return { ok: true, taken: !!(l && l.dev !== who.dev) };
}
export async function unlockCart(cartId, who) {
  const l = await readLock(cartId);
  if (l && l.dev === who.dev) await (await S()).from("menu").delete().eq("id", lockId(cartId));
  return { ok: true };
}
// για αλλαγές: απορρίπτεται αν την κρατά ΑΛΛΗ συσκευή
export async function assertUnlocked(cartId, who) {
  if (!who.dev) return;
  const l = await readLock(cartId);
  if (l && l.dev !== who.dev) throw Object.assign(new Error(`Το ${l.mode === "pay" ? "πληρώνει" : "έχει ανοιχτό"} ο/η ${l.name} σε άλλη συσκευή.`), { locked: true });
}
async function allLocks() {
  const { data } = await (await S()).from("menu").select("id,data").like("id", "pos_lock_%");
  const m = {};
  for (const r of data || []) if (r.data && Date.now() - Number(r.data.at || 0) < LOCK_TTL) m[r.id.slice(9)] = { name: r.data.name, mode: r.data.mode, dev: r.data.dev };
  return m;
}

// Υγεία εκτυπώσεων: χαρτιά με σφάλμα (10′) ή που περιμένουν > 40″ (κανένα PapaPrint δεν τρέχει)
let _ph = null, _phAt = 0;
export async function printHealth() {
  if (_ph && Date.now() - _phAt < 10000) return _ph;
  const s = await S();
  const [{ data: errs }, { data: stuck }, { data: prs }] = await Promise.all([
    s.from("pos_print_jobs").select("printer_id,error,created_at").eq("status", "error").gte("created_at", new Date(Date.now() - 600000).toISOString()).limit(50),
    s.from("pos_print_jobs").select("printer_id,created_at").eq("status", "queued").lt("created_at", new Date(Date.now() - 40000).toISOString()).gte("created_at", new Date(Date.now() - 3600000).toISOString()).limit(50),
    s.from("pos_printers").select("id,name"),
  ]);
  const nm = new Map((prs || []).map((p) => [p.id, p.name]));
  const bad = {};
  for (const e of errs || []) bad[nm.get(e.printer_id) || "Εκτυπωτής"] = e.error || "σφάλμα";
  const waiting = (stuck || []).length;
  _ph = { errors: Object.entries(bad).map(([name, error]) => ({ name, error })), waiting };
  _phAt = Date.now();
  return _ph;
}

export async function floor(who) {
  const s = await S();
  const [areas, tables, carts, locks] = await Promise.all([
    s.from("res_areas").select("id,name,sort,width,height,decor").order("sort"),
    s.from("res_tables").select("id,name,area_id,seats,active,sort,x,y,w,h,shape,rot").eq("active", true).order("sort"),
    s.from("pos_carts").select("*").order("opened_at"),
    allLocks().catch(() => ({})),
  ]);
  // ό,τι δεν εξαρτάται από τα παραπάνω τρέχει παράλληλα (ρυθμίσεις, κρατήσεις, υγεία, εκτυπωτές)
  const [rs, setRes, prH] = await Promise.all([
    s.from("res_settings").select("data").eq("id", 1).maybeSingle().then((r) => (r.data && r.data.data) || {}, () => ({})),
    settings().catch(() => null),
    printHealth().catch(() => null),
  ]);
  const floors = rs.area_floors || {};
  const fin = rs.table_finish || {};
  const open = (carts.data || []).filter((c) => (c.items || []).some((i) => i.status !== "cancelled") || c.ticket_id).map((c) => {
    const items = (c.items || []).filter((i) => i.qty > 0);
    const dr = items.filter((i) => i.status === "draft"), se = items.filter((i) => i.status === "sent");
    return {
      id: c.id, ticket_no: c.ticket_id, day_no: c.day_no || null, table_id: c.table_id, table_name: cartLabel(c), opened_at: c.opened_at, waiter: c.waiter, kind: c.kind,
      customer: c.customer, stage: c.stage, dispatched_at: c.dispatched_at, note: c.note,
      lock: locks[c.id] && (!who || locks[c.id].dev !== who.dev) ? { name: locks[c.id].name, mode: locks[c.id].mode } : null,
      nf: se.some((i) => i.nf), nf_at: (se.find((i) => i.nf) || {}).sent_at || null,
      drafts: dr.reduce((a, i) => a + i.qty, 0), dsum: dr.reduce((a, i) => a + i.qty * i.price_cents, 0),
      due: se.reduce((a, i) => a + left(i) * i.price_cents, 0),
      paid: se.reduce((a, i) => a + (i.paid_qty || 0) * i.price_cents, 0),
      total: se.reduce((a, i) => a + (i.qty - (i.comp_qty || 0)) * i.price_cents, 0),
      items: c.table_id ? [] : items.map((i) => ({ name: i.name, qty: i.qty - (i.comp_qty || 0), extras: (i.extras || []).map((e) => e.name), notes: i.notes, draft: i.status === "draft" })),
    };
  });
  let pcfg = {};
  let F = features({});
  try { const { pos: P, F: FF } = setRes || (await settings()); F = FF; pcfg = { hand: !!P.hand_enabled, autoprint: P.receipt_autoprint !== false, F, live: !!P.live && W.liveCredsOk(), terms: (() => { const l = [...(P.card_devices || [])]; if (P.card_device && !l.some((x) => String(x.id) === String(P.card_device))) l.unshift({ id: P.card_device, name: "Ταμείο" }); return l; })(), term_default: P.card_device || null }; } catch {}
  // τραπέζια που έχει ανοίξει σερβιτόρος (μέσα στην παραγγελία) χωρίς ακόμα είδη → ροζ στο πλάνο
  pcfg.editing = (carts.data || []).filter((c) => c.kind === "table" && c.table_id && !c.ticket_id && !(c.items || []).some((i) => i.status !== "cancelled") && locks[c.id]).map((c) => c.table_id);
  let resErr = null;
  const [health, res] = await Promise.all([
    (async () => { try { const { checkHealth } = await import("./health"); return F.health_enabled && F.health_bar ? (await checkHealth()).issues : []; } catch { return []; } })(),
    F.res_enabled ? todayRes(s).catch((e) => { resErr = e.message; return []; }) : [],
  ]);
  return { areas: (areas.data || []).map((a) => ({ ...a, floor: floors[a.id] || "plain" })), tables: (tables.data || []).map((t) => (fin[t.id] ? { ...t, finish: fin[t.id] } : t)), open, res, health, ...(resErr ? { res_err: resErr } : {}), print: prH, cfg: pcfg };
}

// ---------- κρατήσεις της ημέρας (για τον χάρτη / άνοιγμα τραπεζιού) ----------
const athensDay = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Athens" });
async function todayRes(s) {
  const { data, error } = await s.from("reservations").select("id,res_time,party_size,name,phone,notes,status,table_ids,area_pref")
    .eq("res_date", athensDay()).in("status", ["pending", "confirmed", "seated"]).order("res_time");
  if (error) throw new Error(error.message);
  return (data || []).map((x) => ({ id: x.id, time: String(x.res_time || "").slice(0, 5), party: x.party_size, name: x.name, phone: x.phone, notes: x.notes || "", status: x.status, table_ids: x.table_ids || [], area: x.area_pref || null }));
}
// Άτομα τραπεζιού: σημείωση «👥 N άτ.» + είδος ανά άτομο (π.χ. ψωμί) ως πρόχειρο
export async function setCovers(cartId, n, who) {
  const F = await feat();
  n = Math.max(0, Math.min(F.covers_max || 50, Math.round(Number(n) || 0)));
  await mutateCart(cartId, (x) => {
    const rest = String(x.note || "").replace(/\s*👥\s*\d+\s*άτ\.\s*(\|\s*)?/g, "").trim();
    return { note: (n ? `👥 ${n} άτ.` + (rest ? " | " + rest : "") : rest || null) };
  });
  if (n && F.cover_item) {
    const c = await getCart(cartId);
    const lines = (c.items || []).filter((l) => l.item_id === F.cover_item && l.qty > 0);
    const have = lines.reduce((a, l) => a + l.qty, 0);
    const want = n * Math.max(1, F.cover_per_person || 1);
    if (want > have) { try { await addDraft(cartId, { itemId: F.cover_item, qty: want - have }, who); } catch (e) { if (!/ΤΕΛΕΙΩΣΕΙ|διαθέσιμο/.test(e.message)) throw e; } }
    else if (want < have) {
      const d = lines.find((l) => l.status === "draft");
      if (d) { const nq = d.qty - Math.min(d.qty, have - want); await updateDraft(cartId, d.k, { qty: nq }, who); }
    }
  }
  return { ok: true, covers: n };
}

// «Ήρθε η κράτηση»: ανοίγει το τραπέζι με όνομα/άτομα/σημειώσεις και σημειώνει την κράτηση «ήρθε»
export async function seatReservation(resId, tableId, who) {
  const s = await S();
  const { data: rv } = await s.from("reservations").select("id,res_date,res_time,party_size,name,phone,notes,status,table_ids").eq("id", resId).maybeSingle();
  if (!rv) throw new Error("Δεν βρέθηκε η κράτηση.");
  if (!["pending", "confirmed", "seated"].includes(rv.status)) throw new Error("Η κράτηση είναι ακυρωμένη / ολοκληρωμένη.");
  const tid = Number(tableId) || (rv.table_ids || [])[0];
  if (!tid) throw new Error("Διάλεξε τραπέζι.");
  const cartId = await openTicket(tid, who);
  try { const F = await feat(); if (F.covers_ask || F.cover_item) await setCovers(cartId, rv.party_size, who); } catch {}
  const note = `📅 ${rv.name || "Κράτηση"} · ${rv.party_size} άτ. · ${String(rv.res_time || "").slice(0, 5)}${rv.notes ? " · " + rv.notes : ""}`.slice(0, 200);
  await mutateCart(cartId, (x) => ({ note: x.note && !String(x.note).startsWith("📅") ? x.note + " | " + note : note }));
  const ids = (rv.table_ids || []).map(Number);
  await s.from("reservations").update({ status: "seated", ...(ids.includes(tid) ? {} : { table_ids: ids.length ? ids : [tid] }) }).eq("id", rv.id);
  return cartId;
}

// ---------- άνοιγμα ----------
export async function openTicket(tableId, who) { return (await openTicketEx(tableId, who)).id; }
export async function openTicketEx(tableId, who) {
  const s = await S();
  const { data: ex } = await s.from("pos_carts").select("id,items,note").eq("table_id", tableId).maybeSingle();
  if (ex) return { id: ex.id, fresh: !(ex.items || []).length && !/👥/.test(ex.note || "") };
  const { data: t } = await s.from("res_tables").select("id,name").eq("id", tableId).maybeSingle();
  if (!t) throw new Error("Άγνωστο τραπέζι.");
  const { data, error } = await s.from("pos_carts").insert({ kind: "table", table_id: t.id, label: t.name, waiter: who.name }).select("id").single();
  if (error) {
    const { data: again } = await s.from("pos_carts").select("id").eq("table_id", tableId).maybeSingle();
    if (again) return { id: again.id, fresh: false };
    throw new Error(error.message);
  }
  return { id: data.id, fresh: true };
}

export const PLATFORMS = { wolt: "WOLT", efood: "EFOOD", box: "BOX" }; // προεπιλογές· οι ενεργές από Λειτουργίες → πλατφόρμες
// Πάγκος / πακέτο / τηλεφωνική
function cleanCustomer(customer, plats) {
  const x = customer || {};
  return {
    name: String(x.name || "").trim().slice(0, 80), phone: String(x.phone || "").replace(/[^\d+]/g, "").slice(0, 20),
    address: String(x.address || "").trim().slice(0, 160), floor: String(x.floor || "").trim().slice(0, 40),
    area: String(x.area || "").trim().slice(0, 60), pay: x.pay === "card" ? "card" : x.pay === "paid" ? "paid" : "cash",
    notes: String(x.notes || "").trim().slice(0, 200), type: x.type === "delivery" ? "delivery" : "pickup",
    ...(x.platform && plats && plats[x.platform] ? { platform: x.platform, plabel: plats[x.platform], pcode: String(x.pcode || "").replace(/[^\w#-]/g, "").slice(0, 20) } : {}),
  };
}
export async function openCounter(kind, customer, who) {
  const k = kind === "phone" ? "phone" : "counter";
  let plats = null;
  if (customer && customer.platform) {
    const F = await feat();
    if (!F.platforms_enabled) throw new Error("Οι παραγγελίες πλατφορμών είναι απενεργοποιημένες.");
    plats = Object.fromEntries(F.platforms.filter((p) => p.on).map((p) => [p.id, p.label]));
    if (!plats[customer.platform]) throw new Error("Άγνωστη / ανενεργή πλατφόρμα.");
  }
  const c = k === "phone" || (customer && (customer.name || customer.phone || customer.platform)) ? cleanCustomer(customer, plats) : null;
  const { data, error } = await (await S()).from("pos_carts").insert({ kind: k, customer: c, waiter: who.name, label: k === "phone" ? "ΤΗΛ" : "ΠΑΚΕΤΟ" }).select("*").single();
  if (error) throw new Error(error.message);
  await (await S()).from("pos_carts").update({ label: cartLabel(data) }).eq("id", data.id);
  return data.id;
}

export async function setNote(cartId, note, who) {
  const n = String(note || "").trim().slice(0, 120) || null;
  const c = await mutateCart(cartId, () => ({ note: n }));
  if (c.ticket_id) { await (await S()).from("pos_tickets").update({ note: n }).eq("id", c.ticket_id); await evc(c, "note_text", who.name, { note: n }); }
  return n;
}
export async function updateCustomer(cartId, customer, who) {
  const cu = cleanCustomer(customer);
  const c = await mutateCart(cartId, (x) => {
    if (x.kind === "table") throw new Error("Τα τραπέζια δεν έχουν στοιχεία πελάτη.");
    return { customer: cu, kind: "phone" };
  });
  const label = cartLabel(c);
  await (await S()).from("pos_carts").update({ label }).eq("id", c.id);
  if (c.ticket_id) { await (await S()).from("pos_tickets").update({ customer: cu, kind: "phone", table_name: label }).eq("id", c.ticket_id); await evc(c, "customer", who.name, cu); }
  return cu;
}

// Προβολή: ίδιο σχήμα με πριν (ticket / lines / rounds / receipts / due)
export async function ticketView(id) {
  const s = await S();
  const c = await getCart(id);
  const [rounds, receipts] = c.ticket_id ? await Promise.all([
    s.from("pos_rounds").select("*").eq("ticket_id", c.ticket_id).order("id"),
    s.from("pos_receipts").select("id,payment,total_cents,receipt_mark,receipt_num,receipt_url,verified,waiter,created_at").eq("ticket_id", c.ticket_id).order("id"),
  ]) : [{ data: [] }, { data: [] }];
  const lines = (c.items || []).filter((i) => i.qty > 0).map((i) => ({ ...i, id: i.k, paid_qty: i.paid_qty || 0, comp_qty: i.comp_qty || 0 }));
  const sent = lines.filter((l) => l.status === "sent");
  return {
    ticket: { id: c.id, ticket_no: c.ticket_id, day_no: c.day_no || null, pending: c.pending ? { total: c.pending.total, at: c.pending.at } : null, kind: c.kind, table_id: c.table_id, table_name: cartLabel(c), customer: c.customer, note: c.note, stage: c.stage, dispatched_at: c.dispatched_at, waiter: c.waiter, opened_at: c.opened_at, wrapp_table_id: c.wrapp_table_id, status: "open" },
    lines, rounds: rounds.data || [], receipts: receipts.data || [],
    due: sent.reduce((a, l) => a + left(l) * l.price_cents, 0),
    total: sent.reduce((a, l) => a + l.qty * l.price_cents, 0),
  };
}

// ---------- πρόχειρα είδη (μόνο στο καλάθι) ----------
let _cat = null, _catAt = 0;
// Κανάλι τιμής: τραπέζι | πακέτο | delivery (τηλεφωνική διανομή ή πλατφόρμα)
export const priceChan = (c) => (!c || c.kind === "table" ? "table" : c.customer && (c.customer.type === "delivery" || c.customer.platform) ? "dlv" : "pack");
export const priceFor = (it, c) => { const ch = priceChan(c); return ch === "table" ? it.price : ch === "dlv" ? (it.pDl || it.pPk || it.price) : (it.pPk || it.price); };
// έξτρα με τροποποιητή (Χωρίς / Λίγο / Πολύ / Στο πλάι)
function pickX(extras, g, F) {
  const ok = new Set((F && F.xmods_enabled !== false && F.xmods) || []);
  const qtyOn = !F || F.xqty_enabled !== false;
  const m = new Map();
  for (const e of extras || []) {
    if (e.group !== g.id) continue;
    const o = g.options.find((x) => x.id === e.option); if (!o) continue;
    const mod = e.mod && ok.has(String(e.mod)) ? String(e.mod) : null;
    const k = o.id; const cur = m.get(k);
    if (cur) { if (qtyOn && g.multi) cur.n = Math.min(9, cur.n + 1); continue; }
    m.set(k, { o, mod, n: 1 });
  }
  return [...m.values()];
}
// ποσότητα έξτρα (π.χ. 2× Τζατζίκι): ένα στοιχείο με όνομα «2× …» και τιμή ×2
const chosenX = (g, { o, mod, n = 1 }, F) => ({ group: g.name, name: (n > 1 ? n + "× " : "") + xName(mod, o.name), price_cents: xPrice(mod, o.price_cents, F) * n, ...(mod || n > 1 ? { base: o.name } : {}), ...(mod ? { mod } : {}), ...(n > 1 ? { qty: n } : {}) });
async function catalogCached(ttl = 20000) {
  if (!_cat || Date.now() - _catAt > ttl) { _cat = await catalog(); _catAt = Date.now(); }
  return _cat;
}
// για τις συσκευές: κατάλογος από cache 10″ (το «τελείωσε» τον ακυρώνει αμέσως)
export const catalogFast = () => catalogCached(10000);

// Κόστος διανομής (είδος «deliv_fee», κατηγορία Κουβέρ) στις ανοιχτές τηλεφωνικές διανομές που δεν το έχουν.
// Αν η παραγγελία έχει ήδη σταλεί στην κουζίνα, το είδος στέλνεται κι αυτό (χωρίς χαρτί) για να μπει στο σύνολο.
export async function applyDelivFee(who, itemId = "deliv_fee") {
  _cat = null;
  const { data } = await (await S()).from("pos_carts").select("id,customer,items").is("table_id", null);
  const out = [];
  for (const c of data || []) {
    const cu = c.customer || {};
    if (cu.type !== "delivery" || cu.platform) continue;
    const live = (c.items || []).filter((l) => l.qty > 0 && l.status !== "cancelled");
    if (!live.length || live.some((l) => l.item_id === itemId || /διανομ|μεταφορ/i.test(l.name || ""))) continue;
    try {
      await addDraft(c.id, { itemId, qty: 1 }, who);
      if (live.some((l) => l.status === "sent")) await sendRound(c.id, who, { noPrint: true });
      out.push({ id: c.id, name: cu.name || cu.phone || "", ok: true });
    } catch (e) { out.push({ id: c.id, name: cu.name || cu.phone || "", error: e.message }); }
  }
  return { list: out };
}
export async function addDraft(cartId, { itemId, qty = 1, notes, extras }, who) {
  const { items, groups } = await catalogCached();
  const it = items.find((x) => x.id === itemId);
  if (!it) throw new Error("Το είδος δεν είναι διαθέσιμο.");
  if (it.soldout) throw new Error(`Το «${it.name}» έχει ΤΕΛΕΙΩΣΕΙ για σήμερα.`);
  const c0 = await getCart(cartId);
  // ΦΠΑ ανάλογα με το πού καταναλώνεται: τραπέζι = επιτόπια, αλλιώς πακέτο
  const vat = c0.kind === "table" ? it.vat : (it.vatP != null ? it.vatP : it.vat);
  const cls = it.cls || {};
  if (it.only) {
    if (it.only === "table" && c0.kind !== "table") throw new Error(`Το «${it.name}» είναι μόνο για τραπέζι.`);
    if (it.only === "pack" && c0.kind === "table") throw new Error(`Το «${it.name}» είναι μόνο για πακέτο.`);
  }
  const chosen = [];
  const FX = await feat();
  for (const gid of it.extras || []) {
    const g = groups.find((x) => x.id === gid);
    if (!g) continue;
    const picks = pickX(extras, g, FX);
    if (g.required && !picks.length) throw new Error(`Διάλεξε «${g.name}».`);
    if (!g.multi && picks.length > 1) throw new Error(`«${g.name}»: μία επιλογή.`);
    for (const p of picks) chosen.push(chosenX(g, p, FX));
  }
  const unit = priceFor(it, c0) + chosen.reduce((a, e) => a + e.price_cents, 0);
  const n = String(notes || "").trim().slice(0, 200) || null;
  const sig = JSON.stringify(chosen.map((e) => e.name));
  qty = Math.max(1, Math.min(999, Math.round(Number(qty) || 1)));
  await mutateCart(cartId, (c) => {
    const list = (c.items || []).slice();
    const i = n ? -1 : list.findIndex((l) => l.status === "draft" && l.item_id === it.id && !l.notes && JSON.stringify((l.extras || []).map((e) => e.name)) === sig);
    if (i >= 0) list[i] = { ...list[i], qty: list[i].qty + qty };
    else list.push({ k: rid(), item_id: it.id, category_id: it.cat, name: it.name, qty, price_cents: unit, vat, cls: cls.cat || null, ctype: cls.type || null, notes: n, extras: chosen, status: "draft", by: who.name, at: new Date().toISOString() });
    return { items: list };
  });
}
// Αλλαγή πρόχειρου είδους: ποσότητα, σχόλιο, έξτρα (ξαναϋπολογίζει τιμή), χειροκίνητη τιμή (δικαίωμα «price»)
export async function updateDraft(cartId, key, { qty, notes, extras, price_cents, reason, hold }, who) {
  const reasonReq = price_cents != null ? (await feat()).price_reason_required : true;
  let extrasPatch = null;
  if (extras !== undefined) {
    const c0 = await getCart(cartId);
    const l0 = (c0.items || []).find((l) => l.k === String(key));
    if (!l0) throw new Error("Το είδος δεν βρέθηκε.");
    const { items, groups } = await catalogCached();
    const it = items.find((x) => x.id === l0.item_id);
    if (!it) throw new Error("Το είδος δεν υπάρχει πια στον κατάλογο.");
    const chosen = [];
    const FX = await feat();
    for (const gid of it.extras || []) {
      const g = groups.find((x) => x.id === gid);
      if (!g) continue;
      const picks = pickX(extras, g, FX);
      if (g.required && !picks.length) throw new Error(`Διάλεξε «${g.name}».`);
      if (g.max && picks.length > g.max) throw new Error(`Έως ${g.max} επιλογές στο «${g.name}».`);
      for (const p of picks) chosen.push(chosenX(g, p, FX));
    }
    extrasPatch = { extras: chosen, price_cents: priceFor(it, c0) + chosen.reduce((a, e) => a + e.price_cents, 0), manual_price: null, orig_cents: null };
  }
  let pricePatch = null;
  if (price_cents != null) {
    if (!who || !(who.perms || []).includes("price")) throw new Error("Δεν έχεις δικαίωμα αλλαγής τιμής. Ζήτα από τον διαχειριστή.");
    const v = Math.round(Number(price_cents));
    if (!(v >= 0) || v > 100000) throw new Error("Μη έγκυρη τιμή.");
    pricePatch = v;
  }
  let logged = null;
  await mutateCart(cartId, (c) => {
    const list = (c.items || []).slice();
    const i = list.findIndex((l) => l.k === String(key));
    if (i < 0 || list[i].status !== "draft") throw new Error("Το είδος έχει ήδη σταλεί.");
    if (qty != null && Number(qty) <= 0) { list.splice(i, 1); return { items: list }; }
    let l = { ...list[i], ...(qty != null ? { qty: Math.min(999, Math.round(Number(qty))) } : {}), ...(notes !== undefined ? { notes: String(notes || "").trim().slice(0, 200) || null } : {}) };
    if (extrasPatch) l = { ...l, ...extrasPatch };
    if (hold !== undefined) l = { ...l, hold: !!hold };
    if (pricePatch != null) {
      const orig = l.orig_cents != null ? l.orig_cents : l.price_cents;
      const why = String(reason || "").trim().slice(0, 120);
      if (pricePatch < orig && !why && reasonReq) throw new Error("Γράψε λόγο για την έκπτωση / το κέρασμα.");
      logged = { item: l.item_id, name: l.name, qty: l.qty, from: l.price_cents, to: pricePatch, orig, reason: why || null, table: c.label || null };
      l = pricePatch === orig ? { ...l, price_cents: orig, manual_price: null, orig_cents: null, disc_reason: null } : { ...l, price_cents: pricePatch, manual_price: who.name, orig_cents: orig, disc_reason: why || null };
    }
    list[i] = l;
    return { items: list };
  });
  if (logged) { try { const c = await getCart(cartId); await event(c.ticket_id || null, "price", who.name, logged); } catch {} }
}
export async function clearDrafts(cartId) {
  await mutateCart(cartId, (c) => ({ items: (c.items || []).filter((l) => l.status !== "draft") }));
}

// ---------- εκτυπώσεις ----------
async function routePrinters() {
  const { data } = await (await S()).from("pos_printers").select("*").eq("active", true).order("sort");
  return data || [];
}
// «Συγκεντρωτικός» εκτυπωτής: έχει την ειδική κατηγορία "__all__" και παίρνει ΟΛΗ την παραγγελία (επιπλέον της δρομολόγησης)
const ALL = "__all__";
const DELIV_FEE_CENTS = 150; // κόστος διανομής τηλεφωνικών delivery (στο χαρτί)
const isSummary = (p) => (p.categories || []).includes(ALL);
function printerFor(all, line) {
  const printers = all.filter((p) => !isSummary(p));
  return (
    printers.find((p) => (p.items || []).includes(line.item_id)) ||
    printers.find((p) => (p.categories || []).includes(line.category_id)) ||
    printers.find((p) => p.is_default) ||
    printers[0] || null
  );
}
// Τύπος παραγγελίας για το μαύρο πλαίσιο στα χαρτιά
function otype(kind, cu) {
  if (kind === "table") return "ΤΡΑΠΕΖΙ";
  if (kind === "phone") return cu && cu.type === "delivery" ? "ΔΙΑΝΟΜΗ · DELIVERY" : "ΤΗΛΕΦΩΝΙΚΗ · ΠΑΡΑΛΑΒΗ";
  if (kind === "counter") return cu && cu.type === "delivery" ? "ΔΙΑΝΟΜΗ · DELIVERY" : "ΠΑΚΕΤΟ";
  return null;
}
async function queueTickets(kind, ticket, lines, who, extra = {}) {
  let printers = await routePrinters();
  if ((kind === "order" || kind === "cancel") && !(extra && extra.reprint)) await kdsFeed(kind, ticket, lines, who, extra, printers).catch(() => {});
  if (extra && extra.hold) return; // «αργότερα»: η κουζίνα τα βλέπει ως αναμονή, χαρτί βγαίνει με το Fire
  // Χαρτιά κουζίνας ανά κανάλι: posts (πόστα) | summary (μόνο ένα συγκεντρωτικό) | none (κανένα)
  let kmode = "posts", ksum = null, kposts = [], sumDone = false;
  let omsg = null;
  try { const P = (await settings()).pos; if (kind === "order" && ticket.kind !== "table" && P.order_msg_on && P.order_msg) omsg = String(P.order_msg).slice(0, 600); const km = (P.kitchen_by || {})[ticket.kind || ""] || {}; kmode = km.mode || "posts"; ksum = km.printer || null; kposts = (km.posts || []).map(Number).filter(Boolean); } catch {}
  if (extra && extra.reprint) kmode = extra.only ? "posts" : kmode === "none" ? "summary" : kmode;
  if (extra && extra.forceSummary) { kmode = "summary"; kposts = []; if (extra.sumPrinter) ksum = extra.sumPrinter; }
  if (kmode === "none") return;
  if (kmode === "summary") {
    const target = (ksum && printers.find((p) => p.id === Number(ksum))) || printers.find(isSummary) || printers.find((p) => p.is_default) || printers[0];
    if (!target) return;
    let cats0 = [];
    try { cats0 = (await catalogCached()).cats || []; } catch {}
    // delivery: τιμές ανά είδος + κόστος διανομής + σύνολο στο συγκεντρωτικό
    const dcu = extra.customer || null;
    const dlv = kind === "order" && dcu && dcu.type === "delivery";
    const ls = lines.map((l) => { const ci = cats0.findIndex((c) => c.id === l.category_id); return { name: l.name, qty: l.qty, notes: l.notes || null, extras: (l.extras || []).map((e) => e.name), ...(dlv ? { price_cents: l.price_cents || 0 } : {}), ...(ci >= 0 ? { cat: cats0[ci].name, cat_ord: ci } : {}) }; });
    const fee = dlv && !dcu.platform && !lines.some((l) => /διανομ|μεταφορ|delivery/i.test(l.name || "")) ? DELIV_FEE_CENTS : 0;
    const money = dlv ? { prices: true, fee_cents: fee, total_cents: fee + lines.reduce((a, l) => a + (l.qty || 0) * (l.price_cents || 0), 0) } : {};
    await (await S()).from("pos_print_jobs").insert({ printer_id: target.id, kind, title: `${kind === "cancel" ? "ΑΚΥΡΩΣΗ · " : ""}${ticket.table_name}`, body: { table: ticket.table_name, otype: otype(ticket.kind, extra.customer), waiter: who.name, at: new Date().toISOString(), lines: ls, summary: true, ...extra, ...money, ...(omsg ? { msg: omsg } : {}) } });
    if (!kposts.length) return;
    sumDone = true; // + συγκεκριμένα πόστα
  }
  let cats = [];
  try { cats = (await catalogCached()).cats || []; } catch {}
  // «Χαρτιά»: στον ίδιο εκτυπωτή, κατηγορίες με διαφορετικό αριθμό χαρτιού τυπώνονται σε ξεχωριστό δελτίο
  let paperOf = {}, paperItem = {};
  try { const P = (await settings()).pos; paperOf = P.paper_of || {}; paperItem = P.paper_item || {}; } catch {}
  const by = new Map();
  for (const l of lines) {
    const p = printerFor(printers, l);
    const k = (p ? p.id : 0) + ":" + (Number(paperItem[l.item_id]) || Number(paperOf[l.category_id]) || 1);
    if (!by.has(k)) by.set(k, []);
    const ci = cats.findIndex((c) => c.id === l.category_id);
    by.get(k).push({ name: l.name, qty: l.qty, notes: l.notes || null, extras: (l.extras || []).map((e) => e.name), ...(ci >= 0 ? { cat: cats[ci].name, cat_ord: ci } : {}) });
  }
  const s = await S();
  const only = extra && extra.only;
  for (const [key, ls] of by) {
    const pid = Number(String(key).split(":")[0]);
    if (only && pid !== only) continue;
    if (sumDone && !kposts.includes(pid)) continue;
    await s.from("pos_print_jobs").insert({
      printer_id: pid || null, kind,
      title: `${kind === "cancel" ? "ΑΚΥΡΩΣΗ · " : ""}${ticket.table_name}`,
      body: { table: ticket.table_name, otype: otype(ticket.kind, extra.customer), waiter: who.name, at: new Date().toISOString(), lines: ls, ...extra },
    });
  }
  // συγκεντρωτικοί: ένα δελτίο με όλα τα είδη, ομαδοποιημένα ανά κατηγορία
  if (sumDone) return;
  for (const p of printers.filter(isSummary).filter((p) => !only || p.id === only)) {
    const ls = [...by.values()].flat();
    if (!ls.length) continue;
    await s.from("pos_print_jobs").insert({
      printer_id: p.id, kind,
      title: `${kind === "cancel" ? "ΑΚΥΡΩΣΗ · " : ""}ΣΥΝΟΛΙΚΟ · ${ticket.table_name}`,
      body: { table: ticket.table_name, otype: otype(ticket.kind, extra.customer), waiter: who.name, at: new Date().toISOString(), lines: ls, summary: true, ...extra },
    });
  }
}

// ---------- KDS (οθόνη κουζίνας): κάθε αποστολή/ακύρωση γράφεται ως γεγονός «kds_order» / «kds_cancel» ----------
async function kdsFeed(kind, ticket, lines, who, extra, printers) {
  let cats = [];
  try { cats = (await catalogCached()).cats || []; } catch {}
  const ls = lines.filter((l) => l.qty > 0).map((l) => {
    const ci = cats.findIndex((c) => c.id === l.category_id);
    const p = printerFor(printers, l);
    return { name: l.name, qty: l.qty, notes: l.notes || null, extras: (l.extras || []).map((e) => e.name), item_id: l.item_id || null, ...(ci >= 0 ? { cat: cats[ci].name, cat_ord: ci } : {}), ...(p ? { post: p.id, post_name: p.name } : {}) };
  });
  if (!ls.length) return;
  const cu = extra.customer || null;
  await (await S()).from("pos_events").insert({
    ticket_id: ticket.tid || null, kind: "kds_" + kind, who: who.name,
    data: { table: String(ticket.table_name || "").replace(/^ΕΠΑΝΕΚΤΥΠΩΣΗ · /, ""), chan: ticket.kind || null, otype: otype(ticket.kind, cu), waiter: who.name, at: new Date().toISOString(),
      round: extra.round || null, service: extra.service || null, note: extra.note || null, reason: extra.reason || null, hold: !!extra.hold, fire: !!extra.fire,
      customer: cu ? { name: cu.name || null, phone: cu.phone || null, address: cu.address || null, type: cu.type || null } : null, lines: ls },
  });
}

// 🔥 Fire: τα είδη «αργότερα» του τραπεζιού πάνε τώρα στην κουζίνα (χαρτί + KDS)
export async function fireHeld(cartId, who) {
  const c = await getCart(cartId);
  const held = (c.items || []).filter((l) => l.status === "sent" && l.held && l.qty > 0);
  if (!held.length) throw new Error("Δεν υπάρχουν είδη σε αναμονή.");
  const keys = new Set(held.map((l) => l.k));
  await mutateCart(c.id, (x) => ({ items: (x.items || []).map((l) => (keys.has(l.k) ? (({ held: _h, ...rest }) => ({ ...rest, fired_at: new Date().toISOString() }))(l) : l)) }));
  await queueTickets("order", { table_name: cartLabel(c), kind: c.kind, tid: c.ticket_id }, held, who, { fire: true, note: c.note || null });
  if (c.ticket_id) await event(c.ticket_id, "fire", who.name, { items: held.map((l) => `${l.qty}× ${l.name}`) });
  return { ok: true, n: held.length };
}

// ---------- αποστολή γύρου = δελτίο 8.6 ----------
// όνομα για τα παραστατικά: είδος + έξτρα (η τιμή μονάδας τα περιλαμβάνει ήδη)
const fiscalName = (l) => (l.extras && l.extras.length ? `${l.name} (${l.extras.map((e) => e.name).join(", ")})` : l.name).slice(0, 200);

// ---------- αποστολή γύρου (τραπέζι = δελτίο 8.6) ----------
export async function sendRound(cartId, who, opt = {}) {
  const s = await S();
  let c = await getCart(cartId);
  const drafts = (c.items || []).filter((l) => l.status === "draft" && l.qty > 0);
  if (!drafts.length) throw new Error("Δεν υπάρχουν είδη για αποστολή.");
  c = await ensureTicket(c, who);
  const { count } = await s.from("pos_rounds").select("id", { count: "exact", head: true }).eq("ticket_id", c.ticket_id);
  const ticket = { table_name: cartLabel(c), kind: c.kind, tid: c.ticket_id };
  // Η κουζίνα τυπώνει αμέσως· το δελτίο 8.6 (τραπέζια) εκδίδεται αμέσως μετά με issueNotes (ξεχωριστό αίτημα),
  // ώστε ο σερβιτόρος να μην περιμένει την ΑΑΔΕ. Τα είδη σημειώνονται nf (no fiscal) μέχρι να πάρουν ΜΑΡΚ.
  const { data: round } = await s.from("pos_rounds").insert({ ticket_id: c.ticket_id, waiter: who.name }).select("id").single();
  const keys = new Set(drafts.map((l) => l.k));
  const at = new Date().toISOString();
  const nf = c.kind === "table";
  const fireOn = (await feat()).fire_enabled;
  await mutateCart(c.id, (x) => ({ items: (x.items || []).map((l) => (keys.has(l.k) && l.status === "draft" ? { ...l, status: "sent", round_id: round.id, sent_at: at, ...(nf ? { nf: true } : {}), ...(l.hold && c.kind === "table" && fireOn ? { held: true } : {}) } : l)) }));
  await event(c.ticket_id, "send", who.name, { round_id: round.id, items: drafts.map((l) => ({ name: l.name, qty: l.qty, extras: (l.extras || []).map((e) => e.name) })) });
  if (!opt.noPrint) {
    const later = c.kind === "table" && (await feat()).fire_enabled ? drafts.filter((l) => l.hold) : [];
    const now = drafts.filter((l) => !later.includes(l));
    const ex = { round: (count || 0) + 1, customer: c.customer || null, service: opt.service || null, note: c.note || null };
    if (now.length) await queueTickets("order", ticket, now, who, ex);
    if (later.length) await queueTickets("order", ticket, later, who, { ...ex, hold: true });
  }
  return { round_id: round.id, mark: null, note_pending: nf };
}

// Έκδοση των εκκρεμών δελτίων 8.6 ενός τραπεζιού, με τη σειρά των γύρων. Ασφαλές για ταυτόχρονες κλήσεις:
// κάθε γύρος «κλειδώνεται» ατομικά (note_id = "claim:…") και μόνο ο παλαιότερος εκκρεμής γύρος προχωράει.
// Επισκευή: γραμμές που έμειναν σημαδεμένες «χωρίς δελτίο» (nf) ενώ ο γύρος τους έχει ήδη ΜΑΡΚ ή έχει ακυρωθεί
async function healNf(cartId) {
  const s = await S();
  const c = await getCart(cartId);
  const nfRounds = [...new Set((c.items || []).filter((l) => l.nf && l.round_id).map((l) => l.round_id))];
  if (!nfRounds.length) return c;
  const { data: rs } = await s.from("pos_rounds").select("id,note_mark,status").in("id", nfRounds);
  const ok = new Set((rs || []).filter((r) => r.note_mark || r.status !== "sent").map((r) => r.id));
  if (!ok.size) return c;
  return mutateCart(cartId, (x) => ({ items: (x.items || []).map((l) => (l.nf && ok.has(l.round_id) ? (({ nf, ...rest }) => rest)(l) : l)) }));
}

export async function issueNotes(cartId, who) {
  const s = await S();
  let issued = 0;
  await healNf(cartId).catch(() => {});
  for (let guard = 0; guard < 20; guard++) {
    const c = await getCart(cartId);
    if (c.kind !== "table" || !c.ticket_id) return { issued, pending: 0 };
    const { data: rs, error: rsErr } = await s.from("pos_rounds").select("id,note_id,note_mark,status,sent_at").eq("ticket_id", c.ticket_id).is("note_mark", null).eq("status", "sent").order("id");
    if (rsErr) throw new Error("Γύροι τραπεζιού: " + rsErr.message);
    const pend = (rs || []).filter((r) => (c.items || []).some((l) => l.round_id === r.id && l.status === "sent"));
    if (!pend.length) return { issued, pending: 0 };
    const r = pend[0];
    let claim = "claim:" + Date.now();
    const staleClaim = !!(r.note_id && r.note_id.startsWith("claim:"));
    if (r.note_id && r.note_id.startsWith("claim:")) {
      if (Date.now() - Number(r.note_id.slice(6)) < 45000) return { issued, pending: pend.length, busy: true }; // το εκδίδει άλλο αίτημα
      const { data: re } = await s.from("pos_rounds").update({ note_id: claim }).eq("id", r.id).eq("note_id", r.note_id).select("id");
      if (!re || !re.length) return { issued, pending: pend.length, busy: true };
    } else {
      const { data: cl } = await s.from("pos_rounds").update({ note_id: claim }).eq("id", r.id).is("note_id", null).is("note_mark", null).select("id");
      if (!cl || !cl.length) return { issued, pending: pend.length, busy: true };
    }
    const ls = (c.items || []).filter((l) => l.round_id === r.id && l.status === "sent" && l.qty > 0);
    try {
      const { pos: P0 } = await settings();
      const nItems = ls.map((l) => ({ name: fiscalName(l), qty: l.qty, price: l.price_cents / 100, vat: Number(l.vat) }));
      // Προηγούμενη απόπειρα που διακόπηκε (π.χ. χρονικό όριο) μπορεί να έχει ΗΔΗ εκδώσει ΔΕΠΑ στη Wrapp → το υιοθετούμε αντί για διπλό
      const roundTotal = Math.round(ls.reduce((a, l) => a + l.qty * l.price_cents, 0));
      const adopt = async (tableId) => {
        if (!tableId) return null;
        const known = new Set();
        const { data: kr } = await s.from("pos_rounds").select("note_mark").eq("ticket_id", c.ticket_id).not("note_mark", "is", null);
        (kr || []).forEach((x) => known.add(String(x.note_mark)));
        const t0 = new Date(r.sent_at).getTime() - 10000;
        const cands = (await W.openOrderNotes()).filter((n) => String(n.table_id) === String(tableId) && !known.has(String(n.mark)) && (!n.issued_at || new Date(n.issued_at).getTime() >= t0));
        for (const n of cands) {
          const inv = await W.getInvoice(n.id).catch(() => null);
          if (inv && Math.round(Number(inv.total) * 100) === roundTotal) return { ...inv, table_id: inv.table_id || tableId, adopted: true };
        }
        return null;
      };
      const findTable = async (name) => { try { const t = (await W.listTables()).find((x) => x.name === name && x.status !== "closed"); return t ? t.id : null; } catch { return null; } };
      let note;
      if (isViva(P0)) { vivaGuard(P0); note = await V.issueOrderNote({ items: nItems }); }
      else {
        const { book86 } = await wrappBooks();
        if (staleClaim) note = await adopt(c.wrapp_table_id || (await findTable(`${c.label} #${c.ticket_id}`)));
      }
      if (!note && !isViva(P0)) {
        const { book86 } = await wrappBooks();
        const args = { bookId: book86, tableId: c.wrapp_table_id || undefined, tableName: c.wrapp_table_id ? undefined : `${c.label} #${c.ticket_id}`, items: nItems };
        try { note = await W.issueOrderNote(args); }
        catch (e1) {
          // Το όνομα τραπεζιού υπάρχει ήδη ανοιχτό στη Wrapp: είτε προηγούμενη απόπειρα έβγαλε ήδη το ΔΕΠΑ (→ υιοθέτηση),
          // είτε έμεινε ανοιχτό τραπέζι χωρίς δελτίο (→ έκδοση πάνω σε αυτό το τραπέζι)
          if (!args.tableName || !/taken_by_available_table|already used/i.test(String(e1.message))) throw e1;
          const tid = await findTable(args.tableName);
          note = tid ? await adopt(tid) : null;
          if (!note) note = tid ? await W.issueOrderNote({ ...args, tableId: tid, tableName: undefined }) : await W.issueOrderNote({ ...args, tableName: `${c.label} #${c.ticket_id}-${Date.now().toString(36).slice(-4)}` });
        }
      }
      if (!note.mark) throw new Error("Η Wrapp δεν επέστρεψε ΜΑΡΚ.");
      await event(c.ticket_id, "note", (who && who.name) || "", { mark: note.mark, id: note.id, round_id: r.id, series: note.series || null, num: note.num ?? null, uid: note.uid || null, auth: note.auth || null, qr: note.qr || null, at: new Date().toISOString(),
        items: ls.map((l) => `${l.qty}× ${l.name}`), lines: ls.map((l) => ({ name: fiscalName(l), qty: l.qty, price_cents: l.price_cents, vat: Number(l.vat) })) });
      if (!c.wrapp_table_id && note.table_id) {
        await s.from("pos_carts").update({ wrapp_table_id: note.table_id }).eq("id", c.id);
        await s.from("pos_tickets").update({ wrapp_table_id: note.table_id }).eq("id", c.ticket_id);
      }
      await s.from("pos_rounds").update({ note_id: note.id, note_mark: note.mark, note_num: note.num != null && note.num !== "" ? String(note.num) : null }).eq("id", r.id);
      await mutateCart(c.id, (x) => ({ items: (x.items || []).map((l) => (l.round_id === r.id && l.nf ? (({ nf, ...rest }) => rest)(l) : l)) }));
      issued++;
      const { pos } = await settings();
      if (pos.depa_auto) await printDepa(c.ticket_id, r.id, who || { name: "" }).catch(() => {});
    } catch (e) {
      await s.from("pos_rounds").update({ note_id: null }).eq("id", r.id).eq("note_id", claim);
      await Promise.resolve(evc(c, "note_error", (who && who.name) || "", { round_id: r.id, error: String(e.message || e).slice(0, 300) })).catch(() => {});
      throw new Error("Το δελτίο παραγγελίας (8.6) δεν εκδόθηκε: " + (e.message || e));
    }
  }
  return { issued, pending: 0 };
}

// ---------- ακύρωση ποσότητας σταλμένου είδους ----------
export async function cancelQty(cartId, key, qty, reason, who) {
  if (!reason || !String(reason).trim()) throw new Error("Γράψε λόγο ακύρωσης.");
  const s = await S();
  const c = await getCart(cartId);
  const line = (c.items || []).find((l) => l.k === String(key));
  if (!line || line.status !== "sent") throw new Error("Το είδος δεν έχει σταλεί.");
  qty = Math.max(1, Math.min(Number(qty) || 1, left(line)));
  const ticket = { table_name: cartLabel(c), kind: c.kind, tid: c.ticket_id };
  const reduce = (list, k, n) => list.map((l) => (l.k === k ? { ...l, qty: l.qty - n } : l)).filter((l) => l.qty > 0 || (l.paid_qty || 0) > 0);
  if (c.kind !== "table") {
    await mutateCart(c.id, (x) => ({ items: reduce(x.items || [], line.k, qty) }));
    await event(c.ticket_id, "cancel_line", who.name, { reason, line: line.name, qty });
    await queueTickets("cancel", ticket, [{ ...line, qty }], who, { reason });
    return { ok: true };
  }
  const { data: round } = await s.from("pos_rounds").select("*").eq("id", line.round_id).maybeSingle();
  if (!round || round.status !== "sent") throw new Error("Ο γύρος δεν είναι ενεργός.");
  const roundLines = (c.items || []).filter((l) => l.round_id === round.id && l.status === "sent");
  if (roundLines.some((l) => (l.paid_qty || 0) > 0 || (l.comp_qty || 0) > 0)) {
    throw new Error("Ο γύρος έχει ήδη (μερικώς) πληρωθεί — δεν ακυρώνεται. Χρησιμοποίησε «Κέρασμα / δεν χρεώθηκε» (διαχειριστής).");
  }
  if (!round.note_mark) {
    if (round.note_id) throw new Error("Εκδίδεται τώρα το δελτίο του γύρου — δοκίμασε ξανά σε λίγα δευτερόλεπτα.");
    // δεν έχει εκδοθεί ακόμη 8.6: απλή αφαίρεση, το δελτίο θα βγει με τις σωστές ποσότητες
    await mutateCart(c.id, (x) => ({ items: reduce(x.items || [], line.k, qty) }));
    const leftInRound = roundLines.some((l) => l.k !== line.k || l.qty - qty > 0);
    if (!leftInRound) await s.from("pos_rounds").update({ status: "cancelled", cancel_reason: reason, cancelled_at: new Date().toISOString() }).eq("id", round.id);
    await event(c.ticket_id, "cancel_line", who.name, { reason, line: line.name, qty, before_note: true });
    await queueTickets("cancel", ticket, [{ ...line, qty }], who, { reason });
    return { ok: true };
  }
  const { pos: P1 } = await settings();
  const viva = isViva(P1);
  const book86 = viva ? null : (await wrappBooks()).book86;
  const cn = viva
    ? await V.cancelOrderNote({ ref: round.note_id, items: roundLines.map((l) => ({ name: fiscalName(l), qty: l.qty, price: l.price_cents / 100, vat: Number(l.vat) })) })
    : await W.cancelOrderNote({ bookId: book86, mark: round.note_mark, tableId: c.wrapp_table_id });
  await printCancelNote(c, cn, round.note_mark, roundLines, reason, who);
  await event(c.ticket_id, "cancel_note", who.name, { mark: round.note_mark, cancel_mark: cn.mark, reason, line: line.name, qty });
  const remaining = roundLines.map((l) => ({ ...l, qty: l.k === line.k ? l.qty - qty : l.qty })).filter((l) => l.qty > 0);
  await s.from("pos_rounds").update({ status: remaining.length ? "replaced" : "cancelled", cancel_mark: cn.mark, cancel_reason: reason, cancelled_at: new Date().toISOString() }).eq("id", round.id);
  let newRound = null;
  if (remaining.length) {
    const rItems = remaining.map((l) => ({ name: fiscalName(l), qty: l.qty, price: l.price_cents / 100, vat: Number(l.vat) }));
    const note = viva ? await V.issueOrderNote({ items: rItems }) : await W.issueOrderNote({ bookId: book86, tableId: c.wrapp_table_id, items: rItems });
    await event(c.ticket_id, "note", who.name, { mark: note.mark, id: note.id, reissue_of: round.note_mark, series: note.series || null, num: note.num ?? null, uid: note.uid || null, auth: note.auth || null, qr: note.qr || null, at: new Date().toISOString(),
      lines: remaining.map((l) => ({ name: fiscalName(l), qty: l.qty, price_cents: l.price_cents, vat: Number(l.vat) })) });
    ({ data: newRound } = await s.from("pos_rounds").insert({ ticket_id: c.ticket_id, waiter: who.name, note_id: note.id, note_mark: note.mark, note_num: note.num != null && note.num !== "" ? String(note.num) : null }).select("id").single());
    await s.from("pos_rounds").update({ replaced_by: newRound.id }).eq("id", round.id);
  }
  await mutateCart(c.id, (x) => ({
    items: reduce(x.items || [], line.k, qty).map((l) => (newRound && l.round_id === round.id ? { ...l, round_id: newRound.id } : l)),
  }));
  await queueTickets("cancel", ticket, [{ ...line, qty }], who, { reason });
  return { ok: true };
}

// ---------- πληρωμή = απόδειξη 11.1 — ΜΟΝΟ εδώ γράφονται γραμμές (pos_lines) ----------
// sel: [{ line_id (κλειδί είδους), qty }] ή all: true
// allowDrafts/sendOnDone: πάγκος με κάρτα σε τερματικό — η κουζίνα παίρνει την παραγγελία ΜΟΝΟ αφού περάσει η κάρτα
export async function pay(cartId, opts, who) {
  // ένα αίτημα πληρωμής τη φορά ανά παραγγελία (διπλό πάτημα / δύο συσκευές → όχι διπλή απόδειξη)
  const s = await S();
  const lid = "pay_lock_" + cartId;
  const { error: le } = await s.from("menu").insert({ id: lid, data: { at: Date.now(), by: who && who.name }, updated_at: new Date().toISOString() });
  if (le) {
    const { data: l } = await s.from("menu").select("data").eq("id", lid).maybeSingle();
    if (l && l.data && Date.now() - Number(l.data.at || 0) < 90000) throw new Error(`Εκδίδεται ήδη απόδειξη γι' αυτή την παραγγελία${l.data.by ? " (" + l.data.by + ")" : ""} — περίμενε λίγα δευτερόλεπτα.`);
    await s.from("menu").upsert({ id: lid, data: { at: Date.now(), by: who && who.name }, updated_at: new Date().toISOString() });
  }
  try { return await payInner(cartId, opts, who); }
  finally { await s.from("menu").delete().eq("id", lid); }
}
async function payInner(cartId, { sel, all, payment = "cash", allowDrafts = false, sendOnDone = null, invoice = null, term = null }, who) {
  const s = await S();
  let c = await getCart(cartId);
  if (!allowDrafts && (c.items || []).some((l) => l.status === "draft")) throw new Error("Υπάρχουν είδη που δεν έχουν σταλεί — στείλε ή αφαίρεσέ τα πρώτα.");
  const sent = (c.items || []).filter((l) => l.status === "sent" || (allowDrafts && l.status === "draft" && l.qty > 0));
  const picks = all
    ? sent.filter((l) => left(l) > 0).map((l) => ({ line: l, qty: left(l) }))
    : (sel || []).map((x) => ({ line: sent.find((l) => l.k === String(x.line_id)), qty: Number(x.qty) })).filter((x) => x.line && x.qty > 0);
  if (!picks.length) throw new Error("Δεν επιλέχθηκε τίποτα για πληρωμή.");
  for (const p of picks) if (p.qty > left(p.line)) throw new Error(`«${p.line.name}»: απομένουν μόνο ${left(p.line)}.`);
  if (c.pending) throw new Error("Υπάρχει πληρωμή σε εξέλιξη στο τερματικό — περίμενε ή ακύρωσέ την.");
  // αριθμός παραγγελίας μόνο αν ολοκληρωθεί κάτι (όχι για κάρτα που ίσως απορριφθεί)
  if (!allowDrafts) c = await ensureTicket(c, who);
  const items = picks.map((p) => ({ name: fiscalName(p.line), qty: p.qty, price: p.line.price_cents / 100, vat: Number(p.line.vat), cls: p.line.cls || null, ctype: p.line.ctype || null }));
  const total = picks.reduce((a, p) => a + p.qty * p.line.price_cents, 0);
  const { pos } = await settings();
  const viva = isViva(pos);
  if (viva) vivaGuard(pos, payment);
  const book111 = viva ? null : (await wrappBooks()).book111;
  // τερματικό: αυτό που διάλεξε η συσκευή (αν είναι ενεργό στο ταμείο), αλλιώς το προεπιλεγμένο
  const allowedTerms = new Set([pos.card_device, ...((pos.card_devices || []).map((d) => d.id))].filter(Boolean).map(String));
  const devPick = term && allowedTerms.has(String(term)) ? String(term) : pos.card_device;
  const posDeviceId = !viva && onTerminal(pos, payment) ? devPick : undefined;
  const invC = cleanInvoice(invoice);
  if (invC && viva) throw new Error("Τα τιμολόγια γίνονται μέσω Wrapp — άλλαξε πάροχο POS σε Wrapp.");
  const inv = invC ? { bookId: await invoiceBook(), counterpart: invC } : undefined;
  let rc, marks = [];
  if (c.kind !== "table") {
    rc = viva ? await V.issueCounterReceipt({ items, payment }) : await W.issueCounterReceipt({ bookId: book111, items, payment, notes: cartLabel(c), posDeviceId, inv });
  } else {
    if (picks.some((p) => p.line.nf)) {
      await issueNotes(c.id, who);
      c = await healNf(c.id);
      const fresh = new Map((c.items || []).map((l) => [l.k, l]));
      if (picks.some((p) => (fresh.get(p.line.k) || {}).nf)) throw new Error("Εκδίδεται ακόμα δελτίο παραγγελίας (8.6) — δοκίμασε την πληρωμή σε λίγα δευτερόλεπτα.");
    }
    const roundIds = [...new Set(picks.map((p) => p.line.round_id))];
    const { data: rs } = await s.from("pos_rounds").select("id,status,note_mark,note_id").in("id", roundIds);
    const live = (rs || []).filter((r) => r.status === "sent" && r.note_mark);
    marks = [...new Set(live.map((r) => r.note_mark))];
    if (!marks.length) throw new Error("Δεν βρέθηκε δελτίο για τα είδη.");
    if (viva) rc = await V.issueTableReceipt({ refs: [...new Set(live.map((r) => r.note_id).filter(Boolean))], items, payment });
    else {
      const { data: prev } = await s.from("pos_receipts").select("marks").eq("ticket_id", c.ticket_id);
      const already = [...new Set((prev || []).flatMap((r) => r.marks || []))];
      rc = await W.issueTableReceipt({ bookId: book111, tableId: c.wrapp_table_id, marks, items, payment, alreadyCorrelated: already, posDeviceId, inv });
    }
  }
  const sel2 = picks.map((p) => ({ k: p.line.k, qty: p.qty }));
  if (invC) { rc.invoice = invC; rememberInvoiceCustomer(invC).catch(() => {}); }
  if (posDeviceId && W.invoiceState(rc) === "pending") {
    // κάρτα σε τερματικό: η απόδειξη ολοκληρώνεται όταν πληρωθεί → αναμονή
    await mutateCart(c.id, () => ({ pending: { invoice_id: rc.id, sel: sel2, total, payment, marks, at: new Date().toISOString(), device: posDeviceId, sendOnDone, invoice: invC || null } }));
    await evc(c, "pos_wait", who.name, { invoice_id: rc.id, total, device: posDeviceId || null, term: ((pos.card_devices || []).find((d) => String(d.id) === String(posDeviceId)) || {}).name || null });
    return { pending: true, invoice_id: rc.id, total, ticket_no: c.ticket_id };
  }
  return finalizePay(c.id, sel2, rc, marks, payment, total, who, sendOnDone);
}

// Ποιες πληρωμές πάνε στο τερματικό: κάρτα πάντα (αν υπάρχει τερματικό)· IRIS αν ενεργοποιηθεί (QR στο τερματικό Viva)
const onTerminal = (pos, payment) => !!pos.card_device && (payment === "card" || (payment === "iris" && !!pos.iris_terminal));

async function finalizePay(cartId, sel2, rc, marks, payment, total, who, sendOnDone) {
  const s = await S();
  let c0 = await getCart(cartId);
  if (sendOnDone && (c0.items || []).some((l) => l.status === "draft")) await sendRound(cartId, who, sendOnDone);
  else if (!c0.ticket_id) await ensureTicket(c0, who);
  const c = await getCart(cartId);
  const byK = new Map((c.items || []).map((l) => [l.k, l]));
  const picks = sel2.map((x) => ({ line: byK.get(x.k), qty: x.qty })).filter((x) => x.line);
  await event(c.ticket_id, "receipt", who.name, { timing: rc.timing || null, invoice: rc.invoice || null, doc: rc.invoice ? "1.1" : "11.1", mark: rc.mark, marks, total, verified: rc.verified !== false, qr: rc.qr || null, uid: rc.uid || null, series: rc.series || null, num: rc.num ?? null, payment, card: rc.card || null, txn: rc.txn || null });
  // γραμμές: τώρα, όπως τις γράφει η απόδειξη (παλιές γραμμές με line_id ενημερώνονται)
  const rows = [];
  for (const p of picks) {
    if (p.line.line_id) {
      const { data: old } = await s.from("pos_lines").select("id,paid_qty").eq("id", p.line.line_id).maybeSingle();
      if (old) { await s.from("pos_lines").update({ paid_qty: old.paid_qty + p.qty }).eq("id", old.id); rows.push({ id: old.id, p }); continue; }
    }
    const { data: ins, error } = await s.from("pos_lines").insert({
      ticket_id: c.ticket_id, round_id: p.line.round_id || null, item_id: p.line.item_id, category_id: p.line.category_id, name: p.line.name,
      qty: p.qty, price_cents: p.line.price_cents, vat: p.line.vat, notes: p.line.notes || null, extras: p.line.extras || [],
      status: "sent", paid_qty: p.qty, created_by: p.line.by || who.name,
    }).select("id").single();
    if (error) throw new Error("Η απόδειξη εκδόθηκε (ΜΑΡΚ " + rc.mark + ") αλλά δεν καταχωρήθηκαν οι γραμμές: " + error.message);
    rows.push({ id: ins.id, p });
  }
  await s.from("pos_receipts").insert({
    ticket_id: c.ticket_id, payment, total_cents: total, marks, waiter: who.name,
    lines: rows.map(({ id, p }) => ({ line_id: id, qty: p.qty, name: p.line.name, price_cents: p.line.price_cents, vat: Number(p.line.vat), cls: p.line.cls || null, ctype: p.line.ctype || null })),
    receipt_id: rc.id, receipt_mark: rc.mark, receipt_num: rc.num != null && rc.num !== "" ? String(rc.num) : null, receipt_url: rc.url || null, auth_code: rc.auth || null, verified: rc.verified !== false,
  });
  const paidBy = new Map(picks.map((p) => [p.line.k, p.qty]));
  const nc = await mutateCart(c.id, (x) => ({ pending: null, items: (x.items || []).map((l) => (paidBy.has(l.k) ? { ...l, paid_qty: (l.paid_qty || 0) + paidBy.get(l.k) } : l)) }));
  const due = (nc.items || []).filter((l) => l.status === "sent").reduce((a, l) => a + left(l) * l.price_cents, 0);
  // εκτύπωση απόδειξης ΠΡΩΤΑ (ο πελάτης περιμένει το χαρτί), μετά το κλείσιμο τραπεζιού στη Wrapp
  let printed = false;
  try { const { pos: P } = await settings(); if (P.receipt_autoprint !== false) { await printReceipt(c.ticket_id, who); printed = true; } } catch {}
  let closed = false;
  const holdForDispatch = nc.kind === "phone" && nc.stage !== "out";
  if (!holdForDispatch && due === 0 && !(nc.items || []).some((l) => l.status === "draft")) closed = await closeTicket(c.id, who);
  return { printed, receipt_mark: rc.mark, url: rc.url, verified: rc.verified !== false, total, closed, ticket_no: c.ticket_id, card: rc.card || null };
}

// Κατάσταση πληρωμής στο τερματικό: done → ολοκλήρωση απόδειξης, failed → καθαρισμός αναμονής
// Τι έγινε τελικά με την τελευταία πληρωμή τερματικού μιας παραγγελίας (όταν το κινητό χάσει τη σύνδεση)
export async function payOutcome(cartId, ticketNo, since) {
  const s = await S();
  const { data: c } = /^[0-9a-f-]{36}$/i.test(String(cartId || "")) ? await s.from("pos_carts").select("ticket_id").eq("id", cartId).maybeSingle() : { data: null };
  const tid = (c && c.ticket_id) || Number(ticketNo) || null;
  if (!tid) return { state: c ? "none" : "unknown" };
  const { data: evs } = await s.from("pos_events").select("kind,data,at").eq("ticket_id", tid).in("kind", ["receipt", "pos_failed", "pos_abort"]).gte("at", new Date(Number(since) || Date.now() - 600000).toISOString()).order("id", { ascending: false }).limit(1);
  const e = (evs || [])[0];
  if (!e) return { state: "none" };
  if (e.kind === "receipt") return { state: "done", receipt_mark: e.data && e.data.mark, total: e.data && e.data.total, ticket_no: tid, closed: !c, by_system: true };
  return { state: "failed", status: (e.data && e.data.status) || "δεν ολοκληρώθηκε" };
}

export async function payStatus(cartId, who) {
  const c = await getCart(cartId);
  const pd = c.pending;
  if (!pd) return { state: "none" };
  let rc;
  try { rc = await W.getInvoice(pd.invoice_id); }
  catch (e) {
    // η Wrapp σβήνει την εκκρεμή απόδειξη όταν ακυρωθεί/απορριφθεί στο τερματικό → δεν μένει παραστατικό
    if (/404|not found/i.test(e.message)) rc = { status: "failed", gone: true };
    else throw e;
  }
  const st = W.invoiceState(rc);
  // χρονομέτρηση: πότε εμφανίστηκαν UID / κωδ. αυθεντικοποίησης / ΜΑΡΚ (για διάγνωση καθυστερήσεων)
  const tr = { ...(pd.trace || {}) };
  const now = Date.now();
  let trChanged = false;
  for (const [k, v] of [["uid", rc.uid], ["auth", rc.auth], ["mark", rc.mark], ["card", rc.card]]) if (v && !tr[k]) { tr[k] = now; trChanged = true; }
  tr.polls = (tr.polls || 0) + 1; tr.last = now; tr.status = rc.status || null;
  if (st !== "done" && (trChanged || tr.polls % 5 === 1)) await mutateCart(c.id, (x) => (x.pending ? { pending: { ...x.pending, trace: tr } } : null)).catch(() => {});
  if (st === "done") {
    // μία μόνο ολοκλήρωση (πολλές συσκευές / επαναλήψεις ελέγχου)
    let mine = false;
    // (κλείδωμα ολοκλήρωσης· αν μια προηγούμενη ολοκλήρωση «κόλλησε» >20″, την αναλαμβάνουμε)
    await mutateCart(c.id, (x) => { if (!x.pending || (x.pending.finalizing && Date.now() - Number(x.pending.fin_at || 0) < 20000)) return null; mine = true; return { pending: { ...x.pending, finalizing: true, fin_at: Date.now() } }; });
    if (!mine) return { state: "pending", total: pd.total, since: pd.at };
    if (pd.invoice) rc.invoice = pd.invoice;
    const t0f = Date.now();
    rc.timing = { started: pd.at, uid_ms: tr.uid ? tr.uid - new Date(pd.at).getTime() : null, auth_ms: tr.auth ? tr.auth - new Date(pd.at).getTime() : null, mark_ms: tr.mark - new Date(pd.at).getTime(), polls: tr.polls };
    const r = await finalizePay(c.id, pd.sel, rc, pd.marks || [], pd.payment, pd.total, who, pd.sendOnDone || null);
    try { await event(c.ticket_id, "pay_timing", who.name, { ...rc.timing, finalize_ms: Date.now() - t0f }); } catch {}
    return { state: "done", ...r };
  }
  if (st === "failed") {
    await mutateCart(c.id, () => ({ pending: null }));
    await evc(c, "pos_failed", who.name, { invoice_id: pd.invoice_id, status: rc.gone ? "ακυρώθηκε στο τερματικό" : rc.status });
    return { state: "failed", status: rc.gone ? "ακυρώθηκε ή απορρίφθηκε στο τερματικό" : rc.status };
  }
  return { state: "pending", total: pd.total, since: pd.at, status: rc.status };
}
export async function payAbort(cartId, who) {
  const c = await getCart(cartId);
  const pd = c.pending;
  if (!pd) return { ok: true };
  let msg = null;
  try { await W.abortPosSession(pd.invoice_id); } catch (e) { msg = e.message; }
  // μετά την ακύρωση: αν τελικά πληρώθηκε, ολοκληρώνεται κανονικά
  const r = await payStatus(cartId, who).catch(() => null);
  if (r && r.state === "done") return { ok: true, paid: true, ...r };
  await mutateCart(c.id, () => ({ pending: null }));
  await evc(c, "pos_abort", who.name, { invoice_id: pd.invoice_id, error: msg });
  return { ok: true, error: msg };
}

// ---------- «φύλακας» στον server: ολοκληρώνει ό,τι έμεινε μισό, ανεξάρτητα από το κινητό ----------
// Τρέχει από το PapaPrint (κάθε λίγα δευτερόλεπτα) και από κάθε ανανέωση τραπεζιών:
//  · πληρωμή κάρτας σε αναμονή (το κινητό έχασε σύνδεση) → ελέγχει το τερματικό και κόβει/κλείνει
//  · δελτίο 8.6 που δεν εκδόθηκε (ο σερβιτόρος έκλεισε την εφαρμογή) → το εκδίδει
let _sweepAt = 0;
// Ανοιχτά τραπέζια ΤΟΥ ΤΑΜΕΙΟΥ στη Wrapp (όνομα «ΤΡΑΠΕΖΙ #αρ.») που δεν αντιστοιχούν σε ανοιχτό τραπέζι εδώ
// και δεν έχουν ανοιχτό ΔΕΠΑ → κλείσιμο. Τα τραπέζια του FastOrder έχουν άλλα ονόματα και δεν αγγίζονται. Κάθε 10′.
let _tblAt = 0;
export async function cleanupTables(force) {
  if (!force && Date.now() - _tblAt < 600000) return null;
  _tblAt = Date.now();
  const s = await S();
  const { data: carts } = await s.from("pos_carts").select("ticket_id,wrapp_table_id").eq("kind", "table");
  const busyT = new Set((carts || []).map((c) => String(c.wrapp_table_id)).filter(Boolean));
  const busyN = new Set((carts || []).map((c) => c.ticket_id).filter(Boolean).map(String));
  const open = await W.openOrderNotes();
  const withNotes = new Set(open.map((n) => String(n.table_id)));
  const ours = (await W.listTables()).filter((t) => t.status === "open" && /^.+ #\d+(-[a-z0-9]{1,6})?$/i.test(t.name || ""));
  const closed = [];
  for (const t of ours) {
    const tno = (t.name.match(/#(\d+)/) || [])[1];
    if (busyT.has(String(t.id)) || busyN.has(String(tno)) || withNotes.has(String(t.id))) continue;
    try { await W.closeTable(t.id); closed.push(t.name); } catch {}
  }
  return closed;
}

export async function sweep() {
  if (Date.now() - _sweepAt < 8000) return { skipped: true };
  _sweepAt = Date.now();
  const sys = { name: "Αυτόματο (σύστημα)", id: null };
  const { data: carts } = await (await S()).from("pos_carts").select("id,kind,pending,items,ticket_id,updated_at");
  const out = { pay: 0, notes: 0, closed: 0, errors: [] };
  for (const c of carts || []) {
    if (c.kind === "table" && c.ticket_id && !c.pending && !(c.items || []).some((l) => l.qty > 0) && Date.now() - new Date(c.updated_at).getTime() > 60000) {
      try { if (await closeIfEmpty(c.id, sys)) out.closed++; } catch (e) { out.errors.push(e.message); }
      continue;
    }
    if (c.pending && Date.now() - new Date(c.pending.at).getTime() > 12000) {
      try {
        const r = await payStatus(c.id, sys);
        if (r.state === "done") out.pay++; // η απόδειξη τυπώνεται στο finalizePay (αν είναι ενεργή η αυτόματη εκτύπωση)
      } catch (e) { out.errors.push(e.message); }
    }
    const nf = (c.items || []).filter((l) => l.status === "sent" && l.nf);
    if (c.kind === "table" && nf.length && nf.every((l) => !l.sent_at || Date.now() - new Date(l.sent_at).getTime() > 20000)) {
      try { await issueNotes(c.id, sys); out.notes++; } catch (e) { out.errors.push(e.message); }
    }
  }
  try { const { checkHealth } = await import("./health"); await checkHealth(); } catch {}
  try { out.tables = await cleanupTables(); } catch (e) { out.errors.push("tables: " + e.message); }
  return out;
}

// Νυχτερινός έλεγχος: ΔΕΠΑ που έμειναν χωρίς απόδειξη ή ακυρωτικό
export async function auditNotes() {
  const s = await S();
  const issues = [];
  const { data: carts } = await s.from("pos_carts").select("id,kind,label,ticket_id,items,opened_at,pending").eq("kind", "table");
  for (const c of carts || []) {
    const sent = (c.items || []).filter((l) => l.status === "sent" && l.qty > 0);
    if (!sent.length) continue;
    const age = (Date.now() - new Date(c.opened_at).getTime()) / 36e5;
    if (age > 8) issues.push(`Τραπέζι ${c.label}: ανοιχτό ${Math.round(age)} ώρες με ΔΕΠΑ χωρίς απόδειξη`);
    if (sent.some((l) => l.nf)) issues.push(`Τραπέζι ${c.label}: είδη χωρίς ΔΕΠΑ (δεν εκδόθηκε δελτίο)`);
    if (c.pending) issues.push(`Τραπέζι ${c.label}: πληρωμή κάρτας σε αναμονή`);
  }
  try {
    const open = await W.openOrderNotes();
    const tids = (carts || []).map((c) => c.ticket_id).filter(Boolean);
    const { data: rs } = tids.length ? await s.from("pos_rounds").select("note_mark").in("ticket_id", tids) : { data: [] };
    const keep = new Set((rs || []).map((r) => String(r.note_mark)));
    let orphan = open.filter((n) => !keep.has(String(n.mark)));
    if (!(await W.posStaging())) { // live: μόνο δικά μας δελτία (τα υπόλοιπα είναι του FastOrder)
      const { data: all } = await s.from("pos_rounds").select("note_mark").not("note_mark", "is", null).gte("sent_at", new Date(Date.now() - 7 * 864e5).toISOString());
      const ours = new Set((all || []).map((r) => String(r.note_mark)));
      orphan = orphan.filter((n) => ours.has(String(n.mark)));
    }
    if (orphan.length) issues.push(`${orphan.length} ΔΕΠΑ ανοιχτά στην Wrapp χωρίς τραπέζι στο σύστημα (ΜΑΡΚ ${orphan.slice(0, 5).map((n) => n.mark).join(", ")}${orphan.length > 5 ? "…" : ""}) — Διαχειριστικό → POS → «Ακύρωση ορφανών δελτίων»`);
  } catch {}
  return issues;
}

// Κλείσιμο: η αριθμημένη παραγγελία κλείνει, το καλάθι σβήνεται (δεν έχει αρίθμηση)
export async function closeTicket(cartId, who) {
  const s = await S();
  const c = await getCart(cartId);
  const items = c.items || [];
  if (items.some((l) => l.status === "draft")) throw new Error("Υπάρχουν μη σταλμένα είδη.");
  if (items.some((l) => l.status === "sent" && left(l) > 0)) throw new Error("Υπάρχει απλήρωτο υπόλοιπο.");
  if (c.wrapp_table_id) {
    try { await W.closeTable(c.wrapp_table_id); }
    catch (e) { await evc(c, "close_error", who.name, { error: e.message }); throw new Error("Η Wrapp δεν έκλεισε το τραπέζι: " + e.message); }
  }
  if (c.ticket_id) {
    await s.from("pos_tickets").update({ status: "closed", closed_at: new Date().toISOString(), stage: c.stage, dispatched_at: c.dispatched_at, customer: c.customer, note: c.note }).eq("id", c.ticket_id);
    await event(c.ticket_id, "close", who.name, {});
  }
  await s.from("pos_carts").delete().eq("id", c.id);
  return true;
}

// Ακύρωση ολόκληρου ανοιχτού τραπεζιού (π.χ. στο κλείσιμο ημέρας): ακυρώνονται τα ΔΕΠΑ (8.6) και κλείνει ως άκυρο.
// Μόνο αν δεν έχει πληρωθεί τίποτα από τους γύρους του — αλλιώς ολοκληρώνεται με πληρωμή.
// ================== ΜΕΤΑΦΟΡΑ / ΕΝΩΣΗ ΤΡΑΠΕΖΙΩΝ ==================
// Μεταφορά σε άδειο τραπέζι: όλο το καλάθι αλλάζει τραπέζι· τα ανοιχτά ΔΕΠΑ (8.6) πάνε στο νέο τραπέζι της Wrapp (transfer).
// Ένωση με ανοιχτό τραπέζι: τα είδη/γύροι/ΔΕΠΑ του πρώτου περνούν στο δεύτερο· το πρώτο κλείνει ως «ενώθηκε».
async function busyGuard(c, label) {
  const s = await S();
  if (c.pending) throw new Error(`${label}: εκκρεμεί πληρωμή με κάρτα — ολοκλήρωσέ την πρώτα.`);
  if ((c.items || []).some((l) => l.nf)) throw new Error(`${label}: εκδίδεται ΔΕΠΑ — δοκίμασε ξανά σε λίγα δευτερόλεπτα.`);
  const { data: pl } = await s.from("menu").select("data").eq("id", "pay_lock_" + c.id).maybeSingle();
  if (pl && pl.data && Date.now() - Number(pl.data.at || 0) < 90000) throw new Error(`${label}: πληρώνεται αυτή τη στιγμή.`);
  if (c.ticket_id) {
    const { data: rs } = await s.from("pos_rounds").select("id,note_id,note_mark").eq("ticket_id", c.ticket_id).eq("status", "sent");
    if ((rs || []).some((r) => !r.note_mark && r.note_id)) throw new Error(`${label}: εκδίδεται ΔΕΠΑ — δοκίμασε ξανά σε λίγα δευτερόλεπτα.`);
  }
}
async function openMarks(c) {
  if (!c.ticket_id) return [];
  const { data: rs } = await (await S()).from("pos_rounds").select("note_mark").eq("ticket_id", c.ticket_id).eq("status", "sent").not("note_mark", "is", null);
  return (rs || []).map((r) => r.note_mark);
}

// Μεταφορά/ένωση ΧΩΡΙΣ αλλοίωση εγγράφων: κάθε ΔΕΠΑ που επηρεάζεται ακυρώνεται (ακυρωτικό 8.6 στο παλιό τραπέζι)
// και τα είδη του ξαναβγαίνουν σε ΝΕΟ ΔΕΠΑ με τον σωστό αριθμό τραπεζιού (issueNotes). Αν η επανέκδοση αργήσει,
// τα είδη μένουν σημαδεμένα «χωρίς δελτίο» και τα εκδίδει αυτόματα ο έλεγχος του server (sweep).
// sel: null = όλο το τραπέζι · αλλιώς { κλειδί_είδους: ποσότητα }
export async function moveTable(cartId, targetTableId, who, sel = null) {
  const s = await S();
  const c = await getCart(cartId);
  if (c.kind !== "table") throw new Error("Μόνο τραπέζια μεταφέρονται.");
  if (Number(c.table_id) === Number(targetTableId)) throw new Error("Είναι το ίδιο τραπέζι.");
  const { data: tt } = await s.from("res_tables").select("id,name").eq("id", Number(targetTableId)).maybeSingle();
  if (!tt) throw new Error("Άγνωστο τραπέζι.");
  await busyGuard(c, c.label);
  const { data: tcRow } = await s.from("pos_carts").select("*").eq("table_id", tt.id).maybeSingle();
  if (tcRow) {
    await busyGuard(tcRow, tt.name);
    const l2 = await readLock(tcRow.id);
    if (l2 && who.dev && l2.dev !== who.dev) throw new Error(`Το ${tt.name} το ${l2.mode === "pay" ? "πληρώνει" : "έχει ανοιχτό"} ο/η ${l2.name} — περίμενε να το κλείσει.`);
  }
  const items = (c.items || []).filter((l) => l.qty > 0);
  // τι μετακινείται (ανά κλειδί, ποσότητα)
  const take = new Map();
  for (const l of items) {
    const free = l.status === "sent" ? left(l) : l.qty;
    const want = sel == null ? free : Math.max(0, Math.min(free, Math.round(Number(sel[l.k]) || 0)));
    if (want > 0) take.set(l.k, want);
  }
  if (!take.size) throw new Error("Διάλεξε τουλάχιστον ένα είδος.");
  const whole = sel == null || items.every((l) => (take.get(l.k) || 0) === l.qty);
  if (!whole && sel == null) throw new Error("Το τραπέζι έχει μερική πληρωμή — μετέφερε τα απλήρωτα είδη με «Επιλεγμένα είδη».");
  const moveSent = items.filter((l) => l.status === "sent" && take.has(l.k));
  const roundIds = [...new Set(moveSent.map((l) => l.round_id))];
  const { data: rounds } = roundIds.length ? await s.from("pos_rounds").select("*").in("id", roundIds) : { data: [] };
  for (const r of rounds || []) {
    const rl = items.filter((l) => l.round_id === r.id && l.status === "sent");
    if (rl.some((l) => (l.paid_qty || 0) > 0 || (l.comp_qty || 0) > 0)) throw new Error("Κάποια είδη ανήκουν σε ΔΕΠΑ που έχει ήδη (μερικώς) πληρωθεί — αυτά δεν μεταφέρονται. Εξόφλησε πρώτα ή διάλεξε άλλα είδη.");
  }
  const { pos } = await settings();
  const viva = isViva(pos);
  const reason = `Μεταφορά: ${c.label} → ${tt.name}`;
  const now = () => new Date().toISOString();

  // ---- Α) όλο το τραπέζι σε ΑΔΕΙΟ: το ίδιο καλάθι αλλάζει τραπέζι ----
  if (!tcRow && whole) {
    const { error } = await s.from("pos_carts").update({ table_id: tt.id, label: tt.name, updated_at: now(), ver: c.ver + 1 }).eq("id", c.id).eq("ver", c.ver);
    if (error) throw new Error(/duplicate|unique/i.test(error.message) ? "Το τραπέζι μόλις άνοιξε από άλλη συσκευή — ξαναδιάλεξε." : error.message);
    const oldWrapp = c.wrapp_table_id;
    for (const r of rounds || []) {
      if (r.status !== "sent") continue;
      if (r.note_mark) {
        const rl = items.filter((l) => l.round_id === r.id && l.status === "sent");
        const cn = viva
          ? await V.cancelOrderNote({ ref: r.note_id, items: rl.map((l) => ({ name: fiscalName(l), qty: l.qty, price: l.price_cents / 100, vat: Number(l.vat) })) })
          : await W.cancelOrderNote({ bookId: (await wrappBooks()).book86, mark: r.note_mark, tableId: oldWrapp });
        await printCancelNote(c, cn, r.note_mark, rl, reason, who);
        const { data: nr } = await s.from("pos_rounds").insert({ ticket_id: c.ticket_id, waiter: who.name }).select("id").single();
        await s.from("pos_rounds").update({ status: "replaced", cancel_mark: cn.mark, cancel_reason: reason, cancelled_at: now(), replaced_by: nr.id }).eq("id", r.id);
        await mutateCart(c.id, (x) => ({ items: (x.items || []).map((l) => (l.round_id === r.id ? { ...l, round_id: nr.id, nf: true } : l)) }));
        await event(c.ticket_id, "cancel_note", who.name, { mark: r.note_mark, cancel_mark: cn.mark, reason });
      }
    }
    await mutateCart(c.id, () => ({ wrapp_table_id: null }));
    if (!viva && oldWrapp) { try { await W.closeTable(oldWrapp); } catch {} }
    if (c.ticket_id) {
      await s.from("pos_tickets").update({ table_id: tt.id, table_name: tt.name, wrapp_table_id: null }).eq("id", c.ticket_id);
      await event(c.ticket_id, "move", who.name, { from: c.label, to: tt.name });
    }
    try { await s.from("menu").delete().eq("id", lockId(c.id)); } catch {}
    let note = null;
    try { await issueNotes(c.id, who); } catch (e) { note = "Τα νέα ΔΕΠΑ θα εκδοθούν αυτόματα σε λίγο (" + e.message + ")"; }
    return { ok: true, mode: "move", ticket_id: c.id, to: tt.name, note };
  }

  // ---- Β) ένωση με ανοιχτό ή μεταφορά επιλεγμένων: τα είδη πάνε σε ΑΛΛΟ καλάθι ----
  const tcId = tcRow ? tcRow.id : await openTicket(tt.id, who);
  let tc = await getCart(tcId);
  if (moveSent.length) tc = await ensureTicket(tc, who);
  const book86 = viva || !(rounds || []).some((r) => r.note_mark) ? null : (await wrappBooks()).book86;
  // 1) ΔΕΠΑ που επηρεάζονται: ακύρωση + νέοι γύροι (μένουν / φεύγουν)
  for (const r of rounds || []) {
    if (r.status !== "sent") continue;
    const rl = items.filter((l) => l.round_id === r.id && l.status === "sent");
    let cancelMark = null;
    if (r.note_mark) {
      const cn = viva
        ? await V.cancelOrderNote({ ref: r.note_id, items: rl.map((l) => ({ name: fiscalName(l), qty: l.qty, price: l.price_cents / 100, vat: Number(l.vat) })) })
        : await W.cancelOrderNote({ bookId: book86, mark: r.note_mark, tableId: c.wrapp_table_id });
      await printCancelNote(c, cn, r.note_mark, rl, reason, who);
      cancelMark = cn.mark;
      await event(c.ticket_id, "cancel_note", who.name, { mark: r.note_mark, cancel_mark: cn.mark, reason });
    }
    const stays = rl.some((l) => l.qty - (take.get(l.k) || 0) > 0);
    const { data: goR } = await s.from("pos_rounds").insert({ ticket_id: tc.ticket_id, waiter: who.name }).select("id").single();
    let stayR = null;
    if (stays) ({ data: stayR } = await s.from("pos_rounds").insert({ ticket_id: c.ticket_id, waiter: who.name }).select("id").single());
    await s.from("pos_rounds").update({ status: r.note_mark ? "replaced" : "cancelled", cancel_mark: cancelMark, cancel_reason: reason, cancelled_at: now(), replaced_by: stayR ? stayR.id : goR.id }).eq("id", r.id);
    // είδη που φεύγουν → στόχος (νέα κλειδιά), είδη που μένουν → νέος γύρος εδώ
    const going = rl.filter((l) => take.has(l.k)).map((l) => ({ ...l, k: rid(), qty: take.get(l.k), round_id: goR.id, nf: true, from_table: l.from_table || c.label }));
    await mutateCart(tc.id, (x) => ({ items: [...(x.items || []), ...going] }));
    await mutateCart(c.id, (x) => ({ items: (x.items || []).map((l) => {
      if (l.round_id !== r.id || l.status !== "sent") return l;
      const q = l.qty - (take.get(l.k) || 0);
      return q > 0 ? { ...l, qty: q, round_id: stayR.id, nf: true } : null;
    }).filter(Boolean) }));
  }
  // 2) πρόχειρα που φεύγουν
  const dr = items.filter((l) => l.status === "draft" && take.has(l.k));
  if (dr.length) {
    await mutateCart(tc.id, (x) => ({ items: [...(x.items || []), ...dr.map((l) => ({ ...l, k: rid(), qty: take.get(l.k), from_table: l.from_table || c.label }))] }));
    await mutateCart(c.id, (x) => ({ items: (x.items || []).map((l) => (l.status === "draft" && take.has(l.k) ? (l.qty - take.get(l.k) > 0 ? { ...l, qty: l.qty - take.get(l.k) } : null) : l)).filter(Boolean) }));
  }
  const moved = [...take.entries()].map(([k, q]) => { const l = items.find((x) => x.k === k); return `${q}× ${l.name}`; });
  if (tc.ticket_id) await event(tc.ticket_id, tcRow ? "merge_in" : "move_in", who.name, { from: c.label, items: moved });
  if (c.ticket_id) await event(c.ticket_id, "move_out", who.name, { to: tt.name, items: moved, whole });
  // 3) αν άδειασε το αρχικό τραπέζι → κλείνει
  const after = await getCart(c.id);
  const restLines = (after.items || []).filter((l) => l.qty > 0);
  let closed = false;
  if (!restLines.length) {
    if (!viva && c.wrapp_table_id) { try { await W.closeTable(c.wrapp_table_id); } catch {} }
    if (c.ticket_id) await s.from("pos_tickets").update({ status: "void", closed_at: now() }).eq("id", c.ticket_id);
    await s.from("pos_carts").delete().eq("id", c.id);
    try { await s.from("menu").delete().eq("id", lockId(c.id)); } catch {}
    closed = true;
  }
  // 4) νέα ΔΕΠΑ με σωστό τραπέζι (αν αποτύχει, τα βγάζει αυτόματα το sweep)
  const notes = [];
  for (const id of closed ? [tc.id] : [tc.id, c.id]) { try { await issueNotes(id, who); } catch (e) { notes.push(e.message); } }
  return { ok: true, mode: tcRow ? "merge" : "split", ticket_id: closed ? tc.id : c.id, target_id: tc.id, closed, to: tt.name, note: notes.length ? "Τα νέα ΔΕΠΑ θα εκδοθούν αυτόματα σε λίγο" : null };
}

// Ακύρωση ολόκληρου ΔΕΠΑ (γύρου) ανοιχτού τραπεζιού: ακυρωτικό 8.6 + αφαίρεση των ειδών του + χαρτί ακύρωσης στην κουζίνα
export async function cancelRound(cartId, roundId, reason, who) {
  const r = String(reason || "").trim();
  if (!r) throw new Error("Γράψε λόγο ακύρωσης.");
  const s = await S();
  const c = await getCart(cartId);
  if (c.kind !== "table") throw new Error("Μόνο για τραπέζια.");
  await busyGuard(c, c.label);
  const { data: round } = await s.from("pos_rounds").select("*").eq("id", Number(roundId)).maybeSingle();
  if (!round || round.status !== "sent" || round.ticket_id !== c.ticket_id) throw new Error("Ο γύρος δεν είναι ενεργός.");
  const ls = (c.items || []).filter((l) => l.round_id === round.id && l.status === "sent");
  if (!ls.length) throw new Error("Ο γύρος δεν έχει είδη.");
  if (ls.some((l) => (l.paid_qty || 0) > 0 || (l.comp_qty || 0) > 0)) throw new Error("Ο γύρος έχει ήδη (μερικώς) πληρωθεί — δεν ακυρώνεται ολόκληρος.");
  let cancelMark = null;
  if (round.note_mark) {
    const { pos } = await settings();
    const cn = isViva(pos)
      ? await V.cancelOrderNote({ ref: round.note_id, items: ls.map((l) => ({ name: fiscalName(l), qty: l.qty, price: l.price_cents / 100, vat: Number(l.vat) })) })
      : await W.cancelOrderNote({ bookId: (await wrappBooks()).book86, mark: round.note_mark, tableId: c.wrapp_table_id });
    await printCancelNote(c, cn, round.note_mark, ls, r, who);
    cancelMark = cn.mark;
    await event(c.ticket_id, "cancel_note", who.name, { mark: round.note_mark, cancel_mark: cn.mark, reason: r, round: true });
  }
  await s.from("pos_rounds").update({ status: "cancelled", cancel_mark: cancelMark, cancel_reason: r, cancelled_at: new Date().toISOString() }).eq("id", round.id);
  await mutateCart(c.id, (x) => ({ items: (x.items || []).filter((l) => l.round_id !== round.id) }));
  await event(c.ticket_id, "cancel_round", who.name, { reason: r, round_id: round.id, items: ls.map((l) => `${l.qty}× ${l.name}`) });
  await queueTickets("cancel", { table_name: cartLabel(c), kind: c.kind, tid: c.ticket_id }, ls, who, { reason: r }).catch(() => {});
  return { ok: true };
}

// Ακύρωση ολόκληρου τραπεζιού από το POS (με λόγο) + χαρτί ακύρωσης στην κουζίνα
export async function voidTableOrder(cartId, reason, who) {
  const r = String(reason || "").trim();
  if (!r) throw new Error("Γράψε λόγο ακύρωσης.");
  const c = await getCart(cartId);
  if (c.kind !== "table") throw new Error("Μόνο για τραπέζια — για πακέτα/delivery υπάρχει «Ακύρωση παραγγελίας».");
  await busyGuard(c, c.label);
  const sent = (c.items || []).filter((l) => l.status === "sent" && l.qty > 0);
  await voidOpenTable(cartId, r, who);
  if (sent.length) await queueTickets("cancel", { table_name: cartLabel(c), kind: c.kind, tid: c.ticket_id }, sent, who, { reason: r }).catch(() => {});
  return { ok: true };
}

export async function voidOpenTable(cartId, reason, who) {
  const r = String(reason || "").trim() || "Ακύρωση στο κλείσιμο ημέρας";
  const s = await S();
  const c = await getCart(cartId);
  const sent = (c.items || []).filter((l) => l.status === "sent" && l.qty > 0);
  if (sent.some((l) => (l.paid_qty || 0) > 0)) throw new Error("Έχει γίνει μερική πληρωμή — ολοκλήρωσέ το με πληρωμή του υπολοίπου.");
  const { pos } = await settings();
  const viva = isViva(pos);
  if (c.ticket_id) {
    const { data: rs } = await s.from("pos_rounds").select("*").eq("ticket_id", c.ticket_id).eq("status", "sent");
    for (const round of rs || []) {
      const ls = sent.filter((l) => l.round_id === round.id);
      if (round.note_mark) {
        const cn = viva
          ? await V.cancelOrderNote({ ref: round.note_id, items: ls.map((l) => ({ name: fiscalName(l), qty: l.qty, price: l.price_cents / 100, vat: Number(l.vat) })) })
          : await W.cancelOrderNote({ bookId: (await wrappBooks()).book86, mark: round.note_mark, tableId: c.wrapp_table_id });
        await printCancelNote(c, cn, round.note_mark, ls, r, who);
        await event(c.ticket_id, "cancel_note", who.name, { mark: round.note_mark, cancel_mark: cn.mark, reason: r, whole: true });
        await s.from("pos_rounds").update({ status: "cancelled", cancel_mark: cn.mark, cancel_reason: r, cancelled_at: new Date().toISOString() }).eq("id", round.id);
      } else {
        await s.from("pos_rounds").update({ status: "cancelled", cancel_reason: r, cancelled_at: new Date().toISOString() }).eq("id", round.id);
      }
    }
    if (c.wrapp_table_id) { try { await W.closeTable(c.wrapp_table_id); } catch {} }
    await s.from("pos_tickets").update({ status: "void", closed_at: new Date().toISOString() }).eq("id", c.ticket_id);
    await event(c.ticket_id, "void", who.name, { reason: r, items: sent.map((l) => `${l.qty}× ${l.name}`) });
  }
  await s.from("pos_carts").delete().eq("id", c.id);
  return { ok: true };
}

// Άδεια παραγγελία (μόνο πρόχειρα ή τίποτα) → σβήνει χωρίς ίχνος (δεν είχε πάει πουθενά)
// Τραπέζι που άδειασε εντελώς (όλα ακυρώθηκαν/μεταφέρθηκαν) → κλείνει μόνο του
export async function closeIfEmpty(cartId, who) {
  const s = await S();
  let c; try { c = await getCart(cartId); } catch { return true; }
  if (c.kind !== "table" || c.pending || (c.items || []).some((l) => l.qty > 0)) return false;
  if (c.ticket_id) {
    const { count } = await s.from("pos_receipts").select("id", { count: "exact", head: true }).eq("ticket_id", c.ticket_id);
    await s.from("pos_tickets").update({ status: count ? "closed" : "void", closed_at: new Date().toISOString() }).eq("id", c.ticket_id);
    await event(c.ticket_id, "auto_close", (who && who.name) || "", { reason: "άδειο τραπέζι" });
  }
  if (c.wrapp_table_id) { try { await W.closeTable(c.wrapp_table_id); } catch {} }
  await s.from("pos_carts").delete().eq("id", c.id);
  try { await s.from("menu").delete().eq("id", lockId(c.id)); } catch {}
  return true;
}

export async function voidTicket(cartId, who) {
  const s = await S();
  const c = await getCart(cartId);
  if ((c.items || []).some((l) => l.status === "sent")) throw new Error("Έχουν σταλεί είδη — δεν γίνεται ακύρωση του λογαριασμού.");
  if (c.ticket_id) {
    await s.from("pos_tickets").update({ status: "void", closed_at: new Date().toISOString() }).eq("id", c.ticket_id);
    await event(c.ticket_id, "void", who.name, {});
  }
  await s.from("pos_carts").delete().eq("id", c.id);
}

// ---------- ταμείο: αποστολή + εξόφληση με ένα πάτημα ----------
export async function checkout(cartId, { service, payment = "cash", invoice = null, term = null }, who) {
  const c = await getCart(cartId);
  if (c.kind === "table") {
    if ((c.items || []).some((l) => l.status === "draft")) throw new Error("Στείλε πρώτα τα νέα είδη (ΔΕΠΑ) και μετά πληρωμή.");
    if (!(c.items || []).some((l) => l.status === "sent")) throw new Error("Πρέπει να εκδοθεί πρώτα ΔΕΠΑ — πάτα ΑΠΟΣΤΟΛΗ.");
  }
  const { pos } = await settings();
  if (c.kind !== "table" && onTerminal(pos, payment) && (c.items || []).some((l) => l.status === "draft")) {
    return pay(cartId, { all: true, payment, allowDrafts: true, sendOnDone: { service, noPrint: service === "ΣΤΟ ΧΕΡΙ" }, invoice, term }, who);
  }
  if ((c.items || []).some((l) => l.status === "draft")) await sendRound(cartId, who, { service, noPrint: service === "ΣΤΟ ΧΕΡΙ" });
  const v = await ticketView(cartId);
  if (v.due <= 0) {
    if (!v.lines.some((l) => l.status === "sent")) throw new Error("Δεν υπάρχουν είδη.");
    const closed = await closeTicket(cartId, who).catch(() => false);
    return { total: 0, closed, nothing: true, ticket_no: v.ticket.ticket_no };
  }
  return pay(cartId, { all: true, payment, invoice, term }, who);
}

// ---------- ταμείο: παραγγελίες πακέτου της ημέρας ----------
export async function counterHistory() {
  const s = await S();
  const since = new Date(Date.now() - 20 * 3600 * 1000).toISOString();
  const { data: ts } = await s.from("pos_tickets").select("id,table_name,note,status,opened_at,closed_at,waiter,kind,customer")
    .neq("kind", "table").gte("opened_at", since).order("opened_at", { ascending: false }).limit(200);
  const ids = (ts || []).map((t) => t.id);
  if (!ids.length) return [];
  const [{ data: ls }, { data: rcs }, { data: cev }, { data: carts }] = await Promise.all([
    s.from("pos_lines").select("ticket_id,name,qty,comp_qty,price_cents,status,extras").in("ticket_id", ids).order("id"),
    s.from("pos_receipts").select("ticket_id,payment,total_cents,receipt_mark,created_at").in("ticket_id", ids),
    s.from("pos_events").select("ticket_id,data").eq("kind", "credit").in("ticket_id", ids),
    s.from("pos_carts").select("id,ticket_id,items").in("ticket_id", ids),
  ]);
  return (ts || []).map((t) => {
    const cart = (carts || []).find((c) => c.ticket_id === t.id);
    const src = cart ? (cart.items || []).filter((l) => l.status === "sent") : (ls || []).filter((l) => l.ticket_id === t.id && l.status === "sent");
    const R = (rcs || []).filter((r) => r.ticket_id === t.id);
    return {
      ...t, cart_id: cart ? cart.id : null, status: cart ? "open" : t.status,
      items: src.map((l) => ({ name: l.name, qty: l.qty - (l.comp_qty || 0), extras: (l.extras || []).map((e) => e.name) })),
      total: src.reduce((a, l) => a + (l.qty - (l.comp_qty || 0)) * l.price_cents, 0),
      receipts: R.map((r) => ({ payment: r.payment, total: r.total_cents, mark: r.receipt_mark, at: r.created_at })),
      credits: (cev || []).filter((e) => e.ticket_id === t.id).map((e) => ({ mark: e.data.mark, total: e.data.total })),
    };
  }).filter((t) => t.items.length || t.receipts.length || t.status === "void");
}

// Ακύρωση παραγγελίας πακέτου/τηλεφωνικής (αριθμημένης). Με απόδειξη → πιστωτικό 11.4.
export async function cancelCounterOrder(ticketId, reason, who) {
  const s = await S();
  const r = String(reason || "").trim() || "Ακύρωση παραγγελίας";
  const { data: t } = await s.from("pos_tickets").select("*").eq("id", Number(ticketId)).maybeSingle();
  if (!t) throw new Error("Δεν βρέθηκε η παραγγελία.");
  if (t.kind === "table") throw new Error("Μόνο παραγγελίες πακέτου / τηλεφωνικές.");
  const { data: cart } = await s.from("pos_carts").select("*").eq("ticket_id", t.id).maybeSingle();
  const { data: rcs } = await s.from("pos_receipts").select("*").eq("ticket_id", t.id).order("id");
  const credits = [];
  if ((rcs || []).length) {
    const { data: evs } = await s.from("pos_events").select("data").eq("ticket_id", t.id).eq("kind", "credit");
    const done = new Set((evs || []).map((e) => e.data && e.data.receipt_id));
    const { data: rcev } = await s.from("pos_events").select("data").eq("ticket_id", t.id).eq("kind", "receipt");
    const invMarks = new Set((rcev || []).filter((e) => e.data && e.data.doc === "1.1").map((e) => String(e.data.mark)));
    if ((rcs || []).some((rc) => !done.has(rc.id) && invMarks.has(String(rc.receipt_mark)))) throw new Error("Η παραγγελία έχει ΤΙΜΟΛΟΓΙΟ — η ακύρωση γίνεται με πιστωτικό τιμολόγιο (5.1) από τη Wrapp, όχι αυτόματα.");
    for (const rc of rcs) {
      if (done.has(rc.id)) continue;
      const items = (rc.lines || []).map((l) => ({ name: l.name, qty: l.qty, price: l.price_cents / 100, vat: Number(l.vat), cls: l.cls || null, ctype: l.ctype || null }));
      const viva = /^pos-r-/.test(String(rc.receipt_id || ""));   // η απόδειξη βγήκε από Viva → και το πιστωτικό από Viva
      const cn = viva
        ? await V.issueCreditNote({ items, payment: rc.payment, ref: rc.receipt_id })
        : await W.issueCreditNote({ bookId: await creditBook(), items, payment: rc.payment, correlated: [rc.receipt_mark], notes: `${r} · ${t.table_name}` });
      if (!cn.mark) throw new Error("Η Wrapp δεν επέστρεψε ΜΑΡΚ πιστωτικού.");
      await event(t.id, "credit", who.name, { receipt_id: rc.id, receipt_mark: rc.receipt_mark, mark: cn.mark, id: cn.id, total: rc.total_cents, payment: rc.payment, reason: r });
      credits.push({ mark: cn.mark, total: rc.total_cents });
    }
  }
  // είδη που είχαν πάει στην κουζίνα → χαρτί ακύρωσης
  const kitchen = cart ? (cart.items || []).filter((l) => l.status === "sent") : [];
  const { data: paidLines } = cart ? { data: [] } : await s.from("pos_lines").select("*").eq("ticket_id", t.id).eq("status", "sent");
  const toCancel = [...kitchen, ...(paidLines || [])];
  if (toCancel.length) await queueTickets("cancel", { table_name: t.table_name, kind: t.kind, tid: t.id }, toCancel, who, { reason: r });
  await s.from("pos_tickets").update({ status: "void", closed_at: new Date().toISOString() }).eq("id", t.id);
  await event(t.id, "void", who.name, { reason: r, credit: credits.length > 0, items: toCancel.map((l) => `${l.qty}× ${l.name}`) });
  if (cart) await s.from("pos_carts").delete().eq("id", cart.id);
  return { ok: true, credits };
}

// Επαναφορά: επιστρέφει το καλάθι της ανοιχτής παραγγελίας (χωρίς απόδειξη)
export async function reopenCounter(ticketId, who) {
  const s = await S();
  const { data: cart } = await s.from("pos_carts").select("id,ticket_id").eq("ticket_id", Number(ticketId)).maybeSingle();
  if (!cart) throw new Error("Η παραγγελία έχει κλείσει — δεν γίνεται επαναφορά.");
  const { count } = await s.from("pos_receipts").select("id", { count: "exact", head: true }).eq("ticket_id", Number(ticketId));
  if (count) throw new Error("Έχει κοπεί απόδειξη — δεν γίνεται επαναφορά.");
  await event(Number(ticketId), "reopen", who.name, {});
  return { ok: true, cart_id: cart.id };
}

// ---------- διανομές: αποστολή σε διανομέα / παράδοση ----------
// Αποστολή τηλεφωνικής διανομής στο DeliveryMan ως ΠΡΟΧΕΙΡΟ (χωρίς χρόνο ετοιμότητας → μένει στα drafts)
export async function sendDeliveryman(cartId, who) {
  const c = await getCart(cartId);
  const cu = c.customer || {};
  if (c.kind === "table" || cu.type !== "delivery") throw new Error("Μόνο για διανομές.");
  if (!cu.address) throw new Error("Λείπει η διεύθυνση.");
  if (!cu.phone) throw new Error("Λείπει το τηλέφωνο.");
  const items = (c.items || []).filter((i) => i.qty > 0 && i.status !== "cancelled");
  const total = items.reduce((a, i) => a + (i.qty - (i.comp_qty || 0)) * i.price_cents, 0);
  // καθάρισμα: «ΠΑΓΚΟΥΤΣΟΥ 7 Τρίκαλα (πόλη)» → «ΠΑΓΚΟΥΤΣΟΥ 7» (από τα παλιά στοιχεία πελατών)
  const clean = String(cu.address).replace(/\([^)]*\)/g, " ").split(",")[0].replace(/τρ[ιί]καλ(α|ων)/gi, " ").replace(/\s+/g, " ").trim();
  const noNum = clean.replace(/\s*\d+[α-ωa-z]?\s*$/i, "").trim();
  let pos = null;
  for (const q of [clean, cu.area ? clean + ", " + cu.area : null, noNum !== clean ? noNum : null].filter(Boolean)) { pos = await geocode({ street: q }); if (pos) break; }
  const save = (dm) => mutateCart(cartId, (x) => ({ customer: { ...(x.customer || {}), dm } }));
  if (!pos) { await save({ error: "Η διεύθυνση δεν βρέθηκε στον χάρτη — δεν στάλθηκε.", tried_at: new Date().toISOString() }); throw new Error("Η διεύθυνση δεν βρέθηκε στον χάρτη — διόρθωσέ τη (οδός και αριθμός) και ξαναδοκίμασε."); }
  const order = {
    name: cu.name || "Πελάτης", phone: cu.phone, payment: cu.pay === "card" ? "card" : "cash", paid: cu.pay === "paid", total_cents: total,
    address: { street: clean || cu.address, ...(cu.area ? { area: cu.area } : {}), lat: pos.lat, lng: pos.lng, ...(cu.floor ? { floor: cu.floor } : {}) },
    notes: [c.note, cu.notes].filter(Boolean).join(" · ") || null,
    ref: "Τηλεφωνική " + cartLabel(c),
  };
  try {
    await sendToDeliveryman(order, null);
  } catch (e) { await save({ error: e.message, tried_at: new Date().toISOString() }); throw e; }
  await save({ sent_at: new Date().toISOString(), draft: true, total_cents: total });
  try { await evc(c, "deliveryman", who.name, { total_cents: total }); } catch {}
  return { ok: true };
}

export async function dispatch(cartId, { payment, noPrint, invoice = null, term = null }, who) {
  let c = await getCart(cartId);
  if ((c.items || []).some((l) => l.status === "draft")) { await sendRound(cartId, who, { noPrint: !!noPrint }); c = await getCart(cartId); }
  if (!(c.items || []).some((l) => l.status === "sent")) throw new Error("Η παραγγελία δεν έχει είδη.");
  c = await mutateCart(cartId, (x) => ({ stage: "out", dispatched_at: x.dispatched_at || new Date().toISOString() }));
  if (c.ticket_id) await (await S()).from("pos_tickets").update({ stage: "out", dispatched_at: c.dispatched_at }).eq("id", c.ticket_id);
  await evc(c, "dispatch", who.name, { payment: payment || null });
  // «Σε διανομέα» → DeliveryMan ως πρόχειρο (draft)· την αναθέτεις εσύ από εκεί
  let dm = null;
  if (c.customer && c.customer.type === "delivery" && !(c.customer.dm && c.customer.dm.sent_at) && deliverymanConfigured()) {
    try { await sendDeliveryman(cartId, who); dm = { ok: true }; } catch (e) { dm = { error: e.message }; }
  }
  const v = await ticketView(cartId);
  let r = { total: 0, closed: false, receipt: false, ticket_no: c.ticket_id };
  if (payment && v.due > 0) { const p = await pay(cartId, { all: true, payment, invoice, term }, who); r = { ...p, receipt: true }; }
  else if (v.due === 0) r.closed = await closeTicket(cartId, who);
  return { ...r, dm };
}

// ---------- εκτύπωση απόδειξης (αντίγραφο με ΜΑΡΚ και QR myDATA) ----------
// ---------- εκτυπώσεις παραστατικών (απόδειξη 11.1 / ΔΕΠΑ 8.6) κατά Α.1112/2025 ----------
export { issuerOf, vatSummary };
export const PROVIDER_DEFAULT = { name: "WRAPP AE", license: WRAPP_LICENSE, url: "www.wrapp.ai" };
function issuerOf(pos, cfg = {}) {
  const i = pos.issuer || {};
  return {
    title: i.title || [cfg.biz_tagline, cfg.biz_brand].filter(Boolean).join(" ") || "",
    name: i.name || cfg.biz_name || "", activity: i.activity || cfg.biz_activity || "",
    address: i.address || cfg.biz_address || "", afm: i.afm || cfg.afm || "",
    doy: (i.doy || cfg.biz_doy || "").replace(/^ΔΟΥ\s*/i, ""), phone: i.phone || cfg.biz_phone || "",
  };
}
export const providerOf = (pos) => { if (isViva(pos)) return { ...V.VIVA_PROVIDER, ...(pos.provider_viva || {}) }; const p = { ...PROVIDER_DEFAULT, ...(pos.provider || {}) }; for (const k of ["name", "license", "url"]) if (!p[k]) p[k] = PROVIDER_DEFAULT[k]; return p; };
function vatSummary(lines) {
  const vat = {};
  for (const l of lines || []) {
    const gross = l.qty * l.price_cents, r = Number(l.vat) || 0;
    const net = Math.round(gross / (1 + r / 100));
    vat[r] = vat[r] || { net: 0, vat: 0, gross: 0 };
    vat[r].net += net; vat[r].vat += gross - net; vat[r].gross += gross;
  }
  return vat;
}
// Εκτυπωτής για ΔΕΠΑ / αποδείξεις / λογαριασμούς: συσκευή → κανάλι (τραπέζι/πακέτο/τηλεφωνική) → γενικός → προεπιλογή
async function fiscalPrinter(pos, kind, who, doc) {
  const printers = await routePrinters();
  const ok = (id) => id && printers.some((p) => p.id === Number(id));
  if (doc === "depa" && who && ok(who.devPrinterDepa)) return Number(who.devPrinterDepa);
  if (who && ok(who.devPrinter)) return Number(who.devPrinter);
  const ch = (pos.fiscal_by || {})[kind];
  if (ok(ch)) return Number(ch);
  return pos.receipt_printer || (printers.find((p) => p.is_default) || printers[0] || {}).id || null;
}

// Παραγγελία σε αναμονή: χαρτί ίδιας μορφής με το δελτίο διανομής (τύπος, πελάτης, είδη με τιμές, σύνολο, πληρωμή)
async function printParked(cartId, who) {
  const { pos } = await settings();
  const c = await getCart(cartId);
  const ls = (c.items || []).filter((l) => (l.status === "sent" || l.status === "draft") && left(l) > 0);
  if (!ls.length) throw new Error("Η παραγγελία δεν έχει είδη.");
  let cats = [];
  try { cats = (await catalogCached()).cats || []; } catch {}
  const lines = ls.map((l) => { const ci = cats.findIndex((x) => x.id === l.category_id); return { name: l.name, qty: left(l), price_cents: l.price_cents, notes: l.notes || null, extras: (l.extras || []).map((e) => e.name), ...(ci >= 0 ? { cat: cats[ci].name, cat_ord: ci } : {}) }; });
  const total = ls.reduce((a, l) => a + left(l) * l.price_cents, 0);
  await (await S()).from("pos_print_jobs").insert({
    printer_id: await fiscalPrinter(pos, c.kind, who), kind: "order", title: "ΑΝΑΜΟΝΗ · " + cartLabel(c),
    body: { table: cartLabel(c), otype: "ΣΕ ΑΝΑΜΟΝΗ · " + (otype(c.kind, c.customer) || "ΠΑΚΕΤΟ"), note: c.note || null, customer: c.customer || null, waiter: who.name, at: new Date().toISOString(), lines, prices: true, total_cents: total, footnote: "Δεν αποτελεί απόδειξη" },
  });
  return { ok: true, total };
}

// Λίστα αποδείξεων ταμείου (για επανεκτύπωση)
export async function recentReceipts() {
  const s = await S();
  const since = new Date(Date.now() - 36 * 3600 * 1000).toISOString();
  const { data: rcs } = await s.from("pos_receipts").select("id,ticket_id,payment,total_cents,receipt_mark,receipt_num,created_at").gte("created_at", since).order("id", { ascending: false }).limit(80);
  const tids = [...new Set((rcs || []).map((r) => r.ticket_id))];
  const { data: ts } = tids.length ? await s.from("pos_tickets").select("id,table_name").in("id", tids) : { data: [] };
  const tn = new Map((ts || []).map((t) => [t.id, t.table_name]));
  return (rcs || []).map((r) => ({ id: r.id, ticket_id: r.ticket_id, table: tn.get(r.ticket_id) || "", total: r.total_cents, payment: r.payment, mark: r.receipt_mark, num: r.receipt_num, at: r.created_at }));
}

export async function printReceipt(ticketId, who, opt = {}) {
  const s = await S();
  let tid = ticketId;
  let rc0 = null;
  if (opt.receiptId) { const { data } = await s.from("pos_receipts").select("*").eq("id", Number(opt.receiptId)).maybeSingle(); rc0 = data; if (rc0) tid = rc0.ticket_id; }
  ticketId = tid;
  const [{ data: rc1 }, { data: evs }, { data: t }, { pos }] = await Promise.all([
    rc0 ? Promise.resolve({ data: rc0 }) : s.from("pos_receipts").select("*").eq("ticket_id", ticketId).order("id", { ascending: false }).limit(1).maybeSingle(),
    s.from("pos_events").select("data,at").eq("ticket_id", ticketId).eq("kind", "receipt").order("id", { ascending: false }).limit(20),
    s.from("pos_tickets").select("id,table_name,kind,customer").eq("id", ticketId).maybeSingle(),
    settings(),
  ]);
  const { cfg } = await settings();
  const rc = rc1;
  if (!rc) throw new Error("Δεν βρέθηκε απόδειξη.");
  const ev = (evs || []).find((e) => e.data && rc.receipt_mark && String(e.data.mark) === String(rc.receipt_mark)) || (rc0 ? null : (evs || [])[0]) || null;
  const d = (ev && ev.data) || {};
  const lines = (rc.lines || []).map((l) => ({ name: l.name, qty: l.qty, price_cents: l.price_cents, vat: Number(l.vat) || 0 }));
  await s.from("pos_print_jobs").insert({
    printer_id: await fiscalPrinter(pos, (t && t.kind) || "table", who), kind: "receipt", title: "ΑΠΟΔΕΙΞΗ · " + (t ? t.table_name : ""),
    body: {
      doc: d.doc || "11.1", buyer: d.invoice || null, copy: !!opt.copy, otype: otype(t && t.kind, t && t.customer), issuer: issuerOf(pos, cfg), provider: providerOf(pos),
      table: t ? t.table_name : "", waiter: rc.waiter || who.name, at: rc.created_at || (ev && ev.at) || new Date().toISOString(),
      lines, total_cents: rc.total_cents, payment: rc.payment, vat: vatSummary(lines), card: d.card || null, txn: d.txn || null,
      series: d.series || null, num: rc.receipt_num ?? d.num ?? null, mark: rc.receipt_mark || d.mark || null, uid: d.uid || null, auth: rc.auth_code || null,
      qr: d.qr || rc.receipt_url || null, footer: pos.receipt_footer || "Ευχαριστούμε!",
    },
  });
  return { ok: true };
}

// ΔΕΠΑ (8.6) για τον πελάτη: χωρίς σύνολο, με την υποχρεωτική φράση, ΜΑΡΚ και QR
// Εκτύπωση ακυρωτικού ΔΕΠΑ (όταν είναι ενεργή η αυτόματη εκτύπωση ΔΕΠΑ) — δεν σταματά ποτέ την ακύρωση
export async function printCancelNote(c, cn, origMark, lines, reason, who) {
  try {
    const { pos, cfg } = await settings();
    if (!pos.depa_auto || !cn || !cn.mark) return;
    const s = await S();
    await s.from("pos_print_jobs").insert({
      printer_id: await fiscalPrinter(pos, "table", who, "depa"), kind: "depa", title: "ΑΚΥΡΩΤΙΚΟ ΔΕΠΑ · " + cartLabel(c),
      body: {
        doc: "8.6", cancel: true, cancels: origMark, reason: reason || null, issuer: issuerOf(pos, cfg), provider: providerOf(pos), table: cartLabel(c), waiter: (who && who.name) || "",
        at: new Date().toISOString(), lines: (lines || []).map((l) => ({ name: l.name, qty: l.qty, price_cents: 0, vat: Number(l.vat) || 0 })),
        series: cn.series || null, num: cn.num ?? null, mark: cn.mark, uid: cn.uid || null, auth: cn.auth || null, qr: cn.qr || null,
      },
    });
  } catch {}
}

export async function printDepa(ticketId, roundId, who) {
  const s = await S();
  const { pos, cfg } = await settings();
  let q = s.from("pos_events").select("data,at").eq("ticket_id", ticketId).eq("kind", "note").order("id", { ascending: false });
  const { data: evs } = await q.limit(30);
  const { data: t } = await s.from("pos_tickets").select("id,table_name,table_id").eq("id", ticketId).maybeSingle();
  if (!t) throw new Error("Δεν βρέθηκε η παραγγελία.");
  let picked = evs || [];
  if (roundId) {
    const { data: r } = await s.from("pos_rounds").select("note_mark").eq("id", roundId).maybeSingle();
    picked = picked.filter((e) => e.data && r && e.data.mark === r.note_mark);
  } else picked = picked.slice(0, 1);
  if (!picked.length) throw new Error("Δεν βρέθηκε δελτίο παραγγελίας (8.6).");
  const { data: tb } = t.table_id ? await s.from("res_tables").select("name").eq("id", t.table_id).maybeSingle() : { data: null };
  for (const e of picked) {
    const d = e.data || {};
    const lines = (d.lines || []).map((l) => ({ name: l.name, qty: l.qty, price_cents: l.price_cents, vat: Number(l.vat) || 0 }));
    await s.from("pos_print_jobs").insert({
      printer_id: await fiscalPrinter(pos, "table", who, "depa"), kind: "depa", title: "ΔΕΠΑ · " + t.table_name,
      body: {
        doc: "8.6", issuer: issuerOf(pos, cfg), provider: providerOf(pos), table: (tb && tb.name) || t.table_name, waiter: who.name,
        at: d.at || e.at, lines, vat: vatSummary(lines), series: d.series || null, num: d.num ?? null,
        mark: d.mark || null, uid: d.uid || null, auth: d.auth || null, qr: d.qr || null,
        old: !d.lines, // παλιό δελτίο χωρίς αναλυτικές γραμμές
      },
    });
  }
  return { ok: true, n: picked.length };
}

// Ακύρωση «ορφανών» ανοιχτών δελτίων στη Wrapp: όσα ΔΕΝ ανήκουν σε τραπέζι που είναι ανοιχτό τώρα στο ταμείο
// (π.χ. από δοκιμές). Κάθε δελτίο ακυρώνεται με μηδενικό 8.6 και κλείνει το τραπέζι του στη Wrapp.
export async function cancelStaleNotes(who) {
  const s = await S();
  const open = await W.openOrderNotes();
  const { data: carts } = await s.from("pos_carts").select("ticket_id").eq("kind", "table");
  const tids = (carts || []).map((c) => c.ticket_id).filter(Boolean);
  const { data: rs } = tids.length ? await s.from("pos_rounds").select("note_mark").in("ticket_id", tids) : { data: [] };
  const keep = new Set((rs || []).map((r) => String(r.note_mark)).filter(Boolean));
  const { book86 } = await wrappBooks();
  const out = { cancelled: [], kept: [], failed: [], foreign: [] };
  // Live: ο λογαριασμός Wrapp είναι κοινός με το FastOrder → ακυρώνουμε ΜΟΝΟ δελτία που εξέδωσε το δικό μας ταμείο
  let ours = null;
  if (!(await W.posStaging())) {
    const { data: all } = await s.from("pos_rounds").select("note_mark").not("note_mark", "is", null).gte("sent_at", new Date(Date.now() - 7 * 864e5).toISOString());
    ours = new Set((all || []).map((r) => String(r.note_mark)));
  }
  const tables = new Set();
  for (const n of open) {
    if (keep.has(String(n.mark))) { out.kept.push(n.mark); continue; }
    if (ours && !ours.has(String(n.mark))) { out.foreign.push(n.mark); continue; }
    try { await W.cancelOrderNote({ bookId: book86, mark: n.mark, tableId: n.table_id }); out.cancelled.push(n.mark); if (n.table_id) tables.add(n.table_id); }
    catch (e) { out.failed.push(`${n.mark}: ${e.message}`); }
  }
  for (const t of tables) { try { await W.closeTable(t); } catch {} }
  return out;
}

// Επανεκτύπωση παραγγελίας: όλα τα σταλμένα είδη, σε όλα τα πόστα ή σε ένα (printerId)
export async function reprintOrder(cartId, printerId, who, mode) {
  const c = await getCart(cartId);
  let lines = (c.items || []).filter((l) => l.status === "sent" && l.qty > 0);
  // πακέτο / delivery σε αναμονή (μη σταλμένα): τύπωσε και τα πρόχειρα είδη
  if (!lines.length && c.kind !== "table") lines = (c.items || []).filter((l) => l.status === "draft" && l.qty > 0);
  if (!lines.length) throw new Error("Δεν υπάρχουν είδη για επανεκτύπωση.");
  const printers = await routePrinters();
  const sp = printerId && printers.find((p) => p.id === Number(printerId) && isSummary(p));
  if (mode === "summary" || sp) {
    await queueTickets("order", { table_name: "ΕΠΑΝΕΚΤΥΠΩΣΗ · " + cartLabel(c), kind: c.kind }, lines, who, { reprint: true, forceSummary: true, sumPrinter: sp ? sp.id : null, customer: c.customer || null, note: c.note || null });
    return { ok: true, n: lines.length };
  }
  const pick = printerId ? lines.filter((l) => { const p = printerFor(printers, l); return p && p.id === Number(printerId); }) : lines;
  if (!pick.length) throw new Error("Κανένα είδος δεν τυπώνεται σε αυτό το πόστο.");
  await queueTickets("order", { table_name: "ΕΠΑΝΕΚΤΥΠΩΣΗ · " + cartLabel(c), kind: c.kind }, pick, who, { reprint: true, only: printerId ? Number(printerId) : null, customer: c.customer || null, note: c.note || null });
  return { ok: true, n: pick.length };
}
export async function postList() {
  return (await routePrinters()).map((p) => ({ id: p.id, name: p.name, summary: (p.categories || []).includes("__all__") }));
}

// Λογαριασμός (πληροφοριακό — ΟΧΙ απόδειξη): ό,τι μένει απλήρωτο, με σύνολο και τα ΜΑΡΚ των ανοιχτών δελτίων
export async function printBill(cartId, who, opt = {}) {
  if (opt.parked) return printParked(cartId, who);
  const s = await S();
  const { pos, cfg } = await settings();
  const c = await getCart(cartId);
  const ls = (c.items || []).filter((l) => (l.status === "sent" || l.status === "draft") && left(l) > 0);
  if (!ls.length) throw new Error("Δεν υπάρχει υπόλοιπο για λογαριασμό.");
  const eur = (x) => (x / 100).toFixed(2).replace(".", ",");
  const total = ls.reduce((a, l) => a + left(l) * l.price_cents, 0);
  let marks = [];
  if (c.ticket_id) {
    const ids = [...new Set(ls.map((l) => l.round_id).filter(Boolean))];
    const { data: rs } = ids.length ? await s.from("pos_rounds").select("note_mark").in("id", ids) : { data: [] };
    marks = (rs || []).map((r) => r.note_mark).filter(Boolean);
  }
  const is = issuerOf(pos, cfg);
  const body = {
    title: opt.parked ? "ΠΑΡΑΓΓΕΛΙΑ ΣΕ ΑΝΑΜΟΝΗ" : "ΛΟΓΑΡΙΑΣΜΟΣ",
    sub: `${cartLabel(c)}${c.note ? " · " + c.note : ""} · ${new Date().toLocaleString("el-GR", { timeZone: "Europe/Athens", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`,
    sections: [
      { h: is.title || is.name || "", rows: [] },
      { h: "ΕΙΔΗ", rows: ls.map((l) => [`${left(l)}× ${l.name}${(l.extras || []).length ? " (" + l.extras.map((e) => e.name).join(", ") + ")" : ""}`, eur(left(l) * l.price_cents)]) },
      { h: "ΣΥΝΟΛΟ", rows: [["Πληρωτέο", eur(total) + " €"]] },
      ...(marks.length ? [{ h: "ΔΕΛΤΙΑ ΠΑΡΑΓΓΕΛΙΑΣ (8.6)", rows: marks.map((m) => ["ΜΑΡΚ", String(m)]) }] : []),
      { h: "ΤΟ ΠΑΡΟΝ ΕΙΝΑΙ ΠΛΗΡΟΦΟΡΙΑΚΟ ΣΤΟΙΧΕΙΟ ΚΑΙ ΔΕΝ ΑΠΟΤΕΛΕΙ ΝΟΜΙΜΗ ΦΟΡΟΛΟΓΙΚΗ ΑΠΟΔΕΙΞΗ", rows: [] },
    ],
  };
  await s.from("pos_print_jobs").insert({ printer_id: await fiscalPrinter(pos, c.kind, who), kind: "report", title: "ΛΟΓΑΡΙΑΣΜΟΣ · " + cartLabel(c), body: { ...body, waiter: who.name, at: new Date().toISOString() } });
  if (c.ticket_id) await event(c.ticket_id, "bill", who.name, { total });
  return { ok: true, total };
}

// Έλεγχος ασφαλείας: ανοιχτά δελτία στη Wrapp (κανόνας 24 ωρών)
export async function openNotes() {
  await wrappBooks();
  return W.openOrderNotes();
}

// ---------- εισερχόμενα πλατφορμών (εικονικός εκτυπωτής efood / box / Wolt) ----------
export async function platformInbox() {
  const s = await S();
  const { data: dn } = await s.from("menu").select("data").eq("id", "pos_caps_done").maybeSingle();
  const done = new Set(((dn && dn.data && dn.data.ids) || []).map(Number));
  const F = await feat();
  if (!F.platforms_enabled) return { list: [] };
  const { data } = await s.from("pos_captures").select("id,at,label,preview,raster").gte("at", new Date(Date.now() - F.platform_inbox_hours * 3600e3).toISOString()).order("id", { ascending: false }).limit(30);
  return { list: (data || []).filter((c) => !done.has(c.id)).map((c) => ({ id: c.id, at: c.at, label: String(c.label || "").toLowerCase(), text: c.raster && !String(c.preview || "").trim() ? "(εικόνα — δεν διαβάζεται ως κείμενο)" : String(c.preview || "").slice(0, 3000) })) };
}
export async function platformDone(id) {
  const s = await S();
  const { data: dn } = await s.from("menu").select("data").eq("id", "pos_caps_done").maybeSingle();
  const ids = [...new Set([...(((dn && dn.data && dn.data.ids) || []).map(Number)), Number(id)])].slice(-300);
  await s.from("menu").upsert({ id: "pos_caps_done", data: { ids }, updated_at: new Date().toISOString() });
  return { ok: true };
}

// ---------- αναγνώριση κλήσης ----------
const digits = (x) => String(x || "").replace(/\D/g, "").slice(-10);
export async function lookupCaller(number) {
  const n = digits(number);
  if (n.length < 6) return { number, customer: null, orders: [], reservations: [] };
  const s = await S();
  const [cust, orders, res, pos] = await Promise.all([
    s.from("shop_customers").select("id,name,phone,addresses,notes,orders_count,last_order_at").ilike("phone", "%" + n),
    s.from("shop_orders").select("code,created_at,total_cents,address,items,name").ilike("phone", "%" + n).order("created_at", { ascending: false }).limit(3),
    s.from("reservations").select("id,res_date,res_time,party_size,status,name").ilike("phone", "%" + n).gte("res_date", new Date(Date.now() - 864e5).toISOString().slice(0, 10)).order("res_date").limit(3),
    s.from("pos_tickets").select("customer,opened_at").eq("kind", "phone").not("customer", "is", null).order("id", { ascending: false }).limit(50),
  ]);
  const c = (cust.data || [])[0] || null;
  const prevPos = (pos.data || []).map((t) => t.customer).find((cu) => cu && digits(cu.phone) === n) || null;
  const lastAddr = c && Array.isArray(c.addresses) && c.addresses[0] ? c.addresses[0] : null;
  return {
    number,
    customer: c || prevPos ? {
      name: (c && c.name) || (prevPos && prevPos.name) || "",
      address: (lastAddr && [lastAddr.street, lastAddr.number, lastAddr.area].filter(Boolean).join(" ")) || (prevPos && prevPos.address) || "",
      notes: (c && c.notes) || (prevPos && prevPos.notes) || "",
      orders_count: (c && c.orders_count) || 0,
    } : null,
    orders: (orders.data || []).map((o) => ({ code: o.code, at: o.created_at, total_cents: o.total_cents, items: (o.items || []).map((i) => `${i.qty}× ${i.name}`).join(", ") })),
    reservations: res.data || [],
  };
}
export async function recentCalls() {
  const s = await S();
  const { data } = await s.from("pos_calls").select("*").gte("at", new Date(Date.now() - 3 * 3600e3).toISOString()).order("at", { ascending: false }).limit(10);
  return data || [];
}
export async function markCall(id, ticketId) {
  await (await S()).from("pos_calls").update({ handled: true }).eq("id", id);
}

// Συμπλήρωση αριθμών παραστατικών που λείπουν στο ιστορικό (π.χ. «0» που χανόταν) από τη Wrapp
export async function backfillNums() {
  const s = await S();
  const out = { receipts: 0, notes: 0, errors: [] };
  const live = await W.posLive(true);
  const { data: rcs } = await s.from("pos_receipts").select("id,receipt_id,receipt_url").is("receipt_num", null).not("receipt_id", "is", null).order("id", { ascending: false }).limit(50);
  for (const r of rcs || []) {
    if (!!/staging\./.test(r.receipt_url || "") === live) continue; // μόνο του περιβάλλοντος που εξυπηρετεί τώρα
    try { const j = await W.getInvoice(r.receipt_id); if (j && j.num != null) { await s.from("pos_receipts").update({ receipt_num: String(j.num) }).eq("id", r.id); out.receipts++; } } catch (e) { out.errors.push("rc " + r.id + ": " + e.message); }
  }
  const { data: rds } = await s.from("pos_rounds").select("id,note_id").is("note_num", null).not("note_id", "is", null).order("id", { ascending: false }).limit(50);
  for (const r of rds || []) {
    try { const j = await W.getInvoice(r.note_id); if (j && j.num != null) { await s.from("pos_rounds").update({ note_num: String(j.num) }).eq("id", r.id); out.notes++; } } catch (e) { if (!/404|not found/i.test(e.message)) out.errors.push("round " + r.id + ": " + e.message); }
  }
  return out;
}
