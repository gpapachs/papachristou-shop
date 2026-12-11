import { isAuthed } from "../../../lib/auth";
import { listOrders } from "../../../lib/orders";
import { listDemo } from "../../../lib/demoReceipts";

// Λίστα αποδείξεων των online παραγγελιών για διάστημα [from, to).
// Επιστρέφει όλες τις μη ακυρωμένες παραγγελίες της περιόδου με την κατάσταση της απόδειξής τους.
export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  try {
    const to = req.query.to ? new Date(req.query.to) : new Date();
    const from = req.query.from ? new Date(req.query.from) : new Date(to.getTime() - 30 * 864e5);
    if (isNaN(from) || isNaN(to) || from >= to) return res.status(400).json({ error: "Μη έγκυρο διάστημα." });
    const all = await listOrders({ sinceIso: from.toISOString(), limit: 5000 });
    const rows = all
      .filter((o) => new Date(o.created_at) < to && o.status !== "awaiting_payment" && (o.status !== "cancelled" || (o.receipt && o.receipt.mark)))
      .map((o) => {
        const r = o.receipt || null;
        const state = r && r.mark ? "issued" : r && r.pending ? "pending" : r && r.error ? "error" : "none";
        return {
          id: o.id, code: o.code, created_at: o.created_at, status: o.status, method: o.method, payment: o.payment, paid: o.paid,
          name: o.name, phone: o.phone, total_cents: o.total_cents, state, viva_tx: (r && r.pay && r.pay.tx) || o.viva_tx_id || "",
          receipt: r ? {
            provider: r.provider || "wrapp", series: r.series || "", num: r.num ?? "", mark: r.mark || "", uid: r.uid || "",
            url: r.url || r.qr_url || "", issued_at: r.issued_at || "", staging: !!r.staging, error: r.error || "", total: r.total,
          } : null,
          credit: o.refund && o.refund.credit ? (() => { const c = o.refund.credit; return {
            provider: c.provider || (r && r.provider) || "wrapp", series: c.series || "", num: c.num ?? "", mark: c.mark || "", uid: c.uid || "",
            url: c.url || c.qr_url || "", issued_at: c.issued_at || "", error: c.error || "", total_cents: c.mark ? -Math.abs(Math.round((c.total ?? (o.total_cents / 100)) * 100)) : 0,
          }; })() : null,
        };
      });
    res.setHeader("Cache-Control", "no-store");
    const demo = (await listDemo().catch(() => [])).map((d) => ({ id: d.id, created_at: d.created_at, code: d.order.code, payment: d.order.payment, method: d.order.method, total_cents: d.order.total_cents, series: d.receipt.series, num: d.receipt.num, mark: d.receipt.mark, url: d.receipt.url }));
    return res.status(200).json({ from: from.toISOString(), to: to.toISOString(), rows, demo });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
