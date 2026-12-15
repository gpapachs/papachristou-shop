// Παραστατικά ταμείου (POS) μέσω Viva Fiscal: δελτία παραγγελίας 8.6, αποδείξεις 11.1, ακυρώσεις 8.6, πιστωτικά 11.4.
// Ίδιες επιστροφές με το lib/wrappPos.js ώστε το lib/pos.js να αλλάζει πάροχο με μία ρύθμιση.
// Η συσχέτιση γίνεται με cbPreviousReceiptReference (τα δικά μας references), όχι με ΜΑΡΚ.
// Τεκμηρίωση: https://developer.viva.com/viva-fiscalisation/greece/samples/
import crypto from "crypto";
import { getVivaFiscalToken, VIVA_API_URL, vivaConfigured } from "./viva";
import { db, getOrderSettings } from "./orders";

const GR = 0x4752200000000000n;
const OWN = 0x80000n;                       // δική μας αρίθμηση (Series / AA)
const CASE_RECEIPT = GR | OWN | 0x1n;       // 11.1
const CASE_NOTE = GR | OWN | 0x3004n;       // 8.6 δελτίο παραγγελίας εστίασης
const CASE_NOTE_VOID = GR | 0x40000n | 0x3004n; // ακύρωση 8.6
const REFUND = 0x01000000n;                 // 11.4 (επιστροφή)
const PAY_CASH = GR | 0x1n, PAY_CARD = GR | 0x2n;
const vCode = (rate) => (rate >= 24 ? 3n : rate === 4 ? 4n : rate === 0 ? 7n : 1n);
const chargeCase = (rate, extra = 0n) => GR | (1n << 4n) | vCode(rate) | extra;

const BIG = "§§";
const big = (n) => BIG + n.toString() + BIG;
const toJson = (o) => JSON.stringify(o).replace(new RegExp(`"${BIG}(-?\\d+)${BIG}"`, "g"), "$1");
const hashAmt = (cents) => { const t = (cents / 100).toFixed(2).replace(/0$/, ""); return t.endsWith(".") ? t + "0" : t; };
const isoS = (d) => new Date(d).toISOString().replace(/\.\d{3}Z$/, "Z");

export const VIVA_PROVIDER = { name: "VIVA WALLET", license: "", url: "www.viva.com" };

async function cfg() {
  const o = await getOrderSettings();
  const pos = o.pos || {};
  const afm = (pos.issuer && pos.issuer.afm) || o.afm;
  if (!afm) throw new Error("Λείπει ο ΑΦΜ (Ρυθμίσεις → POS → Στοιχεία εκδότη).");
  return {
    afm: String(afm),
    s86: pos.viva_series_86 || "ΔΠ-VIVA",
    s111: pos.viva_series_111 || "ΑΛΠ-ΤΑΜ",
    s114: pos.viva_series_114 || "ΠΑΛΠ-ΤΑΜ",
  };
}

// Αρίθμηση με «κλείδωμα» ανά σειρά (δύο ταμεία ταυτόχρονα δεν παίρνουν τον ίδιο αριθμό)
async function withNumber(series, fn) {
  const s = await db();
  const lockId = "viva_lock_" + series;
  for (let i = 0; ; i++) {
    const { error } = await s.from("menu").insert({ id: lockId, data: { at: Date.now() }, updated_at: new Date().toISOString() });
    if (!error) break;
    const { data: l } = await s.from("menu").select("data").eq("id", lockId).maybeSingle();
    if (l && l.data && Date.now() - Number(l.data.at || 0) > 25000) { await s.from("menu").delete().eq("id", lockId); continue; }
    if (i > 40) throw new Error("Η αρίθμηση είναι κλειδωμένη — δοκίμασε ξανά.");
    await new Promise((ok) => setTimeout(ok, 250));
  }
  try {
    const { data } = await s.from("menu").select("data").eq("id", "viva_seq").maybeSingle();
    const all = (data && data.data) || {};
    const aa = Number(all[series] || 1);
    const out = await fn(aa);
    const { data: now } = await s.from("menu").select("data").eq("id", "viva_seq").maybeSingle();
    await s.from("menu").upsert({ id: "viva_seq", data: { ...((now && now.data) || {}), [series]: aa + 1 }, updated_at: new Date().toISOString() });
    return out;
  } finally {
    await s.from("menu").delete().eq("id", lockId);
  }
}

