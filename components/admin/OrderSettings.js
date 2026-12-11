import { useEffect, useState } from "react";
import { Card, Switch, SaveBar, toast } from "./ui";
import { VAT_OPTIONS, CLASS_CATS, CLASS_TYPES } from "../../lib/fiscal";

// Ρυθμίσεις online παραγγελιών: τρόποι, περιοχές διανομής, χρόνοι, πληρωμές.
const toC = (v) => Math.round(parseFloat(String(v).replace(",", ".") || 0) * 100);
const fromC = (c) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));

export default function OrderSettings() {
  const [c, setC] = useState(null);
  const [orig, setOrig] = useState("");
  const [meta, setMeta] = useState({});
  const [saving, setSaving] = useState(false);
  const [wr, setWr] = useState(null);
  const [cats, setCats] = useState([]);

  useEffect(() => {
    fetch("/api/admin/wrapp").then((r) => r.json()).then(setWr).catch(() => setWr({ configured: false, books: [] }));
    fetch("/api/admin/menu").then((r) => r.json()).then((m) => setCats(m.categories || [])).catch(() => {});
    fetch("/api/admin/order-settings").then((r) => r.json()).then((j) => { setC(j.cfg); setOrig(JSON.stringify(j.cfg)); setMeta({ viva: j.viva, demo: j.vivaDemo, dm: j.deliveryman }); });
  }, []);
  if (!c) return <p style={{ opacity: 0.6 }}>Φόρτωση…</p>;
  const dirty = JSON.stringify(c) !== orig;
  const set = (p) => setC({ ...c, ...p });
  const setZone = (i, p) => set({ zones: c.zones.map((z, j) => (j === i ? { ...z, ...p } : z)) });

  async function save() {
    setSaving(true);
    try {
      const r = await fetch("/api/admin/order-settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Σφάλμα");
      setOrig(JSON.stringify(c)); toast("✓ Οι ρυθμίσεις παραγγελιών αποθηκεύτηκαν");
    } catch (e) { toast("Απέτυχε: " + e.message, "bad"); }
    setSaving(false);
  }

  return (
    <div className="adm-stack">
      <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => setC(JSON.parse(orig))} />

      <div className="adm-grid">
        <Card title="Βασικά" sub="Το ωράριο παραγγελιών ακολουθεί το ωράριο του καταστήματος (καρτέλα Κρατήσεις → ωράριο / έκτακτο / κλειστές μέρες).">
          <div className="adm-stack" style={{ gap: 12 }}>
            <Switch checked={c.enabled} onChange={(v) => set({ enabled: v })} label={<b>Ανοιχτές online παραγγελίες</b>} />
            <Switch checked={c.pickup} onChange={(v) => set({ pickup: v })} label="Παραλαβή από το κατάστημα" />
            <Switch checked={c.delivery} onChange={(v) => set({ delivery: v })} label="Διανομή" />
            <Switch checked={c.allow_schedule} onChange={(v) => set({ allow_schedule: v })} label="Ο πελάτης μπορεί να διαλέξει ώρα αργότερα σήμερα" />
          </div>
        </Card>

        <Card title="Πληρωμές" sub={meta.viva ? (meta.demo ? "Το Viva είναι συνδεδεμένο σε ΔΟΚΙΜΑΣΤΙΚΗ λειτουργία (demo) — δεν χρεώνονται αληθινές κάρτες." : "✓ Το Viva είναι συνδεδεμένο.") : "Το Viva δεν έχει συνδεθεί ακόμα — η κάρτα δεν θα εμφανίζεται μέχρι να μπουν τα κλειδιά στο Vercel."}>
          <div className="adm-stack" style={{ gap: 12 }}>
            <Switch checked={c.card} onChange={(v) => set({ card: v })} label="Κάρτα online (Viva)" />
            <Switch checked={c.cash} onChange={(v) => set({ cash: v })} label="Μετρητά στην παραλαβή / στον διανομέα" />
          </div>
        </Card>

        <Card title="DeliveryMan (διανομείς)" sub={meta.dm ? "✓ Συνδεδεμένο με το DeliveryMan." : "Δεν έχει μπει ακόμα το κλειδί DELIVERYMAN_API_KEY στο Vercel — μέχρι τότε οι διανομές δεν στέλνονται."}>
          <div className="adm-stack" style={{ gap: 12 }}>
            <label className="adm-lbl">Πότε στέλνεται μια διανομή στο DeliveryMan
              <select className="adm-in" value={c.deliveryman_trigger || (c.deliveryman_auto ? "accept" : "manual")} onChange={(e) => set({ deliveryman_trigger: e.target.value })}>
                <option value="receipt">Αυτόματα με την έκδοση της απόδειξης (Συνιστάται)</option>
                <option value="accept">Αυτόματα με την «Αποδοχή»</option>
                <option value="manual">Μόνο χειροκίνητα (κουμπί «Ανάθεση σε DeliveryMan»)</option>
              </select>
            </label>
            <Switch checked={c.deliveryman_draft !== false} onChange={(v) => set({ deliveryman_draft: v })} label="Ως πρόχειρη (draft): πατάς «Έτοιμο» στη σελίδα του DeliveryMan για να έρθει διανομέας" />
            <p style={{ fontSize: 12.5, color: "var(--a-mute)", margin: 0 }}>Μόνο οι παραγγελίες με διανομή στέλνονται. Αν η διεύθυνση δεν βρεθεί στον χάρτη, ΔΕΝ στέλνεται και βλέπεις σφάλμα στην παραγγελία για να τη διορθώσεις.</p>
          </div>
        </Card>

        <Card title="Αποδείξεις" sub="Ποιος πάροχος κόβει τις αποδείξεις λιανικής (11.1) των online παραγγελιών. Το ταμείο (FastOrder) δεν επηρεάζεται.">
          <div className="adm-stack" style={{ gap: 12 }}>
            <div className="adm-seg" style={{ minWidth: 0 }}>
              <button className={c.receipt_provider !== "viva" ? "on" : ""} onClick={() => set({ receipt_provider: "wrapp" })}>Wrapp</button>
              <button className={c.receipt_provider === "viva" ? "on" : ""} onClick={() => set({ receipt_provider: "viva" })}>Viva Fiscal</button>
            </div>
            {c.receipt_provider === "viva" ? (
              <>
                <p className="adm-sub" style={{ margin: 0, color: meta.viva ? "var(--a-ok)" : "var(--a-bad)", fontSize: 12.5 }}>
                  {meta.viva ? "✓ Τα κλειδιά της Viva υπάρχουν· το Viva Fiscal είναι ενεργό στον λογαριασμό." : "Δεν έχουν μπει τα κλειδιά της Viva στο Vercel."}
                </p>
                <div className="adm-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10 }}>
                  <label className="adm-lbl">ΑΦΜ<input className="adm-in" value={c.afm || ""} onChange={(e) => set({ afm: e.target.value.replace(/\D/g, "").slice(0, 9) })} /></label>
                  <label className="adm-lbl">Σειρά<input className="adm-in" value={c.viva_series || ""} onChange={(e) => set({ viva_series: e.target.value.toUpperCase().slice(0, 20) })} /></label>
                  <label className="adm-lbl">Πρώτος αριθμός<input className="adm-in" type="number" min="1" value={c.viva_start || 1} onChange={(e) => set({ viva_start: Math.max(1, Number(e.target.value) || 1) })} /></label>
                </div>
                <p style={{ fontSize: 12.5, color: "var(--a-mute)", margin: 0 }}>Η αρίθμηση της σειράς γίνεται από το site (1, 2, 3…). Χρησιμοποίησε σειρά που δεν χρησιμοποιεί κανένα άλλο πρόγραμμα — όχι την ΑΛΠ-WEB της Wrapp (π.χ. ΑΛΠ-VIVA).</p>
                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <button className="adm-btn" type="button" onClick={async () => {
                    if (!window.confirm("Αποστολή «απόδειξης έναρξης» στη Viva (μία φορά, για να ενεργοποιηθεί η έκδοση αποδείξεων). Συνέχεια;")) return;
                    const r = await fetch("/api/admin/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "viva_start" }) });
                    const j = await r.json().catch(() => ({}));
                    if (!r.ok) return alert("Απέτυχε: " + (j.error || r.status));
                    set({ viva_started: j.started }); alert("✓ Η έναρξη στάλθηκε στη Viva.");
                  }}>Απόδειξη έναρξης (Viva)</button>
                  <span style={{ fontSize: 12.5, color: c.viva_started ? "var(--a-ok)" : "var(--a-mute)" }}>{c.viva_started ? "✓ Στάλθηκε " + new Date(c.viva_started.at).toLocaleString("el-GR") : "Δεν έχει σταλεί ακόμα"}</span>
                </div>
              </>
            ) : (
              <>
                <p className="adm-sub" style={{ margin: 0, color: "var(--a-mute)", fontSize: 12.5 }}>{!wr ? "Έλεγχος…" : !wr.configured ? "Δεν έχουν μπει ακόμα WRAPP_API_KEY και WRAPP_EMAIL στο Vercel." : wr.error ? "Σφάλμα σύνδεσης: " + wr.error : wr.staging ? "Συνδεδεμένο σε ΔΟΚΙΜΑΣΤΙΚΟ περιβάλλον (staging) — οι αποδείξεις δεν πάνε στο myDATA." : "✓ Συνδεδεμένο με τη Wrapp (κανονικές αποδείξεις στο myDATA)."}</p>
                <label className="adm-lbl">Σειρά δοκιμαστικών αποδείξεων (demo, 11.1)
                  <select className="adm-in" value={c.wrapp_book_id || ""} onChange={(e) => set({ wrapp_book_id: e.target.value })}>
                    <option value="">— διάλεξε —</option>
                    {(wr?.books || []).map((b) => <option key={b.id} value={b.id}>{b.name} ({b.series}, επόμενος {b.number})</option>)}
                  </select>
                </label>
                <div style={{ border: "1px solid " + (c.wrapp_live ? "#2e7d32" : "#ddd"), borderRadius: 10, padding: 10, display: "grid", gap: 8 }}>
                  <Switch checked={!!c.wrapp_live} onChange={(v) => { if (v && !window.confirm("Κανονικές αποδείξεις: θα πηγαίνουν στο myDATA με φορολογική ισχύ. Συνέχεια;")) return; set({ wrapp_live: v }); }} label="Κανονικές αποδείξεις (live, με φορολογική ισχύ)" />
                  <p style={{ fontSize: 12.5, color: "var(--a-mute)", margin: 0 }}>{!wr ? "" : !wr.live ? "" : wr.live.error ? "Live: σφάλμα σύνδεσης — " + wr.live.error : "✓ Live σύνδεση OK"} · Οι παραγγελίες με σχόλιο «ΔΟΚΙΜΗ» βγαίνουν πάντα στο demo.</p>
                  <label className="adm-lbl">Σειρά κανονικών αποδείξεων (live, 11.1)
                    <select className="adm-in" value={c.wrapp_book_id_live || ""} onChange={(e) => set({ wrapp_book_id_live: e.target.value })}>
                      <option value="">— διάλεξε —</option>
                      {(wr?.live?.books || []).map((b) => <option key={b.id} value={b.id}>{b.name} ({b.series}, επόμενος {b.number})</option>)}
                    </select>
                  </label>
                </div>
                <Switch checked={c.wrapp_email_customer !== false} onChange={(v) => set({ wrapp_email_customer: v })} label="Αποστολή της απόδειξης με email στον πελάτη" />
              </>
            )}
            <details>
              <summary style={{ cursor: "pointer", fontSize: 13.5, fontWeight: 600 }}>Στοιχεία εκδότη στην εκτύπωση</summary>
              <div className="adm-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginTop: 10 }}>
                {[["biz_brand", "Επωνυμία (τίτλος)"], ["biz_tagline", "Υπότιτλος"], ["biz_name", "Ονοματεπώνυμο / Επωνυμία"], ["biz_activity", "Δραστηριότητα"], ["biz_address", "Διεύθυνση"], ["biz_doy", "ΔΟΥ"], ["biz_phone", "Τηλέφωνο"]].map(([k, l]) => (
                  <label key={k} className="adm-lbl">{l}<input className="adm-in" value={c[k] || ""} onChange={(e) => set({ [k]: e.target.value })} /></label>
                ))}
              </div>
            </details>
            <Switch checked={!!c.print_by_category} onChange={(v) => set({ print_by_category: v })} label="Εκτύπωση παραγγελίας: είδη χωρισμένα ανά κατηγορία" />
            <Switch checked={!!c.wrapp_auto} onChange={(v) => set({ wrapp_auto: v })} label="Αυτόματη απόδειξη: όταν πατάς «Έφυγε για διανομή» ή «Ολοκληρώθηκε» (παραλαβή)" />
            <p style={{ fontSize: 12.5, color: "var(--a-mute)", margin: 0 }}>Οι online παραγγελίες ΔΕΝ περνιούνται στο FastOrder, αλλιώς βγαίνει διπλή απόδειξη.</p>
          </div>
        </Card>

        <Card title="ΦΠΑ & χαρακτηρισμός myDATA ανά κατηγορία" sub="Οι τιμές είναι τελικές· η απόδειξη χωρίζει καθαρό + ΦΠΑ. «Τραπέζι» = επιτόπια κατανάλωση (υπηρεσία), «Πακέτο» = take away / διανομή / online (παράδοση αγαθών). Κάθε είδος μπορεί να έχει δική του ρύθμιση από την καρτέλα του στον Κατάλογο. Επιβεβαίωσέ τα με τον λογιστή.">
          <div className="adm-stack" style={{ gap: 8 }}>
            <div className="adm-row" style={{ gap: 10, flexWrap: "wrap" }}>
              <label className="adm-lbl" style={{ flex: "1 1 140px" }}>Προεπιλογή ΦΠΑ %<input className="adm-in" type="number" value={c.vat_default ?? 13} onChange={(e) => set({ vat_default: Number(e.target.value) })} /></label>
              <label className="adm-lbl" style={{ flex: "2 1 220px" }}>Προεπιλογή χαρακτηρισμού
                <select className="adm-in" value={c.wrapp_class_category || "category1_1"} onChange={(e) => set({ wrapp_class_category: e.target.value })}>{CLASS_CATS.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select>
              </label>
              <label className="adm-lbl" style={{ flex: "2 1 220px" }}>Τύπος
                <select className="adm-in" value={c.class_type_default || "E3_561_003"} onChange={(e) => set({ class_type_default: e.target.value })}>{CLASS_TYPES.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select>
              </label>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table className="adm-vat-tbl">
                <thead><tr><th>Κατηγορία</th><th>🍽 Τραπέζι</th><th>🛍 Πακέτο</th><th>Χαρακτηρισμός</th></tr></thead>
                <tbody>
                  {cats.map((cat) => {
                    const r = (c.vat_cat || {})[cat.id] || {};
                    const old = (c.vat_by_category || {})[cat.id];
                    const setR = (k, v) => { const m = { ...(c.vat_cat || {}) }; const x = { ...(m[cat.id] || {}) }; if (v === "") delete x[k]; else x[k] = Number(v); if (Object.keys(x).length) m[cat.id] = x; else delete m[cat.id]; const vb = { ...(c.vat_by_category || {}) }; delete vb[cat.id]; set({ vat_cat: m, vat_by_category: vb }); };
                    const cl = (c.class_cat || {})[cat.id] || {};
                    const setC = (v) => { const m = { ...(c.class_cat || {}) }; if (!v) delete m[cat.id]; else m[cat.id] = { ...cl, cat: v }; set({ class_cat: m }); };
                    const sel = (k) => (
                      <select className="adm-in" value={r[k] ?? (old != null && old !== "" ? old : "")} onChange={(e) => setR(k, e.target.value)}>
                        <option value="">προεπ. ({c.vat_default ?? 13}%)</option>
                        {VAT_OPTIONS.map((v) => <option key={v} value={v}>{v}%</option>)}
                      </select>
                    );
                    return (
                      <tr key={cat.id}>
                        <td>{cat.name}</td><td>{sel("table")}</td><td>{sel("pack")}</td>
                        <td><select className="adm-in" value={cl.cat || ""} onChange={(e) => setC(e.target.value)}><option value="">προεπιλογή</option>{CLASS_CATS.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="adm-row" style={{ gap: 10, flexWrap: "wrap", borderTop: "1px solid var(--a-line, #eee)", paddingTop: 10 }}>
              <strong style={{ fontSize: 14, flex: "1 1 100%" }}>Έξοδα αποστολής</strong>
              <label className="adm-lbl" style={{ flex: "1 1 100px" }}>ΦΠΑ %
                <select className="adm-in" value={c.vat_fee ?? 24} onChange={(e) => set({ vat_fee: Number(e.target.value) })}>{VAT_OPTIONS.map((v) => <option key={v} value={v}>{v}%</option>)}</select>
              </label>
              <label className="adm-lbl" style={{ flex: "2 1 200px" }}>Χαρακτηρισμός
                <select className="adm-in" value={c.fee_class_cat || "category1_3"} onChange={(e) => set({ fee_class_cat: e.target.value })}>{CLASS_CATS.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select>
              </label>
              <label className="adm-lbl" style={{ flex: "2 1 200px" }}>Τύπος
                <select className="adm-in" value={c.fee_class_type || "E3_561_003"} onChange={(e) => set({ fee_class_type: e.target.value })}>{CLASS_TYPES.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select>
              </label>
            </div>
          </div>
        </Card>

        <Card title="Χρόνοι">
          <div className="adm-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
            <label className="adm-lbl">Ετοιμασία για παραλαβή (λεπτά)<input className="adm-in" type="number" min="5" value={c.prep_min} onChange={(e) => set({ prep_min: Number(e.target.value) })} /></label>
            <label className="adm-lbl">Χρόνος διανομής (λεπτά)<input className="adm-in" type="number" min="5" value={c.delivery_time_min} onChange={(e) => set({ delivery_time_min: Number(e.target.value) })} /></label>
            <label className="adm-lbl">Τελευταία παραγγελία πριν κλείσει (λεπτά)<input className="adm-in" type="number" min="0" value={c.last_before_close_min} onChange={(e) => set({ last_before_close_min: Number(e.target.value) })} /></label>
            <label className="adm-lbl">Ελάχιστη για παραλαβή (€)<input className="adm-in" inputMode="decimal" defaultValue={fromC(c.pickup_min_cents)} onBlur={(e) => set({ pickup_min_cents: toC(e.target.value) })} /></label>
          </div>
        </Card>

        <Card title="Μήνυμα στη σελίδα παραγγελίας">
          <div className="adm-stack" style={{ gap: 8 }}>
            <textarea className="adm-in" rows={2} placeholder="π.χ. Δωρεάν διανομή για παραγγελίες άνω των 15 €" value={c.note || ""} onChange={(e) => set({ note: e.target.value })} />
            <textarea className="adm-in" rows={2} placeholder="English" value={c.note_en || ""} onChange={(e) => set({ note_en: e.target.value })} />
          </div>
        </Card>
      </div>

      <Card title={`Περιοχές διανομής (${c.zones.length})`} sub="Ο πελάτης διαλέγει περιοχή· η καθεμία έχει δικό της κόστος, ελάχιστη παραγγελία και (προαιρετικά) δωρεάν διανομή πάνω από ένα ποσό.">
        <div className="adm-zone adm-zone-h"><span>Περιοχή</span><span>Κόστος €</span><span>Ελάχιστη €</span><span>Δωρεάν από €</span><span /></div>
        {c.zones.map((z, i) => (
          <div key={i} className="adm-zone">
            <input className="adm-in" value={z.name} onChange={(e) => setZone(i, { name: e.target.value })} placeholder="π.χ. Κέντρο" />
            <input className="adm-in" inputMode="decimal" defaultValue={fromC(z.fee_cents)} onBlur={(e) => setZone(i, { fee_cents: toC(e.target.value) })} />
            <input className="adm-in" inputMode="decimal" defaultValue={fromC(z.min_cents)} onBlur={(e) => setZone(i, { min_cents: toC(e.target.value) })} />
            <input className="adm-in" inputMode="decimal" defaultValue={fromC(z.free_above_cents)} placeholder="—" onBlur={(e) => setZone(i, { free_above_cents: e.target.value.trim() ? toC(e.target.value) : null })} />
            <button className="adm-btn danger icon" onClick={() => set({ zones: c.zones.filter((_, j) => j !== i) })}>✕</button>
          </div>
        ))}
        <button className="adm-btn ghost sm" style={{ marginTop: 10 }} onClick={() => set({ zones: [...c.zones, { name: "", fee_cents: 0, min_cents: 1000, free_above_cents: null }] })}>+ Περιοχή</button>
      </Card>
    </div>
  );
}
