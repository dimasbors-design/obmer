package main

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

const noDateFolder = "Без даты"

var yearRe = regexp.MustCompile(`^(19|20)\d\d$`)
var monthRe = regexp.MustCompile(`^(0[1-9]|1[0-2])$`)

// eventDir: папка события для файла — его папка без хвоста «год\месяц» / «Без даты».
// Возвращает также, лежит ли файл уже в «…\год\месяц» (или «Без даты»).
func eventDir(dir string) (ev string, placed bool) {
	base := filepath.Base(dir)
	parent := filepath.Dir(dir)
	if strings.EqualFold(base, noDateFolder) {
		return parent, true
	}
	if monthRe.MatchString(base) && yearRe.MatchString(filepath.Base(parent)) {
		return filepath.Dir(parent), true
	}
	if yearRe.MatchString(base) {
		return parent, false
	}
	return dir, false
}

type PlanRow struct {
	From    string `json:"from"`
	To      string `json:"to"`
	Status  string `json:"status"` // move | placed | nodate | same | error | new | exists | srcdup
	DateSrc string `json:"dsrc"`
	Date    string `json:"date"`
	Note    string `json:"note"`
	Kind    string `json:"kind"`
	Size    int64  `json:"size"`
}

type Plan struct {
	Kind     string    `json:"kind"` // sort | add
	Root     string    `json:"root"`
	Dest     string    `json:"dest"`
	Move     bool      `json:"move"`
	Rows     []PlanRow `json:"rows"`
	Counts   map[string]int `json:"counts"`
	Bytes    int64     `json:"bytes"`
	Created  time.Time `json:"created"`
	Unread   int       `json:"unread,omitempty"` // сверка: сколько папок главного архива не прочиталось
}

func kindName(r *Rec) string {
	switch {
	case r.Kind == KindVideo:
		return "видео"
	case isHEIC(r.Ext):
		return "HEIC"
	case rawExt[r.Ext]:
		return "RAW"
	}
	return "фото"
}

func dateFolders(t time.Time) string {
	return filepath.Join(fmt.Sprintf("%04d", t.Year()), fmt.Sprintf("%02d", int(t.Month())))
}

