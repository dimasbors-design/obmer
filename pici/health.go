// Вкладка 6 «Здоровье и драйверы»: температура, состояние дисков, устройства без драйверов,
// старые драйверы, копия всех драйверов.
package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

const healthVersion = "0.2"

const healthPS = `param([string]$Out = '')
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$disks = @()
foreach ($d in (Get-PhysicalDisk)) {
  $r = $d | Get-StorageReliabilityCounter
  $disks += [pscustomobject]@{ name = $d.FriendlyName; media = [string]$d.MediaType; bus = [string]$d.BusType; gb = [math]::Round($d.Size / 1GB)
    health = [string]$d.HealthStatus; op = (($d.OperationalStatus | ForEach-Object { [string]$_ }) -join ', ')
    temp = $r.Temperature; tempMax = $r.TemperatureMax; wear = $r.Wear; hours = $r.PowerOnHours
    rerr = $r.ReadErrorsUncorrected; werr = $r.WriteErrorsUncorrected }
}
$cpuT = $null
$tz = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature
if ($tz) { $cpuT = [math]::Round((($tz | Measure-Object CurrentTemperature -Maximum).Maximum / 10) - 273.15) }
$gpus = @()
$smi = Get-Command nvidia-smi.exe
if (-not $smi) { $p = "$env:ProgramFiles\NVIDIA Corporation\NVSMI\nvidia-smi.exe"; if (Test-Path $p) { $smi = $p } }
if ($smi) { foreach ($l in (& $smi --query-gpu=name,temperature.gpu,utilization.gpu --format=csv,noheader,nounits)) { $a = $l -split ',\s*'; $gpus += [pscustomobject]@{ name = $a[0]; temp = [int]$a[1]; load = [int]$a[2] } } }
foreach ($v in (Get-CimInstance Win32_VideoController)) { if (-not ($gpus | Where-Object { $_.name -eq $v.Name })) { $gpus += [pscustomobject]@{ name = $v.Name; temp = $null; load = $null } } }
$codes = @{ 1 = 'настроено неправильно'; 3 = 'драйвер повреждён'; 10 = 'не запускается'; 12 = 'не хватает ресурсов'; 14 = 'нужна перезагрузка'; 18 = 'переустановите драйвер'; 19 = 'ошибка в реестре'; 21 = 'удаляется'; 22 = 'отключено'; 24 = 'не найдено или не подключено'; 28 = 'нет драйвера'; 31 = 'драйвер не загрузился'; 39 = 'драйвер повреждён или отсутствует'; 43 = 'устройство сообщило об ошибке'; 45 = 'сейчас не подключено' }
$bad = @()
foreach ($e in (Get-CimInstance Win32_PnPEntity | Where-Object { $_.ConfigManagerErrorCode -and $_.ConfigManagerErrorCode -ne 0 -and $_.ConfigManagerErrorCode -ne 45 -and $_.ConfigManagerErrorCode -ne 22 })) {
  $c = [int]$e.ConfigManagerErrorCode; $t = $codes[$c]; if (-not $t) { $t = "ошибка $c" }
  $bad += [pscustomobject]@{ name = $(if ($e.Name) { $e.Name } else { $e.DeviceID }); code = $c; text = $t; cls = [string]$e.PNPClass }
}
$drv = @()
foreach ($x in (Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DeviceName -and $_.DriverProviderName -and $_.DriverProviderName -notmatch '^Microsoft' -and $_.DeviceClass -notmatch '^(VOLUME|VOLUMESNAPSHOT|LEGACYDRIVER|SOFTWAREDEVICE)$' })) {
  $dt = ''; if ($x.DriverDate) { $dt = ([datetime]$x.DriverDate).ToString('yyyy-MM-dd') }
  $drv += [pscustomobject]@{ id = $x.DeviceID; name = $x.DeviceName; ver = $x.DriverVersion; date = $dt; prov = $x.DriverProviderName; cls = [string]$x.DeviceClass }
}
$os = Get-CimInstance Win32_OperatingSystem
$cs = Get-CimInstance Win32_ComputerSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$bat = Get-CimInstance Win32_Battery | Select-Object -First 1
$res = [pscustomobject]@{ admin = $admin; disks = $disks; cpuTemp = $cpuT; gpus = $gpus; bad = $bad; drivers = $drv
  cpu = $cpu.Name; ram = [math]::Round($cs.TotalPhysicalMemory / 1GB); osName = $os.Caption; osBuild = $os.BuildNumber
  bootDays = [math]::Round(((Get-Date) - $os.LastBootUpTime).TotalDays, 1); battery = $(if ($bat) { [int]$bat.EstimatedChargeRemaining } else { $null }) }
$j = $res | ConvertTo-Json -Depth 4 -Compress
if ($Out) { [IO.File]::WriteAllText($Out, $j, (New-Object Text.UTF8Encoding $false)) } else { $j }
`

