package main

import (
	"fmt"
	"math"
	"runtime"
	"sort"
	"strings"
	"sync/atomic"
	"time"
)

// ---------- подготовка файлов (метаданные, анализ, хэши) ----------

type prepOpts struct {
	meta, analyze, hashes bool
}

func chunked(items []*Rec, j *Job, ix *Index, label string, workers int, fn func(*Rec)) {
	const chunk = 400
	total := len(items)
	j.NextStage()
	j.SetPhase(label, 0, total)
	var done atomic.Int64
	for start := 0; start < total; start += chunk {
		if j.Cancelled() {
			return
		}
		end := min(total, start+chunk)
		parallel(items[start:end], workers, nil, func(r *Rec) {
			if j.Cancelled() {
				return // «Остановить» срабатывает сразу, не дожидаясь конца пачки
			}
			fn(r)
			j.SetProgress(int(done.Add(1)), total) // счётчик растёт после каждого файла
		})
		ix.Touch()
		ix.Save()
	}
}

func prepare(a *App, j *Job, recs []*Rec, o prepOpts) error {
	cpu := runtime.NumCPU()
	if o.meta {
		var need []*Rec
		for _, r := range recs {
			if !r.MetaDone {
				need = append(need, r)
			}
		}
		chunked(need, j, a.ix, "Читаю даты снимков", min(8, cpu*2), readMeta)
	}
	if o.analyze {
		var need []*Rec
		for _, r := range recs {
			if r.Kind == KindPhoto && !r.AnDone {
				need = append(need, r)
			}
		}
		chunked(need, j, a.ix, "Рассматриваю фото (резкость, отпечатки, миниатюры)", cpu, func(r *Rec) { analyzeLocked(r, a.dataDir) })
	}
	if o.hashes {
		bySize := map[int64][]*Rec{}
		for _, r := range recs {
			bySize[r.Size] = append(bySize[r.Size], r)
		}
		var need []*Rec
		for _, g := range bySize {
			if len(g) > 1 {
				need = append(need, g...)
			}
		}
		chunked(need, j, a.ix, "Сравниваю содержимое файлов одинакового размера (быстро)", 2, func(r *Rec) { ensureQuickHash(r) })
		byQ := map[string][]*Rec{}
		for _, r := range need {
			if r.QHash != "" {
				k := fmt.Sprintf("%d|%s", r.Size, r.QHash)
				byQ[k] = append(byQ[k], r)
			}
		}
		var full []*Rec
		for _, g := range byQ {
			if len(g) > 1 {
				full = append(full, g...)
			}
		}
		chunked(full, j, a.ix, "Проверяю совпадения целиком", 2, func(r *Rec) { ensureFullHash(r) })
	}
	if j.Cancelled() {
		return errCancelled
	}
	return nil
}

// ---------- группы дубликатов ----------

type Group struct {
	ID    int      `json:"id"`
	Kind  string   `json:"kind"`
	Paths []string `json:"paths"`
	Hint  string   `json:"hint"` // для серий: самый резкий
	Note  string   `json:"note"`
}

type BadItem struct {
	Path    string   `json:"path"`
	Reasons []string `json:"reasons"`
	Score   float64  `json:"score"`
}

type DupeResult struct {
	Root    string
	Exact   []*Group
	Similar []*Group
	Series  []*Group
	Bad     []BadItem // считается по запросу с чувствительностью
	Photos  []*Rec
	Recs    map[string]*Rec
	Stats   map[string]int
}

// rename: файл из найденных групп переехал.
func (d *DupeResult) rename(src string, nr *Rec) bool {
	if d.Recs[src] == nil {
		return false
	}
	delete(d.Recs, src)
	d.Recs[nr.Path] = nr
	for _, gs := range [][]*Group{d.Exact, d.Similar, d.Series} {
		for _, g := range gs {
			for i, p := range g.Paths {
				if p == src {
					g.Paths[i] = nr.Path
				}
			}
			if g.Hint == src {
				g.Hint = nr.Path
			}
		}
	}
	for i, r := range d.Photos {
		if r.Path == src {
			d.Photos[i] = nr
		}
	}
	return true
}

