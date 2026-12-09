import { useEffect, useState } from "react";
import Head from "next/head";
import OrdersBoard, { beep, unlockAudio, audioLocked } from "../components/admin/OrdersBoard";
import OrderAvailability from "../components/admin/OrderAvailability";
import OrdersHistory from "../components/admin/OrdersHistory";
import { Toasts, Icon } from "../components/admin/ui";

// Εφαρμογή «Online παραγγελίες» (online.psitopoleiopapachristou.gr):
// μόνο οθόνη παραγγελιών + διαθεσιμότητα, με δικό της login — χωρίς πρόσβαση στο υπόλοιπο διαχειριστικό.
export default function OnlineApp() {
  const [authed, setAuthed] = useState(null);
  const [tab, setTab] = useState("board");
  const [newOrders, setNewOrders] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const [locked, setLocked] = useState(false);
  const [u, setU] = useState(""); const [pw, setPw] = useState(""); const [err, setErr] = useState("");

  useEffect(() => { fetch("/api/admin/orders").then((r) => setAuthed(r.ok)).catch(() => setAuthed(false)); }, []);
  // ήχος ενεργός από προεπιλογή σε αυτή την εφαρμογή
  useEffect(() => {
    const read = () => { try { const v = localStorage.getItem("adm_sound"); if (v === null) localStorage.setItem("adm_sound", "1"); setSoundOn(localStorage.getItem("adm_sound") !== "0"); } catch {} };
    read(); window.addEventListener("adm-sound", read);
    return () => window.removeEventListener("adm-sound", read);
  }, []);
  useEffect(() => {
    const f = () => { unlockAudio(); setTimeout(() => setLocked(audioLocked()), 300); };
    window.addEventListener("pointerdown", f); window.addEventListener("keydown", f);
    return () => { window.removeEventListener("pointerdown", f); window.removeEventListener("keydown", f); };
  }, []);
  // συνεχές κουδούνισμα (κάθε ~3″) μέχρι να γίνει αποδοχή ή απόρριψη όλων των νέων
  useEffect(() => {
    if (soundOn) setLocked(audioLocked());
    if (!soundOn || newOrders < 1) return;
    beep();
    const t = setInterval(beep, 3000);
    return () => clearInterval(t);
  }, [soundOn, newOrders]);
  useEffect(() => { document.title = (newOrders ? `(${newOrders}) ` : "") + "Online παραγγελίες — Παπαχρήστου"; }, [newOrders]);

  async function login(e) {
    e.preventDefault(); setErr("");
    const r = await fetch("/api/online/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: u.trim() || undefined, password: pw }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(j.error || "Σφάλμα");
    unlockAudio(); setPw(""); setAuthed(true);
  }
  async function logout() { await fetch("/api/online/login", { method: "DELETE" }); setAuthed(false); }

  if (authed === null) return <div className="adm" style={{ minHeight: "100vh" }} />;
  if (!authed) return (
    <div className="adm" style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <Head><title>Online παραγγελίες — Παπαχρήστου</title></Head>
      <form onSubmit={login} className="adm-card" style={{ width: "100%", maxWidth: 380, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ textAlign: "center" }}><img src="/katalogos/logo-dark.svg" alt="" style={{ height: 64 }} /><h2 style={{ margin: "8px 0 0", fontSize: 20 }}>Online παραγγελίες</h2></div>
        <input className="adm-in" placeholder="Όνομα χρήστη (όπως στις Κρατήσεις)" value={u} onChange={(e) => setU(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" autoFocus />
        <input type="password" className="adm-in" placeholder="Κωδικός" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
        {err && <p style={{ color: "var(--a-bad)", margin: 0, fontSize: 13.5 }}>{err}</p>}
        <button className="adm-btn" type="submit">Σύνδεση</button>
      </form>
    </div>
  );
  return (
    <div className="adm onl">
      <Head><title>Online παραγγελίες — Παπαχρήστου</title></Head>
      <Toasts />
      <header className="onl-bar">
        <img src="/katalogos/logo-dark.svg" alt="" />
        <nav>
          <button className={tab === "board" ? "on" : ""} onClick={() => setTab("board")}><Icon name="cart" size={16} /> Παραγγελίες{newOrders ? <i>{newOrders}</i> : null}</button>
          <button className={tab === "history" ? "on" : ""} onClick={() => setTab("history")}><Icon name="clock" size={16} /> Ιστορικό</button>
          <button className={tab === "avail" ? "on" : ""} onClick={() => setTab("avail")}><Icon name="menu" size={16} /> Διαθεσιμότητα</button>
        </nav>
        <button className="onl-out" onClick={logout} title="Αποσύνδεση"><Icon name="out" size={16} /></button>
      </header>
      {soundOn && locked && <div className="onl-lock" onClick={() => { unlockAudio(); setTimeout(() => setLocked(audioLocked()), 300); }}>🔔 Πάτα εδώ για να ενεργοποιηθεί ο ήχος των νέων παραγγελιών</div>}
      <main className="onl-main">
        <div style={{ display: tab === "board" ? "block" : "none" }}><OrdersBoard onNew={setNewOrders} /></div>
        {tab === "history" && <OrdersHistory />}
        {tab === "avail" && <OrderAvailability endpoint="/api/online/menu" />}
      </main>
    </div>
  );
}
