import crypto from "crypto";
import { SHOP } from "./site";

// Μυστικός σύνδεσμος διαχείρισης κράτησης (ο αριθμός της κράτησης μαντεύεται εύκολα, η υπογραφή όχι)
function key() {
  return crypto.createHash("sha256").update(String(process.env.SUPABASE_SERVICE_ROLE_KEY || "") + "::res-manage").digest();
}
export function resToken(id) {
  return crypto.createHmac("sha256", key()).update(String(id)).digest("base64url").slice(0, 32);
}
export function resTokenOk(id, t) {
  const a = Buffer.from(resToken(id)), b = Buffer.from(String(t || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export function resManageUrl(id, lang) {
  return `${SHOP.site}/kratisi/allagi?id=${id}&t=${resToken(id)}${lang === "en" ? "&lang=en" : ""}`;
}
