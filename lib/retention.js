// Διαγραφή προσωπικών στοιχείων μετά το τέλος της διάρκειας διατήρησης (ΓΚΠΔ άρθρο 5 παρ. 1 ε).
// Τρέχει το πολύ μία φορά την ημέρα, όταν ανοίγει το διαχειριστικό.
//  · Παραγγελίες > 24 μήνες: σβήνονται όνομα, τηλέφωνο, email, διεύθυνση, σχόλια (μένουν ποσά/είδη ανώνυμα)
//  · Πελάτες χωρίς λογαριασμό, χωρίς παραγγελία για 24 μήνες: ανωνυμοποίηση
//  · Κρατήσεις > 24 μήνες: σβήνονται όνομα, τηλέφωνο, email, σχόλια
import { db } from "./orders";

const MONTHS = 24;
let lastRunDay = "";

export async function runRetention(force = false) {
  const today = new Date().toISOString().slice(0, 10);
  if (!force && lastRunDay === today) return null;
  const s = await db();
  const { data: mark } = await s.from("menu").select("data").eq("id", "retention").maybeSingle();
  if (!force && mark && mark.data && mark.data.day === today) { lastRunDay = today; return null; }
  const cutoff = new Date(Date.now() - MONTHS * 30.44 * 864e5).toISOString();
  const out = { day: today, orders: 0, customers: 0, reservations: 0, errors: [] };

  try {
    const { data, error } = await s.from("shop_orders")
      .update({ name: "—", phone: "", email: null, address: null, notes: null })
      .lt("created_at", cutoff).neq("name", "—").select("id");
    if (error) throw error;
    out.orders = (data || []).length;
  } catch (e) { out.errors.push("orders: " + e.message); }

  try {
    const { data: olds, error } = await s.from("shop_customers").select("id,last_order_at,created_at,pw_hash,name")
      .is("pw_hash", null).neq("name", "—").limit(500);
    if (error) throw error;
    for (const c of olds || []) {
      const last = c.last_order_at || c.created_at;
      if (last && last < cutoff) {
        const { error: e2 } = await s.from("shop_customers")
          .update({ name: "—", phone: "deleted-" + c.id, email: null, addresses: [], notes: null }).eq("id", c.id);
        if (e2) throw e2;
        out.customers++;
      }
    }
  } catch (e) { out.errors.push("customers: " + e.message); }

  try {
    const day = cutoff.slice(0, 10);
    const { data, error } = await s.from("reservations")
      .update({ name: "—", phone: "", email: null, notes: null })
      .lt("res_date", day).neq("name", "—").select("id");
    if (error) throw error;
    out.reservations = (data || []).length;
  } catch (e) { out.errors.push("reservations: " + e.message); }

  await s.from("menu").upsert({ id: "retention", data: out, updated_at: new Date().toISOString() });
  lastRunDay = today;
  if (out.errors.length) console.error("retention", out.errors);
  return out;
}

// Διαγραφή/ανωνυμοποίηση ενός πελάτη (αίτημα διαγραφής). Οι παραγγελίες μένουν ανώνυμες για τα λογιστικά.
export async function eraseCustomer(id) {
  const s = await db();
  const { error: e1 } = await s.from("shop_orders").update({ name: "—", phone: "", email: null, address: null, notes: null }).eq("customer_id", id);
  if (e1) throw new Error(e1.message);
  const { error: e2 } = await s.from("shop_customers")
    .update({ name: "—", phone: "deleted-" + id, email: null, pw_hash: null, addresses: [], notes: null }).eq("id", id);
  if (e2) throw new Error(e2.message);
  return true;
}
