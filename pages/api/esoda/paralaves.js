// Παραλαβές εμπορευμάτων — Ψηφιακό Δελτίο Αποστολής (Β' φάση, ρόλος «λήπτη»).
// Ο υπάλληλος σκανάρει το QR του δελτίου του προμηθευτή → βλέπει τι γράφει → «Παραλήφθηκε» ή «Απόρριψη».
// myDATA: GetDeliveryNoteStatus, RequestDocs (περιεχόμενο), ConfirmDeliveryOutcome (FULL), RejectDeliveryNote.
// Πρόσβαση: ενεργοί χρήστες της εφαρμογής Κρατήσεις (Supabase login). Στοιχεία myDATA: MYDATA_USER_ID / MYDATA_KEY στο Vercel.
const ROW = "fin_paralaves";
const BASE = (process.env.MYDATA_ENV || "prod").toLowerCase() === "test" ? "https://mydataapidev.aade.gr/" : "https://mydatapi.aade.gr/myDATA/";

async function client() {
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}
async function staffFrom(req, s) {
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data: u, error } = await s.auth.getUser(token);
  if (error || !u || !u.user) return null;
  const { data: st } = await s.from("staff").select("username,display_name,role,active").eq("user_id", u.user.id).maybeSingle();
  if (!st || !st.active) return null;
  return st;
}

// --- μικρός αναλυτής XML (χωρίς εξαρτήσεις): ετικέτες με ή χωρίς πρόθεμα namespace ---
const unesc = (v) => String(v).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const all = (xml, tag) => { const re = new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, "g"); const out = []; let m; while ((m = re.exec(xml))) out.push(m[1]); return out; };
const one = (xml, tag) => { const a = all(xml || "", tag); return a.length ? unesc(a[0].trim()) : ""; };

async function md(method, path, body) {
  const uid = process.env.MYDATA_USER_ID, key = process.env.MYDATA_KEY;
  if (!uid || !key) { const e = new Error("Λείπουν τα στοιχεία myDATA (MYDATA_USER_ID / MYDATA_KEY) στο Vercel."); e.code = "nocreds"; throw e; }
  const r = await fetch(BASE + path, {
    method,
    headers: { "aade-user-id": uid, "ocp-apim-subscription-key": key, ...(body ? { "Content-Type": "application/xml" } : {}) },
    body,
    signal: AbortSignal.timeout(20000),
  });
  const t = await r.text();
  if (r.status === 401) throw new Error("Το myDATA απέρριψε τα στοιχεία σύνδεσης (401).");
  if (!r.ok) throw new Error(`myDATA ${r.status}: ${one(t, "message") || t.slice(0, 200)}`);
  return t;
}
const mdErrors = (xml) => all(xml, "error").map((e) => `${one(e, "message")}${one(e, "code") ? " (" + one(e, "code") + ")" : ""}`).join(" · ");
const STATUS = { REGISTERED: "Καταχωρήθηκε", INTRANSIT: "Σε μεταφορά", DELIVEREDBYCARRIER: "Παραδόθηκε από μεταφορέα", COMPLETED: "Ολοκληρώθηκε (παραλήφθηκε)", REJECTED: "Απορρίφθηκε", CANCELLED: "Ακυρώθηκε", FAILEDDELIVERY: "Αποτυχία παράδοσης" };
const stTxt = (s) => STATUS[String(s || "").toUpperCase().replace(/[^A-Z]/g, "")] || s || "—";

