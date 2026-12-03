import { useEffect, useMemo, useState } from "react";
import Head from "next/head";
import { getMenu, getSiteContent } from "../lib/store";
import { mergeSite } from "../lib/site";
import { formatPrice } from "../lib/format";
import { resolveLang, UI, catName, prodName, prodNote } from "../lib/i18n";
import CategoryNav from "../components/CategoryNav";
import Lightbox from "../components/Lightbox";
import SiteShell from "../components/SiteShell";
import LangToggle from "../components/LangToggle";
import VersionTag from "../components/VersionTag";
import SocialIcons from "../components/SocialIcons";

const SITE = "https://psitopoleiopapachristou.gr";
const PHONE = "2431600753";
const IG = "https://www.instagram.com/psitopoleiopapachristou_/";
const TT = "https://www.tiktok.com/@psitopoleio.papachristou";
const MAPS = "https://www.google.com/maps/search/?api=1&query=%CE%A8%CE%B7%CF%84%CE%BF%CF%80%CF%89%CE%BB%CE%B5%CE%AF%CE%BF+%CE%A0%CE%B1%CF%80%CE%B1%CF%87%CF%81%CE%AE%CF%83%CF%84%CE%BF%CF%85+%CE%A4%CF%81%CE%AF%CE%BA%CE%B1%CE%BB%CE%B1";

const TXT = {
  el: {
    title: "Κατάλογος — Ψητοπωλείο Παπαχρήστου, Τρίκαλα",
    desc: "Ο κατάλογος του Ψητοπωλείου Παπαχρήστου στα Τρίκαλα: κοντοσούβλι, σουβλάκια, μερίδες, σαλάτες και ορεκτικά. Τιμές τραπεζιού.",
    kicker: "ΨΗΤΟΠΩΛΕΙΟ · ΤΡΙΚΑΛΑ",
    hero: "Ο κατάλογός μας",
    lede: "Κοντοσούβλι στα κάρβουνα, σουβλάκια και μερίδες της ώρας. Καλή όρεξη!",
    address: "Χατζηπέτρου & 25ης Μαρτίου, Τρίκαλα",
    call: "Τηλέφωνο",
    directions: "Οδηγίες",
    prices: "Οι τιμές είναι σε ευρώ και περιλαμβάνουν ΦΠΑ.",
    allergy: "Αν έχετε αλλεργία ή δυσανεξία σε κάποιο τρόφιμο, ενημερώστε μας πριν παραγγείλετε.",
    inspector: "Υπεύθυνος αγορανομικού ελέγχου",
    receipt: "Ο καταναλωτής δεν υποχρεούται να πληρώσει αν δεν λάβει το νόμιμο παραστατικό (απόδειξη – τιμολόγιο).",
  },
  en: {
    title: "Menu — Papachristou Grill House, Trikala",
    desc: "The menu of Papachristou Grill House in Trikala, Greece: kontosouvli, souvlaki, grilled plates, salads and starters. Dine-in prices.",
    kicker: "GRILL HOUSE · TRIKALA",
    hero: "Our menu",
    lede: "Kontosouvli over charcoal, souvlaki and grilled plates cooked to order. Enjoy your meal!",
    address: "Chatzipetrou & 25is Martiou, Trikala",
    call: "Phone",
    directions: "Directions",
    prices: "Prices are in euros and include VAT.",
    allergy: "If you have a food allergy or intolerance, please tell us before you order.",
    inspector: "Person responsible for market inspection",
    receipt: "You are not obliged to pay if you do not receive a legal receipt or invoice.",
  },
};

export async function catalogueProps({ req, query }, fallback = "el", path = "/katalogos") {
  const lang = resolveLang(req, query, fallback);
  const data = await getMenu();
  let saved = null;
  try { saved = await getSiteContent(); } catch (e) { console.error(e); }
  return { props: { data, lang, site: mergeSite(saved), path } };
}

export const getServerSideProps = (ctx) => catalogueProps(ctx, "el", "/katalogos");

function jsonLd(data, lang) {
  const cats = data.categories
    .map((c) => ({
      "@type": "MenuSection",
      name: catName(c, lang),
      hasMenuItem: data.products
        .filter((p) => p.categoryId === c.id && p.available)
        .map((p) => ({
          "@type": "MenuItem",
          name: prodName(p, lang),
          ...(prodNote(p, lang) ? { description: prodNote(p, lang) } : {}),
          offers: { "@type": "Offer", price: (p.priceTableCents / 100).toFixed(2), priceCurrency: "EUR" },
        })),
    }))
    .filter((s) => s.hasMenuItem.length);
  return {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: lang === "en" ? "Papachristou Grill House" : "Ψητοπωλείο Παπαχρήστου",
    url: SITE,
    telephone: "+30" + PHONE,
    servesCuisine: ["Greek", "Grill"],
    priceRange: "€",
    address: {
      "@type": "PostalAddress",
      streetAddress: "Χατζηπέτρου & 25ης Μαρτίου",
      addressLocality: "Τρίκαλα",
      addressCountry: "GR",
    },
    sameAs: [IG, TT],
    hasMenu: { "@type": "Menu", url: SITE + "/katalogos", inLanguage: lang, hasMenuSection: cats },
  };
}

