import { isAuthed } from "../../../lib/auth";
import { getOrderSettings, saveOrderSettings } from "../../../lib/orders";
import { vivaConfigured } from "../../../lib/viva";
import { deliverymanConfigured } from "../../../lib/deliveryman";

export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  try {
    if (req.method === "GET") return res.status(200).json({ cfg: await getOrderSettings(), viva: vivaConfigured(), vivaDemo: process.env.VIVA_DEMO === "true", deliveryman: deliverymanConfigured() });
    if (req.method === "POST") { await saveOrderSettings(req.body || {}); return res.status(200).json({ ok: true }); }
    res.status(405).end();
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
