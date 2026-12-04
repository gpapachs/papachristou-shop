// Αποστολή email.
// Τρόπος 1 (απλός): Gmail με «κωδικό εφαρμογής» → Vercel: GMAIL_USER, GMAIL_APP_PASSWORD
// Τρόπος 2: Resend (από διεύθυνση του domain) → Vercel: RESEND_API_KEY, MAIL_FROM (π.χ. "Ψητοπωλείο Παπαχρήστου <kratiseis@psitopoleiopapachristou.gr>")
// Αν δεν έχει ρυθμιστεί τίποτα, τα email απλώς δεν στέλνονται (η κράτηση γίνεται κανονικά).

export const STAFF_EMAILS = (process.env.NOTIFY_EMAILS || "gpapachs@gmail.com,psitopoleiopapachristou@gmail.com")
  .split(",").map((s) => s.trim()).filter(Boolean);

export function mailConfigured() {
  return !!(process.env.RESEND_API_KEY || (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD));
}

// Ημερολόγιο αποστολών (τελευταίες 40) στο menu.id = "mail_log" — για έλεγχο από το διαχειριστικό
async function logMail(entry) {
  try {
    const { createClient } = await import("@supabase/supabase-js");
    const s = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { data } = await s.from("menu").select("data").eq("id", "mail_log").maybeSingle();
    const list = ((data && data.data && data.data.list) || []).slice(-39);
    list.push({ at: new Date().toISOString(), ...entry });
    await s.from("menu").upsert({ id: "mail_log", data: { list }, updated_at: new Date().toISOString() });
  } catch (e) { console.error("mail log", e.message); }
}
export async function mailLog() {
  const { createClient } = await import("@supabase/supabase-js");
  const s = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data } = await s.from("menu").select("data").eq("id", "mail_log").maybeSingle();
  return ((data && data.data && data.data.list) || []).slice().reverse();
}
const mask = (e) => String(e).replace(/^(.{3}).*(@.*)$/, "$1…$2");

export async function sendMail(args) {
  const r = await sendMailRaw(args);
  const list = (Array.isArray(args.to) ? args.to : [args.to]).filter(Boolean);
  await logMail({ to: list.map(mask), subject: String(args.subject || "").slice(0, 90), result: r.ok ? "ok" : r.skipped ? "skipped" : "error: " + String(r.error || "").slice(0, 160) });
  return r;
}

async function sendMailRaw({ to, subject, html, text, replyTo }) {
  const list = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!list.length || !mailConfigured()) return { skipped: true };
  const fromName = "Ψητοπωλείο Παπαχρήστου";
  try {
    if (process.env.RESEND_API_KEY) {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.MAIL_FROM || `${fromName} <onboarding@resend.dev>`, to: list, subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
      });
      if (!r.ok) throw new Error("Resend " + r.status + " " + (await r.text()).slice(0, 200));
      return { ok: true };
    }
    const nodemailer = (await import("nodemailer")).default;
    const tr = nodemailer.createTransport({ service: "gmail", auth: { user: process.env.GMAIL_USER.trim(), pass: process.env.GMAIL_APP_PASSWORD.replace(/\s+/g, "") } });
    await tr.sendMail({ from: `"${fromName}" <${process.env.GMAIL_USER.trim()}>`, to: list.join(", "), subject, html, text, ...(replyTo ? { replyTo } : {}) });
    return { ok: true };
  } catch (e) {
    console.error("mail", e.message);
    return { error: e.message };
  }
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Απλό, καθαρό πρότυπο email
export function mailLayout({ title, intro, rows = [], button, footer }) {
  const tr = rows.map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#6b7280;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;font-weight:600;color:#111827">${esc(v)}</td></tr>`).join("");
  return `<!doctype html><html><body style="margin:0;background:#f5f6f8;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
<div style="background:#22372A;color:#F3E9E2;border-radius:14px 14px 0 0;padding:18px 22px;font-size:18px;font-weight:700">Ψητοπωλείο Παπαχρήστου</div>
<div style="background:#fff;border:1px solid #e8eaee;border-top:none;border-radius:0 0 14px 14px;padding:22px">
<h1 style="margin:0 0 10px;font-size:20px;color:#111827">${esc(title)}</h1>
${intro ? `<p style="margin:0 0 14px;color:#374151;font-size:15px;line-height:1.5">${esc(intro)}</p>` : ""}
${tr ? `<table style="border-collapse:collapse;font-size:15px;margin:0 0 16px">${tr}</table>` : ""}
${button ? `<p style="margin:18px 0"><a href="${esc(button.href)}" style="display:inline-block;background:#B67A76;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">${esc(button.label)}</a></p>` : ""}
${footer ? `<p style="margin:16px 0 0;color:#6b7280;font-size:13px;line-height:1.5">${esc(footer)}</p>` : ""}
</div>
<p style="text-align:center;color:#9ca3af;font-size:12px;margin:14px 0 0">Χατζηπέτρου &amp; 25ης Μαρτίου, Τρίκαλα · 2431 600753 · psitopoleiopapachristou.gr</p>
</div></body></html>`;
}
