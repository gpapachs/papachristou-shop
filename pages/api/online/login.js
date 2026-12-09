import { checkPassword, makeOrdersToken } from "../../../lib/auth";
import { ipOf } from "../../../lib/ratelimit";

// Σύνδεση στην εφαρμογή «Online παραγγελίες»: λογαριασμός των Κρατήσεων (ρόλος admin ή staff) ή ο κωδικός διαχειριστή.
const fails = new Map();

export default async function handler(req, res) {
  const isProd = process.env.NODE_ENV === "production";
  if (req.method === "DELETE") {
    res.setHeader("Set-Cookie", `orders_auth=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax${isProd ? "; Secure" : ""}`);
    return res.status(200).json({ ok: true });
  }
  if (req.method !== "POST") return res.status(405).end();
  const ip = ipOf(req);
  const f = fails.get(ip);
  if (f && f.n >= 5 && Date.now() - f.t < 15 * 60000) return res.status(429).json({ error: "Πολλές λάθος προσπάθειες. Δοκίμασε ξανά σε 15 λεπτά." });
  const { username, password } = req.body || {};
  const who = username ? await staffLogin(username, password) : checkPassword(password) ? "Διαχειριστής" : null;
  if (!who) {
    const cur = f && Date.now() - f.t < 15 * 60000 ? f : { n: 0, t: Date.now() };
    fails.set(ip, { n: cur.n + 1, t: cur.n ? cur.t : Date.now() });
    await new Promise((r) => setTimeout(r, 800));
    return res.status(401).json({ error: "Λάθος όνομα χρήστη ή κωδικός." });
  }
  fails.delete(ip);
  res.setHeader("Set-Cookie", `orders_auth=${makeOrdersToken(who)}; HttpOnly; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax${isProd ? "; Secure" : ""}`);
  return res.status(200).json({ ok: true, who });
}

async function staffLogin(username, password) {
  try {
    const u = String(username || "").trim().toLowerCase();
    if (!u || !password) return null;
    const email = u.includes("@") ? u : `${u}@staff.kratiseis.app`;
    const { createClient } = await import("@supabase/supabase-js");
    const s = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await s.auth.signInWithPassword({ email, password: String(password) });
    if (error || !data || !data.user) return null;
    const { data: st, error: e2 } = await s.from("staff").select("*").eq("user_id", data.user.id).maybeSingle();
    if (e2) console.error("online login staff", e2.message);
    if (!st || st.active === false || !["admin", "staff"].includes(st.role)) return null;
    return st.name || st.full_name || st.display_name || st.username || u;
  } catch (e) {
    console.error("online login", e.message);
    return null;
  }
}
