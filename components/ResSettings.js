import { useEffect, useState } from "react";
import { SaveBar, Switch, toast } from "./admin/ui";

// Καρτέλα «Κρατήσεις» στο διαχειριστικό. Οι ρυθμίσεις είναι ΚΟΙΝΕΣ με την εφαρμογή «Κρατήσεις»:
// ό,τι αλλάζει εδώ ισχύει και εκεί (και αντίστροφα).

const DAYS = [["1", "Δευτέρα"], ["2", "Τρίτη"], ["3", "Τετάρτη"], ["4", "Πέμπτη"], ["5", "Παρασκευή"], ["6", "Σάββατο"], ["0", "Κυριακή"]];
const GR = (d) => d.split("-").reverse().join("/");
const DOW = ["Κυρ", "Δευ", "Τρί", "Τετ", "Πέμ", "Παρ", "Σάβ"];
const dow = (d) => DOW[new Date(d + "T12:00:00").getDay()];

export default function ResSettings() {
  const [d, setD] = useState(null);
  const [s, setS] = useState(null);
  const [state, setState] = useState("idle");
  const [err, setErr] = useState("");
  const [newClose, setNewClose] = useState({ day: "", note: "" });
  const [newSpecial, setNewSpecial] = useState({ day: "", open: "12:00", close: "23:59", note: "" });
  const [newBlock, setNewBlock] = useState({ date: "", date_to: "", from: "", to: "", note: "" });

  async function load() {
    try {
      const r = await fetch("/api/admin/reservations");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setD(j); setS(JSON.parse(JSON.stringify(j.settings))); setState("idle");
    } catch (e) { setErr(e.message); }
  }
  useEffect(() => { load(); }, []);

  if (err && !d) return <p style={{ color: "#E08A7D" }}>Δεν φορτώθηκαν οι ρυθμίσεις: {err}</p>;
  if (!s) return <p style={{ opacity: 0.6 }}>Φόρτωση...</p>;

  const set = (patch) => { setS({ ...s, ...patch }); setState("dirty"); };
  const setOn = (patch) => set({ online: { ...s.online, ...patch } });
  const hours = s.hours || {};
  const setDay = (k, periods) => set({ hours: { ...hours, [k]: periods } });

  async function post(body) {
    const r = await fetch("/api/admin/reservations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Σφάλμα");
  }
  async function save() {
    setState("saving"); setErr("");
    try { await post({ action: "save", settings: s }); setState("saved"); setD({ ...d, settings: JSON.parse(JSON.stringify(s)) }); toast("✓ Οι ρυθμίσεις αποθηκεύτηκαν — ισχύουν και στην εφαρμογή Κρατήσεων"); }
    catch (e) { setState("error"); setErr(e.message); toast("Απέτυχε: " + e.message, "bad"); }
  }
  // Κλεισίματα online: αποθηκεύονται αμέσως (μόνο αυτό το κομμάτι)
  async function saveBlocks(blocked, msg) {
    setS({ ...s, online: { ...s.online, blocked } });
    try {
      await post({ action: "save", settings: { online: { ...d.settings.online, blocked } } });
      setD({ ...d, settings: { ...d.settings, online: { ...d.settings.online, blocked } } });
      toast(msg);
    } catch (e) { toast("Απέτυχε: " + e.message, "bad"); }
  }
  async function closure(action, day, note) {
    try { await post({ action, day, note }); await load(); toast(action === "addClosure" ? "✓ Η μέρα σημειώθηκε κλειστή" : "Η κλειστή μέρα αφαιρέθηκε"); } catch (e) { setErr(e.message); toast("Απέτυχε: " + e.message, "bad"); }
  }

  const today = d.today;
  const specials = Object.entries(s.special_hours || {}).filter(([k]) => k >= today).sort();
  const blocks = (s.online.blocked || []).map((b, i) => ({ ...b, i })).filter((b) => (b.date_to || b.date) >= today).sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <SaveBar dirty={state === "dirty" || state === "error"} saving={state === "saving"} onSave={save} onReset={() => { setS(JSON.parse(JSON.stringify(d.settings))); setState("idle"); }} />

      <div style={{ fontSize: 13, color: "var(--a-mute)", background: "rgba(221,167,162,.08)", border: "1px solid rgba(221,167,162,.2)", borderRadius: 12, padding: "10px 14px" }}>
        Οι ρυθμίσεις εδώ είναι οι ίδιες με της εφαρμογής «Κρατήσεις» — αλλάζεις σε ένα σημείο και ισχύει και στα δύο.
        Τα online αιτήματα εμφανίζονται στην εφαρμογή Κρατήσεων ως <b>«Αίτημα online»</b> με κουμπιά Αποδοχή / Απόρριψη (και στέλνεται SMS στον πελάτη). <a href="/kratisi" target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>Δες τη φόρμα ↗</a>
      </div>

      <Box title="Online κρατήσεις από την ιστοσελίδα">
        <Switch checked={!!s.online.enabled} onChange={(v) => setOn({ enabled: v })} label={<b>Ανοιχτές online κρατήσεις</b>} />
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", margin: "8px 0 4px" }}>
          <label style={row}><input type="radio" checked={s.online.mode !== "auto"} onChange={() => setOn({ mode: "request" })} /> Αίτημα — το εγκρίνει το προσωπικό</label>
          <label style={row}><input type="radio" checked={s.online.mode === "auto"} onChange={() => setOn({ mode: "auto" })} /> Αυτόματη επιβεβαίωση</label>
        </div>
        <Grid>
          <Num label="Μέγιστα άτομα online (περισσότερα → τηλέφωνο)" value={s.online.max_party} onChange={(v) => setOn({ max_party: v })} />
          <Num label="Τουλάχιστον τόσα λεπτά πριν" value={s.online.min_notice_min} onChange={(v) => setOn({ min_notice_min: v })} />
          <Num label="Μέχρι πόσες μέρες μπροστά" value={s.online.max_days_ahead} onChange={(v) => setOn({ max_days_ahead: v })} />
          <Num label="Τελευταία online κράτηση: λεπτά πριν το κλείσιμο" value={s.online.last_before_close_min} onChange={(v) => setOn({ last_before_close_min: v })} />
          <Num label="Μέγιστα άτομα ταυτόχρονα από online (κενό = όλη η χωρητικότητα)" value={s.online.max_covers ?? ""} allowEmpty onChange={(v) => setOn({ max_covers: v })} />
        </Grid>
        <div style={{ marginTop: 12, fontSize: 12, opacity: 0.75 }}>Ημέρες που δέχεται online:</div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
          {DAYS.map(([k, n]) => (
            <label key={k} style={row}><input type="checkbox" checked={s.online.weekdays?.[k] !== false} onChange={(e) => setOn({ weekdays: { ...s.online.weekdays, [k]: e.target.checked } })} /> {n}</label>
          ))}
        </div>
        <Grid>
          <Field label="Μήνυμα πάνω από τη φόρμα (ΕΛ)"><input style={inp} value={s.online.note || ""} onChange={(e) => setOn({ note: e.target.value })} /></Field>
          <Field label="Μήνυμα (EN)"><input style={inp} value={s.online.note_en || ""} onChange={(e) => setOn({ note_en: e.target.value })} /></Field>
        </Grid>

        <h4 style={h4}>Κλειστές online κρατήσεις για συγκεκριμένες μέρες / ώρες</h4>
        <p style={hint}>Το μαγαζί μένει ανοιχτό· απλώς η ιστοσελίδα δεν δέχεται κρατήσεις τότε. Βάλε μία μέρα ή διάστημα (Από – Έως). Αν βάλεις ώρες (π.χ. 12:00–18:00), κλείνουν μόνο αυτές οι ώρες κάθε μέρα του διαστήματος· κενές ώρες = όλη τη μέρα. Αποθηκεύεται αμέσως.</p>
        {blocks.map((b) => (
          <div key={b.i} style={listRow}>
            <span><b>{dow(b.date)} {GR(b.date)}{b.date_to && b.date_to > b.date ? ` – ${dow(b.date_to)} ${GR(b.date_to)}` : ""}</b> · {b.from || b.to ? `${b.from || "αρχή"}–${b.to || "τέλος"}` : "όλη τη μέρα"}{b.note ? " · " + b.note : ""}</span>
            <button style={ghost} onClick={() => saveBlocks(s.online.blocked.filter((_, j) => j !== b.i), "Το κλείσιμο αφαιρέθηκε")}>✕</button>
          </div>
        ))}
        <div style={addRow}>
          <label style={{ ...row, fontSize: 12 }}>Από<input type="date" style={inp} value={newBlock.date} min={today} onChange={(e) => setNewBlock({ ...newBlock, date: e.target.value, date_to: newBlock.date_to && newBlock.date_to < e.target.value ? e.target.value : newBlock.date_to })} /></label>
          <label style={{ ...row, fontSize: 12 }} title="Κενό = μόνο μία μέρα">Έως<input type="date" style={inp} value={newBlock.date_to || ""} min={newBlock.date || today} onChange={(e) => setNewBlock({ ...newBlock, date_to: e.target.value })} /></label>
          <label style={{ ...row, fontSize: 12 }} title="Κενές ώρες = όλη τη μέρα">ώρες<input type="time" style={inp} value={newBlock.from} onChange={(e) => setNewBlock({ ...newBlock, from: e.target.value })} /></label>
          –<input type="time" style={inp} value={newBlock.to} onChange={(e) => setNewBlock({ ...newBlock, to: e.target.value })} />
          <input style={{ ...inp, flex: 1, minWidth: 140 }} placeholder="Σημείωση (π.χ. εκδήλωση)" value={newBlock.note} onChange={(e) => setNewBlock({ ...newBlock, note: e.target.value })} />
          <button style={ghost} disabled={!newBlock.date} onClick={() => { saveBlocks([...(s.online.blocked || []), newBlock], "✓ Το κλείσιμο αποθηκεύτηκε"); setNewBlock({ date: "", date_to: "", from: "", to: "", note: "" }); }}>+ Πρόσθεσε</button>
        </div>
      </Box>

      {d.pending.length > 0 && (
        <Box title={`Αιτήματα online που περιμένουν (${d.pending.length})`}>
          <p style={hint}>Εγκρίνονται από την εφαρμογή Κρατήσεων.</p>
          {d.pending.map((r) => (
            <div key={r.id} style={listRow}><span><b>{dow(r.res_date)} {GR(r.res_date)} {String(r.res_time).slice(0, 5)}</b> · {r.name} · {r.party_size} άτ. · {r.phone}</span></div>
          ))}
        </Box>
      )}

      <Box title="Εβδομαδιαίο ωράριο κρατήσεων">
        {DAYS.map(([k, n]) => {
          const ps = hours[k] || [];
          return (
            <div key={k} style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: 10, alignItems: "center", padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
              <b style={{ fontSize: 14 }}>{n}</b>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                {ps.length === 0 && <span style={{ fontSize: 13, opacity: 0.6 }}>Κλειστό</span>}
                {ps.map((p, i) => (
                  <span key={i} style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                    <input type="time" style={inpSm} value={p.open} onChange={(e) => setDay(k, ps.map((x, j) => (j === i ? { ...x, open: e.target.value } : x)))} />–
                    <input type="time" style={inpSm} value={p.close} onChange={(e) => setDay(k, ps.map((x, j) => (j === i ? { ...x, close: e.target.value } : x)))} />
                    <button style={ghostSm} onClick={() => setDay(k, ps.filter((_, j) => j !== i))}>✕</button>
                  </span>
                ))}
                <button style={ghostSm} onClick={() => setDay(k, [...ps, { open: "18:00", close: "23:59" }])}>+ διάστημα</button>
              </div>
            </div>
          );
        })}
        <p style={hint}>«23:59» σημαίνει μέχρι τα μεσάνυχτα.</p>
      </Box>

      <Box title="Έκτακτο ωράριο (συγκεκριμένες μέρες)">
        <p style={hint}>Αντικαθιστά το εβδομαδιαίο ωράριο για τη μέρα αυτή (π.χ. γιορτές).</p>
        {specials.map(([day, sp]) => (
          <div key={day} style={listRow}>
            <span><b>{dow(day)} {GR(day)}</b> · {(sp.periods || []).map((p) => p.open + "–" + p.close).join(", ")}{sp.note ? " · " + sp.note : ""}</span>
            <button style={ghost} onClick={() => { const n = { ...s.special_hours }; delete n[day]; set({ special_hours: n }); }}>✕</button>
          </div>
        ))}
        <div style={addRow}>
          <input type="date" style={inp} value={newSpecial.day} min={today} onChange={(e) => setNewSpecial({ ...newSpecial, day: e.target.value })} />
          <input type="time" style={inp} value={newSpecial.open} onChange={(e) => setNewSpecial({ ...newSpecial, open: e.target.value })} />
          <input type="time" style={inp} value={newSpecial.close} onChange={(e) => setNewSpecial({ ...newSpecial, close: e.target.value })} />
          <input style={{ ...inp, flex: 1, minWidth: 140 }} placeholder="Σημείωση" value={newSpecial.note} onChange={(e) => setNewSpecial({ ...newSpecial, note: e.target.value })} />
          <button style={ghost} disabled={!newSpecial.day} onClick={() => {
            set({ special_hours: { ...(s.special_hours || {}), [newSpecial.day]: { periods: [{ open: newSpecial.open, close: newSpecial.close }], note: newSpecial.note || null } } });
            setNewSpecial({ day: "", open: "12:00", close: "23:59", note: "" });
          }}>+ Πρόσθεσε</button>
        </div>
      </Box>

      <Box title="Μέρες που το μαγαζί είναι κλειστό">
        <p style={hint}>Αποθηκεύεται αμέσως (χωρίς το κουμπί «Αποθήκευση»).</p>
        {d.closures.map((c) => (
          <div key={c.day} style={listRow}>
            <span><b>{dow(c.day)} {GR(c.day)}</b>{c.note ? " · " + c.note : ""}</span>
            <button style={ghost} onClick={() => closure("removeClosure", c.day)}>✕</button>
          </div>
        ))}
        <div style={addRow}>
          <input type="date" style={inp} value={newClose.day} min={today} onChange={(e) => setNewClose({ ...newClose, day: e.target.value })} />
          <input style={{ ...inp, flex: 1, minWidth: 140 }} placeholder="Σημείωση (π.χ. Πάσχα)" value={newClose.note} onChange={(e) => setNewClose({ ...newClose, note: e.target.value })} />
          <button style={ghost} disabled={!newClose.day} onClick={() => { closure("addClosure", newClose.day, newClose.note); setNewClose({ day: "", note: "" }); }}>+ Κλειστό</button>
        </div>
      </Box>

      <Box title="Χωρητικότητα & διάρκεια">
        <Grid>
          <Num label="Μέγιστα άτομα ταυτόχρονα στο μαγαζί" value={s.max_covers_per_slot} onChange={(v) => set({ max_covers_per_slot: v })} />
          <Num label="Διάρκεια κράτησης (λεπτά)" value={s.duration_minutes} onChange={(v) => set({ duration_minutes: v })} />
          <Num label="Βήμα ωρών (λεπτά, π.χ. 30)" value={s.slot_minutes} onChange={(v) => set({ slot_minutes: v })} />
          <Num label="Μεγάλη παρέα από (προειδοποίηση στην εφαρμογή)" value={s.max_party_size} onChange={(v) => set({ max_party_size: v })} />
        </Grid>
      </Box>
    </div>
  );
}

