// Online παραγγελιοληψία: ρυθμίσεις, υπολογισμοί, βάση (πίνακες shop_orders, shop_customers).
// Οι ρυθμίσεις αποθηκεύονται στον πίνακα menu, γραμμή "orders" (αλλάζουν από το διαχειριστικό).
import crypto from "crypto";
import { athensNow, periodsFor, fromMin, addDays } from "./booking";

export const ORDER_DEFAULTS = {
  enabled: false,             // ανοιχτές online παραγγελίες
  pickup: true,               // παραλαβή από το κατάστημα
  delivery: true,             // διανομή
  card: true,                 // πληρωμή με κάρτα (Viva)
  cash: true,                 // πληρωμή με μετρητά
  zones: [                    // περιοχές διανομής
    { name: "Κέντρο Τρικάλων", fee_cents: 0, min_cents: 1000 },
  ],
  pickup_min_cents: 0,        // ελάχιστη παραγγελία για παραλαβή
  prep_min: 25,               // χρόνος ετοιμασίας (λεπτά) για παραλαβή
  delivery_time_min: 45,      // χρόνος για διανομή (λεπτά)
  last_before_close_min: 30,  // τελευταία παραγγελία τόσα λεπτά πριν κλείσει
  allow_schedule: true,       // ο πελάτης μπορεί να διαλέξει ώρα αργότερα σήμερα
  paused_until: null,         // προσωρινή παύση (ISO) — π.χ. πολύ φόρτο
  print_by_category: false,   // δελτίο παραγγελίας: είδη χωρισμένα ανά κατηγορία
  auto_print: true,           // αυτόματη εκτύπωση νέας παραγγελίας στην οθόνη παραγγελιών
  deliveryman_auto: false,    // αποστολή στο DeliveryMan αυτόματα με την αποδοχή μιας διανομής
  // στοιχεία εκδότη που τυπώνονται στην απόδειξη (όπως στις αποδείξεις του ταμείου)
  biz_brand: "ΠΑΠΑΧΡΗΣΤΟΥ",
  biz_tagline: "ΠΑΡΑΔΟΣΙΑΚΟ ΨΗΤΟΠΩΛΕΙΟ",
  biz_name: "ΠΑΠΑΧΡΗΣΤΟΣ ΓΕΩΡΓΙΟΣ",
  biz_activity: "ΨΗΤΟΠΩΛΕΙΟ",
  biz_address: "ΧΑΤΖΗΠΕΤΡΟΥ 12, ΤΡΙΚΑΛΑ",
  biz_doy: "ΔΟΥ ΤΡΙΚΑΛΩΝ",
  biz_phone: "2431600753",
  receipt_provider: "wrapp",  // ποιος πάροχος κόβει τις αποδείξεις του site: "wrapp" ή "viva"
  afm: "132811457",           // ΑΦΜ επιχείρησης (για το Viva Fiscal)
  viva_series: "ΑΛΠ-WEB",     // σειρά αποδείξεων του site στο Viva Fiscal
  viva_start: 1,              // πρώτος αριθμός της σειράς
  wrapp_auto: false,          // αυτόματη απόδειξη (Wrapp) όταν φεύγει η διανομή / παραδίδεται η παραλαβή
  wrapp_book_id: "",          // μπλοκ 11.1 της Wrapp για τις online παραγγελίες
  wrapp_email_customer: true, // αποστολή της απόδειξης με email στον πελάτη (αν έδωσε email)
  vat_default: 13,            // ΦΠΑ % για φαγητό (εστίαση)
  vat_by_category: {},        // { categoryId: 24 } π.χ. μπύρες/κρασί
  vat_fee: 24,                // ΦΠΑ % στα έξοδα αποστολής
  vat_cat: {},                // { categoryId: { table: 24, pack: 13 } } — επιτόπια / πακέτο
  class_cat: {},              // { categoryId: { cat: "category1_1", type: "E3_561_003" } }
  fee_class_cat: "category1_3", fee_class_type: "E3_561_003", // χαρακτηρισμός εξόδων αποστολής
  note: "",                   // μήνυμα πάνω από την παραγγελία (ΕΛ)
  note_en: "",
};

export function orderCfg(saved) {
  const c = { ...ORDER_DEFAULTS, ...(saved || {}) };
  if (!Array.isArray(c.zones)) c.zones = ORDER_DEFAULTS.zones;
  return c;
}

