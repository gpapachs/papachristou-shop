import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { canPrompt, promptInstall, onInstallChange, platform, isStandalone } from "../lib/pwa";

// «Εγκατάσταση εφαρμογής» για τους πελάτες: κουμπί + οδηγίες ανά κινητό, και (μόνο στην αρχική, σε κινητό) ένα διακριτικό μπάνερ.
const T = {
  el: {
    btn: "📲 Η εφαρμογή μας",
    title: "Βάλε μας στο κινητό σου",
    intro: "Παραγγελία και κράτηση με ένα πάτημα, από το εικονίδιο στην αρχική οθόνη. Δωρεάν, χωρίς λογαριασμό στο store.",
    install: "Εγκατάσταση",
    ios: ["Πάτα το κουμπί Κοινοποίηση (το τετράγωνο με το βελάκι ↑) κάτω στο Safari.", "Διάλεξε «Προσθήκη στην οθόνη Αφετηρίας».", "Πάτα «Προσθήκη» — έτοιμο!"],
    iosOther: "Στο iPhone η εγκατάσταση γίνεται από το Safari. Άνοιξε το psitopoleiopapachristou.gr στο Safari και ακολούθησε τα βήματα.",
    android: ["Πάτα το μενού ⋮ πάνω δεξιά στον Chrome.", "Διάλεξε «Εγκατάσταση εφαρμογής» ή «Προσθήκη στην αρχική οθόνη».", "Πάτα «Εγκατάσταση» — έτοιμο!"],
    desktop: "Άνοιξε το psitopoleiopapachristou.gr από το κινητό σου για να μας βάλεις στην αρχική οθόνη.",
    close: "Κλείσιμο",
    banner: "Βάλε μας στην αρχική οθόνη για παραγγελία με ένα πάτημα",
    later: "Όχι τώρα",
  },
  en: {
    btn: "📲 Our app",
    title: "Add us to your phone",
    intro: "Order and book with one tap from your home screen. Free, no app store needed.",
    install: "Install",
    ios: ["Tap the Share button (square with ↑) at the bottom of Safari.", "Choose “Add to Home Screen”.", "Tap “Add” — done!"],
    iosOther: "On iPhone, installing works from Safari. Open psitopoleiopapachristou.gr in Safari and follow the steps.",
    android: ["Tap the ⋮ menu at the top right of Chrome.", "Choose “Install app” or “Add to Home screen”.", "Tap “Install” — done!"],
    desktop: "Open psitopoleiopapachristou.gr on your phone to add us to your home screen.",
    close: "Close",
    banner: "Add us to your home screen to order with one tap",
    later: "Not now",
  },
};

export default function InstallApp({ lang = "el", variant = "link", banner = false }) {
  const t = T[lang === "en" ? "en" : "el"];
  const [ready, setReady] = useState(false);
  const [show, setShow] = useState(false);
  const [bar, setBar] = useState(false);
  const [plat, setPlat] = useState("other");
  const [, force] = useState(0);

  useEffect(() => {
    if (isStandalone()) return;
    setPlat(platform());
    setReady(true);
    if (banner && /android|ios/.test(platform())) {
      let off = 0;
      try { off = Number(localStorage.getItem("pp_install_later") || 0); } catch (e) {}
      if (Date.now() - off > 21 * 86400000) { const id = setTimeout(() => setBar(true), 6000); return () => clearTimeout(id); }
    }
    return onInstallChange(() => force((x) => x + 1));
  }, [banner]);

  if (!ready) return null;

  async function open() {
    if (canPrompt()) { const ok = await promptInstall(); if (ok) setBar(false); return; }
    setShow(true);
  }
  function later() { setBar(false); try { localStorage.setItem("pp_install_later", String(Date.now())); } catch (e) {} }

  const steps = plat === "ios" ? t.ios : plat === "android" ? t.android : null;

  return (
    <>
      {variant === "button" && <button type="button" className="pp-inst-btn" onClick={open}>{t.btn}</button>}
      {variant === "link" && <a href="#app" onClick={(e) => { e.preventDefault(); open(); }}>{t.btn}</a>}

      {banner && bar && createPortal(
        <div className="pp-inst-bar" role="dialog" aria-label={t.title}>
          <img src="/icons/icon-192.png" alt="" />
          <span>{t.banner}</span>
          <button type="button" className="pp-inst-go" onClick={open}>{t.install}</button>
          <button type="button" className="pp-inst-x" aria-label={t.later} onClick={later}>✕</button>
        </div>, document.body
      )}

      {show && createPortal(
        <div className="pp-inst-back" onClick={() => setShow(false)}>
          <div className="pp-inst-box" role="dialog" aria-modal="true" aria-label={t.title} onClick={(e) => e.stopPropagation()}>
            <img src="/icons/icon-192.png" alt="" className="pp-inst-ic" />
            <h2>{t.title}</h2>
            <p>{t.intro}</p>
            {steps ? <ol>{steps.map((s) => <li key={s}>{s}</li>)}</ol> : <p><b>{plat === "ios-other" ? t.iosOther : t.desktop}</b></p>}
            <button type="button" className="pp-inst-go" onClick={() => setShow(false)}>{t.close}</button>
          </div>
        </div>, document.body
      )}
    </>
  );
}
