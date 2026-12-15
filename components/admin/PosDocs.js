// Αρχείο παραστατικών ταμείου (ΔΕΠΑ 8.6, ακυρώσεις, αποδείξεις 11.1, πιστωτικά 11.4) με φίλτρα και CSV
import { useEffect, useState } from "react";
import { Card, toast } from "./ui";

const eur = (c) => (c == null ? "—" : ((c || 0) / 100).toLocaleString("el-GR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €");
const dt = (iso) => new Date(iso).toLocaleString("el-GR", { timeZone: "Europe/Athens", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const day = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const PAY = { cash: "Μετρητά", card: "Κάρτα", iris: "IRIS" };
const TONE = { "8.6": "#1d4ed8", "8.6x": "#b45309", "11.1": "#15803d", "11.4": "#b91c1c" };

export default function PosDocs() {
  const [from, setFrom] = useState(day(new Date(Date.now() - 2 * 864e5)));
  const [to, setTo] = useState(day(new Date()));
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const [d, setD] = useState(null);
  const load = async () => {
    try { const r = await fetch(`/api/admin/pos-docs?from=${from}&to=${to}`); const j = await r.json(); if (!r.ok) throw new Error(j.error); setD(j); } catch (e) { toast(e.message, "bad"); }
  };
  useEffect(() => { load(); }, [from, to]);
  const list = ((d && d.docs) || []).filter((x) => (!type || x.type === type) && (!q || `${x.table || ""} ${x.mark || ""} ${x.num || ""} ${(x.items || []).join(" ")} ${x.who || ""}`.toLowerCase().includes(q.toLowerCase())));
  const cnt = (t) => ((d && d.docs) || []).filter((x) => x.type === t).length;
  function csv() {
    const rows = [["Ημερομηνία", "Τύπος", "Τραπέζι/παραγγελία", "Σειρά/Αρ.", "ΜΑΡΚ", "Σχετικό ΜΑΡΚ", "Ποσό", "Πληρωμή", "Χρήστης", "Είδη"]].concat(list.map((x) => [dt(x.at), x.label, x.table || "", x.num || "", x.mark || "", x.of || (x.marks || []).join(" "), x.total == null ? "" : (x.total / 100).toFixed(2).replace(".", ","), PAY[x.payment] || "", x.who || "", (x.items || []).join(", ")]));
    const blob = new Blob(["﻿" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `parastatika-tameiou_${from}_${to}.csv`; a.click();
  }
  return (
    <Card title="Αρχείο παραστατικών ταμείου" sub="Όλα τα ΔΕΠΑ (8.6), οι ακυρώσεις τους, οι αποδείξεις (11.1) και τα πιστωτικά (11.4) που βγήκαν από το ταμείο/κινητά."
      right={<button className="adm-btn ghost sm" onClick={csv}>⬇ CSV</button>}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <input className="adm-in" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span>→</span>
        <input className="adm-in" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        {[["", "Όλα"], ["8.6", `ΔΕΠΑ (${cnt("8.6")})`], ["8.6x", `Ακυρώσεις (${cnt("8.6x")})`], ["11.1", `Αποδείξεις (${cnt("11.1")})`], ["11.4", `Πιστωτικά (${cnt("11.4")})`]].map(([k, l]) => (
          <button key={k} className={"adm-btn sm" + (type === k ? "" : " ghost")} onClick={() => setType(k)}>{l}</button>
        ))}
        <input className="adm-in" placeholder="Αναζήτηση (τραπέζι, ΜΑΡΚ, είδος…)" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
      </div>
      {!d ? "Φόρτωση…" : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr style={{ textAlign: "left", color: "var(--a-mute)", fontSize: 12 }}><th style={{ padding: 6 }}>Ώρα</th><th>Τύπος</th><th>Τραπέζι</th><th>ΜΑΡΚ</th><th style={{ textAlign: "right" }}>Ποσό</th><th>Λεπτομέρειες</th><th /></tr></thead>
            <tbody>
              {list.map((x, i) => (
                <tr key={i} style={{ borderTop: "1px solid var(--a-line, #eee)", verticalAlign: "top" }}>
                  <td style={{ padding: 6, whiteSpace: "nowrap" }}>{dt(x.at)}</td>
                  <td><b style={{ color: TONE[x.type] }}>{x.label}</b>{x.num ? <div style={{ fontSize: 12, color: "var(--a-mute)" }}>{x.num}</div> : null}{x.provider ? <div style={{ fontSize: 11.5, color: "var(--a-mute)" }}>{x.provider}</div> : null}</td>
                  <td>{x.table || "—"}{x.who ? <div style={{ fontSize: 12, color: "var(--a-mute)" }}>{x.who}</div> : null}</td>
                  <td style={{ fontVariantNumeric: "tabular-nums" }}>{x.mark || <span style={{ color: "#b91c1c" }}>χωρίς ΜΑΡΚ</span>}{x.of ? <div style={{ fontSize: 12, color: "var(--a-mute)" }}>για {x.of}</div> : null}{x.marks && x.marks.length ? <div style={{ fontSize: 12, color: "var(--a-mute)" }}>ΔΕΠΑ: {x.marks.join(", ")}</div> : null}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap", fontWeight: 700, color: x.total < 0 ? "#b91c1c" : undefined }}>{eur(x.total)}{x.payment ? <div style={{ fontSize: 12, fontWeight: 400, color: "var(--a-mute)" }}>{PAY[x.payment] || x.payment}</div> : null}</td>
                  <td style={{ maxWidth: 320, fontSize: 12.5 }}>{(x.items || []).join(", ")}{x.reason ? <div style={{ color: "#b45309" }}>Λόγος: {x.reason}</div> : null}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {x.url && <a className="adm-btn ghost sm" href={x.url} target="_blank" rel="noreferrer">Άνοιγμα</a>}
                    {x.type === "11.1" && x.id && <button className="adm-btn ghost sm" onClick={async () => { const r = await fetch("/api/admin/pos-docs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "receipt", id: x.id }) }); const j = await r.json(); toast(j.error || "Στάλθηκε για εκτύπωση (ΑΝΤΙΓΡΑΦΟ)", j.error ? "bad" : undefined); }}>🖨 Απόδειξη</button>}
                    {x.type === "8.6" && x.ticket_id && <button className="adm-btn ghost sm" onClick={async () => { const r = await fetch("/api/admin/pos-docs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "depa", ticket_id: x.ticket_id }) }); const j = await r.json(); toast(j.error || "Στάλθηκε για εκτύπωση", j.error ? "bad" : undefined); }}>🖨 ΔΕΠΑ</button>}
                  </td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={7} style={{ padding: 10, color: "var(--a-mute)" }}>Κανένα παραστατικό.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
