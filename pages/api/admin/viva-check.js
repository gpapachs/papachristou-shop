import { isAuthed } from "../../../lib/auth";
import { getVivaAccessToken, VIVA_API_URL, vivaConfigured } from "../../../lib/viva";

// Έλεγχος (χωρίς έκδοση παραστατικού) αν ο λογαριασμός Viva έχει πρόσβαση στο Fiscalisation API.
// 1) Διαβάζουμε τα δικαιώματα (scopes) του token.
// 2) Στέλνουμε κενό αίτημα στο receipts:sign — ένα κενό αίτημα απορρίπτεται πάντα ως άκυρο,
//    οπότε δεν εκδίδεται τίποτα· απλώς βλέπουμε αν η απάντηση είναι «απαγορεύεται» (403) ή «άκυρο» (400).
export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  if (!vivaConfigured()) return res.status(200).json({ configured: false });
  try {
    const token = await getVivaAccessToken();
    let claims = {};
    try { claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")); } catch {}
    const r = await fetch(`${VIVA_API_URL}/fiscalization/v1/receipts:sign`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    const body = (await r.text()).slice(0, 600);
    return res.status(200).json({
      configured: true,
      scopes: claims.scope || null,
      roles: claims.role || claims.roles || null,
      probe: { status: r.status, body },
    });
  } catch (e) {
    return res.status(200).json({ configured: true, error: e.message });
  }
}
