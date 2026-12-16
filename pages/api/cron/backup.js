import { isAuthed } from "../../../lib/auth";
import { makeBackup, listBackups, signedUrl, verifyLatest } from "../../../lib/backup";

export const config = { maxDuration: 60 };

// Νυχτερινό αντίγραφο ασφαλείας (Vercel Cron) + λίστα/λήψη από το διαχειριστικό.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const admin = isAuthed(req);
  const cronOk = !!process.env.CRON_SECRET ? req.headers.authorization === `Bearer ${process.env.CRON_SECRET}` : String(req.headers["user-agent"] || "").includes("vercel-cron");
  try {
    if (req.query.list === "1") { if (!admin) return res.status(401).end(); return res.json({ files: await listBackups() }); }
    if (req.query.get) { if (!admin) return res.status(401).end(); return res.redirect(302, await signedUrl(String(req.query.get))); }
    if (req.query.verify === "1") { if (!admin) return res.status(401).end(); return res.json(await verifyLatest()); }
    if (!admin && !cronOk) return res.status(401).end();
    const r = await makeBackup();
    // δοκιμή επαναφοράς του αρχείου που μόλις φτιάχτηκε → email αν αποτύχει
    let verify = null, VF = null;
    try { const { loadFeatures } = await import("../../../lib/posFeaturesServer"); VF = await loadFeatures(); } catch {}
    if (!VF || VF.backup_verify) { try { verify = await verifyLatest(); } catch (e) { verify = { ok: false, problems: [e.message] }; } }
    if (verify && !verify.ok && cronOk && (!VF || VF.backup_verify_mail)) { try { const { sendMail, STAFF_EMAILS } = await import("../../../lib/mail"); await sendMail({ to: STAFF_EMAILS, subject: "⚠ Αντίγραφο ασφαλείας: ο έλεγχος επαναφοράς απέτυχε", html: "<ul>" + verify.problems.map((p) => "<li>" + String(p).replace(/</g, "&lt;") + "</li>").join("") + "</ul>" }); } catch {} }
    // + έλεγχος ΔΕΠΑ χωρίς απόδειξη/ακυρωτικό → email
    let issues = [];
    try {
      const { auditNotes } = await import("../../../lib/pos");
      issues = await auditNotes();
      if (issues.length && (cronOk || req.query.mail === "1")) {
        const { sendMail, STAFF_EMAILS } = await import("../../../lib/mail");
        await sendMail({ to: STAFF_EMAILS, subject: `⚠ POS: ${issues.length} εκκρεμότητες ΔΕΠΑ`, html: "<p>Νυχτερινός έλεγχος παραστατικών ταμείου:</p><ul>" + issues.map((x) => "<li>" + String(x).replace(/[<>&]/g, "") + "</li>").join("") + "</ul>" });
      }
    } catch (e) { issues.push("Ο έλεγχος απέτυχε: " + e.message); }
    // τα είδη «Τελείωσε» επανέρχονται κάθε πρωί
    let soldout = null;
    if (cronOk) { try { const { restoreSoldOut } = await import("../../../lib/pos"); soldout = await restoreSoldOut(); } catch (e) { soldout = { error: e.message }; } }
    return res.json({ ok: true, ...r, verify, issues, soldout });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
