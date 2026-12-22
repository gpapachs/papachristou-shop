// Προσωρινός έλεγχος: είναι σωστά τα MYDATA_USER_ID / MYDATA_KEY; Δεν επιστρέφει δεδομένα, μόνο ok/σφάλμα.
let _c = null;
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (_c && Date.now() - _c.at < 120000) return res.json({ ..._c.v, cached: true });
  const uid = process.env.MYDATA_USER_ID, key = process.env.MYDATA_KEY;
  if (!uid || !key) return res.json({ ok: false, step: "env", uid: !!uid, key: !!key });
  const v = { uid: true, key: true, uidLen: uid.length, keyLen: key.length, uidTrim: uid !== uid.trim(), keyTrim: key !== key.trim() };
  try {
    const r = await fetch("https://mydatapi.aade.gr/myDATA/RequestDocs?mark=999999999999999", { headers: { "aade-user-id": uid.trim(), "ocp-apim-subscription-key": key.trim() }, signal: AbortSignal.timeout(15000) });
    const t = await r.text();
    v.status = r.status; v.ok = r.ok && /RequestedDoc/i.test(t); v.hint = r.ok ? "" : t.replace(/\s+/g, " ").slice(0, 160);
  } catch (e) { v.ok = false; v.error = e.message; }
  _c = { at: Date.now(), v };
  return res.json(v);
}
