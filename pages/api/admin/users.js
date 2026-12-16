// Χρήστες (κοινοί με τις Κρατήσεις) + ρόλοι/δικαιώματα POS. Μόνο από το διαχειριστικό.
import { isAuthed } from "../../../lib/auth";
import { getRoles, saveRoles, PERMS } from "../../../lib/posRoles";
import { setPin, pinUsers } from "../../../lib/posPin";

async function sb() {
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}
const userRe = /^[a-z0-9._-]{3,30}$/;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  const s = await sb();
  try {
    if (req.method === "GET") {
      const [{ data: staff, error }, r, pins] = await Promise.all([s.from("staff").select("user_id,username,display_name,role,active,created_at").order("display_name"), getRoles(true), pinUsers()]);
      if (error) throw new Error(error.message);
      return res.json({ users: (staff || []).map((u) => ({ ...u, has_pin: pins.includes(u.user_id), pos_role: u.role === "admin" ? "admin" : r.users[u.user_id] || "manager" })), roles: r.roles, perms: PERMS });
    }
    const b = req.body || {};
    if (b.action === "create") {
      const u = String(b.username || "").trim().toLowerCase();
      if (!userRe.test(u)) throw new Error("Το όνομα χρήστη θέλει 3–30 λατινικούς χαρακτήρες, αριθμούς ή . _ -");
      if (String(b.password || "").length < 6) throw new Error("Ο κωδικός θέλει τουλάχιστον 6 χαρακτήρες.");
      const name = String(b.display_name || "").trim();
      if (!name) throw new Error("Συμπλήρωσε όνομα.");
      const { data: ex } = await s.from("staff").select("user_id").eq("username", u).maybeSingle();
      if (ex) throw new Error(`Το όνομα χρήστη «${u}» υπάρχει ήδη.`);
      const { data: cr, error } = await s.auth.admin.createUser({ email: `${u}@staff.kratiseis.app`, password: String(b.password), email_confirm: true, user_metadata: { display_name: name } });
      if (error) throw new Error(error.message);
      const admin = b.pos_role === "admin";
      const { error: e2 } = await s.from("staff").insert({ user_id: cr.user.id, username: u, display_name: name, role: admin ? "admin" : "staff", active: true });
      if (e2) { await s.auth.admin.deleteUser(cr.user.id).catch(() => {}); throw new Error(e2.message); }
      if (!admin) await saveRoles({ users: { [cr.user.id]: b.pos_role || "waiter" } });
      return res.json({ ok: true });
    }
    if (b.action === "update") {
      const id = String(b.user_id || "");
      const patch = {};
      if (b.display_name != null) patch.display_name = String(b.display_name).trim() || undefined;
      if (b.active != null) patch.active = !!b.active;
      if (b.pos_role) patch.role = b.pos_role === "admin" ? "admin" : "staff";
      if (patch.role === "staff" || patch.active === false) {
        // να μείνει πάντα τουλάχιστον ένας ενεργός διαχειριστής
        const { data: admins } = await s.from("staff").select("user_id").eq("role", "admin").eq("active", true);
        if ((admins || []).length <= 1 && (admins || []).some((a) => a.user_id === id)) throw new Error("Πρέπει να μείνει τουλάχιστον ένας ενεργός διαχειριστής.");
      }
      if (Object.keys(patch).length) { const { error } = await s.from("staff").update(patch).eq("user_id", id); if (error) throw new Error(error.message); }
      if (b.pos_role && b.pos_role !== "admin") await saveRoles({ users: { [id]: b.pos_role } });
      if (b.password) {
        if (String(b.password).length < 6) throw new Error("Ο κωδικός θέλει τουλάχιστον 6 χαρακτήρες.");
        const { error } = await s.auth.admin.updateUserById(id, { password: String(b.password) });
        if (error) throw new Error(error.message);
      }
      return res.json({ ok: true });
    }
    if (b.action === "pin") {
      await setPin(String(b.user_id || ""), b.pin ? String(b.pin).trim() : "");
      return res.json({ ok: true });
    }
    if (b.action === "roles") {
      const roles = {};
      const valid = new Set(PERMS.map(([k]) => k));
      for (const [k, v] of Object.entries(b.roles || {})) {
        if (k === "admin" || !/^[a-z0-9_]{2,20}$/.test(k)) continue;
        roles[k] = { label: String((v && v.label) || k).slice(0, 30), perms: ((v && v.perms) || []).filter((p) => valid.has(p)) };
      }
      await saveRoles({ roles });
      return res.json({ ok: true });
    }
    return res.status(400).json({ error: "Άγνωστη ενέργεια." });
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
}
