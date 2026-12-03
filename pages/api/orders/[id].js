import { getOrder, publicOrder } from "../../../lib/orders";

// Κατάσταση παραγγελίας για τον πελάτη (το id είναι μυστικό UUID, το έχει μόνο όποιος έκανε την παραγγελία)
export default async function handler(req, res) {
  const id = String(req.query.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(404).json({ error: "Δεν βρέθηκε." });
  try {
    const o = await getOrder({ id });
    if (!o) return res.status(404).json({ error: "Δεν βρέθηκε." });
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json(publicOrder(o));
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
