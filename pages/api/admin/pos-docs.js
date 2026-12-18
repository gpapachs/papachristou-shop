// Αρχείο παραστατικών ταμείου: δελτία 8.6 (ΔΕΠΑ), ακυρώσεις δελτίων, αποδείξεις 11.1 και πιστωτικά 11.4
import { isAuthed } from "../../../lib/auth";
import { db } from "../../../lib/orders";
import { printDepa, printReceipt } from "../../../lib/pos";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  const s = await db();
  try {
    if (req.method === "POST") {
      const b = req.body || {};
      if (b.action === "receipt") return res.json(await printReceipt(0, { name: "Διαχειριστής" }, { receiptId: Number(b.id), copy: true }).catch((e) => ({ error: e.message })));
      if (b.action === "depa") return res.json(await printDepa(Number(b.ticket_id), null, { name: "Διαχειριστής" }).catch((e) => ({ error: e.message })));
      return res.status(400).json({ error: "Άγνωστη ενέργεια." });
    }
    const to = req.query.to ? new Date(req.query.to + "T23:59:59+02:00").toISOString() : new Date().toISOString();
    const from = req.query.from ? new Date(req.query.from + "T00:00:00+02:00").toISOString() : new Date(Date.now() - 7 * 864e5).toISOString();
    const [{ data: evs }, { data: rcs }] = await Promise.all([
      s.from("pos_events").select("id,ticket_id,kind,who,data,at").in("kind", ["note", "cancel_note", "credit"]).gte("at", from).lte("at", to).order("id", { ascending: false }).limit(3000),
      s.from("pos_receipts").select("id,ticket_id,payment,total_cents,receipt_mark,receipt_num,receipt_url,receipt_id,lines,marks,waiter,created_at").gte("created_at", from).lte("created_at", to).order("id", { ascending: false }).limit(3000),
    ]);
    const tids = [...new Set([...(evs || []).map((e) => e.ticket_id), ...(rcs || []).map((r) => r.ticket_id)].filter(Boolean))];
    const { data: tks } = tids.length ? await s.from("pos_tickets").select("id,table_name,kind,status").in("id", tids) : { data: [] };
    const tk = new Map((tks || []).map((t) => [t.id, t]));
    const sum = (ls) => (ls || []).reduce((a, l) => a + (l.qty || 0) * (l.price_cents || 0), 0);
    const nMarks = (evs || []).filter((e) => e.kind === "note" && e.data && e.data.mark).map((e) => String(e.data.mark));
    const { data: rds } = nMarks.length ? await s.from("pos_rounds").select("note_mark,note_num").in("note_mark", nMarks) : { data: [] };
    const nnum = new Map((rds || []).filter((r) => r.note_num != null).map((r) => [String(r.note_mark), r.note_num]));
    const has = (x) => x != null && x !== "";
    const docs = [];
    for (const e of evs || []) {
      const d = e.data || {};
      const t = tk.get(e.ticket_id) || {};
      if (e.kind === "note") docs.push({ type: "8.6", label: "ΔΕΠΑ (δελτίο παραγγελίας)", at: d.at || e.at, ticket_id: e.ticket_id, table: t.table_name, who: e.who, mark: d.mark, num: [d.series, has(d.num) ? d.num : nnum.get(String(d.mark))].filter(has).join(" "), total: d.lines ? sum(d.lines) : null, items: d.items || (d.lines || []).map((l) => `${l.qty}× ${l.name}`), reissue: d.reissue_of || null });
      if (e.kind === "cancel_note") docs.push({ type: "8.6x", label: "Ακύρωση ΔΕΠΑ", at: e.at, ticket_id: e.ticket_id, table: t.table_name, who: e.who, mark: d.cancel_mark, of: d.mark, reason: d.reason });
      if (e.kind === "credit") docs.push({ type: "11.4", label: "Πιστωτικό λιανικής", at: e.at, ticket_id: e.ticket_id, table: t.table_name, who: e.who, mark: d.mark, of: d.receipt_mark, total: -(d.total || 0), payment: d.payment, reason: d.reason });
    }
    for (const r of rcs || []) {
      const t = tk.get(r.ticket_id) || {};
      docs.push({ type: "11.1", id: r.id, label: "Απόδειξη λιανικής", at: r.created_at, ticket_id: r.ticket_id, table: t.table_name, who: r.waiter, mark: r.receipt_mark, num: r.receipt_num, url: r.receipt_url, total: r.total_cents, payment: r.payment, marks: r.marks || [], items: (r.lines || []).map((l) => `${l.qty}× ${l.name}`), provider: /^pos-r-/.test(String(r.receipt_id || "")) ? "Viva" : "Wrapp" });
    }
    docs.sort((a, b) => (a.at < b.at ? 1 : -1));
    return res.json({ from, to, docs });
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
}
