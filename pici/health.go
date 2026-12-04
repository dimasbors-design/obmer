// Вкладка 6 «Здоровье и драйверы»: температура, состояние дисков, устройства без драйверов,
// старые драйверы, копия всех драйверов.
package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const healthVersion = "0.1"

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
  $drv += [pscustomobject]@{ name = $x.DeviceName; ver = $x.DriverVersion; date = $dt; prov = $x.DriverProviderName; cls = [string]$x.DeviceClass }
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

type healthState struct {
	mu      sync.Mutex
	running bool
	data    json.RawMessage
	at      time.Time
	err     string
	elevOut string
	elevAt  time.Time
}

func (h *Hub) healthScript() string {
	p := filepath.Join(h.dataDir, "здоровье.ps1")
	os.WriteFile(p, append([]byte{0xEF, 0xBB, 0xBF}, []byte(strings.ReplaceAll(healthPS, "\n", "\r\n"))...), 0o644)
	return p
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
		v := map[string]any{"running": s.running || s.elevOut != "", "data": s.data, "err": s.err}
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
"drivers":[{"name":"NVIDIA GeForce GTX 1060 6GB","ver":"31.0.15.3623","date":"2023-06-14","prov":"NVIDIA","cls":"DISPLAY"},
{"name":"Realtek High Definition Audio","ver":"6.0.1.8036","date":"2016-12-07","prov":"Realtek Semiconductor Corp.","cls":"MEDIA"},
{"name":"Intel(R) 7 Series/C216 Chipset Family SMBus Host Controller","ver":"10.1.1.38","date":"2016-10-04","prov":"INTEL","cls":"SYSTEM"},
{"name":"Realtek PCIe GbE Family Controller","ver":"10.38.1.2019","date":"2019-08-06","prov":"Realtek","cls":"NET"}]}`
