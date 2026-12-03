import SiteShell from "../components/SiteShell";
import { PageHead, PageTitle, Booking } from "../components/SiteSections";
import { siteProps } from "../lib/siteProps";

export const getServerSideProps = siteProps;

export default function Page({ site, lang }) {
  const en = lang === "en";
  return (
    <SiteShell lang={lang} site={site}>
      <PageHead
        path="/kratisi"
        title={en ? "Book a table online — Papachristou Grill House, Trikala" : "Online κράτηση τραπεζιού — Ψητοπωλείο Παπαχρήστου, Τρίκαλα"}
        desc={en ? "Book a table at Papachristou Grill House, Trikala. Opening hours and booking phone +30 2431 600753." : "Κλείστε τραπέζι στο Ψητοπωλείο Παπαχρήστου, Τρίκαλα. Ωράριο λειτουργίας και τηλέφωνο κρατήσεων 2431 600753."}
      />
      <PageTitle kicker={en ? "BOOK A TABLE" : "ΚΡΑΤΗΣΗ ΤΡΑΠΕΖΙΟΥ"} title={en ? "Book a table online" : "Online κράτηση"} img="/site/xoros.jpg" />
      <Booking site={site} lang={lang} />
    </SiteShell>
  );
}
