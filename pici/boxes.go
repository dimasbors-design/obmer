// «Ящики» 1–9 в просмотре архива: выбранные фото переезжают в заранее заданные папки
// внутри архива (с сохранением раскладки по датам: Ящик\ГГГГ\ММ\фото.jpg). Есть отмена.
package main

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
)

var (
	boxMu   sync.Mutex
	boxUndo [][]Op // стек действий для Ctrl+Z: переносы и удаления подряд (в памяти; журнал — в папке «операции»)
)

func pushUndo(ops []Op) {
	boxUndo = append(boxUndo, ops)
	if len(boxUndo) > 200 {
		boxUndo = boxUndo[len(boxUndo)-200:]
	}
}

// backToView: файл вернулся на диск — снова показать его в просмотре.
func (a *App) backToView(p string) {
	st, err := os.Stat(p)
	if err != nil || kindOf(filepathExtLower(p)) == KindOther {
		return
	}
	rec := a.ix.Refresh(p, st)
	if !rec.MetaDone {
		readMeta(rec)
	}
	viewMu.Lock()
	if viewRecs != nil {
		viewRecs = append(viewRecs, rec)
	}
	viewMu.Unlock()
}

// boxTarget: куда переедет файл в ящике: «год» или «год\месяц» — смотря сколько там фото.
func (a *App) boxTarget(rec *Rec, dir string, lay *dateLayout) string {
	t, _ := rec.EffectiveDate(a.getSettings().FileDate)
	sub := noDateFolder
	if !t.IsZero() {
		sub = lay.sub(dir, t.Year(), int(t.Month()))
	}
	return filepath.Join(dir, sub, filepath.Base(rec.Path))
}

// moveInView переносит файл и обновляет индекс, список просмотра и миниатюру.
func (a *App) moveInView(src, dst string) ([]Op, error) {
	old := a.ix.Get(src)
	var oldThumb string
	if old != nil {
		oldThumb = thumbFile(a.dataDir, old)
	}
	ops, err := transfer(src, dst, true)
	if err != nil {
		return nil, err
	}
	st, err := os.Stat(dst)
	if err != nil {
		return ops, nil
	}
	var nr *Rec
	if old != nil {
		cp := *old
		cp.Path = dst
		cp.Size, cp.MTime = st.Size(), st.ModTime().UnixNano()
		nr = &cp
		a.ix.Remove(src)
		a.ix.Put(nr)
		if oldThumb != "" {
			if nt := thumbFile(a.dataDir, nr); nt != oldThumb {
				os.MkdirAll(filepath.Dir(nt), 0o755)
				os.Rename(oldThumb, nt)
			}
		}
	} else {
		nr = a.ix.Refresh(dst, st)
	}
	viewMu.Lock()
	for i, r := range viewRecs {
		if pathKey(r.Path) == pathKey(src) {
			viewRecs[i] = nr
		}
	}
	viewMu.Unlock()
	return ops, nil
}

