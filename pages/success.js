import { pushNewOrder } from "../lib/webpush";
import { getOrder, updateOrder, bumpCustomer } from "../lib/orders";
import { getVivaTransaction } from "../lib/viva";

// Εδώ γυρίζει ο πελάτης από το Viva μετά από επιτυχημένη πληρωμή (?s=<orderCode>&t=<transactionId>).
// Επιβεβαιώνουμε την πληρωμή απευθείας με το Viva (δεν εμπιστευόμαστε μόνο το link) και πάμε στην κατάσταση παραγγελίας.
export async function getServerSideProps({ query }) {
  const s = String(query.s || "");
  const t = String(query.t || "");
  try {
    const o = s ? await getOrder({ viva: s }) : null;
    if (!o) return { redirect: { destination: "/paraggelia", permanent: false } };
    if (!o.paid && t) {
      try {
        const tx = await getVivaTransaction(t);
        const ok = tx && tx.statusId === "F" && String(tx.orderCode) === String(o.viva_order_code) && Math.round(Number(tx.amount) * 100) >= o.total_cents;
        if (ok) {
          await updateOrder(o.id, { paid: true, viva_tx_id: t, status: o.status === "awaiting_payment" ? "new" : o.status });
          if (o.status === "awaiting_payment") { await bumpCustomer(o.customer_id, o.total_cents); await pushNewOrder({ ...o, paid: true }); }
        }
      } catch (e) { console.error("success verify", e); }
    }
    return { redirect: { destination: `/paraggelia/katastasi?id=${o.id}`, permanent: false } };
  } catch (e) {
    console.error(e);
    return { redirect: { destination: "/paraggelia", permanent: false } };
  }
}

export default function Success() { return null; }
