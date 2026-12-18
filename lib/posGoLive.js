// Μετάβαση του ταμείου (POS) από το δοκιμαστικό (staging) στον ΠΡΑΓΜΑΤΙΚΟ λογαριασμό Wrapp.
// Ελέγχει ό,τι χρειάζεται ΠΡΙΝ εκδοθεί το πρώτο νόμιμο παραστατικό· δεν εκδίδει τίποτα.
import { db, getOrderSettings } from "./orders";
import { liveCall, liveCredsOk } from "./wrappPos";
import { wrappConfigured } from "./wrapp";

const TYPES = { "8.6": "Δελτία παραγγελίας εστίασης (ΔΕΠΑ)", "11.1": "Αποδείξεις λιανικής (ΑΛΠ)", "11.4": "Πιστωτικά λιανικής", "1.1": "Τιμολόγια πώλησης" };
export const LIVE_KEYS = { "8.6": "book_86", "11.1": "book_111", "11.4": "book_114", "1.1": "book_11" };

export async function liveBooks() {
  const list = await liveCall("/billing_books");
  return (Array.isArray(list) ? list : []).map((b) => ({ id: b.id, name: b.name, series: b.series, type: b.invoice_type_code, number: b.number }));
}
export async function liveDevices() {
  const j = await liveCall("/pos_devices");
  return (Array.isArray(j) ? j : j.data || j.pos_devices || []).map((d) => ({ id: d.id, name: d.name, terminal_id: d.terminal_id, merchant_id: d.merchant_id, pos_type: d.pos_type }));
}

