import { isAuthed } from "../../../lib/auth";
import { getResSettings, patchResSettings, getClosures, addClosure, removeClosure, listReservationsFor } from "../../../lib/store";
import { onlineCfg, athensNow, addDays } from "../../../lib/booking";

// Ρυθμίσεις κρατήσεων (κοινές με την εφαρμογή «Κρατήσεις»)
const EDITABLE = ["hours", "special_hours", "slot_minutes", "duration_minutes", "max_covers_per_slot", "max_party_size", "online"];

export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  try {
    if (req.method === "GET") {
      const settings = await getResSettings();
      const today = athensNow().date;
      const closures = await getClosures(today);
      const upcoming = await listReservationsFor(today, addDays(today, 60));
      const pending = upcoming.filter((r) => r.status === "pending").sort((a, b) => (a.res_date + a.res_time).localeCompare(b.res_date + b.res_time));
      const onlineCount = upcoming.filter((r) => r.created_by === "online" && r.status !== "cancelled").length;
      const todays = upcoming.filter((r) => r.res_date === today && !["cancelled", "noshow"].includes(r.status));
      const todayCount = todays.length;
      const todayCovers = todays.reduce((n, r) => n + (Number(r.party_size) || 0), 0);
      const out = {};
      for (const k of EDITABLE) out[k] = settings[k];
      out.online = onlineCfg(settings);
      return res.status(200).json({ settings: out, closures, pending, onlineCount, today, todayCount, todayCovers });
    }
    if (req.method === "POST") {
      const b = req.body || {};
      if (b.action === "addClosure") {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(b.day || "")) return res.status(400).json({ error: "Λάθος ημερομηνία." });
        await addClosure(b.day, b.note);
        return res.status(200).json({ ok: true });
      }
      if (b.action === "removeClosure") {
        await removeClosure(b.day);
        return res.status(200).json({ ok: true });
      }
      if (b.action === "save") {
        const patch = {};
        for (const k of EDITABLE) if (b.settings && k in b.settings) patch[k] = b.settings[k];
        await patchResSettings(patch);
        return res.status(200).json({ ok: true });
      }
      return res.status(400).json({ error: "Άγνωστη ενέργεια." });
    }
    res.status(405).end();
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
