import { useEffect, useState } from "react";
import { Switch, Icon, toast } from "./ui";

// Γρήγορη διαθεσιμότητα για τις online παραγγελίες (π.χ. «τελείωσε το πρόβειο»).
// «Online» = μπορεί να παραγγελθεί από το site · «Κατάλογος» = φαίνεται διαθέσιμο και στον κατάλογο τραπεζιού.
export default function OrderAvailability({ endpoint }) {
  const lim = !!endpoint; // εφαρμογή «Online παραγγελίες»: στέλνει μόνο αλλαγές διαθεσιμότητας
  const url = endpoint || "/api/admin/menu";
  const [data, setData] = useState(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { fetch(url).then((r) => r.json()).then(setData).catch(() => toast("Δεν φορτώθηκαν τα προϊόντα", "bad")); }, []);
  if (!data) return <p style={{ opacity: 0.6 }}>Φόρτωση προϊόντων…</p>;

  async function save(next, msg, ops) {
    setData(next); setBusy(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(lim ? { ops } : next) });
      if (!r.ok) throw new Error();
      if (msg) toast(msg);
    } catch { toast("Απέτυχε η αποθήκευση", "bad"); }
    setBusy(false);
  }
  const edit = (id, patch, msg) => save({ ...data, products: data.products.map((p) => (p.id === id ? { ...p, ...patch } : p)) }, msg, [{ id, patch }]);
  const norm = (x) => (x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const term = norm(q.trim());
  const offCount = data.products.filter((p) => !p.available || p.orderOff).length;

  return (
    <div className="adm-stack">
      <div className="adm-card adm-row" style={{ gap: 12 }}>
        <div style={{ position: "relative", flex: "1 1 220px" }}>
          <Icon name="search" size={16} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", opacity: 0.55 }} />
          <input className="adm-in" style={{ width: "100%", paddingLeft: 34 }} placeholder="Αναζήτηση προϊόντος…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <span className={"adm-pill " + (offCount ? "bad" : "ok")}>{offCount ? `${offCount} μη διαθέσιμα` : "Όλα διαθέσιμα"}</span>
        {offCount > 0 && (
          <button className="adm-btn ghost sm" disabled={busy} onClick={() => { if (window.confirm("Να γίνουν ΟΛΑ τα προϊόντα διαθέσιμα (online και κατάλογος);")) save({ ...data, products: data.products.map((p) => ({ ...p, available: true, orderOff: false })) }, "✓ Όλα διαθέσιμα", [{ id: "*", patch: { available: true, orderOff: false } }]); }}>Όλα διαθέσιμα</button>
        )}
      </div>
      <p style={{ fontSize: 12.5, color: "var(--a-mute)", margin: "-6px 0 0" }}>
        <b>Online</b>: μπορεί να το παραγγείλει ο πελάτης από το site. <b>Παντού</b>: διαθέσιμο και στον κατάλογο τραπεζιού (αν το κλείσεις, κλείνει και το online). Η επιλογή <b>Μόνο τραπέζι / Μόνο πακέτο</b> κρύβει το προϊόν από το online & το take away ή από τον κατάλογο τραπεζιού αντίστοιχα (και στο POS). Αποθηκεύεται αμέσως.
      </p>
      {data.categories.map((cat) => {
        const list = data.products.filter((p) => p.categoryId === cat.id && (!term || norm(p.name).includes(term)));
        if (!list.length) return null;
        return (
          <section key={cat.id} className="adm-card">
            <h3 style={{ margin: "0 0 6px", fontSize: 16, color: "var(--a-title)" }}>{cat.name}</h3>
            {list.map((p) => (
              <div key={p.id} className="adm-li" style={{ opacity: p.available && !p.orderOff ? 1 : 0.75, flexWrap: "wrap" }}>
                <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  {p.image ? <img src={p.image} alt="" style={{ width: 34, height: 34, borderRadius: 8, objectFit: "cover", flex: "none" }} /> : <span style={{ width: 34, flex: "none" }} />}
                  <span style={{ textDecoration: p.available && !p.orderOff ? "none" : "line-through" }}>{p.name}</span>
                </span>
                <span style={{ display: "flex", gap: 16, flex: "none", alignItems: "center" }}>
                  <select className="adm-in adm-only" title="Πού διατίθεται" value={p.only || ""} onChange={(e) => { const v = e.target.value; edit(p.id, { only: v || "" }, v === "table" ? `«${p.name}»: μόνο τραπέζι` : v === "pack" ? `«${p.name}»: μόνο πακέτο / online` : `«${p.name}»: παντού`); }}
                              style={{ width: "auto", padding: "4px 6px", fontSize: 12.5, background: p.only === "table" ? "#e8f0ff" : p.only === "pack" ? "#fff1e0" : undefined, color: p.only ? "#222" : undefined }}>
                              <option value="">Παντού</option><option value="table">🍽 Μόνο τραπέζι</option><option value="pack">🛍 Μόνο πακέτο</option>
                            </select>
                  <Switch checked={p.available && !p.orderOff && p.only !== "table"} disabled={p.only === "table" || !p.available || busy} onChange={(v) => edit(p.id, { orderOff: !v }, v ? `✓ «${p.name}» διαθέσιμο online` : `«${p.name}» εκτός online`)} label="Online" />
                  <Switch checked={p.available} disabled={busy} onChange={(v) => edit(p.id, { available: v, ...(v ? { orderOff: false } : {}) }, v ? `✓ «${p.name}» διαθέσιμο παντού` : `«${p.name}» μη διαθέσιμο παντού`)} label="Παντού" />
                </span>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
