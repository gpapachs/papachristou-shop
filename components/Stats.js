import { useEffect, useState } from "react";

// Καρτέλα «Στατιστικά» στο διαχειριστικό.
export default function Stats() {
  const [days, setDays] = useState(30);
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    setD(null); setErr("");
    fetch("/api/admin/stats?days=" + days)
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || "Σφάλμα"); return j; })
      .then(setD)
      .catch((e) => setErr(e.message));
  }, [days]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontSize: 13, opacity: 0.7, marginRight: 6 }}>Περίοδος:</span>
        {[7, 30, 90, 365].map((n) => (
          <button key={n} onClick={() => setDays(n)} style={{ ...chip, ...(days === n ? chipOn : {}) }}>{n === 365 ? "1 έτος" : n + " ημέρες"}</button>
        ))}
      </div>
      {err && <p style={{ color: "#E08A7D" }}>Δεν φορτώθηκαν τα στατιστικά: {err}</p>}
      {!d && !err && <p style={{ opacity: 0.6 }}>Φόρτωση...</p>}
      {d && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
            <Tile label="Σήμερα" a={d.totals.today.visits} b={d.totals.today.views} />
            <Tile label="Τελευταίες 7 ημέρες" a={d.totals.week.visits} b={d.totals.week.views} />
            <Tile label={`Τελευταίες ${d.days} ημέρες`} a={d.totals.period.visits} b={d.totals.period.views} />
          </div>
          <Box title="Επισκέψεις ανά ημέρα">
            <Bars data={d.daily.map((x) => ({ label: x.day.slice(5).split("-").reverse().join("/"), v: x.visits, v2: x.views }))} />
            <p style={{ fontSize: 12, opacity: 0.55, margin: "8px 0 0" }}>Σκούρα μπάρα: επισκέψεις (άνθρωποι που μπήκαν) · ανοιχτή: σελίδες που άνοιξαν συνολικά.</p>
          </Box>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
            <Box title="Πιο δημοφιλείς σελίδες"><List rows={d.pages} /></Box>
            <Box title="Από πού ήρθαν"><List rows={d.refs} /></Box>
            <Box title="Συσκευές"><List rows={d.devices.map((x) => ({ ...x, k: { mobile: "Κινητό", desktop: "Υπολογιστής", tablet: "Tablet" }[x.k] || x.k }))} /></Box>
            <Box title="Ώρες με την περισσότερη κίνηση">
              <Bars data={d.hours.map((v, h) => ({ label: String(h).padStart(2, "0"), v }))} small />
            </Box>
          </div>
          {d.totals.period.views === 0 && (
            <p style={{ fontSize: 13, opacity: 0.6 }}>Δεν υπάρχουν ακόμα επισκέψεις. Η καταγραφή ξεκίνησε με αυτή την έκδοση — δες ξανά σε λίγες ώρες.</p>
          )}
          <p style={{ fontSize: 12, opacity: 0.5 }}>Δεν καταγράφονται cookies ούτε προσωπικά στοιχεία· μόνο ποια σελίδα άνοιξε, πότε, από ποια συσκευή και από ποιο site ήρθε ο επισκέπτης. Οι δικές σου επισκέψεις στο διαχειριστικό δεν μετράνε.</p>
        </>
      )}
    </div>
  );
}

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
      <h3 style={{ margin: "0 0 12px", fontSize: 15, color: "var(--rose-bright)" }}>{title}</h3>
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
const chip = { background: "transparent", border: "1px solid var(--line)", color: "var(--cream)", borderRadius: 999, padding: "5px 12px", fontSize: 12.5, cursor: "pointer" };
const chipOn = { background: "var(--rose-deep)", borderColor: "var(--rose-deep)", color: "#fff" };
