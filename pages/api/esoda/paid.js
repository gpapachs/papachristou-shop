// Έσοδα–Έξοδα: σήμανση «πληρώθηκε» ανά τιμολόγιο εξόδων (κλειδί: ΜΑΡΚ).
// Αποθήκευση στο menu.id = "fin_paid" → { m: { [mark]: { at, by } } }.
// Μόνο διαχειριστές της εφαρμογής Κρατήσεις (staff.role = 'admin'), με το token σύνδεσης της εφαρμογής Έσοδα.
const ROW = "fin_paid";

async function client() {
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function adminFrom(req, s) {
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data: u, error } = await s.auth.getUser(token);
  if (error || !u || !u.user) return null;
  const { data: st } = await s.from("staff").select("username,display_name,role,active").eq("user_id", u.user.id).maybeSingle();
  if (!st || !st.active || st.role !== "admin") return null;
  return st;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const s = await client();
    const who = await adminFrom(req, s);
    if (!who) return res.status(403).json({ error: "Μόνο για διαχειριστές." });

    const read = async () => {
      const { data } = await s.from("menu").select("data").eq("id", ROW).maybeSingle();
      return (data && data.data && data.data.m) || {};
    };

    if (req.method === "GET") return res.status(200).json({ paid: await read() });

    if (req.method === "POST") {
      const b = req.body || {};
      const marks = (Array.isArray(b.marks) ? b.marks : [b.mark]).map((x) => String(x || "").trim()).filter((x) => /^[0-9A-Za-z_-]{1,40}$/.test(x));
      if (!marks.length || marks.length > 5000) return res.status(400).json({ error: "Λάθος ΜΑΡΚ." });
      const m = await read();
      const at = new Date().toISOString();
      for (const k of marks) {
        if (b.paid) m[k] = { at, by: who.display_name || who.username };
        else delete m[k];
      }
      const { error } = await s.from("menu").upsert({ id: ROW, data: { m }, updated_at: at });
      if (error) throw new Error(error.message);
      return res.status(200).json({ ok: true, paid: m });
    }
    return res.status(405).end();
  } catch (e) {
    console.error("esoda paid", e.message);
    return res.status(500).json({ error: e.message });
  }
}
