// Вкладка «Безопасность»: скрипты PowerShell. Они только собирают сведения с этого компьютера
// (осмотр) или выполняют выбранные пользователем исправления. Ничего не отправляется в интернет.
package main

// secAuditPS собирает сырые сведения в JSON. Решения «опасно / нормально» и все объяснения
// принимает программа (security_rules.go), чтобы их можно было проверить и перевести.
// -Part def — только состояние Защитника и его находки (после проверки кнопками).
const secAuditPS = `param([string]$Out = '', [string]$Part = 'all')
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$now = Get-Date
function D($t) { if ($t) { try { return ([datetime]$t).ToString('yyyy-MM-dd HH:mm') } catch { return '' } }; return '' }
$sigc = @{}
function Sig([string]$p) {
  if (-not $p) { return $null }
  $p = [Environment]::ExpandEnvironmentVariables($p.Trim().Trim('"'))
  $k = $p.ToLower()
  if ($sigc.ContainsKey($k)) { return $sigc[$k] }
  $r = [ordered]@{ path = $p; exists = $false; sig = ''; signer = ''; ctime = ''; mtime = '' }
  if (Test-Path -LiteralPath $p -PathType Leaf) {
    $f = Get-Item -LiteralPath $p -Force
    $r.exists = $true; $r.ctime = D $f.CreationTime; $r.mtime = D $f.LastWriteTime
    $s = Get-AuthenticodeSignature -LiteralPath $p
    $r.sig = [string]$s.Status
    if ($s.SignerCertificate) { $r.signer = ($s.SignerCertificate.Subject -replace '^CN=(?:"([^"]+)"|([^,]+)).*', '$1$2').Trim() }
  }
  $o = [pscustomobject]$r; $sigc[$k] = $o; return $o
}
function ExePath([string]$cmd) {
  if (-not $cmd) { return '' }
  $c = [Environment]::ExpandEnvironmentVariables($cmd.Trim())
  if ($c.StartsWith('"')) { $e = $c.IndexOf('"', 1); if ($e -gt 1) { $c = $c.Substring(1, $e - 1) } }
  else {
    $m = [regex]::Match($c, '^(.+?\.(exe|com|bat|cmd|scr|pif|vbs|vbe|js|jse|wsf|hta|ps1|dll|lnk|msc|cpl))(\s|,|$)', 'IgnoreCase')
    if ($m.Success) { $c = $m.Groups[1].Value } else { $c = ($c -split '\s+')[0] }
  }
  if ($c -match '^\\\?\?\\') { $c = $c.Substring(4) }
  if ($c -match '^\\SystemRoot\\') { $c = $env:SystemRoot + $c.Substring(11) }
  if ($c -match '^system32\\') { $c = "$env:SystemRoot\$c" }
  if ($c -and $c -notmatch '[\\/]') { $w = Get-Command $c -CommandType Application | Select-Object -First 1; if ($w) { $c = $w.Source } }
  return $c
}
function ArgPath([string]$cmd) {
  if (-not $cmd) { return '' }
  $c = [Environment]::ExpandEnvironmentVariables($cmd)
  $first = (ExePath $c).ToLower()
  foreach ($x in [regex]::Matches($c, '([A-Za-z]:\\[^"<>|*?\r\n]*?\.(dll|vbs|vbe|js|jse|ps1|bat|cmd|exe|hta|wsf|scr|cpl))\b', 'IgnoreCase')) {
    $v = $x.Groups[1].Value; if ($v.ToLower() -ne $first) { return $v }
  }
  return ''
}

# ---------- Защитник Windows ----------
$st = Get-MpComputerStatus
$pf = Get-MpPreference
$exP = @($pf.ExclusionPath | Where-Object { $_ }); $exR = @($pf.ExclusionProcess | Where-Object { $_ }); $exE = @($pf.ExclusionExtension | Where-Object { $_ })
$exHidden = $false
if ((@($exP) + @($exR) + @($exE)) -match '^N/A') { $exHidden = $true; $exP = @(); $exR = @(); $exE = @() }
$pol = Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows Defender'
$polRt = Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows Defender\Real-Time Protection'
$def = [pscustomobject]@{ ok = [bool]$st; am = [bool]$st.AMServiceEnabled; av = [bool]$st.AntivirusEnabled; rtp = [bool]$st.RealTimeProtectionEnabled
  tamper = [bool]$st.IsTamperProtected; mode = [string]$st.AMRunningMode; sigAge = $(if ($st) { [int]$st.AntivirusSignatureAge } else { -1 }); sigVer = [string]$st.AntivirusSignatureVersion
  quick = (D $st.QuickScanEndTime); full = (D $st.FullScanEndTime)
  pua = [int]$pf.PUAProtection; cfa = [int]$pf.EnableControlledFolderAccess; netp = [int]$pf.EnableNetworkProtection; maps = [int]$pf.MAPSReporting
  exPath = $exP; exProc = $exR; exExt = $exE; exHidden = $exHidden
  polOff = ([int]$pol.DisableAntiSpyware -eq 1); polRtOff = ([int]$polRt.DisableRealtimeMonitoring -eq 1) }
$other = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct | Where-Object { $_.displayName -and $_.displayName -notmatch 'Windows Defender|Защитник|Microsoft Defender' } | ForEach-Object { [string]$_.displayName })
$names = @{}
foreach ($t in Get-MpThreat) { $names[[string]$t.ThreatID] = @([string]$t.ThreatName, [int]$t.SeverityID) }
$threats = @()
foreach ($d in (Get-MpThreatDetection | Sort-Object InitialDetectionTime -Descending | Select-Object -First 60)) {
  $n = $names[[string]$d.ThreatID]
  $threats += [pscustomobject]@{ id = [string]$d.ThreatID; name = $(if ($n) { $n[0] } else { '' }); sev = $(if ($n) { $n[1] } else { 0 })
    time = (D $d.InitialDetectionTime); status = [int]$d.ThreatStatusID; ok = [bool]$d.ActionSuccess
    res = @($d.Resources | ForEach-Object { [string]$_ }); proc = [string]$d.ProcessName }
}
if ($Part -eq 'def') {
  $res = [pscustomobject]@{ part = 'def'; admin = $admin; time = (D $now); def = $def; otherAV = $other; threats = $threats }
  $j = $res | ConvertTo-Json -Depth 6 -Compress
  if ($Out) { [IO.File]::WriteAllText($Out, $j, (New-Object Text.UTF8Encoding $false)) } else { $j }
  return
}

# ---------- Автозапуск ----------
$auto = @()
$appr = @{}
foreach ($k in @('HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run', 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run',
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run32', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder',
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder')) {
  $it = Get-Item $k
  if ($it) { foreach ($n in $it.GetValueNames()) { $b = $it.GetValue($n); if ($b -is [byte[]] -and $b.Length -gt 0 -and ($b[0] % 2) -eq 1) { $appr[$n] = 1 } } }
}
$runKeys = @(
  @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run', 'Реестр HKLM\Run'),
  @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce', 'Реестр HKLM\RunOnce'),
  @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run', 'Реестр HKLM\Run (32 бит)'),
  @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\RunOnce', 'Реестр HKLM\RunOnce (32 бит)'),
  @('HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run', 'Реестр HKCU\Run'),
  @('HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce', 'Реестр HKCU\RunOnce'),
  @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Explorer\Run', 'Реестр, политика HKLM'),
  @('HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Explorer\Run', 'Реестр, политика HKCU'))
foreach ($rk in $runKeys) {
  $it = Get-Item $rk[0]
  if (-not $it) { continue }
  foreach ($n in $it.GetValueNames()) {
    if (-not $n) { continue }
    $cmd = [string]$it.GetValue($n, $null, 'DoNotExpandEnvironmentNames')
    $auto += [pscustomobject]@{ src = 'run'; loc = $rk[1]; key = $rk[0]; name = $n; cmd = $cmd; file = (Sig (ExePath $cmd)); target = (Sig (ArgPath $cmd)); date = ''; off = [bool]$appr[$n]; extra = '' }
  }
}
$sh = New-Object -ComObject WScript.Shell
foreach ($d in @([Environment]::GetFolderPath('Startup'), [Environment]::GetFolderPath('CommonStartup'))) {
  if (-not $d) { continue }
  foreach ($f in (Get-ChildItem -LiteralPath $d -Force -File | Where-Object { $_.Name -ne 'desktop.ini' })) {
    $cmd = $f.FullName; $p = $f.FullName
    if ($f.Extension -eq '.lnk') { $l = $sh.CreateShortcut($f.FullName); if ($l.TargetPath) { $cmd = ('"' + $l.TargetPath + '" ' + $l.Arguments).Trim(); $p = $l.TargetPath } }
    $auto += [pscustomobject]@{ src = 'startup'; loc = $(if ($d -like "$env:ProgramData*") { 'Папка «Автозагрузка» (для всех)' } else { 'Папка «Автозагрузка»' }); key = $f.FullName; name = $f.Name; cmd = $cmd
      file = (Sig $p); target = (Sig (ArgPath $cmd)); date = (D $f.CreationTime); off = [bool]$appr[$f.Name]; extra = '' }
  }
}
foreach ($t in (Get-ScheduledTask | Where-Object { $_.State -ne 'Disabled' -and $_.TaskPath -notlike '\Microsoft\*' })) {
  foreach ($a in @($t.Actions)) {
    if (-not $a.Execute) { continue }
    $cmd = ('"' + $a.Execute.Trim('"') + '" ' + $a.Arguments).Trim()
    $auto += [pscustomobject]@{ src = 'task'; loc = 'Планировщик заданий'; key = $t.TaskPath; name = $t.TaskName; cmd = $cmd; file = (Sig (ExePath $cmd)); target = (Sig (ArgPath ([string]$a.Arguments)))
      date = (D $t.Date); off = $false; extra = [string]$t.Author }
  }
}
foreach ($s in (Get-CimInstance Win32_Service | Where-Object { $_.StartMode -eq 'Auto' -and $_.PathName })) {
  $p = ExePath $s.PathName
  if ($p -match '^[A-Za-z]:\\Windows\\(System32|SysWOW64|WinSxS|Microsoft\.NET|servicing)\\') { continue }
  $auto += [pscustomobject]@{ src = 'svc'; loc = 'Служба Windows'; key = $s.Name; name = $s.DisplayName; cmd = $s.PathName; file = (Sig $p); target = $null; date = ''; off = $false; extra = [string]$s.State }
}
$wl = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
$wlu = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Winlogon'
$ifeo = @()
foreach ($k in (Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options')) {
  $d = $k.GetValue('Debugger'); if ($d) { $ifeo += [pscustomobject]@{ exe = $k.PSChildName; debugger = [string]$d } }
}
$ai = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Windows'

# ---------- Процессы: подпись и нагрузка ----------
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class PiIdle { [StructLayout(LayoutKind.Sequential)] struct LII { public uint cb; public uint t; } [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LII p); public static uint Sec() { LII l = new LII(); l.cb = 8; if (!GetLastInputInfo(ref l)) return 0; return ((uint)Environment.TickCount - l.t) / 1000; } }'
$idle = [int][PiIdle]::Sec()
$cores = [Environment]::ProcessorCount
$p1 = @{}
foreach ($p in Get-Process) { $p1[$p.Id] = $p.TotalProcessorTime.TotalSeconds }
$t1 = Get-Date
$gp = @{}
$gpu = -1
$ge = @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine)
Start-Sleep -Seconds 3
$ge = @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine)
if ($ge.Count) {
  $gpu = 0
  foreach ($e in $ge) { if ($e.Name -match 'pid_(\d+)_.*engtype_(3D|Compute|Cuda)') { $gp[[int]$matches[1]] += [int]$e.UtilizationPercentage } }
  foreach ($v in $gp.Values) { if ($v -gt $gpu) { $gpu = $v } }
  if ($gpu -gt 100) { $gpu = 100 }
}
$dt = ((Get-Date) - $t1).TotalSeconds
$procs = @()
foreach ($p in Get-Process) {
  if ($p.Id -le 4) { continue }
  $cpu = 0; if ($p1.ContainsKey($p.Id) -and $dt -gt 0) { $cpu = [math]::Round(($p.TotalProcessorTime.TotalSeconds - $p1[$p.Id]) / $dt / $cores * 100, 1) }
  $g = 0; if ($gp.ContainsKey($p.Id)) { $g = [int]$gp[$p.Id] }
  $path = $p.Path
  $f = $null
  if ($path) {
    $sys = $path -match '^[A-Za-z]:\\Windows\\(System32|SysWOW64|SystemApps|ImmersiveControlPanel|explorer\.exe)'
    if (-not $sys -or $p.ProcessName -match '^(svchost|lsass|csrss|winlogon|services|smss|explorer|rundll32|dllhost|conhost|wininit|taskhostw|spoolsv|regsvr32|mshta|wscript|cscript)$') { $f = Sig $path }
  }
  $procs += [pscustomobject]@{ pid = $p.Id; name = $p.ProcessName; path = [string]$path; cpu = $cpu; gpu = $g; mb = [math]::Round($p.WorkingSet64 / 1MB); file = $f }
}

# ---------- Сеть: кто куда подключён ----------
$conns = @()
foreach ($c in (Get-NetTCPConnection -State Established | Where-Object { $_.RemoteAddress -notmatch '^(127\.|::1$|0\.0\.0\.0$|::$)' })) {
  $conns += [pscustomobject]@{ pid = [int]$c.OwningProcess; ra = [string]$c.RemoteAddress; rp = [int]$c.RemotePort; lp = [int]$c.LocalPort }
}

# ---------- Настройки, которые часто меняют вредоносные программы ----------
$hosts = @(Get-Content -LiteralPath "$env:SystemRoot\System32\drivers\etc\hosts" | ForEach-Object { $_.Trim() } | Where-Object { $_ -and -not $_.StartsWith('#') })
$is = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
$proxy = [pscustomobject]@{ on = [int]$is.ProxyEnable; server = [string]$is.ProxyServer; pac = [string]$is.AutoConfigURL }
$dns = @()
foreach ($a in (Get-NetAdapter | Where-Object { $_.Status -eq 'Up' })) {
  $sv = @((Get-DnsClientServerAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4).ServerAddresses)
  $static = [string](Get-ItemProperty ("HKLM:\SYSTEM\CurrentControlSet\Services\Tcpip\Parameters\Interfaces\" + $a.InterfaceGuid)).NameServer
  $dns += [pscustomobject]@{ idx = [int]$a.ifIndex; name = [string]$a.Name; servers = $sv; static = $static }
}
$admins = @(Get-LocalGroupMember -SID 'S-1-5-32-544' | ForEach-Object { ([string]$_.Name -split '\\')[-1] })
$hidden = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon\SpecialAccounts\UserList'
$users = @()
foreach ($u in Get-LocalUser) {
  $prof = Get-Item -LiteralPath ("$env:SystemDrive\Users\" + $u.Name) -Force
  $hv = $null; if ($hidden) { $hv = $hidden.($u.Name) }
  $users += [pscustomobject]@{ name = [string]$u.Name; on = [bool]$u.Enabled; admin = ($admins -contains $u.Name); pwdSet = (D $u.PasswordLastSet); last = (D $u.LastLogon)
    rid = [string](([string]$u.SID.Value -split '-')[-1]); me = ($u.Name -eq $env:USERNAME); created = $(if ($prof) { D $prof.CreationTime } else { '' }); hidden = ($null -ne $hv -and [int]$hv -eq 0) }
}
$ts = Get-ItemProperty 'HKLM:\System\CurrentControlSet\Control\Terminal Server'
$rah = Get-ItemProperty 'HKLM:\System\CurrentControlSet\Control\Remote Assistance'
$pol = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
$fw = @(Get-NetFirewallProfile | ForEach-Object { [pscustomobject]@{ name = [string]$_.Name; on = [bool]$_.Enabled } })
$ss = [string](Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer').SmartScreenEnabled
$ssp = Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\System'
if ($ssp -and $null -ne $ssp.EnableSmartScreen) { if ([int]$ssp.EnableSmartScreen -eq 0) { $ss = 'Off' } else { $ss = 'Warn' } }
$wuLast = ''
try { $wuLast = D ((New-Object -ComObject Microsoft.Update.AutoUpdate).Results.LastInstallationSuccessDate) } catch { }
if (-not $wuLast -or $wuLast -like '1601*') { $hf = Get-HotFix | Where-Object { $_.InstalledOn } | Sort-Object InstalledOn -Descending | Select-Object -First 1; if ($hf) { $wuLast = D $hf.InstalledOn } }
$wuPol = Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU'

# ---------- Программы удалённого управления ----------
$rx = 'AnyDesk|TeamViewer|RustDesk|Ammyy|AeroAdmin|Radmin|UltraVNC|TightVNC|RealVNC|VNC Server|Supremo|LiteManager|Remote Utilities|Remote Manipulator|rutserv|rfusclient|Splashtop|ScreenConnect|ConnectWise Control|Atera|Chrome Remote Desktop|remoting_host|Parsec|DWService|MeshAgent|Mesh Agent|Getscreen|Zoho Assist|LogMeIn|GoTo Resolve|NinjaRMM|Action1|SimpleHelp|DameWare|NetSupport|ToDesk|Sunlogin|HopToDesk'
$remote = @()
foreach ($k in @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*')) {
  foreach ($x in (Get-ItemProperty $k | Where-Object { $_.DisplayName -match $rx })) { $remote += [pscustomobject]@{ name = [string]$x.DisplayName; where = 'inst'; svc = ''; extra = [string]$x.InstallDate } }
}
foreach ($s in (Get-CimInstance Win32_Service | Where-Object { ($_.Name + ' ' + $_.DisplayName + ' ' + $_.PathName) -match $rx })) { $remote += [pscustomobject]@{ name = [string]$s.DisplayName; where = 'svc'; svc = [string]$s.Name; extra = ([string]$s.StartMode + '/' + [string]$s.State) } }
foreach ($p in (Get-Process | Where-Object { ($_.ProcessName + ' ' + $_.Path) -match $rx })) { $remote += [pscustomobject]@{ name = [string]$p.ProcessName; where = 'proc'; svc = ''; extra = [string]$p.Path } }

# ---------- Расширения браузеров ----------
$ext = @()
$bro = @(@('Chrome', "$env:LOCALAPPDATA\Google\Chrome\User Data"), @('Edge', "$env:LOCALAPPDATA\Microsoft\Edge\User Data"), @('Яндекс', "$env:LOCALAPPDATA\Yandex\YandexBrowser\User Data"),
  @('Brave', "$env:LOCALAPPDATA\BraveSoftware\Brave-Browser\User Data"), @('Opera', "$env:APPDATA\Opera Software\Opera Stable"), @('Opera GX', "$env:APPDATA\Opera Software\Opera GX Stable"))
foreach ($b in $bro) {
  if (-not (Test-Path -LiteralPath $b[1])) { continue }
  $profs = @()
  if (Test-Path -LiteralPath "$($b[1])\Extensions") { $profs = @($b[1]) } else { $profs = @(Get-ChildItem -LiteralPath $b[1] -Directory | Where-Object { $_.Name -eq 'Default' -or $_.Name -like 'Profile *' } | ForEach-Object { $_.FullName }) }
  foreach ($pd in $profs) {
    foreach ($e in (Get-ChildItem -LiteralPath "$pd\Extensions" -Directory)) {
      $v = Get-ChildItem -LiteralPath $e.FullName -Directory | Sort-Object LastWriteTime -Descending | Select-Object -First 1
      if (-not $v) { continue }
      $m = Get-Content -LiteralPath "$($v.FullName)\manifest.json" -Raw -Encoding UTF8 | ConvertFrom-Json
      if (-not $m) { continue }
      $n = [string]$m.name
      if ($n -match '^__MSG_(.+)__$') {
        $key = $matches[1]
        foreach ($lc in @($m.default_locale, 'ru', 'en')) {
          if (-not $lc) { continue }
          $mf = "$($v.FullName)\_locales\$lc\messages.json"
          if (Test-Path -LiteralPath $mf) { $mm = Get-Content -LiteralPath $mf -Raw -Encoding UTF8 | ConvertFrom-Json; $hit = $mm.PSObject.Properties | Where-Object { $_.Name -ieq $key } | Select-Object -First 1; if ($hit) { $n = [string]$hit.Value.message; break } }
        }
      }
      $perm = @(@($m.permissions) + @($m.host_permissions) | Where-Object { $_ -is [string] })
      $ext += [pscustomobject]@{ br = $b[0]; prof = (Split-Path $pd -Leaf); id = $e.Name; name = $n; ver = [string]$m.version; date = (D $e.CreationTime); perms = $perm }
    }
  }
}
foreach ($pf in (Get-ChildItem -LiteralPath "$env:APPDATA\Mozilla\Firefox\Profiles" -Directory)) {
  $j = Get-Content -LiteralPath "$($pf.FullName)\extensions.json" -Raw -Encoding UTF8 | ConvertFrom-Json
  foreach ($a in @($j.addons)) {
    if ($a.type -ne 'extension' -or $a.location -ne 'app-profile') { continue }
    $dt = ''; if ($a.installDate) { $dt = D ([DateTimeOffset]::FromUnixTimeMilliseconds([int64]$a.installDate).LocalDateTime) }
    $ext += [pscustomobject]@{ br = 'Firefox'; prof = $pf.Name; id = [string]$a.id; name = [string]$a.defaultLocale.name; ver = [string]$a.version; date = $dt
      perms = @(@($a.userPermissions.permissions) + @($a.userPermissions.origins) | Where-Object { $_ -is [string] }) }
  }
}

$os = Get-CimInstance Win32_OperatingSystem
$res = [pscustomobject]@{ part = 'all'; admin = $admin; time = (D $now); os = [string]$os.Caption; build = [string]$os.BuildNumber; user = [string]$env:USERNAME
  def = $def; otherAV = $other; threats = $threats; auto = $auto
  winlogon = [pscustomobject]@{ shell = [string]$wl.Shell; userinit = [string]$wl.Userinit; userShell = [string]$wlu.Shell }
  ifeo = $ifeo; appinit = [string]$ai.AppInit_DLLs; appinitOn = [int]$ai.LoadAppInit_DLLs
  procs = $procs; idle = $idle; gpu = $gpu; cores = $cores; conns = $conns
  hosts = $hosts; proxy = $proxy; dns = $dns; users = $users
  rdp = ($null -ne $ts -and [int]$ts.fDenyTSConnections -eq 0); ra = ([int]$rah.fAllowToGetHelp -eq 1)
  uac = $(if ($null -ne $pol.EnableLUA) { [int]$pol.EnableLUA } else { 1 }); uacPrompt = $(if ($null -ne $pol.ConsentPromptBehaviorAdmin) { [int]$pol.ConsentPromptBehaviorAdmin } else { 5 })
  fw = $fw; smart = $ss; wuLast = $wuLast; wuOff = ([int]$wuPol.NoAutoUpdate -eq 1)
  remote = $remote; ext = $ext }
$j = $res | ConvertTo-Json -Depth 6 -Compress
if ($Out) { [IO.File]::WriteAllText($Out, $j, (New-Object Text.UTF8Encoding $false)) } else { $j }
`