// ---- Λίστα δελτίων προς εμάς (RequestDocs: ό,τι έχει εκδοθεί με λήπτη το κατάστημα) ----
const DST = { 1: "REGISTERED", 2: "CANCELLED", 3: "INTRANSIT", 4: "REJECTED", 5: "DELIVEREDBYCARRIER", 7: "FAILEDDELIVERY", 8: "COMPLETED", 9: "INTRANSITRETURN" };
const PENDING = new Set(["REGISTERED", "INTRANSIT", "DELIVEREDBYCARRIER"]);
const ddmm = (d) => d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4);
function noteOf(inv) {
  const head = all(inv, "invoiceHeader")[0] || "";
  const issuer = all(inv, "issuer")[0] || "";
  const dn = all(head, "otherDeliveryNoteHeader")[0] || "";
  const qr = one(inv, "qrCodeUrl");
  const ds = one(inv, "invoiceDeliveryStatus");
  const type = one(head, "invoiceType");
  const isDn = !!dn || !!ds || type === "9.3" || one(head, "isDeliveryNote") === "true";
  if (!isDn) return null;
  const addr = (a) => (a ? [one(a, "street"), one(a, "number"), one(a, "postalCode"), one(a, "city")].filter(Boolean).join(" ") : "");
  const code = DST[Number(ds)] || (ds ? String(ds).toUpperCase().replace(/[^A-Z]/g, "") : "");
  return {
    mark: one(inv, "mark"), qr, status: code, statusText: stTxt(code) === code ? (code ? code : "Χωρίς κατάσταση") : stTxt(code), pending: PENDING.has(code),
    vat: one(issuer, "vatNumber"), name: one(issuer, "name"), type, series: one(head, "series"), aa: one(head, "aa"), date: one(head, "issueDate"),
    dispatch: [one(head, "dispatchDate"), one(head, "dispatchTime")].filter(Boolean).join(" "), vehicle: one(head, "vehicleNumber"), purpose: one(head, "movePurpose"),
    from: addr(all(dn, "loadingAddress")[0]), to: addr(all(dn, "deliveryAddress")[0]),
    lines: all(inv, "invoiceDetails").map((l) => ({ n: one(l, "lineNumber"), descr: one(l, "itemDescr"), code: one(l, "itemCode"), qty: one(l, "quantity"), unit: one(l, "measurementUnit") })),
    gross: one(all(inv, "invoiceSummary")[0] || "", "totalGrossValue"),
    events: all(inv, "deliveryEvents").map((e) => ({ type: one(e, "eventType"), at: one(e, "eventTimestamp"), vat: one(e, "actorVat"), outcome: one(e, "outcome"), reason: one(e, "rejectionReason"), vehicle: one(all(e, "transportDetails")[0] || "", "vehicleNumber") })),
  };
}
const _list = new Map();
async function listNotes(s, fromD, toD) {
  const ck = fromD + "|" + toD;
  const c = _list.get(ck); if (c && Date.now() - c.at < 60000) return c.v;
  const out = []; let pk = "", rk = "", pages = 0;
  do {
    const q = `RequestDocs?mark=0&dateFrom=${ddmm(fromD)}&dateTo=${ddmm(toD)}` + (pk ? `&nextPartitionKey=${encodeURIComponent(pk)}&nextRowKey=${encodeURIComponent(rk)}` : "");
    const x = await md("GET", q);
    for (const inv of all(x, "invoice")) { const n = noteOf(inv); if (n) out.push(n); }
    const ct = all(x, "continuationToken")[0] || "";
    pk = one(ct, "nextPartitionKey"); rk = one(ct, "nextRowKey"); pages++;
  } while (pk && pages < 25);
  // επωνυμίες από τα έξοδα όπου λείπουν
  const miss = [...new Set(out.filter((n) => !n.name && n.vat).map((n) => n.vat))];
  if (miss.length) {
    const { data } = await s.from("fin_expense_docs").select("supplier_vat,supplier_name").in("supplier_vat", miss).not("supplier_name", "is", null).limit(2000);
    const nm = {}; (data || []).forEach((r) => (nm[r.supplier_vat] = nm[r.supplier_vat] || r.supplier_name));
    out.forEach((n) => { if (!n.name && nm[n.vat]) n.name = nm[n.vat]; });
  }
  out.sort((a, b) => (b.date || "").localeCompare(a.date || "") || String(b.mark).localeCompare(String(a.mark)));
  // Δελτία χωρίς κατάσταση παράδοσης: ρωτάμε το myDATA ένα-ένα (έως 40 πιο πρόσφατα) για να ξέρουμε αν περιμένουν ενέργεια
  const noSt = out.filter((n) => !n.status && n.qr).slice(0, 40);
  for (let i = 0; i < noSt.length; i += 8) {
    await Promise.all(noSt.slice(i, i + 8).map(async (n) => {
      try {
        const st = await md("GET", "GetDeliveryNoteStatus?qrUrl=" + encodeURIComponent(n.qr));
        const code = String(one(st, "status") || "").toUpperCase().replace(/[^A-Z]/g, "");
        if (code) { n.status = code; n.statusText = stTxt(code); n.pending = PENDING.has(code); }
        else { n.noAction = true; n.statusText = "Δεν απαιτείται ενέργεια"; n.why = mdErrors(st) || ""; }
      } catch (e) { n.noAction = true; n.statusText = "Δεν απαιτείται ενέργεια"; n.why = e.message; }
    }));
  }
  out.forEach((n) => { if (!n.status && !n.noAction) { n.noAction = true; n.statusText = "Δεν απαιτείται ενέργεια"; } });
  _list.set(ck, { at: Date.now(), v: out });
  return out;
}

