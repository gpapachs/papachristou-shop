import { isAuthed } from "../../../lib/auth";
import { sendMail, STAFF_EMAILS } from "../../../lib/mail";
import { athensNow, addDays } from "../../../lib/booking";

// Βραδινή σύνοψη κρατήσεων της επόμενης μέρας προς το κατάστημα.
// Τρέχει από το Vercel Cron (vercel.json) κάθε βράδυ· στέλνεται το πολύ μία φορά τη μέρα.
// Δοκιμή από το διαχειριστικό: /api/cron/res-summary?test=1 (στέλνει ξανά χωρίς να μετράει).
const DOW = ["Κυριακή", "Δευτέρα", "Τρίτη", "Τετάρτη", "Πέμπτη", "Παρασκευή", "Σάββατο"];
const ST = { pending: "⏳ Αίτημα", confirmed: "✔", seated: "Κάθισε", done: "Έφυγε", noshow: "Δεν ήρθε", cancelled: "Ακυρ." };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export default async function handler(req, res) {
  const test = req.query.test === "1";
  if (test && !isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  const cronOk = !process.env.CRON_SECRET || req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`;
  if (!test && !cronOk) return res.status(401).end();
  try {
    const { createClient } = await import("@supabase/supabase-js");
    const s = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const today = athensNow().date;
    const day = addDays(today, 1);

    if (!test) {
      if (athensNow().min < 19 * 60) return res.status(200).json({ ok: true, skipped: "too early" });
      const { data: g } = await s.from("menu").select("data").eq("id", "res_summary").maybeSingle();
      if (g && g.data && g.data.last === today) return res.status(200).json({ ok: true, skipped: "already sent" });
    }

    const [{ data: list }, { data: tables }, { data: pend }] = await Promise.all([
      s.from("reservations").select("id,res_time,party_size,name,phone,notes,status,created_by,table_ids,area_pref").eq("res_date", day).in("status", ["pending", "confirmed"]).order("res_time"),
      s.from("res_tables").select("id,name"),
      s.from("reservations").select("id", { count: "exact", head: false }).eq("status", "pending").gte("res_date", today),
    ]);
    const tname = (ids) => (ids || []).map((i) => ((tables || []).find((t) => Number(t.id) === Number(i)) || { name: "#" + i }).name).join(" + ");
    const rows = list || [];
    const people = rows.reduce((a, r) => a + Number(r.party_size || 0), 0);
    const [y, m, d] = day.split("-");
    const label = `${DOW[new Date(day + "T12:00:00Z").getUTCDay()]} ${d}/${m}/${y}`;

    const tr = rows.map((r) => `<tr>
<td style="padding:7px 8px;border-bottom:1px solid #eee;font-weight:700;white-space:nowrap">${esc(String(r.res_time).slice(0, 5))}</td>
<td style="padding:7px 8px;border-bottom:1px solid #eee;text-align:center">${esc(r.party_size)}</td>
<td style="padding:7px 8px;border-bottom:1px solid #eee">${esc(r.name)}${r.phone ? `<br><span style="color:#6b7280;font-size:12px">${esc(r.phone)}</span>` : ""}${r.notes ? `<br><span style="color:#92400e;font-size:12px">📝 ${esc(r.notes)}</span>` : ""}</td>
<td style="padding:7px 8px;border-bottom:1px solid #eee;font-size:12.5px">${esc(tname(r.table_ids) || "—")}</td>
<td style="padding:7px 8px;border-bottom:1px solid #eee;font-size:12.5px;white-space:nowrap">${esc(ST[r.status] || r.status)}${r.created_by === "online" ? " · web" : ""}</td></tr>`).join("");

    const pendingN = (pend || []).length;
    const html = `<!doctype html><html><body style="margin:0;background:#f5f6f8;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:640px;margin:0 auto;padding:20px 12px">
<div style="background:#22372A;color:#F3E9E2;border-radius:14px 14px 0 0;padding:16px 20px;font-size:17px;font-weight:700">Κρατήσεις αύριο · ${esc(label)}</div>
<div style="background:#fff;border:1px solid #e8eaee;border-top:none;border-radius:0 0 14px 14px;padding:18px">
<p style="margin:0 0 12px;font-size:15px"><b>${rows.length}</b> κρατήσεις · <b>${people}</b> άτομα${pendingN ? ` · <span style="color:#b45309"><b>${pendingN}</b> αιτήματα περιμένουν έγκριση</span>` : ""}</p>
${rows.length ? `<table style="border-collapse:collapse;width:100%;font-size:14px"><tr style="text-align:left;color:#6b7280;font-size:12px"><th style="padding:4px 8px">Ώρα</th><th style="padding:4px 8px">Άτ.</th><th style="padding:4px 8px">Όνομα</th><th style="padding:4px 8px">Τραπέζι</th><th style="padding:4px 8px"></th></tr>${tr}</table>` : `<p style="color:#6b7280">Καμία κράτηση για αύριο ακόμα.</p>`}
<p style="margin:18px 0 0"><a href="https://kratiseis.psitopoleiopapachristou.gr/?date=${day}" style="display:inline-block;background:#B67A76;color:#fff;text-decoration:none;font-weight:700;padding:11px 18px;border-radius:10px">Άνοιγμα εφαρμογής Κρατήσεων</a></p>
</div></div></body></html>`;

    const out = await sendMail({ to: STAFF_EMAILS, subject: `Κρατήσεις αύριο ${label}: ${rows.length} κρατήσεις · ${people} άτομα`, html });
    if (!test && out.ok) await s.from("menu").upsert({ id: "res_summary", data: { last: today }, updated_at: new Date().toISOString() });
    return res.status(200).json({ ok: !!out.ok, count: rows.length, people, result: out });
  } catch (e) {
    console.error("res-summary", e.message);
    return res.status(500).json({ error: e.message });
  }
}
