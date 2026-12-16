// Ταμείο ημέρας από το διαχειριστικό (ίδια λογική με το POS: lib/posDay.js)
import { isAuthed } from "../../../lib/auth";
import * as DAY from "../../../lib/posDay";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  const who = { name: "Διαχειριστής" };
  const b = req.body || {};
  try {
    if (req.method === "GET") return res.json(await DAY.dayView());
    if (b.action === "x") return res.json(await DAY.printX(who));
    if (b.action === "z") return res.json(await DAY.closeZ(who, { force: !!b.force, counted: b.counted }));
    if (b.action === "handover") return res.json(await DAY.handover(String(b.waiter || ""), b.counted, who));
    if (b.action === "reprint") return res.json(await DAY.reprintZ(b.n, who));
    if (b.action === "settle") return res.json(await DAY.settleOpen(String(b.cart_id || ""), b.mode, who, b.reason));
    return res.status(400).json({ error: "Άγνωστη ενέργεια." });
  } catch (e) {
    return res.status(400).json({ error: e.message, open: !!e.open });
  }
}
