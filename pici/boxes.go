// «Ящики» 1–9 в просмотре архива: выбранные фото переезжают в заранее заданные папки
// внутри архива (с сохранением раскладки по датам: Ящик\ГГГГ\ММ\фото.jpg). Есть отмена.
package main

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sync"
)

var (
	boxMu   sync.Mutex
	boxUndo [][]Op // стек действий для Ctrl+Z (в памяти; журнал — в папке «операции»)
)

// boxTarget: куда переедет файл в ящике.
func (a *App) boxTarget(rec *Rec, dir string) string {
	t, _ := rec.EffectiveDate(a.getSettings().FileDate)
	sub := "Без даты"
	if !t.IsZero() {
		sub = filepath.Join(t.Format("2006"), t.Format("01"))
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
		failed := 0
		reserved := map[string]bool{}
		for _, p := range req.Paths {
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
			dst := uniqueTarget(a.boxTarget(rec, req.Dir), reserved)
			reserved[pathKey(dst)] = true
			ops, err := a.moveInView(p, dst)
			if err != nil {
				failed++
				continue
			}
			all = append(all, ops...)
		}
		if len(all) > 0 {
			boxUndo = append(boxUndo, all)
			if len(boxUndo) > 200 {
				boxUndo = boxUndo[len(boxUndo)-200:]
			}
			saveOps(a.dataDir, "ящики", all)
		}
		a.ix.Save()
		moved := 0
		for _, op := range all {
			if kindOf(filepathExtLower(op.From)) != KindOther {
				moved++
			}
		}
		writeJSON(w, map[string]any{"moved": moved, "failed": failed, "undo": len(boxUndo)})
	})
	api("/api/boxes/undo", func(w http.ResponseWriter, r *http.Request) {
		boxMu.Lock()
		defer boxMu.Unlock()
		if len(boxUndo) == 0 {
			writeErr(w, "Отменять нечего")
			return
		}
		ops := boxUndo[len(boxUndo)-1]
		boxUndo = boxUndo[:len(boxUndo)-1]
		back, failed := 0, 0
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
			if kindOf(filepathExtLower(op.From)) != KindOther {
				back++
			}
		}
		a.ix.Save()
		logLine("ОТМЕНА", fmt.Sprintf("ящики: возвращено %d", back))
		writeJSON(w, map[string]any{"back": back, "failed": failed, "undo": len(boxUndo)})
	})
	// Delete в просмотре: в Корзину Windows (вернуть — из Корзины)
	api("/api/boxes/trash", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Paths []string `json:"paths"`
		}
		readBody(r, &req)
		s := a.getSettings()
		var ok []string
		for _, p := range req.Paths {
			if s.Archive != "" && isUnder(p, s.Archive) {
				ok = append(ok, p)
			}
		}
		deleted, failed := toTrash(ok, s.Archive)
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
		writeJSON(w, map[string]any{"deleted": len(deleted), "failed": len(failed)})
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
