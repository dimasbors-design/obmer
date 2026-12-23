// «Мои файлы»: важные файлы автоматически копируются в выбранные места (другой диск, флешка, облако).
// Копии обновляются только в одну сторону — от оригинала к копиям. Если копию меняли отдельно,
// программа её не трогает, пока человек не решит.
package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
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

const myFilesVersion = "1.1"
const oldDirName = "_Старые версии"

type MFTarget struct {
	Dir      string    `json:"dir"`
	Sub      string    `json:"sub,omitempty"`    // подпапка внутри Dir: у другого файла там уже есть копия с таким же именем
	Vol      string    `json:"vol,omitempty"`    // номер диска или флешки: буква бывает у разных, номер — нет
	Other    bool      `json:"other,omitempty"`  // под этой буквой сейчас чужой диск, жду решения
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

// file — полный путь копии файла f в этом месте.
func (t *MFTarget) file(f *MFFile) string {
	return filepath.Join(t.Dir, t.Sub, filepath.Base(f.Path))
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
	m.splitSameNames()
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

// splitSameNames: два файла с одинаковым именем не должны писаться в одну копию.
// Первый остаётся как есть, следующему назначается подпапка с именем его папки. Под замком m.mu.
func (m *MyFiles) splitSameNames() {
	type owner struct {
		f *MFFile
		t *MFTarget
	}
	busy := map[string]owner{}
	orig := map[string]*MFFile{}
	done := map[*MFTarget]bool{}
	for _, f := range m.Files {
		orig[pathKey(f.Path)] = f
	}
	// сначала — уже сделанные копии, потом новые: готовую копию никуда не перекладываем
	for _, copied := range []bool{true, false} {
		for _, f := range m.Files {
			for _, t := range f.Targets {
				if (t.CopyMod != 0) != copied || done[t] {
					continue
				}
				done[t] = true
				key := pathKey(t.file(f))
				taken := func(k string) bool {
					_, a := busy[k]
					o := orig[k]
					return a || (o != nil && o != f)
				}
				if !taken(key) {
					busy[key] = owner{f, t}
					continue
				}
				if first, ok := busy[key]; ok && t.CopyMod != 0 && first.t.Status == "conflict" {
					// прежние версии программы затёрли копию первого файла этим: первому вернуть его копию
					if ds, err := os.Stat(first.t.file(first.f)); err == nil && ds.ModTime().UnixNano() == t.CopyMod && ds.Size() == t.CopySize {
						first.t.force = true
						first.t.Vol, _ = volumeInfo(volumeRoot(first.t.Dir)) // копия на месте — диск наш
					}
				}
				base := subName(filepath.Dir(f.Path))
				for n := 1; ; n++ {
					t.Sub = base
					if n > 1 {
						t.Sub = fmt.Sprintf("%s (%d)", base, n)
					}
					key = pathKey(t.file(f))
					if !taken(key) {
						break
					}
				}
				busy[key] = owner{f, t}
				t.SrcMod, t.SrcSize, t.CopyMod, t.CopySize = 0, 0, 0, 0
				t.CheckBad, t.Status, t.Msg = false, "wait", "Скоро скопирую"
				m.logf(false, "%s → %s: там уже есть копия другого файла с таким именем, эта пойдёт в подпапку «%s»", f.Path, t.Dir, t.Sub)
			}
		}
	}
}

// subName — имя подпапки по папке оригинала: «D:\Работа\2026» → «2026», «D:\» → «Диск D».
func subName(dir string) string {
	b := filepath.Base(dir)
	if b == "." || b == "" || strings.ContainsAny(b, `\/:`) {
		if v := strings.Trim(filepath.VolumeName(dir), `\/:`); v != "" && !strings.ContainsAny(v, `\/:`) {
			return "Диск " + v
		}
		return "Ещё один"
	}
	return b
}

// sameStamp: то же время изменения. На флешках FAT32 хранится местное время, поэтому после перевода часов
// все файлы «сдвигаются» ровно на час; сами файлы при этом не менялись.
func sameStamp(a, b int64) (same, shifted bool) {
	if a == b {
		return true, false
	}
	d := a - b
	if d < 0 {
		d = -d
	}
	return false, d > int64(time.Hour-3*time.Second) && d < int64(time.Hour+3*time.Second)
}

func driveOf(p string) string {
	v := filepath.VolumeName(p)
	if v == "" {
		return "/"
	}
	return v + string(filepath.Separator)
}

// oldDiskIsOurs: в списке из прежней версии номера диска нет. Копию этого файла могли изменить или удалить,
// но если в той же папке на месте копия другого файла, то диск прежний. Под замком m.mu.
func (m *MyFiles) oldDiskIsOurs(dir, vol string) bool {
	for _, f := range m.Files {
		for _, t := range f.Targets {
			if pathKey(t.Dir) != pathKey(dir) {
				continue
			}
			if t.Vol == vol {
				return true
			}
			if t.Vol != "" || t.CopyMod == 0 {
				continue
			}
			if ds, err := os.Stat(t.file(f)); err == nil && ds.Size() == t.CopySize {
				if same, shifted := sameStamp(ds.ModTime().UnixNano(), t.CopyMod); same || shifted {
					return true
				}
			}
		}
	}
	return false
}

func (m *MyFiles) syncOne(f *MFFile, t *MFTarget, st os.FileInfo) {
	name := filepath.Base(f.Path)
	dst := t.file(f)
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
	if vol, _ := volumeInfo(volumeRoot(t.Dir)); vol != "" && vol != t.Vol {
		// своя флешка — та, номер которой запомнили, или та, где лежит наша копия (номер меняется после форматирования)
		ours := t.CopyMod == 0 && t.Vol == ""
		if ds, err := os.Stat(dst); err == nil && !ours && ds.Size() == t.CopySize {
			a, b := sameStamp(ds.ModTime().UnixNano(), t.CopyMod)
			ours = a || b
		}
		if !ours && t.Vol == "" {
			ours = m.oldDiskIsOurs(t.Dir, vol)
		}
		if !ours {
			if !t.Other {
				m.logf(true, "%s → %s: под этой буквой сейчас другой диск или флешка, копию не делаю", name, t.Dir)
			}
			t.Status, t.Other = "offline", true
			t.Msg = "Под этой буквой сейчас другой диск или флешка. Копию не делаю, жду прежнюю"
			m.dirty = true
			return
		}
		t.Vol = vol
		m.dirty = true
	}
	if t.Other {
		t.Other = false
		m.dirty = true
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		m.setErr(f, t, "Не удалось создать папку: "+err.Error())
		return
	}
	srcMod, srcSize := st.ModTime().UnixNano(), st.Size()
	ds, derr := os.Stat(dst)
	force := t.force
	t.force = false

	if derr == nil && !force {
		dMod, dSize := ds.ModTime().UnixNano(), ds.Size()
		changedSeparately := false
		if t.CopyMod != 0 {
			same, shifted := sameStamp(dMod, t.CopyMod)
			if shifted && dSize == t.CopySize && (t.SrcMod != srcMod || t.SrcSize != srcSize || sameContent(f.Path, dst)) {
				same, t.CopyMod = true, dMod // перевели часы — запоминаем новое время копии
				m.dirty = true
			}
			changedSeparately = !same || dSize != t.CopySize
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
	return copyFileStop(src, dst, mod, nil)
}

var errStopped = errors.New("остановлено")

// stopReader прерывает чтение большого файла, когда человек нажал «Остановить».
type stopReader struct {
	r    io.Reader
	stop func() bool
}

func (s stopReader) Read(b []byte) (int, error) {
	if s.stop() {
		return 0, errStopped
	}
	return s.r.Read(b)
}

func copyFileStop(src, dst string, mod time.Time, stop func() bool) error {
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
	var from io.Reader = in
	if stop != nil {
		from = stopReader{in, stop}
	}
	if _, err := io.CopyBuffer(out, from, make([]byte, 1<<20)); err != nil {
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

// dailyDays и dailyMax: сколько дней держать по одной версии за день и до какого размера файла.
const (
	dailyDays = 30
	dailyMax  = 100 << 20
)

// backupOld откладывает прежнюю копию в «_Старые версии».
func (m *MyFiles) backupOld(dst string) error {
	dir := filepath.Join(filepath.Dir(dst), oldDirName)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	base := filepath.Base(dst)
	ext := filepath.Ext(base)
	stem := strings.TrimSuffix(base, ext)
	st, err := os.Stat(dst)
	if err != nil {
		return err
	}
	now := time.Now()
	at := now
	var to string
	for { // две версии в одну секунду не должны затереть друг друга
		to = filepath.Join(dir, fmt.Sprintf("%s (%s)%s", stem, at.Format(verStamp), ext))
		if _, err := os.Lstat(to); err != nil {
			break
		}
		at = at.Add(time.Second)
	}
	if err := os.Rename(dst, to); err != nil {
		return err
	}
	pruneVersions(dir, stem, ext, m.Keep, st.Size() <= dailyMax, now)
	return nil
}

const verStamp = "2006-01-02 15-04-05"

// versionTime: время из имени «Смета (2026-12-23 10-15-00).xlsx». Чужие имена, например «Смета (копия) (…).xlsx», не подходят.
func versionTime(name, stem, ext string) (time.Time, bool) {
	if len(name) != len(stem)+len(" (")+len(verStamp)+len(")")+len(ext) || !strings.EqualFold(name[:len(stem)], stem) {
		return time.Time{}, false
	}
	rest := name[len(stem):]
	if !strings.HasPrefix(rest, " (") || !strings.EqualFold(rest[2+len(verStamp):], ")"+ext) {
		return time.Time{}, false
	}
	t, err := time.ParseInLocation(verStamp, rest[2:2+len(verStamp)], time.Local)
	return t, err == nil
}

// pruneVersions оставляет последние keep версий и, если daily, ещё первую за каждый день последнего месяца:
// первая отложенная за день — это файл, каким он был к началу этого дня.
func pruneVersions(dir, stem, ext string, keep int, daily bool, now time.Time) {
	type ver struct {
		name string
		t    time.Time
	}
	ents, _ := os.ReadDir(dir)
	var mine []ver
	for _, e := range ents {
		if t, ok := versionTime(e.Name(), stem, ext); ok && !e.IsDir() {
			mine = append(mine, ver{e.Name(), t})
		}
	}
	sort.Slice(mine, func(i, j int) bool { return mine[i].t.Before(mine[j].t) })
	seen := map[string]bool{}
	for i, v := range mine {
		day := v.t.Format("2006-01-02")
		first := !seen[day]
		seen[day] = true
		if i >= len(mine)-keep || (daily && first && now.Sub(v.t) < dailyDays*24*time.Hour) {
			continue
		}
		os.Remove(filepath.Join(dir, v.name))
	}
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

// adoptDisk: человек сказал «это моя новая флешка» — дальше копируем на неё.
func (m *MyFiles) adoptDisk(id, dir string) {
	m.mu.Lock()
	drive := pathKey(driveOf(dir))
	vol, _ := volumeInfo(volumeRoot(dir))
	n := 0
	for _, f := range m.Files {
		for _, t := range f.Targets {
			// одна флешка — один ответ: сразу для всех файлов, которые копируются на неё
			if t.Other && pathKey(driveOf(t.Dir)) == drive {
				t.Other, t.Vol = false, vol
				t.SrcMod, t.SrcSize, t.CopyMod, t.CopySize = 0, 0, 0, 0
				t.Status, t.Msg = "wait", "Скоро скопирую"
				n++
			}
		}
	}
	if n > 0 {
		m.logf(false, "%s: новый диск или флешка приняты, копирую туда файлов: %d", dir, n)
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
	Sub    string `json:"sub,omitempty"`
	Other  bool   `json:"other,omitempty"`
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
		other := false
		for _, t := range f.Targets {
			other = other || t.Other
			tv := mfTargetView{Dir: t.Dir, Sub: t.Sub, Other: t.Other, Common: t.Common, Status: t.Status, Msg: t.Msg}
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
		if v.Worst == "conflict" || v.Worst == "err" || v.Worst == "none" || other {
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
	api("/api/files/adopt", func(w http.ResponseWriter, r *http.Request) { q := read(r); m.adoptDisk(q.ID, q.Dir); done(w) })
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
			m.mu.Lock()
			for _, t := range f.Targets {
				if sameDir(t.Dir, q.Dir) {
					p = t.file(f)
				}
			}
			m.mu.Unlock()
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
