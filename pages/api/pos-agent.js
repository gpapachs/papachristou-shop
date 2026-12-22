import crypto from "crypto";
import { db, getOrderSettings } from "../../lib/orders";
import { renderJob } from "../../lib/escpos";
import { ticketEscPos } from "../../lib/ticketRender";
import { decodeEscPos } from "../../lib/escposDecode";
import { agentInstaller } from "../../lib/agentExe";

export const config = { api: { bodyParser: { sizeLimit: "4mb" } } };

// «Πράκτορας εκτυπώσεων»: πρόγραμμα στο μαγαζί που ρωτάει εδώ για νέα δελτία και τα στέλνει στους εκτυπωτές (TCP 9100).
//  GET  ?key=…            → [{ id, host, port, data (base64 ESC/POS) }]  (τα δεσμεύει ως «printing»)
//  POST { key, id, ok, error }  → επιβεβαίωση εκτύπωσης
//  GET  ?key=…&script=1   → το πρόγραμμα PowerShell για Windows
// μνήμη ανά instance: λιγότερες εγγραφές/ερωτήματα σε κάθε έλεγχο
let _staleAt = 0, _lastJobAt = 0; const _beat = new Map();
const athHour = () => Number(new Date().toLocaleString("en-GB", { timeZone: "Europe/Athens", hour: "2-digit", hour12: false })) % 24;
const same = (a, b) => { const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || "")); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const key = (req.method === "GET" ? req.query.key : (req.body || {}).key) || req.headers["x-agent-key"];
  const cfg = await getOrderSettings();
  if (!cfg.pos || !same(key, cfg.pos.agent_key)) return res.status(403).json({ error: "forbidden" });
  const s = await db();

  if (req.method === "GET" && req.query.script === "cid") {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="papachristou-callerid.ps1"');
    return res.send("\uFEFF" + cidScript(`https://${req.headers.host}/api/pos-agent`, key).replace(/\n/g, "\r\n"));
  }
  if (req.method === "GET" && req.query.script === "capture") {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="papachristou-capture.ps1"');
    return res.send("\uFEFF" + captureScript(`https://${req.headers.host}/api/pos-agent`, key).replace(/\n/g, "\r\n"));
  }
  if (req.method === "GET" && req.query.script === "exe") {
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Disposition", 'attachment; filename="PapaPrint-egkatastasi.bat"');
    return res.send(Buffer.from(agentInstaller(`https://${req.headers.host}/api/pos-agent`, key), "utf8"));
  }
  if (req.method === "GET" && req.query.script === "1") {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="papachristou-print-agent.ps1"');
    return res.send("\uFEFF" + script(`https://${req.headers.host}/api/pos-agent`, key));
  }

  if (req.method === "GET" && !req.query.script) {
    try { const { sweep } = await import("../../lib/pos"); await sweep(); } catch {}
  }
  if (req.method === "GET") {
    // ξανά στην ουρά όσα «κόλλησαν» σε printing πάνω από 60"
    // (ο χρόνος «δέσμευσης» κρατιέται στο printed_at όσο είναι printing)
    if (Date.now() - _staleAt > 20000) { _staleAt = Date.now(); await s.from("pos_print_jobs").update({ status: "queued", printed_at: null }).eq("status", "printing").lt("printed_at", new Date(Date.now() - 60000).toISOString()); }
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
      // ατομική δέσμευση: αν τρέχουν δύο υπολογιστές, μόνο ένας παίρνει κάθε χαρτί
      const { data: got, error } = await s.from("pos_print_jobs").update({ status: "printing", printed_at: new Date().toISOString() }).eq("id", j.id).eq("status", "queued").select("id");
      if (error || !got || !got.length) continue;
      const tpl = (cfg.pos && cfg.pos.print) || {};
      let data;
      try { data = tpl.font === "printer" && j.kind !== "receipt" && j.kind !== "depa" && j.kind !== "report" ? renderJob(j, p, tpl) : await ticketEscPos(j, tpl); }
      catch (e) { console.error("render", e.message); data = renderJob(j, p, tpl); } // αν αποτύχει η εικόνα → απλό κείμενο
      out.push({ id: j.id, host: p.host, port: p.port || 9100, data: data.toString("base64") });
    }
    {
      const pc = String(req.query.pc || "").replace(/[^\w\-. ]/g, "").slice(0, 40) || "PowerShell";
      if (Date.now() - (_beat.get(pc) || 0) > 60000) { _beat.set(pc, Date.now());
      const { data: prev } = await s.from("menu").select("data").eq("id", "pos_agent").maybeSingle();
      const pcs = { ...(((prev && prev.data) || {}).pcs || {}) };
      const now = new Date().toISOString();
      pcs[pc] = { seen: now, ua: String(req.headers["user-agent"] || "").slice(0, 80), exe: /PapaPrint/.test(String(req.headers["user-agent"] || "")), v: String(req.query.v || "").slice(0, 8) || null, cid: String(req.query.cid || "").slice(0, 80) || null };
      for (const k of Object.keys(pcs)) if (Date.now() - new Date(pcs[k].seen).getTime() > 30 * 864e5) delete pcs[k];
      await s.from("menu").upsert({ id: "pos_agent", data: { seen: now, ua: pcs[pc].ua, pcs }, updated_at: now });
      }
    }
    // ρυθμός ελέγχου για το PapaPrint 2: πιο συχνά όταν υπάρχουν ανοιχτές παραγγελίες
    // Προσαρμοστικός ρυθμός (το PapaPrint δέχεται 1–30″): γρήγορα όταν τυπώνουμε/δουλεύει το POS, αραιά όταν είναι ήσυχα και τη νύχτα
    try {
      if (out.length) _lastJobAt = Date.now();
      let ms;
      if (out.length || Date.now() - _lastJobAt < 3 * 60000) ms = 1500;
      else {
        const { data: lc } = await s.from("pos_carts").select("updated_at").order("updated_at", { ascending: false }).limit(1);
        const last = lc && lc[0] ? new Date(lc[0].updated_at).getTime() : 0;
        const h = athHour(), open = h >= 11 || h < 1;
        ms = last && Date.now() - last < 10 * 60000 ? 2500 : last ? 5000 : open ? 10000 : 30000;
      }
      res.setHeader("X-Poll", String(ms));
    } catch {}
    return res.json(out);
  }

  // εικονικός εκτυπωτής: ό,τι τύπωσε μια συσκευή (efood/box/Wolt) → αποθήκευση + ανάγνωση κειμένου
  if (req.method === "POST" && (req.body || {}).capture !== undefined) {
    const b = req.body;
    const buf = Buffer.from(String(b.capture || ""), "base64");
    if (buf.length < 8) return res.json({ ok: true, ignored: true });
    const d = decodeEscPos(buf);
    await s.from("pos_captures").insert({
      src: String(b.src || "").slice(0, 60), listen: Number(b.listen) || null, target: String(b.target || "").slice(0, 60) || null, label: String(b.label || "").slice(0, 40) || null,
      size: buf.length, data: buf.toString("base64"), preview: d.text.slice(0, 6000), raster: d.raster, codepage: d.codepage,
    });
    return res.json({ ok: true, text: d.text.slice(0, 200), raster: d.raster });
  }
  if (req.method === "POST" && (req.body || {}).callerid !== undefined) {
    const num = String(req.body.callerid || "").replace(/[^\d+]/g, "").slice(0, 20);
    if (num.length < 3) return res.json({ ok: true, ignored: true });
    // ίδια κλήση μέσα σε 60" (πολλαπλά RING) → μία εγγραφή
    const { data: dup } = await s.from("pos_calls").select("id").eq("number", num).gte("at", new Date(Date.now() - 60000).toISOString()).limit(1);
    if (!dup || !dup.length) await s.from("pos_calls").insert({ number: num, line: String(req.body.line || "").slice(0, 40) || null });
    return res.json({ ok: true });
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

function cidScript(url, key) {
  return `# Αναγνώριση κλήσεων — Ψητοπωλείο Παπαχρήστου POS
# Διαβάζει τον αριθμό που καλεί από το modem (US Robotics κ.ά.) και τον στέλνει στο ταμείο του POS.
# Εκκίνηση: δεξί κλικ -> "Run with PowerShell". Αν το modem είναι σε συγκεκριμένη θύρα, γράψε τη στο $Port (π.χ. "COM3").
$ErrorActionPreference = "Continue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Url = "${url}"
$Key = "${key}"
$Port = ""
$Host.UI.RawUI.WindowTitle = "Παπαχρήστου - αναγνώριση κλήσεων"

function Send-Call($num) {
  $body = @{ key = $Key; callerid = $num } | ConvertTo-Json
  try { Invoke-RestMethod -Uri $Url -UseBasicParsing -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($body)) -ContentType "application/json; charset=utf-8" -TimeoutSec 10 | Out-Null; Write-Host ("{0:HH:mm:ss}  ΚΛΗΣΗ: {1}" -f (Get-Date), $num) -ForegroundColor Green }
  catch { Write-Host ("Αποτυχία αποστολής: {0}" -f $_.Exception.Message) -ForegroundColor Red }
}

function Open-Modem($name) {
  foreach ($baud in @(115200, 57600, 9600)) {
    $sp = New-Object System.IO.Ports.SerialPort $name, $baud, "None", 8, "One"
    $sp.NewLine = "\`r"; $sp.ReadTimeout = 1500; $sp.DtrEnable = $true; $sp.RtsEnable = $true
    $sp.Open()   # αν η θύρα είναι πιασμένη από άλλο πρόγραμμα, πετάει σφάλμα εδώ
    Start-Sleep -Milliseconds 300; $sp.DiscardInBuffer()
    $resp = ""
    foreach ($c in @("AT", "ATZ")) { $sp.Write("$c\`r"); Start-Sleep -Milliseconds 1200; $resp += $sp.ReadExisting(); if ($resp -match "OK") { break } }
    if ($resp -match "OK") {
      foreach ($cmd in @("AT+VCID=1", "AT#CID=1", "AT%CCID=1", "AT+CLIP=1")) { $sp.Write("$cmd\`r"); Start-Sleep -Milliseconds 600; $r = $sp.ReadExisting(); if ($r -match "OK") { Write-Host "Αναγνώριση κλήσης: $cmd OK"; break } }
      return $sp
    }
    $sp.Close()
  }
  throw "δεν απαντά σε εντολές AT"
}

function Show-Modems {
  try {
    $m = Get-CimInstance Win32_POTSModem -ErrorAction Stop
    if ($m) { foreach ($x in $m) { Write-Host ("  Windows βλέπει modem: {0}  ->  {1}  ({2})" -f $x.Name, $x.AttachedTo, $x.Status) -ForegroundColor Cyan } }
    else { Write-Host "  Τα Windows δεν βλέπουν κανένα modem. Έλεγξε καλώδιο USB/τροφοδοσία και τον driver (Διαχείριση Συσκευών)." -ForegroundColor Yellow }
  } catch {}
}

$shown = $false
while ($true) {
  $sp = $null
  $ports = if ($Port) { @($Port) } else { [System.IO.Ports.SerialPort]::GetPortNames() | Sort-Object -Unique }
  if (-not $shown) { Show-Modems; $shown = $true }
  if (-not $ports) { Write-Host "Δεν υπάρχει καμία σειριακή θύρα (COM) στον υπολογιστή." -ForegroundColor Yellow }
  foreach ($p in $ports) {
    try { $sp = Open-Modem $p; Write-Host "Modem στη θύρα $p - περιμένω κλήσεις..." -ForegroundColor Green; break }
    catch {
      $msg = $_.Exception.Message
      if ($msg -match "denied|Access|πρόσβαση|in use|χρήση") { Write-Host "  $p : ΠΙΑΣΜΕΝΗ από άλλο πρόγραμμα (π.χ. FastOrder/caller ID). Κλείσε το και περίμενε." -ForegroundColor Red }
      else { Write-Host "  $p : $msg" -ForegroundColor DarkYellow }
      $sp = $null
    }
  }
  if (-not $sp) { Write-Host "Δεν βρέθηκε modem. Ξαναδοκιμάζω σε 15''..." -ForegroundColor Yellow; Start-Sleep -Seconds 15; continue }
  try {
    while ($sp.IsOpen) {
      try { $line = $sp.ReadLine().Trim() } catch [System.TimeoutException] { continue }
      if (-not $line) { continue }
      if ($line -match "(NMBR|NUMBER|CALLER NUMBER)\\s*=\\s*(\\S+)") { Send-Call $matches[2] }
      elseif ($line -match '\\+CLIP:\\s*"([^"]+)"') { Send-Call $matches[1] }
      elseif ($line -match "^(RING)$") { Write-Host ("{0:HH:mm:ss}  RING" -f (Get-Date)) }
    }
  } catch { Write-Host ("Το modem αποσυνδέθηκε: {0}" -f $_.Exception.Message) -ForegroundColor Yellow }
  try { $sp.Close() } catch {}
  Start-Sleep -Seconds 5
}
`;
}

// Εικονικός εκτυπωτής: ακούει σε μια θύρα του PC, περνάει ΑΥΤΟΥΣΙΑ τα δεδομένα στον πραγματικό εκτυπωτή
// (και τις απαντήσεις του πίσω), και στέλνει αντίγραφο στο POS για ανάγνωση.
function captureScript(url, key) {
  return `# Εικονικός εκτυπωτής (δοκιμή) — Ψητοπωλείο Παπαχρήστου POS
# Η συσκευή (tablet efood / box / Wolt) τυπώνει στην IP ΑΥΤΟΥ του υπολογιστή, θύρα $Listen.
# Το πρόγραμμα στέλνει τα ίδια ακριβώς δεδομένα στον πραγματικό εκτυπωτή ($Target) και ένα αντίγραφο στο POS.
# Ρύθμισε τις 3 γραμμές παρακάτω και τρέξε: δεξί κλικ -> "Run with PowerShell".
# Αν τα Windows ρωτήσουν για το τείχος προστασίας (Firewall), πάτα "Να επιτρέπεται".
$Label  = "efood"            # ετικέτα: efood / box / wolt
$Listen = 9100               # θύρα στην οποία θα «τυπώνει» η συσκευή
$Target = ""                 # IP του πραγματικού εκτυπωτή (π.χ. 192.168.1.30). Κενό = μόνο καταγραφή, χωρίς χαρτί.
$TargetPort = 9100

$ErrorActionPreference = "Continue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Url = "${url}"
$Key = "${key}"
$Host.UI.RawUI.WindowTitle = "Παπαχρήστου - εικονικός εκτυπωτής ($Label)"
$dir = Join-Path ([Environment]::GetFolderPath("Desktop")) "pos-captures"
New-Item -ItemType Directory -Force -Path $dir | Out-Null

function Send-Capture($bytes, $src) {
  if ($bytes.Length -lt 8) { return }
  $f = Join-Path $dir ("{0}-{1:yyyyMMdd-HHmmss}.bin" -f $Label, (Get-Date)); [IO.File]::WriteAllBytes($f, $bytes)
  $body = @{ key = $Key; capture = [Convert]::ToBase64String($bytes); src = $src; listen = $Listen; target = $Target; label = $Label } | ConvertTo-Json
  try {
    $r = Invoke-RestMethod -Uri $Url -UseBasicParsing -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($body)) -ContentType "application/json; charset=utf-8" -TimeoutSec 20
    Write-Host ("{0:HH:mm:ss}  καταγραφή {1} bytes από {2}{3}" -f (Get-Date), $bytes.Length, $src, $(if ($r.raster) { " (περιέχει ΕΙΚΟΝΑ)" } else { "" })) -ForegroundColor Green
    if ($r.text) { Write-Host $r.text -ForegroundColor Gray }
  } catch { Write-Host ("Δεν στάλθηκε στο POS (κρατήθηκε στο {0}): {1}" -f $f, $_.Exception.Message) -ForegroundColor Yellow }
}

$ips = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" }).IPAddress -join ", "
try { $listener = [System.Net.Sockets.TcpListener]::new([Net.IPAddress]::Any, $Listen); $listener.Start() }
catch { Write-Host "Η θύρα $Listen είναι πιασμένη. Άλλαξε το \\$Listen (π.χ. 9101) και ξανατρέξε." -ForegroundColor Red; Read-Host "Enter για έξοδο"; exit }
Write-Host "Εικονικός εκτυπωτής ($Label) σε λειτουργία." -ForegroundColor Green
Write-Host "Στη συσκευή όρισε εκτυπωτή δικτύου: IP $ips  θύρα $Listen" -ForegroundColor Cyan
if ($Target) { Write-Host "Τα δεδομένα περνούν και στον εκτυπωτή $Target" } else { Write-Host "ΜΟΝΟ ΚΑΤΑΓΡΑΦΗ - δεν βγαίνει χαρτί (το \\$Target είναι κενό)" -ForegroundColor Yellow }

$buf = New-Object byte[] 65536
while ($true) {
  $client = $listener.AcceptTcpClient()
  $src = $client.Client.RemoteEndPoint.Address.ToString()
  $cs = $client.GetStream()
  $p = $null; $ps = $null
  if ($Target) {
    try { $p = New-Object System.Net.Sockets.TcpClient; $iar = $p.BeginConnect($Target, $TargetPort, $null, $null); if (-not $iar.AsyncWaitHandle.WaitOne(3000)) { throw "δεν απαντά" }; $p.EndConnect($iar); $ps = $p.GetStream() }
    catch { Write-Host "Ο εκτυπωτής $Target δεν απαντά - μόνο καταγραφή" -ForegroundColor Yellow; $p = $null; $ps = $null }
  }
  $ms = New-Object System.IO.MemoryStream
  $last = [Diagnostics.Stopwatch]::StartNew()
  try {
    while ($true) {
      $moved = $false
      if ($cs.DataAvailable) { $n = $cs.Read($buf, 0, $buf.Length); if ($n -le 0) { break }; $ms.Write($buf, 0, $n); if ($ps) { $ps.Write($buf, 0, $n) }; $moved = $true }
      if ($ps -and $ps.DataAvailable) { $n = $ps.Read($buf, 0, $buf.Length); if ($n -gt 0) { $cs.Write($buf, 0, $n) }; $moved = $true }
      if ($moved) { $last.Restart(); continue }
      if ($ms.Length -gt 0 -and $last.ElapsedMilliseconds -gt 2000) { Send-Capture $ms.ToArray() $src; $ms = New-Object System.IO.MemoryStream }
      if ($client.Client.Poll(0, [Net.Sockets.SelectMode]::SelectRead) -and $client.Client.Available -eq 0) { break }
      if ($last.ElapsedMilliseconds -gt 600000) { break }
      Start-Sleep -Milliseconds 10
    }
  } catch { Write-Host ("Διακοπή σύνδεσης: {0}" -f $_.Exception.Message) -ForegroundColor Yellow }
  if ($ms.Length -gt 0) { Send-Capture $ms.ToArray() $src }
  try { $client.Close() } catch {}; try { if ($p) { $p.Close() } } catch {}
}
`;
}
