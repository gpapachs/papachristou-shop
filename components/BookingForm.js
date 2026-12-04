import { useEffect, useState } from "react";

const T = {
  el: {
    day: "Ημέρα", party: "Άτομα", time: "Ώρα", area: "Πού θέλετε να κάτσετε;", any: "Οπουδήποτε", mesa: "Μέσα", exo: "Έξω",
    name: "Ονοματεπώνυμο", phone: "Κινητό τηλέφωνο", email: "Email (προαιρετικό — για επιβεβαίωση και αλλαγές)", manage: "Για αλλαγή ή ακύρωση της κράτησης κράτησε αυτόν τον σύνδεσμο:", manageBtn: "Αλλαγή / ακύρωση κράτησης", mailSent: "Σου στείλαμε και email με όλα τα στοιχεία.", notes: "Σημειώσεις (προαιρετικό)",
    notesPh: "π.χ. καρεκλάκι μωρού, γενέθλια…", send: "Κάνε κράτηση", sendReq: "Στείλε αίτημα κράτησης", sending: "Αποστολή…",
    noSlots: "Δεν υπάρχουν διαθέσιμες ώρες αυτή τη μέρα για τόσα άτομα. Διάλεξε άλλη μέρα ή καλέστε μας.",
    loading: "Φόρτωση ωρών…", more: "Περισσότερα άτομα; Καλέστε μας",
    okPending: "Λάβαμε το αίτημά σας! Θα σας στείλουμε SMS μόλις επιβεβαιωθεί η κράτηση.",
    okAuto: "Η κράτησή σας επιβεβαιώθηκε! Σας περιμένουμε.",
    another: "Νέα κράτηση", today: "Σήμερα", tomorrow: "Αύριο",
    privacy: "Τα στοιχεία σας χρησιμοποιούνται μόνο για την κράτηση.",
    reqNote: "Η κράτηση ισχύει όταν την επιβεβαιώσουμε με SMS.",
  },
  en: {
    day: "Day", party: "Guests", time: "Time", area: "Where would you like to sit?", any: "Anywhere", mesa: "Inside", exo: "Outside",
    name: "Full name", phone: "Mobile phone", email: "Email (optional — for confirmation and changes)", manage: "To change or cancel your booking keep this link:", manageBtn: "Change / cancel booking", mailSent: "We also emailed you all the details.", notes: "Notes (optional)",
    notesPh: "e.g. high chair, birthday…", send: "Book now", sendReq: "Send booking request", sending: "Sending…",
    noSlots: "No times available that day for this party size. Pick another day or call us.",
    loading: "Loading times…", more: "More guests? Call us",
    okPending: "We received your request! We will text you as soon as the booking is confirmed.",
    okAuto: "Your booking is confirmed! See you soon.",
    another: "New booking", today: "Today", tomorrow: "Tomorrow",
    privacy: "Your details are used only for this booking.",
    reqNote: "The booking is valid once we confirm it by SMS.",
  },
};
const DOW = { el: ["Κυρ", "Δευ", "Τρί", "Τετ", "Πέμ", "Παρ", "Σάβ"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };
const MON = { el: ["Ιαν", "Φεβ", "Μαρ", "Απρ", "Μαΐ", "Ιουν", "Ιουλ", "Αυγ", "Σεπ", "Οκτ", "Νοε", "Δεκ"], en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] };

