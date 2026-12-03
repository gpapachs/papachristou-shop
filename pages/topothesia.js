import SiteShell from "../components/SiteShell";
import { PageHead, PageTitle, Find } from "../components/SiteSections";
import { siteProps } from "../lib/siteProps";

export const getServerSideProps = siteProps;

export default function Page({ site, lang }) {
  const en = lang === "en";
  return (
    <SiteShell lang={lang} site={site}>
      <PageHead
        path="/topothesia"
        title={en ? "Find us — Papachristou Grill House, Trikala" : "Πού θα μας βρείτε — Ψητοπωλείο Παπαχρήστου, Τρίκαλα"}
        desc={en ? "Papachristou Grill House is on the corner of Chatzipetrou and 25is Martiou, in the centre of Trikala." : "Το Ψητοπωλείο Παπαχρήστου βρίσκεται στη γωνία Χατζηπέτρου και 25ης Μαρτίου, στο κέντρο των Τρικάλων."}
      />
      <PageTitle kicker={en ? "CHATZIPETROU & 25IS MARTIOU" : "ΧΑΤΖΗΠΕΤΡΟΥ & 25ΗΣ ΜΑΡΤΙΟΥ"} title={en ? "Find us" : "Πού θα μας βρείτε"} img="/site/eisodos.jpg" />
      <Find site={site} lang={lang} />
    </SiteShell>
  );
}
