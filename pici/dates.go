// «Дата под вопросом»: снимки, у которых дата съёмки не известна или спорит с папкой.
// Сами они никуда не переезжают: дату ставит человек, можно сразу нескольким.
package main

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

const (
	dateNone     = "none"     // даты нет, снимок ещё не разложен по годам
	dateMismatch = "mismatch" // в снимке один год, а папка другого года
	datePlaced   = "placed"   // даты нет, но снимок уже лежит в папке года или «Без даты»
)

// ownNameRe — имя, которое даёт сама программа: «2019-03-03 12-00-00».
var ownNameRe = regexp.MustCompile(`^\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}(?:\D|$)`)

// ownNameDate: дата, поставленная человеком. Она важнее даты внутри файла, если они заметно расходятся.
func ownNameDate(name string) (time.Time, bool) {
	if !ownNameRe.MatchString(name) {
		return time.Time{}, false
	}
	return nameDate(name)
}

func rereadMeta(r *Rec) {
	r.Date, r.DateSrc = 0, SrcNone
	readMeta(r)
}

// dateQuestion: к какой группе относится снимок; пусто — с датой всё ясно.
func dateQuestion(r *Rec) string {
	if r.DateOK {
		return ""
	}
	_, y, _, nodate, inDate := folderDate(filepath.Dir(r.Path))
	t, known := r.DateTime()
	switch {
	case !known && !inDate:
		return dateNone
	case !known:
		return datePlaced
	case inDate && !nodate && t.Year() != y:
		return dateMismatch
	}
	return ""
}

// setDate: одно решение для всех выбранных снимков.
//
//	date   — поставить дату when (второму снимку на секунду больше, и так далее: порядок сохранится)
//	file   — взять у каждого дату файла
//	folder — переложить в папку того года, который записан в снимке
//	keep   — оставить как есть и больше не спрашивать
func (a *App) setDate(paths []string, mode string, when time.Time) (ops []Op, failed int) {
	s := a.getSettings()
	sort.SliceStable(paths, func(i, j int) bool {
		return strings.ToLower(filepath.Base(paths[i])) < strings.ToLower(filepath.Base(paths[j]))
	})
	lays := map[string]*dateLayout{}
	reserved := map[string]bool{}
	k := 0
	for _, p := range paths {
		r := a.ix.Get(p)
		st, err := os.Stat(p)
		if r == nil || err != nil || !isUnder(p, s.Archive) {
			failed++
			continue
		}
		if mode == "keep" {
			r.DateOK = true
			a.ix.Touch()
			ops = append(ops, Op{Action: "dateok", From: p, Main: true})
			continue
		}
		name := filepath.Base(p)
		t, known := r.DateTime()
		switch mode {
		case "folder":
			if !known {
				failed++
				continue
			}
		case "file":
			t = wallTime(st.ModTime())
		default:
			t = when.Add(time.Duration(k) * time.Second)
			k++
		}
		dir := filepath.Dir(p)
		ev, _, _, _, _ := folderDate(dir)
		if mode != "folder" {
			style := "date"
			if s.Rename == "datefolder" {
				style = "datefolder"
			}
			folder := ""
			if pathKey(ev) != pathKey(s.Archive) {
				folder = filepath.Base(ev)
			}
			name = newNames([]nameReq{{p, t, folder, filepath.Ext(p)}}, style)[p]
		}
		if pathKey(dir) != pathKey(s.Archive) { // в корне архива снимок ждёт разбора по ящикам, там он и остаётся
			lay := lays[pathKey(ev)]
			if lay == nil {
				lay = a.layoutUnder(ev, nil)
				lays[pathKey(ev)] = lay
			}
			dir = filepath.Join(ev, lay.sub(ev, t.Year(), int(t.Month())))
		} else if mode == "folder" {
			failed++
			continue
		}
		if pathKey(filepath.Join(dir, name)) == pathKey(p) {
			continue
		}
		pair := matesOnDisk(p)
		dst := uniquePair(filepath.Join(dir, name), extsOf(pair), reserved)
		reserved[pathKey(dst)] = true
		moved, err := a.moveInView(p, dst)
		if err != nil {
			failed++
			continue
		}
		if nr := a.ix.Get(dst); nr != nil {
			rereadMeta(nr)
		}
		ops = append(ops, moved...)
		for _, m := range pair {
			to := stem(dst) + filepath.Ext(m)
			reserved[pathKey(to)] = true
			if moved, err := a.moveInView(m, to); err == nil {
				moved[0].Main = false
				ops = append(ops, moved...)
			} else {
				failed++
			}
		}
	}
	a.ix.Touch()
	return ops, failed
}

