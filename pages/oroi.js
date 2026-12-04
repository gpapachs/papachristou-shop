import SiteShell from "../components/SiteShell";
import { PageHead } from "../components/SiteSections";
import { siteProps } from "../lib/siteProps";
import { SHOP, PRIVACY } from "../lib/site";
import VivaBadge from "../components/VivaBadge";

export const getServerSideProps = siteProps;

// Όροι online παραγγελιών (πληροφορίες προς τον καταναλωτή για εξ αποστάσεως πωλήσεις).
export default function Page({ site, lang }) {
  const en = lang === "en";
  const T = en ? EN : EL;
  return (
    <SiteShell lang={lang} site={site}>
      <PageHead path="/oroi" title={T.title + " — " + (en ? SHOP.nameEn : SHOP.name)} desc={T.intro} />
      <article className="pv">
        <h1>{T.title}</h1>
        <p className="pv-upd">{T.updated}: {PRIVACY.updated}</p>
        <p>{T.intro}</p>
        {T.sections.map(([h, ps]) => (
          <section key={h}>
            <h2>{h}</h2>
            {ps.map((p, i) => <p key={i}>{p}</p>)}
          </section>
        ))}
        <h2>{T.contactH}</h2>
        <p>
          {PRIVACY.controller}<br />
          {T.afm}: {PRIVACY.afm} · ΔΟΥ Τρικάλων<br />
          {en ? SHOP.addressEn : SHOP.address}<br />
          {T.tel}: <a href={"tel:" + SHOP.phone}>{SHOP.phone}</a>{PRIVACY.email ? <> · Email: <a href={"mailto:" + PRIVACY.email}>{PRIVACY.email}</a></> : null}
        </p>
        <p><VivaBadge lang={lang} /></p>
        <p><a href={en ? "/aporrito?lang=en" : "/aporrito"}>{T.privacy}</a></p>
      </article>
    </SiteShell>
  );
}

const EL = {
  title: "Όροι online παραγγελιών",
  updated: "Τελευταία ενημέρωση",
  intro: "Οι παρακάτω όροι ισχύουν για τις παραγγελίες που κάνετε μέσω της ιστοσελίδας psitopoleiopapachristou.gr για παραλαβή από το κατάστημα ή διανομή.",
  afm: "ΑΦΜ", tel: "Τηλ.", contactH: "Στοιχεία επιχείρησης & εξυπηρέτηση πελατών", privacy: "Προσωπικά δεδομένα & cookies",
  sections: [
    ["1. Η παραγγελία", [
      "Διαλέγετε προϊόντα, τρόπο παραλαβής (παραλαβή από το κατάστημα ή διανομή) και τρόπο πληρωμής και πατάτε «Ολοκλήρωση». Η παραγγελία ολοκληρώνεται όταν την αποδεχτεί το κατάστημα· θα δείτε την επιβεβαίωση και τον εκτιμώμενο χρόνο στη σελίδα κατάστασης της παραγγελίας.",
      "Το κατάστημα μπορεί να αρνηθεί ή να ακυρώσει μια παραγγελία (π.χ. εξάντληση προϊόντος, διεύθυνση εκτός περιοχής, μεγάλος φόρτος). Σε αυτή την περίπτωση δεν χρεώνεστε και, αν έχετε πληρώσει με κάρτα, γίνεται πλήρης επιστροφή του ποσού.",
    ]],
    ["2. Τιμές", [
      "Οι τιμές είναι σε ευρώ και περιλαμβάνουν ΦΠΑ. Τυχόν κόστος διανομής εμφανίζεται πριν την ολοκλήρωση της παραγγελίας. Για κάθε παραγγελία εκδίδεται νόμιμη απόδειξη λιανικής.",
      "Οι τιμές της online παραγγελίας μπορεί να διαφέρουν από τις τιμές του καταλόγου στο κατάστημα.",
    ]],
    ["3. Διανομή & παραλαβή", [
      "Διανομή γίνεται μόνο εντός της πόλης των Τρικάλων, στις περιοχές που εμφανίζονται στη φόρμα παραγγελίας, με το ελάχιστο ποσό και το κόστος που αναγράφονται εκεί.",
      "Οι χρόνοι ετοιμασίας και διανομής είναι ενδεικτικοί και μπορεί να αλλάξουν ανάλογα με τον φόρτο ή τον καιρό. Παραγγελίες γίνονται μόνο τις ώρες λειτουργίας του καταστήματος.",
      "Βεβαιωθείτε ότι η διεύθυνση και το κινητό σας είναι σωστά. Αν ο διανομέας δεν μπορεί να σας εντοπίσει ή να επικοινωνήσει μαζί σας, η παραγγελία μπορεί να επιστραφεί στο κατάστημα.",
    ]],
    ["4. Πληρωμή", [
      "Μπορείτε να πληρώσετε με μετρητά (στην παραλαβή ή στον διανομέα) ή με κάρτα online. Η πληρωμή με κάρτα γίνεται στο ασφαλές περιβάλλον της Viva (Vivabank S.A.)· τα στοιχεία της κάρτας σας δεν τα βλέπουμε και δεν τα αποθηκεύουμε.",
      "Η παραγγελία με κάρτα στέλνεται στο κατάστημα μόνο αφού ολοκληρωθεί η πληρωμή.",
    ]],
    ["5. Ακύρωση & επιστροφές", [
      "Μπορείτε να ακυρώσετε την παραγγελία σας τηλεφωνικά πριν αρχίσει η ετοιμασία της. Αν έχετε πληρώσει με κάρτα, το ποσό επιστρέφεται στην ίδια κάρτα.",
      "Επειδή πρόκειται για φαγητό που ετοιμάζεται για εσάς και αλλοιώνεται γρήγορα, δεν ισχύει το δικαίωμα υπαναχώρησης των 14 ημερών (άρθρο 16 της Οδηγίας 2011/83/ΕΕ).",
      "Αν κάτι λείπει ή δεν είναι σωστό στην παραγγελία, καλέστε μας αμέσως — θα το διορθώσουμε με αντικατάσταση ή επιστροφή χρημάτων.",
    ]],
    ["6. Αλλεργίες", [
      "Αν έχετε αλλεργία ή δυσανεξία, γράψτε το στα σχόλια της παραγγελίας και καλέστε μας πριν παραγγείλετε για πληροφορίες σχετικά με τα αλλεργιογόνα κάθε προϊόντος. Λόγω κοινής κουζίνας δεν μπορούμε να εγγυηθούμε την πλήρη απουσία ιχνών.",
    ]],
    ["7. Αλκοολούχα ποτά", [
      "Αλκοολούχα ποτά δεν πωλούνται σε άτομα κάτω των 18 ετών. Κατά την παράδοση μπορεί να ζητηθεί ταυτότητα· αν δεν επιβεβαιωθεί η ηλικία, τα αλκοολούχα δεν παραδίδονται και το αντίτιμό τους επιστρέφεται.",
    ]],
    ["8. Παράπονα & δίκαιο", [
      "Για οποιοδήποτε πρόβλημα επικοινωνήστε πρώτα μαζί μας. Μπορείτε επίσης να απευθυνθείτε στον Συνήγορο του Καταναλωτή (www.synigoroskatanaloti.gr). Ισχύει το ελληνικό δίκαιο.",
    ]],
  ],
};

