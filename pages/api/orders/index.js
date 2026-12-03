import { getMenu, getResSettings, getClosures } from "../../../lib/store";
import { athensNow } from "../../../lib/booking";
import {
  getOrderSettings, orderWindow, priceOrder, normPhone, validPhone, newCode, upsertCustomer,
  insertOrder, updateOrder, bumpCustomer, custFromReq, getCustomer, publicOrder,
} from "../../../lib/orders";
import { createVivaPayment, vivaConfigured } from "../../../lib/viva";
import { geocode } from "../../../lib/deliveryman";

// GET  → ρυθμίσεις για τη σελίδα παραγγελίας (ανοιχτά; περιοχές; ώρες; συνδεδεμένος πελάτης)
// POST → νέα παραγγελία (μετρητά: καταχωρείται αμέσως · κάρτα: πάει στο Viva)
export default async function handler(req, res) {
  try {
    const cfg = await getOrderSettings();
    const now = athensNow();
    const [resSettings, closures] = await Promise.all([getResSettings(), getClosures(now.date)]);
    const win = orderWindow(cfg, resSettings, closures, now);
    const cardOk = cfg.card && vivaConfigured();

    if (req.method === "GET") {
      const custId = custFromReq(req);
      let me = null;
      if (custId) {
        const c = await getCustomer(custId);
        if (c) me = { name: c.name, phone: c.phone, email: c.email, addresses: c.addresses || [] };
      }
      return res.status(200).json({
        enabled: cfg.enabled, open: win.open, reason: win.reason, opensAt: win.opensAt || null, slots: win.slots,
        pickup: cfg.pickup, delivery: cfg.delivery, card: cardOk, cash: cfg.cash,
        zones: cfg.zones, pickup_min_cents: cfg.pickup_min_cents, prep_min: cfg.prep_min, delivery_time_min: cfg.delivery_time_min,
        note: cfg.note, note_en: cfg.note_en, me,
      });
    }

    if (req.method !== "POST") return res.status(405).end();
    const b = req.body || {};
    if (b.website) return res.status(400).json({ error: "Σφάλμα." }); // παγίδα για bots

    const scheduled = b.wanted_at && win.slots.includes(b.wanted_at) ? b.wanted_at : null;
    if (!win.open && !scheduled) {
      return res.status(400).json({ error: win.reason === "paused" ? "Οι online παραγγελίες είναι σε προσωρινή παύση. Δοκίμασε σε λίγο ή πάρε τηλέφωνο." : "Αυτή τη στιγμή δεν δεχόμαστε online παραγγελίες." });
    }
    const method = b.method === "delivery" ? "delivery" : "pickup";
    if (method === "delivery" && !cfg.delivery) return res.status(400).json({ error: "Δεν κάνουμε διανομή αυτή τη στιγμή." });
    if (method === "pickup" && !cfg.pickup) return res.status(400).json({ error: "Δεν γίνεται παραλαβή αυτή τη στιγμή." });
    const payment = b.payment === "card" ? "card" : "cash";
    if (payment === "card" && !cardOk) return res.status(400).json({ error: "Η πληρωμή με κάρτα δεν είναι διαθέσιμη." });
    if (payment === "cash" && !cfg.cash) return res.status(400).json({ error: "Δεχόμαστε μόνο κάρτα." });

    const name = String(b.name || "").trim().slice(0, 80);
    const phone = normPhone(b.phone);
    const email = String(b.email || "").trim().slice(0, 120);
    if (name.length < 2) return res.status(400).json({ error: "Συμπλήρωσε το όνομά σου." });
    if (!validPhone(phone)) return res.status(400).json({ error: "Το τηλέφωνο δεν φαίνεται σωστό (π.χ. 69xxxxxxxx)." });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Το email δεν φαίνεται σωστό." });

    let address = null;
    if (method === "delivery") {
      const a = b.address || {};
      address = {
        street: String(a.street || "").trim().slice(0, 100), number: String(a.number || "").trim().slice(0, 10),
        area: String(a.area || "").trim().slice(0, 60), floor: String(a.floor || "").trim().slice(0, 20),
        bell: String(a.bell || "").trim().slice(0, 40),
      };
      if (!address.street || !address.number) return res.status(400).json({ error: "Συμπλήρωσε οδό και αριθμό." });
      const pos = await geocode(address); // για τον διανομέα (DeliveryMan) και το κουμπί χάρτη
      if (pos) Object.assign(address, pos);
    }

    const menu = await getMenu();
    const priced = priceOrder(menu, b.items, cfg, method, address && address.area);
    const customerId = await upsertCustomer({ customerId: custFromReq(req), phone, name, email, address });
    const code = await newCode();

    let order = await insertOrder({
      code, status: payment === "card" ? "awaiting_payment" : "new", method, payment, paid: false,
      customer_id: customerId, name, phone, email: email || null, address,
      notes: String(b.notes || "").trim().slice(0, 300) || null, wanted_at: scheduled,
      items: priced.lines, subtotal_cents: priced.subtotal, delivery_fee_cents: priced.fee, total_cents: priced.total,
    });

    if (payment === "cash") {
      await bumpCustomer(customerId, priced.total);
      return res.status(200).json({ ok: true, order: publicOrder(order) });
    }

    try {
      const pay = await createVivaPayment({
        amountCents: priced.total, code,
        description: priced.lines.map((l) => `${l.qty}x ${l.name}`).join(", "),
        customer: { email, fullName: name, phone, lang: b.lang },
      });
      order = await updateOrder(order.id, { viva_order_code: pay.orderCode });
      return res.status(200).json({ ok: true, order: publicOrder(order), pay_url: pay.url });
    } catch (e) {
      console.error(e);
      await updateOrder(order.id, { status: "cancelled", cancel_reason: "Αποτυχία σύνδεσης με Viva" });
      return res.status(502).json({ error: "Δεν ήταν δυνατή η σύνδεση με την τράπεζα. Δοκίμασε ξανά ή διάλεξε μετρητά." });
    }
  } catch (e) {
    console.error(e);
    return res.status(400).json({ error: e.message || "Σφάλμα." });
  }
}
