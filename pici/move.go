// Вкладка 7 «Переезд и установка»: собрать всё нужное перед заменой ПК или переустановкой Windows,
// разложить на новом месте; поставить и обновить программы одной кнопкой (через winget).
package main

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const moveVersion = "0.1"

// ---------- установщик ----------

type appDef struct {
	ID, Name, Group string
}

var appCatalog = []appDef{
	{"Google.Chrome", "Google Chrome", "Браузеры"},
	{"Mozilla.Firefox", "Mozilla Firefox", "Браузеры"},
	{"Opera.Opera", "Opera", "Браузеры"},
	{"7zip.7zip", "7-Zip — архиватор", "Файлы"},
	{"RARLab.WinRAR", "WinRAR — архиватор", "Файлы"},
	{"Notepad++.Notepad++", "Notepad++ — блокнот", "Файлы"},
	{"Adobe.Acrobat.Reader.64-bit", "Adobe Acrobat Reader — PDF", "Файлы"},
	{"TheDocumentFoundation.LibreOffice", "LibreOffice — офис", "Файлы"},
	{"VideoLAN.VLC", "VLC — видеоплеер", "Музыка и видео"},
	{"Spotify.Spotify", "Spotify — музыка", "Музыка и видео"},
	{"Audacity.Audacity", "Audacity — звук", "Музыка и видео"},
	{"OBSProject.OBSStudio", "OBS Studio — запись экрана", "Музыка и видео"},
	{"Telegram.TelegramDesktop", "Telegram", "Общение"},
	{"Discord.Discord", "Discord", "Общение"},
	{"Zoom.Zoom", "Zoom", "Общение"},
	{"Valve.Steam", "Steam", "Игры"},
	{"EpicGames.EpicGamesLauncher", "Epic Games", "Игры"},
	{"AnyDeskSoftwareGmbH.AnyDesk", "AnyDesk — удалённый доступ", "Полезное"},
	{"qBittorrent.qBittorrent", "qBittorrent — торренты", "Полезное"},
	{"ShareX.ShareX", "ShareX — снимки экрана", "Полезное"},
	{"GIMP.GIMP", "GIMP — редактор фото", "Полезное"},
	{"Microsoft.PowerToys", "PowerToys — улучшения Windows", "Полезное"},
}

func haveWinget() bool {
	if os.Getenv("PICI_DEMO") != "" {
		return true
	}
	_, err := exec.LookPath("winget")
	return err == nil
}

// installedIDs — какие программы из списка уже стоят (по выводу winget list).
func installedIDs() map[string]bool {
	res := map[string]bool{}
	if os.Getenv("PICI_DEMO") != "" {
		for _, id := range []string{"Google.Chrome", "7zip.7zip", "Valve.Steam", "Telegram.TelegramDesktop", "VideoLAN.VLC"} {
			res[id] = true
		}
		return res
	}
	out, err := runHidden(90*time.Second, "winget", "list", "--accept-source-agreements", "--disable-interactivity")
	if err != nil && out == "" {
		return res
	}
	low := strings.ToLower(out)
	for _, a := range appCatalog {
		if strings.Contains(low, strings.ToLower(a.ID)) {
			res[a.ID] = true
		}
	}
	return res
}

// ---------- переезд ----------

type movePart struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Path  string `json:"path,omitempty"`
	Size  int64  `json:"size"`
	Note  string `json:"note,omitempty"`
	sized bool
}

type moveJob struct {
	mu      sync.Mutex
	running bool
	text    string
	done    int64
	total   int64
	result  string
	err     string
	parts   []*movePart
	sizing  bool
}

func userFolders() []*movePart {
	home := os.Getenv("USERPROFILE")
	if home == "" {
		home, _ = os.UserHomeDir()
	}
	paths := map[string]string{}
	if out, err := runPS(`@{ d = [Environment]::GetFolderPath('Desktop'); doc = [Environment]::GetFolderPath('MyDocuments'); pic = [Environment]::GetFolderPath('MyPictures'); vid = [Environment]::GetFolderPath('MyVideos'); mus = [Environment]::GetFolderPath('MyMusic') } | ConvertTo-Json -Compress`, 20*time.Second); err == nil {
		json.Unmarshal(out, &paths)
	}
	get := func(k, def string) string {
		if v := paths[k]; v != "" {
			return v
		}
		return filepath.Join(home, def)
	}
	return []*movePart{
		{Key: "desktop", Name: "Рабочий стол", Path: get("d", "Desktop")},
		{Key: "docs", Name: "Документы", Path: get("doc", "Documents")},
		{Key: "pics", Name: "Изображения", Path: get("pic", "Pictures")},
		{Key: "video", Name: "Видео", Path: get("vid", "Videos")},
		{Key: "music", Name: "Музыка", Path: get("mus", "Music")},
		{Key: "down", Name: "Загрузки", Path: filepath.Join(home, "Downloads")},
		{Key: "browsers", Name: "Браузеры: закладки, вкладки, пароли", Note: "пароли откроются только у этого же пользователя — для другого ПК выгрузите их кнопкой во вкладке 1"},
		{Key: "apps", Name: "Список установленных программ", Note: "на новом ПК поставлю их одной кнопкой"},
		{Key: "wifi", Name: "Сети Wi-Fi с паролями", Note: "файлы с паролями — храните флешку в надёжном месте"},
	}
}

