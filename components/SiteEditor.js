import { useEffect, useState } from "react";
import { SOCIAL_KINDS, DEFAULT_LINKS } from "../lib/site";
import { SocialIcon } from "./SocialIcons";

// Καρτέλα «Ιστοσελίδα» στο διαχειριστικό: κείμενα, ωράριο, φωτογραφίες και κριτικές της αρχικής.
// Αποθηκεύεται με το κουμπί «Αποθήκευση» (όχι αυτόματα, για να μη γράφει σε κάθε γράμμα).

function resize(file, max = 1400, q = 0.78) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error("read"));
    r.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error("img"));
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * s);
        c.height = Math.round(img.height * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", q));
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}

export default function SiteEditor() {
  const [c, setC] = useState(null);
  const [state, setState] = useState("idle"); // idle | dirty | saving | saved | error
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/admin/site").then((r) => r.json()).then(setC).catch(() => setErr("Δεν φορτώθηκε το περιεχόμενο."));
  }, []);

  useEffect(() => {
    const warn = (e) => { if (state === "dirty") { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state]);

  if (!c) return <p style={{ opacity: 0.6 }}>{err || "Φόρτωση..."}</p>;

  const set = (patch) => { setC({ ...c, ...patch }); setState("dirty"); };
  const setIn = (key, i, patch) => set({ [key]: c[key].map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const removeAt = (key, i) => set({ [key]: c[key].filter((_, j) => j !== i) });
  const move = (key, i, d) => {
    const a = [...c[key]]; const j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]]; set({ [key]: a });
  };

  async function save() {
    setState("saving"); setErr("");
    try {
      const r = await fetch("/api/admin/site", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Σφάλμα");
      setState("saved");
    } catch (e) {
      setState("error"); setErr(e.message);
    }
  }

  async function addPhotos(files) {
    const added = [];
    for (const f of files) {
      try { added.push({ src: await resize(f), alt: "", altEn: "" }); } catch {}
    }
    if (added.length) set({ gallery: [...c.gallery, ...added] });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ position: "sticky", top: 0, zIndex: 5, display: "flex", alignItems: "center", gap: 12, background: "var(--forest)", padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
        <button onClick={save} className="btn" disabled={state === "saving"}>{state === "saving" ? "Αποθήκευση..." : "Αποθήκευση"}</button>
        <span style={{ fontSize: 13, color: state === "error" ? "#E08A7D" : state === "saved" ? "#8FBF8A" : "var(--rose-bright)" }}>
          {state === "dirty" && "Έχεις αλλαγές που δεν αποθηκεύτηκαν"}
          {state === "saved" && "✓ Αποθηκεύτηκε — φαίνεται αμέσως στην ιστοσελίδα"}
          {state === "error" && "Απέτυχε: " + err}
        </span>
        <a href="/" target="_blank" rel="noreferrer" style={{ marginLeft: "auto", fontSize: 13, textDecoration: "underline" }}>Δες την ιστοσελίδα ↗</a>
      </div>

      <Box title="Ανακοίνωση" hint="Λωρίδα στην κορυφή όλων των σελίδων (π.χ. γιορτινό ωράριο, κλειστά, κάτι νέο).">
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, marginBottom: 6 }}>
          <input type="checkbox" checked={!!c.announcementOn} onChange={(e) => set({ announcementOn: e.target.checked })} /> Να εμφανίζεται
        </label>
        <Two>
          <Field label="Κείμενο (ΕΛ)"><textarea style={ta(2)} value={c.announcement || ""} onChange={(e) => set({ announcement: e.target.value })} /></Field>
          <Field label="Κείμενο (EN)"><textarea style={ta(2)} value={c.announcementEn || ""} onChange={(e) => set({ announcementEn: e.target.value })} /></Field>
          <Field label="Σύνδεσμος όταν το πατάνε (προαιρετικό, π.χ. /kratisi ή /katalogos)"><input style={inp} value={c.announcementLink || ""} onChange={(e) => set({ announcementLink: e.target.value })} /></Field>
        </Two>
      </Box>

      <Box title={`Εικονίδια & σύνδεσμοι (${(c.links || []).length})`} hint="Τα στρογγυλά εικονίδια (Facebook, Google, Tripadvisor, Instagram, BOX, Wolt, e-food…). Φαίνονται στο πλαϊνό μενού, στο κάτω μέρος κάθε σελίδας, στην αρχική, στις κριτικές και στον κατάλογο. Η σειρά εδώ είναι η σειρά στη σελίδα.">
        {(c.links || []).map((l, i) => (
          <div key={i} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", background: "var(--forest)", border: "1px solid var(--line)", borderRadius: 8, padding: 8, marginBottom: 8, opacity: l.on === false ? 0.5 : 1 }}>
            <SocialIcon link={l} size={36} />
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12.5 }}>
              <input type="checkbox" checked={l.on !== false} onChange={(e) => setIn("links", i, { on: e.target.checked })} /> Εμφάνιση
            </label>
            <select style={{ ...inp, width: 130 }} value={l.kind || "other"} onChange={(e) => setIn("links", i, { kind: e.target.value, label: l.label || SOCIAL_KINDS[e.target.value].label })}>
              {Object.entries(SOCIAL_KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <input style={{ ...inp, width: 120 }} value={l.label || ""} placeholder="Όνομα" onChange={(e) => setIn("links", i, { label: e.target.value })} />
            <input style={{ ...inp, flex: "1 1 260px" }} value={l.url || ""} placeholder="https://…" onChange={(e) => setIn("links", i, { url: e.target.value.trim() })} />
            <input type="color" title="Χρώμα κύκλου" value={l.color || (SOCIAL_KINDS[l.kind] || SOCIAL_KINDS.other).color} onChange={(e) => setIn("links", i, { color: e.target.value })} style={{ width: 36, height: 32, border: "none", background: "none", padding: 0 }} />
            <label style={{ ...ghostSm, cursor: "pointer" }} title="Δική σου εικόνα αντί για το έτοιμο εικονίδιο">
              {l.image ? "Άλλαξε εικόνα" : "Δική μου εικόνα"}
              <input type="file" accept="image/*" style={{ display: "none" }} onChange={async (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) { try { setIn("links", i, { image: await resize(f, 128, 0.9) }); } catch {} } }} />
            </label>
            {l.image && <button style={ghostSm} onClick={() => setIn("links", i, { image: "" })}>Έτοιμο εικονίδιο</button>}
            {l.url && <a href={l.url} target="_blank" rel="noreferrer" style={{ fontSize: 12, textDecoration: "underline" }}>δοκιμή ↗</a>}
            <span style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
              <button style={ghostSm} onClick={() => move("links", i, -1)}>↑</button>
              <button style={ghostSm} onClick={() => move("links", i, 1)}>↓</button>
              <button style={{ ...ghostSm, color: "#E08A7D" }} onClick={() => removeAt("links", i)}>✕</button>
            </span>
          </div>
        ))}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={ghost} onClick={() => set({ links: [...(c.links || []), { kind: "other", label: "", url: "", on: true }] })}>+ Νέο εικονίδιο</button>
          <button style={ghost} onClick={() => { if (confirm("Επαναφορά στα αρχικά εικονίδια και συνδέσμους;")) set({ links: DEFAULT_LINKS }); }}>Επαναφορά αρχικών</button>
        </div>
      </Box>

      <Box title="Αρχική σελίδα" hint="Άφησε μια κενή γραμμή για νέα παράγραφο.">
        <Two>
          <Field label="Τίτλος (ΕΛ)"><input style={inp} value={c.heroTitle} onChange={(e) => set({ heroTitle: e.target.value })} /></Field>
          <Field label="Τίτλος (EN)"><input style={inp} value={c.heroTitleEn} onChange={(e) => set({ heroTitleEn: e.target.value })} /></Field>
          <Field label="Εισαγωγικό κείμενο αρχικής (ΕΛ)"><textarea style={ta(6)} value={c.intro} onChange={(e) => set({ intro: e.target.value })} /></Field>
          <Field label="Εισαγωγικό κείμενο αρχικής (EN)"><textarea style={ta(6)} value={c.introEn} onChange={(e) => set({ introEn: e.target.value })} /></Field>
        </Two>
      </Box>

      <Box title="Η ιστορία μας" hint="Άφησε μια κενή γραμμή για νέα παράγραφο.">
        <Two>
          <Field label="Κείμενο (ΕΛ)"><textarea style={ta(12)} value={c.story} onChange={(e) => set({ story: e.target.value })} /></Field>
          <Field label="Κείμενο (EN)"><textarea style={ta(12)} value={c.storyEn} onChange={(e) => set({ storyEn: e.target.value })} /></Field>
        </Two>
      </Box>

      <Box title="Ωράριο">
        {c.hours.map((h, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 140px auto", gap: 8, marginBottom: 8 }}>
            <input style={inp} value={h.days} placeholder="Ημέρες (ΕΛ)" onChange={(e) => setIn("hours", i, { days: e.target.value })} />
            <input style={inp} value={h.daysEn || ""} placeholder="Days (EN)" onChange={(e) => setIn("hours", i, { daysEn: e.target.value })} />
            <input style={inp} value={h.time} placeholder="12:00 – 00:00" onChange={(e) => setIn("hours", i, { time: e.target.value })} />
            <button style={ghost} onClick={() => removeAt("hours", i)}>✕</button>
          </div>
        ))}
        <button style={ghost} onClick={() => set({ hours: [...c.hours, { days: "", daysEn: "", time: "" }] })}>+ Γραμμή ωραρίου</button>
        <Two>
          <Field label="Σημείωση (π.χ. γιορτές) ΕΛ"><input style={inp} value={c.hoursNote} onChange={(e) => set({ hoursNote: e.target.value })} /></Field>
          <Field label="Σημείωση EN"><input style={inp} value={c.hoursNoteEn} onChange={(e) => set({ hoursNoteEn: e.target.value })} /></Field>
        </Two>
      </Box>

      <Box title="Κράτηση τραπεζιού" hint="Το κουμπί καλεί το τηλέφωνο του μαγαζιού.">
        <Two>
          <Field label="Κείμενο (ΕΛ)"><textarea style={ta(4)} value={c.reservation} onChange={(e) => set({ reservation: e.target.value })} /></Field>
          <Field label="Κείμενο (EN)"><textarea style={ta(4)} value={c.reservationEn} onChange={(e) => set({ reservationEn: e.target.value })} /></Field>
        </Two>
      </Box>

      <Box title={`Φωτογραφίες (${c.gallery.length})`} hint="Η σειρά εδώ είναι η σειρά στη σελίδα. Καλύτερα 8 ή 12.">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
          {c.gallery.map((g, i) => (
            <div key={i} style={{ background: "var(--forest)", border: "1px solid var(--line)", borderRadius: 8, padding: 6, display: "flex", flexDirection: "column", gap: 6 }}>
              <img src={g.src} alt="" style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 6 }} />
              <input style={{ ...inp, fontSize: 12, padding: "5px 7px" }} value={g.alt} placeholder="Περιγραφή" onChange={(e) => setIn("gallery", i, { alt: e.target.value })} />
              <div style={{ display: "flex", gap: 4 }}>
                <button style={ghostSm} onClick={() => move("gallery", i, -1)}>←</button>
                <button style={ghostSm} onClick={() => move("gallery", i, 1)}>→</button>
                <button style={{ ...ghostSm, color: "#E08A7D", marginLeft: "auto" }} onClick={() => removeAt("gallery", i)}>✕</button>
              </div>
            </div>
          ))}
        </div>
        <label style={{ ...ghost, display: "inline-block", marginTop: 10, cursor: "pointer" }}>
          + Πρόσθεσε φωτογραφίες
          <input type="file" accept="image/*" multiple style={{ display: "none" }} onChange={(e) => { addPhotos([...e.target.files]); e.target.value = ""; }} />
        </label>
      </Box>

      <Box title={`Κριτικές (${c.reviews.length})`} hint="Αντέγραψε αυτούσιες κριτικές από Google ή Tripadvisor. Αν δεν υπάρχει καμία, η ενότητα δεν εμφανίζεται.">
        <Two>
          <Field label="Βαθμολογία Google (π.χ. 4,5)"><input style={inp} value={c.rating} onChange={(e) => set({ rating: e.target.value })} /></Field>
          <Field label="Πλήθος κριτικών (π.χ. 614)"><input style={inp} value={c.ratingCount} onChange={(e) => set({ ratingCount: e.target.value })} /></Field>
          <Field label="Βαθμολογία Tripadvisor"><input style={inp} value={c.taRating || ""} onChange={(e) => set({ taRating: e.target.value })} /></Field>
          <Field label="Πλήθος κριτικών Tripadvisor"><input style={inp} value={c.taCount || ""} onChange={(e) => set({ taCount: e.target.value })} /></Field>
        </Two>
        {c.reviews.map((r, i) => (
          <div key={i} style={{ background: "var(--forest)", border: "1px solid var(--line)", borderRadius: 8, padding: 10, marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", gap: 8 }}>
              <input style={{ ...inp, flex: 1 }} value={r.name} placeholder="Όνομα" onChange={(e) => setIn("reviews", i, { name: e.target.value })} />
              <select style={{ ...inp, width: 120 }} value={r.source || "Google"} onChange={(e) => setIn("reviews", i, { source: e.target.value })}>
                {["Google", "Tripadvisor", "Facebook"].map((x) => <option key={x}>{x}</option>)}
              </select>
              <input style={{ ...inp, width: 150 }} value={r.date || ""} placeholder="π.χ. Νοέμβριος 2026" onChange={(e) => setIn("reviews", i, { date: e.target.value })} />
              <select style={{ ...inp, width: 80 }} value={r.stars || 5} onChange={(e) => setIn("reviews", i, { stars: Number(e.target.value) })}>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}
              </select>
              <button style={ghostSm} onClick={() => move("reviews", i, -1)}>↑</button>
              <button style={ghostSm} onClick={() => move("reviews", i, 1)}>↓</button>
              <button style={{ ...ghostSm, color: "#E08A7D" }} onClick={() => removeAt("reviews", i)}>✕</button>
            </div>
            <textarea style={ta(3)} value={r.text} placeholder="Κείμενο κριτικής" onChange={(e) => setIn("reviews", i, { text: e.target.value })} />
          </div>
        ))}
        <button style={{ ...ghost, marginTop: 10 }} onClick={() => set({ reviews: [...c.reviews, { name: "", stars: 5, text: "" }] })}>+ Κριτική</button>
      </Box>
    </div>
  );
}

