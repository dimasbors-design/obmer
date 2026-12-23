package main

import (
	"encoding/json"
	"fmt"
	"hash/fnv"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

var recLocks [64]sync.Mutex

func lockRec(p string) func() {
	h := fnv.New32a()
	h.Write([]byte(pathKey(p)))
	m := &recLocks[h.Sum32()%64]
	m.Lock()
	return m.Unlock
}

func analyzeLocked(r *Rec, dataDir string) {
	un := lockRec(r.Path)
	defer un()
	if !r.AnDone {
		analyze(r, dataDir)
	}
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(400)
	json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

func readBody(r *http.Request, v any) error {
	defer r.Body.Close()
	return json.NewDecoder(http.MaxBytesReader(nil, r.Body, 16<<20)).Decode(v)
}

func (a *App) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		if p == "/" {
			p = "/index.html"
		}
		b, err := webFS.ReadFile("web" + p)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		switch filepath.Ext(p) {
		case ".html":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
		case ".js":
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		case ".css":
			w.Header().Set("Content-Type", "text/css; charset=utf-8")
		case ".svg":
			w.Header().Set("Content-Type", "image/svg+xml")
		case ".png":
			w.Header().Set("Content-Type", "image/png")
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Write(b)
	})
	api := func(path string, h http.HandlerFunc) {
		mux.HandleFunc(path, func(w http.ResponseWriter, r *http.Request) {
			t := r.Header.Get("X-Token")
			if t == "" {
				t = r.URL.Query().Get("t")
			}
			if t != a.token {
				http.Error(w, "нет доступа", 403)
				return
			}
			if r.Method == http.MethodPost && r.Header.Get("X-Token") == "" {
				http.Error(w, "нет доступа", 403)
				return
			}
			h(w, r)
		})
	}
	api("/api/state", a.hState)
	api("/api/settings", a.hSettings)
	api("/api/browse", a.hBrowse)
	api("/api/ping", func(w http.ResponseWriter, r *http.Request) { a.lastPing.Store(time.Now().Unix()); writeJSON(w, "ok") })
	api("/api/job", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, a.jobView()) })
	api("/api/cancel", func(w http.ResponseWriter, r *http.Request) {
		if j := a.jobs.Current(); j != nil {
			j.cancel.Store(true)
		}
		writeJSON(w, "ok")
	})
	api("/api/dupes/scan", a.hDupesScan)
	api("/api/dupes/groups", a.hDupesGroups)
	api("/api/dupes/mark", a.hDupesMark)
	api("/api/dupes/small", a.hDupesSmall)
	api("/api/dupes/rule", a.hDupesRule)
	api("/api/dupes/marked", a.hDupesMarked)
	api("/api/dupes/delete", a.hDupesDelete)
	api("/api/sort/plan", a.hSortPlan)
	api("/api/add/plan", a.hAddPlan)
	api("/api/plan/folders", a.hPlanFolders)
	api("/api/plan/rows", a.hPlanRows)
	api("/api/plan/apply", a.hPlanApply)
	api("/api/overview", a.hOverview)
	api("/api/sync/plan", a.hSyncPlan)
	api("/api/sync/schedule", a.hSyncSchedule)
	api("/api/view/scan", a.hViewScan)
	api("/api/view/list", a.hViewList)
	api("/api/thumb", a.hThumb)
	api("/api/file", a.hFile)
	api("/api/open", a.hOpen)
	a.boxRoutes(api)
	a.dateRoutes(api)
	a.dupeRoutes(api)
	a.histRoutes(api)
	a.linkRoutes(api)
	api("/api/openlogs", func(w http.ResponseWriter, r *http.Request) {
		os.MkdirAll(logDir, 0o755)
		openPath(logDir)
		writeJSON(w, "ok")
	})
	return mux
}

func (a *App) jobView() any {
	j := a.jobs.Current()
	if j == nil {
		return nil
	}
	return j.View()
}

func (a *App) getSettings() Settings {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.settings
}

