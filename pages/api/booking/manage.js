import { allow } from "../../../lib/ratelimit";
import { getResSettings, getClosures, listReservationsFor, getReservation, updateReservation } from "../../../lib/store";
import { availableSlots, dayClosedReason, onlineCfg, athensNow, addDays, toMin } from "../../../lib/booking";
import { resTokenOk } from "../../../lib/resLink";
import { notifyReservation } from "../../../lib/resMail";

// Διαχείριση κράτησης από τον πελάτη μέσω μυστικού συνδέσμου (?id=&t=)
// GET                      → στοιχεία κράτησης + αν επιτρέπεται αλλαγή/ακύρωση + διαθέσιμες μέρες
// GET  &date=&party=       → ελεύθερες ώρες (χωρίς να μετράει η δική του κράτηση)
// POST {action:"cancel"}   → ακύρωση
// POST {action:"change", date, time, party} → αλλαγή
const OPEN = ["pending", "confirmed"];

function minutesUntil(r, now) {
  const dayDiff = Math.round((Date.parse(r.res_date + "T00:00:00Z") - Date.parse(now.date + "T00:00:00Z")) / 864e5);
  let m = toMin(String(r.res_time).slice(0, 5));
  if (m < 300) m += 1440; // μετά τα μεσάνυχτα ανήκει στην ίδια «μέρα»
  return dayDiff * 1440 + m - now.min;
}
const pub = (r) => ({ id: r.id, date: r.res_date, time: String(r.res_time).slice(0, 5), party: r.party_size, name: r.name, status: r.status, area: r.area_pref, notes: r.notes || "" });

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const id = String(req.query.id || (req.body && req.body.id) || "");
  const t = String(req.query.t || (req.body && req.body.t) || "");
  if (!/^\d+$/.test(id) || !resTokenOk(id, t)) return res.status(404).json({ error: "Ο σύνδεσμος δεν είναι σωστός." });
  if (!allow(req, "resmanage", 40, 10 * 60000)) return res.status(429).json({ error: "Πολλά αιτήματα. Δοκίμασε σε λίγο." });

  try {
    const [r, settings] = await Promise.all([getReservation(id), getResSettings()]);
    if (!r) return res.status(404).json({ error: "Η κράτηση δεν βρέθηκε." });
    const cfg = onlineCfg(settings);
    const now = athensNow();
    const notice = Math.max(60, Number(cfg.min_notice_min || 0));
    const left = minutesUntil(r, now);
    const editable = OPEN.includes(r.status) && left >= notice;
    const closures = await getClosures(now.date);

    if (req.method === "GET") {
      if (req.query.date) {
        const date = String(req.query.date);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: "Λάθος ημερομηνία." });
        const party = Math.max(1, Math.min(Number(req.query.party) || r.party_size, cfg.max_party));
        const others = (await listReservationsFor(date, date)).filter((x) => String(x.id) !== id);
        return res.status(200).json({ slots: availableSlots({ settings, closures, reservations: others, date, party, now }) });
      }
      const days = [];
      for (let i = 0; i <= cfg.max_days_ahead; i++) {
        const d = addDays(now.date, i);
        days.push({ date: d, open: !dayClosedReason(settings, closures, d, now) });
      }
      return res.status(200).json({ reservation: pub(r), editable, noticeMin: notice, maxParty: cfg.max_party, mode: cfg.mode, days });
    }

    if (req.method !== "POST") return res.status(405).end();
    if (!editable) return res.status(400).json({ error: r.status === "cancelled" ? "Η κράτηση έχει ήδη ακυρωθεί." : "Για αλλαγές τόσο κοντά στην ώρα της κράτησης καλέστε μας στο 2431 600753." });
    const b = req.body || {};
    const lang = b.lang === "en" ? "en" : "el";

    if (b.action === "cancel") {
      const out = await updateReservation(id, { status: "cancelled", notes: ((r.notes ? r.notes + " · " : "") + "Ακυρώθηκε από τον πελάτη online").slice(0, 500) });
      try { await notifyReservation("cancel", out, { lang }); } catch (e) { console.error("res mail", e.message); }
      return res.status(200).json({ ok: true, reservation: pub(out) });
    }

    if (b.action === "change") {
      const date = String(b.date || ""), time = String(b.time || ""), party = parseInt(b.party, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return res.status(400).json({ error: "Διάλεξε ημέρα και ώρα." });
      if (!(party >= 1) || party > cfg.max_party) return res.status(400).json({ error: `Για πάνω από ${cfg.max_party} άτομα καλέστε μας στο 2431 600753.` });
      const others = (await listReservationsFor(date, date)).filter((x) => String(x.id) !== id);
      const slots = availableSlots({ settings, closures, reservations: others, date, party, now });
      if (!slots.includes(time)) return res.status(409).json({ error: "Αυτή η ώρα δεν είναι διαθέσιμη. Διάλεξε άλλη." });
      const status = cfg.mode === "auto" ? "confirmed" : "pending";
      const out = await updateReservation(id, {
        res_date: date, res_time: time, party_size: party, table_ids: [], status,
        notes: ((r.notes ? r.notes + " · " : "") + `Αλλαγή από τον πελάτη online (ήταν ${r.res_date.split("-").reverse().join("/")} ${String(r.res_time).slice(0, 5)}, ${r.party_size} άτ.)`).slice(0, 500),
      });
      try { await notifyReservation("change", out, { lang, prev: r }); } catch (e) { console.error("res mail", e.message); }
      return res.status(200).json({ ok: true, reservation: pub(out) });
    }
    return res.status(400).json({ error: "Άγνωστη ενέργεια." });
  } catch (e) {
    console.error("manage", e.message);
    return res.status(500).json({ error: "Κάτι πήγε στραβά. Καλέστε μας στο 2431 600753." });
  }
}