export const STATUS_LABEL = {
  awaiting_payment: "Αναμονή πληρωμής",
  new: "Νέα",
  accepted: "Σε ετοιμασία",
  ready: "Έτοιμη",
  out: "Στον δρόμο",
  done: "Ολοκληρώθηκε",
  cancelled: "Ακυρώθηκε",
};
export const STATUS_LABEL_EN = {
  awaiting_payment: "Awaiting payment", new: "Received", accepted: "Being prepared", ready: "Ready",
  out: "On the way", done: "Completed", cancelled: "Cancelled",
};

export function normPhone(p) {
  let d = String(p || "").replace(/[^\d+]/g, "");
  if (d.startsWith("+30")) d = d.slice(3);
  else if (d.startsWith("0030")) d = d.slice(4);
  return d.replace(/\D/g, "");
}
export function validPhone(p) { return /^(69\d{8}|2\d{9})$/.test(normPhone(p)); }

// Είναι ανοιχτές τώρα οι παραγγελίες; Ποιες ώρες μπορεί να διαλέξει σήμερα;
export function orderWindow(cfg, resSettings, closures, now = athensNow()) {
  if (!cfg.enabled) return { open: false, reason: "off", slots: [] };
  if (cfg.paused_until && new Date(cfg.paused_until) > new Date()) return { open: false, reason: "paused", slots: [], until: cfg.paused_until };
  const periods = periodsFor(resSettings || {}, now.date, closures);
  // και τα «μετά τα μεσάνυχτα» της χθεσινής βάρδιας
  const yPeriods = periodsFor(resSettings || {}, addDays(now.date, -1), closures).filter((p) => p.end > 1440).map((p) => ({ start: 0, end: p.end - 1440 }));
  const all = [...yPeriods, ...periods];
  const cur = all.find((p) => now.min >= p.start && now.min < p.end - cfg.last_before_close_min);
  const slots = [];
  if (cfg.allow_schedule) {
    for (const p of all) {
      const first = Math.max(p.start, now.min + Math.max(cfg.prep_min, 30));
      for (let m = Math.ceil(first / 15) * 15; m <= p.end - cfg.last_before_close_min; m += 15) slots.push(fromMin(m));
    }
  }
  if (cur) return { open: true, slots };
  const next = all.find((p) => p.start > now.min);
  return { open: false, reason: "closed", slots, opensAt: next ? fromMin(next.start) : null };
}

// Τελικό ποσό — πάντα από τις ΔΙΚΕΣ ΜΑΣ τιμές, ποτέ από τον browser
export function priceOrder(menu, reqItems, cfg, method, zoneName) {
  const lines = [];
  let subtotal = 0;
  for (const it of reqItems || []) {
    const p = menu.products.find((x) => x.id === it.id);
    if (!p) throw new Error("Κάποιο προϊόν δεν υπάρχει πια στον κατάλογο. Ανανέωσε τη σελίδα.");
    if (p.only === "table") throw new Error(`Το «${p.name}» σερβίρεται μόνο στο τραπέζι.`);
    if (p.posOnly) throw new Error(`Το «${p.name}» δεν διατίθεται online.`);
    if (!p.available || p.orderOff || (menu.categories || []).some((c) => c.id === p.categoryId && c.off)) throw new Error(`Το «${p.name}» δεν είναι διαθέσιμο αυτή τη στιγμή.`);
    const qty = Math.max(1, Math.min(50, parseInt(it.qty, 10) || 1));
    // delivery: δική του τιμή αν οριστεί (priceHomeCents), αλλιώς ίδια με πακέτο
    const unit = (method === "delivery" && p.priceHomeCents > 0 ? p.priceHomeCents : p.priceDeliveryCents) || 0;
    const note = String(it.note || "").slice(0, 120);
    lines.push({ id: p.id, name: p.name, qty, unit_cents: unit, total_cents: unit * qty, ...(note ? { note } : {}) });
    subtotal += unit * qty;
  }
  if (!lines.length) throw new Error("Το καλάθι είναι άδειο.");
  let fee = 0, min = cfg.pickup_min_cents || 0, zone = null;
  if (method === "delivery") {
    zone = (cfg.zones || []).find((z) => z.name === zoneName);
    if (!zone) throw new Error("Διάλεξε περιοχή διανομής.");
    fee = zone.fee_cents || 0;
    if (zone.free_above_cents && subtotal >= zone.free_above_cents) fee = 0;
    min = zone.min_cents || 0;
  }
  if (subtotal < min) throw new Error(`Η ελάχιστη παραγγελία είναι ${(min / 100).toFixed(2).replace(".", ",")} €.`);
  return { lines, subtotal, fee, total: subtotal + fee, zone };
}

