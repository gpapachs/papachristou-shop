// Στατιστικά POS (ταμείο + κινητά) για διάστημα [from, to): από τις αποδείξεις (pos_receipts) και τις παραγγελίες (pos_tickets).
import { db } from "./orders";
import { getMenu } from "./store";

const hourOf = (iso) => Number(new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/Athens", hour: "2-digit", hour12: false })) % 24;
const dayOf = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/Athens" });
const wdOf = (iso) => (new Date(new Date(iso).toLocaleString("en-US", { timeZone: "Europe/Athens" })).getDay() + 6) % 7; // 0 = Δευτέρα
const PLAT = { wolt: "Wolt", efood: "efood", box: "BOX" };

function chanOf(t) {
  if (!t) return ["other", "Άλλο"];
  const cu = t.customer || {};
  if (cu.platform) return ["pl_" + cu.platform, PLAT[cu.platform] || String(cu.platform).toUpperCase()];
  if (t.kind === "table") return ["table", "Τραπέζια"];
  if (t.kind === "phone") return cu.type === "delivery" ? ["delivery", "Τηλεφωνική · Delivery"] : ["phone", "Τηλεφωνική · Παραλαβή"];
  return ["pack", "Πακέτο / πάγκος"];
}

export async function posStats(fromIso, toIso) {
  const s = await db();
  const rcs = [];
  for (let off = 0; off < 20000; off += 1000) {
    const { data, error } = await s.from("pos_receipts").select("id,ticket_id,payment,total_cents,lines,waiter,created_at").gte("created_at", fromIso).lt("created_at", toIso).order("id").range(off, off + 999);
    if (error) throw new Error(error.message);
    rcs.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const tids = [...new Set(rcs.map((r) => r.ticket_id).filter(Boolean))];
  const tk = new Map();
  for (let i = 0; i < tids.length; i += 300) {
    const { data } = await s.from("pos_tickets").select("id,kind,customer,note,opened_at,closed_at,waiter,table_name").in("id", tids.slice(i, i + 300));
    (data || []).forEach((t) => tk.set(t.id, t));
  }
  // κατηγορία κάθε γραμμής (από pos_lines)
  const lineIds = [...new Set(rcs.flatMap((r) => (r.lines || []).map((l) => l.line_id)).filter(Boolean))];
  const catOfLine = new Map();
  for (let i = 0; i < lineIds.length; i += 500) {
    const { data } = await s.from("pos_lines").select("id,category_id,item_id").in("id", lineIds.slice(i, i + 500));
    (data || []).forEach((l) => catOfLine.set(l.id, l.category_id));
  }
  const menu = await getMenu().catch(() => ({ categories: [] }));
  const catName = {}; (menu.categories || []).forEach((c) => (catName[c.id] = c.name));

  const b = () => ({ n: 0, cents: 0 });
  const chans = {}, pays = {}, waiters = {}, prods = {}, cats = {};
  const hours = Array.from({ length: 24 }, b), wdays = Array.from({ length: 7 }, b), days = {};
  let revenue = 0, items = 0;
  for (const r of rcs) {
    const t = tk.get(r.ticket_id);
    const [ck, cl] = chanOf(t);
    const c = chans[ck] || (chans[ck] = { label: cl, n: 0, cents: 0, tickets: new Set() }); c.n++; c.cents += r.total_cents || 0; if (r.ticket_id) c.tickets.add(r.ticket_id);
    const p = pays[r.payment || "cash"] || (pays[r.payment || "cash"] = b()); p.n++; p.cents += r.total_cents || 0;
    const wn = r.waiter || (t && t.waiter) || "—";
    const w = waiters[wn] || (waiters[wn] = { name: wn, n: 0, cents: 0, tickets: new Set() }); w.n++; w.cents += r.total_cents || 0; if (r.ticket_id) w.tickets.add(r.ticket_id);
    const h = hours[hourOf(r.created_at)]; h.n++; h.cents += r.total_cents || 0;
    const wd = wdays[wdOf(r.created_at)]; wd.n++; wd.cents += r.total_cents || 0;
    const d = days[dayOf(r.created_at)] || (days[dayOf(r.created_at)] = b()); d.n++; d.cents += r.total_cents || 0;
    revenue += r.total_cents || 0;
    for (const l of r.lines || []) {
      const q = Number(l.qty) || 0, cents = q * (l.price_cents || 0);
      items += q;
      const pk = l.name || "—";
      const pr = prods[pk] || (prods[pk] = { name: pk, qty: 0, cents: 0 }); pr.qty += q; pr.cents += cents;
      const cid = catOfLine.get(l.line_id) || "_";
      const k = cats[cid] || (cats[cid] = { name: catName[cid] || "Χωρίς κατηγορία", qty: 0, cents: 0 }); k.qty += q; k.cents += cents;
    }
  }
  // άτομα & διάρκεια τραπεζιών
  let covers = 0, coverTickets = 0, durSum = 0, durN = 0;
  for (const t of tk.values()) {
    if (t.kind !== "table") continue;
    const m = /👥\s*(\d+)/.exec(t.note || ""); if (m) { covers += Number(m[1]); coverTickets++; }
    if (t.opened_at && t.closed_at) { const mins = (new Date(t.closed_at) - new Date(t.opened_at)) / 60000; if (mins > 0 && mins < 600) { durSum += mins; durN++; } }
  }
  const sortC = (o) => Object.values(o).sort((a, b2) => b2.cents - a.cents);
  const tickets = tids.length;
  return {
    totals: { receipts: rcs.length, tickets, revenue, avg: tickets ? Math.round(revenue / tickets) : 0, items, covers, perCover: covers ? Math.round((sortC(chans).find((x) => x.label === "Τραπέζια") || { cents: 0 }).cents / covers) : 0, coverTickets, avgTableMin: durN ? Math.round(durSum / durN) : 0 },
    channels: sortC(chans).map((c) => ({ label: c.label, n: c.n, tickets: c.tickets.size, cents: c.cents })),
    payments: Object.entries(pays).map(([k, v]) => ({ k, ...v })).sort((a, b2) => b2.cents - a.cents),
    waiters: sortC(waiters).map((w) => ({ name: w.name, n: w.n, tickets: w.tickets.size, cents: w.cents })),
    products: sortC(prods).slice(0, 60), categories: sortC(cats),
    hours, wdays, days: Object.entries(days).sort().map(([day, v]) => ({ day, ...v })),
  };
}
