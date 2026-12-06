import { checkPassword, makeToken } from "../../../lib/auth";
import { ipOf } from "../../../lib/ratelimit";

// Προστασία από δοκιμές κωδικών: μετά από 5 λάθη από την ίδια IP, κλείδωμα 15 λεπτών (ανά instance)
const fails = new Map();

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const ip = ipOf(req);
  const f = fails.get(ip);
  if (f && f.n >= 5 && Date.now() - f.t < 15 * 60000) {
    return res.status(429).json({ error: "Πολλές λάθος προσπάθειες. Δοκίμασε ξανά σε 15 λεπτά." });
  }

  const { password, username } = req.body || {};
  const ok = username ? await staffAdminLogin(username, password) : checkPassword(password);
  if (!ok) {
    const cur = f && Date.now() - f.t < 15 * 60000 ? f : { n: 0, t: Date.now() };
    fails.set(ip, { n: cur.n + 1, t: cur.n ? cur.t : Date.now() });
    await new Promise((r) => setTimeout(r, 800)); // καθυστέρηση σε κάθε λάθος
    return res.status(401).json({ error: username ? "Λάθος όνομα χρήστη ή κωδικός (ή ο χρήστης δεν είναι διαχειριστής)." : "Λάθος κωδικός." });
  }
  fails.delete(ip);

  const token = makeToken();
  const isProd = process.env.NODE_ENV === "production";
  res.setHeader(
    "Set-Cookie",
    `admin_auth=${token}; HttpOnly; Path=/; Max-Age=${60 * 60 * 24 * 7}; SameSite=Lax${isProd ? "; Secure" : ""}`
  );
  res.status(200).json({ ok: true });
}

// Κοινός λογαριασμός με την εφαρμογή Κρατήσεις: όνομα χρήστη + κωδικός, μόνο ρόλος «admin»
async function staffAdminLogin(username, password) {
  try {
    const u = String(username || "").trim().toLowerCase();
    if (!u || !password) return false;
    const email = u.includes("@") ? u : `${u}@staff.kratiseis.app`;
    const { createClient } = await import("@supabase/supabase-js");
    const s = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await s.auth.signInWithPassword({ email, password: String(password) });
    if (error || !data || !data.user) return false;
    const { data: st } = await s.from("staff").select("role,active").eq("user_id", data.user.id).maybeSingle();
    return !!(st && st.active && st.role === "admin");
  } catch (e) {
    console.error("staff login", e.message);
    return false;
  }
}
