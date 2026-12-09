import { useEffect, useState } from "react";
import { siteProps } from "../lib/siteProps";
import { formatPrice } from "../lib/format";
import SiteShell from "../components/SiteShell";
import { PageHead } from "../components/SiteSections";

export const getServerSideProps = siteProps;

const L = {
  el: {
    title: "Ο λογαριασμός μου", login: "Σύνδεση", register: "Νέος λογαριασμός", email: "Email", password: "Κωδικός", name: "Ονοματεπώνυμο", phone: "Κινητό",
    why: "Με λογαριασμό βλέπεις τις προηγούμενες παραγγελίες σου, ξαναπαραγγέλνεις με ένα κλικ και δεν ξαναγράφεις διεύθυνση.",
    delTitle: "Διαγραφή λογαριασμού", delText: "Διαγράφονται ο λογαριασμός, τα στοιχεία και οι διευθύνσεις σου. Οι παλιές παραγγελίες μένουν ανώνυμες μόνο για λογιστικούς λόγους.", delPw: "Ο κωδικός σου για επιβεβαίωση", delBtn: "Οριστική διαγραφή", delConfirm: "Σίγουρα; Η διαγραφή δεν αναιρείται.", deleted: "Ο λογαριασμός διαγράφηκε.", privacy: "Πώς χρησιμοποιούμε τα στοιχεία σου", hello: "Γεια σου", logout: "Αποσύνδεση", orders: "Οι παραγγελίες μου", none: "Δεν έχεις κάνει ακόμα παραγγελία.", again: "Ξανά αυτά", order: "Παραγγελία online",
    addresses: "Διευθύνσεις", noAddr: "Θα αποθηκευτούν αυτόματα με την επόμενη παραγγελία διανομής.", remove: "Αφαίρεση", wait: "Μια στιγμή…",
    newPw: "Αλλαγή κωδικού", save: "Αποθήκευση", saved: "✓ Αποθηκεύτηκε",
  },
  en: {
    title: "My account", login: "Sign in", register: "Create account", email: "Email", password: "Password", name: "Full name", phone: "Mobile",
    why: "With an account you can see past orders, reorder in one click and skip typing your address.",
    delTitle: "Delete account", delText: "Your account, details and saved addresses are deleted. Past orders are kept anonymously for accounting only.", delPw: "Your password to confirm", delBtn: "Delete permanently", delConfirm: "Are you sure? This cannot be undone.", deleted: "Your account was deleted.", privacy: "How we use your data", hello: "Hi", logout: "Sign out", orders: "My orders", none: "No orders yet.", again: "Order again", order: "Order online",
    addresses: "Addresses", noAddr: "They are saved automatically with your next delivery order.", remove: "Remove", wait: "One moment…",
    newPw: "Change password", save: "Save", saved: "✓ Saved",
  },
};
const ST = { new: "Στάλθηκε", accepted: "Ετοιμάζεται", ready: "Έτοιμη", out: "Στον δρόμο", done: "Ολοκληρώθηκε", cancelled: "Ακυρώθηκε" };

