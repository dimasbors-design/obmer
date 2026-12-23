package main

import (
	"net/http"
	"path/filepath"
	"sort"
	"strconv"
)

// План раскладки по папкам: «Дача → 2025\05, 51 фото». Строки по файлам страница просит отдельно, когда папку раскрыли.

// planFolder — под какой папкой показать строку плана: куда файл ляжет, а если он никуда не едет, то где лежит.
func planFolder(row *PlanRow) string {
	if row.To != "" {
		return filepath.Dir(row.To)
	}
	return filepath.Dir(row.From)
}

type planPart struct {
	Key    string         `json:"key"`
	Event  string         `json:"event"` // папка события: «Дача»
	Date   string         `json:"date"`  // «2025\05»; пусто, если папка без даты
	From   []string       `json:"from"`  // откуда приедут файлы
	Counts map[string]int `json:"counts"`
	Photos int            `json:"photos"`
	Videos int            `json:"videos"`
	Size   string         `json:"size"`
	Thumbs []string       `json:"thumbs"`
	bytes  int64
	idle   bool
}

// stays — с этим файлом ничего не произойдёт.
func (row *PlanRow) stays() bool {
	switch row.Status {
	case "same", "exists", "srcdup", "error":
		return true
	case "placed", "ask": // при раскладке в другую папку копируются и они
		return row.To == ""
	}
	return false
}

func planParts(pl *Plan, status string) []*planPart {
	const thumbs = 14
	parts := map[string]*planPart{}
	from := map[string]map[string]bool{}
	out := []*planPart{}
	short := func(dir string) string { // путь внутри архива (или внутри папки назначения)
		for _, root := range []string{pl.Dest, pl.Root} {
			if root != "" && isUnder(dir, root) {
				if dir = relPath(root, dir); dir == "." {
					return ""
				}
				return dir
			}
		}
		return dir
	}
	for i := range pl.Rows {
		row := &pl.Rows[i]
		if status != "" && row.Status != status {
			continue
		}
		dir := planFolder(row)
		k := pathKey(dir)
		p := parts[k]
		if p == nil {
			ev := dir
			if short(dir) != "" {
				ev, _ = eventDir(dir)
			}
			p = &planPart{Key: k, Event: short(ev), Counts: map[string]int{}, From: []string{}, Thumbs: []string{}, idle: true}
			if ev != dir {
				p.Date = relPath(ev, dir)
			}
			parts[k], from[k] = p, map[string]bool{}
			out = append(out, p)
		}
		p.Counts[row.Status]++
		if row.Kind == "видео" {
			p.Videos++
		} else {
			p.Photos++
		}
		p.bytes += row.Size
		if row.stays() {
			continue
		}
		p.idle = false
		if src := filepath.Dir(row.From); pathKey(src) != k && !from[k][pathKey(src)] {
			from[k][pathKey(src)] = true
			p.From = append(p.From, short(src))
		}
	}
	for i := range pl.Rows { // сначала миниатюры того, что поедет
		row := &pl.Rows[i]
		p := parts[pathKey(planFolder(row))]
		if p != nil && (status == "" || row.Status == status) && len(p.Thumbs) < thumbs && (p.idle || !row.stays()) {
			p.Thumbs = append(p.Thumbs, row.From)
		}
	}
	for _, p := range out {
		p.Size = humanSize(p.bytes)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].idle != out[j].idle {
			return out[j].idle
		}
		return out[i].Key < out[j].Key
	})
	return out
}

func (a *App) hPlanFolders(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	off, _ := strconv.Atoi(q.Get("offset"))
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.plan == nil {
		writeJSON(w, map[string]any{"total": 0, "folders": []any{}})
		return
	}
	parts := planParts(a.plan, q.Get("status"))
	off = min(off, len(parts))
	writeJSON(w, map[string]any{"total": len(parts), "folders": parts[off:min(len(parts), off+40)]})
}
