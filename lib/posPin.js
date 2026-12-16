// SmartPIN: γρήγορη είσοδος στο POS με PIN (4–6 ψηφία) — μόνο από συσκευές που έχουν συνδεθεί
// τουλάχιστον μία φορά με όνομα χρήστη + κωδικό («έμπιστες»). PIN κρατιούνται μόνο ως scrypt hash.
import crypto from "crypto";
import { db } from "./orders";

const PIN_RE = /^\d{4,6}$/;
const hash = (pin, salt) => crypto.scryptSync(String(pin), Buffer.from(salt, "hex"), 32).toString("hex");
async function row(id) { const { data } = await (await db()).from("menu").select("data").eq("id", id).maybeSingle(); return (data && data.data) || {}; }
async function put(id, data) { const { error } = await (await db()).from("menu").upsert({ id, data, updated_at: new Date().toISOString() }); if (error) throw new Error(error.message); }

export async function pinUsers() { return Object.keys(await row("pos_pins")); }

export async function setPin(uid, pin) {
  const pins = await row("pos_pins");
  if (!pin) { delete pins[uid]; await put("pos_pins", pins); return; }
  if (!PIN_RE.test(String(pin))) throw new Error("Το PIN θέλει 4 έως 6 ψηφία.");
  if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) throw new Error("Πολύ εύκολο PIN (π.χ. 1111, 1234) — διάλεξε άλλο.");
  for (const [u, v] of Object.entries(pins)) if (u !== uid && v && hash(pin, v.salt) === v.hash) throw new Error("Αυτό το PIN το έχει ήδη άλλος χρήστης — διάλεξε άλλο.");
  const salt = crypto.randomBytes(16).toString("hex");
  pins[uid] = { salt, hash: hash(pin, salt), at: new Date().toISOString() };
  await put("pos_pins", pins);
}

// έμπιστες συσκευές (μετά από σύνδεση με κωδικό)
export async function trustDevice(dev, name) {
  if (!dev) return;
  const d = await row("pos_trusted_devs");
  d[dev] = { at: new Date().toISOString(), by: name };
  const keys = Object.keys(d).sort((a, b) => (d[b].at || "").localeCompare(d[a].at || ""));
  for (const k of keys.slice(60)) delete d[k];
  await put("pos_trusted_devs", d);
}
export async function isTrusted(dev) { return !!dev && !!(await row("pos_trusted_devs"))[dev]; }
// συσκευή που είναι ήδη συνδεδεμένη (έγκυρη συνεδρία) → γίνεται έμπιστη μία φορά
const _known = new Set();
export async function trustIfNew(dev, name) {
  if (!dev || _known.has(dev)) return;
  _known.add(dev);
  if (!(await isTrusted(dev))) await trustDevice(dev, name);
}

// σύνδεση με PIN → uid ή null. Μετά από 8 λάθος PIN σε 10′ (σε όλο το κατάστημα) κλειδώνει για 10′.
export async function pinLogin(pin, dev) {
  const fails = await row("pos_pin_fails");
  const recent = (fails.list || []).filter((t) => Date.now() - t < 600000);
  if (recent.length >= 8) throw new Error("Πολλά λάθος PIN — η σύνδεση με PIN κλείδωσε για λίγα λεπτά. Μπες με όνομα χρήστη και κωδικό.");
  if (!(await isTrusted(dev))) throw new Error("Αυτή η συσκευή δεν έχει συνδεθεί ποτέ με κωδικό — μπες μία φορά με όνομα χρήστη και κωδικό.");
  if (!PIN_RE.test(String(pin || ""))) return null;
  const pins = await row("pos_pins");
  for (const [uid, v] of Object.entries(pins)) if (v && hash(pin, v.salt) === v.hash) return uid;
  await put("pos_pin_fails", { list: [...recent, Date.now()] });
  return null;
}
