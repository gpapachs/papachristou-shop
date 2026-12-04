import { useEffect, useState } from "react";
import { Icon } from "./ui";
import Stats from "../Stats";

// «Στατιστικά»: πωλήσεις online παραγγελιών (κανάλια, πληρωμές, προϊόντα…) + επισκέψεις ιστοσελίδας.

const eur = (c) => ((c || 0) / 100).toLocaleString("el-GR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const pad = (n) => String(n).padStart(2, "0");
const dStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const tStr = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const DAY_START = 6; // η «μέρα» του καταστήματος ξεκινά 06:00

export function preset(k) {
  const now = new Date();
  const start = new Date(now); start.setHours(DAY_START, 0, 0, 0);
  if (now < start) start.setDate(start.getDate() - 1);
  let from = new Date(start), to = new Date(now);
  if (k === "yesterday") { from.setDate(from.getDate() - 1); to = new Date(start); }
  if (k === "week") from.setDate(from.getDate() - 6);
  if (k === "month") from = new Date(now.getFullYear(), now.getMonth(), 1, DAY_START);
  if (k === "lastmonth") { from = new Date(now.getFullYear(), now.getMonth() - 1, 1, DAY_START); to = new Date(now.getFullYear(), now.getMonth(), 1, DAY_START); }
  if (k === "year") from = new Date(now.getFullYear(), 0, 1, DAY_START);
  return { fd: dStr(from), ft: tStr(from), td: dStr(to), tt: tStr(to) };
}
export const PRESETS = [["today", "Σήμερα"], ["yesterday", "Χθες"], ["week", "7 ημέρες"], ["month", "Αυτός ο μήνας"], ["lastmonth", "Προηγ. μήνας"], ["year", "Φέτος"]];

const TABS = [["overview", "Επισκόπηση"], ["channels", "Κανάλια"], ["orders", "Παραγγελίες"], ["cats", "Κατηγορίες"], ["prods", "Προϊόντα"], ["custs", "Πελάτες"], ["visits", "Επισκέψεις site"]];
const CH = { pickup: ["Παραλαβή", "#E07B12"], delivery: ["Διανομή", "#7C3AED"] };
const PAY = { cash: ["Μετρητά", "#0E9F6E"], card: ["Κάρτα", "#2563EB"] };
const ST = { new: ["Νέα", "warn"], accepted: ["Σε ετοιμασία", "warn"], ready: ["Έτοιμη", "warn"], out: ["Σε διανομή", "warn"], done: ["Ολοκληρώθηκε", "ok"], cancelled: ["Ακυρώθηκε", "bad"] };

export default function Sales() {
  const [rng, setRng] = useState(preset("today"));
  const [pk, setPk] = useState("today");
  const [q, setQ] = useState(null);
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("overview");

  const load = (r = rng) => {
    const from = new Date(`${r.fd}T${r.ft || "00:00"}`), to = new Date(`${r.td}T${r.tt || "23:59"}`);
    setQ({ from, to }); setErr("");
    fetch(`/api/admin/sales?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`)
      .then(async (x) => { const j = await x.json(); if (!x.ok) throw new Error(j.error || "Σφάλμα"); setD(j); })
      .catch((e) => setErr(e.message));
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);
  const pick = (k) => { const r = preset(k); setPk(k); setRng(r); load(r); };
  const set = (k, v) => { setPk(""); setRng({ ...rng, [k]: v }); };

  return (
    <div className="adm-stack">
      <section className="adm-card">
        <h2 className="adm-h2">Στατιστικά</h2>
        <p className="adm-sub2">Πωλήσεις, κανάλια &amp; απόδοση των online παραγγελιών για την επιλεγμένη περίοδο.</p>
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

      <div className="adm-seg-wrap"><div className="adm-seg">
        {TABS.map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
      </div></div>

      {tab === "visits" ? <Stats /> : (
        <>
          {err && <p style={{ color: "var(--a-bad)" }}>Δεν φορτώθηκαν τα στοιχεία: {err}</p>}
          {!d && !err && <p style={{ color: "var(--a-mute)" }}>Φόρτωση…</p>}
          {d && <Body d={d} tab={tab} />}
        </>
      )}
    </div>
  );
}

function Body({ d, tab }) {
  const t = d.totals;
  const noRec = t.live - t.withReceipt;
  const chRows = rowsOf(d.channels, CH);
  const payRows = rowsOf(d.payments, PAY);
  return (
    <>
      {(tab === "overview" || tab === "channels") && (
        <div className="sl-kpis">
          <Kpi icon="cart" tone="blue" label="Σύνολο παραγγελιών" value={t.orders} extra={t.cancelled ? <span className="sl-kx">{t.cancelled} ακυρωμένες</span> : null} />
          <Kpi icon="receipt" tone="violet" hl label="Παραγγελίες με απόδειξη" value={<>{t.withReceipt}<small> / {t.live}</small></>}
            extra={noRec > 0 ? <><span className="sl-kbad">Χωρίς {noRec}</span><span className="sl-kx">{eur(t.withReceiptCents)} / {eur(t.revenue)} (<b className="sl-neg">−{eur(t.revenue - t.withReceiptCents).replace(" €", "")} €</b>)</span></> : t.live ? <span className="sl-kok">Όλες με απόδειξη</span> : null} />
          <Kpi icon="euro" tone="green" label="Συνολικά έσοδα" value={eur(t.revenue)} extra={t.fees ? <span className="sl-kx">εκ των οποίων {eur(t.fees)} έξοδα αποστολής</span> : null} />
          <Kpi icon="trend" tone="amber" label="Μέση παραγγελία" value={eur(t.avg)} extra={t.items ? <span className="sl-kx">{t.items} τεμάχια συνολικά</span> : null} />
        </div>
      )}

      {tab === "overview" && <>
        <Report icon="stats" title="Συγκεντρωτική Αναφορά" sub={`${chRows.filter((r) => r.orders).length} ενεργά κανάλια πωλήσεων`} first="Κανάλι πωλήσεων" rows={chRows} kind="status" />
        <div className="adm-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))" }}>
          <section className="adm-card"><h3 className="adm-h3">Κίνηση ανά ώρα</h3><Hours hours={d.hours} /></section>
          <section className="adm-card"><h3 className="adm-h3">Τρόποι πληρωμής</h3><Mini rows={payRows} /></section>
        </div>
      </>}

      {tab === "channels" && <>
        <Report icon="stats" title="Κανάλια πωλήσεων" sub="Παραλαβή από το κατάστημα και διανομή" first="Κανάλι" rows={chRows} kind="status" />
        <Report icon="euro" title="Τρόποι πληρωμής" sub="Μετρητά και κάρτα (Viva)" first="Πληρωμή" rows={payRows} kind="status" />
      </>}

      {tab === "cats" && <Report icon="menu" title="Πωλήσεις ανά κατηγορία" sub={`${d.categories.length} κατηγορίες`} first="Κατηγορία" rows={d.categories.map((c) => ({ label: c.name, qty: c.qty, cents: c.cents }))} kind="qty" />}
      {tab === "prods" && <Report icon="menu" title="Πωλήσεις ανά προϊόν" sub={`${d.products.length} προϊόντα`} first="Προϊόν" rows={d.products.map((p) => ({ label: p.name, qty: p.qty, n: p.orders, cents: p.cents }))} kind="qty" />}
      {tab === "custs" && <Report icon="users" title="Πελάτες" sub="Με τις περισσότερες αγορές στην περίοδο" first="Πελάτης" rows={d.customers.map((c) => ({ label: c.name || "—", hint: c.phone, n: c.orders, cents: c.cents }))} kind="cust" />}
      {tab === "orders" && <Orders list={d.list} />}
    </>
  );
}

