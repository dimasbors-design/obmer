// «Мои файлы», дополнительно: сверка копий по содержимому, сводка рисков,
// поиск одинаковых и больших файлов в Документах, Загрузках и на Рабочем столе.
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// ---------- сверка копий ----------

type mfJob struct {
	Running     bool
	Done, Total int
	Last        time.Time
	Bad         int
}

func hashFile(p string) (string, error) {
	f, err := os.Open(p)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// verify сверяет каждую свежую копию с оригиналом байт в байт (раз в неделю или по кнопке).
// Если копия не совпала — значит, диск или флешка испортили файл: предупреждаем и не трогаем без решения.
func (m *MyFiles) verify(force bool) {
	type item struct {
		id, src, dir   string
		srcMod, srcSize int64
	}
	m.mu.Lock()
	if m.vjob.Running {
		m.mu.Unlock()
		return
	}
	var list []item
	for _, f := range m.Files {
		if f.Missing {
			continue
		}
		for _, t := range f.Targets {
			if t.Status == "ok" && (force || time.Since(t.Checked) > 7*24*time.Hour) {
				list = append(list, item{f.ID, f.Path, t.Dir, t.SrcMod, t.SrcSize})
			}
		}
	}
	if len(list) == 0 {
		if force {
			m.vjob.Last = time.Now()
		}
		m.mu.Unlock()
		return
	}
	m.vjob = mfJob{Running: true, Total: len(list), Last: m.vjob.Last}
	m.mu.Unlock()
	bad := 0
	for _, it := range list {
		ok, checked := true, false
		if st, err := os.Stat(it.src); err == nil && st.ModTime().UnixNano() == it.srcMod && st.Size() == it.srcSize {
			a, e1 := hashFile(it.src)
			b, e2 := hashFile(filepath.Join(it.dir, filepath.Base(it.src)))
			if e1 == nil && e2 == nil {
				checked, ok = true, a == b
			} else if e1 == nil && e2 != nil && !os.IsNotExist(e2) {
				checked, ok = true, false
			}
		}
		m.mu.Lock()
		if f := m.find(it.id); f != nil && checked {
			for _, t := range f.Targets {
				if sameDir(t.Dir, it.dir) {
					t.Checked = time.Now()
					if !ok {
						bad++
						t.CheckBad = true
						t.Status = "conflict"
						t.Msg = "Копия отличается от оригинала по содержимому — диск или флешка могли её повредить. Нажмите «Заменить копию оригиналом» и проверьте этот носитель"
						m.logf(true, "%s → %s: копия повреждена (не совпала с оригиналом)", filepath.Base(f.Path), t.Dir)
					}
					m.dirty = true
				}
			}
		}
		m.vjob.Done++
		m.mu.Unlock()
	}
	m.mu.Lock()
	m.vjob.Running, m.vjob.Last, m.vjob.Bad = false, time.Now(), bad
	if bad == 0 {
		m.logf(false, "Сверка копий: проверено %d, все совпадают с оригиналами", len(list))
	} else {
		m.logf(true, "Сверка копий: проверено %d, повреждено %d", len(list), bad)
	}
	m.mu.Unlock()
}

// verifyView — под замком m.mu.
func (m *MyFiles) verifyView() map[string]any {
	last := ""
	if !m.vjob.Last.IsZero() {
		last = m.vjob.Last.Format("02.01.2006 15:04")
	} else {
		var newest time.Time
		for _, f := range m.Files {
			for _, t := range f.Targets {
				if t.Checked.After(newest) {
					newest = t.Checked
				}
			}
		}
		if !newest.IsZero() {
			last = newest.Format("02.01.2006 15:04")
		}
	}
	return map[string]any{"running": m.vjob.Running, "done": m.vjob.Done, "total": m.vjob.Total, "last": last}
}

// ---------- сводка рисков ----------

type mfRisk struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Level string `json:"level"` // bad | warn
	Text  string `json:"text"`
}

// risks — под замком m.mu. Что может пропасть и почему.
func (m *MyFiles) risks() ([]mfRisk, int) {
	var out []mfRisk
	safe := 0
	for _, f := range m.Files {
		name := filepath.Base(f.Path)
		add := func(level, text string) { out = append(out, mfRisk{f.ID, name, level, text}) }
		n0 := len(out)
		if f.Missing {
			add("bad", "Оригинал не найден — проверьте, не удалили ли файл. Копии можно открыть из списка")
		}
		if len(f.Targets) == 0 {
			add("bad", "Лежит только в одном месте — нет ни одной копии")
		} else {
			other := false
			for _, t := range f.Targets {
				if !strings.EqualFold(driveOf(t.Dir), driveOf(f.Path)) {
					other = true
				}
			}
			if !other {
				add("warn", fmt.Sprintf("Все копии на том же диске %s — если диск сломается, пропадут вместе с оригиналом", strings.TrimRight(driveOf(f.Path), `\/`)))
			}
			for _, t := range f.Targets {
				if t.CheckBad {
					add("bad", "Копия в "+t.Dir+" повреждена — не совпала с оригиналом")
				} else if t.Status != "ok" && !t.LastOK.IsZero() && time.Since(t.LastOK) > 14*24*time.Hour {
					add("warn", fmt.Sprintf("Копия в %s не обновлялась %d дн. — подключите этот диск или флешку", t.Dir, int(time.Since(t.LastOK).Hours()/24)))
				} else if t.Status == "conflict" {
					add("warn", "Копию в "+t.Dir+" меняли отдельно — решите, какую версию оставить")
				}
			}
		}
		if len(out) == n0 {
			safe++
		}
	}
	return out, safe
}

