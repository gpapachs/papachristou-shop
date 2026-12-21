import { isAuthed } from "../../../lib/auth";
import { forecast, importDays, setConv, setPosFrom } from "../../../lib/forecast";

export const config = { api: { bodyParser: { sizeLimit: "4mb" } } };

export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  try {
    if (req.method === "GET") return res.json(await forecast(String(req.query.date || "")));
    const b = req.body || {};
    if (b.action === "import") return res.json(await importDays(b));
    if (b.action === "conv") return res.json(await setConv(b.conv));
    if (b.action === "posfrom") return res.json(await setPosFrom(b.date));
    return res.status(400).json({ error: "Άγνωστη ενέργεια." });
  } catch (e) {
    return res.status(500).json({ error: e.message || String(e) });
  }
}
