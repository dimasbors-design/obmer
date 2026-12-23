package main

import (
	"encoding/gob"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// ---------- типы файлов ----------

type Kind uint8

const (
	KindOther Kind = iota
	KindPhoto
	KindVideo
)

var photoExt = map[string]bool{
	".jpg": true, ".jpeg": true, ".jpe": true, ".png": true, ".gif": true, ".bmp": true,
	".tif": true, ".tiff": true, ".heic": true, ".heif": true, ".webp": true,
}

var rawExt = map[string]bool{
	".cr2": true, ".cr3": true, ".crw": true, ".nef": true, ".nrw": true, ".arw": true, ".sr2": true,
	".srf": true, ".dng": true, ".orf": true, ".rw2": true, ".raf": true, ".pef": true, ".srw": true,
	".raw": true, ".3fr": true, ".erf": true, ".kdc": true, ".mrw": true, ".x3f": true,
}

var videoExt = map[string]bool{
	".mp4": true, ".mov": true, ".m4v": true, ".3gp": true, ".3g2": true, ".avi": true, ".mts": true,
	".m2ts": true, ".mpg": true, ".mpeg": true, ".wmv": true, ".mkv": true, ".webm": true, ".vob": true,
	".flv": true, ".mod": true, ".tod": true, ".asf": true,
}

// decodable — фото, которые программа умеет открыть сама (для «похожих», серий, плохих кадров, миниатюр).
var decodableExt = map[string]bool{".jpg": true, ".jpeg": true, ".jpe": true, ".png": true, ".gif": true}

func kindOf(ext string) Kind {
	switch {
	case photoExt[ext] || rawExt[ext]:
		return KindPhoto
	case videoExt[ext]:
		return KindVideo
	}
	return KindOther
}

func isHEIC(ext string) bool { return ext == ".heic" || ext == ".heif" }

// Папки, в которые программа никогда не заходит.
const quarantineName = "_Корзина ФОТО-укладчика"

func skipDir(name string) bool {
	if strings.HasPrefix(name, ".") || strings.HasPrefix(name, "@") || strings.HasPrefix(name, "$") {
		return true // .dtrash, .thumbnails, @eaDir, $RECYCLE.BIN
	}
	switch strings.ToLower(name) {
	case "system volume information", strings.ToLower(quarantineName):
		return true
	}
	return false
}

// ---------- запись о файле ----------

const (
	SrcNone uint8 = iota
	SrcExif
	SrcVideo
	SrcName
)

type Rec struct {
	Path  string
	Size  int64
	MTime int64 // unix nano
	Kind  Kind
	Ext   string

	MetaDone bool
	Date     int64 // «настенное» время съёмки, секунды (как UTC)
	DateSrc  uint8
	DateOK   bool // человек сказал: с датой всё в порядке, больше не спрашивать
	SubSec   string
	Make     string
	Model    string
	W, H     int
	Orient   uint8

	AnDone bool
	AnErr  string
	DH, DV uint64
	Sharp  float32
	Bright float32
	Clip   float32
	Thumb  bool

	QHash string
	FHash string
}

func (r *Rec) Pixels() int { return r.W * r.H }

func (r *Rec) DateTime() (time.Time, bool) {
	if r.DateSrc == SrcNone {
		return time.Time{}, false
	}
	return time.Unix(r.Date, 0).UTC(), true
}

// EffectiveDate — дата для раскладки; fileDate=true разрешает дату файла в крайнем случае.
func (r *Rec) EffectiveDate(fileDate bool) (time.Time, string) {
	if t, ok := r.DateTime(); ok {
		switch r.DateSrc {
		case SrcExif:
			return t, "снимок"
		case SrcVideo:
			return t, "видео"
		case SrcName:
			return t, "имя файла"
		}
	}
	if fileDate && r.MTime > 0 {
		t := time.Unix(0, r.MTime).In(time.Local)
		return time.Date(t.Year(), t.Month(), t.Day(), t.Hour(), t.Minute(), t.Second(), 0, time.UTC), "дата файла"
	}
	return time.Time{}, ""
}

// ---------- индекс (кэш) ----------

type Index struct {
	mu    sync.Mutex
	m     map[string]*Rec
	path  string
	dirty bool
}

func newIndex(dataDir string) *Index {
	ix := &Index{m: map[string]*Rec{}, path: filepath.Join(dataDir, "index.gob")}
	if f, err := os.Open(ix.path); err == nil {
		var m map[string]*Rec
		if gob.NewDecoder(f).Decode(&m) == nil && m != nil {
			ix.m = m
		}
		f.Close()
	}
	return ix
}

func (ix *Index) Save() error {
	ix.mu.Lock()
	defer ix.mu.Unlock()
	if !ix.dirty {
		return nil
	}
	tmp := ix.path + ".tmp"
	f, err := os.Create(tmp)
	if err != nil {
		return err
	}
	if err := gob.NewEncoder(f).Encode(ix.m); err != nil {
		f.Close()
		return err
	}
	f.Close()
	ix.dirty = false
	return os.Rename(tmp, ix.path)
}

func (ix *Index) Get(p string) *Rec {
	ix.mu.Lock()
	defer ix.mu.Unlock()
	return ix.m[pathKey(p)]
}

func (ix *Index) Put(r *Rec) {
	ix.mu.Lock()
	ix.m[pathKey(r.Path)] = r
	ix.dirty = true
	ix.mu.Unlock()
}

func (ix *Index) Remove(p string) {
	ix.mu.Lock()
	delete(ix.m, pathKey(p))
	ix.dirty = true
	ix.mu.Unlock()
}

func (ix *Index) Touch() { ix.mu.Lock(); ix.dirty = true; ix.mu.Unlock() }

// Refresh возвращает запись для файла, сбрасывая её, если файл изменился.
func (ix *Index) Refresh(p string, info fs.FileInfo) *Rec {
	ix.mu.Lock()
	defer ix.mu.Unlock()
	k := pathKey(p)
	r := ix.m[k]
	mt := info.ModTime().UnixNano()
	if r != nil && r.Size == info.Size() && r.MTime == mt {
		r.Path = p
		return r
	}
	ext := strings.ToLower(filepath.Ext(p))
	r = &Rec{Path: p, Size: info.Size(), MTime: mt, Ext: ext, Kind: kindOf(ext)}
	ix.m[k] = r
	ix.dirty = true
	return r
}

func pathKey(p string) string {
	p = filepath.Clean(p)
	if runtime.GOOS == "windows" {
		return strings.ToLower(p)
	}
	return p
}

// isUnder: лежит ли p внутри root (или равен ему).
func isUnder(p, root string) bool {
	if root == "" {
		return false
	}
	a, b := pathKey(p), pathKey(root)
	if a == b {
		return true
	}
	if !strings.HasSuffix(b, string(os.PathSeparator)) {
		b += string(os.PathSeparator)
	}
	return strings.HasPrefix(a, b)
}

// ---------- обход папок ----------

// walkMedia собирает медиафайлы под root. tops — какие папки первого уровня брать
// (nil — все); файлы прямо в корне берутся всегда.
func walkMedia(ix *Index, root string, tops map[string]bool, job *Job) ([]*Rec, error) {
	out, _, err := walkMediaUnread(ix, root, tops, job)
	return out, err
}

// walkMediaUnread — то же, что walkMedia, но дополнительно возвращает папки и файлы, которые
// не удалось прочитать (нет доступа, сбой диска, оборвалась сеть). Сверке архивов это важно:
// непрочитанное в главном архиве нельзя считать удалённым.
func walkMediaUnread(ix *Index, root string, tops map[string]bool, job *Job) ([]*Rec, []string, error) {
	var out []*Rec
	var unread []string
	root = filepath.Clean(root)
	st, err := os.Stat(root)
	if err != nil || !st.IsDir() {
		return nil, nil, fmt.Errorf("папка не найдена: %s", root)
	}
	err = filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if job != nil && job.Cancelled() {
			return errCancelled
		}
		if err != nil {
			unread = append(unread, p)
			if d != nil && d.IsDir() && p != root {
				return filepath.SkipDir
			}
			return nil
		}
		if d.IsDir() {
			if p == root {
				return nil
			}
			if skipDir(d.Name()) {
				return filepath.SkipDir
			}
			if tops != nil && filepath.Dir(p) == root && !tops[d.Name()] && !yearRe.MatchString(d.Name()) && !strings.EqualFold(d.Name(), noDateFolder) {
				return filepath.SkipDir
			}
			return nil
		}
		ext := strings.ToLower(filepath.Ext(p))
		if kindOf(ext) == KindOther {
			return nil
		}
		info, err := d.Info()
		if err != nil {
			unread = append(unread, p)
			return nil
		}
		if !info.Mode().IsRegular() {
			return nil
		}
		out = append(out, ix.Refresh(p, info))
		if job != nil && len(out)%200 == 0 {
			job.SetPhase(fmt.Sprintf("Ищу файлы: найдено %d", len(out)), 0, 0)
		}
		return nil
	})
	if errors.Is(err, errCancelled) {
		return nil, nil, err
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Path < out[j].Path })
	return out, unread, nil
}

