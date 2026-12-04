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
