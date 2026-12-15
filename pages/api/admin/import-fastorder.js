// Μία-φορά εισαγωγή από το backup του FastOrder: κατάλογος (προϊόντα «μόνο ταμείο», έξτρα) και πελάτες.
// Τα δεδομένα είναι κρυπτογραφημένα μέσα στο repo· το κλειδί δίνεται μόνο στο αίτημα (διαχειριστής).
// POST { key, part: "catalog" | "customers", apply: false|true }  — με apply:false γίνεται μόνο έλεγχος (τίποτα δεν αλλάζει).
import crypto from "crypto";
import zlib from "zlib";
import { isAuthed } from "../../../lib/auth";
import { getMenu, saveMenu } from "../../../lib/store";
import { db } from "../../../lib/orders";
import { extrasGroups, saveExtrasGroups } from "../../../lib/pos";
import ENC from "../../../lib/import/fastorderData";

export const config = { api: { bodyParser: { sizeLimit: "1mb" } }, maxDuration: 60 };

function decrypt(hex) {
  const buf = Buffer.from(ENC, "base64");
  const iv = buf.subarray(0, 12), tag = buf.subarray(buf.length - 16), ct = buf.subarray(12, buf.length - 16);
  const d = crypto.createDecipheriv("aes-256-gcm", Buffer.from(String(hex || ""), "hex"), iv);
  d.setAuthTag(tag);
  return JSON.parse(zlib.inflateSync(Buffer.concat([d.update(ct), d.final()])).toString("utf8"));
}
const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-zα-ω0-9]+/g, " ").trim();
const addrKey = (a) => `${norm(a.street)}|${String(a.number || "").trim()}`;

async function catalog(P, apply) {
  const menu = await getMenu();
  const rep = { new_categories: [], added: [], skipped: [], missing_mapped: [], price_diffs: [], groups_added: [], groups_skipped: [] };
  const cats = menu.categories || [], prods = menu.products || [];
  const byId = new Map(prods.map((p) => [p.id, p]));
  for (const c of P.new_categories) {
    if (cats.some((x) => x.id === c.id)) continue;
    cats.push({ id: c.id, name: c.name }); rep.new_categories.push(c.name);
  }
  for (const a of P.add) {
    if (byId.has(a.id)) { rep.skipped.push(`${a.name} (υπάρχει ήδη)`); continue; }
    const same = prods.find((p) => p.categoryId === a.categoryId && norm(p.name) === norm(a.name));
    if (same) { rep.skipped.push(`${a.name} (υπάρχει ως «${same.name}»)`); continue; }
    const p = { id: a.id, name: a.name, categoryId: a.categoryId, priceTableCents: a.priceTableCents, priceDeliveryCents: a.priceDeliveryCents, available: true, posOnly: true };
    prods.push(p); byId.set(p.id, p); rep.added.push(`${a.name} · ${(a.priceTableCents / 100).toFixed(2)} / ${(a.priceDeliveryCents / 100).toFixed(2)}`);
  }
  for (const c of P.compare) {
    const p = byId.get(c.id);
    if (!p) { rep.missing_mapped.push(`${c.fo_name} → ${c.id}`); continue; }
    if ((p.priceTableCents || 0) !== c.fo_table || (p.priceDeliveryCents || 0) !== c.fo_deliv)
      rep.price_diffs.push(`${p.name}: εμείς ${((p.priceTableCents || 0) / 100).toFixed(2)}/${((p.priceDeliveryCents || 0) / 100).toFixed(2)} · FastOrder ${(c.fo_table / 100).toFixed(2)}/${(c.fo_deliv / 100).toFixed(2)}`);
  }
  const groups = await extrasGroups();
  for (const g of P.groups) {
    if (groups.some((x) => x.id === g.id)) { rep.groups_skipped.push(g.name); continue; }
    // ονόματα επιλογών ανά προϊόν με το δικό μας όνομα προϊόντος
    const name = g.items.length === 1 && byId.get(g.items[0]) && g.name.startsWith("Επιλογές") ? `Επιλογές — ${byId.get(g.items[0]).name}` : g.name;
    const items = g.items.filter((id) => byId.has(id));
    groups.push({ id: g.id, name: name.slice(0, 60), multi: g.multi, required: false, active: true, options: g.options.map((o, j) => ({ id: `${g.id}_${j}`, ...o })), categories: g.categories, items });
    rep.groups_added.push(`${name} (${g.options.length} επιλογές)`);
  }
  if (apply) {
    const s = await db();
    const stamp = new Date().toISOString();
    await s.from("menu").upsert({ id: "backup_before_fastorder", data: { menu: await getMenu(), extras: await extrasGroups(), at: stamp }, updated_at: stamp });
    await saveMenu({ ...menu, categories: cats, products: prods });
    await saveExtrasGroups(groups);
  }
  return rep;
}