// ---- Λογαριασμοί πελατών (email + κωδικός, χωρίς εξωτερική υπηρεσία) ----
export function hashPw(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  const h = crypto.scryptSync(String(pw), salt, 32).toString("hex");
  return `${salt}:${h}`;
}
export function checkPw(pw, stored) {
  if (!stored) return false;
  const [salt, h] = stored.split(":");
  const x = crypto.scryptSync(String(pw), salt, 32).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(x, "hex"), Buffer.from(h, "hex"));
}
function secret() {
  return crypto.createHash("sha256").update(String(process.env.SUPABASE_SERVICE_ROLE_KEY || "") + "::cust::" + String(process.env.ADMIN_PASSWORD || "")).digest();
}
export function custToken(id) {
  const sig = crypto.createHmac("sha256", secret()).update(id).digest("base64url");
  return `${id}.${sig}`;
}
export function custFromReq(req) {
  const m = (req.headers.cookie || "").match(/(?:^|;\s*)cust=([^;]+)/);
  if (!m) return null;
  const [id, sig] = decodeURIComponent(m[1]).split(".");
  if (!id || !sig) return null;
  const good = crypto.createHmac("sha256", secret()).update(id).digest("base64url");
  const a = Buffer.from(good), b = Buffer.from(sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? id : null;
}
export function custCookie(id) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return id
    ? `cust=${encodeURIComponent(custToken(id))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 180}${secure}`
    : `cust=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

// ---- Βάση ----
export async function db() {
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export async function getOrderSettings() {
  const s = await db();
  const { data, error } = await s.from("menu").select("data").eq("id", "orders").maybeSingle();
  if (error) throw new Error(error.message);
  return orderCfg(data && data.data);
}
export async function saveOrderSettings(cfg) {
  const s = await db();
  const { error } = await s.from("menu").upsert({ id: "orders", data: orderCfg(cfg), updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

export async function newCode() {
  const s = await db();
  // αύξων αριθμός ημέρας (ξεκινά από 1 κάθε μέρα, κοινός με το POS)
  try { const r = await s.rpc("next_day_no", { p_name: "orders" }); if (!r.error && r.data) return String(r.data); } catch {}
  for (let i = 0; i < 8; i++) {
    const code = String(1000 + crypto.randomInt(9000));
    const { data } = await s.from("shop_orders").select("id").eq("code", code).gte("created_at", new Date(Date.now() - 3 * 864e5).toISOString()).maybeSingle();
    if (!data) {
      const { data: old } = await s.from("shop_orders").select("id").eq("code", code).maybeSingle();
      return old ? code + crypto.randomInt(10) : code;
    }
  }
  return String(Date.now()).slice(-6);
}

// Βρίσκει ή φτιάχνει πελάτη με βάση το τηλέφωνο (ή τον συνδεδεμένο λογαριασμό)
export async function upsertCustomer({ customerId, phone, name, email, address }) {
  const s = await db();
  let cust = null;
  if (customerId) cust = (await s.from("shop_customers").select("*").eq("id", customerId).maybeSingle()).data;
  if (!cust) cust = (await s.from("shop_customers").select("*").eq("phone", phone).maybeSingle()).data;
  const addAddr = (list) => {
    if (!address || !address.street) return list || [];
    const key = (a) => `${(a.street || "").trim().toLowerCase()}|${(a.number || "").trim()}|${a.area || ""}`;
    const rest = (list || []).filter((a) => key(a) !== key(address));
    return [address, ...rest].slice(0, 5);
  };
  if (cust) {
    const patch = { name: name || cust.name, addresses: addAddr(cust.addresses) };
    if (email && !cust.pw_hash) patch.email = email;
    if (!cust.pw_hash && phone && phone !== cust.phone) {
      const other = (await s.from("shop_customers").select("id").eq("phone", phone).maybeSingle()).data;
      if (!other) patch.phone = phone;
    }
    await s.from("shop_customers").update(patch).eq("id", cust.id);
    return cust.id;
  }
  const { data, error } = await s.from("shop_customers").insert({ phone, name, email: email || null, addresses: addAddr([]) }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}

export async function insertOrder(row) {
  const s = await db();
  const { data, error } = await s.from("shop_orders").insert(row).select("*").single();
  if (error) throw new Error(error.message);
  return data;
}
export async function getOrder(by) {
  const s = await db();
  let q = s.from("shop_orders").select("*");
  if (by.id) q = q.eq("id", by.id);
  else if (by.viva) q = q.eq("viva_order_code", String(by.viva));
  else if (by.code) q = q.eq("code", by.code);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}
export async function updateOrder(id, patch) {
  const s = await db();
  const { data, error } = await s.from("shop_orders").update(patch).eq("id", id).select("*").single();
  if (error) throw new Error(error.message);
  return data;
}
// Μετρητές πελάτη όταν μια παραγγελία γίνει «ενεργή» (πληρώθηκε ή είναι μετρητά)
export async function bumpCustomer(customerId, totalCents) {
  if (!customerId) return;
  const s = await db();
  const { data } = await s.from("shop_customers").select("orders_count,total_cents").eq("id", customerId).maybeSingle();
  if (!data) return;
  await s.from("shop_customers").update({ orders_count: (data.orders_count || 0) + 1, total_cents: (data.total_cents || 0) + totalCents, last_order_at: new Date().toISOString() }).eq("id", customerId);
}
export async function listOrders({ sinceIso, statuses, customerId, limit = 200 }) {
  const s = await db();
  let q = s.from("shop_orders").select("*").order("created_at", { ascending: false }).limit(limit);
  if (sinceIso) q = q.gte("created_at", sinceIso);
  if (statuses) q = q.in("status", statuses);
  if (customerId) q = q.eq("customer_id", customerId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data || [];
}
export async function getCustomer(id) {
  const s = await db();
  const { data, error } = await s.from("shop_customers").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}
export async function findCustomerByEmail(email) {
  const s = await db();
  const { data, error } = await s.from("shop_customers").select("*").ilike("email", String(email).trim().replace(/[\\%_]/g, "\\$&")) /* χωρίς μπαλαντέρ % _ */.not("pw_hash", "is", null).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}
export async function findCustomerByPhone(phone) {
  const s = await db();
  const { data } = await s.from("shop_customers").select("*").eq("phone", phone).maybeSingle();
  return data;
}
export async function updateCustomer(id, patch) {
  const s = await db();
  const { error } = await s.from("shop_customers").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
}
export async function createCustomer(row) {
  const s = await db();
  const { data, error } = await s.from("shop_customers").insert(row).select("*").single();
  if (error) throw new Error(error.message);
  return data;
}
export async function listCustomers({ q, limit = 200 }) {
  const s = await db();
  let qq = s.from("shop_customers").select("id,phone,name,email,pw_hash,addresses,notes,orders_count,total_cents,last_order_at,created_at").order("last_order_at", { ascending: false, nullsFirst: false }).limit(limit);
  if (q) {
    const t = String(q).replace(/[%,()]/g, " ").trim();
    qq = qq.or(`name.ilike.%${t}%,phone.ilike.%${t}%,email.ilike.%${t}%`);
  }
  const { data, error } = await qq;
  if (error) throw new Error(error.message);
  return (data || []).map(({ pw_hash, ...c }) => ({ ...c, has_account: !!pw_hash }));
}

// Τι βλέπει ο πελάτης για την παραγγελία του
export function publicOrder(o) {
  return {
    id: o.id, code: o.code, created_at: o.created_at, status: o.status, method: o.method, payment: o.payment, paid: o.paid,
    name: o.name, address: o.address, items: o.items, subtotal_cents: o.subtotal_cents, delivery_fee_cents: o.delivery_fee_cents,
    total_cents: o.total_cents, eta_min: o.eta_min, accepted_at: o.accepted_at, wanted_at: o.wanted_at, notes: o.notes,
    receipt_url: o.receipt && o.receipt.url ? o.receipt.url : null,
  };
}