export default function BookingForm({ lang, phone, telHref }) {
  const t = T[lang] || T.el;
  const [cfg, setCfg] = useState(null);
  const [date, setDate] = useState("");
  const [party, setParty] = useState(2);
  const [slots, setSlots] = useState(null);
  const [time, setTime] = useState("");
  const [f, setF] = useState({ name: "", phone: "", email: "", notes: "", area: "any", website: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(null);

  useEffect(() => {
    fetch("/api/booking").then((r) => r.json()).then((j) => {
      setCfg(j);
      const first = j.enabled && (j.days || []).find((d) => d.open);
      if (first) setDate(first.date);
    }).catch(() => setCfg({ enabled: false }));
  }, []);

  useEffect(() => {
    if (!date) return;
    setSlots(null); setTime("");
    fetch(`/api/booking?date=${date}&party=${party}`).then((r) => r.json()).then((j) => setSlots(j.slots || [])).catch(() => setSlots([]));
  }, [date, party]);

  if (!cfg) return <div className="bk"><p className="bk-muted">{t.loading}</p></div>;
  if (!cfg.enabled) {
    return (
      <div className="bk bk-off">
        <h3>{lang === "en" ? "Online booking" : "Online κράτηση"}</h3>
        <p>{lang === "en" ? "Online booking will open soon. Until then, call us and we will keep a table for you." : "Η online κράτηση ανοίγει σύντομα. Μέχρι τότε πάρτε μας τηλέφωνο να σας κρατήσουμε τραπέζι."}</p>
        <a className="st-btn st-btn-main" href={telHref}>☎ {lang === "en" ? "Call" : "Κάλεσε"} 2431 600753</a>
      </div>
    );
  }

  const allDays = (cfg.days || []).filter((d) => d.open);
  const days = allDays.slice(0, 12);
  const later = allDays.slice(12);
  const label = (d, i) => {
    const dt = new Date(d + "T12:00:00");
    if (d === cfg.days[0].date) return t.today;
    if (d === (cfg.days[1] || {}).date) return t.tomorrow;
    return DOW[lang === "en" ? "en" : "el"][dt.getDay()];
  };
  const sub = (d) => { const dt = new Date(d + "T12:00:00"); return dt.getDate() + " " + MON[lang === "en" ? "en" : "el"][dt.getMonth()]; };

  async function submit(e) {
    e.preventDefault();
    setErr("");
    if (!time) { setErr(t.time + "?"); return; }
    setBusy(true);
    try {
      const r = await fetch("/api/booking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, date, time, party, lang }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Error");
      setDone({ status: j.status, date, time, party, manage: j.manage, mailed: !!f.email });
    } catch (e2) {
      setErr(e2.message);
      fetch(`/api/booking?date=${date}&party=${party}`).then((r) => r.json()).then((j) => setSlots(j.slots || []));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="bk bk-done">
        <div className="bk-ok">✓</div>
        <p><b>{done.status === "confirmed" ? t.okAuto : t.okPending}</b></p>
        <p>{label(done.date)} {sub(done.date)} · {done.time} · {done.party} {lang === "en" ? "guests" : "άτομα"}</p>
        {done.manage && (
          <p className="bk-muted" style={{ fontSize: 14 }}>
            {t.manage}<br />
            <a className="st-btn" style={{ marginTop: 8, display: "inline-flex" }} href={done.manage}>{t.manageBtn}</a>
            {done.mailed && <><br /><span style={{ display: "inline-block", marginTop: 8 }}>{t.mailSent}</span></>}
          </p>
        )}
        <button className="st-btn" onClick={() => { setDone(null); setTime(""); }}>{t.another}</button>
      </div>
    );
  }

  const note = lang === "en" ? cfg.noteEn || cfg.note : cfg.note;
  const maxP = cfg.maxParty || 10;

  return (
    <form className="bk" onSubmit={submit} id="online">
      <h3 className="bk-title">{lang === "en" ? "Book a table online" : "Κλείσε τραπέζι online"}</h3>
      {note && <p className="bk-note">{note}</p>}

      <div className="bk-lbl">{t.day}</div>
      <div className="bk-days">
        {days.map((d) => (
          <button type="button" key={d.date} className={"bk-day" + (date === d.date ? " on" : "")} onClick={() => setDate(d.date)}>
            <b>{label(d.date)}</b><span>{sub(d.date)}</span>
          </button>
        ))}
      </div>
      {later.length > 0 && (
        <label className="bk-later">
          {lang === "en" ? "Later date:" : "Άλλη ημερομηνία:"}
          <select value={later.some((d) => d.date === date) ? date : ""} onChange={(e) => e.target.value && setDate(e.target.value)}>
            <option value="">—</option>
            {later.map((d) => <option key={d.date} value={d.date}>{label(d.date)} {sub(d.date)}</option>)}
          </select>
        </label>
      )}

      <div className="bk-lbl">{t.party}</div>
      <div className="bk-party">
        {Array.from({ length: maxP }, (_, i) => i + 1).map((n) => (
          <button type="button" key={n} className={"bk-chip" + (party === n ? " on" : "")} onClick={() => setParty(n)}>{n}</button>
        ))}
        <a className="bk-more" href={telHref}>{t.more} ☎</a>
      </div>

      <div className="bk-lbl">{t.time}</div>
      {slots === null ? <p className="bk-muted">{t.loading}</p> : slots.length === 0 ? <p className="bk-muted">{t.noSlots}</p> : (
        <div className="bk-times">
          {slots.map((s) => (
            <button type="button" key={s} className={"bk-chip" + (time === s ? " on" : "")} onClick={() => setTime(s)}>{s}</button>
          ))}
        </div>
      )}

      {time && (
        <div className="bk-fields">
          <div className="bk-lbl">{t.area}</div>
          <div className="bk-party">
            {["any", "mesa", "exo"].map((a) => (
              <button type="button" key={a} className={"bk-chip" + (f.area === a ? " on" : "")} onClick={() => setF({ ...f, area: a })}>{t[a]}</button>
            ))}
          </div>
          <label>{t.name}<input required autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label>{t.phone}<input required type="tel" autoComplete="tel" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <label>{t.email}<input type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <label>{t.notes}<textarea rows={2} placeholder={t.notesPh} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
          <input className="bk-hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} aria-hidden="true" />
          {err && <p className="bk-err">{err}</p>}
          <button className="st-btn st-btn-main st-btn-big" disabled={busy}>{busy ? t.sending : cfg.mode === "auto" ? t.send : t.sendReq}</button>
          <p className="bk-muted">{cfg.mode === "auto" ? "" : t.reqNote + " "}{t.privacy} <a href={lang === "en" ? "/aporrito?lang=en" : "/aporrito"} target="_blank" rel="noreferrer">{lang === "en" ? "Privacy" : "Προσωπικά δεδομένα"}</a></p>
        </div>
      )}
      {!time && err && <p className="bk-err">{err}</p>}
    </form>
  );
}
