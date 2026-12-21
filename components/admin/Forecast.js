import { useEffect, useMemo, useState } from "react";

const eur = (c) => (Number(c || 0) / 100).toLocaleString("el-GR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const dayAth = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/Athens" });
const hourAth = (iso) => Number(new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/Athens", hour: "2-digit", hour12: false })) % 24;
const plus = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9α-ω]+/g, "");
const fmtD = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("el-GR", { weekday: "short", day: "numeric", month: "short" });

async function api(body) {
  const r = await fetch("/api/admin/forecast" + (body ? "" : ""), body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Σφάλμα " + r.status);
  return j;
}

// Συγκεντρωτικά από backup FastOrder — γίνεται ΣΤΟΝ BROWSER: στον server πάνε μόνο ποσότητες ανά ημέρα/είδος (όχι πελάτες).
async function aggregateFO(files, menu) {
  const get = (n) => files.find((f) => f.name.toLowerCase() === n);
  const need = ["orders.json", "order_items.json", "products.json"];
  const miss = need.filter((n) => !get(n));
  if (miss.length) throw new Error("Λείπουν αρχεία: " + miss.join(", ") + ". Διάλεξε τα 3 αρχεία από τον φάκελο του backup.");
  const rd = async (n) => JSON.parse(await get(n).text());
  const [orders, items, prods] = [await rd("orders.json"), await rd("order_items.json"), await rd("products.json")];
  const ours = {}; (menu.products || []).forEach((p) => (ours[norm(p.name)] = p.id));
  const map = {}, names = {}; let matched = 0;
  for (const p of prods) { const k = ours[norm(p.name_el || p.name)]; if (k) { map[p.id] = k; matched++; } else { map[p.id] = "fo:" + String(p.name_el || p.name).slice(0, 60); names[map[p.id]] = String(p.name_el || p.name).slice(0, 60); } }
  const ok = new Map();
  for (const o of orders) {
    if (o.deleted || o.status === "cancelled" || !(Number(o.total_amount) > 0.5)) continue; // ακυρωμένες / δοκιμαστικές
    ok.set(o.id, o);
  }
  const days = {};
  const D = (d) => days[d] || (days[d] = { p: {}, n: 0, c: 0, h: Array(24).fill(0), ch: {} });
  for (const o of ok.values()) { const x = D(dayAth(o.created_at)); x.n++; x.c += Math.round(Number(o.total_amount) * 100); x.h[hourAth(o.created_at)]++; const ch = o.order_source || "other"; x.ch[ch] = (x.ch[ch] || 0) + 1; }
  for (const it of items) {
    if (it.is_cancelled) continue; const o = ok.get(it.order_id); if (!o) continue;
    const k = map[it.product_id]; if (!k) continue;
    const x = D(dayAth(o.created_at)); x.p[k] = (x.p[k] || 0) + (Number(it.quantity) || 0);
  }
  const ds = Object.keys(days).sort();
  return { days, names, src: { fo: { from: ds[0], to: ds[ds.length - 1], at: new Date().toISOString(), orders: ok.size } }, matched, total: prods.length };
}

export default function Forecast() {
  const tomorrow = plus(dayAth(new Date().toISOString()), 1);
  const [date, setDate] = useState(tomorrow);
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [conv, setConvS] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const load = (dt) => { setErr(""); setD(null); fetch("/api/admin/forecast?date=" + dt).then((r) => r.json()).then((j) => { if (j.error) throw new Error(j.error); setD(j); setConvS(j.conv || {}); }).catch((e) => setErr(e.message)); };
  useEffect(() => { load(date); }, [date]);

  const doImport = async (fl) => {
    setBusy("Διαβάζω το backup…"); setErr("");
    try {
      const menu = await (await fetch("/api/admin/menu")).json();
      const a = await aggregateFO([...fl], menu);
      setBusy(`Αποθήκευση ${Object.keys(a.days).length} ημερών…`);
      const r = await api({ action: "import", days: a.days, names: a.names, src: a.src });
      alertMsg(`✓ ${r.imported} ημέρες από FastOrder (${a.src.fo.from} → ${a.src.fo.to}). Αντιστοιχίστηκαν ${a.matched}/${a.total} είδη με το μενού.`);
      load(date);
    } catch (e) { setErr(e.message); }
    setBusy("");
  };
  const [msg, alertMsg] = useState("");
  const saveConv = async () => { setBusy("Αποθήκευση…"); try { await api({ action: "conv", conv }); alertMsg("✓ Αποθηκεύτηκαν οι μετατροπές σε κιλά"); load(date); } catch (e) { setErr(e.message); } setBusy(""); };

  const maxH = d && d.hours ? Math.max(1, ...d.hours) : 1;
  const hrs = d && d.hours ? d.hours.map((v, i) => [i, v]).filter(([i]) => i >= 10 && i <= 23) : [];
  const groups = useMemo(() => { if (!d || !d.items) return []; const g = {}; d.items.forEach((it) => (g[it.cat || "—"] = g[it.cat || "—"] || []).push(it)); return Object.entries(g); }, [d]);
  const mats = useMemo(() => [...new Set(Object.values(conv || {}).map((c) => c.m))], [conv]);

  return (
    <div className="fc">
      <style>{CSS}</style>
      <div className="fc-top">
        <div className="fc-days">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => { const dt = plus(tomorrow, i - 1); return <button key={dt} className={dt === date ? "on" : ""} onClick={() => setDate(dt)}>{i === 0 ? "Σήμερα" : i === 1 ? "Αύριο" : fmtD(dt)}</button>; })}
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </div>
      </div>
      {err && <div className="fc-err">{err}</div>}
      {msg && <div className="fc-ok" onClick={() => alertMsg("")}>{msg}</div>}
      {busy && <div className="fc-ok">{busy}</div>}
      {!d && !err && <div className="fc-load">Υπολογισμός…</div>}
      {d && d.empty && (
        <div className="fc-card"><b>Δεν υπάρχει ακόμη ιστορικό για {d.wd}.</b><p>Ανέβασε ένα backup του FastOrder παρακάτω για να ξεκινήσει η πρόβλεψη.</p></div>
      )}
      {d && !d.empty && (
        <>
          <div className="fc-kpis">
            <div className="fc-k big"><span>{fmtD(d.date)}{d.holiday ? " · " + d.holiday : ""}</span><b>~{d.orders} παραγγελίες</b><i>τζίρος ~{eur(d.revenue)}</i></div>
            <div className="fc-k"><span>Καιρός</span><b>{d.weather ? d.weather.txt : "—"}</b><i>{d.weather ? `${Math.round(d.weather.tmin)}–${Math.round(d.weather.tmax)}° · βροχή ${d.weather.prob ?? 0}%` : "δεν υπάρχει πρόγνωση"}</i></div>
            <div className="fc-k"><span>Τάση 2 εβδομάδων</span><b className={d.trend > 1.02 ? "up" : d.trend < 0.98 ? "dn" : ""}>{d.trend > 1 ? "+" : ""}{Math.round((d.trend - 1) * 100)}%</b><i>{d.rainF !== 1 ? `βροχή: ${d.rainF > 1 ? "+" : ""}${Math.round((d.rainF - 1) * 100)}%` : d.rainEff ? `στη βροχή ${d.rainEff > 1 ? "+" : ""}${Math.round((d.rainEff - 1) * 100)}%` : `βροχερές μέρες στο ιστορικό: ${d.rainDays}`}</i></div>
          </div>

          {d.mats.length > 0 && (
            <div className="fc-card">
              <h3>🔥 Παραγωγή</h3>
              <div className="fc-mats">{d.mats.map((m) => <div key={m.name} className="fc-mat"><b>{m.kg.toLocaleString("el-GR")} κιλά</b><span>{m.name}</span><i>εύρος {m.lo.toLocaleString("el-GR")}–{m.hi.toLocaleString("el-GR")}</i></div>)}</div>
            </div>
          )}

          <div className="fc-card">
            <h3>⏰ Πότε θα έρθουν οι παραγγελίες</h3>
            <div className="fc-hrs">{hrs.map(([i, v]) => <div key={i} className="fc-h"><div className="bar" style={{ height: Math.round((v / maxH) * 100) + "%" }} title={v + " παραγγελίες"}>{v >= 1 ? <em>{Math.round(v)}</em> : null}</div><span>{i}</span></div>)}</div>
          </div>

          <div className="fc-card">
            <h3>📦 Είδη <small>αναμενόμενα τεμάχια · σε παρένθεση το εύρος</small></h3>
            {groups.map(([g, its]) => (
              <div key={g} className="fc-g">
                <div className="fc-gh">{g}</div>
                {(showAll ? its : its.slice(0, 12)).map((it) => (
                  <div key={it.id} className="fc-it">
                    <span className="n">{it.name}</span>
                    <span className="q"><b>{it.qty}</b> <i>({it.lo}–{it.hi})</i></span>
                    <span className="cv">
                      <input placeholder="υλικό" list="fc-mats" value={(conv[it.id] || {}).m || ""} onChange={(e) => setConvS({ ...conv, [it.id]: { ...(conv[it.id] || {}), m: e.target.value } })} />
                      <input placeholder="κιλά/τμχ" inputMode="decimal" value={(conv[it.id] || {}).k ?? ""} onChange={(e) => setConvS({ ...conv, [it.id]: { ...(conv[it.id] || {}), k: e.target.value.replace(",", ".") } })} />
                    </span>
                  </div>
                ))}
              </div>
            ))}
            <datalist id="fc-mats">{mats.map((m) => <option key={m} value={m} />)}</datalist>
            <div className="fc-row">
              <button className="fc-b" onClick={() => setShowAll((x) => !x)}>{showAll ? "Λιγότερα" : "Όλα τα είδη"}</button>
              <button className="fc-b pri" disabled={!!busy} onClick={saveConv}>💾 Αποθήκευση κιλών</button>
            </div>
            <p className="fc-hint">Για «🔥 Παραγωγή» γράψε δίπλα σε κάθε είδος το υλικό (π.χ. «Χοιρινή σούβλα») και πόσα κιλά ωμό βάρος θέλει ένα τεμάχιο (π.χ. 0,25). Τα κιλά ίδιου υλικού αθροίζονται.</p>
          </div>

          <div className="fc-card fc-how">
            <h3>Πώς βγαίνει</h3>
            <p>Μέσος όρος των τελευταίων {d.basedOn.length} ίδιων ημερών ({d.basedOn.map((x) => fmtD(x.d) + ": " + x.n).join(" · ")}), με μεγαλύτερο βάρος στις πιο πρόσφατες. Διορθώνεται με την τάση των 2 τελευταίων εβδομάδων{d.rainEff ? " και με το πόσο αλλάζουν οι πωλήσεις όταν βρέχει" : ""}. Οι αργίες λογίζονται σαν Κυριακή.</p>
            <p>Ιστορικό: {d.histDays} μέρες ({d.from} → {d.to}).</p>
          </div>
        </>
      )}

      <div className="fc-card">
        <h3>📥 Ιστορικό πωλήσεων</h3>
        <p className="fc-hint">
          {d && d.src && d.src.fo ? <>FastOrder: {d.src.fo.from} → {d.src.fo.to} ({d.src.fo.orders} παραγγελίες). </> : "Δεν έχει ανέβει backup FastOrder. "}
          Διάλεξε από τον φάκελο του backup τα <b>orders.json</b>, <b>order_items.json</b> και <b>products.json</b>. Η επεξεργασία γίνεται στον browser και ανεβαίνουν μόνο ποσότητες ανά ημέρα, όχι στοιχεία πελατών.
        </p>
        <label className="fc-b pri fc-file">📂 Ανέβασμα backup FastOrder<input type="file" multiple accept=".json" onChange={(e) => e.target.files.length && doImport(e.target.files)} /></label>
        <div className="fc-row" style={{ marginTop: 10 }}>
          <span className="fc-hint" style={{ margin: 0 }}>Πωλήσεις νέου POS από: <b>{d && d.posFrom ? d.posFrom : "— (σε δοκιμές, δεν μετράνε)"}</b></span>
          <button className="fc-b" onClick={async () => { const v = prompt("Από ποια ημερομηνία να μετράνε οι πωλήσεις του νέου POS; (ΕΕΕΕ-ΜΜ-ΗΗ, κενό = καμία)", (d && d.posFrom) || ""); if (v === null) return; try { await api({ action: "posfrom", date: v.trim() }); load(date); } catch (e) { setErr(e.message); } }}>Αλλαγή</button>
        </div>
      </div>
    </div>
  );
}

