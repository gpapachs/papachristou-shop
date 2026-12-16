import crypto from "crypto";

// Σύνδεση στο POS με τους κοινούς χρήστες των Κρατήσεων (όνομα χρήστη + κωδικός).
// Cookie pos_auth = base64url(JSON).υπογραφή — περιέχει χρήστη, όνομα, ρόλο, λήξη.
const TTL = 30 * 24 * 3600 * 1000; // οι συσκευές των σερβιτόρων μένουν συνδεδεμένες
const key = () => crypto.createHash("sha256").update("pos::" + String(process.env.SUPABASE_SERVICE_ROLE_KEY || "")).digest();
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

async function sb() {
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function staffLogin(username, password) {
  const u = String(username || "").trim().toLowerCase();
  if (!u || !password) return null;
  const s = await sb();
  const { data, error } = await s.auth.signInWithPassword({ email: u.includes("@") ? u : `${u}@staff.kratiseis.app`, password: String(password) });
  if (error || !data || !data.user) return null;
  const { data: st } = await s.from("staff").select("username,display_name,role,active").eq("user_id", data.user.id).maybeSingle();
  if (!st || !st.active) return null;
  return { uid: data.user.id, name: st.display_name || st.username, role: st.role === "admin" ? "admin" : "staff" };
}

// χρήστης από uid (για σύνδεση με PIN)
export async function staffById(uid) {
  const s = await sb();
  const { data: st } = await s.from("staff").select("username,display_name,role,active").eq("user_id", uid).maybeSingle();
  if (!st || !st.active) return null;
  return { uid, name: st.display_name || st.username, role: st.role === "admin" ? "admin" : "staff" };
}

export function makePosToken(user) {
  const body = Buffer.from(JSON.stringify({ ...user, exp: Date.now() + TTL })).toString("base64url");
  return body + "." + crypto.createHmac("sha256", key()).update(body).digest("base64url");
}

export function setPosCookie(res, user) {
  const isProd = process.env.NODE_ENV === "production";
  res.setHeader("Set-Cookie", `pos_auth=${makePosToken(user)}; HttpOnly; Path=/; Max-Age=${TTL / 1000}; SameSite=Lax${isProd ? "; Secure" : ""}`);
}
export function clearPosCookie(res) {
  res.setHeader("Set-Cookie", "pos_auth=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax");
}

// Επιστρέφει τον χρήστη ή null. Ελέγχει και ότι ο λογαριασμός είναι ακόμα ενεργός (απενεργοποίηση = άμεση αποσύνδεση).
export async function posUser(req) {
  const m = (req.headers.cookie || "").match(/(?:^|;\s*)pos_auth=([^;]+)/);
  if (!m) return null;
  const [body, sig] = decodeURIComponent(m[1]).split(".");
  if (!body || !sig || !same(sig, crypto.createHmac("sha256", key()).update(body).digest("base64url"))) return null;
  let u; try { u = JSON.parse(Buffer.from(body, "base64url").toString()); } catch (e) { return null; }
  if (!u || !(u.exp > Date.now())) return null;
  const s = await sb();
  const { data: st } = await s.from("staff").select("display_name,username,role,active").eq("user_id", u.uid).maybeSingle();
  if (!st || !st.active) return null;
  return { uid: u.uid, name: st.display_name || st.username, role: st.role === "admin" ? "admin" : "staff" };
}