// Поиск более свежих драйверов в Windows Update (то же, что «Необязательные обновления»).
const drvCheckPS = `$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ids = @{}
foreach ($e in (Get-CimInstance Win32_PnPEntity)) { foreach ($h in @($e.HardwareID) + @($e.CompatibleID)) { if ($h) { $k = ([string]$h).ToUpper(); if (-not $ids.ContainsKey($k)) { $ids[$k] = $e.DeviceID } } } }
$ups = @(); $ok = $true
try {
  $s = New-Object -ComObject Microsoft.Update.Session
  $q = $s.CreateUpdateSearcher(); $q.Online = $true
  $r = $q.Search("IsInstalled=0 and Type='Driver' and IsHidden=0")
  foreach ($u in $r.Updates) {
    $dev = ''; if ($u.DriverHardwareID) { $dev = $ids[([string]$u.DriverHardwareID).ToUpper()] }
    $dt = ''; if ($u.DriverVerDate) { $dt = ([datetime]$u.DriverVerDate).ToString('yyyy-MM-dd') }
    $ups += [pscustomobject]@{ id = $u.Identity.UpdateID; title = $u.Title; model = $u.DriverModel; date = $dt; dev = $dev; mb = [math]::Round($u.MaxDownloadSize / 1MB, 1) }
  }
} catch { $ok = $false }
[pscustomobject]@{ ok = $ok; ups = $ups } | ConvertTo-Json -Depth 3 -Compress
`

// Установка выбранных драйверов из Windows Update, в видимом окне с правами администратора.
const drvInstallPS = `param([string]$Ids = '')
$ErrorActionPreference = 'SilentlyContinue'
$Host.UI.RawUI.WindowTitle = 'Чистка PiCi - установка драйверов'
$want = $Ids -split ','
Write-Host 'Ищу драйверы в Windows Update...' -ForegroundColor Yellow
$s = New-Object -ComObject Microsoft.Update.Session
$q = $s.CreateUpdateSearcher(); $q.Online = $true
$r = $q.Search("IsInstalled=0 and Type='Driver' and IsHidden=0")
$col = New-Object -ComObject Microsoft.Update.UpdateColl
foreach ($u in $r.Updates) { if ($want -contains $u.Identity.UpdateID) { if (-not $u.EulaAccepted) { $u.AcceptEula() }; [void]$col.Add($u); Write-Host (' + ' + $u.Title) } }
if ($col.Count -eq 0) { Write-Host 'Нечего устанавливать: драйверы уже стоят или Windows Update их больше не предлагает.' -ForegroundColor Green }
else {
  Write-Host ('Скачиваю (' + $col.Count + ')...') -ForegroundColor Yellow
  $d = $s.CreateUpdateDownloader(); $d.Updates = $col; [void]$d.Download()
  Write-Host 'Устанавливаю... не выключайте компьютер.' -ForegroundColor Yellow
  $i = $s.CreateUpdateInstaller(); $i.Updates = $col; $res = $i.Install()
  for ($k = 0; $k -lt $col.Count; $k++) {
    $c = $res.GetUpdateResult($k).ResultCode
    if ($c -eq 2) { Write-Host (' OK  ' + $col.Item($k).Title) -ForegroundColor Green } else { Write-Host (' ОШИБКА  ' + $col.Item($k).Title) -ForegroundColor Red }
  }
  if ($res.RebootRequired) { Write-Host ''; Write-Host 'Чтобы драйверы заработали, перезагрузите компьютер.' -ForegroundColor Cyan }
}
Write-Host ''; Write-Host 'Готово. Вернитесь в Чистка PiCi и нажмите «Проверить обновления» ещё раз.'
Read-Host 'Нажмите Enter, чтобы закрыть окно'
`

type drvCheck struct {
	running bool
	data    json.RawMessage
	at      time.Time
	err     string
}

type healthState struct {
	chk     drvCheck
	mu      sync.Mutex
	running bool
	data    json.RawMessage
	at      time.Time
	err     string
	elevOut string
	elevAt  time.Time
}

