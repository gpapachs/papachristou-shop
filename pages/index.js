import SiteShell from "../components/SiteShell";
import { PageHead, L, telHref, telText } from "../components/SiteSections";
import { siteProps } from "../lib/siteProps";
import { SHOP } from "../lib/site";

export const getServerSideProps = siteProps;

function jsonLd(site) {
  const spec = [];
  for (const h of site.hours) {
    const m = (h.time || "").match(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/);
    if (!m) continue;
    const days = /Δευτ.*Πέμ/i.test(h.days) ? ["Monday", "Tuesday", "Wednesday", "Thursday"]
      : /Παρασκ.*Κυρ/i.test(h.days) ? ["Friday", "Saturday", "Sunday"] : null;
    if (days) spec.push({ "@type": "OpeningHoursSpecification", dayOfWeek: days, opens: m[1], closes: m[2] === "00:00" ? "23:59" : m[2] });
  }
  return {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: SHOP.name,
    alternateName: SHOP.nameEn,
    url: SHOP.site,
    telephone: "+30" + SHOP.phone,
    image: SHOP.site + "/site/souvles-fotia.jpg",
    servesCuisine: ["Greek", "Grill"],
    priceRange: "€",
    foundingDate: "2012",
    acceptsReservations: true,
    menu: SHOP.site + "/katalogos",
    hasMap: SHOP.maps,
    address: { "@type": "PostalAddress", streetAddress: "Χατζηπέτρου & 25ης Μαρτίου", addressLocality: "Τρίκαλα", postalCode: "42100", addressCountry: "GR" },
    sameAs: [SHOP.instagram, SHOP.tiktok, SHOP.facebook],
    openingHoursSpecification: spec,
  };
}

export default function Home({ site, lang }) {
  const en = lang === "en";
  const intro = L(site, "intro", lang).split(/\n\s*\n/).filter(Boolean);
  return (
    <SiteShell lang={lang} site={site}>
      <PageHead
        path="/"
        title={en ? "Papachristou Grill House — Kontosouvli & grill in Trikala" : "Ψητοπωλείο Παπαχρήστου — Κοντοσούβλι & ψητά στα Τρίκαλα"}
        desc={en
          ? "Papachristou Grill House in central Trikala, Greece: kontosouvli, souvlaki and charcoal grill since 2012. Menu, table booking, opening hours."
          : "Ψητοπωλείο Παπαχρήστου στο κέντρο των Τρικάλων: κοντοσούβλι, σουβλάκια και ψητά στα κάρβουνα από το 2012. Κατάλογος, κρατήσεις, ωράριο."}
        ld={jsonLd(site)}
      />
      <section className="hm">
        <div className="hm-img" />
        <div className="hm-in">
          <div className="st-kicker">{en ? "GRILL HOUSE · TRIKALA · SINCE 2012" : "ΨΗΤΟΠΩΛΕΙΟ · ΤΡΙΚΑΛΑ · ΑΠΟ ΤΟ 2012"}</div>
          <h1>{L(site, "heroTitle", lang)}</h1>
          <div className="hm-text">
            {intro.map((p, i) => <p key={i}>{p}</p>)}
          </div>
          <div className="st-cta">
            <a href="/katalogos" className="st-btn">{en ? "See our menu" : "Δες τον κατάλογο"}</a>
            <a href="/kratisi" className="st-btn st-btn-main">{en ? "Book a table online" : "Κλείσε τραπέζι online"}</a>
            <a href={telHref} className="st-btn">☎ {telText}</a>
          </div>
          <div className="hm-social">
            <span>{en ? "Find us on" : "Βρες μας"}</span>
            <a href={SHOP.facebook} target="_blank" rel="noreferrer">Facebook</a>
            <a href={SHOP.instagram} target="_blank" rel="noreferrer">Instagram</a>
            <a href={SHOP.tiktok} target="_blank" rel="noreferrer">TikTok</a>
            <a href="/kritikes">{en ? "Write a review" : "Γράψε κριτική"}</a>
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
