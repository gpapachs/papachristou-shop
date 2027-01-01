import { useEffect, useMemo, useState } from "react";
import { computeTableStats } from "../../lib/tableStats";

const eur = (v) => (Number(v || 0)).toLocaleString("el-GR", { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + " €";
const eur2 = (v) => (Number(v || 0)).toLocaleString("el-GR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const num = (v, d = 0) => (v == null ? "–" : Number(v).toLocaleString("el-GR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const fmtD = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("el-GR", { day: "numeric", month: "short" });
const WDL = ["Δευτέρα", "Τρίτη", "Τετάρτη", "Πέμπτη", "Παρασκευή", "Σάββατο", "Κυριακή"];
const NEED = ["orders.json", "order_items.json", "order_payments.json", "tables.json", "areas.json", "products.json"];

// χρώμα θερμότητας 0..100
function heatBg(v, max) {
  if (v == null) return "#f8fafc";
  const x = Math.max(0, Math.min(1, v / (max || 100)));
  const h = 140 - 140 * x; // πράσινο → κόκκινο
  return `hsl(${h} 75% ${92 - x * 45}%)`;
}

function Bars({ data, color = "#2563eb", unit = "" }) {
  const max = Math.max(1, ...Object.values(data));
  const tot = Object.values(data).reduce((a, b) => a + b, 0) || 1;
  return (
    <div className="ts-bars">
      {Object.entries(data).map(([k, v]) => (
        <div key={k} className="ts-bar">
          <span className="l">{k}</span>
          <span className="tr"><i style={{ width: (v / max) * 100 + "%", background: color }} /></span>
          <span className="v">{v}{unit} <small>{Math.round((v / tot) * 100)}%</small></span>
        </div>
      ))}
    </div>
  );
}

export default function TableStats() {
  const [st, setSt] = useState(undefined);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [metric, setMetric] = useState("t");
  const [per, setPer] = useState("recent");
  const [sortT, setSortT] = useState("n");
  const [showAllT, setShowAllT] = useState(false);
  const [showDays, setShowDays] = useState(14);

  const load = () => fetch("/api/admin/tablestats").then((r) => r.json()).then((j) => { if (j.error) throw new Error(j.error); setSt(j.stats); }).catch((e) => { setErr(e.message); setSt(null); });
  useEffect(() => { load(); }, []);

  async function upload(fl) {
    setErr(""); setBusy("Διαβάζω το backup…");
    try {
      const files = [...fl];
      const get = (n) => files.find((f) => f.name.toLowerCase() === n);
      const miss = NEED.filter((n) => !get(n));
      if (miss.length) throw new Error("Λείπουν αρχεία: " + miss.join(", ") + ". Διάλεξε και τα 6 αρχεία από τον φάκελο του backup (Ctrl+κλικ).");
      const rd = async (n) => JSON.parse(await get(n).text());
      const [orders, items, payments, tables, areas, products] = [await rd("orders.json"), await rd("order_items.json"), await rd("order_payments.json"), await rd("tables.json"), await rd("areas.json"), await rd("products.json")];
      setBusy("Υπολογίζω…");
      await new Promise((r) => setTimeout(r, 30));
      const s = computeTableStats({ orders, items, payments, tables, areas, products });
      setBusy("Αποθηκεύω…");
      const r = await fetch("/api/admin/tablestats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", stats: s }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Σφάλμα " + r.status);
      setSt(s);
    } catch (e) { setErr(e.message || String(e)); }
    setBusy("");
  }

  const H = st ? (per === "recent" && st.heatRecent ? st.heatRecent : st.heat) : [];
  const hmax = useMemo(() => {
    if (!st) return 100;
    let m = 0; H.forEach((r) => r.forEach((c) => { if (c) m = Math.max(m, c[metric] || 0); }));
    return metric === "n" || metric === "avgTables" ? m || 1 : Math.max(60, m);
  }, [st, H, metric]);
  const tbls = useMemo(() => {
    if (!st) return [];
    const l = st.tablesStats.filter((t) => showAllT || t.reg);
    return [...l].sort((a, b) => (sortT === "name" ? String(a.name).localeCompare(String(b.name), "el", { numeric: true }) : (b[sortT] || 0) - (a[sortT] || 0)));
  }, [st, sortT, showAllT]);

  const picker = (
    <label className="ts-b up">
      📂 {st ? "Νέο backup (ενημέρωση)" : "Ανέβασε backup FastOrder"}
      <input type="file" accept=".json" multiple style={{ display: "none" }} onChange={(e) => e.target.files.length && upload(e.target.files)} />
    </label>
  );

  if (st === undefined) return <div className="ts-wrap"><div className="ts-card">Φόρτωση…</div><style dangerouslySetInnerHTML={{ __html: css }} /></div>;
  if (!st) return (
    <div className="ts-wrap">
      <div className="ts-card">
        <h3>🪑 Στατιστικά τραπεζιών</h3>
        <p className="ts-hint">Διάλεξε από τον φάκελο του backup του FastOrder τα αρχεία: {NEED.join(", ")}. Ο υπολογισμός γίνεται στον browser· στον server αποθηκεύονται μόνο τα συγκεντρωτικά (όχι πελάτες).</p>
        {picker}{busy && <p>{busy}</p>}{err && <p className="ts-err">{err}</p>}
      </div>
      <style dangerouslySetInnerHTML={{ __html: css }} />
    </div>
  );

  const S = st.sum, G = st.gaps;
  const dailyRev = [...st.daily].reverse();
  return (
    <div className="ts-wrap">
      <div className="ts-top">
        <div>
          <h3>🪑 Στατιστικά τραπεζιών</h3>
          <div className="ts-hint">{fmtD(st.from)} – {fmtD(st.to)} · {st.days} ημέρες · {num(st.sessions)} τραπέζια (παρέες) · πηγή: {st.source}</div>
        </div>
        <div className="ts-acts">{picker}</div>
      </div>
      {busy && <div className="ts-card">{busy}</div>}
      {err && <div className="ts-err">{err}</div>}

      <div className="ts-kpis">
        <div className="ts-k"><b>{num(S.medDur)}′</b><span>Διάρκεια παραμονής (διάμεσος)</span><small>μέσος όρος {num(S.avgDur)}′</small></div>
        <div className="ts-k"><b>{num(S.avgParty, 1)}</b><span>Άτομα ανά τραπέζι</span><small>από κουβέρ · {num(S.cov)} άτομα σύνολο</small></div>
        <div className="ts-k"><b>{eur2(S.perCov)}</b><span>Ανά άτομο</span><small>{eur2(S.perSess)} ανά τραπέζι</small></div>
        <div className="ts-k"><b>{num(S.turns, 2)}</b><span>Γυρίσματα / τραπέζι / ημέρα</span><small>{num(st.sessions / st.days, 1)} τραπέζια την ημέρα</small></div>
        <div className="ts-k"><b>{num(S.peakAvg, 1)}<small> / {st.tables}</small></b><span>Μέση αιχμή (ταυτόχρονα γεμάτα)</span><small>{st.seats} θέσεις στα {st.tables} τραπέζια σε χρήση</small></div>
        <div className="ts-k"><b>{num(G.busyMed ?? G.med)}′</b><span>Χρόνος αλλαγής τραπεζιού</span><small>στην αιχμή · γενικά {num(G.med)}′</small></div>
      </div>

      <div className="ts-card">
        <div className="ts-row">
          <h4>Πληρότητα ανά ημέρα & ώρα</h4>
          <div className="ts-seg">
            {[["t", "Τραπέζια %"], ["s", "Θέσεις %"], ["avgTables", "Γεμάτα τραπέζια"], ["n", "Αφίξεις"]].map(([k, l]) => <button key={k} className={metric === k ? "on" : ""} onClick={() => setMetric(k)}>{l}</button>)}
          </div>
          <div className="ts-seg">
            {[["recent", "Τελευταίες 4 εβδ."], ["all", "Όλη η περίοδος"]].map(([k, l]) => <button key={k} className={per === k ? "on" : ""} onClick={() => setPer(k)}>{l}</button>)}
          </div>
        </div>
        <div className="ts-heat" style={{ gridTemplateColumns: `90px repeat(${st.hours.length}, minmax(34px,1fr))` }}>
          <span />
          {st.hours.map((h) => <span key={h} className="hh">{String(h).padStart(2, "0")}</span>)}
          {H.map((row, w) => (
            <div key={w} style={{ display: "contents" }}>
              <span className="wd">{WDL[w]}</span>
              {row.map((c, i) => (
                <span key={i} className="cell" style={{ background: heatBg(c && c[metric], hmax) }} title={c ? `${WDL[w]} ${st.hours[i]}:00 · τραπέζια ${c.t}% · θέσεις ${c.s}% · ${c.avgTables} γεμάτα κατά μέσο όρο · ${c.n} αφίξεις` : ""}>
                  {c && c[metric] ? (metric === "t" || metric === "s" ? Math.round(c[metric]) : num(c[metric], metric === "avgTables" ? 0 : 0)) : ""}
                </span>
              ))}
            </div>
          ))}
        </div>
        <p className="ts-hint">
          <b>Τραπέζια %</b>: πόσο από τον χρόνο ήταν πιασμένα τα {st.tables} τραπέζια που χρησιμοποιούνται τακτικά. <b>Θέσεις %</b>: άτομα (από τα κουβέρ) προς τις {st.seats} θέσεις τους. <b>Γεμάτα τραπέζια</b>: πόσα ήταν πιασμένα κατά μέσο όρο μέσα στην ώρα. <b>Αφίξεις</b>: πόσα τραπέζια άνοιξαν. Περνώντας το ποντίκι πάνω σε ένα κουτάκι βλέπεις όλα τα νούμερα.
        </p>
      </div>

      <div className="ts-grid2">
        <div className="ts-card">
          <h4>Ανά ημέρα της εβδομάδας</h4>
          <div className="ts-scroll"><table className="ts-t">
            <thead><tr><th>Ημέρα</th><th>Τραπέζια</th><th>Άτομα</th><th>Διάρκεια</th><th>Τζίρος</th></tr></thead>
            <tbody>{st.byWd.map((r) => <tr key={r.wd}><td>{r.wd} <small>({r.days})</small></td><td>{num(r.n, 0)}</td><td>{num(r.cov)}</td><td>{r.medDur != null ? r.medDur + "′" : "–"}</td><td>{eur(r.amt)}</td></tr>)}</tbody>
          </table></div>
          <p className="ts-hint">Μέσοι όροι ανά ημέρα· σε παρένθεση πόσες ημέρες μετρήθηκαν.</p>
        </div>
        <div className="ts-card">
          <h4>⏱ Χρόνος αλλαγής (άδειασμα → επόμενη παρέα)</h4>
          <div className="ts-gk">
            <div><b>{num(G.busyMed)}′</b><span>στην αιχμή</span><small>{num(G.busyP25)}′–{num(G.busyP75)}′ · {G.busyN} αλλαγές</small></div>
            <div><b>{num(G.med)}′</b><span>όλες οι αλλαγές</span><small>{num(G.p25)}′–{num(G.p75)}′ · {G.n} αλλαγές</small></div>
          </div>
          <Bars data={G.busyN >= 10 ? G.busyB : G.b} color="#f59e0b" />
          <p className="ts-hint">Από την πληρωμή της μιας παρέας μέχρι να ανοίξει η επόμενη στο ίδιο τραπέζι (έως 90′). «Στην αιχμή» = όταν ήταν πιασμένο το 80%+ των τραπεζιών, άρα υπήρχε κόσμος που περίμενε — αυτός είναι ο πραγματικός χρόνος καθαρίσματος/στρωσίματος. Τις ήσυχες ώρες ο χρόνος είναι μεγαλύτερος απλώς επειδή δεν ήρθε κανείς.</p>
        </div>
      </div>

      <div className="ts-grid2">
        <div className="ts-card">
          <h4>Πόση ώρα μένουν</h4>
          <Bars data={st.durB} color="#2563eb" />
          <table className="ts-t sm">
            <thead><tr><th>Ώρα άφιξης</th>{st.byHr.map((r) => <th key={r.h}>{String(r.h).padStart(2, "0")}</th>)}</tr></thead>
            <tbody>
              <tr><td>Διάρκεια</td>{st.byHr.map((r) => <td key={r.h}>{r.medDur}′</td>)}</tr>
              <tr><td>Τραπέζια</td>{st.byHr.map((r) => <td key={r.h}>{r.n}</td>)}</tr>
            </tbody>
          </table>
        </div>
        <div className="ts-card">
          <h4>Μέγεθος παρέας</h4>
          <table className="ts-t">
            <thead><tr><th>Άτομα</th><th>Τραπέζια</th><th>Διάρκεια</th><th>Λογαριασμός</th><th>Ανά άτομο</th></tr></thead>
            <tbody>{st.party.map((r) => <tr key={r.label}><td>{r.label}</td><td>{r.n}</td><td>{r.medDur}′</td><td>{eur2(r.avgAmt)}</td><td>{eur2(r.perCov)}</td></tr>)}</tbody>
          </table>
          <h4 style={{ marginTop: 14 }}>Γέμισμα τραπεζιού (άτομα / θέσεις)</h4>
          <Bars data={Object.fromEntries(["<50%", "50-74%", "75-99%", "100%", ">100%"].map((k) => [k, st.fill[k] || 0]))} color="#16a34a" />
          <p className="ts-hint">π.χ. 2 άτομα σε τετράρι = 50%. «&gt;100%» = έβαλαν καρέκλες ή ενώθηκαν τραπέζια.</p>
        </div>
      </div>

      <div className="ts-card">
        <div className="ts-row">
          <h4>Ανά τραπέζι</h4>
          <div className="ts-seg">
            {[["n", "Περισσότερες παρέες"], ["occ", "Πληρότητα"], ["amt", "Τζίρος"], ["medDur", "Διάρκεια"], ["name", "Όνομα"]].map(([k, l]) => <button key={k} className={sortT === k ? "on" : ""} onClick={() => setSortT(k)}>{l}</button>)}
          </div>
          <label className="ts-chk"><input type="checkbox" checked={showAllT} onChange={(e) => setShowAllT(e.target.checked)} /> και όσα χρησιμοποιούνται σπάνια</label>
        </div>
        <div className="ts-scroll">
          <table className="ts-t">
            <thead><tr><th>Τραπέζι</th><th>Χώρος</th><th>Θέσεις</th><th>Παρέες</th><th>/ημέρα</th><th>Διάρκεια</th><th>Άτομα</th><th>Γέμισμα</th><th>Πληρότητα 12–24</th><th>Ώρες</th><th>Τζίρος</th></tr></thead>
            <tbody>{tbls.map((t) => (
              <tr key={t.id} className={t.reg ? "" : "dim"}>
                <td><b>{t.name}</b></td><td>{t.area}</td><td>{t.seats}</td><td>{t.n}</td><td>{num(t.perDay, 1)}</td><td>{t.medDur != null ? t.medDur + "′" : "–"}</td>
                <td>{num(t.avgCov, 1)}</td><td>{t.fill != null ? t.fill + "%" : "–"}</td>
                <td><span className="ts-pill" style={{ background: heatBg(t.occ, 40) }}>{num(t.occ, 1)}%</span></td><td>{num(t.hours, 0)}</td><td>{eur(t.amt)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>

      <div className="ts-card">
        <h4>Ανά ημερομηνία</h4>
        <div className="ts-scroll">
          <table className="ts-t">
            <thead><tr><th>Ημέρα</th><th>Τραπέζια</th><th>Άτομα</th><th>Αιχμή</th><th>Ώρα αιχμής</th><th>Άτομα στην αιχμή</th><th>Διάρκεια</th><th>Πληρότητα 12–24</th><th>Θέσεις 12–24</th><th>Τζίρος</th></tr></thead>
            <tbody>{dailyRev.slice(0, showDays).map((d) => (
              <tr key={d.d}><td><b>{d.wd}</b> {fmtD(d.d)}</td><td>{d.n}</td><td>{d.cov}</td>
                <td><span className="ts-pill" style={{ background: heatBg((d.peak / st.tables) * 100, 100) }}>{d.peak}/{st.tables}</span></td>
                <td>{d.peakAt || "–"}</td><td>{d.peakCov}</td><td>{d.medDur != null ? d.medDur + "′" : "–"}</td><td>{num(d.occ, 1)}%</td><td>{num(d.seat, 1)}%</td><td>{eur(d.amt)}</td></tr>
            ))}</tbody>
          </table>
        </div>
        {dailyRev.length > showDays && <button className="ts-b" onClick={() => setShowDays(999)}>Όλες οι ημέρες ({dailyRev.length})</button>}
      </div>

      <p className="ts-hint">
        Πώς μετράει: κάθε παραγγελία τραπεζιού του FastOrder = μία παρέα, από το άνοιγμα μέχρι την τελευταία πληρωμή. Άτομα = ποσότητα Ψωμί + Πίτα (κουβέρ)· όπου δεν χτυπήθηκε κουβέρ ({st.sessions - st.withCov} τραπέζια) μετράει ο διάμεσος ({st.medCov} άτομα). Πληρότητα % υπολογίζεται στα {st.tables} τραπέζια που χρησιμοποιούνται τακτικά ({st.allTables} συνολικά στο πλάνο) για το διάστημα 12:00–24:00. Για ενημέρωση ανέβασε νέο backup.
      </p>
      <style dangerouslySetInnerHTML={{ __html: css }} />
    </div>
  );
}

const css = `
.ts-wrap{display:flex;flex-direction:column;gap:12px}
.ts-top{display:flex;justify-content:space-between;align-items:flex-end;gap:10px;flex-wrap:wrap}
.ts-top h3,.ts-card h3{margin:0 0 2px;font-size:20px}
.ts-card h4{margin:0 0 10px;font-size:15.5px}
.ts-hint{color:#6b7280;font-size:12.5px;line-height:1.45;margin:8px 0 0}
.ts-err{background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;border-radius:10px;padding:10px 12px}
.ts-card{background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:14px 16px;min-width:0}
.ts-kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
.ts-k{background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:2px}
.ts-k b{font-size:24px;font-weight:900;color:#111827}.ts-k b small{font-size:14px;color:#6b7280}.ts-k span{font-weight:700;font-size:13px;color:#374151}.ts-k small{color:#6b7280;font-size:11.5px}
.ts-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px}.ts-row h4{margin:0;margin-right:auto}
.ts-seg{display:inline-flex;border:1px solid #d1d5db;border-radius:10px;overflow:hidden}
.ts-seg button{border:0;background:#fff;padding:7px 11px;font-weight:700;font-size:12.5px;cursor:pointer;color:#374151;border-right:1px solid #e5e7eb}.ts-seg button:last-child{border-right:0}
.ts-seg button.on{background:#111827;color:#fff}
.ts-b{border:1px solid #d1d5db;background:#fff;border-radius:10px;padding:9px 14px;font-weight:700;cursor:pointer;color:#111827;display:inline-block;margin-top:10px}
.ts-b.up{background:#111827;color:#fff;border-color:#111827;margin-top:0}
.ts-heat{display:grid;gap:3px;overflow-x:auto;font-size:12px}
.ts-heat .hh{text-align:center;color:#6b7280;font-weight:700}
.ts-heat .wd{font-weight:800;color:#374151;display:flex;align-items:center}
.ts-heat .cell{border-radius:6px;min-height:30px;display:flex;align-items:center;justify-content:center;font-weight:800;color:#111827}
.ts-grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.ts-t{width:100%;border-collapse:collapse;font-size:13px}
.ts-t th{text-align:left;color:#6b7280;font-weight:700;font-size:12px;border-bottom:1px solid #e5e7eb;padding:6px 8px;white-space:nowrap}
.ts-t td{border-bottom:1px solid #f1f5f9;padding:6px 8px;white-space:nowrap}
.ts-t td small{color:#9ca3af}
.ts-t tr.dim td{color:#9ca3af}
.ts-t.sm{margin-top:12px;font-size:12px}.ts-t.sm th,.ts-t.sm td{padding:4px 5px;text-align:center}.ts-t.sm td:first-child,.ts-t.sm th:first-child{text-align:left}
.ts-scroll{overflow-x:auto}
.ts-pill{border-radius:999px;padding:2px 9px;font-weight:800}
.ts-chk{font-size:12.5px;color:#374151;display:flex;gap:6px;align-items:center}
.ts-gk{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px}
.ts-gk div{background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:10px 12px;display:flex;flex-direction:column}
.ts-gk b{font-size:26px;font-weight:900}.ts-gk span{font-weight:700;font-size:13px}.ts-gk small{color:#6b7280;font-size:11.5px}
.ts-bars{display:flex;flex-direction:column;gap:5px}
.ts-bar{display:grid;grid-template-columns:70px 1fr 90px;gap:8px;align-items:center;font-size:12.5px}
.ts-bar .l{font-weight:700;color:#374151}.ts-bar .tr{background:#f1f5f9;border-radius:6px;height:14px;overflow:hidden}.ts-bar .tr i{display:block;height:100%;border-radius:6px}
.ts-bar .v{font-weight:800}.ts-bar .v small{color:#9ca3af;font-weight:600}
@media(max-width:1100px){.ts-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:760px){.ts-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.ts-grid2{grid-template-columns:1fr}}
`;
