// Απλό όριο αιτημάτων ανά IP (στη μνήμη κάθε server — φρενάρει αυτοματοποιημένες επιθέσεις/spam).
const buckets = new Map();

export function ipOf(req) {
  return String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim() || "?";
}

// true = επιτρέπεται· false = ξεπεράστηκε το όριο (max αιτήματα ανά windowMs)
export function allow(req, name, max, windowMs) {
  const k = name + ":" + ipOf(req);
  const now = Date.now();
  const b = buckets.get(k);
  if (!b || now - b.t > windowMs) { buckets.set(k, { t: now, n: 1 }); return true; }
  b.n++;
  if (buckets.size > 5000) buckets.clear();
  return b.n <= max;
}
