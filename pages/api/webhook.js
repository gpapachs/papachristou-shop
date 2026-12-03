import { getOrder, updateOrder, bumpCustomer } from "../../lib/orders";

// Viva webhook:
// 1) Στο Viva dashboard (Settings → API Access → Webhooks) βάζεις URL https://psitopoleiopapachristou.gr/api/webhook
//    και Event «Transaction Payment Created». Το Viva κάνει GET εδώ και περιμένει { Key: <verification key> }.
// 2) Για κάθε επιτυχημένη πληρωμή στέλνει POST (EventTypeId 1796) → σημειώνουμε την παραγγελία πληρωμένη.
export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({ Key: process.env.VIVA_WEBHOOK_VERIFICATION_KEY || "" });
  }
  if (req.method === "POST") {
    const ev = req.body || {};
    try {
      if (ev.EventTypeId === 1796) {
        const d = ev.EventData || {};
        const o = await getOrder({ viva: d.OrderCode });
        if (o && !o.paid && d.StatusId === "F") {
          const amountCents = Math.round(Number(d.Amount) * 100);
          if (amountCents >= o.total_cents) {
            await updateOrder(o.id, { paid: true, viva_tx_id: d.TransactionId, status: o.status === "awaiting_payment" ? "new" : o.status });
            if (o.status === "awaiting_payment") await bumpCustomer(o.customer_id, o.total_cents);
          }
        }
      }
    } catch (e) {
      console.error("webhook", e);
    }
    return res.status(200).json({ received: true });
  }
  res.status(405).end();
}
