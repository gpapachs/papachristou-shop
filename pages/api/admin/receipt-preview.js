import { isAuthed } from "../../../lib/auth";
import { getOrder, getOrderSettings } from "../../../lib/orders";
import { getMenu } from "../../../lib/store";
import { buildVivaReceipt, nextNumber, toJson } from "../../../lib/vivafiscal";

// Προεπισκόπηση του αιτήματος απόδειξης προς Viva Fiscal — ΔΕΝ στέλνει τίποτα, ΔΕΝ κρατάει αριθμό.
export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  try {
    const o = await getOrder({ id: req.query.id });
    if (!o) return res.status(404).json({ error: "Δεν βρέθηκε η παραγγελία." });
    const cfg = await getOrderSettings();
    const m = await getMenu();
    const cats = {}; (m.products || []).forEach((p) => (cats[p.id] = p.categoryId));
    const aa = await nextNumber(cfg.viva_series, cfg.viva_start || 1);
    const { body } = buildVivaReceipt(o, cfg, cats, aa);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(200).send(toJson({ note: "Προεπισκόπηση — δεν στάλθηκε τίποτα", next_number: aa, request: body }));
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
