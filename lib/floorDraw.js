// Κοινή σχεδίαση κάτοψης (SVG σε React): τραπέζια διαφόρων σχημάτων + διακοσμητικά (τοίχοι, μπαρ, κουζίνα…).
// Συμβατό με την κάτοψη των Κρατήσεων (res_tables: x,y = κέντρο, w,h, shape, rot · res_areas.decor).
import React from "react";

export const SHAPES = [
  ["rect", "Τετράγωνο / ορθογώνιο"],
  ["round", "Στρογγυλό"],
  ["oval", "Οβάλ"],
  ["booth", "Σεπαρέ (καναπές)"],
  ["stool", "Σκαμπό μπαρ"],
];
export const TABLE_PRESETS = [
  { key: "sq2", label: "Τραπέζι 2", shape: "rect", seats: 2, w: 60, h: 60 },
  { key: "sq4", label: "Τραπέζι 4", shape: "rect", seats: 4, w: 80, h: 80 },
  { key: "rc6", label: "Τραπέζι 6", shape: "rect", seats: 6, w: 130, h: 80 },
  { key: "rc8", label: "Τραπέζι 8", shape: "rect", seats: 8, w: 180, h: 80 },
  { key: "rc12", label: "Μεγάλο 12", shape: "rect", seats: 12, w: 280, h: 90 },
  { key: "rd2", label: "Στρογγυλό 2", shape: "round", seats: 2, w: 64, h: 64 },
  { key: "rd4", label: "Στρογγυλό 4", shape: "round", seats: 4, w: 84, h: 84 },
  { key: "rd6", label: "Στρογγυλό 6", shape: "round", seats: 6, w: 104, h: 104 },
  { key: "ov6", label: "Οβάλ 6", shape: "oval", seats: 6, w: 140, h: 84 },
  { key: "ov8", label: "Οβάλ 8", shape: "oval", seats: 8, w: 180, h: 90 },
  { key: "bo4", label: "Σεπαρέ 4", shape: "booth", seats: 4, w: 110, h: 80 },
  { key: "bo6", label: "Σεπαρέ 6", shape: "booth", seats: 6, w: 150, h: 90 },
  { key: "st1", label: "Σκαμπό", shape: "stool", seats: 1, w: 40, h: 40 },
  { key: "wd4", label: "Ξύλινο 4", shape: "rect", seats: 4, w: 80, h: 80, finish: "oak" },
  { key: "wd8", label: "Ταβέρνας ξύλινο 8", shape: "rect", seats: 8, w: 200, h: 80, finish: "walnut" },
  { key: "mb2", label: "Μαρμάρινο μπιστρό 2", shape: "round", seats: 2, w: 60, h: 60, finish: "marble" },
  { key: "mb4", label: "Μαρμάρινο 4", shape: "rect", seats: 4, w: 80, h: 80, finish: "marble" },
  { key: "bk4", label: "Μαύρο μεταλλικό 4", shape: "rect", seats: 4, w: 80, h: 80, finish: "black" },
  { key: "br4", label: "Βαρέλι (όρθιο) 4", shape: "round", seats: 4, w: 70, h: 70, finish: "barrel" },
  { key: "pk8", label: "Πικ-νικ 8 (αυλή)", shape: "rect", seats: 8, w: 180, h: 90, finish: "picnic" },
  { key: "cm4", label: "Τσιμεντοπλακίδιο 4", shape: "rect", seats: 4, w: 80, h: 80, finish: "cement" },
];

