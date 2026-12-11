// Έκδοση αποδείξεων λιανικής (11.1) μέσω Viva Fiscal (πάροχος ηλεκτρονικής τιμολόγησης της Viva).
// Χρησιμοποιεί τα ίδια κλειδιά Smart Checkout (VIVA_CLIENT_ID / VIVA_CLIENT_SECRET).
// Τεκμηρίωση: https://developer.viva.com/viva-fiscalisation/greece/fiscalisation_for_online_sales/
import crypto from "crypto";
import { getVivaFiscalToken as getVivaAccessToken, VIVA_API_URL, vivaConfigured } from "./viva";
import { db } from "./orders";
import { vatOf, feeFiscal, prodOf } from "./fiscal";

// Οι κωδικοί της Viva είναι 64-bit (ξεπερνούν την ακρίβεια των αριθμών της JS) → τους φτιάχνουμε με BigInt
// και τους γράφουμε «ωμούς» στο JSON.
const GR = 0x4752200000000000n;
const RECEIPT_CASE = GR | 0x80001n;           // απόδειξη λιανικής με δική μας αρίθμηση (όπως το δείγμα 11.1 της Viva)
const PAY_CASH = GR | 0x1n;
const PAY_CARD = GR | 0x2n;
// ftChargeItemCase: S = τύπος (1 = αγαθά, 2 = υπηρεσία), V = κατηγορία ΦΠΑ (3 = 24%, 1 = μειωμένοι 13/6/17/9%, 4 = 4%, 7 = 0%)
const vCode = (rate) => (rate >= 24 ? 3n : rate === 4 ? 4n : rate === 0 ? 7n : 1n);
const chargeCase = (S, rate) => GR | (BigInt(S) << 4n) | vCode(rate);

const BIG = "§§";
const big = (n) => BIG + n.toString() + BIG;
const toJson = (o) => JSON.stringify(o).replace(new RegExp(`"${BIG}(\\d+)${BIG}"`, "g"), "$1");
// Ποσό για το HashPayload όπως το περιμένει η Viva: 1780 → "17.8", 200 → "2.0", 1234 → "12.34"
const hashAmt = (cents) => { const t = (cents / 100).toFixed(2).replace(/0$/, ""); return t.endsWith(".") ? t + "0" : t; };
const isoS = (d) => new Date(d).toISOString().replace(/\.\d{3}Z$/, "Z");

export function vivaFiscalReady(cfg) {
  return vivaConfigured() && cfg.receipt_provider === "viva" && !!cfg.viva_series && !!cfg.afm;
}

export function buildVivaReceipt(order, cfg, productCategory, aa, moment = new Date()) {
  const vatFor = (itemId) => vatOf(prodOf(productCategory, itemId), cfg, "pack");
  const m = isoS(moment);
  const charge = [];
  let pos = 1;
  for (const it of order.items || []) {
    const gross = it.total_cents || 0;
    const rate = vatFor(it.id);
    const net = Math.round(gross / (1 + rate / 100));
    charge.push({
      position: pos++, description: String(it.name).slice(0, 120), quantity: (it.qty || 1) * 100,
      amount: gross, unitPrice: it.unit_cents ?? Math.round(gross / (it.qty || 1)),
      vatRate: rate * 100, vatAmount: gross - net, ftChargeItemCase: big(chargeCase(1, rate)),
      currencyCode: "978", moment: m, ...(it.id ? { productNumber: String(it.id) } : {}),
    });
  }
  if (order.delivery_fee_cents > 0) {
    const gross = order.delivery_fee_cents;
    const rate = feeFiscal(cfg).vat;
    const net = Math.round(gross / (1 + rate / 100));
    charge.push({
      position: pos++, description: "Κόστος Διανομής", quantity: 100, amount: gross, unitPrice: gross,
      vatRate: rate * 100, vatAmount: gross - net, ftChargeItemCase: big(chargeCase(2, rate)), currencyCode: "978", moment: m,
    });
  }
  const total = charge.reduce((s, c) => s + c.amount, 0);
  const ref = `site-${order.code}-${String(order.id).slice(0, 8)}`;
  const pay = {
    position: 1, description: order.payment === "card" ? "card" : "cash-payment", amount: total, currencyCode: "978", moment: m,
    ftPayItemCase: big(order.payment === "card" ? PAY_CARD : PAY_CASH),
    ...(order.payment === "card" && order.viva_tx_id ? { transactionId: order.viva_tx_id } : {}),
  };
  const series = cfg.viva_series;
  return {
    body: {
      sessionId: crypto.randomUUID(),
      cbReceiptReference: ref,
      cbReceiptMoment: m,
      cbReceiptAmount: total,
      currencyCode: "978",
      ftReceiptCase: big(RECEIPT_CASE),
      cbChargeItems: charge,
      cbPayItems: [pay],
      ftReceiptCaseData: {
        GR: {
          MerchantVATID: String(cfg.afm), Series: series, AA: aa, HashAlg: "sha256",
          HashPayload: `${cfg.afm}-${series}-${aa}-${ref}-${m}-${hashAmt(total)}`,
        },
      },
    },
    ref, total, series,
  };
}

