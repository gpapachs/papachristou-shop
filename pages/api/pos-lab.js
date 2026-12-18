// Δοκιμαστικό εργαστήριο POS — ΜΟΝΟ στο staging της Wrapp. Προστασία: μυστικό στο menu.id = "pos_lab" (data.secret).
import { wrappIsStaging, wrappConfigured } from "../../lib/wrapp";
import * as P from "../../lib/wrappPos";
import * as POS from "../../lib/pos";
import { ticketPng, ticketEscPos } from "../../lib/ticketRender";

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
  { const { posLive } = await import("../../lib/wrappPos"); if (await posLive(true)) return res.status(400).json({ error: "Το ταμείο είναι σε live — το εργαστήριο δοκιμών είναι κλειστό." }); }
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
      case "render": {
        if (b.job) { const png = await ticketPng(b.job, {}); out = { png: Buffer.from(png).toString("base64"), esc_bytes: (await ticketEscPos(b.job, {})).length }; break; }
        const job = { kind: "order", body: { table: "ΜΕΣΑ 2", waiter: "Γιώργος", round: 1, lines: [{ qty: 2, name: "Κοντοσούβλι Χοιρινό μερίδα", extras: ["Τζατζίκι"] }] } };
        const png = await ticketPng(job, {}); const esc = await ticketEscPos(job, {});
        out = { png: Buffer.from(png).toString("base64"), esc_bytes: esc.length }; break;
      }
      // δοκιμή της πλήρους λογικής του POS (χρήστης «Claude test»)
      case "pos": {
        const who = { name: "Claude test", role: "admin" };
        const fn = { floor: () => POS.floor(), open: () => POS.openTicket(b.table_id, who), view: () => POS.ticketView(b.ticket_id),
          add: () => POS.addDraft(b.ticket_id, { itemId: b.item_id, qty: b.qty || 1, notes: b.notes, extras: b.extras }, who), send: () => POS.sendRound(b.ticket_id, who), note: () => POS.issueNotes(b.ticket_id, who),
          cancel: () => POS.cancelQty(b.ticket_id, b.line_id, b.qty, b.reason, who), checkout_all: () => POS.checkout(b.ticket_id, { service: b.service, payment: b.payment }, who), void: () => POS.voidTicket(b.ticket_id, who), draft: () => POS.updateDraft(b.ticket_id, b.line_id, { qty: b.qty }), pay: () => POS.pay(b.ticket_id, { sel: b.sel, all: b.all, payment: b.payment }, who),
          catalog: () => POS.catalog(), counter: () => POS.openCounter(b.kind, b.customer, who), caller: () => POS.lookupCaller(b.number), calls: () => POS.recentCalls(),
          checkout: () => POS.checkout(b.ticket_id, { service: b.service, payment: b.payment }, who), print_receipt: () => POS.printReceipt(b.ticket_id, who), jobs: async () => (await (await import("../../lib/orders")).db()).from("pos_print_jobs").select("*").order("id", { ascending: false }).limit(b.limit || 3) }[b.op];
        if (!fn) throw new Error("op");
        out = await fn(); break;
      }
      default: return res.status(400).json({ error: "action" });
    }
    return res.status(200).json({ ok: true, out });
  } catch (e) {
    return res.status(200).json({ ok: false, error: e.message });
  }
}