func dirSize(p string) int64 {
	var n int64
	filepath.WalkDir(p, func(_ string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.Type()&fs.ModeSymlink != 0 {
			if d.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if !d.IsDir() {
			if inf, err := d.Info(); err == nil {
				n += inf.Size()
			}
		}
		return nil
	})
	return n
}

func (m *moveJob) ensureParts() {
	m.mu.Lock()
	if m.parts != nil || m.sizing {
		m.mu.Unlock()
		return
	}
	m.sizing = true
	m.mu.Unlock()
	go func() {
		parts := userFolders()
		m.mu.Lock()
		m.parts = parts
		m.mu.Unlock()
		for _, p := range parts {
			var s int64
			if os.Getenv("PICI_DEMO") != "" {
				s = map[string]int64{"desktop": 3 << 30, "docs": 12 << 30, "pics": 48 << 30, "video": 31 << 30, "music": 4 << 30, "down": 22 << 30}[p.Key]
			} else if p.Path != "" {
				s = dirSize(p.Path)
			}
			m.mu.Lock()
			p.Size, p.sized = s, true
			m.mu.Unlock()
		}
		m.mu.Lock()
		m.sizing = false
		m.mu.Unlock()
	}()
}

func (m *moveJob) set(f func()) { m.mu.Lock(); f(); m.mu.Unlock() }

// keptMark — пометка в имени файла с флешки, который при раскладке лёг рядом с уже имеющимся на компьютере.
const keptMark = " (из переезда)"

// sideName: «план.txt» → «план (из переезда).txt».
func sideName(t string) string {
	ext := filepath.Ext(t)
	stem := strings.TrimSuffix(filepath.Base(t), ext)
	if stem == "" { // имя вида «.настройки»: пометка в конец
		return t + keptMark
	}
	return filepath.Join(filepath.Dir(t), stem+keptMark+ext)
}

// sameContent: одинаково ли содержимое двух файлов (ошибка чтения — считаем, что разное).
func sameContent(a, b string) bool {
	ha, err1 := hashFile(a)
	hb, err2 := hashFile(b)
	return err1 == nil && err2 == nil && ha == hb
}

// copyTree копирует папку; файлы, которые уже есть в месте назначения с тем же размером и датой, пропускает.
// keepMine — режим «Разложить на этом ПК»: файл, который на компьютере уже есть и отличается, не затирается,
// а версия с флешки кладётся рядом с пометкой «(из переезда)». kept — сколько таких файлов.
func (m *moveJob) copyTree(src, dst string, keepMine bool) (ok, fail, kept int) {
	filepath.WalkDir(src, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.Type()&fs.ModeSymlink != 0 {
			if d.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		rel, _ := filepath.Rel(src, p)
		t := filepath.Join(dst, rel)
		if d.IsDir() {
			os.MkdirAll(t, 0o755)
			return nil
		}
		low := strings.ToLower(d.Name())
		if low == "desktop.ini" || low == "thumbs.db" {
			return nil
		}
		inf, err := d.Info()
		if err != nil {
			fail++
			return nil
		}
		skip := func() error { // файл уже на месте
			m.set(func() { m.done += inf.Size() })
			ok++
			return nil
		}
		if ti, err := os.Stat(t); err == nil {
			if ti.Size() == inf.Size() && !ti.ModTime().Before(inf.ModTime()) {
				return skip()
			}
			if keepMine {
				if ti.Size() == inf.Size() && sameContent(p, t) {
					return skip() // содержимое то же, отличается только дата
				}
				side := sideName(t)
				if si, err := os.Stat(side); err == nil && si.Size() == inf.Size() && !si.ModTime().Before(inf.ModTime()) {
					kept++ // версия с флешки уже лежит рядом (раскладывали раньше)
					return skip()
				}
				t = uniqueTarget(side, nil)
				kept++
			}
		}
		m.set(func() { m.text = "Копирую: " + rel })
		if err := copyFileKeepTime(p, t, inf.ModTime()); err != nil {
			fail++
		} else {
			ok++
		}
		m.set(func() { m.done += inf.Size() })
		return nil
	})
	return ok, fail, kept
}

func (m *moveJob) collect(dest string, keys map[string]bool) {
	defer m.set(func() { m.running = false })
	root := filepath.Join(dest, "Переезд "+time.Now().Format("2006-01-02"))
	os.MkdirAll(root, 0o755)
	var total int64
	m.mu.Lock()
	parts := m.parts
	for _, p := range parts {
		if keys[p.Key] {
			total += p.Size
		}
	}
	m.total, m.done = total, 0
	m.mu.Unlock()
	var report []string
	failed := 0
	for _, p := range parts {
		if !keys[p.Key] {
			continue
		}
		switch p.Key {
		case "browsers":
			m.set(func() { m.text = "Закладки и вкладки браузеров…" })
			if d, err := backupBrowsers(); err == nil {
				m.copyTree(d, filepath.Join(root, "Браузеры"), false)
				if f, _, err := saveTabs(); err == nil {
					copyPlain(f, filepath.Join(root, "Браузеры", filepath.Base(f)))
				}
				report = append(report, "Браузеры: закладки, вкладки, файлы паролей")
			}
		case "apps":
			m.set(func() { m.text = "Список программ…" })
			os.MkdirAll(filepath.Join(root, "Программы"), 0o755)
			if haveWinget() && isWindows() {
				runHidden(3*time.Minute, "winget", "export", "-o", filepath.Join(root, "Программы", "программы.json"), "--accept-source-agreements", "--disable-interactivity")
			}
			if out, err := runPS(`Get-ItemProperty HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*, HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*, HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\* | Where-Object { $_.DisplayName -and -not $_.SystemComponent } | Sort-Object DisplayName -Unique | ForEach-Object { $_.DisplayName + '  ' + $_.DisplayVersion }`, time.Minute); err == nil {
				os.WriteFile(filepath.Join(root, "Программы", "список программ.txt"), append([]byte{0xEF, 0xBB, 0xBF}, out...), 0o644)
			}
			report = append(report, "Список программ")
		case "wifi":
			m.set(func() { m.text = "Сети Wi-Fi…" })
			wd := filepath.Join(root, "Wi-Fi")
			os.MkdirAll(wd, 0o755)
			runHidden(30*time.Second, "netsh", "wlan", "export", "profile", "key=clear", "folder="+wd)
			report = append(report, "Сети Wi-Fi")
		default:
			ok, fail, _ := m.copyTree(p.Path, filepath.Join(root, "Папки", p.Name), false)
			failed += fail
			report = append(report, fmt.Sprintf("%s: %d файлов", p.Name, ok))
		}
	}
	readme := "Здесь всё, что собрала программа «Чистка PiCi» для переезда (" + time.Now().Format("02.01.2006 15:04") + ").\r\n\r\n" +
		strings.Join(report, "\r\n") + "\r\n\r\nНа новом компьютере: Чистка PiCi → вкладка 7 → «Разложить на этом ПК» → выберите эту папку.\r\n"
	os.WriteFile(filepath.Join(root, "ЧТО ВНУТРИ.txt"), append([]byte{0xEF, 0xBB, 0xBF}, []byte(readme)...), 0o644)
	m.set(func() {
		m.result = root
		m.text = "Готово."
		if failed > 0 {
			m.err = fmt.Sprintf("%d файлов не скопировались (заняты или нет доступа).", failed)
		}
	})
	openPath(root)
}

func (m *moveJob) restore(src string) {
	defer m.set(func() { m.running = false })
	parts := userFolders()
	var total int64
	for _, p := range parts {
		if d := filepath.Join(src, "Папки", p.Name); p.Path != "" {
			if _, err := os.Stat(d); err == nil {
				total += dirSize(d)
			}
		}
	}
	m.set(func() { m.total, m.done = total, 0 })
	var report []string
	kept := 0
	for _, p := range parts {
		d := filepath.Join(src, "Папки", p.Name)
		if p.Path == "" {
			continue
		}
		if _, err := os.Stat(d); err != nil {
			continue
		}
		ok, _, k := m.copyTree(d, p.Path, true)
		kept += k
		report = append(report, fmt.Sprintf("%s: %d файлов", p.Name, ok))
	}
	if ents, _ := os.ReadDir(filepath.Join(src, "Wi-Fi")); len(ents) > 0 {
		m.set(func() { m.text = "Сети Wi-Fi…" })
		n := 0
		for _, e := range ents {
			if strings.HasSuffix(strings.ToLower(e.Name()), ".xml") {
				if _, err := runHidden(20*time.Second, "netsh", "wlan", "add", "profile", "filename="+filepath.Join(src, "Wi-Fi", e.Name()), "user=current"); err == nil {
					n++
				}
			}
		}
		report = append(report, fmt.Sprintf("Сети Wi-Fi: %d", n))
	}
	if _, err := os.Stat(filepath.Join(src, "Программы", "программы.json")); err == nil && haveWinget() {
		openConsole(`winget import -i "`+filepath.Join(src, "Программы", "программы.json")+`" --accept-package-agreements --accept-source-agreements --ignore-unavailable`, false)
		report = append(report, "Программы ставятся в отдельном окне")
	}
	m.set(func() {
		m.text = "Готово."
		m.result = strings.Join(report, " · ")
		if kept > 0 {
			m.err = fmt.Sprintf("Не перезаписано файлов: %d. На этом компьютере они уже есть и отличаются. Ваши файлы не тронуты, версии с флешки лежат рядом с пометкой «(из переезда)».", kept)
		}
	})
}

// ---------- HTTP ----------

func (h *Hub) moveRoutes(api func(string, func(http.ResponseWriter, *http.Request))) {
	m := &h.move
	var instMu sync.Mutex
	var inst map[string]bool
	var instAt time.Time
	instBusy := false
	api("/api/apps", func(w http.ResponseWriter, r *http.Request) {
		instMu.Lock()
		if (inst == nil || r.URL.Query().Get("fresh") != "" || time.Since(instAt) > 5*time.Minute) && !instBusy && haveWinget() {
			instBusy = true
			go func() {
				x := installedIDs()
				instMu.Lock()
				inst, instAt, instBusy = x, time.Now(), false
				instMu.Unlock()
			}()
		}
		v := map[string]any{"winget": haveWinget(), "catalog": appCatalog, "installed": inst, "checking": instBusy}
		instMu.Unlock()
		hubJSON(w, v)
	})
	api("/api/apps/install", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ IDs []string }
		json.NewDecoder(r.Body).Decode(&q)
		var cmds []string
		for _, id := range q.IDs {
			for _, a := range appCatalog {
				if a.ID == id {
					cmds = append(cmds, `echo. & echo === `+a.Name+` === & winget install --id `+a.ID+` -e --silent --accept-package-agreements --accept-source-agreements`)
				}
			}
		}
		if len(cmds) == 0 {
			hubErr(w, "Отметьте программы, которые поставить.")
			return
		}
		if err := openConsole(strings.Join(cmds, " & "), false); err != nil {
			hubErr(w, err.Error())
			return
		}
		instMu.Lock()
		instAt = time.Time{}
		instMu.Unlock()
		hubJSON(w, "ok")
	})
	api("/api/apps/upgrade", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ All bool }
		json.NewDecoder(r.Body).Decode(&q)
		cmd := `winget upgrade --accept-source-agreements`
		if q.All {
			cmd = `winget upgrade --all --silent --accept-package-agreements --accept-source-agreements`
		}
		if err := openConsole(cmd, false); err != nil {
			hubErr(w, err.Error())
			return
		}
		hubJSON(w, "ok")
	})
	api("/api/apps/getwinget", func(w http.ResponseWriter, r *http.Request) {
		openPath("ms-windows-store://pdp/?productid=9NBLGGH4NNS1")
		hubJSON(w, "ok")
	})
	api("/api/move", func(w http.ResponseWriter, r *http.Request) {
		m.ensureParts()
		m.mu.Lock()
		defer m.mu.Unlock()
		var parts []movePart
		for _, p := range m.parts {
			parts = append(parts, *p)
		}
		sized := !m.sizing && m.parts != nil
		hubJSON(w, map[string]any{"parts": parts, "sized": sized, "running": m.running, "text": m.text, "done": m.done, "total": m.total, "result": m.result, "err": m.err})
	})
	api("/api/move/collect", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Keys []string }
		json.NewDecoder(r.Body).Decode(&q)
		m.mu.Lock()
		if m.running || m.parts == nil {
			m.mu.Unlock()
			hubErr(w, "Подождите, ещё считаю размеры папок.")
			return
		}
		m.mu.Unlock()
		dest := browseFolder("Куда собрать всё для переезда (флешка, внешний диск или другой диск)")
		if dest == "" {
			hubJSON(w, map[string]string{"cancel": "1"})
			return
		}
		keys := map[string]bool{}
		for _, k := range q.Keys {
			keys[k] = true
		}
		m.set(func() { m.running, m.result, m.err, m.text = true, "", "", "Начинаю…" })
		go m.collect(dest, keys)
		hubJSON(w, "ok")
	})
	api("/api/move/restore", func(w http.ResponseWriter, r *http.Request) {
		src := browseFolder("Выберите папку «Переезд …», которую собрали на старом компьютере")
		if src == "" {
			hubJSON(w, map[string]string{"cancel": "1"})
			return
		}
		if _, err := os.Stat(filepath.Join(src, "ЧТО ВНУТРИ.txt")); err != nil {
			hubErr(w, "Это не папка переезда: в ней нет файла «ЧТО ВНУТРИ.txt».")
			return
		}
		m.set(func() { m.running, m.result, m.err, m.text = true, "", "", "Начинаю…" })
		go m.restore(src)
		hubJSON(w, "ok")
	})
}
