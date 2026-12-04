import { useEffect, useState } from "react";
import Head from "next/head";
import SiteShell from "../../components/SiteShell";
import { PageHead, PageTitle } from "../../components/SiteSections";
import { siteProps } from "../../lib/siteProps";

export const getServerSideProps = siteProps;

// Ο πελάτης αλλάζει ή ακυρώνει μόνος του την κράτησή του (σύνδεσμος από το email / την οθόνη επιβεβαίωσης)
const T = {
  el: {
    title: "Η κράτησή μου", kicker: "ΑΛΛΑΓΗ Ή ΑΚΥΡΩΣΗ", loading: "Φόρτωση…", bad: "Ο σύνδεσμος δεν είναι σωστός ή η κράτηση δεν βρέθηκε. Καλέστε μας στο 2431 600753.",
    when: "Πότε", guests: "Άτομα", name: "Όνομα", status: "Κατάσταση",
    st: { pending: "Αίτημα — περιμένει επιβεβαίωση", confirmed: "Επιβεβαιωμένη", cancelled: "Ακυρωμένη", seated: "Σε εξέλιξη", done: "Ολοκληρώθηκε", noshow: "Δεν προσήλθε" },
    change: "Αλλαγή ημέρας, ώρας ή ατόμων", cancel: "Ακύρωση κράτησης", cancelQ: "Σίγουρα θέλετε να ακυρώσετε την κράτηση;",
    tooLate: "Για αλλαγές ή ακύρωση τόσο κοντά στην ώρα της κράτησης καλέστε μας στο 2431 600753.",
    day: "Ημέρα", time: "Ώρα", save: "Αποθήκευση αλλαγής", back: "Πίσω", noSlots: "Δεν υπάρχουν ελεύθερες ώρες αυτή τη μέρα για τόσα άτομα.",
    cancelled: "Η κράτηση ακυρώθηκε. Σας στείλαμε επιβεβαίωση στο email (αν μας το είχατε δώσει).",
    changedP: "Η αλλαγή καταχωρήθηκε. Θα σας στείλουμε SMS μόλις την επιβεβαιώσουμε.", changedC: "Η κράτησή σας άλλαξε. Σας περιμένουμε!",
    newBooking: "Νέα κράτηση", today: "Σήμερα", tomorrow: "Αύριο", more: "Για περισσότερα άτομα καλέστε μας.",
  },
  en: {
    title: "My booking", kicker: "CHANGE OR CANCEL", loading: "Loading…", bad: "This link is not valid or the booking was not found. Please call us at 2431 600753.",
    when: "When", guests: "Guests", name: "Name", status: "Status",
    st: { pending: "Request — awaiting confirmation", confirmed: "Confirmed", cancelled: "Cancelled", seated: "In progress", done: "Completed", noshow: "No-show" },
    change: "Change day, time or guests", cancel: "Cancel booking", cancelQ: "Are you sure you want to cancel the booking?",
    tooLate: "For changes or cancellation this close to the booking time please call us at 2431 600753.",
    day: "Day", time: "Time", save: "Save change", back: "Back", noSlots: "No free times that day for this party size.",
    cancelled: "Your booking was cancelled. We sent a confirmation to your email (if you gave us one).",
    changedP: "Your change was received. We will text you once it is confirmed.", changedC: "Your booking was updated. See you soon!",
    newBooking: "New booking", today: "Today", tomorrow: "Tomorrow", more: "For more guests please call us.",
  },
};
const DOW = { el: ["Κυρ", "Δευ", "Τρί", "Τετ", "Πέμ", "Παρ", "Σάβ"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };
const fmt = (d) => d.split("-").reverse().join("/");

export default function Page({ site, lang }) {
  const t = T[lang] || T.el;
  const [q, setQ] = useState(null);
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [mode, setMode] = useState("view");
  const [date, setDate] = useState("");
  const [party, setParty] = useState(2);
  const [slots, setSlots] = useState(null);
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const qq = { id: p.get("id") || "", t: p.get("t") || "" };
    setQ(qq);
    fetch(`/api/booking/manage?id=${encodeURIComponent(qq.id)}&t=${encodeURIComponent(qq.t)}`)
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error); setD(j); setDate(j.reservation.date); setParty(j.reservation.party); })
      .catch(() => setErr(t.bad));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mode !== "change" || !date || !q) return;
    setSlots(null); setTime("");
    fetch(`/api/booking/manage?id=${encodeURIComponent(q.id)}&t=${encodeURIComponent(q.t)}&date=${date}&party=${party}`)
      .then((r) => r.json()).then((j) => setSlots(j.slots || [])).catch(() => setSlots([]));
  }, [mode, date, party, q]);

  async function post(body) {
    setBusy(true); setMsg("");
    try {
      const r = await fetch("/api/booking/manage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...q, ...body, lang }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Error");
      setD({ ...d, reservation: j.reservation, editable: body.action === "change" });
      setMode("view");
      setMsg(body.action === "cancel" ? t.cancelled : j.reservation.status === "pending" ? t.changedP : t.changedC);
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  }

  const r = d && d.reservation;
  const dayLabel = (x) => { const i = d.days.findIndex((y) => y.date === x); return i === 0 ? t.today : i === 1 ? t.tomorrow : DOW[lang][new Date(x + "T12:00:00Z").getUTCDay()]; };

  return (
    <SiteShell lang={lang} site={site}>
      <PageHead path="/kratisi/allagi" title={t.title} desc={t.title} />
      <Head><meta name="robots" content="noindex" /></Head>
      <PageTitle kicker={t.kicker} title={t.title} img="/site/xoros.jpg" />
      <section className="st-sec">
        <div className="bk" style={{ maxWidth: 560 }}>
          {err && <p>{err}</p>}
          {!err && !d && <p className="bk-muted">{t.loading}</p>}
          {r && (
            <>
              <div className="rm-sum">
                <div><span>{t.when}</span><b>{DOW[lang][new Date(r.date + "T12:00:00Z").getUTCDay()]} {fmt(r.date)} · {r.time}</b></div>
                <div><span>{t.guests}</span><b>{r.party}</b></div>
                <div><span>{t.name}</span><b>{r.name}</b></div>
                <div><span>{t.status}</span><b className={"rm-st " + r.status}>{t.st[r.status] || r.status}</b></div>
              </div>
              {msg && <p className="rm-msg">{msg}</p>}

              {mode === "view" && d.editable && (
                <div className="rm-actions">
                  <button className="st-btn" onClick={() => setMode("change")}>{t.change}</button>
                  <button className="st-btn rm-cancel" disabled={busy} onClick={() => { if (window.confirm(t.cancelQ)) post({ action: "cancel" }); }}>{t.cancel}</button>
                </div>
              )}
              {mode === "view" && !d.editable && ["pending", "confirmed"].includes(r.status) && <p className="bk-muted">{t.tooLate}</p>}
              {mode === "view" && r.status === "cancelled" && <p><a className="st-btn" href={lang === "en" ? "/kratisi?lang=en" : "/kratisi"}>{t.newBooking}</a></p>}

              {mode === "change" && (
                <div className="rm-change">
                  <label className="bk-lbl">{t.day}</label>
                  <div className="bk-days">
                    {d.days.filter((x) => x.open).slice(0, 21).map((x) => (
                      <button key={x.date} type="button" className={"bk-day" + (date === x.date ? " on" : "")} onClick={() => setDate(x.date)}>
                        <b>{dayLabel(x.date)}</b><span>{fmt(x.date).slice(0, 5)}</span>
                      </button>
                    ))}
                  </div>
                  <label className="bk-lbl">{t.guests}</label>
                  <div className="bk-party">
                    {Array.from({ length: d.maxParty }, (_, i) => i + 1).map((n) => (
                      <button key={n} type="button" className={"bk-chip" + (party === n ? " on" : "")} onClick={() => setParty(n)}>{n}</button>
                    ))}
                  </div>
                  <p className="bk-muted" style={{ fontSize: 13 }}>{t.more}</p>
                  <label className="bk-lbl">{t.time}</label>
                  {!slots && <p className="bk-muted">{t.loading}</p>}
                  {slots && slots.length === 0 && <p className="bk-muted">{t.noSlots}</p>}
                  {slots && slots.length > 0 && (
                    <div className="bk-times">
                      {slots.map((s) => <button key={s} type="button" className={"bk-chip" + (time === s ? " on" : "")} onClick={() => setTime(s)}>{s}</button>)}
                    </div>
                  )}
                  <div className="rm-actions">
                    <button className="st-btn" disabled={!time || busy} onClick={() => post({ action: "change", date, time, party })}>{t.save}</button>
                    <button className="st-btn rm-ghost" onClick={() => setMode("view")}>{t.back}</button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </SiteShell>
  );
}
