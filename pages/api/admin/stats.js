import { listVisits } from "../../../lib/store";
import { isAuthed } from "../../../lib/auth";

const LABELS = {
  "/": "Αρχική", "/katalogos": "Κατάλογος", "/istoria": "Η ιστορία μας", "/fotografies": "Φωτογραφίες",
  "/kritikes": "Κριτικές", "/kratisi": "Κράτηση & ωράριο", "/topothesia": "Πού θα μας βρείτε",
  "/paraggelia": "Παραγγελία", "/demo": "Demo εμφάνισης",
};

function athensDay(d) {
  return new Date(d).toLocaleDateString("en-CA", { timeZone: "Europe/Athens" });
}
function top(map, n = 8) {
  return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ k, v }));
}

export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  const days = Math.min(365, Math.max(1, parseInt(req.query.days || "30", 10) || 30));
  const since = new Date(Date.now() - days * 864e5);
  let rows;
  try {
    rows = await listVisits(since.toISOString());
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }

  const byDay = {};
  for (let i = days - 1; i >= 0; i--) byDay[athensDay(Date.now() - i * 864e5)] = { views: 0, visits: 0 };
  const pages = {}, refs = {}, devices = {}, hours = Array(24).fill(0);
  const today = athensDay(Date.now());
  const weekAgo = Date.now() - 7 * 864e5;
  const totals = { today: { views: 0, visits: 0 }, week: { views: 0, visits: 0 }, period: { views: rows.length, visits: 0 } };

  for (const r of rows) {
    const d = athensDay(r.ts);
    if (byDay[d]) { byDay[d].views++; if (r.entry) byDay[d].visits++; }
    const label = LABELS[r.path.split("?")[0]] || r.path;
    pages[label] = (pages[label] || 0) + 1;
    devices[r.device || "?"] = (devices[r.device || "?"] || 0) + 1;
    const h = parseInt(new Date(r.ts).toLocaleString("en-GB", { timeZone: "Europe/Athens", hour: "2-digit", hour12: false }), 10);
    if (!isNaN(h)) hours[h % 24]++;
    if (r.entry) {
      totals.period.visits++;
      refs[r.ref || "Απευθείας / QR"] = (refs[r.ref || "Απευθείας / QR"] || 0) + 1;
    }
    if (d === today) { totals.today.views++; if (r.entry) totals.today.visits++; }
    if (new Date(r.ts).getTime() >= weekAgo) { totals.week.views++; if (r.entry) totals.week.visits++; }
  }

  res.status(200).json({
    days,
    totals,
    daily: Object.entries(byDay).map(([day, v]) => ({ day, ...v })),
    pages: top(pages, 10),
    refs: top(refs, 10),
    devices: top(devices, 5),
    hours,
  });
}
