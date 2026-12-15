// Πράκτορας εκτυπώσεων ως πρόγραμμα Windows (.exe): εικονίδιο δίπλα στο ρολόι, χωρίς PowerShell παράθυρο.
// Ο server επιστρέφει ένα .bat που περιέχει τον κώδικα C#· το .bat τον μεταγλωττίζει με τον csc.exe των Windows,
// τον εγκαθιστά στο %LOCALAPPDATA%\PapaPrint, τον βάζει στην Εκκίνηση και καταχωρεί το papaprint:// (κουμπί «Εκκίνηση» στο διαχειριστικό).

export function agentInstaller(url, key) {
  const bat = `@echo off
chcp 65001 >nul
rem Πράκτορας εκτυπώσεων Παπαχρήστου: δημιουργία PapaPrint.exe, εγκατάσταση, εκκίνηση με τα Windows
set WORK=%TEMP%\\PapaPrintBuild
if not exist "%WORK%" mkdir "%WORK%"
powershell -NoProfile -Command "$t=[IO.File]::ReadAllText('%~f0',[Text.Encoding]::UTF8); $i=$t.IndexOf('###CSHARP'+'###'); [IO.File]::WriteAllText('%WORK%\\PapaPrint.cs',$t.Substring($i+13).TrimStart(),(New-Object Text.UTF8Encoding $true))"
cd /d "%WORK%"
if not exist PapaPrint.cs ( echo Δεν μπόρεσα να βγάλω τον κώδικα. & pause & exit /b 1 )
set CSC=%WINDIR%\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe
if not exist "%CSC%" set CSC=%WINDIR%\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe
if not exist "%CSC%" ( echo Δεν βρέθηκε ο csc.exe του .NET Framework 4. & pause & exit /b 1 )
echo Δημιουργία PapaPrint.exe ...
"%CSC%" /nologo /codepage:65001 /target:winexe /optimize+ /out:PapaPrint.exe /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll PapaPrint.cs
if errorlevel 1 ( echo. & echo Η δημιουργία απέτυχε. & pause & exit /b 1 )
rem κλείνει παλιό πράκτορα (exe ή PowerShell)
taskkill /f /im PapaPrint.exe >nul 2>&1
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name='powershell.exe'\\" | Where-Object { $_.CommandLine -match 'print-agent' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }" >nul 2>&1
set DEST=%LOCALAPPDATA%\\PapaPrint
if not exist "%DEST%" mkdir "%DEST%"
copy /y PapaPrint.exe "%DEST%\\PapaPrint.exe" >nul
echo Ρύθμιση να ανοίγει με τα Windows ...
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup')+'\\PapaPrint.lnk'); $s.TargetPath='%DEST%\\PapaPrint.exe'; $s.WorkingDirectory='%DEST%'; $s.Save()"
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\\Εκτυπώσεις POS.lnk'); $s.TargetPath='%DEST%\\PapaPrint.exe'; $s.WorkingDirectory='%DEST%'; $s.Save()"
rem papaprint:// → ανοίγει τον πράκτορα από το διαχειριστικό
reg add "HKCU\\Software\\Classes\\papaprint" /ve /d "URL:PapaPrint" /f >nul
reg add "HKCU\\Software\\Classes\\papaprint" /v "URL Protocol" /d "" /f >nul
reg add "HKCU\\Software\\Classes\\papaprint\\shell\\open\\command" /ve /d "\\"%DEST%\\PapaPrint.exe\\" \\"%%1\\"" /f >nul
start "" "%DEST%\\PapaPrint.exe"
echo.
echo Έτοιμο. Ο πράκτορας εκτυπώσεων τρέχει (πράσινο εικονίδιο δίπλα στο ρολόι) και θα ανοίγει μόνο του με τα Windows.
echo Αν τρέχει ακόμα παλιό παράθυρο PowerShell με εκτυπώσεις, κλείσ' το.
pause
exit /b 0
###CSHARP###
`;
  const cs = `using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.IO.Ports;
using System.Text.RegularExpressions;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace PapaPrint {
static class Program {
  const string Url = ${JSON.stringify(url)};
  const string Key = ${JSON.stringify(key)};
  static NotifyIcon tray; static volatile bool ok = false; static string last = "Εκκίνηση…"; static int printed = 0;
  const string Ver = "2.0";
  static volatile string cid = "αναζήτηση modem…"; static int calls = 0; static int pollMs = 2000; static DateTime lastJob = DateTime.MinValue;
  static string logPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PapaPrint", "log.txt");
  static Icon Dot(Color c) {
    var b = new Bitmap(16, 16);
    using (var g = Graphics.FromImage(b)) { g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias; g.Clear(Color.Transparent); using (var br = new SolidBrush(c)) g.FillEllipse(br, 1, 1, 14, 14); using (var p = new Pen(Color.White, 1.5f)) g.DrawEllipse(p, 1, 1, 14, 14); }
    return Icon.FromHandle(b.GetHicon());
  }
  static void Log(string s) {
    last = DateTime.Now.ToString("HH:mm:ss") + "  " + s;
    try { Directory.CreateDirectory(Path.GetDirectoryName(logPath)); File.AppendAllText(logPath, DateTime.Now.ToString("yyyy-MM-dd ") + last + "\\r\\n", Encoding.UTF8);
      var fi = new FileInfo(logPath); if (fi.Length > 2000000) { File.WriteAllText(logPath, "", Encoding.UTF8); } } catch {}
  }
  class Wc : WebClient { protected override WebRequest GetWebRequest(Uri u) { var r = base.GetWebRequest(u); r.Timeout = 15000; return r; } }
  static string Get(string u) {
    using (var w = new Wc()) {
      w.Encoding = Encoding.UTF8; w.Headers["User-Agent"] = "PapaPrint/" + Ver + " (" + Environment.MachineName + ")";
      var s = w.DownloadString(u);
      try { int p; var h = w.ResponseHeaders["X-Poll"]; if (h != null && int.TryParse(h, out p) && p >= 1000 && p <= 30000) pollMs = p; } catch {}
      return s;
    }
  }
  // ---------- αναγνώριση κλήσης από modem (US Robotics κ.ά.) ----------
  static SerialPort OpenModem(string name) {
    foreach (var baud in new[] { 115200, 57600, 9600 }) {
      var sp = new SerialPort(name, baud, Parity.None, 8, StopBits.One) { NewLine = "\\r", ReadTimeout = 1500, DtrEnable = true, RtsEnable = true };
      sp.Open();
      try {
      Thread.Sleep(300); sp.DiscardInBuffer();
      string resp = "";
      foreach (var c in new[] { "AT", "ATZ" }) { sp.Write(c + "\\r"); Thread.Sleep(1200); resp += sp.ReadExisting(); if (resp.Contains("OK")) break; }
      if (resp.Contains("OK")) {
        foreach (var cmd in new[] { "AT+VCID=1", "AT#CID=1", "AT%CCID=1", "AT+CLIP=1" }) { sp.Write(cmd + "\\r"); Thread.Sleep(600); if (sp.ReadExisting().Contains("OK")) break; }
        return sp;
      }
      } catch (Exception) { }
      try { sp.Close(); } catch {}
    }
    throw new Exception("δεν απαντά σε AT");
  }
  static void CidLoop() {
    var reNum = new Regex(@"(NMBR|NUMBER|CALLER NUMBER)\\s*=\\s*(\\S+)", RegexOptions.IgnoreCase);
    var reClip = new Regex(@"\\+CLIP:\\s*""([^""]+)""");
    while (true) {
      SerialPort sp = null; string port = null; var busy = new List<string>();
      foreach (var p in SerialPort.GetPortNames()) {
        try { sp = OpenModem(p); port = p; break; }
        catch (UnauthorizedAccessException) { busy.Add(p); }
        catch {}
      }
      if (sp == null) {
        cid = busy.Count > 0 ? "θύρα " + string.Join(",", busy) + " πιασμένη (π.χ. FastOrder)" : "δεν βρέθηκε modem";
        Thread.Sleep(30000); continue;
      }
      cid = "OK · " + port; Log("Αναγνώριση κλήσης: modem στη θύρα " + port);
      try {
        while (sp.IsOpen) {
          string line;
          try { line = sp.ReadLine().Trim(); } catch (TimeoutException) { continue; }
          if (line.Length == 0) continue;
          string num = null;
          var m = reNum.Match(line); if (m.Success) num = m.Groups[2].Value;
          var m2 = reClip.Match(line); if (num == null && m2.Success) num = m2.Groups[1].Value;
          if (num != null) {
            calls++; Log("ΚΛΗΣΗ: " + num);
            try { Post(new JavaScriptSerializer().Serialize(new Dictionary<string, object> { { "key", Key }, { "callerid", num }, { "line", Environment.MachineName } })); } catch (Exception e) { Log("Η κλήση δεν στάλθηκε: " + e.Message); }
          }
        }
      } catch (Exception e) { Log("Το modem αποσυνδέθηκε: " + e.Message); }
      try { sp.Close(); } catch {}
      cid = "επανασύνδεση modem…"; Thread.Sleep(5000);
    }
  }
  static void Post(string body) { using (var w = new Wc()) { w.Encoding = Encoding.UTF8; w.Headers["Content-Type"] = "application/json; charset=utf-8"; w.Headers["User-Agent"] = "PapaPrint/" + Ver + " (" + Environment.MachineName + ")"; w.UploadString(Url, "POST", body); } }
  static void Send(string host, int port, byte[] data) {
    using (var c = new TcpClient()) {
      var ar = c.BeginConnect(host, port, null, null);
      if (!ar.AsyncWaitHandle.WaitOne(4000)) throw new Exception("Ο εκτυπωτής " + host + " δεν απαντά");
      c.EndConnect(ar);
      var st = c.GetStream(); st.Write(data, 0, data.Length); st.Flush(); Thread.Sleep(200);
    }
  }
  static void Loop() {
    var js = new JavaScriptSerializer(); js.MaxJsonLength = int.MaxValue;
    bool wasOk = true;
    while (true) {
      try {
        var raw = Get(Url + "?key=" + Uri.EscapeDataString(Key) + "&pc=" + Uri.EscapeDataString(Environment.MachineName) + "&v=" + Ver + "&cid=" + Uri.EscapeDataString(cid));
        if (!ok) Log("Σύνδεση με το cloud ✓");
        ok = true; wasOk = true;
        var jobs = js.Deserialize<List<Dictionary<string, object>>>(raw);
        if (jobs.Count > 0) lastJob = DateTime.Now;
        foreach (var j in jobs) {
          var id = Convert.ToInt64(j["id"]); string err = ""; bool good = true;
          try { Send(Convert.ToString(j["host"]), Convert.ToInt32(j["port"]), Convert.FromBase64String(Convert.ToString(j["data"]))); printed++; Log("τυπώθηκε #" + id + " → " + j["host"]); }
          catch (Exception e) { good = false; err = e.Message; Log("ΣΦΑΛΜΑ #" + id + ": " + err); }
          try { Post(js.Serialize(new Dictionary<string, object> { { "key", Key }, { "id", id }, { "ok", good }, { "error", err }, { "pc", Environment.MachineName } })); } catch {}
        }
      } catch (Exception e) { ok = false; if (wasOk) Log("χωρίς σύνδεση: " + e.Message); wasOk = false; Thread.Sleep(3000); }
      // πιο συχνά όταν μόλις τύπωσε· αλλιώς όσο λέει ο server (λιγότερα αιτήματα όταν το μαγαζί είναι ήσυχο)
      Thread.Sleep((DateTime.Now - lastJob).TotalSeconds < 60 ? 1500 : pollMs);
    }
  }
  [STAThread]
  static void Main(string[] args) {
    bool created; var mx = new Mutex(true, "PapaPrintAgent", out created);
    if (!created) { return; } // τρέχει ήδη
    ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
    Application.EnableVisualStyles();
    var green = Dot(Color.FromArgb(22, 163, 74)); var red = Dot(Color.FromArgb(220, 38, 38));
    tray = new NotifyIcon { Icon = red, Visible = true, Text = "Εκτυπώσεις POS" };
    var menu = new ContextMenuStrip();
    menu.Items.Add("Κατάσταση", null, (s, e) => MessageBox.Show((ok ? "✓ Συνδεδεμένος" : "✗ Χωρίς σύνδεση") + "\\nΤυπώθηκαν: " + printed + "\\nΑναγνώριση κλήσης: " + cid + " · κλήσεις: " + calls + "\\nΈκδοση: " + Ver + "\\nΤελευταίο: " + last, "Εκτυπώσεις POS — " + Environment.MachineName));
    menu.Items.Add("Αρχείο καταγραφής", null, (s, e) => { try { System.Diagnostics.Process.Start("notepad.exe", logPath); } catch {} });
    menu.Items.Add("-");
    menu.Items.Add("Τερματισμός", null, (s, e) => { if (MessageBox.Show("Να σταματήσουν οι εκτυπώσεις από αυτόν τον υπολογιστή;", "Εκτυπώσεις POS", MessageBoxButtons.YesNo) == DialogResult.Yes) { tray.Visible = false; Environment.Exit(0); } });
    tray.ContextMenuStrip = menu;
    tray.DoubleClick += (s, e) => MessageBox.Show((ok ? "✓ Συνδεδεμένος" : "✗ Χωρίς σύνδεση") + "\\nΤυπώθηκαν: " + printed + "\\nΑναγνώριση κλήσης: " + cid + " · κλήσεις: " + calls + "\\nΈκδοση: " + Ver + "\\nΤελευταίο: " + last, "Εκτυπώσεις POS — " + Environment.MachineName);
    var t = new Thread(Loop) { IsBackground = true }; t.Start();
    var tc = new Thread(CidLoop) { IsBackground = true }; tc.Start();
    var ui = new System.Windows.Forms.Timer { Interval = 1000 };
    ui.Tick += (s, e) => { tray.Icon = ok ? green : red; var tx = "Εκτυπώσεις POS — " + (ok ? "OK" : "χωρίς σύνδεση") + " · " + printed; tray.Text = tx.Length > 63 ? tx.Substring(0, 63) : tx; };
    ui.Start();
    Log("Ο πράκτορας ξεκίνησε στον υπολογιστή " + Environment.MachineName);
    Application.Run();
    GC.KeepAlive(mx);
  }
}
}
`;
  return (bat + cs).replace(/\r?\n/g, "\r\n");
}