async function customers(P, apply) {
  const s = await db();
  const existing = new Map();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await s.from("shop_customers").select("id,phone,name,addresses,notes,orders_count,total_cents,last_order_at").range(from, from + 999);
    if (error) throw new Error(error.message);
    (data || []).forEach((c) => existing.set(c.phone, c));
    if (!data || data.length < 1000) break;
  }
  const { data: mark } = await s.from("menu").select("data").eq("id", "fastorder_import").maybeSingle();
  const rep = { total: P.customers.length, new: 0, updated: 0, unchanged: 0, already_imported: !!(mark && mark.data && mark.data.customers_at) };
  const inserts = [], updates = [];
  for (const c of P.customers) {
    const ex = existing.get(c.phone);
    if (!ex) {
      inserts.push({ phone: c.phone, name: c.name, addresses: c.addresses || [], notes: c.notes, orders_count: c.orders_count || 0, total_cents: c.total_cents || 0, last_order_at: c.last_order_at || null });
      continue;
    }
    const have = new Set((ex.addresses || []).map(addrKey));
    const more = (c.addresses || []).filter((a) => !have.has(addrKey(a)));
    const patch = {};
    if (more.length) patch.addresses = [...(ex.addresses || []), ...more].slice(0, 5);
    if (!ex.name && c.name) patch.name = c.name;
    if (!ex.notes && c.notes) patch.notes = c.notes;
    if (c.orders_count && !rep.already_imported) {
      patch.orders_count = (ex.orders_count || 0) + c.orders_count;
      patch.total_cents = (ex.total_cents || 0) + (c.total_cents || 0);
      if (!ex.last_order_at || c.last_order_at > ex.last_order_at) patch.last_order_at = c.last_order_at;
    }
    if (Object.keys(patch).length) updates.push({ id: ex.id, patch }); else rep.unchanged++;
  }
  rep.new = inserts.length; rep.updated = updates.length;
  if (apply) {
    if (rep.already_imported) throw new Error("Οι πελάτες έχουν ήδη εισαχθεί.");
    for (let i = 0; i < inserts.length; i += 500) {
      const { error } = await s.from("shop_customers").insert(inserts.slice(i, i + 500));
      if (error) throw new Error(`Εισαγωγή πελατών (${i}): ${error.message}`);
    }
    for (const u of updates) {
      const { error } = await s.from("shop_customers").update(u.patch).eq("id", u.id);
      if (error) throw new Error(`Ενημέρωση πελάτη: ${error.message}`);
    }
    await s.from("menu").upsert({ id: "fastorder_import", data: { ...((mark && mark.data) || {}), customers_at: new Date().toISOString(), new: rep.new, updated: rep.updated }, updated_at: new Date().toISOString() });
  }
  return rep;
}

export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  if (req.method !== "POST") return res.status(405).end();
  const b = req.body || {};
  let P;
  try { P = decrypt(b.key); } catch { return res.status(400).json({ error: "Λάθος κλειδί." }); }
  try {
    const apply = b.apply === true;
    if (b.part === "catalog") return res.status(200).json({ apply, report: await catalog(P, apply) });
    if (b.part === "customers") return res.status(200).json({ apply, report: await customers(P, apply) });
    return res.status(400).json({ error: "part: catalog ή customers" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