function rowsOf(obj, meta) {
  return Object.entries(meta).map(([k, [label, color]]) => ({ label, color, ...(obj[k] || { orders: 0, done: 0, open: 0, cancelled: 0, cents: 0 }) }));
}

function Kpi({ icon, tone, label, value, extra, hl }) {
  return (
    <div className={"sl-kpi" + (hl ? " hl" : "")}>
      <span className={"sl-ki " + tone}><Icon name={icon} size={22} /></span>
      <div style={{ minWidth: 0 }}>
        <div className="sl-kl">{label}</div>
        <div className="sl-kv">{value}</div>
        {extra && <div className="sl-ke">{extra}</div>}
      </div>
    </div>
  );
}

function Report({ icon, title, sub, first, rows, kind }) {
  const total = rows.reduce((s, r) => s + (r.cents || 0), 0);
  const sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
  const cols = kind === "status" ? [["orders", "Παραγγελίες"], ["done", "Ολοκληρωμένες", "ok"], ["open", "Εκκρεμείς", "warn"], ["cancelled", "Ακυρωμένες", "mute"]]
    : kind === "qty" ? [["qty", "Τεμάχια"], ...(rows.some((r) => r.n) ? [["n", "Παραγγελίες"]] : [])]
    : [["n", "Παραγγελίες"]];
  return (
    <section className="sl-rep">
      <header className="sl-rep-h">
        <span className="sl-rep-i"><Icon name={icon} size={20} /></span>
        <div><h3>{title}</h3><small>{sub}</small></div>
      </header>
      <div className="sl-tw">
        <table className="sl-t">
          <thead><tr><th>{first}</th>{cols.map(([k, l]) => <th key={k} className="c">{l}</th>)}<th className="r tot">Σύνολο</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={cols.length + 2} className="sl-empty">Δεν υπάρχουν δεδομένα για την περίοδο.</td></tr>}
            {rows.map((r, i) => {
              const pct = total ? (100 * (r.cents || 0)) / total : 0;
              return (
                <tr key={i}>
                  <td>
                    <div className="sl-lab">
                      {r.color ? <span className="sl-badge" style={{ background: r.color }}>{r.label}</span> : <span className="sl-name">{r.label}{r.hint && <small>{r.hint}</small>}</span>}
                      <span className="sl-bar"><i style={{ width: pct + "%" }} /></span>
                      <small className="sl-pct">{pct.toLocaleString("el-GR", { maximumFractionDigits: 1 })}% του τζίρου</small>
                    </div>
                  </td>
                  {cols.map(([k, , tone]) => <td key={k} className="c">{tone ? <span className={"sl-cnt " + tone}>{r[k] || 0}</span> : <b>{(r[k] || 0).toLocaleString("el-GR")}</b>}</td>)}
                  <td className="r tot"><b>{eur(r.cents)}</b></td>
                </tr>
              );
            })}
          </tbody>
          {rows.length > 0 && (
            <tfoot><tr><td>ΓΕΝΙΚΟ ΣΥΝΟΛΟ</td>{cols.map(([k, , tone]) => <td key={k} className={"c " + (tone || "")}>{sum(k).toLocaleString("el-GR")}</td>)}<td className="r tot">{eur(total)}</td></tr></tfoot>
          )}
        </table>
      </div>
    </section>
  );
}