// ---------- одинаковые и большие файлы ----------

type mfFound struct {
	Path string `json:"path"`
	Size int64  `json:"size"`
	Mod  string `json:"mod"`
	Old  bool   `json:"old,omitempty"`
	Mine bool   `json:"mine,omitempty"` // файл из списка «Мои файлы» — в Корзину не отправляется
}

type mfDup struct {
	Size  int64     `json:"size"`
	Files []mfFound `json:"files"`
}

type mfScan struct {
	Running bool      `json:"running"`
	Text    string    `json:"text"`
	Files   int       `json:"files"`
	Dups    []mfDup   `json:"dups"`
	Big     []mfFound `json:"big"`
	Roots   []string  `json:"roots"`
	At      string    `json:"at"`
	Wasted  int64     `json:"wasted"`
	Stopped bool      `json:"stopped,omitempty"`
	MinDup  int64     `json:"minDup"`
	// для окна выбора, заполняется при каждом ответе
	Dirs    []string `json:"dirs"`
	Custom  bool     `json:"custom"`
	Drives  []string `json:"drives"`
	allowed map[string]bool
}

const bigFileMin = 100 << 20

func defaultScanRoots() []string {
	var out []string
	for _, p := range userFolders() {
		if (p.Key == "desktop" || p.Key == "docs" || p.Key == "down") && p.Path != "" {
			if st, err := os.Stat(p.Path); err == nil && st.IsDir() {
				out = append(out, p.Path)
			}
		}
	}
	return out
}