function charges(items, m, sign = 1, extra = 0n) {
  return items.map((it, i) => {
    const gross = Math.round(it.price * 100) * it.qty * sign;
    const rate = Number(it.vat) || 0;
    const net = Math.round(gross / (1 + rate / 100));
    return {
      position: i + 1, description: String(it.name).slice(0, 120), quantity: it.qty * 100 * sign, amount: gross,
      unitPrice: Math.round(it.price * 100), vatRate: rate * 100, vatAmount: gross - net,
      ftChargeItemCase: big(chargeCase(rate, extra)), currencyCode: "978", moment: m,
    };
  });
}

function pick(sigs, re) {
  for (const s of sigs || []) if (re.test(`${s.caption || ""} ${s.title || ""}`)) return s.data || null;
  return null;
}

async function sign(body) {
  if (!vivaConfigured()) throw new Error("Δεν έχουν μπει τα κλειδιά της Viva στο Vercel.");
  const token = await getVivaFiscalToken();
  const r = await fetch(`${VIVA_API_URL}/fiscalization/v1/receipts:sign`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: toJson(body),
  });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch {}
  if (!r.ok || !j || !j.ftSignatures) throw new Error(`Viva Fiscal (${r.status}): ${(j && (j.message || j.title || j.detail)) || text.slice(0, 300) || "σφάλμα"}`);
  const sigs = j.ftSignatures || [];
  const qr = sigs.find((x) => [2, 3].includes(Number(x.ftSignatureFormat)) && /^https?:/i.test(String(x.data || "")));
  const mark = pick(sigs, /mark/i);
  if (!mark) throw new Error("Η Viva δεν επέστρεψε ΜΑΡΚ.");
  return { mark, uid: pick(sigs, /uid/i), auth: pick(sigs, /auth/i), url: qr ? qr.data : null, qr: qr ? qr.data : null, viva_id: j.ftReceiptIdentification || null };
}

async function document({ kind, series, items, sign: sg = 1, extra = 0n, ftCase, payment, prev, ref }) {
  return withNumber(series, async (aa) => {
    const m = isoS(new Date());
    const charge = charges(items, m, sg, extra);
    const total = charge.reduce((a, c) => a + c.amount, 0);
    const { afm } = await cfg();
    const body = {
      sessionId: crypto.randomUUID(), cbReceiptReference: ref, cbReceiptMoment: m, cbReceiptAmount: total, currencyCode: "978",
      ftReceiptCase: big(ftCase), cbChargeItems: charge,
      cbPayItems: payment ? [{ position: 1, description: payment === "cash" ? "cash-payment" : "card", amount: total, currencyCode: "978", moment: m, ftPayItemCase: big(payment === "cash" ? PAY_CASH : PAY_CARD) }] : [],
      ...(prev && prev.length ? { cbPreviousReceiptReference: prev.length === 1 && kind !== "receipt" ? prev[0] : prev } : {}),
      ftReceiptCaseData: { GR: { MerchantVATID: afm, Series: series, AA: aa, HashAlg: "sha256", HashPayload: `${afm}-${series}-${aa}-${ref}-${m}-${hashAmt(total)}` } },
    };
    const r = await sign(body);
    return { ...r, id: ref, series, num: aa, total: total / 100, verified: true };
  });
}
const newRef = (p) => `pos-${p}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;

export async function issueOrderNote({ items }) {
  const { s86 } = await cfg();
  return document({ kind: "note", series: s86, items, ftCase: CASE_NOTE, ref: newRef("86") });
}
export async function cancelOrderNote({ ref, items }) {
  const { s86 } = await cfg();
  return document({ kind: "void", series: s86, items, sign: -1, extra: 0x10000n, ftCase: CASE_NOTE_VOID, prev: [ref], ref: newRef("86x") });
}
export async function issueTableReceipt({ refs, items, payment = "cash" }) {
  if (!refs || !refs.length) throw new Error("Η απόδειξη τραπεζιού χρειάζεται τουλάχιστον ένα δελτίο.");
  const { s111 } = await cfg();
  return document({ kind: "receipt", series: s111, items, ftCase: CASE_RECEIPT, payment, prev: refs, ref: newRef("r") });
}
export async function issueCounterReceipt({ items, payment = "cash" }) {
  const { s111 } = await cfg();
  return document({ kind: "receipt", series: s111, items, ftCase: CASE_RECEIPT, payment, ref: newRef("r") });
}
export async function issueCreditNote({ items, payment = "cash", ref }) {
  const { s114 } = await cfg();
  return document({ kind: "credit", series: s114, items, sign: -1, ftCase: CASE_RECEIPT | REFUND, payment, prev: ref ? [ref] : [], ref: newRef("cr") });
}
