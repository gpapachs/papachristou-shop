import { isAuthed, isOrdersAuthed, ordersUser } from "../../../lib/auth";
import { listOrders, getOrder, updateOrder, getOrderSettings, saveOrderSettings } from "../../../lib/orders";
import { sendToDeliveryman, deliverymanConfigured, geocode } from "../../../lib/deliveryman";
import { issueReceipt, wrappConfigured, wrappIsStaging, issueSiteCredit } from "../../../lib/wrapp";
import { issueVivaReceipt, vivaFiscalReady, startVivaFiscal, issueVivaCredit } from "../../../lib/vivafiscal";

// Είναι έτοιμος ο πάροχος αποδείξεων που έχει επιλεγεί;
const receiptReady = (cfg) => (cfg.receipt_provider === "viva" ? vivaFiscalReady(cfg) : wrappConfigured() && !!(cfg.wrapp_live ? cfg.wrapp_book_id_live : cfg.wrapp_book_id));
import { getMenu } from "../../../lib/store";
import { getVivaTransaction, refundVivaTransaction, vivaRefundReady } from "../../../lib/viva";
import { addDemo, removeDemo, getDemo } from "../../../lib/demoReceipts";
import { wrappCall, WRAPP_LICENSE } from "../../../lib/wrapp";
import { runRetention } from "../../../lib/retention";

