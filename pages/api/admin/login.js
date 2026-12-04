import { checkPassword, makeToken } from "../../../lib/auth";

// Προστασία από δοκιμές κωδικών: μετά από 5 λάθη από την ίδια IP, κλείδωμα 15 λεπτών (ανά instance)
const fails = new Map();
const ipOf = (req) => String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const ip = ipOf(req);
  const f = fails.get(ip);
  if (f && f.n >= 5 && Date.now() - f.t < 15 * 60000) {
    return res.status(429).json({ error: "Πολλές λάθος προσπάθειες. Δοκίμασε ξανά σε 15 λεπτά." });
  }

  const { password } = req.body || {};
  if (!checkPassword(password)) {
    const cur = f && Date.now() - f.t < 15 * 60000 ? f : { n: 0, t: Date.now() };
    fails.set(ip, { n: cur.n + 1, t: cur.n ? cur.t : Date.now() });
    await new Promise((r) => setTimeout(r, 800)); // καθυστέρηση σε κάθε λάθος
    return res.status(401).json({ error: "Λάθος κωδικός." });
  }
  fails.delete(ip);

  const token = makeToken();
  const isProd = process.env.NODE_ENV === "production";
  res.setHeader(
    "Set-Cookie",
    `admin_auth=${token}; HttpOnly; Path=/; Max-Age=${60 * 60 * 24 * 7}; SameSite=Lax${isProd ? "; Secure" : ""}`
  );
  res.status(200).json({ ok: true });
}
