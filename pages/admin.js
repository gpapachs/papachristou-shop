import { useEffect, useMemo, useRef, useState } from "react";
import Head from "next/head";
import { formatPrice } from "../lib/format";
import ExcelImport from "../components/ExcelImport";
import SiteEditor from "../components/SiteEditor";
import ResSettings from "../components/ResSettings";
import Dashboard from "../components/admin/Dashboard";
import OrdersBoard, { beep, unlockAudio, audioLocked } from "../components/admin/OrdersBoard";
import OrderSettings from "../components/admin/OrderSettings";
import PhoneApp from "../components/admin/PhoneApp";
import PosSettings from "../components/admin/PosSettings";
import Customers from "../components/admin/Customers";
import OrderAvailability from "../components/admin/OrderAvailability";
import OrdersHistory from "../components/admin/OrdersHistory";
import Sales from "../components/admin/Sales";
import StatsHub from "../components/admin/StatsHub";
import Forecast from "../components/admin/Forecast";
import TableStats from "../components/admin/TableStats";
import Receipts from "../components/admin/Receipts";
import ProductCard from "../components/admin/ProductCard";
import { Icon, Switch, Toasts, toast } from "../components/admin/ui";
import VersionTag from "../components/VersionTag";
import DayReport from "../components/DayReport";
import Backups from "../components/admin/Backups";
import AuditLog from "../components/admin/AuditLog";
import Users from "../components/admin/Users";
async function dayCall(action, body) {
  const r = action === "view" ? await fetch("/api/admin/pos-day") : await fetch("/api/admin/pos-day", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...(body || {}) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Σφάλμα");
  return j;
}
import { defaultEnglish } from "../lib/i18n";

const uid = () => Math.random().toString(36).slice(2, 10);

function resizeImageFile(file, maxWidth = 800, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Δεν ήταν δυνατή η ανάγνωση του αρχείου"));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error("Μη έγκυρη εικόνα"));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Οι υπόλοιπες εφαρμογές του καταστήματος (η καθεμία με δικό της login).
const APPS = [
  { name: "Κρατήσεις", url: "https://kratiseis.psitopoleiopapachristou.gr/", short: "/kratiseis", desc: "Βιβλίο κρατήσεων, τραπέζια, αιτήματα online, SMS.", icon: "res" },
  { name: "Έσοδα – Έξοδα", url: "https://esoda.psitopoleiopapachristou.gr/", short: "/esoda", desc: "Έσοδα, έξοδα και ΦΠΑ από το myDATA.", icon: "stats" },
  { name: "Κοστολόγηση", url: "https://kostologisi.psitopoleiopapachristou.gr/", short: "/kostologisi", desc: "Υλικά, συνταγές, food cost.", icon: "menu" },
  { name: "Παραγγελίες προμηθευτών", url: "https://paraggelies.psitopoleiopapachristou.gr/", short: "/paraggelies", desc: "Καθημερινές παραγγελίες σε προμηθευτές.", icon: "edit" },
  { name: "HACCP Logbook", url: "https://haccp.psitopoleiopapachristou.gr/", short: "/haccp", desc: "Θερμοκρασίες ψυγείων και πλάνο καθαρισμού.", icon: "site" },
];

function Apps() {
  return (
    <div className="adm-grid">
      {APPS.map((a) => (
        <a key={a.url} href={a.url} target="_blank" rel="noreferrer" className="adm-card" style={{ textDecoration: "none", display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 10, color: "var(--rose-bright)", fontWeight: 700, fontSize: 16 }}>
            <span style={{ width: 38, height: 38, borderRadius: 12, background: "rgba(221,167,162,.14)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Icon name={a.icon} size={20} /></span>
            {a.name}<Icon name="ext" size={15} style={{ marginLeft: "auto", opacity: 0.6 }} />
          </span>
          <span style={{ fontSize: 13.5, color: "var(--a-mute)" }}>{a.desc}</span>
          <span style={{ fontSize: 12, opacity: 0.55 }}>psitopoleiopapachristou.gr{a.short}</span>
        </a>
      ))}
    </div>
  );
}

const TABS = [
  ["home", "Αρχική", "home", "Τα βασικά της ημέρας με μια ματιά.", "today"],
  ["orders", "Παραγγελίες", "cart", "Online παραγγελίες: νέες με ήχο, αποδοχή, εκτύπωση. Αφήστε την ανοιχτή σε PC/tablet του καταστήματος.", "today"],
  ["day", "Ταμείο ημέρας", "stats", "Ζωντανά: ανά είδος παραγγελίας & πληρωμής · Χ και Ζ ημέρας", "today"],
  ["menu", "Μενού & τιμές", "menu", "Προϊόντα, τιμές, διαθεσιμότητα και φωτογραφίες. Οι αλλαγές αποθηκεύονται αυτόματα.", "shop"],
  ["res", "Κρατήσεις", "res", "Online κρατήσεις, ωράριο, κλειστές μέρες. Κοινές ρυθμίσεις με την εφαρμογή Κρατήσεων.", "shop"],
  ["customers", "Πελάτες", "users", "Πελάτες online παραγγελιών, ιστορικό και σημειώσεις.", "shop"],
  ["site", "Ιστοσελίδα", "site", "Κείμενα, ανακοίνωση, φωτογραφίες, κριτικές και εικονίδια.", "shop"],
  ["pos", "POS τραπεζιών", "receipt", "Ασύρματη παραγγελιοληψία: εκτυπωτές, δρομολόγηση ανά κατηγορία/κωδικό, έλεγχος δελτίων.", "pos"],
  ["users", "Χρήστες & δικαιώματα", "users", "Λογαριασμοί προσωπικού, ρόλοι και τι επιτρέπεται στο POS.", "pos"],
  ["log", "Ημερολόγιο κινήσεων", "receipt", "Ποιος έκανε τι στο POS: ακυρώσεις, εκπτώσεις/αλλαγές τιμής, μεταφορές, «τελείωσε», παραδόσεις ταμείου.", "pos"],
  ["hub", "Συνολικά στατιστικά (POS + Site)", "stats", "Τζίρος, κανάλια, πληρωμές, ώρες, σερβιτόροι και είδη — ταμείο, κινητά και online μαζί.", "rep"],
  ["fc", "Πρόβλεψη παραγωγής", "stats", "Πόσα θα πουλήσουμε αύριο: είδη, κιλά σούβλας, ώρες αιχμής — από ιστορικό, τάση, καιρό και αργίες.", "rep"],
  ["tbl", "Στατιστικά τραπεζιών", "stats", "Πληρότητα ανά ημέρα και ώρα, διάρκεια παραμονής, άτομα ανά τραπέζι, χρόνος αλλαγής.", "rep"],
  ["stats", "Στατιστικά", "stats", "Πωλήσεις, κανάλια & προϊόντα", "rep"],
  ["receipts", "Αποδείξεις", "receipt", "Αποδείξεις λιανικής των online παραγγελιών", "rep"],
  ["apps", "Εφαρμογές", "apps", "Εφαρμογή στο κινητό, ειδοποιήσεις και οι υπόλοιπες εφαρμογές του καταστήματος.", "sys"],
  ["backup", "Αντίγραφα ασφαλείας", "apps", "Αυτόματο νυχτερινό αντίγραφο όλης της βάσης και λήψη στον υπολογιστή.", "sys"],
];
// pos.psitopoleiopapachristou.gr: μόνο το διαχειριστικό του POS
const POS_TABS = ["pos", "menu", "day", "log", "users"];
// pos.*: δικό του μενού με την ίδια λογική (ομάδες, Αρχική με γρήγορα κουμπιά, κινητό: βασικά + Όλα)
const POS_SIDE = [
  ["phome", "Αρχική POS", "home", "Γρήγορη πρόσβαση στις εφαρμογές και τις ρυθμίσεις του POS.", "today"],
  ["day", "Ταμείο ημέρας", "stats", "Ζωντανά: ανά είδος, ανά τρόπο πληρωμής, Z.", "today"],
  ["pos:floor", "Πλάνο τραπεζιών", "res", "Χώροι, τραπέζια, καρέκλες, δάπεδα — και 3D προβολή.", "pos"],
  ["pos:printers", "Εκτυπωτές", "receipt", "Εκτυπωτές και δρομολόγηση ανά κατηγορία / κωδικό.", "pos"],
  ["pos:ticket", "Δελτίο κουζίνας", "receipt", "Πρότυπο εκτύπωσης παραγγελίας και ακύρωσης.", "pos"],
  ["pos:docs", "Παραστατικά", "receipt", "Δελτία παραγγελίας, αποδείξεις, πιστωτικά.", "pos"],
  ["pos:general", "Γενικά & πάροχος", "store", "Πάροχος παραστατικών, live / δοκιμές, τερματικά καρτών.", "pos"],
  ["pos:features", "Λειτουργίες", "apps", "Όλες οι λειτουργίες του POS παραμετρικά.", "pos"],
  ["menu", "Μενού & τιμές", "menu", "Είδη, κατηγορίες, τιμές τραπεζιού / πακέτου / delivery.", "cat"],
  ["pos:extras", "Έξτρα", "plus", "Ομάδες έξτρα και επιλογές.", "cat"],
  ["pos:items", "Είδη POS", "menu", "Ειδικές ρυθμίσεις ειδών για το POS.", "cat"],
  ["users", "Χρήστες & δικαιώματα", "users", "Λογαριασμοί προσωπικού, ρόλοι, SmartPIN.", "staff"],
  ["log", "Ημερολόγιο κινήσεων", "clock", "Ποιος έκανε τι και πότε.", "staff"],
  ["hub", "Στατιστικά", "stats", "Τζίρος, κανάλια, πληρωμές, σερβιτόροι, είδη.", "rep"],
  ["fc", "Πρόβλεψη παραγωγής", "stats", "Είδη, κιλά και ώρες αιχμής για αύριο.", "rep"],
  ["tbl", "Στατιστικά τραπεζιών", "stats", "Πληρότητα, διάρκεια, άτομα, χρόνος αλλαγής.", "rep"],
  ["receipts", "Αποδείξεις", "receipt", "Αποδείξεις λιανικής.", "rep"],
];
const POS_SECTIONS = [["today", "📍 Σήμερα"], ["pos", "🍽 Ρυθμίσεις POS"], ["cat", "📋 Κατάλογος"], ["staff", "👥 Προσωπικό"], ["rep", "📊 Αναφορές"]];
const POS_MBAR = ["phome", "day", "pos:floor", "menu"];
const POS_QUICK = [["day", "💶", "Ταμείο ημέρας", "#16a34a"], ["pos:floor", "🗺", "Πλάνο τραπεζιών", "#0f766e"], ["menu", "📋", "Μενού & τιμές", "#ea580c"], ["pos:printers", "🖨", "Εκτυπωτές", "#475569"], ["users", "👥", "Χρήστες", "#7c3aed"], ["hub", "📈", "Στατιστικά", "#2563eb"], ["pos:features", "🎛", "Λειτουργίες", "#be185d"], ["pos:general", "⚙️", "Live / δοκιμές", "#b45309"]];
// stats.psitopoleiopapachristou.gr: μόνο στατιστικά (διαχειριστές)
const STATS_TABS = ["hub", "fc", "tbl", "day", "stats", "receipts"];
// σύντομοι τίτλοι για την κάτω μπάρα του κινητού
const SHORT = { fc: "Πρόβλεψη", tbl: "Τραπέζια", phome: "Αρχική", "pos:floor": "Πλάνο", "pos:printers": "Εκτυπωτές", "pos:ticket": "Δελτίο", "pos:docs": "Παραστατικά", "pos:general": "Γενικά", "pos:features": "Λειτουργίες", "pos:extras": "Έξτρα", "pos:items": "Είδη POS", home: "Αρχική", orders: "Παραγγελίες", customers: "Πελάτες", menu: "Μενού", res: "Κρατήσεις", site: "Site", day: "Ταμείο", hub: "Σύνολο", stats: "Site στατ.", receipts: "Αποδείξεις", log: "Κινήσεις", pos: "POS", users: "Χρήστες", backup: "Backup", apps: "Εφαρμογές" };
const SECTIONS = [["today", "📍 Σήμερα"], ["shop", "🏪 Κατάστημα"], ["pos", "🍽 POS & προσωπικό"], ["rep", "📊 Αναφορές"], ["sys", "⚙️ Σύστημα"]];
// κάτω μπάρα κινητού: τα βασικά + «Όλα»
const MBAR = ["home", "orders", "day", "menu"];
// γρήγορα κουμπιά στην Αρχική
const QUICK = [["orders", "🛒", "Παραγγελίες", "#dc2626"], ["day", "💶", "Ταμείο ημέρας", "#16a34a"], ["menu", "📋", "Μενού & τιμές", "#ea580c"], ["res", "📅", "Κρατήσεις", "#7c3aed"], ["hub", "📈", "Στατιστικά", "#2563eb"], ["fc", "🔮", "Πρόβλεψη αύριο", "#9333ea"], ["pos", "🍽", "POS ρυθμίσεις", "#0f766e"]];
const QUICK_EXT = [["https://tameio.psitopoleiopapachristou.gr/", "🧾", "Ταμείο"], ["https://mobile.psitopoleiopapachristou.gr/", "📱", "Κινητό σερβιτόρου"], ["/kds", "👨‍🍳", "KDS κουζίνας"], ["https://stats.psitopoleiopapachristou.gr/", "📊", "stats."]];

export default function Admin() {
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [loginError, setLoginError] = useState(null);

  const [data, setData] = useState(null);
  const [saveState, setSaveState] = useState("idle");
  const [newCatName, setNewCatName] = useState("");
  const [busyImg, setBusyImg] = useState(null);
  const [tab, setTab] = useState("home");
  const [pending, setPending] = useState(0);
  const [newOrders, setNewOrders] = useState(0);
  const [ordTab, setOrdTab] = useState("board");
  const [q, setQ] = useState("");
  const [openCats, setOpenCats] = useState({});
  const [details, setDetailsRaw] = useState(false);
  // θυμάται την επιλογή «Σημειώσεις & αγγλικά» σε αυτή τη συσκευή
  useEffect(() => { try { if (localStorage.getItem("adm_menu_details") === "1") setDetailsRaw(true); } catch {} }, []);
  const setDetails = (v) => { setDetailsRaw(v); try { localStorage.setItem("adm_menu_details", v ? "1" : "0"); } catch {} };
  const [ordCfg, setOrdCfg] = useState(null);
  const [cardId, setCardId] = useState(null);
  const fileInputs = useRef({});
  const saveTimer = useRef(null);
  const latest = useRef(null);

  // Θυμάται την καρτέλα στο link (#menu, #res …) ώστε το «πίσω» και το refresh να μένουν εκεί
  useEffect(() => {
    const h = (location.hash || "").slice(1);
    if (TABS.some((t) => t[0] === h)) setTab(h);
  }, []);
  const [posOnly, setPosOnly] = useState(false);
  const [more, setMore] = useState(false);
  const [hostTabs, setHostTabs] = useState(null);
  const [posHost, setPosHost] = useState(false);
  useEffect(() => {
    const H = location.hostname, h = decodeURIComponent((location.hash || "").slice(1));
    if (/^pos\./.test(H)) { setPosOnly(true); setPosHost(true); setTab(POS_SIDE.some((t) => t[0] === h) ? h : "phome"); return; }
    const list = /^stats\./.test(H) ? STATS_TABS : null;
    if (list) { setPosOnly(true); setHostTabs(list); if (!list.includes(h)) setTab(list[0]); }
  }, []);
  const TABS_V = posHost ? POS_SIDE : hostTabs ? TABS.filter((t) => hostTabs.includes(t[0])) : TABS;
  const SECS = posHost ? POS_SECTIONS : SECTIONS;
  const MB = posHost ? POS_MBAR : MBAR;
  const go = (k) => { setTab(k); try { history.replaceState(null, "", "#" + k); } catch {} window.scrollTo({ top: 0 }); };

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/menu");
        if (res.status === 401) setAuthed(false);
        else if (res.ok) { setAuthed(true); setData(await res.json()); }
      } finally {
        setChecking(false);
      }
    })();
  }, []);

  // Κατάσταση online παραγγελιών για την κάρτα στο πλάι και το chip πάνω δεξιά
  useEffect(() => {
    if (!authed) return;
    const get = () => fetch("/api/admin/order-settings").then((r) => (r.ok ? r.json() : null)).then((j) => j && setOrdCfg(j.cfg)).catch(() => {});
    get();
    const t = setInterval(get, 60000);
    return () => clearInterval(t);
  }, [authed, tab]);

  // Νέες παραγγελίες: έλεγχος κάθε 10″ και όταν είμαστε σε άλλη καρτέλα (η Οθόνη παραγγελιών ελέγχει μόνη της)
  useEffect(() => {
    if (!authed || tab === "orders") return;
    const get = () => fetch("/api/admin/orders").then((r) => (r.ok ? r.json() : null)).then((j) => j && setNewOrders(j.orders.filter((o) => o.status === "new").length)).catch(() => {});
    get();
    const t = setInterval(get, 10000);
    return () => clearInterval(t);
  }, [authed, tab]);

  // Κουδούνισμα συνεχώς (κάθε ~3″) όσο υπάρχει παραγγελία που δεν έχει γίνει αποδεκτή
  const [soundOn, setSoundOn] = useState(false);
  useEffect(() => {
    const read = () => { try { setSoundOn(localStorage.getItem("adm_sound") === "1"); } catch {} };
    read();
    window.addEventListener("adm-sound", read);
    return () => window.removeEventListener("adm-sound", read);
  }, []);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const u = () => { unlockAudio(); setTimeout(() => setLocked(audioLocked()), 300); };
    window.addEventListener("pointerdown", u);
    window.addEventListener("keydown", u);
    return () => { window.removeEventListener("pointerdown", u); window.removeEventListener("keydown", u); };
  }, []);
  useEffect(() => { if (soundOn) setLocked(audioLocked()); }, [soundOn, newOrders]);
  useEffect(() => {
    if (!soundOn || newOrders < 1) return;
    beep();
    const t = setInterval(beep, 3000);
    return () => clearInterval(t);
  }, [soundOn, newOrders > 0]);

  async function login(e) {
    e.preventDefault();
    setLoginError(null);
    const res = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password, username: username.trim() || undefined }) });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setLoginError(j.error || "Κάτι πήγε στραβά.");
      return;
    }
    setAuthed(true);
    const menuRes = await fetch("/api/admin/menu");
    setData(await menuRes.json());
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthed(false);
    setData(null);
  }

  // Αποθήκευση μενού: η οθόνη αλλάζει αμέσως, η βάση γράφεται 0,8″ μετά την τελευταία πληκτρολόγηση
  async function flush() {
    clearTimeout(saveTimer.current); saveTimer.current = null;
    const next = latest.current;
    if (!next) return;
    latest.current = null;
    setSaveState("saving");
    try {
      const res = await fetch("/api/admin/menu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      if (!res.ok) throw new Error();
      setSaveState(latest.current ? "saving" : "saved");
    } catch {
      setSaveState("error");
      toast("Απέτυχε η αποθήκευση του μενού. Ξαναδοκίμασε.", "bad");
    }
  }
  function persist(next, immediate) {
    setData(next);
    latest.current = next;
    setSaveState("pending");
    clearTimeout(saveTimer.current);
    if (immediate) flush();
    else saveTimer.current = setTimeout(flush, 800);
  }
  useEffect(() => {
    const warn = (e) => { if (latest.current) { flush(); e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  });

  const filtered = useMemo(() => {
    if (!data) return null;
    const term = q.trim().toLowerCase();
    if (!term) return null;
    const n = (x) => (x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    const t = n(term);
    return new Set(data.products.filter((p) => n(p.name).includes(t) || n(p.nameEn).includes(t) || n(p.note).includes(t)).map((p) => p.id));
  }, [data, q]);

  if (checking) return <Centered>Έλεγχος σύνδεσης…</Centered>;

  if (!authed) {
    return (
      <div className="adm" style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
        <Head><title>Σύνδεση διαχειριστικού</title></Head>
        <form onSubmit={login} className="adm-card" style={{ width: "100%", maxWidth: 380, display: "flex", flexDirection: "column", gap: 14 }}>
          <img src="/katalogos/logo-dark.svg" alt="Ψητοπωλείο Παπαχρήστου" style={{ height: 54, alignSelf: "center" }} />
          <h1 style={{ margin: 0, fontSize: 22, textAlign: "center" }}>Διαχειριστικό</h1>
          <input className="adm-in" placeholder="Όνομα χρήστη (όπως στις Κρατήσεις)" value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" autoFocus />
          <input type="password" className="adm-in" placeholder="Κωδικός" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          <div style={{ fontSize: 12, color: "var(--a-mute)", marginTop: -6 }}>Ίδιο όνομα και κωδικός με τις Κρατήσεις (μόνο διαχειριστές). Με κενό όνομα δέχεται και τον παλιό κωδικό του site.</div>
          {typeof window !== "undefined" && /^pos\./.test(location.hostname) && <div style={{ fontSize: 13, background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: "8px 10px" }}>Εδώ είναι το <b>διαχειριστικό του POS</b>. Σερβιτόροι: <a href="https://mobile.psitopoleiopapachristou.gr/">mobile.psitopoleiopapachristou.gr</a> · Ταμείο: <a href="https://tameio.psitopoleiopapachristou.gr/">tameio.psitopoleiopapachristou.gr</a></div>}
          {loginError && <div style={{ color: "var(--a-bad)", fontSize: 13 }}>{loginError}</div>}
          <button className="adm-btn" type="submit">Σύνδεση</button>
        </form>
      </div>
    );
  }

  if (!data) return <Centered>Φόρτωση…</Centered>;

  const addCategory = () => {
    const name = newCatName.trim();
    if (!name) return;
    const id = uid();
    persist({ ...data, categories: [...data.categories, { id, name }] }, true);
    setOpenCats({ ...openCats, [id]: true });
    setNewCatName("");
    toast("✓ Νέα κατηγορία: " + name);
  };
  const removeCategory = (catId) => {
    if (!window.confirm("Διαγραφή κατηγορίας και όλων των προϊόντων της;")) return;
    persist({ categories: data.categories.filter((c) => c.id !== catId), products: data.products.filter((p) => p.categoryId !== catId) }, true);
  };
  const addProduct = (categoryId) => {
    persist({ ...data, products: [...data.products, { id: uid(), categoryId, name: "Νέο προϊόν", note: "", available: true, priceTableCents: 0, priceDeliveryCents: 0, image: null }] }, true);
    setOpenCats({ ...openCats, [categoryId]: true });
  };
  const editCategory = (id, patch, now) => persist({ ...data, categories: data.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) }, now);
  const moveCategory = (id, dir) => {
    const cats = [...data.categories];
    const i = cats.findIndex((c) => c.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= cats.length) return;
    [cats[i], cats[j]] = [cats[j], cats[i]];
    persist({ ...data, categories: cats }, true);
  };
  const moveProduct = (id, dir) => {
    const prods = [...data.products];
    const i = prods.findIndex((p) => p.id === id);
    if (i < 0) return;
    let j = i + dir;
    while (j >= 0 && j < prods.length && prods[j].categoryId !== prods[i].categoryId) j += dir;
    if (j < 0 || j >= prods.length) return;
    [prods[i], prods[j]] = [prods[j], prods[i]];
    persist({ ...data, products: prods }, true);
  };
  const editProduct = (id, patch, now) => persist({ ...data, products: data.products.map((p) => (p.id === id ? { ...p, ...patch } : p)) }, now);
  const removeProduct = (id) => {
    const p = data.products.find((x) => x.id === id);
    if (!window.confirm(`Διαγραφή «${p?.name}»;`)) return;
    persist({ ...data, products: data.products.filter((x) => x.id !== id) }, true);
  };

  const addCategoryPhoto = async (catId, file) => {
    if (!file) return;
    setBusyImg("cat-" + catId);
    try {
      const b64 = await resizeImageFile(file, 900, 0.72);
      const cat = data.categories.find((c) => c.id === catId);
      editCategory(catId, { photos: [...(cat.photos || []), { src: b64, alt: "", altEn: "" }].slice(0, 3) }, true);
    } catch { toast("Η εικόνα δεν φορτώθηκε.", "bad"); } finally { setBusyImg(null); }
  };
  const removeCategoryPhoto = (catId, i) => {
    const cat = data.categories.find((c) => c.id === catId);
    editCategory(catId, { photos: (cat.photos || []).filter((_, j) => j !== i) }, true);
  };
  const onPickImage = async (id, file) => {
    if (!file) return;
    setBusyImg(id);
    try { editProduct(id, { image: await resizeImageFile(file) }, true); }
    catch { toast("Η εικόνα δεν φορτώθηκε.", "bad"); } finally { setBusyImg(null); }
  };

  const cur = TABS_V.find((t) => t[0] === tab) || TABS.find((t) => t[0] === tab) || TABS_V[0] || TABS[0];
  const priceIn = (cents, onCh) => (
    <input type="number" inputMode="decimal" step="0.10" min="0" className="adm-in" defaultValue={(cents / 100).toFixed(2)} key={cents}
      onBlur={(e) => { const v = Math.round(parseFloat(String(e.target.value).replace(",", ".") || 0) * 100); if (v !== cents) onCh(v); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
  );
  const totalOff = data.products.filter((p) => !p.available).length;
  const ordState = (() => {
    if (!ordCfg) return { tone: "mute", short: "…", chip: "Παραγγελίες", long: "Φόρτωση κατάστασης…" };
    if (!ordCfg.enabled) return { tone: "bad", short: "Κλειστές", chip: "Παραγγελίες κλειστές", long: "Η παραγγελιοληψία είναι κλειστή" };
    if (ordCfg.paused_until && new Date(ordCfg.paused_until) > new Date()) {
      const t = new Date(ordCfg.paused_until).toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit" });
      return { tone: "warn", short: "Σε παύση", chip: "Σε παύση έως " + t, long: "Σε παύση έως " + t };
    }
    return { tone: "ok", short: "Ανοιχτές", chip: "Παραγγελίες ανοιχτές", long: "Δέχεται παραγγελίες τώρα" };
  })();

  // Κατάλογος ειδών (Μενού & τιμές) — εμφανίζεται και στο POS τραπεζιών
  const menuView = () => (<>
          <div className="adm-toolbar">
            <div style={{ position: "relative", flex: "1 1 220px" }}>
              <Icon name="search" size={16} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", opacity: 0.55 }} />
              <input className="adm-in" style={{ width: "100%", paddingLeft: 34 }} placeholder="Αναζήτηση προϊόντος…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <Switch checked={details} onChange={setDetails} label="Σημειώσεις & αγγλικά" />
            <button className="adm-btn ghost sm" onClick={() => { const all = data.categories.every((c) => openCats[c.id]); const n = {}; data.categories.forEach((c) => (n[c.id] = !all)); setOpenCats(n); }}>
              {data.categories.every((c) => openCats[c.id]) ? "Κλείσιμο όλων" : "Άνοιγμα όλων"}
            </button>
          </div>

          <div style={{ fontSize: 12.5, color: "var(--a-mute)", margin: "-6px 0 14px" }}>
            {data.products.length} προϊόντα σε {data.categories.length} κατηγορίες{totalOff ? ` · ${totalOff} μη διαθέσιμα` : ""}. «Τραπέζι» = τιμή καταλόγου · «Διανομή» = τιμή παραγγελίας.
          </div>

          <div className="adm-stack" style={{ gap: 12 }}>
            {data.categories.map((cat, ci) => {
              const all = data.products.filter((p) => p.categoryId === cat.id);
              const products = filtered ? all.filter((p) => filtered.has(p.id)) : all;
              if (filtered && products.length === 0) return null;
              const open = filtered ? true : !!openCats[cat.id];
              const off = all.filter((p) => !p.available).length;
              return (
                <section key={cat.id} className={"adm-card adm-cat" + (open ? " open" : "")}>
                  <div className="adm-cat-h" onClick={() => !filtered && setOpenCats({ ...openCats, [cat.id]: !open })}>
                    <Icon name="chev" size={18} style={{ opacity: 0.7, transition: "transform .2s", transform: open ? "rotate(90deg)" : "none" }} />
                    <h3>{cat.name}</h3>
                    <span className="adm-pill">{all.length}</span>
                    {off > 0 && <span className="adm-pill bad">{off} εκτός</span>}
                    <span style={{ marginLeft: "auto", display: "flex", gap: 6 }} onClick={(e) => e.stopPropagation()}>
                      <button className="adm-btn ghost icon adm-mv" title="Πάνω" disabled={ci === 0} onClick={() => moveCategory(cat.id, -1)}><Icon name="up" size={16} /></button>
                      <button className="adm-btn ghost icon adm-mv" title="Κάτω" disabled={ci === data.categories.length - 1} onClick={() => moveCategory(cat.id, 1)}><Icon name="down" size={16} /></button>
                      <button className="adm-btn sm" onClick={() => addProduct(cat.id)}><Icon name="plus" size={14} /> Προϊόν</button>
                    </span>
                  </div>
                  {open && (
                    <div className="adm-cat-b">
                      <div className="adm-row" style={{ padding: "10px 0", gap: 8 }}>
                        <input className="adm-in" style={{ width: 200 }} value={cat.name} onChange={(e) => editCategory(cat.id, { name: e.target.value })} title="Όνομα κατηγορίας" />
                        <input className="adm-in" style={{ width: 170 }} value={cat.posName || ""} onChange={(e) => editCategory(cat.id, { posName: e.target.value || undefined })} placeholder="Σύντομο όνομα στο ταμείο" title="Όνομα στα κουμπιά του ταμείου / κινητού (κενό = κανονικό όνομα)" />
                        <Switch checked={!cat.off} onChange={(v) => { editCategory(cat.id, { off: v ? undefined : true }, true); toast(v ? `✓ «${cat.name}» ενεργή` : `«${cat.name}» ανενεργή — κρύβεται από POS & site`); }} label={cat.off ? "Ανενεργή" : "Ενεργή"} />
                        <input className="adm-in" style={{ width: 200 }} value={cat.nameEn || ""} onChange={(e) => editCategory(cat.id, { nameEn: e.target.value })} placeholder={"EN: " + (defaultEnglish("category", cat.name) || "English name")} />
                        <label className="adm-row" style={{ gap: 6, alignItems: "center", fontSize: 13 }} title="Χρώμα κατηγορίας στο ταμείο / κινητό">🎨 Χρώμα POS
                          <input type="color" value={cat.color || "#94a3b8"} onChange={(e) => editCategory(cat.id, { color: e.target.value })} style={{ width: 38, height: 30, border: "1px solid #d1d5db", borderRadius: 8, padding: 0, background: "none", cursor: "pointer" }} />
                          {cat.color && <button className="adm-btn ghost sm" onClick={() => editCategory(cat.id, { color: undefined }, true)} title="Αυτόματο χρώμα">αυτόματο</button>}
                        </label>
                        {(cat.photos || []).map((ph, i) => (
                          <span key={i} style={{ position: "relative", width: 44, height: 44 }}>
                            <img src={ph.src} alt="" style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 10 }} />
                            <button onClick={() => removeCategoryPhoto(cat.id, i)} title="Αφαίρεση" style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: 10, border: "none", background: "#B5524A", color: "#fff", fontSize: 11, cursor: "pointer", padding: 0 }}>✕</button>
                          </span>
                        ))}
                        {(cat.photos || []).length < 3 && (
                          <label className="adm-btn ghost sm" style={{ cursor: "pointer" }}>
                            {busyImg === "cat-" + cat.id ? "…" : "+ Φωτογραφία κατηγορίας"}
                            <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { addCategoryPhoto(cat.id, e.target.files?.[0]); e.target.value = ""; }} />
                          </label>
                        )}
                        <button className="adm-btn danger sm" style={{ marginLeft: "auto" }} onClick={() => removeCategory(cat.id)}><Icon name="trash" size={14} /> Κατηγορία</button>
                      </div>

                      {products.length === 0 && <p style={{ fontSize: 13, color: "var(--a-mute)" }}>Δεν υπάρχουν προϊόντα ακόμα.</p>}
                      {products.length > 0 && (
                        <div className="adm-prod adm-prod-head" style={{ borderBottom: "none", paddingBottom: 0 }}>
                          <span /><span className="adm-mini-h" style={{ textAlign: "left" }}>Προϊόν</span>
                          <span className="adm-mini-h">🍽 Τραπέζι</span><span className="adm-mini-h del">🛍 Πακέτο</span><span className="adm-mini-h del" title="0 = ίδια με πακέτο">🛵 Delivery</span><span className="adm-mini-h" style={{ textAlign: "left" }}>Πού · Διαθέσιμο</span>
                        </div>
                      )}
                      {products.map((p, pi) => (
                        <div key={p.id} className={"adm-prod" + (p.available ? "" : " off")}>
                          <div className="adm-thumb" onClick={() => fileInputs.current[p.id]?.click()} title="Φωτογραφία προϊόντος">
                            {busyImg === p.id ? "…" : p.image ? <img src={p.image} alt="" /> : "φωτό"}
                            <input ref={(el) => (fileInputs.current[p.id] = el)} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { onPickImage(p.id, e.target.files?.[0]); e.target.value = ""; }} />
                          </div>
                          <input className="adm-in adm-pname" value={p.name} onChange={(e) => editProduct(p.id, { name: e.target.value })} />
                          <div className="adm-price">{priceIn(p.priceTableCents, (v) => editProduct(p.id, { priceTableCents: v }, true))}</div>
                          <div className="adm-price del">{priceIn(p.priceDeliveryCents, (v) => editProduct(p.id, { priceDeliveryCents: v }, true))}</div>
                          <div className="adm-price del" title="0 = ίδια με πακέτο" style={{ opacity: p.priceHomeCents ? 1 : 0.55 }}>{priceIn(p.priceHomeCents || 0, (v) => editProduct(p.id, { priceHomeCents: v || undefined }, true))}</div>
                          <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                            <select className="adm-in adm-only" title="Πού διατίθεται" value={p.only || ""} onChange={(e) => { const v = e.target.value; editProduct(p.id, { only: v || undefined }, true); toast(v === "table" ? `«${p.name}»: μόνο τραπέζι` : v === "pack" ? `«${p.name}»: μόνο πακέτο / online` : `«${p.name}»: παντού`); }}
                              style={{ width: "auto", padding: "4px 6px", fontSize: 12.5, background: p.only === "table" ? "#e8f0ff" : p.only === "pack" ? "#fff1e0" : undefined, color: p.only ? "#222" : undefined }}>
                              <option value="">Παντού</option><option value="table">🍽 Μόνο τραπέζι</option><option value="pack">🛍 Μόνο πακέτο</option>
                            </select>
                            {p.available && p.orderOff && <button className="adm-btn ghost sm" title="Είναι κλειστό μόνο για τις online παραγγελίες — πάτα για να ανοίξει" style={{ padding: "3px 8px", fontSize: 12, color: "#B5524A", borderColor: "#e8b4ae", whiteSpace: "nowrap" }} onClick={() => { editProduct(p.id, { orderOff: false }, true); toast(`✓ «${p.name}» διαθέσιμο και online`); }}>εκτός online ✕</button>}
                            <button className="adm-btn ghost icon" title="Καρτέλα είδους (τιμές, ΦΠΑ, χαρακτηρισμός…)" onClick={() => setCardId(p.id)}><Icon name="edit" size={15} /></button>
                            <Switch checked={p.available} onChange={(v) => { editProduct(p.id, { available: v }, true); toast(v ? `✓ «${p.name}» διαθέσιμο` : `«${p.name}» εκτός`); }} />
                            <button className="adm-btn ghost icon adm-mv" title="Πάνω" disabled={pi === 0 || !!filtered} onClick={() => moveProduct(p.id, -1)}><Icon name="up" size={15} /></button>
                            <button className="adm-btn ghost icon adm-mv" title="Κάτω" disabled={pi === products.length - 1 || !!filtered} onClick={() => moveProduct(p.id, 1)}><Icon name="down" size={15} /></button>
                            <button className="adm-btn danger icon" title="Διαγραφή" onClick={() => removeProduct(p.id)}><Icon name="trash" size={15} /></button>
                          </span>
                          {details && (
                            <div className="adm-prod-x">
                              <input className="adm-in" value={p.note || ""} onChange={(e) => editProduct(p.id, { note: e.target.value })} placeholder="Σημείωση / περιγραφή (ΕΛ)" />
                              <input className="adm-in" value={p.noteEn || ""} onChange={(e) => editProduct(p.id, { noteEn: e.target.value })} placeholder={"EN: " + (defaultEnglish("note", p.note) || "Description")} />
                              <input className="adm-in" value={p.nameEn || ""} onChange={(e) => editProduct(p.id, { nameEn: e.target.value })} placeholder={"EN όνομα: " + (defaultEnglish("product", p.name) || "English name")} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          <div className="adm-card" style={{ marginTop: 16 }}>
            <div className="adm-row">
              <input className="adm-in" style={{ flex: "1 1 220px" }} value={newCatName} onChange={(e) => setNewCatName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addCategory()} placeholder="Όνομα νέας κατηγορίας" />
              <button onClick={addCategory} className="adm-btn"><Icon name="plus" size={16} /> Κατηγορία</button>
            </div>
          </div>

          <div style={{ marginTop: 16 }}>
            <ExcelImport data={data} onApply={(n) => persist(n, true)} />
          </div>
  </>);

  return (
    <div className="adm">
      <Head><title>{cur[1]} — Διαχειριστικό Παπαχρήστου</title></Head>
      {cardId && data.products.find((x) => x.id === cardId) && (
        <ProductCard p={data.products.find((x) => x.id === cardId)} cats={data.categories} cfg={ordCfg} busyImg={busyImg} priceIn={priceIn}
          onEdit={(patch, now) => editProduct(cardId, patch, now)} onClose={() => setCardId(null)} onPickImage={onPickImage} />
      )}
      <Toasts />

      <aside className="adm-side">
        <div className="adm-prof">
          <span className="adm-ava"><img src="/katalogos/logo-dark.svg" alt="" /></span>
          <div style={{ minWidth: 0 }}>
            <b>ΠΑΠΑΧΡΗΣΤΟΣ</b>
            <small>Ψητοπωλείο · Τρίκαλα</small>
          </div>
        </div>

        {!posOnly && <div className="adm-scard">
          <div className="adm-scard-h">
            <span>ONLINE ΠΑΡΑΓΓΕΛΙΕΣ</span>
            <span className={"adm-dotchip " + ordState.tone}>● {ordState.short}</span>
          </div>
          <b>{newOrders > 0 ? `${newOrders} ${newOrders === 1 ? "νέα παραγγελία" : "νέες παραγγελίες"}` : "Καμία νέα παραγγελία"}</b>
          <small><Icon name="clock" size={13} /> {ordState.long}</small>
          <button className="adm-btn" onClick={() => { setOrdTab("board"); go("orders"); }}><Icon name="cart" size={15} /> Οθόνη παραγγελιών</button>
        </div>}

        <nav className="adm-nav">
          {SECS.filter(([sk]) => TABS_V.some((t) => t[4] === sk)).map(([sk, sl]) => (
            <div key={sk} className="adm-navsec">
              <div className="adm-navh">{sl}</div>
              {TABS_V.filter((t) => t[4] === sk).map(([k, label, icon]) => (
                <button key={k} className={tab === k ? "on" : ""} onClick={() => go(k)}>
                  <Icon name={icon} />{label}
                  {k === "home" && pending > 0 && <span className="adm-badge">{pending}</span>}
                  {k === "orders" && newOrders > 0 && <span className="adm-badge">{newOrders}</span>}
                </button>
              ))}
            </div>
          ))}
          {posOnly ? <div className="adm-navsec">
            <div className="adm-navh">Εφαρμογές POS</div>
            <a href="https://mobile.psitopoleiopapachristou.gr/" target="_blank" rel="noreferrer"><Icon name="apps" />Κινητό σερβιτόρου<Icon name="ext" size={13} style={{ marginLeft: "auto", opacity: 0.5 }} /></a>
            <a href="https://tameio.psitopoleiopapachristou.gr/" target="_blank" rel="noreferrer"><Icon name="receipt" />Ταμείο<Icon name="ext" size={13} style={{ marginLeft: "auto", opacity: 0.5 }} /></a>
            <a href="https://admin.psitopoleiopapachristou.gr/" target="_blank" rel="noreferrer"><Icon name="home" />Πλήρες διαχειριστικό<Icon name="ext" size={13} style={{ marginLeft: "auto", opacity: 0.5 }} /></a>
          </div> : <div className="adm-navsec">
            <div className="adm-navh">Δημόσιες σελίδες</div>
            <a href="/" target="_blank" rel="noreferrer"><Icon name="globe" />Ιστοσελίδα<Icon name="ext" size={13} style={{ marginLeft: "auto", opacity: 0.5 }} /></a>
            <a href="/menu" target="_blank" rel="noreferrer"><Icon name="qr" />Κατάλογος (QR)<Icon name="ext" size={13} style={{ marginLeft: "auto", opacity: 0.5 }} /></a>
            <a href="/paraggelia" target="_blank" rel="noreferrer"><Icon name="bag" />Παραγγελιοληψία<Icon name="ext" size={13} style={{ marginLeft: "auto", opacity: 0.5 }} /></a>
          </div>}
        </nav>

        <div className="adm-side-foot">
          <span className="adm-ver"><VersionTag /></span>
          <button onClick={logout}><Icon name="out" size={18} /> Αποσύνδεση</button>
        </div>
      </aside>

      <nav className="adm-mbar">
        {(TABS_V.length <= 5 ? TABS_V : TABS_V.filter((t) => MB.includes(t[0]))).map(([k, label, icon]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => go(k)}>
            <Icon name={icon} />{SHORT[k] || label.split(" ")[0]}
            {k === "home" && pending > 0 && <span className="adm-badge">{pending}</span>}
            {k === "orders" && newOrders > 0 && <span className="adm-badge">{newOrders}</span>}
          </button>
        ))}
        {TABS_V.length > 5 && <button className={more || !MB.includes(tab) ? "on" : ""} onClick={() => setMore(true)}><Icon name="apps" />Όλα</button>}
      </nav>
      {more && (
        <div className="adm-more" onClick={() => setMore(false)}>
          <div className="adm-more-in" onClick={(e) => e.stopPropagation()}>
            <div className="adm-more-h"><b>Μενού</b><button onClick={() => setMore(false)}>✕</button></div>
            {SECS.filter(([sk]) => TABS_V.some((t) => t[4] === sk)).map(([sk, sl]) => (
              <div key={sk} className="adm-more-sec"><div className="adm-more-t">{sl}</div>
                <div className="adm-more-g">{TABS_V.filter((t) => t[4] === sk).map(([k, label, icon]) => (
                  <button key={k} className={tab === k ? "on" : ""} onClick={() => { setMore(false); go(k); }}><Icon name={icon} size={22} /><span>{label}</span>
                    {k === "orders" && newOrders > 0 && <i className="adm-badge">{newOrders}</i>}</button>
                ))}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <header className="adm-head">
        <div style={{ minWidth: 0 }}>
          <h1>{cur[1]}</h1>
          <p>{cur[3]}</p>
        </div>
        <div className="adm-chips">
          {tab === "menu" && <SaveBadge state={saveState} />}
          <span className="adm-chip adm-mv"><Icon name="store" size={16} /> ΨΗΤΟΠΩΛΕΙΟ ΠΑΠΑΧΡΗΣΤΟΥ - ΤΡΙΚΑΛΑ</span>
          <button className={"adm-chip " + ordState.tone} onClick={() => { setOrdTab("board"); go("orders"); }}>● {ordState.chip}</button>
          <button className="adm-btn ghost sm adm-monly" onClick={logout}>Αποσύνδεση</button>
        </div>
      </header>

      <main className="adm-main">
        {newOrders > 0 && tab !== "orders" && (
          <button className="adm-ring" onClick={() => { setOrdTab("board"); go("orders"); }}>
            🔔 {newOrders === 1 ? "Νέα παραγγελία" : `${newOrders} νέες παραγγελίες`} — πάτα για αποδοχή
          </button>
        )}
        {soundOn && locked && (
          <button className="adm-ring warn" onClick={() => { unlockAudio(); setTimeout(() => setLocked(audioLocked()), 300); }}>
            🔇 Πάτα εδώ για να ενεργοποιηθεί ο ήχος των παραγγελιών (ο browser τον μπλοκάρει μέχρι το πρώτο κλικ)
          </button>
        )}
        {tab === "home" && (
          <div className="adm-quick">
            {QUICK.filter(([k]) => TABS_V.some((t) => t[0] === k)).map(([k, ic, l, c]) => <button key={k} style={{ "--qc": c }} onClick={() => go(k)}><i>{ic}</i><span>{l}</span>{k === "orders" && newOrders > 0 && <em>{newOrders}</em>}</button>)}
            {QUICK_EXT.map(([h, ic, l]) => <a key={h} className="ext" href={h} target="_blank" rel="noreferrer"><i>{ic}</i><span>{l}</span></a>)}
          </div>
        )}
        {tab === "home" && <Dashboard go={go} onPending={setPending} />}
        {tab === "orders" && (
          <>
            <div className="adm-seg-wrap" style={{ marginBottom: 16 }}><div className="adm-seg">
              <button className={ordTab === "board" ? "on" : ""} onClick={() => setOrdTab("board")}>Οθόνη παραγγελιών</button>
              <button className={ordTab === "history" ? "on" : ""} onClick={() => setOrdTab("history")}>Ιστορικό</button>
              <button className={ordTab === "avail" ? "on" : ""} onClick={() => setOrdTab("avail")}>Διαθεσιμότητα προϊόντων</button>
              <button className={ordTab === "settings" ? "on" : ""} onClick={() => setOrdTab("settings")}>Ρυθμίσεις</button>
            </div></div>
            {ordTab === "board" && <OrdersBoard onNew={setNewOrders} />}
            {ordTab === "history" && <OrdersHistory />}
            {ordTab === "avail" && <OrderAvailability />}
            {ordTab === "settings" && <OrderSettings />}
          </>
        )}
        {tab === "customers" && <Customers />}
        {tab === "site" && <SiteEditor />}
        {tab === "res" && <ResSettings />}
        {tab === "stats" && <Sales />}
        {tab === "hub" && <StatsHub />}
        {tab === "fc" && <Forecast />}
        {tab === "tbl" && <TableStats />}
        {tab === "receipts" && <Receipts />}
        {tab === "day" && <DayReport call={dayCall} />}
        {tab === "backup" && <Backups />}
        {tab === "log" && <AuditLog />}
        {tab === "users" && <Users />}
        {tab === "apps" && <><PhoneApp /><Apps /></>}
        {tab === "pos" && <PosSettings itemsView={menuView} />}
        {tab.startsWith("pos:") && <PosSettings key={tab} itemsView={menuView} sub={tab.slice(4)} />}
        {tab === "phome" && (
          <>
            <div className="adm-quick">
              {POS_QUICK.map(([k, ic, l, c]) => <button key={k} style={{ "--qc": c }} onClick={() => go(k)}><i>{ic}</i><span>{l}</span></button>)}
            </div>
            <div className="adm-quick">
              {QUICK_EXT.map(([h, ic, l]) => <a key={h} className="ext" href={h} target="_blank" rel="noreferrer"><i>{ic}</i><span>{l}</span></a>)}
            </div>
            <PosSettings key="phome" itemsView={menuView} sub="status" />
          </>
        )}

        {tab === "menu" && menuView()}
      </main>
    </div>
  );
}

function Centered({ children }) {
  return <div className="adm" style={{ display: "flex", alignItems: "center", justifyContent: "center", opacity: 0.75 }}>{children}</div>;
}

function SaveBadge({ state }) {
  const map = {
    pending: { text: "● Αλλαγές…", cls: "warn" },
    saving: { text: "Αποθήκευση…", cls: "warn" },
    saved: { text: "✓ Αποθηκεύτηκαν όλα", cls: "ok" },
    error: { text: "✕ Απέτυχε η αποθήκευση", cls: "bad" },
  };
  const cfg = map[state];
  if (!cfg) return <span className="adm-pill ok">✓ Αποθήκευση αυτόματα</span>;
  return <span className={"adm-pill " + cfg.cls}>{cfg.text}</span>;
}