// topFolders: папки первого уровня архива в порядке приоритета.
func (a *App) topFolders() []map[string]any {
	s := a.getSettings()
	var names []string
	if s.Archive != "" {
		ents, _ := os.ReadDir(s.Archive)
		for _, e := range ents {
			if e.IsDir() && !skipDir(e.Name()) && !yearRe.MatchString(e.Name()) && !strings.EqualFold(e.Name(), noDateFolder) {
				names = append(names, e.Name())
			}
		}
	}
	pos := map[string]int{}
	for i, n := range s.Order {
		pos[strings.ToLower(n)] = i + 1
	}
	sort.SliceStable(names, func(i, j int) bool {
		pi, pj := pos[strings.ToLower(names[i])], pos[strings.ToLower(names[j])]
		if pi == 0 {
			pi = 1 << 20
		}
		if pj == 0 {
			pj = 1 << 20
		}
		if pi != pj {
			return pi < pj
		}
		return strings.ToLower(names[i]) < strings.ToLower(names[j])
	})
	ex := map[string]bool{}
	for _, n := range s.Excluded {
		ex[strings.ToLower(n)] = true
	}
	var out []map[string]any
	for _, n := range names {
		out = append(out, map[string]any{"name": n, "on": !ex[strings.ToLower(n)]})
	}
	return out
}

func (a *App) scope() (map[string]bool, map[string]int) {
	tops := map[string]bool{}
	prio := map[string]int{}
	for i, f := range a.topFolders() {
		n := f["name"].(string)
		if f["on"].(bool) {
			tops[n] = true
		}
		prio[strings.ToLower(n)] = i
	}
	return tops, prio
}

func (a *App) hState(w http.ResponseWriter, r *http.Request) {
	s := a.getSettings()
	out := map[string]any{
		"version":  appVersion,
		"settings": s,
		"folders":  a.topFolders(),
		"boxes":    a.boxList(),
		"job":      a.jobView(),
		"dataDir":  a.dataDir,
		"sync":     loadSyncStatus(a.dataDir),
	}
	a.mu.Lock()
	if a.dupes != nil {
		out["dupes"] = a.dupesSummary()
	}
	if a.plan != nil {
		need, free, known := planSpace(a.plan)
		lack := ""
		if err := spaceError(a.plan); err != nil {
			lack = err.Error()
		}
		out["plan"] = map[string]any{"need": need, "free": free, "space": known, "lack": lack, "kind": a.plan.Kind, "counts": a.plan.Counts, "bytes": a.plan.Bytes, "move": a.plan.Move, "dest": a.plan.Dest, "root": a.plan.Root, "danger": a.plan.Kind == "sync" && tooManyDeletes(a.plan)}
	}
	a.mu.Unlock()
	writeJSON(w, out)
}

func (a *App) hSettings(w http.ResponseWriter, r *http.Request) {
	var s Settings
	if err := readBody(r, &s); err != nil {
		writeErr(w, "неверные данные")
		return
	}
	s.Archive = strings.TrimSpace(s.Archive)
	s.Source = strings.TrimSpace(s.Source)
	s.Dest = strings.TrimSpace(s.Dest)
	a.mu.Lock()
	if pathKey(s.Archive) != pathKey(a.settings.Archive) {
		a.dupes = nil
		a.marks = map[string]bool{}
		a.plan = nil
		os.Remove(filepath.Join(a.dataDir, dupesNoteFile))
		a.filesChanged()
	}
	a.settings = s
	a.mu.Unlock()
	saveSettings(a.dataDir, s)
	a.writeLink()
	writeJSON(w, map[string]any{"folders": a.topFolders(), "boxes": a.boxList()})
}

func (a *App) hBrowse(w http.ResponseWriter, r *http.Request) {
	var req struct{ Title string }
	readBody(r, &req)
	writeJSON(w, map[string]string{"path": browseFolder(req.Title)})
}

// ---------- проверки путей ----------

func (a *App) allowed(p string) bool {
	s := a.getSettings()
	for _, root := range []string{s.Archive, s.Source, s.Dest, s.SyncA, s.SyncB} {
		if root != "" && isUnder(p, root) {
			return true
		}
	}
	return false
}

