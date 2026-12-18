import { isAuthed } from "../../../lib/auth";
import { posStats } from "../../../lib/posStats";

// Στατιστικά POS για διάστημα [from, to) — μόνο διαχειριστές
export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  try {
    const to = req.query.to ? new Date(req.query.to) : new Date();
    const from = req.query.from ? new Date(req.query.from) : new Date(to.getTime() - 864e5);
    if (isNaN(from) || isNaN(to) || from >= to) return res.status(400).json({ error: "Μη έγκυρο διάστημα." });
    res.setHeader("Cache-Control", "no-store");
    return res.json({ from: from.toISOString(), to: to.toISOString(), ...(await posStats(from.toISOString(), to.toISOString())) });
  } catch (e) { return res.status(500).json({ error: e.message }); }
}