// Φινίρισμα / χρώμα επιφάνειας τραπεζιού
export const FINISHES = [
  ["none", "Λευκό (απλό)", "#ffffff", "#111827"], ["oak", "Ξύλο δρυς", "#d4a56a", "#1f1305"], ["walnut", "Καρυδιά", "#6b4226", "#ffffff"],
  ["marble", "Μάρμαρο", "#f4f4f2", "#111827"], ["black", "Μαύρο", "#1f2937", "#ffffff"], ["metal", "Μέταλλο", "#9ca3af", "#111827"],
  ["barrel", "Βαρέλι", "#8b5a2b", "#ffffff"], ["picnic", "Σανίδες", "#b7895a", "#1f1305"], ["cement", "Τσιμεντοπλακίδιο", "#e8e2d6", "#111827"],
  ["green", "Πράσινο", "#3f7d5a", "#ffffff"], ["teal", "Πετρόλ", "#3d6b70", "#ffffff"], ["red", "Κόκκινο", "#b91c1c", "#ffffff"],
  ["blue", "Μπλε", "#1e40af", "#ffffff"], ["yellow", "Ώχρα", "#d9a521", "#1f1305"], ["pink", "Ροζ", "#f9a8d4", "#111827"],
];
export const FINISH = Object.fromEntries(FINISHES.map(([k, l, c, tx]) => [k, { label: l, color: c, text: tx }]));
function FinishPattern({ id, k }) {
  const P = (w, h, bg, kids, extra) => <pattern id={id} width={w} height={h} patternUnits="userSpaceOnUse" {...extra}><rect width={w} height={h} fill={bg} />{kids}</pattern>;
  switch (k) {
    case "oak": return P(80, 14, "#d4a56a", <path d="M0 7 C20 4 40 10 80 6 M0 13H80" stroke="#b9874c" strokeWidth="1.2" fill="none" />);
    case "walnut": return P(80, 14, "#6b4226", <path d="M0 6 C25 9 50 3 80 7 M0 13H80" stroke="#4e2f19" strokeWidth="1.4" fill="none" />);
    case "marble": return P(60, 60, "#f4f4f2", <path d="M0 18 C15 10 25 30 40 22 S55 40 60 34 M5 50 C20 44 35 56 58 48" stroke="#c9c9c3" strokeWidth="1.1" fill="none" />);
    case "metal": return P(6, 6, "#9ca3af", <circle cx="3" cy="3" r="1" fill="#6b7280" />);
    case "barrel": return P(16, 16, "#8b5a2b", <path d="M0 8H16" stroke="#6b4220" strokeWidth="1" />);
    case "picnic": return P(30, 30, "#b7895a", <path d="M0 0V30" stroke="#7c5532" strokeWidth="3" />);
    case "cement": return P(40, 40, "#e8e2d6", <><path d="M40 0H0V40" fill="none" stroke="#c7bca8" strokeWidth="1.5" /><path d="M20 6L34 20L20 34L6 20Z" fill="#5f7d8c" opacity=".45" /><circle cx="20" cy="20" r="4" fill="#c9785b" opacity=".7" /></>);
    default: return null;
  }
}
export const DECOR = {
  wall: { label: "Τοίχος", w: 300, h: 12 },
  window: { label: "Παράθυρο", w: 160, h: 10 },
  door: { label: "Πόρτα", w: 80, h: 80, square: true },
  bar: { label: "Μπαρ / Πάγκος", w: 240, h: 60, text: "Μπαρ" },
  kitchen: { label: "Κουζίνα", w: 220, h: 120, text: "Κουζίνα" },
  cashier: { label: "Ταμείο", w: 110, h: 60, text: "Ταμείο" },
  wc: { label: "WC", w: 90, h: 90, text: "WC" },
  column: { label: "Κολώνα", w: 40, h: 40, square: true },
  zone: { label: "Ζώνη / Χαλί", w: 300, h: 200, text: "Ζώνη", color: "mint" },
  plant: { label: "Φυτό", w: 44, h: 44, square: true },
  greenwall: { label: "Πράσινος τοίχος", w: 120, h: 16 },
  mirror: { label: "Καθρέφτης", w: 90, h: 10 },
  slats: { label: "Ξύλινη επένδυση", w: 200, h: 14 },
  shelf: { label: "Ράφια / Βιτρίνα", w: 160, h: 36, text: "Ράφια" },
  label: { label: "Κείμενο", w: 160, h: 30, text: "Κείμενο" },
};
export const ZONE_COLORS = { lav: ["Λιλά", "#ede9fe"], peach: ["Ροδακινί", "#ffedd5"], mint: ["Μέντα", "#dcfce7"], sky: ["Γαλάζιο", "#e0f2fe"], rose: ["Ροζ", "#ffe4e6"], butter: ["Κίτρινο", "#fef9c3"] };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function chairs(t, color) {
  const n = clamp(+t.seats || 0, 0, 24), w = +t.w || 80, h = +t.h || 80, out = [];
  if (!n || t.shape === "stool") return null;
  // καρέκλα: κάθισμα + πλάτη (στραμμένη προς το τραπέζι), όπως στα συστήματα παραγγελιοληψίας
  const sz = clamp(Math.min(24, ((t.shape === "round" || t.shape === "oval" ? Math.PI * (w + h) / 2 : 2 * Math.max(w, h)) / Math.max(n, 1)) * 0.78), 12, 24);
  const C = (x, y, k, nx, ny) => {
    const deg = (Math.atan2(ny != null ? ny : y, nx != null ? nx : x) * 180) / Math.PI - 90;
    return (
      <g key={k} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(1)})`}>
        <rect x={-sz / 2} y={-sz * 0.42} width={sz} height={sz * 0.78} rx={sz * 0.22} fill={color} stroke="#475569" strokeWidth={1.2} />
        <rect x={-sz / 2 - 1} y={sz * 0.3} width={sz + 2} height={sz * 0.26} rx={sz * 0.12} fill="#475569" />
      </g>
    );
  };
  if (t.shape === "round" || t.shape === "oval") {
    const rx = w / 2 + 12, ry = h / 2 + 12;
    for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; out.push(C(Math.cos(a) * rx, Math.sin(a) * ry, i)); }
    return out;
  }
  const horiz = w >= h, L = horiz ? w : h, T = horiz ? h : w;
  if (t.shape === "booth") {
    // ο καναπές πιάνει τη μία μακριά πλευρά· καρέκλες στην απέναντι
    for (let i = 0; i < n - Math.ceil(n / 2); i++) { const u = -L / 2 + (L * (i + 0.5)) / (n - Math.ceil(n / 2)); out.push(horiz ? C(u, T / 2 + 12, i, 0, 1) : C(T / 2 + 12, u, i, 1, 0)); }
    return out;
  }
  const ends = n >= 6 ? 2 : n === 5 ? 1 : 0, r = n - ends, a = Math.ceil(r / 2), b = Math.floor(r / 2);
  let k = 0;
  const P = (u, v, nu, nv) => out.push(horiz ? C(u, v, k++, nu, nv) : C(v, u, k++, nv, nu));
  for (let i = 0; i < a; i++) P(-L / 2 + (L * (i + 0.5)) / a, -T / 2 - 12, 0, -1);
  for (let i = 0; i < b; i++) P(-L / 2 + (L * (i + 0.5)) / b, T / 2 + 12, 0, 1);
  if (ends >= 1) P(-L / 2 - 12, 0, -1, 0);
  if (ends >= 2) P(L / 2 + 12, 0, 1, 0);
  return out;
}
function body(t, fill, stroke, sw) {
  const w = +t.w || 80, h = +t.h || 80, p = { fill, stroke, strokeWidth: sw };
  if (t.shape === "round" || t.shape === "oval" || t.shape === "stool") return t.finish === "barrel"
    ? <g><ellipse cx={0} cy={0} rx={w / 2} ry={h / 2} {...p} /><ellipse cx={0} cy={0} rx={w / 2 - 6} ry={h / 2 - 6} fill="none" stroke="#3f3f46" strokeWidth={3} /><ellipse cx={0} cy={0} rx={w / 4} ry={h / 4} fill="none" stroke="#6b4220" strokeWidth={1.5} /></g>
    : <ellipse cx={0} cy={0} rx={w / 2} ry={h / 2} {...p} />;
  if (t.shape === "booth") {
    const horiz = w >= h, bench = 16;
    return <g>
      {horiz ? <rect x={-w / 2 - 4} y={-h / 2 - bench - 6} width={w + 8} height={bench} rx={8} fill="#a16207" opacity={0.85} /> : <rect x={-w / 2 - bench - 6} y={-h / 2 - 4} width={bench} height={h + 8} rx={8} fill="#a16207" opacity={0.85} />}
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={10} {...p} />
    </g>;
  }
  return <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={12} {...p} />;
}

// Τραπέζι: x,y = κέντρο. fill/stroke για κατάσταση (ελεύθερο / ανοιχτό / επιλεγμένο).
export function TableShape({ t, fill = "#ffffff", stroke = "#475569", sw = 2, chair = "#e2e8f0", line1, line2, textColor = "#111827", selected, onPointerDown, onClick, style, finish }) {
  const w = +t.w || 80, h = +t.h || 80;
  const fk = finish && finish !== "none" && FINISH[finish] ? finish : null;
  const fid = fk ? "tf_" + fk + "_" + String(t.id != null ? t.id : t.key || "p").replace(/\W/g, "_") : null;
  const pat = fk ? FinishPattern({ id: fid, k: fk }) : null;
  if (fk) { fill = pat ? `url(#${fid})` : FINISH[fk].color; textColor = FINISH[fk].text; }
  const fs = clamp(Math.min(w, h) * 0.26, 11, 22);
  return (
    <g transform={`translate(${t.x || 0} ${t.y || 0})`} onPointerDown={onPointerDown} onClick={onClick} style={{ cursor: onPointerDown || onClick ? "pointer" : "default", ...style }}>
      {pat && <defs>{pat}</defs>}
      <g transform={`rotate(${+t.rot || 0})`}>
        {chairs(t, chair)}
        {body(t, fill, selected ? "#2563eb" : stroke, selected ? 4 : sw)}
      </g>
      <text textAnchor="middle" dominantBaseline="central" y={line2 ? -fs * 0.38 : 0} fontSize={fs} fontWeight={900} fill={textColor} stroke={fk ? (FINISH[fk].text === "#ffffff" ? "rgba(0,0,0,.35)" : "rgba(255,255,255,.6)") : "none"} strokeWidth={fk ? 3 : 0} paintOrder="stroke" style={{ pointerEvents: "none" }}>{line1 != null ? line1 : t.name}</text>
      {line2 && <text textAnchor="middle" dominantBaseline="central" y={fs * 0.62} fontSize={clamp(fs * 0.6, 9, 13)} fontWeight={700} fill={textColor} opacity={0.8} style={{ pointerEvents: "none" }}>{line2}</text>}
    </g>
  );
}

export function DecorShape({ d, selected, onPointerDown }) {
  const w = +d.w, h = +d.h, sel = selected ? { stroke: "#2563eb", strokeWidth: 3 } : {};
  const T = (txt, size, x = 0, y = 0, anchor = "middle") => <text x={x} y={y} textAnchor={anchor} dominantBaseline="central" fontSize={size} fontWeight={800} fill="#334155" style={{ pointerEvents: "none" }}>{txt}</text>;
  let inner = null;
  switch (d.type) {
    case "wall": inner = <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={3} fill="#475569" {...sel} />; break;
    case "window": inner = <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={3} fill="#bae6fd" stroke="#0284c7" strokeWidth={2} {...sel} />; break;
    case "door": inner = <g><path d={`M ${-w / 2} ${w / 2} L ${-w / 2} ${-w / 2} A ${w} ${w} 0 0 1 ${w / 2} ${w / 2} Z`} fill="#fef3c7" stroke="#b45309" strokeWidth={2} {...sel} /><line x1={-w / 2} y1={w / 2} x2={-w / 2} y2={-w / 2} stroke="#b45309" strokeWidth={4} /></g>; break;
    case "plant": inner = <g><circle r={w / 2} fill="#bbf7d0" stroke="#15803d" strokeWidth={2} {...sel} />{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx={0} cy={-w / 4} rx={w / 9} ry={w / 4.5} fill="#22c55e" transform={`rotate(${a})`} />)}</g>; break;
    case "greenwall": inner = <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={4} fill="#4d7c0f" stroke="#365314" strokeWidth={1.5} {...sel} />{Array.from({ length: Math.max(2, Math.floor(w / 14)) }, (_, i) => <circle key={i} cx={-w / 2 + 7 + i * 14} cy={i % 2 ? -h / 6 : h / 6} r={Math.min(6, h / 3)} fill={i % 5 === 2 ? "#dc2626" : "#84cc16"} />)}</g>; break;
    case "mirror": inner = <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} fill="#e0f2fe" stroke="#64748b" strokeWidth={2} {...sel} /><line x1={-w / 4} y1={0} x2={w / 4} y2={0} stroke="#fff" strokeWidth={2} /></g>; break;
    case "slats": inner = <g><rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#c8a165" stroke="#8a6232" strokeWidth={1.5} {...sel} />{Array.from({ length: Math.max(1, Math.floor(w / 8)) }, (_, i) => <line key={i} x1={-w / 2 + 4 + i * 8} y1={-h / 2} x2={-w / 2 + 4 + i * 8} y2={h / 2} stroke="#8a6232" strokeWidth={1} />)}</g>; break;
    case "shelf": inner = <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={3} fill="#e7d7bf" stroke="#1f2937" strokeWidth={3} {...sel} />{T(d.text, clamp(h * 0.4, 10, 16))}</g>; break;
    case "column": inner = <rect x={-w / 2} y={-w / 2} width={w} height={w} rx={4} fill="#94a3b8" stroke="#475569" strokeWidth={2} {...sel} />; break;
    case "bar": inner = <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={12} fill="#d6a76b" stroke="#92400e" strokeWidth={2} {...sel} />{T(d.text, clamp(h * 0.32, 11, 20))}</g>; break;
    case "kitchen": inner = <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={10} fill="#fee2e2" stroke="#b91c1c" strokeWidth={2} strokeDasharray="8 5" {...sel} />{T("🍳 " + (d.text || ""), clamp(h * 0.18, 12, 22))}</g>; break;
    case "cashier": inner = <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={10} fill="#e0e7ff" stroke="#4338ca" strokeWidth={2} {...sel} />{T("💶 " + (d.text || ""), clamp(h * 0.28, 11, 18))}</g>; break;
    case "wc": inner = <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={10} fill="#f1f5f9" stroke="#64748b" strokeWidth={2} {...sel} />{T("🚻 " + (d.text || ""), clamp(Math.min(w, h) * 0.22, 11, 18))}</g>; break;
    case "zone": inner = <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={20} fill={(ZONE_COLORS[d.color] || ZONE_COLORS.mint)[1]} stroke="#94a3b8" strokeDasharray="6 6" strokeWidth={1.5} {...sel} />{T(d.text, 15, -w / 2 + 16, -h / 2 + 22, "start")}</g>; break;
    case "label": inner = <g><rect x={-w / 2} y={-h / 2} width={w} height={h} fill="transparent" {...(selected ? { stroke: "#2563eb", strokeDasharray: "4 4" } : {})} />{T(d.text, clamp(h * 0.7, 10, 60))}</g>; break;
    default: inner = <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#e2e8f0" />;
  }
  return <g transform={`translate(${d.x} ${d.y}) rotate(${+d.rot || 0})`} onPointerDown={onPointerDown} style={{ cursor: onPointerDown ? "move" : "default" }}>{inner}</g>;
}

