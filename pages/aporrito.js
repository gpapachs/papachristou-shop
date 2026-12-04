import SiteShell from "../components/SiteShell";
import { PageHead } from "../components/SiteSections";
import { siteProps } from "../lib/siteProps";
import { SHOP, PRIVACY } from "../lib/site";

export const getServerSideProps = siteProps;

// Πολιτική απορρήτου & cookies (ενημέρωση άρθρων 13–14 ΓΚΠΔ).
// Τα στοιχεία επικοινωνίας και ο υπεύθυνος βρίσκονται στο PRIVACY του lib/site.js.
export default function Page({ site, lang }) {
  const en = lang === "en";
  const T = en ? EN : EL;
  return (
    <SiteShell lang={lang} site={site}>
      <PageHead path="/aporrito" title={T.title + " — " + (en ? SHOP.nameEn : SHOP.name)} desc={T.intro} />
      <article className="pv">
        <h1>{T.title}</h1>
        <p className="pv-upd">{T.updated}: {PRIVACY.updated}</p>
        <p>{T.intro}</p>

        <h2>{T.h.controller}</h2>
        <p>
          {PRIVACY.controller}<br />
          {T.afm}: {PRIVACY.afm} · {en ? SHOP.addressEn : SHOP.address}<br />
          {T.tel}: <a href={"tel:" + SHOP.phone}>{SHOP.phone}</a>
          {PRIVACY.email ? <> · Email: <a href={"mailto:" + PRIVACY.email}>{PRIVACY.email}</a></> : null}
        </p>

        <h2>{T.h.what}</h2>
        <table className="pv-t">
          <thead><tr><th>{T.col.purpose}</th><th>{T.col.data}</th><th>{T.col.basis}</th><th>{T.col.keep}</th></tr></thead>
          <tbody>{T.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-l={[T.col.purpose, T.col.data, T.col.basis, T.col.keep][j]}>{c}</td>)}</tr>)}</tbody>
        </table>

        <h2>{T.h.recipients}</h2>
        <p>{T.recIntro}</p>
        <ul>{T.recipients.map((r, i) => <li key={i}>{r}</li>)}</ul>
        <p>{T.transfers}</p>

        <h2>{T.h.cookies}</h2>
        <p>{T.cookiesIntro}</p>
        <table className="pv-t">
          <thead><tr><th>{T.col.name}</th><th>{T.col.purpose}</th><th>{T.col.keep}</th></tr></thead>
          <tbody>{T.cookies.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-l={[T.col.name, T.col.purpose, T.col.keep][j]}>{c}</td>)}</tr>)}</tbody>
        </table>
        <p>{T.cookiesOut}</p>

        <h2>{T.h.rights}</h2>
        <p>{T.rights}</p>
        <p>{T.howTo}</p>
        <p>{T.complaint} <a href="https://www.dpa.gr" target="_blank" rel="noreferrer">www.dpa.gr</a>.</p>

        <h2>{T.h.security}</h2>
        <p>{T.security}</p>
      </article>
    </SiteShell>
  );
}