func checkArchive(s Settings) error {
	if s.Archive == "" {
		return fmt.Errorf("сначала выберите папку архива")
	}
	st, err := os.Stat(s.Archive)
	if err != nil || !st.IsDir() {
		return fmt.Errorf("папка архива не найдена: %s", s.Archive)
	}
	return nil
}

// ---------- дубликаты ----------

func (a *App) dupesSummary() map[string]any {
	d := a.dupes
	return map[string]any{
		"exact": len(d.Exact), "similar": len(d.Similar), "series": len(d.Series),
		"bad": len(badShots(d, a.settings.Sens)), "stats": d.Stats,
	}
}

func (a *App) ruleCtx() ruleCtx {
	s := a.getSettings()
	_, prio := a.scope()
	return ruleCtx{root: s.Archive, prio: prio, rule: s.Rule}
}

func (a *App) hDupesScan(w http.ResponseWriter, r *http.Request) {
	s := a.getSettings()
	if err := checkArchive(s); err != nil {
		writeErr(w, err.Error())
		return
	}
	tops, _ := a.scope()
	err := a.jobs.Start("Поиск дубликатов", func(j *Job) (string, error) {
		j.SetSteps(6) // поиск файлов, даты, фото, быстрое сравнение, полное, группы
		j.NextStage()
		recs, err := walkMedia(a.ix, s.Archive, tops, j)
		if err != nil {
			return "", err
		}
		if err := prepare(a, j, recs, prepOpts{meta: true, analyze: true, hashes: true}); err != nil {
			return "", err
		}
		j.NextStage()
		j.SetPhase("Собираю группы", 0, 0)
		c := a.ruleCtx()
		res := findDupes(s.Archive, recs, c)
		a.mu.Lock()
		a.dupes = res
		a.marks = autoMarks(res, c)
		a.saveDupesNote(res)
		a.mu.Unlock()
		a.ix.Save()
		return fmt.Sprintf("Проверено файлов: %d. Точных копий: %d групп, похожих: %d, серий: %d.", len(recs), len(res.Exact), len(res.Similar), len(res.Series)), nil
	})
	if err != nil {
		writeErr(w, err.Error())
		return
	}
	writeJSON(w, "ok")
}

type itemView struct {
	Path   string   `json:"path"`
	Rel    string   `json:"rel"`
	Folder string   `json:"folder"`
	Name   string   `json:"name"`
	Size   string   `json:"size"`
	Bytes  int64    `json:"bytes"`
	W      int      `json:"w"`
	H      int      `json:"h"`
	Date   string   `json:"date"`
	Sharp  float32  `json:"sharp"`
	Del    bool     `json:"del"`
	Hint   bool     `json:"hint"`
	Best   bool     `json:"best"`
	Video  bool     `json:"video"`
	Ext    string   `json:"ext"`
	Why    []string `json:"why,omitempty"`
}

func (a *App) item(root string, r *Rec) itemView {
	rel := relPath(root, r.Path)
	return itemView{
		Path: r.Path, Rel: rel, Folder: filepath.Dir(rel), Name: filepath.Base(r.Path),
		Size: humanSize(r.Size), Bytes: r.Size, W: r.W, H: r.H, Date: fmtDate(r), Sharp: r.Sharp,
		Del: a.marks[r.Path], Video: r.Kind == KindVideo, Ext: strings.TrimPrefix(r.Ext, "."),
	}
}

