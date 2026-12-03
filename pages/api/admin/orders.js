import { isAuthed } from "../../../lib/auth";
import { listOrders, getOrder, updateOrder, getOrderSettings, saveOrderSettings } from "../../../lib/orders";

// Οθόνη παραγγελιών του καταστήματος
export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  try {
    if (req.method === "GET") {
      const days = Math.min(90, Math.max(1, parseInt(req.query.days || "1", 10) || 1));
      const since = new Date(Date.now() - days * 864e5 - 6 * 36e5).toISOString();
      const all = await listOrders({ sinceIso: since, limit: 500 });
      const cfg = await getOrderSettings();
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({
        orders: all.filter((o) => o.status !== "awaiting_payment"),
        awaiting: all.filter((o) => o.status === "awaiting_payment").length,
        cfg: { enabled: cfg.enabled, paused_until: cfg.paused_until, auto_print: cfg.auto_print, prep_min: cfg.prep_min, delivery_time_min: cfg.delivery_time_min },
        now: new Date().toISOString(),
      });
    }
    if (req.method === "POST") {
      const b = req.body || {};
      if (b.action === "pause" || b.action === "enable") {
        const cfg = await getOrderSettings();
        if (b.action === "pause") cfg.paused_until = b.minutes ? new Date(Date.now() + Number(b.minutes) * 60000).toISOString() : null;
        if (b.action === "enable") { cfg.enabled = !!b.on; cfg.paused_until = null; }
        await saveOrderSettings(cfg);
        return res.status(200).json({ ok: true });
      }
      const o = await getOrder({ id: b.id });
      if (!o) return res.status(404).json({ error: "Δεν βρέθηκε." });
      const patch = {};
      if (b.action === "status") {
        const allowed = ["new", "accepted", "ready", "out", "done", "cancelled"];
        if (!allowed.includes(b.status)) return res.status(400).json({ error: "Λάθος κατάσταση." });
        patch.status = b.status;
        if (b.status === "accepted" && !o.accepted_at) patch.accepted_at = new Date().toISOString();
        if (b.status === "done") patch.done_at = new Date().toISOString();
        if (b.status === "cancelled") patch.cancel_reason = String(b.reason || "").slice(0, 200) || null;
        if (b.eta_min) patch.eta_min = Math.max(5, Math.min(240, parseInt(b.eta_min, 10)));
        if (b.status === "done" && o.payment === "cash") patch.paid = true;
      } else if (b.action === "printed") {
        patch.printed_at = new Date().toISOString();
      } else if (b.action === "eta") {
        patch.eta_min = Math.max(5, Math.min(240, parseInt(b.eta_min, 10) || 0));
      } else {
        return res.status(400).json({ error: "Άγνωστη ενέργεια." });
      }
      const out = await updateOrder(o.id, patch);
      return res.status(200).json({ ok: true, order: out });
    }
    res.status(405).end();
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: e.message });
  }
}
