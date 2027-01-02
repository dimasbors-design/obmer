# Проверка сценариев на настоящей Windows: разбор в PowerShell 5.1 и очистка временных папок на NTFS.
# Работает только в своей пробной папке, настоящие временные папки не трогает.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$repo = Split-Path (Split-Path (Split-Path -Parent $MyInvocation.MyCommand.Path))
$script:bad = 0
function Check($name, $ok) { if ($ok) { Write-Host "  хорошо: $name" } else { Write-Host "  ПЛОХО:  $name"; $script:bad++ } }
Write-Host "PowerShell $($PSVersionTable.PSVersion)"

function Get-Ast($file) {
  $err = $null; $tok = $null
  $ast = [System.Management.Automation.Language.Parser]::ParseFile($file, [ref]$tok, [ref]$err)
  foreach ($e in $err) { Write-Host "    строка $($e.Extent.StartLineNumber): $($e.Message)" }
  Check "$(Split-Path $file -Leaf) разбирается без ошибок" ($err.Count -eq 0)
  return $ast
}
$master = Get-Ast "$repo\masterskaya\MasterOchistki.ps1"
$opt = Get-Ast "$repo\optimizer\PCOpt.ps1"

# берём из сценариев только нужные куски, сами сценарии не запускаем
$a = $master.Find({ param($n) $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$OldTempSb' }, $true)
. ([scriptblock]::Create($a.Extent.Text))
$f = $master.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Invoke-Bg' }, $true)
function Set-Status {}
. ([scriptblock]::Create($f.Extent.Text))
$f = $opt.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'OldTemp' }, $true)
. ([scriptblock]::Create($f.Extent.Text))

