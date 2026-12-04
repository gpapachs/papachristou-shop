import { useEffect, useState } from "react";
import { Card, Switch, toast } from "./ui";
import { canPrompt, promptInstall, onInstallChange, platform, isStandalone, urlB64ToUint8 } from "../../lib/pwa";

// Εφαρμογή διαχειριστικού στο κινητό: εγκατάσταση + ειδοποιήσεις push για παραγγελίες/κρατήσεις.
async function api(body) {
  const r = await fetch("/api/admin/push", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Σφάλμα");
  return j;
}
function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Συσκευή";
  const br = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "";
  return `${os}${br ? " · " + br : ""}`;
}

export default function PhoneApp() {
  const [info, setInfo] = useState(null);
  const [me, setMe] = useState(null); // η συνδρομή αυτής της συσκευής
  const [perm, setPerm] = useState("default");
  const [busy, setBusy] = useState(false);
  const [, force] = useState(0);
  const [env, setEnv] = useState({ plat: "other", standalone: false, supported: true });

  async function load() {
    const j = await api();
    setInfo(j);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const s = reg && (await reg.pushManager.getSubscription());
      setMe(s ? j.devices.find((d) => d.endpoint === s.endpoint) || { endpoint: s.endpoint, unsaved: true } : null);
    } catch (e) {}
  }
  useEffect(() => {
    setEnv({ plat: platform(), standalone: isStandalone(), supported: "serviceWorker" in navigator && "PushManager" in window && "Notification" in window });
    if ("Notification" in window) setPerm(Notification.permission);
    load().catch((e) => toast(e.message, "bad"));
    return onInstallChange(() => force((x) => x + 1));
  }, []);

  async function enable() {
    setBusy(true);
    try {
      const p = await Notification.requestPermission();
      setPerm(p);
      if (p !== "granted") throw new Error("Δεν δόθηκε άδεια για ειδοποιήσεις. Άλλαξέ το από τις ρυθμίσεις του κινητού/browser.");
      const reg = (await navigator.serviceWorker.getRegistration("/")) || (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
      await navigator.serviceWorker.ready;
      let s = await reg.pushManager.getSubscription();
      if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8(info.publicKey) });
      await api({ action: "subscribe", sub: s.toJSON(), prefs: { orders: true, res: true }, label: deviceLabel() });
      await api({ action: "test", endpoint: s.endpoint });
      toast("Ενεργοποιήθηκαν — στάλθηκε δοκιμαστική ειδοποίηση");
      await load();
    } catch (e) { toast(e.message, "bad"); }
    setBusy(false);
  }
  async function setPref(d, k, v) {
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const s = reg && (await reg.pushManager.getSubscription());
      if (!s || s.endpoint !== d.endpoint) return toast("Αλλάζεται μόνο από την ίδια τη συσκευή.", "bad");
      await api({ action: "subscribe", sub: s.toJSON(), prefs: { orders: d.orders, res: d.res, [k]: v }, label: d.label });
      await load();
    } catch (e) { toast(e.message, "bad"); }
  }
  async function remove(d) {
    try {
      await api({ action: "unsubscribe", endpoint: d.endpoint });
      if (me && me.endpoint === d.endpoint) {
        const reg = await navigator.serviceWorker.getRegistration("/");
        const s = reg && (await reg.pushManager.getSubscription());
        if (s) await s.unsubscribe();
      }
      toast("Αφαιρέθηκε");
      await load();
    } catch (e) { toast(e.message, "bad"); }
  }
  async function test(d) {
    try { const r = await api({ action: "test", endpoint: d.endpoint }); toast(r.sent ? "Στάλθηκε" : "Δεν στάλθηκε — η συσκευή ίσως έχει αποσυνδεθεί", r.sent ? "ok" : "bad"); await load(); } catch (e) { toast(e.message, "bad"); }
  }

  const iosNeedsInstall = env.plat === "ios" && !env.standalone;
  const step = { padding: "10px 12px", background: "var(--a-soft, #f5f6f8)", borderRadius: 10, fontSize: 13.5, lineHeight: 1.55 };

  return (
    <div style={{ display: "grid", gap: 16, marginBottom: 16 }}>
      <Card title="📱 Εφαρμογή στο κινητό" sub="Βάλε το διαχειριστικό στην αρχική οθόνη σαν εφαρμογή και πάρε ειδοποίηση για κάθε νέα παραγγελία και κράτηση — ακόμα κι όταν είναι κλειστό.">
        {env.standalone ? (
          <div style={step}>✅ Είσαι ήδη μέσα στην εφαρμογή.</div>
        ) : canPrompt() ? (
          <button className="adm-btn" onClick={() => promptInstall()}>Εγκατάσταση εφαρμογής</button>
        ) : env.plat === "ios" ? (
          <div style={step}><b>iPhone:</b> άνοιξε αυτή τη σελίδα στο <b>Safari</b> → πάτα <b>Κοινοποίηση</b> (το τετράγωνο με το βελάκι) → <b>«Προσθήκη στην οθόνη Αφετηρίας»</b> → Προσθήκη. Μετά άνοιξε την εφαρμογή από το εικονίδιο και ενεργοποίησε τις ειδοποιήσεις από εκεί.</div>
        ) : env.plat === "ios-other" ? (
          <div style={step}>Στο iPhone η εγκατάσταση γίνεται μόνο από το <b>Safari</b>. Άνοιξε το psitopoleiopapachristou.gr/admin στο Safari.</div>
        ) : env.plat === "android" ? (
          <div style={step}><b>Android:</b> μενού του Chrome (⋮) → <b>«Εγκατάσταση εφαρμογής»</b> ή «Προσθήκη στην αρχική οθόνη».</div>
        ) : (
          <div style={step}>Άνοιξε το <b>psitopoleiopapachristou.gr/admin</b> από το κινητό σου για να το εγκαταστήσεις. Σε υπολογιστή: εικονίδιο εγκατάστασης δεξιά στη γραμμή διευθύνσεων του Chrome/Edge.</div>
        )}
      </Card>

      <Card title="🔔 Ειδοποιήσεις σε αυτή τη συσκευή">
        {!env.supported || iosNeedsInstall ? (
          <div style={step}>{iosNeedsInstall ? "Στο iPhone οι ειδοποιήσεις δουλεύουν μόνο μέσα από την εφαρμογή. Πρόσθεσέ τη στην οθόνη Αφετηρίας (οδηγίες πάνω) και άνοιξέ τη από το εικονίδιο." : "Αυτός ο browser δεν υποστηρίζει ειδοποιήσεις."}</div>
        ) : me && !me.unsaved ? (
          <div style={{ ...step, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>✅ Ενεργές σε αυτή τη συσκευή.<button className="adm-btn ghost sm" onClick={() => test(me)}>Δοκιμή</button></div>
        ) : perm === "denied" ? (
          <div style={step}>Οι ειδοποιήσεις είναι μπλοκαρισμένες για το site. Άνοιξε τις ρυθμίσεις του browser/εφαρμογής → Ειδοποιήσεις → Επίτρεψε, και ξαναμπές εδώ.</div>
        ) : (
          <button className="adm-btn" disabled={busy || !info} onClick={enable}>{busy ? "Ενεργοποίηση…" : "Ενεργοποίηση ειδοποιήσεων"}</button>
        )}

        {info && info.devices.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 12.5, color: "var(--a-mute)", marginBottom: 6 }}>Συσκευές που παίρνουν ειδοποιήσεις</div>
            <div style={{ display: "grid", gap: 8 }}>
              {info.devices.map((d) => (
                <div key={d.endpoint} style={{ ...step, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
                  <b style={{ minWidth: 140 }}>{d.label || "Συσκευή"}{me && me.endpoint === d.endpoint ? " (αυτή)" : ""}</b>
                  <Switch checked={d.orders} label="Παραγγελίες" onChange={(v) => setPref(d, "orders", v)} />
                  <Switch checked={d.res} label="Κρατήσεις" onChange={(v) => setPref(d, "res", v)} />
                  <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                    <button className="adm-btn ghost sm" onClick={() => test(d)}>Δοκιμή</button>
                    <button className="adm-btn ghost sm" onClick={() => remove(d)}>Αφαίρεση</button>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