func (a *App) hDupesGroups(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	kind, pair := q.Get("kind"), q.Get("pair") // pair — только группы этой пары папок
	off, _ := strconv.Atoi(q.Get("offset"))
	lim, _ := strconv.Atoi(q.Get("limit"))
	if lim <= 0 {
		lim = 30
	}
	c := a.ruleCtx()
	a.mu.Lock()
	defer a.mu.Unlock()
	d := a.dupes
	if d == nil {
		writeJSON(w, map[string]any{"total": 0, "groups": []any{}})
		return
	}
	type gview struct {
		ID    int        `json:"id"`
		Kind  string     `json:"kind"`
		Items []itemView `json:"items"`
	}
	groups := []gview{}
	if kind == "bad" {
		for i, b := range badShots(d, a.settings.Sens) {
			rec := d.Recs[b.Path]
			if rec == nil {
				continue
			}
			it := a.item(d.Root, rec)
			it.Why = b.Reasons
			groups = append(groups, gview{ID: 100000 + i, Kind: "bad", Items: []itemView{it}})
		}
	} else {
		var gs []*Group
		switch kind {
		case "exact":
			gs = d.Exact
		case "similar":
			gs = d.Similar
		case "series":
			gs = d.Series
		}
		for _, g := range gs {
			if pair != "" && dupKey(d.Root, g.Paths) != pair {
				continue
			}
			var rs []*Rec
			for _, p := range g.Paths {
				if rec := d.Recs[p]; rec != nil {
					rs = append(rs, rec)
				}
			}
			if len(rs) < 2 {
				continue
			}
			best := c.best(rs)
			gv := gview{ID: g.ID, Kind: g.Kind}
			for _, rec := range rs {
				it := a.item(d.Root, rec)
				it.Hint = rec.Path == g.Hint
				it.Best = rec == best && g.Kind != "series"
				gv.Items = append(gv.Items, it)
			}
			groups = append(groups, gv)
		}
	}
	total := len(groups)
	if off > total {
		off = total
	}
	end := min(total, off+lim)
	writeJSON(w, map[string]any{"total": total, "groups": groups[off:end]})
}

func (a *App) hDupesMark(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Paths []string `json:"paths"`
		Del   bool     `json:"del"`
	}
	if err := readBody(r, &req); err != nil {
		writeErr(w, "неверные данные")
		return
	}
	a.mu.Lock()
	for _, p := range req.Paths {
		if req.Del {
			a.marks[p] = true
		} else {
			delete(a.marks, p)
		}
	}
	a.mu.Unlock()
	a.hDupesMarked(w, r)
}

// hDupesSmall: одной кнопкой отметить (или снова оставить) уменьшенные копии во всех группах «Похожих».
func (a *App) hDupesSmall(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Set bool `json:"set"`
		Del bool `json:"del"`
	}
	readBody(r, &req)
	a.mu.Lock()
	n, marked := 0, 0
	if a.dupes != nil {
		for _, p := range smallCopies(a.dupes) {
			if req.Set && req.Del {
				a.marks[p] = true
			} else if req.Set {
				delete(a.marks, p)
			}
			n++
			if a.marks[p] {
				marked++
			}
		}
	}
	a.mu.Unlock()
	writeJSON(w, map[string]int{"n": n, "marked": marked})
}

func (a *App) hDupesRule(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Rule string `json:"rule"`
		Sens string `json:"sens"`
	}
	readBody(r, &req)
	a.mu.Lock()
	if req.Rule != "" {
		a.settings.Rule = req.Rule
	}
	if req.Sens != "" {
		a.settings.Sens = req.Sens
	}
	s := a.settings
	a.mu.Unlock()
	saveSettings(a.dataDir, s)
	if req.Rule != "" {
		c := a.ruleCtx()
		a.mu.Lock()
		if a.dupes != nil {
			// пересчитываем отметки в точных; ручные отметки похожих, серий и плохих кадров сохраняются
			auto := autoMarks(a.dupes, c)
			for _, g := range a.dupes.Exact {
				for _, p := range g.Paths {
					delete(a.marks, p)
				}
			}
			for p := range auto {
				a.marks[p] = true
			}
		}
		a.mu.Unlock()
	}
	a.hDupesMarked(w, r)
}

func (a *App) hDupesMarked(w http.ResponseWriter, r *http.Request) {
	a.mu.Lock()
	defer a.mu.Unlock()
	var n int
	var bytes int64
	allGone := 0
	if a.dupes != nil {
		for p := range a.marks {
			if rec := a.dupes.Recs[p]; rec != nil {
				n++
				bytes += rec.Size
			}
		}
		for _, gs := range [][]*Group{a.dupes.Exact, a.dupes.Similar, a.dupes.Series} {
			for _, g := range gs {
				all := len(g.Paths) > 0
				for _, p := range g.Paths {
					if !a.marks[p] {
						all = false
						break
					}
				}
				if all {
					allGone++
				}
			}
		}
	}
	writeJSON(w, map[string]any{"count": n, "bytes": bytes, "size": humanSize(bytes), "allGone": allGone})
}

