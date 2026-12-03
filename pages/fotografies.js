import SiteShell from "../components/SiteShell";
import { PageHead, PageTitle, Gallery } from "../components/SiteSections";
import { siteProps } from "../lib/siteProps";

export const getServerSideProps = siteProps;

export default function Page({ site, lang }) {
  const en = lang === "en";
  return (
    <SiteShell lang={lang} site={site}>
      <PageHead
        path="/fotografies"
        title={en ? "Photos — Papachristou Grill House, Trikala" : "Φωτογραφίες — Ψητοπωλείο Παπαχρήστου, Τρίκαλα"}
        desc={en ? "Photos from Papachristou Grill House in Trikala: spits, kontosouvli, grill and our place." : "Φωτογραφίες από το Ψητοπωλείο Παπαχρήστου στα Τρίκαλα: σούβλες, κοντοσούβλι, ψητά και ο χώρος μας."}
      />
      <PageTitle kicker={en ? "SPITS · CHARCOAL · OUR PLACE" : "ΣΟΥΒΛΕΣ · ΚΑΡΒΟΥΝΑ · Ο ΧΩΡΟΣ ΜΑΣ"} title={en ? "Photos" : "Φωτογραφίες"} img="/site/sxara.jpg" />
      <Gallery site={site} lang={lang} />
    </SiteShell>
  );
}