const EL = {
  title: "Προσωπικά δεδομένα & cookies",
  updated: "Τελευταία ενημέρωση",
  intro: "Εδώ εξηγούμε ποια στοιχεία σας χρησιμοποιούμε όταν παραγγέλνετε, κλείνετε τραπέζι ή επισκέπτεστε την ιστοσελίδα, γιατί, για πόσο και ποια δικαιώματα έχετε.",
  h: { controller: "Ποιος είναι υπεύθυνος", what: "Τι στοιχεία χρησιμοποιούμε και γιατί", recipients: "Σε ποιους τα δίνουμε", cookies: "Cookies και αποθήκευση στη συσκευή σας", rights: "Τα δικαιώματά σας", security: "Ασφάλεια" },
  afm: "ΑΦΜ", tel: "Τηλ.",
  col: { purpose: "Σκοπός", data: "Στοιχεία", basis: "Νομική βάση", keep: "Διάρκεια", name: "Όνομα" },
  rows: [
    ["Online παραγγελία (παραλαβή ή διανομή)", "Όνομα, κινητό, email (προαιρετικά), διεύθυνση και οδηγίες διανομής, σχόλια, προϊόντα, τρόπος πληρωμής", "Εκτέλεση της παραγγελίας (άρθρο 6 παρ. 1 β ΓΚΠΔ)", "Τα προσωπικά στοιχεία της παραγγελίας διαγράφονται αυτόματα 24 μήνες μετά. Τα ποσά και τα είδη μένουν ανώνυμα για λογιστικούς σκοπούς."],
    ["Φορολογική απόδειξη", "Είδη, ποσά, ΦΠΑ, τρόπος πληρωμής (χωρίς στοιχεία πελάτη, εκτός αν ζητήσετε αποστολή με email)", "Νομική υποχρέωση (άρθρο 6 παρ. 1 γ) — φορολογική νομοθεσία", "Όσο ορίζει η φορολογική νομοθεσία"],
    ["Λογαριασμός πελάτη (προαιρετικός)", "Όνομα, κινητό, email, κωδικός (κρυπτογραφημένος), αποθηκευμένες διευθύνσεις, ιστορικό παραγγελιών", "Συγκατάθεση / εκτέλεση σύμβασης (άρθρο 6 παρ. 1 α, β)", "Μέχρι να διαγράψετε τον λογαριασμό (από τη σελίδα «Ο λογαριασμός μου»)"],
    ["Κράτηση τραπεζιού", "Όνομα, τηλέφωνο, email (προαιρετικά), ημέρα, ώρα, άτομα, σχόλια", "Εκτέλεση της κράτησης (άρθρο 6 παρ. 1 β)", "Τα προσωπικά στοιχεία της κράτησης διαγράφονται αυτόματα 24 μήνες μετά"],
    ["Πληρωμή με κάρτα", "Τα στοιχεία της κάρτας τα δίνετε απευθείας στη Viva — εμείς δεν τα βλέπουμε ούτε τα αποθηκεύουμε", "Εκτέλεση σύμβασης", "Σύμφωνα με τους όρους της Viva"],
    ["Στατιστικά επισκέψεων", "Ποια σελίδα άνοιξε, πότε, τύπος συσκευής, από ποιο site ήρθατε — χωρίς cookies, χωρίς διεύθυνση IP, χωρίς αναγνωριστικά", "Έννομο συμφέρον (άρθρο 6 παρ. 1 στ) — βελτίωση της ιστοσελίδας", "Ανώνυμα στοιχεία"],
  ],
  recIntro: "Δεν πουλάμε και δεν δίνουμε τα στοιχεία σας για διαφήμιση. Τα μοιραζόμαστε μόνο με όσους χρειάζεται για να εξυπηρετηθεί η παραγγελία ή η κράτησή σας:",
  recipients: [
    "Vercel Inc. — φιλοξενία της ιστοσελίδας (εκτελείται σε servers στη Φρανκφούρτη).",
    "Supabase Inc. — βάση δεδομένων όπου αποθηκεύονται παραγγελίες, κρατήσεις και λογαριασμοί.",
    "Viva (Vivabank S.A.) — πληρωμές με κάρτα και, όπου χρησιμοποιείται, έκδοση αποδείξεων.",
    "Wrapp — πάροχος ηλεκτρονικής έκδοσης αποδείξεων (myDATA).",
    "DeliveryMan — μόνο για διανομές: όνομα, κινητό, διεύθυνση και οδηγίες, ώστε να φτάσει ο διανομέας.",
    "OpenStreetMap Foundation (Nominatim) — μόνο η διεύθυνση διανομής (χωρίς όνομα ή τηλέφωνο), για τον εντοπισμό της στον χάρτη.",
    "Πάροχος αποστολής SMS — μόνο το κινητό σας, για επιβεβαίωση της κράτησης.",
    "Google (Gmail) — αποστολή των email επιβεβαίωσης, αλλαγής και ακύρωσης κράτησης, αν μας δώσετε email.",
    "Η ΑΑΔΕ (myDATA) λαμβάνει τα στοιχεία της απόδειξης όπως ορίζει ο νόμος.",
  ],
  transfers: "Ορισμένοι από τους παραπάνω είναι εταιρείες με έδρα στις ΗΠΑ. Οι διαβιβάσεις γίνονται με τις εγγυήσεις που προβλέπει ο ΓΚΠΔ (απόφαση επάρκειας ΕΕ–ΗΠΑ ή Τυποποιημένες Συμβατικές Ρήτρες).",
  cookiesIntro: "Χρησιμοποιούμε μόνο ό,τι είναι απολύτως απαραίτητο για να λειτουργήσει η ιστοσελίδα — γι' αυτό δεν σας ζητάμε συγκατάθεση με αναδυόμενο παράθυρο. Δεν χρησιμοποιούμε cookies διαφήμισης ή παρακολούθησης.",
  cookies: [
    ["cust", "Σας κρατά συνδεδεμένους στον λογαριασμό σας (μόνο αν φτιάξετε λογαριασμό)", "180 ημέρες ή μέχρι την αποσύνδεση"],
    ["Καλάθι (τοπική αποθήκευση)", "Θυμάται τα προϊόντα του καλαθιού σας στη συσκευή σας", "Μέχρι να ολοκληρωθεί ή να αδειάσει το καλάθι"],
    ["admin_auth", "Σύνδεση του προσωπικού στο διαχειριστικό", "7 ημέρες"],
  ],
  cookiesOut: "Ο χάρτης της Google στη σελίδα «Πού θα μας βρείτε» φορτώνει μόνο αν πατήσετε «Εμφάνιση χάρτη» — μόνο τότε η Google λαμβάνει τη διεύθυνση IP σας και μπορεί να βάλει δικά της cookies. Οι γραμματοσειρές φιλοξενούνται στον δικό μας server. Οι σύνδεσμοι προς Facebook, Instagram, Google, Tripadvisor, e-food, Wolt και BOX ανοίγουν τις δικές τους σελίδες, με τους δικούς τους όρους.",
  rights: "Έχετε δικαίωμα πρόσβασης, διόρθωσης, διαγραφής, περιορισμού, φορητότητας και εναντίωσης, καθώς και να ανακαλέσετε όποτε θέλετε τη συγκατάθεσή σας. Τα στοιχεία που χρειάζονται για φορολογικούς λόγους (π.χ. η απόδειξη) δεν μπορούν να διαγραφούν πριν περάσει ο χρόνος που ορίζει ο νόμος.",
  howTo: "Αν έχετε λογαριασμό, μπορείτε να διορθώσετε ή να διαγράψετε τα στοιχεία σας μόνοι σας από τη σελίδα «Ο λογαριασμός μου». Για οτιδήποτε άλλο επικοινωνήστε μαζί μας στα παραπάνω στοιχεία — απαντάμε μέσα σε έναν μήνα.",
  complaint: "Αν θεωρείτε ότι παραβιάζονται τα δικαιώματά σας, μπορείτε να κάνετε καταγγελία στην Αρχή Προστασίας Δεδομένων Προσωπικού Χαρακτήρα,",
  security: "Η ιστοσελίδα λειτουργεί μόνο με κρυπτογραφημένη σύνδεση (HTTPS). Οι κωδικοί αποθηκεύονται κρυπτογραφημένοι (scrypt). Η πρόσβαση στη βάση δεδομένων γίνεται μόνο από τον server της ιστοσελίδας και το διαχειριστικό προστατεύεται με κωδικό.",
};