async function lookup(s, qr) {
  const st = await md("GET", "GetDeliveryNoteStatus?qrUrl=" + encodeURIComponent(qr));
  const errs = mdErrors(st);
  if (errs && !one(st, "invoiceMark")) throw new Error(errs);
  const mark = one(st, "invoiceMark");
  const status = one(st, "status");
  const history = all(st, "lifecycleHistory").map((h) => ({ type: one(h, "eventType"), at: one(h, "eventTimestamp"), vat: one(h, "actorVat"), outcome: one(h, "outcome"), reason: one(h, "rejectionReason") }));
  // περιεχόμενο δελτίου: RequestDocs για το συγκεκριμένο ΜΑΡΚ (ως λήπτης)
  let doc = null;
  if (/^\d+$/.test(mark)) {
    try {
      const prev = (BigInt(mark) - 1n).toString();
      const x = await md("GET", `RequestDocs?mark=${prev}&maxMark=${mark}`);
      const inv = all(x, "invoice").find((i) => one(i, "mark") === mark) || all(x, "invoice")[0];
      if (inv) {
        const issuer = all(inv, "issuer")[0] || "";
        const head = all(inv, "invoiceHeader")[0] || "";
        const dn = all(head, "otherDeliveryNoteHeader")[0] || "";
        const addr = (a) => { if (!a) return ""; return [one(a, "street"), one(a, "number"), one(a, "postalCode"), one(a, "city")].filter(Boolean).join(" "); };
        doc = {
          vat: one(issuer, "vatNumber"), name: one(issuer, "name"),
          type: one(head, "invoiceType"), series: one(head, "series"), aa: one(head, "aa"), date: one(head, "issueDate"),
          dispatch: [one(head, "dispatchDate"), one(head, "dispatchTime")].filter(Boolean).join(" "),
          vehicle: one(head, "vehicleNumber"), purpose: one(head, "movePurpose"),
          from: addr(all(dn, "loadingAddress")[0]), to: addr(all(dn, "deliveryAddress")[0]),
          lines: all(inv, "invoiceDetails").map((l) => ({ n: one(l, "lineNumber"), descr: one(l, "itemDescr"), code: one(l, "itemCode"), qty: one(l, "quantity"), unit: one(l, "measurementUnit"), net: one(l, "netValue") })),
          gross: one(all(inv, "invoiceSummary")[0] || "", "totalGrossValue"),
        };
      }
    } catch (e) { doc = { error: e.message }; }
  }
  // επωνυμία προμηθευτή από τα έξοδα (αν δεν τη στέλνει το myDATA)
  if (doc && doc.vat && !doc.name) {
    const { data } = await s.from("fin_expense_docs").select("supplier_name").eq("supplier_vat", doc.vat).not("supplier_name", "is", null).limit(1);
    if (data && data[0]) doc.name = data[0].supplier_name;
  }
  return { mark, status, statusText: stTxt(status), history, doc, canAct: ["REGISTERED", "INTRANSIT", "DELIVEREDBYCARRIER"].includes(String(status).toUpperCase().replace(/[^A-Z]/g, "")) };
}

