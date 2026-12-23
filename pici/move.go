// Вкладка 7 «Переезд и установка»: собрать всё нужное перед заменой ПК или переустановкой Windows,
// разложить на новом месте; поставить и обновить программы одной кнопкой (через winget).
package main

import (
	"encoding/json"
	"errors"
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

// moveFail — файл или папка, которые не удалось скопировать, и почему.
type moveFail struct{ path, why string }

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
	stop    bool       // нажали «Остановить»
	limit   int64      // предел размера файла на диске назначения (0 — нет)
	fails   []moveFail // что не скопировалось
}

func (m *moveJob) stopped() bool { m.mu.Lock(); defer m.mu.Unlock(); return m.stop }
func (m *moveJob) busy() bool    { m.mu.Lock(); defer m.mu.Unlock(); return m.running }

func (m *moveJob) fail(path string, err error) {
	why := err.Error()
	var pe *fs.PathError
	if errors.As(err, &pe) {
		why = pe.Err.Error()
	}
	switch {
	case errors.Is(err, fs.ErrPermission):
		why = "нет доступа"
	case errors.Is(err, fs.ErrNotExist):
		why = "файл исчез, пока шло копирование"
	}
	m.set(func() { m.fails = append(m.fails, moveFail{path, why}) })
}

// begin готовит новое задание; false — предыдущее ещё идёт.
func (m *moveJob) begin() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.running {
		return false
	}
	m.running, m.stop, m.limit, m.fails = true, false, 0, nil
	m.result, m.err, m.text = "", "", "Начинаю…"
	m.done, m.total = 0, 0
	return true
}

// isLink — ссылка на другую папку или файл (в том числе служебные «Моя музыка» в «Документах»).
// Такие не копируем: то, на что они указывают, копируется само по себе.
func isLink(p string, d fs.DirEntry) bool {
	if d.Type()&(fs.ModeSymlink|fs.ModeIrregular) == 0 {
		return false
	}
	_, err := os.Readlink(p)
	return err == nil
}

func skipLink(d fs.DirEntry) error {
	if d.IsDir() {
		return fs.SkipDir
	}
	return nil
}

// ---------- сохранения игр ----------

type saveRoot struct{ label, path string }

// saveRoots — где игры хранят сохранения. label — папка внутри «Сохранения игр» на флешке.
func saveRoots() []saveRoot {
	home := os.Getenv("USERPROFILE")
	if home == "" {
		home, _ = os.UserHomeDir()
	}
	roam, local := os.Getenv("APPDATA"), os.Getenv("LOCALAPPDATA")
	if roam == "" {
		roam = filepath.Join(home, "AppData", "Roaming")
	}
	if local == "" {
		local = filepath.Join(home, "AppData", "Local")
	}
	return []saveRoot{
		{"Saved Games", filepath.Join(home, "Saved Games")},
		{"Scrap Mechanic", filepath.Join(roam, "Axolot Games")},
		{"Minecraft", filepath.Join(roam, ".minecraft", "saves")},
		{"LocalLow", filepath.Join(home, "AppData", "LocalLow")},
		{"Local", local},
	}
}

// notGames — папки в LocalLow, которые к играм не относятся.
var notGames = map[string]bool{"microsoft": true, "temp": true, "sun": true, "oracle": true, "adobe": true, "nvidia": true, "nvidia corporation": true, "amd": true, "intel": true, "google": true, "mozilla": true, "apple computer": true, "apple": true}

