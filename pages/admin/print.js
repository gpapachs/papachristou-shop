import Head from "next/head";
import { Fragment, useEffect } from "react";
import { isOrdersAuthed } from "../../lib/auth";
import { getOrder, getOrderSettings } from "../../lib/orders";
import { getMenu } from "../../lib/store";
import { SHOP } from "../../lib/site";
import { WRAPP_LICENSE } from "../../lib/wrapp";
import { getDemo } from "../../lib/demoReceipts";

// Εκτύπωση για θερμικό 80 mm σε ΔΥΟ χωριστά χαρτιά (ο εκτυπωτής κόβει ανάμεσα):
//   1) Δελτίο παραγγελίας (κουζίνα / διανομέας) — δεν είναι απόδειξη
//   2) Φορολογική απόδειξη (μόνο αν έχει εκδοθεί) — με τα στοιχεία που τυπώνει και το ταμείο
// ?only=order ή ?only=receipt για ένα από τα δύο.
export async function getServerSideProps({ req, query }) {
  if (!isOrdersAuthed(req)) return { redirect: { destination: "/", permanent: false } };
  const demo = query.demo ? await getDemo(String(query.demo)) : null;
  const o = demo ? { ...demo.order, created_at: demo.created_at, receipt: demo.receipt } : await getOrder({ id: String(query.id || "") });
  if (!o) return { notFound: true };
  const cfg = await getOrderSettings();
  const rc = o.receipt && o.receipt.mark ? o.receipt : null;
  let lines = rc && Array.isArray(rc.lines) ? rc.lines : null;
  if (rc && !lines) {
    // παλιότερες αποδείξεις χωρίς αποθηκευμένες γραμμές: ξαναϋπολογίζουμε με τους ίδιους συντελεστές
    const menu = await getMenu();
    const cat = {}; (menu.products || []).forEach((p) => (cat[p.id] = p.categoryId));
    const rateOf = (id) => { const v = cfg.vat_by_category && cfg.vat_by_category[cat[id]]; return Number(v != null && v !== "" ? v : cfg.vat_default ?? 13); };
    const mk = (name, qty, total, vat) => { const net = Math.round(total / (1 + vat / 100)); return { name, qty, unit: Math.round(total / qty), total, vat, net, vat_amt: total - net }; };
    lines = (o.items || []).map((it) => mk(it.name, it.qty || 1, it.total_cents || 0, rateOf(it.id)));
    if (o.delivery_fee_cents > 0) lines.push(mk("Κόστος Διανομής", 1, o.delivery_fee_cents, Number(cfg.vat_fee ?? 24)));
  }
  // Ομαδοποίηση ειδών ανά κατηγορία στο δελτίο παραγγελίας (ρύθμιση print_by_category)
  let groups = null;
  if (cfg.print_by_category) {
    const menu = await getMenu();
    const catOf = {}; (menu.products || []).forEach((p) => (catOf[p.id] = p.categoryId));
    const cats = menu.categories || [];
    const order = (id) => { const i = cats.findIndex((c) => c.id === id); return i < 0 ? 999 : i; };
    const m = new Map();
    (o.items || []).forEach((it, i) => { const c = catOf[it.id] || "_"; if (!m.has(c)) m.set(c, []); m.get(c).push(i); });
    groups = [...m.entries()].sort((a, b) => order(a[0]) - order(b[0])).map(([c, idx]) => ({ name: (cats.find((x) => x.id === c) || { name: "Λοιπά" }).name, idx }));
  }
  const biz = {
    brand: cfg.biz_brand, tagline: cfg.biz_tagline, name: cfg.biz_name, activity: cfg.biz_activity,
    address: cfg.biz_address, doy: cfg.biz_doy, phone: cfg.biz_phone, afm: cfg.afm,
  };
  return { props: { o, lines: lines || [], biz, auto: query.auto === "1", copy: String(query.copy || ""), only: demo ? "receipt" : String(query.only || ""), demo: !!demo, pdf: query.pdf === "1", groups } };
}