// Δάπεδα (πλακάκια) για φόντο χώρου
export const FLOORS = [
  ["plain", "Απλό"], ["terrazzo", "Μωσαϊκό 60×60"], ["tile", "Πλακάκι λευκό"], ["tile_big", "Πλακάκι μεγάλο μπεζ"], ["marble", "Μάρμαρο"],
  ["checker", "Σκακιέρα"], ["terracotta", "Κεραμικό (κοτό)"], ["hex", "Εξάγωνο"], ["wood", "Ξύλο (σανίδες)"],
  ["herring", "Ψαροκόκαλο"], ["cement", "Τσιμεντοπλακίδιο"], ["stone", "Πέτρα (αυλή)"], ["deck", "Deck"], ["grass", "Γκαζόν"],
];
function FloorPattern({ id, kind }) {
  const P = (w, h, bg, kids) => <pattern id={id} width={w} height={h} patternUnits="userSpaceOnUse"><rect width={w} height={h} fill={bg} />{kids}</pattern>;
  switch (kind) {
    case "terrazzo": {
      let r = 7; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
      const cols = ["#6b7280", "#a8a29e", "#57534e", "#d6d3d1", "#9ca3af", "#78716c"];
      const dots = Array.from({ length: 46 }, (_, i) => <ellipse key={i} cx={(rnd() * 120).toFixed(1)} cy={(rnd() * 120).toFixed(1)} rx={(0.6 + rnd() * 1.8).toFixed(1)} ry={(0.5 + rnd() * 1.3).toFixed(1)} fill={cols[i % cols.length]} />);
      return P(120, 120, "#f1ede4", <>{dots}<path d="M120 0H0V120M60 0V120M0 60H120" fill="none" stroke="#d9d3c7" strokeWidth="1.5" /></>);
    }
    case "tile": return P(40, 40, "#fbfbfa", <path d="M40 0H0V40" fill="none" stroke="#d6d3d1" strokeWidth="2" />);
    case "tile_big": return P(80, 80, "#efe6d6", <path d="M80 0H0V80" fill="none" stroke="#cdbfa6" strokeWidth="2" />);
    case "marble": return P(120, 120, "#f4f4f2", <><path d="M120 0H0V120" fill="none" stroke="#d4d4d0" strokeWidth="1.5" /><path d="M5 30 C35 20 50 55 85 40 S115 70 118 60 M10 95 C40 80 60 110 100 92" fill="none" stroke="#cfcfc9" strokeWidth="1.2" /></>);
    case "checker": return P(60, 60, "#f5f5f4", <><rect width="30" height="30" fill="#3f3f46" /><rect x="30" y="30" width="30" height="30" fill="#3f3f46" /></>);
    case "terracotta": return P(50, 50, "#d9825b", <path d="M50 0H0V50" fill="none" stroke="#b8643f" strokeWidth="3" />);
    case "hex": return P(42, 72.75, "#f3efe7", <path d="M21 0L42 12.1V36.4L21 48.5L0 36.4V12.1Z M21 48.5V72.75 M0 36.4L-21 48.5 M42 36.4L63 48.5" fill="none" stroke="#c9bfae" strokeWidth="2" />);
    case "wood": return P(240, 60, "#c89b6d", <><path d="M0 0H240M0 20H240M0 40H240M80 0V20M200 20V40M40 40V60M160 0V20" stroke="#a87a4e" strokeWidth="2" fill="none" /><path d="M10 10H60M100 30H170M70 50H140" stroke="#b98c5d" strokeWidth="1" /></>);
    case "herring": return P(40, 40, "#c08d5e", <path d="M0 40L40 0M-10 10L10 -10M30 50L50 30M0 0L20 20M20 20L40 40M-20 20L0 40M20 -20L40 0" stroke="#9c6b40" strokeWidth="2" fill="none" />);
    case "cement": return P(60, 60, "#e8e2d6", <><path d="M60 0H0V60" fill="none" stroke="#c7bca8" strokeWidth="2" /><path d="M30 8L52 30L30 52L8 30Z" fill="#9fb3a8" opacity=".55" /><circle cx="30" cy="30" r="7" fill="#c9785b" opacity=".6" /><path d="M0 0L10 0L0 10ZM60 0L50 0L60 10ZM0 60L10 60L0 50ZM60 60L50 60L60 50Z" fill="#5f7d8c" opacity=".5" /></>);
    case "stone": return P(90, 90, "#d6d0c4", <path d="M0 0L35 3L42 30L12 40L0 30ZM42 30L80 22L90 45L60 60L45 50ZM12 40L45 50L40 85L5 80ZM60 60L90 45V90H40ZM35 3L90 0V22L80 22L42 30Z" fill="#cbc4b5" stroke="#a8a091" strokeWidth="2" />);
    case "deck": return P(200, 24, "#a47551", <path d="M0 0H200M0 12H200M60 0V12M150 12V24" stroke="#7c5536" strokeWidth="2" fill="none" />);
    case "grass": return P(30, 30, "#9cc98a", <path d="M5 25l2-7 2 7M18 12l2-7 2 7M24 28l1.5-5 1.5 5" stroke="#6ea65a" strokeWidth="1.5" fill="none" />);
    default: return null;
  }
}
export function FloorBase({ area, grid, floor }) {
  const W = area.width || 1000, H = area.height || 700;
  const kind = floor || area.floor || "plain";
  const fid = "fpfl_" + (area.id != null ? String(area.id).replace(/\W/g, "_") : "x") + "_" + kind;
  const pat = kind !== "plain" ? FloorPattern({ id: fid, kind }) : null;
  return <g>
    <defs>
      {grid && <pattern id="fpgrid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M 20 0 L 0 0 0 20" fill="none" stroke={pat ? "rgba(255,255,255,.35)" : "#e2e8f0"} strokeWidth="1" /></pattern>}
      {pat}
    </defs>
    <rect x={0} y={0} width={W} height={H} rx={24} fill={pat ? `url(#${fid})` : "#f8fafc"} stroke="#cbd5e1" strokeWidth={2} />
    {grid && <rect x={0} y={0} width={W} height={H} rx={24} fill="url(#fpgrid)" pointerEvents="none" />}
  </g>;
}
