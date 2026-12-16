// Αντίγραφο ασφαλείας ΟΛΗΣ της βάσης (όλοι οι πίνακες του public schema) σε ένα αρχείο JSON συμπιεσμένο (gzip).
// Αποθηκεύεται στο ιδιωτικό bucket «backups» του Supabase Storage· κρατιούνται τα τελευταία KEEP αρχεία.
import zlib from "zlib";
import { createClient } from "@supabase/supabase-js";

const BUCKET = "backups";
const KEEP = 30;
const sb = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function tableNames() {
  const r = await fetch(process.env.SUPABASE_URL + "/rest/v1/", {
    headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + process.env.SUPABASE_SERVICE_ROLE_KEY, Accept: "application/openapi+json" },
  });
  if (!r.ok) throw new Error("Λίστα πινάκων: " + r.status);
  const j = await r.json();
  return Object.keys(j.definitions || {}).sort();
}

export async function dumpAll() {
  const s = sb();
  const names = await tableNames();
  const tables = {}, counts = {}, errors = {};
  for (const t of names) {
    const rows = [];
    try {
      for (let from = 0; ; from += 1000) {
        const { data, error } = await s.from(t).select("*").range(from, from + 999);
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < 1000) break;
        if (from > 2000000) break;
      }
      tables[t] = rows; counts[t] = rows.length;
    } catch (e) { errors[t] = e.message || String(e); }
  }
  return { at: new Date().toISOString(), project: (process.env.SUPABASE_URL || "").replace(/^https:\/\//, "").split(".")[0], counts, errors, tables };
}

export async function makeBackup() {
  const s = sb();
  const dump = await dumpAll();
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(dump)), { level: 9 });
  await s.storage.createBucket(BUCKET, { public: false }).catch(() => {});
  const name = "db-" + dump.at.slice(0, 19).replace(/[:T]/g, "-") + ".json.gz";
  const { error } = await s.storage.from(BUCKET).upload(name, gz, { contentType: "application/gzip", upsert: true });
  if (error) throw new Error("Αποθήκευση: " + error.message);
  // παλιά αρχεία
  const { data: files } = await s.storage.from(BUCKET).list("", { limit: 1000, sortBy: { column: "name", order: "desc" } });
  const old = (files || []).filter((f) => /^db-/.test(f.name)).slice(KEEP).map((f) => f.name);
  if (old.length) await s.storage.from(BUCKET).remove(old);
  const rows = Object.values(dump.counts).reduce((a, b) => a + b, 0);
  try { await s.from("menu").upsert({ id: "backup_last", data: { at: dump.at, name, bytes: gz.length, rows, errors: Object.keys(dump.errors).length }, updated_at: new Date().toISOString() }); } catch {}
  return { name, bytes: gz.length, tables: Object.keys(dump.counts).length, rows: Object.values(dump.counts).reduce((a, b) => a + b, 0), errors: dump.errors };
}

export async function listBackups() {
  const s = sb();
  const { data, error } = await s.storage.from(BUCKET).list("", { limit: 1000, sortBy: { column: "name", order: "desc" } });
  if (error) return [];
  return (data || []).filter((f) => /^db-/.test(f.name)).map((f) => ({ name: f.name, bytes: f.metadata && f.metadata.size, at: f.created_at }));
}

export async function signedUrl(name) {
  if (!/^db-[\w.-]+\.json\.gz$/.test(name)) throw new Error("Άκυρο όνομα.");
  const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(name, 300, { download: name });
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

// Δοκιμή επαναφοράς: κατεβάζει το πιο πρόσφατο αρχείο, το αποσυμπιέζει, ελέγχει ότι διαβάζεται και ότι περιέχει
// όλους τους πίνακες με γραμμές συγκρίσιμες με τη ζωντανή βάση. Δεν γράφει τίποτα στη βάση.
const KEY_TABLES = ["menu", "pos_tickets", "pos_events", "shop_orders", "reservations", "res_tables", "res_settings", "pos_printers"];
export async function verifyLatest() {
  const s = sb();
  const files = await listBackups();
  if (!files.length) return { ok: false, problems: ["Δεν υπάρχει αντίγραφο."] };
  const f = files[0];
  const t0 = Date.now();
  const { data: blob, error } = await s.storage.from(BUCKET).download(f.name);
  if (error) return { ok: false, file: f.name, problems: ["Λήψη: " + error.message] };
  const buf = Buffer.from(await blob.arrayBuffer());
  let dump;
  try { dump = JSON.parse(zlib.gunzipSync(buf).toString("utf8")); } catch (e) { return { ok: false, file: f.name, problems: ["Το αρχείο δεν διαβάζεται: " + e.message] }; }
  const problems = [], tables = {};
  for (const [t, rows] of Object.entries(dump.tables || {})) {
    if (!Array.isArray(rows)) { problems.push(t + ": χαλασμένα δεδομένα"); continue; }
    if (dump.counts && dump.counts[t] !== rows.length) problems.push(`${t}: ${rows.length} γραμμές αντί ${dump.counts[t]}`);
    tables[t] = { backup: rows.length };
  }
  for (const t of KEY_TABLES) {
    if (!tables[t]) { problems.push(t + ": λείπει από το αντίγραφο"); continue; }
    const { count } = await s.from(t).select("*", { count: "exact", head: true });
    tables[t].live = count;
    if (count > 20 && tables[t].backup < count * 0.5) problems.push(`${t}: το αντίγραφο έχει ${tables[t].backup} γραμμές, η βάση ${count}`);
  }
  if (dump.errors && Object.keys(dump.errors).length) problems.push("Πίνακες που δεν αντιγράφηκαν: " + Object.keys(dump.errors).join(", "));
  const out = { ok: !problems.length, file: f.name, at: dump.at, bytes: buf.length, rows: Object.values(dump.counts || {}).reduce((a, b) => a + b, 0), tablesN: Object.keys(dump.tables || {}).length, key: Object.fromEntries(KEY_TABLES.map((t) => [t, tables[t] || null])), problems, ms: Date.now() - t0, checked_at: new Date().toISOString() };
  const { data: prev } = await s.from("menu").select("data").eq("id", "backup_last").maybeSingle();
  await s.from("menu").upsert({ id: "backup_last", data: { ...((prev && prev.data) || { at: dump.at, name: f.name }), verify: { ok: out.ok, problems, file: f.name, checked_at: out.checked_at } }, updated_at: new Date().toISOString() });
  return out;
}
