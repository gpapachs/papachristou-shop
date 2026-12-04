import { useEffect, useState } from "react";
import InstallApp from "./InstallApp";
import { useRouter } from "next/router";
import LangToggle from "./LangToggle";
import VersionTag from "./VersionTag";
import { SHOP } from "../lib/site";
import SocialIcons from "./SocialIcons";

// Κοινό «κέλυφος» της ιστοσελίδας: πλαϊνό μενού (σε υπολογιστή μόνιμο αριστερά,
// σε κινητό ανοίγει από το ☰) και υποσέλιδο.

export const NAV = [
  { href: "/", el: "Αρχική", en: "Home" },
  { href: "/katalogos", el: "Κατάλογος", en: "Menu" },
  { href: "/istoria", el: "Η ιστορία μας", en: "Our story" },
  { href: "/fotografies", el: "Φωτογραφίες", en: "Photos" },
  { href: "/kritikes", el: "Κριτικές", en: "Reviews" },
  { href: "/kratisi", el: "Online κράτηση", en: "Book online", hot: true },
  { href: "/paraggelia", el: "Παραγγελία online", en: "Order online", hot: true, orders: true },
  { href: "/topothesia", el: "Πού θα μας βρείτε", en: "Find us" },
];

export default function SiteShell({ lang, site, children }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const tel = "tel:+30" + SHOP.phone;
  const telText = SHOP.phone.replace(/(\d{4})(\d{6})/, "$1 $2");

  useEffect(() => {
    const close = () => setOpen(false);
    router.events.on("routeChangeStart", close);
    return () => router.events.off("routeChangeStart", close);
  }, [router.events]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [open]);

  const path = router.pathname;

  return (
    <div className="sh">
      <div className="sh-bar">
        <button className="sh-burger" aria-label={lang === "en" ? "Open menu" : "Άνοιγμα μενού"} aria-expanded={open} onClick={() => setOpen(true)}>
          <span /><span /><span />
        </button>
        <a href="/" className="sh-bar-logo"><img src="/katalogos/logo-light.svg" alt={SHOP.name} /></a>
        <div className="sh-bar-r">
          <a href="/kratisi" className="sh-bar-book">{lang === "en" ? "Book" : "Κράτηση"}</a>
          <a href={tel} className="sh-bar-tel" aria-label={telText}>☎</a>
        </div>
      </div>

      {open && <div className="sh-scrim" onClick={() => setOpen(false)} />}

      <aside className={"sh-side" + (open ? " open" : "")} aria-label={lang === "en" ? "Menu" : "Μενού"}>
        <button className="sh-close" onClick={() => setOpen(false)} aria-label={lang === "en" ? "Close" : "Κλείσιμο"}>✕</button>
        <a href="/" className="sh-logo"><img src="/katalogos/logo-light.svg" alt={SHOP.name} /></a>
        <nav className="sh-nav">
          {NAV.filter((n) => !n.orders || (site && site.ordersOn) || path.startsWith("/paraggelia")).map((n) => (
            <a key={n.href} href={n.href} className={(path === n.href || (n.href === "/paraggelia" && path.startsWith("/paraggelia")) || (path === "/menu" && n.href === "/katalogos") ? "on" : "") + (n.hot ? " hot" : "")} aria-current={path === n.href ? "page" : undefined}>
              {lang === "en" ? n.en : n.el}
            </a>
          ))}
        </nav>
        <div className="sh-side-foot">
          <a href="/kratisi" className="sh-book">{lang === "en" ? "Book a table online" : "Κλείσε τραπέζι online"}</a>
          <a href={tel} className="sh-call">☎ {telText}</a>
          <InstallApp lang={lang} variant="button" />
          <div className="sh-addr">{lang === "en" ? SHOP.addressEn : SHOP.address}</div>
          <LangToggle lang={lang} />
        </div>
      </aside>

      <div className="sh-main">
        {site && site.announcementOn && (lang === "en" ? site.announcementEn || site.announcement : site.announcement) && (
          <div className="sh-notice" role="status">
            {site.announcementLink
              ? <a href={site.announcementLink}>{lang === "en" ? site.announcementEn || site.announcement : site.announcement}</a>
              : <span>{lang === "en" ? site.announcementEn || site.announcement : site.announcement}</span>}
          </div>
        )}
        {children}
        <SocialIcons site={site} size={46} className="sh-foot-soc" />
        <footer className="sh-foot">
          <span>{lang === "en" ? SHOP.nameEn : SHOP.name} · {lang === "en" ? SHOP.addressEn : SHOP.address} · <a href={tel}>{telText}</a></span>
          <span>
            {lang === "en" ? "Person responsible for market inspection" : "Υπεύθυνος αγορανομικού ελέγχου"}: {lang === "en" ? SHOP.inspectorEn : SHOP.inspector} · <a href={lang === "en" ? "/oroi?lang=en" : "/oroi"}>{lang === "en" ? "Terms" : "Όροι παραγγελιών"}</a> · <a href={lang === "en" ? "/aporrito?lang=en" : "/aporrito"}>{lang === "en" ? "Privacy & cookies" : "Προσωπικά δεδομένα & cookies"}</a> · <InstallApp lang={lang} banner={router.pathname === "/"} /> · <VersionTag />
          </span>
        </footer>
      </div>
    </div>
  );
}
