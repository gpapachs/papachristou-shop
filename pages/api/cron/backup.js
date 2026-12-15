import { isAuthed } from "../../../lib/auth";
import { makeBackup, listBackups, signedUrl } from "../../../lib/backup";

export const config = { maxDuration: 60 };

// Νυχτερινό αντίγραφο ασφαλείας (Vercel Cron) + λίστα/λήψη από το διαχειριστικό.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const admin = isAuthed(req);
  const cronOk = !!process.env.CRON_SECRET ? req.headers.authorization === `Bearer ${process.env.CRON_SECRET}` : String(req.headers["user-agent"] || "").includes("vercel-cron");
  try {
    if (req.query.list === "1") { if (!admin) return res.status(401).end(); return res.json({ files: await listBackups() }); }
    if (req.query.get) { if (!admin) return res.status(401).end(); return res.redirect(302, await signedUrl(String(req.query.get))); }
    if (!admin && !cronOk) return res.status(401).end();
    const r = await makeBackup();
    return res.json({ ok: true, ...r });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
