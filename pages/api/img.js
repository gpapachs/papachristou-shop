import { getImage } from "../../lib/menuPublic";

// Φωτογραφίες προϊόντων/κατηγοριών ως κανονικά αρχεία (με cache — το v= αλλάζει όταν αλλάξει η φωτογραφία).
export default async function handler(req, res) {
  const key = String(req.query.k || "");
  const d = key ? await getImage(key).catch(() => null) : null;
  const m = d && /^data:(image\/[a-z0-9.+-]+);base64,(.*)$/i.exec(d);
  if (!m) { res.setHeader("Cache-Control", "public, max-age=60"); return res.status(404).end(); }
  const buf = Buffer.from(m[2], "base64");
  res.setHeader("Content-Type", m[1]);
  res.setHeader("Content-Length", buf.length);
  res.setHeader("Cache-Control", req.query.v ? "public, max-age=31536000, s-maxage=31536000, immutable" : "public, max-age=300");
  res.status(200).end(buf);
}