export default function Account({ site, lang }) {
  const t = L[lang] || L.el;
  const [d, setD] = useState(undefined);
  const [mode, setMode] = useState("login");
  useEffect(() => { try { if (new URLSearchParams(location.search).get("mode") === "register") setMode("register"); } catch {} }, []);
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState("");
  const [delPw, setDelPw] = useState("");
  const [delMsg, setDelMsg] = useState("");

  const load = () => fetch("/api/account/me").then((r) => r.json()).then(setD).catch(() => setD({ me: null }));
  useEffect(() => { load(); }, []);

  async function post(action, body) {
    const r = await fetch("/api/account/" + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Σφάλμα");
    return j;
  }
  async function submit(e) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      await post(mode, f);
      const next = new URLSearchParams(location.search).get("next");
      if (next && next.startsWith("/")) { location.href = next; return; }
      await load();
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  }
  function again(o) {
    const cart = {};
    o.items.forEach((l) => { cart[l.id] = (cart[l.id] || 0) + l.qty; });
    try { localStorage.setItem("papachristou_cart_v1", JSON.stringify(cart)); } catch {}
    location.href = "/paraggelia";
  }

  return (
    <SiteShell lang={lang} site={site}>
      <PageHead title={t.title} desc={t.title} path="/logariasmos" />
      <div className="od-wrap" style={{ maxWidth: 720 }}>
        <header className="od-head"><h1>{t.title}</h1></header>
        {d === undefined && <p className="od-muted">…</p>}

        {d && !d.me && (
          <form className="od-cart" onSubmit={submit} style={{ maxWidth: 440 }}>
            <div className="od-seg" style={{ marginBottom: 14 }}>
              <button type="button" className={"od-choice" + (mode === "login" ? " on" : "")} onClick={() => setMode("login")}><b>{t.login}</b></button>
              <button type="button" className={"od-choice" + (mode === "register" ? " on" : "")} onClick={() => setMode("register")}><b>{t.register}</b></button>
            </div>
            <p className="od-muted small">{t.why}</p>
            <div className="od-fields">
              {mode === "register" && <label className="od-l full">{t.name}<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></label>}
              <label className="od-l full">{t.email}<input required type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></label>
              {mode === "register" && <label className="od-l full">{t.phone}<input required type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" placeholder="69…" /></label>}
              <label className="od-l full">{t.password}<input required type="password" minLength={6} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>
            </div>
            {err && <div className="od-err">{err}</div>}
            <button className="od-btn big" disabled={busy}>{busy ? t.wait : mode === "login" ? t.login : t.register}</button>
          </form>
        )}

        {d && d.me && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div className="od-cart" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div><b style={{ fontSize: 18 }}>{t.hello} {d.me.name}</b><div className="od-muted small">{d.me.email} · {d.me.phone}</div></div>
              <div style={{ display: "flex", gap: 8 }}>
                <a className="od-btn" href="/paraggelia">{t.order}</a>
                <button className="od-btn ghost" onClick={async () => { await post("logout"); load(); }}>{t.logout}</button>
              </div>
            </div>

            <div className="od-cart">
              <h3>{t.orders}</h3>
              {d.orders.length === 0 && <p className="od-muted">{t.none}</p>}
              {d.orders.map((o) => (
                <div key={o.id} className="od-cline" style={{ alignItems: "flex-start" }}>
                  <a href={"/paraggelia/katastasi?id=" + o.id} className="od-cname" style={{ textDecoration: "none" }}>
                    <b>#{o.code}</b> · {new Date(o.created_at).toLocaleDateString("el-GR")} · {ST[o.status] || ""}
                    <div className="od-muted small">{o.items.map((l) => `${l.qty}× ${l.name}`).join(", ")}</div>
                  </a>
                  <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                    <b>{formatPrice(o.total_cents, lang)}</b>
                    <button className="od-btn sm" onClick={() => again(o)}>{t.again}</button>
                  </span>
                </div>
              ))}
            </div>

            <div className="od-cart">
              <h3>{t.addresses}</h3>
              {d.me.addresses.length === 0 && <p className="od-muted">{t.noAddr}</p>}
              {d.me.addresses.map((a, i) => (
                <div key={i} className="od-cline">
                  <span className="od-cname">{a.street} {a.number}{a.area ? ", " + a.area : ""}{a.floor ? ` · ${a.floor}` : ""}</span>
                  <button className="od-btn ghost sm" onClick={async () => { await post("update", { addresses: d.me.addresses.filter((_, j) => j !== i) }); load(); }}>{t.remove}</button>
                </div>
              ))}
            </div>

            <form className="od-cart" onSubmit={async (e) => { e.preventDefault(); setMsg(""); try { await post("update", { password: pw }); setPw(""); setMsg(t.saved); } catch (e2) { setMsg(e2.message); } }}>
              <h3>{t.newPw}</h3>
              <div className="od-fields">
                <input type="password" minLength={6} required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" className="od-l grow" style={{ flex: 1 }} />
                <button className="od-btn sm">{t.save}</button>
              </div>
              {msg && <p className="od-muted small">{msg}</p>}
            </form>

            <form className="od-cart" onSubmit={async (e) => { e.preventDefault(); setDelMsg(""); if (!window.confirm(t.delConfirm)) return; try { await post("delete", { password: delPw }); setDelPw(""); setDelMsg(t.deleted); setTimeout(load, 1500); } catch (e2) { setDelMsg(e2.message); } }}>
              <h3>{t.delTitle}</h3>
              <p className="od-muted small">{t.delText} <a href={lang === "en" ? "/aporrito?lang=en" : "/aporrito"}>{t.privacy}</a></p>
              <div className="od-fields">
                <input type="password" required placeholder={t.delPw} value={delPw} onChange={(e) => setDelPw(e.target.value)} autoComplete="current-password" className="od-l grow" style={{ flex: 1 }} />
                <button className="od-btn sm ghost" style={{ color: "#eea296" }}>{t.delBtn}</button>
              </div>
              {delMsg && <p className="od-muted small">{delMsg}</p>}
            </form>
          </div>
        )}
      </div>
    </SiteShell>
  );
}