// Αρίθμηση σειράς: κρατάμε τον επόμενο αριθμό σε ξεχωριστή εγγραφή (menu.id = "viva_seq")
async function seqRow() {
  const s = await db();
  const { data } = await s.from("menu").select("data").eq("id", "viva_seq").maybeSingle();
  return (data && data.data) || {};
}
async function seqSave(obj) {
  const s = await db();
  const { error } = await s.from("menu").upsert({ id: "viva_seq", data: obj, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}
export async function nextNumber(series, startAt = 1) {
  const all = await seqRow();
  return Number(all[series] || startAt);
}

// Ψάχνει ΜΑΡΚ / UID / QR στις υπογραφές που επιστρέφει η Viva (η μορφή τους δεν τεκμηριώνεται πλήρως).
function pick(sigs, re) {
  for (const s of sigs || []) {
    const cap = `${s.caption || s.Caption || ""} ${s.ftSignatureType || ""} ${s.title || ""}`;
    if (re.test(cap)) return s.data || s.Data || null;
  }
  return null;
}

export async function issueVivaReceipt(order, cfg, productCategory) {
  if (!vivaConfigured()) throw new Error("Δεν έχουν μπει τα κλειδιά της Viva στο Vercel.");
  if (!cfg.viva_series || !cfg.afm) throw new Error("Συμπλήρωσε ΑΦΜ και σειρά στις Ρυθμίσεις → Αποδείξεις (Viva).");
  if (order.payment === "card" && !order.paid) throw new Error("Η πληρωμή με κάρτα δεν έχει επιβεβαιωθεί.");

  const all = await seqRow();
  const aa = Number(all[cfg.viva_series] || cfg.viva_start || 1);
  await seqSave({ ...all, [cfg.viva_series]: aa + 1 }); // κρατάμε τον αριθμό πριν την αποστολή

  const { body, ref, total, series } = buildVivaReceipt(order, cfg, productCategory, aa);
  const token = await getVivaAccessToken();
  const r = await fetch(`${VIVA_API_URL}/fiscalization/v1/receipts:sign`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: toJson(body),
  });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch {}
  if (!r.ok || !j || (j.ftState != null && Number(j.ftState) !== 0 && !j.ftSignatures)) {
    // απέτυχε → επιστρέφουμε τον αριθμό, αν δεν τον πήρε άλλη απόδειξη στο μεταξύ
    const now = await seqRow();
    if (Number(now[cfg.viva_series]) === aa + 1) await seqSave({ ...now, [cfg.viva_series]: aa });
    throw new Error(`Viva Fiscal (${r.status}): ${(j && (j.message || j.title)) || text.slice(0, 200) || "σφάλμα"}`);
  }
  const sigs = j.ftSignatures || [];
  const mark = pick(sigs, /mark/i);
  const uid = pick(sigs, /uid/i);
  const qrSig = sigs.find((x) => [2, 3].includes(Number(x.ftSignatureFormat ?? x.FtSignatureFormat)) && /^https?:/i.test(String(x.data || x.Data || "")));
  const qr = (qrSig && (qrSig.data || qrSig.Data)) || pick(sigs, /qr|url|link/i);
  const auth = pick(sigs, /auth|κωδικ/i);
  const license = pick(sigs, /licen|άδεια/i);
  return {
    provider: "viva", series, num: aa, mark: mark || j.ftReceiptIdentification || ref, mark_found: !!mark,
    uid, qr_url: qr, url: qr, auth, license, total: total / 100,
    lines: body.cbChargeItems.map((c) => ({ name: c.description, qty: c.quantity / 100, unit: c.unitPrice, total: c.amount, vat: c.vatRate / 100, net: c.amount - c.vatAmount, vat_amt: c.vatAmount })), external_id: ref, issued_at: new Date().toISOString(),
    viva_id: j.ftReceiptIdentification || null, raw: { ftState: j.ftState, ftReceiptIdentification: j.ftReceiptIdentification, ftCashBoxIdentification: j.ftCashBoxIdentification, ftSignatures: sigs, transmissionIndicator: j.transmissionIndicator },
  };
}

// «Απόδειξη έναρξης» (ftReceiptCase …4001): στέλνεται μία φορά για να ενεργοποιηθεί η ουρά του καταστήματος στο Viva Fiscal.
const START_CASE = GR | 0x4001n;
export async function startVivaFiscal() {
  if (!vivaConfigured()) throw new Error("Δεν έχουν μπει τα κλειδιά της Viva στο Vercel.");
  const m = isoS(new Date());
  const body = {
    sessionId: crypto.randomUUID(), cbReceiptReference: `site-start-${Date.now()}`, cbReceiptMoment: m,
    cbReceiptAmount: 0, currencyCode: "978", ftReceiptCase: big(START_CASE), cbChargeItems: [], cbPayItems: [],
  };
  const token = await getVivaAccessToken();
  const r = await fetch(`${VIVA_API_URL}/fiscalization/v1/receipts:sign`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: toJson(body),
  });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch {}
  if (!r.ok) throw new Error(`Viva Fiscal (${r.status}): ${(j && (j.message || j.title || j.detail)) || text.slice(0, 300) || "σφάλμα"}`);
  return { ok: true, at: new Date().toISOString(), ftState: j && j.ftState, ftReceiptIdentification: j && j.ftReceiptIdentification, ftCashBoxIdentification: j && j.ftCashBoxIdentification };
}