const EN = {
  title: "Online ordering terms",
  updated: "Last updated",
  intro: "These terms apply to orders placed through psitopoleiopapachristou.gr for pickup from the shop or delivery.",
  afm: "VAT no.", tel: "Tel.", contactH: "Business details & customer service", privacy: "Privacy & cookies",
  sections: [
    ["1. Your order", [
      "Choose your items, pickup or delivery and a payment method, then confirm. The order is complete once the shop accepts it; you'll see the confirmation and estimated time on the order status page.",
      "The shop may decline or cancel an order (e.g. item sold out, address outside the delivery area, very busy). You will not be charged and any card payment is refunded in full.",
    ]],
    ["2. Prices", [
      "Prices are in euros and include VAT. Any delivery fee is shown before you confirm. A legal retail receipt is issued for every order.",
      "Online prices may differ from the in-shop menu prices.",
    ]],
    ["3. Delivery & pickup", [
      "We deliver only within the city of Trikala, to the areas listed in the order form, with the minimum order and fee shown there.",
      "Preparation and delivery times are estimates and may vary with demand or weather. Orders are accepted only during opening hours.",
      "Please make sure your address and mobile are correct. If the driver cannot find or reach you, the order may be returned to the shop.",
    ]],
    ["4. Payment", [
      "Pay in cash (on pickup or to the driver) or by card online. Card payments are processed securely by Viva (Vivabank S.A.); we never see or store your card details.",
      "Card orders are sent to the shop only after the payment is completed.",
    ]],
    ["5. Cancellations & refunds", [
      "You can cancel by phone before preparation starts. Card payments are refunded to the same card.",
      "As the food is prepared for you and perishes quickly, the 14-day right of withdrawal does not apply (Article 16, Directive 2011/83/EU).",
      "If something is missing or wrong, call us straight away — we will replace it or refund you.",
    ]],
    ["6. Allergies", [
      "If you have an allergy or intolerance, write it in the order notes and call us before ordering for allergen information. Because of a shared kitchen we cannot guarantee the complete absence of traces.",
    ]],
    ["7. Alcohol", [
      "Alcoholic drinks are not sold to persons under 18. ID may be requested on delivery; if age cannot be confirmed the alcoholic items are not delivered and refunded.",
    ]],
    ["8. Complaints & law", [
      "Please contact us first about any problem. You may also contact the Greek Consumer Ombudsman (www.synigoroskatanaloti.gr). Greek law applies.",
    ]],
  ],
};
