import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Card, toast } from "./ui";
const Floor3D = dynamic(() => import("./Floor3D"), { ssr: false, loading: () => <div style={{ padding: 30, textAlign: "center", color: "#6b7280" }}>Φόρτωση 3D…</div> });
import { TableShape, DecorShape, FloorBase, TABLE_PRESETS, DECOR, SHAPES, ZONE_COLORS, FLOORS, FINISHES } from "../../lib/floorDraw";

// Σχεδιαστής πλάνου τραπεζιών: χώροι, τραπέζια (σχήματα/θέσεις), διακοσμητικά. Κοινό με Κρατήσεις & POS.
const SNAP = 10;
const snap = (v) => Math.round(v / SNAP) * SNAP;
const clone = (x) => JSON.parse(JSON.stringify(x));
const uid = () => "d" + Math.random().toString(36).slice(2, 9);
const inp = { padding: "7px 9px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 14, width: "100%", boxSizing: "border-box", background: "#fff", color: "#111827" };

export default function FloorPlan() {
  const [st, setSt] = useState(null); // { areas, tables }
  const [orig, setOrig] = useState("");
  const [cur, setCur] = useState(null);
  const [sel, setSel] = useState(null); // "t:id" | "d:id"
  const [busy, setBusy] = useState(false);
  const [show3d, setShow3d] = useState(false);
  const hist = useRef([]);
  const svgRef = useRef(null);
  const drag = useRef(null);
  let tmp = useRef(-1);

  async function load() {
    const j = await (await fetch("/api/admin/floor")).json();
    if (j.error) return toast(j.error, "bad");
    const d = { capacity_manual: j.capacity_manual, max_covers: j.max_covers, areas: j.areas.map((a) => ({ ...a, decor: (a.decor || []).map((x) => ({ ...x, id: x.id || uid() })) })), tables: j.tables.map((t) => ({ ...t, x: t.x ?? 100, y: t.y ?? 100 })) };
    if (!d.areas.length) d.areas.push({ id: tmp.current--, name: "Σάλα", sort: 1, width: 1000, height: 700, decor: [] });
    setSt(d); setOrig(JSON.stringify(d)); setCur((c) => (d.areas.some((a) => a.id === c) ? c : d.areas[0].id)); setSel(null); hist.current = [];
  }
  useEffect(() => { load(); }, []);
  const dirty = st && JSON.stringify(st) !== orig;
  useEffect(() => {
    const h = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const checkpoint = () => { hist.current.push(JSON.stringify(st)); if (hist.current.length > 60) hist.current.shift(); };
  const undo = () => { const p = hist.current.pop(); if (p) { setSt(JSON.parse(p)); setSel(null); } };
  const area = st && (st.areas.find((a) => a.id === cur) || st.areas[0]);
  const aTables = st && area ? st.tables.filter((t) => t.area_id === area.id) : [];
  const selObj = (() => {
    if (!sel || !st || !area) return null;
    const [k, id] = [sel[0], sel.slice(2)];
    if (k === "t") { const o = st.tables.find((t) => String(t.id) === id); return o ? { kind: "table", o } : null; }
    const o = (area.decor || []).find((d) => d.id === id); return o ? { kind: "decor", o } : null;
  })();
  const upd = (fn, cp = true) => { if (cp) checkpoint(); setSt((s) => { const n = clone(s); fn(n); return n; }); };
  const updSel = (patch, cp = true) => upd((n) => {
    if (!selObj) return;
    if (selObj.kind === "table") Object.assign(n.tables.find((t) => t.id === selObj.o.id), patch);
    else Object.assign(n.areas.find((a) => a.id === area.id).decor.find((d) => d.id === selObj.o.id), patch);
  }, cp);

  // κενή θέση στον χώρο
  function freeSpot(w, h) {
    const W = area.width, H = area.height;
    for (let y = 70; y < H - 40; y += 40) for (let x = 70; x < W - 40; x += 40) {
      if (!aTables.some((t) => Math.abs(t.x - x) < (t.w + w) / 2 + 30 && Math.abs(t.y - y) < (t.h + h) / 2 + 30)) return { x: snap(x), y: snap(y) };
    }
    return { x: snap(W / 2), y: snap(H / 2) };
  }
  function nextName() {
    const norm = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
    const pre = norm(area.name);
    const all = new Set(st.tables.map((t) => norm(t.name)));
    const nums = st.tables.map((t) => { const n = norm(t.name), m = n.match(/(\d+)$/); return n.startsWith(pre) && m ? +m[1] : 0; });
    let k = Math.max(0, ...nums) + 1;
    while (all.has((pre ? pre + " " : "") + k)) k++;
    return (pre ? pre + " " : "") + k;
  }

  function addTable(p) {
    const pos = freeSpot(p.w, p.h);
    const t = { id: tmp.current--, name: nextName(), area_id: area.id, seats: p.seats, active: true, sort: 999, x: pos.x, y: pos.y, w: p.w, h: p.h, shape: p.shape, rot: 0, finish: p.finish || "none" };
    upd((n) => n.tables.push(t)); setSel("t:" + t.id);
  }
  function addDecor(k) {
    const def = DECOR[k];
    const d = { id: uid(), type: k, x: snap(area.width / 2), y: snap(area.height / 2), w: def.w, h: def.h, rot: 0, ...(def.text != null ? { text: def.text } : {}), ...(def.color ? { color: def.color } : {}) };
    upd((n) => n.areas.find((a) => a.id === area.id).decor.push(d)); setSel("d:" + d.id);
  }
  function del() {
    if (!selObj) return;
    upd((n) => {
      if (selObj.kind === "table") n.tables = n.tables.filter((t) => t.id !== selObj.o.id);
      else { const a = n.areas.find((x) => x.id === area.id); a.decor = a.decor.filter((d) => d.id !== selObj.o.id); }
    });
    setSel(null);
  }
  function dup() {
    if (!selObj) return;
    if (selObj.kind === "table") { const t = { ...clone(selObj.o), id: tmp.current--, name: nextName(), x: selObj.o.x + 30, y: selObj.o.y + 30 }; upd((n) => n.tables.push(t)); setSel("t:" + t.id); }
    else { const d = { ...clone(selObj.o), id: uid(), x: selObj.o.x + 30, y: selObj.o.y + 30 }; upd((n) => n.areas.find((a) => a.id === area.id).decor.push(d)); setSel("d:" + d.id); }
  }
  useEffect(() => {
    const k = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || "")) return;
      if ((e.key === "Delete" || e.key === "Backspace") && selObj) { e.preventDefault(); del(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && selObj) { e.preventDefault(); dup(); }
      else if (selObj && e.key.startsWith("Arrow")) {
        e.preventDefault(); const s = e.shiftKey ? 20 : 2;
        updSel({ x: selObj.o.x + (e.key === "ArrowRight" ? s : e.key === "ArrowLeft" ? -s : 0), y: selObj.o.y + (e.key === "ArrowDown" ? s : e.key === "ArrowUp" ? -s : 0) });
      }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });

  // σύρσιμο / αλλαγή μεγέθους
  const pt = (e) => { const svg = svgRef.current; const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
  function startDrag(e, key, mode) {
    e.stopPropagation(); e.preventDefault();
    setSel(key);
    const [k, id] = [key[0], key.slice(2)];
    const o = k === "t" ? st.tables.find((t) => String(t.id) === id) : area.decor.find((d) => d.id === id);
    const p = pt(e);
    checkpoint();
    drag.current = { key, k, id, mode, sx: p.x, sy: p.y, ox: o.x, oy: o.y, ow: o.w, oh: o.h, square: k === "d" && DECOR[o.type] && DECOR[o.type].square };
    e.currentTarget.ownerSVGElement && e.currentTarget.ownerSVGElement.setPointerCapture && svgRef.current.setPointerCapture(e.pointerId);
  }
  function onMove(e) {
    const d = drag.current; if (!d) return;
    const p = pt(e), dx = p.x - d.sx, dy = p.y - d.sy;
    setSt((s) => {
      const n = { ...s, tables: s.tables, areas: s.areas };
      const apply = (o) => {
        if (d.mode === "move") { o.x = snap(d.ox + dx); o.y = snap(d.oy + dy); }
        else { o.w = Math.max(20, snap(d.ow + dx * 2)); o.h = d.square ? o.w : Math.max(6, snap(d.oh + dy * 2)); }
      };
      if (d.k === "t") n.tables = s.tables.map((t) => (String(t.id) === d.id ? (apply((t = { ...t })), t) : t));
      else n.areas = s.areas.map((a) => (a.id !== area.id ? a : { ...a, decor: a.decor.map((x) => (x.id === d.id ? (apply((x = { ...x })), x) : x)) }));
      return n;
    });
  }
  const endDrag = () => { drag.current = null; };

  async function save() {
    setBusy(true);
    try {
      const r = await fetch("/api/admin/floor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(st) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Απέτυχε");
      toast("✓ Το πλάνο αποθηκεύτηκε" + (j.notes && j.notes.length ? " · " + j.notes.join(" · ") : ""));
      await load();
    } catch (e) { toast(e.message, "bad"); }
    setBusy(false);
  }

  if (!st || !area) return <Card title="Πλάνο τραπεζιών">Φόρτωση…</Card>;
  const pal = { display: "flex", alignItems: "center", gap: 6, width: "100%", padding: "6px 8px", borderRadius: 8, border: "1px solid #e2e8f0", background: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", textAlign: "left", color: "#111827" };
  const o = selObj && selObj.o;
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {st.areas.map((a) => <button key={a.id} className={"adm-btn sm " + (a.id === area.id ? "" : "ghost")} onClick={() => { setCur(a.id); setSel(null); }}>{a.name} <span style={{ opacity: 0.6 }}>({st.tables.filter((t) => t.area_id === a.id).length})</span></button>)}
        <button className="adm-btn ghost sm" onClick={() => { const a = { id: tmp.current--, name: "Χώρος " + (st.areas.length + 1), sort: st.areas.length + 1, width: 1000, height: 700, decor: [] }; upd((n) => n.areas.push(a)); setCur(a.id); setSel(null); }}>+ Χώρος</button>
        <span style={{ flex: 1 }} />
        <button className={"adm-btn sm" + (show3d ? "" : " ghost")} onClick={() => setShow3d((x) => !x)} title="Τρισδιάστατη απεικόνιση του χώρου">{show3d ? "✏️ Επεξεργασία" : "🧊 3D"}</button>
        <button className="adm-btn ghost sm" disabled={!hist.current.length} onClick={undo}>↶ Αναίρεση</button>
        <button className="adm-btn ghost sm" disabled={!dirty || busy} onClick={() => { if (window.confirm("Απόρριψη αλλαγών;")) load(); }}>Ακύρωση</button>
        <button className="adm-btn sm" disabled={!dirty || busy} onClick={save} style={{ background: dirty ? "#15803d" : undefined }}>{busy ? "…" : "💾 Αποθήκευση"}</button>
      </div>

      <style>{`.fp-wrap{display:grid;gap:10px;align-items:start;grid-template-columns:minmax(150px,1fr) minmax(200px,1.3fr);grid-template-areas:"cv cv" "pl pr"}
.fp-wrap>.fp-pl{grid-area:pl}.fp-wrap>.fp-cv{grid-area:cv}.fp-wrap>.fp-pr{grid-area:pr}
@media (min-width:1350px){.fp-wrap{grid-template-columns:170px minmax(0,1fr) 250px;grid-template-areas:"pl cv pr"}}`}</style>
      {show3d && <Floor3D area={area} tables={aTables} onClose={() => setShow3d(false)} />}
      <div className="fp-wrap" style={show3d ? { display: "none" } : undefined}>
        {/* παλέτα */}
        <div className="fp-pl" style={{ display: "grid", gap: 5, background: "#f8fafc", border: "1px solid #e5e7eb", borderTop: "5px solid #15803d", borderRadius: 12, padding: 8, maxHeight: "75vh", overflow: "auto" }}>
          <b style={{ color: "#15803d", fontSize: 13.5 }}>🪑 Τραπέζια</b>
          {TABLE_PRESETS.map((p) => (
            <button key={p.key} style={pal} onClick={() => addTable(p)}>
              <svg width="34" height="26" viewBox={`${-p.w / 2 - 14} ${-p.h / 2 - 14} ${p.w + 28} ${p.h + 28}`}><TableShape t={{ ...p, id: "pal_" + p.key, x: 0, y: 0, name: "" }} finish={p.finish} line1="" /></svg>{p.label}
            </button>
          ))}
          <b style={{ color: "#7c3aed", fontSize: 13.5, marginTop: 6 }}>🧱 Χώρος</b>
          {Object.entries(DECOR).map(([k, d]) => (
            <button key={k} style={pal} onClick={() => addDecor(k)}>
              <svg width="34" height="26" viewBox={`${-Math.max(d.w, d.h) / 2 - 4} ${-Math.max(d.w, d.h) / 2 - 4} ${Math.max(d.w, d.h) + 8} ${Math.max(d.w, d.h) + 8}`}><DecorShape d={{ type: k, x: 0, y: 0, w: d.w, h: d.h, text: "", color: d.color }} /></svg>{d.label}
            </button>
          ))}
        </div>

        {/* καμβάς */}
        <div className="fp-cv" style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: 6, overflow: "auto" }}>
          <svg ref={svgRef} viewBox={`-10 -10 ${area.width + 20} ${area.height + 20}`} style={{ width: "100%", height: "auto", display: "block", touchAction: "none", userSelect: "none" }}
            onPointerMove={onMove} onPointerUp={endDrag} onPointerLeave={endDrag} onPointerDown={() => setSel(null)}>
            <FloorBase area={area} grid />
            {(area.decor || []).filter((d) => d.type === "zone").concat((area.decor || []).filter((d) => d.type !== "zone")).map((d) => (
              <DecorShape key={d.id} d={d} selected={sel === "d:" + d.id} onPointerDown={(e) => startDrag(e, "d:" + d.id, "move")} />
            ))}
            {aTables.map((t) => (
              <TableShape key={t.id} t={t} finish={t.active === false ? null : t.finish} selected={sel === "t:" + t.id} fill={t.active === false ? "#e5e7eb" : t.spare ? "#f1f5f9" : "#ffffff"} stroke={t.spare ? "#94a3b8" : undefined} line2={t.active === false ? "ανενεργό" : t.spare ? "εφεδρ. " + t.seats + "θ." : t.seats + " θ."} onPointerDown={(e) => startDrag(e, "t:" + t.id, "move")} />
            ))}
            {o && (() => { const w = o.w, h = DECOR[o.type] && DECOR[o.type].square ? o.w : o.h; const a = ((+o.rot || 0) * Math.PI) / 180; const hx = o.x + (w / 2) * Math.cos(a) - (h / 2) * Math.sin(a), hy = o.y + (w / 2) * Math.sin(a) + (h / 2) * Math.cos(a);
              return <circle cx={hx} cy={hy} r={10} fill="#2563eb" stroke="#fff" strokeWidth={3} style={{ cursor: "nwse-resize" }} onPointerDown={(e) => startDrag(e, sel, "size")} />; })()}
          </svg>
          <div style={{ fontSize: 12, color: "#6b7280", padding: "4px 6px" }}>Σύρε για μετακίνηση · μπλε λαβή = μέγεθος · Delete = διαγραφή · Ctrl+D = αντίγραφο · Ctrl+Z = αναίρεση · βελάκια = μικρή μετακίνηση</div>
        </div>

        {/* ιδιότητες */}
        <div className="fp-pr" style={{ display: "grid", gap: 8, background: "#f8faff", border: "1px solid #e5e7eb", borderTop: "5px solid #1d4ed8", borderRadius: 12, padding: 10 }}>
          {!o && <>
            <b style={{ color: "#1d4ed8" }}>📐 Χώρος</b>
            <label style={{ fontSize: 12.5, fontWeight: 700 }}>Όνομα<input style={inp} value={area.name} onChange={(e) => upd((n) => { n.areas.find((a) => a.id === area.id).name = e.target.value; }, false)} /></label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <label style={{ fontSize: 12.5, fontWeight: 700 }}>Πλάτος<input style={inp} type="number" step={50} value={area.width} onChange={(e) => upd((n) => { n.areas.find((a) => a.id === area.id).width = +e.target.value || 1000; })} /></label>
              <label style={{ fontSize: 12.5, fontWeight: 700 }}>Βάθος<input style={inp} type="number" step={50} value={area.height} onChange={(e) => upd((n) => { n.areas.find((a) => a.id === area.id).height = +e.target.value || 700; })} /></label>
            </div>
            <div style={{ fontSize: 12, color: "#475569", background: "#fff", border: "1px dashed #cbd5e1", borderRadius: 8, padding: "6px 8px" }}>
              Κλίμακα: 1 μονάδα = 1 εκ. (100 = 1 μέτρο). Μέτρα τον χώρο σε πλακάκια 60×60:
              <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 4 }}>
                <input style={{ ...inp, width: 64 }} type="number" min={3} max={60} placeholder="φάρδος" value={Math.round(area.width / 60)} onChange={(e) => upd((n) => { n.areas.find((a) => a.id === area.id).width = Math.max(5, +e.target.value || 0) * 60; })} />
                × <input style={{ ...inp, width: 64 }} type="number" min={3} max={60} placeholder="βάθος" value={Math.round(area.height / 60)} onChange={(e) => upd((n) => { n.areas.find((a) => a.id === area.id).height = Math.max(5, +e.target.value || 0) * 60; })} />
                πλακάκια = {(area.width / 100).toFixed(1)}×{(area.height / 100).toFixed(1)} μ.
              </div>
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>Δάπεδο (φόντο)</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(64px,1fr))", gap: 6 }}>
              {FLOORS.map(([k, l]) => (
                <button key={k} title={l} onClick={() => upd((n) => { n.areas.find((a) => a.id === area.id).floor = k; })}
                  style={{ padding: 3, borderRadius: 9, border: (area.floor || "plain") === k ? "3px solid #2563eb" : "1px solid #cbd5e1", background: "#fff", cursor: "pointer", display: "grid", gap: 2, justifyItems: "center" }}>
                  <svg width="54" height="34" viewBox="0 0 160 100"><FloorBase area={{ id: "sw", width: 160, height: 100 }} floor={k} /></svg>
                  <span style={{ fontSize: 10.5, lineHeight: 1.1, color: "#111827", textAlign: "center" }}>{l}</span>
                </button>
              ))}
            </div>
            <div style={{ fontSize: 12.5, color: "#475569" }}>{aTables.filter((t) => !t.spare).length} τραπέζια · {aTables.reduce((s, t) => s + (t.active === false || t.spare ? 0 : +t.seats || 0), 0)} θέσεις{aTables.some((t) => t.spare) ? ` · +${aTables.filter((t) => t.spare).length} εφεδρικά` : ""}</div>
            <div style={{ fontSize: 12.5, color: "#475569" }}>Χωρητικότητα κρατήσεων (όλοι οι χώροι): <b>{st.tables.reduce((s, t) => s + (t.active === false || t.spare ? 0 : +t.seats || 0), 0)}</b> άτομα{st.capacity_manual ? " — έχεις βάλει χειροκίνητα " + st.max_covers : ""}</div>
            <button className="adm-btn danger sm" disabled={st.areas.length < 2} onClick={() => { if (!window.confirm(`Διαγραφή του χώρου «${area.name}»${aTables.length ? " και των " + aTables.length + " τραπεζιών του" : ""};`)) return; upd((n) => { n.tables = n.tables.filter((t) => t.area_id !== area.id); n.areas = n.areas.filter((a) => a.id !== area.id); }); setCur(st.areas.find((a) => a.id !== area.id).id); }}>Διαγραφή χώρου</button>
            <div style={{ fontSize: 12, color: "#6b7280" }}>Πάτα ένα τραπέζι ή στοιχείο για να το αλλάξεις.</div>
          </>}
          {o && selObj.kind === "table" && <>
            <b style={{ color: "#1d4ed8" }}>🪑 Τραπέζι {o.name}</b>
            <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 6 }}>
              <label style={{ fontSize: 12.5, fontWeight: 700 }}>Όνομα<input style={inp} value={o.name} onChange={(e) => updSel({ name: e.target.value }, false)} /></label>
              <label style={{ fontSize: 12.5, fontWeight: 700 }}>Θέσεις<input style={inp} type="number" min={1} max={40} value={o.seats} onChange={(e) => updSel({ seats: Math.max(1, +e.target.value || 1) })} /></label>
            </div>
            <label style={{ fontSize: 12.5, fontWeight: 700 }}>Σχήμα
              <select style={inp} value={o.shape || "rect"} onChange={(e) => updSel({ shape: e.target.value, ...(e.target.value === "stool" ? { seats: 1, w: 40, h: 40 } : {}) })}>{SHAPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <label style={{ fontSize: 12.5, fontWeight: 700 }}>Πλάτος<input style={inp} type="number" step={10} value={o.w} onChange={(e) => updSel({ w: Math.max(24, +e.target.value || 80) })} /></label>
              <label style={{ fontSize: 12.5, fontWeight: 700 }}>Μήκος<input style={inp} type="number" step={10} value={o.h} onChange={(e) => updSel({ h: Math.max(24, +e.target.value || 80) })} /></label>
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>Σχέδιο / χρώμα</div>
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              {FINISHES.map(([k, l]) => (
                <button key={k} title={l} onClick={() => updSel({ finish: k })} style={{ padding: 0, width: 34, height: 34, borderRadius: 8, border: (o.finish || "none") === k ? "3px solid #2563eb" : "1px solid #cbd5e1", background: "#fff", cursor: "pointer" }}>
                  <svg width="28" height="28" viewBox="-20 -20 40 40"><TableShape t={{ id: "sw_" + k, x: 0, y: 0, w: 34, h: 34, shape: k === "barrel" ? "round" : "rect", seats: 0, finish: k, name: "" }} finish={k} line1="" sw={1} /></svg>
                </button>
              ))}
            </div>
            <div style={{ fontSize: 11.5, color: "#6b7280", marginTop: -4 }}>{(FINISHES.find(([k]) => k === (o.finish || "none")) || [])[1]}</div>
            <label style={{ fontSize: 12.5, fontWeight: 700 }}>Χώρος
              <select style={inp} value={o.area_id} onChange={(e) => { const id = +e.target.value; updSel({ area_id: id }); setCur(id); }}>{st.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            </label>
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={o.active !== false} onChange={(e) => updSel({ active: e.target.checked })} /> Ενεργό (κρατήσεις & POS)</label>
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={!!o.spare} onChange={(e) => updSel({ spare: e.target.checked })} /> Εφεδρικό — δεν μετράει στη χωρητικότητα</label>
          </>}
          {o && selObj.kind === "decor" && <>
            <b style={{ color: "#7c3aed" }}>🧱 {DECOR[o.type] ? DECOR[o.type].label : o.type}</b>
            {o.text != null && <label style={{ fontSize: 12.5, fontWeight: 700 }}>Κείμενο<input style={inp} value={o.text} onChange={(e) => updSel({ text: e.target.value }, false)} /></label>}
            {o.type === "zone" && <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{Object.entries(ZONE_COLORS).map(([k, [l, c]]) => <button key={k} title={l} onClick={() => updSel({ color: k })} style={{ width: 28, height: 28, borderRadius: 8, background: c, border: o.color === k ? "3px solid #2563eb" : "1px solid #cbd5e1" }} />)}</div>}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <label style={{ fontSize: 12.5, fontWeight: 700 }}>Πλάτος<input style={inp} type="number" step={10} value={o.w} onChange={(e) => updSel(DECOR[o.type] && DECOR[o.type].square ? { w: +e.target.value || 20, h: +e.target.value || 20 } : { w: +e.target.value || 20 })} /></label>
              {!(DECOR[o.type] && DECOR[o.type].square) && <label style={{ fontSize: 12.5, fontWeight: 700 }}>{o.type === "label" ? "Γράμματα" : "Πάχος/Μήκος"}<input style={inp} type="number" step={2} value={o.h} onChange={(e) => updSel({ h: +e.target.value || 6 })} /></label>}
            </div>
          </>}
          {o && <>
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <button className="adm-btn ghost sm" onClick={() => updSel({ rot: (((+o.rot || 0) - 45) % 360 + 360) % 360 })}>↺ 45°</button>
              <button className="adm-btn ghost sm" onClick={() => updSel({ rot: ((+o.rot || 0) + 90) % 360 })}>↻ 90°</button>
              <button className="adm-btn ghost sm" onClick={() => updSel({ rot: 0 })}>0°</button>
              <span style={{ fontSize: 12.5, color: "#6b7280" }}>{+o.rot || 0}°</span>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="adm-btn ghost sm" onClick={dup}>⧉ Αντίγραφο</button>
              <button className="adm-btn danger sm" onClick={del}>🗑 Διαγραφή</button>
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}
