// Μικρό βοηθητικό για να μιλάμε με το Viva Payments API.
// Έγγραφα: https://developer.viva.com/apis-for-payments/checkout-api/

const DEMO = process.env.VIVA_DEMO === "true";

// Το demo (sandbox) περιβάλλον χρησιμοποιείται για δοκιμές χωρίς πραγματικά χρήματα.
// Όταν είσαι έτοιμος να δέχεσαι αληθινές πληρωμές, βάλε VIVA_DEMO=false.
export const VIVA_ACCOUNTS_URL = DEMO
  ? "https://demo-accounts.vivapayments.com"
  : "https://accounts.vivapayments.com";

export const VIVA_API_URL = DEMO
  ? "https://demo-api.vivapayments.com"
  : "https://api.vivapayments.com";

export const VIVA_CHECKOUT_URL = DEMO
  ? "https://demo.vivapayments.com/web/checkout"
  : "https://www.vivapayments.com/web/checkout";

let cachedToken = null;
let cachedTokenExpiry = 0;

// Token για τη φοροσήμανση: αν υπάρχουν VIVA_FISCAL_CLIENT_ID/SECRET (π.χ. τα «POS APIs Credentials»), τα χρησιμοποιεί αυτά·
// αλλιώς τα κλειδιά του Smart Checkout.
let fiscalToken = null, fiscalExpiry = 0;
export async function getVivaFiscalToken() {
  const id = process.env.VIVA_FISCAL_CLIENT_ID, sec = process.env.VIVA_FISCAL_CLIENT_SECRET;
  if (!id || !sec) return getVivaAccessToken();
  const now = Date.now();
  if (fiscalToken && now < fiscalExpiry) return fiscalToken;
  const res = await fetch(`${VIVA_ACCOUNTS_URL}/connect/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${sec}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) throw new Error(`Viva auth (φοροσήμανση) failed (${res.status}): ${await res.text()}`);
  const json = await res.json();
  fiscalToken = json.access_token; fiscalExpiry = now + (json.expires_in - 60) * 1000;
  return fiscalToken;
}

export async function getVivaAccessToken() {
  const now = Date.now();
  if (cachedToken && now < cachedTokenExpiry) return cachedToken;

  const basic = Buffer.from(
    `${process.env.VIVA_CLIENT_ID}:${process.env.VIVA_CLIENT_SECRET}`
  ).toString("base64");

  const res = await fetch(`${VIVA_ACCOUNTS_URL}/connect/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Viva auth failed (${res.status}): ${text}`);
  }

  const json = await res.json();
  cachedToken = json.access_token;
  // Ανανέωση λίγο πριν λήξει, για ασφάλεια
  cachedTokenExpiry = now + (json.expires_in - 60) * 1000;
  return cachedToken;
}

// Δημιουργία πληρωμής για μια παραγγελία. Επιστρέφει { orderCode, url }.
export async function createVivaPayment({ amountCents, code, description, customer }) {
  const token = await getVivaAccessToken();
  const res = await fetch(`${VIVA_API_URL}/checkout/v2/orders`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: amountCents,
      customerTrns: String(description || "").slice(0, 2048),
      merchantTrns: `Παραγγελία #${code}`,
      sourceCode: process.env.VIVA_SOURCE_CODE || "Default",
      paymentTimeout: 1800,
      preauth: false,
      allowRecurring: false,
      maxInstalments: 0,
      paymentNotification: true,
      disableExactAmount: false,
      disableCash: true,
      disableWallet: false,
      tags: ["online-order", `#${code}`],
      customer: customer ? {
        email: customer.email || undefined,
        fullName: customer.fullName,
        phone: customer.phone,
        countryCode: "GR",
        requestLang: customer.lang === "en" ? "en-GB" : "el-GR",
      } : undefined,
    }),
  });
  if (!res.ok) throw new Error(`Viva (${res.status}): ${(await res.text()).slice(0, 300)}`);
  const { orderCode } = await res.json();
  return { orderCode: String(orderCode), url: `${VIVA_CHECKOUT_URL}?ref=${orderCode}` };
}

// Στοιχεία συναλλαγής (για επιβεβαίωση ότι πληρώθηκε). statusId "F" = ολοκληρωμένη.
export async function getVivaTransaction(transactionId) {
  const token = await getVivaAccessToken();
  const res = await fetch(`${VIVA_API_URL}/checkout/v2/transactions/${encodeURIComponent(transactionId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Viva (${res.status})`);
  return res.json();
}

export function vivaConfigured() {
  return !!(process.env.VIVA_CLIENT_ID && process.env.VIVA_CLIENT_SECRET);
}

// ---------- Επιστροφή χρημάτων (Cancel transaction) ----------
// Χρειάζεται VIVA_MERCHANT_ID + VIVA_API_KEY (Viva → Settings → API Access).
// Ίδια μέρα = ακύρωση ολόκληρου του ποσού· μετά την εκκαθάριση = επιστροφή (μέχρι το αρχικό ποσό).
export function vivaRefundReady() {
  return !!(process.env.VIVA_MERCHANT_ID && process.env.VIVA_API_KEY);
}
export async function refundVivaTransaction(transactionId, amountCents) {
  if (!vivaRefundReady()) throw new Error("Λείπουν τα VIVA_MERCHANT_ID / VIVA_API_KEY στο Vercel — η επιστροφή γίνεται χειροκίνητα από τη Viva.");
  const base = DEMO ? "https://demo.vivapayments.com" : "https://www.vivapayments.com";
  const q = new URLSearchParams({ amount: String(Math.round(amountCents)), currencyCode: "978" });
  if (process.env.VIVA_SOURCE_CODE) q.set("sourceCode", process.env.VIVA_SOURCE_CODE);
  const basic = Buffer.from(`${process.env.VIVA_MERCHANT_ID}:${process.env.VIVA_API_KEY}`).toString("base64");
  const res = await fetch(`${base}/api/transactions/${encodeURIComponent(transactionId)}?${q}`, { method: "DELETE", headers: { Authorization: `Basic ${basic}` } });
  const text = await res.text();
  let j = null; try { j = JSON.parse(text); } catch {}
  const ok = res.ok && j && (j.Success === true || j.ErrorCode === 0) && (!j.StatusId || j.StatusId === "F");
  if (!ok) throw new Error(`Viva επιστροφή (${res.status}): ${(j && (j.ErrorText || j.message)) || text.slice(0, 200) || "απορρίφθηκε"}`);
  return { transaction_id: j.TransactionId || null, amount_cents: Math.round(amountCents), status: j.StatusId || null };
}
