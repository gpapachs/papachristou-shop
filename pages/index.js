import { useEffect, useMemo, useState } from "react";
import Head from "next/head";
import { getSiteContent } from "../lib/store";
import { mergeSite, SHOP } from "../lib/site";
import { resolveLang } from "../lib/i18n";
import LangToggle from "../components/LangToggle";
import VersionTag from "../components/VersionTag";

const T = {
  el: {
    title: "Ψητοπωλείο Παπαχρήστου — Κοντοσούβλι & ψητά στα Τρίκαλα",
    desc: "Ψητοπωλείο Παπαχρήστου στο κέντρο των Τρικάλων: κοντοσούβλι, σουβλάκια και ψητά στα κάρβουνα από το 2012. Κατάλογος, παραγγελία online, κρατήσεις.",
    kicker: "ΨΗΤΟΠΩΛΕΙΟ · ΤΡΙΚΑΛΑ · ΑΠΟ ΤΟ 2012",
    nav: { story: "Η ιστορία μας", photos: "Φωτογραφίες", reviews: "Κριτικές", book: "Κράτηση", menu: "Κατάλογος" },
    seeMenu: "Δες τον κατάλογο",
    order: "Παραγγελία online",
    call: "Κάλεσε",
    story: "Η ιστορία μας",
    photos: "Φωτογραφίες",
    more: "Περισσότερα στο Instagram",
    reviews: "Τι λένε οι πελάτες μας",
    reviewsOn: "κριτικές στο Google",
    allReviews: "Όλες οι κριτικές στο Google",
    book: "Κράτηση τραπεζιού",
    bookBtn: "Κάλεσε για κράτηση",
    hours: "Ωράριο",
    find: "Πού θα μας βρείτε",
    directions: "Οδηγίες στον χάρτη",
    inspector: "Υπεύθυνος αγορανομικού ελέγχου",
    close: "Κλείσιμο",
    prev: "Προηγούμενη",
    next: "Επόμενη",
  },
  en: {
    title: "Papachristou Grill House — Kontosouvli & grill in Trikala",
    desc: "Papachristou Grill House in central Trikala, Greece: kontosouvli, souvlaki and charcoal grill since 2012. Menu, online ordering, table booking.",
    kicker: "GRILL HOUSE · TRIKALA · SINCE 2012",
    nav: { story: "Our story", photos: "Photos", reviews: "Reviews", book: "Book", menu: "Menu" },
    seeMenu: "See the menu",
    order: "Order online",
    call: "Call",
    story: "Our story",
    photos: "Photos",
    more: "More on Instagram",
    reviews: "What our guests say",
    reviewsOn: "reviews on Google",
    allReviews: "All reviews on Google",
    book: "Book a table",
    bookBtn: "Call to book",
    hours: "Opening hours",
    find: "Find us",
    directions: "Directions",
    inspector: "Person responsible for market inspection",
    close: "Close",
    prev: "Previous",
    next: "Next",
  },
};

export async function getServerSideProps({ req, query }) {
  const lang = resolveLang(req, query);
  let saved = null;
  try {
    saved = await getSiteContent();
  } catch (e) {
    console.error(e);
  }
  return { props: { site: mergeSite(saved), lang } };
}

const L = (obj, key, lang) => (lang === "en" && obj[key + "En"]) || obj[key] || "";
const telHref = "tel:+30" + SHOP.phone;
const telText = SHOP.phone.replace(/(\d{4})(\d{6})/, "$1 $2");

function jsonLd(site) {
  const spec = [];
  for (const h of site.hours) {
    const m = (h.time || "").match(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/);
    if (!m) continue;
    const days = /Δευτ.*Πέμ/i.test(h.days)
      ? ["Monday", "Tuesday", "Wednesday", "Thursday"]
      : /Παρασκ.*Κυρ/i.test(h.days)
      ? ["Friday", "Saturday", "Sunday"]
      : null;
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
    foundingDate: "2012-10",
    acceptsReservations: true,
    menu: SHOP.site + "/katalogos",
    hasMap: SHOP.maps,
    address: { "@type": "PostalAddress", streetAddress: "Χατζηπέτρου & 25ης Μαρτίου", addressLocality: "Τρίκαλα", postalCode: "42100", addressCountry: "GR" },
    sameAs: [SHOP.instagram, SHOP.tiktok, SHOP.facebook],
    openingHoursSpecification: spec,
  };
}