// wallTime: время файла «как на часах», без пояса — так программа хранит все даты.
func wallTime(t time.Time) time.Time {
	t = t.In(time.Local)
	return time.Date(t.Year(), t.Month(), t.Day(), t.Hour(), t.Minute(), t.Second(), 0, time.UTC)
}

func (a *App) dateRoutes(api func(string, http.HandlerFunc)) {
	api("/api/dates/list", func(w http.ResponseWriter, r *http.Request) {
		group := r.URL.Query().Get("group")
		s := a.getSettings()
		viewMu.Lock()
		recs := viewRecs
		viewMu.Unlock()
		if recs == nil {
			writeJSON(w, map[string]any{"scanned": false})
			return
		}
		type row struct {
			P      string `json:"p"`
			N      string `json:"n"`
			F      string `json:"f"`
			E      string `json:"e"`
			V      bool   `json:"v"`
			T      bool   `json:"t"`
			Date   string `json:"date"`   // дата внутри снимка
			Folder int    `json:"folder"` // год папки
			File   string `json:"file"`   // дата файла
		}
		counts := map[string]int{dateNone: 0, dateMismatch: 0, datePlaced: 0}
		rows := []row{}
		mates := pairMates(recs)
		off := a.excludedDirs()
		for _, rec := range recs {
			if mates[rec] != nil || !isUnder(rec.Path, s.Archive) || underAny(rec.Path, off) {
				continue
			}
			q := dateQuestion(rec)
			if q == "" {
				continue
			}
			counts[q]++
			if q != group {
				continue
			}
			_, y, _, _, _ := folderDate(filepath.Dir(rec.Path))
			o := row{P: rec.Path, N: filepath.Base(rec.Path), F: relPath(s.Archive, filepath.Dir(rec.Path)), E: strings.TrimPrefix(rec.Ext, "."),
				V: rec.Kind == KindVideo, T: decodableExt[rec.Ext], Folder: y, File: time.Unix(0, rec.MTime).Format("02.01.2006 15:04")}
			if t, ok := rec.DateTime(); ok {
				o.Date = t.Format("02.01.2006 15:04")
			}
			rows = append(rows, o)
		}
		sort.SliceStable(rows, func(i, j int) bool { return strings.ToLower(rows[i].P) < strings.ToLower(rows[j].P) })
		writeJSON(w, map[string]any{"scanned": true, "counts": counts, "rows": rows})
	})
	api("/api/dates/set", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Paths []string `json:"paths"`
			Mode  string   `json:"mode"`
			Date  string   `json:"date"` // ГГГГ-ММ-ДД или ГГГГ-ММ-ДДTЧЧ:ММ
		}
		if err := readBody(r, &req); err != nil || len(req.Paths) == 0 {
			writeErr(w, "Сначала выберите снимки")
			return
		}
		if err := checkArchive(a.getSettings()); err != nil {
			writeErr(w, err.Error())
			return
		}
		var when time.Time
		title := ""
		switch req.Mode {
		case "date":
			var err error
			if when, err = time.Parse("2006-01-02T15:04", req.Date); err != nil {
				if when, err = time.Parse("2006-01-02", req.Date); err == nil {
					when = when.Add(12 * time.Hour)
				}
			}
			if err != nil || !validYear(when) {
				writeErr(w, "Проверьте дату: нужен день не раньше 1980 года и не позже сегодняшнего")
				return
			}
			title = "Поставлена дата " + when.Format("02.01.2006")
		case "file":
			title = "Взята дата файла"
		case "folder":
			title = "Переложено по дате снимка"
		case "keep":
			title = "Дата оставлена как есть"
		default:
			writeErr(w, "неизвестно, что сделать")
			return
		}
		boxMu.Lock()
		defer boxMu.Unlock()
		ops, failed := a.setDate(req.Paths, req.Mode, when)
		if len(ops) > 0 {
			a.hist.Add(histDates, title, ops)
		}
		a.ix.Save()
		writeJSON(w, map[string]any{"done": countMain(ops), "failed": failed, "text": fmt.Sprintf("%s: %d", title, countMain(ops))})
	})
}
