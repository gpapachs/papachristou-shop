// Online κρατήσεις από την ιστοσελίδα — συνδέεται με την εφαρμογή «Κρατήσεις»
// (ίδια βάση: πίνακες reservations, res_settings, res_closures).
// Η λογική ωραρίου είναι ίδια με το logic.js της εφαρμογής κρατήσεων.

export const ONLINE_DEFAULTS = {
  enabled: false,          // ανοιχτές online κρατήσεις
  mode: "request",         // "request" = αίτημα που εγκρίνει το προσωπικό, "auto" = επιβεβαιώνεται αμέσως
  max_party: 10,           // πάνω από τόσα άτομα → τηλέφωνο
  min_notice_min: 120,     // τουλάχιστον τόσα λεπτά πριν
  max_days_ahead: 30,      // μέχρι πόσες μέρες μπροστά
  last_before_close_min: 90, // τελευταία online κράτηση τόσα λεπτά πριν κλείσει
  max_covers: null,        // μέγιστα άτομα ταυτόχρονα για online (κενό = χωρητικότητα μαγαζιού)
  weekdays: { 0: true, 1: true, 2: true, 3: true, 4: true, 5: true, 6: true },
  blocked: [],             // [{ date: "2026-12-17", date_to: "2027-01-07", from: "12:00", to: "18:00", note: "" }] — κενό date_to = μία μέρα, κενές ώρες = όλη η μέρα
  note: "",                // μήνυμα πάνω από τη φόρμα (ΕΛ)
  note_en: "",
};

const DAY_ROLL = 5 * 60;
export function toMin(t) {
  if (t == null || t === "") return null;
  const [h, m] = String(t).split(":").map(Number);
  return h * 60 + (m || 0);
}
export function svcMin(t) {
  const m = toMin(t);
  return m == null ? null : m < DAY_ROLL ? m + 1440 : m;
}
export function fromMin(m) {
  m = ((m % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
}
function parseDate(d) { const [y, mo, da] = d.split("-").map(Number); return new Date(Date.UTC(y, mo - 1, da)); }
export function weekday(d) { return parseDate(d).getUTCDay(); }
export function addDays(d, n) { const dt = parseDate(d); dt.setUTCDate(dt.getUTCDate() + n); return dt.toISOString().slice(0, 10); }

export function athensNow() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Athens", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const min = (Number(parts.hour) % 24) * 60 + Number(parts.minute);
  return { date, min };
}

export function onlineCfg(settings) {
  return { ...ONLINE_DEFAULTS, ...((settings && settings.online) || {}), weekdays: { ...ONLINE_DEFAULTS.weekdays, ...(((settings && settings.online) || {}).weekdays || {}) } };
}

export function periodsFor(settings, date, closures) {
  if (closures && closures.some((c) => c.day === date)) return [];
  const sp = settings && settings.special_hours && settings.special_hours[date];
  const list = sp && Array.isArray(sp.periods) ? sp.periods : ((settings.hours || {})[String(weekday(date))] || []);
  return list
    .map((p) => {
      const s = toMin(p.open);
      let e = toMin(p.close);
      if (e <= s) e += 1440;
      if (p.close === "23:59") e = 1440;
      return { start: s, end: e };
    })
    .filter((p) => p.end > p.start)
    .sort((a, b) => a.start - b.start);
}

const ACTIVE = ["pending", "confirmed", "seated"];
function peakCovers(reservations, start, dur, step) {
  let peak = 0;
  for (let m = start; m < start + dur; m += step) {
    let n = 0;
    for (const r of reservations) {
      if (!ACTIVE.includes(r.status)) continue;
      const s = svcMin(r.res_time);
      if (m >= s && m < s + (r.duration_min || 120)) n += r.party_size;
    }
    peak = Math.max(peak, n);
  }
  return peak;
}

// Ισχύει το κλείσιμο αυτή τη μέρα; (μία μέρα ή διάστημα date → date_to)
export function blockCovers(b, date) {
  if (!b || !b.date) return false;
  const end = b.date_to && b.date_to >= b.date ? b.date_to : b.date;
  return date >= b.date && date <= end;
}

function blockedAt(cfg, date, minute) {
  return (cfg.blocked || []).find((b) => {
    if (!blockCovers(b, date)) return false;
    if (!b.from && !b.to) return true;
    const f = b.from ? svcMin(b.from) : 0;
    const t = b.to ? svcMin(b.to) : 48 * 60;
    return minute >= f && minute < t;
  });
}

/* Γιατί δεν δέχεται online μια ημέρα (ή null αν δέχεται) */
export function dayClosedReason(settings, closures, date, now = athensNow()) {
  const cfg = onlineCfg(settings);
  if (!cfg.enabled) return "off";
  if (date < now.date) return "past";
  if (date > addDays(now.date, cfg.max_days_ahead)) return "far";
  if (cfg.weekdays[String(weekday(date))] === false) return "weekday";
  const fullBlock = (cfg.blocked || []).find((b) => blockCovers(b, date) && !b.from && !b.to);
  if (fullBlock) return "blocked";
  if (!periodsFor(settings, date, closures).length) return "closed";
  return null;
}

/* Διαθέσιμες ώρες για online κράτηση */
export function availableSlots({ settings, closures, reservations, date, party, now = athensNow() }) {
  const cfg = onlineCfg(settings);
  if (dayClosedReason(settings, closures, date, now)) return [];
  const step = settings.slot_minutes || 30;
  const dur = settings.duration_minutes || 120;
  const cap = Number(cfg.max_covers) || Number(settings.max_covers_per_slot) || 0;
  const minStart = date === now.date ? (now.min < DAY_ROLL ? now.min + 1440 : now.min) + Number(cfg.min_notice_min || 0) : -1;
  const sameDay = (reservations || []).filter((r) => r.res_date === date);
  const out = [];
  for (const p of periodsFor(settings, date, closures)) {
    for (let m = p.start; m <= p.end - Math.max(step, Number(cfg.last_before_close_min) || 0); m += step) {
      if (m < minStart) continue;
      if (blockedAt(cfg, date, m)) continue;
      if (cap && peakCovers(sameDay, m, dur, step) + party > cap) continue;
      out.push(fromMin(m));
    }
  }
  return out;
}
