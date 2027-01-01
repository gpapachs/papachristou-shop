// Στατιστικά τραπεζιών από backup FastOrder (orders / order_items / order_payments / tables / areas).
// Καθαρή συνάρτηση: τρέχει στον browser (admin) και σε node. Κουβέρ = Ψωμί + Πίτα (κατηγορία «Κουβέρ»).

const WD = ["Δευ", "Τρι", "Τετ", "Πεμ", "Παρ", "Σαβ", "Κυρ"];
const H0 = 11, H1 = 25; // 11:00 → 01:00
const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Athens", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
// τοπική ώρα Αθήνας ως «ψευδο-UTC» ms (για εύκολες πράξεις ημέρας/ώρας)
function loc(iso) {
  const p = {}; for (const x of fmt.formatToParts(new Date(iso))) p[x.type] = x.value;
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
}
const DAY = 86400000, HR = 3600000, MIN = 60000;
const sday = (t) => Math.floor((t - 5 * HR) / DAY) * DAY; // πριν τις 05:00 ανήκει στην προηγούμενη μέρα
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const wd = (t) => (new Date(t).getUTCDay() + 6) % 7;
const hhmm = (t) => new Date(t).toISOString().slice(11, 16);
const med = (v) => { if (!v.length) return null; const a = [...v].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const mean = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const q = (v, p) => { if (!v.length) return null; const a = [...v].sort((x, y) => x - y); return r1(a[Math.min(a.length - 1, Math.floor(a.length * p))]); };
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
const rd = (x) => (x == null ? null : Math.round(x));

export function computeTableStats({ orders, items, payments, tables: T, areas: A, products }) {
  const area = {}; (A || []).forEach((a) => (area[a.id] = a.name_el || a.name));
  const tables = {};
  for (const t of T || []) if (t.is_active) tables[t.id] = { id: t.id, name: t.table_number, area: area[t.area_id] || "", seats: t.seats || 4 };
  // κουβέρ: Ψωμί / Πίτα της κατηγορίας με όνομα «Κουβέρ»
  const kouverIds = new Set((products || []).filter((p) => /^(ψωμ|πιτα|πίτα)/i.test(String(p.name_el || p.name || "").trim()) && (p.price || 0) < 3).map((p) => p.id));
  const tb = new Map();
  for (const o of orders || []) if (o.table_id && o.status === "completed" && !o.deleted) tb.set(o.id, o);
  const P = new Map();
  for (const p of payments || []) if (tb.has(p.order_id)) { const t = loc(p.created_at); P.set(p.order_id, Math.max(P.get(p.order_id) || 0, t)); }
  const COV = new Map();
  for (const i of items || []) if (tb.has(i.order_id) && !i.is_cancelled && kouverIds.has(i.product_id)) COV.set(i.order_id, (COV.get(i.order_id) || 0) + (Number(i.quantity) || 0));

  const sess = [];
  for (const [oid, x] of tb) {
    const t = tables[x.table_id]; if (!t) continue;
    const st = loc(x.created_at), en = P.get(oid) || loc(x.updated_at);
    const dur = (en - st) / MIN;
    if (dur < 3 || dur > 360) continue;
    const c = Math.round(COV.get(oid) || 0);
    sess.push({ t: x.table_id, st, en, dur, cov: c > 0 ? c : null, amt: Number(x.total_amount) || 0, day: sday(st) });
  }
  if (!sess.length) throw new Error("Δεν βρέθηκαν ολοκληρωμένες παραγγελίες τραπεζιών.");
  sess.sort((a, b) => a.st - b.st);
  const days = [...new Set(sess.map((s) => s.day))].sort((a, b) => a - b);
  const use = {}; sess.forEach((s) => (use[s.t] = (use[s.t] || 0) + 1));
  const REG = new Set(Object.keys(tables).map(Number).filter((id) => (use[id] || 0) >= Math.max(5, days.length * 0.35)));
  const ntab = REG.size || Object.keys(tables).length;
  const nseat = [...REG].reduce((a, id) => a + tables[id].seats, 0) || 1;
  const covs = sess.filter((s) => s.cov).map((s) => s.cov);
  const medCov = med(covs) || 2;
  const cv = (s) => s.cov || medCov;

  const occ = new Map(); // day|h -> [tableMin, seatMin, starts]
  const O = (d, h) => { const k = d + "|" + h; let v = occ.get(k); if (!v) occ.set(k, (v = [0, 0, 0])); return v; };
  for (const s of sess) {
    const inReg = REG.has(s.t);
    for (let h = H0; h < H1; h++) {
      const a = s.day + h * HR, b = a + HR;
      const ov = (Math.min(b, s.en) - Math.max(a, s.st)) / MIN;
      if (ov > 0 && inReg) { const v = O(s.day, h); v[0] += ov; v[1] += ov * Math.min(cv(s), tables[s.t].seats * 2); }
    }
    const hs = Math.max(H0, Math.min(H1 - 1, Math.floor((s.st - s.day) / HR))); O(s.day, hs)[2]++;
  }
  const cnt = [0, 0, 0, 0, 0, 0, 0]; days.forEach((d) => cnt[wd(d)]++);
  const mkHeat = (dl) => {
    const heat = [];
    for (let w = 0; w < 7; w++) {
      const row = [];
      const ds = dl.filter((d) => wd(d) === w);
      for (let h = H0; h < H1; h++) {
        if (!ds.length) { row.push(null); continue; }
        const vs = ds.map((d) => occ.get(d + "|" + h) || [0, 0, 0]);
        const tm = mean(vs.map((v) => v[0])), sm = mean(vs.map((v) => v[1])), n = mean(vs.map((v) => v[2]));
        row.push({ t: r1((tm / (ntab * 60)) * 100), s: r1((sm / (nseat * 60)) * 100), n: r1(n), avgTables: r1(tm / 60) });
      }
      heat.push(row);
    }
    return heat;
  };
  const heat = mkHeat(days);
  const last = days[days.length - 1];
  const heatRecent = mkHeat(days.filter((d) => d > last - 28 * DAY));
  const concurrent = (at) => { let n = 0; for (const s of sess) if (REG.has(s.t) && s.st <= at && at < s.en) n++; return n; };
  const daily = days.map((d) => {
    const ss = sess.filter((s) => s.day === d);
    const ev = []; ss.forEach((s) => { ev.push([s.st, 1, cv(s)]); ev.push([s.en, -1, -cv(s)]); });
    ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let cur = 0, curc = 0, pk = 0, pkc = 0, pkt = null;
    for (const [t, dl, c] of ev) { cur += dl; curc += c; if (cur > pk) { pk = cur; pkt = t; } pkc = Math.max(pkc, curc); }
    const svc = []; for (let h = 12; h < 24; h++) svc.push(occ.get(d + "|" + h) || [0, 0, 0]);
    return { d: iso(d), wd: WD[wd(d)], n: ss.length, cov: rd(ss.reduce((a, s) => a + cv(s), 0)), amt: r2(ss.reduce((a, s) => a + s.amt, 0)),
      peak: pk, peakAt: pkt ? hhmm(pkt) : null, peakCov: rd(pkc), tHours: r1(ss.reduce((a, s) => a + s.dur, 0) / 60),
      occ: r1((svc.reduce((a, v) => a + v[0], 0) / (ntab * 60 * 12)) * 100), seat: r1((svc.reduce((a, v) => a + v[1], 0) / (nseat * 60 * 12)) * 100),
      medDur: rd(med(ss.map((s) => s.dur))) };
  });
  const tablesStats = Object.values(tables).map((t) => {
    const ss = sess.filter((s) => s.t === t.id);
    if (!ss.length) return { ...t, n: 0, reg: false };
    const kc = ss.filter((s) => s.cov).map((s) => s.cov);
    return { ...t, n: ss.length, medDur: rd(med(ss.map((s) => s.dur))), avgCov: kc.length ? r1(mean(kc)) : null,
      fill: kc.length ? rd(mean(kc.map((c) => Math.min(c / t.seats, 2))) * 100) : null, hours: r1(ss.reduce((a, s) => a + s.dur, 0) / 60),
      amt: r2(ss.reduce((a, s) => a + s.amt, 0)), perDay: r2(ss.length / days.length),
      occ: r1((ss.reduce((a, s) => a + s.dur, 0) / (days.length * 12 * 60)) * 100), reg: REG.has(t.id) };
  }).sort((a, b) => b.n - a.n);
  const ps = {}; sess.forEach((s) => { if (s.cov) { const k = Math.min(s.cov, 10); (ps[k] = ps[k] || []).push(s); } });
  const party = Object.keys(ps).map(Number).sort((a, b) => a - b).map((k) => { const v = ps[k]; return { cov: k, label: k < 10 ? String(k) : "10+", n: v.length, medDur: rd(med(v.map((s) => s.dur))), avgAmt: r2(mean(v.map((s) => s.amt))), perCov: r2(mean(v.map((s) => s.amt / s.cov))) }; });
  const fill = {};
  for (const s of sess) if (s.cov) { const r = s.cov / tables[s.t].seats; const k = r < 0.5 ? "<50%" : r < 0.75 ? "50-74%" : r < 1 ? "75-99%" : r === 1 ? "100%" : ">100%"; fill[k] = (fill[k] || 0) + 1; }
  const byt = {}; sess.forEach((s) => (byt[s.t + "|" + s.day] = byt[s.t + "|" + s.day] || []).push(s));
  const gaps = [], gapsBusy = [];
  for (const v of Object.values(byt)) {
    v.sort((a, b) => a.st - b.st);
    for (let i = 1; i < v.length; i++) {
      let g = (v[i].st - v[i - 1].en) / MIN;
      if (g >= -2 && g <= 90) { g = Math.max(0, g); gaps.push(g); if (REG.has(v[i].t) && concurrent(v[i - 1].en) >= 0.8 * ntab) gapsBusy.push(g); }
    }
  }
  const bk = (v) => Object.fromEntries([["0–5′", 0, 5], ["5–10′", 5, 10], ["10–15′", 10, 15], ["15–30′", 15, 30], ["30–60′", 30, 60], ["60–90′", 60, 91]].map(([l, lo, hi]) => [l, v.filter((g) => g >= lo && g < hi).length]));
  const durB = Object.fromEntries([["<30′", 0, 30], ["30–45′", 30, 45], ["45–60′", 45, 60], ["60–90′", 60, 90], ["90–120′", 90, 120], [">2ω", 120, 999]].map(([l, lo, hi]) => [l, sess.filter((s) => s.dur >= lo && s.dur < hi).length]));
  const byWd = WD.map((name, w) => { const v = sess.filter((s) => wd(s.day) === w); const c = Math.max(cnt[w], 1);
    return { wd: name, days: cnt[w], n: r1(v.length / c), medDur: v.length ? rd(med(v.map((s) => s.dur))) : null, cov: rd(v.reduce((a, s) => a + cv(s), 0) / c), amt: rd(v.reduce((a, s) => a + s.amt, 0) / c) }; });
  const byHr = [];
  for (let h = H0; h < H1; h++) { const v = sess.filter((s) => Math.floor((s.st - s.day) / HR) === h).map((s) => s.dur); if (v.length) byHr.push({ h: h % 24, n: v.length, medDur: rd(med(v)) }); }
  const amtAll = sess.reduce((a, s) => a + s.amt, 0);
  return {
    source: "FastOrder backup", generated: new Date().toISOString(), from: iso(days[0]), to: iso(days[days.length - 1]),
    days: days.length, tables: ntab, seats: nseat, allTables: Object.keys(tables).length, regular: [...REG].map((id) => tables[id].name).sort(),
    sessions: sess.length, withCov: covs.length, medCov,
    sum: { cov: rd(sess.reduce((a, s) => a + cv(s), 0)), amt: r2(amtAll), medDur: rd(med(sess.map((s) => s.dur))), avgDur: rd(mean(sess.map((s) => s.dur))),
      avgParty: r2(mean(covs)), perCov: r2(sess.filter((s) => s.cov).reduce((a, s) => a + s.amt, 0) / Math.max(1, covs.reduce((a, b) => a + b, 0))),
      perSess: r2(amtAll / sess.length), turns: r2(sess.length / days.length / ntab), occ: r1(mean(daily.map((d) => d.occ))), seat: r1(mean(daily.map((d) => d.seat))),
      peakAvg: r1(mean(daily.map((d) => d.peak))) },
    hours: Array.from({ length: H1 - H0 }, (_, i) => (H0 + i) % 24), heat, heatRecent, daily, tablesStats, party, fill,
    gaps: { n: gaps.length, med: q(gaps, 0.5), p25: q(gaps, 0.25), p75: q(gaps, 0.75), b: bk(gaps), busyN: gapsBusy.length, busyMed: q(gapsBusy, 0.5), busyP25: q(gapsBusy, 0.25), busyP75: q(gapsBusy, 0.75), busyB: bk(gapsBusy) },
    durB, byWd, byHr,
  };
}