function Box({ title, hint, children }) {
  return (
    <div style={{ background: "var(--forest-2)", border: "1px solid var(--line)", borderRadius: 10, padding: 16 }}>
      <h2 style={{ fontFamily: "'Fraunces', serif", fontSize: 17, color: "var(--rose-bright)", margin: "0 0 4px" }}>{title}</h2>
      {hint && <p style={{ fontSize: 12, opacity: 0.6, margin: "0 0 10px" }}>{hint}</p>}
      {children}
    </div>
  );
}
const Two = ({ children }) => <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10, marginTop: 8 }}>{children}</div>;
const Field = ({ label, children }) => <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11, opacity: 0.85 }}>{label}{children}</label>;
const inp = { background: "var(--forest)", border: "1px solid var(--line)", borderRadius: 6, padding: "8px 10px", fontSize: 13.5, color: "var(--cream)", outline: "none", fontFamily: "inherit" };
const ta = (rows) => ({ ...inp, minHeight: rows * 22, resize: "vertical", lineHeight: 1.5 });
const ghost = { background: "transparent", border: "1px solid var(--line)", color: "var(--cream)", borderRadius: 6, padding: "6px 12px", fontSize: 12.5, cursor: "pointer" };
const ghostSm = { ...ghost, padding: "3px 8px" };
