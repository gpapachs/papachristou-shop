import { recordVisit } from "../../lib/store";

// Καταγραφή προβολής σελίδας (χωρίς cookies παρακολούθησης και χωρίς προσωπικά στοιχεία / IP).
// Η στήλη device κρατάει: τύπος|λειτουργικό|browser|μοντέλο|αριθμός επίσκεψης|προσωπικό(1/0)|πλάτος οθόνης
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|lighthouse|headless|vercel|python|curl|wget|httpclient|go-http|java\//i;

function parseUa(ua) {
  let os = "?", br = "?", model = "";
  let m;
  if ((m = /iPhone OS (\d+)/.exec(ua))) { os = "iOS " + m[1]; model = "iPhone"; }
  else if ((m = /iPad.*OS (\d+)/.exec(ua))) { os = "iPadOS " + m[1]; model = "iPad"; }
  else if ((m = /Android (\d+)/.exec(ua))) { os = "Android " + m[1]; const mm = /Android [^;)]*;\s*([^;)]+?)(?:\s+Build|\))/.exec(ua); if (mm && !/^(K|wv|Linux)$/i.test(mm[1].trim())) model = mm[1].trim(); }
  else if (/Windows NT/.test(ua)) os = "Windows";
  else if ((m = /Mac OS X (\d+)/.exec(ua))) os = "macOS";
  else if (/CrOS/.test(ua)) os = "ChromeOS";
  else if (/Linux/.test(ua)) os = "Linux";
  if (/FBAN|FBAV|FB_IAB/.test(ua)) br = "Facebook";
  else if (/Instagram/.test(ua)) br = "Instagram";
  else if (/Viber/i.test(ua)) br = "Viber";
  else if (/SamsungBrowser/.test(ua)) br = "Samsung";
  else if (/Edg\//.test(ua)) br = "Edge";
  else if (/OPR\/|Opera/.test(ua)) br = "Opera";
  else if (/Firefox|FxiOS/.test(ua)) br = "Firefox";
  else if (/CriOS|Chrome\//.test(ua)) br = "Chrome";
  else if (/Safari\//.test(ua)) br = "Safari";
  return { os, br, model: model.replace(/\|/g, " ").slice(0, 40) };
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const ua = req.headers["user-agent"] || "";
  if (!ua || BOT.test(ua)) return res.status(204).end();
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};
  const path = String(b.p || "").slice(0, 120);
  if (!path.startsWith("/") || /^\/(admin|api|pos|tameio|online)/.test(path)) return res.status(204).end();
  let ref = "";
  try { if (b.r) ref = new URL(String(b.r)).hostname.replace(/^www\./, "").slice(0, 80); } catch {}
  const type = /iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|Android|iPhone/i.test(ua) ? "mobile" : "desktop";
  const { os, br, model } = parseUa(ua);
  const sid = String(b.s || "").replace(/[^a-z0-9]/gi, "").slice(0, 12);
  const staff = /(?:^|;\s*)papa_staff=1/.test(req.headers.cookie || "") ? 1 : 0;
  const w = Math.max(0, Math.min(9999, parseInt(b.w, 10) || 0));
  const device = [type, os, br, model, sid, staff, w].join("|");
  try {
    await recordVisit({ path, ref: ref || null, device, lang: b.l === "en" ? "en" : "el", entry: !!b.e });
  } catch (e) {
    console.error("track", e.message);
  }
  res.status(204).end();
}
