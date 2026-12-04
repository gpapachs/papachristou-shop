import { isAuthed } from "../../../lib/auth";
import { listOrders } from "../../../lib/orders";
import { getMenu } from "../../../lib/store";

// Στατιστικά πωλήσεων online παραγγελιών για διάστημα [from, to).
// Δεν μετράμε όσες περιμένουν ακόμη πληρωμή με κάρτα (awaiting_payment).
const OPEN = ["new", "accepted", "ready", "out"];
const hourOf = (iso) => Number(new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/Athens", hour: "2-digit", hour12: false })) % 24;
const dayOf = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/Athens" });

function bucket() { return { orders: 0, done: 0, open: 0, cancelled: 0, cents: 0 }; }
function add(b, o) {
  b.orders++;
  if (o.status === "done") b.done++;
  else if (o.status === "cancelled") b.cancelled++;
  else if (OPEN.includes(o.status)) b.open++;
  if (o.status !== "cancelled") b.cents += o.total_cents || 0;
}

export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  try {
    const to = req.query.to ? new Date(req.query.to) : new Date();
    const from = req.query.from ? new Date(req.query.from) : new Date(to.getTime() - 864e5);
    if (isNaN(from) || isNaN(to) || from >= to) return res.status(400).json({ error: "Μη έγκυρο διάστημα." });

    const [all, menu] = await Promise.all([listOrders({ sinceIso: from.toISOString(), limit: 5000 }), getMenu()]);
    // οι δοκιμαστικές παραγγελίες ([ΔΟΚΙΜΗ] στα σχόλια) δεν μετράνε
    const orders = all.filter((o) => new Date(o.created_at) < to && o.status !== "awaiting_payment" && !String(o.notes || "").startsWith("[ΔΟΚΙΜΗ]"));
    const live = orders.filter((o) => o.status !== "cancelled");

    const catOf = {}; (menu.products || []).forEach((p) => (catOf[p.id] = p.categoryId));
    const catName = {}; (menu.categories || []).forEach((c) => (catName[c.id] = c.name));

    const channels = { pickup: bucket(), delivery: bucket() };
    const pays = { cash: bucket(), card: bucket() };
    orders.forEach((o) => { add(channels[o.method] || (channels[o.method] = bucket()), o); add(pays[o.payment] || (pays[o.payment] = bucket()), o); });

    const prods = {}, cats = {}, custs = {};
    const hours = Array.from({ length: 24 }, () => ({ orders: 0, cents: 0 }));
    const days = {};
    let fees = 0, withRec = 0, withRecCents = 0;
    live.forEach((o) => {
      fees += o.delivery_fee_cents || 0;
      if (o.receipt && o.receipt.mark) { withRec++; withRecCents += o.total_cents || 0; }
      const h = hours[hourOf(o.created_at)]; h.orders++; h.cents += o.total_cents || 0;
      const d = days[dayOf(o.created_at)] || (days[dayOf(o.created_at)] = { orders: 0, cents: 0 }); d.orders++; d.cents += o.total_cents || 0;
      const ck = o.phone || o.name || "—";
      const c = custs[ck] || (custs[ck] = { name: o.name, phone: o.phone, orders: 0, cents: 0, last: o.created_at });
      c.orders++; c.cents += o.total_cents || 0; if (o.created_at > c.last) c.last = o.created_at;
      (o.items || []).forEach((it) => {
        const p = prods[it.id || it.name] || (prods[it.id || it.name] = { name: it.name, qty: 0, cents: 0, orders: 0 });
        p.qty += it.qty || 0; p.cents += it.total_cents || 0; p.orders++;
        const cid = catOf[it.id] || "_";
        const k = cats[cid] || (cats[cid] = { name: catName[cid] || "Χωρίς κατηγορία", qty: 0, cents: 0 });
        k.qty += it.qty || 0; k.cents += it.total_cents || 0;
      });
    });

    const revenue = live.reduce((s, o) => s + (o.total_cents || 0), 0);
    const sortC = (o) => Object.values(o).sort((a, b) => b.cents - a.cents);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      from: from.toISOString(), to: to.toISOString(),
      totals: {
        orders: orders.length, live: live.length, cancelled: orders.length - live.length,
        revenue, avg: live.length ? Math.round(revenue / live.length) : 0, fees,
        withReceipt: withRec, withReceiptCents: withRecCents,
        items: live.reduce((s, o) => s + (o.items || []).reduce((a, i) => a + (i.qty || 0), 0), 0),
      },
      channels, payments: pays,
      products: sortC(prods), categories: sortC(cats),
      customers: sortC(custs).slice(0, 30),
      hours, days: Object.entries(days).sort().map(([day, v]) => ({ day, ...v })),
      list: orders.slice(0, 300).map((o) => ({ id: o.id, code: o.code, created_at: o.created_at, status: o.status, method: o.method, payment: o.payment, name: o.name, total_cents: o.total_cents, receipt: o.receipt && o.receipt.mark ? `${o.receipt.series || ""}${o.receipt.num || ""}` : null })),
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
