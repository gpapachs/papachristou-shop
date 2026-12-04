import {
  hashPw, checkPw, custFromReq, custCookie, getCustomer, findCustomerByEmail, findCustomerByPhone,
  createCustomer, updateCustomer, listOrders, normPhone, validPhone, publicOrder, getOrder,
} from "../../../lib/orders";
import { eraseCustomer } from "../../../lib/retention";
import { allow } from "../../../lib/ratelimit";

// Λογαριασμός πελάτη: register / login / logout / me / update
export default async function handler(req, res) {
  const action = req.query.action;
  try {
    if (action === "me" && req.method === "GET") {
      const id = custFromReq(req);
      if (!id) return res.status(200).json({ me: null });
      const c = await getCustomer(id);
      if (!c) return res.status(200).json({ me: null });
      const orders = await listOrders({ customerId: id, limit: 30 });
      return res.status(200).json({
        me: { name: c.name, phone: c.phone, email: c.email, addresses: c.addresses || [] },
        orders: orders.filter((o) => o.status !== "awaiting_payment").map(publicOrder),
      });
    }
    if (req.method !== "POST") return res.status(405).end();
    if (["login", "register", "claim", "delete"].includes(action) && !allow(req, "acct", 10, 10 * 60000)) {
      return res.status(429).json({ error: "Πολλές προσπάθειες. Δοκίμασε ξανά σε λίγα λεπτά." });
    }
    const b = req.body || {};

    if (action === "delete") {
      // Διαγραφή λογαριασμού από τον ίδιο τον πελάτη (δικαίωμα διαγραφής, άρθρο 17 ΓΚΠΔ)
      const id = custFromReq(req);
      if (!id) return res.status(401).json({ error: "Δεν είσαι συνδεδεμένος." });
      const c = await getCustomer(id);
      if (!c || !c.pw_hash || !checkPw(String(b.password || ""), c.pw_hash)) return res.status(400).json({ error: "Λάθος κωδικός." });
      await eraseCustomer(id);
      res.setHeader("Set-Cookie", custCookie(null));
      return res.status(200).json({ ok: true });
    }

    if (action === "logout") {
      res.setHeader("Set-Cookie", custCookie(null));
      return res.status(200).json({ ok: true });
    }

    if (action === "login") {
      const c = await findCustomerByEmail(b.email || "");
      if (!c || !checkPw(b.password || "", c.pw_hash)) return res.status(400).json({ error: "Λάθος email ή κωδικός." });
      res.setHeader("Set-Cookie", custCookie(c.id));
      return res.status(200).json({ ok: true });
    }

    if (action === "register") {
      const name = String(b.name || "").trim().slice(0, 80);
      const email = String(b.email || "").trim().toLowerCase().slice(0, 120);
      const phone = normPhone(b.phone);
      const pw = String(b.password || "");
      if (name.length < 2) return res.status(400).json({ error: "Συμπλήρωσε το όνομά σου." });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Το email δεν φαίνεται σωστό." });
      if (!validPhone(phone)) return res.status(400).json({ error: "Το τηλέφωνο δεν φαίνεται σωστό." });
      if (pw.length < 6) return res.status(400).json({ error: "Ο κωδικός θέλει τουλάχιστον 6 χαρακτήρες." });
      if (await findCustomerByEmail(email)) return res.status(400).json({ error: "Υπάρχει ήδη λογαριασμός με αυτό το email. Κάνε σύνδεση." });
      // Αν έχει ξαναπαραγγείλει με αυτό το τηλέφωνο (χωρίς λογαριασμό), κρατάμε το ιστορικό του
      const prev = await findCustomerByPhone(phone);
      let id;
      if (prev && !prev.pw_hash) {
        await updateCustomer(prev.id, { name, email, pw_hash: hashPw(pw) });
        id = prev.id;
      } else if (prev && prev.pw_hash) {
        return res.status(400).json({ error: "Υπάρχει ήδη λογαριασμός με αυτό το τηλέφωνο. Κάνε σύνδεση." });
      } else {
        id = (await createCustomer({ name, email, phone, pw_hash: hashPw(pw) })).id;
      }
      res.setHeader("Set-Cookie", custCookie(id));
      return res.status(200).json({ ok: true });
    }

    // Λογαριασμός με ένα κλικ μετά από παραγγελία (στοιχεία από την παραγγελία, μόνο κωδικός)
    if (action === "claim") {
      const o = await getOrder({ id: String(b.order_id || "") });
      if (!o || !o.customer_id || Date.now() - new Date(o.created_at) > 48 * 36e5) return res.status(400).json({ error: "Δεν είναι δυνατό — φτιάξε λογαριασμό από τη σελίδα «Ο λογαριασμός μου»." });
      const c = await getCustomer(o.customer_id);
      if (!c) return res.status(400).json({ error: "Σφάλμα." });
      if (c.pw_hash) return res.status(400).json({ error: "Υπάρχει ήδη λογαριασμός — κάνε σύνδεση." });
      const email = String(b.email || o.email || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Βάλε ένα σωστό email." });
      if (String(b.password || "").length < 6) return res.status(400).json({ error: "Ο κωδικός θέλει τουλάχιστον 6 χαρακτήρες." });
      if (await findCustomerByEmail(email)) return res.status(400).json({ error: "Υπάρχει ήδη λογαριασμός με αυτό το email — κάνε σύνδεση." });
      await updateCustomer(c.id, { email, pw_hash: hashPw(b.password) });
      res.setHeader("Set-Cookie", custCookie(c.id));
      return res.status(200).json({ ok: true });
    }

    if (action === "update") {
      const id = custFromReq(req);
      if (!id) return res.status(401).json({ error: "Συνδέσου ξανά." });
      const patch = {};
      if (b.name) patch.name = String(b.name).trim().slice(0, 80);
      if (Array.isArray(b.addresses)) patch.addresses = b.addresses.slice(0, 5);
      if (b.password) {
        if (String(b.password).length < 6) return res.status(400).json({ error: "Ο κωδικός θέλει τουλάχιστον 6 χαρακτήρες." });
        patch.pw_hash = hashPw(b.password);
      }
      await updateCustomer(id, patch);
      return res.status(200).json({ ok: true });
    }
    return res.status(404).end();
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: e.message });
  }
}
