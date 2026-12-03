import { getSiteContent, saveSiteContent } from "../../../lib/store";
import { mergeSite } from "../../../lib/site";
import { isAuthed } from "../../../lib/auth";

export const config = { api: { bodyParser: { sizeLimit: "8mb" } } };

export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });

  if (req.method === "GET") {
    return res.status(200).json(mergeSite(await getSiteContent()));
  }
  if (req.method === "POST") {
    const c = req.body;
    if (!c || typeof c !== "object" || !Array.isArray(c.hours) || !Array.isArray(c.gallery) || !Array.isArray(c.reviews)) {
      return res.status(400).json({ error: "Μη έγκυρα δεδομένα." });
    }
    try {
      await saveSiteContent(c);
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
    return res.status(200).json({ ok: true });
  }
  res.status(405).end();
}
