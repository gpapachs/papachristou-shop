import { isAuthed } from "../../../lib/auth";
import { sendMail, mailLayout, STAFF_EMAILS, mailLog } from "../../../lib/mail";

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
  if (req.method !== "POST" && req.query.send !== "1") {
    let recent = [];
    try {
      const { createClient } = await import("@supabase/supabase-js");
      const s = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
      const { data } = await s.from("reservations").select("id,res_date,res_time,name,email,status,created_by,created_at").order("created_at", { ascending: false }).limit(6);
      recent = (data || []).map((r) => ({ id: r.id, when: `${r.res_date} ${String(r.res_time).slice(0, 5)}`, name: r.name, email: r.email ? "ναι" : "όχι", status: r.status, by: r.created_by, created: r.created_at }));
    } catch (e) { recent = [{ error: e.message }]; }
    let log = [];
    try { log = (await mailLog()).slice(0, 12); } catch (e) { log = [{ error: e.message }]; }
    return res.status(200).json({ ...info, recentReservations: recent, mailLog: log });
  }
  const r = await sendMail({
    to: STAFF_EMAILS,
    subject: "Δοκιμή email από το site",
    html: mailLayout({ title: "Δοκιμή email", intro: "Αν το βλέπεις, τα email του site δουλεύουν." }),
    text: "Δοκιμή email από το site.",
  });
  return res.status(200).json({ ...info, result: r });
}