const EN = {
  title: "Privacy & cookies",
  updated: "Last updated",
  intro: "This page explains which of your details we use when you order, book a table or visit the website, why, for how long, and what your rights are.",
  h: { controller: "Who is responsible", what: "What we use and why", recipients: "Who we share it with", cookies: "Cookies and storage on your device", rights: "Your rights", security: "Security" },
  afm: "VAT no.", tel: "Tel.",
  col: { purpose: "Purpose", data: "Data", basis: "Legal basis", keep: "Retention", name: "Name" },
  rows: [
    ["Online order (pickup or delivery)", "Name, mobile, email (optional), address and delivery directions, notes, items, payment method", "Performance of the order (Art. 6(1)(b) GDPR)", "Personal details of the order are deleted automatically after 24 months; amounts and items are kept anonymously for accounting."],
    ["Tax receipt", "Items, amounts, VAT, payment method (no customer details unless you ask for it by email)", "Legal obligation (Art. 6(1)(c)) — tax law", "As required by tax law"],
    ["Customer account (optional)", "Name, mobile, email, password (hashed), saved addresses, order history", "Consent / contract (Art. 6(1)(a), (b))", "Until you delete the account (from “My account”)"],
    ["Table booking", "Name, phone, email (optional), date, time, party size, notes", "Performance of the booking (Art. 6(1)(b))", "Personal details are deleted automatically 24 months after the booking"],
    ["Card payment", "You enter card details directly with Viva — we never see or store them", "Contract", "Per Viva's terms"],
    ["Visit statistics", "Page viewed, time, device type, referring site — no cookies, no IP address, no identifiers", "Legitimate interest (Art. 6(1)(f)) — improving the website", "Anonymous data"],
  ],
  recIntro: "We do not sell your data or share it for advertising. We only share it with those needed to serve your order or booking:",
  recipients: [
    "Vercel Inc. — website hosting (runs on servers in Frankfurt).",
    "Supabase Inc. — database storing orders, bookings and accounts.",
    "Viva (Vivabank S.A.) — card payments and, where used, receipt issuing.",
    "Wrapp — e-invoicing provider for receipts (myDATA).",
    "DeliveryMan — deliveries only: name, mobile, address and directions so the driver can reach you.",
    "OpenStreetMap Foundation (Nominatim) — only the delivery address (no name or phone), to locate it on the map.",
    "SMS provider — only your mobile number, to confirm your booking.",
    "Google (Gmail) — sending booking confirmation, change and cancellation emails, if you give us an email.",
    "The Greek tax authority (AADE / myDATA) receives receipt data as required by law.",
  ],
  transfers: "Some of the above are US companies. Transfers rely on the safeguards provided by the GDPR (EU–US adequacy decision or Standard Contractual Clauses).",
  cookiesIntro: "We only use what is strictly necessary for the website to work — so we do not show a consent pop-up. We use no advertising or tracking cookies.",
  cookies: [
    ["cust", "Keeps you signed in to your account (only if you create one)", "180 days or until you sign out"],
    ["Cart (local storage)", "Remembers the items in your cart on your device", "Until the order is placed or the cart is emptied"],
    ["admin_auth", "Staff sign-in to the admin panel", "7 days"],
  ],
  cookiesOut: "The Google map on “Find us” only loads if you click “Show the map” — only then does Google receive your IP address and may set its own cookies. Fonts are served from our own server. Links to Facebook, Instagram, Google, Tripadvisor, e-food, Wolt and BOX open their own sites under their own terms.",
  rights: "You have the right to access, rectification, erasure, restriction, portability and objection, and you may withdraw consent at any time. Data required for tax purposes (e.g. the receipt) cannot be erased before the legal retention period ends.",
  howTo: "If you have an account you can correct or delete your details yourself on “My account”. For anything else contact us using the details above — we reply within one month.",
  complaint: "If you believe your rights are infringed you can lodge a complaint with the Hellenic Data Protection Authority,",
  security: "The website only works over an encrypted connection (HTTPS). Passwords are stored hashed (scrypt). The database is only accessible from the website's server and the admin panel is password-protected.",
};