// drop: файлов больше нет; группы, где остался один файл, исчезают.
func (d *DupeResult) drop(gone map[string]bool) {
	prune := func(gs []*Group) []*Group {
		var out []*Group
		for _, g := range gs {
			var keep []string
			for _, p := range g.Paths {
				if !gone[pathKey(p)] {
					keep = append(keep, p)
				}
			}
			g.Paths = keep
			if len(keep) > 1 {
				out = append(out, g)
			}
		}
		return out
	}
	d.Exact, d.Similar, d.Series = prune(d.Exact), prune(d.Similar), prune(d.Series)
	var ph []*Rec
	for _, r := range d.Photos {
		if !gone[pathKey(r.Path)] {
			ph = append(ph, r)
		}
	}
	d.Photos = ph
	for p := range d.Recs {
		if gone[pathKey(p)] {
			delete(d.Recs, p)
		}
	}
}

type ruleCtx struct {
	root string
	prio map[string]int
	rule string
}

func (c ruleCtx) prioOf(r *Rec) int {
	if p, ok := c.prio[strings.ToLower(topFolder(c.root, r.Path))]; ok {
		return p
	}
	return 1 << 20
}

// better: true, если a лучше b по выбранному правилу.
func (c ruleCtx) better(a, b *Rec) bool {
	q := func() int { // качество
		if a.Pixels() != b.Pixels() {
			if a.Pixels() > b.Pixels() {
				return 1
			}
			return -1
		}
		// пересохранённая копия часто тяжелее оригинала, но без даты съёмки: оставляем ту, где дата цела
		if da, db := a.DateSrc == SrcExif, b.DateSrc == SrcExif; da != db {
			if da {
				return 1
			}
			return -1
		}
		if a.Size != b.Size {
			if a.Size > b.Size {
				return 1
			}
			return -1
		}
		return 0
	}
	p := func() int {
		pa, pb := c.prioOf(a), c.prioOf(b)
		if pa != pb {
			if pa < pb {
				return 1
			}
			return -1
		}
		return 0
	}
	o := func() int {
		if a.MTime != b.MTime {
			if a.MTime < b.MTime {
				return 1
			}
			return -1
		}
		return 0
	}
	order := []func() int{q, p, o}
	switch c.rule {
	case "priority":
		order = []func() int{p, q, o}
	case "older":
		order = []func() int{o, q, p}
	}
	for _, f := range order {
		if v := f(); v != 0 {
			return v > 0
		}
	}
	if len(a.Path) != len(b.Path) {
		return len(a.Path) < len(b.Path)
	}
	return a.Path < b.Path
}

func (c ruleCtx) best(rs []*Rec) *Rec {
	b := rs[0]
	for _, r := range rs[1:] {
		if c.better(r, b) {
			b = r
		}
	}
	return b
}

type uf struct{ p []int }

func newUF(n int) *uf {
	u := &uf{p: make([]int, n)}
	for i := range u.p {
		u.p[i] = i
	}
	return u
}
func (u *uf) find(x int) int {
	for u.p[x] != x {
		u.p[x] = u.p[u.p[x]]
		x = u.p[x]
	}
	return x
}
func (u *uf) union(a, b int) { u.p[u.find(a)] = u.find(b) }

const (
	similarMax = 10 // из 128 бит — «та же картинка», допускает пережатие и уменьшение
	seriesMax  = 34 // «та же сцена»
	seriesGap  = 6  // секунд между кадрами серии
)

func aspectClose(a, b *Rec) bool {
	if a.W == 0 || a.H == 0 || b.W == 0 || b.H == 0 {
		return true
	}
	ra := float64(max(a.W, a.H)) / float64(min(a.W, a.H))
	rb := float64(max(b.W, b.H)) / float64(min(b.W, b.H))
	return math.Abs(ra-rb)/ra < 0.04
}

