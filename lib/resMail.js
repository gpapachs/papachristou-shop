import { sendMail, mailLayout, STAFF_EMAILS } from "./mail";
import { resManageUrl } from "./resLink";
import { pushStaff } from "./webpush";
import { writeSnap } from "./resState";

// Email για τις online κρατήσεις: στον πελάτη (αν έδωσε email) και στο κατάστημα.
const DOW = ["Κυριακή", "Δευτέρα", "Τρίτη", "Τετάρτη", "Πέμπτη", "Παρασκευή", "Σάββατο"];
const DOW_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const AREA = { any: "Οπουδήποτε", mesa: "Μέσα", exo: "Έξω" };
const AREA_EN = { any: "Anywhere", mesa: "Inside", exo: "Outside" };
const APP = "https://kratiseis.psitopoleiopapachristou.gr/";

function when(r, en) {
  const d = new Date(r.res_date + "T12:00:00Z");
  const [y, m, dd] = r.res_date.split("-");
  return `${(en ? DOW_EN : DOW)[d.getUTCDay()]} ${dd}/${m}/${y} · ${String(r.res_time).slice(0, 5)}`;
}
function rowsFor(r, en) {
  return [
    [en ? "When" : "Πότε", when(r, en)],
    [en ? "Guests" : "Άτομα", String(r.party_size)],
    [en ? "Name" : "Όνομα", r.name],
    [en ? "Phone" : "Τηλέφωνο", r.phone || "—"],
    [en ? "Seating" : "Θέση", (en ? AREA_EN : AREA)[r.area_pref] || "—"],
    ...(r.notes ? [[en ? "Notes" : "Σημειώσεις", r.notes]] : []),
  ];
}

// kind: "new" | "change" | "cancel"
export async function notifyReservation(kind, r, { lang = "el", prev } = {}) {
  const en = lang === "en";
  const pending = r.status === "pending";
  const jobs = [writeSnap(r, lang)];

  // --- ειδοποίηση push στις συσκευές του διαχειριστικού ---
  jobs.push(pushStaff("res", {
    title: { new: pending ? "📅 Νέο αίτημα κράτησης" : "📅 Νέα κράτηση", change: "✏️ Αλλαγή κράτησης", cancel: "❌ Ακύρωση κράτησης" }[kind],
    body: `${when(r, false)} · ${r.party_size} άτ. · ${r.name}`,
    url: "/admin#home",
    tag: "res-" + r.id,
  }));

  // --- στο κατάστημα ---
  const staffTitle = { new: pending ? "Νέο αίτημα online κράτησης" : "Νέα online κράτηση", change: "Αλλαγή κράτησης από τον πελάτη", cancel: "Ακύρωση κράτησης από τον πελάτη" }[kind];
  const staffRows = rowsFor(r, false);
  if (kind === "change" && prev) staffRows.unshift(["Πριν", `${when(prev, false)} · ${prev.party_size} άτομα`]);
  jobs.push(sendMail({
    to: STAFF_EMAILS,
    subject: `${staffTitle}: ${when(r, false)} · ${r.party_size} άτ. · ${r.name}`,
    html: mailLayout({
      title: staffTitle,
      intro: kind === "cancel" ? "Ο πελάτης ακύρωσε μόνος του την κράτηση από τον σύνδεσμο που του στάλθηκε." : pending ? "Χρειάζεται έγκριση από την εφαρμογή Κρατήσεις (θα σταλεί SMS στον πελάτη)." : "Η κράτηση επιβεβαιώθηκε αυτόματα.",
      rows: staffRows,
      button: { href: APP, label: "Άνοιγμα εφαρμογής Κρατήσεων" },
    }),
    replyTo: r.email || undefined,
  }));

  // --- στον πελάτη ---
  if (r.email) {
    const link = resManageUrl(r.id, lang);
    const t = en
      ? { new: pending ? "We received your booking request" : "Your booking is confirmed", change: pending ? "We received your change" : "Your booking was updated", cancel: "Your booking was cancelled" }
      : { new: pending ? "Λάβαμε το αίτημα κράτησής σας" : "Η κράτησή σας επιβεβαιώθηκε", change: pending ? "Λάβαμε την αλλαγή της κράτησής σας" : "Η κράτησή σας άλλαξε", cancel: "Η κράτησή σας ακυρώθηκε" };
    const intro = kind === "cancel"
      ? (en ? "Your booking has been cancelled. We hope to see you another time!" : "Η κράτησή σας ακυρώθηκε. Ελπίζουμε να σας δούμε άλλη φορά!")
      : pending
        ? (en ? "The booking is valid once we confirm it — we will text you shortly." : "Η κράτηση ισχύει όταν την επιβεβαιώσουμε — θα σας στείλουμε SMS σύντομα.")
        : (en ? "See you soon!" : "Σας περιμένουμε!");
    jobs.push(sendMail({
      to: r.email,
      subject: `${t[kind]} — ${when(r, en)}`,
      html: mailLayout({
        title: t[kind], intro, rows: rowsFor(r, en),
        button: kind === "cancel" ? { href: "https://psitopoleiopapachristou.gr/kratisi" + (en ? "?lang=en" : ""), label: en ? "Book again" : "Νέα κράτηση" } : { href: link, label: en ? "Change or cancel" : "Αλλαγή ή ακύρωση" },
        footer: en ? "For anything else call us at 2431 600753." : "Για οτιδήποτε άλλο καλέστε μας στο 2431 600753.",
      }),
    }));
  }
  return Promise.all(jobs);
}