func (a *App) hDupesDelete(w http.ResponseWriter, r *http.Request) {
	a.mu.Lock()
	d := a.dupes
	var paths []string
	var alone map[string]bool
	if d != nil {
		for p := range a.marks {
			if d.Recs[p] != nil {
				paths = append(paths, p)
			}
		}
		alone = d.lastCopies(a.marks)
	}
	root := a.settings.Archive
	a.mu.Unlock()
	if len(paths) == 0 {
		writeErr(w, "ничего не отмечено")
		return
	}
	paths = slices.DeleteFunc(paths, func(p string) bool { return alone[p] })
	if len(paths) == 0 {
		writeErr(w, "Ничего не удалено: файлов, которые должны были остаться, на диске уже нет. Запустите поиск дубликатов заново.")
		return
	}
	sort.Strings(paths)
	err := a.jobs.Start("Удаление в корзину", func(j *Job) (string, error) {
		logLine("НАЧАЛО", fmt.Sprintf("Удаление отмеченных дубликатов: %d файлов", len(paths)))
		rec := a.hist.Begin(histDupes, "Удалены дубликаты")
		var deleted []string
		failed := map[string]string{}
		for i := 0; i < len(paths); i += 20 {
			if j.Cancelled() {
				break
			}
			j.SetPhase("Отправляю в корзину", i, len(paths))
			end := min(len(paths), i+20)
			ops, f := toTrashOps(paths[i:end], root)
			rec.Add(ops...)
			for _, o := range ops {
				if o.Main {
					deleted = append(deleted, o.From)
				}
			}
			for k, v := range f {
				failed[k] = v
			}
		}
		rec.Done()
		a.dropFromView(deleted)
		a.mu.Lock()
		a.saveDupesNote(d)
		a.mu.Unlock()
		a.ix.Save()
		logLine("КОНЕЦ", fmt.Sprintf("в корзину: %d, ошибок: %d", len(deleted), len(failed)))
		msg := fmt.Sprintf("В корзину отправлено: %d файлов.", len(deleted))
		if len(failed) > 0 {
			msg += fmt.Sprintf(" Не удалось: %d (подробности в журнале).", len(failed))
		}
		if len(alone) > 0 {
			for p := range alone {
				logLine("ПРОПУСК", "не удаляю, остающегося файла уже нет или он изменился: "+p)
			}
			msg += fmt.Sprintf(" Не тронуто: %d — файл, который должен был остаться, пропал или изменился. Запустите поиск дубликатов заново.", len(alone))
		}
		return msg, nil
	})
	if err != nil {
		writeErr(w, err.Error())
		return
	}
	writeJSON(w, "ok")
}

// ---------- раскладка и добавление ----------

func (a *App) hSortPlan(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Move     bool   `json:"move"`
		Dest     string `json:"dest"`
		Rename   string `json:"rename"`
		RenAll   bool   `json:"renAll"`
		Simplify bool   `json:"simplify"`
	}
	if err := readBody(r, &req); err != nil {
		writeErr(w, "неверные данные")
		return
	}
	s := a.getSettings()
	if req.Simplify {
		req.Move, req.Rename = true, "none"
	}
	if err := checkArchive(s); err != nil {
		writeErr(w, err.Error())
		return
	}
	req.Dest = strings.TrimSpace(req.Dest)
	if !req.Move {
		if req.Dest == "" {
			writeErr(w, "выберите папку, куда копировать")
			return
		}
		if isUnder(req.Dest, s.Archive) || isUnder(s.Archive, req.Dest) {
			writeErr(w, "папка для копии не должна быть внутри архива (и наоборот)")
			return
		}
	}
	tops, _ := a.scope()
	err := a.jobs.Start("План раскладки", func(j *Job) (string, error) {
		recs, err := walkMedia(a.ix, s.Archive, tops, j)
		if err != nil {
			return "", err
		}
		if err := prepare(a, j, recs, prepOpts{meta: true}); err != nil {
			return "", err
		}
		j.SetPhase("Составляю план", 0, 0)
		pl := planSort(s.Archive, req.Dest, req.Move, recs, renameOpts{req.Rename, req.RenAll}, s.MonthMin, req.Simplify)
		a.mu.Lock()
		a.plan = pl
		a.mu.Unlock()
		a.ix.Save()
		return "План готов. Посмотрите папки ниже и нажмите «Выполнить».", nil
	})
	if err != nil {
		writeErr(w, err.Error())
		return
	}
	writeJSON(w, "ok")
}