function Box({ title, children }) {
  return (
    <div className="adm-card">
      <h3 style={{ fontSize: 16.5, color: "var(--rose-bright)", margin: "0 0 10px" }}>{title}</h3>
      {children}
    </div>
  );
}
const Grid = ({ children }) => <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10, marginTop: 10 }}>{children}</div>;
const Field = ({ label, children }) => <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, opacity: 0.9 }}>{label}{children}</label>;
function Num({ label, value, onChange, allowEmpty }) {
  return (
    <Field label={label}>
      <input type="number" min="0" style={inp} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" && allowEmpty ? null : Number(e.target.value))} />
    </Field>
  );
}
const inp = { background: "var(--a-bg)", border: "1px solid var(--a-line)", borderRadius: 10, padding: "8px 10px", fontSize: 13.5, color: "var(--cream)", outline: "none", fontFamily: "inherit", colorScheme: "dark" };
const inpSm = { ...inp, padding: "5px 6px", fontSize: 13 };
const ghost = { background: "rgba(255,255,255,.06)", border: "1px solid var(--a-line)", color: "var(--cream)", borderRadius: 8, padding: "6px 12px", fontSize: 12.5, cursor: "pointer" };
const ghostSm = { ...ghost, padding: "3px 8px" };
const row = { display: "inline-flex", gap: 6, alignItems: "center", fontSize: 14, cursor: "pointer" };
const listRow = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: "1px solid var(--a-line)", fontSize: 14 };
const addRow = { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10, alignItems: "center" };
const h4 = { margin: "20px 0 4px", fontSize: 14 };
const hint = { fontSize: 12, opacity: 0.6, margin: "0 0 8px" };
