// Τελευταία κατάσταση κάθε κράτησης για την οποία έχει σταλεί email (menu.id = "res_mail_state").
// Έτσι, όταν το προσωπικό αλλάζει μια κράτηση από την εφαρμογή Κρατήσεις, ξέρουμε τι άλλαξε
// (επιβεβαίωση / απόρριψη / ακύρωση / αλλαγή) και στέλνουμε το σωστό email στον πελάτη, μία φορά.
import { athensNow } from "./booking";

const ROW = "res_mail_state";

async function client() {
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export const snapOf = (r, lang) => ({ s: r.status, d: r.res_date, t: String(r.res_time || "").slice(0, 5), p: Number(r.party_size), ...(lang ? { l: lang } : {}) });

export async function readSnaps() {
  const s = await client();
  const { data } = await s.from("menu").select("data").eq("id", ROW).maybeSingle();
  return (data && data.data && data.data.m) || {};
}

export async function writeSnap(r, lang) {
  try {
    const s = await client();
    const m = await readSnaps();
    const prev = m[r.id];
    m[r.id] = snapOf(r, lang || (prev && prev.l));
    // καθαρισμός: κρατάμε μόνο κρατήσεις από χθες και μετά
    const today = athensNow().date;
    for (const k of Object.keys(m)) if (m[k].d && m[k].d < today && k !== String(r.id)) delete m[k];
    await s.from("menu").upsert({ id: ROW, data: { m }, updated_at: new Date().toISOString() });
  } catch (e) { console.error("res snap", e.message); }
}

// Τι email χρειάζεται ο πελάτης για μια αλλαγή που έκανε το προσωπικό
export function staffKind(prev, r) {
  const active = (st) => st === "pending" || st === "confirmed";
  if (!prev) return r.status === "confirmed" ? "confirmed" : null;
  if (prev.s !== "confirmed" && r.status === "confirmed") return "confirmed";
  if (active(prev.s) && r.status === "cancelled") return prev.s === "pending" ? "rejected" : "cancelled";
  if (active(r.status) && (prev.d !== r.res_date || prev.t !== String(r.res_time || "").slice(0, 5) || prev.p !== Number(r.party_size))) return "changed";
  return null;
}
