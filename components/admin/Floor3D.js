// 3D απεικόνιση χώρου (back office → Πλάνο → 🧊 3D). Χτίζεται από τα ίδια δεδομένα με την κάτοψη:
// res_areas (width/height/floor/decor) + res_tables (x,y = κέντρο, w,h, shape, rot, seats, finish). 1 μονάδα = 1 εκ.
import { useEffect, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FloorBase, DecorShape, FINISHES, ZONE_COLORS } from "../../lib/floorDraw";

const FIN = Object.fromEntries(FINISHES.map(([k, , c]) => [k, c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// θέσεις καρεκλών (ίδια λογική με την κάτοψη): [x, y, γωνία προς το τραπέζι]
function chairSpots(t) {
  const n = clamp(+t.seats || 0, 0, 24), w = +t.w || 80, h = +t.h || 80, out = [];
  if (!n || t.shape === "stool") return out;
  const gap = 26;
  if (t.shape === "round" || t.shape === "oval") {
    const rx = w / 2 + gap, ry = h / 2 + gap;
    for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; out.push([Math.cos(a) * rx, Math.sin(a) * ry]); }
    return out;
  }
  const horiz = w >= h, L = horiz ? w : h, T = horiz ? h : w;
  const P = (u, v) => out.push(horiz ? [u, v] : [v, u]);
  if (t.shape === "booth") {
    const m = n - Math.ceil(n / 2);
    for (let i = 0; i < m; i++) P(-L / 2 + (L * (i + 0.5)) / m, T / 2 + gap);
    return out;
  }
  const ends = n >= 6 ? 2 : n === 5 ? 1 : 0, r = n - ends, a = Math.ceil(r / 2), b = Math.floor(r / 2);
  for (let i = 0; i < a; i++) P(-L / 2 + (L * (i + 0.5)) / a, -T / 2 - gap);
  for (let i = 0; i < b; i++) P(-L / 2 + (L * (i + 0.5)) / b, T / 2 + gap);
  if (ends >= 1) P(-L / 2 - gap, 0);
  if (ends >= 2) P(L / 2 + gap, 0);
  return out;
}

// δάπεδο: η κάτοψη (μοτίβο δαπέδου + ζώνες/χαλιά + κείμενα) ως εικόνα
function floorSvg(area) {
  const W = area.width || 1000, H = area.height || 700;
  const flat = (area.decor || []).filter((d) => d.type === "zone" || d.type === "label");
  const inner = renderToStaticMarkup(<g><FloorBase area={area} />{flat.map((d, i) => <DecorShape key={i} d={d} />)}</g>);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${inner}</svg>`;
}

export default function Floor3D({ area, tables, status, onClose, onPick, pos }) {
  const box = useRef(null);
  const [err, setErr] = useState(null);
  const [view, setView] = useState("persp"); // persp | top | walk
  const api = useRef({});
  const pickRef = useRef(onPick); pickRef.current = onPick;
  const key = JSON.stringify({ a: [area.id, area.width, area.height, area.floor, area.decor], t: tables.map((t) => [t.id, t.name, t.x, t.y, t.w, t.h, t.rot, t.shape, t.seats, t.finish, status ? status(t) : 0]) });

  useEffect(() => {
    let alive = true, raf = 0, cleanup = () => {};
    (async () => {
      try {
        const THREE = await import("three");
        const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
        if (!alive || !box.current) return;
        const el = box.current;
        const W = area.width || 1000, H = area.height || 700;
        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
        renderer.setSize(el.clientWidth, el.clientHeight);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        el.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        scene.background = new THREE.Color("#e8edf2");
        const cam = new THREE.PerspectiveCamera(45, el.clientWidth / el.clientHeight, 5, 20000);
        const ctl = new OrbitControls(cam, renderer.domElement);
        ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI / 2 - 0.05; ctl.minDistance = 150; ctl.maxDistance = 6000;

        // φως
        scene.add(new THREE.HemisphereLight(0xffffff, 0x8b8b8b, 0.9));
        const sun = new THREE.DirectionalLight(0xffffff, 0.9);
        sun.position.set(W * 0.3, 1400, H * 0.6); sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        Object.assign(sun.shadow.camera, { left: -W, right: W, top: H, bottom: -H, near: 10, far: 4000 });
        scene.add(sun);

        const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, metalness: 0, ...o });
        const add = (geo, mat, x, y, z, parent = scene) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
        const at = (x, y) => [x - W / 2, y - H / 2]; // κάτοψη → σκηνή (x, z)

        // δάπεδο με την εικόνα της κάτοψης
        const floorMat = M("#f1f5f9", { roughness: 0.9 });
        const fl = add(new THREE.PlaneGeometry(W, H), floorMat, 0, 0, 0); fl.rotation.x = -Math.PI / 2; fl.castShadow = false;
        try {
          const img = new Image();
          img.onload = () => { const tex = new THREE.Texture(img); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true; floorMat.map = tex; floorMat.color.set("#ffffff"); floorMat.needsUpdate = true; };
          img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(floorSvg(area));
        } catch {}
        // βάση γύρω από τον χώρο
        const base = add(new THREE.BoxGeometry(W + 40, 8, H + 40), M("#cbd5e1"), 0, -4.5, 0); base.castShadow = false;

        // ετικέτα (όνομα τραπεζιού) ως sprite
        const label = (txt, color, x, y, z, size = 1) => {
          const c = document.createElement("canvas"); c.width = 256; c.height = 96; const g = c.getContext("2d");
          g.fillStyle = color; const r = 22; g.beginPath(); g.roundRect ? g.roundRect(4, 8, 248, 80, r) : g.rect(4, 8, 248, 80); g.fill();
          g.fillStyle = "#fff"; g.font = "bold 44px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(txt).slice(0, 12), 128, 50);
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
          sp.scale.set(90 * size, 34 * size, 1); sp.position.set(x, y, z); sp.renderOrder = 10; scene.add(sp); return sp;
        };

        // διακοσμητικά
        const HT = { wall: 260, window: 260, greenwall: 230, slats: 230, mirror: 200, column: 280, bar: 110, kitchen: 120, cashier: 105, wc: 230, shelf: 190 };
        for (const d of area.decor || []) {
          if (d.type === "zone" || d.type === "label") continue;
          const w = +d.w || 40, h = d.type === "door" || d.type === "column" || d.type === "plant" ? w : +d.h || 12;
          const [x, z] = at(+d.x || 0, +d.y || 0);
          const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -((+d.rot || 0) * Math.PI) / 180; scene.add(g);
          const hh = HT[d.type] || 100;
          switch (d.type) {
            case "wall": add(new THREE.BoxGeometry(w, hh, h), M("#e2e8f0"), 0, hh / 2, 0, g); break;
            case "window": {
              add(new THREE.BoxGeometry(w, 90, h), M("#e2e8f0"), 0, 45, 0, g);
              add(new THREE.BoxGeometry(w, 140, Math.max(2, h / 3)), M("#93c5fd", { transparent: true, opacity: 0.35, roughness: 0.1 }), 0, 160, 0, g);
              add(new THREE.BoxGeometry(w, 30, h), M("#e2e8f0"), 0, hh - 15, 0, g);
              break;
            }
            case "door": {
              add(new THREE.BoxGeometry(6, 210, w), M("#b45309"), -w / 2, 105, 0, g).rotation.y = Math.PI / 2;
              add(new THREE.BoxGeometry(w, 210, 4), M("#d6a76b"), 0, 105, -w / 2 + 2, g);
              break;
            }
            case "column": add(new THREE.BoxGeometry(w, hh, w), M("#94a3b8"), 0, hh / 2, 0, g); break;
            case "plant": {
              add(new THREE.CylinderGeometry(w * 0.3, w * 0.24, 40, 16), M("#9a3412"), 0, 20, 0, g);
              add(new THREE.SphereGeometry(w * 0.55, 16, 12), M("#16a34a"), 0, 40 + w * 0.45, 0, g);
              break;
            }
            case "greenwall": add(new THREE.BoxGeometry(w, hh, Math.max(8, h)), M("#4d7c0f", { roughness: 1 }), 0, hh / 2, 0, g); break;
            case "mirror": add(new THREE.BoxGeometry(w, 120, Math.max(2, h / 2)), M("#e0f2fe", { metalness: 0.8, roughness: 0.05 }), 0, 140, 0, g); break;
            case "slats": add(new THREE.BoxGeometry(w, hh, Math.max(6, h)), M("#c8a165"), 0, hh / 2, 0, g); break;
            case "shelf": add(new THREE.BoxGeometry(w, hh, h), M("#e7d7bf"), 0, hh / 2, 0, g); break;
            case "bar": { add(new THREE.BoxGeometry(w, hh, h), M("#a16207"), 0, hh / 2, 0, g); add(new THREE.BoxGeometry(w + 10, 5, h + 14), M("#1f2937", { roughness: 0.3 }), 0, hh + 2, 0, g); break; }
            case "kitchen": { add(new THREE.BoxGeometry(w, hh, h), M("#e5e7eb", { metalness: 0.5, roughness: 0.3 }), 0, hh / 2, 0, g); label("🍳 " + (d.text || "Κουζίνα"), "#b91c1c", x, hh + 50, z); break; }
            case "cashier": { add(new THREE.BoxGeometry(w, hh, h), M("#4338ca"), 0, hh / 2, 0, g); label("💶 " + (d.text || "Ταμείο"), "#4338ca", x, hh + 50, z); break; }
            case "wc": { add(new THREE.BoxGeometry(w, hh, h), M("#f1f5f9"), 0, hh / 2, 0, g); label("🚻 " + (d.text || "WC"), "#475569", x, hh + 40, z); break; }
            default: add(new THREE.BoxGeometry(w, 60, h), M("#e2e8f0"), 0, 30, 0, g);
          }
        }

        // τραπέζια + καρέκλες
        const ST = { free: "#16a34a", occ: "#dc2626", depa: "#d97706", draft: "#db2777" };
        const pickables = [];
        const chairMat = M("#78716c"), legMat = M("#334155");
        for (const t of tables) {
          const w = +t.w || 80, h = +t.h || 80;
          const [x, z] = at(+t.x || 0, +t.y || 0);
          const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -((+t.rot || 0) * Math.PI) / 180; g.userData.table = t; pickables.push(g); scene.add(g);
          const top = M(FIN[t.finish] || "#ffffff", { roughness: t.finish === "marble" ? 0.2 : 0.6 });
          const TH = t.finish === "barrel" ? 105 : t.shape === "stool" ? 75 : 75;
          if (t.shape === "round" || t.shape === "oval" || t.shape === "stool") {
            const m = add(new THREE.CylinderGeometry(w / 2, w / 2, 4, 40), top, 0, TH, 0, g); m.scale.z = h / w;
            if (t.finish === "barrel") { const b = add(new THREE.CylinderGeometry(w * 0.42, w * 0.38, TH, 24), M("#8b5a2b"), 0, TH / 2, 0, g); b.scale.z = h / w; }
            else add(new THREE.CylinderGeometry(4, 10, TH, 12), legMat, 0, TH / 2, 0, g);
          } else {
            add(new THREE.BoxGeometry(w, 4, h), top, 0, TH, 0, g);
            for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(new THREE.BoxGeometry(5, TH, 5), legMat, lx * (w / 2 - 6), TH / 2, lz * (h / 2 - 6), g);
            if (t.shape === "booth") {
              const horiz = w >= h;
              const bench = add(new THREE.BoxGeometry(horiz ? w + 8 : 45, 45, horiz ? 45 : h + 8), M("#a16207"), horiz ? 0 : -w / 2 - 30, 22, horiz ? -h / 2 - 30 : 0, g);
              add(new THREE.BoxGeometry(horiz ? w + 8 : 12, 110, horiz ? 12 : h + 8), M("#854d0e"), horiz ? 0 : -w / 2 - 52, 55, horiz ? -h / 2 - 52 : 0, g);
              bench.castShadow = true;
            }
          }
          for (const [cx, cz] of chairSpots(t)) {
            const c = new THREE.Group(); c.position.set(cx, 0, cz); c.rotation.y = Math.atan2(cx, cz) + Math.PI; g.add(c);
            add(new THREE.BoxGeometry(40, 5, 40), chairMat, 0, 45, 0, c);
            add(new THREE.BoxGeometry(40, 45, 5), chairMat, 0, 70, -18, c);
            for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(new THREE.BoxGeometry(3, 45, 3), legMat, lx * 17, 22, lz * 17, c);
          }
          const st = status && status(t);
          if (st) { const ring = add(new THREE.CylinderGeometry(Math.max(w, h) * 0.75, Math.max(w, h) * 0.75, 1, 40), M(ST[st], { transparent: true, opacity: 0.28 }), 0, 1, 0, g); ring.scale.z = h / w; ring.castShadow = false; }
          label(t.name, st ? ST[st] : "#1f2937", x, TH + 45, z, 0.9);
        }

        // κάμερα
        const R = Math.max(W, H);
        const views = {
          persp: () => { cam.position.set(0, R * 0.75, R * 0.85); ctl.target.set(0, 0, 0); },
          top: () => { cam.position.set(0, R * 1.25, 1); ctl.target.set(0, 0, 0); },
          walk: () => { cam.position.set(-W / 2 + 60, 165, H / 2 - 60); ctl.target.set(0, 90, 0); },
        };
        api.current.view = (k) => { (views[k] || views.persp)(); ctl.update(); };
        views.persp(); ctl.update();

        // κλικ σε τραπέζι (χωρίς σύρσιμο) → onPick
        let down = null;
        const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
        const pd = (e) => { down = [e.clientX, e.clientY]; };
        const pu = (e) => {
          if (!pickRef.current || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
          const r = renderer.domElement.getBoundingClientRect();
          ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
          ray.setFromCamera(ndc, cam);
          const hit = ray.intersectObjects(pickables, true)[0];
          if (hit) { let o = hit.object; while (o && !o.userData.table) o = o.parent; if (o) pickRef.current(o.userData.table); }
        };
        renderer.domElement.addEventListener("pointerdown", pd);
        renderer.domElement.addEventListener("pointerup", pu);
        const onResize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); };
        const ro = new ResizeObserver(onResize); ro.observe(el);
        const loop = () => { raf = requestAnimationFrame(loop); ctl.update(); renderer.render(scene, cam); };
        loop();
        cleanup = () => { cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); renderer.dispose(); scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); try { el.removeChild(renderer.domElement); } catch {} };
      } catch (e) { setErr(e.message || String(e)); }
    })();
    return () => { alive = false; cleanup(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const btn = (k, l) => <button key={k} className={pos ? "f3-b" + (view === k ? " on" : "") : "adm-btn sm" + (view === k ? "" : " ghost")} onClick={() => { setView(k); api.current.view && api.current.view(k); }}>{l}</button>;
  return (
    <div style={{ display: "grid", gap: 8, padding: pos ? "8px 12px" : 0 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {!pos && <b>🧊 3D · {area.name}</b>}
        {btn("persp", "Προοπτική")}{btn("top", "Από πάνω")}{btn("walk", "Από την είσοδο")}
        <span style={{ fontSize: 12.5, opacity: 0.7 }}>{onPick ? "Πάτα τραπέζι για άνοιγμα · " : ""}Σύρε για περιστροφή · ροδέλα/τσίμπημα για ζουμ · δεξί κλικ/2 δάχτυλα για μετακίνηση</span>
        {onClose && <button className="adm-btn sm ghost" style={{ marginLeft: "auto" }} onClick={onClose}>✕ Κλείσιμο 3D</button>}
      </div>
      {status && <div style={{ display: "flex", gap: 12, fontSize: 12.5 }}><span>🟢 ελεύθερο</span><span>🔴 κατειλημμένο</span><span>🩷 ανοιχτό από σερβιτόρο</span><span>🟡 εκκρεμές ΔΕΠΑ</span></div>}
      {err ? <div style={{ padding: 20, color: "#b91c1c" }}>Δεν φορτώθηκε η 3D προβολή: {err}</div>
        : <div ref={box} style={{ width: "100%", height: pos ? "calc(100dvh - 190px)" : "min(72vh, 760px)", borderRadius: 12, overflow: "hidden", border: "1px solid #e5e7eb", background: "#e8edf2", touchAction: "none" }} />}
    </div>
  );
}