func (a *App) hAddPlan(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Source   string `json:"source"`
		FileDate bool   `json:"fileDate"`
		Rename   string `json:"rename"`
		RenAll   bool   `json:"renAll"`
	}
	if err := readBody(r, &req); err != nil {
		writeErr(w, "неверные данные")
		return
	}
	s := a.getSettings()
	if err := checkArchive(s); err != nil {
		writeErr(w, err.Error())
		return
	}
	src := strings.TrimSpace(req.Source)
	if src == "" {
		writeErr(w, "выберите папку первоисточника")
		return
	}
	if isUnder(src, s.Archive) || isUnder(s.Archive, src) {
		writeErr(w, "первоисточник и архив не должны лежать друг в друге")
		return
	}
	err := a.jobs.Start("Сравнение с первоисточником", func(j *Job) (string, error) {
		srcRecs, err := walkMedia(a.ix, src, nil, j)
		if err != nil {
			return "", err
		}
		arcRecs, err := walkMedia(a.ix, s.Archive, nil, j)
		if err != nil {
			return "", err
		}
		all := append(append([]*Rec{}, srcRecs...), arcRecs...)
		if err := prepare(a, j, all, prepOpts{meta: true}); err != nil {
			return "", err
		}
		pl := planAdd(a, j, src, s.Archive, req.FileDate, srcRecs, arcRecs, renameOpts{req.Rename, req.RenAll}, s.MonthMin)
		if j.Cancelled() {
			return "", errCancelled
		}
		a.mu.Lock()
		a.plan = pl
		a.mu.Unlock()
		a.ix.Save()
		return fmt.Sprintf("Новых: %d, уже в архиве: %d.", pl.Counts["new"]+pl.Counts["nodate"], pl.Counts["exists"]), nil
	})
	if err != nil {
		writeErr(w, err.Error())
		return
	}
	writeJSON(w, "ok")
}

