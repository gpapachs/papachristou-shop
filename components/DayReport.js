// Ταμείο ημέρας: ζωντανά νούμερα, Χ, Ζ με έλεγχο ανοιχτών ΔΕΠΑ. Χρησιμοποιείται στο διαχειριστικό και στο ταμείο.
// props.call(action, body) → Promise(json)   actions: "view" | "x" | "z" | "reprint" | "settle"
import { useEffect, useState } from "react";

const eur = (c) => ((c || 0) / 100).toLocaleString("el-GR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const tm = (iso) => (iso ? new Date(iso).toLocaleString("el-GR", { timeZone: "Europe/Athens", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const KIND = { table: "Τραπέζι", counter: "Πακέτο", phone: "Τηλεφωνική" };

export default function DayReport({ call, compact }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [zOpen, setZOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const load = async () => { try { setD(await call("view")); setErr(""); } catch (e) { setErr(e.message); } };
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);
  const run = async (key, fn) => { setBusy(key); setMsg(""); try { await fn(); await load(); } catch (e) { setMsg(e.message); } setBusy(""); };

  if (!d) return <div style={{ padding: 20, opacity: 0.7 }}>{err || "Φόρτωση…"}</div>;
  const maxH = Math.max(1, ...Object.values(d.hours || {}));
  const hrs = Array.from({ length: 24 }, (_, i) => (i + 6) % 24).filter((h) => h >= 10 || h <= 2 || d.hours[h]);
  const box = { background: "var(--dr-card, #fff)", border: "1px solid var(--dr-line, #e5e7eb)", borderRadius: 12, padding: 14 };
  const btn = (primary) => ({ padding: "10px 16px", borderRadius: 10, border: primary ? "0" : "1px solid var(--dr-line, #d1d5db)", background: primary ? "#1f2937" : "#fff", color: primary ? "#fff" : "#111827", fontWeight: 800, fontSize: 15, cursor: "pointer" });
  const Kpi = ({ l, v, sub, tone }) => (
    <div style={{ ...box, padding: "12px 14px" }}>
      <div style={{ fontSize: 12.5, color: "#6b7280", fontWeight: 600 }}>{l}</div>
      <div style={{ fontSize: 24, fontWeight: 800, color: tone || "#111827", fontVariantNumeric: "tabular-nums" }}>{v}</div>
      {sub && <div style={{ fontSize: 12, color: "#6b7280" }}>{sub}</div>}
    </div>
  );
  const Table = ({ title, rows }) => (
    <div style={box}>
      <div style={{ fontWeight: 800, marginBottom: 8 }}>{title}</div>
      {rows.length ? rows.map((r) => (
        <div key={r.key} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderTop: "1px solid var(--dr-line, #f0f0f0)", fontSize: 14.5 }}>
          <span>{r.label} <span style={{ color: "#6b7280", fontSize: 12.5 }}>· {r.n}</span></span>
          <b style={{ fontVariantNumeric: "tabular-nums" }}>{eur(r.cents - (r.cr || 0))}{r.cr ? <span style={{ color: "#b91c1c", fontWeight: 600, fontSize: 12 }}> (−{eur(r.cr)})</span> : null}</b>
        </div>
      )) : <div style={{ color: "#6b7280", fontSize: 14 }}>Καμία κίνηση ακόμα.</div>}
    </div>
  );

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: 13, color: "#6b7280" }}>Ημέρα από {tm(d.from)} (μετά το Ζ #{d.z_n || 0}) · ζωντανά, ανανέωση κάθε 15″</div>
        </div>
        <button style={btn(false)} disabled={!!busy} onClick={() => run("x", () => call("x"))}>{busy === "x" ? "…" : "🖨 Χ ημέρας"}</button>
        <button style={btn(true)} disabled={!!busy} onClick={() => setZOpen(true)}>🔒 Ζ — Κλείσιμο ημέρας</button>
      </div>
      {msg && <div style={{ ...box, borderColor: "#fecaca", background: "#fef2f2", color: "#991b1b", fontWeight: 700 }}>{msg}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
        <Kpi l="Καθαρές πωλήσεις" v={eur(d.net)} sub={`${d.count} αποδείξεις`} />
        {["cash", "card", "iris"].map((k) => { const x = d.byPay.find((y) => y.key === k); return x ? <Kpi key={k} l={x.label} v={eur(x.cents - (x.cr || 0))} sub={`${x.n} αποδείξεις`} /> : null; })}
        <Kpi l="Πιστωτικά" v={d.credits ? "−" + eur(d.credits) : eur(0)} tone={d.credits ? "#b91c1c" : undefined} />
        <Kpi l="Ανοιχτά" v={eur(d.open_total)} sub={`${d.open.length} λογαριασμοί · ${d.open_depa} με ΔΕΠΑ`} tone={d.open_depa ? "#b45309" : undefined} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: compact ? "1fr" : "repeat(auto-fit,minmax(300px,1fr))", gap: 12 }}>
        <Table title="Ανά είδος παραγγελίας" rows={d.byType} />
        <Table title="Ανά τρόπο πληρωμής" rows={d.byPay} />
      </div>

      <div style={box}>
        <div style={{ fontWeight: 800, marginBottom: 8 }}>Πωλήσεις ανά ώρα</div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 120 }}>
          {hrs.map((h) => {
            const v = d.hours[h] || 0;
            return (
              <div key={h} title={`${h}:00 · ${eur(v)}`} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 3, minWidth: 18 }}>
                <div style={{ width: "100%", height: Math.max(2, (v / maxH) * 96), background: v ? "#334155" : "#e5e7eb", borderRadius: 4 }} />
                <div style={{ fontSize: 10.5, color: "#6b7280" }}>{h}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: compact ? "1fr" : "repeat(auto-fit,minmax(300px,1fr))", gap: 12 }}>
        <div style={box}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Ανοιχτά τώρα</div>
          {d.open.length ? d.open.map((o) => (
            <div key={o.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderTop: "1px solid #f0f0f0", fontSize: 14 }}>
              <span>{o.depa ? "🧾 " : ""}<b>{o.label}</b> <span style={{ color: "#6b7280", fontSize: 12.5 }}>· {KIND[o.kind] || o.kind}{o.drafts ? ` · ${o.drafts} πρόχειρα` : ""}</span></span>
              <b>{eur(o.due)}</b>
            </div>
          )) : <div style={{ color: "#15803d", fontWeight: 700 }}>✓ Τίποτα ανοιχτό</div>}
        </div>
        <div style={box}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Δημοφιλή προϊόντα</div>
          {d.top.length ? d.top.slice(0, 10).map((p) => (
            <div key={p.name} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "5px 0", borderTop: "1px solid #f0f0f0", fontSize: 14 }}>
              <span><b>{p.qty}×</b> {p.name}</span><span style={{ fontVariantNumeric: "tabular-nums" }}>{eur(p.cents)}</span>
            </div>
          )) : <div style={{ color: "#6b7280" }}>—</div>}
        </div>
      </div>

      {d.waiters.length > 0 && <Table title="Ανά χρήστη (ταμείο)" rows={d.waiters.map((w) => ({ key: w.name, label: w.name, n: w.n, cents: w.cents }))} />}

      {d.reports.length > 0 && (
        <div style={box}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Προηγούμενα Ζ</div>
          {d.reports.map((r) => (
            <div key={r.n} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "6px 0", borderTop: "1px solid #f0f0f0", fontSize: 14, flexWrap: "wrap" }}>
              <span><b>Ζ #{r.n}</b> · {tm(r.from)} → {tm(r.to)} · {r.count} αποδ.</span>
              <span style={{ display: "flex", gap: 8, alignItems: "center" }}><b>{eur(r.net)}</b><button style={{ ...btn(false), padding: "5px 10px", fontSize: 13 }} disabled={!!busy} onClick={() => run("rp" + r.n, () => call("reprint", { n: r.n }))}>🖨</button></span>
            </div>
          ))}
        </div>
      )}

      {zOpen && <ZDialog d={d} call={call} onClose={() => setZOpen(false)} reload={load} />}
    </div>
  );
}

