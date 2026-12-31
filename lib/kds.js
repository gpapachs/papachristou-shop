// KDS — οθόνη κουζίνας. Πηγή: τα γεγονότα «kds_order» / «kds_cancel» που γράφει το POS σε κάθε αποστολή/ακύρωση.
// Κατάσταση (τι έγινε, ποια κλείσανε) στο menu.id = "kds_state": { done: { evId: { lineIdx: n } }, closed: { evId: ts } }
import { db } from "./orders";

const S = () => db();
const HOURS = 14;
const DELIV_FEE = 150; // κόστος διανομής τηλεφωνικών delivery (όχι πλατφόρμες)

async function readState() {
  const { data } = await (await S()).from("menu").select("data").eq("id", "kds_state").maybeSingle();
  const d = (data && data.data) || {};
  return { done: d.done || {}, closed: d.closed || {}, pready: d.pready || {} };
}
async function writeState(st) {
  // καθάρισμα: κρατάμε μόνο ό,τι αφορά τις τελευταίες ώρες
  const cut = Date.now() - HOURS * 3600e3;
  st.pready = st.pready || {};
  for (const k of Object.keys(st.pready)) if (st.pready[k] < cut) delete st.pready[k];
  for (const k of Object.keys(st.closed)) if (st.closed[k] < cut) { delete st.closed[k]; delete st.done[k]; }
  const ks = Object.keys(st.done).map(Number).sort((a, b) => a - b);
  if (ks.length > 600) for (const k of ks.slice(0, ks.length - 600)) delete st.done[k];
  await (await S()).from("menu").upsert({ id: "kds_state", data: st, updated_at: new Date().toISOString() });
}

async function kdsHours() { try { const { loadFeatures } = await import("./posFeaturesServer"); return (await loadFeatures()).kds_hours || HOURS; } catch { return HOURS; } }
export async function kdsFeed() {
  const H = await kdsHours();
  const since = new Date(Date.now() - H * 3600e3).toISOString();
  const s = await S();
  let { data: evs, error } = await s.from("pos_events").select("*").in("kind", ["kds_order", "kds_cancel"]).gte("at", since).order("id", { ascending: true }).limit(800);
  if (error) ({ data: evs } = await s.from("pos_events").select("*").in("kind", ["kds_order", "kds_cancel"]).order("id", { ascending: false }).limit(400));
  const st = await readState();
  // Κλεισμένα τραπέζια: δεν εμφανίζονται άλλο (τα πακέτα πληρώνονται πριν ψηθούν, άρα μένουν)
  let hideClosed = true;
  try { const { loadFeatures } = await import("./posFeaturesServer"); hideClosed = (await loadFeatures()).kds_hide_closed !== false; } catch {}
  if (hideClosed) {
    const tids = [...new Set((evs || []).filter((e) => (e.data || {}).chan === "table" && e.ticket_id).map((e) => e.ticket_id))];
    if (tids.length) {
      const shut = new Set();
      for (let i = 0; i < tids.length; i += 200) {
        const { data: tk } = await s.from("pos_tickets").select("id,status").in("id", tids.slice(i, i + 200));
        (tk || []).forEach((t) => { if (t.status && t.status !== "open") shut.add(t.id); });
      }
      evs = (evs || []).filter((e) => !((e.data || {}).chan === "table" && shut.has(e.ticket_id)));
    }
  }
  const list = (evs || []).map((e) => ({ id: e.id, kind: e.kind === "kds_cancel" ? "cancel" : "order", ticket_id: e.ticket_id, ...(e.data || {}), done: st.done[e.id] || {}, closed: st.closed[e.id] || null }))
    .filter((e) => Date.parse(e.at) > Date.now() - H * 3600e3)
    .sort((a, b) => a.id - b.id);
  let pending = [];
  try { pending = (await pendingOrders(s)).map((c) => ({ ...c, ready: st.pready[c.id] || null })); } catch (e) { console.error("kds pending", e); }
  return { list, pending, now: new Date().toISOString() };
}

// Παραγγελίες σε αναμονή (πακέτο) + delivery σε εκκρεμότητα (δεν έχει φύγει ακόμα) — για τα σύνολα του KDS
async function pendingOrders(s) {
  const [{ data }, menu] = await Promise.all([
    s.from("pos_carts").select("id,table_id,kind,customer,stage,items,day_no,ticket_id,opened_at,note").is("table_id", null),
    import("./store").then((m) => m.getMenu()).catch(() => ({ products: [], categories: [] })),
  ]);
  const cats = (menu.categories || []);
  const catOf = new Map((menu.products || []).map((p) => [String(p.id), cats.findIndex((c) => c.id === p.categoryId)]));
  return (data || []).map((c) => {
    const items = (c.items || []).filter((i) => i.qty > 0 && i.status !== "cancelled").map((i) => ({ name: i.name, qty: i.qty - (i.comp_qty || 0), extras: (i.extras || []).map((e) => e.name), ...(() => { const ci = catOf.get(String(i.item_id)); return ci != null && ci >= 0 ? { cat: cats[ci].posName || cats[ci].name, cat_ord: ci } : { cat: "Λοιπά", cat_ord: 999 }; })(), sent: i.status === "sent", notes: i.notes || null, price: i.price_cents || 0 })).filter((i) => i.qty > 0);
    const deliv = !!c.customer;
    const live = (c.items || []).filter((i) => i.qty > 0 && i.status !== "cancelled");
    const total = live.reduce((a, i) => a + (i.qty - (i.comp_qty || 0)) * (i.price_cents || 0), 0);
    const cu0 = c.customer || {};
    const fee = cu0.type === "delivery" && !cu0.platform && !live.some((i) => /διανομ|μεταφορ|delivery/i.test(i.name || "")) ? DELIV_FEE : 0;
    const due = fee + live.reduce((a, i) => a + Math.max(0, i.qty - (i.comp_qty || 0) - (i.paid_qty || 0)) * (i.price_cents || 0), 0);
    return { id: c.id, chan: deliv ? "deliv" : "take", label: (() => { const cu = c.customer || {}; const no = c.day_no ? "#" + c.day_no : ""; if (cu.platform) return (cu.plabel || cu.platform) + (cu.pcode ? " #" + cu.pcode : no ? " " + no : ""); return [no, cu.name || cu.phone].filter(Boolean).join(" · ") || "Πακέτο"; })(), no: c.day_no || null, stage: c.stage || "new", opened_at: c.opened_at, items, total: total + fee, due, fee,
      note: c.note || null, cust: c.customer ? { name: c.customer.name || null, phone: c.customer.phone || null, address: c.customer.address || null, area: c.customer.area || null, floor: c.customer.floor || null, notes: c.customer.notes || null, pay: c.customer.pay || null } : null };
  }).filter((c) => c.items.length && !(c.chan === "deliv" && c.stage === "out"));
}

