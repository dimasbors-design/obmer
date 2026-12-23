// «История и отмена»: каждое действие с файлами записывается вместе со списком перемещений,
// поэтому отменить его можно и после перезапуска программы.
package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// виды действий
const (
	histBox   = "box"   // в ящик
	histTrash = "trash" // удалено в «Разборе»
	histDupes = "dupes" // удалены отмеченные дубликаты
	histSort  = "sort"  // раскладка по датам
	histAdd   = "add"   // добавлено новое
	histDates = "dates" // поставлена дата
	histSync  = "sync"  // сверка с копией
)

type HistItem struct {
	ID     string    `json:"id"`
	Kind   string    `json:"kind"`
	Title  string    `json:"title"`
	Time   time.Time `json:"time"`
	N      int       `json:"n"`
	Undone bool      `json:"undone,omitempty"`
	NoUndo string    `json:"noUndo,omitempty"` // почему отменить нельзя
	Open   bool      `json:"open,omitempty"`   // действие ещё идёт или оборвалось
}

// History: список действий лежит в «операции/история.jsonl» (строка на действие, повторная строка заменяет прежнюю),
// а перемещения каждого действия — в своём файле рядом.
type History struct {
	mu    sync.Mutex
	dir   string
	items []*HistItem
	byID  map[string]*HistItem
}

