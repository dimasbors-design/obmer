# ОПТИМИЗАТОР 0.4
# Проверка ПК + кнопки исправления. Работает как локальная страница в браузере (только этот компьютер, 127.0.0.1).
# Запуск: двойной щелчок по START.cmd (попросит права администратора — они нужны для очистки и настроек).
# Перед первым изменением настроек создаётся точка восстановления. Все изменения пишутся в journal.json,
# каждое (кроме удаления мусорных файлов) можно отменить кнопкой «Отменить».
# Совместимость: Windows 10/11, Windows PowerShell 5.1.

param([string]$Embed = '', [int]$HubPid = 0)  # запуск из комплекса «Чистка PiCi»: адрес пишется в файл, окно не открывается
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
$VER = '0.9'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $here) { $here = (Get-Location).Path }
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$RED = '#e0302a'; $YEL = '#f5a623'; $GRN = '#5fb35a'
$PALETTE = @('#f5a623', '#4fa3e0', '#5fb35a', '#c36be0', '#e0705a', '#3cc6b8', '#e0c84f', '#8a8fe8', '#e05a9a', '#9bd16a')

# ======================= помощники =======================
function Say($t) { Write-Host $t -ForegroundColor Cyan }
function HE($s) { if ($null -eq $s) { return '' }; return [System.Net.WebUtility]::HtmlEncode([string]$s) }
function GB($b) { if ($null -eq $b) { return '?' }; return ('{0:N1} ГБ' -f ($b / 1GB)) }
function SizeStr($b) {
  if ($null -eq $b) { return '?' }
  if ($b -ge 1GB) { return ('{0:N1} ГБ' -f ($b / 1GB)) }
  if ($b -ge 1MB) { return ('{0:N0} МБ' -f ($b / 1MB)) }
  return ('{0:N0} КБ' -f ($b / 1KB))
}
function FolderSize($p) {
  if (-not $p -or -not (Test-Path -LiteralPath $p)) { return $null }
  $s = (Get-ChildItem -LiteralPath $p -Recurse -Force -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
  if ($null -eq $s) { $s = 0 }
  return [int64]$s
}
function PatternSize($p, $pat) {
  if (-not (Test-Path -LiteralPath $p)) { return $null }
  $s = (Get-ChildItem -LiteralPath $p -Filter $pat -Force -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
  if ($null -eq $s) { $s = 0 }
  return [int64]$s
}
# Временные папки: убираем только то, что старше двух дней (по дате изменения и по дате появления на диске).
# Вложенная папка — одно целое: если внутри есть хоть что-то свежее, ссылка на другую папку или нет доступа, она остаётся вся.
# Папку, которой пользуется программа, Windows не даёт переименовать — это и есть проверка «не занята».
function OldTemp($root, $delete) {
  if (-not $root -or -not (Test-Path -LiteralPath $root)) { return $null }
  $limit = (Get-Date).AddHours(-48); $sum = [double]0
  $fresh = { param($x) ($x.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $x.LastWriteTime -ge $limit -or $x.CreationTime -ge $limit }
  foreach ($e in @(Get-ChildItem -LiteralPath $root -Force -ErrorAction SilentlyContinue)) {
    if (& $fresh $e) { continue }
    if (-not $e.PSIsContainer) {
      if ($delete) { Remove-Item -LiteralPath $e.FullName -Force -ErrorAction SilentlyContinue }
      $sum += $e.Length
      continue
    }
    $ok = $true; $size = [double]0
    $stack = New-Object System.Collections.Stack
    $stack.Push($e.FullName)
    while ($ok -and $stack.Count -gt 0) {
      try {
        foreach ($c in @(Get-ChildItem -LiteralPath $stack.Pop() -Force -ErrorAction Stop)) {
          if (& $fresh $c) { $ok = $false; break }
          if ($c.PSIsContainer) { $stack.Push($c.FullName) } else { $size += $c.Length }
        }
      } catch { $ok = $false }
    }
    if (-not $ok) { continue }
    if ($delete) {
      $gone = $e.FullName + '.del'
      try { [IO.Directory]::Move($e.FullName, $gone) } catch { continue }
      Remove-Item -LiteralPath $gone -Recurse -Force -ErrorAction SilentlyContinue
    }
    $sum += $size
  }
  return [int64]$sum
}
function RecycleSize() {
  $rb = [int64]0
  try { $sh = New-Object -ComObject Shell.Application; foreach ($i in $sh.Namespace(10).Items()) { $rb += [int64]$i.Size } } catch {}
  return $rb
}
function RegVal($path, $name) { try { return (Get-ItemProperty -LiteralPath $path -Name $name -ErrorAction Stop).$name } catch { return $null } }
function ExePath($cmd) {
  if (-not $cmd) { return '' }
  $c = [Environment]::ExpandEnvironmentVariables($cmd.Trim())
  if ($c.StartsWith('"')) { $e = $c.IndexOf('"', 1); if ($e -gt 1) { return $c.Substring(1, $e - 1) } else { return $c.Trim('"') } }
  $m = [regex]::Match($c, '^(.+?\.(exe|cmd|bat|lnk|vbs|com))', 'IgnoreCase')
  if ($m.Success) { return $m.Groups[1].Value }
  return ($c -split ' ')[0]
}
function ToPS($loc) {
  return ($loc -replace '^HKU\\', 'Registry::HKEY_USERS\' -replace '^HKLM\\', 'Registry::HKEY_LOCAL_MACHINE\' -replace '^HKCU\\', 'Registry::HKEY_CURRENT_USER\')
}
function Inv($x) { return [string][math]::Round([double]$x, 3) }
function SizeColor($b, $y, $r) { if ($b -ge $r) { return $RED } elseif ($b -ge $y) { return $YEL } else { return $GRN } }
# Шкала: цветная полоса с подписью внутри. В режиме «Сухая статистика» остаётся только подпись.
function Bar($frac, $color, $label) {
  if ($null -eq $frac -or $frac -lt 0) { $frac = 0 }
  $w = [math]::Max(2, [math]::Min(100, [math]::Round($frac * 100)))
  return "<div class='bar'><i style='width:$($w)%;background-color:$color'></i><span>$(HE $label)</span></div>"
}
# Кольцо (бублик): заполнение в процентах, крупная надпись в центре
function Donut($frac, $color, $big, $small, $title) {
  if ($null -eq $frac -or $frac -lt 0) { $frac = 0 }; if ($frac -gt 1) { $frac = 1 }
  $deg = [math]::Round($frac * 360)
  return "<div class='dn'><div class='ring' style='background:conic-gradient($color 0deg $($deg)deg,#1b1d21 $($deg)deg 360deg)'><div class='hole'><b>$(HE $big)</b><small>$(HE $small)</small></div></div><div class='dt'>$(HE $title)</div></div>"
}
function Btn($id, $label, $cls) { if (-not $cls) { $cls = '' }; return "<button class='b $cls' data-id='$(HE $id)'>$(HE $label)</button>" }

# Быстрый обход дисков и мышь — на C# (обход в отдельном потоке, чтобы страница показывала анимацию)
$cs_src = @"
using System; using System.IO; using System.Threading; using System.Collections.Generic; using System.Runtime.InteropServices;
public class DiskScan {
  public Dictionary<string,long> Folders = new Dictionary<string,long>(StringComparer.OrdinalIgnoreCase);
  public List<KeyValuePair<string,long>> BigFiles = new List<KeyValuePair<string,long>>();
  public int MaxDepth = 4; public long BigFile = 300L*1024*1024; public long Files = 0;
  public volatile string Current = ""; public volatile bool Done = false;
  public void Start(string[] roots) {
    Thread th = new Thread(() => { foreach (string r in roots) { try { Scan(r, 0); } catch {} } Done = true; });
    th.IsBackground = true; th.Start();
  }
  public long Scan(string path, int depth) {
    long total = 0;
    if (depth <= 3) Current = path;
    try {
      DirectoryInfo d = new DirectoryInfo(path);
      foreach (FileInfo f in d.EnumerateFiles()) {
        try { long l = f.Length; total += l; Files++; if (l >= BigFile) lock (BigFiles) { BigFiles.Add(new KeyValuePair<string,long>(f.FullName, l)); } } catch {}
      }
      foreach (DirectoryInfo c in d.EnumerateDirectories()) {
        try { if ((c.Attributes & FileAttributes.ReparsePoint) != 0) continue; } catch { continue; }
        total += Scan(c.FullName, depth + 1);
      }
    } catch {}
    if (depth <= MaxDepth) lock (Folders) { Folders[path] = total; }
    return total;
  }
}
public static class OptNative {
  [DllImport("user32.dll", SetLastError = true)]
  static extern bool SystemParametersInfo(uint a, uint b, int[] c, uint d);
  public static bool MouseAccelOff() { return SystemParametersInfo(0x0004, 0, new int[] {0, 0, 0}, 3); }
}
"@
try { Add-Type -TypeDefinition $cs_src -Language CSharp } catch {}

# ======================= журнал и отмена =======================
$JPATH = Join-Path $here 'journal.json'
$BKDIR = Join-Path $here 'backup'
$JOURNAL = New-Object System.Collections.ArrayList
try { if (Test-Path $JPATH) { $jd = Get-Content $JPATH -Raw -Encoding UTF8 | ConvertFrom-Json; foreach ($j in $jd) { if ($j) { [void]$JOURNAL.Add($j) } } } } catch {}
function Save-Journal { try { ConvertTo-Json -InputObject @($JOURNAL) -Depth 6 | Set-Content -Path $JPATH -Encoding UTF8 } catch {} }
function Log($desc, $undo) {
  [void]$JOURNAL.Add([pscustomobject]@{ Time = (Get-Date -Format 'dd.MM.yyyy HH:mm'); Desc = $desc; Undo = $undo; Undone = $false })
  Save-Journal
}
function RegSet($path, $name, $value, $kind) {
  $existed = $false; $old = $null; $oldKind = $null
  if (Test-Path -LiteralPath $path) {
    $k = Get-Item -LiteralPath $path
    if ($k.GetValueNames() -contains $name) { $existed = $true; $old = $k.GetValue($name, $null, 'DoNotExpandEnvironmentNames'); $oldKind = $k.GetValueKind($name).ToString() }
  } else { New-Item -Path $path -Force | Out-Null }
  New-ItemProperty -LiteralPath $path -Name $name -Value $value -PropertyType $kind -Force | Out-Null
  if ($old -is [byte[]]) { $old = @($old | ForEach-Object { [int]$_ }) }
  return @{ t = 'reg'; p = $path; n = $name; e = $existed; v = $old; k = $oldKind }
}
function UndoOne($u) {
  switch ($u.t) {
    'reg' {
      if ($u.e) { $v = $u.v; if ($u.k -eq 'Binary') { $v = [byte[]]@($u.v) }; New-ItemProperty -LiteralPath $u.p -Name $u.n -Value $v -PropertyType $u.k -Force | Out-Null }
      else { Remove-ItemProperty -LiteralPath $u.p -Name $u.n -Force }
    }
    'multi' { foreach ($x in $u.list) { UndoOne $x } }
    'regimport' { & reg.exe import $u.f 2>$null | Out-Null }
    'power' { & powercfg /setactive $u.g | Out-Null }
    'hib' { & powercfg /h on | Out-Null }
    'trim' { & fsutil behavior set DisableDeleteNotify 1 | Out-Null }
    'task' { Enable-ScheduledTask -TaskName $u.n -TaskPath $u.p | Out-Null }
    'suoff' { [void](Enable-Startup $u.key) }
    'pagefile' { $c = Get-CimInstance Win32_ComputerSystem; Set-CimInstance -InputObject $c -Property @{ AutomaticManagedPagefile = $false } | Out-Null }
  }
}
$script:rpDone = $false
function Ensure-Restore {
  if ($script:rpDone) { return '' }
  $script:rpDone = $true
  $key = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\SystemRestore'
  $old = RegVal $key 'SystemRestorePointCreationFrequency'
  New-ItemProperty -Path $key -Name 'SystemRestorePointCreationFrequency' -Value 0 -PropertyType DWord -Force | Out-Null
  $ok = $true
  try { Checkpoint-Computer -Description 'Оптимизатор: перед изменениями' -RestorePointType MODIFY_SETTINGS -ErrorAction Stop } catch { $ok = $false }
  if ($null -eq $old) { Remove-ItemProperty -Path $key -Name 'SystemRestorePointCreationFrequency' -Force } else { New-ItemProperty -Path $key -Name 'SystemRestorePointCreationFrequency' -Value $old -PropertyType DWord -Force | Out-Null }
  if ($ok) { Log 'Создана точка восстановления' $null; return 'Точка восстановления создана. ' }
  return 'Точку восстановления создать не удалось (защита системы выключена), изменения всё равно можно отменить из журнала. '
}

# ======================= состояние =======================
$ST = @{ scanning = $true; step = ''; n = 0; total = 5; detail = ''; files = 0; procs = @() }
$CLEAN = @(); $SU = @(); $TASKS = @(); $ORPH = @(); $SETS = @(); $SVC = @()
$RECQ = @(); $RECS = @(); $RECP = @()
$sysRows = @(); $volObjs = @(); $physRows = @(); $memRows = @(); $cpuRows = @(); $usedPct = 0; $ramTotalB = 0
$topLevel = @(); $bigFolders = @(); $bigFiles = @(); $deepDone = $false; $deepTime = ''
$script:gpuName = ''
function NewRec($lvl, $area, $text, $fix, $act) { return [pscustomobject]@{ L = $lvl; A = $area; T = $text; F = $fix; Act = $act } }
function Step($t) { $ST.n++; $ST.step = $t; $ST.detail = ''; Say ("[{0}/{1}] {2}" -f $ST.n, $ST.total, $t); Pump; if ($script:appMode -and -not $script:appSeen) { try { if ((AppProcs).Count -gt 0) { $script:appSeen = $true } } catch {} } }

# ======================= HTTP (только 127.0.0.1, со случайным ключом в адресе) =======================
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
$listener.Start()
$PORT = $listener.LocalEndpoint.Port
$TOKEN = [guid]::NewGuid().ToString('N')
$BASE = "http://127.0.0.1:$PORT/$TOKEN/"
$script:quit = $false; $script:pending = ''
$PETDIR = Join-Path $here 'pets'
if (-not (Test-Path $PETDIR)) { New-Item -ItemType Directory -Path $PETDIR -Force | Out-Null }
$rd = Join-Path $PETDIR 'ЧТО СЮДА КЛАСТЬ.txt'
if (-not (Test-Path $rd)) { Set-Content -Path $rd -Encoding UTF8 -Value "Положите сюда GIF, фото (JPG, PNG, WEBP) или короткие видео (MP4, WEBM) с животными.`r`nОни будут показываться на полароидах, пока идёт проверка.`r`nЕсли папка пустая, Оптимизатор берёт настоящих котиков и собак из интернета, а без интернета показывает нарисованных." }
$PETFILES = @(Get-ChildItem -LiteralPath $PETDIR -File | Where-Object { $_.Extension -match '^\.(gif|jpe?g|png|webp|mp4|webm)$' } | Select-Object -First 300)
$MIME = @{ '.gif' = 'image/gif'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.png' = 'image/png'; '.webp' = 'image/webp'; '.mp4' = 'video/mp4'; '.webm' = 'video/webm' }

function Pump { while ($listener.Pending()) { Serve ($listener.AcceptTcpClient()) } }
function Serve($c) {
  $ns = $null
  try {
    $c.ReceiveTimeout = 1500; $c.SendTimeout = 10000
    $ns = $c.GetStream()
    $buf = New-Object byte[] 8192
    $req = ''
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($req.IndexOf("`r`n`r`n") -lt 0 -and $sw.ElapsedMilliseconds -lt 1500) {
      $n = $ns.Read($buf, 0, $buf.Length)
      if ($n -le 0) { break }
      $req += [Text.Encoding]::ASCII.GetString($buf, 0, $n)
    }
    if (-not $req) { return }
    $lines = $req -split "`r`n"
    $line = $lines[0]
    $hostOk = $false
    foreach ($h in $lines) { if ($h -match '^Host:\s*(127\.0\.0\.1|localhost):(\d+)\s*$' -and $Matches[2] -eq [string]$PORT) { $hostOk = $true } }
    $url = ($line -split ' ')[1]
    $code = '200 OK'; $ct = 'text/html'; $body = ''; $bin = $null
    $pfx = "/$TOKEN/"
    if (-not $hostOk -or -not $url -or -not $url.StartsWith($pfx)) { $code = '404 Not Found'; $body = 'not found' }
    else {
      $rest = $url.Substring($pfx.Length)
      $q = @{}; $pth = $rest
      if ($rest.Contains('?')) { $pth = $rest.Substring(0, $rest.IndexOf('?')); foreach ($kv in $rest.Substring($rest.IndexOf('?') + 1).Split('&')) { $a = $kv.Split([char[]]'=', 2); if ($a.Count -eq 2) { $q[$a[0]] = [Uri]::UnescapeDataString($a[1]) } } }
      try {
        if ($pth -eq '') { if ($ST.scanning) { $body = [string](ScanPage) } else { $body = [string](ReportPage) } }
        elseif ($pth -eq 'petlist') { $ct = 'application/json'; $l = @(); for ($pi = 0; $pi -lt $PETFILES.Count; $pi++) { $l += @{ i = $pi; v = [bool]($PETFILES[$pi].Extension -match 'mp4|webm') } }; if ($l.Count -eq 0) { $body = '[]' } else { $body = [string](ConvertTo-Json -InputObject @($l) -Compress) } }
        elseif ($pth -eq 'pet') { $pi = -1; [void][int]::TryParse([string]$q['i'], [ref]$pi); if ($pi -ge 0 -and $pi -lt $PETFILES.Count) { $f = $PETFILES[$pi]; $ct = $MIME[$f.Extension.ToLower()]; $bin = [IO.File]::ReadAllBytes($f.FullName) } else { $code = '404 Not Found'; $body = 'not found' } }
        elseif ($pth -eq 'status') { $ct = 'application/json'; $body = [string](@{ scanning = $ST.scanning; step = $ST.step; n = $ST.n; total = $ST.total; detail = $ST.detail; files = $ST.files; procs = @($ST.procs) } | ConvertTo-Json -Compress) }
        elseif ($pth -eq 'act') {
          $ct = 'application/json'
          if ($ST.scanning) { $r = @{ ok = $false; msg = 'Подождите, идёт проверка.' } }
          else { try { $r = DoAct $q['id'] } catch { $r = @{ ok = $false; msg = "Ошибка: $($_.Exception.Message) (строка $($_.InvocationInfo.ScriptLineNumber))" }; ErrLog $_ } }
          if ($r -is [array]) { $r = $r[-1] }
          $body = [string]($r | ConvertTo-Json -Compress)
        }
        else { $code = '404 Not Found'; $body = 'not found' }
      } catch {
        ErrLog $_
        $code = '500 Internal Server Error'; $ct = 'text/plain'
        $body = "Ошибка Оптимизатора: $($_.Exception.Message)`r`nСтрока: $($_.InvocationInfo.ScriptLineNumber)`r`n$($_.InvocationInfo.Line)"
      }
    }
    if ($bin) { $bytes = $bin; $cs2 = '' } else { $bytes = [Text.Encoding]::UTF8.GetBytes([string]$body); $cs2 = '; charset=utf-8' }
    $hdr = "HTTP/1.1 $code`r`nContent-Type: $ct$cs2`r`nContent-Length: $($bytes.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
    $hb = [Text.Encoding]::ASCII.GetBytes($hdr)
    $ns.Write($hb, 0, $hb.Length); $ns.Write($bytes, 0, $bytes.Length); $ns.Flush()
  } catch { ErrLog $_ } finally { try { $c.Close() } catch {} }
}
function ErrLog($e) {
  $t = "Ошибка: $($e.Exception.Message) | строка $($e.InvocationInfo.ScriptLineNumber): $($e.InvocationInfo.Line.Trim())"
  $ex = $e.Exception; while ($ex) { if ($ex -is [System.IO.IOException] -or $ex -is [System.Net.Sockets.SocketException]) { return }; $ex = $ex.InnerException }
  Write-Host $t -ForegroundColor Red
  try { Add-Content -Path (Join-Path $here 'errors.log') -Value ((Get-Date -Format 'dd.MM HH:mm:ss') + ' ' + $t) -Encoding UTF8 } catch {}
}

# ======================= ПРОВЕРКИ =======================
# --- быстрая часть: система, диски, автозагрузка, настройки, реестр ---
$ScanQuick = {
  $RECQ = @()
  $os = Get-CimInstance Win32_OperatingSystem
  $cs = Get-CimInstance Win32_ComputerSystem
  $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
  $gpus = @(Get-CimInstance Win32_VideoController)
  $ramTotal = [int64]$cs.TotalPhysicalMemory; $ramTotalB = $ramTotal
  $ramFree = [int64]$os.FreePhysicalMemory * 1KB
  $uptime = (Get-Date) - $os.LastBootUpTime
  $build = RegVal 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' 'DisplayVersion'
  $plan = (powercfg /getactivescheme) -join ' '
  $planName = if ($plan -match '\((.+)\)') { $Matches[1] } else { $plan }
  $sysRows = @(
    @('Windows', ("{0} {1} (сборка {2})" -f $os.Caption, $build, $os.BuildNumber)),
    @('Процессор', ("{0}, ядер {1}, потоков {2}" -f $cpu.Name.Trim(), $cpu.NumberOfCores, $cpu.NumberOfLogicalProcessors)),
    @('Память', ("{0}, свободно сейчас {1}" -f (GB $ramTotal), (GB $ramFree))),
    @('Видеокарта', (($gpus | ForEach-Object { "{0} (драйвер {1}, {2:yyyy-MM-dd})" -f $_.Name, $_.DriverVersion, $_.DriverDate }) -join '; ')),
    @('Схема питания', $planName),
    @('Без перезагрузки', ("{0} дн. {1} ч." -f $uptime.Days, $uptime.Hours)),
    @('Права администратора', $(if ($isAdmin) { 'да' } else { 'нет — очистка системных папок и часть настроек не сработают' }))
  )
  if ($ramTotal -lt 8GB) { $RECQ += NewRec 'high' 'Память' ("Всего {0} памяти — для современных игр мало. Закрывайте браузер перед игрой; по возможности добавьте планку до 16 ГБ." -f (GB $ramTotal)) 'совет' $null }
  if ($uptime.TotalDays -gt 7) { $RECQ += NewRec 'low' 'Система' ("Компьютер не перезагружался {0} дней. Перезагрузка освобождает память и доустанавливает обновления." -f $uptime.Days) 'совет' $null }
  foreach ($g in $gpus) {
    if ($g.DriverDate -and ((Get-Date) - $g.DriverDate).TotalDays -gt 365 -and $g.Name -notmatch 'Basic|Remote|Virtual|Parsec|Meta') {
      $RECQ += NewRec 'mid' 'Игры' ("Драйвер видеокарты {0} старше года ({1:yyyy-MM-dd}). Новые драйверы часто заметно ускоряют игры." -f $g.Name, $g.DriverDate) 'откроет сайт производителя' 'tool:drv'
    }
  }
  $script:gpuName = [string](($gpus | Where-Object { $_.Name -notmatch 'Basic|Remote|Virtual|Parsec|Meta' } | Select-Object -First 1).Name)

  # диски
  $volObjs = @()
  foreach ($v in (Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3')) {
    $pct = if ($v.Size) { [math]::Round(100 * $v.FreeSpace / $v.Size) } else { 0 }
    $volObjs += [pscustomobject]@{ Id = $v.DeviceID; Size = [int64]$v.Size; Free = [int64]$v.FreeSpace; Pct = $pct; Label = $v.VolumeName }
    if ($pct -lt 10) { $RECQ += NewRec 'high' 'Место' ("На диске {0} свободно всего {1} ({2}%). Windows и игры тормозят, когда места меньше 10–15%." -f $v.DeviceID, (GB $v.FreeSpace), $pct) 'см. разделы «Место»' $null }
    elseif ($pct -lt 20) { $RECQ += NewRec 'mid' 'Место' ("На диске {0} свободно {1} ({2}%). Желательно держать хотя бы 15–20%." -f $v.DeviceID, (GB $v.FreeSpace), $pct) 'см. разделы «Место»' $null }
  }
  $physRows = @()
  foreach ($d in (Get-PhysicalDisk)) {
    $rel = $null
    try { $rel = $d | Get-StorageReliabilityCounter -ErrorAction Stop } catch {}
    $temp = if ($rel -and $rel.Temperature) { "$($rel.Temperature) °C" } else { '—' }
    $wear = if ($rel -and $null -ne $rel.Wear) { "$($rel.Wear)%" } else { '—' }
    $physRows += ,@($d.FriendlyName, [string]$d.MediaType, (GB $d.Size), [string]$d.HealthStatus, $temp, $wear)
    if ($d.HealthStatus -and [string]$d.HealthStatus -ne 'Healthy') { $RECQ += NewRec 'high' 'Диски' ("Диск {0}: состояние «{1}». Сделайте копию важных данных!" -f $d.FriendlyName, $d.HealthStatus) 'совет' $null }
    if ([string]$d.MediaType -eq 'HDD') {
      $sysDisk = (Get-Partition -DriveLetter ($env:SystemDrive.TrimEnd(':')) | Get-Disk).Number
      if ([string]$d.DeviceId -eq [string]$sysDisk) { $RECQ += NewRec 'high' 'Игры' 'Windows стоит на обычном жёстком диске (HDD). Перенос системы и игр на SSD — самое заметное ускорение из всех возможных.' 'совет' $null }
    }
  }
  $trimOff = ((fsutil behavior query DisableDeleteNotify) -join ' ') -match 'NTFS DisableDeleteNotify\s*=\s*1'

  # автозагрузка
  $SU = @(); $i = 0
  $heavy = 'Steam|EpicGames|Discord|Spotify|Teams|Skype|OneDrive|Dropbox|GoogleDrive|uTorrent|qBittorrent|Origin|EADesktop|Battle\.net|Ubisoft|Uplay|GOG|Telegram|Viber|Zoom|AdobeGCClient|CCXProcess|Creative Cloud|iTunesHelper|Opera|Yandex|Chrome|ACDSee|VPN'
  $keep = 'SecurityHealth|Defender|RtkAud|Realtek|igfx|NVIDIA|AMD|Radeon|Synaptics|ETD|Logi|Razer|Corsair|SteelSeries|Wacom'
  foreach ($s in (Get-CimInstance Win32_StartupCommand)) {
    $i++
    $loc = [string]$s.Location
    $exe = ExePath $s.Command
    $exists = if ($exe -and ($exe -match '\\')) { Test-Path -LiteralPath $exe } else { $true }
    $appKey = $null; $appName = $null; $regPath = $null; $file = $null
    if ($loc -match '\\CurrentVersion\\Run$') {
      $regPath = ToPS $loc
      $hive = ($loc -split '\\SOFTWARE\\', 2)[0]
      if ($loc -match 'Wow6432Node') { $appKey = ToPS ($hive + '\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run32') }
      else { $appKey = ToPS ($hive + '\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run') }
      $appName = $s.Name
    } elseif ($loc -eq 'Startup') { $appKey = 'Registry::HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder'; $appName = $s.Command; $file = Join-Path ([Environment]::GetFolderPath('Startup')) $s.Command }
    elseif ($loc -eq 'Common Startup') { $appKey = 'Registry::HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder'; $appName = $s.Command; $file = Join-Path ([Environment]::GetFolderPath('CommonStartup')) $s.Command }
    if ($file -and -not (Test-Path -LiteralPath $file)) { $file = $null }
    $en = $true
    if ($appKey) { $b = RegVal $appKey $appName; if ($b -is [byte[]] -and $b.Length -gt 0) { $en = (($b[0] -band 1) -eq 0) } }
    $verdict = 'можно оставить'; $vc = 'ok'
    if (-not $exists) { $verdict = 'битая запись: файла нет'; $vc = 'bad' }
    elseif ($s.Command -match $keep -or $s.Name -match $keep) { $verdict = 'нужно (драйвер/устройство)'; $vc = 'ok' }
    elseif ($s.Command -match $heavy -or $s.Name -match $heavy) { $verdict = 'можно отключить'; $vc = 'warn' }
    $SU += [pscustomobject]@{ Id = "su$i"; Name = $s.Name; Cmd = $s.Command; Loc = ($loc -replace 'HKU\\S-1-5-[\d-]+', 'HKCU'); RegPath = $regPath; AppKey = $appKey; AppName = $appName; En = $en; Exists = $exists; Verdict = $verdict; Vc = $vc; File = $file; Off = $null }
  }
  # программы, которые Оптимизатор отключил (запись убрана из автозагрузки и сохранена у нас)
  foreach ($r in (SuStoreList)) {
    $live = @($SU | Where-Object { $_.Name -eq $r.Name -and $_.Loc -eq $r.Loc })
    if ($live.Count -gt 0) {
      # программа сама вернула себя в автозагрузку
      foreach ($l in $live) { if ($l.En) { $l.Verdict = 'снова включилась сама: выключите автозапуск в настройках самой программы'; $l.Vc = 'warn' } }
      SuStoreRemove $r.Key
      continue
    }
    $i++
    $SU += [pscustomobject]@{ Id = "su$i"; Name = $r.Name; Cmd = $r.Cmd; Loc = $r.Loc; RegPath = $null; AppKey = $r.AppKey; AppName = $r.AppName; En = $false; Exists = $true; Verdict = 'отключена Оптимизатором'; Vc = 'ok'; File = $null; Off = $r.Key }
  }
  $enCnt = @($SU | Where-Object { $_.En }).Count
  $heavyOn = @($SU | Where-Object { $_.En -and $_.Vc -eq 'warn' }).Count
  if ($heavyOn -gt 0) { $RECQ += NewRec 'high' 'Автозагрузка' ("При включении запускается {0} программ, из них {1} можно не запускать сразу (лаунчеры, мессенджеры, VPN, облака). Они едят память и процессор и в игре." -f $enCnt, $heavyOn) 'кнопки «Отключить» в разделе «Автозагрузка»' 'goto:su' }
  foreach ($x in ($SU | Where-Object { -not $_.Exists -and $_.RegPath })) { $RECQ += NewRec 'mid' 'Автозагрузка' ("«{0}» запускается при включении, но файла уже нет — битая запись." -f $x.Name) 'удалит запись (можно вернуть)' "sudel:$($x.Id)" }

  $TASKS = @(); $i = 0
  foreach ($t in (Get-ScheduledTask)) {
    if ($t.TaskPath -like '\Microsoft\*') { continue }
    $tr = $t.Triggers | Where-Object { $_.CimClass.CimClassName -match 'Logon|Boot' }
    if (-not $tr) { continue }
    $i++
    $act = ($t.Actions | ForEach-Object { $_.Execute }) -join '; '
    $exe = ExePath $act
    $exists = if ($exe -match '\\') { Test-Path -LiteralPath $exe } else { $true }
    $TASKS += [pscustomobject]@{ Id = "tk$i"; Name = $t.TaskName; Path = $t.TaskPath; Act = $act; Exists = $exists; En = ([string]$t.State -ne 'Disabled') }
  }
  foreach ($x in ($TASKS | Where-Object { -not $_.Exists -and $_.En })) { $RECQ += NewRec 'low' 'Автозагрузка' ("Задача планировщика «{0}» запускает несуществующий файл." -f $x.Name) 'отключит задачу (можно включить)' "tkoff:$($x.Id)" }

  # службы не показываем: их лучше не трогать

  # настройки
  $gm = RegVal 'HKCU:\Software\Microsoft\GameBar' 'AutoGameModeEnabled'
  $dvr1 = RegVal 'HKCU:\System\GameConfigStore' 'GameDVR_Enabled'
  $dvr2 = RegVal 'HKCU:\Software\Microsoft\Windows\CurrentVersion\GameDVR' 'AppCaptureEnabled'
  $bgApps = RegVal 'HKCU:\Software\Microsoft\Windows\CurrentVersion\BackgroundAccessApplications' 'GlobalUserDisabled'
  $mouseAcc = RegVal 'HKCU:\Control Panel\Mouse' 'MouseSpeed'
  $pfAuto = [bool]$cs.AutomaticManagedPagefile
  $pfSum = (Get-CimInstance Win32_PageFileUsage | Measure-Object AllocatedBaseSize -Sum).Sum
  $hibOn = Test-Path "$env:SystemDrive\hiberfil.sys"
  $hibSize = if ($hibOn) { (Get-Item "$env:SystemDrive\hiberfil.sys" -Force).Length } else { 0 }
  $highPerf = ($plan -match '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c|e9a42b02-d5df-448d-aa00-03f14749eb61') -or ($planName -match 'Высок|Висок|High|Макс|Ultimate')  # по коду схемы: название зависит от языка Windows
  $SETS = @(
    [pscustomobject]@{ Id = 'power'; Name = 'Схема питания'; Now = $planName; Good = $highPerf; Lbl = 'Высокая производительность'; Lvl = 'mid'; Why = 'Процессор не сбрасывает частоту — меньше подтормаживаний в играх (ноутбук быстрее разряжается).' },
    [pscustomobject]@{ Id = 'gamemode'; Name = 'Игровой режим Windows'; Now = $(if ($gm -eq 0) { 'выключен' } else { 'включён' }); Good = ($gm -ne 0); Lbl = 'Включить'; Lvl = 'mid'; Why = 'Отдаёт игре приоритет над фоновыми задачами.' },
    [pscustomobject]@{ Id = 'dvr'; Name = 'Фоновая запись игр (Xbox Game Bar)'; Now = $(if ($dvr1 -eq 0 -or $dvr2 -eq 0) { 'выключена' } else { 'включена' }); Good = ($dvr1 -eq 0 -or $dvr2 -eq 0); Lbl = 'Выключить'; Lvl = 'mid'; Why = 'Постоянная запись отнимает несколько FPS.' },
    [pscustomobject]@{ Id = 'bgapps'; Name = 'Фоновые приложения Store'; Now = $(if ($bgApps -eq 1) { 'запрещены' } else { 'разрешены' }); Good = ($bgApps -eq 1); Lbl = 'Запретить'; Lvl = 'low'; Why = 'Меньше фоновой активности и обращений к диску.' },
    [pscustomobject]@{ Id = 'mouse'; Name = 'Ускорение мыши'; Now = $(if ($mouseAcc -eq '0') { 'выключено' } else { 'включено' }); Good = ($mouseAcc -eq '0'); Lbl = 'Выключить'; Lvl = 'low'; Why = 'Прицел в играх перестаёт «плавать».' },
    [pscustomobject]@{ Id = 'trim'; Name = 'TRIM для SSD'; Now = $(if ($trimOff) { 'выключен' } else { 'включён' }); Good = (-not $trimOff); Lbl = 'Включить'; Lvl = 'mid'; Why = 'Без TRIM SSD со временем замедляется.' },
    [pscustomobject]@{ Id = 'pagefile'; Name = 'Файл подкачки'; Now = $(if ($pfAuto) { 'автоматически' } else { "вручную, $pfSum МБ" }); Good = ($pfAuto -or $pfSum -ge 4096); Lbl = 'Автоматически'; Lvl = 'mid'; Why = 'Маленький файл подкачки — причина вылетов игр.' },
    [pscustomobject]@{ Id = 'hib'; Name = 'Гибернация'; Now = $(if ($hibOn) { "включена, файл $(SizeStr $hibSize)" } else { 'выключена' }); Good = (-not $hibOn -or $hibSize -lt 2GB); Lbl = 'Выключить'; Lvl = 'low'; Why = 'Освободит место на диске C:. Пропадут «Гибернация» и быстрый запуск.' }
  )
  foreach ($x in ($SETS | Where-Object { -not $_.Good })) { $RECQ += NewRec $x.Lvl 'Настройки' ("{0}: сейчас «{1}». {2}" -f $x.Name, $x.Now, $x.Why) ("{0} (можно отменить)" -f $x.Lbl.ToLower()) "set:$($x.Id)" }
  $RECQ += NewRec 'low' 'Система' 'Визуальные эффекты Windows (анимации, тени, прозрачность) на слабом ПК стоит упростить: «Обеспечить наилучшее быстродействие» и оставить «Сглаживание шрифтов».' 'откроет окно «Параметры быстродействия»' 'tool:vfx'

  # реестр: остатки удалённых программ
  $ORPH = @(); $i = 0
  foreach ($k in @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall')) {
    foreach ($e in (Get-ChildItem -LiteralPath $k)) {
      $dn = $e.GetValue('DisplayName'); $il = $e.GetValue('InstallLocation'); $us = $e.GetValue('UninstallString')
      if (-not $dn) { continue }
      $ue = ExePath $us
      $missLoc = $il -and ($il.Trim('"').Length -gt 3) -and -not (Test-Path -LiteralPath $il.Trim('"'))
      $missUn = $ue -and ($ue -match '\\') -and ($ue -notmatch 'msiexec') -and -not (Test-Path -LiteralPath $ue)
      if ($missLoc -and $missUn) { $i++; $ORPH += [pscustomobject]@{ Id = "or$i"; Name = $dn; Loc = $il; PS = $e.PSPath; Native = $e.Name; Done = $false } }
    }
  }
  if ($ORPH.Count -gt 0) { $RECQ += NewRec 'low' 'Реестр' ("Найдено {0} записей об удалённых программах (папки и деинсталлятора уже нет). На скорость почти не влияют, но засоряют список программ." -f $ORPH.Count) 'удалит записи (с резервной копией, можно вернуть)' 'orphall' }
}

# --- что можно почистить ---
$ScanSpace = {
  $RECS = @()
  $L = $env:LOCALAPPDATA; $W = $env:windir
  $defs = @(
    @('Временные файлы пользователя старше двух дней', $env:TEMP, 'safe', 'temp', ''),
    @('Временные файлы Windows старше двух дней', "$W\Temp", 'safe', 'temp', ''),
    @('Загруженные обновления Windows', "$W\SoftwareDistribution\Download", 'safe', 'wu', ''),
    @('Кэш оптимизации доставки', "$W\ServiceProfiles\NetworkService\AppData\Local\Microsoft\Windows\DeliveryOptimization\Cache", 'safe', 'do', ''),
    @('Отчёты об ошибках', "$env:ProgramData\Microsoft\Windows\WER", 'safe', 'folder', ''),
    @('Дампы памяти (crash dumps)', "$L\CrashDumps", 'safe', 'folder', ''),
    @('Малые дампы памяти системы', "$W\Minidump", 'safe', 'folder', ''),
    @('Кэш миниатюр', "$L\Microsoft\Windows\Explorer", 'safe', 'pattern', 'thumbcache_*.db'),
    @('Кэш шейдеров DirectX', "$L\D3DSCache", 'shader', 'folder', ''),
    @('Кэш шейдеров NVIDIA', "$L\NVIDIA\DXCache", 'shader', 'folder', ''),
    @('Кэш шейдеров NVIDIA (GL)', "$L\NVIDIA\GLCache", 'shader', 'folder', ''),
    @('Кэш шейдеров AMD', "$L\AMD\DxCache", 'shader', 'folder', ''),
    @('Кэш Chrome', "$L\Google\Chrome\User Data\Default\Cache", 'safe', 'folder', ''),
    @('Кэш кода Chrome', "$L\Google\Chrome\User Data\Default\Code Cache", 'safe', 'folder', ''),
    @('Кэш Edge', "$L\Microsoft\Edge\User Data\Default\Cache", 'safe', 'folder', ''),
    @('Кэш Яндекс.Браузера', "$L\Yandex\YandexBrowser\User Data\Default\Cache", 'safe', 'folder', ''),
    @('Кэш Opera', "$L\Opera Software\Opera Stable\Cache", 'safe', 'folder', ''),
    @('Старая Windows (Windows.old)', "$env:SystemDrive\Windows.old", 'check', 'cleanmgr', ''),
    @('Папка «Загрузки»', "$env:USERPROFILE\Downloads", 'manual', 'open', '')
  )
  foreach ($p in (Get-ChildItem "$L\Mozilla\Firefox\Profiles" -Directory)) { $defs += ,@("Кэш Firefox ($($p.Name))", "$($p.FullName)\cache2", 'safe', 'folder', '') }
  $new = @(); $i = 0
  foreach ($d in $defs) {
    $ST.detail = $d[1]; Pump
    $s = if ($d[3] -eq 'pattern') { PatternSize $d[1] $d[4] } elseif ($d[3] -eq 'temp') { OldTemp $d[1] $false } else { FolderSize $d[1] }
    if ($null -eq $s -or $s -lt 1MB) { continue }
    $i++
    $new += [pscustomobject]@{ Id = "cl$i"; Name = $d[0]; Path = $d[1]; Kind = $d[2]; Mode = $d[3]; Pat = $d[4]; Size = $s; Freed = [int64]0; Done = $false }
  }
  $rb = RecycleSize
  if ($rb -gt 1MB) { $new += [pscustomobject]@{ Id = 'clrb'; Name = 'Корзина'; Path = ''; Kind = 'bin'; Mode = 'rb'; Pat = ''; Size = $rb; Freed = [int64]0; Done = $false } }
  $CLEAN = $new
  $safeTotal = [int64](($CLEAN | Where-Object { $_.Kind -eq 'safe' } | Measure-Object Size -Sum).Sum)
  if ($safeTotal -gt 300MB) { $RECS += NewRec 'mid' 'Место' ("Можно безопасно освободить около {0} (временные файлы, кэши, обновления)." -f (SizeStr $safeTotal)) 'почистит одной кнопкой' 'cleanall' }
}

# --- кто нагружает ---
$ScanProc = {
  $RECP = @()
  $cpuN = [int](Get-CimInstance Win32_Processor | Select-Object -First 1).NumberOfLogicalProcessors; if ($cpuN -lt 1) { $cpuN = 1 }
  $p1 = @{}; foreach ($p in Get-Process) { $p1[$p.Id] = $p.TotalProcessorTime.TotalMilliseconds }
  for ($k = 0; $k -lt 15; $k++) { Start-Sleep -Milliseconds 200; Pump }
  $agg = @{}
  $own = @{}; foreach ($p in (AppProcs)) { $own[[int]$p.ProcessId] = 1 }
  foreach ($p in (Get-Process | Where-Object { $_.Id -ne 0 -and -not $own.ContainsKey($_.Id) })) {
    $n = $p.ProcessName
    if (-not $agg.ContainsKey($n)) { $agg[$n] = [pscustomobject]@{ N = $n; Cnt = 0; Mem = [int64]0; Cpu = 0.0; Desc = '' } }
    $a = $agg[$n]; $a.Cnt++; $a.Mem += $p.WorkingSet64
    if ($p1.ContainsKey($p.Id) -and $p.TotalProcessorTime) { $a.Cpu += ($p.TotalProcessorTime.TotalMilliseconds - $p1[$p.Id]) / 3000 / $cpuN * 100 }
    if (-not $a.Desc -and $p.Description) { $a.Desc = $p.Description }
  }
  $memRows = @($agg.Values | Sort-Object Mem -Descending | Select-Object -First 12)
  $cpuRows = @($agg.Values | Where-Object { $_.N -ne 'Idle' } | Sort-Object Cpu -Descending | Select-Object -First 8)
  $os2 = Get-CimInstance Win32_OperatingSystem
  $usedPct = [math]::Round(100 * (1 - $os2.FreePhysicalMemory / $os2.TotalVisibleMemorySize))
  if ($usedPct -gt 80) { $RECP += NewRec 'high' 'Память' ("Сейчас занято {0}% памяти ещё до игры. Посмотрите таблицу «Память» — что можно закрыть." -f $usedPct) 'совет' $null }
  foreach ($b in ($agg.Values | Where-Object { $_.N -match '^(chrome|msedge|firefox|browser|opera)$' })) {
    if ($b.Mem -gt 1.5GB) { $RECP += NewRec 'mid' 'Игры' ("Браузер {0} сейчас занимает {1}. Закрывайте его перед игрой или отключите в нём «продолжать работу в фоне»." -f $b.N, (SizeStr $b.Mem)) 'закроет окна браузера, вкладки он потом восстановит' "closebr:$($b.N)" }
  }
}

# --- полный обход дисков (долго) ---
$ScanDeep = {
  $roots = @($volObjs | ForEach-Object { $_.Id + '\' })
  $ds = New-Object DiskScan
  $ds.Start([string[]]$roots)
  while (-not $ds.Done) { $ST.detail = $ds.Current; $ST.files = $ds.Files; Pump; Start-Sleep -Milliseconds 150 }
  $topLevel = @(); $bigFolders = @(); $bigFiles = @()
  foreach ($v in $volObjs) {
    $root = $v.Id + '\'
    $used = [math]::Max([double]1, [double]($v.Size - $v.Free))
    $known = [int64]$ds.Folders[$root]
    $tops = $ds.Folders.GetEnumerator() | Where-Object { $_.Key.StartsWith($root, 'OrdinalIgnoreCase') -and ($_.Key.TrimEnd('\') -split '\\').Count -eq 2 } | Sort-Object Value -Descending | Select-Object -First 10
    foreach ($t in $tops) { if ($t.Value -ge 100MB) { $topLevel += [pscustomobject]@{ Drive = $v.Id; Path = $t.Key; Size = [int64]$t.Value; Share = $t.Value / $used; Sys = $false } } }
    $hidden = ($v.Size - $v.Free) - $known
    if ($hidden -gt 2GB) { $topLevel += [pscustomobject]@{ Drive = $v.Id; Path = "$root (системное: файл подкачки, гибернация, точки восстановления)"; Size = [int64]$hidden; Share = $hidden / $used; Sys = $true } }
    $big = @($ds.Folders.GetEnumerator() | Where-Object { $_.Key.StartsWith($root, 'OrdinalIgnoreCase') -and $_.Value -ge 600MB })
    $cand = $big | Where-Object { ($_.Key.TrimEnd('\') -split '\\').Count -ge 3 -and $_.Value -ge 1GB } | Sort-Object Value -Descending
    $picked = @()
    foreach ($c in $cand) {
      $kids = $big | Where-Object { $_.Key.StartsWith($c.Key + '\', 'OrdinalIgnoreCase') -and ($_.Key.Substring($c.Key.Length + 1) -notmatch '\\') -and $_.Value -ge 0.6 * $c.Value }
      if ($kids) { continue }
      if ($picked | Where-Object { $c.Key.StartsWith($_ + '\', 'OrdinalIgnoreCase') -or $_.StartsWith($c.Key + '\', 'OrdinalIgnoreCase') }) { continue }
      $picked += $c.Key
      $bigFolders += [pscustomobject]@{ Path = $c.Key; Size = [int64]$c.Value }
      if ($picked.Count -ge 20) { break }
    }
  }
  foreach ($f in $ds.BigFiles) { $bigFiles += [pscustomobject]@{ Path = $f.Key; Size = [int64]$f.Value } }
  $bigFolders = @($bigFolders | Sort-Object Size -Descending | Select-Object -First 25)
  $bigFiles = @($bigFiles | Sort-Object Size -Descending | Select-Object -First 25)
  $i = 0; foreach ($x in $bigFolders) { $i++; $x | Add-Member -NotePropertyName Id -NotePropertyValue "bf$i" -Force }
  $i = 0; foreach ($x in $bigFiles) { $i++; $x | Add-Member -NotePropertyName Id -NotePropertyValue "bg$i" -Force }
  $i = 0; foreach ($x in $topLevel) { $i++; $x | Add-Member -NotePropertyName Id -NotePropertyValue "tl$i" -Force }
  $deepDone = $true; $deepTime = Get-Date -Format 'dd.MM HH:mm'
}

# ======================= ДЕЙСТВИЯ (кнопки) =======================
function Find($list, $id) { foreach ($x in $list) { if ($x.Id -eq $id) { return $x } }; return $null }
function Clear-Folder($p) {
  if (-not $p -or $p.Length -lt 8 -or -not (Test-Path -LiteralPath $p)) { return }
  $bad = @($env:SystemDrive + '\', $env:windir, $env:USERPROFILE, $env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:ProgramData, $env:LOCALAPPDATA, $env:APPDATA)
  foreach ($b in $bad) { if ($b -and $p.TrimEnd('\') -ieq $b.TrimEnd('\')) { return } }
  Get-ChildItem -LiteralPath $p -Force | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
}
function Do-Clean($it) {
  $before = $it.Size
  try {
  switch ($it.Mode) {
    'folder' { Clear-Folder $it.Path }
    'temp' { [void](OldTemp $it.Path $true) }
    'pattern' { Get-ChildItem -LiteralPath $it.Path -Filter $it.Pat -Force -File | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue } }
    'rb' { Clear-RecycleBin -Force -ErrorAction SilentlyContinue }
    'wu' { Stop-Service wuauserv -Force -ErrorAction SilentlyContinue; Stop-Service bits -Force -ErrorAction SilentlyContinue; Clear-Folder $it.Path; Start-Service bits -ErrorAction SilentlyContinue; Start-Service wuauserv -ErrorAction SilentlyContinue }
    'do' { try { Delete-DeliveryOptimizationCache -Force -ErrorAction Stop | Out-Null } catch {}; Clear-Folder $it.Path }
    default { return [int64]0 }
  }
  } catch { ErrLog $_ }
  $after = switch ($it.Mode) { 'rb' { RecycleSize } 'pattern' { PatternSize $it.Path $it.Pat } 'temp' { OldTemp $it.Path $false } default { FolderSize $it.Path } }
  if ($null -eq $after) { $after = 0 }
  $fr = [int64]($before - $after); if ($fr -lt 0) { $fr = 0 }
  $it.Freed += $fr; $it.Size = $after; $it.Done = $true
  return $fr
}
function Set-One($id) {
  switch ($id) {
    'power' {
      $old = if (((powercfg /getactivescheme) -join ' ') -match '([0-9a-fA-F-]{36})') { $Matches[1] } else { '' }
      $list = (powercfg /list) -join "`n"
      $g = ''
      if ($list -match '(e9a42b02-d5df-448d-aa00-03f14749eb61)') { $g = $Matches[1] }
      elseif ($list -match '(8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c)') { $g = $Matches[1] }
      else { $dup = (powercfg -duplicatescheme 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c) -join ' '; if ($dup -match '([0-9a-fA-F-]{36})') { $g = $Matches[1] } }
      if (-not $g) { return 'Схему «Высокая производительность» включить не удалось.' }
      powercfg /setactive $g | Out-Null
      Log 'Схема питания: высокая производительность' @{ t = 'power'; g = $old }
      return 'Включена схема «Высокая производительность».'
    }
    'gamemode' {
      $u1 = RegSet 'HKCU:\Software\Microsoft\GameBar' 'AutoGameModeEnabled' 1 'DWord'
      $u2 = RegSet 'HKCU:\Software\Microsoft\GameBar' 'AllowAutoGameMode' 1 'DWord'
      Log 'Игровой режим включён' @{ t = 'multi'; list = @($u1, $u2) }
      return 'Игровой режим включён.'
    }
    'dvr' {
      $u1 = RegSet 'HKCU:\System\GameConfigStore' 'GameDVR_Enabled' 0 'DWord'
      $u2 = RegSet 'HKCU:\Software\Microsoft\Windows\CurrentVersion\GameDVR' 'AppCaptureEnabled' 0 'DWord'
      Log 'Фоновая запись игр выключена' @{ t = 'multi'; list = @($u1, $u2) }
      return 'Фоновая запись игр выключена.'
    }
    'bgapps' {
      $u1 = RegSet 'HKCU:\Software\Microsoft\Windows\CurrentVersion\BackgroundAccessApplications' 'GlobalUserDisabled' 1 'DWord'
      Log 'Фоновые приложения запрещены' $u1
      return 'Фоновые приложения запрещены.'
    }
    'mouse' {
      $u1 = RegSet 'HKCU:\Control Panel\Mouse' 'MouseSpeed' '0' 'String'
      $u2 = RegSet 'HKCU:\Control Panel\Mouse' 'MouseThreshold1' '0' 'String'
      $u3 = RegSet 'HKCU:\Control Panel\Mouse' 'MouseThreshold2' '0' 'String'
      try { [void][OptNative]::MouseAccelOff() } catch {}
      Log 'Ускорение мыши выключено' @{ t = 'multi'; list = @($u1, $u2, $u3) }
      return 'Ускорение мыши выключено (если отменить, вернётся после перезахода в Windows).'
    }
    'trim' { fsutil behavior set DisableDeleteNotify 0 | Out-Null; Log 'TRIM включён' @{ t = 'trim' }; return 'TRIM для SSD включён.' }
    'hib' { powercfg /h off | Out-Null; Log 'Гибернация выключена' @{ t = 'hib' }; return 'Гибернация выключена, файл hiberfil.sys удалён.' }
    'pagefile' {
      $c = Get-CimInstance Win32_ComputerSystem
      Set-CimInstance -InputObject $c -Property @{ AutomaticManagedPagefile = $true } | Out-Null
      Log 'Файл подкачки: автоматически' @{ t = 'pagefile' }
      return 'Файл подкачки теперь выбирается автоматически (вступит в силу после перезагрузки).'
    }
  }
  return 'Неизвестная настройка.'
}
function Open-Url($u) { Start-Process explorer.exe ('"' + $u + '"') }

# --- собственное окно программы (Edge в режиме приложения: без вкладок и адресной строки) ---
$script:appDir = Join-Path $env:LOCALAPPDATA 'Optimizator\window'
$script:appSeen = $false; $script:appExe = $null
function Find-Edge {
  # движки на базе Chromium, которые умеют открывать отдельное окно-приложение (--app)
  $names = @('msedge.exe', 'chrome.exe', 'browser.exe', 'brave.exe', 'vivaldi.exe')
  $rel = @('Microsoft\Edge\Application\msedge.exe', 'Microsoft\Edge Beta\Application\msedge.exe', 'Google\Chrome\Application\chrome.exe',
           'Yandex\YandexBrowser\Application\browser.exe', 'BraveSoftware\Brave-Browser\Application\brave.exe', 'Vivaldi\Application\vivaldi.exe')
  foreach ($r in $rel) {
    foreach ($d in @(${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:LOCALAPPDATA)) {
      if (-not $d) { continue }
      $e = Join-Path $d $r
      if (Test-Path -LiteralPath $e) { return $e }
    }
  }
  foreach ($n in $names) {
    foreach ($h in @('HKLM:', 'HKCU:', 'HKLM:\SOFTWARE\WOW6432Node')) {
      $k = if ($h -like '*WOW6432Node') { "$h\Microsoft\Windows\CurrentVersion\App Paths\$n" } else { "$h\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$n" }
      try { $v = (Get-ItemProperty -LiteralPath $k -ErrorAction Stop).'(default)'; if ($v) { $v = $v.Trim('"'); if (Test-Path -LiteralPath $v) { return $v } } } catch {}
    }
  }
  # движок WebView2 есть почти в каждой Windows 10/11, даже если Edge удалён
  foreach ($d in @(${env:ProgramFiles(x86)}, $env:ProgramFiles)) {
    if (-not $d) { continue }
    $w = Get-ChildItem -Path (Join-Path $d 'Microsoft\EdgeWebView\Application\*\msedgewebview2.exe') -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
    if ($w) { return $w.FullName }
  }
  return $null
}
function Open-AppWindow($u) {
  try {
    $edge = Find-Edge
    if (-not $edge) { Write-Host '  Не найден движок для отдельного окна, открываю в браузере.' -ForegroundColor Red; return $false }
    Write-Host ('  Окно: ' + $edge) -ForegroundColor DarkGray
    New-Item -ItemType Directory -Force -Path $script:appDir | Out-Null
    $lnk = Join-Path (Split-Path $script:appDir) 'Оптимизатор.lnk'
    $sh = New-Object -ComObject WScript.Shell
    $sc = $sh.CreateShortcut($lnk)
    $sc.TargetPath = $edge
    $sc.Arguments = ('--app="{0}" --user-data-dir="{1}" --window-size=1360,900 --no-first-run --no-default-browser-check --disable-features=Translate' -f $u, $script:appDir)
    $sc.Save()
    # через проводник: окно запускается без прав администратора, как обычная программа
    $script:appExe = Split-Path $edge -Leaf
    Start-Process explorer.exe ('"' + $lnk + '"')
    for ($k = 0; $k -lt 40; $k++) { Start-Sleep -Milliseconds 100; Pump; if ($k % 5 -eq 4 -and (AppProcs).Count -gt 0) { $script:appSeen = $true; return $true } }
    # через проводник не вышло — запускаем напрямую
    Start-Process -FilePath $edge -ArgumentList $sc.Arguments
    for ($k = 0; $k -lt 40; $k++) { Start-Sleep -Milliseconds 100; Pump; if ($k % 5 -eq 4 -and (AppProcs).Count -gt 0) { $script:appSeen = $true; return $true } }
    Write-Host '  Отдельное окно не запустилось, открываю в браузере.' -ForegroundColor Red
    return $false
  } catch { ErrLog $_; return $false }
}
function AppProcs {
  $key = $script:appDir.ToLower()
  if (-not $script:appExe) { return @() }
  @(Get-CimInstance Win32_Process -Filter ("Name='{0}'" -f $script:appExe) -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Contains($key) })
}
function Close-AppWindow { foreach ($p in (AppProcs)) { try { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue } catch {} } }
Add-Type -Name ConWin -Namespace Opt -MemberDefinition '[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow(); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);' -ErrorAction SilentlyContinue
function Hide-Console { try { [Opt.ConWin]::ShowWindow([Opt.ConWin]::GetConsoleWindow(), 6) | Out-Null } catch {} }
function Remove-Orphan($it) {
  if (-not (Test-Path $BKDIR)) { New-Item -ItemType Directory -Path $BKDIR -Force | Out-Null }
  $f = Join-Path $BKDIR ("uninstall_{0}_{1}.reg" -f ($it.Name -replace '[^\w\-]', '_'), (Get-Date -Format 'yyyyMMdd_HHmmss'))
  & reg.exe export $it.Native $f /y 2>$null | Out-Null
  if (-not (Test-Path $f)) { return "Не удалось сохранить копию «$($it.Name)», запись не тронута." }
  Remove-Item -LiteralPath $it.PS -Recurse -Force
  $it.Done = $true
  Log ("Реестр: удалена запись об удалённой программе «{0}»" -f $it.Name) @{ t = 'regimport'; f = $f }
  return "Запись «$($it.Name)» удалена (копия в папке backup)."
}
function Update-SpaceRec {
  $left = [int64](($CLEAN | Where-Object { $_.Kind -eq 'safe' -and $_.Size -ge 1MB } | Measure-Object Size -Sum).Sum)
  $script:RECS = @($script:RECS | Where-Object { $_.A -ne 'Место' })
  if ($left -gt 300MB) { $script:RECS += NewRec 'low' 'Место' ("Осталось {0} мусора, но эти файлы сейчас заняты открытыми программами (браузер, Steam, мессенджеры). Закройте их и нажмите ещё раз." -f (SizeStr $left)) 'почистит то, что освободилось' 'cleanall' }
  return $left
}
function Close-Browser($name) {
  $own = @{}; foreach ($p in (AppProcs)) { $own[[int]$p.ProcessId] = 1 }
  for ($t = 0; $t -lt 6; $t++) {
    $ps = @(Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object { -not $own.ContainsKey($_.Id) -and $_.MainWindowHandle -ne 0 })
    if ($ps.Count -eq 0) { break }
    foreach ($p in $ps) { try { [void]$p.CloseMainWindow() } catch {} }
    for ($k = 0; $k -lt 8; $k++) { Start-Sleep -Milliseconds 100; Pump }
  }
  $left = @(Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object { -not $own.ContainsKey($_.Id) })
  $mem = [int64](($left | Measure-Object WorkingSet64 -Sum).Sum)
  if ($left.Count -eq 0) { return "Браузер $name закрыт. Вкладки он восстановит при следующем запуске." }
  return "Окна браузера $name закрыты, но он продолжает работать в фоне ($(SizeStr $mem)). Выключите в его настройках «Продолжать работу в фоне» (Chrome: Настройки → Система)."
}
function DoAct($id) {
  if (-not $id) { return @{ ok = $false; msg = 'Нет команды.' } }
  $kind = $id; $arg = ''
  if ($id.Contains(':')) { $kind = $id.Substring(0, $id.IndexOf(':')); $arg = $id.Substring($id.IndexOf(':') + 1) }
  switch ($kind) {
    'clean' {
      $it = Find $CLEAN $arg; if (-not $it) { return @{ ok = $false; msg = 'Не найдено.' } }
      if ($it.Mode -eq 'cleanmgr') { Start-Process cleanmgr.exe; return @{ ok = $true; msg = 'Открыта «Очистка диска». Нажмите «Очистить системные файлы» и отметьте «Предыдущие установки Windows».' } }
      if ($it.Mode -eq 'open') { Open-Url $it.Path; return @{ ok = $true; msg = 'Папка открыта.' } }
      $fr = Do-Clean $it
      [void](Update-SpaceRec)
      Log ("Очистка: {0}, освобождено {1}" -f $it.Name, (SizeStr $fr)) $null
      $extra = if ($it.Size -gt 5MB) { " Осталось $(SizeStr $it.Size): эти файлы сейчас заняты программами (закройте их и повторите)." } else { '' }
      return @{ ok = $true; msg = "Освобождено $(SizeStr $fr).$extra"; reload = $true }
    }
    'cleanall' {
      $sum = [int64]0
      foreach ($it in ($CLEAN | Where-Object { $_.Kind -eq 'safe' -and $_.Size -ge 1MB })) { $ST.detail = $it.Name; $sum += Do-Clean $it }
      Log ("Очистка всего безопасного, освобождено {0}" -f (SizeStr $sum)) $null
      $left = Update-SpaceRec
      $m = "Освобождено $(SizeStr $sum)."
      if ($left -gt 5MB) { $m += " Не удалось удалить $(SizeStr $left): эти файлы сейчас заняты открытыми программами (браузер, Steam, мессенджеры). Закройте их и нажмите ещё раз." }
      return @{ ok = $true; msg = $m; reload = $true }
    }
    'suoff' { return (Toggle-Startup $arg $false) }
    'suon' { return (Toggle-Startup $arg $true) }
    'sudel' {
      $it = Find $SU $arg; if (-not $it -or -not $it.RegPath) { return @{ ok = $false; msg = 'Эту запись удалить нельзя.' } }
      $msgR = Ensure-Restore
      $k = Get-Item -LiteralPath $it.RegPath
      $old = $k.GetValue($it.Name, $null, 'DoNotExpandEnvironmentNames'); $kindV = $k.GetValueKind($it.Name).ToString()
      Remove-ItemProperty -LiteralPath $it.RegPath -Name $it.Name -Force
      Log ("Удалена битая запись автозагрузки: {0}" -f $it.Name) @{ t = 'reg'; p = $it.RegPath; n = $it.Name; e = $true; v = $old; k = $kindV }
      $script:pending = 'quick'
      return @{ ok = $true; msg = $msgR + "Запись «$($it.Name)» удалена."; reload = $true }
    }
    'tkoff' {
      $it = Find $TASKS $arg; if (-not $it) { return @{ ok = $false; msg = 'Не найдено.' } }
      $msgR = Ensure-Restore
      Disable-ScheduledTask -TaskName $it.Name -TaskPath $it.Path | Out-Null
      $it.En = $false
      Log ("Отключена задача планировщика: {0}" -f $it.Name) @{ t = 'task'; n = $it.Name; p = $it.Path }
      return @{ ok = $true; msg = $msgR + "Задача «$($it.Name)» отключена."; reload = $true }
    }
    'tkon' {
      $it = Find $TASKS $arg; if (-not $it) { return @{ ok = $false; msg = 'Не найдено.' } }
      Enable-ScheduledTask -TaskName $it.Name -TaskPath $it.Path | Out-Null; $it.En = $true
      Log ("Включена задача планировщика: {0}" -f $it.Name) $null
      return @{ ok = $true; msg = "Задача «$($it.Name)» включена."; reload = $true }
    }
    'set' {
      $msgR = Ensure-Restore
      $m = Set-One $arg
      $script:pending = 'quick'
      return @{ ok = $true; msg = $msgR + $m; reload = $true }
    }
    'game' {
      $msgR = Ensure-Restore
      $done = @()
      foreach ($x in ($SETS | Where-Object { -not $_.Good -and @('power', 'gamemode', 'dvr', 'bgapps', 'mouse', 'trim', 'pagefile') -contains $_.Id })) { $done += (Set-One $x.Id) }
      $sum = [int64]0
      foreach ($it in ($CLEAN | Where-Object { $_.Kind -eq 'safe' -and $_.Size -ge 1MB })) { $sum += Do-Clean $it }
      [void](Update-SpaceRec)
      if ($sum -gt 0) { Log ("Очистка всего безопасного, освобождено {0}" -f (SizeStr $sum)) $null; $done += "Освобождено $(SizeStr $sum)." }
      $script:pending = 'quick'
      if ($done.Count -eq 0) { return @{ ok = $true; msg = 'Всё уже настроено.'; reload = $true } }
      return @{ ok = $true; msg = $msgR + ($done -join ' ') + ' Автозагрузку проверьте сами — там решать вам.'; reload = $true }
    }
    'ordel' {
      $it = Find $ORPH $arg; if (-not $it -or $it.Done) { return @{ ok = $false; msg = 'Не найдено.' } }
      $msgR = Ensure-Restore
      return @{ ok = $true; msg = $msgR + (Remove-Orphan $it); reload = $true }
    }
    'orphall' {
      $msgR = Ensure-Restore
      $n = 0; foreach ($it in ($ORPH | Where-Object { -not $_.Done })) { [void](Remove-Orphan $it); $n++ }
      return @{ ok = $true; msg = $msgR + "Удалено записей: $n (резервные копии в папке backup)."; reload = $true }
    }
    'open' {
      $it = Find (@($bigFolders) + @($topLevel)) $arg
      if ($it -and (Test-Path -LiteralPath $it.Path)) { Open-Url $it.Path; return @{ ok = $true; msg = 'Папка открыта в проводнике.' } }
      return @{ ok = $false; msg = 'Папка не найдена.' }
    }
    'select' {
      $it = Find $bigFiles $arg
      if ($it -and (Test-Path -LiteralPath $it.Path)) { Start-Process explorer.exe ('/select,"' + $it.Path + '"'); return @{ ok = $true; msg = 'Файл показан в проводнике.' } }
      return @{ ok = $false; msg = 'Файл не найден.' }
    }
    'closebr' {
      if ($arg -notmatch '^(chrome|msedge|firefox|browser|opera)$') { return @{ ok = $false; msg = 'Не найдено.' } }
      $m = Close-Browser $arg
      $script:RECP = @($script:RECP | Where-Object { $_.Act -ne "closebr:$arg" })
      return @{ ok = $true; msg = $m; reload = $true }
    }
    'tool' {
      switch ($arg) {
        'vfx' { Start-Process SystemPropertiesPerformance.exe; return @{ ok = $true; msg = 'Открыто окно «Параметры быстродействия». Выберите «Обеспечить наилучшее быстродействие», затем отметьте «Сглаживание неровностей экранных шрифтов» и нажмите ОК.' } }
        'cleanmgr' { Start-Process cleanmgr.exe; return @{ ok = $true; msg = 'Открыта «Очистка диска».' } }
        'sfc' { Start-Process cmd.exe '/k sfc /scannow'; return @{ ok = $true; msg = 'Запущена проверка системных файлов в отдельном окне (10–20 минут, окно можно свернуть).' } }
        'dism' { Start-Process cmd.exe '/k DISM /Online /Cleanup-Image /RestoreHealth'; return @{ ok = $true; msg = 'Запущено восстановление образа Windows в отдельном окне (до 30 минут, нужен интернет).' } }
        'taskmgr' { Start-Process taskmgr.exe '/7 /startup'; return @{ ok = $true; msg = 'Открыт Диспетчер задач.' } }
        'restore' { $script:rpDone = $false; $m = Ensure-Restore; return @{ ok = $true; msg = $m; reload = $true } }
        'drv' {
          $u = 'https://www.nvidia.com/ru-ru/drivers/'
          if ($script:gpuName -match 'AMD|Radeon') { $u = 'https://www.amd.com/ru/support/download/drivers.html' } elseif ($script:gpuName -match 'Intel') { $u = 'https://www.intel.ru/content/www/ru/ru/download-center/home.html' }
          Open-Url $u; return @{ ok = $true; msg = 'Открыт сайт драйверов.' }
        }
      }
      return @{ ok = $false; msg = 'Неизвестный инструмент.' }
    }
    'undo' {
      $n = [int]$arg
      if ($n -lt 0 -or $n -ge $JOURNAL.Count) { return @{ ok = $false; msg = 'Нет такой записи.' } }
      $j = $JOURNAL[$n]
      if (-not $j.Undo -or $j.Undone) { return @{ ok = $false; msg = 'Это действие отменить нельзя.' } }
      UndoOne $j.Undo
      $j.Undone = $true; Save-Journal
      $script:pending = 'quick'
      return @{ ok = $true; msg = "Отменено: $($j.Desc)."; reload = $true }
    }
    'rescan' { $script:pending = 'full'; return @{ ok = $true; msg = ''; reload = $true; wait = $true } }
    'deep' { $script:pending = 'deep'; return @{ ok = $true; msg = ''; reload = $true; wait = $true } }
    'quit' { $script:quit = $true; return @{ ok = $true; msg = 'Оптимизатор закрыт. Эту вкладку можно закрыть.' } }
  }
  return @{ ok = $false; msg = 'Неизвестная команда.' }
}
$SUOFF = 'Registry::HKEY_CURRENT_USER\Software\Optimizator\StartupOff'
$SUBAK = Join-Path $env:LOCALAPPDATA 'Optimizator\startup-off'
function SuStoreList {
  if (-not (Test-Path -LiteralPath $SUOFF)) { return @() }
  $k = Get-Item -LiteralPath $SUOFF
  foreach ($n in $k.GetValueNames()) {
    try { $o = ([string]$k.GetValue($n)) | ConvertFrom-Json; $o | Add-Member -NotePropertyName Key -NotePropertyValue $n -Force; $o } catch {}
  }
}
function SuStoreGet($key) { foreach ($r in (SuStoreList)) { if ($r.Key -eq $key) { return $r } }; return $null }
function SuStoreRemove($key) { try { Remove-ItemProperty -LiteralPath $SUOFF -Name $key -Force -ErrorAction Stop } catch {} }
function SetApproved($it, $on) {
  if (-not $it.AppKey) { return }
  $b = if ($on) { [byte[]](2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0) } else { [byte[]](3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0) }
  try { RegSet $it.AppKey $it.AppName $b 'Binary' | Out-Null } catch {}
}
function Disable-Startup($it) {
  $key = 's' + [guid]::NewGuid().ToString('N').Substring(0, 12)
  $rec = [ordered]@{ Name = $it.Name; Cmd = $it.Cmd; Loc = $it.Loc; AppKey = $it.AppKey; AppName = $it.AppName; RegPath = $it.RegPath; Val = $null; Kind = $null; File = $null; Bak = $null }
  if ($it.RegPath) {
    $k = Get-Item -LiteralPath $it.RegPath
    $rec.Val = [string]$k.GetValue($it.Name, $null, 'DoNotExpandEnvironmentNames'); $rec.Kind = $k.GetValueKind($it.Name).ToString()
  } else {
    New-Item -ItemType Directory -Force -Path $SUBAK | Out-Null
    $rec.File = $it.File; $rec.Bak = Join-Path $SUBAK ($key + '_' + (Split-Path $it.File -Leaf))
  }
  if (-not (Test-Path -LiteralPath $SUOFF)) { New-Item -Path $SUOFF -Force | Out-Null }
  New-ItemProperty -LiteralPath $SUOFF -Name $key -Value ((New-Object psobject -Property $rec) | ConvertTo-Json -Compress) -PropertyType String -Force | Out-Null
  if ($it.RegPath) { Remove-ItemProperty -LiteralPath $it.RegPath -Name $it.Name -Force -ErrorAction Stop }
  else { Move-Item -LiteralPath $it.File -Destination $rec.Bak -Force -ErrorAction Stop }
  # и отметка «отключено» как в Диспетчере задач: если программа допишет себя обратно, Windows её всё равно не запустит
  SetApproved $it $false
  return $key
}
function Enable-Startup($key) {
  $r = SuStoreGet $key
  if (-not $r) { return $false }
  if ($r.RegPath -and $null -ne $r.Val) {
    if (-not (Test-Path -LiteralPath $r.RegPath)) { New-Item -Path $r.RegPath -Force | Out-Null }
    $kind = if ($r.Kind) { $r.Kind } else { 'String' }
    New-ItemProperty -LiteralPath $r.RegPath -Name $r.Name -Value $r.Val -PropertyType $kind -Force | Out-Null
  }
  if ($r.Bak -and (Test-Path -LiteralPath $r.Bak)) { Move-Item -LiteralPath $r.Bak -Destination $r.File -Force }
  SetApproved $r $true
  SuStoreRemove $key
  return $true
}
function Toggle-Startup($arg, $on) {
  $it = Find $SU $arg
  if (-not $it) { return @{ ok = $false; msg = 'Не найдено, нажмите «Проверить заново».' } }
  $script:pending = 'quick'
  try {
    if ($on) {
      if ($it.Off) { [void](Enable-Startup $it.Off); Log ("Автозагрузка: {0} включена" -f $it.Name) $null }
      elseif ($it.AppKey) { SetApproved $it $true; Log ("Автозагрузка: {0} включена" -f $it.Name) $null }
      else { return @{ ok = $false; msg = 'Эту запись так не переключить, используйте Диспетчер задач.' } }
      return @{ ok = $true; msg = "«$($it.Name)» снова запускается при включении."; reload = $true; wait = $true }
    }
    $msgR = Ensure-Restore
    if ($it.RegPath -or $it.File) {
      $key = Disable-Startup $it
      Log ("Автозагрузка: {0} отключена" -f $it.Name) @{ t = 'suoff'; key = $key }
      $still = $false
      if ($it.RegPath) { $still = $null -ne (RegVal $it.RegPath $it.Name) } else { $still = Test-Path -LiteralPath $it.File }
      if ($still) { return @{ ok = $false; msg = "Не получилось убрать «$($it.Name)» из автозагрузки: запись защищена. Попробуйте через Диспетчер задач."; reload = $true } }
    } elseif ($it.AppKey) {
      SetApproved $it $false; Log ("Автозагрузка: {0} отключена" -f $it.Name) $null
    } else { return @{ ok = $false; msg = 'Эту запись так не переключить, используйте Диспетчер задач.' } }
    return @{ ok = $true; msg = $msgR + "«$($it.Name)» больше не запускается при включении. Саму программу можно открывать как обычно. Если она вернёт себя сама, Оптимизатор это покажет."; reload = $true; wait = $true }
  } catch { ErrLog $_; return @{ ok = $false; msg = 'Ошибка: ' + $_.Exception.Message; reload = $true } }
}

# ======================= СТРАНИЦЫ =======================
$CSS = @'
body{font-family:"Segoe UI",Arial,sans-serif;margin:0;color:#e8e2d6;background:#23262b;
 background-image:linear-gradient(rgba(255,255,255,.025) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.025) 1px,transparent 1px);background-size:32px 32px}
.wrap{max-width:1250px;margin:0 auto;padding:0 24px 60px}
:root{--acc:#f5a623;--accd:#c77d0a;--acc3:#f5c66b}
:root[data-theme=blue]{--acc:#3d9df6;--accd:#1b6fc0;--acc3:#8cc8ff}
:root[data-theme=green]{--acc:#5bbf47;--accd:#2f8a22;--acc3:#a8e08f}
:root[data-theme=purple]{--acc:#a678f0;--accd:#6f45b8;--acc3:#c9aefc}
.hazard{height:14px;background:repeating-linear-gradient(-45deg,var(--acc) 0 18px,#1b1b1b 18px 36px)}
.hazard.run{background-size:51px 51px;animation:hz 1s linear infinite}
@keyframes hz{from{background-position:0 0}to{background-position:51px 0}}
.top{background:#2f3339;border-bottom:4px solid var(--acc);box-shadow:0 4px 0 #111}
.top .wrap{display:flex;align-items:center;gap:18px;padding-top:16px;padding-bottom:16px}
.logo{width:56px;height:56px;border-radius:10px;background:var(--acc);color:#1b1b1b;font:900 34px/56px "Arial Black",Impact,sans-serif;text-align:center;box-shadow:inset 0 -5px 0 var(--accd),0 3px 0 #111}
h1{margin:0;font:900 34px "Arial Black",Impact,sans-serif;letter-spacing:1px;color:var(--acc);text-transform:uppercase;text-shadow:0 3px 0 #111}
.sub{color:#b9b2a5;font-size:14px}
.tb{margin-left:auto;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
h2{font:900 20px "Arial Black",Impact,sans-serif;text-transform:uppercase;letter-spacing:1px;color:#1b1b1b;background:var(--acc);display:inline-block;padding:6px 14px;margin:34px 0 8px;border-radius:6px 6px 0 0;box-shadow:0 3px 0 #111}
h3{color:var(--acc3);font-weight:600;margin:18px 0 6px}
table{border-collapse:collapse;width:100%;margin:6px 0 10px;font-size:14px;background:#272a2f}
th,td{border:1px solid #444a53;padding:6px 9px;text-align:left;vertical-align:middle}
th{background:#3a3f47;color:var(--acc3);font-weight:600}td{word-break:break-word}tr:nth-child(even) td{background:#2b2e34}.muted{color:#7c776e}
td.r{text-align:right;white-space:nowrap}td.bt{white-space:nowrap;width:1%}
.rec{padding:9px 12px;margin:7px 0;border-left:10px solid #666;background:#272a2f;border-radius:4px;box-shadow:0 2px 0 #15171a;display:flex;align-items:center;gap:12px}
.rec .tx{flex:1}.rec.high{border-color:#e0302a}.rec.mid{border-color:#f5a623}.rec.low,.rec.ok{border-color:#5fb35a}
.tag{font:900 11px "Arial Black",sans-serif;text-transform:uppercase;padding:2px 6px;border-radius:3px;background:#444;color:#eee}
.high .tag{background:#e0302a}.mid .tag{background:#f5a623;color:#1b1b1b}.low .tag{background:#5fb35a;color:#1b1b1b}
.fix{font-size:13px;color:#9fd39b;margin-top:4px}.note{color:#b9b2a5;font-size:14px;margin:4px 0}
.b{font:700 13px "Segoe UI",Arial,sans-serif;background:var(--acc);color:#1b1b1b;border:0;border-radius:6px;padding:6px 12px;cursor:pointer;box-shadow:inset 0 -3px 0 var(--accd),0 2px 0 #111;white-space:nowrap}
.b:hover{filter:brightness(1.1)}.b:active{transform:translateY(2px);box-shadow:inset 0 -1px 0 var(--accd)}
.b.g{background:#5fb35a;box-shadow:inset 0 -3px 0 #3f8a3b,0 2px 0 #111}.b.r{background:#e0302a;color:#fff;box-shadow:inset 0 -3px 0 #a01d18,0 2px 0 #111}
.b.gray{background:#565c66;color:#eee;box-shadow:inset 0 -3px 0 #3c4048,0 2px 0 #111}.b.big{font-size:17px;padding:12px 22px}
.b[disabled]{opacity:.5;cursor:wait}
.done{color:#9fd39b;font-weight:600;white-space:nowrap}
.st-ok{color:#9fd39b}.st-warn{color:#f5c66b}.st-bad{color:#ff7a6b;font-weight:600}
/* шкалы */
.bar{position:relative;height:22px;min-width:150px;background:#17191c;border-radius:7px;overflow:hidden;box-shadow:inset 0 2px 4px #000,0 1px 0 #3d424a}
.bar i{position:absolute;left:0;top:0;bottom:0;border-radius:7px;
 background-image:linear-gradient(180deg,rgba(255,255,255,.28),rgba(255,255,255,0) 55%,rgba(0,0,0,.25)),repeating-linear-gradient(-45deg,rgba(255,255,255,.13) 0 7px,transparent 7px 14px);
 box-shadow:inset 0 -3px 0 rgba(0,0,0,.25);animation:grow .9s ease-out}
.bar span{position:absolute;right:8px;top:0;line-height:22px;font-size:12px;font-weight:700;color:#fff;text-shadow:0 1px 2px #000}
@keyframes grow{from{width:0}}
.hero{display:flex;gap:16px;align-items:center;background:#2f3339;border:2px solid var(--acc);border-radius:10px;padding:14px 18px;margin-top:22px;box-shadow:0 4px 0 #111}
.hero .tx{flex:1;font-size:15px}
.legend{font-size:13px;color:#b9b2a5;margin:4px 0}.legend i{display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:-1px;margin:0 4px 0 10px}
#toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);max-width:700px;background:#1b1b1b;border:2px solid var(--acc);color:#eee;padding:12px 18px;border-radius:8px;box-shadow:0 6px 20px #000;display:none;z-index:9;font-size:15px}
.tools{display:flex;gap:8px;flex-wrap:wrap}
/* обзор: кольца */
.dash{display:flex;flex-wrap:wrap;gap:18px;margin-top:10px}
.card{background:#2f3339;border:2px solid #3d424a;border-radius:10px;padding:14px;box-shadow:0 4px 0 #15171a}
.dn{width:150px;text-align:center}
.ring{width:130px;height:130px;margin:0 auto;border-radius:50%;position:relative;box-shadow:0 0 0 4px #1b1d21,0 4px 0 6px #111;animation:pop .7s ease-out}
.hole{position:absolute;inset:18px;border-radius:50%;background:#2f3339;display:flex;flex-direction:column;align-items:center;justify-content:center;box-shadow:inset 0 3px 6px #000}
.hole b{font:900 24px "Arial Black",Impact,sans-serif;color:#fff}.hole small{font-size:12px;color:#b9b2a5}
.dt{margin-top:12px;font-weight:600;color:var(--acc3);font-size:14px}
.card.mem{border-color:#3fa9f5;box-shadow:inset 0 4px 0 #3fa9f5,0 4px 0 #15171a;background:#28313b}.card.mem .dt{color:#7cc4ff}
@keyframes pop{from{transform:scale(.6) rotate(-90deg);opacity:0}}
.kpi{min-width:170px;display:flex;flex-direction:column;justify-content:center;gap:6px}
.kpi b{font:900 34px "Arial Black",Impact,sans-serif;color:var(--acc);text-shadow:0 3px 0 #111}.kpi span{color:#b9b2a5;font-size:14px}
/* карта диска */
.map{display:flex;height:44px;border-radius:8px;overflow:hidden;box-shadow:inset 0 2px 4px #000,0 3px 0 #111;background:#17191c;margin:6px 0}
.map div{height:100%;min-width:3px;position:relative;background-image:linear-gradient(180deg,rgba(255,255,255,.25),rgba(255,255,255,0) 50%,rgba(0,0,0,.25));border-right:2px solid #17191c;
 display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:#111;overflow:hidden;white-space:nowrap;animation:grow2 1s ease-out}
.map div.free{background:repeating-linear-gradient(-45deg,#2a2d32 0 8px,#22252a 8px 16px);color:#888}
@keyframes grow2{from{flex-grow:0;opacity:0}}
.chips{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13px;color:#cfc8ba;margin-bottom:14px}.chips i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:5px;vertical-align:-1px}
/* режим «сухая статистика» */
body.dry .viz{display:none!important}
body.dry .bar{background:none;box-shadow:none;height:auto;min-width:0}
body.dry .bar i{display:none}
body.dry .bar span{position:static;color:#e8e2d6;text-shadow:none;font-weight:400;line-height:normal}
/* фоны комплекса: светлый, бежевый, тёмно-синий */
:root[data-bg=light]{--o-bg:#eef0f3;--o-card:#fff;--o-deep:#f1f3f6;--o-alt:#f6f7f9;--o-th:#e4e7ec;--o-line:#cfd4db;--o-ink:#1f2328;--o-head:#111418;--o-soft:#5f6670;--o-grid:rgba(0,0,0,.035);--o-sh:#c3c8d0;--o-bar:#dfe3e9;--o-ok:#2e7d32;--o-warn:#a15c00;--o-bad:#c62828;--o-acc3:var(--accd)}
:root[data-bg=sepia]{--o-bg:#efe6d2;--o-card:#f8f1e1;--o-deep:#f2e8d4;--o-alt:#f4ecda;--o-th:#e6d9bd;--o-line:#d4c3a0;--o-ink:#3b2f22;--o-head:#2b2016;--o-soft:#7a6a55;--o-grid:rgba(90,60,20,.05);--o-sh:#cdbb94;--o-bar:#e2d4b5;--o-ok:#2e6b2a;--o-warn:#8a5200;--o-bad:#b3261e;--o-acc3:var(--accd)}
:root[data-bg=navy]{--o-bg:#111a2b;--o-card:#1a2740;--o-deep:#16223a;--o-alt:#1d2b47;--o-th:#22324f;--o-line:#2a3a58;--o-ink:#dfe7f5;--o-head:#fff;--o-soft:#8fa0bd;--o-grid:rgba(120,160,255,.04);--o-sh:#070b14;--o-bar:#0c1422;--o-ok:#9fd39b;--o-warn:#f5c66b;--o-bad:#ff7a6b;--o-acc3:var(--acc3)}
:root[data-bg] body{color:var(--o-ink);background-color:var(--o-bg);background-image:linear-gradient(var(--o-grid) 1px,transparent 1px),linear-gradient(90deg,var(--o-grid) 1px,transparent 1px)}
:root[data-bg] .top,:root[data-bg] .hero,:root[data-bg] .card,:root[data-bg] .hole{background:var(--o-card)}
:root[data-bg] .top,:root[data-bg] .hero,:root[data-bg] .card,:root[data-bg] h2,:root[data-bg] .rec{box-shadow:0 4px 0 var(--o-sh)}
:root[data-bg] .card{border-color:var(--o-line)}
:root[data-bg] table,:root[data-bg] .rec{background:var(--o-deep)}
:root[data-bg] tr:nth-child(even) td{background:var(--o-alt)}
:root[data-bg] th{background:var(--o-th)}:root[data-bg] th,:root[data-bg] td{border-color:var(--o-line)}
:root[data-bg] h3,:root[data-bg] th,:root[data-bg] .dt{color:var(--o-acc3)}
:root[data-bg] .sub,:root[data-bg] .note,:root[data-bg] .legend,:root[data-bg] .muted,:root[data-bg] .hole small,:root[data-bg] .kpi span,:root[data-bg] .chips,:root[data-bg] .info .d{color:var(--o-soft)}
:root[data-bg] .hole b{color:var(--o-head)}
:root[data-bg] .fix,:root[data-bg] .done,:root[data-bg] .st-ok{color:var(--o-ok)}:root[data-bg] .st-warn{color:var(--o-warn)}:root[data-bg] .st-bad{color:var(--o-bad)}
:root[data-bg] .bar,:root[data-bg] .map,:root[data-bg] .pbar{background:var(--o-bar);box-shadow:inset 0 1px 3px rgba(0,0,0,.25)}
:root[data-bg] .map div.free{background:repeating-linear-gradient(-45deg,var(--o-deep) 0 8px,var(--o-bar) 8px 16px)}
:root[data-bg] .ring{box-shadow:0 0 0 4px var(--o-line),0 4px 0 6px var(--o-sh)}:root[data-bg] .hole{box-shadow:inset 0 2px 5px rgba(0,0,0,.25)}
:root[data-bg] .card.mem{background:var(--o-card)}
:root[data-bg] h1,:root[data-bg] .kpi b,:root[data-bg] .info .s{text-shadow:none}
:root[data-bg] .b.gray{background:var(--o-th);color:var(--o-ink);box-shadow:inset 0 -3px 0 var(--o-line)}
:root[data-bg] body.dry .bar span{color:var(--o-ink)}
:root[data-bg=navy] .rec,:root[data-bg=navy] table{background:var(--o-deep)}
'@

$SCANCSS = @'
#scan{position:relative;height:calc(100vh - 140px);min-height:520px;overflow:hidden}
.gear{position:absolute;left:50%;top:40%;width:170px;height:170px;margin:-85px 0 0 -85px;border-radius:50%;
 background:radial-gradient(circle,#23262b 0 26%,var(--acc) 27% 60%,transparent 61%),repeating-conic-gradient(var(--acc) 0 15deg,transparent 15deg 30deg);
 animation:spin 4s linear infinite;filter:drop-shadow(0 6px 0 #111)}
.gear.g2{width:100px;height:100px;margin:-150px 0 0 45px;animation:spin2 2.6s linear infinite;opacity:.85}
.gear.g3{width:70px;height:70px;margin:30px 0 0 -150px;animation:spin2 1.9s linear infinite;opacity:.7}
@keyframes spin{to{transform:rotate(360deg)}}@keyframes spin2{to{transform:rotate(-360deg)}}
.info{position:absolute;left:0;right:0;top:60%;text-align:center;z-index:2}
.info .s{position:relative;font:900 24px "Arial Black",Impact,sans-serif;color:var(--acc);text-transform:uppercase;text-shadow:0 3px 0 #111}
.info .d{color:#b9b2a5;font-size:14px;margin-top:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 40px}
.pbar{width:460px;max-width:100%;height:24px;margin:16px auto 0;background:#1b1d21;border:2px solid #444;border-radius:8px;overflow:hidden}
.pbar i{display:block;height:100%;width:0;background:repeating-linear-gradient(-45deg,var(--acc) 0 14px,var(--accd) 14px 28px);background-size:40px 40px;animation:hz2 .8s linear infinite;transition:width .6s}
@keyframes hz2{from{background-position:0 0}to{background-position:40px 0}}
.bub{position:absolute;bottom:-60px;padding:6px 12px;border-radius:16px;font:700 13px "Segoe UI",Arial,sans-serif;color:#1b1b1b;white-space:nowrap;
 box-shadow:inset 0 -3px 0 rgba(0,0,0,.25),0 3px 0 #111;animation:rise linear forwards;opacity:.6;z-index:0}
.gear,.info{z-index:1}
@keyframes rise{0%{transform:translate(0,0) rotate(-4deg)}50%{transform:translate(30px,-55vh) rotate(4deg)}100%{transform:translate(-20px,-115vh) rotate(-3deg)}}
.pol{position:absolute;bottom:-240px;width:176px;background:#fbfaf6;padding:8px 8px 6px;border-radius:3px;box-shadow:0 10px 22px rgba(0,0,0,.65);animation:fly linear forwards;z-index:0;transform-origin:50% 50%}
.ph{width:160px;height:124px;overflow:hidden;position:relative;box-shadow:inset 0 0 0 1px rgba(0,0,0,.18),inset 0 0 18px rgba(0,0,0,.18)}
.cap{font:15px "Segoe Print","Comic Sans MS",cursive;color:#3a3a3a;text-align:center;margin-top:4px;height:22px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@keyframes fly{0%{transform:translate(0,0) rotate(var(--r1)) scale(var(--s))}50%{transform:translate(var(--dx),-60vh) rotate(var(--r2)) scale(var(--s))}100%{transform:translate(0,-130vh) rotate(var(--r1)) scale(var(--s))}}
.act{position:absolute;left:0;bottom:6px;width:112px;height:69px}
.pet{width:112px;height:69px;overflow:visible;display:block}
.pet .leg{transform-box:fill-box;transform-origin:50% 0}
.pet .tail{transform-box:fill-box;transform-origin:100% 100%;animation:wag .35s ease-in-out infinite alternate}
.pet .head{transform-box:fill-box;transform-origin:20% 90%}
.pet .ear{transform-box:fill-box;transform-origin:50% 0;animation:wag .4s ease-in-out infinite alternate}
.pet .tongue{animation:pant .25s ease-in-out infinite alternate}
@keyframes wag{from{transform:rotate(-14deg)}to{transform:rotate(16deg)}}
@keyframes pant{from{transform:translateY(0)}to{transform:translateY(1.5px)}}
@keyframes legA{from{transform:rotate(30deg)}to{transform:rotate(-30deg)}}
@keyframes bob{from{transform:translateY(0)}to{transform:translateY(-3px)}}
.run .leg.a,.zoom .leg.a{animation:legA .22s linear infinite alternate}
.run .leg.b,.zoom .leg.b{animation:legA .22s linear infinite alternate-reverse}
.zoom .leg.a,.zoom .leg.b{animation-duration:.13s}
.run .pet,.zoom .pet{animation:bob .22s ease-in-out infinite alternate}
.run{animation:runx 3.4s linear infinite}
.zoom{animation:runx 1.7s linear infinite}
@keyframes runx{0%{transform:translateX(-115px)}48%{transform:translateX(165px)}50%{transform:translateX(165px) scaleX(-1)}98%{transform:translateX(-115px) scaleX(-1)}100%{transform:translateX(-115px)}}
.jump,.roll,.play{left:24px}
.jump{animation:jmp 1.1s ease-in-out infinite}
@keyframes jmp{0%,100%{transform:translateY(0) scale(1.05,.88)}15%{transform:translateY(0) scale(1,1)}45%{transform:translateY(-40px) rotate(-10deg)}75%{transform:translateY(0) rotate(4deg)}85%{transform:translateY(0) scale(1.06,.9)}}
.jump .leg.a{animation:legA .55s ease-in-out infinite alternate}.jump .leg.b{animation:legA .55s ease-in-out infinite alternate-reverse}
.roll{animation:roll 2s ease-in-out infinite;transform-origin:50% 60%}
@keyframes roll{0%{transform:translate(-30px,0) rotate(0)}20%{transform:translate(-20px,-14px) rotate(-30deg)}60%{transform:translate(25px,-4px) rotate(360deg)}75%{transform:translate(28px,0) rotate(360deg)}100%{transform:translate(-30px,0) rotate(360deg)}}
.roll .leg.a{animation:legA .3s linear infinite alternate}.roll .leg.b{animation:legA .3s linear infinite alternate-reverse}
.play{animation:pounce 1.6s ease-in-out infinite}
@keyframes pounce{0%,100%{transform:translate(0,0)}30%{transform:translate(-8px,3px) scale(1.06,.9)}45%{transform:translate(20px,-18px) rotate(-12deg)}60%{transform:translate(14px,0) rotate(3deg)}80%{transform:translate(4px,0)}}
.play .head{animation:nod .4s ease-in-out infinite alternate}
.play .tail{animation-duration:.18s}
@keyframes nod{from{transform:rotate(-10deg)}to{transform:rotate(8deg)}}
.ph .real{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .6s;z-index:2}
.ph .real.on{opacity:1;animation:kb 9s ease-in-out infinite alternate}
@keyframes kb{from{transform:scale(1)}to{transform:scale(1.12) translate(-3%,-2%)}}
.info .panel{display:inline-block;background:rgba(27,29,33,.88);padding:14px 26px 16px;border-radius:12px;box-shadow:0 4px 0 #111;max-width:80%}
'@

$JS = @'
(function(){ var t=document.createElement('button'); t.id='totop'; t.title='Наверх'; t.textContent='▲';
 t.style.cssText='position:fixed;right:24px;bottom:24px;width:56px;height:56px;border-radius:12px;border:0;background:var(--acc);color:#1b1b1b;font-size:24px;font-weight:900;cursor:pointer;box-shadow:0 4px 0 var(--accd),0 6px 16px rgba(0,0,0,.5);display:none;z-index:60';
 t.onclick=function(){ window.scrollTo({top:0,behavior:'smooth'}); };
 document.addEventListener('DOMContentLoaded',function(){ document.body.appendChild(t); });
 window.addEventListener('scroll',function(){ t.style.display=window.scrollY>500?'block':'none'; }); })();
function toast(t){if(!t)return;var e=document.getElementById('toast');e.textContent=t;e.style.display='block';clearTimeout(window._tt);window._tt=setTimeout(function(){e.style.display='none'},9000);}
function applyMode(){var dry=false;try{dry=localStorage.getItem('optMode')==='dry'}catch(e){}document.body.classList.toggle('dry',dry);var m=document.getElementById('mode');if(m)m.textContent=dry?'Режим: сухая статистика':'Режим: графики';}
document.addEventListener('click',function(ev){
  var mb=ev.target.closest('#mode'); if(mb){ var dry=document.body.classList.contains('dry'); try{localStorage.setItem('optMode',dry?'viz':'dry')}catch(e){} applyMode(); return; }
  var b=ev.target.closest('button.b'); if(!b) return;
  var id=b.getAttribute('data-id'); if(!id) return;
  if(id.indexOf('goto:')===0){ document.getElementById(id.substring(5)).scrollIntoView({behavior:'smooth'}); return; }
  if(id==='clean:clrb' && !b.sure){ var was=b.textContent; b.sure=true; b.classList.add('r'); b.textContent='Точно очистить? Вернуть нельзя'; setTimeout(function(){ if(b.disabled) return; b.sure=false; b.classList.remove('r'); b.textContent=was; },6000); return; }
  if(id==='quit'){ var bye=function(){ document.title='Оптимизатор закрыт'; document.body.innerHTML="<div style='display:flex;align-items:center;justify-content:center;height:100vh;flex-direction:column;font:700 28px Segoe UI,sans-serif;color:#f5a623;text-align:center'>Оптимизатор закрыт<div style='font-size:16px;color:#aaa;margin-top:12px;font-weight:400'>Окно программы закрылось само. Эту вкладку можно закрыть.</div></div>"; try{window.open('','_self');window.close();}catch(e){} }; fetch('act?id=quit').then(bye,bye); return; }
  var all=document.querySelectorAll('button.b'); for(var i=0;i<all.length;i++) all[i].disabled=true;
  var old=b.textContent; b.textContent='Выполняю...';
  fetch('act?id='+encodeURIComponent(id)).then(function(r){return r.json()}).then(function(r){
    if(r.reload){ try{sessionStorage.setItem('msg', r.msg||''); sessionStorage.setItem('y', window.scrollY);}catch(e){} setTimeout(function(){ location.reload(); }, r.wait?400:50); }
    else { toast(r.msg||''); for(var i=0;i<all.length;i++) all[i].disabled=false; b.textContent=old; }
  }).catch(function(){ toast('Оптимизатор не отвечает. Окно программы закрыто?'); for(var i=0;i<all.length;i++) all[i].disabled=false; b.textContent=old; });
});
applyMode();
window.addEventListener('load',function(){ try{ var m=sessionStorage.getItem('msg'); var y=sessionStorage.getItem('y'); if(y) window.scrollTo(0,+y); if(m){ toast(m); } sessionStorage.removeItem('msg'); sessionStorage.removeItem('y'); }catch(e){} });
'@

$SCANJS = @'
var PETS = {
  corgi: function(){ return '<svg viewBox="0 0 130 80" class="pet">'
   + '<g class="tail"><ellipse cx="26" cy="36" rx="7" ry="5" fill="#e8913a"/></g>'
   + '<g class="leg b"><rect x="36" y="50" width="8" height="14" rx="3" fill="#d27d2c"/><rect x="36" y="60" width="8" height="5" rx="2" fill="#fff"/></g>'
   + '<g class="leg a"><rect x="72" y="50" width="8" height="14" rx="3" fill="#d27d2c"/><rect x="72" y="60" width="8" height="5" rx="2" fill="#fff"/></g>'
   + '<ellipse cx="58" cy="44" rx="34" ry="15" fill="#e8913a"/><ellipse cx="62" cy="52" rx="24" ry="7" fill="#fff"/>'
   + '<g class="leg a"><rect x="44" y="52" width="8" height="13" rx="3" fill="#e8913a"/><rect x="44" y="60" width="8" height="5" rx="2" fill="#fff"/></g>'
   + '<g class="leg b"><rect x="80" y="52" width="8" height="13" rx="3" fill="#e8913a"/><rect x="80" y="60" width="8" height="5" rx="2" fill="#fff"/></g>'
   + '<g class="head"><polygon points="82,26 86,4 96,22" fill="#e8913a"/><polygon points="85,22 87,10 92,21" fill="#f7c9a0"/>'
   + '<polygon points="94,22 104,4 106,27" fill="#e8913a"/><polygon points="97,21 103,10 104,23" fill="#f7c9a0"/>'
   + '<circle cx="94" cy="34" r="14" fill="#e8913a"/><ellipse cx="106" cy="39" rx="10" ry="7" fill="#fff"/>'
   + '<circle cx="114" cy="36" r="3" fill="#222"/><circle cx="99" cy="30" r="2.4" fill="#222"/><circle cx="99.8" cy="29.3" r=".8" fill="#fff"/>'
   + '<path d="M106 44 Q110 47 113 43" stroke="#222" stroke-width="1.5" fill="none"/><ellipse class="tongue" cx="110" cy="47" rx="2.5" ry="3.5" fill="#ff7a8a"/></g>'
   + '</svg>'; },
  oriental: function(c){ c = c || '#a9a2b8'; return '<svg viewBox="0 0 130 80" class="pet">'
   + '<g class="tail"><path d="M30 38 Q8 34 10 12" stroke="'+c+'" stroke-width="5" stroke-linecap="round" fill="none"/></g>'
   + '<g class="leg b"><rect x="38" y="44" width="5" height="22" rx="2.5" fill="'+c+'" opacity=".8"/></g>'
   + '<g class="leg a"><rect x="74" y="44" width="5" height="22" rx="2.5" fill="'+c+'" opacity=".8"/></g>'
   + '<ellipse cx="57" cy="40" rx="29" ry="11" fill="'+c+'"/>'
   + '<g class="leg a"><rect x="45" y="44" width="5" height="22" rx="2.5" fill="'+c+'"/></g>'
   + '<g class="leg b"><rect x="81" y="44" width="5" height="22" rx="2.5" fill="'+c+'"/></g>'
   + '<g class="head"><polygon points="82,26 78,2 94,20" fill="'+c+'"/><polygon points="84,22 82,9 90,19" fill="#f2b8c6"/>'
   + '<polygon points="96,20 110,2 104,27" fill="'+c+'"/><polygon points="98,20 107,9 103,24" fill="#f2b8c6"/>'
   + '<ellipse cx="94" cy="31" rx="12" ry="11" fill="'+c+'"/><ellipse cx="104" cy="35" rx="6" ry="5" fill="'+c+'"/>'
   + '<ellipse cx="91" cy="29" rx="3.2" ry="2.2" fill="#7ed957"/><ellipse cx="91" cy="29" rx="1" ry="2" fill="#111"/>'
   + '<ellipse cx="100" cy="29" rx="3.2" ry="2.2" fill="#7ed957"/><ellipse cx="100" cy="29" rx="1" ry="2" fill="#111"/>'
   + '<polygon points="107,34 110,34 108.5,36" fill="#e57a9a"/><path d="M110 37 L120 35 M110 38 L120 39" stroke="#555" stroke-width=".7"/></g>'
   + '</svg>'; },
  cat: function(c){ c = c || '#333'; return '<svg viewBox="0 0 130 80" class="pet">'
   + '<g class="tail"><path d="M30 42 Q14 40 16 22 Q18 14 24 16" stroke="'+c+'" stroke-width="7" stroke-linecap="round" fill="none"/></g>'
   + '<g class="leg b"><rect x="38" y="46" width="7" height="18" rx="3.5" fill="'+c+'" opacity=".85"/></g>'
   + '<g class="leg a"><rect x="72" y="46" width="7" height="18" rx="3.5" fill="'+c+'" opacity=".85"/></g>'
   + '<ellipse cx="56" cy="42" rx="28" ry="14" fill="'+c+'"/>'
   + '<g class="leg a"><rect x="45" y="48" width="7" height="17" rx="3.5" fill="'+c+'"/><ellipse cx="48.5" cy="64" rx="4.5" ry="2.5" fill="#fff"/></g>'
   + '<g class="leg b"><rect x="79" y="48" width="7" height="17" rx="3.5" fill="'+c+'"/><ellipse cx="82.5" cy="64" rx="4.5" ry="2.5" fill="#fff"/></g>'
   + '<g class="head"><polygon points="80,24 82,8 92,20" fill="'+c+'"/><polygon points="96,20 106,8 106,26" fill="'+c+'"/>'
   + '<circle cx="94" cy="32" r="14" fill="'+c+'"/><ellipse cx="98" cy="38" rx="7" ry="5" fill="#fff"/>'
   + '<circle cx="90" cy="29" r="3.5" fill="#ffd34d"/><ellipse cx="90" cy="29" rx="1.1" ry="2.8" fill="#111"/>'
   + '<circle cx="101" cy="29" r="3.5" fill="#ffd34d"/><ellipse cx="101" cy="29" rx="1.1" ry="2.8" fill="#111"/>'
   + '<polygon points="96,35 100,35 98,37.5" fill="#ff8fa6"/><path d="M101 38 L114 36 M101 39 L114 41" stroke="#ccc" stroke-width=".7"/></g>'
   + '</svg>'; },
  dog: function(){ return '<svg viewBox="0 0 130 80" class="pet">'
   + '<g class="tail"><path d="M28 36 Q16 26 20 14" stroke="#8b5a2b" stroke-width="5" stroke-linecap="round" fill="none"/></g>'
   + '<g class="leg b"><rect x="38" y="46" width="8" height="19" rx="3" fill="#7a4d24"/></g>'
   + '<g class="leg a"><rect x="72" y="46" width="8" height="19" rx="3" fill="#7a4d24"/></g>'
   + '<ellipse cx="56" cy="42" rx="30" ry="14" fill="#fff"/><ellipse cx="50" cy="38" rx="16" ry="10" fill="#8b5a2b"/>'
   + '<g class="leg a"><rect x="45" y="48" width="8" height="18" rx="3" fill="#fff"/></g>'
   + '<g class="leg b"><rect x="80" y="48" width="8" height="18" rx="3" fill="#fff"/></g>'
   + '<g class="head"><circle cx="94" cy="32" r="14" fill="#8b5a2b"/><ellipse cx="106" cy="38" rx="10" ry="7" fill="#fff"/><path d="M93 20 Q97 30 95 44" stroke="#fff" stroke-width="5" fill="none"/>'
   + '<g class="ear"><ellipse cx="86" cy="34" rx="6" ry="12" fill="#5c3818"/></g>'
   + '<circle cx="100" cy="29" r="2.6" fill="#222"/><circle cx="100.8" cy="28.3" r=".8" fill="#fff"/><circle cx="115" cy="36" r="3.2" fill="#222"/>'
   + '<ellipse class="tongue" cx="108" cy="46" rx="2.6" ry="4" fill="#ff7a8a"/></g>'
   + '</svg>'; }
};
var SCENES = [
  'linear-gradient(#8fd3ff 0 62%,#6cc04a 62% 100%)',
  'linear-gradient(#ffb36b 0%,#ff7e8a 45%,#7a5a9e 62%,#4f8a3c 62% 100%)',
  'linear-gradient(#f3e3c3 0 64%,#b07a4a 64% 100%)',
  'linear-gradient(#c9e8ff 0 60%,#f4f4f4 60% 100%)',
  'linear-gradient(#1f2a4a 0%,#3b4d7a 62%,#2f5a33 62% 100%)'
];
var ACTS = ['run','jump','roll','play','run','zoom'];
function makePet(){
  var keys=['corgi','oriental','cat','dog','corgi','oriental'];
  var k=keys[Math.floor(Math.random()*keys.length)];
  if(k==='oriental') return PETS.oriental(['#a9a2b8','#e9dcc5','#7a6f66','#c08a5a'][Math.floor(Math.random()*4)]);
  if(k==='cat') return PETS.cat(['#333','#ff9f45','#8d8d8d','#f1f1f1'][Math.floor(Math.random()*4)]);
  return PETS[k]();
}
function polaroid(caption){
  var m=pickMedia();
  if(!m && (Date.now()-T0<9000 || READY.length)) return null; // ждём настоящих зверей, рисованные только если интернета нет
  var e=document.createElement('div'); e.className='pol';
  var act=ACTS[Math.floor(Math.random()*ACTS.length)];
  if(m){ e.innerHTML='<div class="ph" style="background:#222"></div><div class="cap"></div>'; putMedia(e.querySelector('.ph'),m); }
  else e.innerHTML='<div class="ph" style="background:'+SCENES[Math.floor(Math.random()*SCENES.length)]+'"><div class="act '+act+'">'+makePet()+'</div></div><div class="cap"></div>';
  e.querySelector('.cap').textContent=caption||'';
  return e;
}

var MEDIA=[], localMode=false, T0=Date.now(), FRESH=[], READY=[], loading=0, fails=0;
// заранее загружаем живых (анимированных) зверей и показываем только уже загруженных
function preload(url,video){
  loading++;
  var done=function(ok){ loading--; if(ok){ var m={u:url,v:video}; FRESH.push(m); READY.push(m); if(READY.length>40) READY.shift(); } else fails++; };
  if(video){ var v=document.createElement('video'); v.muted=true; v.preload='auto'; v.oncanplaythrough=function(){ v.oncanplaythrough=null; done(true); }; v.onerror=function(){ done(false); }; v.src=url; v.load(); }
  else { var im=new Image(); im.onload=function(){ done(true); }; im.onerror=function(){ done(false); }; im.src=url; }
}
function feed(){
  if(loading>=4 || FRESH.length>=6) return;
  if(localMode){ var m=MEDIA[Math.floor(Math.random()*MEDIA.length)]; preload('pet?i='+m.i,m.v); return; }
  if(fails>25 && READY.length===0) return; // интернета нет
  if(Math.random()<0.55){ preload('https://cataas.com/cat/gif?t='+Date.now()+'_'+Math.floor(Math.random()*1e6),false); }
  else { loading++; fetch('https://random.dog/woof.json?filter=jpg,jpeg,png,JPG,JPEG,PNG').then(function(x){return x.json()}).then(function(j){ loading--; var u=j.url||''; if(!/\.(gif|mp4|webm)$/i.test(u)){ fails++; return; } preload(u,/\.(mp4|webm)$/i.test(u)); }).catch(function(){ loading--; fails++; }); }
}
fetch('petlist').then(function(r){return r.json()}).then(function(l){ if(l && l.length){ MEDIA=l; localMode=true; } }).catch(function(){}).then(function(){ for(var k=0;k<4;k++) feed(); setInterval(feed,700); });
function pickMedia(){
  if(FRESH.length) return FRESH.shift();
  if(READY.length) return READY[Math.floor(Math.random()*READY.length)];
  return null;
}
function putMedia(ph,m){
  var el;
  if(m.v){ el=document.createElement('video'); el.muted=true; el.autoplay=true; el.loop=true; el.setAttribute('playsinline',''); el.setAttribute('muted',''); }
  else { el=document.createElement('img'); el.alt=''; }
  el.className='real on';
  el.src=m.u; ph.appendChild(el);
  if(m.v){ try{ el.play(); }catch(e){} }
}
var procs=[];
function spawn(){
  var sc=document.getElementById('scan'); if(!sc) return;
  if(sc.querySelectorAll('.pol').length>9) return;
  var cap=procs.length?procs[Math.floor(Math.random()*procs.length)]:'';
  var e=polaroid(cap); if(!e) return;
  e.style.left=(2+Math.random()*86)+'%';
  e.style.setProperty('--r1',(Math.random()*24-12).toFixed(1)+'deg');
  e.style.setProperty('--r2',(Math.random()*24-12).toFixed(1)+'deg');
  e.style.setProperty('--dx',(Math.random()*80-40).toFixed(0)+'px');
  e.style.setProperty('--s',(0.8+Math.random()*0.35).toFixed(2));
  var d=13+Math.random()*6; e.style.animationDuration=d.toFixed(1)+'s';
  sc.appendChild(e);
  setTimeout(function(){ e.remove(); }, d*1000+500);
}
spawn(); setInterval(spawn, 1500);
function poll(){
  fetch('status').then(function(r){return r.json()}).then(function(s){
    if(!s.scanning){ location.reload(); return; }
    if(s.procs && s.procs.length) procs=s.procs;
    document.getElementById('st').textContent=s.step||'Готовлюсь...';
    var d=s.detail||''; if(s.files) d+=(d?' · ':'')+'файлов: '+s.files.toLocaleString('ru-RU');
    document.getElementById('dt').textContent=d;
    var p=s.total?Math.round(100*(Math.max(0,s.n-1)+0.5)/s.total):0;
    document.getElementById('pb').style.width=p+'%';
    setTimeout(poll, 600);
  }).catch(function(){ setTimeout(poll, 1500); });
}
poll();
'@

function Head($title, $extraCss) { return "<!DOCTYPE html><html lang='ru'><head><meta charset='utf-8'><title>$(HE $title)</title><style>$CSS$extraCss</style></head><body>" }
function TopBar($run, $buttons) {
  $hz = if ($run) { 'hazard run' } else { 'hazard' }
  return "<div class='$hz'></div><div class='top'><div class='wrap'><div class='logo'>О</div><div><h1>Оптимизатор</h1><div class='sub'>Компьютер $(HE $env:COMPUTERNAME) · версия $VER</div></div><div class='tb'>$buttons</div></div></div><div class='$hz'></div>"
}
function ScanPage {
  return (Head 'Оптимизатор — проверка' $SCANCSS) + (TopBar $true '') + "<div id='scan'><div class='gear'></div><div class='gear g2'></div><div class='gear g3'></div><div class='info'><div class='panel'><div class='s' id='st'>Готовлюсь...</div><div class='d' id='dt'></div><div class='pbar'><i id='pb'></i></div><div class='d'>Идёт проверка, ничего не меняется. Можно просто смотреть на зверей.</div></div></div></div><script>$SCANJS</script></body></html>"
}
function Table($head, $rows) {
  if ($rows -and @($rows).Count -gt 0 -and -not ($rows[0] -is [array])) { $rows = ,$rows }
  $o = "<table><tr>" + (($head | ForEach-Object { "<th>$(HE $_)</th>" }) -join '') + '</tr>'
  foreach ($r in $rows) { $o += '<tr>' + (($r | ForEach-Object { "<td>$(HE $_)</td>" }) -join '') + '</tr>' }
  if (-not $rows -or @($rows).Count -eq 0) { $o += "<tr><td colspan='$($head.Count)' class='muted'>ничего не найдено</td></tr>" }
  return $o + '</table>'
}
function Legend($g, $y, $r) { return "<div class='legend viz'>Цвет шкалы:<i style='background:$GRN'></i>$g<i style='background:$YEL'></i>$y<i style='background:$RED'></i>$r</div>" }
function DiskMap($v) {
  # цветная «карта» диска: крупные папки, остальное, свободно
  $segs = @($topLevel | Where-Object { $_.Drive -eq $v.Id } | Sort-Object Size -Descending)
  $total = [math]::Max([double]1, [double]$v.Size)
  $o = "<div class='viz'><h3>Диск $(HE $v.Id) $(HE $v.Label) — $(GB $v.Size)</h3><div class='map'>"
  $chips = ''; $k = 0; $sum = [int64]0
  foreach ($s in $segs) {
    $col = if ($s.Sys) { '#8a8f99' } else { $PALETTE[$k % $PALETTE.Count] }
    if (-not $s.Sys) { $k++ }
    $pct = 100 * $s.Size / $total; $sum += $s.Size
    $name = if ($s.Sys) { 'системное' } else { Split-Path $s.Path -Leaf }
    $lbl = if ($pct -ge 7) { HE $name } else { '' }
    $o += "<div style='flex:$(Inv $pct) 1 0;background-color:$col' title='$(HE $s.Path) — $(SizeStr $s.Size)'>$lbl</div>"
    $chips += "<span><i style='background:$col'></i>$(HE $name) <b>$(SizeStr $s.Size)</b></span>"
  }
  $other = ($v.Size - $v.Free) - $sum
  if ($other -gt 0) { $o += "<div style='flex:$(Inv (100 * $other / $total)) 1 0;background-color:#5c6370' title='Остальное — $(SizeStr $other)'></div>"; $chips += "<span><i style='background:#5c6370'></i>остальное <b>$(SizeStr $other)</b></span>" }
  $o += "<div class='free' style='flex:$(Inv (100 * $v.Free / $total)) 1 0' title='Свободно — $(SizeStr $v.Free)'>$(if ($v.Pct -ge 8) { 'свободно ' + (SizeStr $v.Free) } else { '' })</div>"
  $chips += "<span><i style='background:#2a2d32;border:1px solid #555'></i>свободно <b>$(SizeStr $v.Free)</b></span>"
  return $o + "</div><div class='chips'>$chips</div></div>"
}

function ReportPage {
  $o = Head 'Оптимизатор' ''
  $o += TopBar $false ("<button class='b gray' id='mode'>Режим: графики</button>" + (Btn 'rescan' 'Проверить заново' 'gray') + $(if (-not $Embed) { Btn 'quit' 'Выход' 'gray' }))
  $o += "<div class='wrap'>"
  if (-not $isAdmin) { $o += "<div class='rec high'><div class='tx'><span class='tag'>важно</span> Оптимизатор запущен без прав администратора — очистка системных папок и часть настроек не сработают. Закройте и запустите START.cmd снова, ответив «Да» на запрос Windows.</div></div>" }

  # обзор (графики)
  $all = @($RECQ) + @($RECS) + @($RECP)
  $nHigh = @($all | Where-Object { $_.L -eq 'high' }).Count; $nMid = @($all | Where-Object { $_.L -eq 'mid' }).Count
  $safeLeft = [int64](($CLEAN | Where-Object { $_.Kind -eq 'safe' -and -not $_.Done } | Measure-Object Size -Sum).Sum)
  $o += "<div class='dash viz'>"
  foreach ($v in $volObjs) { $u = 1 - $v.Pct / 100; $col = if ($v.Pct -lt 10) { $RED } elseif ($v.Pct -lt 20) { $YEL } else { $GRN }; $o += "<div class='card'>" + (Donut $u $col ("{0}%" -f (100 - $v.Pct)) ("свободно " + (GB $v.Free)) ("Диск " + $v.Id)) + "</div>" }
  $mcol = if ($usedPct -gt 85) { $RED } elseif ($usedPct -gt 70) { $YEL } else { '#3fa9f5' }
  $o += "<div class='card mem'>" + (Donut ($usedPct / 100) $mcol "$usedPct%" ("занято из " + (GB $ramTotalB)) 'Оперативная память') + "</div>"
  $o += "<div class='card kpi'><b>$(SizeStr $safeLeft)</b><span>можно освободить безопасно</span><b style='color:$(if ($nHigh) { $RED } elseif ($nMid) { $YEL } else { $GRN })'>$($nHigh + $nMid)</b><span>важных и желательных советов</span></div>"
  $o += "</div>"

  # главная кнопка
  $todo = @($SETS | Where-Object { -not $_.Good -and @('power', 'gamemode', 'dvr', 'bgapps', 'mouse', 'trim', 'pagefile') -contains $_.Id })
  if ($todo.Count -eq 0 -and $safeLeft -lt 50MB) { $o += "<div class='hero'><div class='tx'><b>Настроить для игр.</b> Компьютер уже настроен. Можно проверить автозагрузку и место на дисках ниже.</div><span class='done'>✓ готово</span></div>" }
  else {
    $heroTx = "Одной кнопкой: создать точку восстановления, применить $($todo.Count) настроек (" + (($todo | ForEach-Object { $_.Name.ToLower() }) -join ', ') + ") и удалить мусор ($(SizeStr $safeLeft)). Каждую настройку можно вернуть в журнале внизу, удалённый мусор — нет. Корзину и кэш шейдеров эта кнопка не трогает."
    $o += "<div class='hero'><div class='tx'><b>Настроить для игр.</b> $(HE $heroTx)</div>$(Btn 'game' 'Настроить для игр' 'big')</div>"
  }

  # рекомендации
  $o += "<h2>Рекомендации</h2>"
  $order = @{ high = 0; mid = 1; low = 2 }; $lvlName = @{ high = 'важно'; mid = 'желательно'; low = 'по желанию' }
  if ($all.Count -eq 0) { $o += "<div class='rec ok'><div class='tx'>Серьёзных проблем не найдено.</div></div>" }
  foreach ($r in ($all | Sort-Object { $order[$_.L] })) {
    $btn = ''
    if ($r.Act) {
      $lbl = switch -Wildcard ($r.Act) { 'goto:*' { 'Перейти' } 'tool:*' { 'Открыть' } 'cleanall' { 'Почистить' } 'closebr:*' { 'Закрыть браузер' } 'orphall' { 'Удалить записи' } default { 'Исправить' } }
      $btn = Btn $r.Act $lbl ''
    }
    $o += "<div class='rec $($r.L)'><div class='tx'><span class='tag'>$($lvlName[$r.L])</span> <b>$(HE $r.A):</b> $(HE $r.T)<div class='fix'>Что сделает: $(HE $r.F)</div></div>$btn</div>"
  }

  # настройки
  $o += "<h2 id='sets'>Настройки для игр</h2><table><tr><th>Настройка</th><th>Сейчас</th><th>Зачем</th><th></th></tr>"
  foreach ($x in $SETS) {
    $cell = if ($x.Good) { "<span class='done'>✓ в порядке</span>" } else { Btn "set:$($x.Id)" $x.Lbl '' }
    $cls = if ($x.Good) { 'st-ok' } else { 'st-warn' }
    $o += "<tr><td>$(HE $x.Name)</td><td class='$cls'>$(HE $x.Now)</td><td class='note'>$(HE $x.Why)</td><td class='bt'>$cell</td></tr>"
  }
  $o += "</table>"

  # место: что почистить
  $maxC = [int64](($CLEAN | Measure-Object Size -Maximum).Maximum); if ($maxC -lt 1) { $maxC = 1 }
  $o += "<h2>Место: что можно почистить</h2><div class='note'>Безопасно можно освободить ещё <b>$(SizeStr $safeLeft)</b>. " + $(if ($safeLeft -gt 1MB) { Btn 'cleanall' 'Почистить всё безопасное' 'g' } else { '' }) + "</div>" + (Legend 'до 100 МБ' '100 МБ – 1 ГБ' 'больше 1 ГБ')
  $o += "<table><tr><th>Что</th><th style='width:32%'>Размер</th><th>Можно ли удалить</th><th></th></tr>"
  foreach ($c in $CLEAN) {
    $kindTx = switch ($c.Kind) { 'safe' { 'безопасно' } 'check' { 'если откат Windows не нужен' } 'shader' { 'можно, но игры первое время будут подтормаживать' } 'bin' { 'посмотрите сначала сами: вернуть будет нельзя' } default { 'смотреть вручную' } }
    $act = switch ($c.Mode) { 'cleanmgr' { Btn "clean:$($c.Id)" 'Очистка диска' 'gray' } 'open' { Btn "clean:$($c.Id)" 'Открыть папку' 'gray' } default { Btn "clean:$($c.Id)" 'Удалить' 'g' } }
    if ($c.Done -and $c.Size -lt 1MB) { $act = "<span class='done'>✓ освобождено $(SizeStr $c.Freed)</span>" }
    elseif ($c.Done) { $act = "<span class='done'>✓ $(SizeStr $c.Freed)</span> " + $act }
    $o += "<tr><td title='$(HE $c.Path)'>$(HE $c.Name)</td><td>$(Bar ($c.Size / $maxC) (SizeColor $c.Size 100MB 1GB) (SizeStr $c.Size))</td><td>$kindTx</td><td class='bt'>$act</td></tr>"
  }
  if ($CLEAN.Count -eq 0) { $o += "<tr><td colspan='4' class='muted'>чисто</td></tr>" }
  $o += "</table>"

  # диски
  $o += "<h2>Диски</h2>" + (Legend 'свободно больше 20%' '10–20%' 'меньше 10%') + "<table><tr><th>Раздел</th><th>Размер</th><th>Свободно</th><th style='width:40%'>Занято</th></tr>"
  foreach ($v in $volObjs) { $col = if ($v.Pct -lt 10) { $RED } elseif ($v.Pct -lt 20) { $YEL } else { $GRN }; $o += "<tr><td>$(HE $v.Id) $(HE $v.Label)</td><td class='r'>$(GB $v.Size)</td><td class='r'>$(GB $v.Free)</td><td>$(Bar ((100 - $v.Pct) / 100) $col ("занято {0}%, свободно {1}%" -f (100 - $v.Pct), $v.Pct))</td></tr>" }
  $o += "</table>" + (Table @('Физический диск', 'Тип', 'Размер', 'Состояние', 'Температура', 'Износ') $physRows)

  # что больше всего занимает место
  $o += "<h2>Что больше всего занимает место</h2>"
  if (-not $deepDone) { $o += "<div class='note'>Не подсчитано. " + (Btn 'deep' 'Подсчитать (5–7 минут)' '') + "</div>" }
  else {
    $o += "<div class='note'>Подсчитано $deepTime. " + (Btn 'deep' 'Пересчитать' 'gray') + "</div>"
    foreach ($v in $volObjs) { $o += DiskMap $v }
    $o += "<h3>По папкам верхнего уровня</h3>" + (Legend 'меньше 10% занятого' '10–30%' 'больше 30%') + "<table><tr><th>Папка</th><th>Размер</th><th style='width:32%'>Доля от занятого на диске</th><th></th></tr>"
    foreach ($t in $topLevel) { $col = if ($t.Share -ge 0.3) { $RED } elseif ($t.Share -ge 0.1) { $YEL } else { $GRN }; $ob = if (-not $t.Sys -and (Test-Path -LiteralPath $t.Path)) { Btn "open:$($t.Id)" 'Открыть' 'gray' } else { '' }; $o += "<tr><td>$(HE $t.Path)</td><td class='r'>$(SizeStr $t.Size)</td><td>$(Bar $t.Share $col ('{0:N0}%' -f (100 * $t.Share)))</td><td class='bt'>$ob</td></tr>" }
    $o += "</table>"
    $maxF = [int64](($bigFolders | Measure-Object Size -Maximum).Maximum); if ($maxF -lt 1) { $maxF = 1 }
    $o += "<h3>Самые тяжёлые папки</h3><div class='note'>Самая конкретная папка, которая занимает основное место (например, отдельная игра, а не вся папка Steam). Удалять игры и программы лучше через «Установленные приложения» или их лаунчер.</div>" + (Legend 'до 10 ГБ' '10–50 ГБ' 'больше 50 ГБ') + "<table><tr><th>Папка</th><th style='width:32%'>Размер</th><th></th></tr>"
    foreach ($t in $bigFolders) { $o += "<tr><td>$(HE $t.Path)</td><td>$(Bar ($t.Size / $maxF) (SizeColor $t.Size 10GB 50GB) (SizeStr $t.Size))</td><td class='bt'>$(Btn "open:$($t.Id)" 'Открыть' 'gray')</td></tr>" }
    if ($bigFolders.Count -eq 0) { $o += "<tr><td colspan='3' class='muted'>ничего крупного</td></tr>" }
    $o += "</table>"
    $maxB = [int64](($bigFiles | Measure-Object Size -Maximum).Maximum); if ($maxB -lt 1) { $maxB = 1 }
    $o += "<h3>Самые большие файлы (от 300 МБ)</h3>" + (Legend 'до 2 ГБ' '2–10 ГБ' 'больше 10 ГБ') + "<table><tr><th>Файл</th><th style='width:32%'>Размер</th><th></th></tr>"
    foreach ($t in $bigFiles) { $o += "<tr><td>$(HE $t.Path)</td><td>$(Bar ($t.Size / $maxB) (SizeColor $t.Size 2GB 10GB) (SizeStr $t.Size))</td><td class='bt'>$(Btn "select:$($t.Id)" 'Показать' 'gray')</td></tr>" }
    if ($bigFiles.Count -eq 0) { $o += "<tr><td colspan='3' class='muted'>нет</td></tr>" }
    $o += "</table>"
  }

  # автозагрузка
  $enCnt = @($SU | Where-Object { $_.En }).Count
  $o += "<h2 id='su'>Автозагрузка ($enCnt включено)</h2><div class='note'>«Отключить» — программа не стартует вместе с Windows, но открывается как обычно. Это то же самое, что в Диспетчере задач. " + (Btn 'tool:taskmgr' 'Открыть Диспетчер задач' 'gray') + "</div>"
  $o += "<table><tr><th>Программа</th><th>Состояние</th><th>Оценка</th><th>Команда</th><th></th></tr>"
  foreach ($x in ($SU | Sort-Object @{ e = { switch ($_.Vc) { 'bad' { 0 } 'warn' { 1 } default { 2 } } } }, Name)) {
    $btns = ''
    if (-not $x.Exists -and $x.RegPath) { $btns += Btn "sudel:$($x.Id)" 'Удалить запись' 'r' }
    if ($x.AppKey -or $x.Off) { if ($x.En) { $btns += ' ' + (Btn "suoff:$($x.Id)" 'Отключить' '') } else { $btns += ' ' + (Btn "suon:$($x.Id)" 'Включить' 'gray') } }
    $stc = if ($x.En) { 'st-warn' } else { 'muted' }
    $o += "<tr><td><b>$(HE $x.Name)</b><div class='muted' style='font-size:12px'>$(HE $x.Loc)</div></td><td class='$stc'>$(if ($x.En) { 'вкл' } else { 'выкл' })</td><td class='st-$($x.Vc)'>$(HE $x.Verdict)</td><td style='font-size:12px'>$(HE $x.Cmd)</td><td class='bt'>$btns</td></tr>"
  }
  $o += "</table>"
  $o += "<h3>Задачи планировщика при входе/загрузке (не Microsoft)</h3><table><tr><th>Задача</th><th>Состояние</th><th>Что запускает</th><th></th></tr>"
  foreach ($x in $TASKS) {
    $stt = if (-not $x.En) { 'выключена' } elseif (-not $x.Exists) { 'битая: файла нет' } else { 'включена' }
    $cl = if (-not $x.Exists -and $x.En) { 'st-bad' } elseif ($x.En) { 'st-warn' } else { 'muted' }
    $bt = if ($x.En) { Btn "tkoff:$($x.Id)" 'Отключить' '' } else { Btn "tkon:$($x.Id)" 'Включить' 'gray' }
    $o += "<tr><td>$(HE $x.Name)</td><td class='$cl'>$stt</td><td style='font-size:12px'>$(HE $x.Act)</td><td class='bt'>$bt</td></tr>"
  }
  if ($TASKS.Count -eq 0) { $o += "<tr><td colspan='4' class='muted'>нет</td></tr>" }
  $o += "</table>"

  # нагрузка
  $o += "<h2>Нагрузка сейчас</h2><div style='max-width:520px'>$(Bar ($usedPct / 100) $mcol ("память занята на $usedPct%"))</div>"
  $maxM = [int64](($memRows | Measure-Object Mem -Maximum).Maximum); if ($maxM -lt 1) { $maxM = 1 }
  $o += "<h3>Память</h3>" + (Legend 'до 500 МБ' '0,5–1,5 ГБ' 'больше 1,5 ГБ') + "<table><tr><th>Процесс</th><th>Описание</th><th>Копий</th><th style='width:32%'>Память</th></tr>"
  foreach ($m in $memRows) { $o += "<tr><td>$(HE $m.N)</td><td>$(HE $m.Desc)</td><td class='r'>$($m.Cnt)</td><td>$(Bar ($m.Mem / $maxM) (SizeColor $m.Mem 500MB 1.5GB) (SizeStr $m.Mem))</td></tr>" }
  $o += "</table><h3>Процессор (замер 3 сек.)</h3><table><tr><th>Процесс</th><th>Описание</th><th style='width:32%'>Загрузка</th></tr>"
  foreach ($m in $cpuRows) { $o += "<tr><td>$(HE $m.N)</td><td>$(HE $m.Desc)</td><td>$(Bar ($m.Cpu / 100) $(if ($m.Cpu -gt 25) { $RED } elseif ($m.Cpu -gt 8) { $YEL } else { $GRN }) ('{0:N1}%' -f $m.Cpu))</td></tr>" }
  $o += "</table>"

  # реестр
  $left = @($ORPH | Where-Object { -not $_.Done })
  $o += "<h2>Реестр: остатки удалённых программ ($($left.Count))</h2><div class='note'>Удаляются только записи, у которых нет ни папки программы, ни деинсталлятора. Перед удалением сохраняется копия (папка backup), вернуть можно из журнала. " + $(if ($left.Count -gt 1) { Btn 'orphall' 'Удалить все' 'r' } else { '' }) + "</div>"
  $o += "<table><tr><th>Программа</th><th>Была в папке</th><th></th></tr>"
  foreach ($x in $ORPH) { $c = if ($x.Done) { "<span class='done'>✓ удалено</span>" } else { Btn "ordel:$($x.Id)" 'Удалить' 'r' }; $o += "<tr><td>$(HE $x.Name)</td><td>$(HE $x.Loc)</td><td class='bt'>$c</td></tr>" }
  if ($ORPH.Count -eq 0) { $o += "<tr><td colspan='3' class='muted'>чисто</td></tr>" }
  $o += "</table>"

  # инструменты
  $o += "<h2>Инструменты Windows</h2><div class='tools'>" + (Btn 'tool:restore' 'Создать точку восстановления' '') + (Btn 'tool:sfc' 'Проверить системные файлы (SFC)' '') + (Btn 'tool:dism' 'Восстановить образ Windows (DISM)' '') + (Btn 'tool:cleanmgr' 'Очистка диска Windows' 'gray') + (Btn 'tool:vfx' 'Параметры быстродействия' 'gray') + (Btn 'tool:drv' 'Сайт драйверов видеокарты' 'gray') + "</div>"

  # система
  $o += "<h2>Система</h2>" + (Table @('Параметр', 'Значение') $sysRows)

  # журнал
  $o += "<h2>Журнал изменений</h2><div class='note'>Хранится в файле journal.json рядом с программой. Удалённые мусорные файлы вернуть нельзя, остальное можно отменить.</div><table><tr><th>Когда</th><th>Что сделано</th><th></th></tr>"
  if ($JOURNAL.Count -eq 0) { $o += "<tr><td colspan='3' class='muted'>изменений пока не было</td></tr>" }
  for ($k = $JOURNAL.Count - 1; $k -ge 0; $k--) {
    $j = $JOURNAL[$k]
    $c = if ($j.Undone) { "<span class='muted'>отменено</span>" } elseif ($j.Undo) { Btn "undo:$k" 'Отменить' 'gray' } else { '' }
    $o += "<tr><td class='r'>$(HE $j.Time)</td><td>$(HE $j.Desc)</td><td class='bt'>$c</td></tr>"
  }
  $o += "</table></div><div id='toast'></div><script>$JS</script></body></html>"
  return $o
}

# ======================= ЗАПУСК =======================
Write-Host ''
Write-Host "  ОПТИМИЗАТОР $VER" -ForegroundColor Yellow
Write-Host '  Откроется окно Оптимизатора. Это чёрное окно свернётся само, не закрывайте его.' -ForegroundColor Green
if (-not $isAdmin) { Write-Host '  Внимание: нет прав администратора — часть исправлений не сработает.' -ForegroundColor Red }
Write-Host ''
$ST.procs = @(Get-Process | Select-Object -ExpandProperty ProcessName -Unique | Where-Object { $_ -notmatch '^(Idle|System|Registry|smss|csrss|wininit|services|lsass|svchost|fontdrvhost|dwm|conhost|Memory Compression|winlogon)$' } | Select-Object -First 80)
if ($Embed) {
  $script:appMode = $false
  [IO.File]::WriteAllText($Embed, "$BASE`r`n$PID")
} else {
  $script:appMode = Open-AppWindow $BASE
  if (-not $script:appMode) { Open-Url $BASE }
}
for ($k = 0; $k -lt 10; $k++) { Start-Sleep -Milliseconds 100; Pump }
if ($script:appMode) { Hide-Console }

$ST.scanning = $true; $ST.n = 0; $ST.total = 4
Step 'Система, диски и настройки'; . $ScanQuick
Step 'Что можно почистить'; . $ScanSpace
Step 'Кто нагружает компьютер'; . $ScanProc
Step 'Что больше всего занимает место (самое долгое)'; . $ScanDeep
$ST.scanning = $false
Say "Готово. Если страница не открылась, вставьте в браузер: $BASE"

$lastChk = [Diagnostics.Stopwatch]::StartNew()
while (-not $script:quit) {
  if (-not $listener.Pending()) {
    Start-Sleep -Milliseconds 60
    # окно программы закрыли крестиком — завершаемся и мы
    if ($HubPid -and $lastChk.ElapsedMilliseconds -gt 2000) {
      $lastChk.Restart()
      if (-not (Get-Process -Id $HubPid -ErrorAction SilentlyContinue)) { $script:quit = $true }
    }
    if ($script:appMode -and $lastChk.ElapsedMilliseconds -gt 2000) {
      $lastChk.Restart()
      $alive = (AppProcs).Count -gt 0
      if ($alive) { $script:appSeen = $true } elseif ($script:appSeen) { $script:quit = $true }
    }
    continue
  }
  Serve ($listener.AcceptTcpClient())
  switch ($script:pending) {
    'quick' { $script:pending = ''; . $ScanQuick }
    'full' {
      $script:pending = ''; $ST.scanning = $true; $ST.n = 0; $ST.total = 3; $ST.files = 0
      Step 'Система, диски и настройки'; . $ScanQuick
      Step 'Что можно почистить'; . $ScanSpace
      Step 'Кто нагружает компьютер'; . $ScanProc
      $ST.scanning = $false
    }
    'deep' {
      $script:pending = ''; $ST.scanning = $true; $ST.n = 0; $ST.total = 1; $ST.files = 0
      Step 'Что больше всего занимает место'; . $ScanQuick; . $ScanDeep
      $ST.scanning = $false
    }
  }
}
for ($k = 0; $k -lt 5; $k++) { Start-Sleep -Milliseconds 100; Pump }
$listener.Stop()
if ($script:appMode) { Close-AppWindow }
Write-Host 'Оптимизатор закрыт.' -ForegroundColor Yellow
exit 0