export async function goLiveCheck() {
  const cfg = await getOrderSettings();
  const pos = cfg.pos || {};
  const lc = pos.live_cfg || {};
  const items = []; // { key, ok, level: "block"|"warn"|"info", text }
  const add = (key, ok, text, level = "block") => items.push({ key, ok: !!ok, level: ok ? "ok" : level, text });
  let books = [], devices = [], loginErr = null;

  add("creds", liveCredsOk(), liveCredsOk() ? "Κλειδιά του πραγματικού λογαριασμού Wrapp (WRAPP_LIVE_*) υπάρχουν στο Vercel." : "Λείπουν τα WRAPP_LIVE_API_KEY / WRAPP_LIVE_EMAIL στο Vercel.");
  if (liveCredsOk()) {
    try { books = await liveBooks(); } catch (e) { loginErr = e.message; }
    add("login", !loginErr, loginErr ? "Σύνδεση στον πραγματικό λογαριασμό Wrapp απέτυχε: " + loginErr : "Σύνδεση στον πραγματικό λογαριασμό Wrapp: OK.");
    if (!loginErr) { try { devices = await liveDevices(); } catch {} }
  }
  // Μπλοκ: πρέπει να είναι ΔΙΚΑ ΤΟΥ ταμείου (όχι του FastOrder, όχι του site)
  const siteBooks = new Set([cfg.wrapp_book_id_live, cfg.wrapp_inv_book_live].filter(Boolean).map(String));
  for (const [t, k] of Object.entries(LIVE_KEYS)) {
    const id = lc[k];
    const b = books.find((x) => String(x.id) === String(id));
    const need = t !== "1.1" || true;
    if (!id) add("book_" + t, false, `Μπλοκ ${t} (${TYPES[t]}) του ταμείου: δεν έχει οριστεί.`, need ? "block" : "warn");
    else if (!b) add("book_" + t, false, `Μπλοκ ${t}: το επιλεγμένο μπλοκ δεν βρέθηκε στον πραγματικό λογαριασμό.`);
    else if (b.type !== t) add("book_" + t, false, `Μπλοκ ${t}: το επιλεγμένο «${b.name}» είναι τύπου ${b.type}.`);
    else if (siteBooks.has(String(b.id))) add("book_" + t, false, `Μπλοκ ${t}: το «${b.name}» το χρησιμοποιεί ήδη το site — το ταμείο θέλει δική του σειρά.`);
    else add("book_" + t, true, `Μπλοκ ${t}: «${b.name}» σειρά ${b.series || "—"} (τελευταίος αριθμός ${b.number ?? "—"}).`);
  }
  const ser = Object.values(LIVE_KEYS).map((k) => books.find((x) => String(x.id) === String(lc[k]))).filter(Boolean);
  const dup = ser.length !== new Set(ser.map((b) => b.id)).size;
  if (dup) add("book_dup", false, "Το ίδιο μπλοκ έχει οριστεί σε δύο τύπους.");
  // Τερματικό καρτών (POS–ταμειακή διασύνδεση)
  const dev = devices.find((x) => String(x.id) === String(lc.card_device));
  if (!lc.card_device) add("device", false, "Τερματικό Viva στον πραγματικό λογαριασμό: δεν έχει οριστεί — η «Κάρτα» θα καταγράφεται χωρίς αποστολή ποσού στο τερματικό (ΔΕΝ επιτρέπεται για πληρωμές με κάρτα στο ταμείο).", "warn");
  else if (!dev) add("device", false, "Το επιλεγμένο τερματικό δεν βρέθηκε στον πραγματικό λογαριασμό Wrapp.");
  else add("device", true, `Τερματικό: ${dev.name} · Terminal ${dev.terminal_id}`);
  // Καθαρή εκκίνηση: κανένα ανοιχτό τραπέζι/παραγγελία με δοκιμαστικά δελτία
  const s = await db();
  const { data: carts } = await s.from("pos_carts").select("label,items,pending");
  const withSent = (carts || []).filter((c) => (c.items || []).some((l) => l.status === "sent") || c.pending);
  add("carts", !withSent.length, withSent.length ? `Υπάρχουν ${withSent.length} ανοιχτά τραπέζια/παραγγελίες με δοκιμαστικά δελτία (${withSent.slice(0, 5).map((c) => c.label).join(", ")}) — εξόφλησέ τα ή ακύρωσέ τα πριν τη μετάβαση.` : "Κανένα ανοιχτό τραπέζι με δοκιμαστικά δελτία.");
  // Ζ: να κλείσει η μέρα των δοκιμών πριν ξεκινήσουν τα πραγματικά (αλλιώς το Ζ θα ανακατέψει δοκιμαστικά + πραγματικά)
  if (!pos.live) {
    const { data: zz } = await s.from("menu").select("data").eq("id", "pos_z").maybeSingle();
    const lastZ = (zz && zz.data && zz.data.last_at) || "1970-01-01T00:00:00Z";
    const { count } = await s.from("pos_receipts").select("id", { count: "exact", head: true }).gt("created_at", lastZ);
    add("z", !count, count ? `Υπάρχουν ${count} δοκιμαστικές αποδείξεις μετά το τελευταίο Ζ — κάνε Ζ (κλείσιμο ημέρας) ώστε το πρώτο πραγματικό Ζ να έχει μόνο πραγματικά.` : "Δεν υπάρχουν αποδείξεις μετά το τελευταίο Ζ.", "warn");
  }
  // Στοιχεία εκδότη στην απόδειξη
  const is = pos.issuer || {};
  const miss = ["name", "afm", "doy", "address"].filter((k) => !String(is[k] || "").trim());
  add("issuer", !miss.length, miss.length ? "Στοιχεία εκδότη (Φορολογικά παραστατικά) λείπουν: " + miss.join(", ") : `Εκδότης: ${is.name} · ΑΦΜ ${is.afm} · ΔΟΥ ${is.doy}`);
  // Εκτυπώσεις
  const { data: ag } = await s.from("menu").select("data").eq("id", "pos_agent").maybeSingle();
  const seen = ag && ag.data && ag.data.seen;
  const agoMin = seen ? Math.round((Date.now() - new Date(seen).getTime()) / 60000) : null;
  add("agent", agoMin !== null && agoMin < 10, agoMin === null ? "Το PapaPrint δεν έχει επικοινωνήσει ποτέ." : agoMin < 10 ? `PapaPrint σε λειτουργία (πριν ${agoMin}′).` : `PapaPrint εκτός εδώ και ${agoMin}′.`, "warn");
  // Site: ήδη live;
  add("site", !!cfg.wrapp_live || cfg.receipt_provider === "viva", cfg.wrapp_live || cfg.receipt_provider === "viva" ? "Online αποδείξεις site: ήδη σε πραγματικό λογαριασμό." : "Οι αποδείξεις του site είναι ακόμα σε δοκιμαστικό.", "warn");
  if (cfg.wrapp_live && !cfg.wrapp_inv_book_live) add("site_inv", false, "Τιμολόγια site (live): δεν έχει οριστεί μπλοκ 1.1 — θα έπαιρνε το πρώτο 1.1 του λογαριασμού (ίσως του FastOrder).", "warn");
  const blocking = items.filter((i) => i.level === "block");
  return { ready: !blocking.length, live: !!pos.live, items, books, devices, live_cfg: lc, types: TYPES };
}
