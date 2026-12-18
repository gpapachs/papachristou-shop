import { useEffect, useState } from "react";
import { preset, PRESETS } from "./Sales";

// Συνολικά στατιστικά: POS (ταμείο + κινητά) + site (online παραγγελίες). Μόνο για διαχειριστές.
const eur = (c) => ((c || 0) / 100).toLocaleString("el-GR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const eur0 = (c) => Math.round((c || 0) / 100).toLocaleString("el-GR") + " €";
const PAY = { cash: "Μετρητά", card: "Κάρτα", iris: "IRIS" };
const WD = ["Δευ", "Τρί", "Τετ", "Πέμ", "Παρ", "Σάβ", "Κυρ"];
const C = { pos: "#2563eb", site: "#ea580c" };
const PAL = ["#2563eb", "#16a34a", "#ea580c", "#7c3aed", "#db2777", "#0891b2", "#ca8a04", "#475569", "#dc2626"];

function Kpi({ label, value, sub, color }) {
  return <div className="sx-kpi" style={{ borderTopColor: color || "#334155" }}><small>{label}</small><b>{value}</b>{sub && <span>{sub}</span>}</div>;
}
function Bars({ rows, val = (r) => r.cents, label = (r) => r.label, fmt = eur, sub }) {
  const max = Math.max(1, ...rows.map(val));
  return <div className="sx-bars">{rows.map((r, i) => (
    <div key={i} className="sx-bar"><span className="l">{label(r)}</span><span className="t"><i style={{ width: (val(r) / max) * 100 + "%", background: r.color || PAL[i % PAL.length] }} /></span><span className="v">{fmt(val(r))}{sub ? <em>{sub(r)}</em> : null}</span></div>
  ))}</div>;
}
function Cols({ data, h = 140, label }) {
  const max = Math.max(1, ...data.map((d) => d.pos + d.site));
  return <div className="sx-cols" style={{ height: h + 34 }}>{data.map((d, i) => (
    <div key={i} className="c" title={`${label(d, i)} · POS ${eur(d.pos)} · Site ${eur(d.site)}`}>
      <div className="s" style={{ height: h }}><i style={{ height: (d.site / max) * h, background: C.site }} /><i style={{ height: (d.pos / max) * h, background: C.pos }} /></div>
      <small>{label(d, i)}</small>
    </div>
  ))}</div>;
}

export default function StatsHub() {
  const [rng, setRng] = useState(preset("today"));
  const [pk, setPk] = useState("today");
  const [p, setP] = useState(null), [w, setW] = useState(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const load = async (r = rng) => {
    const from = new Date(`${r.fd}T${r.ft || "00:00"}`), to = new Date(`${r.td}T${r.tt || "23:59"}`);
    const qs = `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
    setBusy(true); setErr("");
    try {
      const [a, b] = await Promise.all([fetch("/api/admin/pos-stats?" + qs), fetch("/api/admin/sales?" + qs)]);
      const ja = await a.json(), jb = await b.json();
      if (!a.ok) throw new Error(ja.error || "Σφάλμα POS"); if (!b.ok) throw new Error(jb.error || "Σφάλμα site");
      setP(ja); setW(jb);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);
  const pick = (k) => { const r = preset(k); setPk(k); setRng(r); load(r); };
  const set = (k, v) => { setPk(""); setRng({ ...rng, [k]: v }); };

  const ok = p && w;
  const posRev = ok ? p.totals.revenue : 0, siteRev = ok ? w.totals.revenue : 0, all = posRev + siteRev;
  const chans = ok ? [...p.channels.map((c) => ({ ...c, label: "POS · " + c.label })), ...Object.entries(w.channels).filter(([, v]) => v.cents > 0).map(([k, v]) => ({ label: "Site · " + (k === "delivery" ? "Διανομή" : "Παραλαβή"), cents: v.cents, n: v.orders - v.cancelled, color: C.site }))].sort((a, b) => b.cents - a.cents) : [];
  const payMap = {};
  if (ok) { p.payments.forEach((x) => { payMap[x.k] = (payMap[x.k] || 0) + x.cents; }); Object.entries(w.payments).forEach(([k, v]) => { payMap[k] = (payMap[k] || 0) + (v.cents || 0); }); }
  const hours = ok ? p.hours.map((h, i) => ({ pos: h.cents, site: (w.hours[i] || {}).cents || 0 })) : [];
  const firstH = hours.findIndex((h) => h.pos + h.site > 0), lastH = 23 - [...hours].reverse().findIndex((h) => h.pos + h.site > 0);
  const hrs = firstH >= 0 ? hours.slice(firstH, lastH + 1).map((h, i) => ({ ...h, hr: firstH + i })) : [];
  const dayKeys = ok ? [...new Set([...p.days.map((d) => d.day), ...w.days.map((d) => d.day)])].sort() : [];
  const days = dayKeys.map((k) => ({ k, pos: (p.days.find((d) => d.day === k) || {}).cents || 0, site: (w.days.find((d) => d.day === k) || {}).cents || 0 }));
  const prodMap = {};
  if (ok) { p.products.forEach((x) => { const o = prodMap[x.name] || (prodMap[x.name] = { name: x.name, qty: 0, cents: 0, pos: 0, site: 0 }); o.qty += x.qty; o.cents += x.cents; o.pos += x.qty; }); w.products.forEach((x) => { const o = prodMap[x.name] || (prodMap[x.name] = { name: x.name, qty: 0, cents: 0, pos: 0, site: 0 }); o.qty += x.qty; o.cents += x.cents; o.site += x.qty; }); }
  const prods = Object.values(prodMap).sort((a, b) => b.cents - a.cents).slice(0, 25);

  return (
    <div className="adm-stack sx">
      <style>{`
.sx{min-width:0;overflow-x:hidden}.sx-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,46%),1fr));gap:10px}
.sx-kpi{background:#fff;border:1px solid #e5e7eb;border-top:4px solid;border-radius:12px;padding:10px 12px;display:grid;gap:2px}
.sx-kpi small{color:#6b7280;font-size:12px;font-weight:700}.sx-kpi b{font-size:22px}.sx-kpi span{font-size:12px;color:#6b7280}
.sx-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr));gap:12px}.sx .adm-card{min-width:0;overflow-x:auto}
.sx-bars{display:grid;gap:6px}.sx-bar{display:grid;grid-template-columns:minmax(90px,36%) minmax(40px,1fr) auto;gap:8px;align-items:center;font-size:13px}
.sx-bar .l{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}.sx-bar .t{background:#f1f5f9;border-radius:6px;height:14px;overflow:hidden}.sx-bar .t i{display:block;height:100%;border-radius:6px}
.sx-bar .v{font-weight:800;font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}.sx-bar .v em{font-style:normal;font-weight:500;color:#6b7280;margin-left:6px;font-size:12px}
.sx-cols{display:flex;align-items:flex-end;gap:3px;overflow-x:auto;padding-top:6px}.sx-cols .c{flex:1;min-width:16px;display:grid;justify-items:center;gap:4px}
.sx-cols .s{display:flex;flex-direction:column-reverse;justify-content:flex-start;width:100%;max-width:34px}.sx-cols .s i{display:block;width:100%}.sx-cols .s i:first-child{border-radius:0 0 4px 4px}.sx-cols .s i:last-child{border-radius:4px 4px 0 0}
.sx-cols small{font-size:10.5px;color:#6b7280;white-space:nowrap}
.sx-leg{display:flex;gap:14px;font-size:12.5px;margin:4px 0 8px}.sx-leg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
.sx table{width:100%;border-collapse:collapse;font-size:13px}.sx th,.sx td{padding:6px 8px;border-bottom:1px solid #f1f5f9;text-align:left}.sx td.n,.sx th.n{text-align:right;font-variant-numeric:tabular-nums}
.sx tr:nth-child(even) td{background:#f8fafc}`}</style>
      <section className="adm-card">
        <h2 className="adm-h2">📈 Στατιστικά POS + Site</h2>
        <p className="adm-sub2">Ταμείο & κινητά (αποδείξεις) μαζί με τις online παραγγελίες του site. Μόνο για διαχειριστές.</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {PRESETS.map(([k, l]) => <button key={k} className={"adm-btn sm" + (pk === k ? "" : " ghost")} onClick={() => pick(k)}>{l}</button>)}
          <input className="adm-in" type="date" value={rng.fd} onChange={(e) => set("fd", e.target.value)} style={{ width: 150 }} />
          <span>→</span>
          <input className="adm-in" type="date" value={rng.td} onChange={(e) => set("td", e.target.value)} style={{ width: 150 }} />
          <button className="adm-btn sm" disabled={busy} onClick={() => load()}>{busy ? "…" : "Εμφάνιση"}</button>
        </div>
        {err && <p style={{ color: "#b91c1c" }}>{err}</p>}
      </section>

      {ok && <>
        <div className="sx-kpis">
          <Kpi label="Σύνολο τζίρου" value={eur0(all)} sub={`POS ${all ? Math.round((posRev / all) * 100) : 0}% · Site ${all ? Math.round((siteRev / all) * 100) : 0}%`} color="#0f172a" />
          <Kpi label="POS (ταμείο + κινητά)" value={eur0(posRev)} sub={`${p.totals.tickets} παραγγελίες · ${p.totals.receipts} αποδείξεις`} color={C.pos} />
          <Kpi label="Site (online)" value={eur0(siteRev)} sub={`${w.totals.live} παραγγελίες · ${w.totals.cancelled} ακυρ.`} color={C.site} />
          <Kpi label="Μέση παραγγελία POS" value={eur(p.totals.avg)} sub={`Site: ${eur(w.totals.avg)}`} color="#16a34a" />
          <Kpi label="Άτομα (τραπέζια)" value={p.totals.covers || "—"} sub={p.totals.covers ? `${eur(p.totals.perCover)} / άτομο` : "όταν δηλώνονται άτομα"} color="#7c3aed" />
          <Kpi label="Μέση διάρκεια τραπεζιού" value={p.totals.avgTableMin ? p.totals.avgTableMin + "′" : "—"} sub={`${p.totals.items} είδη POS`} color="#ca8a04" />
        </div>

        <div className="sx-grid">
          <section className="adm-card"><h3 className="adm-h3">Κανάλια</h3><Bars rows={chans} sub={(r) => `${r.n}`} /></section>
          <section className="adm-card"><h3 className="adm-h3">Τρόπος πληρωμής</h3><Bars rows={Object.entries(payMap).map(([k, c]) => ({ label: PAY[k] || k, cents: c })).sort((a, b) => b.cents - a.cents)} /></section>
        </div>

        <section className="adm-card">
          <h3 className="adm-h3">Ανά ώρα</h3>
          <div className="sx-leg"><span><i style={{ background: C.pos }} />POS</span><span><i style={{ background: C.site }} />Site</span></div>
          {hrs.length ? <Cols data={hrs} label={(d) => String(d.hr).padStart(2, "0")} /> : <p className="adm-sub2">Καμία πώληση.</p>}
        </section>
        {days.length > 1 && <section className="adm-card"><h3 className="adm-h3">Ανά ημέρα</h3><Cols data={days} label={(d) => d.k.slice(8) + "/" + d.k.slice(5, 7)} /></section>}

        <div className="sx-grid">
          <section className="adm-card"><h3 className="adm-h3">Ημέρα εβδομάδας (POS)</h3><Bars rows={p.wdays.map((d, i) => ({ label: WD[i], cents: d.cents, n: d.n }))} /></section>
          <section className="adm-card"><h3 className="adm-h3">Κατηγορίες (POS)</h3><Bars rows={p.categories.slice(0, 12).map((c) => ({ label: c.name, cents: c.cents, qty: c.qty }))} sub={(r) => r.qty + " τμχ"} /></section>
        </div>

        <div className="sx-grid">
          <section className="adm-card">
            <h3 className="adm-h3">Σερβιτόροι / χρήστες (POS)</h3>
            <table><thead><tr><th>Χρήστης</th><th className="n">Παραγγελίες</th><th className="n">Αποδείξεις</th><th className="n">Τζίρος</th><th className="n">Μέση</th></tr></thead>
              <tbody>{p.waiters.map((x) => <tr key={x.name}><td>{x.name}</td><td className="n">{x.tickets}</td><td className="n">{x.n}</td><td className="n">{eur(x.cents)}</td><td className="n">{eur(x.tickets ? Math.round(x.cents / x.tickets) : 0)}</td></tr>)}</tbody></table>
          </section>
          <section className="adm-card">
            <h3 className="adm-h3">Κορυφαία είδη (POS + Site)</h3>
            <table><thead><tr><th>Είδος</th><th className="n">POS</th><th className="n">Site</th><th className="n">Τζίρος</th></tr></thead>
              <tbody>{prods.map((x) => <tr key={x.name}><td>{x.name}</td><td className="n">{x.pos || ""}</td><td className="n">{x.site || ""}</td><td className="n">{eur(x.cents)}</td></tr>)}</tbody></table>
          </section>
        </div>
        <p className="adm-sub2" style={{ fontSize: 12 }}>Το POS μετρά από τις αποδείξεις που κόπηκαν στο διάστημα (μαζί με όσες κόπηκαν σε λειτουργία δοκιμών). Το site μετρά τις παραγγελίες εκτός ακυρωμένων και δοκιμαστικών.</p>
      </>}
    </div>
  );
}