func (m *MyFiles) runScan() {
	m.mu.Lock()
	if m.scan.Running {
		m.mu.Unlock()
		return
	}
	m.scan = mfScan{Running: true, Text: "Составляю список файлов…"}
	m.scanStop = false
	roots := append([]string(nil), m.ScanDirs...)
	m.mu.Unlock()
	if len(roots) == 0 {
		roots = defaultScanRoots()
	}
	var minDup int64 = 4096
	for _, r := range roots {
		if isDriveRoot(r) {
			minDup = 1 << 20 // целый диск: ищем одинаковые от 1 МБ, мелочь только мешает
		}
	}
	stopped := func() bool { m.mu.Lock(); defer m.mu.Unlock(); return m.scanStop }
	setText := func(t string, n int) { m.mu.Lock(); m.scan.Text, m.scan.Files = t, n; m.mu.Unlock() }
	type fi struct {
		p   string
		sz  int64
		mod time.Time
	}
	var all []fi
	seen := map[string]bool{}
	for _, root := range roots {
		filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
			if stopped() {
				return filepath.SkipAll
			}
			if err != nil {
				return nil
			}
			name := d.Name()
			if d.IsDir() {
				if p != root && (strings.HasPrefix(name, ".") || name == oldDirName || name == quarantineName || name == "node_modules" || skipSysDir[strings.ToLower(name)]) {
					return filepath.SkipDir
				}
				return nil
			}
			if !d.Type().IsRegular() || strings.EqualFold(name, "desktop.ini") || strings.HasPrefix(name, "~$") || skipSysFile[strings.ToLower(name)] {
				return nil
			}
			key := strings.ToLower(p)
			if seen[key] {
				return nil
			}
			seen[key] = true
			if info, err := d.Info(); err == nil && info.Size() > 0 {
				all = append(all, fi{p, info.Size(), info.ModTime()})
				if len(all)%2000 == 0 {
					setText("Составляю список файлов… "+root, len(all))
				}
			}
			return nil
		})
	}
	setText("Ищу одинаковые файлы…", len(all))
	// большие
	var big []mfFound
	old := time.Now().AddDate(0, -6, 0)
	for _, f := range all {
		if f.sz >= bigFileMin {
			big = append(big, mfFound{Path: f.p, Size: f.sz, Mod: f.mod.Format("02.01.2006"), Old: f.mod.Before(old)})
		}
	}
	sort.Slice(big, func(i, j int) bool { return big[i].Size > big[j].Size })
	if len(big) > 40 {
		big = big[:40]
	}
	// одинаковые: сначала по размеру, потом по содержимому
	bySize := map[int64][]fi{}
	for _, f := range all {
		if f.sz >= minDup {
			bySize[f.sz] = append(bySize[f.sz], f)
		}
	}
	var dups []mfDup
	var wasted int64
	checked := 0
	for sz, group := range bySize {
		if len(group) < 2 {
			continue
		}
		if stopped() {
			break
		}
		// сначала начало файла (быстро), потом целиком — только у совпавших
		byHead := map[string][]fi{}
		for _, f := range group {
			if h, err := hashHead(f.p); err == nil {
				byHead[h] = append(byHead[h], f)
			}
			checked++
			if checked%50 == 0 {
				setText(fmt.Sprintf("Сравниваю похожие по размеру файлы… %d", checked), len(all))
			}
		}
		byHash := map[string][]fi{}
		for hk, hg := range byHead {
			if len(hg) < 2 {
				continue
			}
			if sz <= 64<<10 { // файл целиком уже сравнён по началу
				byHash[hk] = hg
				continue
			}
			for _, f := range hg {
				if stopped() {
					break
				}
				if h, err := hashFile(f.p); err == nil {
					byHash[h] = append(byHash[h], f)
				}
			}
		}
		for _, g := range byHash {
			if len(g) < 2 {
				continue
			}
			sort.Slice(g, func(i, j int) bool { return g[i].mod.Before(g[j].mod) })
			d := mfDup{Size: sz}
			for _, f := range g {
				d.Files = append(d.Files, mfFound{Path: f.p, Size: f.sz, Mod: f.mod.Format("02.01.2006 15:04")})
			}
			dups = append(dups, d)
			wasted += sz * int64(len(g)-1)
		}
	}
	sort.Slice(dups, func(i, j int) bool {
		return dups[i].Size*int64(len(dups[i].Files)-1) > dups[j].Size*int64(len(dups[j].Files)-1)
	})
	if len(dups) > 80 {
		dups = dups[:80]
	}
	m.mu.Lock()
	mine := map[string]bool{}
	for _, f := range m.Files {
		mine[strings.ToLower(filepath.Clean(f.Path))] = true
	}
	allowed := map[string]bool{}
	for i := range big {
		if big[i].Mine = mine[strings.ToLower(big[i].Path)]; !big[i].Mine {
			allowed[big[i].Path] = true
		}
	}
	for _, d := range dups {
		for i := range d.Files {
			if d.Files[i].Mine = mine[strings.ToLower(d.Files[i].Path)]; !d.Files[i].Mine {
				allowed[d.Files[i].Path] = true
			}
		}
	}
	m.scan = mfScan{Text: "", Files: len(all), Dups: dups, Big: big, Roots: roots, At: time.Now().Format("02.01.2006 15:04"), Wasted: wasted, allowed: allowed, Stopped: m.scanStop, MinDup: minDup}
	m.logf(false, "Поиск одинаковых и больших файлов: просмотрено %d, одинаковых групп %d, больших файлов %d", len(all), len(dups), len(big))
	m.mu.Unlock()
}

func (m *MyFiles) scanView() mfScan {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.scanViewLocked()
}

func (m *MyFiles) scanViewLocked() mfScan {
	v := m.scan
	v.Custom = len(m.ScanDirs) > 0
	v.Dirs = append([]string(nil), m.ScanDirs...)
	v.Drives = listDrives()
	return v
}

var skipSysDir = map[string]bool{"windows": true, "program files": true, "program files (x86)": true, "programdata": true, "$recycle.bin": true,
	"system volume information": true, "recovery": true, "appdata": true, "$winreagent": true, "config.msi": true, "msocache": true, "$windows.~bt": true, "$windows.~ws": true, "windows.old": true}
var skipSysFile = map[string]bool{"pagefile.sys": true, "hiberfil.sys": true, "swapfile.sys": true, "dumpstack.log": true, "dumpstack.log.tmp": true}

func isDriveRoot(p string) bool {
	c := filepath.Clean(p)
	return c == "/" || (len(c) <= 3 && len(c) >= 2 && c[1] == ':')
}

// listDrives — буквы дисков, которые сейчас есть (C:\, D:\ …). На не-Windows пусто.
var drivesCache struct {
	at   time.Time
	list []string
}