function Stars({ n }) {
  const k = Math.max(0, Math.min(5, Math.round(n || 5)));
  return <span className="st-stars" aria-label={k + "/5"}>{"★".repeat(k)}<span>{"★".repeat(5 - k)}</span></span>;
}

export default function Home({ site, lang }) {
  const t = T[lang] || T.el;
  const [open, setOpen] = useState(-1);
  const gallery = site.gallery || [];
  const ld = useMemo(() => JSON.stringify(jsonLd(site)).replace(/</g, "\\u003c"), [site]);

  useEffect(() => {
    if (open < 0) return;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(-1);
      if (e.key === "ArrowRight") setOpen((i) => (i + 1) % gallery.length);
      if (e.key === "ArrowLeft") setOpen((i) => (i - 1 + gallery.length) % gallery.length);
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [open, gallery.length]);

  const paragraphs = L(site, "story", lang).split(/\n\s*\n/).filter(Boolean);
  const reviews = (site.reviews || []).filter((r) => r && r.text);

  return (
    <>
      <Head>
        <title>{t.title}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="description" content={t.desc} />
        <meta property="og:title" content={t.title} />
        <meta property="og:description" content={t.desc} />
        <meta property="og:image" content="/site/souvles-fotia.jpg" />
        <meta property="og:type" content="restaurant" />
        <link rel="canonical" href={SHOP.site + "/"} />
        <link rel="alternate" hrefLang="el" href={SHOP.site + "/?lang=el"} />
        <link rel="alternate" hrefLang="en" href={SHOP.site + "/?lang=en"} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />
      </Head>

      <header className="st-top">
        <div className="st-top-in">
          <a href="/" className="st-logo" aria-label={SHOP.name}><img src="/katalogos/logo-light.svg" alt="" /></a>
          <nav className="st-links" aria-label="Menu">
            <a href="#istoria">{t.nav.story}</a>
            <a href="#fotografies">{t.nav.photos}</a>
            {reviews.length > 0 && <a href="#kritikes">{t.nav.reviews}</a>}
            <a href="#kratisi">{t.nav.book}</a>
            <a href="/katalogos" className="st-strong">{t.nav.menu}</a>
          </nav>
          <LangToggle lang={lang} />
        </div>
      </header>

      <section className="st-hero">
        <div className="st-hero-img" />
        <div className="st-hero-in">
          <div className="st-kicker">{t.kicker}</div>
          <h1>{L(site, "heroTitle", lang)}</h1>
          <p>{L(site, "heroSub", lang)}</p>
          <div className="st-cta">
            <a href="/katalogos" className="st-btn st-btn-main">{t.seeMenu}</a>
            <a href="/paraggelia" className="st-btn">{t.order}</a>
            <a href={telHref} className="st-btn">☎ {telText}</a>
          </div>
        </div>
      </section>

      <main>
        <section id="istoria" className="st-sec st-story">
          <div className="st-story-text">
            <h2>{t.story}</h2>
            {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
          </div>
          <div className="st-story-pics">
            <img src="/site/souvles.jpg" alt={lang === "en" ? "Spits turning over the coals" : "Σούβλες πάνω από τα κάρβουνα"} loading="lazy" />
            <img src="/site/xoros.jpg" alt={lang === "en" ? "Inside the restaurant" : "Ο χώρος μας"} loading="lazy" />
          </div>
        </section>

        {gallery.length > 0 && (
          <section id="fotografies" className="st-sec">
            <h2>{t.photos}</h2>
            <div className="st-grid">
              {gallery.map((g, i) => (
                <button key={i} className="st-tile" onClick={() => setOpen(i)} aria-label={L(g, "alt", lang)}>
                  <img src={g.src} alt={L(g, "alt", lang)} loading="lazy" />
                </button>
              ))}
            </div>
            <a className="st-more" href={SHOP.instagram} target="_blank" rel="noreferrer">{t.more} →</a>
          </section>
        )}

        {reviews.length > 0 && (
          <section id="kritikes" className="st-sec">
            <div className="st-rev-head">
              <h2>{t.reviews}</h2>
              {site.rating && (
                <a className="st-rating" href={SHOP.maps} target="_blank" rel="noreferrer">
                  <b>{site.rating}</b> <Stars n={parseFloat(String(site.rating).replace(",", "."))} />
                  {site.ratingCount && <span> · {site.ratingCount} {t.reviewsOn}</span>}
                </a>
              )}
            </div>
            <div className="st-reviews">
              {reviews.map((r, i) => (
                <figure key={i} className="st-review">
                  <Stars n={r.stars} />
                  <blockquote>{r.text}</blockquote>
                  <figcaption>— {r.name}{r.when ? <span> · {r.when}</span> : null}</figcaption>
                </figure>
              ))}
            </div>
            <a className="st-more" href={SHOP.maps} target="_blank" rel="noreferrer">{t.allReviews} →</a>
          </section>
        )}

        <section id="kratisi" className="st-sec st-book">
          <div>
            <h2>{t.book}</h2>
            <p>{L(site, "reservation", lang)}</p>
            <a href={telHref} className="st-btn st-btn-main st-btn-big">☎ {t.bookBtn} · {telText}</a>
          </div>
          <div className="st-hours">
            <h3>{t.hours}</h3>
            <table>
              <tbody>
                {site.hours.map((h, i) => (
                  <tr key={i}><td>{L(h, "days", lang)}</td><td>{h.time}</td></tr>
                ))}
              </tbody>
            </table>
            {L(site, "hoursNote", lang) && <p className="st-note">{L(site, "hoursNote", lang)}</p>}
          </div>
        </section>

        <section id="topothesia" className="st-sec st-find">
          <div>
            <h2>{t.find}</h2>
            <p className="st-addr">{lang === "en" ? SHOP.addressEn : SHOP.address}</p>
            <p><a href={telHref}>☎ {telText}</a></p>
            <a href={SHOP.maps} target="_blank" rel="noreferrer" className="st-btn">{t.directions} ↗</a>
          </div>
          <iframe
            className="st-map"
            title={t.find}
            src={SHOP.mapEmbed}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </section>
      </main>

      <footer className="st-foot">
        <div className="st-foot-in">
          <div>
            <img src="/katalogos/logo-light.svg" alt="" className="st-foot-logo" />
          </div>
          <div>
            <div className="st-foot-name">{lang === "en" ? SHOP.nameEn : SHOP.name}</div>
            <div>{lang === "en" ? SHOP.addressEn : SHOP.address}</div>
            <div><a href={telHref}>{telText}</a></div>
            <div className="st-social">
              <a href={SHOP.instagram} target="_blank" rel="noreferrer">Instagram</a>
              <a href={SHOP.facebook} target="_blank" rel="noreferrer">Facebook</a>
              <a href={SHOP.tiktok} target="_blank" rel="noreferrer">TikTok</a>
            </div>
          </div>
          <div className="st-foot-links">
            <a href="/katalogos">{t.nav.menu}</a>
            <a href="/paraggelia">{t.order}</a>
            <a href="#kratisi">{t.book}</a>
          </div>
        </div>
        <div className="st-legal">
          {t.inspector}: {lang === "en" ? SHOP.inspectorEn : SHOP.inspector} · <VersionTag />
        </div>
      </footer>

      {open >= 0 && gallery[open] && (
        <div className="st-lb" role="dialog" aria-modal="true" onClick={() => setOpen(-1)}>
          <button className="st-lb-x" onClick={() => setOpen(-1)} aria-label={t.close}>✕</button>
          <button className="st-lb-nav l" aria-label={t.prev} onClick={(e) => { e.stopPropagation(); setOpen((open - 1 + gallery.length) % gallery.length); }}>‹</button>
          <img src={gallery[open].src} alt={L(gallery[open], "alt", lang)} onClick={(e) => e.stopPropagation()} />
          <button className="st-lb-nav r" aria-label={t.next} onClick={(e) => { e.stopPropagation(); setOpen((open + 1) % gallery.length); }}>›</button>
        </div>
      )}
    </>
  );
}
