import { isAuthed } from "../../../lib/auth";
import { listCustomers, getCustomer, listOrders, updateCustomer } from "../../../lib/orders";
import { eraseCustomer } from "../../../lib/retention";

export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  try {
    if (req.method === "GET") {
      if (req.query.id) {
        const c = await getCustomer(req.query.id);
        if (!c) return res.status(404).json({ error: "Δεν βρέθηκε." });
        const { pw_hash, ...rest } = c;
        const orders = await listOrders({ customerId: c.id, limit: 100 });
        return res.status(200).json({ customer: { ...rest, has_account: !!pw_hash }, orders });
      }
      return res.status(200).json({ customers: await listCustomers({ q: req.query.q || "" }) });
    }
    if (req.method === "POST") {
      const b = req.body || {};
      if (b.action === "erase") { await eraseCustomer(b.id); return res.status(200).json({ ok: true }); }
      await updateCustomer(b.id, { notes: String(b.notes || "").slice(0, 500) || null });
      return res.status(200).json({ ok: true });
    }
    res.status(405).end();
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