export default function Katalogos({ data, lang, site, path = "/katalogos" }) {
  const t = UI[lang];
  const x = TXT[lang] || TXT.el;
  const [zoom, setZoom] = useState(null);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!preview) return;
    const onKey = (e) => e.key === "Escape" && setPreview(null);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [preview]);

  const visibleCats = useMemo(
    () => data.categories.filter((c) => data.products.some((p) => p.categoryId === c.id)),
    [data]
  );
  const navCats = useMemo(
    () => visibleCats.map((c) => ({ id: c.id, name: catName(c, lang) })),
    [visibleCats, lang]
  );
  const ld = useMemo(() => JSON.stringify(jsonLd(data, lang)).replace(/</g, "\\u003c"), [data, lang]);

  return (
    <SiteShell lang={lang} site={site}>
      <Head>
        <title>{x.title}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="description" content={x.desc} />
        <meta property="og:title" content={x.title} />
        <meta property="og:description" content={x.desc} />
        <meta property="og:image" content="/katalogos/hero.jpg" />
        <link rel="canonical" href={SITE + path + "?lang=" + lang} />
        <link rel="alternate" hrefLang="el" href={SITE + path + "?lang=el"} />
        <link rel="alternate" hrefLang="en" href={SITE + path + "?lang=en"} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />
      </Head>

      <header className="mn-hero">
        <div className="mn-hero-img" />
        <div className="mn-hero-in wrap">
          <div className="mn-langbar">
            <span>{lang === "en" ? "Language" : "Γλώσσα"}:</span>
            <LangToggle lang={lang} big />
          </div>
          <div className="mn-kicker">{x.kicker}</div>
          <h1>{x.hero}</h1>
          <p>{x.lede}</p>
          <div className="mn-actions">
            <a href={"tel:+30" + PHONE}>☎ {PHONE.replace(/(\d{4})(\d{6})/, "$1 $2")}</a>
            <a href={MAPS} target="_blank" rel="noreferrer">⌖ {x.directions}</a>
          </div>
        </div>
      </header>

      <div className="wrap" style={{ paddingBottom: 40 }}>
        <CategoryNav categories={navCats} />

        <div className="mn-cats">
          {visibleCats.map((cat) => {
            const products = data.products.filter((p) => p.categoryId === cat.id);
            return (
              <section className="mn-cat" id={"cat-" + cat.id} key={cat.id}>
                <h2>{catName(cat, lang)}</h2>
                {products.map((p) => {
                  const name = prodName(p, lang);
                  const note = prodNote(p, lang);
                  return (
                    <div
                      className={"mn-item" + (p.available ? "" : " off") + (p.image || note ? " tap" : "")}
                      key={p.id}
                      role={p.image || note ? "button" : undefined}
                      tabIndex={p.image || note ? 0 : undefined}
                      onClick={() => (p.image || note) && setPreview(p)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (p.image || note) && (e.preventDefault(), setPreview(p))}
                    >
                      <div className="mn-body">
                        <div className="mn-line">
                          <span className="mn-name">
                            {name}
                            {p.image && <span className="mn-cam" aria-label={lang === "en" ? "photo" : "φωτογραφία"}> ◉</span>}
                          </span>
                          <span className="mn-dots" aria-hidden="true" />
                          <span className="mn-price">{p.available ? formatPrice(p.priceTableCents, lang) : t.unavailable}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {(cat.photos || []).length > 0 && (
                  <div className={"mn-pics n" + cat.photos.length}>
                    {cat.photos.map((ph, i) => {
                      const alt = (lang === "en" ? ph.altEn || ph.alt : ph.alt) || catName(cat, lang);
                      return <img key={i} src={ph.src} alt={alt} loading="lazy" onClick={() => setZoom({ src: ph.src, name: alt })} />;
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        <footer className="mn-foot">
          <div className="mn-foot-grid">
            <div>
              <div className="mn-foot-name">{lang === "en" ? "Papachristou Grill House" : "Ψητοπωλείο Παπαχρήστου"}</div>
              <div>{x.address}</div>
              <div>{x.call}: <a href={"tel:+30" + PHONE}>{PHONE}</a></div>
              <SocialIcons site={site} size={40} className="mn-soc" />
            </div>
            <div className="mn-legal">
              <div>{x.prices}</div>
              <div>{x.allergy}</div>
              <div>{x.receipt}</div>
              <div><b>{x.inspector}:</b> {lang === "en" ? "Georgios Papachristos" : "Παπαχρήστος Γεώργιος"}</div>
            </div>
          </div>
          <div className="mn-ver"><VersionTag /></div>
        </footer>
      </div>

      <Lightbox image={zoom} onClose={() => setZoom(null)} closeLabel={t.close} />

      {preview && (
        <div className="mn-modal" role="dialog" aria-modal="true" aria-label={prodName(preview, lang)} onClick={() => setPreview(null)}>
          <div className="mn-sheet" onClick={(e) => e.stopPropagation()}>
            <button className="mn-x" onClick={() => setPreview(null)} aria-label={t.close}>✕</button>
            {preview.image && <img src={preview.image} alt={prodName(preview, lang)} />}
            <div className="mn-sheet-body">
              <div className="mn-line">
                <h3>{prodName(preview, lang)}</h3>
                <span className="mn-price">{preview.available ? formatPrice(preview.priceTableCents, lang) : t.unavailable}</span>
              </div>
              {prodNote(preview, lang) && <p>{prodNote(preview, lang)}</p>}
            </div>
          </div>
        </div>
      )}
    </SiteShell>
  );
}
