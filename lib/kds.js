// KDS — οθόνη κουζίνας. Πηγή: τα γεγονότα «kds_order» / «kds_cancel» που γράφει το POS σε κάθε αποστολή/ακύρωση.
// Κατάσταση (τι έγινε, ποια κλείσανε) στο menu.id = "kds_state": { done: { evId: { lineIdx: n } }, closed: { evId: ts } }
import { db } from "./orders";

const S = () => db();
const HOURS = 14;

async function readState() {
  const { data } = await (await S()).from("menu").select("data").eq("id", "kds_state").maybeSingle();
  const d = (data && data.data) || {};
  return { done: d.done || {}, closed: d.closed || {} };
}
async function writeState(st) {
  // καθάρισμα: κρατάμε μόνο ό,τι αφορά τις τελευταίες ώρες
  const cut = Date.now() - HOURS * 3600e3;
  for (const k of Object.keys(st.closed)) if (st.closed[k] < cut) { delete st.closed[k]; delete st.done[k]; }
  const ks = Object.keys(st.done).map(Number).sort((a, b) => a - b);
  if (ks.length > 600) for (const k of ks.slice(0, ks.length - 600)) delete st.done[k];
  await (await S()).from("menu").upsert({ id: "kds_state", data: st, updated_at: new Date().toISOString() });
}

async function kdsHours() { try { const { loadFeatures } = await import("./posFeaturesServer"); return (await loadFeatures()).kds_hours || HOURS; } catch { return HOURS; } }
export async function kdsFeed() {
  const H = await kdsHours();
  const since = new Date(Date.now() - H * 3600e3).toISOString();
  const s = await S();
  let { data: evs, error } = await s.from("pos_events").select("*").in("kind", ["kds_order", "kds_cancel"]).gte("at", since).order("id", { ascending: true }).limit(800);
  if (error) ({ data: evs } = await s.from("pos_events").select("*").in("kind", ["kds_order", "kds_cancel"]).order("id", { ascending: false }).limit(400));
  const st = await readState();
  // Κλεισμένα τραπέζια: δεν εμφανίζονται άλλο (τα πακέτα πληρώνονται πριν ψηθούν, άρα μένουν)
  let hideClosed = true;
  try { const { loadFeatures } = await import("./posFeaturesServer"); hideClosed = (await loadFeatures()).kds_hide_closed !== false; } catch {}
  if (hideClosed) {
    const tids = [...new Set((evs || []).filter((e) => (e.data || {}).chan === "table" && e.ticket_id).map((e) => e.ticket_id))];
    if (tids.length) {
      const shut = new Set();
      for (let i = 0; i < tids.length; i += 200) {
        const { data: tk } = await s.from("pos_tickets").select("id,status").in("id", tids.slice(i, i + 200));
        (tk || []).forEach((t) => { if (t.status && t.status !== "open") shut.add(t.id); });
      }
      evs = (evs || []).filter((e) => !((e.data || {}).chan === "table" && shut.has(e.ticket_id)));
    }
  }
  const list = (evs || []).map((e) => ({ id: e.id, kind: e.kind === "kds_cancel" ? "cancel" : "order", ticket_id: e.ticket_id, ...(e.data || {}), done: st.done[e.id] || {}, closed: st.closed[e.id] || null }))
    .filter((e) => Date.parse(e.at) > Date.now() - H * 3600e3)
    .sort((a, b) => a.id - b.id);
  return { list, now: new Date().toISOString() };
}

// n = πόσα τεμάχια της γραμμής idx έγιναν
export async function kdsDone(evId, idx, n) {
  const st = await readState();
  const k = String(Number(evId)), i = String(Number(idx));
  st.done[k] = { ...(st.done[k] || {}), [i]: Math.max(0, Math.min(999, Math.round(Number(n) || 0))) };
  await writeState(st);
  return { ok: true };
}
export async function kdsClose(evId, op) {
  const st = await readState();
  const k = String(Number(evId));
  if (op === "reopen") delete st.closed[k]; else st.closed[k] = Date.now();
  await writeState(st);
  return { ok: true };
}

// Έτοιμα για σερβίρισμα (κλειστές κάρτες τα τελευταία λεπτά) — για ειδοποίηση στο κινητό του σερβιτόρου
export async function kdsReady(minutes) {
  const { loadFeatures } = await import("./posFeaturesServer");
  const F = await loadFeatures();
  if (!F.ready_notify || !F.kds_enabled) return { list: [], off: true };
  minutes = minutes || F.ready_window_min || 15;
  const st = await readState();
  const cut = Date.now() - minutes * 60000;
  const ids = Object.entries(st.closed).filter(([, t]) => t >= cut).map(([k]) => Number(k));
  if (!ids.length) return { list: [] };
  const { data } = await (await S()).from("pos_events").select("id,kind,data,ticket_id").in("id", ids);
  return { list: (data || []).filter((e) => e.kind === "kds_order" && !(e.data && e.data.hold)).map((e) => ({ id: e.id, at: st.closed[e.id], table: e.data.table, waiter: e.data.waiter, chan: e.data.chan, items: (e.data.lines || []).map((l) => `${l.qty}× ${l.name}`) })) };
}