// Πιστωτικό λιανικής (11.4) για απόδειξη που εκδόθηκε μέσω Viva: ίδιες γραμμές με αρνητικά ποσά,
// σημαία IsReturn/IsRefund (0x0100) και σύνδεση με την αρχική μέσω cbPreviousReceiptReference.
const REFUND_FLAG = 0x01000000n;
export async function issueVivaCredit(order, cfg, productCategory) {
  const rc = order.receipt || {};
  if (!rc.mark || rc.provider !== "viva") throw new Error("Η παραγγελία δεν έχει απόδειξη Viva.");
  if (!vivaConfigured()) throw new Error("Δεν έχουν μπει τα κλειδιά της Viva στο Vercel.");
  const series = cfg.viva_credit_series || "ΠΑΛΠ-VIVA";
  const all = await seqRow();
  const aa = Number(all[series] || 1);
  await seqSave({ ...all, [series]: aa + 1 });

  const orig = buildVivaReceipt(order, cfg, productCategory, aa);
  const m = isoS(new Date());
  const charge = orig.body.cbChargeItems.map((c) => ({ ...c, quantity: -c.quantity, amount: -c.amount, vatAmount: -c.vatAmount, moment: m }));
  const total = charge.reduce((a, c) => a + c.amount, 0);
  const ref = `site-cr-${order.code}-${String(order.id).slice(0, 8)}`;
  const pay = { ...orig.body.cbPayItems[0], amount: total, moment: m };
  delete pay.transactionId;
  const body = {
    sessionId: crypto.randomUUID(), cbReceiptReference: ref, cbReceiptMoment: m, cbReceiptAmount: total, currencyCode: "978",
    cbPreviousReceiptReference: rc.external_id,
    ftReceiptCase: big(RECEIPT_CASE | REFUND_FLAG), cbChargeItems: charge, cbPayItems: [pay],
    ftReceiptCaseData: { GR: { MerchantVATID: String(cfg.afm), Series: series, AA: aa, HashAlg: "sha256", HashPayload: `${cfg.afm}-${series}-${aa}-${ref}-${m}-${hashAmt(total)}` } },
  };
  const token = await getVivaAccessToken();
  const r = await fetch(`${VIVA_API_URL}/fiscalization/v1/receipts:sign`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: toJson(body),
  });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch {}
  if (!r.ok || !j || (j.ftState != null && Number(j.ftState) !== 0 && !j.ftSignatures)) {
    const now = await seqRow();
    if (Number(now[series]) === aa + 1) await seqSave({ ...now, [series]: aa });
    throw new Error(`Viva Fiscal πιστωτικό (${r.status}): ${(j && (j.message || j.title)) || text.slice(0, 300) || "σφάλμα"}`);
  }
  const sigs = j.ftSignatures || [];
  const qrSig = sigs.find((x) => [2, 3].includes(Number(x.ftSignatureFormat)) && /^https?:/i.test(String(x.data || "")));
  return {
    provider: "viva", series, num: aa, mark: pick(sigs, /mark/i), uid: pick(sigs, /uid/i), auth: pick(sigs, /auth/i),
    url: qrSig ? qrSig.data : null, qr_url: qrSig ? qrSig.data : null, total: total / 100, external_id: ref, of: rc.external_id,
    issued_at: new Date().toISOString(), viva_id: j.ftReceiptIdentification || null,
  };
}

export { toJson };
