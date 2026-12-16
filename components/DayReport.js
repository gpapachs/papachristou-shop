// Ταμείο ημέρας: ζωντανά νούμερα, Χ, Ζ με έλεγχο ανοιχτών ΔΕΠΑ. Χρησιμοποιείται στο διαχειριστικό και στο ταμείο.
// props.call(action, body) → Promise(json)   actions: "view" | "x" | "z" | "reprint" | "settle"
import { useEffect, useState } from "react";

const eur = (c) => ((c || 0) / 100).toLocaleString("el-GR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const tm = (iso) => (iso ? new Date(iso).toLocaleString("el-GR", { timeZone: "Europe/Athens", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const KIND = { table: "Τραπέζι", counter: "Πακέτο", phone: "Τηλεφωνική" };

export default function DayReport({ call, compact, canZ = true }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [zOpen, setZOpen] = useState(false);
  const [xOpen, setXOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const load = async () => { try { setD(await call("view")); setErr(""); } catch (e) { setErr(e.message); } };
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);
  const run = async (key, fn) => { setBusy(key); setMsg(""); try { await fn(); await load(); } catch (e) { setMsg(e.message); } setBusy(""); };

  if (!d) return <div style={{ padding: 20, opacity: 0.7 }}>{err || "Φόρτωση…"}</div>;
  const maxH = Math.max(1, ...Object.values(d.hours || {}));
  const hrs = Array.from({ length: 24 }, (_, i) => (i + 6) % 24).filter((h) => h >= 10 || h <= 2 || d.hours[h]);
  const box = { background: "var(--dr-card, #fff)", border: "1px solid var(--dr-line, #e5e7eb)", borderRadius: 12, padding: 14 };
  const btn = (primary) => ({ padding: "10px 16px", borderRadius: 10, border: primary ? "0" : "1px solid var(--dr-line, #d1d5db)", background: primary ? "#1f2937" : "#fff", color: primary ? "#fff" : "#111827", fontWeight: 800, fontSize: 15, cursor: "pointer" });
  const KC = { net: ["#111827", "#f1f5f9"], cash: ["#15803d", "#f0fdf4"], card: ["#1d4ed8", "#eff6ff"], iris: ["#7c3aed", "#faf5ff"], cr: ["#b91c1c", "#fef2f2"], open: ["#b45309", "#fffbeb"] };
  const DOTC = { cash: "#15803d", card: "#1d4ed8", iris: "#7c3aed", table: "#b45309", counter: "#0f766e", phone: "#be185d", delivery: "#be185d", online: "#4338ca" };
  const cbox = (c, bg) => ({ ...box, borderTop: `5px solid ${c}`, background: bg || "#fff" });
  const Kpi = ({ l, v, sub, k = "net" }) => {
    const [c, bg] = KC[k] || KC.net;
    return (
      <div style={{ background: bg, border: `1px solid ${c}33`, borderLeft: `6px solid ${c}`, borderRadius: 12, padding: "10px 12px" }}>
        <div style={{ fontSize: 12.5, fontWeight: 800, color: c, textTransform: "uppercase" }}>{l}</div>
        <div style={{ fontSize: 23, fontWeight: 900, color: c, fontVariantNumeric: "tabular-nums" }}>{v}</div>
        {sub && <div style={{ fontSize: 12, color: "#6b7280" }}>{sub}</div>}
      </div>
    );
  };
  const Table = ({ title, rows, c = "#334155", bg }) => (
    <div style={cbox(c, bg)}>
      <div style={{ fontWeight: 900, marginBottom: 8, color: c, fontSize: 15 }}>{title}</div>
      {rows.length ? rows.map((r) => (
        <div key={r.key} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderTop: "1px solid var(--dr-line, #f0f0f0)", fontSize: 14.5 }}>
          <span>{DOTC[r.key] && <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: DOTC[r.key], marginRight: 7 }} />}{r.label} <span style={{ color: "#6b7280", fontSize: 12.5 }}>· {r.n}</span></span>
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
        <button style={btn(false)} disabled={!!busy} onClick={() => setXOpen(true)}>📋 Χ ημέρας</button>
        {canZ && <button style={btn(true)} disabled={!!busy} onClick={() => setZOpen(true)}>🔒 Ζ — Κλείσιμο ημέρας</button>}
      </div>
      {msg && <div style={{ ...box, borderColor: "#fecaca", background: "#fef2f2", color: "#991b1b", fontWeight: 700 }}>{msg}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
        <Kpi k="net" l="Καθαρές πωλήσεις" v={eur(d.net)} sub={`${d.count} αποδείξεις`} />
        {["cash", "card", "iris"].map((k) => { const x = d.byPay.find((y) => y.key === k); return x ? <Kpi key={k} k={k} l={x.label} v={eur(x.cents - (x.cr || 0))} sub={`${x.n} αποδείξεις`} /> : null; })}
        <Kpi k="cr" l="Πιστωτικά" v={d.credits ? "−" + eur(d.credits) : eur(0)} sub="ακυρώσεις" />
        <Kpi k="open" l="Ανοιχτά" v={eur(d.open_total)} sub={`${d.open.length} λογαριασμοί · ${d.open_depa} με ΔΕΠΑ`} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: compact ? "1fr" : "repeat(auto-fit,minmax(300px,1fr))", gap: 12 }}>
        <Table title="🍽 Ανά είδος παραγγελίας" rows={d.byType} c="#0f766e" bg="#f6fffd" />
        <Table title="💳 Ανά τρόπο πληρωμής" rows={d.byPay} c="#1d4ed8" bg="#f8faff" />
      </div>

      <div style={cbox("#334155")}>
        <div style={{ fontWeight: 900, marginBottom: 8, color: "#334155", fontSize: 15 }}>🕒 Πωλήσεις ανά ώρα</div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 120 }}>
          {hrs.map((h) => {
            const v = d.hours[h] || 0;
            return (
              <div key={h} title={`${h}:00 · ${eur(v)}`} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 3, minWidth: 18 }}>
                <div style={{ width: "100%", height: Math.max(2, (v / maxH) * 96), background: v ? "linear-gradient(180deg,#f59e0b,#dc2626)" : "#e5e7eb", borderRadius: 4 }} />
                <div style={{ fontSize: 10.5, color: "#6b7280" }}>{h}</div>
              </div>
            );
          })}
        </div>
      </div>

      <OpenBox d={d} box={cbox("#b45309", "#fffdf7")} />

      {(!d.feat || d.feat.waiter_cash) && <WaiterCash d={d} call={call} reload={load} box={cbox("#7c3aed", "#faf7ff")} />}

      {d.reports.length > 0 && (
        <div style={cbox("#111827")}>
          <div style={{ fontWeight: 900, marginBottom: 8, fontSize: 15 }}>🔒 Προηγούμενα Ζ</div>
          {d.reports.map((r) => (
            <div key={r.n} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "6px 0", borderTop: "1px solid #f0f0f0", fontSize: 14, flexWrap: "wrap" }}>
              <span><b>Ζ #{r.n}</b> · {tm(r.from)} → {tm(r.to)} · {r.count} αποδ.{r.diff != null && <span style={{ color: r.diff ? "#b45309" : "#15803d", fontWeight: 700 }}> · συρτάρι {r.diff ? (r.diff > 0 ? "+" : "") + eur(r.diff) : "✓"}</span>}</span>
              <span style={{ display: "flex", gap: 8, alignItems: "center" }}><b>{eur(r.net)}</b><button style={{ ...btn(false), padding: "5px 10px", fontSize: 13 }} disabled={!!busy} onClick={() => run("rp" + r.n, () => call("reprint", { n: r.n }))}>🖨</button></span>
            </div>
          ))}
        </div>
      )}

      {xOpen && <XDialog d={d} call={call} onClose={() => setXOpen(false)} reload={load} />}
      {zOpen && <ZDialog d={d} call={call} onClose={() => setZOpen(false)} reload={load} />}
    </div>
  );
}

