// Ταμείο ημέρας: X (ενδιάμεση κατάσταση), Z (κλείσιμο ημέρας) και ζωντανά στατιστικά.
// Η «ημέρα» είναι από το τελευταίο Ζ ως τώρα. Περιλαμβάνει το ταμείο (POS) και τις online παραγγελίες του site.
// Τα Ζ κρατιούνται στο menu.id = "pos_z" (χωρίς νέους πίνακες).
import { db, getOrderSettings } from "./orders";
import * as POS from "./pos";

const S = () => db();
const athensHour = (iso) => Number(new Date(iso).toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Europe/Athens" }));
const startOfToday = () => {
  const now = new Date();
  const d = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Athens" }));
  const off = now.getTime() - d.getTime();
  d.setHours(5, 0, 0, 0); // η «μέρα» αρχίζει 05:00 αν δεν έχει βγει ποτέ Ζ
  let t = d.getTime() + off;
  if (t > now.getTime()) t -= 864e5;
  return new Date(t).toISOString();
};
const TYPE = { table: "Τραπέζια", counter: "Πακέτο / πάγκος", phone: "Τηλεφωνικές / Delivery", online_delivery: "Online · Delivery", online_pickup: "Online · Παραλαβή" };
const PAY = { cash: "Μετρητά", card: "Κάρτα", iris: "IRIS" };

async function zState() {
  const { data } = await (await S()).from("menu").select("data").eq("id", "pos_z").maybeSingle();
  return (data && data.data) || { n: 0, last_at: null, reports: [] };
}

export async function summary(fromIso, toIso) {
  const s = await S();
  const from = fromIso || (await zState()).last_at || startOfToday();
  const to = toIso || new Date().toISOString();
  const [{ data: rcs }, { data: cevs }, { data: carts }, { data: orders }, { data: hevs }] = await Promise.all([
    s.from("pos_receipts").select("id,ticket_id,payment,total_cents,lines,created_at,waiter").gte("created_at", from).lte("created_at", to).order("id"),
    s.from("pos_events").select("ticket_id,data,at,who").eq("kind", "credit").gte("at", from).lte("at", to),
    s.from("pos_carts").select("*"),
    s.from("shop_orders").select("id,code,day_no,method,payment,total_cents,items,receipt,refund,status,created_at").gte("created_at", new Date(new Date(from).getTime() - 3 * 864e5).toISOString()).limit(3000),
    s.from("pos_events").select("data,at,who").eq("kind", "handover").gte("at", from).lte("at", to).order("id"),
  ]);
  const tids = [...new Set([...(rcs || []).map((r) => r.ticket_id), ...(cevs || []).map((e) => e.ticket_id)])];
  const { data: tks } = tids.length ? await s.from("pos_tickets").select("id,kind,table_name").in("id", tids) : { data: [] };
  const kindOf = new Map((tks || []).map((t) => [t.id, t.kind || "table"]));

  const sales = [];   // { type, pay, cents, at, items: [{name, qty, cents}] }
  for (const r of rcs || []) sales.push({ type: kindOf.get(r.ticket_id) || "table", pay: r.payment, cents: r.total_cents, at: r.created_at, who: r.waiter, items: (r.lines || []).map((l) => ({ name: l.name, qty: l.qty, cents: l.qty * l.price_cents })) });
  const inRange = (iso) => iso && iso >= from && iso <= to;
  for (const o of orders || []) {
    const rc = o.receipt || {};
    if (rc.mark && !rc.staging && inRange(rc.issued_at || o.created_at)) {
      sales.push({ type: o.method === "delivery" ? "online_delivery" : "online_pickup", pay: o.payment === "card" ? "card" : "cash", cents: o.total_cents, at: rc.issued_at || o.created_at,
        items: (o.items || []).map((i) => ({ name: i.name, qty: i.qty || 1, cents: i.total_cents || 0 })) });
    }
  }
  const credits = [];
  for (const e of cevs || []) credits.push({ type: kindOf.get(e.ticket_id) || "counter", pay: (e.data && e.data.payment) || "cash", cents: Number(e.data && e.data.total) || 0, at: e.at, who: e.who || null });
  for (const o of orders || []) {
    const c = o.refund && o.refund.credit;
    if (c && c.mark && inRange(c.issued_at)) credits.push({ type: o.method === "delivery" ? "online_delivery" : "online_pickup", pay: o.payment === "card" ? "card" : "cash", cents: Math.round(Math.abs(c.total || 0) * 100) || o.total_cents, at: c.issued_at });
  }

  const agg = (list, key) => {
    const m = {};
    for (const x of list) { const k = x[key]; m[k] = m[k] || { cents: 0, n: 0 }; m[k].cents += x.cents; m[k].n++; }
    return m;
  };
  const byType = agg(sales, "type"), byPay = agg(sales, "pay"), crType = agg(credits, "type"), crPay = agg(credits, "pay");
  const gross = sales.reduce((a, x) => a + x.cents, 0), cr = credits.reduce((a, x) => a + x.cents, 0);
  const hours = {};
  for (const x of sales) { const h = athensHour(x.at); hours[h] = (hours[h] || 0) + x.cents; }
  const prod = {};
  for (const x of sales) for (const i of x.items) { prod[i.name] = prod[i.name] || { qty: 0, cents: 0 }; prod[i.name].qty += i.qty; prod[i.name].cents += i.cents; }
  const top = Object.entries(prod).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.cents - a.cents);
  const waiters = agg(sales.filter((x) => x.who), "who");
  // ταμείο σερβιτόρου: τι εισέπραξε ο καθένας ανά τρόπο, τι παρέδωσε, τι χρωστά ακόμα
  const handovers = (hevs || []).map((e) => ({ at: e.at, by: e.who, waiter: e.data && e.data.waiter, counted: Number(e.data && e.data.counted) || 0, expected: Number(e.data && e.data.expected) || 0, diff: Number(e.data && e.data.diff) || 0 }));
  const wcash = {};
  for (const x of sales.filter((y) => y.who)) { const w = (wcash[x.who] = wcash[x.who] || { cash: 0, card: 0, iris: 0, cr_cash: 0, handed: 0 }); w[x.pay] = (w[x.pay] || 0) + x.cents; }
  for (const c of credits.filter((y) => y.who && y.pay === "cash")) { const w = (wcash[c.who] = wcash[c.who] || { cash: 0, card: 0, iris: 0, cr_cash: 0, handed: 0 }); w.cr_cash += c.cents; }
  for (const h of handovers) { if (!h.waiter) continue; const w = (wcash[h.waiter] = wcash[h.waiter] || { cash: 0, card: 0, iris: 0, cr_cash: 0, handed: 0 }); w.handed += h.counted; }
  // συρτάρι: μετρητά πωλήσεων − μετρητά πιστωτικών
  const cashSales = sales.filter((x) => x.pay === "cash").reduce((a, x) => a + x.cents, 0);
  const cashCr = credits.filter((x) => x.pay === "cash").reduce((a, x) => a + x.cents, 0);

  // ανοιχτά: καλάθια με απλήρωτα σταλμένα είδη (τραπέζια = ανοιχτά ΔΕΠΑ) ή πρόχειρα
  const left = (l) => l.qty - (l.paid_qty || 0) - (l.comp_qty || 0);
  const open = (carts || []).map((c) => {
    const sent = (c.items || []).filter((l) => l.status === "sent" && left(l) > 0);
    const drafts = (c.items || []).filter((l) => l.status === "draft" && l.qty > 0);
    return { id: c.id, kind: c.kind, label: c.label || (c.customer && c.customer.name) || "—", ticket_id: c.ticket_id, opened_at: c.opened_at,
      due: sent.reduce((a, l) => a + left(l) * l.price_cents, 0), drafts: drafts.length, depa: c.kind === "table" && sent.length > 0,
      items: [...sent.map((l) => `${left(l)}× ${l.name}`), ...drafts.map((l) => `${l.qty}× ${l.name} (πρόχειρο)`)] };
  }).filter((x) => x.due > 0 || x.drafts > 0);
  // ΔΕΠΑ (ΜΑΡΚ) ανά ανοιχτό τραπέζι
  const otids = open.filter((x) => x.kind === "table" && x.ticket_id).map((x) => x.ticket_id);
  if (otids.length) {
    const { data: rs } = await s.from("pos_rounds").select("ticket_id,note_mark,status,sent_at").in("ticket_id", otids).order("id");
    for (const o of open) {
      const mine = (rs || []).filter((r) => r.ticket_id === o.ticket_id && r.note_mark && r.status !== "cancelled");
      o.marks = mine.map((r) => String(r.note_mark));
    }
  }

  return {
    from, to, gross, credits: cr, net: gross - cr, count: sales.length,
    byType: Object.entries(byType).map(([k, v]) => ({ key: k, label: TYPE[k] || k, ...v, cr: (crType[k] || {}).cents || 0 })).sort((a, b) => b.cents - a.cents),
    byPay: Object.entries(byPay).map(([k, v]) => ({ key: k, label: PAY[k] || k, ...v, cr: (crPay[k] || {}).cents || 0 })).sort((a, b) => b.cents - a.cents),
    hours, top: top.slice(0, 15), waiters: Object.entries(waiters).map(([k, v]) => { const w = wcash[k] || {}; const cashNet = (w.cash || 0) - (w.cr_cash || 0); return { name: k, ...v, cash: w.cash || 0, card: w.card || 0, iris: w.iris || 0, cr_cash: w.cr_cash || 0, cash_net: cashNet, handed: w.handed || 0, owed: cashNet - (w.handed || 0) }; }).sort((a, b) => b.cents - a.cents),
    handovers, drawer: { cash_sales: cashSales, cash_credits: cashCr, expected: cashSales - cashCr },
    feat: await import("./posFeaturesServer").then((m) => m.loadFeatures()).then((F) => ({ waiter_cash: F.waiter_cash, drawer_count: F.drawer_count }), () => ({ waiter_cash: true, drawer_count: true })),
    open, open_total: open.reduce((a, x) => a + x.due, 0), open_depa: open.filter((x) => x.depa).length,
  };
}