// «ΕΤΟΙΜΟ» σε παραγγελία αναμονής/delivery → βγαίνει από τα σύνολα (μόνο στο KDS)
export async function kdsPendReady(cartId, op) {
  const st = await readState();
  const k = String(cartId || "").slice(0, 64);
  if (!k) return { ok: false };
  if (op === "reopen") delete st.pready[k]; else st.pready[k] = Date.now();
  await writeState(st);
  return { ok: true };
}

// Εκτύπωση συνόλων μίας ζώνης ώρας (είδη ανά κατηγορία + σε ποιον πελάτη αναφέρονται) στον συγκεντρωτικό/προεπιλεγμένο εκτυπωτή
export async function kdsPrintHour(b, who) {
  const s = await S();
  const { data: prs } = await s.from("pos_printers").select("*").eq("active", true).order("sort");
  const printers = prs || [];
  const p = (who && who.devPrinter && printers.find((x) => x.id === Number(who.devPrinter))) || printers.find((x) => (x.categories || []).includes("__all__")) || printers.find((x) => x.is_default) || printers[0];
  if (!p) throw new Error("Δεν βρέθηκε εκτυπωτής.");
  const str = (v, n) => String(v || "").slice(0, n);
  const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 200).map((l) => ({ name: str(l.name, 120), qty: Math.max(0, Math.min(999, Math.round(Number(l.qty) || 0))), notes: str(l.notes, 400) || null, extras: (Array.isArray(l.extras) ? l.extras : []).slice(0, 20).map((e) => str(e, 60)), cat: str(l.cat, 60) || "Λοιπά", cat_ord: Number(l.cat_ord ?? 999) }));
  if (!lines.length) throw new Error("Δεν υπάρχουν είδη.");
  const label = str(b.label, 40) || "Σύνολα";
  await s.from("pos_print_jobs").insert({ printer_id: p.id, kind: "order", title: "ΣΥΝΟΛΑ · " + label,
    body: { table: label, otype: "ΣΥΝΟΛΑ ΑΝΑ ΩΡΑ · ΑΝΑΜΟΝΗ + DELIVERY", note: str(b.note, 80) || null, group: true, olist: (Array.isArray(b.olist) ? b.olist : []).slice(0, 60).map((o) => str(o, 200)), ...(Number.isFinite(Number(b.due)) && Number(b.due) > 0 ? { total_cents: Math.round(Number(b.due)) } : {}), waiter: (who && who.name) || "KDS", at: new Date().toISOString(), lines } });
  return { ok: true, printer: p.name || p.id };
}

// n = πόσα τεμάχια της γραμμής idx έγιναν
export async function kdsDone(evId, idx, n) {
  const st = await readState();
  const k = String(Number(evId)), i = String(Number(idx));
  st.done[k] = { ...(st.done[k] || {}), [i]: Math.max(0, Math.min(999, Math.round(Number(n) || 0))) };
  await writeState(st);
  return { ok: true };
}
export async function kdsClose(evId, op) {
  const st = await readState();
  const k = String(Number(evId));
  if (op === "reopen") delete st.closed[k]; else st.closed[k] = Date.now();
  await writeState(st);
  return { ok: true };
}

// Έτοιμα για σερβίρισμα (κλειστές κάρτες τα τελευταία λεπτά) — για ειδοποίηση στο κινητό του σερβιτόρου
export async function kdsReady(minutes) {
  const { loadFeatures } = await import("./posFeaturesServer");
  const F = await loadFeatures();
  if (!F.ready_notify || !F.kds_enabled) return { list: [], off: true };
  minutes = minutes || F.ready_window_min || 15;
  const st = await readState();
  const cut = Date.now() - minutes * 60000;
  const ids = Object.entries(st.closed).filter(([, t]) => t >= cut).map(([k]) => Number(k));
  if (!ids.length) return { list: [] };
  const { data } = await (await S()).from("pos_events").select("id,kind,data,ticket_id").in("id", ids);
  return { list: (data || []).filter((e) => e.kind === "kds_order" && !(e.data && e.data.hold)).map((e) => ({ id: e.id, at: st.closed[e.id], table: e.data.table, waiter: e.data.waiter, chan: e.data.chan, items: (e.data.lines || []).map((l) => `${l.qty}× ${l.name}`) })) };
}
