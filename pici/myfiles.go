// «Мои файлы»: важные файлы автоматически копируются в выбранные места (другой диск, флешка, облако).
// Копии обновляются только в одну сторону — от оригинала к копиям. Если копию меняли отдельно,
// программа её не трогает, пока человек не решит.
package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

const myFilesVersion = "1.0"
const oldDirName = "_Старые версии"

type MFTarget struct {
	Dir      string    `json:"dir"`
	Common   bool      `json:"common,omitempty"` // из «общих папок»
	SrcMod   int64     `json:"srcMod,omitempty"` // время изменения оригинала, с которого сделана копия
	SrcSize  int64     `json:"srcSize,omitempty"`
	CopyMod  int64     `json:"copyMod,omitempty"` // время изменения копии сразу после записи
	CopySize int64     `json:"copySize,omitempty"`
	LastOK   time.Time `json:"lastOK,omitempty"`
	Status   string    `json:"status"` // ok | wait | offline | conflict | err
	Msg      string    `json:"msg"`
	Checked  time.Time `json:"checked,omitempty"`  // когда копию последний раз сверяли с оригиналом по содержимому
	CheckBad bool      `json:"checkBad,omitempty"` // при сверке копия не совпала с оригиналом
	force    bool
}

type MFFile struct {
	ID      string      `json:"id"`
	Path    string      `json:"path"`
	Targets []*MFTarget `json:"targets"`
	Missing bool        `json:"missing,omitempty"`
}

type MFLog struct {
	T    time.Time `json:"t"`
	Text string    `json:"text"`
	Bad  bool      `json:"bad,omitempty"`
}

type MyFiles struct {
	mu       sync.Mutex
	path     string
	Files    []*MFFile `json:"files"`
	Common   []string  `json:"common"`
	Keep     int       `json:"keep"`
	Pause    bool      `json:"pause"`
	Bg       bool      `json:"bg"`
	Packs    []*MFPack `json:"packs,omitempty"`    // наборы в архив
	ScanDirs []string  `json:"scanDirs,omitempty"` // где искать одинаковые и большие файлы (пусто — Рабочий стол, Документы, Загрузки)
	Journal  []MFLog   `json:"journal"`
	quit     chan struct{}
	dirty    bool
	vjob     mfJob
	scan     mfScan
	scanStop bool
}

func loadMyFiles(dataDir string) *MyFiles {
	m := &MyFiles{path: filepath.Join(dataDir, "мои-файлы.json"), Keep: 5, quit: make(chan struct{})}
	if b, err := os.ReadFile(m.path); err == nil {
		json.Unmarshal(b, m)
	}
	if m.Keep < 1 {
		m.Keep = 5
	}
	return m
}

func (m *MyFiles) save() {
	m.mu.Lock()
	b, _ := json.MarshalIndent(m, "", " ")
	m.dirty = false
	m.mu.Unlock()
	tmp := m.path + ".tmp"
	if os.WriteFile(tmp, b, 0o600) == nil {
		os.Rename(tmp, m.path)
	}
}

func (m *MyFiles) logf(bad bool, f string, a ...any) {
	m.Journal = append(m.Journal, MFLog{T: time.Now(), Text: fmt.Sprintf(f, a...), Bad: bad})
	if len(m.Journal) > 300 {
		m.Journal = m.Journal[len(m.Journal)-300:]
	}
	m.dirty = true
}

func (m *MyFiles) loop() {
	t := time.NewTicker(2 * time.Second)
	defer t.Stop()
	n := 0
	for {
		select {
		case <-m.quit:
			return
		case <-t.C:
			m.pass()
			n++
			if n == 60 || n%300 == 0 { // через 2 минуты после запуска и потом раз в 10 минут
				go m.verify(false)
			}
			if n%30 == 5 { // наборы в архив: раз в минуту смотрим, не пора ли собирать
				m.packTick(false)
			}
			m.mu.Lock()
			d := m.dirty
			m.mu.Unlock()
			if d || n%30 == 0 {
				m.save()
			}
		}
	}
}

func (m *MyFiles) stop() {
	select {
	case <-m.quit:
	default:
		close(m.quit)
	}
	m.save()
}

func newID() string {
	b := make([]byte, 6)
	rand.Read(b)
	return hex.EncodeToString(b)
}

// ---------- копирование ----------

