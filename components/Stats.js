import { useEffect, useState } from "react";

// Καρτέλα «Στατιστικά» στο διαχειριστικό.
export default function Stats() {
  const [days, setDays] = useState(30);
  const [rng, setRng] = useState(null); // { from, to } για συγκεκριμένη ημέρα/διάστημα
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const dayAth = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Europe/Athens" });
  const today = dayAth(Date.now()), yest = dayAth(Date.now() - 864e5);

  useEffect(() => {
    setD(null); setErr("");
    fetch("/api/admin/stats?" + (rng ? `from=${rng.from}&to=${rng.to}` : "days=" + days))
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || "Σφάλμα"); return j; })
      .then(setD)
      .catch((e) => setErr(e.message));
  }, [days, rng && rng.from, rng && rng.to]);
  const fmt = (x) => x.split("-").reverse().join("/");
  const perLabel = d ? (d.from === d.to ? (d.from === today ? "Σήμερα" : d.from === yest ? "Χθες" : fmt(d.from)) : rng ? `${fmt(d.from)} – ${fmt(d.to)}` : `Τελευταίες ${d.days} ημέρες`) : "";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontSize: 13, opacity: 0.7, marginRight: 6 }}>Περίοδος:</span>
        {[7, 30, 90, 365].map((n) => (
          <button key={n} onClick={() => { setRng(null); setDays(n); }} style={{ ...chip, ...(!rng && days === n ? chipOn : {}) }}>{n === 365 ? "1 έτος" : n + " ημέρες"}</button>
        ))}
        <button onClick={() => setRng({ from: today, to: today })} style={{ ...chip, ...(rng && rng.from === today && rng.to === today ? chipOn : {}) }}>Σήμερα</button>
        <button onClick={() => setRng({ from: yest, to: yest })} style={{ ...chip, ...(rng && rng.from === yest && rng.to === yest ? chipOn : {}) }}>Χθες</button>
        <span style={{ display: "inline-flex", gap: 6, alignItems: "center", marginLeft: 6, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, opacity: 0.7 }}>Από</span>
          <input type="date" max={today} value={rng ? rng.from : ""} onChange={(e) => e.target.value && setRng({ from: e.target.value, to: rng && rng.to >= e.target.value ? rng.to : e.target.value })} style={dateIn} />
          <span style={{ fontSize: 13, opacity: 0.7 }}>έως</span>
          <input type="date" max={today} value={rng ? rng.to : ""} onChange={(e) => e.target.value && setRng({ from: rng && rng.from <= e.target.value ? rng.from : e.target.value, to: e.target.value })} style={dateIn} />
        </span>
      </div>
      {err && <p style={{ color: "#E08A7D" }}>Δεν φορτώθηκαν τα στατιστικά: {err}</p>}
      {!d && !err && <p style={{ opacity: 0.6 }}>Φόρτωση...</p>}
      {d && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
            {rng && !(d.from === today && d.to === today) && <Tile label={"Επιλογή: " + perLabel} a={d.totals.period.visits} b={d.totals.period.views} />}
            <Tile label="Σήμερα" a={d.totals.today.visits} b={d.totals.today.views} />
            <Tile label="Τελευταίες 7 ημέρες" a={d.totals.week.visits} b={d.totals.week.views} />
            {!rng && <Tile label={perLabel} a={d.totals.period.visits} b={d.totals.period.views} />}
          </div>
          {d.days > 1 && <Box title="Επισκέψεις ανά ημέρα">
            <Bars data={d.daily.map((x) => ({ label: x.day.slice(5).split("-").reverse().join("/"), v: x.visits, v2: x.views }))} />
            <p style={{ fontSize: 12, opacity: 0.55, margin: "8px 0 0" }}>Σκούρα μπάρα: επισκέψεις (άνθρωποι που μπήκαν) · ανοιχτή: σελίδες που άνοιξαν συνολικά.</p>
          </Box>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
            <Box title="Πιο δημοφιλείς σελίδες"><List rows={d.pages} /></Box>
            <Box title="Από πού ήρθαν"><List rows={d.refs} /></Box>
            <Box title="Συσκευές"><List rows={d.devices.map((x) => ({ ...x, k: { mobile: "Κινητό", desktop: "Υπολογιστής", tablet: "Tablet" }[x.k] || x.k }))} /></Box>
            <Box title="Ώρες με την περισσότερη κίνηση">
              <Bars data={d.hours.map((v, h) => ({ label: String(h).padStart(2, "0"), v }))} small />
            </Box>
          </div>
          <Sessions d={d} />
          {d.totals.period.views === 0 && (
            <p style={{ fontSize: 13, opacity: 0.6 }}>Δεν υπάρχουν ακόμα επισκέψεις. Η καταγραφή ξεκίνησε με αυτή την έκδοση — δες ξανά σε λίγες ώρες.</p>
          )}
          <p style={{ fontSize: 12, opacity: 0.5 }}>Δεν καταγράφονται cookies ούτε προσωπικά στοιχεία· μόνο ποια σελίδα άνοιξε, πότε, από ποια συσκευή και από ποιο site ήρθε ο επισκέπτης. Οι δικές σου επισκέψεις στο διαχειριστικό δεν μετράνε, ούτε (από 15/12) οι επισκέψεις στο site από συσκευές όπου έχει ανοίξει το διαχειριστικό, το ταμείο ή οι online παραγγελίες.</p>
        </>
      )}
    </div>
  );
}

