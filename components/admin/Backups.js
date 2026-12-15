import { useEffect, useState } from "react";
import { Card, toast } from "./ui";

// Αντίγραφα ασφαλείας της βάσης: αυτόματα κάθε βράδυ + χειροκίνητα, λήψη στον υπολογιστή.
export default function Backups() {
  const [files, setFiles] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => fetch("/api/cron/backup?list=1").then((r) => r.json()).then((j) => setFiles(j.files || [])).catch(() => setFiles([]));
  useEffect(() => { load(); }, []);
  async function now() {
    setBusy(true);
    try {
      const r = await fetch("/api/cron/backup", { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Σφάλμα");
      toast(`Έτοιμο: ${j.tables} πίνακες · ${j.rows} εγγραφές${j.errors && Object.keys(j.errors).length ? " · " + Object.keys(j.errors).length + " με σφάλμα" : ""}`);
      load();
    } catch (e) { toast(e.message, "bad"); }
    setBusy(false);
  }
  const kb = (b) => (b ? (b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.round(b / 1024) + " KB") : "");
  return (
    <Card title="Αντίγραφα ασφαλείας βάσης" sub="Κάθε βράδυ (03:30) γίνεται αυτόματα αντίγραφο ΟΛΩΝ των πινάκων (site, POS, πελάτες, κρατήσεις, έσοδα–έξοδα, κοστολόγηση) σε ιδιωτικό χώρο. Κρατιούνται τα τελευταία 30. Κατέβαζε ένα κάθε εβδομάδα και φύλαξέ το και εκτός (Google Drive / USB)."
      right={<button className="adm-btn sm" disabled={busy} onClick={now}>{busy ? "Γίνεται…" : "Αντίγραφο τώρα"}</button>}>
      {files == null ? <div>Φόρτωση…</div> : !files.length ? <div>Δεν υπάρχει ακόμα αντίγραφο — πάτα «Αντίγραφο τώρα».</div> : (
        <div style={{ display: "grid", gap: 6 }}>
          {files.map((f) => (
            <div key={f.name} style={{ display: "flex", gap: 10, alignItems: "center", borderBottom: "1px solid #eee", padding: "6px 0" }}>
              <span style={{ flex: 1 }}>{f.at ? new Date(f.at).toLocaleString("el-GR", { timeZone: "Europe/Athens" }) : f.name}</span>
              <span style={{ color: "#6b7280", fontSize: 13 }}>{kb(f.bytes)}</span>
              <a className="adm-btn sm" href={"/api/cron/backup?get=" + encodeURIComponent(f.name)}>⬇ Λήψη</a>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
