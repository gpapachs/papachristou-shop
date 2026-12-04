import { getReservation } from "../../../lib/store";
import { readSnaps, writeSnap, staffKind } from "../../../lib/resState";
import { notifyCustomerByStaff } from "../../../lib/resMail";
import { athensNow } from "../../../lib/booking";

// Καλείται από την εφαρμογή Κρατήσεις (kratiseis.psitopoleiopapachristou.gr) μετά από κάθε αποθήκευση κράτησης.
// Ταυτοποίηση: το token σύνδεσης του μέλους του προσωπικού (Supabase), που ελέγχουμε εδώ.
const ORIGINS = ["https://kratiseis.psitopoleiopapachristou.gr", "https://gpapachs.github.io"];

export default async function handler(req, res) {
  const origin = req.headers.origin || "";
  if (ORIGINS.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.setHeader("Access-Control-Max-Age", "86400");
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).end();

  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "no token" });
  try {
    const { createClient } = await import("@supabase/supabase-js");
    const s = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { data: u, error } = await s.auth.getUser(token);
    if (error || !u || !u.user) return res.status(401).json({ error: "bad token" });
    const { data: st } = await s.from("staff").select("user_id,active").eq("user_id", u.user.id).maybeSingle();
    if (!st || !st.active) return res.status(403).json({ error: "not staff" });

    const id = Number((req.body || {}).id);
    if (!id) return res.status(400).json({ error: "id" });
    const r = await getReservation(id);
    if (!r) return res.status(200).json({ ok: true, sent: null });

    const snaps = await readSnaps();
    const prev = snaps[id];
    const kind = r.res_date >= athensNow().date ? staffKind(prev, r) : null;
    let sent = null;
    if (kind && r.email) {
      const out = await notifyCustomerByStaff(kind, r, { lang: (prev && prev.l) || "el", prev });
      sent = out && out.ok ? kind : "error";
    }
    await writeSnap(r);
    return res.status(200).json({ ok: true, kind, sent });
  } catch (e) {
    console.error("staff-hook", e.message);
    return res.status(500).json({ error: e.message });
  }
}
