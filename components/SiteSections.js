import { useEffect, useState } from "react";
import Head from "next/head";
import { SHOP } from "../lib/site";
import BookingForm from "./BookingForm";

export const L = (obj, key, lang) => (lang === "en" && obj[key + "En"]) || obj[key] || "";
export const telHref = "tel:+30" + SHOP.phone;
export const telText = SHOP.phone.replace(/(\d{4})(\d{6})/, "$1 $2");

export function PageHead({ title, desc, path = "/", image = "/site/souvles-fotia.jpg", ld }) {
  return (
    <Head>
      <title>{title}</title>
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="description" content={desc} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={desc} />
      <meta property="og:image" content={image} />
      <link rel="canonical" href={SHOP.site + path} />
      <link rel="alternate" hrefLang="el" href={SHOP.site + path + "?lang=el"} />
      <link rel="alternate" hrefLang="en" href={SHOP.site + path + "?lang=en"} />
      {ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />}
    </Head>
  );
}

export function PageTitle({ kicker, title, img }) {
  return (
    <header className="pg-head" style={img ? { "--pg-img": `url('${img}')` } : undefined}>
      <div className="pg-head-in">
        {kicker && <div className="st-kicker">{kicker}</div>}
        <h1>{title}</h1>
      </div>
    </header>
  );
}

export function Stars({ n }) {
  const k = Math.max(0, Math.min(5, Math.round(n || 5)));
  return <span className="st-stars" aria-label={k + "/5"}>{"★".repeat(k)}<span>{"★".repeat(5 - k)}</span></span>;
}

export function Story({ site, lang }) {
  const paragraphs = L(site, "story", lang).split(/\n\s*\n/).filter(Boolean);
  return (
    <section className="st-sec st-story">
      <div className="st-story-text">{paragraphs.map((p, i) => <p key={i}>{p}</p>)}</div>
      <div className="st-story-pics">
        <img src="/site/souvles.jpg" alt={lang === "en" ? "Spits turning over the coals" : "Σούβλες πάνω από τα κάρβουνα"} />
        <img src="/site/xoros.jpg" alt={lang === "en" ? "Inside the restaurant" : "Ο χώρος μας"} />
      </div>
    </section>
  );
}

export function Gallery({ site, lang }) {
  const gallery = site.gallery || [];
  const [open, setOpen] = useState(-1);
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

  return (
    <section className="st-sec">
      <div className="st-grid">
        {gallery.map((g, i) => (
          <button key={i} className="st-tile" onClick={() => setOpen(i)} aria-label={L(g, "alt", lang)}>
            <img src={g.src} alt={L(g, "alt", lang)} loading={i < 8 ? "eager" : "lazy"} />
          </button>
        ))}
      </div>
      <a className="st-more" href={SHOP.instagram} target="_blank" rel="noreferrer">{lang === "en" ? "More on Instagram" : "Περισσότερα στο Instagram"} →</a>
      {open >= 0 && gallery[open] && (
        <div className="st-lb" role="dialog" aria-modal="true" onClick={() => setOpen(-1)}>
          <button className="st-lb-x" onClick={() => setOpen(-1)} aria-label="✕">✕</button>
          <button className="st-lb-nav l" aria-label="‹" onClick={(e) => { e.stopPropagation(); setOpen((open - 1 + gallery.length) % gallery.length); }}>‹</button>
          <img src={gallery[open].src} alt={L(gallery[open], "alt", lang)} onClick={(e) => e.stopPropagation()} />
          <button className="st-lb-nav r" aria-label="›" onClick={(e) => { e.stopPropagation(); setOpen((open + 1) % gallery.length); }}>›</button>
        </div>
      )}
    </section>
  );
}

export function Reviews({ site, lang }) {
  const en = lang === "en";
  const reviews = (site.reviews || []).filter((r) => r && r.text);
  return (
    <section className="st-sec">
      <div className="rv-top">
        {site.rating && <span className="rv-score">{site.rating}</span>}
        {site.rating && <Stars n={parseFloat(String(site.rating).replace(",", "."))} />}
        {site.ratingCount && <a className="rv-count" href={SHOP.maps} target="_blank" rel="noreferrer">{site.ratingCount} {en ? "reviews on Google" : "κριτικές στο Google"}</a>}
        {site.taRating && <span className="rv-sep">·</span>}
        {site.taRating && <span className="rv-score rv-score-sm">{site.taRating}</span>}
        {site.taRating && <Stars n={parseFloat(String(site.taRating).replace(",", "."))} />}
        {site.taCount && <a className="rv-count" href={SHOP.tripadvisor} target="_blank" rel="noreferrer">{site.taCount} {en ? "reviews on Tripadvisor" : "κριτικές στο Tripadvisor"}</a>}
      </div>

      <div className="rv-list">
        {reviews.map((r, i) => (
          <article key={i} className="rv">
            <div className="rv-av" aria-hidden="true">{(r.name || "?").trim().charAt(0).toUpperCase()}</div>
            <div className="rv-head">
              <span className="rv-name">{r.name}</span>
              <Stars n={r.stars} />
              <span className="rv-meta">{r.date ? r.date + " · " : ""}{r.source || "Google"}</span>
            </div>
            <p className="rv-text">{r.text}</p>
          </article>
        ))}
      </div>

      <div className="rv-more">
        <a className="st-btn st-btn-main" href={SHOP.googleReview} target="_blank" rel="noreferrer">{en ? "Write a review on Google" : "Γράψε κριτική στο Google"}</a>
        <a className="st-btn" href={SHOP.tripadvisorReview} target="_blank" rel="noreferrer">{en ? "Write a review on Tripadvisor" : "Γράψε κριτική στο Tripadvisor"}</a>
        <a className="st-btn" href={SHOP.tripadvisor} target="_blank" rel="noreferrer">{en ? "Our Tripadvisor page" : "Η σελίδα μας στο Tripadvisor"}</a>
      </div>

    </section>
  );
}