func listDrives() []string {
	if time.Since(drivesCache.at) < 30*time.Second {
		return drivesCache.list
	}
	defer func() { drivesCache.at = time.Now() }()
	var out []string
	for c := 'C'; c <= 'Z'; c++ {
		d := string(c) + `:\`
		if st, err := os.Stat(d); err == nil && st.IsDir() {
			out = append(out, d)
		}
	}
	drivesCache.list = out
	return out
}

func hashHead(p string) (string, error) {
	f, err := os.Open(p)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.CopyN(h, f, 64<<10); err != nil && err != io.EOF {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func (m *MyFiles) extraRoutes(api func(string, func(http.ResponseWriter, *http.Request))) {
	api("/api/files/verify", func(w http.ResponseWriter, r *http.Request) {
		go m.verify(true)
		time.Sleep(150 * time.Millisecond)
		hubJSON(w, m.view())
	})
	api("/api/files/scan", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Start bool }
		readBody(r, &q)
		if q.Start {
			go m.runScan()
			time.Sleep(100 * time.Millisecond)
		}
		hubJSON(w, m.scanView())
	})
	api("/api/files/scanstop", func(w http.ResponseWriter, r *http.Request) {
		m.mu.Lock()
		m.scanStop = true
		m.mu.Unlock()
		time.Sleep(300 * time.Millisecond)
		hubJSON(w, m.scanView())
	})
	// где искать: свои папки и целые диски
	api("/api/files/scandirs", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ What, Dir string }
		readBody(r, &q)
		add := ""
		switch q.What {
		case "add":
			add = browseFolder("Где искать одинаковые и большие файлы (можно выбрать целый диск)")
		case "drive":
			for _, d := range listDrives() {
				if d == q.Dir {
					add = d
				}
			}
		}
		m.mu.Lock()
		switch q.What {
		case "rm":
			var nd []string
			for _, d := range m.ScanDirs {
				if d != q.Dir {
					nd = append(nd, d)
				}
			}
			m.ScanDirs = nd
		case "reset":
			m.ScanDirs = nil
		}
		if add != "" {
			if len(m.ScanDirs) == 0 && q.What == "add" {
				// первая своя папка — стандартные остаются в списке, их можно убрать крестиком
				m.ScanDirs = append(m.ScanDirs, defaultScanRoots()...)
			}
			dup := false
			for _, d := range m.ScanDirs {
				if sameDir(d, add) {
					dup = true
				}
			}
			if !dup {
				m.ScanDirs = append(m.ScanDirs, add)
			}
		}
		m.dirty = true
		v := m.scanViewLocked()
		m.mu.Unlock()
		hubJSON(w, v)
	})
	api("/api/files/show", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Path string }
		readBody(r, &q)
		m.mu.Lock()
		ok := m.scan.allowed[q.Path]
		m.mu.Unlock()
		if ok {
			showInFolder(q.Path)
		}
		hubJSON(w, "ok")
	})
	// в Корзину — только то, что нашёл поиск (никакие другие пути сюда не принимаются)
	api("/api/files/trash", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ List []string }
		readBody(r, &q)
		m.mu.Lock()
		var paths []string
		for _, p := range q.List {
			if m.scan.allowed[p] {
				paths = append(paths, p)
			}
		}
		// из каждой группы одинаковых хотя бы один файл остаётся на месте
		pick := map[string]bool{}
		for _, p := range paths {
			pick[p] = true
		}
		for _, d := range m.scan.Dups {
			all := true
			for _, f := range d.Files {
				all = all && pick[f.Path]
			}
			if all && len(d.Files) > 0 {
				delete(pick, d.Files[0].Path)
			}
		}
		paths = paths[:0]
		for _, p := range q.List {
			if pick[p] {
				paths = append(paths, p)
				delete(pick, p)
			}
		}
		m.mu.Unlock()
		if len(paths) == 0 {
			hubErr(w, "Ничего не отмечено")
			return
		}
		errs := map[string]string{}
		for _, p := range paths {
			bad, _ := recycle([]string{p}, filepath.Dir(p))
			for k, v := range bad {
				errs[k] = v
			}
		}
		gone := map[string]bool{}
		for _, p := range paths {
			if _, bad := errs[p]; !bad {
				gone[p] = true
			}
		}
		m.mu.Lock()
		var nb []mfFound
		for _, b := range m.scan.Big {
			if !gone[b.Path] {
				nb = append(nb, b)
			}
		}
		m.scan.Big = nb
		var nd []mfDup
		m.scan.Wasted = 0
		for _, d := range m.scan.Dups {
			var nf []mfFound
			for _, f := range d.Files {
				if !gone[f.Path] {
					nf = append(nf, f)
				}
			}
			if len(nf) >= 2 {
				d.Files = nf
				nd = append(nd, d)
				m.scan.Wasted += d.Size * int64(len(nf)-1)
			}
		}
		m.scan.Dups = nd
		m.logf(false, "В Корзину отправлено файлов: %d", len(gone))
		res := m.scan
		m.mu.Unlock()
		if len(errs) > 0 {
			hubJSON(w, map[string]any{"scan": res, "failed": len(errs)})
			return
		}
		hubJSON(w, map[string]any{"scan": res})
	})
}
