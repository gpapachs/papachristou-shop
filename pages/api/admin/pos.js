import { isAuthed } from "../../../lib/auth";
import { db, getOrderSettings, saveOrderSettings } from "../../../lib/orders";
import { getMenu } from "../../../lib/store";
import { openOrderNotes } from "../../../lib/wrappPos";
import { wrappIsStaging, wrappConfigured } from "../../../lib/wrapp";
import { extrasGroups, saveExtrasGroups } from "../../../lib/pos";

// Back office του POS: εκτυπωτές & δρομολόγηση (ανά κατηγορία ή/και κωδικό είδους), ρυθμίσεις, έλεγχος ανοιχτών δελτίων.
export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  res.setHeader("Cache-Control", "no-store");
  const s = await db();
  try {
    if (req.method === "GET") {
      const [pr, menu, cfg, jobs] = await Promise.all([
        s.from("pos_printers").select("*").order("sort").order("id"),
        getMenu(),
        getOrderSettings(),
        s.from("pos_print_jobs").select("id,printer_id,kind,title,status,error,created_at").order("id", { ascending: false }).limit(15),
      ]);
      const { data: ag } = await s.from("menu").select("data").eq("id", "pos_agent").maybeSingle();
      let notes = null, notesErr = null;
      if (req.query.notes === "1") { try { notes = await openOrderNotes(); } catch (e) { notesErr = e.message; } }
      return res.json({
        printers: pr.data || [],
        cats: (menu.categories || []).map((c) => ({ id: c.id, name: c.name })),
        items: (menu.products || []).map((p) => ({ id: p.id, name: p.name, cat: p.categoryId })),
        pos: cfg.pos || {},
        wrapp: { configured: wrappConfigured(), staging: wrappIsStaging() },
        jobs: jobs.data || [],
        extras: await extrasGroups(),
        agent: { key: (cfg.pos || {}).agent_key || null, seen: ag && ag.data && ag.data.seen },
        notes, notesErr,
      });
    }
    if (req.method === "POST") {
      const b = req.body || {};
      if (b.action === "save_printer") {
        const p = b.printer || {};
        const row = {
          name: String(p.name || "Εκτυπωτής").slice(0, 60),
          host: p.host ? String(p.host).trim().slice(0, 100) : null,
          port: Number(p.port) || 9100,
          categories: (p.categories || []).map(String),
          items: String(Array.isArray(p.items) ? p.items.join(",") : p.items || "").split(/[,\s]+/).map((x) => x.trim()).filter(Boolean),
          is_default: !!p.is_default,
          active: p.active !== false,
          sort: Number(p.sort) || 0,
          codepage: p.codepage === "iso8859-7" ? "iso8859-7" : "cp737",
          codepage_num: p.codepage_num ? Number(p.codepage_num) : null,
        };
        if (row.is_default) await s.from("pos_printers").update({ is_default: false }).neq("id", p.id || 0);
        const r = p.id ? await s.from("pos_printers").update(row).eq("id", p.id) : await s.from("pos_printers").insert(row);
        if (r.error) throw new Error(r.error.message);
        return res.json({ ok: true });
      }
      if (b.action === "delete_printer") {
        const { count } = await s.from("pos_printers").select("id", { count: "exact", head: true });
        if (count <= 1) throw new Error("Χρειάζεται τουλάχιστον ένας εκτυπωτής.");
        await s.from("pos_print_jobs").update({ printer_id: null }).eq("printer_id", b.id);
        await s.from("pos_printers").delete().eq("id", b.id);
        return res.json({ ok: true });
      }
      if (b.action === "test_print") {
        await s.from("pos_print_jobs").insert({ printer_id: b.id, kind: "test", title: "Δοκιμή εκτυπωτή", body: { lines: [{ name: "Δοκιμαστική εκτύπωση", qty: 1 }], at: new Date().toISOString() } });
        return res.json({ ok: true });
      }
      if (b.action === "save_extras") {
        return res.json({ ok: true, extras: await saveExtrasGroups(b.groups) });
      }
      if (b.action === "agent_key") {
        const crypto = await import("crypto");
        const cfg = await getOrderSettings();
        const pos = { ...(cfg.pos || {}), agent_key: crypto.randomBytes(24).toString("base64url") };
        await saveOrderSettings({ ...cfg, pos });
        return res.json({ ok: true });
      }
      if (b.action === "retry_job") {
        await s.from("pos_print_jobs").update({ status: "queued", error: null }).eq("id", b.id);
        return res.json({ ok: true });
      }
      if (b.action === "save_pos") {
        const cfg = await getOrderSettings();
        const pos = { ...(cfg.pos || {}), ...(b.pos || {}) };
        await saveOrderSettings({ ...cfg, pos });
        return res.json({ ok: true, pos });
      }
      return res.status(400).json({ error: "Άγνωστη ενέργεια." });
    }
    return res.status(405).end();
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
}