const eur = (c) => (c / 100).toFixed(2).replace(".", ",") + " €";
function reportBody(kind, r, zz) {
  const z = zz && typeof zz === "object" ? zz : zz != null ? { n: zz } : null;
  const t = (iso) => new Date(iso).toLocaleString("el-GR", { timeZone: "Europe/Athens", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return {
    title: kind === "z" ? `Ζ ΗΜΕΡΑΣ #${z && z.n}` : "Χ ΗΜΕΡΑΣ (ενδιάμεση)",
    sub: `${t(r.from)} → ${t(r.to)}`,
    sections: [
      { h: "ΣΥΝΟΛΑ", rows: [["Πωλήσεις (" + r.count + ")", eur(r.gross)], ["Πιστωτικά", "-" + eur(r.credits)], ["ΚΑΘΑΡΑ", eur(r.net)]] },
      { h: "ΑΝΑ ΤΡΟΠΟ ΠΛΗΡΩΜΗΣ", rows: r.byPay.map((x) => [`${x.label} (${x.n})`, eur(x.cents - x.cr)]) },
      { h: "ΑΝΑ ΕΙΔΟΣ ΠΑΡΑΓΓΕΛΙΑΣ", rows: r.byType.map((x) => [`${x.label} (${x.n})`, eur(x.cents - x.cr)]) },
      ...(r.waiters.length ? [{ h: "ΑΝΑ ΧΡΗΣΤΗ", rows: r.waiters.flatMap((x) => [[`${x.name} (${x.n})`, eur(x.cents)], ["   μετρητά (καθαρά)", eur(x.cash_net)], ...(x.card ? [["   κάρτα", eur(x.card)]] : []), ...(x.handed ? [["   παρέδωσε", eur(x.handed)], ["   υπόλοιπο", eur(x.owed)]] : [])]) }] : []),
      { h: "ΜΕΤΡΗΤΑ ΣΥΡΤΑΡΙΟΥ", rows: [["Μετρητά πωλήσεων", eur(r.drawer.cash_sales)], ["Μετρητά πιστωτικών", "-" + eur(r.drawer.cash_credits)], ["ΑΝΑΜΕΝΟΜΕΝΑ", eur(r.drawer.expected)],
        ...(z && z.counted != null ? [["ΜΕΤΡΗΘΗΚΑΝ", eur(z.counted)], ["ΔΙΑΦΟΡΑ", (z.counted - r.drawer.expected >= 0 ? "+" : "") + eur(z.counted - r.drawer.expected)]] : [])] },
      ...(r.credits ? [{ h: "ΠΙΣΤΩΤΙΚΑ", rows: [["Σύνολο πιστωτικών", "-" + eur(r.credits)]] }] : []),
      ...(r.open.filter((x) => x.depa).length ? [{ h: "ΑΝΟΙΧΤΑ ΤΡΑΠΕΖΙΑ ΜΕ ΔΕΠΑ (" + r.open.filter((x) => x.depa).length + ")", rows: [
        ...r.open.filter((x) => x.depa).flatMap((x) => [[x.label, eur(x.due)], ...((x.marks || []).map((m) => ["   ΔΕΠΑ " + m, ""]))]),
        ["ΣΥΝΟΛΟ ΑΝΟΙΧΤΩΝ ΤΡΑΠΕΖΙΩΝ", eur(r.open.filter((x) => x.depa).reduce((a, x) => a + x.due, 0))],
      ] }] : [{ h: "ΑΝΟΙΧΤΑ ΤΡΑΠΕΖΙΑ ΜΕ ΔΕΠΑ", rows: [["Κανένα", ""]] }]),
      ...(r.open.filter((x) => !x.depa).length ? [{ h: "ΑΛΛΑ ΑΝΟΙΧΤΑ (" + r.open.filter((x) => !x.depa).length + ")", rows: r.open.filter((x) => !x.depa).map((x) => [x.label, eur(x.due)]) }] : []),
      ...(r.open.length ? [{ h: "ΣΥΝΟΛΟ ΑΝΟΙΧΤΩΝ", rows: [["Όλα τα ανοιχτά", eur(r.open_total)]] }] : []),
    ],
  };
}
async function printReport(body, who) {
  const s = await S();
  const cfg = await getOrderSettings();
  const pos = cfg.pos || {};
  const { data: prs } = await s.from("pos_printers").select("id,is_default,active").eq("active", true).order("sort");
  const dev = who && who.devPrinter && (prs || []).some((p) => p.id === who.devPrinter) ? who.devPrinter : null;
  const pid = dev || pos.receipt_printer || ((prs || []).find((p) => p.is_default) || (prs || [])[0] || {}).id || null;
  await s.from("pos_print_jobs").insert({ printer_id: pid, kind: "report", title: body.title, body: { ...body, waiter: (who && who.name) || "", at: new Date().toISOString() } });
}

export async function dayView() {
  const z = await zState();
  return { ...(await summary()), z_n: z.n || 0, last_z: z.last_at, reports: (z.reports || []).slice(-30).reverse().map((x) => ({ n: x.n, from: x.from, to: x.to, net: x.net, gross: x.gross, credits: x.credits, count: x.count, diff: x.drawer ? x.drawer.diff : null })) };
}
export async function printX(who) {
  const r = await summary();
  await printReport(reportBody("x", r), who);
  return { ok: true };
}
export async function closeZ(who, { force = false, counted = null } = {}) {
  const r = await summary();
  if (r.open_depa && !force) throw Object.assign(new Error(`Υπάρχουν ${r.open_depa} τραπέζια με ανοιχτά ΔΕΠΑ — κλείσε τα (ολοκλήρωση ή ακύρωση) πριν το Ζ.`), { open: true });
  const z = await zState();
  const n = (z.n || 0) + 1;
  const cnt = counted == null || counted === "" ? null : Math.round(Number(counted));
  const rec = { n, from: r.from, to: r.to, gross: r.gross, credits: r.credits, net: r.net, count: r.count, byType: r.byType, byPay: r.byPay, by: (who && who.name) || "", drawer: { ...r.drawer, counted: cnt, diff: cnt == null ? null : cnt - r.drawer.expected } };
  const reports = [...(z.reports || []), rec].slice(-400);
  const { error } = await (await S()).from("menu").upsert({ id: "pos_z", data: { n, last_at: r.to, reports }, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  await printReport(reportBody("z", r, { n, counted: cnt }), who);
  return { ok: true, n, diff: rec.drawer.diff };
}
export async function reprintZ(n, who) {
  const z = await zState();
  const rec = (z.reports || []).find((x) => x.n === Number(n));
  if (!rec) throw new Error("Δεν βρέθηκε το Ζ.");
  const r = await summary(rec.from, rec.to);
  await printReport(reportBody("z", r, { n: rec.n, counted: rec.drawer ? rec.drawer.counted : null }), who);
  return { ok: true };
}

// Παράδοση ταμείου σερβιτόρου (καταμέτρηση μετρητών που παραδίδει)
export async function handover(waiter, counted, who) {
  const r = await summary();
  const w = r.waiters.find((x) => x.name === waiter);
  if (!w) throw new Error("Ο χρήστης δεν έχει εισπράξεις σε αυτή την ημέρα.");
  const c = Math.round(Number(counted));
  if (!(c >= 0)) throw new Error("Γράψε το ποσό που παραδίδει.");
  const data = { waiter, counted: c, expected: w.owed, diff: c - w.owed };
  await (await S()).from("pos_events").insert({ ticket_id: null, kind: "handover", who: (who && who.name) || "", data });
  return { ok: true, ...data };
}

// Από την οθόνη του Ζ: εξόφληση (μετρητά/κάρτα) ή ακύρωση ανοιχτού τραπεζιού
export async function settleOpen(cartId, mode, who, reason) {
  if (mode === "cash" || mode === "card") {
    const r = await POS.pay(cartId, { all: true, payment: mode, allowDrafts: false }, who);
    if (r.pending) return { pending: true, msg: "Η πληρωμή με κάρτα στάλθηκε στο τερματικό — ολοκλήρωσέ την εκεί." };
    return { ok: true, closed: r.closed };
  }
  if (mode === "void") return POS.voidOpenTable(cartId, reason, who);
  throw new Error("Άγνωστη ενέργεια.");
}
