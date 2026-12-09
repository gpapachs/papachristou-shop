import { isOrdersAuthed } from "../../../lib/auth";
import { getMenu, saveMenu } from "../../../lib/store";

// Διαθεσιμότητα προϊόντων για την εφαρμογή «Online παραγγελίες»: αλλάζει ΜΟΝΟ διαθεσιμότητα (όχι τιμές/ονόματα).
const ALLOWED = ["available", "orderOff", "only"];

export default async function handler(req, res) {
  if (!isOrdersAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  if (req.method === "GET") {
    const m = await getMenu();
    return res.status(200).json({
      categories: (m.categories || []).map((c) => ({ id: c.id, name: c.name })),
      products: (m.products || []).map((p) => ({ id: p.id, name: p.name, categoryId: p.categoryId, available: p.available !== false, orderOff: !!p.orderOff, ...(p.only ? { only: p.only } : {}), priceDeliveryCents: p.priceDeliveryCents, priceTableCents: p.priceTableCents })),
    });
  }
  if (req.method === "POST") {
    const ops = Array.isArray((req.body || {}).ops) ? req.body.ops : [];
    if (!ops.length) return res.status(400).json({ error: "Καμία αλλαγή." });
    const m = await getMenu();
    const byId = new Map(ops.map((o) => [String(o.id), o.patch || {}]));
    m.products = (m.products || []).map((p) => {
      const patch = byId.get(String(p.id)) || (byId.has("*") ? byId.get("*") : null);
      if (!patch) return p;
      const q = { ...p };
      for (const k of ALLOWED) if (k in patch) {
        if (k === "only") { if (["table", "pack"].includes(patch.only)) q.only = patch.only; else delete q.only; }
        else q[k] = !!patch[k];
      }
      return q;
    });
    await saveMenu(m);
    return res.status(200).json({ ok: true });
  }
  res.status(405).end();
}