func (h *Hub) healthScript() string { return h.psFile("здоровье.ps1", healthPS) }

func (h *Hub) psFile(name, body string) string {
	p := filepath.Join(h.dataDir, name)
	os.WriteFile(p, append([]byte{0xEF, 0xBB, 0xBF}, []byte(strings.ReplaceAll(body, "\n", "\r\n"))...), 0o644)
	return p
}

func (h *Hub) drvCheckRun() {
	s := &h.health
	s.mu.Lock()
	if s.chk.running {
		s.mu.Unlock()
		return
	}
	s.chk.running = true
	s.mu.Unlock()
	go func() {
		var out []byte
		var err error
		if os.Getenv("PICI_DEMO") != "" {
			time.Sleep(2500 * time.Millisecond)
			out = []byte(demoDrvCheck)
		} else {
			out, err = runPS("& '"+h.psFile("драйверы-проверка.ps1", drvCheckPS)+"'", 6*time.Minute)
		}
		s.mu.Lock()
		s.chk.running = false
		if err != nil || len(out) == 0 || out[0] != '{' {
			s.chk.err = "Windows Update не ответил. Проверьте интернет и попробуйте ещё раз."
		} else {
			s.chk.data, s.chk.err, s.chk.at = json.RawMessage(out), "", time.Now()
		}
		s.mu.Unlock()
	}()
}

func (h *Hub) healthRun() {
	s := &h.health
	s.mu.Lock()
	if s.running {
		s.mu.Unlock()
		return
	}
	s.running = true
	s.mu.Unlock()
	go func() {
		var out []byte
		var err error
		if os.Getenv("PICI_DEMO") != "" {
			time.Sleep(1200 * time.Millisecond)
			out = []byte(demoHealth)
		} else {
			out, err = runPS("& '"+h.healthScript()+"'", 120*time.Second)
		}
		s.mu.Lock()
		s.running = false
		if err != nil || len(out) == 0 || out[0] != '{' {
			s.err = "Не удалось собрать сведения о компьютере."
		} else {
			s.data, s.err, s.at = json.RawMessage(out), "", time.Now()
		}
		s.mu.Unlock()
	}()
}

func (h *Hub) healthRoutes(api func(string, func(http.ResponseWriter, *http.Request))) {
	s := &h.health
	api("/api/health", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		// ждём результат проверки с правами администратора
		if s.elevOut != "" {
			if b, err := os.ReadFile(s.elevOut); err == nil && len(b) > 0 && b[0] == '{' {
				s.data, s.at, s.err = json.RawMessage(b), time.Now(), ""
				os.Remove(s.elevOut)
				s.elevOut = ""
			} else if time.Since(s.elevAt) > 3*time.Minute {
				s.elevOut = ""
			}
		}
		need := s.data == nil && !s.running && s.err == ""
		v := map[string]any{"running": s.running || s.elevOut != "", "data": s.data, "err": s.err,
			"chk": map[string]any{"running": s.chk.running, "data": s.chk.data, "err": s.chk.err, "at": func() string {
				if s.chk.at.IsZero() {
					return ""
				}
				return s.chk.at.Format("15:04")
			}()}}
		if !s.at.IsZero() {
			v["at"] = s.at.Format("15:04")
		}
		s.mu.Unlock()
		if need {
			h.healthRun()
			v["running"] = true
		}
		hubJSON(w, v)
	})
	api("/api/health/refresh", func(w http.ResponseWriter, r *http.Request) { h.healthRun(); hubJSON(w, "ok") })
	api("/api/health/admin", func(w http.ResponseWriter, r *http.Request) {
		out := filepath.Join(h.dataDir, "здоровье.json")
		os.Remove(out)
		args := `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "` + h.healthScript() + `" -Out "` + out + `"`
		if err := shellRun("runas", "powershell.exe", args, h.dataDir, false); err != nil {
			hubErr(w, err.Error())
			return
		}
		s.mu.Lock()
		s.elevOut, s.elevAt = out, time.Now()
		s.mu.Unlock()
		hubJSON(w, "ok")
	})
	api("/api/health/drvcheck", func(w http.ResponseWriter, r *http.Request) { h.drvCheckRun(); hubJSON(w, "ok") })
	api("/api/health/drvinstall", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ IDs []string }
		json.NewDecoder(r.Body).Decode(&q)
		var ids []string
		for _, id := range q.IDs {
			if regexp.MustCompile(`^[0-9a-fA-F-]{36}$`).MatchString(id) {
				ids = append(ids, id)
			}
		}
		if len(ids) == 0 {
			hubErr(w, "Не выбрано ни одного драйвера.")
			return
		}
		args := `-NoProfile -ExecutionPolicy Bypass -File "` + h.psFile("драйверы-установка.ps1", drvInstallPS) + `" -Ids "` + strings.Join(ids, ",") + `"`
		if err := shellRun("runas", "powershell.exe", args, h.dataDir, true); err != nil {
			hubErr(w, err.Error())
			return
		}
		hubJSON(w, "ok")
	})
	api("/api/health/drvbackup", func(w http.ResponseWriter, r *http.Request) {
		dir := browseFolder("Куда сохранить копию драйверов (лучше флешка или другой диск)")
		if dir == "" {
			hubJSON(w, map[string]string{"cancel": "1"})
			return
		}
		dst := filepath.Join(dir, "Драйверы "+time.Now().Format("2006-01-02"))
		os.MkdirAll(dst, 0o755)
		if err := openConsole(`echo Сохраняю копию драйверов в "`+dst+`" ... & pnputil /export-driver * "`+dst+`"`, true); err != nil {
			hubErr(w, err.Error())
			return
		}
		hubJSON(w, map[string]string{"dir": dst})
	})
	api("/api/health/open", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ What string }
		json.NewDecoder(r.Body).Decode(&q)
		switch q.What {
		case "wu":
			openPath("ms-settings:windowsupdate-optionalupdates")
		case "devmgmt":
			shellRun("open", "devmgmt.msc", "", "", true)
		case "nvidia":
			openPath("https://www.nvidia.com/ru-ru/drivers/")
		case "amd":
			openPath("https://www.amd.com/ru/support/download/drivers.html")
		case "intel":
			openPath("https://www.intel.ru/content/www/ru/ru/support/detect.html")
		case "realtek":
			openPath("https://www.realtek.com/Download/Index")
		}
		hubJSON(w, "ok")
	})
}

