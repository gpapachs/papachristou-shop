import crypto from "crypto";
import { db, getOrderSettings } from "../../lib/orders";
import { renderJob } from "../../lib/escpos";
import { ticketEscPos } from "../../lib/ticketRender";

// «Πράκτορας εκτυπώσεων»: πρόγραμμα στο μαγαζί που ρωτάει εδώ για νέα δελτία και τα στέλνει στους εκτυπωτές (TCP 9100).
//  GET  ?key=…            → [{ id, host, port, data (base64 ESC/POS) }]  (τα δεσμεύει ως «printing»)
//  POST { key, id, ok, error }  → επιβεβαίωση εκτύπωσης
//  GET  ?key=…&script=1   → το πρόγραμμα PowerShell για Windows
const same = (a, b) => { const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || "")); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const key = (req.method === "GET" ? req.query.key : (req.body || {}).key) || req.headers["x-agent-key"];
  const cfg = await getOrderSettings();
  if (!cfg.pos || !same(key, cfg.pos.agent_key)) return res.status(403).json({ error: "forbidden" });
  const s = await db();

  if (req.method === "GET" && req.query.script === "1") {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="papachristou-print-agent.ps1"');
    return res.send("\uFEFF" + script(`https://${req.headers.host}/api/pos-agent`, key));
  }

  if (req.method === "GET") {
    // ξανά στην ουρά όσα «κόλλησαν» σε printing πάνω από 60"
    await s.from("pos_print_jobs").update({ status: "queued" }).eq("status", "printing").lt("created_at", new Date(Date.now() - 60000).toISOString());
    const [{ data: jobs }, { data: printers }] = await Promise.all([
      s.from("pos_print_jobs").select("*").eq("status", "queued").order("id").limit(10),
      s.from("pos_printers").select("*"),
    ]);
    const byId = new Map((printers || []).map((p) => [p.id, p]));
    const def = (printers || []).find((p) => p.is_default) || (printers || [])[0];
    const out = [];
    for (const j of jobs || []) {
      const p = byId.get(j.printer_id) || def;
      if (!p || !p.host) { await s.from("pos_print_jobs").update({ status: "error", error: "Ο εκτυπωτής δεν έχει IP (Διαχειριστικό → POS)" }).eq("id", j.id); continue; }
      const { error } = await s.from("pos_print_jobs").update({ status: "printing" }).eq("id", j.id).eq("status", "queued");
      if (error) continue;
      const tpl = (cfg.pos && cfg.pos.print) || {};
      let data;
      try { data = tpl.font === "printer" ? renderJob(j, p) : await ticketEscPos(j, tpl); }
      catch (e) { console.error("render", e.message); data = renderJob(j, p); } // αν αποτύχει η εικόνα → απλό κείμενο
      out.push({ id: j.id, host: p.host, port: p.port || 9100, data: data.toString("base64") });
    }
    await s.from("menu").upsert({ id: "pos_agent", data: { seen: new Date().toISOString(), ua: String(req.headers["user-agent"] || "").slice(0, 80) }, updated_at: new Date().toISOString() });
    return res.json(out);
  }

  if (req.method === "POST") {
    const b = req.body || {};
    const id = Number(b.id);
    if (!id) return res.status(400).json({ error: "id" });
    await s.from("pos_print_jobs").update(b.ok ? { status: "done", printed_at: new Date().toISOString(), error: null } : { status: "error", error: String(b.error || "σφάλμα").slice(0, 300) }).eq("id", id);
    return res.json({ ok: true });
  }
  return res.status(405).end();
}

function script(url, key) {
  return `# Πράκτορας εκτυπώσεων — Ψητοπωλείο Παπαχρήστου POS
# Παίρνει δελτία από το cloud και τα τυπώνει στους εκτυπωτές του μαγαζιού (TCP 9100).
# Εκκίνηση: δεξί κλικ -> "Run with PowerShell"  (ή: powershell -ExecutionPolicy Bypass -File papachristou-print-agent.ps1)
$ErrorActionPreference = "Continue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Url = "${url}"
$Key = "${key}"
$Host.UI.RawUI.WindowTitle = "Παπαχρήστου - εκτυπώσεις POS"
Write-Host "Πράκτορας εκτυπώσεων σε λειτουργία. Μην κλείσεις αυτό το παράθυρο." -ForegroundColor Green
while ($true) {
  try {
    $jobs = Invoke-RestMethod -Uri ("{0}?key={1}" -f $Url, $Key) -Method Get -TimeoutSec 15 -UseBasicParsing
    foreach ($j in @($jobs)) {
      if (-not $j.id) { continue }
      $ok = $true; $err = ""
      try {
        $bytes = [Convert]::FromBase64String($j.data)
        $c = New-Object System.Net.Sockets.TcpClient
        $iar = $c.BeginConnect($j.host, [int]$j.port, $null, $null)
        if (-not $iar.AsyncWaitHandle.WaitOne(4000)) { throw "Ο εκτυπωτής $($j.host) δεν απαντά" }
        $c.EndConnect($iar)
        $st = $c.GetStream(); $st.Write($bytes, 0, $bytes.Length); $st.Flush(); Start-Sleep -Milliseconds 200; $c.Close()
        Write-Host ("{0:HH:mm:ss}  τυπώθηκε #{1} -> {2}" -f (Get-Date), $j.id, $j.host)
      } catch { $ok = $false; $err = $_.Exception.Message; Write-Host ("ΣΦΑΛΜΑ #{0}: {1}" -f $j.id, $err) -ForegroundColor Red }
      $body = @{ key = $Key; id = $j.id; ok = $ok; error = $err } | ConvertTo-Json
      try { Invoke-RestMethod -Uri $Url -UseBasicParsing -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($body)) -ContentType "application/json; charset=utf-8" -TimeoutSec 15 | Out-Null } catch {}
    }
  } catch { Write-Host ("{0:HH:mm:ss}  χωρίς σύνδεση ({1}) - ξαναδοκιμάζω..." -f (Get-Date), $_.Exception.Message) -ForegroundColor Yellow; Start-Sleep -Seconds 3 }
  Start-Sleep -Milliseconds 1500
}
`;
}