async function productCats() {
  const m = await getMenu();
  const map = {};
  (m.products || []).forEach((p) => { map[p.id] = p; });
  return map;
}
const isTestOrder = (o) => /^\s*\[?δοκιμη/.test(String(o.notes || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());

// Στοιχεία της πληρωμής με κάρτα (Viva) για την απόδειξη: κωδικός συναλλαγής, ώρα, 4 τελευταία ψηφία
async function payInfo(o) {
  if (o.payment !== "card" || !o.viva_tx_id) return null;
  const pay = { provider: "viva", tx: String(o.viva_tx_id) };
  try {
    const t = await getVivaTransaction(pay.tx);
    if (t) {
      if (t.insDate) pay.at = t.insDate;
      const last = String(t.cardNumber || "").replace(/\D/g, "").slice(-4);
      if (last.length === 4) pay.card = last;
    }
  } catch {}
  return pay;
}

// DeliveryMan: πότε στέλνεται αυτόματα μια διανομή — "manual" | "accept" | "receipt" (με την έκδοση απόδειξης)
const dmTrigger = (cfg) => cfg.deliveryman_trigger || (cfg.deliveryman_auto ? "accept" : "manual");
async function autoCourier(order, cfg, when) {
  if (order.method !== "delivery" || dmTrigger(cfg) !== when || !deliverymanConfigured()) return order;
  if (order.courier && order.courier.sent_at) return order;
  let o = order;
  if (!o.address || o.address.lat == null || o.address.lng == null) {
    const pos = o.address ? await geocode(o.address).catch(() => null) : null;
    if (!pos) return updateOrder(o.id, { courier: { provider: "deliveryman", error: "Η διεύθυνση δεν αντιστοιχίστηκε στον χάρτη — ΔΕΝ στάλθηκε στο DeliveryMan. Διόρθωσέ τη και πάτα «Ανάθεση σε DeliveryMan».", tried_at: new Date().toISOString() } });
    o = await updateOrder(o.id, { address: { ...o.address, ...pos } });
  }
  const ready = cfg.deliveryman_draft !== false ? null : (o.eta_min ? Math.max(0, o.eta_min - 15) : 15);
  try {
    const resp = await sendToDeliveryman(o, ready);
    return updateOrder(o.id, { courier: { provider: "deliveryman", sent_at: new Date().toISOString(), ready_in: ready, draft: ready == null, response: resp } });
  } catch (e) {
    return updateOrder(o.id, { courier: { provider: "deliveryman", error: e.message, tried_at: new Date().toISOString() } });
  }
}

async function doReceipt(o0, cfg) {
  const o = { ...o0 };
  try {
    const pay = await payInfo(o);
    if (pay) o.pay = pay;
    const cats = await productCats();
    // Δοκιμαστική παραγγελία (σχόλιο που αρχίζει με «ΔΟΚΙΜΗ»): απόδειξη ΠΑΝΤΑ στο demo της Wrapp, ποτέ πραγματική
    if (isTestOrder(o)) {
      if (!wrappIsStaging()) throw new Error("Δοκιμαστική παραγγελία: η Wrapp δεν είναι σε demo, δεν εκδίδεται απόδειξη.");
      const rec = await issueReceipt(o, { ...cfg, wrapp_live: false, wrapp_email_customer: false }, cats);
      await addDemo({ id: rec.invoice_id || o.id, created_at: new Date().toISOString(), order: { id: o.id, code: o.code, payment: o.payment, paid: o.paid, method: o.method, delivery_fee_cents: o.delivery_fee_cents || 0, total_cents: o.total_cents, items: o.items || [], name: o.name, notes: o.notes }, receipt: rec }).catch(() => {});
      return await updateOrder(o.id, { receipt: rec });
    }
    const rec = cfg.receipt_provider === "viva" ? await issueVivaReceipt(o, cfg, cats) : await issueReceipt(o, cfg, cats);
    return await updateOrder(o.id, { receipt: rec });
  } catch (e) {
    return await updateOrder(o.id, { receipt: { error: e.message, tried_at: new Date().toISOString() } });
  }
}

// Οθόνη παραγγελιών του καταστήματος
export default async function handler(req, res) {
  // Πρόσβαση: διαχειριστής ή χρήστης της εφαρμογής «Online παραγγελίες» (μόνο ροή παραγγελιών)
  if (!isOrdersAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  const admin = isAuthed(req);
  const ADMIN_ONLY = ["wrapp_demo", "wrapp_demo_fetch", "wrapp_demo_remove", "wrapp_demo_credit"];
  if (!admin && req.method === "POST" && ADMIN_ONLY.includes((req.body || {}).action)) return res.status(403).json({ error: "Μόνο από το διαχειριστικό." });
  try {
    if (req.method === "GET") {
      runRetention().catch((e) => console.error("retention", e.message)); // μία φορά την ημέρα
      let all;
      if (req.query.from) {
        // ιστορικό: διάστημα [from, to] (ημερομηνίες Αθήνας YYYY-MM-DD)
        const from = new Date(`${req.query.from}T00:00:00+02:00`);
        const to = new Date(`${req.query.to || req.query.from}T23:59:59.999+02:00`);
        if (isNaN(from) || isNaN(to)) return res.status(400).json({ error: "Μη έγκυρες ημερομηνίες." });
        all = (await listOrders({ sinceIso: from.toISOString(), limit: 5000 })).filter((o) => new Date(o.created_at) <= to);
      } else {
        const days = Math.min(90, Math.max(1, parseInt(req.query.days || "1", 10) || 1));
        const since = new Date(Date.now() - days * 864e5 - 6 * 36e5).toISOString();
        all = await listOrders({ sinceIso: since, limit: 500 });
      }
      const cfg = await getOrderSettings();
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({
        orders: all.filter((o) => o.status !== "awaiting_payment"),
        awaiting: all.filter((o) => o.status === "awaiting_payment").length,
        cfg: { enabled: cfg.enabled, paused_until: cfg.paused_until, auto_print: cfg.auto_print, prep_min: cfg.prep_min, delivery_time_min: cfg.delivery_time_min, deliveryman: deliverymanConfigured(), deliveryman_auto: cfg.deliveryman_auto, deliveryman_trigger: dmTrigger(cfg), wrapp: receiptReady(cfg), wrapp_auto: cfg.wrapp_auto, receipt_provider: cfg.receipt_provider, viva_refund: vivaRefundReady() },
        now: new Date().toISOString(),
      });
    }
    if (req.method === "POST") {
      const b = req.body || {};
      if (b.action === "pause" || b.action === "enable") {
        const cfg = await getOrderSettings();
        if (b.action === "pause") cfg.paused_until = b.minutes ? new Date(Date.now() + Number(b.minutes) * 60000).toISOString() : null;
        if (b.action === "enable") { cfg.enabled = !!b.on; cfg.paused_until = null; }
        await saveOrderSettings(cfg);
        return res.status(200).json({ ok: true });
      }
      if (b.action === "viva_start") {
        if (!admin) return res.status(403).json({ error: "Μόνο για διαχειριστή." });
        const cfg = await getOrderSettings();
        try { cfg.viva_started = await startVivaFiscal(); } catch (e) { return res.status(400).json({ error: e.message }); }
        await saveOrderSettings(cfg);
        return res.status(200).json({ ok: true, started: cfg.viva_started });
      }
      if (b.action === "wrapp_demo") {
        // Δοκιμαστική απόδειξη ΜΟΝΟ στο demo (staging) της Wrapp — χωρίς πραγματική παραγγελία, κουζίνα ή χρέωση κάρτας
        if (!wrappIsStaging()) return res.status(400).json({ error: "Επιτρέπεται μόνο όταν η Wrapp είναι σε demo (staging)." });
        const cfg = await getOrderSettings();
        const m = await getMenu();
        const prods = (m.products || []).filter((p) => (p.priceDeliveryCents || 0) > 0 && p.only !== "table");
        const pick = (b.ids && b.ids.length ? b.ids.map((id) => prods.find((p) => p.id === id)).filter(Boolean) : prods.slice(0, 3));
        if (!pick.length) return res.status(400).json({ error: "Δεν βρέθηκαν προϊόντα." });
        const items = pick.map((p, i) => { const qty = i === 0 ? 2 : 1; return { id: p.id, name: p.name, qty, unit_cents: p.priceDeliveryCents, total_cents: p.priceDeliveryCents * qty }; });
        const fee = b.payment === "card" ? 150 : 0;
        const code = "TEST" + String(Date.now()).slice(-5);
        const order = { id: code + "-demo", code, payment: b.payment === "card" ? "card" : "cash", paid: true, items, delivery_fee_cents: fee, ...(b.payment === "card" ? { pay: { provider: "viva", tx: "DEMO-" + Date.now(), card: "1234", at: new Date().toISOString() } } : {}) };
        try {
          const rec = await issueReceipt(order, { ...cfg, wrapp_live: false, wrapp_email_customer: false }, await productCats());
          const total_cents = items.reduce((a, x) => a + x.total_cents, 0) + fee;
          await addDemo({ id: rec.invoice_id || code, created_at: new Date().toISOString(), order: { ...order, method: fee ? "delivery" : "pickup", total_cents, name: "ΔΟΚΙΜΗ", notes: "[ΔΟΚΙΜΗ] Wrapp demo" }, receipt: rec }).catch(() => {});
          return res.status(200).json({ ok: true, order, receipt: rec });
        } catch (e) { return res.status(400).json({ error: e.message }); }
      }
      if (b.action === "wrapp_demo_credit") {
        // δοκιμή πιστωτικού 11.4 πάνω σε δοκιμαστική απόδειξη του demo
        const dm = await getDemo(String(b.demo || ""));
        if (!dm || dm.receipt.live) return res.status(400).json({ error: "Δεν βρέθηκε δοκιμαστική απόδειξη." });
        try { const cr = await issueSiteCredit({ ...dm.order, receipt: dm.receipt }, await getOrderSettings()); return res.status(200).json({ ok: true, credit: cr }); }
        catch (e) { return res.status(400).json({ error: e.message }); }
      }
      if (b.action === "wrapp_demo_remove") {
        // αφαιρεί μόνο από τη λίστα δοκιμών του διαχειριστικού (όχι από τη Wrapp)
        return res.status(200).json({ ok: true, left: await removeDemo(b.ids) });
      }
      if (b.action === "wrapp_demo_fetch") {
        // Ανάκτηση ήδη εκδομένων δοκιμαστικών αποδείξεων από το demo της Wrapp και καταχώρηση στη λίστα
        if (!wrappIsStaging()) return res.status(400).json({ error: "Μόνο σε demo (staging)." });
        const out = [];
        for (const id of [].concat(b.invoice_ids || []).slice(0, 10)) {
          try {
            const j0 = await wrappCall(`/invoices/${encodeURIComponent(id)}`);
            const j = (j0 && j0.data && j0.data.attributes) ? { id: j0.data.id, ...j0.data.attributes } : j0;
            const fx = (b.fix || {})[id] || {};
            const ls = (fx.lines || j.invoice_lines || j.lines || []).map((l) => (l.unit != null ? l : null)).filter(Boolean).length ? fx.lines : (j.invoice_lines || j.lines || []).map((l) => ({ name: l.name, qty: Number(l.quantity), unit: Math.round((Number(l.subtotal) / Number(l.quantity)) * 100), total: Math.round(Number(l.subtotal) * 100), vat: Number(l.vat_rate), net: Math.round(Number(l.net_total_price) * 100), vat_amt: Math.round(Number(l.vat_total) * 100), cls: l.classification_category, ctype: l.classification_type }));
            const rec = { provider: "wrapp", invoice_id: j.id || id, mark: j.my_data_mark, uid: j.my_data_uid, qr_url: j.my_data_qr_url, series: j.series, num: j.num, auth: j.authentication_code || null, license: WRAPP_LICENSE, url: j.wrapp_invoice_url, issued_at: j.issued_at_datetime || j.created_at, total: fx.total != null ? Number(fx.total) : Number(j.total_amount), staging: true, lines: ls };
            const fee = ls.filter((l) => /αποστολ|διανομ/i.test(l.name)).reduce((a, l) => a + l.total, 0);
            const code = String(j.notes || "").match(/#(\S+)/)?.[1] || ("W" + (j.num || ""));
            const payment = fx.payment ? (fx.payment === "card" ? "card" : "cash") : Number(j.payment_method_type) === 3 || (j.payment_methods || []).some((p) => Number(p.type || p.payment_method_type) === 3) ? "card" : "cash";
            await addDemo({ id: rec.invoice_id, created_at: rec.issued_at || new Date().toISOString(), order: { id: rec.invoice_id, code, payment, paid: true, method: fee ? "delivery" : "pickup", delivery_fee_cents: fee, total_cents: Math.round(rec.total * 100), items: [], name: "ΔΟΚΙΜΗ", notes: "[ΔΟΚΙΜΗ] Wrapp demo" }, receipt: rec });
            out.push({ id, ok: true, series: rec.series, num: rec.num, mark: rec.mark, lines: ls.length, payment, keys: Object.keys(j).slice(0, 40) });
          } catch (e) { out.push({ id, error: e.message }); }
        }
        return res.status(200).json({ ok: true, out });
      }
      const o = await getOrder({ id: b.id });
      if (!o) return res.status(404).json({ error: "Δεν βρέθηκε." });
      if (b.action === "refund") {
        // Ακύρωση + επιστροφή χρημάτων στην κάρτα (Viva) + πιστωτικό 11.4 αν υπάρχει απόδειξη
        if (o.payment !== "card" || !o.paid || !o.viva_tx_id) return res.status(400).json({ error: "Η παραγγελία δεν έχει πληρωθεί με κάρτα μέσω Viva." });
        if (o.refund && o.refund.viva) return res.status(400).json({ error: "Τα χρήματα έχουν ήδη επιστραφεί." });
        const cfg = await getOrderSettings();
        let viva;
        try { viva = await refundVivaTransaction(o.viva_tx_id, o.total_cents); }
        catch (e) { return res.status(400).json({ error: e.message }); } // τίποτα δεν άλλαξε
        const refund = { at: new Date().toISOString(), amount_cents: o.total_cents, viva, reason: String(b.reason || "").slice(0, 200) || null, by: admin ? "Διαχειριστής" : ordersUser(req) };
        let out = await updateOrder(o.id, { refund, status: "cancelled", cancel_reason: refund.reason || "Επιστροφή χρημάτων" });
        if (o.receipt && o.receipt.mark) {
          try { refund.credit = (o.receipt.provider === "viva" ? await issueVivaCredit(o, cfg, await productCats()) : await issueSiteCredit(o, cfg)); } catch (e) { refund.credit = { error: e.message, tried_at: new Date().toISOString() }; }
          out = await updateOrder(o.id, { refund });
        }
        return res.status(200).json({ ok: true, order: out });
      }
      if (b.action === "credit") {
        // ξαναδοκιμή πιστωτικού (αν απέτυχε μετά την επιστροφή χρημάτων)
        if (!(o.receipt && o.receipt.mark)) return res.status(400).json({ error: "Η παραγγελία δεν έχει απόδειξη." });
        if (o.refund && o.refund.credit && o.refund.credit.mark) return res.status(400).json({ error: "Έχει ήδη πιστωτικό." });
        const cfg = await getOrderSettings();
        const refund = { ...(o.refund || { at: new Date().toISOString() }) };
        try { refund.credit = o.receipt.provider === "viva" ? await issueVivaCredit(o, cfg, await productCats()) : await issueSiteCredit(o, cfg); } catch (e) { return res.status(400).json({ error: e.message }); }
        const out = await updateOrder(o.id, { refund });
        return res.status(200).json({ ok: true, order: out });
      }
      const patch = {};
      if (b.action === "status") {
        const allowed = ["new", "accepted", "ready", "out", "done", "cancelled"];
        if (!allowed.includes(b.status)) return res.status(400).json({ error: "Λάθος κατάσταση." });
        patch.status = b.status;
        if (b.status === "accepted" && !o.accepted_at) patch.accepted_at = new Date().toISOString();
        if (b.status === "done") patch.done_at = new Date().toISOString();
        if (b.status === "cancelled") patch.cancel_reason = String(b.reason || "").slice(0, 200) || null;
        if (b.eta_min) patch.eta_min = Math.max(5, Math.min(240, parseInt(b.eta_min, 10)));
        if (b.status === "done" && o.payment === "cash") patch.paid = true;
      } else if (b.action === "invoice") {
        // Τιμολόγιο αντί για απόδειξη (Wrapp)
        if (o.receipt && o.receipt.mark) return res.status(400).json({ error: `Έχει ήδη παραστατικό (ΜΑΡΚ ${o.receipt.mark}).` });
        const buyer = b.buyer || {};
        if (String(buyer.vat || "").replace(/\D/g, "").length !== 9 || !String(buyer.name || "").trim()) return res.status(400).json({ error: "Χρειάζονται ΑΦΜ (9 ψηφία) και επωνυμία." });
        const cfg = await getOrderSettings();
        const { issueSiteInvoice } = await import("../../../lib/wrapp");
        let out;
        try { const pay = await payInfo(o); const oo = pay ? { ...o, pay } : o; out = await updateOrder(o.id, { receipt: await issueSiteInvoice(oo, cfg, await productCats(), buyer) }); }
        catch (e) { return res.status(400).json({ error: e.message }); }
        out = await autoCourier(out, cfg, "receipt");
        return res.status(200).json({ ok: true, order: out });
      } else if (b.action === "vat") {
        const { vatSearch } = await import("../../../lib/wrappPos");
        try { return res.status(200).json(await vatSearch(String(b.vat || ""))); } catch (e) { return res.status(400).json({ error: e.message }); }
      } else if (b.action === "receipt") {
        if (o.receipt && o.receipt.mark) return res.status(400).json({ error: `Έχει ήδη απόδειξη (ΜΑΡΚ ${o.receipt.mark}).` });
        const cfg = await getOrderSettings();
        let out = await doReceipt(o, cfg);
        if (out.receipt && out.receipt.error) return res.status(400).json({ error: out.receipt.error, order: out });
        out = await autoCourier(out, cfg, "receipt");
        return res.status(200).json({ ok: true, order: out });
      } else if (b.action === "courier") {
        // Αποστολή στο DeliveryMan (ή διόρθωση συντεταγμένων πρώτα)
        let order = o;
        if (b.lat != null && b.lng != null) {
          order = await updateOrder(o.id, { address: { ...(o.address || {}), lat: Number(b.lat), lng: Number(b.lng) } });
        } else if (o.address && o.address.lat == null) {
          const pos = await geocode(o.address);
          if (pos) order = await updateOrder(o.id, { address: { ...o.address, ...pos } });
        }
        const ready = b.ready_in != null ? Number(b.ready_in) : (o.eta_min ? Math.max(0, o.eta_min - 15) : 15);
        try {
          const resp = await sendToDeliveryman(order, ready);
          const out = await updateOrder(o.id, { courier: { provider: "deliveryman", sent_at: new Date().toISOString(), ready_in: ready, response: resp } });
          return res.status(200).json({ ok: true, order: out });
        } catch (e) {
          await updateOrder(o.id, { courier: { provider: "deliveryman", error: e.message, tried_at: new Date().toISOString() } });
          return res.status(400).json({ error: e.message });
        }
      } else if (b.action === "printed") {
        patch.printed_at = new Date().toISOString();
      } else if (b.action === "test") {
        // Σήμανση ως δοκιμαστική: σχόλιο «[ΔΟΚΙΜΗ]» — δεν μετράει στα στατιστικά πωλήσεων
        const cur = String(o.notes || "");
        patch.notes = cur.startsWith("[ΔΟΚΙΜΗ]") ? cur : ("[ΔΟΚΙΜΗ] " + (b.note || "Δοκιμαστική παραγγελία") + (cur ? " · " + cur : "")).slice(0, 300);
        if (o.status === "cancelled" && !o.cancel_reason) patch.cancel_reason = "Δοκιμή";
      } else if (b.action === "eta") {
        patch.eta_min = Math.max(5, Math.min(240, parseInt(b.eta_min, 10) || 0));
      } else {
        return res.status(400).json({ error: "Άγνωστη ενέργεια." });
      }
      let out = await updateOrder(o.id, patch);
      if (b.action === "status" && b.status === "accepted" && o.method === "delivery" && !(o.courier && o.courier.sent_at)) {
        const cfg = await getOrderSettings();
        if (dmTrigger(cfg) === "accept" && deliverymanConfigured()) {
          const ready = out.eta_min ? Math.max(0, out.eta_min - 15) : 15;
          try {
            const resp = await sendToDeliveryman(out, ready);
            out = await updateOrder(o.id, { courier: { provider: "deliveryman", sent_at: new Date().toISOString(), ready_in: ready, response: resp } });
          } catch (e) {
            out = await updateOrder(o.id, { courier: { provider: "deliveryman", error: e.message, tried_at: new Date().toISOString() } });
          }
        }
      }
      // Αυτόματη απόδειξη όταν φεύγει η διανομή ή παραδίδεται η παραλαβή
      if (b.action === "status" && ((o.method === "delivery" && ["out", "done"].includes(b.status)) || (o.method === "pickup" && ["ready", "done"].includes(b.status))) && !(out.receipt && out.receipt.mark)) {
        const cfg = await getOrderSettings();
        if (cfg.wrapp_auto && receiptReady(cfg) && (o.payment === "cash" || o.paid)) {
          if (!(o.method === "pickup" && b.status === "ready")) { out = await doReceipt(out, cfg); if (out.receipt && out.receipt.mark) out = await autoCourier(out, cfg, "receipt"); }
        }
      }
      return res.status(200).json({ ok: true, order: out });
    }
    res.status(405).end();
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: e.message });
  }
}