// gameSaves — что именно копировать: пары «папка на флешке → папка на компьютере», только существующие.
func gameSaves() []saveRoot {
	var out []saveRoot
	have := func(p string) bool { st, err := os.Stat(p); return err == nil && st.IsDir() }
	for _, r := range saveRoots() {
		switch r.label {
		case "LocalLow":
			ents, _ := os.ReadDir(r.path)
			for _, e := range ents {
				if e.IsDir() && !notGames[strings.ToLower(e.Name())] {
					out = append(out, saveRoot{filepath.Join(r.label, e.Name()), filepath.Join(r.path, e.Name())})
				}
			}
		case "Local": // игры на Unreal Engine: <Игра>\Saved\SaveGames
			ents, _ := os.ReadDir(r.path)
			for _, e := range ents {
				if p := filepath.Join(r.path, e.Name(), "Saved", "SaveGames"); e.IsDir() && have(p) {
					out = append(out, saveRoot{filepath.Join(r.label, e.Name(), "Saved", "SaveGames"), p})
				}
			}
		default:
			if have(r.path) {
				out = append(out, r)
			}
		}
	}
	return out
}

const savesDir = "Сохранения игр"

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
		{Key: "saves", Name: savesDir, Note: "Scrap Mechanic, Minecraft, папка «Saved Games» и другие известные места. Игры с облаком Steam подтянут сохранения сами"},
		{Key: "browsers", Name: "Браузеры: закладки, вкладки, пароли", Note: "пароли откроются только у этого же пользователя — для другого ПК выгрузите их кнопкой во вкладке 1"},
		{Key: "apps", Name: "Список установленных программ", Note: "на новом ПК поставлю их одной кнопкой"},
		{Key: "wifi", Name: "Сети Wi-Fi с паролями", Note: "файлы с паролями — храните флешку в надёжном месте"},
	}
}