export function Hours({ site, lang }) {
  return (
    <div className="st-hours">
      <h3>{lang === "en" ? "Opening hours" : "Ωράριο"}</h3>
      <table>
        <tbody>
          {site.hours.map((h, i) => <tr key={i}><td>{L(h, "days", lang)}</td><td>{h.time}</td></tr>)}
        </tbody>
      </table>
      {L(site, "hoursNote", lang) && <p className="st-note">{L(site, "hoursNote", lang)}</p>}
    </div>
  );
}

export function Booking({ site, lang }) {
  return (
    <section className="st-sec st-book">
      <div>
        <BookingForm lang={lang} telHref={telHref} />
        <p>{L(site, "reservation", lang)}</p>
        <a href={telHref} className="st-btn st-btn-big">☎ {lang === "en" ? "Call to book" : "Κάλεσε για κράτηση"} · {telText}</a>
      </div>
      <Hours site={site} lang={lang} />
    </section>
  );
}

export function Find({ site, lang }) {
  return (
    <section className="st-sec st-find">
      <div>
        <p className="st-addr">{lang === "en" ? SHOP.addressEn : SHOP.address}</p>
        <p><a href={telHref}>☎ {telText}</a></p>
        <a href={SHOP.maps} target="_blank" rel="noreferrer" className="st-btn">{lang === "en" ? "Directions" : "Οδηγίες στον χάρτη"} ↗</a>
        <div style={{ marginTop: 24 }}><Hours site={site} lang={lang} /></div>
      </div>
      <MapConsent lang={lang} />
    </section>
  );
}

// Ο χάρτης της Google βάζει cookies και στέλνει την IP στη Google → φορτώνει μόνο αν το ζητήσει ο επισκέπτης
function MapConsent({ lang }) {
  const [on, setOn] = useState(false);
  const en = lang === "en";
  if (on) return <iframe className="st-map" title="Map" src={SHOP.mapEmbed} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />;
  return (
    <div className="st-map st-map-off">
      <p>{en ? "The map is provided by Google. Loading it sends your IP address to Google and Google may set cookies." : "Ο χάρτης παρέχεται από τη Google. Αν τον φορτώσεις, η Google λαμβάνει τη διεύθυνση IP σου και μπορεί να αποθηκεύσει cookies."}</p>
      <button className="st-btn" onClick={() => setOn(true)}>{en ? "Show the map" : "Εμφάνιση χάρτη"}</button>
      <a href={en ? "/aporrito?lang=en" : "/aporrito"} style={{ fontSize: 13, opacity: 0.8 }}>{en ? "Privacy policy" : "Πολιτική απορρήτου"}</a>
    </div>
  );
}

export function ReviewUs({ lang, site }) {
  const en = lang === "en";
  return (
    <div className="st-cards">
      <div className="st-card">
        <h3>{en ? "Write your review" : "Γράψε την κριτική σου"}</h3>
        <p>{en ? "Did you enjoy your meal? A few words help us a lot." : "Σου άρεσε το φαγητό; Δυο λόγια από σένα μας βοηθάνε πολύ."}</p>
        <div className="st-cta">
          <a className="st-btn st-btn-main" href={SHOP.googleReview} target="_blank" rel="noreferrer">★ Google</a>
          <a className="st-btn" href={SHOP.tripadvisorReview} target="_blank" rel="noreferrer">★ Tripadvisor</a>
        </div>
      </div>
      <FindUsCard lang={lang} site={site} />
    </div>
  );
}

export function FindUsCard({ lang, site }) {
  const en = lang === "en";
  return (
    <div className="st-card">
      <h3>{en ? "Find us on" : "Βρες μας στα social"}</h3>
      <p>{en ? "Photos, videos and news from the spits." : "Φωτογραφίες, βίντεο και τα νέα μας από τις σούβλες."}</p>
    </div>
  );
}