const TYPE = { mobile: "📱 Κινητό", desktop: "💻 Υπολογιστής", tablet: "📲 Tablet" };
const hm = (iso) => new Date(iso).toLocaleString("el-GR", { timeZone: "Europe/Athens", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const dur = (s) => (s < 60 ? `${s}″` : `${Math.floor(s / 60)}′ ${s % 60}″`);
function Sessions({ d }) {
  const [staff, setStaff] = useState(false);
  const [onlyNew, setOnlyNew] = useState(false);
  const list = (d.sessions || []).filter((v) => (staff || !v.staff) && (!onlyNew || v.os));
  return (
    <Box title="Αναλυτικά: ποιος μπήκε (ώρα & συσκευή)">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10, alignItems: "center" }}>
        <button onClick={() => setStaff(!staff)} style={{ ...chip, ...(staff ? chipOn : {}) }}>Εμφάνιση και των δικών μας συσκευών{d.staff_views ? ` (${d.staff_views})` : ""}</button>
        <button onClick={() => setOnlyNew(!onlyNew)} style={{ ...chip, ...(onlyNew ? chipOn : {}) }}>Μόνο με πλήρη στοιχεία συσκευής</button>
        <span style={{ fontSize: 12, opacity: 0.6 }}>{list.length} επισκέψεις · οι πιο πρόσφατες πρώτα</span>
      </div>
      <p style={{ fontSize: 12.5, opacity: 0.75, margin: "0 0 10px" }}>
        Οι συσκευές που ανοίγουν διαχειριστικό, ταμείο ή online παραγγελίες εξαιρούνται αυτόματα. Για άλλο κινητό (π.χ. συνεργάτη), άνοιξε σε αυτό μία φορά: <b>psitopoleiopapachristou.gr/api/staff-mark?go=1</b>
      </p>
      <div style={{ overflowX: "auto", maxHeight: 520, overflowY: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr style={{ textAlign: "left", position: "sticky", top: 0, background: "var(--a-card, #fff)" }}>
            <th style={th}>Ώρα</th><th style={th}>Συσκευή</th><th style={th}>Από</th><th style={th}>Σελίδες</th><th style={th}>Διάρκεια</th>
          </tr></thead>
          <tbody>
            {list.map((v, i) => (
              <tr key={i} style={{ borderTop: "1px solid rgba(127,127,127,.2)", opacity: v.staff ? 0.55 : 1 }}>
                <td style={td}><b>{hm(v.at)}</b></td>
                <td style={td}>
                  {TYPE[v.type] || v.type}{v.staff ? " · δική μας" : ""}
                  {v.os && <div style={{ fontSize: 12, opacity: 0.7 }}>{[v.model, v.os, v.br].filter(Boolean).join(" · ")}{v.w ? ` · ${v.w}px` : ""}{v.lang === "en" ? " · EN" : ""}</div>}
                </td>
                <td style={td}>{v.src || v.ref || "Απευθείας"}</td>
                <td style={{ ...td, maxWidth: 320 }}>{v.pages.join(" → ")}</td>
                <td style={td}>{v.pages.length > 1 || v.dur_s ? dur(v.dur_s) : "—"}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={5} style={{ ...td, opacity: 0.6 }}>Καμία επίσκεψη.</td></tr>}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 12, opacity: 0.55, margin: "8px 0 0" }}>Συσκευή, λειτουργικό και browser καταγράφονται από 15/12· οι παλιότερες επισκέψεις έχουν μόνο τον τύπο συσκευής. Η «διάρκεια» είναι από την πρώτη ως την τελευταία σελίδα που άνοιξε.</p>
    </Box>
  );
}
const th = { padding: "6px 8px", fontSize: 12, opacity: 0.7, fontWeight: 600 };
const td = { padding: "7px 8px", verticalAlign: "top" };

function Tile({ label, a, b }) {
  return (
    <div style={{ background: "var(--a-panel)", border: "1px solid var(--a-line)", borderRadius: 16, padding: "16px 18px" }}>
      <div style={{ fontSize: 12, opacity: 0.65 }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 700, color: "var(--rose-bright)", fontVariantNumeric: "tabular-nums" }}>{a}</div>
      <div style={{ fontSize: 12, opacity: 0.65 }}>επισκέψεις · {b} προβολές σελίδων</div>
    </div>
  );
}
function Box({ title, children }) {
  return (
    <div style={{ background: "var(--a-panel)", border: "1px solid var(--a-line)", borderRadius: 16, padding: 18 }}>
      <h3 style={{ margin: "0 0 12px", fontSize: 15, color: "var(--a-title)" }}>{title}</h3>
      {children}
    </div>
  );
}
function List({ rows }) {
  if (!rows.length) return <p style={{ fontSize: 13, opacity: 0.5, margin: 0 }}>—</p>;
  const max = Math.max(...rows.map((r) => r.v), 1);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
      {rows.map((r) => (
        <div key={r.k} style={{ fontSize: 13 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><span>{r.k}</span><b style={{ fontVariantNumeric: "tabular-nums" }}>{r.v}</b></div>
          <div style={{ height: 5, background: "var(--a-soft)", borderRadius: 3, marginTop: 3 }}>
            <div style={{ width: (r.v / max) * 100 + "%", height: "100%", background: "var(--rose)", borderRadius: 3 }} />
          </div>
        </div>
      ))}
    </div>
  );
}
function Bars({ data, small }) {
  const max = Math.max(...data.map((x) => Math.max(x.v, x.v2 || 0)), 1);
  const h = small ? 90 : 150;
  const every = Math.ceil(data.length / (small ? 12 : 10));
  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: h }}>
        {data.map((x, i) => (
          <div key={i} title={`${x.label}: ${x.v}${x.v2 != null ? " / " + x.v2 : ""}`} style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end", position: "relative" }}>
            {x.v2 != null && <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: (x.v2 / max) * 100 + "%", background: "rgba(221,167,162,.25)", borderRadius: "2px 2px 0 0" }} />}
            <div style={{ position: "relative", width: "100%", height: (x.v / max) * 100 + "%", background: "var(--rose)", borderRadius: "2px 2px 0 0", minHeight: x.v ? 2 : 0 }} />
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 2, marginTop: 4 }}>
        {data.map((x, i) => <div key={i} style={{ flex: 1, fontSize: 10, opacity: 0.5, textAlign: "center", overflow: "hidden", whiteSpace: "nowrap" }}>{i % every === 0 ? x.label : ""}</div>)}
      </div>
    </div>
  );
}
const dateIn = { padding: "6px 8px", borderRadius: 8, border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "inherit", font: "inherit", fontSize: 13 };
const chip = { background: "transparent", border: "1px solid var(--line)", color: "var(--cream)", borderRadius: 999, padding: "5px 12px", fontSize: 12.5, cursor: "pointer" };
const chipOn = { background: "var(--rose-deep)", borderColor: "var(--rose-deep)", color: "#fff" };