function Set-Old($path) {
  $t = (Get-Date).AddDays(-3)
  foreach ($i in @(Get-ChildItem -LiteralPath $path -Recurse -Force) + @(Get-Item -LiteralPath $path -Force)) {
    $ro = $i.Attributes -band [IO.FileAttributes]::ReadOnly
    if ($ro -and -not $i.PSIsContainer) { $i.IsReadOnly = $false }
    $i.CreationTime = $t; $i.LastWriteTime = $t
    if ($ro -and -not $i.PSIsContainer) { $i.IsReadOnly = $true }
  }
}
function New-Sample($root) {
  if (Test-Path $root) { cmd /c "rd /s /q ""$root""" }
  $out = "$root-чужая"; if (Test-Path $out) { cmd /c "rd /s /q ""$out""" }
  foreach ($d in $root, $out, "$root\старая\внутри", "$root\смешанная", "$root\со-ссылкой", "$root\занятая") { [void](New-Item -ItemType Directory -Force $d) }
  Set-Content "$out\важное.txt" 'важное'
  Set-Content "$root\старый.txt" '1234567890' -NoNewline
  Set-Content "$root\старая\1.txt" '12345' -NoNewline
  Set-Content "$root\старая\внутри\2.txt" '123' -NoNewline; (Get-Item "$root\старая\внутри\2.txt").IsReadOnly = $true
  Set-Content "$root\смешанная\старый.txt" 'x'
  Set-Content "$root\со-ссылкой\файл.txt" 'x'
  Set-Content "$root\занятая\файл.txt" 'x'
  Set-Old "$root\старый.txt"; Set-Old "$root\старая"; Set-Old "$root\смешанная"; Set-Old "$root\занятая"
  cmd /c "mklink /J ""$root\со-ссылкой\ссылка"" ""$out""" | Out-Null
  $t = (Get-Date).AddDays(-3); foreach ($i in "$root\со-ссылкой\файл.txt", "$root\со-ссылкой") { $g = Get-Item $i; $g.CreationTime = $t; $g.LastWriteTime = $t }
  Set-Content "$root\смешанная\новый.txt" 'x'
  Set-Content "$root\новый.txt" 'x'
  Set-Content "$root\из-архива.txt" 'x'; (Get-Item "$root\из-архива.txt").LastWriteTime = (Get-Date).AddYears(-3)   # распакован только что, дата внутри архива старая
}
function Test-After($root, $size, $freed) {
  Check "посчитан размер 18 байт + занятая папка (получилось $size)" ($size -eq 21)
  Check "освобождено только удалённое (получилось $freed)" ($freed -eq 18)
  Check 'старый файл удалён' (-not (Test-Path "$root\старый.txt"))
  Check 'старая папка удалена целиком, вместе с файлом «только чтение»' (-not (Test-Path "$root\старая") -and -not (Test-Path "$root\старая.del"))
  Check 'папка, где есть свежий файл, осталась вся' ((Test-Path "$root\смешанная\старый.txt") -and (Test-Path "$root\смешанная\новый.txt"))
  Check 'папка, занятая программой, осталась' (Test-Path "$root\занятая\файл.txt")
  Check 'папка со ссылкой осталась, чужие файлы за ссылкой целы' ((Test-Path "$root\со-ссылкой\файл.txt") -and (Test-Path "$root-чужая\важное.txt"))
  Check 'новый и только что распакованный файлы остались' ((Test-Path "$root\новый.txt") -and (Test-Path "$root\из-архива.txt"))
}
$base = Join-Path $env:TEMP 'pici-проверка'
foreach ($who in 'Мастерская', 'Оптимизатор') {
  Write-Host "${who}: временные папки"
  $root = "$base-$who"
  New-Sample $root
  $lock = [IO.File]::Open("$root\занятая\файл.txt", 'Open', 'Read', 'ReadWrite')
  try {
    if ($who -eq 'Мастерская') {
      $size = (Invoke-Bg $OldTempSb @(@($root), 48, $false) '').Size
      $freed = (Invoke-Bg $OldTempSb @(@($root), 48, $true) '').Size
    } else { $size = OldTemp $root $false; $freed = OldTemp $root $true }
  } finally { $lock.Close() }
  Test-After $root $size $freed
}
Write-Host 'Очистка диска: названия пунктов, которые сценарий обходит'
$names = @(Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\VolumeCaches' -ErrorAction SilentlyContinue | ForEach-Object { $_.PSChildName })
Write-Host ('  ' + ($names -join ', '))
Write-Host ('Схема питания: ' + ((powercfg /getactivescheme) -join ' '))
Write-Host 'Мастерская, шаг 4: рисуется и подсказки помещаются'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
foreach ($x in $master.FindAll({ param($n) $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -match '^(\$Font\w+|\$Tools|\$script:Fitters(\[.step3.\])?)$' }, $false)) { . ([scriptblock]::Create($x.Extent.Text)) }
foreach ($x in $master.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -match '^(New-Label|New-Btn|Build-Tools)$' }, $false)) { . ([scriptblock]::Create($x.Extent.Text)) }
foreach ($w in 1500, 1100, 800) {
  $p = New-Object Windows.Forms.Panel; $p.Size = New-Object Drawing.Size($w, 700); $p.BackColor = [Drawing.Color]::FromArgb(230, 232, 235)
  Build-Tools $p
  & $script:Fitters['step3'] $p ($w - 20)
  $cards = @($p.Controls | Where-Object { $_ -is [Windows.Forms.GroupBox] })
  Check "ширина ${w}: три подсказки" ($cards.Count -eq 3)
  foreach ($c in $cards) {
    $t = $c.Controls[0]
    $need = [Windows.Forms.TextRenderer]::MeasureText($t.Text, $t.Font, (New-Object Drawing.Size(($t.Width - 20), 9999)), 'WordBreak, TextBoxControl').Height
    $head = [Windows.Forms.TextRenderer]::MeasureText($c.Text, $c.Font).Width
    Check "ширина ${w}: «$($c.Text)» помещается (текст $need из $($t.Height), заголовок $head из $($c.Width))" ($need -le $t.Height -and $head -le $c.Width - 10)
  }
  $p.Dispose()
}
Write-Host 'Мастерская: подпись под списком шагов помещается'
$x = $master.Find({ param($n) $n -is [System.Management.Automation.Language.CommandAst] -and $n.Extent.Text -like 'New-Label ''Ничего не разбираем*' }, $true)
$ny = 0; $l = & ([scriptblock]::Create($x.Extent.Text))
$uk = (Get-Content "$repo\masterskaya\uk.txt" -Encoding UTF8 | Where-Object { $_.StartsWith($l.Text + "`t") }) -split "`t"
foreach ($t in $l.Text, $uk[1]) {
  $l.Text = $t; $need = $l.GetPreferredSize((New-Object Drawing.Size($l.Width, 0))).Height
  Check "нужно $need, есть $($l.Height): $t" ($t -and $need -le $l.Height)
}
Write-Host 'Мастерская, шаг 7: отчёт, когда освободилось больше 2 ГБ'
# Прежняя запись «Max(0, дробное)»: как её понимает PowerShell, зависит от версии и от того, что вызывалось раньше
function Old-Max($v) { try { $r = [math]::Max(0, $v - 0); "$r ($($r.GetType().Name))" } catch { 'ОШИБКА: ' + $_.Exception.Message } }
foreach ($v in [double]0, [double]5, [double]3697868800, [double]-5, [double]3697868800, [double]1.5) { Write-Host "  прежняя запись, $v -> $(Old-Max $v)" }
function Old-Max2($v) { try { $r = [math]::Max(0, $v - $script:z); "$r ($($r.GetType().Name))" } catch { 'ОШИБКА: ' + $_.Exception.Message } }
$script:z = [double]100GB
foreach ($v in 3697868800, 0, 3697868800) { Write-Host "  прежняя запись, разность $v -> $(Old-Max2 ([double]100GB + $v))" }
foreach ($v in [uint64]3697868800, [uint32]3697868800, [decimal]3697868800, [int64]3697868800) { $r = try { [math]::Max(0, $v) } catch { 'ОШИБКА: ' + $_.Exception.Message }; Write-Host "  прежняя запись, $($v.GetType().Name) -> $r" }
Write-Host "  .NET $((Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full').Release)"
foreach ($x in $master.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -match '^(Build-Report|Format-Size)$' }, $false)) { . ([scriptblock]::Create($x.Extent.Text)) }
$SysDrive = 'C:'; $LogFile = 'журнал.txt'; $script:Done = @('проба'); $script:StartupEnabledCount = 0; $script:NeedEmptyBin = $false
function Get-SysInfo { [pscustomobject]@{ Total = [double]500GB; Free = [double]100GB; IsSsd = $true; DiskType = 'SSD'; RamGB = 16; Wear = 5; DiskHealth = 'исправен'; UptimeDays = 1; WinOld = $false; IsLaptop = $false; Hiber = [int64]6GB } }
function Get-FreeBytes { [double]$script:FreeNow }   # как в самой Мастерской: дробное число
foreach ($c in @(3697868800, 'разница 3[.,]4 ГБ'), @(900GB, 'разница 900[.,]0 ГБ'), @(5MB, 'разница 5 МБ'), @(0, 'разница пусто'), @(-3697868800, 'разница пусто')) {
  $script:FreeAtStart = [double]100GB; $script:FreeNow = [double]100GB + [double]$c[0]; $t = ''
  try { $t = Build-Report } catch { $t = $_.Exception.Message }
  Check "изменение на $($c[0]) байт: отчёт построен" ($t -match $c[1] -and $t -match 'РЕКОМЕНДАЦИИ')
}
if ($script:bad) { Write-Host "Не прошло: $script:bad"; exit 1 }
Write-Host 'Всё прошло'