func (a *App) boxRoutes(api func(string, http.HandlerFunc)) {
	api("/api/boxes/move", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Paths []string `json:"paths"`
			Dir   string   `json:"dir"`
		}
		readBody(r, &req)
		s := a.getSettings()
		if err := checkArchive(s); err != nil {
			writeErr(w, err.Error())
			return
		}
		if req.Dir == "" || !isUnder(req.Dir, s.Archive) || pathKey(req.Dir) == pathKey(s.Archive) {
			writeErr(w, "Папка ящика должна быть внутри архива (например, "+filepath.Join(s.Archive, "Семья")+")")
			return
		}
		boxMu.Lock()
		defer boxMu.Unlock()
		var all []Op
		moved, mates, failed := 0, 0, 0
		reserved := map[string]bool{}
		var incoming []*Rec
		for _, p := range req.Paths {
			if st, err := os.Stat(p); err == nil && !isUnder(p, req.Dir) {
				rec := a.ix.Refresh(p, st)
				if !rec.MetaDone {
					readMeta(rec)
				}
				incoming = append(incoming, rec)
			}
		}
		lay := a.layoutUnder(req.Dir, incoming)
		gone := map[string]bool{} // уже уехали вторым файлом пары
		for _, p := range req.Paths {
			if gone[pathKey(p)] {
				continue
			}
			if !isUnder(p, s.Archive) {
				failed++
				continue
			}
			if isUnder(p, req.Dir) {
				continue // уже в этом ящике
			}
			st, err := os.Stat(p)
			if err != nil {
				failed++
				continue
			}
			rec := a.ix.Refresh(p, st)
			if !rec.MetaDone {
				readMeta(rec)
			}
			pair := matesOnDisk(p)
			dst := uniquePair(a.boxTarget(rec, req.Dir, lay), extsOf(pair), reserved)
			reserved[pathKey(dst)] = true
			ops, err := a.moveInView(p, dst)
			if err != nil {
				failed++
				continue
			}
			moved++
			all = append(all, ops...)
			for _, m := range pair {
				to := stem(dst) + filepath.Ext(m)
				reserved[pathKey(to)] = true
				ops, err := a.moveInView(m, to)
				if err != nil {
					failed++
					continue
				}
				ops[0].Main = false
				gone[pathKey(m)] = true
				mates++
				all = append(all, ops...)
			}
		}
		if len(all) > 0 {
			pushUndo(all)
			saveOps(a.dataDir, "ящики", all)
		}
		a.ix.Save()
		writeJSON(w, map[string]any{"moved": moved, "mates": mates, "failed": failed, "undo": len(boxUndo)})
	})
	// Ctrl+Z: отменяет последнее действие, каким бы оно ни было — перенос в ящик или удаление
	api("/api/boxes/undo", func(w http.ResponseWriter, r *http.Request) {
		boxMu.Lock()
		defer boxMu.Unlock()
		if len(boxUndo) == 0 {
			writeErr(w, "Отменять нечего")
			return
		}
		ops := boxUndo[len(boxUndo)-1]
		boxUndo = boxUndo[:len(boxUndo)-1]
		kind, back, failed := "move", 0, 0
		if ops[0].Action == "trash" {
			kind = "trash"
		}
		paths := []string{}
		done := func(op Op) {
			if op.Main {
				back++
				paths = append(paths, op.From)
			}
		}
		if kind == "trash" {
			errs := restoreTrash(ops)
			for _, op := range ops {
				if errs[op.From] != nil {
					failed++
					continue
				}
				a.backToView(op.From)
				done(op)
			}
		} else {
			for i := len(ops) - 1; i >= 0; i-- {
				op := ops[i]
				if _, err := os.Lstat(op.From); err == nil {
					failed++ // на старом месте уже что-то лежит — не затираем
					continue
				}
				if _, err := a.moveInView(op.To, op.From); err != nil {
					failed++
					continue
				}
				done(op)
			}
		}
		a.ix.Save()
		logLine("ОТМЕНА", fmt.Sprintf("%s: возвращено %d", map[string]string{"move": "ящики", "trash": "удаление"}[kind], back))
		writeJSON(w, map[string]any{"kind": kind, "back": back, "failed": failed, "paths": paths, "undo": len(boxUndo)})
	})
	// новая папка-ящик в архиве (встанет в список папок архива)
	api("/api/boxes/mkdir", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Name string `json:"name"`
		}
		readBody(r, &req)
		s := a.getSettings()
		n := strings.TrimSpace(req.Name)
		if err := checkArchive(s); err != nil {
			writeErr(w, err.Error())
			return
		}
		if n == "" || strings.ContainsAny(n, `\/:*?"<>|`) || n == "." || n == ".." {
			writeErr(w, "Недопустимое название папки")
			return
		}
		if err := os.MkdirAll(filepath.Join(s.Archive, n), 0o755); err != nil {
			writeErr(w, "Не удалось создать папку: "+err.Error())
			return
		}
		writeJSON(w, map[string]any{"folders": a.topFolders()})
	})
	// серии похожих снимков: подряд (не дальше 20 с) и почти одинаковые картинки; лучший — самый резкий
	api("/api/view/series", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Paths []string `json:"paths"`
		}
		readBody(r, &req)
		var recs []*Rec
		for _, p := range req.Paths {
			if rec := a.ix.Get(p); rec != nil && rec.Kind == KindPhoto && decodableExt[rec.Ext] {
				recs = append(recs, rec)
			}
		}
		parallel(recs, 4, nil, func(r *Rec) { analyzeLocked(r, a.dataDir) })
		a.ix.Touch()
		a.ix.Save()
		ts := map[*Rec]int64{}
		for _, r := range recs {
			if t, _ := r.EffectiveDate(true); !t.IsZero() {
				ts[r] = t.Unix()
			}
		}
		sort.SliceStable(recs, func(i, j int) bool { return ts[recs[i]] < ts[recs[j]] })
		var groups [][]*Rec
		var cur []*Rec
		flush := func() {
			if len(cur) > 1 {
				groups = append(groups, cur)
			}
			cur = nil
		}
		for _, r := range recs {
			if r.AnErr != "" || ts[r] == 0 {
				flush()
				continue
			}
			if len(cur) > 0 {
				p := cur[len(cur)-1]
				if ts[r]-ts[p] > 20 || hamming(p, r) > 12 {
					flush()
				}
			}
			cur = append(cur, r)
		}
		flush()
		type grp struct {
			Best   string   `json:"best"`
			Others []string `json:"others"`
		}
		out := []grp{}
		for _, g := range groups {
			bi := 0
			for i, r := range g {
				if r.Sharp > g[bi].Sharp || (r.Sharp == g[bi].Sharp && r.Pixels() > g[bi].Pixels()) {
					bi = i
				}
			}
			gg := grp{Best: g[bi].Path}
			for i, r := range g {
				if i != bi {
					gg.Others = append(gg.Others, r.Path)
				}
			}
			out = append(out, gg)
		}
		writeJSON(w, map[string]any{"groups": out})
	})
	// Delete в просмотре: в Корзину, вместе со вторым файлом пары. Ctrl+Z возвращает.
	api("/api/boxes/trash", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Paths []string `json:"paths"`
		}
		readBody(r, &req)
		s := a.getSettings()
		boxMu.Lock()
		defer boxMu.Unlock()
		var ok []string
		main := map[string]bool{}
		for _, p := range req.Paths {
			if s.Archive != "" && isUnder(p, s.Archive) {
				ok = append(ok, p)
				main[p] = true
				ok = append(ok, matesOnDisk(p)...)
			}
		}
		ops, failed := toTrashOps(ok, s.Archive)
		var deleted []string
		count, mates := 0, 0
		for i := range ops {
			if !ops[i].Main {
				continue // спутник .xmp
			}
			deleted = append(deleted, ops[i].From)
			if ops[i].Main = main[ops[i].From]; ops[i].Main {
				count++
			} else {
				mates++
			}
		}
		if len(ops) > 0 {
			pushUndo(ops)
			saveOps(a.dataDir, "удаление", ops)
		}
		gone := map[string]bool{}
		for _, p := range deleted {
			gone[pathKey(p)] = true
			a.ix.Remove(p)
		}
		viewMu.Lock()
		var nv []*Rec
		for _, rr := range viewRecs {
			if !gone[pathKey(rr.Path)] {
				nv = append(nv, rr)
			}
		}
		if viewRecs != nil {
			viewRecs = nv
			if viewRecs == nil {
				viewRecs = []*Rec{}
			}
		}
		viewMu.Unlock()
		a.ix.Save()
		writeJSON(w, map[string]any{"deleted": count, "mates": mates, "failed": len(failed), "undo": len(boxUndo)})
	})
}

func filepathExtLower(p string) string {
	e := filepath.Ext(p)
	b := []byte(e)
	for i, c := range b {
		if c >= 'A' && c <= 'Z' {
			b[i] = c + 32
		}
	}
	return string(b)
}