// όνομα αρχείου όταν γίνεται «Αποθήκευση ως PDF» (ο browser χρησιμοποιεί τον τίτλο της σελίδας)
const fileTitle = (o, only) => {
  const rc = o.receipt && o.receipt.mark ? o.receipt : null;
  const d = new Date(o.created_at).toLocaleDateString("en-CA", { timeZone: "Europe/Athens" });
  if (only === "receipt" && rc) return `Apodeixi_${rc.series}-${rc.num}_${d}`;
  if (only === "order") return `Paraggelia_${o.code}_${d}`;
  return `Paraggelia_${o.code}${rc ? `_Apodeixi_${rc.series}-${rc.num}` : ""}_${d}`;
};
const eur = (c) => (c / 100).toFixed(2).replace(".", ",") + " €";
const num = (c) => (c / 100).toFixed(2);
// κεφαλαία χωρίς τόνους (όπως στο δελτίο του ταμείου)
const up = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const pad = (n) => String(n).padStart(2, "0");

export default function Print({ o, lines, biz, auto, copy, only, demo, pdf, groups }) {
  useEffect(() => {
    if (auto) setTimeout(() => window.print(), 250);
  }, [auto]);
  const rc = o.receipt && o.receipt.mark ? o.receipt : null;
  const showOrder = only !== "receipt";
  const showReceipt = rc && only !== "order";
  const when = new Date(o.created_at).toLocaleString("el-GR", { timeZone: "Europe/Athens", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <div>
      <Head><title>{pdf ? fileTitle(o, only) : `#${o.code}`}</title></Head>
      {pdf && <div className="pdfhint">Για PDF: στον προορισμό εκτύπωσης διάλεξε «Αποθήκευση ως PDF».</div>}
      <style>{`
        @page { size: 80mm auto; margin: 0; }
        html, body { background: #fff !important; color: #000 !important; margin: 0; }
        .tk { width: 72mm; margin: 0 auto; padding: 3mm 0 10mm; font: 13px/1.35 Arial, Helvetica, sans-serif; color: #000; }
        .tk + .tk { break-before: page; page-break-before: always; }
        .tk .c { text-align: center; }
        .tk .reprint { border: 2px solid #000; text-align: center; font: 800 15px/1.3 Arial, Helvetica, sans-serif; padding: 4px 2px; margin: 0 0 8px; letter-spacing: .5px; }
        .tk h1 { font-size: 22px; margin: 2px 0; text-align: center; }
        .tk .big { font-size: 17px; font-weight: 800; }
        .tk .blk { background: #000 !important; color: #fff !important; text-align: center; font: 900 18px/1.25 Arial, Helvetica, sans-serif; padding: 6px 4px; margin: 6px 0; letter-spacing: .5px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .tk .blk * { color: #fff !important; }
        .tk .cust div { font: 900 21px/1.25 Arial, Helvetica, sans-serif; overflow-wrap: anywhere; }
        .tk hr { border: none; border-top: 1px dashed #000; margin: 6px 0; }
        .tk table { width: 100%; border-collapse: collapse; }
        .tk td { vertical-align: top; padding: 3px 0; }
        .tk td.q { width: 30px; font-weight: 800; font-size: 15px; }
        .tk td.p { text-align: right; white-space: nowrap; padding-left: 8px; font-weight: 700; }
        .tk .kv { display: grid; grid-template-columns: 82px 1fr; gap: 1px 6px; font-size: 14px; }
        .tk .kv b { font-weight: 800; }
        .tk .n { font-size: 12.5px; font-style: italic; }
        .tk td.grp { font-weight: 800; font-size: 13px; letter-spacing: .5px; border-bottom: 1px solid #000; padding: 6px 0 2px; }
        /* φορολογική απόδειξη: μονοδιάστατη γραμματοσειρά όπως στο ταμείο */
        /* έντονη, καθαρά μαύρη γραμματοσειρά: οι θερμικοί εκτυπωτές «ξεθωριάζουν» τις λεπτές γραμμές */
        .rc { font: 700 12.5px/1.35 Arial, Helvetica, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .rc * { color: #000 !important; }
        .rc hr { border-top: 1.5px dashed #000; }
        .rc .brand { font: 800 21px/1.1 Georgia, "Times New Roman", serif; letter-spacing: 1px; }
        .rc .tag { font-size: 11px; letter-spacing: 1px; }
        .rc .tt { font-size: 15px; font-weight: 700; }
        .rc .row { display: flex; justify-content: space-between; gap: 6px; }
        .rc table.ln td { padding: 2px 0; font-size: 12.5px; line-height: 1.3; vertical-align: top; font-weight: 700; }
        .rc table.ln td.nm { padding-right: 4px; overflow-wrap: anywhere; }
        .rc table.ln tr.sub td { font-size: 0.85em; font-weight: 600; padding: 0 0 4px 10px; text-align: left; }
        .rc table.ln td.q { text-align: right; white-space: nowrap; width: 70px; padding-right: 4px; }
        .rc table.ln td.v { text-align: right; white-space: nowrap; width: 46px; }
        .rc table.ln td.f { text-align: right; white-space: nowrap; width: 32px; }
        .rc table.ln th { font-weight: 700; text-align: left; font-size: 11.5px; padding-bottom: 2px; }
        .rc table.ln th.q, .rc table.ln th.v, .rc table.ln th.f { text-align: right; }
        .rc table.vt td, .rc table.vt th { text-align: right; font-size: 12px; padding: 0; font-weight: 700; }
        .rc table.vt td:first-child, .rc table.vt th:first-child { text-align: left; }
        .rc .tot { font-size: 17px; font-weight: 800; }
        .rc .meta { font-size: 11px; line-height: 1.3; word-break: break-all; font-weight: 700; }
        .rc .logo { display: block; margin: 0 auto 2px; height: 165px; filter: brightness(0); }
        .pdfhint { display: none; }
        @media screen { .pdfhint { display: block; max-width: 72mm; margin: 10px auto 0; font: 12px/1.4 Arial, sans-serif; background: #fff8d6; border: 1px solid #e6cf6b; padding: 6px 8px; border-radius: 6px; } }
        @media screen { body { background: #ddd !important; } .tk { background: #fff; padding: 6mm 4mm; margin: 12px auto; box-shadow: 0 2px 10px rgba(0,0,0,.2); } }
      `}</style>

      {showOrder && (
        <div className="tk">
          {copy && <div className="reprint">*** {copy} ***</div>}
          <div className="blk">{o.method === "delivery" ? "ΔΙΑΝΟΜΗ · DELIVERY" : "ΠΑΡΑΛΑΒΗ"}</div>
          <h1>ONLINE #{o.code}</h1>
          <div className="c">Ημ/νία &amp; Ώρα: {when}</div>
          {o.wanted_at && <div className="c big">ΓΙΑ ΤΙΣ {o.wanted_at}</div>}
          <hr />
          <div className="cust">
            <div>{o.name}</div>
            {o.method === "delivery" && o.address && <>
              <div>{o.address.street} {o.address.number}</div>
              {o.address.area && <div>{o.address.area}</div>}
            </>}
            <div>ΤΗΛ {o.phone}</div>
          </div>
          {o.method === "delivery" && o.address && (o.address.floor || o.address.bell || o.address.notes) && (
            <div className="kv" style={{ marginTop: 4 }}>
              {o.address.floor && <><span>ΟΡΟΦΟΣ:</span><b>{o.address.floor}</b></>}
              {o.address.bell && <><span>ΚΟΥΔΟΥΝΙ:</span><b>{o.address.bell}</b></>}
              {o.address.notes && <><span>ΟΔΗΓΙΕΣ:</span><b>{o.address.notes}</b></>}
            </div>
          )}
          <hr />
          <table><tbody>
            {(groups || [{ name: null, idx: o.items.map((_, i) => i) }]).map((g, gi) => (
              <Fragment key={gi}>
                {g.name && <tr><td colSpan={3} className="grp">{up(g.name)}</td></tr>}
                {g.idx.map((i) => { const l = o.items[i]; return (
                  <tr key={i}><td className="q">{l.qty}</td><td style={{ fontWeight: 700 }}>{up(l.name)}{l.note ? <div style={{ fontSize: 14, fontWeight: 800, marginTop: 1 }}>** {up(l.note)}</div> : null}</td><td className="p">{eur(l.total_cents)}</td></tr>
                ); })}
              </Fragment>
            ))}
            {o.delivery_fee_cents > 0 && <tr><td className="q" /><td>Κόστος διανομής</td><td className="p">{eur(o.delivery_fee_cents)}</td></tr>}
          </tbody></table>
          <hr />
          <div className="big">ΣΥΝΟΛΟ: {eur(o.total_cents)}</div>
          {o.notes && (<><hr /><div style={{ fontSize: 15, fontWeight: 800, border: "2px solid #000", padding: "4px 6px" }}>ΣΧΟΛΙΟ: {o.notes}</div></>)}
          <hr />
          <div className="blk">{o.payment === "card" ? (o.paid ? "ΠΛΗΡΩΜΕΝΗ ΜΕ ΚΑΡΤΑ" : "ΚΑΡΤΑ — ΑΠΛΗΡΩΤΗ") : "ΠΛΗΡΩΜΗ: ΜΕΤΡΗΤΑ"}</div>
          <div className="c" style={{ fontSize: 11 }}>{rc ? `Απόδειξη: ${rc.series} ${rc.num}` : "Δελτίο παραγγελίας — δεν αποτελεί απόδειξη"}</div>
        </div>
      )}

      {showReceipt && (() => {
        const iso = rc.issued_at && /T/.test(rc.issued_at) ? new Date(rc.issued_at) : new Date(o.done_at || o.created_at);
        const ath = new Date(iso.toLocaleString("en-US", { timeZone: "Europe/Athens" }));
        const date = `${pad(ath.getDate())}/${pad(ath.getMonth() + 1)}/${ath.getFullYear()}`;
        const time = `${pad(ath.getHours())}:${pad(ath.getMinutes())}`;
        const byVat = {};
        lines.forEach((l) => { const b = byVat[l.vat] || (byVat[l.vat] = { vat: l.vat, net: 0, va: 0, tot: 0 }); b.net += l.net; b.va += l.vat_amt; b.tot += l.total; });
        const vats = Object.values(byVat).sort((a, b) => a.vat - b.vat);
        const T = vats.reduce((s, v) => ({ net: s.net + v.net, va: s.va + v.va, tot: s.tot + v.tot }), { net: 0, va: 0, tot: 0 });
        const provider = rc.provider === "viva" ? "VIVA WALLET - www.viva.com" : "WRAPP - www.wrapp.ai";
        const license = rc.license || (rc.provider === "viva" ? "" : WRAPP_LICENSE);
        return (
          <div className="tk rc">
            {copy && <div className="reprint">*** {copy} ***</div>}
            <div className="c"><img className="logo" src="/katalogos/logo-dark.svg" alt="" /></div>
            {/* το λογότυπο περιέχει ήδη «ΠΑΠΑΧΡΗΣΤΟΥ — ΠΑΡΑΔΟΣΙΑΚΟ ΨΗΤΟΠΩΛΕΙΟ» */}
            <div className="blk">{o.method === "delivery" ? "ΔΙΑΝΟΜΗ · DELIVERY" : "ΠΑΡΑΛΑΒΗ"}</div>
            <div className="c tt" style={{ marginTop: 6 }}>{rc.doc === "1.1" ? "ΤΙΜΟΛΟΓΙΟ ΠΩΛΗΣΗΣ (1.1)" : "ΦΟΡΟΛΟΓΙΚΗ ΑΠΟΔΕΙΞΗ"}</div>
            <div className="c tt">{biz.name}</div>
            <div className="c">{biz.activity}</div>
            <div className="c">{biz.address}</div>
            <div className="c">ΑΦΜ: {biz.afm}</div>
            <div className="c">ΔΟΥ: {biz.doy}</div>
            {rc.doc === "1.1" && rc.buyer && (<>
              <hr />
              <div style={{ fontWeight: 800 }}>ΣΤΟΙΧΕΙΑ ΠΕΛΑΤΗ</div>
              <div>{rc.buyer.name}</div>
              <div>ΑΦΜ: {rc.buyer.vat}{rc.buyer.doy ? " · ΔΟΥ: " + rc.buyer.doy : ""}</div>
              {rc.buyer.activity && <div>{rc.buyer.activity}</div>}
              <div>{[[rc.buyer.street, rc.buyer.number].filter(Boolean).join(" "), rc.buyer.postal_code, rc.buyer.city].filter(Boolean).join(", ")}</div>
            </>)}
            <div className="c">ΤΗΛ: {biz.phone || SHOP.phone}</div>
            <div className="c" style={{ marginTop: 4 }}>ΑΠΟΔΕΙΞΗ ΛΙΑΝΙΚΗΣ ΠΩΛΗΣΗΣ</div>
            <div className="c">Α/Α: {rc.series} {rc.num}</div>
            <div className="row"><span>ΗΜΕΡ.:{date}</span><span>ΩΡΑ.:{time}</span></div>
            <hr />
            <table className="ln">
              <thead><tr><th>ΠΕΡΙΓΡΑΦΗ</th><th className="q">ΠΟΣ.</th><th className="v">ΑΞΙΑ€</th><th className="f">ΦΠΑ</th></tr></thead>
              <tbody>
                {lines.map((l, i) => (
                  <Fragment key={i}>
                    <tr><td className="nm">{l.name}</td><td className="q">{l.qty} x {num(l.unit)}</td><td className="v">{num(l.total)}</td><td className="f">{l.vat}%</td></tr>
                    <tr className="sub"><td colSpan={4}>Καθ. αξία {num(l.net)} · ΦΠΑ {l.vat}% {num(l.vat_amt)}</td></tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
            <hr />
            <div>ΑΝΑΛΥΣΗ ΦΠΑ</div>
            <table className="vt">
              <thead><tr><th>ΦΠΑ%</th><th>ΚΑΘΑΡΗ</th><th>ΦΠΑ</th><th>ΣΥΝΟΛΟ</th></tr></thead>
              <tbody>
                {vats.map((v) => <tr key={v.vat}><td>{v.vat}%</td><td>{num(v.net)}</td><td>{num(v.va)}</td><td>{num(v.tot)}</td></tr>)}
                <tr><td>ΣΥΝ.</td><td>{num(T.net)}</td><td>{num(T.va)}</td><td>{num(T.tot)}</td></tr>
              </tbody>
            </table>
            <hr />
            <div className="row tot"><span>ΣΥΝΟΛΟ:</span><span>{num(T.tot)}€</span></div>
            <div className="row tot"><span>ΣΥΝΟΛΟ:</span><span>{num(T.tot)}€</span></div>
            <div className="blk">ΠΛΗΡΩΜΗ: {o.payment === "card" ? "ΚΑΡΤΑ" : "ΜΕΤΡΗΤΑ"}</div>
            {o.payment === "card" && (rc.pay || o.viva_tx_id) && (() => {
              const p = rc.pay || { tx: o.viva_tx_id };
              const at = p.at ? new Date(new Date(p.at).toLocaleString("en-US", { timeZone: "Europe/Athens" })) : null;
              return (
                <div className="meta" style={{ fontSize: 11.5, marginTop: 2 }}>
                  <div>VIVA WALLET e-POS</div>
                  <div>ΚΩΔ. ΣΥΝΑΛΛΑΓΗΣ: {p.tx}</div>
                  {p.card && <div>ΚΑΡΤΑ: **** {p.card}</div>}
                  {at && <div>ΠΛΗΡΩΜΗ: {pad(at.getDate())}/{pad(at.getMonth() + 1)}/{at.getFullYear()} {pad(at.getHours())}:{pad(at.getMinutes())}</div>}
                </div>
              );
            })()}
            <hr />
            {rc.qr_url && <div className="c"><img alt="QR" width="130" height="130" src={"https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=0&data=" + encodeURIComponent(rc.qr_url)} /></div>}
            <div className="meta" style={{ marginTop: 4 }}>
              <div>ΣΗΜΑΝΣΗ: {rc.mark}</div>
              {rc.uid && <div>UID (Αναγνωριστικό): {rc.uid}</div>}
              <div>ΚΩΔΙΚΟΣ: {rc.auth || "—"}</div>
              <div>ΥΠΑΗΕΣ (Πάροχος): {provider}</div>
              {license && <div>Άδεια καταλληλότητας: {license}</div>}
              {rc.staging && <div style={{ fontWeight: 700 }}>ΔΟΚΙΜΗ — ΧΩΡΙΣ ΦΟΡΟΛΟΓΙΚΗ ΙΣΧΥ</div>}
            </div>
            <hr />
            <div className="c">Thank you - Ευχαριστούμε πολύ!</div>
            {demo && (
              <div className="meta" style={{ marginTop: 10, borderTop: "1px dashed #000", paddingTop: 6 }}>
                <div style={{ fontWeight: 700 }}>ΣΤΟΙΧΕΙΑ myDATA (για τον λογιστή — δεν τυπώνονται στην απόδειξη)</div>
                <div>Τρόπος πληρωμής: {o.payment === "card" ? "POS / e-POS (κάρτα) — κωδ. 3" : "Μετρητά — κωδ. 0"}</div>
                {lines.map((l, i) => <div key={i}>• {l.name}: ΦΠΑ {l.vat}% · καθαρό {num(l.net)} · ΦΠΑ {num(l.vat_amt)} · {l.cls || "—"} / {l.ctype || "—"}</div>)}
                {rc.url && <div style={{ wordBreak: "break-all" }}>Wrapp: {rc.url}</div>}
              </div>
            )}
            <div className="c" style={{ fontSize: 11.5 }}>Online παραγγελία #{o.code}</div>
          </div>
        );
      })()}

      {!showOrder && !showReceipt && <div className="tk c">Η παραγγελία δεν έχει απόδειξη.</div>}
    </div>
  );
}
