import { recordVisit } from "../../lib/store";

// Καταγραφή προβολής σελίδας (χωρίς cookies και χωρίς προσωπικά στοιχεία).
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|lighthouse|headless|vercel/i;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const ua = req.headers["user-agent"] || "";
  if (BOT.test(ua)) return res.status(204).end();
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
  const path = String((b && b.p) || "").slice(0, 120);
  if (!path.startsWith("/") || path.startsWith("/admin") || path.startsWith("/api")) return res.status(204).end();
  let ref = "";
  try { if (b.r) ref = new URL(String(b.r)).hostname.replace(/^www\./, "").slice(0, 80); } catch {}
  const device = /iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|Android|iPhone/i.test(ua) ? "mobile" : "desktop";
  try {
    await recordVisit({ path, ref: ref || null, device, lang: b.l === "en" ? "en" : "el", entry: !!b.e });
  } catch (e) {
    console.error("track", e.message);
  }
  res.status(204).end();
}
