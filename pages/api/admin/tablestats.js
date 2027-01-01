import { isAuthed } from "../../../lib/auth";
import { db } from "../../../lib/orders";

// Στατιστικά τραπεζιών (πληρότητα, διάρκεια, αλλαγές) — υπολογισμένα από backup FastOrder / POS
export const config = { api: { bodyParser: { sizeLimit: "4mb" } } };
const KEY = "tbl_stats";

export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  try {
    const s = await db();
    if (req.method === "GET") {
      const { data } = await s.from("menu").select("data").eq("id", KEY).maybeSingle();
      return res.json({ stats: (data && data.data) || null });
    }
    const b = req.body || {};
    if (b.action === "save" && b.stats && b.stats.heat) {
      const { error } = await s.from("menu").upsert({ id: KEY, data: b.stats, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
      return res.json({ ok: true });
    }
    return res.status(400).json({ error: "Άγνωστη ενέργεια." });
  } catch (e) {
    return res.status(500).json({ error: e.message || String(e) });
  }
}
