// Παραμετρικές λειτουργίες POS (Διαχειριστικό → POS → 🎛 Λειτουργίες). Αποθηκεύονται στο order settings → pos.features.
export const PLATFORM_DEFAULTS = [
  { id: "wolt", label: "WOLT", color: "#00a3e0", on: true },
  { id: "efood", label: "EFOOD", color: "#e2001a", on: true },
  { id: "box", label: "BOX", color: "#f59e0b", on: true },
];
export const FEATURE_DEFAULTS = {
  // Κουζίνα / KDS
  kds_enabled: true, kds_button: true, kds_hours: 14, kds_hide_closed: true,
  ready_notify: true, ready_window_min: 15, ready_poll_sec: 8, ready_vibrate: true,
  fire_enabled: true,
  // Άτομα τραπεζιού κατά το άνοιγμα (+ αυτόματο είδος ανά άτομο, π.χ. ψωμί)
  covers_ask: true, cover_item: "", cover_per_person: 1, covers_max: 20,
  // Εμφάνιση έξτρα: inline (κάτω από το είδος) | modal (αναδυόμενο) · στυλ: chips | big | list | compact
  extras_view: "inline", extras_style: "chips",
  // Χρώματα τραπεζιών: traffic (πράσινο ελεύθερο / κόκκινο κατειλημμένο / κίτρινο εκκρεμές ΔΕΠΑ) | classic
  table_colors: "traffic", depa_wait_sec: 8,
  // Κινητό: σειρές κατηγοριών (1–3), αναζήτηση ως κουμπί 🔍
  m_cat_rows: 2,
  // Τροποποιητές έξτρα (Χωρίς / Λίγο / Πολύ / Στο πλάι): τυπώνονται π.χ. «Χωρίς λεμόνι» · δωρεάν = χωρίς χρέωση
  xmods_enabled: true, xmods: ["Χωρίς", "Λίγο", "Πολύ", "Στο πλάι"], xmods_free: ["Χωρίς", "Λίγο"],
  // Θέμα για όλες τις συσκευές ("" = κάθε συσκευή διαλέγει)
  xqty_enabled: true, xchips_v2: true, xsort_usage: true,
  force_theme: "proany",
  // Τελείωσε (86)
  soldout_enabled: true, soldout_reset_nightly: true,
  // Είδη πριν την αποστολή
  line_edit: true, discounts: [10, 20, 50], comp_enabled: true, price_reason_required: true,
  // Κρατήσεις στο POS
  res_enabled: true, res_ask_min: 90, res_show_after_min: 90, res_late_min: 15,
  // Πλατφόρμες
  platforms_enabled: true, platforms: PLATFORM_DEFAULTS, platform_inbox_hours: 4, platform_poll_sec: 15,
  // Ταμείο / μετρητά σερβιτόρων
  waiter_cash: true, drawer_count: true,
  // Παρακολούθηση
  health_enabled: true, health_mail: true, health_bar: true, health_mail_every_min: 30, health_mail_to: "",
  health_open_from: 11, health_open_to: 2,
  agent_down_min: 3, print_stuck_min: 2, print_err_count: 3, nf_min: 3, pay_pending_min: 5, long_table_h: 5, backup_max_h: 30,
  backup_verify: true, backup_verify_mail: true,
  // Ενημέρωση εφαρμογής
  update_banner: true,
};
const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
export function features(pos) {
  const raw = (pos && pos.features) || {};
  const F = { ...FEATURE_DEFAULTS, ...raw };
  for (const [k, d] of Object.entries(FEATURE_DEFAULTS)) {
    if (typeof d === "boolean") F[k] = raw[k] === undefined ? d : !!raw[k];
    else if (typeof d === "number") F[k] = num(raw[k], d, 0, 10000);
  }
  F.discounts = (Array.isArray(raw.discounts) ? raw.discounts : FEATURE_DEFAULTS.discounts).map(Number).filter((n) => n > 0 && n <= 100).slice(0, 6);
  const plat = Array.isArray(raw.platforms) && raw.platforms.length ? raw.platforms : PLATFORM_DEFAULTS;
  F.platforms = plat.map((p) => ({ id: String(p.id || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16), label: String(p.label || p.id || "").toUpperCase().slice(0, 16), color: /^#[0-9a-f]{3,8}$/i.test(p.color || "") ? p.color : "#0369a1", on: p.on !== false })).filter((p) => p.id);
  F.health_mail_to = String(raw.health_mail_to || "").trim();
  F.cover_item = String(raw.cover_item || "");
  F.extras_view = raw.extras_view === "modal" ? "modal" : "inline";
  F.extras_style = ["chips", "big", "list", "compact"].includes(raw.extras_style) ? raw.extras_style : "chips";
  F.force_theme = typeof raw.force_theme === "string" ? raw.force_theme.replace(/[^a-z]/g, "").slice(0, 16) : "proany";
  const L = (v, d) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : d).map((x) => String(x).trim().slice(0, 20)).filter(Boolean).slice(0, 8);
  F.xmods = L(raw.xmods, ["Χωρίς", "Λίγο", "Πολύ", "Στο πλάι"]);
  F.xmods_free = L(raw.xmods_free, ["Χωρίς", "Λίγο"]);
  F.m_cat_rows = Math.max(1, Math.min(3, Number(raw.m_cat_rows ?? 2) || 2));
  F.table_colors = raw.table_colors === "classic" ? "classic" : "traffic";
  F.depa_wait_sec = Math.max(0, Math.min(120, Number(raw.depa_wait_sec ?? 8) || 0));
  return F;
}

// ---- Τροποποιητές έξτρα: η επιλογή κρατιέται ως "Χωρίς|optId" ----
export const xSplit = (v) => { const s = String(v); const i = s.indexOf("|"); return i < 0 ? { mod: null, id: s } : { mod: s.slice(0, i), id: s.slice(i + 1) }; };
export const xName = (mod, name) => (mod ? mod + " " + String(name || "").charAt(0).toLocaleLowerCase("el") + String(name || "").slice(1) : name);
export const xPrice = (mod, cents, F) => (mod && ((F && F.xmods_free) || ["Χωρίς", "Λίγο"]).includes(mod) ? 0 : cents || 0);