// sameShot: два файла — это один и тот же снимок (копия), а не два кадра серии.
func sameShot(a, b *Rec) bool {
	if a.W != b.W || a.H != b.H {
		return true // уменьшенная/пережатая копия
	}
	if a.DateSrc != SrcExif || b.DateSrc != SrcExif {
		return true // у копии стёрты данные
	}
	if a.Date == b.Date && a.SubSec != "" && a.SubSec == b.SubSec {
		return true
	}
	return false
}

func findDupes(root string, recs []*Rec, c ruleCtx) *DupeResult {
	res := &DupeResult{Root: root, Recs: map[string]*Rec{}, Stats: map[string]int{}}
	for _, r := range recs {
		res.Recs[r.Path] = r
	}
	id := 0
	// точные копии
	byH := map[string][]*Rec{}
	for _, r := range recs {
		if r.FHash != "" {
			k := fmt.Sprintf("%d|%s", r.Size, r.FHash)
			byH[k] = append(byH[k], r)
		}
	}
	inExact := map[string]bool{}
	for _, g := range byH {
		if len(g) < 2 {
			continue
		}
		sort.Slice(g, func(i, j int) bool { return g[i].Path < g[j].Path })
		id++
		grp := &Group{ID: id, Kind: "exact"}
		for _, r := range g {
			grp.Paths = append(grp.Paths, r.Path)
		}
		best := c.best(g)
		for _, r := range g {
			if r != best {
				inExact[r.Path] = true
			}
		}
		res.Exact = append(res.Exact, grp)
	}
	// фото для визуального сравнения (по одному представителю от точных копий)
	var ph []*Rec
	for _, r := range recs {
		if r.Kind == KindPhoto && r.AnDone && r.AnErr == "" && !inExact[r.Path] {
			ph = append(ph, r)
		}
	}
	res.Photos = ph
	n := len(ph)
	u := newUF(n)
	type pair struct{ i, j int }
	var seriesPairs []pair
	for i := 0; i < n; i++ {
		a := ph[i]
		for k := i + 1; k < n; k++ {
			b := ph[k]
			d := hamming(a, b)
			if d > seriesMax {
				continue
			}
			if d <= similarMax && aspectClose(a, b) && sameShot(a, b) {
				u.union(i, k)
			}
		}
	}
	comp := map[int][]*Rec{}
	inSimilar := map[string]bool{}
	for i, r := range ph {
		comp[u.find(i)] = append(comp[u.find(i)], r)
	}
	for _, g := range comp {
		if len(g) < 2 {
			continue
		}
		sort.Slice(g, func(i, j int) bool { return g[i].Path < g[j].Path })
		id++
		grp := &Group{ID: id, Kind: "similar"}
		for _, r := range g {
			grp.Paths = append(grp.Paths, r.Path)
			inSimilar[r.Path] = true
		}
		res.Similar = append(res.Similar, grp)
	}
	// серии: кадры одной камеры с разницей в секунды и похожей сценой
	var ser []*Rec
	for _, r := range ph {
		if r.DateSrc == SrcExif {
			ser = append(ser, r)
		}
	}
	sort.Slice(ser, func(i, j int) bool {
		if ser[i].Date != ser[j].Date {
			return ser[i].Date < ser[j].Date
		}
		return ser[i].SubSec+ser[i].Path < ser[j].SubSec+ser[j].Path
	})
	su := newUF(len(ser))
	linked := make([]bool, len(ser))
	for i := range ser {
		for k := i + 1; k < len(ser) && ser[k].Date-ser[i].Date <= seriesGap; k++ {
			a, b := ser[i], ser[k]
			if a.Model != b.Model || a.W*a.H != b.W*b.H && a.W*a.H != b.H*b.W {
				continue
			}
			if sameShot(a, b) && hamming(a, b) <= similarMax {
				continue // это копия — уже в «похожих»
			}
			if hamming(a, b) <= seriesMax {
				su.union(i, k)
				linked[i], linked[k] = true, true
				seriesPairs = append(seriesPairs, pair{i, k})
			}
		}
	}
	scomp := map[int][]*Rec{}
	for i, r := range ser {
		if linked[i] {
			scomp[su.find(i)] = append(scomp[su.find(i)], r)
		}
	}
	for _, g := range scomp {
		if len(g) < 2 {
			continue
		}
		sort.Slice(g, func(i, j int) bool {
			if g[i].Date != g[j].Date {
				return g[i].Date < g[j].Date
			}
			return g[i].Path < g[j].Path
		})
		id++
		grp := &Group{ID: id, Kind: "series"}
		sharp := g[0]
		for _, r := range g {
			grp.Paths = append(grp.Paths, r.Path)
			if r.Sharp > sharp.Sharp {
				sharp = r
			}
		}
		grp.Hint = sharp.Path
		res.Series = append(res.Series, grp)
	}
	sortGroups := func(gs []*Group) {
		sort.Slice(gs, func(i, j int) bool { return gs[i].Paths[0] < gs[j].Paths[0] })
	}
	sortGroups(res.Exact)
	sortGroups(res.Similar)
	sortGroups(res.Series)
	res.Stats["files"] = len(recs)
	res.Stats["photos"] = 0
	for _, r := range recs {
		switch r.Kind {
		case KindPhoto:
			res.Stats["photos"]++
			if isHEIC(r.Ext) {
				res.Stats["heic"]++
			}
			if rawExt[r.Ext] {
				res.Stats["raw"]++
			}
		case KindVideo:
			res.Stats["videos"]++
		}
	}
	_ = seriesPairs
	return res
}

