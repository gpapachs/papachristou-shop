import { isAuthed } from "../../../lib/auth";
import { listOrders, getOrder, updateOrder, getOrderSettings, saveOrderSettings } from "../../../lib/orders";
import { sendToDeliveryman, deliverymanConfigured, geocode } from "../../../lib/deliveryman";
import { issueReceipt, wrappConfigured, wrappIsStaging } from "../../../lib/wrapp";
import { issueVivaReceipt, vivaFiscalReady } from "../../../lib/vivafiscal";

// Είναι έτοιμος ο πάροχος αποδείξεων που έχει επιλεγεί;
const receiptReady = (cfg) => (cfg.receipt_provider === "viva" ? vivaFiscalReady(cfg) : wrappConfigured() && !!cfg.wrapp_book_id);
import { getMenu } from "../../../lib/store";
import { runRetention } from "../../../lib/retention";

async function productCats() {
  const m = await getMenu();
  const map = {};
  (m.products || []).forEach((p) => { map[p.id] = p.categoryId; });
  return map;
}
async function doReceipt(o, cfg) {
  try {
    const cats = await productCats();
    const rec = cfg.receipt_provider === "viva" ? await issueVivaReceipt(o, cfg, cats) : await issueReceipt(o, cfg, cats);
    return await updateOrder(o.id, { receipt: rec });
  } catch (e) {
    return await updateOrder(o.id, { receipt: { error: e.message, tried_at: new Date().toISOString() } });
  }
}

// Οθόνη παραγγελιών του καταστήματος
export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  try {
    if (req.method === "GET") {
      runRetention().catch((e) => console.error("retention", e.message)); // μία φορά την ημέρα
      const days = Math.min(90, Math.max(1, parseInt(req.query.days || "1", 10) || 1));
      const since = new Date(Date.now() - days * 864e5 - 6 * 36e5).toISOString();
      const all = await listOrders({ sinceIso: since, limit: 500 });
      const cfg = await getOrderSettings();
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({
        orders: all.filter((o) => o.status !== "awaiting_payment"),
        awaiting: all.filter((o) => o.status === "awaiting_payment").length,
        cfg: { enabled: cfg.enabled, paused_until: cfg.paused_until, auto_print: cfg.auto_print, prep_min: cfg.prep_min, delivery_time_min: cfg.delivery_time_min, deliveryman: deliverymanConfigured(), deliveryman_auto: cfg.deliveryman_auto, wrapp: receiptReady(cfg), wrapp_auto: cfg.wrapp_auto, receipt_provider: cfg.receipt_provider },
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
        const order = { id: code + "-demo", code, payment: b.payment === "card" ? "card" : "cash", paid: true, items, delivery_fee_cents: fee };
        try {
          const rec = await issueReceipt(order, { ...cfg, wrapp_email_customer: false }, await productCats());
          return res.status(200).json({ ok: true, order, receipt: rec });
        } catch (e) { return res.status(400).json({ error: e.message }); }
      }
      const o = await getOrder({ id: b.id });
      if (!o) return res.status(404).json({ error: "Δεν βρέθηκε." });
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
      } else if (b.action === "receipt") {
        if (o.receipt && o.receipt.mark) return res.status(400).json({ error: `Έχει ήδη απόδειξη (ΜΑΡΚ ${o.receipt.mark}).` });
        const cfg = await getOrderSettings();
        const out = await doReceipt(o, cfg);
        if (out.receipt && out.receipt.error) return res.status(400).json({ error: out.receipt.error, order: out });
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
        if (cfg.deliveryman_auto && deliverymanConfigured()) {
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
          if (!(o.method === "pickup" && b.status === "ready")) out = await doReceipt(out, cfg);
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
