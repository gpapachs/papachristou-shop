import { staffLogin, setPosCookie, clearPosCookie, posUser, staffById } from "../../../lib/posAuth";
import { pinLogin, trustDevice, isTrusted, trustIfNew } from "../../../lib/posPin";
import * as POS from "../../../lib/pos";
import * as DAY from "../../../lib/posDay";
import * as KDS from "../../../lib/kds";
import { allow } from "../../../lib/ratelimit";
import { permsFor, ACTION_PERM, PERM_LABEL } from "../../../lib/posRoles";

// API του POS (σερβιτόροι). Όλες οι κινήσεις περνούν από εδώ με τον χρήστη του cookie pos_auth.
const PAYS = ["cash", "card", "iris"];
const MUT = new Set(["fire", "move", "cancel-round", "void-table", "add", "clear", "draft", "send", "cancel", "pay", "checkout", "dispatch", "note", "void", "close", "cancel-order", "customer", "reopen"]);
const CID = (x) => { const v = String(x || ""); if (!/^[0-9a-f-]{36}$/i.test(v)) throw Object.assign(new Error("Η παραγγελία δεν είναι πια ανοιχτή."), { gone: true }); return v; };

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const action = req.query.action;
  try {
    if (action === "login") {
      if (req.method !== "POST") return res.status(405).end();
      if (!allow(req, "pos-login", 10, 15 * 60000)) return res.status(429).json({ error: "Πολλές προσπάθειες. Δοκίμασε σε λίγο." });
      const u = await staffLogin(req.body && req.body.username, req.body && req.body.password);
      if (!u) { await new Promise((r) => setTimeout(r, 700)); return res.status(401).json({ error: "Λάθος όνομα χρήστη ή κωδικός." }); }
      setPosCookie(res, u);
      try { await trustDevice(String(req.headers["x-pos-dev"] || "").slice(0, 40), u.name); } catch {}
      return res.status(200).json({ user: u, trusted: true });
    }
    if (action === "pin-login") {
      if (req.method !== "POST") return res.status(405).end();
      if (!allow(req, "pos-pin", 20, 10 * 60000)) return res.status(429).json({ error: "Πολλές προσπάθειες. Δοκίμασε σε λίγο." });
      let uid;
      try { uid = await pinLogin(String((req.body && req.body.pin) || ""), String(req.headers["x-pos-dev"] || "").slice(0, 40)); }
      catch (e) { return res.status(403).json({ error: e.message }); }
      const u = uid && (await staffById(uid));
      if (!u) { await new Promise((r) => setTimeout(r, 600)); return res.status(401).json({ error: "Λάθος PIN." }); }
      setPosCookie(res, u);
      return res.status(200).json({ user: u });
    }
    if (action === "pin-ok") return res.json({ trusted: await isTrusted(String(req.headers["x-pos-dev"] || "").slice(0, 40)) });
    if (action === "logout") { clearPosCookie(res); return res.status(200).json({ ok: true }); }

    const who0 = await posUser(req);
    if (!who0) return res.status(401).json({ error: "Σύνδεση ξανά." });
    trustIfNew(String(req.headers["x-pos-dev"] || "").slice(0, 40), who0.name).catch(() => {});
    const pr = await permsFor(who0);
    const who = { ...who0, posRole: pr.role, perms: pr.perms, devPrinter: Number(req.headers["x-pos-printer"]) || null, devPrinterDepa: Number(req.headers["x-pos-printer-depa"]) || null, dev: String(req.headers["x-pos-dev"] || "").slice(0, 40) || null };
    const b = req.body || {};
    const q = req.query;
    // δικαιώματα ρόλου
    {
      let need = ACTION_PERM[action];
      if (action === "print-receipt" && b.copy) need = "reprint_receipt";
      if ((action === "pay" || action === "checkout" || action === "dispatch") && b.invoice) need = "invoice";
      if (action === "dispatch" && b.payment && !b.invoice) need = "pay";
      if (need && !who.perms.includes(need)) return res.status(403).json({ error: `Δεν έχεις δικαίωμα: ${PERM_LABEL[need] || need}. Ζήτα από τον διαχειριστή.` });
    }
    // αλλαγές σε παραγγελία που κρατά άλλη συσκευή → απορρίπτονται
    if (req.method === "POST" && b.ticket_id && /^[0-9a-f-]{36}$/i.test(String(b.ticket_id)) && MUT.has(action)) {
      try { await POS.assertUnlocked(String(b.ticket_id), who); } catch (e) { if (e.locked) return res.status(423).json({ error: e.message, locked: true }); throw e; }
    }

    switch (action) {
      case "me": { let F = null; try { const { loadFeatures } = await import("../../../lib/posFeaturesServer"); F = await loadFeatures(); } catch {} return res.json({ user: who, F }); }
      case "catalog": return res.json(await POS.catalogFast());
      case "soldout": return res.json(await POS.setSoldOut(String(b.item_id), !!b.on, who));
      case "cat-admin": return res.json(await POS.catAdmin());
      case "cat-edit": return res.json(await POS.catEdit(String(b.cat_id), b, who));
      case "item-active": return res.json(await POS.itemActive(String(b.item_id), !!b.on, who));
      case "floor": { try { await POS.sweep(); } catch {} return res.json(await POS.floor(who)); }
      case "lock": return res.json(await POS.lockCart(CID(b.ticket_id), who, b.mode, !!b.force));
      case "unlock": return res.json(await POS.unlockCart(CID(b.ticket_id), who));
      case "open": { const o = await POS.openTicketEx(Number(b.table_id), who); return res.json({ ticket_id: o.id, fresh: o.fresh }); }
      case "covers": await POS.setCovers(CID(b.ticket_id), b.n, who); return res.json(await POS.ticketView(CID(b.ticket_id)));
      case "seat": return res.json({ ticket_id: await POS.seatReservation(Number(b.res_id), Number(b.table_id) || null, who) });
      case "counter": {
        const id = await POS.openCounter(b.kind, b.customer, who);
        if (b.call_id) await POS.markCall(Number(b.call_id), id);
        return res.json({ ticket_id: id });
      }
      case "customer": { await POS.updateCustomer(CID(b.ticket_id), b.customer, who); return res.json(await POS.ticketView(CID(b.ticket_id))); }
      case "calls": return res.json({ calls: await POS.recentCalls() });
      case "platform-inbox": return res.json(await POS.platformInbox());
      case "platform-done": return res.json(await POS.platformDone(Number(b.id)));
      case "caller": return res.json(await POS.lookupCaller(String(q.number || b.number || "")));
      case "call-done": await POS.markCall(Number(b.id)); return res.json({ ok: true });
      case "ticket": return res.json(await POS.ticketView(CID(q.id || b.id)));
      case "add": await POS.addDraft(CID(b.ticket_id), { itemId: b.item_id, qty: Number(b.qty) || 1, notes: b.notes, extras: b.extras }, who); return res.json(await POS.ticketView(CID(b.ticket_id)));
      case "clear": await POS.clearDrafts(CID(b.ticket_id)); return res.json(await POS.ticketView(CID(b.ticket_id)));
      case "draft": await POS.updateDraft(CID(b.ticket_id), String(b.line_id), { qty: b.qty != null ? Number(b.qty) : undefined, notes: b.notes, extras: Array.isArray(b.extras) ? b.extras : undefined, price_cents: b.price_cents != null ? Number(b.price_cents) : undefined, reason: b.reason, hold: b.hold !== undefined ? !!b.hold : undefined }, who); return res.json(await POS.ticketView(CID(b.ticket_id)));
      case "send": { const r = await POS.sendRound(CID(b.ticket_id), who); return res.json(b.view ? { ...r, view: await POS.ticketView(CID(b.ticket_id)) } : r); }
      case "cancel": await POS.cancelQty(CID(b.ticket_id), String(b.line_id), Number(b.qty) || 1, b.reason, who); if (await POS.closeIfEmpty(CID(b.ticket_id), who)) return res.json({ closed: true }); return res.json(await POS.ticketView(CID(b.ticket_id)));
      case "pay": { const r = await POS.pay(CID(b.ticket_id), { sel: b.sel, all: !!b.all, payment: PAYS.includes(b.payment) ? b.payment : "cash", invoice: b.invoice || null, term: b.term || null }, who); return res.json({ ...r, view: r.closed ? null : await POS.ticketView(CID(b.ticket_id)) }); }
      case "checkout": { const r = await POS.checkout(CID(b.ticket_id), { service: b.service === "hand" ? "ΣΤΟ ΧΕΡΙ" : b.service === "pack" ? "ΠΑΚΕΤΟ" : null, payment: PAYS.includes(b.payment) ? b.payment : "cash", invoice: b.invoice || null, term: b.term || null }, who); return res.json({ ...r, view: r.closed ? null : await POS.ticketView(CID(b.ticket_id)) }); }
      case "deliveryman": return res.json(await POS.sendDeliveryman(CID(b.ticket_id), who));
      case "dispatch": { const r = await POS.dispatch(CID(b.ticket_id), { payment: PAYS.includes(b.payment) ? b.payment : null, noPrint: !!b.noPrint, invoice: b.invoice || null, term: b.term || null }, who); return res.json(r); }
      case "note": { await POS.setNote(CID(b.ticket_id), b.note, who); return res.json(await POS.ticketView(CID(b.ticket_id))); }
      case "history": return res.json({ list: await POS.counterHistory() });
      case "day": return res.json(await DAY.dayView());
      case "posts": return res.json({ list: await POS.postList() });
      case "reprint": return res.json(await POS.reprintOrder(CID(b.ticket_id), b.printer_id || null, who, b.mode === "summary" ? "summary" : null));
      case "bill": return res.json(await POS.printBill(CID(b.ticket_id), who, { parked: !!b.parked }));
      case "day-x": return res.json(await DAY.printX(who));
      case "day-z": return res.json(await DAY.closeZ(who, { force: !!b.force, counted: b.counted }));
      case "day-handover": return res.json(await DAY.handover(String(b.waiter || ""), b.counted, who));
      case "day-reprint": return res.json(await DAY.reprintZ(b.n, who));
      case "day-settle": return res.json(await DAY.settleOpen(String(b.cart_id || ""), b.mode, who, b.reason));
      case "cancel-order": return res.json(await POS.cancelCounterOrder(Number(b.ticket_id), b.reason, who));
      case "reopen": return res.json(await POS.reopenCounter(Number(b.ticket_id), who));
      case "pay-outcome": return res.json(await POS.payOutcome(String(b.ticket_id), b.ticket_no, b.since));
      case "pay-status": { const r = await POS.payStatus(CID(b.ticket_id), who); return res.json(r); }
      case "pay-abort": { const r = await POS.payAbort(CID(b.ticket_id), who); return res.json(r); }
      case "issue-note": return res.json(await POS.issueNotes(CID(b.ticket_id), who));
      case "print-depa": { const v = await POS.ticketView(CID(b.ticket_id)); if (!v.ticket.ticket_no) throw new Error("Δεν έχει σταλεί γύρος."); return res.json(await POS.printDepa(v.ticket.ticket_no, b.round_id ? Number(b.round_id) : null, who)); }
      case "print-receipt": return res.json(await POS.printReceipt(Number(b.ticket_id), who, { receiptId: b.receipt_id ? Number(b.receipt_id) : null, copy: !!b.copy }));
      case "vat": return res.json(await POS.lookupVat(String(b.vat || q.vat || "")));
      case "inv-customers": return res.json({ list: await POS.invoiceCustomers(String(q.q || "")) });
      case "receipts": return res.json({ list: await POS.recentReceipts() });
      case "void": await POS.voidTicket(CID(b.ticket_id), who); return res.json({ ok: true });
      case "kds": return res.json(await KDS.kdsFeed());
      case "ready": return res.json(await KDS.kdsReady());
      case "fire": await POS.fireHeld(CID(b.ticket_id), who); return res.json(await POS.ticketView(CID(b.ticket_id)));
      case "kds-done": return res.json(await KDS.kdsDone(b.id, b.idx, b.n));
      case "kds-close": return res.json(await KDS.kdsClose(b.id, b.op));
      case "kds-print": return res.json(await KDS.kdsPrintHour(b, who));
      case "kds-pready": return res.json(await KDS.kdsPendReady(b.id, b.op));
      case "move": return res.json(await POS.moveTable(CID(b.ticket_id), Number(b.table_id), who, b.sel && typeof b.sel === "object" ? b.sel : null));
      case "cancel-round": await POS.cancelRound(CID(b.ticket_id), Number(b.round_id), b.reason, who); if (await POS.closeIfEmpty(CID(b.ticket_id), who)) return res.json({ closed: true }); return res.json(await POS.ticketView(CID(b.ticket_id)));
      case "void-table": await POS.voidTableOrder(CID(b.ticket_id), b.reason, who); return res.json({ ok: true });
      case "close": await POS.closeTicket(CID(b.ticket_id), who); return res.json({ ok: true });
      case "open-notes": if (who.role !== "admin") return res.status(403).json({ error: "Μόνο διαχειριστές." }); return res.json({ notes: await POS.openNotes() });
      default: return res.status(404).json({ error: "Άγνωστη ενέργεια." });
    }
  } catch (e) {
    console.error("pos", action, e.message);
    return res.status(e.gone ? 410 : 400).json({ error: e.message, gone: !!e.gone });
  }
}