// pass — один проход: каждый файл сверяется с каждой своей копией.
func (m *MyFiles) pass() {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, f := range m.Files {
		st, err := os.Stat(f.Path)
		if err != nil || st.IsDir() {
			if !f.Missing {
				m.logf(true, "%s: оригинал не найден (переименовали, удалили или диск отключён)", filepath.Base(f.Path))
			}
			f.Missing = true
			continue
		}
		if f.Missing {
			m.logf(false, "%s: оригинал снова на месте", filepath.Base(f.Path))
			f.Missing = false
		}
		for _, t := range f.Targets {
			if m.Pause && !t.force {
				continue
			}
			m.syncOne(f, t, st)
		}
	}
}

func driveOf(p string) string {
	v := filepath.VolumeName(p)
	if v == "" {
		return "/"
	}
	return v + string(filepath.Separator)
}

func (m *MyFiles) syncOne(f *MFFile, t *MFTarget, st os.FileInfo) {
	name := filepath.Base(f.Path)
	if _, err := os.Stat(driveOf(t.Dir)); err != nil {
		if t.Status != "offline" {
			t.Status = "offline"
			t.Msg = fmt.Sprintf("Диск %s не подключён — обновлю, когда появится", strings.TrimRight(filepath.VolumeName(t.Dir), `\`))
			if filepath.VolumeName(t.Dir) == "" {
				t.Msg = "Папка недоступна — обновлю, когда появится"
			}
			m.dirty = true
		}
		return
	}
	if err := os.MkdirAll(t.Dir, 0o755); err != nil {
		m.setErr(f, t, "Не удалось создать папку: "+err.Error())
		return
	}
	dst := filepath.Join(t.Dir, name)
	srcMod, srcSize := st.ModTime().UnixNano(), st.Size()
	ds, derr := os.Stat(dst)
	force := t.force
	t.force = false

	if derr == nil && !force {
		dMod, dSize := ds.ModTime().UnixNano(), ds.Size()
		changedSeparately := false
		if t.CopyMod != 0 {
			changedSeparately = dMod != t.CopyMod || dSize != t.CopySize
		} else if dMod != srcMod || dSize != srcSize {
			// копия уже лежала там до нас: старее оригинала — обновим, новее — спросим
			changedSeparately = dMod > srcMod
		}
		if changedSeparately {
			msg := "Копию меняли отдельно. Не трогаю, пока вы не решите"
			if dMod > srcMod {
				msg = "Копию меняли отдельно, она новее оригинала. Не трогаю, пока вы не решите"
			}
			if t.Status != "conflict" {
				m.logf(true, "%s → %s: %s", name, t.Dir, msg)
			}
			t.Status, t.Msg = "conflict", msg
			m.dirty = true
			return
		}
		if t.CopyMod == 0 && dMod == srcMod && dSize == srcSize {
			// такая же копия уже есть — просто запоминаем
			t.SrcMod, t.SrcSize, t.CopyMod, t.CopySize = srcMod, srcSize, dMod, dSize
			t.Status, t.Msg, t.LastOK = "ok", "", time.Now()
			m.dirty = true
			return
		}
		if t.SrcMod == srcMod && t.SrcSize == srcSize {
			if t.CheckBad {
				return // ждём решения человека: копия испорчена
			}
			if t.Status != "ok" {
				t.Status, t.Msg = "ok", ""
				m.dirty = true
			}
			return
		}
	}

	// нужно записать копию
	if derr == nil {
		if err := m.backupOld(dst); err != nil {
			m.setErr(f, t, "Не удалось отложить старую версию: "+err.Error())
			return
		}
	}
	if err := copyFileKeepTime(f.Path, dst, st.ModTime()); err != nil {
		t.Status = "wait"
		t.Msg = "Файл сейчас занят или недоступен — повторю через пару секунд"
		m.dirty = true
		return
	}
	ns, err := os.Stat(dst)
	if err != nil {
		m.setErr(f, t, err.Error())
		return
	}
	first := t.SrcMod == 0
	t.CheckBad, t.Checked = false, time.Now()
	t.SrcMod, t.SrcSize, t.CopyMod, t.CopySize = srcMod, srcSize, ns.ModTime().UnixNano(), ns.Size()
	t.Status, t.Msg, t.LastOK = "ok", "", time.Now()
	if first {
		m.logf(false, "%s → %s: первая копия", name, t.Dir)
	} else {
		m.logf(false, "%s → %s: копия обновлена", name, t.Dir)
	}
}

func (m *MyFiles) setErr(f *MFFile, t *MFTarget, msg string) {
	if t.Status != "err" || t.Msg != msg {
		m.logf(true, "%s → %s: %s", filepath.Base(f.Path), t.Dir, msg)
	}
	t.Status, t.Msg = "err", msg
	m.dirty = true
}

func copyFileKeepTime(src, dst string, mod time.Time) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	tmp := dst + ".pici-tmp"
	out, err := os.Create(tmp)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		os.Remove(tmp)
		return err
	}
	if err := out.Close(); err != nil {
		os.Remove(tmp)
		return err
	}
	os.Chtimes(tmp, mod, mod)
	os.Remove(dst)
	if err := os.Rename(tmp, dst); err != nil {
		os.Remove(tmp)
		return err
	}
	return nil
}

// backupOld откладывает прежнюю копию в «_Старые версии» и оставляет только последние Keep штук.
func (m *MyFiles) backupOld(dst string) error {
	dir := filepath.Join(filepath.Dir(dst), oldDirName)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	base := filepath.Base(dst)
	ext := filepath.Ext(base)
	stem := strings.TrimSuffix(base, ext)
	name := fmt.Sprintf("%s (%s)%s", stem, time.Now().Format("2006-01-02 15-04-05"), ext)
	if err := os.Rename(dst, filepath.Join(dir, name)); err != nil {
		return err
	}
	ents, _ := os.ReadDir(dir)
	var mine []string
	for _, e := range ents {
		n := e.Name()
		if strings.HasPrefix(n, stem+" (") && strings.HasSuffix(n, ")"+ext) {
			mine = append(mine, n)
		}
	}
	sort.Strings(mine)
	for len(mine) > m.Keep {
		os.Remove(filepath.Join(dir, mine[0]))
		mine = mine[1:]
	}
	return nil
}

// ---------- изменение списка ----------

func (m *MyFiles) find(id string) *MFFile {
	for _, f := range m.Files {
		if f.ID == id {
			return f
		}
	}
	return nil
}

func sameDir(a, b string) bool {
	return strings.EqualFold(filepath.Clean(a), filepath.Clean(b))
}

func (m *MyFiles) addFiles(paths []string) (added []string) {
	m.mu.Lock()
	defer m.mu.Unlock()
outer:
	for _, p := range paths {
		p = filepath.Clean(p)
		for _, f := range m.Files {
			if strings.EqualFold(f.Path, p) {
				continue outer
			}
		}
		f := &MFFile{ID: newID(), Path: p}
		for _, c := range m.Common {
			f.Targets = append(f.Targets, &MFTarget{Dir: c, Common: true, Status: "wait", Msg: "Скоро скопирую"})
		}
		m.Files = append(m.Files, f)
		added = append(added, f.ID)
		m.logf(false, "Добавлен файл %s", p)
	}
	return
}

func (m *MyFiles) addTarget(id, dir string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	f := m.find(id)
	if f == nil {
		return fmt.Errorf("файл не найден")
	}
	if sameDir(dir, filepath.Dir(f.Path)) {
		return fmt.Errorf("Это та же папка, где лежит сам файл. Выберите другое место — лучше другой диск или флешку.")
	}
	for _, t := range f.Targets {
		if sameDir(t.Dir, dir) {
			return fmt.Errorf("Сюда копия уже делается.")
		}
	}
	f.Targets = append(f.Targets, &MFTarget{Dir: dir, Status: "wait", Msg: "Скоро скопирую"})
	m.logf(false, "%s: копировать ещё в %s", filepath.Base(f.Path), dir)
	return nil
}

func (m *MyFiles) removeTarget(id, dir string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if f := m.find(id); f != nil {
		var keep []*MFTarget
		for _, t := range f.Targets {
			if !sameDir(t.Dir, dir) {
				keep = append(keep, t)
			}
		}
		f.Targets = keep
		m.logf(false, "%s: больше не копировать в %s (сама копия осталась на месте)", filepath.Base(f.Path), dir)
	}
}

func (m *MyFiles) removeFile(id string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for i, f := range m.Files {
		if f.ID == id {
			m.Files = append(m.Files[:i], m.Files[i+1:]...)
			m.logf(false, "Убран из списка: %s (файл и копии не удалены)", f.Path)
			return
		}
	}
}

// replaceCopy: человек решил — копию заменить оригиналом (прежняя копия уйдёт в «_Старые версии»).
func (m *MyFiles) replaceCopy(id, dir string) {
	m.mu.Lock()
	if f := m.find(id); f != nil {
		for _, t := range f.Targets {
			if sameDir(t.Dir, dir) {
				t.force = true
				t.Status, t.Msg = "wait", "Заменяю копию оригиналом…"
				m.logf(false, "%s → %s: копия будет заменена оригиналом (прежняя — в «%s»)", filepath.Base(f.Path), dir, oldDirName)
			}
		}
	}
	m.mu.Unlock()
	m.pass()
}

func (m *MyFiles) setCommon(dir string, add bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if add {
		for _, c := range m.Common {
			if sameDir(c, dir) {
				return fmt.Errorf("Эта папка уже в списке.")
			}
		}
		m.Common = append(m.Common, dir)
		for _, f := range m.Files {
			if sameDir(dir, filepath.Dir(f.Path)) {
				continue
			}
			has := false
			for _, t := range f.Targets {
				if sameDir(t.Dir, dir) {
					has, t.Common = true, true
				}
			}
			if !has {
				f.Targets = append(f.Targets, &MFTarget{Dir: dir, Common: true, Status: "wait", Msg: "Скоро скопирую"})
			}
		}
		m.logf(false, "Общая папка для копий: %s", dir)
		return nil
	}
	var keep []string
	for _, c := range m.Common {
		if !sameDir(c, dir) {
			keep = append(keep, c)
		}
	}
	m.Common = keep
	for _, f := range m.Files {
		var kt []*MFTarget
		for _, t := range f.Targets {
			if !(t.Common && sameDir(t.Dir, dir)) {
				kt = append(kt, t)
			}
		}
		f.Targets = kt
	}
	m.logf(false, "Общая папка убрана: %s (копии остались на месте)", dir)
	return nil
}

// ---------- HTTP ----------

type mfTargetView struct {
	Dir    string `json:"dir"`
	Common bool   `json:"common"`
	Status string `json:"status"`
	Msg    string `json:"msg"`
	Ago    string `json:"ago"`
}

type mfFileView struct {
	ID      string         `json:"id"`
	Name    string         `json:"name"`
	Dir     string         `json:"dir"`
	Ext     string         `json:"ext"`
	Missing bool           `json:"missing"`
	Targets []mfTargetView `json:"targets"`
	Worst   string         `json:"worst"`
}

func agoText(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	d := time.Since(t)
	switch {
	case d < time.Minute:
		return "обновлена только что"
	case d < time.Hour:
		return fmt.Sprintf("обновлена %d мин назад", int(d.Minutes()))
	case d < 24*time.Hour:
		return fmt.Sprintf("обновлена %d ч назад", int(d.Hours()))
	}
	return "обновлена " + t.Format("02.01.2006 15:04")
}

func (m *MyFiles) view() map[string]any {
	m.mu.Lock()
	defer m.mu.Unlock()
	rank := map[string]int{"ok": 0, "offline": 1, "wait": 2, "err": 3, "conflict": 4}
	var files []mfFileView
	attention := 0
	for _, f := range m.Files {
		v := mfFileView{ID: f.ID, Name: filepath.Base(f.Path), Dir: filepath.Dir(f.Path), Ext: strings.ToLower(strings.TrimPrefix(filepath.Ext(f.Path), ".")), Missing: f.Missing, Worst: "ok"}
		if len(f.Targets) == 0 {
			v.Worst = "none"
		}
		for _, t := range f.Targets {
			tv := mfTargetView{Dir: t.Dir, Common: t.Common, Status: t.Status, Msg: t.Msg}
			if t.Status == "ok" {
				tv.Ago = agoText(t.LastOK)
			}
			if m.Pause && t.Status != "conflict" {
				tv.Msg = "Пауза копирования"
			}
			v.Targets = append(v.Targets, tv)
			if rank[t.Status] > rank[v.Worst] {
				v.Worst = t.Status
			}
		}
		if f.Missing {
			v.Worst = "err"
		}
		if v.Worst == "conflict" || v.Worst == "err" || v.Worst == "none" {
			attention++
		}
		files = append(files, v)
	}
	var journal []map[string]any
	for i := len(m.Journal) - 1; i >= 0 && len(journal) < 60; i-- {
		j := m.Journal[i]
		journal = append(journal, map[string]any{"t": j.T.Format("02.01 15:04"), "text": j.Text, "bad": j.Bad})
	}
	risks, safe := m.risks()
	return map[string]any{"files": files, "common": m.Common, "keep": m.Keep, "pause": m.Pause, "bg": m.Bg,
		"attention": attention, "journal": journal, "dataPath": m.path,
		"risks": risks, "safe": safe, "verify": m.verifyView(), "packs": m.packsView()}
}

func (h *Hub) filesRoutes(api func(string, func(http.ResponseWriter, *http.Request))) {
	m := h.files
	type req struct {
		ID   string   `json:"id"`
		Dir  string   `json:"dir"`
		Keep int      `json:"keep"`
		On   bool     `json:"on"`
		What string   `json:"what"`
		List []string `json:"list"`
	}
	read := func(r *http.Request) req {
		var q req
		json.NewDecoder(http.MaxBytesReader(nil, r.Body, 1<<20)).Decode(&q)
		return q
	}
	done := func(w http.ResponseWriter) { m.save(); hubJSON(w, m.view()) }

	api("/api/files", func(w http.ResponseWriter, r *http.Request) { hubJSON(w, m.view()) })
	m.extraRoutes(api)
	m.packRoutes(api)
	api("/api/files/add", func(w http.ResponseWriter, r *http.Request) {
		paths := openFiles("Какие файлы копировать")
		if len(paths) == 0 {
			hubJSON(w, m.view())
			return
		}
		added := m.addFiles(paths)
		v := m.view()
		v["added"] = added
		m.save()
		hubJSON(w, v)
	})
	api("/api/files/addtarget", func(w http.ResponseWriter, r *http.Request) {
		q := read(r)
		dir := browseFolder("Куда копировать файл (лучше другой диск, флешка или облако)")
		if dir == "" {
			hubJSON(w, m.view())
			return
		}
		if err := m.addTarget(q.ID, dir); err != nil {
			hubErr(w, err.Error())
			return
		}
		go m.pass()
		done(w)
	})
	api("/api/files/rmtarget", func(w http.ResponseWriter, r *http.Request) { q := read(r); m.removeTarget(q.ID, q.Dir); done(w) })
	api("/api/files/remove", func(w http.ResponseWriter, r *http.Request) { q := read(r); m.removeFile(q.ID); done(w) })
	api("/api/files/replace", func(w http.ResponseWriter, r *http.Request) { q := read(r); m.replaceCopy(q.ID, q.Dir); done(w) })
	api("/api/files/open", func(w http.ResponseWriter, r *http.Request) {
		q := read(r)
		m.mu.Lock()
		f := m.find(q.ID)
		m.mu.Unlock()
		if f == nil {
			hubErr(w, "файл не найден")
			return
		}
		p := f.Path
		if q.Dir != "" {
			p = filepath.Join(q.Dir, filepath.Base(f.Path))
		}
		switch q.What {
		case "folder":
			if _, err := os.Stat(p); err == nil {
				showInFolder(p)
			} else {
				openPath(filepath.Dir(p))
			}
		default:
			openPath(p)
		}
		hubJSON(w, "ok")
	})
	api("/api/files/order", func(w http.ResponseWriter, r *http.Request) {
		q := read(r)
		m.mu.Lock()
		pos := map[string]int{}
		for i, id := range q.List {
			pos[id] = i
		}
		sort.SliceStable(m.Files, func(i, j int) bool {
			pi, ok1 := pos[m.Files[i].ID]
			pj, ok2 := pos[m.Files[j].ID]
			if !ok1 || !ok2 {
				return ok1
			}
			return pi < pj
		})
		m.mu.Unlock()
		done(w)
	})
	api("/api/files/common", func(w http.ResponseWriter, r *http.Request) {
		q := read(r)
		dir := q.Dir
		if q.On {
			dir = browseFolder("Общая папка: сюда попадёт копия каждого файла")
			if dir == "" {
				hubJSON(w, m.view())
				return
			}
		}
		if err := m.setCommon(dir, q.On); err != nil {
			hubErr(w, err.Error())
			return
		}
		go m.pass()
		done(w)
	})
	api("/api/files/settings", func(w http.ResponseWriter, r *http.Request) {
		q := read(r)
		m.mu.Lock()
		var err error
		switch q.What {
		case "keep":
			if q.Keep >= 1 && q.Keep <= 50 {
				m.Keep = q.Keep
			}
		case "pause":
			m.Pause = q.On
			if q.On {
				m.logf(false, "Копирование на паузе")
			} else {
				m.logf(false, "Копирование снова включено")
			}
		case "bg":
			if err = setFilesTask(q.On); err == nil {
				m.Bg = q.On
			}
		}
		m.dirty = true
		m.mu.Unlock()
		if err != nil {
			hubErr(w, err.Error())
			return
		}
		done(w)
	})
}