// autoMarks: в точных группах (содержимое совпадает байт в байт) отмечает к удалению всё, кроме лучшего.
// Похожие сами не отмечаются: похожими бывают и разные версии одного документа — их выбирает человек.
func autoMarks(res *DupeResult, c ruleCtx) map[string]bool {
	m := map[string]bool{}
	for _, g := range res.Exact {
		var rs []*Rec
		for _, p := range g.Paths {
			rs = append(rs, res.Recs[p])
		}
		best := c.best(rs)
		for _, r := range rs {
			if r != best {
				m[r.Path] = true
			}
		}
	}
	return m
}

// badShots: смазанные, тёмные, пересвеченные, крошечные.
func badShots(res *DupeResult, sens string) []BadItem {
	blur := float32(25)
	dark := float32(25)
	switch sens {
	case "low":
		blur, dark = 10, 15
	case "high":
		blur, dark = 60, 40
	}
	var out []BadItem
	for _, r := range res.Photos {
		var why []string
		score := 0.0
		if r.Sharp < blur {
			why = append(why, "смазано")
			score += float64(blur-r.Sharp) / float64(blur)
		}
		if r.Bright < dark {
			why = append(why, "очень тёмное")
			score += float64(dark-r.Bright) / float64(dark)
		}
		if r.Bright > 235 || r.Clip > 0.55 {
			why = append(why, "пересвечено")
			score += 0.8
		}
		if max(r.W, r.H) > 0 && max(r.W, r.H) < 640 {
			why = append(why, fmt.Sprintf("маленькое (%d×%d)", r.W, r.H))
			score += 0.5
		}
		if len(why) > 0 {
			out = append(out, BadItem{Path: r.Path, Reasons: why, Score: score})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Score > out[j].Score })
	return out
}

func fmtDate(r *Rec) string {
	if t, ok := r.DateTime(); ok {
		return t.Format("02.01.2006 15:04:05")
	}
	return time.Unix(0, r.MTime).Format("02.01.2006 15:04") + " (файл)"
}
