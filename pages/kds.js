import Head from "next/head";
import { useEffect, useMemo, useRef, useState } from "react";

// KDS — οθόνη κουζίνας. Δείχνει κάθε αποστολή του POS (τραπέζια, πακέτο, delivery) ως κάρτα,
// με χρόνο αναμονής, είδη ανά κατηγορία/πόστο, «έγινε» ανά τεμάχιο και «ΕΤΟΙΜΟ» για όλη την κάρτα.
// Ακυρώσεις εμφανίζονται ως κόκκινες κάρτες. Ό,τι σημειώνεται εδώ μένει στο KDS — δεν αγγίζει παραγγελίες ή παραστατικά.

const WARN = 10, LATE = 20; // λεπτά
const CH = { table: ["🍽", "Τραπέζι"], take: ["🛍", "Πακέτο"], deliv: ["🛵", "Delivery"] };
const chanOf = (e) => (e.chan === "table" ? "table" : e.customer && e.customer.type === "delivery" ? "deliv" : e.chan === "deliv" ? "deliv" : e.chan ? "take" : "table");
// ώρα που γράφει ο χρήστης στα σχόλια (π.χ. «14:30», «14.30», «στις 2») → λεπτά της ημέρας (μετά τα μεσάνυχτα +24ω)
function noteTime(...txts) {
  const t = txts.filter(Boolean).join(" ");
  let m = t.match(/(?:^|[^\d])([01]?\d|2[0-3])\s*[:.]\s*([0-5]\d)(?!\d|\s*(?:€|ευρ|eur))/i);
  let h, mi;
  if (m) { h = +m[1]; mi = +m[2]; }
  else if ((m = t.match(/(?:στις|τις|για|ώρα|ωρα|at)\s*([01]?\d|2[0-3])(?!\d)/i))) { h = +m[1]; mi = 0; }
  else return null;
  // ωράριο μαγαζιού: 1–10 χωρίς «πμ» σημαίνει απόγευμα/βράδυ (07:30 → 19:30, «στις 2» → 14:00)
  if (h >= 1 && h <= 11 && /μμ|μ\.μ|pm/i.test(t)) h += 12;
  else if (h >= 1 && h <= 10 && !/πμ|π\.μ|am/i.test(t)) h += 12;
  return { min: (h < 6 ? h + 24 : h) * 60 + mi, label: String(h % 24).padStart(2, "0") + ":" + String(mi).padStart(2, "0") };
}
const minsSince = (iso) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
const hhmm = (iso) => new Date(iso).toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Athens" });
let DEV = "";
const devId = () => { if (DEV) return DEV; try { DEV = localStorage.getItem("pos_dev_id") || ""; if (!DEV) { DEV = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("pos_dev_id", DEV); } } catch {} return DEV; };
async function api(action, body, method) {
  const r = await fetch(`/api/pos/${action}`, { method: method || "POST", headers: { "Content-Type": "application/json", "x-pos-dev": devId() }, body: method === "GET" ? undefined : JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) throw Object.assign(new Error(j.error || "Σύνδεση"), { auth: true });
  if (!r.ok) throw new Error(j.error || "Σφάλμα");
  return j;
}
const ls = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

function SoldOut({ onClose, onErr }) {
  const [cat, setCat] = useState(null), [q, setQ] = useState(""), [busy, setBusy] = useState(null);
  const load = () => api("catalog", null, "GET").then(setCat).catch(onErr);
  useEffect(() => { load(); }, []);
  async function set(it, on) { setBusy(it.id); try { await api("soldout", { item_id: it.id, on }); await load(); if (on) setQ(""); } catch (e) { onErr(e); } setBusy(null); }
  const sold = cat ? cat.items.filter((i) => i.soldout) : [];
  const t = q.trim().toLowerCase();
  const found = cat && t.length >= 2 ? cat.items.filter((i) => !i.soldout && i.name.toLowerCase().includes(t)).slice(0, 12) : [];
  return (
    <div className="k-modal-bg" onClick={onClose}>
      <div className="k-modal" onClick={(e) => e.stopPropagation()}>
        <div className="k-mh"><b>🚫 Τελείωσαν</b><button className="k-ic" onClick={onClose}>✕</button></div>
        <div className="k-hint">Κρύβονται από POS και online παραγγελία. Επανέρχονται αυτόματα κάθε πρωί.</div>
        <input className="k-in" placeholder="🔍 Γράψε είδος που τελείωσε…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        {found.map((it) => <div key={it.id} className="k-mrow"><span>{it.name}</span><button className="k-red" disabled={busy === it.id} onClick={() => set(it, true)}>🚫 Τελείωσε</button></div>)}
        <div style={{ marginTop: 10 }}>
          {cat && !sold.length && <div className="k-hint">Όλα διαθέσιμα 👌</div>}
          {sold.map((it) => <div key={it.id} className="k-mrow sold"><b>{it.name}</b><button className="k-green" disabled={busy === it.id} onClick={() => set(it, false)}>✓ Υπάρχει ξανά</button></div>)}
        </div>
      </div>
    </div>
  );
}

function Login({ onIn }) {
  const [u, setU] = useState(""), [p, setP] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function go(e) { e.preventDefault(); setBusy(true); setErr(""); try { await api("login", { username: u, password: p }); onIn(); } catch (x) { setErr(x.message); } setBusy(false); }
  return (
    <form className="k-login" onSubmit={go}>
      <h1>👨‍🍳 Οθόνη κουζίνας</h1>
      <input placeholder="Όνομα χρήστη" value={u} onChange={(e) => setU(e.target.value)} autoCapitalize="none" />
      <input placeholder="Κωδικός" type="password" value={p} onChange={(e) => setP(e.target.value)} />
      {err && <div className="k-err">{err}</div>}
      <button disabled={busy || !u || !p}>{busy ? "…" : "Είσοδος"}</button>
      <small>Χρήστης με δικαίωμα «Οθόνη κουζίνας (KDS)» (ρόλος «Κουζίνα» ή διαχειριστής).</small>
    </form>
  );
}

export default function KDS() {
  const [auth, setAuth] = useState(null); // null = έλεγχος
  const [feed, setFeed] = useState([]);
  const [pend, setPend] = useState([]);
  const [pmode, setPmode] = useState("item"); // item | time
  const [tEdit, setTEdit] = useState(null); // { id, v }
  const [printed, setPrinted] = useState(null);
  const [err, setErr] = useState("");
  const [, tick] = useState(0);
  const [view, setView] = useState("live"); // live | sum | done
  const [chan, setChan] = useState("all");
  const [posts, setPosts] = useState([]); // κενό = όλα τα πόστα
  const [sound, setSound] = useState(true);
  const [big, setBig] = useState(1);
  const seen = useRef(null);
  const audio = useRef(null);
  const [flash, setFlash] = useState({});
  const [so, setSo] = useState(false);

  useEffect(() => { setPosts(ls("kds_posts", [])); setSound(ls("kds_sound", true)); setBig(ls("kds_big", 1)); setChan(ls("kds_chan", "all")); }, []);
  const [off, setOff] = useState(false);
  useEffect(() => { api("me", null, "GET").then((j) => { if (j && j.F && j.F.kds_enabled === false) setOff(true); setAuth(true); }).catch(() => setAuth(false)); }, []);

  async function load() {
    try {
      const j = await api("kds", null, "GET");
      setErr("");
      const list = j.list || [];
      // νέες κάρτες → ήχος + αναλαμπή
      if (seen.current) {
        const fresh = list.filter((e) => !seen.current.has(e.id) && !e.closed);
        if (fresh.length) {
          if (sound) beep(fresh.some((e) => e.kind === "cancel"));
          const f = {}; fresh.forEach((e) => (f[e.id] = 1)); setFlash(f); setTimeout(() => setFlash({}), 6000);
        }
      }
      seen.current = new Set(list.map((e) => e.id));
      setFeed(list);
      setPend(j.pending || []);
    } catch (e) { if (e.auth) setAuth(false); else setErr(e.message); }
  }
  useEffect(() => {
    if (!auth) return;
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, 4000);
    const c = setInterval(() => tick((x) => x + 1), 20000);
    return () => { clearInterval(t); clearInterval(c); };
  }, [auth, sound]);

  function beep(cancel) {
    try {
      if (!audio.current) audio.current = new (window.AudioContext || window.webkitAudioContext)();
      const ctx = audio.current; if (ctx.state === "suspended") ctx.resume();
      const tones = cancel ? [440, 330, 220] : [880, 1175];
      tones.forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; o.type = "sine"; o.connect(g); g.connect(ctx.destination); const t0 = ctx.currentTime + i * 0.18; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.4, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16); o.start(t0); o.stop(t0 + 0.17); });
    } catch {}
  }

  const allPosts = useMemo(() => { const m = new Map(); feed.forEach((e) => (e.lines || []).forEach((l) => l.post && m.set(l.post, l.post_name || "Πόστο " + l.post))); return [...m.entries()]; }, [feed]);
  const linesOf = (e) => (e.lines || []).map((l, i) => ({ ...l, i })).filter((l) => !posts.length || !l.post || posts.includes(l.post));
  const firedAfter = (e) => feed.some((x) => x.fire && x.ticket_id && x.ticket_id === e.ticket_id && x.id > e.id);
  const visible = feed.filter((e) => linesOf(e).length && (chan === "all" || chanOf(e) === chan) && !(e.hold && firedAfter(e)));
  const holds = visible.filter((e) => e.hold && !e.closed);
  const open = visible.filter((e) => !e.closed && !e.hold);
  const closed = visible.filter((e) => e.closed).sort((a, b) => b.closed - a.closed).slice(0, 60);
  const counts = { all: 0, table: 0, take: 0, deliv: 0 };
  feed.filter((e) => !e.closed && linesOf(e).length).forEach((e) => { counts.all++; counts[chanOf(e)]++; });

  // optimistic ενημερώσεις
  function setDone(e, idx, n) { setFeed((f) => f.map((x) => (x.id === e.id ? { ...x, done: { ...x.done, [idx]: n } } : x))); api("kds-done", { id: e.id, idx, n }).catch((x) => setErr(x.message)); }
  function closeEv(e, op) { setFeed((f) => f.map((x) => (x.id === e.id ? { ...x, closed: op === "reopen" ? null : Date.now() } : x))); api("kds-close", { id: e.id, op }).catch((x) => setErr(x.message)); }
  function tapLine(e, l) { const n = Number(e.done[l.i] || 0); setDone(e, l.i, n >= l.qty ? 0 : n + 1); }

  // σύνολα: τι μένει να γίνει ανά είδος
  const sums = useMemo(() => {
    const m = new Map();
    for (const e of open.filter((x) => x.kind === "order")) for (const l of linesOf(e)) {
      const left = l.qty - Math.min(l.qty, Number(e.done[l.i] || 0));
      if (left <= 0) continue;
      const key = l.name + (l.extras && l.extras.length ? " · " + l.extras.join(", ") : "");
      const x = m.get(key) || { name: l.name, extras: l.extras || [], cat: l.cat || "Λοιπά", ord: l.cat_ord ?? 999, qty: 0, tables: [] };
      x.qty += left; x.tables.push(`${e.table}×${left}`); m.set(key, x);
    }
    return [...m.values()].sort((a, b) => a.ord - b.ord || b.qty - a.qty);
  }, [open, posts]);

  // σύνολα από παραγγελίες σε αναμονή (πακέτο) + delivery σε εκκρεμότητα
  const pendAll = pend.filter((c) => chan === "all" || chan === c.chan);
  const pendV = pendAll.filter((c) => !c.ready);
  const pendR = pendAll.filter((c) => c.ready).sort((a, b) => b.ready - a.ready);
  const psums = useMemo(() => {
    const m = new Map();
    for (const c of pendV) for (const l of c.items) {
      const key = l.name + (l.extras && l.extras.length ? " · " + l.extras.join(", ") : "");
      const x = m.get(key) || { name: l.name, extras: l.extras || [], cat: l.cat || "Λοιπά", ord: l.cat_ord ?? 999, take: 0, deliv: 0, sent: 0, who: [] };
      x[c.chan] += l.qty; if (l.sent) x.sent += l.qty; x.who.push(`${c.label}×${l.qty}`); m.set(key, x);
    }
    return [...m.values()].sort((a, b) => a.ord - b.ord || (b.take + b.deliv) - (a.take + a.deliv));
  }, [pend, chan]);
  const eurK = (c) => (Number(c || 0) / 100).toLocaleString("el-GR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  const pTot = { due: pendAll.reduce((a, c) => a + (c.due || 0), 0), total: pendAll.reduce((a, c) => a + (c.total || 0), 0), take: pendV.filter((c) => c.chan === "take").length, deliv: pendV.filter((c) => c.chan === "deliv").length, items: psums.reduce((a, x) => a + x.take + x.deliv, 0) };

  const timed = pendV.map((c) => ({ c, t: noteTime(c.note, c.cust && c.cust.notes) })).sort((a, b) => (a.t ? a.t.min : 1e9) - (b.t ? b.t.min : 1e9) || Date.parse(a.c.opened_at) - Date.parse(b.c.opened_at));
  const byTime = (() => {
    const g = [];
    for (const x of timed) {
      const hh = x.t ? Math.floor(x.t.min / 60) % 24 : null;
      const k = x.t ? String(hh).padStart(2, "0") + ":00 – " + String((hh + 1) % 24).padStart(2, "0") + ":00" : "—";
      let G = g.find((y) => y.k === k);
      if (!G) g.push((G = { k, orders: [], due: 0, n: 0, cats: new Map() }));
      G.orders.push(x.c); G.due += x.c.due || 0;
      for (const l of x.c.items) {
        G.n += l.qty;
        const C = G.cats.get(l.cat) || { cat: l.cat, ord: l.cat_ord ?? 999, n: 0, items: new Map() };
        C.n += l.qty; const key = l.name + "|" + l.extras.join(", ");
        const I = C.items.get(key) || { name: l.name, extras: l.extras, n: 0, who: [] }; I.n += l.qty; I.who.push(`${x.c.label}×${l.qty}`); C.items.set(key, I); G.cats.set(l.cat, C);
      }
    }
    return g;
  })();
  // εκτύπωση: ένα χαρτί ανά κατηγορία (ή μόνο μία κατηγορία)
  async function printHour(G, only) {
    const cats = [...G.cats.values()].sort((a, b) => a.ord - b.ord).filter((C) => !only || C.cat === only);
    const base = G.k === "—" ? "Χωρίς ώρα" : G.k;
    try {
      for (const C of cats) {
        const lines = [...C.items.values()].sort((a, b) => b.n - a.n).map((I) => ({ name: I.name, qty: I.n, extras: I.extras, cat: C.cat, cat_ord: C.ord, notes: "👤 " + I.who.join(" · ") }));
        const ords = G.orders.filter((c) => c.items.some((l) => l.cat === C.cat));
        const olist = ords.map((c) => `${c.chan === "deliv" ? "DELIVERY" : "ΑΝΑΜΟΝΗ"} ${c.label}${c.cust && c.cust.address ? " — " + c.cust.address : ""}`);
        await api("kds-print", { label: base + " · " + C.cat, lines, note: `${C.cat}: ${C.n} τεμάχια · ${ords.length} παραγγελίες`, olist });
      }
      setErr(""); setPrinted(G.k + (only || "")); setTimeout(() => setPrinted(null), 3000);
    } catch (e) { setErr(e.message); }
  }
  function pReady(c, op) {
    setPend((P) => P.map((x) => (x.id === c.id ? { ...x, ready: op === "reopen" ? null : Date.now() } : x)));
    api("kds-pready", { id: c.id, op }).catch((e) => setErr(e.message));
  }
  async function saveTime(c, v) {
    if (!/^\d{1,2}:\d{2}$/.test(v || "")) return;
    const note = (c.note ? c.note + " · " : "") + "ώρα " + v;
    setPend((P) => P.map((x) => (x.id === c.id ? { ...x, note } : x))); setTEdit(null);
    try { await api("note", { ticket_id: c.id, note }); } catch (e) { setErr(e.message); }
    load();
  }

  if (auth === null) return <Shell big={big}><div className="k-center">Φόρτωση…</div></Shell>;
  if (!auth) return <Shell big={big}><Login onIn={() => setAuth(true)} /></Shell>;
  if (off) return <Shell big={big}><div className="k-center">Η οθόνη κουζίνας (KDS) είναι απενεργοποιημένη από το διαχειριστικό (POS → 🎛 Λειτουργίες).</div></Shell>;

  const toggleSound = () => { const v = !sound; setSound(v); lsSet("kds_sound", v); if (v) beep(false); };
  const togglePost = (id) => { const v = posts.includes(id) ? posts.filter((x) => x !== id) : [...posts, id]; setPosts(v); lsSet("kds_posts", v); };
  const setCh = (c) => { setChan(c); lsSet("kds_chan", c); };
  const setSize = (d) => { const v = Math.max(0.8, Math.min(1.6, Math.round((big + d) * 10) / 10)); setBig(v); lsSet("kds_big", v); };

  return (
    <Shell big={big}>
      <header className="k-top">
        <b className="k-logo">👨‍🍳 Κουζίνα</b>
        <div className="k-tabs">
          {[["all", "Όλα"], ["table", "🍽 Τραπέζια"], ["take", "🛍 Πακέτο"], ["deliv", "🛵 Delivery"]].map(([k, l]) => (
            <button key={k} className={chan === k ? "on" : ""} onClick={() => setCh(k)}>{l}<i>{counts[k]}</i></button>
          ))}
        </div>
        <div className="k-tabs v">
          <button className={view === "live" ? "on" : ""} onClick={() => setView("live")}>Παραγγελίες</button>
          <button className={view === "sum" ? "on" : ""} onClick={() => setView("sum")}>Σύνολα</button>
          <button className={view === "pend" ? "on" : ""} onClick={() => setView("pend")}>⏸ Αναμονή + 🛵{pTot.take + pTot.deliv > 0 && <i>{pTot.take + pTot.deliv}</i>}</button>
          <button className={view === "done" ? "on" : ""} onClick={() => setView("done")}>Έτοιμα</button>
        </div>
        <span style={{ flex: 1 }} />
        <button className="k-ic" onClick={() => setSize(-0.1)} title="Μικρότερα">A−</button>
        <button className="k-ic" onClick={() => setSize(0.1)} title="Μεγαλύτερα">A+</button>
        <button className="k-ic" onClick={() => setSo(true)} title="Τελείωσαν">🚫</button>
        <button className="k-ic" onClick={toggleSound} title="Ήχος">{sound ? "🔔" : "🔕"}</button>
        <span className="k-clock">{new Date().toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Athens" })}</span>
      </header>
      {allPosts.length > 1 && (
        <div className="k-posts">
          <span>Πόστα:</span>
          <button className={!posts.length ? "on" : ""} onClick={() => { setPosts([]); lsSet("kds_posts", []); }}>Όλα</button>
          {allPosts.map(([id, n]) => <button key={id} className={posts.includes(id) ? "on" : ""} onClick={() => togglePost(id)}>{n}</button>)}
        </div>
      )}
      {err && <div className="k-err bar">⚠ {err}</div>}
      {so && <SoldOut onClose={() => setSo(false)} onErr={(e) => setErr(e.message)} />}

      {view === "live" && holds.length > 0 && (
        <div className="k-holds"><b>⏸ Σε αναμονή (περιμένουν Fire):</b> {holds.map((e) => <span key={e.id}>{e.table}: {linesOf(e).map((l) => `${l.qty}× ${l.name}`).join(", ")}</span>)}</div>
      )}
      {view === "live" && (
        <div className="k-grid">
          {!open.length && <div className="k-empty">Καμία ανοιχτή παραγγελία 👌</div>}
          {open.map((e) => {
            const ls2 = linesOf(e);
            const m = minsSince(e.at);
            const lvl = e.kind === "cancel" ? "cx" : m >= LATE ? "late" : m >= WARN ? "warn" : "ok";
            const allDone = e.kind === "order" && ls2.every((l) => Number(e.done[l.i] || 0) >= l.qty);
            const groups = [];
            ls2.forEach((l) => { const g = l.cat || ""; let x = groups.find((y) => y.cat === g); if (!x) groups.push((x = { cat: g, ord: l.cat_ord ?? 999, ls: [] })); x.ls.push(l); });
            groups.sort((a, b) => a.ord - b.ord);
            const c = chanOf(e);
            return (
              <div key={e.id} className={"k-card " + lvl + (flash[e.id] ? " flash" : "") + (allDone ? " alldone" : "")}>
                <div className="k-ch">
                  <div className="k-t1"><span>{CH[c][0]}</span><b>{e.table}</b>{e.fire ? <em className="fire">🔥 FIRE</em> : e.round ? <em>Γύρος {e.round}</em> : null}</div>
                  <div className="k-t2"><span>{hhmm(e.at)} · {e.waiter}</span><b className="k-min">{m}′</b></div>
                  {e.kind === "cancel" && <div className="k-cxh">✖ ΑΚΥΡΩΣΗ{e.reason ? " — " + e.reason : ""}</div>}
                  {e.customer && (e.customer.name || e.customer.address) && <div className="k-cu">{e.customer.name}{e.customer.address ? " · " + e.customer.address : ""}</div>}
                  {e.service && <div className="k-cu">{e.service}</div>}
                </div>
                <div className="k-body">
                  {groups.map((g) => (
                    <div key={g.cat} className="k-g">
                      {g.cat && <div className="k-gn">{g.cat}</div>}
                      {g.ls.map((l) => {
                        const d = Math.min(l.qty, Number(e.done[l.i] || 0));
                        return (
                          <button key={l.i} className={"k-l" + (d >= l.qty ? " done" : d ? " part" : "")} onClick={() => e.kind === "order" && tapLine(e, l)}>
                            <span className="q">{l.qty}</span>
                            <span className="n">{l.name}{(l.extras || []).length > 0 && <small>+ {l.extras.join(", ")}</small>}{l.notes && <small className="nt">📝 {l.notes}</small>}</span>
                            {e.kind === "order" && l.qty > 1 && <span className="dn">{d}/{l.qty}</span>}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                  {e.note && <div className="k-note">📝 {e.note}</div>}
                </div>
                <button className={"k-bump" + (e.kind === "cancel" ? " cx" : "")} onClick={() => closeEv(e, "close")}>{e.kind === "cancel" ? "✓ ΕΙΔΑ ΤΗΝ ΑΚΥΡΩΣΗ" : "✓ ΕΤΟΙΜΟ"}</button>
              </div>
            );
          })}
        </div>
      )}

      {view === "sum" && (
        <div className="k-sum">
          {!sums.length && <div className="k-empty">Τίποτα σε εκκρεμότητα 👌</div>}
          {sums.map((x, i) => (
            <div key={i} style={{ display: "contents" }}>
            {(i === 0 || sums[i - 1].cat !== x.cat) && <div className="k-srow k-pcat"><b className="q">{sums.filter((y) => y.cat === x.cat).reduce((a, y) => a + y.qty, 0)}</b><div className="n">{x.cat}</div><span className="c">σύνολο κατηγορίας</span></div>}
            <div className="k-srow">
              <b className="q">{x.qty}</b>
              <div className="n">{x.name}{x.extras.length > 0 && <small>+ {x.extras.join(", ")}</small>}<small className="tb">{x.tables.join(" · ")}</small></div>
              <span className="c">{x.cat}</span>
            </div>
            </div>
          ))}
        </div>
      )}

      {view === "pend" && (
        <div className="k-sum">
          <div className="k-ptot">
            <span>⏸ Σε αναμονή: <b>{pTot.take}</b></span>
            <span>🛵 Delivery σε εκκρεμότητα: <b>{pTot.deliv}</b></span>
            <span>Σύνολο τεμαχίων: <b>{pTot.items}</b></span>
            <span className="k-pmoney">💶 Προς είσπραξη: <b>{eurK(pTot.due)}</b>{pTot.total !== pTot.due && <small> (σύνολο {eurK(pTot.total)}, έχουν πληρωθεί {eurK(pTot.total - pTot.due)})</small>}</span>
          </div>
          <div className="k-pmode"><button className={pmode === "item" ? "on" : ""} onClick={() => setPmode("item")}>Σύνολα ανά είδος</button><button className={pmode === "time" ? "on" : ""} onClick={() => setPmode("time")}>🕒 Σύνολα ανά ώρα</button>{pmode === "time" && byTime.length > 0 && <button onClick={async () => { for (const G of byTime) await printHour(G); setPrinted("ALL"); }}>{printed === "ALL" ? "✓ Στάλθηκαν" : "🖨 Εκτύπωση όλων των ωρών"}</button>}</div>
          {!psums.length && <div className="k-empty">Καμία παραγγελία σε αναμονή ή delivery σε εκκρεμότητα 👌</div>}
          {pmode === "time" && byTime.map((G) => (
            <div key={G.k} className="k-ptime">
              <div className="h"><b className="tm">{G.k === "—" ? "Χωρίς ώρα" : "🕒 " + G.k}</b><span>{G.orders.length} παρ.</span><span>{G.n} τεμ.</span><span className="mo">💶 {eurK(G.due)}</span><button className="k-pprint" onClick={() => printHour(G)}>{printed === G.k ? "✓ Στάλθηκαν" : "🖨 Ανά κατηγορία"}</button></div>
              <div className="who">{G.orders.map((c) => (c.chan === "deliv" ? "🛵 " : "⏸ ") + c.label).join(" · ")}</div>
              {[...G.cats.values()].sort((a, b) => a.ord - b.ord).map((C) => (
                <div key={C.cat} style={{ display: "contents" }}>
                  <div className="k-srow k-pcat"><b className="q">{C.n}</b><div className="n">{C.cat}</div><button className="k-pprint sm" onClick={() => printHour(G, C.cat)}>{printed === G.k + C.cat ? "✓" : "🖨"}</button></div>
                  {[...C.items.values()].sort((a, b) => b.n - a.n).map((I, j) => (
                    <div key={j} className="k-srow"><b className="q">{I.n}</b><div className="n">{I.name}{I.extras.length > 0 && <small>+ {I.extras.join(", ")}</small>}<small className="tb">{I.who.join(" · ")}</small></div><span className="c">{C.cat}</span></div>
                  ))}
                </div>
              ))}
            </div>
          ))}
          {pmode === "item" && psums.length > 0 && <div className="k-srow k-phead"><b className="q">Σύν.</b><div className="n">Είδος</div><span className="c">Κατηγορία</span></div>}
          {pmode === "item" && psums.map((x, i) => (
            <div key={i} style={{ display: "contents" }}>
            {(i === 0 || psums[i - 1].cat !== x.cat) && (() => { const g = psums.filter((y) => y.cat === x.cat); const tk = g.reduce((a, y) => a + y.take, 0), dl = g.reduce((a, y) => a + y.deliv, 0); return <div className="k-srow k-pcat"><b className="q">{tk + dl}</b><div className="n">{x.cat}</div><span className="c">σύνολο κατηγορίας</span></div>; })()}
            <div className="k-srow">
              <b className="q">{x.take + x.deliv}</b>
              <div className="n">{x.name}{x.extras.length > 0 && <small>+ {x.extras.join(", ")}</small>}<small className="tb">{x.who.join(" · ")}{x.sent > 0 ? ` · στην κουζίνα: ${x.sent}` : ""}</small></div>
              <span className="c">{x.cat}</span>
            </div>
            </div>
          ))}
          {(pendV.length > 0 || pendR.length > 0) && (
            <div className="k-plist">
              {timed.map(({ c, t }) => (
                <div key={c.id} className={"k-pord" + (c.chan === "deliv" ? " dl" : "")}>
                  <div className="ph"><b>{c.chan === "deliv" ? "🛵" : "⏸"} {c.label}</b>{t ? <span className="pt">🕒 {t.label}</span> : tEdit && tEdit.id === c.id
                    ? <span className="pte"><input type="time" value={tEdit.v} onChange={(e) => setTEdit({ id: c.id, v: e.target.value })} autoFocus /><button onClick={() => saveTime(c, tEdit.v)}>✓</button><button onClick={() => setTEdit(null)}>✕</button></span>
                    : <button className="pta" onClick={() => { const d = new Date(Date.now() + 30 * 60000); const r = new Date(Math.ceil(d.getTime() / 900000) * 900000); setTEdit({ id: c.id, v: r.toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Athens" }) }); }}>🕒 + ώρα</button>}</div>
                  {!t && <small>μπήκε {hhmm(c.opened_at)} · {minsSince(c.opened_at)}′</small>}
                  <div className="pm">💶 {c.due > 0 ? <>Είσπραξη <b>{eurK(c.due)}</b>{c.due !== c.total && <small> / {eurK(c.total)}</small>}</> : <b className="paid">Πληρωμένη ({eurK(c.total)})</b>}</div>
                  {c.cust && (c.cust.address || c.cust.area) && <div className="pa">📍 {[c.cust.address, c.cust.floor ? "όροφος " + c.cust.floor : "", c.cust.area].filter(Boolean).join(", ")}</div>}
                  {c.cust && c.cust.phone && <div className="pp">📞 {c.cust.phone}{c.cust.name && c.label.indexOf(c.cust.name) < 0 ? " · " + c.cust.name : ""}{c.cust.pay ? " · " + c.cust.pay : ""}</div>}
                  {c.chan === "deliv" ? (
                    <div className="psum">
                      {(() => { const m = new Map(); c.items.forEach((l) => { const k = l.name + "|" + l.extras.join(", ") + "|" + (l.notes || "") + "|" + l.price; const x = m.get(k) || { ...l, qty: 0 }; x.qty += l.qty; m.set(k, x); }); return [...m.values()]; })().map((l, i) => (
                        <div key={i} className="sl"><span><b>{l.qty}×</b> {l.name}{l.extras.length > 0 && <em> + {l.extras.join(", ")}</em>}{l.notes && <span className="in">✎ {l.notes}</span>}</span><span className="pr">{eurK(l.qty * l.price)}</span></div>
                      ))}
                      {c.fee > 0 && <div className="sl fee"><span>🛵 Κόστος διανομής</span><span className="pr">{eurK(c.fee)}</span></div>}
                      <div className="sl tot"><span>ΣΥΝΟΛΟ</span><span className="pr">{eurK(c.total)}</span></div>
                    </div>
                  ) : <ul>{c.items.map((l, i) => <li key={i}><b>{l.qty}×</b> {l.name}{l.extras.length > 0 && <em> + {l.extras.join(", ")}</em>}{l.notes && <span className="in">✎ {l.notes}</span>}</li>)}</ul>}
                  {(c.note || (c.cust && c.cust.notes)) && <div className="pn">💬 {[c.note, c.cust && c.cust.notes].filter(Boolean).join(" · ")}</div>}
                  <div className="pf">{t ? <small>μπήκε {hhmm(c.opened_at)}</small> : <span />}<button className="prd" onClick={() => pReady(c)}>✓ ΕΤΟΙΜΟ</button></div>
                </div>
              ))}
              {pendR.map((c) => (
                <div key={c.id} className={"k-pord rdy" + (c.chan === "deliv" ? " dl" : "")}>
                  <div className="ph"><b>✓ {c.chan === "deliv" ? "🛵" : "⏸"} {c.label}</b><small>έτοιμο {hhmm(new Date(c.ready).toISOString())}</small></div>
                  <div>{c.items.map((l) => `${l.qty}× ${l.name}`).join(" · ")}</div>
                  <div className="pf"><span className="pm">{c.due > 0 ? "💶 " + eurK(c.due) : "Πληρωμένη"}</span><button className="pre" onClick={() => pReady(c, "reopen")}>↺ Επαναφορά</button></div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {view === "done" && (
        <div className="k-sum">
          {!closed.length && <div className="k-empty">Δεν υπάρχουν έτοιμες κάρτες.</div>}
          {closed.map((e) => (
            <div key={e.id} className={"k-srow" + (e.kind === "cancel" ? " cx" : "")}>
              <b className="q">{CH[chanOf(e)][0]}</b>
              <div className="n">{e.table}{e.kind === "cancel" ? " · ΑΚΥΡΩΣΗ" : ""}<small className="tb">{hhmm(e.at)} → {hhmm(new Date(e.closed).toISOString())} · {(e.lines || []).map((l) => `${l.qty}× ${l.name}`).join(", ")}</small></div>
              <button className="k-re" onClick={() => closeEv(e, "reopen")}>↺ Επαναφορά</button>
            </div>
          ))}
        </div>
      )}
    </Shell>
  );
}

function Shell({ children, big }) {
  return (
    <div className="kds" style={{ "--z": big }}>
      <Head><title>KDS · Κουζίνα</title><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="theme-color" content="#0b1220" /></Head>
      {children}
      <style jsx global>{`
        html,body{margin:0;background:#0b1220}
        .kds{min-height:100vh;background:#0b1220;color:#e8eefb;font-family:Inter,"Segoe UI",system-ui,Roboto,Arial,sans-serif;font-size:calc(16px * var(--z))}
        .kds button{font:inherit;cursor:pointer}
        .k-top{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 14px;background:#0f1830;border-bottom:1px solid #22304d}
        .k-logo{font-size:1.25em}
        .k-tabs{display:flex;gap:6px}.k-tabs button{border:1px solid #2a3a5e;background:#141f3a;color:#cfd9f2;border-radius:12px;padding:8px 14px;font-weight:800;display:flex;gap:8px;align-items:center}
        .k-tabs button.on{background:#3f6fe6;border-color:#6d93ff;color:#fff}.k-tabs i{font-style:normal;background:#0b1220;border-radius:999px;padding:0 8px;font-size:.85em}
        .k-tabs.v button.on{background:#e8eefb;color:#0b1220;border-color:#e8eefb}
        .k-ic{border:1px solid #2a3a5e;background:#141f3a;color:#fff;border-radius:10px;padding:8px 10px;font-weight:900}
        .k-clock{font-weight:900;font-size:1.3em;font-variant-numeric:tabular-nums}
        .k-posts{display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:8px 14px;border-bottom:1px solid #1b2742}.k-posts span{color:#8b97b3;font-weight:700}
        .k-posts button{border:1px solid #2a3a5e;background:#141f3a;color:#cfd9f2;border-radius:999px;padding:5px 12px;font-weight:700}.k-posts button.on{background:#f59e0b;border-color:#f59e0b;color:#111}
        .k-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(calc(270px * var(--z)),1fr));gap:12px;padding:12px;align-items:start}
        .k-card{background:#141c2f;border:2px solid #22304d;border-radius:16px;overflow:hidden;display:flex;flex-direction:column}
        .k-ch{padding:10px 12px;background:#1b2a4a}
        .k-card.ok .k-ch{background:#14532d}.k-card.warn .k-ch{background:#92400e}.k-card.late .k-ch{background:#991b1b;animation:kl 1.2s ease-in-out infinite alternate}
        .k-card.cx{border-color:#ef4444}.k-card.cx .k-ch{background:#7f1d1d}
        @keyframes kl{to{background:#b91c1c}}
        .k-card.flash{box-shadow:0 0 0 4px #fde047;animation:kf .6s ease-in-out 6 alternate}@keyframes kf{to{box-shadow:0 0 0 8px rgba(253,224,71,.3)}}
        .k-card.alldone{border-color:#22c55e}
        .k-t1{display:flex;align-items:center;gap:8px;font-size:1.35em}.k-t1 b{font-weight:900}.k-t1 em{font-style:normal;font-size:.6em;background:rgba(0,0,0,.25);padding:2px 8px;border-radius:999px;margin-left:auto}
        .k-t2{display:flex;justify-content:space-between;align-items:center;font-size:.9em;color:#dbe4ff;margin-top:2px}.k-min{font-size:1.4em;font-variant-numeric:tabular-nums}
        .k-holds{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 12px 0;padding:10px 12px;border-radius:12px;background:#3b2610;border:1px dashed #f59e0b;color:#fed7aa;font-size:.9em}.k-holds span{background:#5a3a14;border-radius:8px;padding:3px 8px;font-weight:700}
        .k-t1 em.fire{background:#ea580c;color:#fff;font-weight:900}
        .k-cxh{margin-top:6px;font-weight:900;background:#fff;color:#991b1b;border-radius:8px;padding:4px 8px;text-align:center}
        .k-cu{margin-top:4px;font-size:.85em;color:#fde68a;font-weight:700}
        .k-body{padding:6px 8px;flex:1}
        .k-gn{font-size:.75em;font-weight:900;letter-spacing:.06em;color:#8fb0ff;text-transform:uppercase;margin:6px 4px 2px}
        .k-l{display:flex;align-items:flex-start;gap:10px;width:100%;text-align:left;border:0;background:transparent;color:#f3f6fd;padding:8px 6px;border-radius:10px}
        .k-l:active{background:#1b2540}
        .k-l .q{min-width:1.8em;font-weight:900;font-size:1.3em;color:#fff;text-align:center;background:#24345a;border-radius:8px}
        .k-l .n{flex:1;font-weight:800;font-size:1.15em;line-height:1.2}.k-l small{display:block;font-weight:700;font-size:.75em;color:#a5b4d4;margin-top:2px}.k-l small.nt{color:#fde68a}
        .k-l .dn{font-size:.8em;font-weight:900;color:#86efac}
        .k-l.part .q{background:#a16207}.k-l.done{opacity:.45}.k-l.done .n{text-decoration:line-through}.k-l.done .q{background:#15803d}
        .k-note{margin:6px 4px;padding:8px;border-radius:10px;background:#3b2f0b;color:#fde68a;font-weight:800}
        .k-bump{margin:8px;border:0;border-radius:12px;padding:14px;background:#16a34a;color:#fff;font-weight:900;font-size:1.1em}.k-bump.cx{background:#dc2626}
        .k-card.alldone .k-bump{box-shadow:0 0 0 3px #86efac}
        .k-empty{grid-column:1/-1;text-align:center;color:#8b97b3;padding:60px 10px;font-size:1.2em}
        .k-sum{padding:12px;display:grid;gap:8px;max-width:1100px}
        .k-srow{display:flex;align-items:center;gap:12px;background:#141c2f;border:1px solid #22304d;border-radius:14px;padding:10px 14px}
        .k-srow.cx{border-color:#ef4444}
        .k-srow .pc{min-width:2.6em;text-align:center;font-weight:900;font-size:1.25em;color:#fbbf24}
        .k-phead{background:transparent;border:0;padding:2px 14px;color:#8fa3c8}.k-phead .q,.k-phead .n,.k-phead .pc,.k-phead .c{font-size:.85em!important;font-weight:700!important;color:#8fa3c8!important}
        .k-pcat{background:#1e3a5f;border-color:#3b82f6;margin-top:8px}.k-pcat .n{font-size:1.25em!important;text-transform:uppercase;letter-spacing:.03em}.k-pcat .q,.k-pcat .pc{color:#fff!important}
        .k-pmoney{background:#064e3b!important;border-color:#10b981!important}.k-pmoney b{color:#6ee7b7!important;font-size:1.3em!important}.k-pmoney small{color:#a7f3d0}
        .k-pord .pm{font-size:1.05em;color:#d1fae5}.k-pord .pm b{color:#6ee7b7;font-size:1.15em}.k-pord .pm .paid{color:#94a3b8;font-size:1em}
        .k-pmode{display:flex;gap:6px;margin:4px 0}.k-pmode button{border:1px solid #2b3b5e;background:#141c2f;color:#cbd5e1;border-radius:10px;padding:8px 14px;font-weight:800;font-size:1em;cursor:pointer}.k-pmode button.on{background:#2563eb;border-color:#2563eb;color:#fff}
        .k-ptime{background:#141c2f;border:1px solid #2b3b5e;border-left:5px solid #f59e0b;border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:5px}
        .k-ptime .h{display:flex;gap:14px;align-items:center;flex-wrap:wrap}.k-ptime .tm{font-size:1.4em;color:#fbbf24}.k-ptime .h span{color:#cbd5e1;font-weight:700}.k-ptime .mo{color:#6ee7b7!important;font-size:1.15em}
        .k-ptime .who{color:#a5b4d4;font-size:.88em}.k-ptime .ct{display:flex;gap:10px;align-items:baseline;border-top:1px solid #22304d;padding-top:5px}.k-ptime .ct b{font-size:1.3em;min-width:1.8em;text-align:center}.k-ptime .cn{font-weight:900;color:#8fb0ff;text-transform:uppercase;min-width:7em}.k-ptime .its{color:#e5edf9}
        .k-pord .pta{border:1px dashed #f59e0b;background:transparent;color:#fbbf24;border-radius:8px;padding:4px 10px;font-weight:800;cursor:pointer;font-size:.95em}
        .k-pord .pte{display:flex;gap:4px}.k-pord .pte input{background:#0b1222;color:#fff;border:1px solid #f59e0b;border-radius:8px;padding:4px 6px;font-size:1em}.k-pord .pte button{border:0;border-radius:8px;padding:4px 10px;font-weight:900;cursor:pointer;background:#f59e0b;color:#111}.k-pord .pte button+button{background:#334155;color:#fff}
        .k-pord .pf{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px}.k-pord .prd{border:0;background:#16a34a;color:#fff;font-weight:900;border-radius:10px;padding:9px 16px;font-size:1.05em;cursor:pointer}
        .k-pord.rdy{opacity:.55;border-left-color:#16a34a}.k-pord .pre{border:1px solid #475569;background:transparent;color:#cbd5e1;border-radius:8px;padding:5px 10px;font-weight:700;cursor:pointer}
        .k-pord .psum{display:flex;flex-direction:column;gap:3px;margin-top:2px}.k-pord .sl{display:flex;justify-content:space-between;gap:10px;color:#e5edf9}.k-pord .sl em{color:#c4b5fd;font-style:normal;font-size:.9em}.k-pord .sl .in{display:block;color:#fca5a5;font-size:.88em;margin-left:1.6em}.k-pord .sl .pr{white-space:nowrap;font-variant-numeric:tabular-nums;color:#cbd5e1}
        .k-pord .sl.fee{color:#7dd3fc;border-top:1px dashed #2b3b5e;padding-top:4px}.k-pord .sl.tot{border-top:2px solid #38bdf8;padding-top:5px;font-weight:900;font-size:1.15em}.k-pord .sl.tot .pr{color:#6ee7b7}
        .k-pprint.sm{margin-left:auto;padding:6px 12px;font-size:1em}.k-pprint{margin-left:auto;border:0;background:#2563eb;color:#fff;font-weight:900;border-radius:10px;padding:8px 14px;cursor:pointer;font-size:.95em}
        .k-ptot{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:6px}.k-ptot span{background:#1c2740;border:1px solid #2b3b5e;border-radius:999px;padding:8px 14px;font-weight:700}.k-ptot b{color:#fbbf24;font-size:1.15em}
        .k-plist{margin-top:14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px}.k-pord{background:#141c2f;border:1px solid #2b3b5e;border-left:5px solid #f59e0b;border-radius:12px;padding:10px 12px;font-size:.95em;display:flex;flex-direction:column;gap:5px}.k-pord.dl{border-left-color:#38bdf8}
        .k-pord .ph{display:flex;justify-content:space-between;align-items:center;gap:8px}.k-pord .ph b{font-size:1.1em}.k-pord small{color:#a5b4d4}
        .k-pord .pt{background:#f59e0b;color:#111;font-weight:900;border-radius:8px;padding:3px 9px;font-size:1.05em;white-space:nowrap}
        .k-pord .pa{color:#7dd3fc;font-weight:700}.k-pord .pp{color:#cbd5e1;font-size:.92em}
        .k-pord ul{margin:2px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:3px}.k-pord li{color:#e5edf9}.k-pord li em{color:#c4b5fd;font-style:normal;font-size:.9em}.k-pord li .in{display:block;color:#fca5a5;font-size:.88em;margin-left:1.6em}
        .k-pord .pn{background:#3b2f0b;border:1px solid #a16207;color:#fde68a;border-radius:8px;padding:6px 9px;font-weight:700}.k-pord .pin{align-self:flex-end}
        .k-srow .q{min-width:2.2em;text-align:center;font-size:1.6em;font-weight:900}.k-srow .n{flex:1;font-weight:800;font-size:1.15em}.k-srow small{display:block;font-weight:600;font-size:.75em;color:#a5b4d4}.k-srow .c{color:#8fb0ff;font-weight:800;font-size:.85em}
        .k-re{border:1px solid #2a3a5e;background:#141f3a;color:#fff;border-radius:10px;padding:8px 12px;font-weight:800}
        .k-err{color:#fecaca;font-weight:700}.k-err.bar{background:#7f1d1d;padding:8px 14px}
        .k-modal-bg{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.55);display:grid;place-items:start center;padding-top:8vh}
        .k-modal{width:min(560px,94vw);max-height:80vh;overflow:auto;background:#141c2f;border:1px solid #2a3a5e;border-radius:16px;padding:14px}
        .k-mh{display:flex;align-items:center;justify-content:space-between;font-size:1.2em;margin-bottom:6px}.k-hint{color:#8b97b3;font-size:.9em;margin:4px 0 8px}
        .k-in{width:100%;box-sizing:border-box;padding:12px;border-radius:10px;border:1px solid #2a3a5e;background:#0b1220;color:#fff;font-size:1em}
        .k-mrow{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 4px;border-bottom:1px solid #22304d}.k-mrow.sold{background:#3b0d0d;border-radius:10px;padding:8px}
        .k-red{border:0;border-radius:10px;padding:8px 12px;background:#dc2626;color:#fff;font-weight:900}.k-green{border:0;border-radius:10px;padding:8px 12px;background:#16a34a;color:#fff;font-weight:900}
        .k-center{display:grid;place-items:center;min-height:100vh}
        .k-login{max-width:340px;margin:12vh auto;display:grid;gap:10px;padding:20px;background:#141c2f;border:1px solid #22304d;border-radius:18px}
        .k-login h1{margin:0 0 6px;font-size:1.4em}.k-login input{padding:12px;border-radius:10px;border:1px solid #2a3a5e;background:#0b1220;color:#fff;font-size:1em}
        .k-login button{padding:12px;border:0;border-radius:12px;background:#3f6fe6;color:#fff;font-weight:900;font-size:1.05em}.k-login small{color:#8b97b3}
      `}</style>
    </div>
  );
}
