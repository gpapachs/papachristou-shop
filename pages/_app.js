import { useEffect } from "react";
import { useRouter } from "next/router";
import Head from "next/head";
import { Roboto_Slab, Commissioner } from "next/font/google";
import "../styles/globals.css";

// Γραμματοσειρές από το ίδιο το site (κατεβαίνουν στο build) — όχι από τους servers της Google
const slab = Roboto_Slab({ subsets: ["latin", "greek"], weight: ["400", "600", "700"], display: "swap" });
const comm = Commissioner({ subsets: ["latin", "greek"], weight: ["400", "500", "600", "700"], display: "swap" });

function readCookie(name) {
  const m = document.cookie.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? decodeURIComponent(m[1]) : null;
}

// Προβολή σελίδας για τα στατιστικά (χωρίς cookies / προσωπικά στοιχεία)
function track(path, entry) {
  if (/^\/(admin|api|success)/.test(path)) return;
  try {
    const body = JSON.stringify({
      p: path,
      r: entry ? document.referrer : "",
      e: entry,
      l: document.documentElement.lang || "el",
    });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/track", new Blob([body], { type: "application/json" }));
    else fetch("/api/track", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true });
  } catch (e) {}
}

export default function App({ Component, pageProps }) {
  const router = useRouter();

  // Κρατάμε το lang του <html> σύμφωνο με τη γλώσσα της σελίδας (προσβασιμότητα / μηχανές αναζήτησης)
  useEffect(() => {
    if (pageProps && pageProps.lang) document.documentElement.lang = pageProps.lang;
  }, [pageProps && pageProps.lang]);

  // Δοκιμαστική εμφάνιση/γραμματοσειρά (από τη σελίδα /demo) — ισχύει μόνο σε αυτή τη συσκευή
  useEffect(() => {
    const look = readCookie("look");
    const font = readCookie("font");
    if (look) document.documentElement.dataset.look = look; else delete document.documentElement.dataset.look;
    if (font) document.documentElement.dataset.font = font; else delete document.documentElement.dataset.font;
  }, [router.asPath]);

  useEffect(() => {
    let sameOriginRef = false;
    try { sameOriginRef = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) {}
    track(router.asPath.split("#")[0].split("?")[0], !sameOriginRef);
    const onRoute = (url) => track(url.split("#")[0].split("?")[0], false);
    router.events.on("routeChangeComplete", onRoute);
    return () => router.events.off("routeChangeComplete", onRoute);
  }, []);

  // Εφαρμογή (PWA): service worker για ειδοποιήσεις και σελίδα «χωρίς σύνδεση»
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);

  const isAdmin = router.pathname.startsWith("/admin");
  const isPos = router.pathname === "/pos";
  const isTameio = router.pathname === "/tameio";
  const isOnline = router.pathname === "/online";
  return (
    <>
      <Head>
        <link rel="manifest" href={isOnline ? "/online.webmanifest" : isTameio ? "/tameio.webmanifest" : isPos ? "/pos.webmanifest" : isAdmin ? "/admin.webmanifest" : "/manifest.webmanifest"} key="manifest" />
        <meta name="theme-color" content={isPos || isTameio ? "#0f1512" : isAdmin ? "#7A4A47" : "#22372A"} key="theme" />
        <link rel="apple-touch-icon" href={isAdmin || isOnline ? "/icons/admin-apple-180.png" : "/icons/apple-180.png"} key="apple-icon" />
        <meta name="apple-mobile-web-app-capable" content="yes" key="apple-cap" />
        <meta name="mobile-web-app-capable" content="yes" key="cap" />
        <link rel="icon" type="image/png" href="/icons/favicon-64.png" key="favicon" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" key="apple-bar" />
        <meta name="apple-mobile-web-app-title" content={isOnline ? "Online παραγγ." : isPos ? "POS" : isAdmin ? "Παπαχρ. Admin" : "Παπαχρήστου"} key="apple-title" />
      </Head>
      <style jsx global>{`
        :root { --nf-slab: ${slab.style.fontFamily}; --nf-comm: ${comm.style.fontFamily}; }
      `}</style>
      <Component {...pageProps} />
    </>
  );
}
