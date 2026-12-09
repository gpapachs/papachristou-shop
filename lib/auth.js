import crypto from "crypto";

// Σύνδεση διαχειριστικού.
// Το cookie είναι «λήξη.υπογραφή» (HMAC με μυστικό από τον κωδικό + το κλειδί της βάσης):
//  · λήγει πραγματικά μετά από 7 ημέρες (όχι μόνο στον browser)
//  · αλλαγή κωδικού ακυρώνει αμέσως όλες τις συνδέσεις
//  · οι συγκρίσεις γίνονται σε σταθερό χρόνο

const TTL = 7 * 24 * 3600 * 1000;

function key() {
  return crypto.createHash("sha256")
    .update(String(process.env.ADMIN_PASSWORD || "") + "::admin::" + String(process.env.SUPABASE_SERVICE_ROLE_KEY || ""))
    .digest();
}
function same(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function checkPassword(pw) {
  return !!pw && !!process.env.ADMIN_PASSWORD && same(pw, process.env.ADMIN_PASSWORD);
}

export function makeToken() {
  const exp = String(Date.now() + TTL);
  const sig = crypto.createHmac("sha256", key()).update(exp).digest("base64url");
  return `${exp}.${sig}`;
}

export function isAuthed(req) {
  if (!process.env.ADMIN_PASSWORD) return false;
  const raw = req.headers.cookie || "";
  const m = raw.match(/(?:^|;\s*)admin_auth=([^;]+)/);
  if (!m) return false;
  const [exp, sig] = decodeURIComponent(m[1]).split(".");
  if (!exp || !sig || !(Number(exp) > Date.now())) return false;
  const good = crypto.createHmac("sha256", key()).update(exp).digest("base64url");
  return same(sig, good);
}

// ---------- Εφαρμογή «Online παραγγελίες» (online.psitopoleiopapachristou.gr) ----------
// Ξεχωριστό cookie (orders_auth) με περιορισμένη πρόσβαση: μόνο οθόνη παραγγελιών + διαθεσιμότητα.
// Ο διαχειριστής (admin_auth) έχει πάντα και αυτή την πρόσβαση.
function ordersKey() {
  return crypto.createHash("sha256")
    .update(String(process.env.ADMIN_PASSWORD || "") + "::orders::" + String(process.env.SUPABASE_SERVICE_ROLE_KEY || ""))
    .digest();
}
export function makeOrdersToken(who) {
  const exp = String(Date.now() + 30 * 24 * 3600 * 1000);
  const name = Buffer.from(String(who || "").slice(0, 60)).toString("base64url");
  const sig = crypto.createHmac("sha256", ordersKey()).update(exp + "." + name).digest("base64url");
  return `${exp}.${name}.${sig}`;
}
export function ordersUser(req) {
  const raw = req.headers.cookie || "";
  const m = raw.match(/(?:^|;\s*)orders_auth=([^;]+)/);
  if (!m || !process.env.ADMIN_PASSWORD) return null;
  const [exp, name, sig] = decodeURIComponent(m[1]).split(".");
  if (!exp || !sig || !(Number(exp) > Date.now())) return null;
  const good = crypto.createHmac("sha256", ordersKey()).update(exp + "." + (name || "")).digest("base64url");
  if (!same(sig, good)) return null;
  try { return Buffer.from(name || "", "base64url").toString() || "staff"; } catch { return "staff"; }
}
export function isOrdersAuthed(req) {
  return isAuthed(req) || !!ordersUser(req);
}
