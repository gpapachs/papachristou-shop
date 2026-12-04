import Head from "next/head";
import { useEffect } from "react";
import { isAuthed } from "../../lib/auth";
import { getOrder, getOrderSettings } from "../../lib/orders";
import { getMenu } from "../../lib/store";
import { SHOP } from "../../lib/site";

// Δελτίο παραγγελίας για θερμικό εκτυπωτή 80 mm (ΔΕΝ είναι νόμιμη απόδειξη)
export async function getServerSideProps({ req, query }) {
  if (!isAuthed(req)) return { redirect: { destination: "/admin", permanent: false } };
  const o = await getOrder({ id: String(query.id || "") });
  if (!o) return { notFound: true };
  // Ανάλυση ΦΠΑ για το τμήμα της απόδειξης (ίδιοι συντελεστές με αυτούς που στάλθηκαν στον πάροχο)
  let vat = [];
  if (o.receipt && o.receipt.mark) {
    const [cfg, menu] = await Promise.all([getOrderSettings(), getMenu()]);
    const cat = {}; (menu.products || []).forEach((p) => (cat[p.id] = p.categoryId));
    const rateOf = (id) => { const v = cfg.vat_by_category && cfg.vat_by_category[cat[id]]; return Number(v != null && v !== "" ? v : cfg.vat_default ?? 13); };
    const by = {};
    const add = (rate, gross) => { const net = Math.round(gross / (1 + rate / 100)); const b = by[rate] || (by[rate] = { rate, net: 0, vat: 0, gross: 0 }); b.net += net; b.vat += gross - net; b.gross += gross; };
    (o.items || []).forEach((it) => add(rateOf(it.id), it.total_cents || 0));
    if (o.delivery_fee_cents > 0) add(Number(cfg.vat_fee ?? 24), o.delivery_fee_cents);
    vat = Object.values(by).sort((a, b) => a.rate - b.rate);
    o.__afm = cfg.afm || "";
  }
  return { props: { o, vat, auto: query.auto === "1", copy: query.copy || "" } };
}

const eur = (c) => (c / 100).toFixed(2).replace(".", ",") + " €";

