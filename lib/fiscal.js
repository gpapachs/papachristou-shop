// Φορολογικά στοιχεία ανά είδος: ΦΠΑ (επιτόπια / πακέτο) και χαρακτηρισμός myDATA.
// Σειρά προτεραιότητας: ρύθμιση του είδους → ρύθμιση της κατηγορίας → γενική προεπιλογή.
//  • Επιτόπια κατανάλωση (τραπέζι) = υπηρεσία εστίασης.
//  • Πακέτο (take away / delivery / online) = παράδοση αγαθών.
//  π.χ. αναψυκτικά: 24% στο τραπέζι, 13% σε πακέτο (ΑΑΔΕ Ε.2005/2024, Ε.2047/2024)· αλκοολούχα 24% παντού.

export const VAT_OPTIONS = [24, 13, 6, 0];

export const CLASS_CATS = [
  { v: "category1_1", t: "1_1 · Πώληση εμπορευμάτων" },
  { v: "category1_2", t: "1_2 · Πώληση προϊόντων" },
  { v: "category1_3", t: "1_3 · Παροχή υπηρεσιών" },
  { v: "category1_5", t: "1_5 · Λοιπά έσοδα / κέρδη" },
];
export const CLASS_TYPES = [
  { v: "E3_561_003", t: "E3_561_003 · Πωλήσεις λιανικές" },
  { v: "E3_561_001", t: "E3_561_001 · Πωλήσεις χονδρικές" },
  { v: "E3_561_007", t: "E3_561_007 · Λοιπές πωλήσεις" },
  { v: "E3_562", t: "E3_562 · Λοιπά συνήθη έσοδα" },
];

const num = (v) => (v === undefined || v === null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));

// mode: "table" (επιτόπια) | "pack" (πακέτο/διανομή/online)
export function vatOf(p, cfg, mode) {
  const c = cfg || {};
  const own = num(mode === "table" ? p && p.vatTable : p && p.vatPack);
  if (own != null) return own;
  const cat = p && p.categoryId;
  const rule = (c.vat_cat || {})[cat] || {};
  const r = num(mode === "table" ? rule.table : rule.pack);
  if (r != null) return r;
  const old = num((c.vat_by_category || {})[cat]); // παλιά ρύθμιση (ένα ποσοστό για όλα)
  if (old != null) return old;
  return num(c.vat_default) ?? 13;
}

// Από πού προκύπτει ο ΦΠΑ (για εμφάνιση στο διαχειριστικό)
export function vatSource(p, cfg, mode) {
  if (num(mode === "table" ? p.vatTable : p.vatPack) != null) return "είδος";
  const rule = ((cfg || {}).vat_cat || {})[p.categoryId] || {};
  if (num(mode === "table" ? rule.table : rule.pack) != null || num(((cfg || {}).vat_by_category || {})[p.categoryId]) != null) return "κατηγορία";
  return "προεπιλογή";
}

export function classOf(p, cfg) {
  const c = cfg || {};
  const rule = (c.class_cat || {})[p && p.categoryId] || {};
  return {
    cat: (p && p.myCat) || rule.cat || c.wrapp_class_category || "category1_1",
    type: (p && p.myType) || rule.type || c.class_type_default || "E3_561_003",
  };
}

export function feeFiscal(cfg) {
  const c = cfg || {};
  return {
    vat: num(c.vat_fee) ?? 24,
    cat: c.fee_class_cat || "category1_3",
    type: c.fee_class_type || "E3_561_003",
  };
}

// χάρτης id → προϊόν (δέχεται και τον παλιό χάρτη id → κατηγορία)
export function prodOf(map, id) {
  const v = map && map[id];
  if (!v) return { id };
  return typeof v === "string" ? { id, categoryId: v } : v;
}