func openHistory(dataDir string) *History {
	h := &History{dir: filepath.Join(dataDir, "операции"), byID: map[string]*HistItem{}}
	f, err := os.Open(h.file())
	if err != nil {
		h.importOld()
		return h
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	sc.Buffer(nil, 1<<20)
	for sc.Scan() {
		var it HistItem
		if json.Unmarshal(sc.Bytes(), &it) == nil && it.ID != "" {
			h.put(&it)
		}
	}
	for _, it := range h.items {
		if it.Open { // в прошлый раз программу закрыли на середине
			ops, _ := readOps(h.opsFile(it.ID))
			it.N, it.Open = countMain(ops), false
		}
	}
	return h
}

func (h *History) file() string { return filepath.Join(h.dir, "история.jsonl") }

func (h *History) opsFile(id string) string { return filepath.Join(h.dir, id+".json") }

func (h *History) put(it *HistItem) {
	if old := h.byID[it.ID]; old != nil {
		*old = *it
		return
	}
	h.byID[it.ID] = it
	h.items = append(h.items, it)
}

func (h *History) write(items ...*HistItem) error {
	os.MkdirAll(h.dir, 0o755)
	f, err := os.OpenFile(h.file(), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()
	for _, it := range items {
		b, _ := json.Marshal(it)
		if _, err := f.Write(append(b, '\n')); err != nil {
			return err
		}
	}
	return nil
}

// importOld: действия, записанные прежними версиями программы («ящики_…json», «sort_…json», «add_…json»).
func (h *History) importOld() {
	kinds := map[string]string{"ящики": histBox, "удаление": histTrash, "sort": histSort, "add": histAdd}
	files, _ := filepath.Glob(filepath.Join(h.dir, "*_*.json"))
	for _, f := range files {
		id := strings.TrimSuffix(filepath.Base(f), ".json")
		name, at, _ := strings.Cut(id, "_")
		t, err := time.ParseInLocation("2006-01-02_15-04-05", at, time.Local)
		ops, err2 := readOps(f)
		if kinds[name] == "" || err != nil || err2 != nil || len(ops) == 0 {
			continue
		}
		k := kinds[name]
		h.put(&HistItem{ID: id, Kind: k, Title: oldTitle(k, ops), Time: t, N: countMain(ops)})
	}
	sort.SliceStable(h.items, func(i, j int) bool { return h.items[i].Time.Before(h.items[j].Time) })
	if len(h.items) > 0 {
		h.write(h.items...)
	}
}

func oldTitle(kind string, ops []Op) string {
	switch kind {
	case histBox:
		ev, _, _, _, _ := folderDate(filepath.Dir(ops[0].To))
		return "В «" + filepath.Base(ev) + "»"
	case histTrash:
		return "В Корзину"
	case histSort:
		return "Раскладка по датам"
	}
	return "Добавлено в архив"
}

func countMain(ops []Op) int {
	n := 0
	for _, o := range ops {
		if o.Main {
			n++
		}
	}
	return n
}

func readOps(file string) ([]Op, error) {
	b, err := os.ReadFile(file)
	if err != nil {
		return nil, err
	}
	var ops []Op
	if bytes.HasPrefix(b, []byte("[")) { // файл прежней версии: снимки в нём отдельно не помечены
		err := json.Unmarshal(b, &ops)
		for i := range ops {
			ops[i].Main = ops[i].Main || kindOf(filepathExtLower(ops[i].From)) != KindOther
		}
		return ops, err
	}
	for _, line := range bytes.Split(b, []byte("\n")) {
		var o Op
		if json.Unmarshal(line, &o) == nil && o.Action != "" { // последняя строка могла не дописаться
			ops = append(ops, o)
		}
	}
	return ops, nil
}

// histRec пишет действие по ходу дела: если программу закроют на середине, уже перенесённое всё равно можно вернуть.
type histRec struct {
	h  *History
	it *HistItem
	f  *os.File
}

func (h *History) Begin(kind, title string) *histRec {
	return &histRec{h: h, it: &HistItem{Kind: kind, Title: title}}
}

func (r *histRec) Add(ops ...Op) {
	if len(ops) == 0 {
		return
	}
	if r.f == nil {
		r.h.mu.Lock()
		now := time.Now()
		r.it.Time, r.it.Open = now, true
		r.it.ID = now.Format("2006-01-02_15-04-05.000")
		for i := 2; r.h.byID[r.it.ID] != nil; i++ {
			r.it.ID = fmt.Sprintf("%s-%d", now.Format("2006-01-02_15-04-05.000"), i)
		}
		os.MkdirAll(r.h.dir, 0o755)
		f, err := os.Create(r.h.opsFile(r.it.ID))
		if err != nil {
			r.h.mu.Unlock()
			logLine("ОШИБКА", "не записано в историю: "+err.Error())
			return
		}
		r.f = f
		r.h.put(r.it)
		r.h.write(r.it)
		r.h.mu.Unlock()
	}
	var buf []byte
	for _, o := range ops {
		b, _ := json.Marshal(o)
		buf = append(append(buf, b...), '\n')
	}
	r.f.Write(buf)
	r.h.mu.Lock()
	r.it.N += countMain(ops)
	r.h.mu.Unlock()
}

// Done закрывает запись. Если ничего не сделано, в истории ничего не появится (nil).
func (r *histRec) Done() *HistItem {
	if r.f == nil {
		return nil
	}
	r.f.Close()
	r.h.mu.Lock()
	defer r.h.mu.Unlock()
	r.it.Open = false
	r.h.write(r.it)
	return r.it
}

// Add записывает готовое действие целиком.
func (h *History) Add(kind, title string, ops []Op) *HistItem {
	r := h.Begin(kind, title)
	r.Add(ops...)
	return r.Done()
}

// Note — запись о действии, которое программа отменить не может.
func (h *History) Note(kind, title string, n int, why string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	now := time.Now()
	it := &HistItem{ID: now.Format("2006-01-02_15-04-05.000") + "-" + kind, Kind: kind, Title: title, Time: now, N: n, NoUndo: why}
	h.put(it)
	h.write(it)
}

func (h *History) Get(id string) *HistItem {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.byID[id]
}

// Last — последнее неотменённое действие одного из видов.
func (h *History) Last(kinds ...string) *HistItem {
	h.mu.Lock()
	defer h.mu.Unlock()
	for i := len(h.items) - 1; i >= 0; i-- {
		it := h.items[i]
		if it.Undone || it.Open || it.NoUndo != "" {
			continue
		}
		for _, k := range kinds {
			if it.Kind == k {
				return it
			}
		}
	}
	return nil
}

func (h *History) setUndone(it *HistItem) {
	h.mu.Lock()
	defer h.mu.Unlock()
	it.Undone = true
	h.write(it)
}

// Page: действия от новых к старым.
func (h *History) Page(offset, limit int) ([]HistItem, int) {
	h.mu.Lock()
	defer h.mu.Unlock()
	out := []HistItem{}
	n := len(h.items)
	for i := n - 1 - offset; i >= 0 && len(out) < limit; i-- {
		out = append(out, *h.items[i])
	}
	return out, n
}

// ---------- отмена ----------

type undoResult struct {
	ID     string   `json:"id"`
	Kind   string   `json:"kind"`
	Title  string   `json:"title"`
	Back   int      `json:"back"`
	Failed int      `json:"failed"`
	Paths  []string `json:"paths"`
}

const undoAtOnce = 300 // больше — отмена идёт с полосой прогресса

// undoItem возвращает файлы действия на прежние места.
func (a *App) undoItem(j *Job, it *HistItem) (undoResult, error) {
	res := undoResult{ID: it.ID, Kind: it.Kind, Title: it.Title, Paths: []string{}}
	if it.Undone {
		return res, errors.New("это действие уже отменено")
	}
	if it.NoUndo != "" {
		return res, errors.New(it.NoUndo)
	}
	if it.Open {
		return res, errors.New("это действие ещё выполняется")
	}
	ops, err := readOps(a.hist.opsFile(it.ID))
	if err != nil || len(ops) == 0 {
		return res, errors.New("запись об этом действии не найдена")
	}
	bulk := len(ops) > undoAtOnce || it.Kind == histSort || it.Kind == histAdd || it.Kind == histDupes
	done := func(o Op) {
		if o.Main {
			res.Back++
			if len(res.Paths) < 500 {
				res.Paths = append(res.Paths, o.From)
			}
		}
	}
	fail := func(o Op, why string) {
		if o.Main {
			res.Failed++
		}
		logLine("ПРОПУЩЕНО", "отмена: "+o.From+": "+why)
	}
	var trash, copies []Op
	emptied := map[string]bool{}
	for i := len(ops) - 1; i >= 0; i-- {
		o := ops[i]
		if j != nil && (len(ops)-i)%20 == 0 {
			j.SetPhase("Возвращаю файлы", len(ops)-1-i, len(ops))
		}
		switch o.Action {
		case "move":
			if _, err := os.Lstat(o.To); err != nil {
				fail(o, "файла уже нет на том месте, куда он переехал")
				continue
			}
			if _, err := os.Lstat(o.From); err == nil {
				fail(o, "на старом месте уже лежит другой файл")
				continue
			}
			if err := a.moveBack(o.To, o.From, bulk, it.Kind == histDates); err != nil {
				fail(o, err.Error())
				continue
			}
			logLine("ВОЗВРАЩЕНО", o.To+"  →  "+o.From)
			emptied[filepath.Dir(o.To)] = true
			done(o)
		case "dateok":
			if r := a.ix.Get(o.From); r != nil {
				r.DateOK = false
				a.ix.Touch()
			}
			done(o)
		case "trash":
			trash = append(trash, o)
		case "copy":
			copies = append(copies, o)
		}
	}
	if len(trash) > 0 {
		if j != nil {
			j.SetPhase("Возвращаю из Корзины", 0, 0)
		}
		errs := restoreTrash(trash)
		for i := len(trash) - 1; i >= 0; i-- {
			o := trash[i]
			if e := errs[o.From]; e != nil {
				fail(o, e.Error())
				continue
			}
			if !bulk {
				a.backToView(o.From)
			}
			done(o)
		}
	}
	root := a.getSettings().Archive
	if len(copies) > 0 {
		var ps []string
		main := map[string]Op{}
		for _, o := range copies {
			if _, err := os.Stat(o.To); err == nil {
				ps = append(ps, o.To)
				main[o.To] = o
			}
		}
		for i := 0; i < len(ps); i += 20 {
			if j != nil {
				j.SetPhase("Убираю добавленное в Корзину", i, len(ps))
			}
			part := ps[i:min(len(ps), i+20)]
			_, errs := recycleRaw(part, root)
			for _, p := range part {
				if errs[p] != "" {
					fail(main[p], errs[p])
					continue
				}
				a.ix.Remove(p)
				emptied[filepath.Dir(p)] = true
				done(main[p])
			}
		}
	}
	if root != "" && (it.Kind == histSort || it.Kind == histAdd) { // папки ящиков не убираем, даже пустые
		removeEmptyDirs(emptied, root)
	}
	if bulk {
		a.filesChanged()
		a.forgetDupes()
	}
	if it.Kind == histDupes {
		os.Remove(filepath.Join(a.dataDir, dupesNoteFile)) // итог прошлого поиска больше не верен
	}
	a.ix.Save()
	if res.Back == 0 {
		return res, fmt.Errorf("вернуть не удалось: файлов уже нет там, куда они переехали. Сначала отмените более поздние действия")
	}
	a.hist.setUndone(it)
	logLine("ОТМЕНА", fmt.Sprintf("%s: возвращено %d, не удалось %d", it.Title, res.Back, res.Failed))
	return res, nil
}

// moveBack: обратный переезд одного файла. bulk — без обновления списка просмотра (потом он прочитается заново).
func (a *App) moveBack(src, dst string, bulk, reread bool) error {
	if bulk {
		if err := moveFile(src, dst); err != nil {
			return err
		}
		if r := a.ix.Get(src); r != nil {
			a.ix.Remove(src)
			nr := *r
			nr.Path, nr.Thumb = dst, false
			a.ix.Put(&nr)
		}
	} else if err := a.moveOne(src, dst); err != nil {
		return err
	}
	if r := a.ix.Get(dst); r != nil && reread {
		rereadMeta(r)
	}
	return nil
}

// filesChanged: файлов переехало много — список архива нужно прочитать заново.
func (a *App) filesChanged() {
	viewMu.Lock()
	viewRecs = nil
	viewMu.Unlock()
}

func (a *App) forgetDupes() {
	a.mu.Lock()
	a.dupes, a.plan = nil, nil
	a.marks = map[string]bool{}
	a.mu.Unlock()
}

func (a *App) histRoutes(api func(string, http.HandlerFunc)) {
	api("/api/history", func(w http.ResponseWriter, r *http.Request) {
		var off, lim int
		fmt.Sscan(r.URL.Query().Get("offset"), &off)
		fmt.Sscan(r.URL.Query().Get("limit"), &lim)
		if lim <= 0 || lim > 500 {
			lim = 100
		}
		items, total := a.hist.Page(max(off, 0), lim)
		writeJSON(w, map[string]any{"items": items, "total": total})
	})
	// что именно переехало: старое и новое место каждого файла
	api("/api/history/files", func(w http.ResponseWriter, r *http.Request) {
		it := a.hist.Get(r.URL.Query().Get("id"))
		if it == nil {
			writeErr(w, "действие не найдено")
			return
		}
		ops, _ := readOps(a.hist.opsFile(it.ID))
		root := a.getSettings().Archive
		short := func(p string) string {
			if p == "" {
				return ""
			}
			if root != "" && isUnder(p, root) {
				return relPath(root, p)
			}
			return p
		}
		type row struct {
			From string `json:"from"`
			To   string `json:"to"`
		}
		rows, n := []row{}, 0
		for _, o := range ops {
			if !o.Main {
				continue
			}
			if n++; n > 200 {
				continue
			}
			to := short(o.To)
			if o.Action == "trash" {
				to = "Корзина"
			}
			rows = append(rows, row{short(o.From), to})
		}
		writeJSON(w, map[string]any{"rows": rows, "total": n})
	})
	// отменить: конкретное действие (id), последнее этого вида (kind) или последнее из «Разбора» (Ctrl+Z)
	api("/api/history/undo", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ID   string `json:"id"`
			Kind string `json:"kind"` // последнее действие этого вида
		}
		readBody(r, &req)
		it := a.hist.Last(histBox, histTrash, histDates)
		if req.Kind != "" {
			it = a.hist.Last(req.Kind)
		}
		if req.ID != "" {
			it = a.hist.Get(req.ID)
		}
		if it == nil {
			writeErr(w, "Отменять нечего")
			return
		}
		if a.jobs.Busy() {
			writeErr(w, "Подождите: программа ещё занята другим делом")
			return
		}
		if it.N > undoAtOnce {
			err := a.jobs.Start("Отмена", func(j *Job) (string, error) {
				boxMu.Lock()
				defer boxMu.Unlock()
				res, err := a.undoItem(j, it)
				return undoText(res), err
			})
			if err != nil {
				writeErr(w, err.Error())
				return
			}
			writeJSON(w, map[string]any{"job": true})
			return
		}
		boxMu.Lock()
		defer boxMu.Unlock()
		res, err := a.undoItem(nil, it)
		if err != nil {
			writeErr(w, err.Error())
			return
		}
		writeJSON(w, map[string]any{"job": false, "result": res, "text": undoText(res)})
	})
}

func undoText(r undoResult) string {
	s := fmt.Sprintf("Возвращено на место: %d", r.Back)
	switch {
	case r.Kind == histAdd:
		s = fmt.Sprintf("Добавленное убрано в Корзину: %d", r.Back)
	case (r.Kind == histTrash || r.Kind == histDupes) && r.Back == 1:
		s = "Возвращено из Корзины: " + filepath.Base(r.Paths[0])
	case r.Kind == histTrash || r.Kind == histDupes:
		s = fmt.Sprintf("Возвращено из Корзины: %d", r.Back)
	case r.Back == 1 && len(r.Paths) == 1:
		s = "Возвращено на место: " + filepath.Base(r.Paths[0])
	}
	if r.Failed > 0 {
		s += fmt.Sprintf(". Не удалось: %d (подробности в журнале)", r.Failed)
	}
	return s + "."
}