const CSS = `
.fc{display:grid;gap:12px;max-width:1100px}
.fc-days{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.fc-days button{border:1px solid #e5e7eb;background:#fff;border-radius:999px;padding:8px 14px;font-weight:700;cursor:pointer;color:#111827}
.fc-days button.on{background:#111827;color:#fff;border-color:#111827}
.fc-days input{border:1px solid #e5e7eb;border-radius:10px;padding:7px 10px}
.fc-err{background:#fee2e2;color:#991b1b;padding:10px 12px;border-radius:10px}
.fc-ok{background:#ecfdf5;color:#065f46;padding:10px 12px;border-radius:10px;cursor:pointer}
.fc-load{opacity:.6;padding:20px}
.fc-kpis{display:grid;grid-template-columns:2fr 1fr 1fr;gap:10px}
.fc-k{background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:2px}
.fc-k span{font-size:12px;color:#6b7280;font-weight:700;text-transform:uppercase;letter-spacing:.03em}
.fc-k b{font-size:22px;color:#111827}.fc-k.big b{font-size:30px}.fc-k i{font-style:normal;color:#4b5563;font-size:13px}
.fc-k b.up{color:#15803d}.fc-k b.dn{color:#b91c1c}
.fc-card{background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:14px 16px}
.fc-card h3{margin:0 0 10px;font-size:16px;color:#111827}.fc-card h3 small{font-weight:400;color:#6b7280;font-size:12px;margin-left:6px}
.fc-mats{display:flex;gap:10px;flex-wrap:wrap}
.fc-mat{background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;min-width:170px}
.fc-mat b{font-size:26px;color:#9a3412}.fc-mat span{font-weight:700;color:#7c2d12}.fc-mat i{font-style:normal;font-size:12px;color:#9a3412}
.fc-hrs{display:flex;gap:4px;align-items:flex-end;height:150px;padding-top:16px}
.fc-h{flex:1;display:flex;flex-direction:column;align-items:center;height:100%;justify-content:flex-end;gap:4px}
.fc-h .bar{width:100%;background:#3b82f6;border-radius:6px 6px 0 0;min-height:2px;position:relative}
.fc-h .bar em{position:absolute;top:-16px;left:0;right:0;text-align:center;font-style:normal;font-size:11px;color:#1e3a8a;font-weight:700}
.fc-h span{font-size:11px;color:#6b7280}
.fc-g{margin-bottom:10px}.fc-gh{font-size:12px;font-weight:800;text-transform:uppercase;color:#6b7280;margin:6px 0 4px;letter-spacing:.03em}
.fc-it{display:grid;grid-template-columns:minmax(0,1fr) 110px 230px;gap:8px;align-items:center;padding:5px 0;border-bottom:1px dashed #eef0f3}
.fc-it .n{font-weight:600;color:#111827}.fc-it .q b{font-size:17px;color:#111827}.fc-it .q i{font-style:normal;color:#9ca3af;font-size:12px}
.fc-it .cv{display:flex;gap:4px}.fc-it .cv input{width:100%;border:1px solid #e5e7eb;border-radius:8px;padding:5px 7px;font-size:13px}
.fc-it .cv input:last-child{max-width:80px}
.fc-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px}
.fc-b{border:1px solid #d1d5db;background:#fff;border-radius:10px;padding:9px 14px;font-weight:700;cursor:pointer;color:#111827}
.fc-b.pri{background:#111827;color:#fff;border-color:#111827}
.fc-file{position:relative;display:inline-block;overflow:hidden}.fc-file input{position:absolute;inset:0;opacity:0;cursor:pointer}
.fc-hint{font-size:13px;color:#6b7280;margin:8px 0}
.fc-how p{font-size:13px;color:#4b5563;margin:4px 0}
@media(max-width:760px){.fc-kpis{grid-template-columns:1fr}.fc-it{grid-template-columns:minmax(0,1fr) 90px}.fc-it .cv{grid-column:1/-1}}
`;
