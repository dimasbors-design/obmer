// «Обзор» — первый экран: что в архиве требует внимания. Здесь же список ящиков и сводка дубликатов по папкам.
package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// ---------- ящики ----------

type boxView struct {
	Name string `json:"name"`
	Box  bool   `json:"box"` // показывать ящиком
}

// boxList: папки архива в порядке ящиков. Порядок и отбор ящиков не зависят от галочек «обрабатывать».
func (a *App) boxList() []boxView {
	s := a.getSettings()
	var out []boxView
	tops := a.topFolders()
	if s.Boxes == nil { // настройки прежней версии: ящиками были папки с галочкой, в том же порядке
		for _, f := range tops {
			out = append(out, boxView{f["name"].(string), f["on"].(bool)})
		}
		return out
	}
	pos, off := map[string]int{}, map[string]bool{}
	for i, n := range s.Boxes {
		pos[strings.ToLower(n)] = i + 1
	}
	for _, n := range s.NoBox {
		off[strings.ToLower(n)] = true
	}
	for _, f := range tops {
		n := f["name"].(string)
		out = append(out, boxView{n, !off[strings.ToLower(n)]})
	}
	at := func(b boxView) int {
		if p := pos[strings.ToLower(b.Name)]; p > 0 {
			return p
		}
		return 1 << 20 // новая папка встаёт в конец
	}
	sort.SliceStable(out, func(i, j int) bool { return at(out[i]) < at(out[j]) })
	return out
}

const maxBoxes = 27

// boxDirs: папки, которые сейчас ящики.
func (a *App) boxDirs() []string {
	root := a.getSettings().Archive
	var out []string
	for _, b := range a.boxList() {
		if b.Box && len(out) < maxBoxes {
			out = append(out, filepath.Join(root, b.Name))
		}
	}
	return out
}

// ---------- дубликаты по парам папок ----------

type dupSide struct {
	Name string `json:"name"`
	Keep int    `json:"keep"` // в скольких группах сейчас остаётся файл из этой папки
}

type dupPair struct {
	Key    string    `json:"key"`
	Sides  []dupSide `json:"sides"`
	Groups int       `json:"groups"`
	Extra  int       `json:"extra"`
	Bytes  int64     `json:"bytes"`
	Size   string    `json:"size"`
}

const rootFolderName = "(корень архива)"

func dupFolder(root, p string) string {
	if t := topFolder(root, p); t != "" {
		return t
	}
	return rootFolderName
}

func dupKey(root string, paths []string) string {
	seen := map[string]bool{}
	var names []string
	for _, p := range paths {
		if f := dupFolder(root, p); !seen[f] {
			seen[f] = true
			names = append(names, f)
		}
	}
	sort.Strings(names)
	return strings.Join(names, "\n")
}

// dupPairs: точные копии, сложенные по парам папок. marks — что отмечено к удалению.
func dupPairs(d *DupeResult, marks map[string]bool) []*dupPair {
	byKey := map[string]*dupPair{}
	var out []*dupPair
	for _, g := range d.Exact {
		k := dupKey(d.Root, g.Paths)
		p := byKey[k]
		if p == nil {
			p = &dupPair{Key: k}
			for _, n := range strings.Split(k, "\n") {
				p.Sides = append(p.Sides, dupSide{Name: n})
			}
			byKey[k] = p
			out = append(out, p)
		}
		p.Groups++
		p.Extra += len(g.Paths) - 1
		kept := map[string]bool{}
		for i, path := range g.Paths {
			if r := d.Recs[path]; r != nil && i > 0 {
				p.Bytes += r.Size
			}
			if !marks[path] {
				kept[dupFolder(d.Root, path)] = true
			}
		}
		for i := range p.Sides {
			if kept[p.Sides[i].Name] {
				p.Sides[i].Keep++
			}
		}
	}
	for _, p := range out {
		p.Size = humanSize(p.Bytes)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Extra > out[j].Extra })
	return out
}

func (a *App) dupeRoutes(api func(string, http.HandlerFunc)) {
	api("/api/dupes/pairs", func(w http.ResponseWriter, r *http.Request) {
		a.mu.Lock()
		defer a.mu.Unlock()
		pairs := []*dupPair{}
		if a.dupes != nil {
			pairs = append(pairs, dupPairs(a.dupes, a.marks)...)
		}
		writeJSON(w, map[string]any{"pairs": pairs})
	})
	// «Оставить всё в „Отпуск“»: в каждой группе этой пары остаётся один файл из выбранной папки
	api("/api/dupes/keep", func(w http.ResponseWriter, r *http.Request) {
		var req struct{ Key, Folder string }
		readBody(r, &req)
		c := a.ruleCtx()
		a.mu.Lock()
		if a.dupes != nil {
			for _, g := range a.dupes.Exact {
				if dupKey(a.dupes.Root, g.Paths) != req.Key {
					continue
				}
				var in []*Rec
				for _, p := range g.Paths {
					if rec := a.dupes.Recs[p]; rec != nil && dupFolder(a.dupes.Root, p) == req.Folder {
						in = append(in, rec)
					}
				}
				if len(in) == 0 {
					continue
				}
				best := c.best(in)
				for _, p := range g.Paths {
					if p == best.Path {
						delete(a.marks, p)
					} else {
						a.marks[p] = true
					}
				}
			}
		}
		a.mu.Unlock()
		a.hDupesMarked(w, r)
	})
}