// topFolder — имя папки первого уровня под root ("" если файл в корне).
func topFolder(root, p string) string {
	rel, err := filepath.Rel(root, p)
	if err != nil {
		return ""
	}
	parts := strings.Split(rel, string(os.PathSeparator))
	if len(parts) < 2 {
		return ""
	}
	return parts[0]
}

func relPath(root, p string) string {
	rel, err := filepath.Rel(root, p)
	if err != nil {
		return p
	}
	return rel
}

// ---------- параллельная обработка ----------

func parallel(items []*Rec, workers int, job *Job, fn func(*Rec)) {
	if workers < 1 {
		workers = 1
	}
	var next int64 = -1
	var done int64
	var wg sync.WaitGroup
	for w := 0; w < workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for {
				i := atomic.AddInt64(&next, 1)
				if int(i) >= len(items) || (job != nil && job.Cancelled()) {
					return
				}
				fn(items[i])
				d := atomic.AddInt64(&done, 1)
				if job != nil {
					job.SetProgress(int(d), len(items))
				}
			}
		}()
	}
	wg.Wait()
}

// ---------- задания (долгие операции) ----------

var errCancelled = errors.New("отменено")

type Job struct {
	mu       sync.Mutex
	Name     string
	Phase    string
	Done     int
	Total    int
	Running  bool
	Err      string
	Message  string
	cancel   atomic.Bool
	started  time.Time
	finished time.Time
	step     int // этап «N из M», если задание его ведёт
	steps    int
	stageAt  time.Time
}