func (a *App) hPlanRows(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	st, folder := q.Get("status"), q.Get("folder")
	off, _ := strconv.Atoi(q.Get("offset"))
	lim, _ := strconv.Atoi(q.Get("limit"))
	if lim <= 0 {
		lim = 200
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.plan == nil {
		writeJSON(w, map[string]any{"total": 0, "rows": []any{}})
		return
	}
	rows := []PlanRow{}
	for _, row := range a.plan.Rows {
		if (st == "" || row.Status == st) && (folder == "" || pathKey(planFolder(&row)) == folder) {
			rows = append(rows, row)
		}
	}
	total := len(rows)
	off = min(off, total)
	end := min(total, off+lim)
	writeJSON(w, map[string]any{"total": total, "rows": rows[off:end], "root": a.plan.Root, "dest": a.plan.Dest})
}

func (a *App) hPlanApply(w http.ResponseWriter, r *http.Request) {
	a.mu.Lock()
	pl := a.plan
	a.mu.Unlock()
	if pl == nil {
		writeErr(w, "сначала составьте план")
		return
	}
	if time.Since(pl.Created) > 2*time.Hour {
		writeErr(w, "план устарел, составьте его заново")
		return
	}
	if err := spaceError(pl); err != nil {
		writeErr(w, err.Error())
		return
	}
	name := map[string]string{"sort": "Раскладка по датам", "add": "Добавление в архив", "sync": "Сверка архивов"}[pl.Kind]
	if pl.Kind == "sync" {
		err := a.jobs.Start(name, func(j *Job) (string, error) {
			done, fails := applyMirror(a, j, pl, true)
			a.noteSync(done)
			a.mu.Lock()
			a.plan, a.dupes = nil, nil
			a.marks = map[string]bool{}
			a.mu.Unlock()
			msg := fmt.Sprintf("Сверка выполнена: %d действий.", done)
			if fails > 0 {
				msg += fmt.Sprintf(" Ошибок: %d (подробности в журнале).", fails)
			}
			saveSyncStatus(a.dataDir, SyncStatus{Time: time.Now().Format("02.01.2006 15:04"), OK: fails == 0, Message: msg})
			return msg, nil
		})
		if err != nil {
			writeErr(w, err.Error())
			return
		}
		writeJSON(w, "ok")
		return
	}
	err := a.jobs.Start(name, func(j *Job) (string, error) {
		done, fails := applyPlan(a, j, pl)
		a.mu.Lock()
		a.plan = nil
		a.dupes = nil // пути изменились — дубликаты нужно искать заново
		a.marks = map[string]bool{}
		a.mu.Unlock()
		msg := fmt.Sprintf("Готово: %d файлов.", done)
		if fails > 0 {
			msg += fmt.Sprintf(" Ошибок: %d (подробности в журнале).", fails)
		}
		return msg, nil
	})
	if err != nil {
		writeErr(w, err.Error())
		return
	}
	writeJSON(w, "ok")
}

// ---------- просмотр ----------

var viewMu sync.Mutex
var viewRecs []*Rec

func (a *App) hViewScan(w http.ResponseWriter, r *http.Request) {
	s := a.getSettings()
	if err := checkArchive(s); err != nil {
		writeErr(w, err.Error())
		return
	}
	err := a.jobs.Start("Читаю архив", func(j *Job) (string, error) {
		recs, err := walkMedia(a.ix, s.Archive, nil, j)
		if err != nil {
			return "", err
		}
		if err := prepare(a, j, recs, prepOpts{meta: true}); err != nil {
			return "", err
		}
		viewMu.Lock()
		viewRecs = recs
		viewMu.Unlock()
		a.ix.Save()
		return "", nil
	})
	if err != nil {
		writeErr(w, err.Error())
		return
	}
	writeJSON(w, "ok")
}

func (a *App) hViewList(w http.ResponseWriter, r *http.Request) {
	s := a.getSettings()
	viewMu.Lock()
	recs := viewRecs
	viewMu.Unlock()
	type vi struct {
		P    string `json:"p"`
		N    string `json:"n"`
		F    string `json:"f"`
		M    string `json:"m"`
		D    string `json:"d"`
		V    bool   `json:"v"`
		Ext  string `json:"e"`
		Ts   int64  `json:"s"`
		W    int    `json:"w,omitempty"`
		H    int    `json:"h,omitempty"`
		B    string `json:"b"`
		Q    string `json:"q,omitempty"` // чем дата под вопросом
		C    string `json:"c,omitempty"` // второй файл пары: он ездит вместе со снимком и отдельной плиткой не показан
		sort int64
	}
	out := []vi{}
	mates := pairMates(recs)
	label := map[*Rec]string{}
	for r, l := range mates {
		if label[l] != "" {
			label[l] = "RAW + живое фото"
		} else {
			label[l] = pairLabel(r.Ext)
		}
	}
	for _, rec := range recs {
		if mates[rec] != nil || !isUnder(rec.Path, s.Archive) {
			continue
		}
		tf := topFolder(s.Archive, rec.Path)
		t, _ := rec.EffectiveDate(true)
		m := "Без даты"
		var key int64
		if !t.IsZero() {
			m = t.Format("2006-01")
			key = t.Unix()
		}
		out = append(out, vi{P: rec.Path, N: filepath.Base(rec.Path), F: tf, M: m, D: fmtDate(rec), V: rec.Kind == KindVideo, W: rec.W, H: rec.H, B: humanSize(rec.Size), C: label[rec], Q: dateQuestion(rec), Ext: strings.TrimPrefix(rec.Ext, "."), sort: key, Ts: key})
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].sort > out[j].sort })
	writeJSON(w, map[string]any{"items": out, "scanned": recs != nil})
}

var thumbSem = make(chan struct{}, 3)