// planSort: раскладка «папка\год[\месяц]». move=true — внутри архива; иначе копия в dest.
// Месяцы — только там, где фото много (см. layout.go); мелкие месяцы поднимаются в папку года.
// simplify=true — «Упростить папки»: трогаем только то, что уже лежит в папках дат (мелкие месяцы → в год).
func planSort(root, dest string, move, fileDate bool, recs []*Rec, ro renameOpts, monthMin int, simplify bool) *Plan {
	pl := &Plan{Kind: "sort", Root: root, Dest: dest, Move: move, Counts: map[string]int{}, Created: time.Now()}
	var reqs []nameReq
	lay := newLayout(monthMin)
	// второй файл пары (RAW, ролик «живого» фото) едет туда же и под тем же именем, что и снимок
	mates := pairMates(recs)
	exts := mateExts(mates)
	recs = leadsFirst(recs, mates)
	type place struct{ dir, stem string }
	places := map[*Rec]place{}
	dateOf := func(r *Rec) (time.Time, string) {
		if l := mates[r]; l != nil {
			if t, src := l.EffectiveDate(fileDate); !t.IsZero() {
				return t, src
			}
		}
		return r.EffectiveDate(fileDate)
	}
	for _, r := range recs {
		t, _ := dateOf(r)
		ev, y, m, ok := fileYM(filepath.Dir(r.Path), t)
		if ok {
			lay.add(ev, y, m)
		}
		if mates[r] == nil && wantRename(r, t, ro) {
			reqs = append(reqs, nameReq{r.Path, t, filepath.Base(ev), r.Ext})
		}
	}
	names := newNames(reqs, ro.Mode)
	reserved := map[string]bool{}
	byTarget := map[string]*Rec{}
	for _, r := range recs {
		dir := filepath.Dir(r.Path)
		row := PlanRow{From: r.Path, Kind: kindName(r), Size: r.Size}
		t, src := dateOf(r)
		row.DateSrc = src
		if !t.IsZero() {
			row.Date = t.Format("02.01.2006")
		}
		pl.Counts["k:"+row.Kind]++
		if src == "дата файла" {
			pl.Counts["filedate"]++
		}
		name := filepath.Base(r.Path)
		n, ren := names[r.Path]
		if ren {
			name = n
		}
		ev, y, m, ok := fileYM(dir, t)
		_, _, _, _, inDate := folderDate(dir)
		var tdir string
		switch {
		case simplify && (!inDate || !ok):
			tdir, ren = dir, false // «Упростить папки» не трогает неразложенное и «Без даты»
		case ok:
			tdir = filepath.Join(ev, lay.sub(ev, y, m))
		case inDate:
			tdir = dir // уже в «Без даты»
		default:
			tdir = filepath.Join(ev, noDateFolder)
			name = filepath.Base(r.Path)
			ren = false
		}
		lead := mates[r]
		if lead != nil {
			pc := places[lead]
			tdir, name = pc.dir, pc.stem+filepath.Ext(r.Path)
			ren = name != filepath.Base(r.Path)
			ok = !strings.EqualFold(filepath.Base(tdir), noDateFolder)
			row.Note = "вместе с " + filepath.Base(lead.Path)
		} else {
			places[r] = place{dir, stem(filepath.Base(r.Path))} // если останется на месте
		}
		target := filepath.Join(tdir, name)
		switch {
		case pathKey(tdir) == pathKey(dir) && !ren:
			row.Status = "placed"
			target = ""
		case pathKey(tdir) == pathKey(dir):
			row.Status = "rename"
		case !ok:
			row.Status = "nodate"
		default:
			row.Status = "move"
			if inDate {
				if row.Note != "" {
					row.Note += "; "
				}
				row.Note += "папка проще: " + relPath(ev, tdir)
				pl.Counts["simpler"]++
			}
		}
		if ren {
			if row.Note != "" {
				row.Note += "; "
			}
			row.Note += "новое имя"
			pl.Counts["renamed"]++
		}
		if !move {
			if target == "" {
				target = filepath.Join(dest, relPath(root, r.Path))
			} else {
				target = filepath.Join(dest, relPath(root, target))
			}
		}
		if target != "" && pathKey(target) == pathKey(r.Path) {
			row.Status = "placed"
			target = ""
		}
		if target != "" {
			// одинаковое содержимое по тому же адресу — это дубль, не кладём второй раз
			if other := byTarget[pathKey(target)]; other != nil && other.Size == r.Size && ensureFullHash(other) == ensureFullHash(r) {
				row.Status = "same"
				row.Note = "такой же файл уже едет сюда: " + other.Path
				target = ""
			} else if st, err := os.Stat(target); err == nil && st.Size() == r.Size {
				if h, err := fullHash(target); err == nil && h == ensureFullHash(r) {
					row.Status = "same"
					row.Note = "такой же файл уже лежит там"
					target = ""
				}
			}
		}
		if target != "" {
			byTarget[pathKey(target)] = r
			u := uniquePair(target, exts[r], reserved)
			if lead == nil {
				places[r] = place{tdir, stem(filepath.Base(u))}
			}
			if u != target {
				row.Note = "имя занято, будет " + filepath.Base(u)
			}
			reserved[pathKey(u)] = true
			row.To = u
			if row.Status != "placed" || !move {
				pl.Bytes += r.Size
			}
		}
		pl.Counts[row.Status]++
		pl.Rows = append(pl.Rows, row)
	}
	sortRows(pl.Rows)
	return pl
}

func sortRows(rows []PlanRow) {
	order := map[string]int{"move": 0, "new": 0, "rename": 0, "nodate": 1, "same": 2, "exists": 3, "srcdup": 4, "placed": 5, "error": 6}
	sort.SliceStable(rows, func(i, j int) bool {
		if order[rows[i].Status] != order[rows[j].Status] {
			return order[rows[i].Status] < order[rows[j].Status]
		}
		return rows[i].From < rows[j].From
	})
}

// ---------- «Добавить новое» ----------

