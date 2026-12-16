// Παρακολούθηση λειτουργίας POS: πράκτορας εκτυπώσεων (PapaPrint), κολλημένες εκτυπώσεις, ΔΕΠΑ που δεν εκδόθηκαν,
// πληρωμές τερματικού σε εκκρεμότητα, πολύωρα ανοιχτά τραπέζια, παλιό αντίγραφο ασφαλείας.
// Τρέχει μέσα στο sweep (κάθε ~1′ όσο υπάρχει ταμείο/κινητό ή PapaPrint σε λειτουργία) και στέλνει email (1 ανά πρόβλημα / 30′).
import { db } from "./orders";

const S = () => db();
let _at = 0, _last = { at: null, issues: [] };
const athHour = () => Number(new Date().toLocaleString("en-GB", { timeZone: "Europe/Athens", hour: "2-digit", hour12: false }));
const openHours = () => { const h = athHour(); return h >= 11 || h < 2; };
const ago = (t) => Math.round((Date.now() - new Date(t).getTime()) / 60000);

export async function checkHealth({ force = false, mail = true } = {}) {
  if (!force && Date.now() - _at < 60000) return _last;
  _at = Date.now();
  const s = await S();
  const issues = [];
  const add = (key, level, text) => issues.push({ key, level, text });
  const [ag, stuck, errs, carts, bk] = await Promise.all([
    s.from("menu").select("data").eq("id", "pos_agent").maybeSingle(),
    s.from("pos_print_jobs").select("id,created_at").eq("status", "queued").lt("created_at", new Date(Date.now() - 120000).toISOString()).gte("created_at", new Date(Date.now() - 3 * 3600e3).toISOString()).limit(50),
    s.from("pos_print_jobs").select("id,error").eq("status", "error").gte("created_at", new Date(Date.now() - 15 * 60000).toISOString()).limit(50),
    s.from("pos_carts").select("id,kind,label,items,pending,opened_at,ticket_id"),
    s.from("menu").select("data").eq("id", "backup_last").maybeSingle(),
  ]);
  const seen = ag.data && ag.data.data && ag.data.data.seen;
  if (openHours() && (!seen || ago(seen) >= 3)) add("agent", "high", `Ο πράκτορας εκτυπώσεων (PapaPrint) δεν επικοινωνεί${seen ? " εδώ και " + ago(seen) + "′" : ""} — δεν βγαίνουν δελτία/αποδείξεις. Έλεγξε τον υπολογιστή του ταμείου.`);
  if ((stuck.data || []).length) add("stuck", "high", `${stuck.data.length} εκτυπώσεις περιμένουν πάνω από 2′.`);
  if ((errs.data || []).length >= 3) add("perr", "mid", `${errs.data.length} αποτυχημένες εκτυπώσεις στα τελευταία 15′ (${(errs.data[0].error || "").slice(0, 80)}).`);
  for (const c of carts.data || []) {
    const items = (c.items || []).filter((l) => l.qty > 0);
    const nf = items.filter((l) => l.status === "sent" && l.nf && l.sent_at && ago(l.sent_at) >= 3);
    if (nf.length) add("nf:" + c.id, "high", `${c.label || "Τραπέζι"}: ΔΕΠΑ δεν έχει εκδοθεί για ${nf.length} σταλμένα είδη (${ago(nf[0].sent_at)}′).`);
    if (c.pending && c.pending.at && ago(c.pending.at) >= 5) add("pay:" + c.id, "high", `${c.label || "Παραγγελία"}: πληρωμή στο τερματικό σε εκκρεμότητα ${ago(c.pending.at)}′.`);
    if (c.kind === "table" && items.some((l) => l.status === "sent") && ago(c.opened_at) >= 300) add("long:" + c.id, "low", `${c.label}: ανοιχτό ${Math.floor(ago(c.opened_at) / 60)} ώρες — ξεχασμένο / απλήρωτο ΔΕΠΑ;`);
  }
  let lastBk = bk.data && bk.data.data && bk.data.data.at;
  if (!lastBk) { try { const { listBackups } = await import("./backup"); const f = (await listBackups())[0]; lastBk = f && f.at; } catch {} }
  if (!lastBk || ago(lastBk) > 30 * 60) add("backup", "mid", `Το τελευταίο αντίγραφο ασφαλείας ${lastBk ? "είναι " + Math.round(ago(lastBk) / 60) + " ωρών" : "δεν βρέθηκε"}.`);
  if (bk.data && bk.data.data && bk.data.data.verify && bk.data.data.verify.ok === false) add("bkverify", "mid", "Ο έλεγχος επαναφοράς αντιγράφου απέτυχε: " + (bk.data.data.verify.problems || []).join("; ").slice(0, 200));
  _last = { at: new Date().toISOString(), issues };
  if (mail) await alertMail(issues).catch(() => {});
  return _last;
}

async function alertMail(issues) {
  const send = issues.filter((i) => i.level !== "low");
  const s = await S();
  const { data } = await s.from("menu").select("data").eq("id", "pos_alerts").maybeSingle();
  const st = (data && data.data) || {};
  const now = Date.now();
  const fresh = send.filter((i) => !st[i.key] || now - st[i.key] > 30 * 60000);
  for (const k of Object.keys(st)) if (now - st[k] > 864e5) delete st[k];
  if (!fresh.length) { await s.from("menu").upsert({ id: "pos_alerts", data: st, updated_at: new Date().toISOString() }); return; }
  for (const i of fresh) st[i.key] = now;
  await s.from("menu").upsert({ id: "pos_alerts", data: st, updated_at: new Date().toISOString() });
  const { sendMail, STAFF_EMAILS } = await import("./mail");
  await sendMail({ to: STAFF_EMAILS, subject: `🚨 POS: ${fresh[0].text.slice(0, 70)}${fresh.length > 1 ? ` (+${fresh.length - 1})` : ""}`, html: "<p>Ειδοποίηση λειτουργίας ταμείου:</p><ul>" + fresh.map((i) => `<li>${i.text.replace(/</g, "&lt;")}</li>`).join("") + "</ul><p style='color:#888'>pos.psitopoleiopapachristou.gr</p>" });
}
