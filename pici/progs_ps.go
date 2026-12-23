// Сценарии вкладки «Программы»: только читают список приложений магазина и ярлыки, автозапуск, задания, службы.
package main

const storeAppsPS = `$ErrorActionPreference = 'SilentlyContinue'
$names = @{}
foreach ($a in (Get-StartApps)) { $f = ([string]$a.AppID -split '!')[0]; if ($f -match '_' -and -not $names.ContainsKey($f)) { $names[$f] = $a.Name } }
$out = @()
foreach ($p in (Get-AppxPackage)) {
  if ($p.IsFramework -or $p.NonRemovable -or $p.IsResourcePackage -or [string]$p.SignatureKind -eq 'System') { continue }
  $n = $names[[string]$p.PackageFamilyName]; if (-not $n) { continue }
  $pub = ([string]$p.Publisher -replace '^CN=(?:"([^"]+)"|([^,]+)).*', '$1$2').Trim()
  if ($pub -match '^[0-9A-F-]{30,}$') { $pub = 'Microsoft Store' }
  $d = ''; $i = Get-Item -LiteralPath $p.InstallLocation -Force; if ($i) { $d = $i.CreationTime.ToString('yyyy-MM-dd') }
  $out += [pscustomobject]@{ Name = $n; Full = [string]$p.PackageFullName; Pub = $pub; Dir = [string]$p.InstallLocation; Date = $d }
}
ConvertTo-Json -InputObject @($out) -Compress`

const pointersPS = `$ErrorActionPreference = 'SilentlyContinue'
function Exe([string]$c) {
  $c = [Environment]::ExpandEnvironmentVariables($c.Trim())
  if ($c.StartsWith('"')) { return ($c.Substring(1) -split '"')[0] }
  $m = [regex]::Match($c, '^(.+?\.(exe|bat|cmd|vbs|dll|sys))(\s|,|$)', 'IgnoreCase'); if ($m.Success) { return $m.Groups[1].Value }
  return $c
}
$out = @()
$sh = New-Object -ComObject WScript.Shell
$dirs = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('CommonDesktopDirectory'), [Environment]::GetFolderPath('StartMenu'), [Environment]::GetFolderPath('CommonStartMenu'), "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch") | Where-Object { $_ } | Select-Object -Unique
foreach ($d in $dirs) {
  foreach ($f in (Get-ChildItem -LiteralPath $d -Recurse -File -Filter *.lnk)) {
    $t = $sh.CreateShortcut($f.FullName).TargetPath
    if ($t) { $out += [pscustomobject]@{ Kind = 'lnk'; Path = $f.FullName; Key = ''; Name = $f.BaseName; Target = $t } }
  }
}
foreach ($k in 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run') {
  $i = Get-Item -LiteralPath $k; if (-not $i) { continue }
  foreach ($n in $i.GetValueNames()) { if ($n) { $out += [pscustomobject]@{ Kind = 'run'; Path = ''; Key = $k; Name = $n; Target = (Exe ([string]$i.GetValue($n))) } } }
}
foreach ($t in (Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\Microsoft\Windows\*' -and $_.State -ne 'Disabled' })) {
  foreach ($a in $t.Actions) { if ($a.Execute) { $out += [pscustomobject]@{ Kind = 'task'; Path = $t.TaskPath; Key = ''; Name = $t.TaskName; Target = (Exe ([string]$a.Execute)) } } }
}
foreach ($s in (Get-CimInstance Win32_Service | Where-Object { $_.PathName -and $_.StartMode -ne 'Disabled' })) { $out += [pscustomobject]@{ Kind = 'svc'; Path = ''; Key = $s.Name; Name = $s.DisplayName; Target = (Exe ([string]$s.PathName)) } }
ConvertTo-Json -InputObject @($out) -Compress`
