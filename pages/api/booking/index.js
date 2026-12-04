import { allow } from "../../../lib/ratelimit";
import { getResSettings, getClosures, listReservationsFor, insertReservation, getReservation } from "../../../lib/store";
import { notifyReservation } from "../../../lib/resMail";
import { resManageUrl } from "../../../lib/resLink";
import { availableSlots, dayClosedReason, onlineCfg, athensNow, addDays, svcMin } from "../../../lib/booking";

// GET  /api/booking                 → ρυθμίσεις + ποιες μέρες δέχονται online
// GET  /api/booking?date=&party=    → διαθέσιμες ώρες
// POST /api/booking                 → νέα κράτηση / αίτημα
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  let settings, closures;
  try {
    settings = await getResSettings();
    closures = await getClosures(athensNow().date);
  } catch (e) {
    return res.status(500).json({ error: "Δεν είναι διαθέσιμες οι κρατήσεις αυτή τη στιγμή." });
  }
  const cfg = onlineCfg(settings);
  const now = athensNow();

  if (req.method === "GET") {
    if (!cfg.enabled) return res.status(200).json({ enabled: false });
    const { date, party } = req.query;
    if (!date) {
      const days = [];
      for (let i = 0; i <= cfg.max_days_ahead; i++) {
        const d = addDays(now.date, i);
        days.push({ date: d, open: !dayClosedReason(settings, closures, d, now) });
      }
      return res.status(200).json({ enabled: true, mode: cfg.mode, maxParty: cfg.max_party, days, note: cfg.note, noteEn: cfg.note_en });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return res.status(400).json({ error: "Λάθος ημερομηνία." });
    const p = Math.max(1, Math.min(Number(party) || 2, 100));
    const reservations = await listReservationsFor(date, date);
    const slots = p > cfg.max_party ? [] : availableSlots({ settings, closures, reservations, date, party: p, now });
    return res.status(200).json({ enabled: true, date, slots, reason: dayClosedReason(settings, closures, date, now) });
  }

  if (req.method === "POST") {
    if (!allow(req, "booking", 6, 30 * 60000)) return res.status(429).json({ error: "Πολλές κρατήσεις από την ίδια σύνδεση. Πάρε μας τηλέφωνο." });
    if (!cfg.enabled) return res.status(403).json({ error: "Οι online κρατήσεις είναι κλειστές. Καλέστε μας στο 2431 600753." });
    const b = req.body || {};
    if (b.website) return res.status(200).json({ ok: true }); // παγίδα για bots
    const date = String(b.date || "");
    const time = String(b.time || "");
    const party = parseInt(b.party, 10);
    const name = String(b.name || "").trim().slice(0, 80);
    const phone = String(b.phone || "").replace(/[^\d+ ]/g, "").trim().slice(0, 20);
    const email = String(b.email || "").trim().slice(0, 120);
    const notes = String(b.notes || "").trim().slice(0, 500);
    const area = ["mesa", "exo"].includes(b.area) ? b.area : "any";

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return res.status(400).json({ error: "Διάλεξε ημέρα και ώρα." });
    if (!(party >= 1)) return res.status(400).json({ error: "Διάλεξε άτομα." });
    if (party > cfg.max_party) return res.status(400).json({ error: `Για πάνω από ${cfg.max_party} άτομα καλέστε μας στο 2431 600753.` });
    if (name.length < 2) return res.status(400).json({ error: "Γράψε το όνομά σου." });
    if (phone.replace(/\D/g, "").length < 10) return res.status(400).json({ error: "Γράψε ένα σωστό κινητό τηλέφωνο." });
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: "Το email δεν είναι σωστό." });

    const reservations = await listReservationsFor(date, date);
    const digits = phone.replace(/\D/g, "").slice(-10);
    if (reservations.some((r) => ["pending", "confirmed"].includes(r.status) && String(r.phone || "").replace(/\D/g, "").endsWith(digits))) {
      return res.status(409).json({ error: "Υπάρχει ήδη κράτηση με αυτό το τηλέφωνο για αυτή τη μέρα. Για αλλαγές καλέστε μας στο 2431 600753." });
    }
    const slots = availableSlots({ settings, closures, reservations, date, party, now });
    if (!slots.includes(time)) return res.status(409).json({ error: "Αυτή η ώρα μόλις γέμισε ή δεν είναι διαθέσιμη. Διάλεξε άλλη ώρα." });

    const status = cfg.mode === "auto" ? "confirmed" : "pending";
    try {
      const saved = await insertReservation({
        res_date: date,
        res_time: time,
        duration_min: settings.duration_minutes || 120,
        party_size: party,
        name,
        phone,
        email: email || null,
        area_pref: area,
        notes: notes || null,
        status,
        created_by: "online",
        source: "site",
      });
      const lang = b.lang === "en" ? "en" : "el";
      // email στο κατάστημα και στον πελάτη (δεν εμποδίζει την κράτηση αν αποτύχει)
      try { const full = await getReservation(saved.id); if (full) await notifyReservation("new", full, { lang }); } catch (e) { console.error("booking mail", e.message); }
      return res.status(200).json({ ok: true, status: saved.status, manage: resManageUrl(saved.id, lang) });
    } catch (e) {
      console.error("booking insert", e.message);
      return res.status(500).json({ error: "Κάτι πήγε στραβά. Καλέστε μας στο 2431 600753." });
    }
  }
  res.status(405).end();
}
