// Σύνδεση με DeliveryMan (deliveryman.gr) — Bridge API: POST /bridge/external/new-order
// Χρειάζεται στο Vercel: DELIVERYMAN_API_KEY (και DELIVERYMAN_SHOP_ID μόνο αν το κλειδί είναι εταιρικό για πολλά καταστήματα).

const API = "https://api.deliveryman.gr/bridge/external/new-order";

export function deliverymanConfigured() {
  return !!process.env.DELIVERYMAN_API_KEY;
}

// Συντεταγμένες από διεύθυνση (OpenStreetMap / Nominatim), περιορισμένα γύρω από τα Τρίκαλα
export async function geocode(addr) {
  if (!addr || !addr.street) return null;
  // πρώτα με αριθμό, μετά μόνο οδός (το OpenStreetMap δεν έχει πάντα αριθμούς)
  for (const q of [`${addr.street} ${addr.number || ""}, Τρίκαλα`, `${addr.street}, Τρίκαλα`]) {
    const url = "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({
      q, format: "json", limit: "1", countrycodes: "gr", viewbox: "21.70,39.60,21.86,39.50", bounded: "1", "accept-language": "el",
    });
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    try {
      const r = await fetch(url, { headers: { "User-Agent": "psitopoleiopapachristou.gr orders (info@psitopoleiopapachristou.gr)" }, signal: ctl.signal });
      if (r.ok) {
        const j = await r.json();
        if (j[0]) return { lat: Number(j[0].lat), lng: Number(j[0].lon) };
      }
    } catch {} finally { clearTimeout(t); }
  }
  return null;
}

function e164(phone) {
  const d = String(phone || "").replace(/\D/g, "");
  return d.startsWith("30") ? "+" + d : "+30" + d;
}

export async function sendToDeliveryman(order, readyInMinutes) {
  if (!deliverymanConfigured()) throw new Error("Δεν έχει μπει το κλειδί του DeliveryMan στο Vercel (DELIVERYMAN_API_KEY).");
  const a = order.address || {};
  if (a.lat == null || a.lng == null) throw new Error("Δεν βρέθηκε η διεύθυνση στον χάρτη — διόρθωσέ τη πρώτα.");
  const body = {
    apiKey: process.env.DELIVERYMAN_API_KEY,
    ...(process.env.DELIVERYMAN_SHOP_ID ? { shopId: Number(process.env.DELIVERYMAN_SHOP_ID) } : {}),
    card: order.payment === "card" && !!order.paid,
    name: order.name,
    phone: e164(order.phone),
    address: `${a.street} ${a.number || ""}${a.area ? ", " + a.area : ""}`.trim(),
    lat: Number(a.lat),
    lng: Number(a.lng),
    total: Math.round(order.total_cents) / 100,
    ...(a.floor && !isNaN(parseInt(a.floor, 10)) ? { floor: parseInt(a.floor, 10) } : {}),
    ...(a.bell ? { doorbell: a.bell } : {}),
    ...(order.notes ? { orderComments: order.notes } : {}),
    addressComments: [a.floor ? `Όροφος ${a.floor}` : "", a.bell ? `Κουδούνι ${a.bell}` : "", a.notes || "", order.ref || `Online #${order.code}`].filter(Boolean).join(" · "),
    ...(readyInMinutes != null ? { readyInMinutes: Math.max(0, Math.min(180, Math.round(readyInMinutes))) } : {}),
  };
  const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  if (!r.ok) throw new Error(`DeliveryMan (${r.status}): ${(json && (json.message || json.error)) || text.slice(0, 200)}`);
  return json || { raw: text.slice(0, 500) };
}
