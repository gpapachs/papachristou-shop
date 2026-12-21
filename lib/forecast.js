// Πρόβλεψη παραγωγής / πωλήσεων ανά ημέρα.
// Ιστορικό: συγκεντρωτικά ανά ημέρα & είδος (εισαγωγή από backup FastOrder + POS όταν είναι live),
// σταθμισμένος μέσος όρος ίδιας ημέρας εβδομάδας, τάση τελευταίων 2 εβδομάδων, βροχή (μαθαίνει από το ιστορικό), αργίες.
import { db } from "./orders";
import { getMenu } from "./store";

const KEY = "fc_hist";
const LAT = 39.5556, LON = 21.7679; // Τρίκαλα
const dayOf = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/Athens" });
const hourOf = (iso) => Number(new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/Athens", hour: "2-digit", hour12: false })) % 24;
const wdOfDate = (d) => (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7; // 0 = Δευτέρα
const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const WD = ["Δευτέρα", "Τρίτη", "Τετάρτη", "Πέμπτη", "Παρασκευή", "Σάββατο", "Κυριακή"];

// ---- Αργίες (σταθερές + κινητές από το Ορθόδοξο Πάσχα) ----
function orthodoxEaster(y) {
  const a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
  const m = Math.floor((d + e + 114) / 31), day = ((d + e + 114) % 31) + 1; // Ιουλιανό
  const j = new Date(Date.UTC(y, m - 1, day)); j.setUTCDate(j.getUTCDate() + 13); // → Γρηγοριανό
  return j.toISOString().slice(0, 10);
}
export function holidayOf(d) {
  const y = Number(d.slice(0, 4)), md = d.slice(5);
  const fixed = { "01-01": "Πρωτοχρονιά", "01-06": "Θεοφάνεια", "03-25": "25η Μαρτίου", "05-01": "Πρωτομαγιά", "08-15": "Δεκαπενταύγουστος", "10-28": "28η Οκτωβρίου", "12-24": "Παραμονή Χριστουγέννων", "12-25": "Χριστούγεννα", "12-26": "Σύναξη Θεοτόκου", "12-31": "Παραμονή Πρωτοχρονιάς" };
  if (fixed[md]) return fixed[md];
  const E = orthodoxEaster(y);
  const mv = { [addDays(E, -48)]: "Καθαρά Δευτέρα", [addDays(E, -2)]: "Μεγάλη Παρασκευή", [addDays(E, -1)]: "Μεγάλο Σάββατο", [E]: "Πάσχα", [addDays(E, 1)]: "Δευτέρα του Πάσχα", [addDays(E, 50)]: "Αγίου Πνεύματος" };
  return mv[d] || null;
}

// ---- Αποθήκευση ιστορικού ----
export async function loadHist() {
  const s = await db();
  const { data } = await s.from("menu").select("data").eq("id", KEY).maybeSingle();
  const h = (data && data.data) || {};
  return { days: h.days || {}, names: h.names || {}, src: h.src || {}, conv: h.conv || {}, posFrom: h.posFrom || "" };
}
async function saveHist(h) {
  const s = await db();
  const { error } = await s.from("menu").upsert({ id: KEY, data: h, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  _cache = null;
}
export async function importDays({ days, names, src }) {
  if (!days || typeof days !== "object") throw new Error("Κενά δεδομένα.");
  const h = await loadHist();
  let n = 0;
  for (const [d, v] of Object.entries(days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !v || typeof v !== "object") continue;
    const p = {}; for (const [k, q] of Object.entries(v.p || {})) { const x = Number(q); if (x > 0) p[String(k).slice(0, 80)] = Math.round(x * 100) / 100; }
    h.days[d] = { p, n: Number(v.n) || 0, c: Number(v.c) || 0, h: Array.isArray(v.h) ? v.h.slice(0, 24).map(Number) : [], ch: v.ch && typeof v.ch === "object" ? v.ch : {} };
    n++;
  }
  for (const [k, nm] of Object.entries(names || {})) h.names[String(k).slice(0, 80)] = String(nm).slice(0, 80);
  if (src) h.src = { ...h.src, ...src };
  await saveHist(h);
  return { imported: n, total: Object.keys(h.days).length };
}
export async function setConv(conv) {
  const h = await loadHist();
  const out = {};
  for (const [k, v] of Object.entries(conv || {})) {
    const m = String((v && v.m) || "").trim().slice(0, 40), kg = Number(v && v.k);
    if (m && kg > 0 && kg < 50) out[String(k).slice(0, 80)] = { m, k: Math.round(kg * 1000) / 1000 };
  }
  h.conv = out; await saveHist(h); return { ok: true, n: Object.keys(out).length };
}
export async function setPosFrom(d) {
  const h = await loadHist();
  h.posFrom = /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) ? d : "";
  await saveHist(h); return { ok: true, posFrom: h.posFrom };
}

// ---- POS (μόνο από την ημερομηνία που ορίζεται — όσο είναι σε δοκιμές δεν μετράει) ----
async function posDays(fromDay) {
  if (!fromDay) return {};
  const s = await db();
  const fromIso = new Date(fromDay + "T00:00:00+02:00").toISOString();
  const rcs = [];
  for (let off = 0; off < 50000; off += 1000) {
    const { data, error } = await s.from("pos_receipts").select("ticket_id,total_cents,lines,created_at").gte("created_at", fromIso).order("id").range(off, off + 999);
    if (error) break;
    rcs.push(...(data || [])); if (!data || data.length < 1000) break;
  }
  const lineIds = [...new Set(rcs.flatMap((r) => (r.lines || []).map((l) => l.line_id)).filter(Boolean))];
  const itemOf = new Map();
  for (let i = 0; i < lineIds.length; i += 500) {
    const { data } = await s.from("pos_lines").select("id,item_id").in("id", lineIds.slice(i, i + 500));
    (data || []).forEach((l) => itemOf.set(l.id, l.item_id));
  }
  const days = {}; const seen = new Map();
  for (const r of rcs) {
    const d = dayOf(r.created_at);
    const x = days[d] || (days[d] = { p: {}, n: 0, c: 0, h: Array(24).fill(0), ch: {} });
    const sk = d + "|" + (r.ticket_id || r.created_at);
    if (!seen.has(sk)) { seen.set(sk, 1); x.n++; x.h[hourOf(r.created_at)]++; }
    x.c += r.total_cents || 0;
    for (const l of r.lines || []) { const id = itemOf.get(l.line_id) || "n:" + (l.name || "?"); x.p[id] = (x.p[id] || 0) + (Number(l.qty) || 0); }
  }
  return days;
}

// ---- Καιρός (Open-Meteo, χωρίς κλειδί) ----
let _wx = { at: 0, fc: null }, _arch = { key: "", data: null };
async function weatherForecast() {
  if (_wx.fc && Date.now() - _wx.at < 3 * 3600e3) return _wx.fc;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&daily=precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min,weathercode&timezone=Europe%2FAthens&forecast_days=16`;
    const j = await (await fetch(u, { signal: AbortSignal.timeout(6000) })).json();
    const out = {}; (j.daily && j.daily.time || []).forEach((d, i) => (out[d] = { rain: j.daily.precipitation_sum[i], prob: j.daily.precipitation_probability_max[i], tmax: j.daily.temperature_2m_max[i], tmin: j.daily.temperature_2m_min[i], code: j.daily.weathercode[i] }));
    _wx = { at: Date.now(), fc: out }; return out;
  } catch { return _wx.fc || {}; }
}
async function weatherArchive(from, to) {
  const key = from + to; if (_arch.key === key) return _arch.data;
  try {
    const u = `https://archive-api.open-meteo.com/v1/archive?latitude=${LAT}&longitude=${LON}&start_date=${from}&end_date=${to}&daily=precipitation_sum,temperature_2m_max&timezone=Europe%2FAthens`;
    const j = await (await fetch(u, { signal: AbortSignal.timeout(8000) })).json();
    const out = {}; (j.daily && j.daily.time || []).forEach((d, i) => (out[d] = { rain: j.daily.precipitation_sum[i], tmax: j.daily.temperature_2m_max[i] }));
    _arch = { key, data: out }; return out;
  } catch { return {}; }
}
const WXT = (c) => (c == null ? "" : c === 0 ? "☀️ Αίθριος" : c <= 3 ? "⛅ Συννεφιά" : c <= 48 ? "🌫 Ομίχλη" : c <= 67 ? "🌧 Βροχή" : c <= 77 ? "🌨 Χιόνι" : c <= 82 ? "🌦 Μπόρες" : "⛈ Καταιγίδα");
const RAINY = 2; // mm

// ---- Υπολογισμός ----
let _cache = null;
export async function forecast(target) {
  const today = dayOf(new Date().toISOString());
  const D = /^\d{4}-\d{2}-\d{2}$/.test(String(target || "")) ? target : addDays(today, 1);
  const h = await loadHist();
  const ck = D + "|" + today + "|" + Object.keys(h.days).length + "|" + JSON.stringify(h.src) + "|" + JSON.stringify(h.conv).length + "|" + h.posFrom;
  if (_cache && _cache.k === ck && Date.now() - _cache.at < 10 * 60e3) return _cache.v;

  const pos = await posDays(h.posFrom).catch(() => ({}));
  const days = { ...h.days };
  for (const [d, v] of Object.entries(pos)) {
    if (!days[d]) { days[d] = v; continue; }
    const m = { ...days[d], p: { ...days[d].p } }; for (const [k, q] of Object.entries(v.p)) m.p[k] = (m.p[k] || 0) + q;
    m.n += v.n; m.c += v.c; m.h = (m.h || Array(24).fill(0)).map((x, i) => x + (v.h[i] || 0)); days[d] = m;
  }
  const all = Object.keys(days).filter((d) => d < today && days[d].n > 0).sort(); // κλειστές μέρες (0 παραγγελίες) εκτός
  const menu = await getMenu().catch(() => ({ products: [], categories: [] }));
  const prod = {}; (menu.products || []).forEach((p) => (prod[p.id] = p));
  const catName = {}; (menu.categories || []).forEach((c) => (catName[c.id] = c.name));
  const nameOf = (k) => (prod[k] && prod[k].name) || h.names[k] || String(k).replace(/^(fo|n):/, "");

  const hol = holidayOf(D);
  const wd = hol ? 6 : wdOfDate(D); // αργία ≈ Κυριακή
  const base = (pred) => {
    const same = all.filter((d) => !holidayOf(d) && wdOfDate(d) === pred).reverse().slice(0, 6);
    return same.map((d, i) => ({ d, w: Math.pow(0.85, i) }));
  };
  const S = base(wd);
  const sumW = S.reduce((a, x) => a + x.w, 0);
  if (!S.length) {
    const v = { date: D, wd: WD[wdOfDate(D)], holiday: hol, empty: true, histDays: all.length, src: h.src, posFrom: h.posFrom };
    _cache = { k: ck, at: Date.now(), v }; return v;
  }
  const avg = (f) => S.reduce((a, x) => a + x.w * f(days[x.d]), 0) / sumW;

  // γραμμή βάσης ανά ημέρα εβδομάδας (για τάση & βροχή)
  const wdBase = {};
  for (let w = 0; w < 7; w++) { const L = all.filter((d) => !holidayOf(d) && wdOfDate(d) === w); wdBase[w] = L.length ? L.reduce((a, d) => a + days[d].n, 0) / L.length : 0; }
  const ratio = (d) => (wdBase[wdOfDate(d)] ? days[d].n / wdBase[wdOfDate(d)] : null);
  const last14 = all.filter((d) => d >= addDays(today, -14) && !holidayOf(d)).map(ratio).filter((x) => x != null);
  let trend = last14.length >= 5 ? last14.reduce((a, b) => a + b, 0) / last14.length : 1;
  trend = clamp(trend, 0.85, 1.15);

  // βροχή: μαθαίνει από το ιστορικό (χρειάζεται ≥3 βροχερές μέρες)
  const arch = all.length ? await weatherArchive(all[0], all[all.length - 1]) : {};
  const rainy = all.filter((d) => arch[d] && arch[d].rain >= RAINY && !holidayOf(d)).map(ratio).filter((x) => x != null);
  const rainEff = rainy.length >= 3 ? clamp(rainy.reduce((a, b) => a + b, 0) / rainy.length, 0.8, 1.25) : null;
  const wx = (await weatherForecast())[D] || null;
  const willRain = wx && (wx.rain >= RAINY || (wx.prob || 0) >= 70);
  const rainF = willRain && rainEff ? rainEff : 1;
  const F = trend * rainF;

  // ανά είδος
  const keys = new Set(S.flatMap((x) => Object.keys(days[x.d].p)));
  const items = [];
  for (const k of keys) {
    const vals = S.map((x) => days[x.d].p[k] || 0);
    const mu = avg((x) => x.p[k] || 0) * F;
    if (mu < 0.5) continue;
    const sd = Math.sqrt(vals.reduce((a, v) => a + Math.pow(v - vals.reduce((p, q) => p + q, 0) / vals.length, 2), 0) / vals.length) * F;
    const p = prod[k];
    items.push({ id: k, name: nameOf(k), cat: p ? catName[p.categoryId] || "" : "Από FastOrder", qty: Math.round(mu), lo: Math.max(0, Math.floor(mu - sd)), hi: Math.ceil(mu + sd), last: days[S[0].d].p[k] || 0 });
  }
  items.sort((a, b) => b.qty - a.qty);
  // υλικά (κιλά)
  const mats = {};
  for (const it of items) { const c = h.conv[it.id]; if (!c) continue; const m = mats[c.m] || (mats[c.m] = { name: c.m, kg: 0, lo: 0, hi: 0, items: [] }); m.kg += it.qty * c.k; m.lo += it.lo * c.k; m.hi += it.hi * c.k; m.items.push(it.name); }
  const hours = Array.from({ length: 24 }, (_, i) => Math.round(avg((x) => (x.h && x.h[i]) || 0) * F * 10) / 10);
  const v = {
    date: D, wd: WD[wdOfDate(D)], holiday: hol,
    orders: Math.round(avg((x) => x.n) * F), revenue: Math.round(avg((x) => x.c) * F),
    trend: Math.round(trend * 100) / 100, rainEff: rainEff && Math.round(rainEff * 100) / 100, rainDays: rainy.length, rainF: Math.round(rainF * 100) / 100,
    weather: wx ? { ...wx, txt: WXT(wx.code) } : null,
    basedOn: S.map((x) => ({ d: x.d, n: days[x.d].n })), histDays: all.length, from: all[0], to: all[all.length - 1],
    items, mats: Object.values(mats).map((m) => ({ ...m, kg: Math.round(m.kg * 10) / 10, lo: Math.round(m.lo * 10) / 10, hi: Math.round(m.hi * 10) / 10 })).sort((a, b) => b.kg - a.kg),
    hours, conv: h.conv, src: h.src, posFrom: h.posFrom,
  };
  _cache = { k: ck, at: Date.now(), v };
  return v;
}