// planAdd: что из первоисточника src ещё нет в архиве. Источник только читается.
func planAdd(a *App, j *Job, src, archive string, fileDate bool, srcRecs, arcRecs []*Rec, ro renameOpts, monthMin int) *Plan {
	type pend struct {
		i, y, m int
		ev      string
		exts    []string
	}
	var pends []pend
	pl := &Plan{Kind: "add", Root: src, Dest: archive, Counts: map[string]int{}, Created: time.Now()}
	arcBySize := map[int64][]*Rec{}
	type shotKey struct {
		d    int64
		px   int
	}
	arcByShot := map[shotKey][]*Rec{}
	for _, r := range arcRecs {
		arcBySize[r.Size] = append(arcBySize[r.Size], r)
		if r.Kind == KindPhoto && r.DateSrc == SrcExif && r.Pixels() > 0 {
			k := shotKey{r.Date, r.Pixels()}
			arcByShot[k] = append(arcByShot[k], r)
		}
	}
	reserved := map[string]bool{}
	seenSrc := map[string]string{}
	// второй файл пары (RAW, ролик «живого» фото) ложится рядом со своим снимком под тем же именем
	mates := pairMates(srcRecs)
	exts := mateExts(mates)
	srcRecs = leadsFirst(srcRecs, mates)
	leadRow := map[*Rec]int{}
	type follow struct {
		row, lead int
		ext       string
	}
	var follows []follow
	for i, r := range srcRecs {
		if j.Cancelled() {
			break
		}
		if i%50 == 0 {
			j.SetPhase("Сравниваю первоисточник с архивом", i, len(srcRecs))
		}
		row := PlanRow{From: r.Path, Kind: kindName(r), Size: r.Size}
		t, dsrc := r.EffectiveDate(fileDate)
		row.DateSrc = dsrc
		if !t.IsZero() {
			row.Date = t.Format("02.01.2006")
		}
		// 1. точная копия уже есть в архиве?
		found := ""
		for _, c := range arcBySize[r.Size] {
			if ensureQuickHash(c) == ensureQuickHash(r) && ensureFullHash(c) == ensureFullHash(r) && c.FHash != "" {
				found = c.Path
				break
			}
		}
		// 2. тот же снимок, но digiKam/редактор поменял метки внутри файла
		if found == "" && r.Kind == KindPhoto && r.DateSrc == SrcExif && r.Pixels() > 0 {
			for _, c := range arcByShot[shotKey{r.Date, r.Pixels()}] {
				if c.Model != r.Model {
					continue
				}
				if !c.AnDone {
					analyze(c, a.dataDir)
				}
				if !r.AnDone {
					analyze(r, a.dataDir)
				}
				if c.AnErr == "" && r.AnErr == "" && hamming(c, r) <= 4 {
					found = c.Path
					row.Note = "тот же снимок (метки внутри файла отличаются)"
					break
				}
			}
		}
		leadRow[r] = len(pl.Rows)
		if found != "" {
			row.Status = "exists"
			row.To = found
			pl.Counts["exists"]++
			pl.Rows = append(pl.Rows, row)
			continue
		}
		// 3. копия внутри самого первоисточника
		if r.Size > 0 {
			k := fmt.Sprintf("%d|%s", r.Size, ensureQuickHash(r))
			if prev, ok := seenSrc[k]; ok {
				if pr := a.ix.Get(prev); pr != nil && ensureFullHash(pr) == ensureFullHash(r) {
					row.Status = "srcdup"
					row.Note = "копия файла " + prev
					pl.Counts["srcdup"]++
					pl.Rows = append(pl.Rows, row)
					continue
				}
			}
			seenSrc[k] = r.Path
		}
		if lead := mates[r]; lead != nil {
			if li := leadRow[lead]; pl.Rows[li].To != "" {
				row.Status = "new"
				if pl.Rows[li].Status == "nodate" {
					row.Status = "nodate"
				}
				row.Note = "вместе с " + filepath.Base(lead.Path)
				follows = append(follows, follow{len(pl.Rows), li, filepath.Ext(r.Path)})
				pl.Counts[row.Status]++
				pl.Counts["k:"+row.Kind]++
				pl.Bytes += r.Size
				pl.Rows = append(pl.Rows, row)
				continue
			}
		}
		ev, _ := eventDir(filepath.Dir(r.Path))
		rel := relPath(src, ev)
		if rel == "." {
			rel = ""
		}
		var target string
		if t.IsZero() {
			row.Status = "nodate"
			target = filepath.Join(archive, rel, noDateFolder, filepath.Base(r.Path))
		} else {
			row.Status = "new"
			name := filepath.Base(r.Path)
			if wantRename(r, t, ro) {
				folder := filepath.Base(filepath.Join(archive, rel))
				if n, ok := newNames([]nameReq{{r.Path, t, folder, r.Ext}}, ro.Mode)[r.Path]; ok {
					if ro.Mode == "foldernum" {
						n = addCounterName(folder, t, r.Ext, filepath.Join(archive, rel, dateFolders(t)), reserved)
					}
					name = n
					row.Note = "новое имя"
					pl.Counts["renamed"]++
				}
			}
			target = filepath.Join(archive, rel, dateFolders(t), name)
			pends = append(pends, pend{len(pl.Rows), t.Year(), int(t.Month()), filepath.Join(archive, rel), exts[r]})
		}
		u := uniquePair(target, exts[r], reserved)
		if u != target {
			row.Note = "имя занято, будет " + filepath.Base(u)
		}
		reserved[pathKey(u)] = true
		row.To = u
		if _, err := os.Stat(filepath.Join(archive, rel)); rel != "" && err != nil {
			if row.Note != "" {
				row.Note += "; "
			}
			row.Note += "новая папка события"
			pl.Counts["newfolder"]++
		}
		if dsrc == "дата файла" {
			pl.Counts["filedate"]++
		}
		pl.Counts[row.Status]++
		pl.Counts["k:"+row.Kind]++
		pl.Bytes += r.Size
		pl.Rows = append(pl.Rows, row)
	}
	// месяцы — только где фото много: считаем то, что уже в архиве, вместе с новыми
	if monthMin > 0 && len(pends) > 0 {
		lay := newLayout(monthMin)
		for _, r := range arcRecs {
			t, _ := r.EffectiveDate(fileDate)
			if ev, y, m, ok := fileYM(filepath.Dir(r.Path), t); ok {
				lay.add(ev, y, m)
			}
		}
		for _, p := range pends {
			lay.add(p.ev, p.y, p.m)
		}
		res := map[string]bool{}
		for _, row := range pl.Rows {
			if row.To != "" {
				res[pathKey(row.To)] = true
			}
		}
		for _, p := range pends {
			row := &pl.Rows[p.i]
			nt := filepath.Join(p.ev, lay.sub(p.ev, p.y, p.m), filepath.Base(row.To))
			if pathKey(nt) == pathKey(row.To) {
				continue
			}
			delete(res, pathKey(row.To))
			u := uniquePair(nt, p.exts, res)
			res[pathKey(u)] = true
			row.To = u
		}
	}
	taken := map[string]bool{}
	for _, f := range follows {
		u := uniqueTarget(stem(pl.Rows[f.lead].To)+f.ext, taken)
		taken[pathKey(u)] = true
		pl.Rows[f.row].To = u
	}
	sortRows(pl.Rows)
	return pl
}