type JobView struct {
	Name    string `json:"name"`
	Phase   string `json:"phase"`
	Done    int    `json:"done"`
	Total   int    `json:"total"`
	Running bool   `json:"running"`
	Err     string `json:"err"`
	Message string `json:"message"`
	Seconds int    `json:"seconds"`
	Step    int    `json:"step,omitempty"`
	Steps   int    `json:"steps,omitempty"`
	Left    int    `json:"left,omitempty"` // примерно секунд до конца этапа
}

// SetSteps — сколько этапов у задания; NextStage — начало следующего.
func (j *Job) SetSteps(n int) { j.mu.Lock(); j.steps, j.step = n, 0; j.mu.Unlock() }
func (j *Job) NextStage() {
	j.mu.Lock()
	if j.steps > 0 && j.step < j.steps {
		j.step++
	}
	j.stageAt = time.Now()
	j.mu.Unlock()
}

func (j *Job) Cancelled() bool { return j.cancel.Load() }

func (j *Job) SetPhase(phase string, done, total int) {
	j.mu.Lock()
	j.Phase, j.Done, j.Total = phase, done, total
	j.mu.Unlock()
}

func (j *Job) SetProgress(done, total int) {
	j.mu.Lock()
	j.Done, j.Total = done, total
	j.mu.Unlock()
}

func (j *Job) View() JobView {
	j.mu.Lock()
	defer j.mu.Unlock()
	end := time.Now()
	if !j.Running {
		end = j.finished
	}
	v := JobView{Name: j.Name, Phase: j.Phase, Done: j.Done, Total: j.Total, Running: j.Running, Err: j.Err, Message: j.Message, Seconds: int(end.Sub(j.started).Seconds())}
	if j.steps > 0 && j.step > 0 {
		v.Step, v.Steps = j.step, j.steps
	}
	if j.Running && !j.stageAt.IsZero() && j.Done > 0 && j.Total > j.Done {
		if el := time.Since(j.stageAt); el > 8*time.Second {
			v.Left = int(el.Seconds() * float64(j.Total-j.Done) / float64(j.Done))
		}
	}
	return v
}

type Jobs struct {
	mu  sync.Mutex
	cur *Job
}

func (js *Jobs) Current() *Job {
	js.mu.Lock()
	defer js.mu.Unlock()
	return js.cur
}

