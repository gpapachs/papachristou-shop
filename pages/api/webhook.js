import { getOrder, updateOrder, bumpCustomer } from "../../lib/orders";

// Viva webhook:
// 1) Στο Viva dashboard (Settings → API Access → Webhooks) βάζεις URL https://psitopoleiopapachristou.gr/api/webhook
//    και Event «Transaction Payment Created». Το Viva κάνει GET εδώ και περιμένει { Key: <verification key> }.
// 2) Για κάθε επιτυχημένη πληρωμή στέλνει POST (EventTypeId 1796) → σημειώνουμε την παραγγελία πληρωμένη.
// Το κλειδί επαλήθευσης: είτε από VIVA_WEBHOOK_VERIFICATION_KEY, είτε το ζητάμε αυτόματα
// από το Viva με Merchant ID + API Key (VIVA_MERCHANT_ID, VIVA_API_KEY).
let cachedKey = "";
async function verificationKey() {
  if (process.env.VIVA_WEBHOOK_VERIFICATION_KEY) return process.env.VIVA_WEBHOOK_VERIFICATION_KEY;
  if (cachedKey) return cachedKey;
  const id = process.env.VIVA_MERCHANT_ID, key = process.env.VIVA_API_KEY;
  if (!id || !key) return "";
  const base = process.env.VIVA_DEMO === "true" ? "https://demo.vivapayments.com" : "https://www.vivapayments.com";
  try {
    const r = await fetch(`${base}/api/messages/config/token`, {
      headers: { Authorization: "Basic " + Buffer.from(`${id}:${key}`).toString("base64") },
    });
    const j = await r.json();
    cachedKey = j.Key || "";
  } catch (e) {
    console.error("viva verification key", e);
  }
  return cachedKey;
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({ Key: await verificationKey() });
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
