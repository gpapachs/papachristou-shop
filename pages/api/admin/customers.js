import { isAuthed } from "../../../lib/auth";
import { listCustomers, getCustomer, listOrders, updateCustomer } from "../../../lib/orders";
import { eraseCustomer } from "../../../lib/retention";

export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  try {
    if (req.method === "GET") {
      if (req.query.id) {
        const c = await getCustomer(req.query.id);
        if (!c) return res.status(404).json({ error: "Δεν βρέθηκε." });
        const { pw_hash, ...rest } = c;
        const orders = await listOrders({ customerId: c.id, limit: 100 });
        return res.status(200).json({ customer: { ...rest, has_account: !!pw_hash }, orders });
      }
      return res.status(200).json({ customers: await listCustomers({ q: req.query.q || "" }) });
    }
    if (req.method === "POST") {
      const b = req.body || {};
      if (b.action === "erase") { await eraseCustomer(b.id); return res.status(200).json({ ok: true }); }
      if (b.action === "save") {
        const c = b.customer || {};
        const phone = String(c.phone || "").replace(/[^\d+]/g, "");
        if (phone.length < 10) return res.status(400).json({ error: "Το τηλέφωνο θέλει τουλάχιστον 10 ψηφία." });
        const email = String(c.email || "").trim().toLowerCase();
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Μη έγκυρο email." });
        const { db } = await import("../../../lib/orders");
        const s2 = await db();
        const { data: dup } = await s2.from("shop_customers").select("id,name").eq("phone", phone).neq("id", b.id).maybeSingle();
        if (dup) return res.status(400).json({ error: `Το τηλέφωνο ${phone} ανήκει ήδη στον πελάτη «${dup.name || "—"}».` });
        const addresses = (Array.isArray(c.addresses) ? c.addresses : []).map((a) => ({
          street: String(a.street || "").trim().slice(0, 120), number: String(a.number || "").trim().slice(0, 20), area: String(a.area || "").trim().slice(0, 60),
          floor: String(a.floor || "").trim().slice(0, 30), bell: String(a.bell || "").trim().slice(0, 60), notes: String(a.notes || "").trim().slice(0, 200),
          ...(a.lat && a.lng ? { lat: a.lat, lng: a.lng } : {}),
        })).filter((a) => a.street).slice(0, 10);
        await updateCustomer(b.id, { name: String(c.name || "").trim().slice(0, 120) || null, phone, email: email || null, addresses, notes: String(c.notes || "").slice(0, 500) || null });
        return res.status(200).json({ ok: true });
      }
      await updateCustomer(b.id, { notes: String(b.notes || "").slice(0, 500) || null });
      return res.status(200).json({ ok: true });
    }
    res.status(405).end();
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
