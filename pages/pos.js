import Head from "next/head";
import { useEffect, useMemo, useRef, useState } from "react";

// POS εστίασης — οθόνη σερβιτόρου (κινητό). Τραπέζια → παραγγελία (γύροι = δελτία 8.6) → πληρωμή (απόδειξη 11.1).
const eur = (c) => (Number(c || 0) / 100).toFixed(2).replace(".", ",") + " €";
const mins = (iso) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
const REASONS = ["Λάθος καταχώρηση", "Άλλαξε γνώμη ο πελάτης", "Δεν υπάρχει το είδος", "Καθυστέρηση"];

async function api(action, body, method) {
  const r = await fetch(`/api/pos/${action}${method === "GET" && body ? "?" + new URLSearchParams(body) : ""}`, {
    method: method || "POST",
    headers: { "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(body || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && action !== "login") throw Object.assign(new Error(j.error || "Σύνδεση ξανά."), { auth: true });
  if (!r.ok) throw new Error(j.error || "Σφάλμα");
  return j;
}

export default function Pos() {
  const [user, setUser] = useState(undefined);
  const [toast, setToast] = useState(null);
  const say = (m, bad) => { setToast({ m, bad }); setTimeout(() => setToast(null), bad ? 4500 : 2200); };
  const [ticketId, setTicketId] = useState(null);

  useEffect(() => { api("me", null, "GET").then((j) => setUser(j.user)).catch(() => setUser(null)); }, []);
  const onErr = (e) => { if (e.auth) setUser(null); say(e.message, true); };

  return (
    <div className="pos">
      <Head>
        <title>POS — Παπαχρήστου</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
      </Head>
      {user === undefined ? <div className="pos-center">Φόρτωση…</div>
        : !user ? <Login onIn={setUser} />
        : ticketId ? <Ticket id={ticketId} user={user} onBack={() => setTicketId(null)} say={say} onErr={onErr} />
        : <Floor user={user} onOpen={setTicketId} say={say} onErr={onErr} onOut={async () => { await api("logout"); setUser(null); }} />}
      {toast && <div className={"pos-toast" + (toast.bad ? " bad" : "")}>{toast.m}</div>}
      <style jsx global>{CSS}</style>
    </div>
  );
}

function Login({ onIn }) {
  const [u, setU] = useState(""), [p, setP] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function go(e) {
    e.preventDefault(); setBusy(true); setErr("");
    try { const j = await api("login", { username: u, password: p }); onIn(j.user); } catch (x) { setErr(x.message); }
    setBusy(false);
  }
  return (
    <form className="pos-login" onSubmit={go}>
      <div className="pos-logo">ΠΑΠΑΧΡΗΣΤΟΥ <small>POS</small></div>
      <input placeholder="Όνομα χρήστη" value={u} onChange={(e) => setU(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" />
      <input placeholder="Κωδικός" type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" />
      {err && <div className="pos-err">{err}</div>}
      <button className="pos-btn big" disabled={busy}>{busy ? "…" : "Σύνδεση"}</button>
      <div className="pos-hint">Ίδια στοιχεία με τις Κρατήσεις</div>
    </form>
  );
}

// ---------------- Τραπέζια ----------------
function Floor({ user, onOpen, say, onErr, onOut }) {
  const [f, setF] = useState(null);
  const [area, setArea] = useState(null);
  const [, tick] = useState(0);
  async function load() { try { const j = await api("floor", null, "GET"); setF(j); setArea((a) => a || (j.areas[0] && j.areas[0].id)); } catch (e) { onErr(e); } }
  useEffect(() => { load(); const t = setInterval(() => { load(); tick((x) => x + 1); }, 8000); return () => clearInterval(t); }, []);
  if (!f) return <div className="pos-center">Φόρτωση τραπεζιών…</div>;
  const openBy = new Map(f.open.map((t) => [t.table_id, t]));
  const tables = f.tables.filter((t) => !area || t.area_id === area);
  const openCount = f.open.length;
  async function open(t) {
    try { const j = await api("open", { table_id: t.id }); onOpen(j.ticket_id); } catch (e) { onErr(e); }
  }
  return (
    <div className="pos-page">
      <header className="pos-top">
        <div><b>Τραπέζια</b><div className="pos-sub">{openCount} ανοιχτά · {user.name}</div></div>
        <button className="pos-ghost" onClick={onOut}>Έξοδος</button>
      </header>
      <div className="pos-tabs">
        {f.areas.map((a) => <button key={a.id} className={area === a.id ? "on" : ""} onClick={() => setArea(a.id)}>{a.name}</button>)}
      </div>
      <div className="pos-grid">
        {tables.map((t) => {
          const o = openBy.get(t.id);
          return (
            <button key={t.id} className={"pos-table" + (o ? " busy" : "")} onClick={() => open(t)}>
              <span className="tn">{t.name}</span>
              {o ? <><span className="tt">{eur(o.due)}</span><span className="tm">{mins(o.opened_at)}′{o.drafts ? ` · ${o.drafts} πρόχ.` : ""}</span></>
                 : <span className="tm">{t.seats} θέσεις</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------- Λογαριασμός τραπεζιού ----------------
function Ticket({ id, user, onBack, say, onErr }) {
  const [v, setV] = useState(null);
  const [cat, setCat] = useState(null);
  const [q, setQ] = useState("");
  const [catalog, setCatalog] = useState(null);
  const [view, setView] = useState("menu"); // menu | bill
  const [sheet, setSheet] = useState(null); // drafts | cancel{line} | pay | note{line}
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  async function run(fn) {
    if (busyRef.current) return; busyRef.current = true; setBusy(true);
    try { await fn(); } catch (e) { onErr(e); }
    busyRef.current = false; setBusy(false);
  }
  async function reload() { try { setV(await api("ticket", { id }, "GET")); } catch (e) { onErr(e); } }
  useEffect(() => {
    reload();
    api("catalog", null, "GET").then((c) => { setCatalog(c); setCat(c.cats[0] && c.cats[0].id); }).catch(onErr);
    const t = setInterval(reload, 10000);
    return () => clearInterval(t);
  }, [id]);

  const drafts = v ? v.lines.filter((l) => l.status === "draft") : [];
  const sent = v ? v.lines.filter((l) => l.status === "sent") : [];
  const items = useMemo(() => {
    if (!catalog) return [];
    const s = q.trim().toLowerCase();
    return s ? catalog.items.filter((i) => i.name.toLowerCase().includes(s) || i.id.toLowerCase() === s) : catalog.items.filter((i) => i.cat === cat);
  }, [catalog, cat, q]);

  if (!v) return <div className="pos-center">Φόρτωση…</div>;
  const draftQty = drafts.reduce((a, l) => a + l.qty, 0);
  const draftSum = drafts.reduce((a, l) => a + l.qty * l.price_cents, 0);

  const addNow = (it, extras) => run(async () => { setV(await api("add", { ticket_id: id, item_id: it.id, extras })); say(`+1 ${it.name}`); });
  const add = (it) => ((it.extras || []).length ? setSheet({ k: "extras", it, pick: {} }) : addNow(it));
  const setDraft = (l, qty, notes) => run(async () => setV(await api("draft", { ticket_id: id, line_id: l.id, qty, notes })));
  const send = () => run(async () => { const r = await api("send", { ticket_id: id }); setV(r.view); setSheet(null); say("Στάλθηκε ✓"); });

  return (
    <div className="pos-page">
      <header className="pos-top">
        <button className="pos-ghost" onClick={onBack}>‹ Τραπέζια</button>
        <div style={{ textAlign: "right" }}><b>{v.ticket.table_name}</b><div className="pos-sub">Υπόλοιπο {eur(v.due)}</div></div>
      </header>
      <div className="pos-tabs two">
        <button className={view === "menu" ? "on" : ""} onClick={() => setView("menu")}>Παραγγελία</button>
        <button className={view === "bill" ? "on" : ""} onClick={() => setView("bill")}>Λογαριασμός ({sent.reduce((a, l) => a + l.qty - l.paid_qty - l.comp_qty, 0)})</button>
      </div>

      {view === "menu" && (
        <>
          <div className="pos-search"><input placeholder="🔍 Αναζήτηση ή κωδικός…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {!q && catalog && (
            <div className="pos-cats">{catalog.cats.map((c) => <button key={c.id} className={cat === c.id ? "on" : ""} onClick={() => setCat(c.id)}>{c.name}</button>)}</div>
          )}
          <div className="pos-items">
            {items.map((it) => {
              const inDraft = drafts.filter((l) => l.item_id === it.id).reduce((a, l) => a + l.qty, 0);
              return (
                <button key={it.id} className="pos-item" onClick={() => add(it)} disabled={busy}>
                  <span className="in">{it.name}{(it.extras || []).length > 0 && <span className="xmark"> ＋</span>}</span>
                  <span className="ip">{eur(it.price)}</span>
                  {inDraft > 0 && <span className="badge">{inDraft}</span>}
                </button>
              );
            })}
            {!items.length && <div className="pos-empty">Τίποτα εδώ.</div>}
          </div>
          <div className="pos-bar">
            <button className="pos-btn big" disabled={!draftQty} onClick={() => setSheet({ k: "drafts" })}>
              {draftQty ? `Έλεγχος & αποστολή · ${draftQty} τμχ · ${eur(draftSum)}` : "Πάτα είδη για να τα προσθέσεις"}
            </button>
          </div>
        </>
      )}

      {view === "bill" && (
        <>
          <div className="pos-bill">
            {v.rounds.filter((r) => r.status === "sent").map((r, i) => {
              const ls = sent.filter((l) => l.round_id === r.id);
              if (!ls.length) return null;
              return (
                <div key={r.id} className="pos-round">
                  <div className="rh">Γύρος {i + 1} · {new Date(r.sent_at).toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit" })} · {r.waiter}</div>
                  {ls.map((l) => {
                    const left = l.qty - l.paid_qty - l.comp_qty;
                    return (
                      <div key={l.id} className={"pos-line" + (left === 0 ? " paid" : "")}>
                        <div className="ln"><b>{l.qty}×</b> {l.name}{(l.extras || []).length > 0 && <div className="lext">+ {l.extras.map((e) => e.name).join(", ")}</div>}{l.notes && <div className="lnote">📝 {l.notes}</div>}{l.paid_qty > 0 && <div className="lpaid">πληρωμένα {l.paid_qty}</div>}</div>
                        <div className="lp">{eur(l.qty * l.price_cents)}</div>
                        {left > 0 && <button className="pos-mini" onClick={() => setSheet({ k: "cancel", line: l, qty: 1, reason: "" })}>−</button>}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {!sent.length && <div className="pos-empty">Δεν έχει σταλεί τίποτα ακόμα.</div>}
            {v.receipts.length > 0 && (
              <div className="pos-round">
                <div className="rh">Αποδείξεις</div>
                {v.receipts.map((r) => (
                  <div key={r.id} className="pos-line"><div className="ln">{r.payment === "card" ? "💳" : "💶"} Απόδειξη {r.receipt_num || ""}{r.verified === false && <div className="lerr">⚠ ΔΕΝ επιβεβαιώθηκε το κλείσιμο δελτίων</div>}</div><div className="lp">{eur(r.total_cents)}</div></div>
                ))}
              </div>
            )}
          </div>
          <div className="pos-bar">
            {v.due > 0
              ? <button className="pos-btn big pay" onClick={() => setSheet({ k: "pay", sel: {}, payment: "cash" })}>Πληρωμή · {eur(v.due)}</button>
              : !sent.length && !drafts.length
                ? <button className="pos-btn big ghost" onClick={() => run(async () => { await api("void", { ticket_id: id }); onBack(); })}>Άδειο τραπέζι — κλείσιμο</button>
                : <button className="pos-btn big ghost" disabled>Εξοφλημένο</button>}
          </div>
        </>
      )}

      {sheet && sheet.k === "drafts" && (
        <Sheet title={`Νέος γύρος · ${v.ticket.table_name}`} onClose={() => setSheet(null)}>
          {drafts.map((l) => (
            <div key={l.id} className="pos-dline">
              <div className="dn">{l.name}{(l.extras || []).length > 0 && <div className="lext">+ {l.extras.map((e) => e.name).join(", ")}</div>}<div className="ip">{eur(l.price_cents)}</div>
                <input className="dnote" placeholder="σχόλιο (π.χ. χωρίς κρεμμύδι)" defaultValue={l.notes || ""} onBlur={(e) => { if ((e.target.value || "") !== (l.notes || "")) setDraft(l, undefined, e.target.value); }} />
              </div>
              <div className="pos-step">
                <button onClick={() => setDraft(l, l.qty - 1)} disabled={busy}>−</button><b>{l.qty}</b><button onClick={() => setDraft(l, l.qty + 1)} disabled={busy}>+</button>
              </div>
            </div>
          ))}
          <div className="pos-sum">Σύνολο γύρου <b>{eur(draftSum)}</b></div>
          <button className="pos-btn big" disabled={busy || !drafts.length} onClick={send}>{busy ? "Αποστολή…" : "Αποστολή στην κουζίνα"}</button>
        </Sheet>
      )}

      {sheet && sheet.k === "cancel" && (() => {
        const l = sheet.line, max = l.qty - l.paid_qty - l.comp_qty;
        return (
          <Sheet title={`Ακύρωση · ${l.name}`} onClose={() => setSheet(null)}>
            <div className="pos-row">Ποσότητα
              <div className="pos-step"><button onClick={() => setSheet({ ...sheet, qty: Math.max(1, sheet.qty - 1) })}>−</button><b>{sheet.qty}</b><button onClick={() => setSheet({ ...sheet, qty: Math.min(max, sheet.qty + 1) })}>+</button></div>
            </div>
            <div className="pos-sub" style={{ margin: "10px 0 6px" }}>Λόγος (υποχρεωτικό)</div>
            <div className="pos-chips">{REASONS.map((r) => <button key={r} className={sheet.reason === r ? "on" : ""} onClick={() => setSheet({ ...sheet, reason: r })}>{r}</button>)}</div>
            <input className="dnote" placeholder="ή γράψε λόγο…" value={REASONS.includes(sheet.reason) ? "" : sheet.reason} onChange={(e) => setSheet({ ...sheet, reason: e.target.value })} />
            <div className="pos-hint">Το δελτίο του γύρου ακυρώνεται και ξαναβγαίνει με τα υπόλοιπα. Στην κουζίνα τυπώνεται μόνο η ακύρωση.</div>
            <button className="pos-btn big danger" disabled={busy || !sheet.reason.trim()} onClick={() => run(async () => { setV(await api("cancel", { ticket_id: id, line_id: l.id, qty: sheet.qty, reason: sheet.reason })); setSheet(null); say("Ακυρώθηκε"); })}>
              {busy ? "…" : `Ακύρωση ${sheet.qty} τμχ`}
            </button>
          </Sheet>
        );
      })()}

      {sheet && sheet.k === "extras" && (() => {
        const it = sheet.it;
        const gs = (it.extras || []).map((gid) => catalog.groups.find((g) => g.id === gid)).filter(Boolean);
        const sel = sheet.pick;
        const toggle = (g, o) => {
          const cur = sel[g.id] || [];
          const next = cur.includes(o.id) ? cur.filter((x) => x !== o.id) : g.multi ? [...cur, o.id] : [o.id];
          setSheet({ ...sheet, pick: { ...sel, [g.id]: next } });
        };
        const missing = gs.filter((g) => g.required && !(sel[g.id] || []).length);
        const extra = gs.reduce((a, g) => a + (sel[g.id] || []).reduce((b, oid) => b + ((g.options.find((o) => o.id === oid) || {}).price_cents || 0), 0), 0);
        return (
          <Sheet title={it.name} onClose={() => setSheet(null)}>
            {gs.map((g) => (
              <div key={g.id} style={{ marginBottom: 6 }}>
                <div className="pos-sub" style={{ margin: "4px 0 6px" }}>{g.name}{g.required ? " · υποχρεωτικό" : ""}{g.multi ? " · πολλές επιλογές" : ""}</div>
                <div className="pos-chips">
                  {g.options.map((o) => (
                    <button key={o.id} className={(sel[g.id] || []).includes(o.id) ? "on" : ""} onClick={() => toggle(g, o)}>
                      {o.name}{o.price_cents ? ` +${eur(o.price_cents)}` : ""}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <button className="pos-btn big" disabled={busy || missing.length > 0} onClick={() => {
              const extras = Object.entries(sel).flatMap(([group, ids]) => ids.map((option) => ({ group, option })));
              setSheet(null); addNow(it, extras);
            }}>{missing.length ? `Διάλεξε: ${missing.map((g) => g.name).join(", ")}` : `Προσθήκη · ${eur(it.price + extra)}`}</button>
          </Sheet>
        );
      })()}

      {sheet && sheet.k === "pay" && (() => {
        const open = sent.filter((l) => l.qty - l.paid_qty - l.comp_qty > 0);
        const partial = Object.values(sheet.sel).some((x) => x > 0);
        const amount = partial ? open.reduce((a, l) => a + (sheet.sel[l.id] || 0) * l.price_cents, 0) : v.due;
        const setSel = (l, n) => setSheet({ ...sheet, sel: { ...sheet.sel, [l.id]: Math.max(0, Math.min(l.qty - l.paid_qty - l.comp_qty, n)) } });
        async function doPay() {
          const body = partial
            ? { ticket_id: id, payment: sheet.payment, sel: open.filter((l) => sheet.sel[l.id] > 0).map((l) => ({ line_id: l.id, qty: sheet.sel[l.id] })) }
            : { ticket_id: id, payment: sheet.payment, all: true };
          const r = await api("pay", body);
          if (!r.verified) say("⚠ Η απόδειξη βγήκε αλλά δεν επιβεβαιώθηκε το κλείσιμο δελτίων — ενημέρωσε τον διαχειριστή.", true);
          else say(`Απόδειξη ${eur(r.total)} ✓`);
          setSheet(null);
          if (r.closed) onBack(); else setV(r.view);
        }
        return (
          <Sheet title="Πληρωμή" onClose={() => setSheet(null)}>
            <div className="pos-sub" style={{ marginBottom: 6 }}>Όλο τον λογαριασμό ή διάλεξε τι πληρώνει (π.χ. 1 από τις 4 Coca Cola):</div>
            {open.map((l) => {
              const left = l.qty - l.paid_qty - l.comp_qty;
              return (
                <div key={l.id} className="pos-dline">
                  <div className="dn">{l.name}{(l.extras || []).length > 0 && <div className="lext">+ {l.extras.map((e) => e.name).join(", ")}</div>}<div className="ip">{eur(l.price_cents)} · απομένουν {left}</div></div>
                  <div className="pos-step"><button onClick={() => setSel(l, (sheet.sel[l.id] || 0) - 1)}>−</button><b>{sheet.sel[l.id] || 0}</b><button onClick={() => setSel(l, (sheet.sel[l.id] || 0) + 1)}>+</button></div>
                </div>
              );
            })}
            <div className="pos-chips" style={{ margin: "12px 0" }}>
              <button className={sheet.payment === "cash" ? "on" : ""} onClick={() => setSheet({ ...sheet, payment: "cash" })}>💶 Μετρητά</button>
              <button className={sheet.payment === "card" ? "on" : ""} onClick={() => setSheet({ ...sheet, payment: "card" })}>💳 Κάρτα</button>
            </div>
            <button className="pos-btn big pay" disabled={busy || amount <= 0} onClick={() => run(doPay)}>
              {busy ? "Έκδοση απόδειξης…" : `${partial ? "Μερική πληρωμή" : "Εξόφληση"} · ${eur(amount)}`}
            </button>
          </Sheet>
        );
      })()}
    </div>
  );
}

function Sheet({ title, children, onClose }) {
  return (
    <div className="pos-sheet-back" onClick={onClose}>
      <div className="pos-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sh"><b>{title}</b><button className="pos-ghost" onClick={onClose}>✕</button></div>
        <div className="sb">{children}</div>
      </div>
    </div>
  );
}

const CSS = `
.pos{--bg:#0f1512;--card:#18211c;--line:#26332b;--txt:#eef3ef;--mute:#9db0a4;--acc:#2f9e5f;--rose:#c0807b;--bad:#e5484d;--warn:#f5a524;
  min-height:100dvh;background:var(--bg);color:var(--txt);font:16px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;-webkit-tap-highlight-color:transparent}
.pos *{box-sizing:border-box} .pos button{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation}
.pos-center{min-height:100dvh;display:flex;align-items:center;justify-content:center;color:var(--mute)}
.pos-login{max-width:360px;margin:0 auto;min-height:100dvh;display:flex;flex-direction:column;justify-content:center;gap:12px;padding:24px}
.pos-logo{font-weight:900;font-size:26px;letter-spacing:1px;text-align:center;margin-bottom:12px} .pos-logo small{color:var(--acc);font-size:14px;vertical-align:middle}
.pos-login input,.pos-search input,.dnote{width:100%;background:var(--card);border:1px solid var(--line);color:var(--txt);border-radius:12px;padding:14px;font-size:16px}
.pos-err,.lerr{color:var(--bad);font-size:14px} .pos-hint{color:var(--mute);font-size:13px;text-align:center;margin:8px 0}
.pos-btn{border:0;border-radius:14px;background:var(--acc);color:#fff;font-weight:800;padding:12px 16px}
.pos-btn.big{width:100%;padding:16px;font-size:17px} .pos-btn:disabled{opacity:.45}
.pos-btn.pay{background:#1f7ae0} .pos-btn.danger{background:var(--bad)} .pos-btn.ghost{background:var(--card);color:var(--mute)}
.pos-ghost{background:transparent;border:1px solid var(--line);border-radius:10px;padding:8px 12px;color:var(--mute)}
.pos-page{display:flex;flex-direction:column;min-height:100dvh;padding-bottom:calc(92px + env(safe-area-inset-bottom))}
.pos-top{position:sticky;top:0;z-index:5;display:flex;justify-content:space-between;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top)) 14px 10px;background:var(--bg);border-bottom:1px solid var(--line)}
.pos-sub{color:var(--mute);font-size:13px}
.pos-tabs{display:flex;gap:8px;padding:10px 14px;overflow-x:auto} .pos-tabs button,.pos-cats button,.pos-chips button{flex:none;background:var(--card);border:1px solid var(--line);border-radius:999px;padding:9px 16px;color:var(--mute);font-weight:700}
.pos-tabs.two button{flex:1;border-radius:12px} .pos-tabs button.on,.pos-cats button.on,.pos-chips button.on{background:var(--acc);border-color:var(--acc);color:#fff}
.pos-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:10px;padding:6px 14px}
.pos-table{aspect-ratio:1;border-radius:16px;border:1px solid var(--line);background:var(--card);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px}
.pos-table .tn{font-weight:900;font-size:18px} .pos-table .tt{font-weight:800;color:#fff} .pos-table .tm{font-size:12px;color:var(--mute)}
.pos-table.busy{background:#3a2a1a;border-color:var(--warn)} .pos-table.busy .tm{color:#f8d6a0}
.pos-search{padding:4px 14px 0} .pos-cats{display:flex;gap:8px;overflow-x:auto;padding:10px 14px}
.pos-items{display:flex;flex-direction:column;gap:6px;padding:4px 14px}
.pos-item{position:relative;display:flex;justify-content:space-between;align-items:center;gap:10px;text-align:left;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 14px;min-height:58px}
.pos-item:active{background:#22312a} .pos-item .in{font-weight:700} .pos-item .ip,.ip{color:var(--mute);font-size:14px;white-space:nowrap}
.xmark{color:#9fd8ff} .badge{position:absolute;top:-6px;left:-6px;background:var(--acc);color:#fff;border-radius:999px;min-width:24px;height:24px;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:900}
.pos-empty{color:var(--mute);text-align:center;padding:30px}
.pos-bar{position:fixed;left:0;right:0;bottom:0;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:linear-gradient(transparent,var(--bg) 30%)}
.pos-bill{padding:6px 14px;display:flex;flex-direction:column;gap:12px}
.pos-round{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:8px 12px}
.pos-round .rh{color:var(--mute);font-size:12.5px;padding:4px 0 6px;border-bottom:1px solid var(--line)}
.pos-line{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--line)} .pos-line:last-child{border-bottom:0}
.pos-line .ln{flex:1} .pos-line .lp{white-space:nowrap;font-weight:700} .pos-line.paid{opacity:.5}
.lnote{color:#f8d6a0;font-size:13px} .lext{color:#9fd8ff;font-size:13px;font-weight:600} .lpaid{color:#7fd1a1;font-size:12.5px}
.pos-mini{width:40px;height:40px;border-radius:12px;border:1px solid var(--line);background:#2a1d1d;color:#ffb4b4;font-size:22px;font-weight:900}
.pos-sheet-back{position:fixed;inset:0;z-index:20;background:rgba(0,0,0,.6);display:flex;align-items:flex-end}
.pos-sheet{width:100%;max-height:88dvh;display:flex;flex-direction:column;background:#141c17;border-radius:20px 20px 0 0;border-top:1px solid var(--line)}
.pos-sheet .sh{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid var(--line)}
.pos-sheet .sb{overflow:auto;padding:12px 16px calc(16px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:8px}
.pos-dline{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)} .pos-dline .dn{flex:1;font-weight:700}
.dnote{margin-top:6px;padding:10px;font-size:14px}
.pos-step{display:flex;align-items:center;gap:10px} .pos-step button{width:42px;height:42px;border-radius:12px;border:1px solid var(--line);background:var(--card);font-size:22px;font-weight:900} .pos-step b{min-width:22px;text-align:center;font-size:18px}
.pos-row{display:flex;justify-content:space-between;align-items:center}
.pos-sum{display:flex;justify-content:space-between;padding:10px 0;font-size:17px}
.pos-chips{display:flex;flex-wrap:wrap;gap:8px}
.pos-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(96px + env(safe-area-inset-bottom));z-index:30;background:#22312a;border:1px solid var(--acc);color:#fff;padding:10px 16px;border-radius:12px;font-weight:700;max-width:92vw;text-align:center}
.pos-toast.bad{border-color:var(--bad);background:#3a1c1c}
`;
