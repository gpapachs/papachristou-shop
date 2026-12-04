import crypto from "crypto";
import { db } from "./orders";

// Web Push (RFC 8291 aes128gcm + VAPID RFC 8292) χωρίς εξωτερικές βιβλιοθήκες.
// Κλειδιά VAPID και συνδρομές συσκευών αποθηκεύονται στο menu.id = "push".
// Τα κλειδιά δημιουργούνται αυτόματα την πρώτη φορά (ή από Vercel: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY).

const ROW = "push";
const b64u = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64");

async function readRow() {
  const { data } = await (await db()).from("menu").select("data").eq("id", ROW).maybeSingle();
  return (data && data.data) || {};
}
async function writeRow(obj) {
  const { error } = await (await db()).from("menu").upsert({ id: ROW, data: obj, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

export function genKeys() {
  const ec = crypto.createECDH("prime256v1");
  ec.generateKeys();
  return { pub: b64u(ec.getPublicKey()), priv: b64u(ec.getPrivateKey()) };
}

export async function vapidKeys() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return { pub: process.env.VAPID_PUBLIC_KEY, priv: process.env.VAPID_PRIVATE_KEY };
  const row = await readRow();
  if (row.vapid && row.vapid.pub && row.vapid.priv) return row.vapid;
  const vapid = genKeys();
  await writeRow({ ...row, vapid, subs: row.subs || [] });
  return vapid;
}

function privKeyObject(pubB64, privB64) {
  const pub = unb64u(pubB64);
  return crypto.createPrivateKey({
    key: { kty: "EC", crv: "P-256", d: b64u(Buffer.concat([Buffer.alloc(32), unb64u(privB64)]).subarray(-32)), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
    format: "jwk",
  });
}

export function vapidHeader(endpoint, keys) {
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const body = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:gpapachs@gmail.com" }));
  const sig = crypto.sign("sha256", Buffer.from(`${head}.${body}`), { key: privKeyObject(keys.pub, keys.priv), dsaEncoding: "ieee-p1363" });
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${keys.pub}`;
}

const hmac = (key, data) => crypto.createHmac("sha256", key).update(data).digest();

// Κρυπτογράφηση μηνύματος για μία συσκευή (aes128gcm, ένα record)
export function encryptPayload(sub, payload, _ephemeral, _salt) {
  const uaPublic = unb64u(sub.keys.p256dh);
  const authSecret = unb64u(sub.keys.auth);
  const as = _ephemeral || crypto.createECDH("prime256v1");
  if (!_ephemeral) as.generateKeys();
  const asPublic = as.getPublicKey();
  const ecdhSecret = as.computeSecret(uaPublic);
  const prkKey = hmac(authSecret, ecdhSecret);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic, Buffer.from([1])]));
  const salt = _salt || crypto.randomBytes(16);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: aes128gcm\0"), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: nonce\0"), Buffer.from([1])])).subarray(0, 12);
  const c = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const ct = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, ct]);
}

async function sendOne(sub, payload, keys) {
  const body = encryptPayload(sub, payload);
  const r = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: vapidHeader(sub.endpoint, keys),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "3600",
      Urgency: "high",
    },
    body,
  });
  return r.status;
}

// --- συνδρομές ---
export async function listSubs() {
  const row = await readRow();
  return row.subs || [];
}
export async function saveSub(sub, prefs = {}, label = "") {
  if (!sub || !/^https:\/\//.test(sub.endpoint || "") || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) throw new Error("Λάθος συνδρομή.");
  await vapidKeys();
  const row = await readRow();
  const subs = (row.subs || []).filter((s) => s.endpoint !== sub.endpoint);
  subs.push({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, orders: prefs.orders !== false, res: prefs.res !== false, label: String(label || "").slice(0, 60), at: new Date().toISOString() });
  await writeRow({ ...row, subs: subs.slice(-30) });
}
export async function removeSub(endpoint) {
  const row = await readRow();
  await writeRow({ ...row, subs: (row.subs || []).filter((s) => s.endpoint !== endpoint) });
}

// kind: "orders" | "res" | "test"
export async function pushStaff(kind, { title, body, url = "/admin", tag } = {}, onlyEndpoint) {
  try {
    const keys = await vapidKeys();
    const subs = (await listSubs()).filter((s) => (onlyEndpoint ? s.endpoint === onlyEndpoint : kind === "test" || s[kind] !== false));
    if (!subs.length) return { sent: 0 };
    const payload = JSON.stringify({ title, body, url, tag: tag || kind });
    const gone = [];
    let sent = 0;
    await Promise.all(subs.map(async (s) => {
      try {
        const st = await sendOne(s, payload, keys);
        if (st === 404 || st === 410) gone.push(s.endpoint);
        else if (st < 300) sent++;
        else console.error("push status", st);
      } catch (e) { console.error("push", e.message); }
    }));
    for (const e of gone) await removeSub(e);
    return { sent, removed: gone.length };
  } catch (e) {
    console.error("pushStaff", e.message);
    return { error: e.message };
  }
}

const eur = (c) => (Number(c || 0) / 100).toFixed(2).replace(".", ",") + " €";
export function pushNewOrder(o) {
  if (!o) return Promise.resolve();
  const how = o.method === "delivery" ? "Διανομή" : "Παραλαβή";
  return pushStaff("orders", {
    title: `🔔 Νέα παραγγελία #${o.code}`,
    body: `${how} · ${eur(o.total_cents)} · ${o.payment === "card" ? "Κάρτα (πληρωμένη)" : "Μετρητά"} · ${o.name || ""}`,
    url: "/admin#orders",
    tag: "order-" + o.code,
  });
}
