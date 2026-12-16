// Ημερολόγιο ευαίσθητων κινήσεων του POS (ακυρώσεις, αλλαγές τιμής/εκπτώσεις, μεταφορές, «τελείωσε», παραδόσεις ταμείου…)
import { isAuthed } from "../../../lib/auth";
import { db } from "../../../lib/orders";

const KINDS = ["cancel_note", "cancel_round", "void", "void_table", "auto_close", "move", "move_out", "move_in", "merge_in", "merge_out", "price", "soldout", "soldout_back", "handover", "credit", "receipt_copy", "reopen", "pos_abort"];

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  try {
    const s = await db();
    const from = req.query.from ? new Date(String(req.query.from)).toISOString() : new Date(Date.now() - 2 * 864e5).toISOString();
    const to = req.query.to ? new Date(String(req.query.to)).toISOString() : new Date().toISOString();
    let q = s.from("pos_events").select("id,ticket_id,kind,who,data,at").gte("at", from).lte("at", to).order("id", { ascending: false }).limit(1000);
    q = req.query.kind ? q.eq("kind", String(req.query.kind)) : q.in("kind", KINDS);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const tids = [...new Set((data || []).map((e) => e.ticket_id).filter(Boolean))];
    const { data: tks } = tids.length ? await s.from("pos_tickets").select("id,table_name,kind").in("id", tids) : { data: [] };
    const tn = new Map((tks || []).map((t) => [t.id, t.table_name]));
    return res.json({ list: (data || []).map((e) => ({ ...e, table: tn.get(e.ticket_id) || (e.data && e.data.table) || null })), kinds: KINDS });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