function ZDialog({ d, call, onClose, reload }) {
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [done, setDone] = useState(null);
  const [counted, setCounted] = useState("");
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
    const c = counted.trim() === "" ? null : Math.round(parseFloat(counted.replace(",", ".")) * 100);
    if (c != null && !(c >= 0)) { setMsg("Το ποσό καταμέτρησης δεν είναι σωστό."); setBusy(""); return; }
    try { const r = await call("z", { counted: c }); setDone({ n: r.n, diff: r.diff }); await reload(); } catch (e) { setMsg(e.message); }
    setBusy("");
  }
  const b = (bg, fg = "#fff") => ({ padding: "9px 12px", borderRadius: 9, border: 0, background: bg, color: fg, fontWeight: 800, cursor: "pointer", fontSize: 14 });
  return (
    <div onClick={() => !busy && onClose()} style={{ position: "fixed", inset: 0, background: "rgba(17,24,39,.55)", zIndex: 90, display: "grid", placeItems: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", color: "#111827", borderRadius: 16, padding: 20, width: "min(720px,100%)", maxHeight: "90vh", overflow: "auto", display: "grid", gap: 12 }}>
        <div style={{ fontSize: 20, fontWeight: 900 }}>🔒 Ζ — Κλείσιμο ημέρας</div>
        {done ? (
          <>
            <div style={{ fontSize: 17, color: "#15803d", fontWeight: 800 }}>✓ Το Ζ #{done.n} έκλεισε και στάλθηκε για εκτύπωση.</div>
            {done.diff != null && <div style={{ fontSize: 16, fontWeight: 800, color: done.diff === 0 ? "#15803d" : "#b45309" }}>Συρτάρι: {done.diff === 0 ? "ακριβώς ✓" : `διαφορά ${done.diff > 0 ? "+" : ""}${eur(done.diff)}`}</div>}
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
            {(!d.feat || d.feat.drawer_count) && <div style={{ border: "2px solid #15803d", background: "#f0fdf4", borderRadius: 12, padding: 12, display: "grid", gap: 6 }}>
              <div style={{ fontWeight: 900, color: "#15803d" }}>💶 Καταμέτρηση συρταριού</div>
              <div style={{ fontSize: 14 }}>Αναμενόμενα μετρητά: <b>{eur((d.drawer || {}).expected)}</b> <span style={{ color: "#6b7280", fontSize: 12.5 }}>(πωλήσεις {eur((d.drawer || {}).cash_sales)} − πιστωτικά {eur((d.drawer || {}).cash_credits)})</span></div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <span>Μέτρησα:</span>
                <input inputMode="decimal" placeholder="π.χ. 512,40" value={counted} onChange={(e) => setCounted(e.target.value)} style={{ width: 130, padding: "8px 10px", borderRadius: 9, border: "1px solid #86efac", fontSize: 16, fontWeight: 800 }} />
                <span>€</span>
                {counted.trim() !== "" && !isNaN(parseFloat(counted.replace(",", "."))) && (() => { const df = Math.round(parseFloat(counted.replace(",", ".")) * 100) - ((d.drawer || {}).expected || 0); return <b style={{ color: df === 0 ? "#15803d" : "#b45309" }}>{df === 0 ? "ακριβώς ✓" : `διαφορά ${df > 0 ? "+" : ""}${eur(df)}`}</b>; })()}
              </div>
              <div style={{ fontSize: 12, color: "#6b7280" }}>Προαιρετικό — αν το συμπληρώσεις, τυπώνεται στο Ζ με τη διαφορά.</div>
            </div>}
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

// Ταμείο σερβιτόρου: εισπράξεις ανά χρήστη/τρόπο, παραδόσεις, υπόλοιπο που χρωστά + μετρητά συρταριού
function WaiterCash({ d, call, reload, box }) {
  const [open, setOpen] = useState(null), [val, setVal] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const cell = { textAlign: "right", fontVariantNumeric: "tabular-nums", padding: "6px 6px", whiteSpace: "nowrap" };
  async function give(w) {
    const c = Math.round(parseFloat(String(val).replace(",", ".")) * 100);
    if (!(c >= 0)) { setMsg("Γράψε το ποσό (π.χ. 245,50)."); return; }
    setBusy(true); setMsg("");
    try { const r = await call("handover", { waiter: w.name, counted: c }); setMsg(`✓ ${w.name}: παρέδωσε ${eur(c)}${r.diff ? ` · διαφορά ${r.diff > 0 ? "+" : ""}${eur(r.diff)}` : " · ακριβώς"}`); setOpen(null); setVal(""); await reload(); } catch (e) { setMsg(e.message); }
    setBusy(false);
  }
  const dr = d.drawer || { expected: 0, cash_sales: 0, cash_credits: 0 };
  return (
    <div style={box}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={{ fontWeight: 900, color: "#7c3aed", fontSize: 15, flex: 1 }}>👤 Ταμείο ανά χρήστη</div>
        <div style={{ fontSize: 13.5, color: "#15803d", fontWeight: 800 }}>💶 Μετρητά στο συρτάρι (αναμενόμενα): {eur(dr.expected)}</div>
      </div>
      {!d.waiters.length ? <div style={{ color: "#6b7280", fontSize: 14 }}>Καμία είσπραξη ακόμα.</div> : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead><tr style={{ color: "#6b7280", fontSize: 12.5, textAlign: "right" }}><th style={{ textAlign: "left", padding: 6 }}>Χρήστης</th><th style={cell}>Σύνολο</th><th style={{ ...cell, color: "#15803d" }}>Μετρητά</th><th style={{ ...cell, color: "#1d4ed8" }}>Κάρτα</th><th style={cell}>Παρέδωσε</th><th style={{ ...cell, color: "#b45309" }}>Υπόλοιπο</th><th /></tr></thead>
            <tbody>
              {d.waiters.map((w) => (
                <tr key={w.name} style={{ borderTop: "1px solid #ede9fe" }}>
                  <td style={{ padding: 6, fontWeight: 800 }}>{w.name} <span style={{ color: "#6b7280", fontWeight: 500, fontSize: 12 }}>· {w.n}</span></td>
                  <td style={cell}>{eur(w.cents)}</td>
                  <td style={{ ...cell, color: "#15803d", fontWeight: 800 }}>{eur(w.cash_net)}{w.cr_cash ? <div style={{ fontSize: 11, color: "#b91c1c", fontWeight: 600 }}>−{eur(w.cr_cash)} πιστ.</div> : null}</td>
                  <td style={{ ...cell, color: "#1d4ed8" }}>{eur(w.card + (w.iris || 0))}</td>
                  <td style={cell}>{w.handed ? eur(w.handed) : "—"}</td>
                  <td style={{ ...cell, color: w.owed ? "#b45309" : "#15803d", fontWeight: 900 }}>{eur(w.owed)}</td>
                  <td style={{ padding: 6, textAlign: "right" }}>
                    {open === w.name ? (
                      <span style={{ display: "inline-flex", gap: 4 }}>
                        <input autoFocus inputMode="decimal" placeholder={(w.owed / 100).toFixed(2).replace(".", ",")} value={val} onChange={(e) => setVal(e.target.value)} style={{ width: 86, padding: "6px 8px", borderRadius: 8, border: "1px solid #c4b5fd", fontSize: 14 }} />
                        <button disabled={busy} onClick={() => give(w)} style={{ padding: "6px 10px", borderRadius: 8, border: 0, background: "#7c3aed", color: "#fff", fontWeight: 800 }}>✓</button>
                        <button onClick={() => { setOpen(null); setVal(""); }} style={{ padding: "6px 8px", borderRadius: 8, border: "1px solid #ddd", background: "#fff" }}>✕</button>
                      </span>
                    ) : <button onClick={() => { setOpen(w.name); setVal(""); setMsg(""); }} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #c4b5fd", background: "#fff", color: "#6d28d9", fontWeight: 800, cursor: "pointer" }}>💶 Παράδοση</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {msg && <div style={{ marginTop: 8, fontWeight: 800, color: msg.startsWith("✓") ? "#15803d" : "#991b1b" }}>{msg}</div>}
      {(d.handovers || []).length > 0 && (
        <div style={{ marginTop: 10, fontSize: 13, color: "#4b5563" }}>
          <b>Παραδόσεις:</b> {d.handovers.map((h) => `${tm(h.at).split(" ").slice(-1)[0]} ${h.waiter} ${eur(h.counted)}${h.diff ? ` (${h.diff > 0 ? "+" : ""}${eur(h.diff)})` : ""}`).join(" · ")}
        </div>
      )}
    </div>
  );
}

// Ανοιχτά τραπέζια με τα ΔΕΠΑ τους και τα ποσά (ανά τραπέζι και σύνολο)
function OpenBox({ d, box }) {
  const tables = d.open.filter((o) => o.depa), others = d.open.filter((o) => !o.depa);
  const tt = tables.reduce((a, o) => a + o.due, 0);
  const row = { display: "flex", justifyContent: "space-between", gap: 10, padding: "7px 0", borderTop: "1px solid #f0f0f0", fontSize: 14.5 };
  return (
    <div style={box}>
      <div style={{ fontWeight: 900, marginBottom: 8, color: "#b45309", fontSize: 15 }}>🍽 Ανοιχτά τραπέζια με ΔΕΠΑ ({tables.length})</div>
      {tables.length ? tables.map((o) => (
        <div key={o.id} style={{ ...row, alignItems: "flex-start" }}>
          <span><b>{o.label}</b> <span style={{ color: "#6b7280", fontSize: 12.5 }}>· {Math.round((Date.now() - new Date(o.opened_at).getTime()) / 60000)}′</span>
            <div style={{ fontSize: 12, color: "#6b7280", fontVariantNumeric: "tabular-nums" }}>{(o.marks || []).length ? (o.marks || []).map((m) => "ΔΕΠΑ " + m).join(" · ") : "ΔΕΠΑ σε έκδοση"}</div></span>
          <b style={{ fontVariantNumeric: "tabular-nums" }}>{eur(o.due)}</b>
        </div>
      )) : <div style={{ color: "#15803d", fontWeight: 700 }}>✓ Κανένα ανοιχτό τραπέζι</div>}
      {tables.length > 0 && <div style={{ ...row, fontWeight: 900, borderTop: "2px solid #111827" }}><span>Σύνολο ανοιχτών τραπεζιών</span><span>{eur(tt)}</span></div>}
      {others.length > 0 && <>
        <div style={{ fontWeight: 800, margin: "12px 0 4px" }}>Άλλα ανοιχτά (πακέτα / διανομές / πρόχειρα)</div>
        {others.map((o) => <div key={o.id} style={row}><span>{o.label} <span style={{ color: "#6b7280", fontSize: 12.5 }}>· {KIND[o.kind] || o.kind}{o.drafts ? ` · ${o.drafts} πρόχειρα` : ""}</span></span><b>{eur(o.due)}</b></div>)}
        <div style={{ ...row, fontWeight: 900 }}><span>Σύνολο όλων των ανοιχτών</span><span>{eur(d.open_total)}</span></div>
      </>}
    </div>
  );
}

// Χ ημέρας: πρώτα οθόνη με όλες τις αναλύσεις, μετά εκτύπωση
function XDialog({ d, call, onClose, reload }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const box = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: 14 };
  const cbox = (c, bg) => ({ ...box, borderTop: `5px solid ${c}`, background: bg || "#fff" });
  const H = ({ c, children }) => <div style={{ fontWeight: 900, color: c, marginBottom: 4, fontSize: 15 }}>{children}</div>;
  const PAYC = { cash: "#15803d", card: "#1d4ed8", iris: "#7c3aed" };
  const TYPC = { table: "#b45309", counter: "#0f766e", phone: "#be185d", delivery: "#be185d", online: "#4338ca" };
  const Dot = ({ c }) => <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: c, marginRight: 7 }} />;
  const R = ({ l, v, b, tone }) => <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderTop: "1px solid #f0f0f0", fontSize: 14.5, fontWeight: b ? 900 : 500, color: tone }}><span>{l}</span><span style={{ fontVariantNumeric: "tabular-nums" }}>{v}</span></div>;
  const maxH = Math.max(1, ...Object.values(d.hours || {}));
  async function print() { setBusy(true); setMsg(""); try { await call("x"); setMsg("✓ Το Χ στάλθηκε για εκτύπωση"); await reload(); } catch (e) { setMsg(e.message); } setBusy(false); }
  return (
    <div onClick={() => !busy && onClose()} style={{ position: "fixed", inset: 0, background: "rgba(17,24,39,.55)", zIndex: 90, display: "grid", placeItems: "center", padding: 12 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#f8fafc", color: "#111827", borderRadius: 16, padding: 18, width: "min(900px,100%)", maxHeight: "92vh", overflow: "auto", display: "grid", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ fontSize: 21, fontWeight: 900, flex: 1 }}>📋 Χ ημέρας <span style={{ fontSize: 13.5, color: "#6b7280", fontWeight: 600 }}>· {tm(d.from)} → τώρα</span></div>
          <button onClick={print} disabled={busy} style={{ padding: "10px 16px", borderRadius: 10, border: 0, background: "#1f2937", color: "#fff", fontWeight: 800, fontSize: 15 }}>{busy ? "…" : "🖨 Εκτύπωση Χ"}</button>
          <button onClick={onClose} disabled={busy} style={{ padding: "10px 14px", borderRadius: 10, border: "1px solid #d1d5db", background: "#fff", fontWeight: 800 }}>✕</button>
        </div>
        {msg && <div style={{ fontWeight: 800, color: msg.startsWith("✓") ? "#15803d" : "#991b1b" }}>{msg}</div>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 10 }}>
          {[["Πωλήσεις", eur(d.gross), `${d.count} αποδείξεις`, "#15803d", "#f0fdf4"], ["Πιστωτικά", d.credits ? "−" + eur(d.credits) : eur(0), "ακυρώσεις", "#b91c1c", "#fef2f2"], ["ΚΑΘΑΡΑ", eur(d.net), "πωλήσεις − πιστωτικά", "#111827", "#f1f5f9"], ["Ανοιχτά", eur(d.open_total), `${d.open.length} παραγγελίες`, "#b45309", "#fffbeb"]].map(([l, v, sub, c, bg]) => (
            <div key={l} style={{ background: bg, border: `1px solid ${c}33`, borderLeft: `6px solid ${c}`, borderRadius: 12, padding: "10px 12px" }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: c, textTransform: "uppercase" }}>{l}</div>
              <div style={{ fontSize: 22, fontWeight: 900, color: c, fontVariantNumeric: "tabular-nums" }}>{v}</div>
              <div style={{ fontSize: 12, color: "#6b7280" }}>{sub}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 12 }}>
          <div style={cbox("#1d4ed8", "#f8faff")}>
            <H c="#1d4ed8">💳 Ανά τρόπο πληρωμής</H>
            {d.byPay.length ? d.byPay.map((x) => <R key={x.key} l={<span><Dot c={PAYC[x.key] || "#64748b"} />{x.label} ({x.n})</span>} v={eur(x.cents - (x.cr || 0))} />) : <R l="—" v="" />}
          </div>
          <div style={cbox("#0f766e", "#f6fffd")}>
            <H c="#0f766e">🍽 Ανά είδος παραγγελίας</H>
            {d.byType.length ? d.byType.map((x) => <R key={x.key} l={<span><Dot c={TYPC[x.key] || "#64748b"} />{x.label} ({x.n})</span>} v={eur(x.cents - (x.cr || 0))} />) : <R l="—" v="" />}
          </div>
          {d.waiters.length > 0 && <div style={cbox("#7c3aed", "#faf7ff")}>
            <H c="#7c3aed">👤 Ανά χρήστη</H>
            {d.waiters.map((w) => <R key={w.name} l={<span>{w.name} ({w.n}) <span style={{ fontSize: 12, color: "#15803d" }}>μετρ. {eur(w.cash_net)}</span>{w.owed !== w.cash_net && <span style={{ fontSize: 12, color: "#b45309" }}> · υπόλ. {eur(w.owed)}</span>}</span>} v={eur(w.cents)} />)}
            <R l="💶 Συρτάρι (αναμενόμενα)" v={eur((d.drawer || {}).expected)} b />
          </div>}
        </div>
        <OpenBox d={d} box={cbox("#b45309", "#fffdf7")} />
        <div style={cbox("#334155")}>
          <H c="#334155">🕒 Ανά ώρα</H>
          {Object.keys(d.hours || {}).length ? Object.keys(d.hours).map(Number).sort((a, b) => ((a + 18) % 24) - ((b + 18) % 24)).map((h) => (
            <div key={h} style={{ display: "grid", gridTemplateColumns: "48px 1fr 90px", gap: 8, alignItems: "center", fontSize: 13.5, padding: "2px 0" }}>
              <span>{String(h).padStart(2, "0")}:00</span>
              <div style={{ height: 12, background: "linear-gradient(90deg,#f59e0b,#dc2626)", borderRadius: 4, width: Math.max(2, (d.hours[h] / maxH) * 100) + "%" }} />
              <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{eur(d.hours[h])}</span>
            </div>
          )) : <div style={{ color: "#6b7280" }}>—</div>}
        </div>
      </div>
    </div>
  );
}
