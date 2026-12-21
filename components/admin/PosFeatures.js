// Διαχειριστικό → POS → 🎛 Λειτουργίες: όλες οι νέες λειτουργίες του ταμείου ως παράμετροι (ενεργό/ανενεργό, χρόνοι, όρια).
import { useState } from "react";
import { Card, Switch, toast } from "./ui";
import { features, FEATURE_DEFAULTS, PLATFORM_DEFAULTS } from "../../lib/posFeatures";

export default function PosFeatures({ d, api, load }) {
  const [F, setF] = useState(() => features(d.pos || {}));
  const [dirty, setDirty] = useState(false);
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setDirty(true); };
  const sw = (k, label, hint) => (
    <div style={{ display: "grid", gap: 2 }}>
      <Switch checked={F[k]} onChange={(v) => set(k, v)} label={label} />
      {hint && <small style={{ color: "#6b7280", marginLeft: 46, fontSize: 12 }}>{hint}</small>}
    </div>
  );
  const nm = (k, label, unit, o = {}) => (
    <label style={{ display: "grid", gap: 3, fontSize: 12.5, opacity: o.off ? 0.45 : 1 }}>{label}
      <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <input className="adm-in" type="number" min={o.min ?? 0} max={o.max ?? 9999} step={o.step ?? 1} value={F[k]} disabled={o.off} onChange={(e) => set(k, e.target.value === "" ? "" : Number(e.target.value))} style={{ width: 90 }} />
        <span style={{ color: "#6b7280" }}>{unit}</span>
      </span>
    </label>
  );
  const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10, marginTop: 10 };
  const col = { display: "grid", gap: 10 };
  async function save() {
    try {
      const out = {};
      for (const k of Object.keys(FEATURE_DEFAULTS)) out[k] = F[k];
      await api({ action: "save_pos", pos: { features: out } });
      toast("Αποθηκεύτηκε — τα ταμεία/κινητά παίρνουν τις αλλαγές στο επόμενο ανανέωμα (λίγα δευτερόλεπτα)");
      setDirty(false); load && load();
    } catch (e) { toast(e.message, "bad"); }
  }
  const reset = () => { if (confirm("Επαναφορά όλων των λειτουργιών στις προεπιλογές;")) { setF(features({})); setDirty(true); } };
  const plat = F.platforms || [];
  const setPlat = (i, p) => set("platforms", plat.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const SaveBar = (
    <div style={{ position: "sticky", bottom: 0, display: "flex", gap: 8, padding: "10px 0", background: "var(--a-bg, #f6f7f9)", zIndex: 4 }}>
      <button className="adm-btn" onClick={save} disabled={!dirty}>💾 Αποθήκευση{dirty ? " *" : ""}</button>
      <button className="adm-btn ghost" onClick={reset}>↺ Προεπιλογές</button>
    </div>
  );
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <Card title="👨‍🍳 Κουζίνα — KDS, «Έτοιμο», Fire" sub="Οθόνη κουζίνας και ροή πιάτων από τη σάλα στην κουζίνα.">
        <div style={col}>
          {sw("kds_enabled", "Οθόνη κουζίνας (KDS)", "Η σελίδα /kds. Τα χαρτάκια κουζίνας τυπώνονται κανονικά σε κάθε περίπτωση.")}
          {sw("kds_button", "Κουμπί «👨‍🍳 KDS» στο ταμείο και στο κινητό")}
          {sw("kds_hide_closed", "Τα κλεισμένα τραπέζια φεύγουν από το KDS", "Μόλις εξοφληθεί/κλείσει το τραπέζι, οι κάρτες του δεν εμφανίζονται άλλο. Τα πακέτα/τηλεφωνικές μένουν μέχρι να πατηθεί ✓.")}
          {sw("ready_notify", "Ειδοποίηση «🍽 ΕΤΟΙΜΟ» στο κινητό του σερβιτόρου", "Όταν η κουζίνα πατά ✓ σε μια κάρτα του KDS.")}
          {sw("ready_vibrate", "Δόνηση κινητού στην ειδοποίηση")}
          {sw("fire_enabled", "«⏸ Αργότερα» / «🔥 FIRE» ανά είδος", "Τα είδη «αργότερα» φαίνονται στο KDS ως αναμονή και τυπώνονται μόλις πατηθεί FIRE.")}
        </div>
        <div style={grid}>
          {nm("kds_hours", "Ιστορικό στο KDS", "ώρες", { min: 1, max: 48 })}
          {nm("ready_window_min", "Ειδοποίηση για έτοιμα των τελευταίων", "λεπτά", { min: 1, max: 120, off: !F.ready_notify })}
          {nm("ready_poll_sec", "Έλεγχος για «έτοιμα» κάθε", "δευτ.", { min: 3, max: 120, off: !F.ready_notify })}
        </div>
      </Card>

      <Card title="👥 Άτομα τραπεζιού" sub="Ερώτηση «Πόσα άτομα;» όταν ανοίγει νέο τραπέζι· προαιρετικά μπαίνει αυτόματα ένα είδος ανά άτομο (π.χ. ψωμί) ως πρόχειρο. Σε κράτηση παίρνει τα άτομα της κράτησης.">
        <div style={col}>{sw("covers_ask", "Ερώτηση για άτομα στο άνοιγμα τραπεζιού")}</div>
        <div style={grid}>
          <label style={{ display: "grid", gap: 3, fontSize: 12.5 }}>Είδος ανά άτομο
            <select className="adm-in" value={F.cover_item} onChange={(e) => set("cover_item", e.target.value)}>
              <option value="">— κανένα —</option>
              {(d.items || []).slice().sort((a, b) => a.name.localeCompare(b.name, "el")).map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
            </select>
          </label>
          {nm("cover_per_person", "Τεμάχια ανά άτομο", "τεμ.", { min: 1, max: 10, off: !F.cover_item })}
          {nm("covers_max", "Μέγιστα άτομα", "άτομα", { min: 1, max: 99 })}
        </div>
      </Card>

      <Card title="➕ Εμφάνιση έξτρα" sub="Πώς ανοίγουν τα έξτρα όταν πατάς «＋» σε ένα είδος (ταμείο και κινητό).">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[["inline", "⬇ Κάτω από το είδος"], ["modal", "🪟 Αναδυόμενο παράθυρο"]].map(([k, l]) => <button key={k} className={"adm-btn sm" + (F.extras_view === k ? "" : " ghost")} onClick={() => set("extras_view", k)}>{l}</button>)}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          {[["chips", "Ετικέτες (όπως τώρα)"], ["big", "Μεγάλα κουμπιά"], ["list", "Λίστα με ✓"], ["compact", "Μικρά / πυκνά"]].map(([k, l]) => <button key={k} className={"adm-btn sm" + (F.extras_style === k ? "" : " ghost")} onClick={() => set("extras_style", k)}>{l}</button>)}
        </div>
      </Card>

      <Card title="🎨 Θέμα εμφάνισης" sub="Ίδιο θέμα σε όλα τα κινητά και τα ταμεία, ή ελεύθερη επιλογή ανά συσκευή.">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[["proany", "Επίσημα θέματα — επιλογή ανά συσκευή"], ["prodark", "🌙 Μόνο Επίσημο σκούρο"], ["pro", "☀️ Μόνο Επίσημο λευκό"], ["graphite", "Μόνο Γραφίτης"], ["navygold", "Μόνο Navy & χρυσό"], ["minimal", "Μόνο Λευκό minimal"], ["premium", "Μόνο Σκούρο premium"], ["", "Όλα τα θέματα ανά συσκευή"]].map(([k, l]) => <button key={k || "free"} className={"adm-btn sm" + ((F.force_theme || "") === k ? "" : " ghost")} onClick={() => set("force_theme", k)}>{l}</button>)}
        </div>
      </Card>

      <Card title="✂️ Τροποποιητές έξτρα" sub="Πατάς π.χ. «Χωρίς» και μετά το έξτρα → τυπώνεται «Χωρίς λεμόνι». Οι «χωρίς χρέωση» δεν χρεώνουν την τιμή του έξτρα.">
        <div style={col}>
          {sw("xmods_enabled", "Τροποποιητές στα έξτρα (ταμείο και κινητό)")}
          {sw("xchips_v2", "Νέα κουμπιά έξτρα: δωρεάν / με χρέωση, σύντομα ονόματα, τιμή στη γωνία")}
          {sw("xqty_enabled", "Ποσότητα στα έξτρα: ξανά πάτημα = 2× (π.χ. 2× Τζατζίκι), «−» για αφαίρεση")}
          {sw("xsort_usage", "Τα πιο συχνά έξτρα πρώτα (ανά συσκευή)")}
        </div>
        <div style={grid}>
          <label style={{ display: "grid", gap: 3, fontSize: 12.5 }}>Τροποποιητές (με κόμμα)
            <input className="adm-in" value={(Array.isArray(F.xmods) ? F.xmods.join(", ") : F.xmods) || ""} onChange={(e) => set("xmods", e.target.value)} placeholder="Χωρίς, Λίγο, Πολύ, Στο πλάι" />
          </label>
          <label style={{ display: "grid", gap: 3, fontSize: 12.5 }}>Χωρίς χρέωση (με κόμμα)
            <input className="adm-in" value={(Array.isArray(F.xmods_free) ? F.xmods_free.join(", ") : F.xmods_free) || ""} onChange={(e) => set("xmods_free", e.target.value)} placeholder="Χωρίς, Λίγο" />
          </label>
        </div>
      </Card>

      <Card title="📱 Κατηγορίες στο κινητό" sub="Η αναζήτηση είναι κουμπί 🔍 και οι κατηγορίες παίρνουν όλο το πλάτος.">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[[1, "1 σειρά"], [2, "2 σειρές"], [3, "3 σειρές"]].map(([k, l]) => <button key={k} className={"adm-btn sm" + (Number(F.m_cat_rows) === k ? "" : " ghost")} onClick={() => set("m_cat_rows", k)}>{l}</button>)}
        </div>
      </Card>

      <Card title="🎨 Χρώματα τραπεζιών" sub="Στη λίστα και στον χάρτη τραπεζιών (ταμείο και κινητό).">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[["traffic", "🟢 Ελεύθερο · 🩷 Ανοιχτό από σερβιτόρο · 🔴 Κατειλημμένο · 🟡 Εκκρεμές ΔΕΠΑ"], ["classic", "Κλασικά (πρόχειρα / χρωστάει / εξοφλημένο)"]].map(([k, l]) => <button key={k} className={"adm-btn sm" + (F.table_colors === k ? "" : " ghost")} onClick={() => set("table_colors", k)}>{l}</button>)}
        </div>
        {F.table_colors !== "classic" && <div style={{ marginTop: 8 }}>{nm("depa_wait_sec", "Κίτρινο αν το ΔΕΠΑ δεν έχει εκδοθεί μετά από", "δευτ.", { min: 0, max: 120 })}</div>}
      </Card>

      <Card title="🚫 «Τελείωσε» (86)" sub="Είδη που τελείωσαν για σήμερα — κρύβονται από ταμείο, κινητό και online.">
        <div style={col}>
          {sw("soldout_enabled", "Κουμπί 🚫 «Τελείωσαν» στο ταμείο / κινητό / KDS")}
          {sw("soldout_reset_nightly", "Επαναφορά όλων κάθε βράδυ (με το νυχτερινό αντίγραφο, ~03:30)")}
        </div>
      </Card>

      <Card title="✎ Είδη πριν την αποστολή — έξτρα, τιμή, εκπτώσεις" sub="Η αλλαγή τιμής χρειάζεται επιπλέον το δικαίωμα «Αλλαγή τιμής» στον ρόλο του χρήστη.">
        <div style={col}>
          {sw("line_edit", "Επεξεργασία πρόχειρου είδους (έξτρα / τιμή)")}
          {sw("comp_enabled", "Κουμπί «🎁 Κέρασμα» (τιμή 0)")}
          {sw("price_reason_required", "Υποχρεωτικός λόγος όταν μειώνεται η τιμή")}
        </div>
        <label style={{ display: "grid", gap: 3, fontSize: 12.5, marginTop: 10 }}>Γρήγορες εκπτώσεις (%) — χωρισμένες με κόμμα
          <input className="adm-in" style={{ maxWidth: 260 }} value={(F.discounts || []).join(", ")} onChange={(e) => set("discounts", e.target.value.split(/[,\s]+/).map(Number).filter((n) => n > 0 && n <= 100).slice(0, 6))} placeholder="10, 20, 50" />
        </label>
      </Card>

      <Card title="📅 Κρατήσεις στο POS" sub="Μωβ τραπέζια με κράτηση στον χάρτη, ερώτηση «Ήρθε η κράτηση;», λίστα ημέρας.">
        <div style={col}>{sw("res_enabled", "Εμφάνιση κρατήσεων στο ταμείο / κινητό")}</div>
        <div style={grid}>
          {nm("res_ask_min", "Ερώτηση «Ήρθε η κράτηση;» έως", "λεπτά πριν", { max: 600, off: !F.res_enabled })}
          {nm("res_show_after_min", "Το τραπέζι μένει μωβ έως", "λεπτά μετά την ώρα", { max: 600, off: !F.res_enabled })}
          {nm("res_late_min", "Σήμανση «⏰ αργεί» μετά από", "λεπτά", { max: 240, off: !F.res_enabled })}
        </div>
      </Card>

      <Card title="🛵 Πλατφόρμες (Wolt / efood / box …)" sub="Κουμπί στο TAKE AWAY του ταμείου· η ετικέτα μπαίνει στο δελτίο κουζίνας και στο KDS.">
        <div style={col}>{sw("platforms_enabled", "Παραγγελίες πλατφορμών στο ταμείο")}</div>
        <div style={{ display: "grid", gap: 6, marginTop: 10, opacity: F.platforms_enabled ? 1 : 0.45 }}>
          {plat.map((p, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <Switch checked={p.on} onChange={(v) => setPlat(i, { on: v })} />
              <input className="adm-in" style={{ width: 110 }} value={p.id} onChange={(e) => setPlat(i, { id: e.target.value.toLowerCase().replace(/[^a-z0-9]/g, "") })} placeholder="κωδικός" title="Κωδικός (λατινικά) — ίδιος με την ετικέτα του εικονικού εκτυπωτή" />
              <input className="adm-in" style={{ width: 130 }} value={p.label} onChange={(e) => setPlat(i, { label: e.target.value.toUpperCase() })} placeholder="ΕΤΙΚΕΤΑ" />
              <input type="color" value={p.color} onChange={(e) => setPlat(i, { color: e.target.value })} style={{ width: 40, height: 34, border: 0, background: "none" }} />
              <span style={{ background: p.color, color: "#fff", borderRadius: 8, padding: "4px 10px", fontWeight: 900, fontSize: 12 }}>{p.label || "—"}</span>
              <button className="adm-btn sm ghost" onClick={() => set("platforms", plat.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="adm-btn sm ghost" onClick={() => set("platforms", [...plat, { id: "", label: "", color: "#0369a1", on: true }])}>＋ Πλατφόρμα</button>
            <button className="adm-btn sm ghost" onClick={() => set("platforms", PLATFORM_DEFAULTS)}>↺ Wolt / efood / box</button>
          </div>
        </div>
        <div style={grid}>
          {nm("platform_inbox_hours", "Εισερχόμενα εικονικού εκτυπωτή των τελευταίων", "ώρες", { min: 1, max: 48, off: !F.platforms_enabled })}
          {nm("platform_poll_sec", "Έλεγχος εισερχομένων κάθε", "δευτ.", { min: 5, max: 300, off: !F.platforms_enabled })}
        </div>
      </Card>

      <Card title="💶 Ταμείο ημέρας" sub="Στην οθόνη Χ / Ζ.">
        <div style={col}>
          {sw("waiter_cash", "Μετρητά ανά σερβιτόρο και «💶 Παράδοση»")}
          {sw("drawer_count", "Καταμέτρηση συρταριού στο Ζ (διαφορά στο χαρτί του Ζ)")}
          {sw("update_banner", "Μήνυμα «🔄 Νέα έκδοση» όταν ανεβαίνει ενημέρωση")}
        </div>
      </Card>

      <Card title="🚨 Παρακολούθηση & ειδοποιήσεις" sub="Ο έλεγχος τρέχει όσο υπάρχει ανοιχτό ταμείο / κινητό ή τρέχει το PapaPrint (κάθε ~1′).">
        <div style={col}>
          {sw("health_enabled", "Παρακολούθηση λειτουργίας")}
          {sw("health_bar", "Κόκκινη μπάρα προβλημάτων στο ταμείο (σε χρήστες με δικαίωμα Χ)")}
          {sw("health_mail", "Αποστολή email")}
        </div>
        <div style={{ ...grid, opacity: F.health_enabled ? 1 : 0.45 }}>
          <label style={{ display: "grid", gap: 3, fontSize: 12.5, gridColumn: "1/-1" }}>Παραλήπτες email (κενό = τα email προσωπικού των ρυθμίσεων)
            <input className="adm-in" value={F.health_mail_to} onChange={(e) => set("health_mail_to", e.target.value)} placeholder="π.χ. a@x.gr, b@y.gr" />
          </label>
          {nm("health_mail_every_min", "Ίδιο πρόβλημα ξανά σε email μετά από", "λεπτά", { min: 1, max: 1440 })}
          {nm("health_open_from", "Ώρες λειτουργίας από", "ώρα (0–23)", { max: 23 })}
          {nm("health_open_to", "έως", "ώρα (0–23)", { max: 23 })}
          {nm("agent_down_min", "PapaPrint εκτός πάνω από", "λεπτά", { min: 1, max: 120 })}
          {nm("print_stuck_min", "Εκτύπωση σε αναμονή πάνω από", "λεπτά", { min: 1, max: 120 })}
          {nm("print_err_count", "Αποτυχημένες εκτυπώσεις σε 15′ (0 = όχι)", "φορές", { max: 100 })}
          {nm("nf_min", "ΔΕΠΑ που δεν εκδόθηκε μετά από", "λεπτά", { min: 1, max: 120 })}
          {nm("pay_pending_min", "Πληρωμή τερματικού σε εκκρεμότητα πάνω από", "λεπτά", { min: 1, max: 120 })}
          {nm("long_table_h", "Τραπέζι ανοιχτό πάνω από (0 = όχι, μόνο μπάρα)", "ώρες", { max: 48 })}
          {nm("backup_max_h", "Αντίγραφο ασφαλείας παλαιότερο από (0 = όχι)", "ώρες", { max: 240 })}
        </div>
        <div style={{ ...col, marginTop: 12 }}>
          {sw("backup_verify", "Νυχτερινή δοκιμή επαναφοράς του αντιγράφου ασφαλείας")}
          {sw("backup_verify_mail", "Email αν αποτύχει η δοκιμή επαναφοράς")}
          <div><button className="adm-btn sm ghost" onClick={async () => { try { const r = await fetch("/api/cron/backup?verify=1").then((r) => r.json()); toast(r.ok ? `✓ Το αντίγραφο ${r.file} διαβάζεται σωστά (${r.tablesN} πίνακες, ${r.rows} γραμμές)` : "✗ " + (r.problems || [r.error]).join("; "), r.ok ? undefined : "bad"); } catch (e) { toast(e.message, "bad"); } }}>🧪 Δοκιμή επαναφοράς τώρα</button></div>
        </div>
      </Card>
      {SaveBar}
    </div>
  );
}
