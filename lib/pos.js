// POS εστίασης — λογική server.
// Ροή: τραπέζι → πρόχειρες γραμμές → «Αποστολή» = γύρος = Δελτίο Παραγγελίας (8.6) → πληρωμή = Απόδειξη (11.1)
// με τους ΜΑΡΚ των δελτίων που εξοφλεί. Κανόνες για λίγα ακυρωτικά:
//  • Πριν την αποστολή οι γραμμές είναι πρόχειρες (καμία συναλλαγή με την ΑΑΔΕ).
//  • Ακύρωση μετά την αποστολή: ακυρώνεται όλο το δελτίο του γύρου και ξαναβγαίνει με τα υπόλοιπα (μόνο αν ο γύρος δεν έχει πληρωθεί καθόλου).
//  • Μερική πληρωμή: ΔΕΝ «σπάμε» δελτία· κάθε απόδειξη φέρει τους ΜΑΡΚ των γύρων που αγγίζει (και ξανά στις επόμενες).
import { db, getOrderSettings } from "./orders";
import { getMenu } from "./store";
import * as W from "./wrappPos";
import { wrappIsStaging } from "./wrapp";

const S = () => db();
const cents = (x) => Math.round(Number(x || 0));

async function settings() {
  const cfg = await getOrderSettings();
  const pos = cfg.pos || {};
  return { cfg, pos };
}