const demoHealth = `{"admin":false,"cpu":"Intel(R) Core(TM) i5-3570K CPU @ 3.40GHz","ram":16,"osName":"Microsoft Windows 10 Pro","osBuild":"19045","bootDays":3.2,"battery":null,"cpuTemp":null,
"gpus":[{"name":"NVIDIA GeForce GTX 1060 6GB","temp":47,"load":3}],
"disks":[{"name":"Samsung SSD 860 EVO 500GB","media":"SSD","bus":"SATA","gb":466,"health":"Healthy","op":"OK","temp":null,"tempMax":null,"wear":null,"hours":null,"rerr":null,"werr":null},
{"name":"WDC WD20EZRZ-00Z5HB0","media":"HDD","bus":"SATA","gb":1863,"health":"Warning","op":"Predictive Failure","temp":null,"tempMax":null,"wear":null,"hours":null,"rerr":null,"werr":null}],
"bad":[{"name":"PCI-устройство","code":28,"text":"нет драйвера","cls":""}],
"drivers":[{"id":"D1","name":"NVIDIA GeForce GTX 1060 6GB","ver":"31.0.15.3623","date":"2023-06-14","prov":"NVIDIA","cls":"DISPLAY"},
{"id":"D2","name":"Realtek High Definition Audio","ver":"6.0.1.8036","date":"2016-12-07","prov":"Realtek Semiconductor Corp.","cls":"MEDIA"},
{"id":"D3","name":"Intel(R) 7 Series/C216 Chipset Family SMBus Host Controller","ver":"10.1.1.38","date":"2016-10-04","prov":"INTEL","cls":"SYSTEM"},
{"id":"D4","name":"Realtek PCIe GbE Family Controller","ver":"10.38.1.2019","date":"2019-08-06","prov":"Realtek","cls":"NET"}]}`

const demoDrvCheck = `{"ok":true,"ups":[{"id":"6a1b2c3d-0000-4000-8000-000000000001","title":"Realtek - Audio - 6.0.9235.1","model":"Realtek High Definition Audio","date":"2021-09-14","dev":"D2","mb":42.5},
{"id":"6a1b2c3d-0000-4000-8000-000000000002","title":"Intel - System - 10.1.18793.8276","model":"Intel(R) Serial IO","date":"2022-03-10","dev":"","mb":1.2}]}`