func (a *App) hThumb(w http.ResponseWriter, r *http.Request) {
	p := r.URL.Query().Get("p")
	if !a.allowed(p) {
		http.Error(w, "нет доступа", 403)
		return
	}
	st, err := os.Stat(p)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	rec := a.ix.Refresh(p, st)
	w.Header().Set("Cache-Control", "private, max-age=86400")
	big := r.URL.Query().Get("big") != ""
	if big || !decodableExt[rec.Ext] {
		tp, ok := a.otherThumb(rec, big)
		if !ok {
			w.Header().Set("Cache-Control", "no-store")
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, tp)
		return
	}
	tp := thumbFile(a.dataDir, rec)
	if _, err := os.Stat(tp); err != nil {
		if !rec.MetaDone {
			readMeta(rec)
		}
		thumbSem <- struct{}{}
		un := lockRec(rec.Path)
		if _, err := os.Stat(tp); err != nil {
			analyze(rec, a.dataDir)
			a.ix.Touch()
		}
		un()
		<-thumbSem
	}
	http.ServeFile(w, r, tp)
}

func (a *App) hFile(w http.ResponseWriter, r *http.Request) {
	p := r.URL.Query().Get("p")
	if !a.allowed(p) || kindOf(strings.ToLower(filepath.Ext(p))) == KindOther {
		http.Error(w, "нет доступа", 403)
		return
	}
	http.ServeFile(w, r, p)
}

func (a *App) hOpen(w http.ResponseWriter, r *http.Request) {
	var req struct {
		P   string `json:"p"`
		How string `json:"how"`
	}
	readBody(r, &req)
	if !a.allowed(req.P) {
		writeErr(w, "нет доступа")
		return
	}
	if req.How == "folder" {
		showInFolder(req.P)
	} else {
		openPath(req.P)
	}
	writeJSON(w, "ok")
}

var _ fs.FileInfo

// ---------- сверка архивов ----------

func (a *App) hSyncPlan(w http.ResponseWriter, r *http.Request) {
	s := a.getSettings()
	A, B := strings.TrimSpace(s.SyncA), strings.TrimSpace(s.SyncB)
	if A == "" || B == "" {
		writeErr(w, "укажите главный архив и копию")
		return
	}
	err := a.jobs.Start("Сверка архивов", func(j *Job) (string, error) {
		pl, err := runMirror(a, j, A, B)
		if err != nil {
			return "", err
		}
		a.mu.Lock()
		a.plan = pl
		a.mu.Unlock()
		note := ""
		if pl.Unread > 0 {
			note = fmt.Sprintf(" Внимание: в главном архиве не удалось прочитать папок или файлов: %d, они не сверялись (список в журнале).", pl.Unread)
		}
		if pl.Counts["scopy"]+pl.Counts["smove"]+pl.Counts["sdel"] == 0 {
			return "Архивы одинаковые, делать ничего не нужно." + note, nil
		}
		return "План сверки готов. Проверьте и нажмите «Выполнить»." + note, nil
	})
	if err != nil {
		writeErr(w, err.Error())
		return
	}
	writeJSON(w, "ok")
}

func (a *App) hSyncSchedule(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Days int    `json:"days"`
		At   string `json:"at"`
	}
	if err := readBody(r, &req); err != nil {
		writeErr(w, "неверные данные")
		return
	}
	s := a.getSettings()
	if req.Days <= 0 {
		unscheduleSync()
		s.SyncDays = 0
	} else {
		if s.SyncA == "" || s.SyncB == "" {
			writeErr(w, "сначала укажите главный архив и копию")
			return
		}
		if len(req.At) != 5 || req.At[2] != ':' {
			req.At = "20:00"
		}
		if req.Days > 365 {
			req.Days = 365
		}
		if err := scheduleSync(req.Days, req.At); err != nil {
			writeErr(w, err.Error())
			return
		}
		s.SyncDays, s.SyncAt = req.Days, req.At
	}
	a.mu.Lock()
	a.settings = s
	a.mu.Unlock()
	saveSettings(a.dataDir, s)
	logLine("РАСПИСАНИЕ", fmt.Sprintf("сверка: каждые %d дн. в %s (0 — выключено)", s.SyncDays, s.SyncAt))
	writeJSON(w, map[string]any{"days": s.SyncDays, "at": s.SyncAt})
}