function Mini({ rows }) {
  const total = rows.reduce((s, r) => s + r.cents, 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {rows.map((r) => (
        <div key={r.label}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, marginBottom: 6 }}>
            <span><span className="sl-dot" style={{ background: r.color }} />{r.label} <span style={{ color: "var(--a-mute)" }}>· {r.orders - r.cancelled} παρ.</span></span><b>{eur(r.cents)}</b>
          </div>
          <span className="sl-bar wide"><i style={{ width: (total ? (100 * r.cents) / total : 0) + "%", background: r.color }} /></span>
        </div>
      ))}
    </div>
  );
}

function Hours({ hours }) {
  const rows = hours.map((h, i) => ({ ...h, i })).filter((h) => h.i >= 11 || h.orders);
  const max = Math.max(1, ...rows.map((h) => h.cents));
  if (!rows.some((h) => h.orders)) return <p style={{ color: "var(--a-mute)", fontSize: 13, margin: 0 }}>Δεν υπάρχουν παραγγελίες στην περίοδο.</p>;
  return (
    <div className="sl-hours">
      {rows.map((h) => (
        <div key={h.i} title={`${pad(h.i)}:00 · ${h.orders} παρ. · ${eur(h.cents)}`}>
          <i style={{ height: Math.max(3, (100 * h.cents) / max) + "%" }} className={h.orders ? "" : "z"} />
          <small>{pad(h.i)}</small>
        </div>
      ))}
    </div>
  );
}

function Orders({ list }) {
  const fmt = (iso) => new Date(iso).toLocaleString("el-GR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <section className="sl-rep">
      <header className="sl-rep-h"><span className="sl-rep-i"><Icon name="cart" size={20} /></span><div><h3>Παραγγελίες</h3><small>{list.length} στην περίοδο</small></div></header>
      <div className="sl-tw">
        <table className="sl-t">
          <thead><tr><th>#</th><th>Ημ/νία</th><th>Πελάτης</th><th className="c">Κανάλι</th><th className="c">Πληρωμή</th><th className="c">Κατάσταση</th><th className="c">Απόδειξη</th><th className="r tot">Σύνολο</th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={8} className="sl-empty">Δεν υπάρχουν παραγγελίες στην περίοδο.</td></tr>}
            {list.map((o) => (
              <tr key={o.id}>
                <td><b>#{o.code}</b></td><td>{fmt(o.created_at)}</td><td>{o.name}</td>
                <td className="c"><span className="sl-badge sm" style={{ background: (CH[o.method] || [, "#64748b"])[1] }}>{(CH[o.method] || [o.method])[0]}</span></td>
                <td className="c">{(PAY[o.payment] || [o.payment])[0]}</td>
                <td className="c"><span className={"adm-pill " + (ST[o.status] || ["", ""])[1]}>{(ST[o.status] || [o.status])[0]}</span></td>
                <td className="c">{o.receipt ? <span className="adm-pill ok">{o.receipt}</span> : <span style={{ color: "var(--a-mute)" }}>—</span>}</td>
                <td className="r tot"><b style={o.status === "cancelled" ? { textDecoration: "line-through", opacity: 0.5 } : undefined}>{eur(o.total_cents)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
