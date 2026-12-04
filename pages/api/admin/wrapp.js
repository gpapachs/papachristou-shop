import { isAuthed } from "../../../lib/auth";
import { listBillingBooks, wrappConfigured, wrappIsStaging } from "../../../lib/wrapp";

// Σειρές αποδείξεων της Wrapp (για επιλογή στις ρυθμίσεις)
export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  if (!wrappConfigured()) return res.status(200).json({ configured: false, books: [] });
  try {
    const books = await listBillingBooks();
    return res.status(200).json({ configured: true, staging: wrappIsStaging(), books: books.filter((b) => b.type === "11.1") });
  } catch (e) {
    return res.status(200).json({ configured: true, error: e.message, books: [] });
  }
}
