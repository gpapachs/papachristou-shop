import React from "react";
import { useEffect, useMemo, useState } from "react";
import { Icon, toast } from "./ui";
import { preset, PRESETS } from "./Sales";

// «Αποδείξεις»: όλες οι αποδείξεις των online παραγγελιών, με αναζήτηση, άνοιγμα, επανεκτύπωση,
// έκδοση όσων λείπουν και εξαγωγή σε Excel (CSV) για τον λογιστή.

const eur = (c) => ((c || 0) / 100).toLocaleString("el-GR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const dt = (iso) => (iso ? new Date(iso).toLocaleString("el-GR", { timeZone: "Europe/Athens", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const STATES = [["all", "Όλες"], ["issued", "Εκδόθηκαν"], ["none", "Χωρίς απόδειξη"], ["error", "Σφάλματα / αναμονή"]];
const PROV = { wrapp: "Wrapp", viva: "Viva" };

export default function Receipts() {
  const [pk, setPk] = useState("month");
  const [rng, setRng] = useState(preset("month"));
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [st, setSt] = useState("all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");

  const load = (r = rng) => {
    const from = new Date(`${r.fd}T${r.ft || "00:00"}`), to = new Date(`${r.td}T${r.tt || "23:59"}`);
    setErr("");
    return fetch(`/api/admin/receipts?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`)
      .then(async (x) => { const j = await x.json(); if (!x.ok) throw new Error(j.error || "Σφάλμα"); setD(j); })
      .catch((e) => setErr(e.message));
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);
  const pick = (k) => { const r = preset(k); setPk(k); setRng(r); load(r); };
  const set = (k, v) => { setPk(""); setRng({ ...rng, [k]: v }); };

  const rows = useMemo(() => {
    if (!d) return [];
    const t = q.trim().toLowerCase();
    return d.rows.filter((r) => {
      if (st === "issued" && r.state !== "issued") return false;
      if (st === "none" && r.state !== "none") return false;
      if (st === "error" && !["error", "pending"].includes(r.state)) return false;
      if (!t) return true;
      const rc = r.receipt || {};
      return [r.code, r.name, r.phone, rc.mark, `${rc.series}${rc.num}`, rc.uid].some((x) => String(x || "").toLowerCase().includes(t));
    });
  }, [d, st, q]);

  const sum = useMemo(() => {
    const all = d ? d.rows : [];
    const iss = all.filter((r) => r.state === "issued");
    const none = all.filter((r) => r.state === "none" && r.status !== "cancelled");
    const bad = all.filter((r) => r.state === "error" || r.state === "pending");
    const tot = (a) => a.reduce((s, r) => s + (r.total_cents || 0), 0);
    return { iss: iss.length, issC: tot(iss), none: none.length, noneC: tot(none), bad: bad.length };
  }, [d]);

  async function issue(r) {
    if (!window.confirm(`Έκδοση απόδειξης για #${r.code} (${eur(r.total_cents)}, ${r.payment === "card" ? "κάρτα" : "μετρητά"});`)) return;
    setBusy(r.id);
    try {
      const x = await fetch("/api/admin/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id, action: "receipt" }) });
      const j = await x.json();
      if (!x.ok) throw new Error(j.error || "Σφάλμα");
      toast(`🧾 Εκδόθηκε απόδειξη για #${r.code}`);
      await load();
    } catch (e) { toast("Απέτυχε: " + e.message, "bad"); await load(); }
    setBusy("");
  }

  function reprint(r) {
    const w = window.open(`/admin/print?id=${r.id}&only=receipt&auto=1&copy=${encodeURIComponent("ΕΠΑΝΕΚΤΥΠΩΣΗ")}`, "_blank", "width=420,height=700");
    if (!w) toast("Ο browser μπλόκαρε το παράθυρο εκτύπωσης.", "bad");
  }

  function exportCsv() {
    const H = ["Ημ/νία παραγγελίας", "Παραγγελία", "Πελάτης", "Τηλέφωνο", "Τρόπος", "Πληρωμή", "Πάροχος", "Σειρά", "Αριθμός", "ΜΑΡΚ", "UID", "Ημ/νία έκδοσης", "Ποσό", "Κατάσταση", "Κωδ. συναλλαγής Viva"];
    const lab = { issued: "Εκδόθηκε", none: "Χωρίς απόδειξη", error: "Σφάλμα", pending: "Σε αναμονή" };
    // προστασία από «formula injection» στο Excel (κελιά που αρχίζουν με = + - @)
    const cell = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [H.join(";")].concat(rows.map((r) => {
      const rc = r.receipt || {};
      return [dt(r.created_at), "#" + r.code, r.name, r.phone, r.method === "delivery" ? "Διανομή" : "Παραλαβή", r.payment === "card" ? "Κάρτα" : "Μετρητά",
        rc.provider ? PROV[rc.provider] + (rc.staging ? " (δοκιμή)" : "") : "", rc.series, rc.num, rc.mark, rc.uid, rc.issued_at ? dt(rc.issued_at) : "",
        ((r.total_cents || 0) / 100).toFixed(2).replace(".", ","), lab[r.state], r.payment === "card" ? r.viva_tx || "" : ""].map(cell).join(";")
        + (r.credit && r.credit.mark ? "\r\n" + [dt(r.credit.issued_at || r.created_at), "#" + r.code + " (πιστωτικό)", r.name, r.phone, r.method === "delivery" ? "Διανομή" : "Παραλαβή", r.payment === "card" ? "Κάρτα" : "Μετρητά",
          PROV[r.credit.provider] || "", r.credit.series, r.credit.num, r.credit.mark, r.credit.uid, r.credit.issued_at ? dt(r.credit.issued_at) : "",
          (r.credit.total_cents / 100).toFixed(2).replace(".", ","), "Πιστωτικό (για " + (rc.series || "") + " " + (rc.num ?? "") + ")", ""].map(cell).join(";") : "");
    }));
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `apodeixeis_${rng.fd}_${rng.td}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  return (
    <div className="adm-stack">
      <section className="adm-card">
        <h2 className="adm-h2">Αποδείξεις</h2>
        <p className="adm-sub2">Οι αποδείξεις λιανικής των online παραγγελιών του site. Οι αποδείξεις του ταμείου (FastOrder) δεν εμφανίζονται εδώ.</p>
        <div className="sl-filter">
          <label className="sl-field sl-preset">
            <Icon name="clock" size={18} />
            <select value={pk} onChange={(e) => e.target.value && pick(e.target.value)}>
              {!pk && <option value="">Προσαρμογή</option>}
              {PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <input className="sl-field" type="date" value={rng.fd} onChange={(e) => set("fd", e.target.value)} />
          <input className="sl-field sl-t" type="time" value={rng.ft} onChange={(e) => set("ft", e.target.value)} />
          <span className="sl-dash">—</span>
          <input className="sl-field" type="date" value={rng.td} onChange={(e) => set("td", e.target.value)} />
          <input className="sl-field sl-t" type="time" value={rng.tt} onChange={(e) => set("tt", e.target.value)} />
          <button className="adm-btn sl-go" onClick={() => load()}><Icon name="search" size={17} /> Αναζήτηση</button>
        </div>
      </section>

      <div className="sl-kpis">
        <div className="sl-kpi"><span className="sl-ki green"><Icon name="receipt" size={22} /></span><div><div className="sl-kl">Εκδόθηκαν</div><div className="sl-kv">{sum.iss}</div><div className="sl-ke"><span className="sl-kx">{eur(sum.issC)}</span></div></div></div>
        <div className={"sl-kpi" + (sum.none ? " hl" : "")}><span className="sl-ki amber"><Icon name="receipt" size={22} /></span><div><div className="sl-kl">Χωρίς απόδειξη</div><div className="sl-kv">{sum.none}</div><div className="sl-ke">{sum.none ? <span className="sl-kbad">{eur(sum.noneC)}</span> : <span className="sl-kok">Καμία εκκρεμότητα</span>}</div></div></div>
        <div className="sl-kpi"><span className="sl-ki violet"><Icon name="clock" size={22} /></span><div><div className="sl-kl">Σφάλματα / αναμονή</div><div className="sl-kv">{sum.bad}</div><div className="sl-ke"><span className="sl-kx">χρειάζονται έλεγχο</span></div></div></div>
        <div className="sl-kpi"><span className="sl-ki blue"><Icon name="down" size={22} /></span><div><div className="sl-kl">Εξαγωγή για τον λογιστή</div><button className="adm-btn" style={{ marginTop: 8 }} onClick={exportCsv} disabled={!rows.length}><Icon name="down" size={15} /> Excel (CSV)</button><div className="sl-ke"><span className="sl-kx">{rows.length} γραμμές με τα τωρινά φίλτρα</span></div></div></div>
      </div>

      <div className="adm-seg-wrap" style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <div className="adm-seg" style={{ flex: "1 1 420px", minWidth: 0 }}>
          {STATES.map(([k, l]) => <button key={k} className={st === k ? "on" : ""} onClick={() => setSt(k)}>{l}</button>)}
        </div>
        <div style={{ position: "relative", flex: "1 1 240px" }}>
          <Icon name="search" size={16} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", opacity: 0.5 }} />
          <input className="adm-in" style={{ width: "100%", paddingLeft: 36, height: 44 }} placeholder="Αναζήτηση: #παραγγελία, πελάτης, ΜΑΡΚ, αριθμός…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {err && <p style={{ color: "var(--a-bad)" }}>Δεν φορτώθηκαν οι αποδείξεις: {err}</p>}
      {!d && !err && <p style={{ color: "var(--a-mute)" }}>Φόρτωση…</p>}
      {d && (d.demo || []).length > 0 && (
        <section className="sl-rep">
          <header className="sl-rep-h"><span className="sl-rep-i"><Icon name="receipt" size={20} /></span><div><h3>Δοκιμαστικές αποδείξεις (Wrapp demo)</h3><small>Χωρίς φορολογική ισχύ — για έλεγχο από τον λογιστή</small></div></header>
          <div className="sl-tw">
            <table className="sl-t">
              <thead><tr><th>Ημ/νία</th><th>Απόδειξη</th><th className="c">Πληρωμή</th><th>ΜΑΡΚ</th><th className="r tot">Ποσό</th><th className="c">Ενέργειες</th></tr></thead>
              <tbody>
                {d.demo.map((r) => (
                  <tr key={r.id}>
                    <td style={{ whiteSpace: "nowrap" }}>{dt(r.created_at)}</td>
                    <td><span className="adm-pill ok">{r.series} {r.num} · δοκιμή</span><div style={{ fontSize: 12, color: "var(--a-mute)" }}>{r.method === "delivery" ? "με έξοδα αποστολής" : "χωρίς αποστολή"}</div></td>
                    <td className="c">{r.payment === "card" ? "Κάρτα" : "Μετρητά"}</td>
                    <td style={{ fontVariantNumeric: "tabular-nums", fontSize: 13 }}>{r.mark || "—"}</td>
                    <td className="r tot"><b>{eur(r.total_cents)}</b></td>
                    <td className="c" style={{ whiteSpace: "nowrap" }}>
                      <button className="adm-btn sm" onClick={() => { const w = window.open(`/admin/print?demo=${encodeURIComponent(r.id)}`, "_blank", "width=440,height=820"); if (!w) toast("Ο browser μπλόκαρε το παράθυρο.", "bad"); }}>👁 Προβολή</button>{" "}
                      <button className="adm-btn ghost sm" title="Εκτύπωση / αποθήκευση PDF" onClick={() => { const w = window.open(`/admin/print?demo=${encodeURIComponent(r.id)}&pdf=1&auto=1`, "_blank", "width=440,height=820"); if (!w) toast("Ο browser μπλόκαρε το παράθυρο.", "bad"); }}>🖨 PDF</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {d && (
        <section className="sl-rep">
          <header className="sl-rep-h"><span className="sl-rep-i"><Icon name="receipt" size={20} /></span><div><h3>Αποδείξεις online παραγγελιών</h3><small>{rows.length} εγγραφές</small></div></header>
          <div className="sl-tw">
            <table className="sl-t">
              <thead><tr><th>Ημ/νία</th><th>Παραγγελία</th><th>Πελάτης</th><th className="c">Πληρωμή</th><th>Απόδειξη</th><th>ΜΑΡΚ</th><th className="c">Πάροχος</th><th className="r tot">Ποσό</th><th className="c">Ενέργειες</th></tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={9} className="sl-empty">Δεν υπάρχουν εγγραφές με αυτά τα φίλτρα.</td></tr>}
                {rows.map((r) => {
                  const rc = r.receipt || {};
                  const cr = r.credit;
                  return (
                    <React.Fragment key={r.id}>
                    <tr>
                      <td style={{ whiteSpace: "nowrap" }}>{dt(rc.issued_at && /T/.test(rc.issued_at) ? rc.issued_at : r.created_at)}</td>
                      <td><b>#{r.code}</b><div style={{ fontSize: 12, color: "var(--a-mute)" }}>{r.method === "delivery" ? "Διανομή" : "Παραλαβή"}{r.status === "cancelled" ? " · ακυρώθηκε" : ""}</div></td>
                      <td>{r.name}<div style={{ fontSize: 12, color: "var(--a-mute)" }}>{r.phone}</div></td>
                      <td className="c">{r.payment === "card" ? "Κάρτα" : "Μετρητά"}</td>
                      <td>
                        {r.state === "issued" && <span className="adm-pill ok">{rc.series}{rc.num}{rc.staging ? " · δοκιμή" : ""}</span>}
                        {r.state === "none" && <span className="adm-pill warn">Χωρίς απόδειξη</span>}
                        {r.state === "pending" && <span className="adm-pill warn">Σε αναμονή ΑΑΔΕ</span>}
                        {r.state === "error" && <span className="adm-pill bad" title={rc.error}>Σφάλμα</span>}
                        {r.state === "error" && <div style={{ fontSize: 11.5, color: "var(--a-bad)", maxWidth: 260, marginTop: 4 }}>{rc.error}</div>}
                      </td>
                      <td style={{ fontVariantNumeric: "tabular-nums", fontSize: 13 }}>{rc.mark || "—"}</td>
                      <td className="c">{rc.provider ? PROV[rc.provider] : "—"}</td>
                      <td className="r tot"><b>{eur(r.total_cents)}</b></td>
                      <td className="c" style={{ whiteSpace: "nowrap" }}>
                        {r.state === "issued" && rc.url && <a className="adm-btn ghost sm" href={rc.url} target="_blank" rel="noreferrer" title="Άνοιγμα απόδειξης"><Icon name="ext" size={14} /> Άνοιγμα</a>}{" "}
                        <button className="adm-btn ghost sm" title="Επανεκτύπωση απόδειξης (αντίγραφο)" onClick={() => reprint(r)}>🖨</button>{" "}
                        {r.state === "issued" && <button className="adm-btn ghost sm" title="PDF απόδειξης — διάλεξε «Αποθήκευση ως PDF»" onClick={() => { const w = window.open(`/admin/print?id=${r.id}&only=receipt&pdf=1&auto=1`, "_blank", "width=460,height=820"); if (!w) toast("Ο browser μπλόκαρε το παράθυρο.", "bad"); }}>📄 PDF</button>}{" "}
                        {r.state !== "issued" && r.state !== "pending" && r.status !== "cancelled" && (r.payment === "cash" || r.paid) && (
                          <button className="adm-btn sm" disabled={busy === r.id} onClick={() => issue(r)}>{busy === r.id ? "…" : "🧾 Έκδοση"}</button>
                        )}
                      </td>
                    </tr>
                    {cr && (
                      <tr style={{ background: "rgba(220,53,69,.05)" }}>
                        <td style={{ whiteSpace: "nowrap" }}>{cr.issued_at ? dt(cr.issued_at) : "—"}</td>
                        <td colSpan={3} style={{ fontSize: 12.5, color: "var(--a-mute)" }}>↩ Πιστωτικό για την απόδειξη {rc.series} {rc.num} (#{r.code})</td>
                        <td>{cr.mark ? <span className="adm-pill bad">{cr.series} {cr.num}</span> : <span className="adm-pill bad" title={cr.error}>Πιστωτικό: σφάλμα</span>}{!cr.mark && cr.error && <div style={{ fontSize: 11.5, color: "var(--a-bad)", maxWidth: 260, marginTop: 4 }}>{cr.error}</div>}</td>
                        <td style={{ fontVariantNumeric: "tabular-nums", fontSize: 13 }}>{cr.mark || "—"}</td>
                        <td className="c">{PROV[cr.provider] || "—"}</td>
                        <td className="r tot"><b style={{ color: "var(--a-bad)" }}>{cr.mark ? eur(cr.total_cents) : "—"}</b></td>
                        <td className="c">{cr.mark && cr.url && <a className="adm-btn ghost sm" href={cr.url} target="_blank" rel="noreferrer" title="Άνοιγμα πιστωτικού"><Icon name="ext" size={14} /> Άνοιγμα</a>}</td>
                      </tr>
                    )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
