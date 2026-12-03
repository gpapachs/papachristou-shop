import SiteShell from "../components/SiteShell";
import { PageHead, PageTitle, Reviews } from "../components/SiteSections";
import { siteProps } from "../lib/siteProps";

export const getServerSideProps = siteProps;

export default function Page({ site, lang }) {
  const en = lang === "en";
  return (
    <SiteShell lang={lang} site={site}>
      <PageHead
        path="/kritikes"
        title={en ? "What our guests say — Papachristou Grill House, Trikala" : "Τι λένε οι πελάτες μας — Ψητοπωλείο Παπαχρήστου, Τρίκαλα"}
        desc={en ? "Guest reviews of Papachristou Grill House in Trikala, from Google." : "Κριτικές πελατών για το Ψητοπωλείο Παπαχρήστου στα Τρίκαλα, από το Google."}
      />
      <PageTitle kicker={en ? "GOOGLE REVIEWS" : "ΚΡΙΤΙΚΕΣ GOOGLE"} title={en ? "What our guests say" : "Τι λένε οι πελάτες μας"} img="/site/merida.jpg" />
      <Reviews site={site} lang={lang} />
    </SiteShell>
  );
}