export default function Print({ o, vat, auto, copy }) {
  useEffect(() => {
    if (auto) setTimeout(() => window.print(), 200);
  }, [auto]);
  const d = new Date(o.created_at);
  const when = d.toLocaleString("el-GR", { timeZone: "Europe/Athens", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="tk">
      <Head><title>{`#${o.code}`}</title></Head>
      <style>{`
        @page { size: 80mm auto; margin: 0; }
        html, body { background: #fff !important; color: #000 !important; margin: 0; }
        .tk { width: 72mm; margin: 0 auto; padding: 3mm 0 8mm; font: 13px/1.35 Arial, Helvetica, sans-serif; color: #000; }
        .tk h1 { font-size: 30px; margin: 2px 0; text-align: center; letter-spacing: 1px; }
        .tk .c { text-align: center; }
        .tk .big { font-size: 18px; font-weight: 800; }
        .tk .box { border: 2px solid #000; padding: 4px 6px; margin: 6px 0; text-align: center; font-weight: 800; font-size: 16px; }
        .tk hr { border: none; border-top: 1px dashed #000; margin: 6px 0; }
        .tk table { width: 100%; border-collapse: collapse; }
        .tk td { vertical-align: top; padding: 2px 0; font-size: 14px; }
        .tk td.q { width: 28px; font-weight: 800; font-size: 16px; }
        .tk td.p { text-align: right; white-space: nowrap; padding-left: 8px; }
        .tk .rc { border: 2px solid #000; padding: 6px; margin-top: 4px; }
        .tk .rc table td { font-size: 12px; padding: 1px 0; }
        .tk .rc th { font-size: 11px; text-align: right; font-weight: 700; }
        .tk .rc th:first-child, .tk .rc td:first-child { text-align: left; }
        .tk .rc td { text-align: right; }
        .tk .brk { word-break: break-all; }
        .tk .n { font-size: 12px; font-style: italic; }
        .tk .tot { font-size: 18px; font-weight: 800; display: flex; justify-content: space-between; }
        .tk .sm { font-size: 11px; }
        @media screen { body { background: #ddd !important; } .tk { background: #fff; padding: 6mm 4mm; margin: 10px auto; box-shadow: 0 2px 10px rgba(0,0,0,.2); } }
      `}</style>
      <div className="c sm">{SHOP.name} · {SHOP.phone}</div>
      <div className="c">ONLINE ΠΑΡΑΓΓΕΛΙΑ{copy ? ` · ${copy}` : ""}</div>
      <h1>#{o.code}</h1>
      <div className="c">{when}</div>
      <div className="box">{o.method === "delivery" ? "ΔΙΑΝΟΜΗ" : "ΠΑΡΑΛΑΒΗ"} · {o.payment === "card" ? (o.paid ? "ΠΛΗΡΩΜΕΝΗ ΜΕ ΚΑΡΤΑ" : "ΚΑΡΤΑ — ΑΠΛΗΡΩΤΗ") : "ΜΕΤΡΗΤΑ"}</div>
      {o.wanted_at && <div className="box">ΓΙΑ ΤΙΣ {o.wanted_at}</div>}
      <hr />
      <table><tbody>
        {o.items.map((l, i) => (
          <tr key={i}><td className="q">{l.qty}x</td><td>{l.name}{l.note ? <div className="n">{l.note}</div> : null}</td><td className="p">{eur(l.total_cents)}</td></tr>
        ))}
      </tbody></table>
      <hr />
      {o.delivery_fee_cents > 0 && <div style={{ display: "flex", justifyContent: "space-between" }}><span>Διανομή</span><span>{eur(o.delivery_fee_cents)}</span></div>}
      <div className="tot"><span>ΣΥΝΟΛΟ</span><span>{eur(o.total_cents)}</span></div>
      {o.notes && (<><hr /><div className="big">ΣΧΟΛΙΑ:</div><div style={{ fontSize: 15 }}>{o.notes}</div></>)}
      <hr />
      <div className="big">{o.name}</div>
      <div className="big">☎ {o.phone}</div>
      {o.method === "delivery" && o.address && (
        <div style={{ fontSize: 15, marginTop: 4 }}>
          <b>{o.address.street} {o.address.number}</b>{o.address.area ? `, ${o.address.area}` : ""}
          {o.address.floor ? <div>Όροφος: {o.address.floor}</div> : null}
          {o.address.bell ? <div>Κουδούνι: {o.address.bell}</div> : null}
        </div>
      )}
      <hr />
      {o.receipt && o.receipt.mark ? (
        <div className="rc">
          <div className="c sm"><b>ΠΑΠΑΧΡΗΣΤΟΣ ΓΕΩΡΓΙΟΣ</b> · ΨΗΤΟΠΩΛΕΙΟ<br />{SHOP.address}<br />ΑΦΜ {o.__afm} · Τηλ. {SHOP.phone}</div>
          <hr />
          <div className="c big">ΑΠΟΔΕΙΞΗ ΛΙΑΝΙΚΗΣ ΠΩΛΗΣΗΣ</div>
          <div className="c" style={{ fontWeight: 800, fontSize: 16 }}>{o.receipt.series} {o.receipt.num}</div>
          <div className="c sm">{o.receipt.issued_at && /T/.test(o.receipt.issued_at) ? new Date(o.receipt.issued_at).toLocaleString("el-GR", { timeZone: "Europe/Athens" }) : o.receipt.issued_at} · {o.payment === "card" ? "Κάρτα" : "Μετρητά"}</div>
          {vat.length > 0 && (
            <table style={{ marginTop: 4 }}><thead><tr><th>ΦΠΑ</th><th>Καθαρή</th><th>ΦΠΑ</th><th>Σύνολο</th></tr></thead><tbody>
              {vat.map((v) => <tr key={v.rate}><td>{v.rate}%</td><td>{eur(v.net)}</td><td>{eur(v.vat)}</td><td>{eur(v.gross)}</td></tr>)}
            </tbody></table>
          )}
          <hr />
          <div className="c sm">ΜΑΡΚ <b>{o.receipt.mark}</b></div>
          {o.receipt.uid && <div className="c sm brk">UID {o.receipt.uid}</div>}
          {o.receipt.qr_url && <div className="c"><img alt="QR" width="130" height="130" style={{ marginTop: 4 }} src={"https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=" + encodeURIComponent(o.receipt.qr_url)} /></div>}
          <div className="c sm">{o.receipt.provider === "viva" ? "Πάροχος ηλ. τιμολόγησης: Viva (viva.com)" : "Πάροχος ηλ. τιμολόγησης: Wrapp (wrapp.ai)"}{o.receipt.staging ? " · ΔΟΚΙΜΗ — χωρίς φορολογική ισχύ" : ""}</div>
        </div>
      ) : (
        <div className="c sm">Δελτίο παραγγελίας — δεν αποτελεί νόμιμη απόδειξη</div>
      )}
    </div>
  );
}
