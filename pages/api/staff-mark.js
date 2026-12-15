// Σημαδεύει τη συσκευή ως «δική μας» (προσωπικό) ώστε οι επισκέψεις της στο site να μη μετράνε στα στατιστικά.
// Το cookie μπαίνει από τον server (όχι από JavaScript) ώστε το Safari στο iPhone να μην το σβήνει μετά από 7 ημέρες.
export default function handler(req, res) {
  const off = req.query.off === "1";
  const host = String(req.headers.host || "");
  const domain = /psitopoleiopapachristou\.gr$/.test(host) ? "; Domain=.psitopoleiopapachristou.gr" : "";
  res.setHeader("Set-Cookie", `papa_staff=${off ? "0" : "1"}; Path=/${domain}; Max-Age=${off ? 0 : 63072000}; SameSite=Lax; Secure; HttpOnly`);
  res.setHeader("Cache-Control", "no-store");
  if (req.query.go) return res.redirect(302, "/?marked=" + (off ? "0" : "1"));
  res.status(204).end();
}