// Ασφάλεια: σε πραγματικό λογαριασμό Wrapp μόνο αν ενεργοποιηθεί ρητά από το διαχειριστικό
async function wrappBooks() {
  const { pos } = await settings();
  if (!wrappIsStaging() && !pos.live) throw new Error("Το POS δεν είναι ενεργό σε πραγματικό λογαριασμό (Ρυθμίσεις → POS).");
  let book86 = pos.book_86, book111 = pos.book_111;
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
  if (!wrappIsStaging() && !pos.live) throw new Error("Το POS δεν είναι ενεργό σε πραγματικό λογαριασμό (Ρυθμίσεις → POS).");
  if (pos.book_114) return pos.book_114;
  const books = await W.billingBooks();
  const b = books.find((x) => x.type === "11.4");
  if (b) return b.id;
  if (!wrappIsStaging()) throw new Error("Λείπει μπλοκ πιστωτικών λιανικής (11.4) στη Wrapp — δημιούργησέ το πρώτα.");
  const nb = await W.createBillingBook({ name: "Πιστωτικά λιανικής POS", series: "ΠΛΠ", type: "11.4", number: 0 });
  return nb.id;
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
export async function catalog() {
  const [{ cfg }, menu] = await Promise.all([settings(), getMenu()]);
  const vatFor = (cat) => {
    const v = cfg.vat_by_category && cfg.vat_by_category[cat];
    return Number(v != null && v !== "" ? v : cfg.vat_default != null ? cfg.vat_default : 13);
  };
  const cats = (menu.categories || []).map((c) => ({ id: c.id, name: c.name }));
  const groups = (await extrasGroups()).filter((g) => g.active !== false && (g.options || []).length);
  const groupsFor = (p) => groups.filter((g) => (g.items || []).includes(p.id) || (g.categories || []).includes(p.categoryId)).map((g) => g.id);
  const items = (menu.products || [])
    .filter((p) => p.available !== false && p.priceTableCents > 0)
    .map((p) => ({ id: p.id, name: p.name, cat: p.categoryId, price: p.priceTableCents, vat: vatFor(p.categoryId), extras: groupsFor(p) }));
  return { cats, items, groups };
}

export async function floor() {
  const s = await S();
  const [areas, tables, tickets] = await Promise.all([
    s.from("res_areas").select("id,name,sort,width,height").order("sort"),
    s.from("res_tables").select("id,name,area_id,seats,active,sort,x,y,w,h,shape,rot").eq("active", true).order("sort"),
    s.from("pos_tickets").select("id,table_id,table_name,opened_at,waiter,guests,kind,customer,stage,dispatched_at,note").eq("status", "open"),
  ]);
  const open = tickets.data || [];
  let totals = {};
  if (open.length) {
    const { data: lines } = await s.from("pos_lines").select("ticket_id,name,extras,notes,qty,paid_qty,comp_qty,price_cents,status").in("ticket_id", open.map((t) => t.id)).neq("status", "cancelled").order("id");
    const withItems = new Set(open.filter((t) => !t.table_id).map((t) => t.id));
    for (const l of lines || []) {
      const t = (totals[l.ticket_id] = totals[l.ticket_id] || { due: 0, drafts: 0, paid: 0, total: 0, items: [] });
      if (l.status === "draft") t.dsum = (t.dsum || 0) + l.qty * l.price_cents;
      if (l.status !== "draft") { t.paid += l.paid_qty * l.price_cents; t.total += (l.qty - l.comp_qty) * l.price_cents; }
      if (withItems.has(l.ticket_id) && l.qty - l.comp_qty > 0) t.items.push({ name: l.name, qty: l.qty - l.comp_qty, extras: (l.extras || []).map((e) => e.name), notes: l.notes, draft: l.status === "draft" });
      if (l.status === "draft") t.drafts += l.qty;
      else t.due += (l.qty - l.paid_qty - l.comp_qty) * l.price_cents;
    }
  }
  return {
    areas: areas.data || [],
    tables: tables.data || [],
    open: open.map((t) => ({ ...t, ...(totals[t.id] || { due: 0, drafts: 0, paid: 0, total: 0, items: [] }) })),
  };
}

// ---------- λογαριασμός τραπεζιού ----------
export async function openTicket(tableId, who) {
  const s = await S();
  const { data: ex } = await s.from("pos_tickets").select("id").eq("table_id", tableId).eq("status", "open").maybeSingle();
  if (ex) return ex.id;
  const { data: t } = await s.from("res_tables").select("id,name").eq("id", tableId).maybeSingle();
  if (!t) throw new Error("Άγνωστο τραπέζι.");
  const { data, error } = await s.from("pos_tickets").insert({ table_id: t.id, table_name: t.name, waiter: who.name }).select("id").single();
  if (error) {
    // ταυτόχρονο άνοιγμα από δύο συσκευές → πάρε το υπάρχον
    const { data: again } = await s.from("pos_tickets").select("id").eq("table_id", tableId).eq("status", "open").maybeSingle();
    if (again) return again.id;
    throw new Error(error.message);
  }
  await event(data.id, "open", who.name, { table: t.name });
  return data.id;
}

// Πάγκος / πακέτο / τηλεφωνική: λογαριασμός χωρίς τραπέζι (χωρίς δελτία 8.6 — απευθείας απόδειξη)
function cleanCustomer(customer) {
  const x = customer || {};
  return {
    name: String(x.name || "").trim().slice(0, 80), phone: String(x.phone || "").replace(/[^\d+]/g, "").slice(0, 20),
    address: String(x.address || "").trim().slice(0, 160), floor: String(x.floor || "").trim().slice(0, 40),
    notes: String(x.notes || "").trim().slice(0, 200), type: x.type === "delivery" ? "delivery" : "pickup",
  };
}
const ticketLabel = (k, id, c) => (k === "phone" ? "ΤΗΛ " : "ΠΑΚΕΤΟ ") + id + (c && c.name ? " · " + c.name : c && c.phone ? " · " + c.phone : "");

// Σχόλιο παραγγελίας (π.χ. όνομα πελάτη στην αναμονή)
export async function setNote(ticketId, note, who) {
  const n = String(note || "").trim().slice(0, 120) || null;
  await (await S()).from("pos_tickets").update({ note: n }).eq("id", ticketId).eq("status", "open");
  await event(ticketId, "note_text", who.name, { note: n });
  return n;
}

// Διόρθωση/συμπλήρωση στοιχείων πελάτη σε ανοιχτή παραγγελία
export async function updateCustomer(ticketId, customer, who) {
  const s = await S();
  const { data: t } = await s.from("pos_tickets").select("id,kind,status").eq("id", ticketId).maybeSingle();
  if (!t || t.status !== "open") throw new Error("Η παραγγελία δεν είναι ανοιχτή.");
  if (t.kind === "table") throw new Error("Τα τραπέζια δεν έχουν στοιχεία πελάτη.");
  const c = cleanCustomer(customer);
  await s.from("pos_tickets").update({ customer: c, kind: "phone", table_name: ticketLabel("phone", ticketId, c) }).eq("id", ticketId);
  await event(ticketId, "customer", who.name, c);
  return c;
}

export async function openCounter(kind, customer, who) {
  const s = await S();
  const k = kind === "phone" ? "phone" : "counter";
  // τηλεφωνική: πάντα με (έστω κενά) στοιχεία πελάτη — συμπληρώνονται/διορθώνονται αργότερα
  const c = k === "phone" || (customer && (customer.name || customer.phone)) ? cleanCustomer(customer) : null;
  const { data, error } = await s.from("pos_tickets").insert({ kind: k, table_name: k === "phone" ? "ΤΗΛΕΦΩΝΟ" : "ΠΑΚΕΤΟ", waiter: who.name, customer: c }).select("id").single();
  if (error) throw new Error(error.message);
  const label = ticketLabel(k, data.id, c);
  await s.from("pos_tickets").update({ table_name: label }).eq("id", data.id);
  await event(data.id, "open", who.name, { kind: k, customer: c });
  return data.id;
}

export async function ticketView(id) {
  const s = await S();
  const [t, lines, rounds, receipts] = await Promise.all([
    s.from("pos_tickets").select("*").eq("id", id).maybeSingle(),
    s.from("pos_lines").select("*").eq("ticket_id", id).order("id"),
    s.from("pos_rounds").select("*").eq("ticket_id", id).order("id"),
    s.from("pos_receipts").select("id,payment,total_cents,receipt_mark,receipt_num,receipt_url,verified,waiter,created_at").eq("ticket_id", id).order("id"),
  ]);
  if (!t.data) throw new Error("Δεν βρέθηκε ο λογαριασμός.");
  const L = (lines.data || []).filter((l) => l.status !== "cancelled");
  const due = L.filter((l) => l.status === "sent").reduce((a, l) => a + (l.qty - l.paid_qty - l.comp_qty) * l.price_cents, 0);
  const total = L.filter((l) => l.status === "sent").reduce((a, l) => a + l.qty * l.price_cents, 0);
  return { ticket: t.data, lines: lines.data || [], rounds: rounds.data || [], receipts: receipts.data || [], due, total };
}

// ---------- πρόχειρες γραμμές ----------
let _cat = null, _catAt = 0;
async function catalogCached() {
  if (!_cat || Date.now() - _catAt > 20000) { _cat = await catalog(); _catAt = Date.now(); }
  return _cat;
}
export async function addDraft(ticketId, { itemId, qty = 1, notes, extras }, who) {
  const { items, groups } = await catalogCached();
  const it = items.find((x) => x.id === itemId);
  if (!it) throw new Error("Το είδος δεν είναι διαθέσιμο.");
  // έξτρα: [{ group, option }] → επικύρωση με τις ομάδες του είδους
  const chosen = [];
  for (const gid of it.extras || []) {
    const g = groups.find((x) => x.id === gid);
    if (!g) continue;
    const picks = (extras || []).filter((e) => e.group === gid).map((e) => g.options.find((o) => o.id === e.option)).filter(Boolean);
    if (g.required && !picks.length) throw new Error(`Διάλεξε «${g.name}».`);
    if (!g.multi && picks.length > 1) throw new Error(`«${g.name}»: μία επιλογή.`);
    for (const o of picks) chosen.push({ group: g.name, name: o.name, price_cents: o.price_cents });
  }
  const unit = it.price + chosen.reduce((a, e) => a + e.price_cents, 0);
  const s = await S();
  const n = String(notes || "").trim().slice(0, 200) || null;
  const key = JSON.stringify(chosen.map((e) => e.name));
  // ίδιο είδος, ίδια έξτρα, χωρίς σχόλιο → αύξηση ποσότητας
  if (!n) {
    const { data: same } = await s.from("pos_lines").select("id,qty,extras").eq("ticket_id", ticketId).eq("status", "draft").eq("item_id", itemId).is("notes", null);
    const m = (same || []).find((l) => JSON.stringify((l.extras || []).map((e) => e.name)) === key);
    if (m) { await s.from("pos_lines").update({ qty: m.qty + qty }).eq("id", m.id); return; }
  }
  await s.from("pos_lines").insert({ ticket_id: ticketId, item_id: it.id, category_id: it.cat, name: it.name, qty, price_cents: unit, vat: it.vat, notes: n, extras: chosen, status: "draft", created_by: who.name });
}

export async function updateDraft(lineId, { qty, notes }) {
  const s = await S();
  const { data: l } = await s.from("pos_lines").select("id,status").eq("id", lineId).maybeSingle();
  if (!l || l.status !== "draft") throw new Error("Η γραμμή έχει ήδη σταλεί.");
  if (qty != null && qty <= 0) { await s.from("pos_lines").delete().eq("id", lineId); return; }
  const patch = {};
  if (qty != null) patch.qty = qty;
  if (notes !== undefined) patch.notes = String(notes || "").trim().slice(0, 200) || null;
  await s.from("pos_lines").update(patch).eq("id", lineId);
}

export async function clearDrafts(ticketId) {
  await (await S()).from("pos_lines").delete().eq("ticket_id", ticketId).eq("status", "draft");
}

// ---------- εκτυπώσεις ----------
async function routePrinters() {
  const { data } = await (await S()).from("pos_printers").select("*").eq("active", true).order("sort");
  return data || [];
}
function printerFor(printers, line) {
  return (
    printers.find((p) => (p.items || []).includes(line.item_id)) ||
    printers.find((p) => (p.categories || []).includes(line.category_id)) ||
    printers.find((p) => p.is_default) ||
    printers[0] || null
  );
}
async function queueTickets(kind, ticket, lines, who, extra = {}) {
  const printers = await routePrinters();
  const by = new Map();
  for (const l of lines) {
    const p = printerFor(printers, l);
    const k = p ? p.id : 0;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push({ name: l.name, qty: l.qty, notes: l.notes || null, extras: (l.extras || []).map((e) => e.name) });
  }
  const s = await S();
  for (const [pid, ls] of by) {
    await s.from("pos_print_jobs").insert({
      printer_id: pid || null, kind,
      title: `${kind === "cancel" ? "ΑΚΥΡΩΣΗ · " : ""}${ticket.table_name}`,
      body: { table: ticket.table_name, waiter: who.name, at: new Date().toISOString(), lines: ls, ...extra },
    });
  }
}

// ---------- αποστολή γύρου = δελτίο 8.6 ----------
// όνομα για τα παραστατικά: είδος + έξτρα (η τιμή μονάδας τα περιλαμβάνει ήδη)
const fiscalName = (l) => (l.extras && l.extras.length ? `${l.name} (${l.extras.map((e) => e.name).join(", ")})` : l.name).slice(0, 200);

export async function sendRound(ticketId, who, opt = {}) {
  const s = await S();
  const v = await ticketView(ticketId);
  if (v.ticket.status !== "open") throw new Error("Ο λογαριασμός έχει κλείσει.");
  const drafts = v.lines.filter((l) => l.status === "draft");
  if (!drafts.length) throw new Error("Δεν υπάρχουν είδη για αποστολή.");
  if (v.ticket.kind && v.ticket.kind !== "table") {
    // πάγκος/πακέτο: χωρίς δελτίο παραγγελίας — μόνο κουζίνα
    const { data: round } = await s.from("pos_rounds").insert({ ticket_id: ticketId, waiter: who.name }).select("id").single();
    await s.from("pos_lines").update({ status: "sent", round_id: round.id }).in("id", drafts.map((l) => l.id));
    if (!opt.noPrint) await queueTickets("order", v.ticket, drafts, who, { round: v.rounds.length + 1, customer: v.ticket.customer || null, service: opt.service || null, note: v.ticket.note || null });
    return { round_id: round.id, mark: null };
  }
  const { book86 } = await wrappBooks();
  const items = drafts.map((l) => ({ name: fiscalName(l), qty: l.qty, price: l.price_cents / 100, vat: Number(l.vat) }));
  const note = await W.issueOrderNote({
    bookId: book86,
    tableId: v.ticket.wrapp_table_id || undefined,
    tableName: v.ticket.wrapp_table_id ? undefined : `${v.ticket.table_name} #${v.ticket.id}`,
    items,
  });
  if (!note.mark) throw new Error("Η Wrapp δεν επέστρεψε ΜΑΡΚ — ο γύρος δεν στάλθηκε.");
  // πρώτα καταγραφή του ΜΑΡΚ (ώστε να μη «χαθεί» ποτέ ανοιχτό δελτίο)
  await event(ticketId, "note", who.name, { mark: note.mark, id: note.id, lines: drafts.map((l) => l.id) });
  if (!v.ticket.wrapp_table_id && note.table_id) await s.from("pos_tickets").update({ wrapp_table_id: note.table_id }).eq("id", ticketId);
  const { data: round } = await s.from("pos_rounds").insert({ ticket_id: ticketId, waiter: who.name, note_id: note.id, note_mark: note.mark, note_num: note.num ? String(note.num) : null }).select("id").single();
  await s.from("pos_lines").update({ status: "sent", round_id: round.id }).in("id", drafts.map((l) => l.id));
  await queueTickets("order", v.ticket, drafts, who, { round: v.rounds.length + 1 });
  return { round_id: round.id, mark: note.mark };
}

// ---------- ακύρωση ποσότητας από σταλμένη γραμμή ----------
export async function cancelQty(lineId, qty, reason, who) {
  if (!reason || !String(reason).trim()) throw new Error("Γράψε λόγο ακύρωσης.");
  const s = await S();
  const { data: line } = await s.from("pos_lines").select("*").eq("id", lineId).maybeSingle();
  if (!line || line.status !== "sent") throw new Error("Η γραμμή δεν είναι σταλμένη.");
  qty = Math.max(1, Math.min(Number(qty) || 1, line.qty - line.paid_qty - line.comp_qty));
  const v = await ticketView(line.ticket_id);
  const round = v.rounds.find((r) => r.id === line.round_id);
  if (!round || round.status !== "sent") throw new Error("Ο γύρος δεν είναι ενεργός.");
  const roundLines = v.lines.filter((l) => l.round_id === round.id && l.status === "sent");
  if (v.ticket.kind && v.ticket.kind !== "table") {
    // χωρίς δελτίο: απλή αφαίρεση (μόνο απλήρωτα)
    if (line.qty - qty <= 0) await s.from("pos_lines").update({ status: "cancelled" }).eq("id", line.id);
    else await s.from("pos_lines").update({ qty: line.qty - qty }).eq("id", line.id);
    await event(line.ticket_id, "cancel_line", who.name, { reason, line: line.name, qty });
    await queueTickets("cancel", v.ticket, [{ ...line, qty }], who, { reason });
    return { ok: true };
  }
  if (roundLines.some((l) => l.paid_qty > 0 || l.comp_qty > 0)) {
    throw new Error("Ο γύρος έχει ήδη (μερικώς) πληρωθεί — δεν ακυρώνεται. Χρησιμοποίησε «Κέρασμα / δεν χρεώθηκε» (διαχειριστής).");
  }
  const { book86 } = await wrappBooks();
  // 1. ακύρωση ολόκληρου του δελτίου του γύρου (μηδενικό 8.6)
  const c = await W.cancelOrderNote({ bookId: book86, mark: round.note_mark, tableId: v.ticket.wrapp_table_id });
  await event(line.ticket_id, "cancel_note", who.name, { mark: round.note_mark, cancel_mark: c.mark, reason, line: line.name, qty });
  // 2. υπόλοιπες γραμμές του γύρου
  const remaining = roundLines.map((l) => ({ ...l, qty: l.id === line.id ? l.qty - qty : l.qty })).filter((l) => l.qty > 0);
  await s.from("pos_rounds").update({ status: remaining.length ? "replaced" : "cancelled", cancel_mark: c.mark, cancel_reason: reason, cancelled_at: new Date().toISOString() }).eq("id", round.id);
  if (line.qty - qty <= 0) await s.from("pos_lines").update({ status: "cancelled" }).eq("id", line.id);
  else await s.from("pos_lines").update({ qty: line.qty - qty }).eq("id", line.id);
  // 3. νέο δελτίο με τα υπόλοιπα του γύρου
  if (remaining.length) {
    const note = await W.issueOrderNote({ bookId: book86, tableId: v.ticket.wrapp_table_id, items: remaining.map((l) => ({ name: fiscalName(l), qty: l.qty, price: l.price_cents / 100, vat: Number(l.vat) })) });
    await event(line.ticket_id, "note", who.name, { mark: note.mark, id: note.id, reissue_of: round.note_mark });
    const { data: nr } = await s.from("pos_rounds").insert({ ticket_id: line.ticket_id, waiter: who.name, note_id: note.id, note_mark: note.mark, note_num: note.num ? String(note.num) : null }).select("id").single();
    await s.from("pos_rounds").update({ replaced_by: nr.id }).eq("id", round.id);
    await s.from("pos_lines").update({ round_id: nr.id }).in("id", remaining.map((l) => l.id));
  }
  await queueTickets("cancel", v.ticket, [{ ...line, qty }], who, { reason });
  return { ok: true };
}

// ---------- πληρωμή = απόδειξη 11.1 ----------
// sel: [{ line_id, qty }]  (ή all: true για ό,τι απομένει)
export async function pay(ticketId, { sel, all, payment = "cash" }, who) {
  const s = await S();
  const v = await ticketView(ticketId);
  if (v.ticket.status !== "open") throw new Error("Ο λογαριασμός έχει κλείσει.");
  if (v.lines.some((l) => l.status === "draft")) throw new Error("Υπάρχουν είδη που δεν έχουν σταλεί — στείλε ή αφαίρεσέ τα πρώτα.");
  const sent = v.lines.filter((l) => l.status === "sent");
  const left = (l) => l.qty - l.paid_qty - l.comp_qty;
  const picks = all
    ? sent.filter((l) => left(l) > 0).map((l) => ({ line: l, qty: left(l) }))
    : (sel || []).map((x) => ({ line: sent.find((l) => l.id === Number(x.line_id)), qty: Number(x.qty) })).filter((x) => x.line && x.qty > 0);
  if (!picks.length) throw new Error("Δεν επιλέχθηκε τίποτα για πληρωμή.");
  for (const p of picks) if (p.qty > left(p.line)) throw new Error(`«${p.line.name}»: απομένουν μόνο ${left(p.line)}.`);

  if (v.ticket.kind && v.ticket.kind !== "table") {
    const { book111 } = await wrappBooks();
    const items = picks.map((p) => ({ name: fiscalName(p.line), qty: p.qty, price: p.line.price_cents / 100, vat: Number(p.line.vat) }));
    const total = picks.reduce((a, p) => a + p.qty * p.line.price_cents, 0);
    const rc = await W.issueCounterReceipt({ bookId: book111, items, payment, notes: v.ticket.table_name });
    await event(ticketId, "receipt", who.name, { mark: rc.mark, total, qr: rc.qr || null, uid: rc.uid || null, series: rc.series || null, num: rc.num || null, payment });
    await s.from("pos_receipts").insert({
      ticket_id: ticketId, payment, total_cents: total, marks: [], waiter: who.name,
      lines: picks.map((p) => ({ line_id: p.line.id, qty: p.qty, name: p.line.name, price_cents: p.line.price_cents, vat: Number(p.line.vat) })),
      receipt_id: rc.id, receipt_mark: rc.mark, receipt_num: rc.num ? String(rc.num) : null, receipt_url: rc.url || null, auth_code: rc.auth || null, verified: true,
    });
    for (const p of picks) await s.from("pos_lines").update({ paid_qty: p.line.paid_qty + p.qty }).eq("id", p.line.id);
    const after = await ticketView(ticketId);
    let closed = false;
    const holdForDispatch = v.ticket.kind === "phone" && v.ticket.stage !== "out";
    if (!holdForDispatch && after.due === 0 && !after.lines.some((l) => l.status === "draft")) closed = await closeTicket(ticketId, who);
    return { receipt_mark: rc.mark, url: rc.url, verified: true, total, closed };
  }
  const roundById = new Map(v.rounds.map((r) => [r.id, r]));
  const marks = [...new Set(picks.map((p) => roundById.get(p.line.round_id)).filter((r) => r && r.status === "sent").map((r) => r.note_mark))];
  if (!marks.length) throw new Error("Δεν βρέθηκε δελτίο για τα είδη.");
  const { data: prev } = await s.from("pos_receipts").select("marks").eq("ticket_id", ticketId);
  const already = [...new Set((prev || []).flatMap((r) => r.marks || []))];

  const { book111 } = await wrappBooks();
  const items = picks.map((p) => ({ name: fiscalName(p.line), qty: p.qty, price: p.line.price_cents / 100, vat: Number(p.line.vat) }));
  const total = picks.reduce((a, p) => a + p.qty * p.line.price_cents, 0);
  const rc = await W.issueTableReceipt({ bookId: book111, tableId: v.ticket.wrapp_table_id, marks, items, payment, alreadyCorrelated: already });
  await event(ticketId, "receipt", who.name, { mark: rc.mark, marks, total, verified: rc.verified, qr: rc.qr || null, uid: rc.uid || null, series: rc.series || null, num: rc.num || null, payment });
  await s.from("pos_receipts").insert({
    ticket_id: ticketId, payment, total_cents: total, marks, waiter: who.name,
    lines: picks.map((p) => ({ line_id: p.line.id, qty: p.qty, name: p.line.name, price_cents: p.line.price_cents, vat: Number(p.line.vat) })),
    receipt_id: rc.id, receipt_mark: rc.mark, receipt_num: rc.num ? String(rc.num) : null, receipt_url: rc.url || null, auth_code: rc.auth || null, verified: rc.verified,
  });
  for (const p of picks) await s.from("pos_lines").update({ paid_qty: p.line.paid_qty + p.qty }).eq("id", p.line.id);

  // όλα πληρωμένα → κλείσιμο τραπεζιού (Wrapp + δικό μας)
  const after = await ticketView(ticketId);
  let closed = false;
  if (after.due === 0 && !after.lines.some((l) => l.status === "draft")) closed = await closeTicket(ticketId, who);
  return { receipt_mark: rc.mark, url: rc.url, verified: rc.verified, total, closed };
}

export async function closeTicket(ticketId, who) {
  const s = await S();
  const v = await ticketView(ticketId);
  if (v.due > 0) throw new Error("Υπάρχει απλήρωτο υπόλοιπο.");
  if (v.lines.some((l) => l.status === "draft")) throw new Error("Υπάρχουν μη σταλμένα είδη.");
  if (v.ticket.wrapp_table_id) {
    try { await W.closeTable(v.ticket.wrapp_table_id); }
    catch (e) { await event(ticketId, "close_error", who.name, { error: e.message }); throw new Error("Η Wrapp δεν έκλεισε το τραπέζι: " + e.message); }
  }
  const hasSent = v.lines.some((l) => l.status === "sent");
  await s.from("pos_tickets").update({ status: hasSent ? "closed" : "void", closed_at: new Date().toISOString() }).eq("id", ticketId);
  await event(ticketId, "close", who.name, {});
  return true;
}

// Άδειο τραπέζι (μόνο πρόχειρα ή τίποτα) → ακύρωση λογαριασμού χωρίς παραστατικά
export async function voidTicket(ticketId, who) {
  const s = await S();
  const v = await ticketView(ticketId);
  if (v.lines.some((l) => l.status === "sent")) throw new Error("Έχουν σταλεί είδη — δεν γίνεται ακύρωση του λογαριασμού.");
  await s.from("pos_lines").delete().eq("ticket_id", ticketId).eq("status", "draft");
  await s.from("pos_tickets").update({ status: "void", closed_at: new Date().toISOString() }).eq("id", ticketId);
  await event(ticketId, "void", who.name, {});
}

// ---------- ταμείο: αποστολή + εξόφληση με ένα πάτημα ----------
// service: "ΠΑΚΕΤΟ" | "ΣΤΟ ΧΕΡΙ" (τυπώνεται στο δελτίο κουζίνας για πάγκο/τηλεφωνικές)
export async function checkout(ticketId, { service, payment = "cash" }, who) {
  const v = await ticketView(ticketId);
  if (v.ticket.status !== "open") throw new Error("Ο λογαριασμός έχει κλείσει.");
  // ΣΤΟ ΧΕΡΙ: χωρίς χαρτί παραγγελίας · ΠΑΚΕΤΟ: τυπώνεται (με το σχόλιο αναμονής, αν υπάρχει)
  if (v.lines.some((l) => l.status === "draft")) await sendRound(ticketId, who, { service, noPrint: service === "ΣΤΟ ΧΕΡΙ" });
  const after = await ticketView(ticketId);
  if (after.due <= 0) {
    if (!after.lines.some((l) => l.status === "sent")) throw new Error("Δεν υπάρχουν είδη.");
    const closed = await closeTicket(ticketId, who).catch(() => false);
    return { total: 0, closed, nothing: true };
  }
  return pay(ticketId, { all: true, payment }, who);
}

// ---------- ταμείο: παραγγελίες πακέτου της ημέρας (με/χωρίς απόδειξη) ----------
export async function counterHistory() {
  const s = await S();
  const since = new Date(Date.now() - 20 * 3600 * 1000).toISOString();
  const { data: ts } = await s.from("pos_tickets").select("id,table_name,note,status,opened_at,closed_at,waiter,kind,customer")
    .eq("kind", "counter").gte("opened_at", since).order("opened_at", { ascending: false }).limit(200);
  const ids = (ts || []).map((t) => t.id);
  if (!ids.length) return [];
  const [{ data: ls }, { data: rcs }, { data: cev }] = await Promise.all([
    s.from("pos_lines").select("ticket_id,name,qty,comp_qty,price_cents,status,extras").in("ticket_id", ids).order("id"),
    s.from("pos_receipts").select("ticket_id,payment,total_cents,receipt_mark,created_at").in("ticket_id", ids),
    s.from("pos_events").select("ticket_id,data").eq("kind", "credit").in("ticket_id", ids),
  ]);
  return (ts || []).map((t) => {
    const L = (ls || []).filter((l) => l.ticket_id === t.id);
    const sentL = L.filter((l) => l.status === "sent");
    const R = (rcs || []).filter((r) => r.ticket_id === t.id);
    return {
      ...t,
      items: sentL.map((l) => ({ name: l.name, qty: l.qty - l.comp_qty, extras: (l.extras || []).map((e) => e.name) })),
      cancelled: L.filter((l) => l.status === "cancelled").length,
      total: sentL.reduce((a, l) => a + (l.qty - l.comp_qty) * l.price_cents, 0),
      receipts: R.map((r) => ({ payment: r.payment, total: r.total_cents, mark: r.receipt_mark, at: r.created_at })),
      credits: (cev || []).filter((e) => e.ticket_id === t.id).map((e) => ({ mark: e.data.mark, total: e.data.total })),
      parked: t.status === "open" && !sentL.length,
    };
  }).filter((t) => !t.parked && (t.items.length || t.cancelled || t.receipts.length));
}

// Ακύρωση παραγγελίας πακέτου ΧΩΡΙΣ απόδειξη (όσων έχει κοπεί απόδειξη χρειάζεται πιστωτικό 11.4)
export async function cancelCounterOrder(ticketId, reason, who) {
  const s = await S();
  const v = await ticketView(ticketId);
  if (v.ticket.kind === "table") throw new Error("Μόνο παραγγελίες πακέτου / τηλεφωνικές.");
  const r = String(reason || "").trim() || "Ακύρωση παραγγελίας";
  if ((v.receipts || []).length) {
    // ακύρωση με πιστωτικό 11.4 για κάθε απόδειξη που δεν έχει ήδη πιστωθεί
    const { data: evs } = await s.from("pos_events").select("data").eq("ticket_id", ticketId).eq("kind", "credit");
    const done = new Set((evs || []).map((e) => e.data && e.data.receipt_id));
    const { data: rcs } = await s.from("pos_receipts").select("*").eq("ticket_id", ticketId).order("id");
    const book = await creditBook();
    const credits = [];
    for (const rc of rcs || []) {
      if (done.has(rc.id)) continue;
      const items = (rc.lines || []).map((l) => ({ name: l.name, qty: l.qty, price: l.price_cents / 100, vat: Number(l.vat) }));
      const cn = await W.issueCreditNote({ bookId: book, items, payment: rc.payment, correlated: [rc.receipt_mark], notes: `${r} · ${v.ticket.table_name}` });
      if (!cn.mark) throw new Error("Η Wrapp δεν επέστρεψε ΜΑΡΚ πιστωτικού.");
      await event(ticketId, "credit", who.name, { receipt_id: rc.id, receipt_mark: rc.receipt_mark, mark: cn.mark, id: cn.id, total: rc.total_cents, payment: rc.payment, reason: r });
      credits.push({ mark: cn.mark, total: rc.total_cents });
    }
    const sentL = v.lines.filter((x) => x.status === "sent");
    if (sentL.length) await queueTickets("cancel", v.ticket, sentL, who, { reason: r });
    await s.from("pos_tickets").update({ status: "void", closed_at: new Date().toISOString() }).eq("id", ticketId);
    await event(ticketId, "void", who.name, { reason: r, credit: true });
    return { ok: true, credits };
  }
  for (const l of v.lines.filter((x) => x.status === "sent" && x.qty - x.paid_qty - x.comp_qty > 0)) await cancelQty(l.id, l.qty, r, who);
  await s.from("pos_lines").delete().eq("ticket_id", ticketId).eq("status", "draft");
  await s.from("pos_tickets").update({ status: "void", closed_at: new Date().toISOString() }).eq("id", ticketId);
  await event(ticketId, "void", who.name, { reason: r });
  return { ok: true };
}

// Επαναφορά παραγγελίας πακέτου χωρίς απόδειξη (για τροποποίηση/πληρωμή)
export async function reopenCounter(ticketId, who) {
  const s = await S();
  const v = await ticketView(ticketId);
  if (v.ticket.kind === "table") throw new Error("Μόνο παραγγελίες πακέτου / τηλεφωνικές.");
  if ((v.receipts || []).length) throw new Error("Έχει κοπεί απόδειξη — δεν γίνεται επαναφορά.");
  if (v.ticket.status !== "open") await s.from("pos_tickets").update({ status: "open", closed_at: null }).eq("id", ticketId);
  await event(ticketId, "reopen", who.name, {});
  return { ok: true };
}

// ---------- διανομές: αποστολή σε διανομέα / παράδοση ----------
// payment: null = χωρίς απόδειξη τώρα (μένει ανοιχτή «στον διανομέα»), αλλιώς έκδοση απόδειξης για το υπόλοιπο
export async function dispatch(ticketId, { payment }, who) {
  const s = await S();
  let v = await ticketView(ticketId);
  if (v.ticket.status !== "open") throw new Error("Η παραγγελία έχει κλείσει.");
  if (v.lines.some((l) => l.status === "draft")) { await sendRound(ticketId, who); v = await ticketView(ticketId); }
  if (!v.lines.some((l) => l.status === "sent")) throw new Error("Η παραγγελία δεν έχει είδη.");
  await s.from("pos_tickets").update({ stage: "out", dispatched_at: v.ticket.dispatched_at || new Date().toISOString() }).eq("id", ticketId);
  await event(ticketId, "dispatch", who.name, { payment: payment || null });
  let r = { total: 0, closed: false, receipt: false };
  if (payment && v.due > 0) { const p = await pay(ticketId, { all: true, payment }, who); r = { ...p, receipt: true }; }
  else if (v.due === 0) r.closed = await closeTicket(ticketId, who);
  return r;
}

// ---------- εκτύπωση απόδειξης (αντίγραφο με ΜΑΡΚ και QR myDATA) ----------
export async function printReceipt(ticketId, who) {
  const s = await S();
  const [{ data: rc }, { data: ev }, { data: t }, { pos }] = await Promise.all([
    s.from("pos_receipts").select("*").eq("ticket_id", ticketId).order("id", { ascending: false }).limit(1).maybeSingle(),
    s.from("pos_events").select("data").eq("ticket_id", ticketId).eq("kind", "receipt").order("id", { ascending: false }).limit(1).maybeSingle(),
    s.from("pos_tickets").select("id,table_name").eq("id", ticketId).maybeSingle(),
    settings(),
  ]);
  if (!rc) throw new Error("Δεν βρέθηκε απόδειξη.");
  const d = (ev && ev.data) || {};
  const printers = await routePrinters();
  const pid = pos.receipt_printer || (printers.find((p) => p.is_default) || printers[0] || {}).id || null;
  const vat = {};
  for (const l of rc.lines || []) {
    const gross = l.qty * l.price_cents, r = Number(l.vat) || 0;
    const net = Math.round(gross / (1 + r / 100));
    vat[r] = vat[r] || { net: 0, vat: 0 };
    vat[r].net += net; vat[r].vat += gross - net;
  }
  await s.from("pos_print_jobs").insert({
    printer_id: pid, kind: "receipt", title: "ΑΠΟΔΕΙΞΗ · " + (t ? t.table_name : ""),
    body: {
      header: pos.receipt_header || "ΨΗΤΟΠΩΛΕΙΟ ΠΑΠΑΧΡΗΣΤΟΥ\nΧατζηπέτρου & 25ης Μαρτίου, Τρίκαλα\nΤηλ. 2431 600753",
      table: t ? t.table_name : "", waiter: who.name, at: rc.created_at || new Date().toISOString(),
      lines: (rc.lines || []).map((l) => ({ name: l.name, qty: l.qty, price_cents: l.price_cents })),
      total_cents: rc.total_cents, payment: rc.payment, vat,
      series: d.series || null, num: rc.receipt_num || d.num || null, mark: rc.receipt_mark || d.mark || null, uid: d.uid || null, auth: rc.auth_code || null,
      qr: d.qr || rc.receipt_url || null, footer: pos.receipt_footer || "Ευχαριστούμε!",
    },
  });
  return { ok: true };
}

// Έλεγχος ασφαλείας: ανοιχτά δελτία στη Wrapp (κανόνας 24 ωρών)
export async function openNotes() {
  await wrappBooks();
  return W.openOrderNotes();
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
  await (await S()).from("pos_calls").update({ handled: true, ...(ticketId ? { ticket_id: ticketId } : {}) }).eq("id", id);
}
