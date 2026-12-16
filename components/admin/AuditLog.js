// Ημερολόγιο κινήσεων POS: ποιος έκανε τι και γιατί (ακυρώσεις, εκπτώσεις/αλλαγές τιμής, μεταφορές, «τελείωσε», παραδόσεις ταμείου)
import { useEffect, useState } from "react";

const eur = (c) => ((Number(c) || 0) / 100).toLocaleString("el-GR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const tm = (iso) => new Date(iso).toLocaleString("el-GR", { timeZone: "Europe/Athens", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const K = {
  cancel_note: ["✖ Ακυρωτικό ΔΕΠΑ", "#b91c1c"], cancel_round: ["✖ Ακύρωση ΔΕΠΑ (γύρου)", "#b91c1c"], void: ["✖ Ακύρωση παραγγελίας", "#991b1b"], void_table: ["✖ Ακύρωση τραπεζιού", "#991b1b"],
  auto_close: ["◌ Αυτόματο κλείσιμο (άδειο)", "#64748b"], move: ["⇄ Μεταφορά τραπεζιού", "#7c3aed"], move_out: ["⇄ Μεταφορά ειδών (από)", "#7c3aed"], move_in: ["⇄ Μεταφορά ειδών (προς)", "#7c3aed"],
  merge_in: ["⇄ Ένωση (προς)", "#7c3aed"], merge_out: ["⇄ Ένωση (από)", "#7c3aed"], price: ["€ Αλλαγή τιμής / έκπτωση", "#d97706"], soldout: ["🚫 Τελείωσε", "#be123c"], soldout_back: ["✓ Υπάρχει ξανά", "#15803d"],
  handover: ["💶 Παράδοση ταμείου", "#15803d"], credit: ["↩ Πιστωτικό", "#b91c1c"], reopen: ["↺ Επαναφορά", "#0f766e"], pos_abort: ["⚠ Ακύρωση πληρωμής κάρτας", "#b45309"],
};
function detail(e) {
  const d = e.data || {};
  switch (e.kind) {
    case "price": return `${d.qty || 1}× ${d.name}: ${eur(d.from)} → ${eur(d.to)}${d.orig != null && d.orig !== d.from ? ` (αρχική ${eur(d.orig)})` : ""}${d.reason ? " · «" + d.reason + "»" : ""}`;
    case "cancel_note": return `${d.line ? `${d.qty || ""}× ${d.line}` : ""}${d.reason ? " · «" + d.reason + "»" : ""}${d.mark ? " · ΜΑΡΚ " + d.mark : ""}`;
    case "cancel_round": case "void": return `${(d.items || []).join(", ")}${d.reason ? " · «" + d.reason + "»" : ""}`;
    case "move": return `${d.from} → ${d.to}`;
    case "move_out": case "merge_out": return `→ ${d.to || d.into || ""} · ${(d.items || []).join(", ")}`;
    case "move_in": case "merge_in": return `← ${d.from || ""} · ${(d.items || []).join(", ")}`;
    case "soldout": case "soldout_back": return d.name || "";
    case "handover": return `${d.waiter}: παρέδωσε ${eur(d.counted)} (αναμενόμενα ${eur(d.expected)}${d.diff ? `, διαφορά ${d.diff > 0 ? "+" : ""}${eur(d.diff)}` : ""})`;
    case "credit": return `${eur(d.total)}${d.reason ? " · «" + d.reason + "»" : ""}`;
    default: return d.reason ? "«" + d.reason + "»" : "";
  }
}

export default function AuditLog() {
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Athens" });
  const [from, setFrom] = useState(new Date(Date.now() - 6 * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Athens" }));
  const [to, setTo] = useState(today);
  const [kind, setKind] = useState("");
  const [who, setWho] = useState("");
  const [d, setD] = useState(null), [err, setErr] = useState("");
  async function load() {
    setErr("");
    try {
      const q = new URLSearchParams({ from: from + "T00:00:00+02:00", to: to + "T23:59:59+02:00", ...(kind ? { kind } : {}) });
      const r = await fetch("/api/admin/pos-log?" + q); const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Σφάλμα");
      setD(j);
    } catch (e) { setErr(e.message); }
  }
  useEffect(() => { load(); }, [from, to, kind]);
  const users = d ? [...new Set(d.list.map((e) => e.who).filter(Boolean))].sort() : [];
  const list = d ? d.list.filter((e) => !who || e.who === who) : [];
  const inp = { padding: "8px 10px", borderRadius: 9, border: "1px solid #cbd5e1", fontSize: 14, background: "#fff", color: "#111827" };
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", background: "#f8fafc", border: "1px solid #e5e7eb", borderRadius: 12, padding: 10 }}>
        <input type="date" style={inp} value={from} onChange={(e) => setFrom(e.target.value)} /> →
        <input type="date" style={inp} value={to} onChange={(e) => setTo(e.target.value)} />
        <select style={inp} value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Όλες οι κινήσεις</option>{Object.entries(K).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <select style={inp} value={who} onChange={(e) => setWho(e.target.value)}><option value="">Όλοι οι χρήστες</option>{users.map((u) => <option key={u}>{u}</option>)}</select>
        <span style={{ flex: 1 }} />
        <b style={{ color: "#475569" }}>{list.length} κινήσεις</b>
      </div>
      {err && <div style={{ color: "#991b1b", fontWeight: 700 }}>{err}</div>}
      {!d ? <div>Φόρτωση…</div> : !list.length ? <div style={{ color: "#6b7280", padding: 20 }}>Καμία κίνηση στο διάστημα.</div> : (
        <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, overflow: "hidden" }}>
          {list.map((e) => {
            const [l, c] = K[e.kind] || [e.kind, "#475569"];
            return (
              <div key={e.id} style={{ display: "grid", gridTemplateColumns: "110px 210px 1fr", gap: 10, padding: "9px 12px", borderTop: "1px solid #f1f5f9", borderLeft: `5px solid ${c}`, alignItems: "baseline", fontSize: 14 }}>
                <span style={{ color: "#64748b", fontVariantNumeric: "tabular-nums" }}>{tm(e.at)}</span>
                <span><b style={{ color: c }}>{l}</b><div style={{ fontSize: 12.5, color: "#475569" }}>{e.who || "—"}{e.table ? " · " + e.table : ""}</div></span>
                <span style={{ color: "#111827" }}>{detail(e)}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
