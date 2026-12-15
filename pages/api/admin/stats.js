import { listVisits } from "../../../lib/store";
import { isAuthed } from "../../../lib/auth";

const LABELS = {
  "/": "Αρχική", "/katalogos": "Κατάλογος", "/istoria": "Η ιστορία μας", "/fotografies": "Φωτογραφίες",
  "/kritikes": "Κριτικές", "/kratisi": "Online κράτηση", "/topothesia": "Πού θα μας βρείτε",
  "/paraggelia": "Παραγγελία", "/demo": "Demo εμφάνισης",
};

// Πηγή επίσκεψης: site που έστειλε τον επισκέπτη, αλλιώς QR (το QR στα σουπλά ανοίγει το /menu) ή απευθείας
const SRC_QR = "📷 QR (σουπλά)", SRC_DIRECT = "Απευθείας (πληκτρολόγησε / σελιδοδείκτης)";
const srcOf = (r) => r.ref || (r.path.split("?")[0] === "/menu" ? SRC_QR : SRC_DIRECT);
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

  // device = τύπος|λειτουργικό|browser|μοντέλο|επίσκεψη|προσωπικό|πλάτος (παλιές εγγραφές: μόνο τύπος)
  const dev = (s) => { const [type, os, br, model, sid, staff, w] = String(s || "?").split("|"); return { type: type || "?", os: os || "", br: br || "", model: model || "", sid: sid || "", staff: staff === "1", w: +w || 0 }; };
  const all = rows.map((r) => ({ ...r, d: dev(r.device) }));
  const staffViews = all.filter((r) => r.d.staff).length;
  // Αναλυτικές επισκέψεις: ομαδοποίηση ανά αριθμό επίσκεψης (ή ανά είσοδο για παλιές εγγραφές)
  const sess = [];
  const bySid = {};
  let cur = null;
  for (const r of all) {
    const key = r.d.sid ? "s:" + r.d.sid : null;
    let v = key ? bySid[key] : (r.entry ? null : cur);
    if (!v || (new Date(r.ts) - new Date(v.last)) > 2 * 3600e3) {
      v = { at: r.ts, last: r.ts, ref: r.ref || "", src: srcOf(r), type: r.d.type, os: r.d.os, br: r.d.br, model: r.d.model, w: r.d.w, staff: r.d.staff, lang: r.lang, pages: [] };
      sess.push(v); if (key) bySid[key] = v;
    }
    if (!key) cur = v;
    v.last = r.ts;
    const label = LABELS[r.path.split("?")[0]] || r.path;
    if (v.pages[v.pages.length - 1] !== label) v.pages.push(label);
  }
  rows = all.filter((r) => !r.d.staff);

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
    devices[r.d.type] = (devices[r.d.type] || 0) + 1;
    const h = parseInt(new Date(r.ts).toLocaleString("en-GB", { timeZone: "Europe/Athens", hour: "2-digit", hour12: false }), 10);
    if (!isNaN(h)) hours[h % 24]++;
    if (r.entry) {
      totals.period.visits++;
      refs[srcOf(r)] = (refs[srcOf(r)] || 0) + 1;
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
    staff_views: staffViews,
    sessions: sess.reverse().slice(0, 400).map((v) => ({ ...v, dur_s: Math.round((new Date(v.last) - new Date(v.at)) / 1000) })),
  });
}
