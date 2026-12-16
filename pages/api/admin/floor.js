// Πλάνο τραπεζιών (χώροι + τραπέζια + διακοσμητικά) — κοινό με Κρατήσεις και POS.
import { isAuthed } from "../../../lib/auth";
import { db } from "../../../lib/orders";
import { getResSettings, patchResSettings } from "../../../lib/store";

const SHAPES = new Set(["rect", "round", "oval", "booth", "stool"]);
const DTYPES = new Set(["wall", "window", "door", "bar", "kitchen", "cashier", "wc", "column", "zone", "plant", "label", "greenwall", "mirror", "slats", "shelf"]);
const int = (v, d = 0) => (Number.isFinite(+v) ? Math.round(+v) : d);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  const s = await db();
  try {
    if (req.method === "GET") {
      const [{ data: areas, error: e1 }, { data: tables, error: e2 }] = await Promise.all([
        s.from("res_areas").select("id,name,sort,width,height,decor").order("sort"),
        s.from("res_tables").select("id,name,area_id,seats,active,sort,x,y,w,h,shape,rot").order("sort"),
      ]);
      if (e1 || e2) throw new Error((e1 || e2).message);
      const st = await getResSettings();
      const spare = new Set((st.spare_tables || []).map(Number));
      const fin = st.table_finish || {};
      const floors = st.area_floors || {};
      return res.json({ areas: (areas || []).map((a) => ({ ...a, floor: floors[a.id] || "plain" })), tables: (tables || []).map((t) => ({ ...t, spare: spare.has(t.id), finish: fin[t.id] || "none" })), capacity_manual: !!st.capacity_manual, max_covers: st.max_covers_per_slot || 0 });
    }
    const b = req.body || {};
    const areas = Array.isArray(b.areas) ? b.areas : [];
    const tables = Array.isArray(b.tables) ? b.tables : [];
    if (!areas.length) throw new Error("Χρειάζεται τουλάχιστον ένας χώρος.");
    const names = new Set();
    for (const t of tables) {
      const n = String(t.name || "").trim();
      if (!n) throw new Error("Υπάρχει τραπέζι χωρίς όνομα.");
      if (names.has(n)) throw new Error(`Το όνομα «${n}» υπάρχει δύο φορές.`);
      names.add(n);
    }
    const [{ data: oldA }, { data: oldT }, { data: carts }] = await Promise.all([
      s.from("res_areas").select("id"), s.from("res_tables").select("id,name"), s.from("pos_carts").select("table_id").eq("kind", "table"),
    ]);
    const busy = new Set((carts || []).map((c) => c.table_id).filter(Boolean));
    // χώροι
    const idMap = {};
    for (let i = 0; i < areas.length; i++) {
      const a = areas[i];
      const decor = (Array.isArray(a.decor) ? a.decor : []).filter((d) => DTYPES.has(d.type)).slice(0, 300).map((d) => ({
        id: String(d.id || Math.random().toString(36).slice(2, 9)).slice(0, 20), type: d.type, x: int(d.x), y: int(d.y), w: Math.max(4, int(d.w, 40)), h: Math.max(4, int(d.h, 40)), rot: int(d.rot) % 360,
        ...(d.text != null ? { text: String(d.text).slice(0, 60) } : {}), ...(d.color ? { color: String(d.color).slice(0, 12) } : {}),
      }));
      const row = { name: String(a.name || "Χώρος").trim().slice(0, 40) || "Χώρος", sort: i + 1, width: Math.max(300, Math.min(4000, int(a.width, 1000))), height: Math.max(300, Math.min(4000, int(a.height, 700))), decor };
      if (a.id > 0) { const { error } = await s.from("res_areas").update(row).eq("id", a.id); if (error) throw new Error(error.message); idMap[a.id] = a.id; }
      else { const { data, error } = await s.from("res_areas").insert(row).select("id").single(); if (error) throw new Error(error.message); idMap[a.id] = data.id; }
    }
    // τραπέζια
    const keep = new Set();
    const spareIds = [];
    const table_finish = {};
    let capSeats = 0;
    for (let i = 0; i < tables.length; i++) {
      const t = tables[i];
      const row = {
        name: String(t.name).trim().slice(0, 20), area_id: idMap[t.area_id] != null ? idMap[t.area_id] : t.area_id, seats: Math.max(1, Math.min(40, int(t.seats, 4))),
        active: t.active !== false, sort: i + 1, x: int(t.x), y: int(t.y), w: Math.max(24, Math.min(800, int(t.w, 80))), h: Math.max(24, Math.min(800, int(t.h, 80))),
        shape: SHAPES.has(t.shape) ? t.shape : "rect", rot: ((int(t.rot) % 360) + 360) % 360,
      };
      if (t.id > 0) { const { error } = await s.from("res_tables").update(row).eq("id", t.id); if (error) throw new Error(error.message); keep.add(t.id); }
      else { const { data, error } = await s.from("res_tables").insert(row).select("id").single(); if (error) throw new Error(error.message); keep.add(data.id); t._id = data.id; }
      const rid = t.id > 0 ? t.id : t._id;
      if (t.finish && t.finish !== "none") table_finish[rid] = String(t.finish).slice(0, 12);
      if (t.spare) spareIds.push(rid);
      else if (row.active) capSeats += row.seats;
    }
    // τραπέζια που αφαιρέθηκαν: ανοιχτό τραπέζι → απαγορεύεται· με ιστορικό κρατήσεων → απενεργοποίηση· αλλιώς διαγραφή
    const notes = [];
    for (const t of oldT || []) {
      if (keep.has(t.id)) continue;
      if (busy.has(t.id)) throw new Error(`Το τραπέζι «${t.name}» είναι ανοιχτό στο POS — κλείσ' το πρώτα.`);
      const { error } = await s.from("res_tables").delete().eq("id", t.id);
      if (error) { await s.from("res_tables").update({ active: false }).eq("id", t.id); notes.push(`«${t.name}» απενεργοποιήθηκε (έχει ιστορικό)`); }
    }
    const keepA = new Set(Object.values(idMap));
    for (const a of oldA || []) {
      if (keepA.has(a.id)) continue;
      const { error } = await s.from("res_areas").delete().eq("id", a.id);
      if (error) notes.push("Ένας χώρος δεν διαγράφηκε: " + error.message);
    }
    // εφεδρικά: δεν μετράνε στη χωρητικότητα (αυτόματη = θέσεις ενεργών μη εφεδρικών)
    const st = await getResSettings();
    const area_floors = {};
    for (const a of areas) if (a.floor && a.floor !== "plain") area_floors[idMap[a.id]] = String(a.floor).slice(0, 20);
    const patch = { spare_tables: spareIds, area_floors, table_finish };
    if (!st.capacity_manual && capSeats > 0) patch.max_covers_per_slot = capSeats;
    await patchResSettings(patch);
    if (!st.capacity_manual) notes.push(`χωρητικότητα κρατήσεων: ${capSeats} άτομα`);
    return res.json({ ok: true, notes });
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
}