// applyPlan выполняет план. Возвращает число выполненных, ошибки и путь файла операций.
func applyPlan(a *App, j *Job, pl *Plan) (int, int, string) {
	var ops []Op
	done, fails := 0, 0
	emptied := map[string]bool{}
	var todo []int
	for i, r := range pl.Rows {
		if r.To == "" {
			continue
		}
		if pl.Kind == "sort" && pl.Move && r.Status == "placed" {
			continue
		}
		if r.Status == "move" || r.Status == "nodate" || r.Status == "new" || r.Status == "rename" || (r.Status == "placed" && !pl.Move) {
			todo = append(todo, i)
		}
	}
	move := pl.Kind == "sort" && pl.Move
	logLine("НАЧАЛО", fmt.Sprintf("%s: %d файлов (%s)", map[string]string{"sort": "Раскладка по датам", "add": "Добавление нового"}[pl.Kind], len(todo), map[bool]string{true: "перемещение", false: "копирование"}[move]))
	for k, i := range todo {
		if j.Cancelled() {
			break
		}
		j.SetPhase(map[bool]string{true: "Перемещаю", false: "Копирую"}[move], k, len(todo))
		row := &pl.Rows[i]
		// перед действием проверяем, что файл на месте и цель свободна
		if _, err := os.Stat(row.From); err != nil {
			row.Status, row.Note = "error", "исходный файл пропал"
			fails++
			continue
		}
		dst := row.To
		if _, err := os.Lstat(dst); err == nil {
			dst = uniqueTarget(dst, nil)
		}
		o, err := transfer(row.From, dst, move)
		if err != nil {
			row.Status, row.Note = "error", err.Error()
			fails++
			continue
		}
		row.To = dst
		ops = append(ops, o...)
		done++
		if move {
			emptied[filepath.Dir(row.From)] = true
			if rec := a.ix.Get(row.From); rec != nil {
				a.ix.Remove(row.From)
				nr := *rec
				nr.Path = dst
				nr.Thumb = false
				a.ix.Put(&nr)
			}
		}
	}
	if move {
		removeEmptyDirs(emptied, pl.Root)
	}
	opsFile := ""
	if len(ops) > 0 {
		opsFile = saveOps(a.dataDir, pl.Kind, ops)
	}
	logLine("КОНЕЦ", fmt.Sprintf("выполнено %d, ошибок %d", done, fails))
	a.ix.Save()
	return done, fails, opsFile
}