// dupesNote — итог последнего поиска: «Обзор» показывает его и после перезапуска.
type dupesNote struct {
	Time   string `json:"time"`
	Groups int    `json:"groups"`
	Extra  int    `json:"extra"`
	Size   string `json:"size"`
	Top    string `json:"top"` // самая большая пара папок, имена через перевод строки
	Pairs  int    `json:"pairs"`
}

func dupesNoteOf(d *DupeResult) dupesNote {
	n := dupesNote{Time: time.Now().Format("02.01.2006 15:04"), Groups: len(d.Exact)}
	var bytes int64
	ps := dupPairs(d, nil)
	for _, p := range ps {
		n.Extra += p.Extra
		bytes += p.Bytes
	}
	n.Pairs, n.Size = len(ps), humanSize(bytes)
	if len(ps) > 0 {
		n.Top = ps[0].Key
	}
	return n
}

const dupesNoteFile = "дубликаты.json"

func (a *App) saveDupesNote(d *DupeResult) {
	b, _ := json.Marshal(dupesNoteOf(d))
	os.WriteFile(filepath.Join(a.dataDir, dupesNoteFile), b, 0o644)
}

func (a *App) loadDupesNote() *dupesNote {
	b, err := os.ReadFile(filepath.Join(a.dataDir, dupesNoteFile))
	var n dupesNote
	if err != nil || json.Unmarshal(b, &n) != nil {
		return nil
	}
	return &n
}

// ---------- обзор ----------

func (a *App) hOverview(w http.ResponseWriter, r *http.Request) {
	s := a.getSettings()
	out := map[string]any{"archive": s.Archive, "found": s.Archive != "" && dirOK(s.Archive), "scanned": false}
	recent, _ := a.hist.Page(0, 200)
	last := []HistItem{}
	for _, it := range recent {
		if !it.Undone && len(last) < 4 {
			last = append(last, it)
		}
	}
	out["last"] = last
	for _, it := range recent {
		if it.Kind == histAdd && !it.Undone {
			out["added"] = map[string]any{"time": it.Time, "n": it.N}
			break
		}
	}
	out["sync"] = map[string]any{"a": s.SyncA, "b": s.SyncB, "days": s.SyncDays, "at": s.SyncAt, "last": loadSyncStatus(a.dataDir)}
	out["dupes"] = a.loadDupesNote()
	a.mu.Lock()
	out["dupesReady"] = a.dupes != nil // группы ещё в памяти: можно сразу открывать список
	a.mu.Unlock()
	viewMu.Lock()
	recs := viewRecs
	viewMu.Unlock()
	if recs != nil {
		out["scanned"] = true
		dirs := a.boxDirs()
		mates := pairMates(recs)
		n := map[string]int{}
		dates := map[string]int{dateNone: 0, dateMismatch: 0, datePlaced: 0}
		off := a.excludedDirs()
		left, all := 0, 0
		for _, rec := range recs {
			if !isUnder(rec.Path, s.Archive) {
				continue
			}
			switch {
			case rec.Kind == KindVideo:
				n["video"]++
			case rawExt[rec.Ext]:
				n["raw"]++
			default:
				n["photo"]++
			}
			if mates[rec] != nil {
				continue
			}
			all++
			if !underAny(rec.Path, dirs) {
				left++
			}
			if q := dateQuestion(rec); q != "" && !underAny(rec.Path, off) {
				dates[q]++
			}
		}
		out["files"], out["left"], out["all"], out["dates"], out["boxes"] = n, left, all, dates, len(dirs)
	}
	writeJSON(w, out)
}

func underAny(p string, dirs []string) bool {
	for _, d := range dirs {
		if isUnder(p, d) {
			return true
		}
	}
	return false
}

// excludedDirs: папки архива без галочки «обрабатывать».
func (a *App) excludedDirs() []string {
	s := a.getSettings()
	var out []string
	for _, n := range s.Excluded {
		out = append(out, filepath.Join(s.Archive, n))
	}
	return out
}

func boxTitle(dir string) string { return fmt.Sprintf("В «%s»", filepath.Base(dir)) }
