import SiteShell from "../components/SiteShell";
import { PageHead, PageTitle, Story } from "../components/SiteSections";
import { siteProps } from "../lib/siteProps";

export const getServerSideProps = siteProps;

export default function Page({ site, lang }) {
  const en = lang === "en";
  return (
    <SiteShell lang={lang} site={site}>
      <PageHead
        path="/istoria"
        title={en ? "Our story — Papachristou Grill House, Trikala" : "Η ιστορία μας — Ψητοπωλείο Παπαχρήστου, Τρίκαλα"}
        desc={en ? "The story of Papachristou Grill House: from our village, to 56 Asklipiou St in 2012 and the centre of Trikala since 2024." : "Η ιστορία του Ψητοπωλείου Παπαχρήστου: από το χωριό, στην Ασκληπιού 56 το 2012 και στο κέντρο των Τρικάλων από το 2024."}
      />
      <PageTitle kicker={en ? "SINCE 2012" : "ΑΠΟ ΤΟ 2012"} title={en ? "Our story" : "Η ιστορία μας"} img="/site/souvles-2.jpg" />
      <Story site={site} lang={lang} />
    </SiteShell>
  );
}
