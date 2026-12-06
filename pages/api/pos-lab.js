// Δοκιμαστικό εργαστήριο POS — ΜΟΝΟ στο staging της Wrapp. Προστασία: μυστικό στο menu.id = "pos_lab" (data.secret).
import { wrappIsStaging, wrappConfigured } from "../../lib/wrapp";
import * as P from "../../lib/wrappPos";

async function secretOk(req) {
  const given = String(req.headers["x-lab-secret"] || "");
  if (given.length < 20) return false;
  const { createClient } = await import("@supabase/supabase-js");
  const s = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data } = await s.from("menu").select("data").eq("id", "pos_lab").maybeSingle();
  const secret = data && data.data && data.data.secret;
  return !!secret && secret === given;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).end();
  if (!(await secretOk(req))) return res.status(403).json({ error: "forbidden" });
  if (!wrappConfigured() || !wrappIsStaging()) return res.status(400).json({ error: "Μόνο σε staging της Wrapp." });
  const b = req.body || {};
  try {
    let out;
    switch (b.action) {
      case "books": out = await P.billingBooks(); break;
      case "create_book": out = await P.createBillingBook(b); break;
      case "note": out = await P.issueOrderNote(b); break;
      case "cancel": out = await P.cancelOrderNote(b); break;
      case "receipt": out = await P.issueTableReceipt(b); break;
      case "open": out = await P.openOrderNotes(); break;
      case "close": out = await P.closeTable(b.tableId); break;
      default: return res.status(400).json({ error: "action" });
    }
    return res.status(200).json({ ok: true, out });
  } catch (e) {
    return res.status(200).json({ ok: false, error: e.message });
  }
}