func dirSize(root string) int64 {
	var n int64
	filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if isLink(p, d) {
			return skipLink(d)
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
				s = map[string]int64{"desktop": 3 << 30, "docs": 12 << 30, "pics": 48 << 30, "video": 31 << 30, "music": 4 << 30, "down": 22 << 30, "saves": 3 << 29}[p.Key]
			} else if p.Key == "saves" {
				for _, g := range gameSaves() {
					s += dirSize(g.path)
				}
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
		if m.stopped() {
			return fs.SkipAll
		}
		if err != nil { // папка не открылась: всё, что в ней, не скопируется
			if d != nil && isLink(p, d) {
				return nil
			}
			fail++
			m.fail(p, err)
			if d != nil && d.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if isLink(p, d) {
			return skipLink(d)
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
			m.fail(p, err)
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
		if m.limit > 0 && inf.Size() > m.limit {
			fail++
			m.fail(p, errors.New("файл больше 4 ГБ, а флешка в формате FAT32 такие не принимает (нужен exFAT или NTFS)"))
			m.set(func() { m.done += inf.Size() })
			return nil
		}
		m.set(func() { m.text = "Копирую: " + rel })
		if err := copyFileStop(p, t, inf.ModTime(), m.stopped); errors.Is(err, errStopped) {
			return fs.SkipAll
		} else if err != nil {
			fail++
			m.fail(p, err)
		} else {
			ok++
		}
		m.set(func() { m.done += inf.Size() })
		return nil
	})
	return ok, fail, kept
}

// moveSrc — одна папка для копирования: откуда и куда.
type moveSrc struct{ name, src, dst string }

// sources — папки отмеченных частей.
func (m *moveJob) sources(root string, parts []*movePart, keys map[string]bool) []moveSrc {
	var out []moveSrc
	for _, p := range parts {
		if !keys[p.Key] {
			continue
		}
		if p.Key == "saves" {
			for _, g := range gameSaves() {
				out = append(out, moveSrc{p.Name, g.path, filepath.Join(root, savesDir, g.label)})
			}
		} else if p.Path != "" {
			if _, err := os.Stat(p.Path); err == nil {
				out = append(out, moveSrc{p.Name, p.Path, filepath.Join(root, "Папки", p.Name)})
			}
		}
	}
	return out
}

// needBytes — сколько байт придётся записать: то, что на флешке уже лежит в том же виде, не считается.
func (m *moveJob) needBytes(list []moveSrc) (need, total int64) {
	for _, x := range list {
		filepath.WalkDir(x.src, func(p string, d fs.DirEntry, err error) error {
			if m.stopped() {
				return fs.SkipAll
			}
			if err != nil {
				return nil
			}
			if isLink(p, d) {
				return skipLink(d)
			}
			if d.IsDir() {
				return nil
			}
			inf, err := d.Info()
			if err != nil {
				return nil
			}
			total += inf.Size()
			rel, _ := filepath.Rel(x.src, p)
			if ti, err := os.Stat(filepath.Join(x.dst, rel)); err != nil || ti.Size() != inf.Size() || ti.ModTime().Before(inf.ModTime()) {
				need += inf.Size()
			}
			return nil
		})
	}
	return need, total
}

// lowSpace: не хватит ли места с запасом 2% и ещё 50 МБ (free < 0 — узнать не удалось, пробуем).
func lowSpace(need, free int64) bool {
	return need > 0 && free >= 0 && need+need/50+(50<<20) > free
}

const moveBusyText = "Сбор или раскладка уже идёт. Дождитесь конца или нажмите «Остановить»."
const failListName = "НЕ СКОПИРОВАНО.txt"

// writeFails сохраняет рядом со скопированным список того, что скопировать не удалось, и отдаёт фразу для окна.
func (m *moveJob) writeFails(dir string) string {
	m.mu.Lock()
	list := append([]moveFail(nil), m.fails...)
	m.mu.Unlock()
	f := filepath.Join(dir, failListName)
	if len(list) == 0 {
		os.Remove(f) // список от прошлого раза больше не нужен
		return ""
	}
	var sb strings.Builder
	sb.WriteString("\uFEFFЭти файлы и папки не скопировались (" + time.Now().Format("02.01.2006 15:04") + "):\r\n\r\n")
	for _, x := range list {
		sb.WriteString(x.path + "\r\n    причина: " + x.why + "\r\n")
	}
	msg := fmt.Sprintf("Не скопировалось: %d. Первое: %s (%s).", len(list), list[0].path, list[0].why)
	if os.WriteFile(f, []byte(sb.String()), 0o644) == nil {
		msg += " Весь список: " + f
	}
	return msg
}

func (m *moveJob) collect(dest string, keys map[string]bool) {
	defer m.set(func() { m.running = false })
	root := filepath.Join(dest, "Переезд "+time.Now().Format("2006-01-02"))
	if err := os.MkdirAll(root, 0o755); err != nil {
		m.set(func() {
			m.text, m.err = "Не начато.", "В эту папку нельзя записывать: "+err.Error()
		})
		return
	}
	m.mu.Lock()
	parts := m.parts
	m.text = "Считаю, хватит ли места…"
	m.mu.Unlock()
	list := m.sources(root, parts, keys)
	need, total := m.needBytes(list)
	if free := diskFree(root); lowSpace(need, free) && !m.stopped() {
		os.Remove(root) // удалится, только если папка пустая
		m.set(func() {
			m.text = "Не начато: не хватает места."
			m.err = fmt.Sprintf("Нужно %s, свободно %s. Снимите галочку с части папок или выберите другой диск.", humanSize(need), humanSize(free))
		})
		return
	}
	if _, fsName := volumeInfo(volumeRoot(root)); strings.HasPrefix(strings.ToUpper(fsName), "FAT") && !strings.EqualFold(fsName, "exFAT") {
		m.set(func() { m.limit = 4<<30 - 1 })
	}
	m.set(func() { m.total, m.done = total, 0 })
	var report []string
	files := map[string]int{}
	for _, p := range parts {
		if !keys[p.Key] || m.stopped() {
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
			for _, x := range list {
				if x.name == p.Name {
					ok, _, _ := m.copyTree(x.src, x.dst, false)
					files[p.Name] += ok
				}
			}
			report = append(report, fmt.Sprintf("%s: %d файлов", p.Name, files[p.Name]))
		}
	}
	stopped := m.stopped()
	if stopped {
		report = append(report, "", "ВНИМАНИЕ: сбор остановлен, скопировано не всё. Нажмите «Собрать» ещё раз и выберите то же место: продолжу с того же файла.")
	}
	bad := m.writeFails(root)
	if bad != "" {
		report = append(report, "", "Не всё удалось скопировать, список в файле «"+failListName+"».")
	}
	readme := "Здесь всё, что собрала программа «Чистка PiCi» для переезда (" + time.Now().Format("02.01.2006 15:04") + ").\r\n\r\n" +
		strings.Join(report, "\r\n") + "\r\n\r\nНа новом компьютере: Чистка PiCi → вкладка 7 → «Разложить на этом ПК» → выберите эту папку.\r\n"
	os.WriteFile(filepath.Join(root, "ЧТО ВНУТРИ.txt"), append([]byte{0xEF, 0xBB, 0xBF}, []byte(readme)...), 0o644)
	m.set(func() {
		m.result = root
		m.text = "Готово."
		if stopped {
			m.text = "Остановлено. Нажмите «Собрать» ещё раз и выберите то же место, чтобы продолжить."
		}
		m.err = bad
	})
	openPath(root)
}

func (m *moveJob) restore(src string) {
	defer m.set(func() { m.running = false })
	var list []moveSrc
	for _, p := range userFolders() {
		if d := filepath.Join(src, "Папки", p.Name); p.Path != "" {
			if _, err := os.Stat(d); err == nil {
				list = append(list, moveSrc{p.Name, d, p.Path})
			}
		}
	}
	for _, r := range saveRoots() {
		d := filepath.Join(src, savesDir, r.label)
		if _, err := os.Stat(d); err == nil {
			list = append(list, moveSrc{savesDir, d, r.path})
		}
	}
	m.set(func() { m.text = "Считаю, хватит ли места…" })
	var total int64
	byDisk := map[string][]moveSrc{} // «Документы» и «Видео» могут лежать на разных дисках
	for _, x := range list {
		d := volumeRoot(x.dst)
		byDisk[d] = append(byDisk[d], x)
	}
	for disk, part := range byDisk {
		need, t := m.needBytes(part)
		total += t
		if free := diskFree(disk); lowSpace(need, free) && !m.stopped() {
			m.set(func() {
				m.text = "Не начато: не хватает места."
				m.err = fmt.Sprintf("Нужно %s, на диске %s свободно %s. Освободите место и повторите.", humanSize(need), disk, humanSize(free))
			})
			return
		}
	}
	m.set(func() { m.total, m.done = total, 0 })
	var report []string
	kept := 0
	files := map[string]int{}
	var order []string
	for _, x := range list {
		if m.stopped() {
			break
		}
		ok, _, k := m.copyTree(x.src, x.dst, true)
		kept += k
		if _, seen := files[x.name]; !seen {
			order = append(order, x.name)
		}
		files[x.name] += ok
	}
	for _, n := range order {
		report = append(report, fmt.Sprintf("%s: %d файлов", n, files[n]))
	}
	if m.stopped() {
		bad := m.writeFails(src)
		m.set(func() {
			m.text = "Остановлено. Нажмите «Разложить» ещё раз, чтобы продолжить."
			m.result, m.err = strings.Join(report, " · "), bad
		})
		return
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
	bad := m.writeFails(src)
	m.set(func() {
		m.text = "Готово."
		m.result = strings.Join(report, " · ")
		m.err = bad
		if kept > 0 {
			m.err = strings.TrimSpace(bad + " " + fmt.Sprintf("Не перезаписано файлов: %d. На этом компьютере они уже есть и отличаются. Ваши файлы не тронуты, версии с флешки лежат рядом с пометкой «(из переезда)».", kept))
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
		if !m.begin() {
			hubErr(w, moveBusyText)
			return
		}
		go m.collect(dest, keys)
		hubJSON(w, "ok")
	})
	api("/api/move/stop", func(w http.ResponseWriter, r *http.Request) {
		m.set(func() { m.stop = m.running; m.text = "Останавливаю…" })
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
		if !m.begin() {
			hubErr(w, moveBusyText)
			return
		}
		go m.restore(src)
		hubJSON(w, "ok")
	})
}
