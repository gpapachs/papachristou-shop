// Μενού για τις δημόσιες σελίδες (κατάλογος / online παραγγελία):
// οι φωτογραφίες (base64 μέσα στο μενού) γίνονται σύνδεσμοι /api/img?… ώστε
// η σελίδα να είναι μικρή και οι εικόνες να κρατιούνται στην cache του browser/CDN.
// Μικρή cache στη μνήμη (20″) — ΜΟΝΟ για ανάγνωση, ποτέ για αποθήκευση.
import crypto from "crypto";
import { getMenu } from "./store";

let _c = null; // { at, lite, raw: Map(key -> dataUrl) }
const TTL = 20000;

const h8 = (s) => crypto.createHash("md5").update(s).digest("hex").slice(0, 10);
const isData = (s) => typeof s === "string" && s.startsWith("data:image/");

async function build() {
  const menu = await getMenu();
  const raw = new Map();
  const put = (key, d) => { const v = h8(d); raw.set(key, d); return `/api/img?k=${encodeURIComponent(key)}&v=${v}`; };
  const products = (menu.products || []).map((p) => (isData(p.image) ? { ...p, image: put("p:" + p.id, p.image) } : p));
  const categories = (menu.categories || []).map((c) => {
    if (!Array.isArray(c.photos) || !c.photos.some((ph) => isData(ph) || (ph && isData(ph.src || ph.url)))) return c;
    return { ...c, photos: c.photos.map((ph, i) => {
      if (isData(ph)) return put("c:" + c.id + ":" + i, ph);
      if (ph && isData(ph.src)) return { ...ph, src: put("c:" + c.id + ":" + i, ph.src) };
      if (ph && isData(ph.url)) return { ...ph, url: put("c:" + c.id + ":" + i, ph.url) };
      return ph;
    }) };
  });
  return { at: Date.now(), lite: { ...menu, products, categories }, raw };
}

let _p = null;
async function cache(force) {
  if (!force && _c && Date.now() - _c.at < TTL) return _c;
  if (!_p) _p = build().then((c) => { _c = c; return c; }).finally(() => { _p = null; });
  return _p;
}

export async function getMenuLite() { return (await cache()).lite; }

export async function getImage(key) {
  let c = await cache();
  if (!c.raw.has(key)) c = await cache(true);
  return c.raw.get(key) || null;
}
