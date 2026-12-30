import fs from "fs";
import path from "path";

const LOCAL_PATH = path.join(process.cwd(), "data", "menu.json");
const ROW_ID = "main";

function hasSupabase() {
  return !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function getClient() {
  const { createClient } = await import("@supabase/supabase-js");
  // Χρησιμοποιούμε το service role key — έχει πλήρη πρόσβαση και δουλεύει
  // ΜΟΝΟ server-side (μέσα σε API routes / getServerSideProps), ποτέ στον
  // browser, άρα είναι ασφαλές να το κρατάμε ως μυστικό env var.
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

// Cache του μενού στη μνήμη με έλεγχο έκδοσης (updated_at): κάθε κλήση κάνει ένα
// μικροσκοπικό query για την έκδοση και κατεβάζει όλο το μενού (με τις φωτογραφίες,
// ~3,5 MB) μόνο όταν έχει αλλάξει. Μειώνει δραστικά το Egress του Supabase.
let _menuCache = null; // { v, data }
export async function getMenu() {
  if (hasSupabase()) {
    const supabase = await getClient();
    const { data: ver, error: verr } = await supabase.from("menu").select("updated_at").eq("id", ROW_ID).maybeSingle();
    if (!verr && ver && _menuCache && _menuCache.v === String(ver.updated_at)) return structuredClone(_menuCache.data);
    const { data, error } = await supabase
      .from("menu")
      .select("data,updated_at")
      .eq("id", ROW_ID)
      .maybeSingle();

    if (error) throw new Error(`Supabase read failed: ${error.message}`);
    if (data) {
      let menu = data.data, v = String(data.updated_at);
      // Μία φορά: μεταφορά παλιών base64 φωτογραφιών σε ξεχωριστές γραμμές (μόνο αν δεν άλλαξε στο μεταξύ το μενού)
      if ((menu.products || []).some((p) => isDataImg(p.image)) || (menu.categories || []).some((c) => (c.photos || []).some((ph) => isDataImg(ph) || (ph && isDataImg(ph.src))))) {
        try {
          const slim = (await extractImages(supabase, menu)).data;
          const now = new Date().toISOString();
          const { data: upd, error: ue } = await supabase.from("menu").update({ data: slim, updated_at: now }).eq("id", ROW_ID).eq("updated_at", data.updated_at).select("id");
          if (!ue && upd && upd.length) { menu = slim; v = String(now); }
        } catch (e) { console.error("menu image migration", e); }
      }
      _menuCache = { v, data: menu };
      return structuredClone(menu);
    }

    // Πρώτη φορά: γεμίζουμε τον πίνακα με τα αρχικά δεδομένα του data/menu.json
    const seed = JSON.parse(fs.readFileSync(LOCAL_PATH, "utf-8"));
    const { error: insertError } = await supabase.from("menu").insert({ id: ROW_ID, data: seed });
    if (insertError) throw new Error(`Supabase seed failed: ${insertError.message}`);
    return seed;
  }
  return JSON.parse(fs.readFileSync(LOCAL_PATH, "utf-8"));
}

// Φωτογραφίες εκτός μενού: κάθε base64 εικόνα αποθηκεύεται μία φορά σε δική της
// γραμμή (img_<hash>) και στο μενού μένει μόνο ο σύνδεσμος /api/img?h=<hash>.
// Έτσι το μενού είναι μικρό (~100 KB αντί ~3,5 MB) και οι εικόνες τις σερβίρει η cache του Vercel.
const isDataImg = (s) => typeof s === "string" && s.startsWith("data:image/");
export async function extractImages(supabase, data) {
  const crypto = await import("crypto");
  const found = new Map();
  const conv = (d) => { const h = crypto.createHash("sha256").update(d).digest("hex").slice(0, 24); found.set(h, d); return "/api/img?h=" + h; };
  const out = { ...data };
  out.products = (data.products || []).map((p) => (isDataImg(p.image) ? { ...p, image: conv(p.image) } : p));
  out.categories = (data.categories || []).map((c) => (Array.isArray(c.photos) && c.photos.some((ph) => isDataImg(ph) || (ph && isDataImg(ph.src)))
    ? { ...c, photos: c.photos.map((ph) => (isDataImg(ph) ? conv(ph) : ph && isDataImg(ph.src) ? { ...ph, src: conv(ph.src) } : ph)) } : c));
  if (found.size) {
    const ids = [...found.keys()].map((h) => "img_" + h);
    const { data: have } = await supabase.from("menu").select("id").in("id", ids);
    const got = new Set((have || []).map((r) => r.id));
    const rows = [...found].filter(([h]) => !got.has("img_" + h)).map(([h, d]) => ({ id: "img_" + h, data: { d }, updated_at: new Date().toISOString() }));
    for (let i = 0; i < rows.length; i += 10) {
      const { error } = await supabase.from("menu").upsert(rows.slice(i, i + 10));
      if (error) throw new Error(`Supabase image write failed: ${error.message}`);
    }
  }
  return { data: out, n: found.size };
}

export async function getImageRow(h) {
  if (!hasSupabase() || !/^[a-f0-9]{24}$/.test(h)) return null;
  const supabase = await getClient();
  const { data } = await supabase.from("menu").select("data").eq("id", "img_" + h).maybeSingle();
  return (data && data.data && data.data.d) || null;
}

export async function saveMenu(data) {
  if (hasSupabase()) {
    const supabase = await getClient();
    data = (await extractImages(supabase, data)).data;
    const { error } = await supabase
      .from("menu")
      .upsert({ id: ROW_ID, data, updated_at: new Date().toISOString() });
    _menuCache = null;
    if (error) throw new Error(`Supabase write failed: ${error.message}`);
    return;
  }
  // Τοπικά (npm run dev) γράφουμε κατευθείαν στο αρχείο.
  // ΠΡΟΣΟΧΗ: αυτό ΔΕΝ δουλεύει όταν το site τρέχει live στο Vercel —
  // εκεί ΠΡΕΠΕΙ να έχεις συνδέσει Supabase (βλ. README), αλλιώς
  // το διαχειριστικό δεν θα μπορεί να αποθηκεύσει αλλαγές.
  fs.writeFileSync(LOCAL_PATH, JSON.stringify(data, null, 2));
}

// ---- Περιεχόμενο ιστοσελίδας (ίδιος πίνακας, γραμμή "site") ----
const SITE_ROW = "site";
let _siteCache = null;

export async function getSiteContent() {
  if (!hasSupabase()) return null;
  const supabase = await getClient();
  const { data: ver } = await supabase.from("menu").select("updated_at").eq("id", SITE_ROW).maybeSingle();
  if (ver && _siteCache && _siteCache.v === String(ver.updated_at)) return structuredClone(_siteCache.data);
  const { data, error } = await supabase.from("menu").select("data,updated_at").eq("id", SITE_ROW).maybeSingle();
  if (error) throw new Error(`Supabase read failed: ${error.message}`);
  if (data) _siteCache = { v: String(data.updated_at), data: data.data };
  return data ? structuredClone(data.data) : null;
}

export async function saveSiteContent(content) {
  if (!hasSupabase()) throw new Error("Χρειάζεται σύνδεση με Supabase για αποθήκευση.");
  const supabase = await getClient();
  const { error } = await supabase
    .from("menu")
    .upsert({ id: SITE_ROW, data: content, updated_at: new Date().toISOString() });
  _siteCache = null;
  if (error) throw new Error(`Supabase write failed: ${error.message}`);
}

// ---- Στατιστικά επισκεψιμότητας (πίνακας site_visits) ----
export async function recordVisit(row) {
  if (!hasSupabase()) return;
  const supabase = await getClient();
  const { error } = await supabase.from("site_visits").insert(row);
  if (error) throw new Error(error.message);
}

export async function listVisits(sinceIso, untilIso) {
  if (!hasSupabase()) return [];
  const supabase = await getClient();
  const out = [];
  for (let from = 0; from < 100000; from += 1000) {
    const { data, error } = await supabase
      .from("site_visits")
      .select("ts,path,ref,device,entry,lang")
      .gte("ts", sinceIso)
      .lt("ts", untilIso || "9999-12-31")
      .order("ts", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

// ---- Κρατήσεις (κοινή βάση με την εφαρμογή «Κρατήσεις») ----
export async function getResSettings() {
  const supabase = await getClient();
  const { data, error } = await supabase.from("res_settings").select("data").eq("id", 1).maybeSingle();
  if (error) throw new Error(error.message);
  return (data && data.data) || {};
}

// Συγχωνεύει μόνο τα κλειδιά που δίνονται — τα υπόλοιπα (SMS, πρότυπα κ.λπ.) μένουν ως έχουν
export async function patchResSettings(patch) {
  const supabase = await getClient();
  const current = await getResSettings();
  const next = { ...current, ...patch };
  const { error } = await supabase.from("res_settings").upsert({ id: 1, data: next, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  return next;
}

export async function getClosures(fromDate) {
  const supabase = await getClient();
  let q = supabase.from("res_closures").select("day,note").order("day");
  if (fromDate) q = q.gte("day", fromDate);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data || [];
}

export async function addClosure(day, note) {
  const supabase = await getClient();
  const { error } = await supabase.from("res_closures").upsert({ day, note: note || null });
  if (error) throw new Error(error.message);
}

export async function removeClosure(day) {
  const supabase = await getClient();
  const { error } = await supabase.from("res_closures").delete().eq("day", day);
  if (error) throw new Error(error.message);
}

export async function listReservationsFor(dateFrom, dateTo) {
  const supabase = await getClient();
  const { data, error } = await supabase
    .from("reservations")
    .select("id,res_date,res_time,duration_min,party_size,status,phone,name,created_by,created_at")
    .gte("res_date", dateFrom)
    .lte("res_date", dateTo);
  if (error) throw new Error(error.message);
  return data || [];
}

export async function insertReservation(row) {
  const supabase = await getClient();
  const { data, error } = await supabase.from("reservations").insert(row).select("id,status").single();
  if (error) throw new Error(error.message);
  return data;
}

// ---- Μία κράτηση (για αλλαγή/ακύρωση από τον πελάτη) ----
const RES_COLS = "id,res_date,res_time,duration_min,party_size,name,phone,email,area_pref,status,notes,created_by,created_at";
export async function getReservation(id) {
  const supabase = await getClient();
  const { data, error } = await supabase.from("reservations").select(RES_COLS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}
export async function updateReservation(id, patch) {
  const supabase = await getClient();
  const { data, error } = await supabase.from("reservations").update(patch).eq("id", id).select(RES_COLS).single();
  if (error) throw new Error(error.message);
  return data;
}
