import { useEffect, useState } from "react";

// Κοινά κομμάτια του διαχειριστικού: εικονίδια, διακόπτης, κάρτα, μπάρα αποθήκευσης, ειδοποιήσεις.

const P = {
  home: "M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  menu: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5",
  site: "M3 5h18v14H3zM3 9h18M7 7h.01M10 7h.01",
  res: "M4 6h16v14H4zM4 10h16M9 3v4M15 3v4M8 14h3v3H8z",
  stats: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  apps: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  ext: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  out: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
  chev: "M9 6l6 6-6 6",
  search: "M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM20 20l-4-4",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M18 13l-6 6-6-6",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  plus: "M12 5v14M5 12h14",
  edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  cart: "M3 4h2l2.4 11h11l2-8H6.2M9 20h.01M17 20h.01",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M16 3.5a4 4 0 0 1 0 7M18 14a5 5 0 0 1 4 5v2",
};

export function Icon({ name, size = 18, style }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden="true">
      <path d={P[name] || ""} />
    </svg>
  );
}

export function Switch({ checked, onChange, label, disabled }) {
  return (
    <label className="adm-sw" style={disabled ? { opacity: 0.5, cursor: "not-allowed" } : undefined}>
      <input type="checkbox" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <i />
      {label && <span>{label}</span>}
    </label>
  );
}

export function Card({ title, sub, children, style, right }) {
  return (
    <section className="adm-card" style={style}>
      {(title || right) && (
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
          {title && <h3 style={{ margin: "0 0 4px", fontSize: 16.5, color: "var(--rose-bright)" }}>{title}</h3>}
          {right}
        </div>
      )}
      {sub && <p className="adm-sub" style={{ margin: "0 0 12px", color: "var(--a-mute)", fontSize: 12.5 }}>{sub}</p>}
      {children}
    </section>
  );
}

// Ειδοποίηση πάνω δεξιά. Καλείται από οπουδήποτε: toast("Αποθηκεύτηκε")
export function toast(text, kind = "ok") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("adm-toast", { detail: { text, kind, id: Math.random() } }));
}

export function Toasts() {
  const [list, setList] = useState([]);
  useEffect(() => {
    const on = (e) => {
      const t = e.detail;
      setList((l) => [...l.slice(-3), t]);
      setTimeout(() => setList((l) => l.filter((x) => x.id !== t.id)), t.kind === "bad" ? 6000 : 2600);
    };
    window.addEventListener("adm-toast", on);
    return () => window.removeEventListener("adm-toast", on);
  }, []);
  return (
    <div className="adm-toasts" role="status" aria-live="polite">
      {list.map((t) => <div key={t.id} className={"adm-toast" + (t.kind === "bad" ? " bad" : "")}>{t.text}</div>)}
    </div>
  );
}

// Πλωτή μπάρα «Έχεις αλλαγές — Αποθήκευση» (εμφανίζεται μόνο όταν υπάρχουν αλλαγές). Ctrl/⌘+S αποθηκεύει.
export function SaveBar({ dirty, saving, onSave, onReset }) {
  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (dirty && !saving) onSave(); }
    };
    const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("keydown", key);
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("beforeunload", warn); };
  }, [dirty, saving, onSave]);
  return (
    <div className={"adm-savebar" + (dirty || saving ? " show" : "")} role="region" aria-label="Αποθήκευση">
      <span>{saving ? "Αποθήκευση…" : "Έχεις αλλαγές που δεν αποθηκεύτηκαν"}</span>
      <span style={{ display: "flex", gap: 8 }}>
        {onReset && <button className="adm-btn ghost sm" onClick={onReset} disabled={saving}>Αναίρεση</button>}
        <button className="adm-btn sm" onClick={onSave} disabled={saving}>Αποθήκευση<kbd>Ctrl+S</kbd></button>
      </span>
    </div>
  );
}

export const GRDATE = (d) => (d ? d.split("-").reverse().join("/") : "");
const DOWS = ["Κυρ", "Δευ", "Τρί", "Τετ", "Πέμ", "Παρ", "Σάβ"];
export const DOW = (d) => DOWS[new Date(d + "T12:00:00").getDay()];
