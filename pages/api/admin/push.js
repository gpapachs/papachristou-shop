import { isAuthed } from "../../../lib/auth";
import { vapidKeys, listSubs, saveSub, removeSub, pushStaff } from "../../../lib/webpush";

// Ειδοποιήσεις push του διαχειριστικού.
// GET  → δημόσιο κλειδί VAPID + συσκευές
// POST {action:"subscribe", sub, prefs, label} | {action:"unsubscribe", endpoint} | {action:"test", endpoint}
export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") {
      const keys = await vapidKeys();
      const subs = await listSubs();
      return res.status(200).json({
        publicKey: keys.pub,
        devices: subs.map((s) => ({ id: s.endpoint.slice(-16), endpoint: s.endpoint, label: s.label, orders: s.orders, res: s.res, at: s.at })),
      });
    }
    if (req.method === "POST") {
      const b = req.body || {};
      if (b.action === "subscribe") { await saveSub(b.sub, b.prefs || {}, b.label); return res.status(200).json({ ok: true }); }
      if (b.action === "unsubscribe") { await removeSub(String(b.endpoint || "")); return res.status(200).json({ ok: true }); }
      if (b.action === "test") {
        const r = await pushStaff("test", { title: "✅ Δοκιμή ειδοποίησης", body: "Οι ειδοποιήσεις δουλεύουν σε αυτή τη συσκευή.", url: "/admin#apps" }, b.endpoint ? String(b.endpoint) : undefined);
        return res.status(200).json(r);
      }
      return res.status(400).json({ error: "Άγνωστη ενέργεια." });
    }
    res.status(405).end();
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
