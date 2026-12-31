// Ρόλοι & δικαιώματα χρηστών POS. Οι χρήστες είναι οι κοινοί των Κρατήσεων (πίνακας staff).
// Ο ρόλος POS κάθε χρήστη και τα δικαιώματα κάθε ρόλου κρατιούνται στο menu.id = "pos_roles".
import { db } from "./orders";

export const PERMS = [
  ["tables", "Τραπέζια (κινητό σερβιτόρου)"],
  ["register", "Ταμείο (οθόνη πάγκου / delivery)"],
  ["pay", "Πληρωμή / κοπή απόδειξης"],
  ["invoice", "Έκδοση τιμολογίου"],
  ["price", "Αλλαγή τιμής / έκπτωση / κέρασμα (πριν την αποστολή)"],
  ["cancel_sent", "Ακύρωση σταλμένων ειδών (ακυρωτικό ΔΕΠΑ)"],
  ["void_order", "Ακύρωση παραγγελίας με πιστωτικό"],
  ["reprint_receipt", "Επανεκτύπωση απόδειξης"],
  ["x", "Χ ημέρας / ταμείο ημέρας"],
  ["z", "Ζ — κλείσιμο ημέρας"],
  ["kds", "Οθόνη κουζίνας (KDS)"],
  ["soldout", "Σήμανση «Τελείωσε» είδους"],
  ["catalog", "Κατάλογος: ονόματα κατηγοριών, ενεργό/ανενεργό είδος & κατηγορία"],
];
const ALL = PERMS.map(([k]) => k);
export const DEFAULT_ROLES = {
  admin: { label: "Διαχειριστής", perms: ALL },
  manager: { label: "Υπεύθυνος", perms: ALL },
  cashier: { label: "Ταμίας", perms: ["kds", "soldout", "tables", "register", "pay", "invoice", "reprint_receipt", "x"] },
  waiter: { label: "Σερβιτόρος", perms: ["tables", "pay"] },
  delivery: { label: "Διανομέας", perms: ["tables"] },
  kitchen: { label: "Κουζίνα", perms: ["kds", "soldout"] },
};

let _c = null, _at = 0;
export async function getRoles(fresh) {
  if (!fresh && _c && Date.now() - _at < 15000) return _c;
  const { data } = await (await db()).from("menu").select("data").eq("id", "pos_roles").maybeSingle();
  const d = (data && data.data) || {};
  const roles = { ...DEFAULT_ROLES, ...(d.roles || {}) };
  roles.admin = DEFAULT_ROLES.admin; // ο διαχειριστής έχει πάντα τα πάντα
  _c = { roles, users: d.users || {} }; _at = Date.now();
  return _c;
}
export async function saveRoles(patch) {
  const cur = await getRoles(true);
  const next = { roles: patch.roles ? { ...cur.roles, ...patch.roles } : cur.roles, users: patch.users ? { ...cur.users, ...patch.users } : cur.users };
  delete next.roles.admin;
  const { error } = await (await db()).from("menu").upsert({ id: "pos_roles", data: next, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  _c = null;
  return getRoles(true);
}
// ρόλος & δικαιώματα για έναν χρήστη (staff.role admin → admin· αλλιώς ο ρόλος POS, προεπιλογή «Υπεύθυνος» για να μη σπάσει τίποτα)
export async function permsFor(user) {
  if (!user) return { role: null, perms: [] };
  if (user.role === "admin") return { role: "admin", perms: ALL };
  const { roles, users } = await getRoles();
  const rk = users[user.uid] || "manager";
  return { role: rk, perms: (roles[rk] || roles.manager).perms || [] };
}
// ποια δικαιώματα θέλει κάθε ενέργεια του API του POS
export const ACTION_PERM = {
  pay: "pay", checkout: "pay", "pay-abort": "pay", "day-settle": "z",
  cancel: "cancel_sent", "cancel-round": "cancel_sent", "cancel-order": "void_order", "void-table": "void_order", move: "tables", seat: "tables", covers: "tables", soldout: "soldout", "cat-admin": "catalog", "cat-edit": "catalog", "item-active": "catalog", kds: "kds", "kds-done": "kds", "kds-close": "kds", "kds-pready": "kds", "kds-print": "kds",
  "day-z": "z", "day-x": "x", day: "x", "day-reprint": "z", "day-handover": "x",
  receipts: "reprint_receipt", vat: "invoice", "inv-customers": "invoice",
};
export const PERM_LABEL = Object.fromEntries(PERMS);
