import { useEffect, useState } from "react";
import { Card, toast } from "./ui";

// Χρήστες & δικαιώματα: κοινοί λογαριασμοί (Κρατήσεις, POS, διαχειριστικό) + ρόλος POS με δικαιώματα.
async function call(body) {
  const r = await fetch("/api/admin/users", { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Σφάλμα");
  return j;
}
const inp = { padding: "8px 10px", borderRadius: 8, border: "1px solid #d1d5db", fontSize: 14 };

export default function Users() {
  const [d, setD] = useState(null);
  const [nu, setNu] = useState({ username: "", display_name: "", password: "", pos_role: "waiter" });
  const [busy, setBusy] = useState(false);
  const [roles, setRoles] = useState(null);
  const load = async () => { try { const j = await call(); setD(j); setRoles(JSON.parse(JSON.stringify(j.roles))); } catch (e) { toast(e.message, "bad"); } };
  useEffect(() => { load(); }, []);
  const run = async (fn, okMsg) => { setBusy(true); try { await fn(); if (okMsg) toast(okMsg); await load(); } catch (e) { toast(e.message, "bad"); } setBusy(false); };
  if (!d || !roles) return <Card title="Χρήστες & δικαιώματα">Φόρτωση…</Card>;
  const roleOpts = Object.entries(d.roles).map(([k, v]) => <option key={k} value={k}>{v.label}</option>);
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Card title="Χρήστες" sub="Οι ίδιοι λογαριασμοί ισχύουν σε Κρατήσεις, POS (κινητό/ταμείο) και διαχειριστικό. Ο ρόλος ορίζει τι επιτρέπεται στο POS.">
        <div style={{ display: "grid", gap: 8 }}>
          {d.users.map((u) => (
            <div key={u.user_id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "8px 0", borderTop: "1px solid #eee", opacity: u.active ? 1 : 0.55 }}>
              <div style={{ flex: "1 1 180px" }}><b>{u.display_name}</b> <span style={{ color: "#6b7280", fontSize: 13 }}>· {u.username}</span>{!u.active && <span style={{ color: "#b91c1c", fontSize: 12.5 }}> · ανενεργός</span>}</div>
              <select style={inp} value={u.pos_role} disabled={busy} onChange={(e) => run(() => call({ action: "update", user_id: u.user_id, pos_role: e.target.value }), "Ο ρόλος άλλαξε")}>{roleOpts}</select>
              <button className="adm-btn ghost sm" disabled={busy} onClick={() => { const p = window.prompt(`Νέος κωδικός για «${u.display_name}» (τουλάχιστον 6 χαρακτήρες):`); if (p) run(() => call({ action: "update", user_id: u.user_id, password: p }), "Ο κωδικός άλλαξε"); }}>🔑 Κωδικός</button>
              <button className="adm-btn ghost sm" disabled={busy} onClick={() => { const p = window.prompt(`SmartPIN για «${u.display_name}» (4–6 ψηφία, μοναδικό ανά χρήστη).${u.has_pin ? "\nΆφησέ το κενό για αφαίρεση." : ""}`); if (p === null) return; run(() => call({ action: "pin", user_id: u.user_id, pin: p.trim() }), p.trim() ? "Το PIN ορίστηκε" : "Το PIN αφαιρέθηκε"); }}>🔢 {u.has_pin ? "PIN ✓" : "PIN"}</button>
              <button className="adm-btn ghost sm" disabled={busy} onClick={() => { const n = window.prompt("Όνομα που φαίνεται:", u.display_name); if (n) run(() => call({ action: "update", user_id: u.user_id, display_name: n }), "Αποθηκεύτηκε"); }}>✎ Όνομα</button>
              <button className="adm-btn ghost sm" disabled={busy} onClick={() => run(() => call({ action: "update", user_id: u.user_id, active: !u.active }), u.active ? "Απενεργοποιήθηκε (αποσυνδέεται αμέσως)" : "Ενεργοποιήθηκε")}>{u.active ? "⏸ Απενεργοποίηση" : "▶ Ενεργοποίηση"}</button>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: "2px solid #e5e7eb", display: "grid", gap: 8 }}>
          <b>+ Νέος χρήστης</b>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input style={inp} placeholder="Όνομα (π.χ. Μαρία)" value={nu.display_name} onChange={(e) => setNu({ ...nu, display_name: e.target.value })} />
            <input style={inp} placeholder="Όνομα χρήστη (λατινικά)" value={nu.username} autoCapitalize="none" onChange={(e) => setNu({ ...nu, username: e.target.value.toLowerCase() })} />
            <input style={inp} placeholder="Κωδικός (6+)" type="password" autoComplete="new-password" value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} />
            <select style={inp} value={nu.pos_role} onChange={(e) => setNu({ ...nu, pos_role: e.target.value })}>{roleOpts}</select>
            <button className="adm-btn" disabled={busy || !nu.username || !nu.display_name || nu.password.length < 6} onClick={() => run(async () => { await call({ action: "create", ...nu }); setNu({ username: "", display_name: "", password: "", pos_role: "waiter" }); }, "Ο χρήστης δημιουργήθηκε")}>Δημιουργία</button>
          </div>
        </div>
      </Card>

      <Card title="Ρόλοι & δικαιώματα POS" sub="Τσέκαρε τι επιτρέπεται σε κάθε ρόλο. Ο Διαχειριστής έχει πάντα όλα. Ελέγχεται και στον server — όχι μόνο κρυμμένα κουμπιά."
        right={<button className="adm-btn sm" disabled={busy} onClick={() => run(() => call({ action: "roles", roles }), "Τα δικαιώματα αποθηκεύτηκαν")}>Αποθήκευση</button>}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", fontSize: 13.5, minWidth: 560 }}>
            <thead><tr><th style={{ textAlign: "left", padding: 6 }}>Δικαίωμα</th>{Object.entries(roles).map(([k, v]) => <th key={k} style={{ padding: 6 }}>{v.label}</th>)}</tr></thead>
            <tbody>
              {d.perms.map(([p, label]) => (
                <tr key={p} style={{ borderTop: "1px solid #eee" }}>
                  <td style={{ padding: 6 }}>{label}</td>
                  {Object.entries(roles).map(([k, v]) => (
                    <td key={k} style={{ textAlign: "center" }}>
                      <input type="checkbox" disabled={k === "admin"} checked={(v.perms || []).includes(p)} onChange={() => setRoles({ ...roles, [k]: { ...v, perms: (v.perms || []).includes(p) ? v.perms.filter((x) => x !== p) : [...(v.perms || []), p] } })} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