func (js *Jobs) Busy() bool {
	js.mu.Lock()
	defer js.mu.Unlock()
	return js.cur != nil && js.cur.Running
}

// Start запускает задание, если другое не идёт.
func (js *Jobs) Start(name string, fn func(j *Job) (string, error)) error {
	js.mu.Lock()
	if js.cur != nil && js.cur.Running {
		js.mu.Unlock()
		return fmt.Errorf("уже идёт: %s", js.cur.Name)
	}
	j := &Job{Name: name, Running: true, started: time.Now()}
	js.cur = j
	js.mu.Unlock()
	go func() {
		defer func() {
			if r := recover(); r != nil {
				j.mu.Lock()
				j.Err = fmt.Sprintf("внутренняя ошибка: %v", r)
				j.Running = false
				j.finished = time.Now()
				j.mu.Unlock()
				logLine("ОШИБКА", fmt.Sprintf("%s: %v", name, r))
			}
		}()
		msg, err := fn(j)
		j.mu.Lock()
		j.Running = false
		j.finished = time.Now()
		j.Message = msg
		if err != nil {
			j.Err = err.Error()
		}
		j.mu.Unlock()
	}()
	return nil
}

// ---------- настройки ----------

type Settings struct {
	Archive  string   `json:"archive"`
	Source   string   `json:"source"`
	Dest     string   `json:"dest"`
	Order    []string `json:"order"`    // приоритет папок первого уровня
	Excluded []string `json:"excluded"` // папки первого уровня, которые не обрабатывать
	Rule     string   `json:"rule"`     // quality | priority | older
	FileDate bool     `json:"fileDate"`
	Sens     string   `json:"sens"`
	NoBanner bool     `json:"noBanner"`
	Rename   string   `json:"rename"`
	RenAll   bool     `json:"renAll"`
	SyncA    string   `json:"syncA"`
	SyncB    string   `json:"syncB"`
	SyncDays int      `json:"syncDays"`
	SyncAt   string   `json:"syncAt"`
	BoxSets  []BoxSet `json:"boxSets"` // «ящики» 1–9 для раскладки по папкам
	BoxCur   int      `json:"boxCur"`
	Boxes    []string `json:"boxes"`    // порядок ящиков в «Разборе» (не зависит от order)
	NoBox    []string `json:"noBox"`    // папки архива, которые не показывать ящиками
	ViewAs   string   `json:"viewAs"`   // «Разбор»: one — по одному, grid — плитка
	MonthMin int      `json:"monthMin"` // папка месяца — от N фото (0 — всегда по месяцам)
}

type BoxSet struct {
	Name  string   `json:"name"`
	Boxes []BoxDef `json:"boxes"`
}

type BoxDef struct {
	Name string `json:"name"`
	Dir  string `json:"dir"`
}

func loadSettings(dataDir string) Settings {
	s := Settings{Rule: "quality", FileDate: true, Sens: "mid", Rename: "date", MonthMin: 10}
	if b, err := os.ReadFile(filepath.Join(dataDir, "settings.json")); err == nil {
		json.Unmarshal(b, &s)
	}
	return s
}

func saveSettings(dataDir string, s Settings) error {
	b, _ := json.MarshalIndent(s, "", "  ")
	return os.WriteFile(filepath.Join(dataDir, "settings.json"), b, 0o644)
}

// ---------- журнал ----------

var (
	logMu  sync.Mutex
	logDir string
)

func logLine(action, text string) {
	logMu.Lock()
	defer logMu.Unlock()
	if logDir == "" {
		return
	}
	os.MkdirAll(logDir, 0o755)
	now := time.Now()
	f, err := os.OpenFile(filepath.Join(logDir, "журнал "+now.Format("2006-01-02")+".txt"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return
	}
	defer f.Close()
	fmt.Fprintf(f, "%s  %-12s %s\r\n", now.Format("2006-01-02 15:04:05"), action, text)
}

func humanSize(n int64) string {
	switch {
	case n >= 1<<30:
		return fmt.Sprintf("%.1f ГБ", float64(n)/(1<<30))
	case n >= 1<<20:
		return fmt.Sprintf("%.1f МБ", float64(n)/(1<<20))
	case n >= 1<<10:
		return fmt.Sprintf("%.0f КБ", float64(n)/(1<<10))
	}
	return fmt.Sprintf("%d Б", n)
}
