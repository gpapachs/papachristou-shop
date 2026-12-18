// Καρτέλα είδους: όλα τα στοιχεία ενός προϊόντος σε ένα παράθυρο (τιμές, διαθεσιμότητα, ΦΠΑ, χαρακτηρισμός myDATA).
import { useEffect } from "react";
import { Switch } from "./ui";
import { VAT_OPTIONS, CLASS_CATS, CLASS_TYPES, vatOf, vatSource, classOf } from "../../lib/fiscal";
import { defaultEnglish } from "../../lib/i18n";

export default function ProductCard({ p, cats, cfg, onEdit, onClose, onPickImage, busyImg, priceIn }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  if (!p) return null;
  const c = cfg || {};
  const vatSel = (key, mode) => {
    const base = vatOf({ ...p, [key]: undefined }, c, mode);
    return (
      <select className="adm-in" value={p[key] ?? ""} onChange={(e) => onEdit({ [key]: e.target.value === "" ? undefined : Number(e.target.value) }, true)}>
        <option value="">από κατηγορία ({base}%)</option>
        {VAT_OPTIONS.map((v) => <option key={v} value={v}>{v}%</option>)}
      </select>
    );
  };
  const clsBase = classOf({ ...p, myCat: undefined, myType: undefined }, c);
  const eff = { t: vatOf(p, c, "table"), k: vatOf(p, c, "pack"), cl: classOf(p, c) };
  const lbl = (o, v) => (o.find((x) => x.v === v) || { t: v }).t;
  return (
    <div className="mn-modal" onClick={onClose}>
      <div className="mn-sheet adm-pcard" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={p.name}>
        <div className="adm-pcard-h">
          <label className="adm-pcard-img" title="Αλλαγή φωτογραφίας">
            {busyImg === p.id ? "…" : p.image ? <img src={p.image} alt="" /> : <span className="mn-noimg" />}
            <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { onPickImage(p.id, e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <div style={{ flex: 1, minWidth: 0 }}>
            <input className="adm-in" style={{ fontWeight: 700, fontSize: 17 }} value={p.name} onChange={(e) => onEdit({ name: e.target.value })} />
            <select className="adm-in" style={{ marginTop: 6 }} value={p.categoryId} onChange={(e) => onEdit({ categoryId: e.target.value }, true)}>
              {cats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>
          <button className="adm-btn ghost icon" onClick={onClose} title="Κλείσιμο" style={{ alignSelf: "flex-start" }}>✕</button>
        </div>

        <div className="pc-cols">
        <section className="pc-sec pc-price">
        <h4>💶 Τιμές & διαθεσιμότητα</h4>
        <div className="adm-pcard-g">
          <label className="adm-lbl">🍽 Τιμή τραπεζιού €<div className="adm-price">{priceIn(p.priceTableCents || 0, (v) => onEdit({ priceTableCents: v }, true))}</div></label>
          <label className="adm-lbl">🛍 Τιμή πακέτου €<div className="adm-price del">{priceIn(p.priceDeliveryCents || 0, (v) => onEdit({ priceDeliveryCents: v }, true))}</div></label>
          <label className="adm-lbl">🛵 Τιμή delivery € <small style={{ opacity: .65 }}>(0 = ίδια με πακέτο)</small><div className="adm-price del">{priceIn(p.priceHomeCents || 0, (v) => onEdit({ priceHomeCents: v || undefined }, true))}</div></label>
          <label className="adm-lbl">Πού διατίθεται
            <select className="adm-in" value={p.only || ""} onChange={(e) => onEdit({ only: e.target.value || undefined }, true)}>
              <option value="">Παντού</option><option value="table">🍽 Μόνο τραπέζι</option><option value="pack">🛍 Μόνο πακέτο</option>
            </select>
          </label>
        </div>
        <div className="adm-row" style={{ gap: 18, flexWrap: "wrap", marginTop: 6 }}>
          <Switch checked={p.available !== false} onChange={(v) => onEdit({ available: v, ...(v ? {} : {}) }, true)} label="Διαθέσιμο" />
          <Switch checked={p.available !== false && !p.orderOff && p.only !== "table" && !p.posOnly} disabled={p.only === "table" || p.available === false || !!p.posOnly} onChange={(v) => onEdit({ orderOff: !v }, true)} label="Online παραγγελίες" />
          <Switch checked={!!p.posOnly} onChange={(v) => onEdit({ posOnly: v || undefined }, true)} label="Μόνο στο ταμείο (κρυφό στο site)" />
          <label className="adm-row" style={{ gap: 8, alignItems: "center", fontSize: 13.5 }}>Χρώμα στο ταμείο
            <input type="color" value={p.color || "#ffffff"} onChange={(e) => onEdit({ color: e.target.value }, true)} style={{ width: 40, height: 28, border: 0, background: "none", padding: 0 }} />
            {p.color && <button type="button" className="adm-btn ghost sm" onClick={() => onEdit({ color: undefined }, true)}>Χωρίς</button>}
          </label>
        </div>

        </section>
        <section className="pc-sec pc-vat">
        <h4>🧮 ΦΠΑ</h4>
        <div className="adm-pcard-g">
          <label className="adm-lbl">🍽 Επιτόπια (τραπέζι){vatSel("vatTable", "table")}</label>
          <label className="adm-lbl">🛍 Πακέτο / διανομή / online{vatSel("vatPack", "pack")}</label>
        </div>
        <p className="adm-pcard-note">Ισχύει: τραπέζι <b>{eff.t}%</b> ({vatSource(p, c, "table")}) · πακέτο <b>{eff.k}%</b> ({vatSource(p, c, "pack")}).</p>

        </section>
        <section className="pc-sec pc-my">
        <h4>🏛 Χαρακτηρισμός myDATA</h4>
        <div className="adm-pcard-g">
          <label className="adm-lbl">Κατηγορία
            <select className="adm-in" value={p.myCat || ""} onChange={(e) => onEdit({ myCat: e.target.value || undefined }, true)}>
              <option value="">από κατηγορία ({lbl(CLASS_CATS, clsBase.cat)})</option>
              {CLASS_CATS.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
            </select>
          </label>
          <label className="adm-lbl">Τύπος
            <select className="adm-in" value={p.myType || ""} onChange={(e) => onEdit({ myType: e.target.value || undefined }, true)}>
              <option value="">από κατηγορία ({clsBase.type})</option>
              {CLASS_TYPES.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
            </select>
          </label>
        </div>
        <p className="adm-pcard-note">Στέλνεται: <b>{eff.cl.cat} / {eff.cl.type}</b></p>

        </section>
        <section className="pc-sec pc-desc">
        <h4>📝 Περιγραφή</h4>
        <div className="adm-stack" style={{ gap: 6 }}>
          <textarea className="adm-in" rows={4} value={p.note || ""} onChange={(e) => onEdit({ note: e.target.value })} placeholder="Περιγραφή (ΕΛ)" />
          <input className="adm-in" value={p.nameEn || ""} onChange={(e) => onEdit({ nameEn: e.target.value })} placeholder={"EN όνομα: " + (defaultEnglish("product", p.name) || "English name")} />
          <textarea className="adm-in" rows={3} value={p.noteEn || ""} onChange={(e) => onEdit({ noteEn: e.target.value })} placeholder={"EN: " + (defaultEnglish("note", p.note) || "Description")} />
        </div>
        </section>
        </div>
        <div style={{ textAlign: "right", marginTop: 14 }}><button className="adm-btn" onClick={onClose}>Τέλος</button></div>
      </div>
    </div>
  );
}
