import { isAuthed } from "../../../lib/auth";
import { sendMail, mailLayout, STAFF_EMAILS } from "../../../lib/mail";

// Έλεγχος ρύθμισης email: ποιες μεταβλητές υπάρχουν (χωρίς να δείχνει τιμές) και, με POST, δοκιμαστική αποστολή.
export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  const pw = process.env.GMAIL_APP_PASSWORD || "";
  const info = {
    GMAIL_USER: process.env.GMAIL_USER ? process.env.GMAIL_USER.replace(/^(.{3}).*(@.*)$/, "$1…$2") : null,
    GMAIL_APP_PASSWORD: pw ? { length: pw.length, hasSpaces: /\s/.test(pw) } : null,
    RESEND_API_KEY: !!process.env.RESEND_API_KEY,
    staff: STAFF_EMAILS,
    env: process.env.VERCEL_ENV || null,
  };
  if (req.method !== "POST" && req.query.send !== "1") return res.status(200).json(info);
  const r = await sendMail({
    to: STAFF_EMAILS,
    subject: "Δοκιμή email από το site",
    html: mailLayout({ title: "Δοκιμή email", intro: "Αν το βλέπεις, τα email του site δουλεύουν." }),
    text: "Δοκιμή email από το site.",
  });
  return res.status(200).json({ ...info, result: r });
}