function ZDialog({ d, call, onClose, reload }) {
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [done, setDone] = useState(null);
  const tables = d.open.filter((o) => o.depa);
  const others = d.open.filter((o) => !o.depa);
  async function settle(o, mode) {
    let reason = "";
    if (mode === "void") { reason = window.prompt(`Ακύρωση «${o.label}» (${eur(o.due)}). Θα ακυρωθούν τα ΔΕΠΑ του. Λόγος;`, "Ακύρωση στο κλείσιμο ημέρας"); if (reason === null) return; }
    setBusy(o.id + mode); setMsg("");
    try { const r = await call("settle", { cart_id: o.id, mode, reason }); if (r.pending) setMsg(r.msg); await reload(); } catch (e) { setMsg(e.message); }
    setBusy("");
  }
  async function closeZ() {
    setBusy("z"); setMsg("");
    try { const r = await call("z"); setDone(r.n); await reload(); } catch (e) { setMsg(e.message); }
    setBusy("");
  }
  const b = (bg, fg = "#fff") => ({ padding: "9px 12px", borderRadius: 9, border: 0, background: bg, color: fg, fontWeight: 800, cursor: "pointer", fontSize: 14 });
  return (
    <div onClick={() => !busy && onClose()} style={{ position: "fixed", inset: 0, background: "rgba(17,24,39,.55)", zIndex: 90, display: "grid", placeItems: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", color: "#111827", borderRadius: 16, padding: 20, width: "min(720px,100%)", maxHeight: "90vh", overflow: "auto", display: "grid", gap: 12 }}>
        <div style={{ fontSize: 20, fontWeight: 900 }}>🔒 Ζ — Κλείσιμο ημέρας</div>
        {done ? (
          <>
            <div style={{ fontSize: 17, color: "#15803d", fontWeight: 800 }}>✓ Το Ζ #{done} έκλεισε και στάλθηκε για εκτύπωση.</div>
            <button style={b("#1f2937")} onClick={onClose}>Κλείσιμο</button>
          </>
        ) : (
          <>
            <div style={{ fontSize: 14, color: "#4b5563" }}>Από {tm(d.from)} ως τώρα · Καθαρά <b>{eur(d.net)}</b> ({d.count} αποδείξεις)</div>
            {tables.length > 0 ? (
              <div style={{ border: "2px solid #f59e0b", borderRadius: 12, padding: 12, display: "grid", gap: 8 }}>
                <div style={{ fontWeight: 800, color: "#92400e" }}>⚠ {tables.length} τραπέζια με ανοιχτά ΔΕΠΑ — πρέπει να κλείσουν πριν το Ζ</div>
                {tables.map((o) => (
                  <div key={o.id} style={{ display: "grid", gap: 6, padding: "8px 0", borderTop: "1px solid #fde68a" }}>
                    <div><b>{o.label}</b> · {eur(o.due)} <span style={{ color: "#6b7280", fontSize: 12.5 }}>· {o.items.join(", ")}</span></div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button style={b("#15803d")} disabled={!!busy} onClick={() => settle(o, "cash")}>{busy === o.id + "cash" ? "…" : "✓ Ολοκλήρωση · μετρητά"}</button>
                      <button style={b("#1d4ed8")} disabled={!!busy} onClick={() => settle(o, "card")}>{busy === o.id + "card" ? "…" : "✓ Ολοκλήρωση · κάρτα"}</button>
                      <button style={b("#fee2e2", "#991b1b")} disabled={!!busy} onClick={() => settle(o, "void")}>{busy === o.id + "void" ? "…" : "✕ Ακύρωση"}</button>
                    </div>
                  </div>
                ))}
              </div>
            ) : <div style={{ color: "#15803d", fontWeight: 800 }}>✓ Κανένα ανοιχτό ΔΕΠΑ</div>}
            {others.length > 0 && <div style={{ fontSize: 13.5, color: "#6b7280" }}>Ανοιχτά χωρίς ΔΕΠΑ (πακέτα / πρόχειρα): {others.map((o) => `${o.label} ${eur(o.due)}`).join(" · ")} — μεταφέρονται στην επόμενη ημέρα.</div>}
            {msg && <div style={{ color: "#991b1b", fontWeight: 700 }}>{msg}</div>}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button style={b("#e5e7eb", "#111827")} disabled={!!busy} onClick={onClose}>Άκυρο</button>
              <button style={b(tables.length ? "#9ca3af" : "#1f2937")} disabled={!!busy || tables.length > 0} onClick={closeZ}>{busy === "z" ? "…" : "🔒 Έκδοση Ζ & κλείσιμο ημέρας"}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