// Email στον πελάτη όταν το ΠΡΟΣΩΠΙΚΟ αλλάζει την κράτηση από την εφαρμογή Κρατήσεις.
// kind: "confirmed" | "rejected" | "cancelled" | "changed"
export async function notifyCustomerByStaff(kind, r, { lang = "el", prev } = {}) {
  if (!r.email) return { skipped: true };
  const en = lang === "en";
  const T = en
    ? { confirmed: "Your booking is confirmed", rejected: "We can't accept your booking", cancelled: "Your booking was cancelled", changed: "Your booking was updated" }
    : { confirmed: "Η κράτησή σας επιβεβαιώθηκε", rejected: "Δυστυχώς δεν μπορούμε να δεχτούμε την κράτηση", cancelled: "Η κράτησή σας ακυρώθηκε", changed: "Η κράτησή σας άλλαξε" };
  const I = en
    ? { confirmed: "See you soon! If your plans change, you can change or cancel below.", rejected: "Sorry, we have no availability for the requested time. Call us at 2431 600753 and we'll find you another time.", cancelled: "Your booking has been cancelled. For any questions call us at 2431 600753.", changed: "Your booking has been updated — here are the new details." }
    : { confirmed: "Σας περιμένουμε! Αν αλλάξει κάτι, μπορείτε να αλλάξετε ή να ακυρώσετε από το κουμπί παρακάτω.", rejected: "Λυπούμαστε, δεν υπάρχει διαθεσιμότητα για την ώρα που ζητήσατε. Καλέστε μας στο 2431 600753 να βρούμε άλλη ώρα.", cancelled: "Η κράτησή σας ακυρώθηκε. Για οποιαδήποτε απορία καλέστε μας στο 2431 600753.", changed: "Η κράτησή σας άλλαξε — δείτε τα νέα στοιχεία." };
  const rows = rowsFor(r, en);
  if (kind === "changed" && prev) rows.unshift([en ? "Before" : "Πριν", `${when({ res_date: prev.d, res_time: prev.t }, en)} · ${prev.p} ${en ? "guests" : "άτομα"}`]);
  const ended = kind === "rejected" || kind === "cancelled";
  return sendMail({
    to: r.email,
    subject: `${T[kind]} — ${when(r, en)}`,
    html: mailLayout({
      title: T[kind], intro: I[kind], rows,
      button: ended ? { href: "https://psitopoleiopapachristou.gr/kratisi" + (en ? "?lang=en" : ""), label: en ? "Book another time" : "Κράτηση για άλλη ώρα" } : { href: resManageUrl(r.id, lang), label: en ? "Change or cancel" : "Αλλαγή ή ακύρωση" },
      footer: en ? "Ψητοπωλείο Παπαχρήστου · 2431 600753" : "Για οτιδήποτε άλλο καλέστε μας στο 2431 600753.",
    }),
  });
}