async function readList(s) {
  const { data } = await s.from("menu").select("data").eq("id", ROW).maybeSingle();
  return (data && data.data && data.data.list) || [];
}
async function addEntry(s, e) {
  const list = [e, ...(await readList(s))].slice(0, 500);
  await s.from("menu").upsert({ id: ROW, data: { list }, updated_at: new Date().toISOString() });
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const s = await client();
    const who = await staffFrom(req, s);
    if (!who) return res.status(403).json({ error: "Σύνδεση με λογαριασμό προσωπικού (όπως στις Κρατήσεις)." });
    const by = who.display_name || who.username;

    if (req.method === "GET") {
      const creds = !!(process.env.MYDATA_USER_ID && process.env.MYDATA_KEY);
      const log = await readList(s);
      if (req.query.notes && creds) {
        const isD = (x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || ""));
        const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Athens" });
        const toD = isD(req.query.to) ? req.query.to : today;
        const fromD = isD(req.query.from) ? req.query.from : new Date(Date.now() - 30 * 864e5).toLocaleDateString("en-CA", { timeZone: "Europe/Athens" });
        const notes = await listNotes(s, fromD, toD);
        // ποιος από εμάς επιβεβαίωσε/απέρριψε (από το δικό μας ιστορικό)
        const byMark = {}; log.forEach((e) => { if (e.mark && !byMark[e.mark]) byMark[e.mark] = e; });
        notes.forEach((n) => { const e = byMark[n.mark]; if (e) n.ours = { by: e.by, at: e.at, action: e.action, reason: e.reason }; });
        return res.json({ notes, from: fromD, to: toD, me: by, creds, list: log });
      }
      return res.json({ list: log, me: by, creds });
    }

    const b = req.body || {};
    const qr = String(b.qr || "").trim();
    if (qr && (!/^https:\/\/[a-z0-9.-]*aade\.gr\//i.test(qr) || qr.length > 600)) return res.status(400).json({ error: "Δεν είναι QR ψηφιακού δελτίου της ΑΑΔΕ." });

    if (b.action === "lookup") {
      if (!qr) return res.status(400).json({ error: "Λείπει το QR." });
      return res.json(await lookup(s, qr));
    }
    if (b.action === "confirm" || b.action === "reject") {
      if (!qr) return res.status(400).json({ error: "Λείπει το QR." });
      const info = await lookup(s, qr).catch(() => null);
      const reason = String(b.reason || "").trim().slice(0, 300);
      const xml = b.action === "confirm"
        ? `<?xml version="1.0" encoding="utf-8"?><ConfirmDeliveryOutcomeRequest><qrUrl>${esc(qr)}</qrUrl><outcome>FULL</outcome></ConfirmDeliveryOutcomeRequest>`
        : `<?xml version="1.0" encoding="utf-8"?><RejectDeliveryNoteRequest><qrUrl>${esc(qr)}</qrUrl>${reason ? `<rejectionReason>${esc(reason)}</rejectionReason>` : ""}</RejectDeliveryNoteRequest>`;
      const r = await md("POST", b.action === "confirm" ? "ConfirmDeliveryOutcome" : "RejectDeliveryNote", xml);
      const code = one(r, "statusCode");
      if (code !== "Success") return res.status(422).json({ error: mdErrors(r) || code || "Άγνωστο σφάλμα myDATA" });
      const e = {
        at: new Date().toISOString(), by, action: b.action, reason: reason || undefined,
        resMark: one(r, b.action === "confirm" ? "deliveryOutcomeMark" : "rejectMark"),
        mark: info && info.mark, supplier: info && info.doc && (info.doc.name || info.doc.vat), vat: info && info.doc && info.doc.vat,
        doc: info && info.doc && [info.doc.series, info.doc.aa].filter(Boolean).join(" "), lines: info && info.doc && info.doc.lines ? info.doc.lines.length : undefined,
      };
      await addEntry(s, e);
      _list.clear();
      return res.json({ ok: true, entry: e });
    }
    return res.status(400).json({ error: "Άγνωστη ενέργεια." });
  } catch (e) {
    return res.status(e.code === "nocreds" ? 503 : 500).json({ error: e.message || String(e), code: e.code });
  }
}