// secFixPS выполняет исправления, выбранные пользователем. Для каждого действия возвращает,
// как его отменить. Файлы никогда не удаляются: только переносятся в карантин.
// Действий, ослабляющих защиту (выключить Защитник, брандмауэр, добавить исключение), здесь нет
// намеренно — даже в виде «отмены»: программа только защищает.
const secFixPS = `param([string]$In, [string]$Out)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$q = [IO.File]::ReadAllText($In, [Text.Encoding]::UTF8) | ConvertFrom-Json
$qdir = [string]$q.qdir
New-Item -ItemType Directory -Path $qdir -Force | Out-Null
$rp = ''
function Step($t) { if ($q.prog) { try { [IO.File]::WriteAllText([string]$q.prog, $t) } catch { } } }
if ($q.restore) {
  Step 'restore'
  $k = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\SystemRestore'
  $old = $null
  try { $old = (Get-ItemProperty $k -ErrorAction Stop).SystemRestorePointCreationFrequency } catch { }
  try {
    Set-ItemProperty $k SystemRestorePointCreationFrequency 0 -Type DWord
    Checkpoint-Computer -Description ('Чистка PiCi: ' + $q.what) -RestorePointType MODIFY_SETTINGS
    $rp = 'ok'
  } catch { $rp = $_.Exception.Message }
  try { if ($null -eq $old) { Remove-ItemProperty $k SystemRestorePointCreationFrequency } else { Set-ItemProperty $k SystemRestorePointCreationFrequency $old -Type DWord } } catch { }
}
function RegData($t, $d) { if ($t -eq 'DWord' -or $t -eq 'QWord') { return [int64]$d }; return [string]$d }
function Quar([string]$p) {
  if (-not (Test-Path -LiteralPath $p -PathType Leaf)) { throw ('Файл не найден: ' + $p) }
  foreach ($pr in (Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path -ieq $p })) { Stop-Process -Id $pr.Id -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 400
  $d = Join-Path $qdir ((Get-Date).ToString('yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
  New-Item -ItemType Directory -Path $d -Force | Out-Null
  $dst = Join-Path $d ((Split-Path $p -Leaf) + '.карантин')
  $f = Get-Item -LiteralPath $p -Force
  $f.Attributes = 'Normal'
  Move-Item -LiteralPath $p -Destination $dst -Force
  [IO.File]::WriteAllText((Join-Path $d 'откуда.txt'), $p, (New-Object Text.UTF8Encoding $true))
  return @{ kind = 'unquar'; from = $dst; to = $p }
}
function NewQ {
  $d = Join-Path $qdir ((Get-Date).ToString('yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
  New-Item -ItemType Directory -Path $d -Force | Out-Null
  return $d
}
# Папку переносим целиком. На другой диск — копия, проверка и только потом удаление; ссылки на чужие папки не раскрываем.
function MoveDir([string]$src, [string]$dst) {
  if ([IO.Path]::GetPathRoot($src) -ieq [IO.Path]::GetPathRoot($dst)) {
    try { [IO.Directory]::Move($src, $dst) } catch { throw ('Папка занята другой программой, поэтому осталась на месте: ' + $src) }
    return
  }
  & "$env:SystemRoot\System32\robocopy.exe" $src $dst /E /COPY:DAT /DCOPY:DAT /R:1 /W:1 /XJ /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { & "$env:SystemRoot\System32\cmd.exe" /d /c rd /s /q $dst; throw ('Не удалось скопировать папку в карантин, поэтому она осталась на месте: ' + $src) }
  & "$env:SystemRoot\System32\cmd.exe" /d /c rd /s /q $src
}
$flag = [string]$q.prog
function Halt { if ($flag -and (Test-Path -LiteralPath ($flag + '.стоп'))) { throw 'Остановлено вами, эта программа не тронута.' } }
# Ждём, пока закончит программа удаления и все, кого она запустила (многие копируют себя во временную папку и продолжают оттуда).
function Watch-Uninstall([int]$id, $t0, [string]$key) {
  $ids = @{}; if ($id) { $ids[$id] = 1 }
  $until = (Get-Date).AddMinutes($(if ($id) { 40 } else { 10 })); $gone = $null; $quiet = Get-Date
  $skip = $flag + '.дальше'
  while ((Get-Date) -lt $until) {
    Start-Sleep -Milliseconds 800
    if ($flag -and (Test-Path -LiteralPath $skip)) { Remove-Item -LiteralPath $skip -Force -ErrorAction SilentlyContinue; break }
    $reg = Test-Path -LiteralPath $key
    if (-not $reg -and -not $gone) { $gone = Get-Date }
    if (-not $id) { if ($gone) { break }; continue }
    $all = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, CreationDate -ErrorAction SilentlyContinue)
    do {
      $more = $false
      foreach ($x in $all) { if (-not $ids.ContainsKey([int]$x.ProcessId) -and $ids.ContainsKey([int]$x.ParentProcessId) -and $x.CreationDate -ge $t0) { $ids[[int]$x.ProcessId] = 1; $more = $true } }
    } while ($more)
    $live = @($all | Where-Object { $ids.ContainsKey([int]$_.ProcessId) -and $_.Name -notmatch '^(msedge|chrome|firefox|opera|browser|brave|iexplore|explorer|conhost|dllhost)\.exe$' }).Count
    if ($live) { $quiet = Get-Date }
    if (-not $live -and $gone) { break }
    if (((Get-Date) - $quiet).TotalSeconds -gt 6) { break }
    if ($gone -and ((Get-Date) - $gone).TotalSeconds -gt 90) { break }
  }
}
$res = @()
foreach ($a in @($q.acts | Where-Object { $_ })) {
  $r = [ordered]@{ id = [string]$a.id; ok = $true; msg = ''; undo = $null }
  $g = $a.args
  Step ([string]$a.id)
  try {
    switch ([string]$a.kind) {
      'proguninst' {
        Halt
        $t0 = (Get-Date).AddSeconds(-1)
        $si = @{ FilePath = [string]$g.exe; PassThru = $true }
        if ($g.args) { $si.ArgumentList = [string]$g.args }
        if ($g.cwd -and (Test-Path -LiteralPath $g.cwd)) { $si.WorkingDirectory = [string]$g.cwd }
        $p = Start-Process @si
        $code = Watch-Uninstall $p.Id $t0 ([string]$g.key)
        if (Test-Path -LiteralPath $g.key) { throw 'Программа осталась на месте: удаление отменили или оно не закончилось.' }
        $r.msg = 'Программа удалена.'
      }
      'steamuninst' {
        Halt
        Start-Process ('steam://uninstall/' + [int]$g.id)
        Watch-Uninstall 0 (Get-Date) ([string]$g.key) | Out-Null
        if (Test-Path -LiteralPath $g.key) { throw 'Игра осталась: в окне Steam не нажали «Удалить».' }
        $r.msg = 'Игра удалена через Steam. Поставить снова можно из библиотеки.'
      }
      'appxrm' {
        Halt
        Remove-AppxPackage -Package $g.full
        if (Get-AppxPackage | Where-Object { $_.PackageFullName -eq $g.full }) { throw 'Windows не удалила приложение.' }
        $r.msg = 'Приложение удалено. Поставить снова можно из Microsoft Store.'
      }
      'regkeyoff' {
        if (-not (Test-Path -LiteralPath $g.key)) { throw 'Записи в реестре уже нет.' }
        $d = NewQ
        $f = Join-Path $d 'запись.reg'
        & "$env:SystemRoot\System32\reg.exe" export (([string]$g.key) -replace ':', '') $f /y | Out-Null
        if (-not (Test-Path -LiteralPath $f)) { throw 'Не удалось сохранить копию записи, поэтому она не тронута.' }
        Remove-Item -LiteralPath $g.key -Recurse -Force
        $r.undo = @{ kind = 'regkeyback'; from = $f; key = [string]$g.key }
        $r.msg = 'Запись убрана из реестра (копия в карантине).'
      }
      'regkeyback' {
        Start-Process "$env:SystemRoot\System32\reg.exe" -ArgumentList ('import "' + $g.from + '"') -WindowStyle Hidden -Wait
        if (-not (Test-Path -LiteralPath $g.key)) { throw 'Windows не приняла запись обратно.' }
        $r.msg = 'Запись в реестре возвращена.'
      }
      'quardir' {
        $src = ([string]$g.path).TrimEnd('\')
        if (-not (Test-Path -LiteralPath $src -PathType Container)) { throw ('Папки уже нет: ' + $src) }
        if (($src -split '\\').Count -lt 3 -or $src -like ($env:SystemRoot + '*')) { throw ('Эту папку трогать нельзя: ' + $src) }
        $d = NewQ
        $dst = Join-Path $d (Split-Path $src -Leaf)
        MoveDir $src $dst
        [IO.File]::WriteAllText((Join-Path $d 'откуда.txt'), $src, (New-Object Text.UTF8Encoding $true))
        $r.undo = @{ kind = 'unquardir'; from = $dst; to = $src }
        $r.msg = 'Остатки перенесены в карантин. Ничего не удалено.'
      }
      'unquardir' {
        if (Test-Path -LiteralPath $g.to) { throw ('На прежнем месте уже есть такая папка: ' + $g.to) }
        New-Item -ItemType Directory -Path (Split-Path $g.to) -Force | Out-Null
        MoveDir ([string]$g.from) ([string]$g.to)
        $r.msg = 'Возвращено на место.'
      }
      'drvdel' {
        if ([string]$g.oem -notmatch '^oem\d+\.inf$') { throw 'Неверное имя драйвера.' }
        New-Item -ItemType Directory -Path $g.dst -Force | Out-Null
        $o = & "$env:SystemRoot\System32\pnputil.exe" /export-driver $g.oem $g.dst | Out-String
        $inf = Get-ChildItem -LiteralPath $g.dst -Recurse -File | Where-Object { $_.Name -ieq $g.inf } | Select-Object -First 1
        if (-not $inf) { throw ('Копию сохранить не удалось, поэтому драйвер не тронут. ' + $o.Trim()) }
        # копия полная? сверяем каждый файл хранилища с копией по размеру
        $src = [string]$g.dir
        foreach ($f in (Get-ChildItem -LiteralPath $src -Recurse -File -Force | Where-Object { $_.Extension -ne '.pnf' })) {
          $c = Join-Path $inf.DirectoryName $f.FullName.Substring($src.Length).TrimStart('\')
          if (-not (Test-Path -LiteralPath $c -PathType Leaf) -or (Get-Item -LiteralPath $c -Force).Length -ne $f.Length) { throw ('Копия неполная (' + $f.Name + '), поэтому драйвер не тронут. Проверьте место на диске, куда сохраняется копия.') }
        }
        $o = & "$env:SystemRoot\System32\pnputil.exe" /delete-driver $g.oem | Out-String
        $code = $LASTEXITCODE
        if (Test-Path -LiteralPath (Join-Path $env:SystemRoot ('INF\' + $g.oem))) { throw ('Windows не дала удалить: драйвером ещё пользуется устройство. Копия осталась в папке ' + $inf.DirectoryName + '. ' + $o.Trim()) }
        $r.undo = @{ kind = 'drvadd'; from = $inf.FullName }
        $r.msg = 'Копия сохранена, старый драйвер удалён.'
        if ($code -eq 3010) { $r.msg += ' Место освободится после перезагрузки.' }
      }
      'drvadd' {
        if (-not (Test-Path -LiteralPath $g.from)) { throw ('Копия драйвера не найдена: ' + $g.from + '. Подключите диск или флешку, где она лежит.') }
        $o = & "$env:SystemRoot\System32\pnputil.exe" /add-driver $g.from | Out-String
        if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne 3010) { throw ('Windows не приняла драйвер обратно. ' + $o.Trim()) }
        $r.msg = 'Драйвер возвращён в хранилище Windows.'
      }
      'regoff' {
        $it = Get-Item -LiteralPath $g.key
        if (-not ($it.GetValueNames() -contains $g.name)) { throw 'Записи уже нет.' }
        $t = [string]$it.GetValueKind($g.name); $v = $it.GetValue($g.name, $null, 'DoNotExpandEnvironmentNames')
        Remove-ItemProperty -LiteralPath $g.key -Name $g.name
        $r.undo = @{ kind = 'regval'; key = $g.key; name = $g.name; type = $t; data = [string]$v }
        $r.msg = 'Запись удалена из реестра (копия сохранена в журнале).'
      }
      'regval' {
        if (-not (Test-Path -LiteralPath $g.key)) { New-Item -Path $g.key -Force | Out-Null }
        $it = Get-Item -LiteralPath $g.key
        if ($it.GetValueNames() -contains $g.name) { $r.undo = @{ kind = 'regval'; key = $g.key; name = $g.name; type = [string]$it.GetValueKind($g.name); data = [string]$it.GetValue($g.name, $null, 'DoNotExpandEnvironmentNames') } }
        else { $r.undo = @{ kind = 'regoff'; key = $g.key; name = $g.name } }
        New-ItemProperty -LiteralPath $g.key -Name $g.name -PropertyType $g.type -Value (RegData $g.type $g.data) -Force | Out-Null
        $r.msg = 'Значение в реестре изменено.'
      }
      'quar' { $r.undo = Quar $g.path; $r.msg = 'Файл перенесён в карантин и не может запуститься. Ничего не удалено.' }
      'unquar' {
        if (Test-Path -LiteralPath $g.to) { throw 'На прежнем месте уже есть файл с таким именем.' }
        New-Item -ItemType Directory -Path (Split-Path $g.to) -Force | Out-Null
        Move-Item -LiteralPath $g.from -Destination $g.to
        $pd = Split-Path $g.from; Remove-Item -LiteralPath (Join-Path $pd 'откуда.txt') -Force -ErrorAction SilentlyContinue
        if (-not (Get-ChildItem -LiteralPath $pd -Force)) { Remove-Item -LiteralPath $pd -Force }
        $r.msg = 'Файл возвращён на место.'
      }
      'procstop' {
        $pr = Get-Process -Id ([int]$g.pid) -ErrorAction SilentlyContinue
        if ($pr -and (-not $g.path -or $pr.Path -ieq $g.path)) { Stop-Process -Id $pr.Id -Force; $r.msg = 'Программа остановлена.' } else { $r.msg = 'Программа уже не работает.' }
      }
      'taskoff' { Disable-ScheduledTask -TaskPath $g.path -TaskName $g.name | Out-Null; $r.undo = @{ kind = 'taskon'; path = $g.path; name = $g.name }; $r.msg = 'Задание отключено (не удалено).' }
      'taskon' { Enable-ScheduledTask -TaskPath $g.path -TaskName $g.name | Out-Null; $r.msg = 'Задание снова включено.' }
      'svcoff' {
        $s = Get-CimInstance Win32_Service -Filter ("Name='" + ($g.name -replace "'", "''") + "'")
        if (-not $s) { throw 'Служба не найдена.' }
        $r.undo = @{ kind = 'svcon'; name = $g.name; mode = [string]$s.StartMode; run = [string]($s.State -eq 'Running') }
        Stop-Service -Name $g.name -Force -ErrorAction SilentlyContinue
        Set-Service -Name $g.name -StartupType Disabled
        $r.msg = 'Служба остановлена и отключена (не удалена).'
      }
      'svcon' {
        $m = @{ Auto = 'Automatic'; Manual = 'Manual'; Disabled = 'Disabled' }[[string]$g.mode]; if (-not $m) { $m = 'Manual' }
        Set-Service -Name $g.name -StartupType $m
        if ($g.run -eq 'True') { Start-Service -Name $g.name }
        $r.msg = 'Служба возвращена как была.'
      }
      'exclrm' {
        switch ($g.type) { 'path' { Remove-MpPreference -ExclusionPath $g.value } 'proc' { Remove-MpPreference -ExclusionProcess $g.value } 'ext' { Remove-MpPreference -ExclusionExtension $g.value } }
        $r.msg = 'Исключение убрано: Защитник снова проверяет это место.'
      }
      'hosts' {
        $h = "$env:SystemRoot\System32\drivers\etc\hosts"
        $d = Join-Path $qdir ('hosts-' + (Get-Date).ToString('yyyyMMdd-HHmmss')); New-Item -ItemType Directory -Path $d -Force | Out-Null
        Copy-Item -LiteralPath $h -Destination (Join-Path $d 'hosts') -Force
        (Get-Item -LiteralPath $h -Force).Attributes = 'Normal'
        $txt = (@('# Copyright (c) 1993-2009 Microsoft Corp.', '#', '# Default hosts file restored by Chistka PiCi.', '# localhost name resolution is handled within DNS itself.', '#       127.0.0.1       localhost', '#       ::1             localhost', '') -join ([string][char]13 + [char]10))
        [IO.File]::WriteAllText($h, $txt, (New-Object Text.ASCIIEncoding))
        ipconfig /flushdns | Out-Null
        $r.undo = @{ kind = 'hostsback'; from = (Join-Path $d 'hosts') }; $r.msg = 'Файл hosts восстановлен по умолчанию (старый сохранён).'
      }
      'hostsback' { Copy-Item -LiteralPath $g.from -Destination "$env:SystemRoot\System32\drivers\etc\hosts" -Force; ipconfig /flushdns | Out-Null; $r.msg = 'Прежний файл hosts возвращён.' }
      'proxyoff' {
        $k = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'; $p = Get-ItemProperty $k
        $r.undo = @{ kind = 'proxyset'; on = [string][int]$p.ProxyEnable; server = [string]$p.ProxyServer; pac = [string]$p.AutoConfigURL }
        Set-ItemProperty $k ProxyEnable 0 -Type DWord
        Remove-ItemProperty $k AutoConfigURL -ErrorAction SilentlyContinue
        $r.msg = 'Прокси выключен: интернет идёт напрямую.'
      }
      'proxyset' {
        $k = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
        Set-ItemProperty $k ProxyEnable ([int]$g.on) -Type DWord
        if ($g.server) { Set-ItemProperty $k ProxyServer $g.server }
        if ($g.pac) { Set-ItemProperty $k AutoConfigURL $g.pac }
        $r.msg = 'Прежние настройки прокси возвращены.'
      }
      'dnsreset' {
        $old = @((Get-DnsClientServerAddress -InterfaceIndex ([int]$g.idx) -AddressFamily IPv4).ServerAddresses) -join ','
        Set-DnsClientServerAddress -InterfaceIndex ([int]$g.idx) -ResetServerAddresses
        Clear-DnsClientCache
        $r.undo = @{ kind = 'dnsset'; idx = [string]$g.idx; servers = $old }; $r.msg = 'DNS снова выдаёт роутер (автоматически).'
      }
      'dnsset' { Set-DnsClientServerAddress -InterfaceIndex ([int]$g.idx) -ServerAddresses ($g.servers -split ','); $r.msg = 'Прежние DNS возвращены.' }
      'useroff' { Disable-LocalUser -Name $g.name; $r.undo = @{ kind = 'useron'; name = $g.name }; $r.msg = 'Учётная запись отключена (не удалена, файлы целы).' }
      'useron' { Enable-LocalUser -Name $g.name; $r.msg = 'Учётная запись снова включена.' }
      'fwon' { Set-NetFirewallProfile -Name $g.name -Enabled True; $r.msg = 'Брандмауэр включён.' }
      'rtpon' {
        Set-MpPreference -DisableRealtimeMonitoring $false
        Start-Sleep -Seconds 2
        if (-not (Get-MpComputerStatus).RealTimeProtectionEnabled) { throw 'Windows не дала включить защиту. Возможно, её держит выключенной другой антивирус или политика.' }
        $r.msg = 'Защита в реальном времени включена.'
      }
      'mppref' {
        $old = [int](Get-MpPreference).($g.name)
        $h = @{}; $h[[string]$g.name] = [int]$g.value; Set-MpPreference @h
        $r.undo = @{ kind = 'mppref'; name = $g.name; value = [string]$old }; $r.msg = 'Настройка Защитника изменена.'
      }
      'sigupd' { Update-MpSignature; $r.msg = 'Базы Защитника обновлены.' }
      default { throw ('Неизвестное действие ' + $a.kind) }
    }
  } catch { $r.ok = $false; $r.msg = $_.Exception.Message }
  $res += [pscustomobject]$r
}
$j = [pscustomobject]@{ rp = $rp; res = $res } | ConvertTo-Json -Depth 5 -Compress
[IO.File]::WriteAllText($Out, $j, (New-Object Text.UTF8Encoding $false))
`

// secSigPS проверяет цифровые подписи файлов из списка (для проверки папки).
const secSigPS = `param([string]$List)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$out = @()
foreach ($p in [IO.File]::ReadAllLines($List, [Text.Encoding]::UTF8)) {
  if (-not $p) { continue }
  $s = Get-AuthenticodeSignature -LiteralPath $p
  $n = ''; if ($s.SignerCertificate) { $n = ($s.SignerCertificate.Subject -replace '^CN=(?:"([^"]+)"|([^,]+)).*', '$1$2').Trim() }
  $out += [pscustomobject]@{ path = $p; sig = [string]$s.Status; signer = $n }
}
ConvertTo-Json -InputObject @($out) -Depth 3 -Compress
`
