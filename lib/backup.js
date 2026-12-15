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