// undoLast отменяет последнюю раскладку (перемещение) или добавление (копии — в корзину).
func undoLast(a *App, j *Job, kind string) (string, error) {
	file, ops := lastOps(a.dataDir, kind)
	if file == "" || len(ops) == 0 {
		return "", fmt.Errorf("нечего отменять")
	}
	logLine("ОТМЕНА", "по файлу "+file)
	back, skip := 0, 0
	emptied := map[string]bool{}
	var trash []string
	for i := len(ops) - 1; i >= 0; i-- {
		o := ops[i]
		j.SetPhase("Отменяю", len(ops)-1-i, len(ops))
		switch o.Action {
		case "move":
			if _, err := os.Stat(o.To); err != nil {
				skip++
				continue
			}
			if _, err := os.Lstat(o.From); err == nil {
				skip++
				logLine("ПРОПУЩЕНО", "занято место "+o.From)
				continue
			}
			if err := moveFile(o.To, o.From); err != nil {
				skip++
				logLine("ОШИБКА", err.Error())
				continue
			}
			logLine("ВОЗВРАЩЕНО", o.To+"  →  "+o.From)
			emptied[filepath.Dir(o.To)] = true
			back++
		case "copy":
			if _, err := os.Stat(o.To); err == nil {
				trash = append(trash, o.To)
			}
		}
	}
	if len(trash) > 0 {
		var root string
		if a.settings.Archive != "" {
			root = a.settings.Archive
		}
		del, _ := recycleRaw(trash, root)
		back += del
	}
	for d := range emptied {
		root := a.settings.Archive
		if root == "" {
			root = filepath.Dir(d)
		}
		removeEmptyDirs(map[string]bool{d: true}, root)
	}
	os.Rename(file, strings.TrimSuffix(file, ".json")+".отменено")
	return fmt.Sprintf("Отменено: %d, пропущено: %d", back, skip), nil
}

func recycleRaw(paths []string, root string) (int, map[string]string) {
	errs, _ := recycle(paths, root)
	n := 0
	for _, p := range paths {
		if _, bad := errs[p]; !bad {
			n++
			logLine("В КОРЗИНУ", p)
		}
	}
	return n, errs
}

// ---------- переименование ----------

type renameOpts struct {
	Mode string // none | date | datefolder | foldernum
	All  bool   // false — только длинные/непонятные имена
}

var hexRunRe = regexp.MustCompile(`[0-9a-fA-F]{16,}`)

// uglyName: длинное или «машинное» имя (хэш из мессенджера, соцсети и т.п.).
func uglyName(p string) bool {
	base := strings.TrimSuffix(filepath.Base(p), filepath.Ext(p))
	return len([]rune(base)) > 28 || hexRunRe.MatchString(base)
}

type nameReq struct {
	path   string
	t      time.Time
	folder string
	ext    string
}

// newNames: новые имена (без папки) для файлов, которые нужно переименовать.
func newNames(reqs []nameReq, mode string) map[string]string {
	out := map[string]string{}
	switch mode {
	case "date", "datefolder":
		for _, q := range reqs {
			n := q.t.Format("2006-01-02 15-04-05")
			if mode == "datefolder" && q.folder != "" {
				n += " " + q.folder
			}
			out[q.path] = n + q.ext
		}
	case "foldernum":
		groups := map[string][]nameReq{}
		for _, q := range reqs {
			k := q.folder + "|" + q.t.Format("2006-01-02")
			groups[k] = append(groups[k], q)
		}
		for _, g := range groups {
			sort.Slice(g, func(i, j int) bool {
				if !g[i].t.Equal(g[j].t) {
					return g[i].t.Before(g[j].t)
				}
				return g[i].path < g[j].path
			})
			for i, q := range g {
				n := q.t.Format("2006-01-02") + fmt.Sprintf(" %03d", i+1)
				if q.folder != "" {
					n = q.folder + " " + n
				}
				out[q.path] = n + q.ext
			}
		}
	}
	return out
}

func wantRename(r *Rec, t time.Time, o renameOpts) bool {
	if o.Mode == "" || o.Mode == "none" || t.IsZero() {
		return false
	}
	return o.All || uglyName(r.Path)
}

// addCounterName: следующий свободный номер «Папка ГГГГ-ММ-ДД 001» в папке архива.
func addCounterName(folder string, t time.Time, ext, dir string, reserved map[string]bool) string {
	for i := 1; i < 100000; i++ {
		n := fmt.Sprintf("%s %s %03d%s", folder, t.Format("2006-01-02"), i, ext)
		p := filepath.Join(dir, n)
		if reserved[pathKey(p)] {
			continue
		}
		if _, err := os.Lstat(p); err == nil {
			continue
		}
		return n
	}
	return folder + ext
}
