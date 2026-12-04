import { useEffect, useRef, useState } from "react";
import { Card, Switch, Icon, toast, GRDATE, DOW } from "./ui";

// «Αρχική» του διαχειριστικού: τα συχνά πράγματα σε μία οθόνη, με άμεση αποθήκευση.

const KRATISEIS = "https://kratiseis.psitopoleiopapachristou.gr/";

async function postRes(body) {
  const r = await fetch("/api/admin/reservations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Σφάλμα");
}

export default function Dashboard({ go, onPending }) {
  const [res, setRes] = useState(null);
  const [site, setSite] = useState(null);
  const [stats, setStats] = useState(null);
  const [err, setErr] = useState("");
  const [blk, setBlk] = useState({ date: "", date_to: "", from: "", to: "", note: "" });
  const [ann, setAnn] = useState(null);
  const [busy, setBusy] = useState("");

  async function loadRes() {
    const r = await fetch("/api/admin/reservations");
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    setRes(j);
    onPending && onPending(j.pending.length);
  }
  useEffect(() => {
    loadRes().catch((e) => setErr(e.message));
    fetch("/api/admin/site").then((r) => r.json()).then((j) => { setSite(j); setAnn({ on: !!j.announcementOn, el: j.announcement || "", en: j.announcementEn || "", link: j.announcementLink || "" }); }).catch(() => {});
    fetch("/api/admin/stats?days=7").then((r) => r.json()).then(setStats).catch(() => {});
    const t = setInterval(() => loadRes().catch(() => {}), 60000); // ανανέωση αιτημάτων κάθε λεπτό
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function patchOnline(patch, msg) {
    const online = { ...res.settings.online, ...patch };
    setRes({ ...res, settings: { ...res.settings, online } });
    try { await postRes({ action: "save", settings: { online } }); toast(msg || "✓ Αποθηκεύτηκε"); }
    catch (e) { toast("Απέτυχε: " + e.message, "bad"); loadRes().catch(() => {}); }
  }

  const siteRef = useRef(null);
  siteRef.current = site;
  const [annState, setAnnState] = useState(""); // "", "pending", "saving", "saved", "error"

  async function saveAnn(next, quiet) {
    const a = next || ann;
    setBusy("ann"); setAnnState("saving");
    try {
      const body = { ...siteRef.current, announcementOn: a.on, announcement: a.el, announcementEn: a.en, announcementLink: a.link };
      const r = await fetch("/api/admin/site", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Σφάλμα");
      setSite(body); setAnnState("saved");
      if (!quiet) toast("✓ Η ανακοίνωση ενημερώθηκε");
    } catch (e) { setAnnState("error"); toast("Απέτυχε: " + e.message, "bad"); }
    setBusy("");
  }

  // Αυτόματη αποθήκευση της ανακοίνωσης 1″ μετά την τελευταία πληκτρολόγηση
  const annKey = ann ? `${ann.el}\u0001${ann.en}\u0001${ann.link}` : "";
  const savedKey = site ? `${site.announcement || ""}\u0001${site.announcementEn || ""}\u0001${site.announcementLink || ""}` : "";
  useEffect(() => {
    if (!ann || !site || annKey === savedKey) return;
    setAnnState("pending");
    const t = setTimeout(() => saveAnn(ann, true), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [annKey]);

  if (err && !res) return <p style={{ color: "var(--a-bad)" }}>Δεν φορτώθηκαν τα στοιχεία: {err}</p>;
  if (!res) return <p style={{ opacity: 0.6 }}>Φόρτωση…</p>;

  const on = res.settings.online;
  const today = res.today;
  const blocks = (on.blocked || []).map((b, i) => ({ ...b, i })).filter((b) => (b.date_to || b.date) >= today).sort((a, b) => a.date.localeCompare(b.date));
  const annDirty = site && ann && (ann.on !== !!site.announcementOn || ann.el !== (site.announcement || "") || ann.en !== (site.announcementEn || "") || ann.link !== (site.announcementLink || ""));

  return (
    <div className="adm-stack">
      <div className="adm-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>
        <Card><div className="adm-kpi"><b>{res.todayCount ?? "–"}</b><span>κρατήσεις σήμερα · {res.todayCovers ?? 0} άτομα</span></div></Card>
        <Card><div className="adm-kpi"><b style={{ color: res.pending.length ? "var(--a-warn)" : undefined }}>{res.pending.length}</b><span>online αιτήματα σε αναμονή</span></div></Card>
        <Card><div className="adm-kpi"><b>{stats ? stats.totals.today.visits : "–"}</b><span>επισκέψεις στο site σήμερα</span></div></Card>
        <Card><div className="adm-kpi"><b>{stats ? stats.totals.week.visits : "–"}</b><span>επισκέψεις 7 ημερών</span></div></Card>
      </div>

      <div className="adm-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))" }}>
        <Card title="Online κρατήσεις" sub="Η φόρμα «Online κράτηση» στην ιστοσελίδα. Αλλάζει αμέσως."
          right={<span className={"adm-pill " + (on.enabled ? "ok" : "bad")}>{on.enabled ? "Ανοιχτές" : "Κλειστές"}</span>}>
          <div className="adm-stack" style={{ gap: 12 }}>
            <Switch checked={on.enabled} onChange={(v) => patchOnline({ enabled: v }, v ? "✓ Οι online κρατήσεις άνοιξαν" : "Οι online κρατήσεις έκλεισαν")} label="Δέχομαι online κρατήσεις" />
            <Switch checked={on.mode === "auto"} onChange={(v) => patchOnline({ mode: v ? "auto" : "request" }, v ? "✓ Αυτόματη επιβεβαίωση" : "✓ Θέλουν έγκριση από το προσωπικό")} label="Αυτόματη επιβεβαίωση (χωρίς έγκριση)" />
            <div style={{ fontSize: 12.5, color: "var(--a-mute)" }}>
              Έως {on.max_party} άτομα · τουλάχιστον {on.min_notice_min}′ πριν · έως {on.max_days_ahead} μέρες μπροστά ·{" "}
              <button className="adm-btn ghost sm" onClick={() => go("res")}>Ρυθμίσεις <Icon name="chev" size={14} /></button>
            </div>
          </div>
          {res.pending.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 12, color: "var(--a-warn)", fontWeight: 700, marginBottom: 4 }}>Περιμένουν έγκριση</div>
              {res.pending.slice(0, 6).map((r) => (
                <div key={r.id} className="adm-li">
                  <span><b>{DOW(r.res_date)} {GRDATE(r.res_date)} {String(r.res_time).slice(0, 5)}</b> · {r.name} · {r.party_size} άτ.</span>
                  <a className="adm-btn sm" href={KRATISEIS + "?res=" + r.id} target="_blank" rel="noreferrer">Άνοιγμα</a>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Κλείσιμο online κρατήσεων" sub="Μία μέρα ή διάστημα· με ώρες κλείνουν μόνο αυτές οι ώρες κάθε μέρα. Αποθηκεύεται αμέσως.">
          {blocks.length === 0 && <p style={{ fontSize: 13, color: "var(--a-mute)", margin: "0 0 8px" }}>Δεν υπάρχει κανένα κλείσιμο.</p>}
          {blocks.map((b) => (
            <div key={b.i} className="adm-li">
              <span>
                <b>{DOW(b.date)} {GRDATE(b.date)}{b.date_to && b.date_to > b.date ? ` – ${DOW(b.date_to)} ${GRDATE(b.date_to)}` : ""}</b>
                {" · "}{b.from || b.to ? `${b.from || "αρχή"}–${b.to || "τέλος"}` : "όλη τη μέρα"}{b.note ? " · " + b.note : ""}
              </span>
              <button className="adm-btn danger icon" title="Αφαίρεση" onClick={() => patchOnline({ blocked: on.blocked.filter((_, j) => j !== b.i) }, "Το κλείσιμο αφαιρέθηκε")}><Icon name="trash" size={16} /></button>
            </div>
          ))}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 8, marginTop: 10 }}>
            <label className="adm-lbl">Από<input type="date" className="adm-in" min={today} value={blk.date} onChange={(e) => setBlk({ ...blk, date: e.target.value, date_to: blk.date_to && blk.date_to < e.target.value ? e.target.value : blk.date_to })} /></label>
            <label className="adm-lbl">Έως (κενό = μία μέρα)<input type="date" className="adm-in" min={blk.date || today} value={blk.date_to} onChange={(e) => setBlk({ ...blk, date_to: e.target.value })} /></label>
            <label className="adm-lbl">Ώρα από (κενό = όλη μέρα)<input type="time" className="adm-in" value={blk.from} onChange={(e) => setBlk({ ...blk, from: e.target.value })} /></label>
            <label className="adm-lbl">Ώρα έως<input type="time" className="adm-in" value={blk.to} onChange={(e) => setBlk({ ...blk, to: e.target.value })} /></label>
            <input className="adm-in" style={{ gridColumn: "1 / -1" }} placeholder="Σημείωση (προαιρετικό, π.χ. γιορτές)" value={blk.note} onChange={(e) => setBlk({ ...blk, note: e.target.value })} />
          </div>
          <button className="adm-btn" style={{ marginTop: 10, width: "100%" }} disabled={!blk.date}
            onClick={() => { patchOnline({ blocked: [...(on.blocked || []), blk] }, "✓ Το κλείσιμο αποθηκεύτηκε"); setBlk({ date: "", date_to: "", from: "", to: "", note: "" }); }}>
            <Icon name="plus" size={16} /> Κλείσε online κρατήσεις
          </button>
        </Card>

        <Card title="Ανακοίνωση στο site" sub="Η λωρίδα στην κορυφή όλων των σελίδων."
          right={ann && <span className={"adm-pill " + (site?.announcementOn ? "ok" : "")}>{site?.announcementOn ? "Φαίνεται" : "Κρυφή"}</span>}>
          {!ann ? <p style={{ opacity: 0.6 }}>Φόρτωση…</p> : (
            <div className="adm-stack" style={{ gap: 10 }}>
              <Switch checked={ann.on} onChange={(v) => { const n = { ...ann, on: v }; setAnn(n); saveAnn(n); }} label="Να εμφανίζεται" />
              <textarea className="adm-in" rows={2} placeholder="Κείμενο (ΕΛ)" value={ann.el} onChange={(e) => setAnn({ ...ann, el: e.target.value })} />
              <textarea className="adm-in" rows={2} placeholder="Text (EN)" value={ann.en} onChange={(e) => setAnn({ ...ann, en: e.target.value })} />
              <input className="adm-in" placeholder="Σύνδεσμος (π.χ. /kratisi)" value={ann.link} onChange={(e) => setAnn({ ...ann, link: e.target.value })} />
              <span style={{ fontSize: 12.5, color: annState === "error" ? "var(--a-bad)" : annState === "saved" || !annDirty ? "var(--a-ok)" : "var(--a-mute)" }}>
                {annState === "pending" ? "● Αλλαγές… αποθηκεύονται αυτόματα" : annState === "saving" ? "Αποθήκευση…" : annState === "error" ? "✕ Δεν αποθηκεύτηκε — ξαναδοκίμασε" : "✓ Αποθηκεύεται αυτόματα"}
              </span>
            </div>
          )}
        </Card>

        <Card title="Γρήγορα">
          <div className="adm-stack" style={{ gap: 8 }}>
            <button className="adm-btn ghost" style={{ justifyContent: "flex-start" }} onClick={() => go("menu")}><Icon name="menu" /> Τιμές & διαθεσιμότητα προϊόντων</button>
            <a className="adm-btn ghost" style={{ justifyContent: "flex-start" }} href={KRATISEIS} target="_blank" rel="noreferrer"><Icon name="res" /> Εφαρμογή Κρατήσεων <Icon name="ext" size={14} style={{ marginLeft: "auto" }} /></a>
            <a className="adm-btn ghost" style={{ justifyContent: "flex-start" }} href="/menu" target="_blank" rel="noreferrer"><Icon name="menu" /> Κατάλογος (QR) <Icon name="ext" size={14} style={{ marginLeft: "auto" }} /></a>
            <a className="adm-btn ghost" style={{ justifyContent: "flex-start" }} href="/" target="_blank" rel="noreferrer"><Icon name="site" /> Ιστοσελίδα <Icon name="ext" size={14} style={{ marginLeft: "auto" }} /></a>
            <button className="adm-btn ghost" style={{ justifyContent: "flex-start" }} onClick={() => go("apps")}><Icon name="apps" /> Όλες οι εφαρμογές</button>
          </div>
        </Card>
      </div>
    </div>
  );
}
