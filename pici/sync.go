package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// ---------- «Сверка архивов»: главный (А) → копия (Б) ----------
//
// Копия становится такой же, как главный: чего нет — дописывается, что лежит не там — перекладывается
// (как в главном), лишнее — в корзину. Сравнение по содержимому; файлы с тем же путём, размером и
// временем изменения считаются одинаковыми без чтения.

func relKey(root, p string) string { return pathKey(relPath(root, p)) }

func sameTime(a, b *Rec) bool {
	d := a.MTime - b.MTime
	if d < 0 {
		d = -d
	}
	return d <= int64(2*time.Second)
}

func planMirror(j *Job, ix *Index, A, B string, aRecs, bRecs []*Rec) *Plan {
	pl := &Plan{Kind: "sync", Root: A, Dest: B, Move: true, Counts: map[string]int{}, Created: time.Now()}
	bByRel := map[string]*Rec{}
	for _, r := range bRecs {
		bByRel[relKey(B, r.Path)] = r
	}
	usedA := map[*Rec]bool{}
	usedB := map[*Rec]bool{}
	// 1. тот же путь, размер и время — одинаковые без чтения
	for _, r := range aRecs {
		if b := bByRel[relKey(A, r.Path)]; b != nil && b.Size == r.Size && sameTime(r, b) {
			usedA[r], usedB[b] = true, true
			pl.Counts["same"]++
		}
	}
	// 2. остальные: по содержимому (хэш только там, где размеры совпадают)
	var restA, restB []*Rec
	for _, r := range aRecs {
		if !usedA[r] {
			restA = append(restA, r)
		}
	}
	for _, r := range bRecs {
		if !usedB[r] {
			restB = append(restB, r)
		}
	}
	sizeA := map[int64]bool{}
	sizeB := map[int64]bool{}
	for _, r := range restA {
		sizeA[r.Size] = true
	}
	for _, r := range restB {
		sizeB[r.Size] = true
	}
	var need []*Rec
	for _, r := range restA {
		if sizeB[r.Size] {
			need = append(need, r)
		}
	}
	for _, r := range restB {
		if sizeA[r.Size] {
			need = append(need, r)
		}
	}
	// 2а. быстрое сравнение: начало и конец файла (по 64 КБ) — читается мало, идёт в 4 потока
	chunked(need, j, ix, "Быстро сравниваю начало и конец файлов", 4, func(r *Rec) { ensureQuickHash(r) })
	if j.Cancelled() {
		return pl
	}
	qk := func(r *Rec) string { return fmt.Sprintf("%d|%s", r.Size, r.QHash) }
	// тот же путь, размер и совпали начало и конец — тот же файл (менялось только время), полностью не читаем
	for _, r := range restA {
		if !sizeB[r.Size] || r.QHash == "" {
			continue
		}
		if b := bByRel[relKey(A, r.Path)]; b != nil && !usedB[b] && b.Size == r.Size && b.QHash == r.QHash {
			usedA[r], usedB[b] = true, true
			pl.Counts["same"]++
		}
	}
	restA, restB = restA[:0:0], restB[:0:0]
	for _, r := range aRecs {
		if !usedA[r] {
			restA = append(restA, r)
		}
	}
	for _, r := range bRecs {
		if !usedB[r] {
			restB = append(restB, r)
		}
	}
	// 2б. полное чтение — только где начало и конец совпали с файлом на другой стороне (переложенные)
	qa, qb := map[string]bool{}, map[string]bool{}
	for _, r := range restA {
		if r.QHash != "" {
			qa[qk(r)] = true
		}
	}
	for _, r := range restB {
		if r.QHash != "" {
			qb[qk(r)] = true
		}
	}
	var full []*Rec
	for _, r := range restA {
		if r.QHash != "" && qb[qk(r)] {
			full = append(full, r)
		}
	}
	for _, r := range restB {
		if r.QHash != "" && qa[qk(r)] {
			full = append(full, r)
		}
	}
	chunked(full, j, ix, "Сравниваю содержимое переложенных файлов", 3, func(r *Rec) { ensureFullHashJ(r, j) })
	if j.Cancelled() {
		return pl
	}
	key := func(r *Rec) string {
		if r.FHash == "" {
			return fmt.Sprintf("u|%s", r.Path) // уникальный — пары не будет
		}
		return fmt.Sprintf("%d|%s", r.Size, r.FHash)
	}
	byKeyB := map[string][]*Rec{}
	for _, r := range restB {
		if sizeA[r.Size] {
			byKeyB[key(r)] = append(byKeyB[key(r)], r)
		}
	}
	add := func(row PlanRow) {
		pl.Counts[row.Status]++
		pl.Rows = append(pl.Rows, row)
	}
	// пары: сначала тот же путь (содержимое то же, время другое), потом перекладывание
	var unpairedA []*Rec
	for _, r := range restA {
		if !sizeB[r.Size] {
			unpairedA = append(unpairedA, r)
			continue
		}
		k := key(r)
		cands := byKeyB[k]
		want := relKey(A, r.Path)
		idx := -1
		for i, b := range cands {
			if relKey(B, b.Path) == want {
				idx = i
				break
			}
		}
		if idx >= 0 {
			usedB[cands[idx]] = true
			byKeyB[k] = append(cands[:idx], cands[idx+1:]...)
			pl.Counts["same"]++
			continue
		}
		unpairedA = append(unpairedA, r)
	}
	var copies []*Rec
	for _, r := range unpairedA {
		k := key(r)
		if cands := byKeyB[k]; sizeB[r.Size] && len(cands) > 0 {
			b := cands[0]
			byKeyB[k] = cands[1:]
			usedB[b] = true
			add(PlanRow{From: b.Path, To: filepath.Join(B, relPath(A, r.Path)), Status: "smove", Kind: kindName(r), Size: r.Size, Note: "в копии лежит в другой папке"})
			continue
		}
		copies = append(copies, r)
	}
	// лишнее в копии
	for _, b := range bRecs {
		if !usedB[b] {
			add(PlanRow{From: b.Path, Status: "sdel", Kind: kindName(b), Size: b.Size, Note: "в главном нет"})
		}
	}
	for _, r := range copies {
		note := ""
		if b := bByRel[relKey(A, r.Path)]; b != nil {
			note = "в копии файл с этим именем другой — старый уйдёт в корзину"
		}
		add(PlanRow{From: r.Path, To: filepath.Join(B, relPath(A, r.Path)), Status: "scopy", Kind: kindName(r), Size: r.Size, Note: note})
		pl.Bytes += r.Size
	}
	order := map[string]int{"scopy": 0, "smove": 1, "sdel": 2}
	sort.SliceStable(pl.Rows, func(i, k int) bool {
		if order[pl.Rows[i].Status] != order[pl.Rows[k].Status] {
			return order[pl.Rows[i].Status] < order[pl.Rows[k].Status]
		}
		return pl.Rows[i].From < pl.Rows[k].From
	})
	pl.Counts["total"] = len(bRecs)
	return pl
}

// tooManyDeletes: защита от ошибки (не тот диск, пустая папка и т.п.).
func tooManyDeletes(pl *Plan) bool {
	d := pl.Counts["sdel"]
	return d > 50 && d*5 > pl.Counts["total"]
}

// applyMirror: сначала лишнее в корзину, потом перекладывание (в два шага), потом дописывание.
func applyMirror(a *App, j *Job, pl *Plan, allowDeletes bool) (int, int) {
	A, B := pl.Root, pl.Dest
	done, fails := 0, 0
	logLine("НАЧАЛО", fmt.Sprintf("Сверка архивов: главный %s → копия %s", A, B))
	var dels []string
	for _, r := range pl.Rows {
		if r.Status == "sdel" {
			dels = append(dels, r.From)
		}
	}
	emptied := map[string]bool{}
	if len(dels) > 0 && allowDeletes {
		for i := 0; i < len(dels); i += 20 {
			if j.Cancelled() {
				break
			}
			j.SetPhase("Лишнее из копии — в корзину", i, len(dels))
			del, f := toTrash(dels[i:min(len(dels), i+20)], B)
			done += len(del)
			fails += len(f)
			for _, p := range del {
				emptied[filepath.Dir(p)] = true
				a.ix.Remove(p)
			}
		}
	} else if len(dels) > 0 {
		logLine("ПРОПУЩЕНО", fmt.Sprintf("удаление %d файлов из копии отложено: по расписанию ничего не удаляется, нужно подтверждение в программе", len(dels)))
	}
	// перекладывание: шаг 1 — во временные имена, шаг 2 — на место
	type mv struct{ tmp, to string }
	var moves []mv
	k := 0
	for _, r := range pl.Rows {
		if r.Status != "smove" || j.Cancelled() {
			continue
		}
		j.SetPhase("Перекладываю в копии как в главном", k, pl.Counts["smove"])
		k++
		tmp := r.From + ".fu-move"
		if err := moveFile(r.From, tmp); err != nil {
			fails++
			logLine("ОШИБКА", r.From+": "+err.Error())
			continue
		}
		emptied[filepath.Dir(r.From)] = true
		a.ix.Remove(r.From)
		// спутники переезжают сразу на новое место
		for _, s := range sidecars(r.From) {
			t := sidecarTarget(r.From, s, r.To)
			if _, err := os.Lstat(t); err != nil {
				if moveFile(s, t) == nil {
					logLine("ПЕРЕМЕЩЕНО", s+"  →  "+t)
				}
			}
		}
		moves = append(moves, mv{tmp, r.To})
	}
	for _, m := range moves {
		dst := m.to
		if _, err := os.Lstat(dst); err == nil {
			dst = uniqueTarget(dst, nil)
		}
		if err := moveFile(m.tmp, dst); err != nil {
			fails++
			logLine("ОШИБКА", m.tmp+": "+err.Error())
			continue
		}
		logLine("ПЕРЕМЕЩЕНО", strings.TrimSuffix(m.tmp, ".fu-move")+"  →  "+dst+"  (копия)")
		done++
	}
	// дописывание
	k = 0
	for _, r := range pl.Rows {
		if r.Status != "scopy" || j.Cancelled() {
			continue
		}
		j.SetPhase("Дописываю в копию", k, pl.Counts["scopy"])
		k++
		if _, err := os.Lstat(r.To); err == nil {
			// файл с тем же именем, но другим содержимым — старый в корзину
			if _, f := toTrash([]string{r.To}, B); len(f) > 0 {
				fails++
				continue
			}
		}
		if _, err := transfer(r.From, r.To, false); err != nil {
			fails++
			continue
		}
		done++
	}
	removeEmptyDirs(emptied, B)
	logLine("КОНЕЦ", fmt.Sprintf("сверка: выполнено %d, ошибок %d", done, fails))
	a.ix.Save()
	return done, fails
}

// ---------- запуск по расписанию ----------

type SyncStatus struct {
	Time    string `json:"time"`
	OK      bool   `json:"ok"`
	Message string `json:"message"`
	Auto    bool   `json:"auto"`
}

func saveSyncStatus(dataDir string, st SyncStatus) {
	b, _ := json.MarshalIndent(st, "", " ")
	os.WriteFile(filepath.Join(dataDir, "сверка.json"), b, 0o644)
}

func loadSyncStatus(dataDir string) *SyncStatus {
	b, err := os.ReadFile(filepath.Join(dataDir, "сверка.json"))
	if err != nil {
		return nil
	}
	var st SyncStatus
	if json.Unmarshal(b, &st) != nil {
		return nil
	}
	return &st
}

func dirOK(p string) bool {
	if p == "" {
		return false
	}
	st, err := os.Stat(p)
	return err == nil && st.IsDir()
}

func (a *App) noteSync(done int) {
	if done > 0 {
		a.hist.Note(histSync, "Сверка с копией", done, "Сверку программа не отменяет: главный архив она не меняла, а убранное из копии лежит в Корзине")
	}
}

// runMirror — общая часть для кнопки и расписания.
func runMirror(a *App, j *Job, A, B string) (*Plan, error) {
	if !dirOK(A) {
		return nil, fmt.Errorf("главный архив недоступен: %s", A)
	}
	if !dirOK(B) {
		return nil, fmt.Errorf("копия недоступна (диск или сервер не подключён?): %s", B)
	}
	if isUnder(A, B) || isUnder(B, A) {
		return nil, fmt.Errorf("главный архив и копия не должны лежать друг в друге")
	}
	j.SetSteps(4) // главный, копия, быстрое сравнение, полное
	j.NextStage()
	aRecs, unreadA, err := walkMediaUnread(a.ix, A, nil, j)
	if err != nil {
		return nil, err
	}
	for i, p := range unreadA {
		if i == 50 {
			logLine("НЕ ПРОЧИТАНО", fmt.Sprintf("… и ещё %d", len(unreadA)-i))
			break
		}
		logLine("НЕ ПРОЧИТАНО", "главный архив: "+p)
	}
	if len(aRecs) == 0 {
		if len(unreadA) > 0 {
			return nil, fmt.Errorf("главный архив не читается (%s) — сверка остановлена, копия не тронута", unreadA[0])
		}
		return nil, fmt.Errorf("в главном архиве не найдено ни одного фото — сверка остановлена, чтобы не очистить копию")
	}
	j.NextStage()
	bRecs, err := walkMedia(a.ix, B, nil, j)
	if err != nil {
		return nil, err
	}
	// То, что в главном архиве не прочиталось, нельзя считать удалённым: если в копии под такой
	// папкой что-то лежит, сверка останавливается и копию не трогает.
	if bad, n := unreadCovered(A, B, unreadA, bRecs); n > 0 {
		more := ""
		if len(unreadA) > 1 {
			more = fmt.Sprintf(" (всего не прочитано: %d, список в журнале)", len(unreadA))
		}
		return nil, fmt.Errorf("в главном архиве не удалось прочитать: %s%s. В копии на этом месте лежит файлов: %d. "+
			"Сверка остановлена, копия не тронута. Проверьте диск или доступ к папке и запустите сверку снова", bad, more, n)
	}
	pl := planMirror(j, a.ix, A, B, aRecs, bRecs)
	if j.Cancelled() {
		return nil, errCancelled
	}
	pl.Unread = len(unreadA)
	a.ix.Save()
	return pl, nil
}

// unreadCovered: сколько файлов копии лежит там, где главный архив прочитать не удалось.
// Возвращает первую такую папку (или файл) главного архива и число файлов копии под всеми ними.
func unreadCovered(A, B string, unreadA []string, bRecs []*Rec) (string, int) {
	first, n := "", 0
	for _, b := range bRecs {
		for _, u := range unreadA {
			if isUnder(b.Path, filepath.Join(B, relPath(A, u))) {
				if first == "" {
					first = u
				}
				n++
				break
			}
		}
	}
	return first, n
}

// runScheduledSync — запуск «ФОТО-укладчик.exe --sync» из Планировщика Windows, без окна.
func runScheduledSync(dataDir string) {
	logDir = filepath.Join(dataDir, "журналы") // журнал ведётся и без окна программы
	s := loadSettings(dataDir)
	a := &App{dataDir: dataDir, marks: map[string]bool{}, settings: s, hist: openHistory(dataDir)}
	a.ix = newIndex(dataDir)
	now := time.Now().Format("02.01.2006 15:04")
	j := &Job{}
	pl, err := runMirror(a, j, s.SyncA, s.SyncB)
	if err != nil {
		logLine("СВЕРКА", "по расписанию не выполнена: "+err.Error())
		saveSyncStatus(dataDir, SyncStatus{Time: now, OK: false, Message: err.Error(), Auto: true})
		return
	}
	if err := spaceError(pl); err != nil {
		logLine("СВЕРКА", "по расписанию не выполнена: "+err.Error())
		saveSyncStatus(dataDir, SyncStatus{Time: now, OK: false, Message: err.Error(), Auto: true})
		return
	}
	// По расписанию, без человека, из копии ничего не удаляется: лишнее ждёт подтверждения в программе.
	done, fails := applyMirror(a, j, pl, false)
	a.noteSync(done)
	extra := pl.Counts["sdel"]
	msg := fmt.Sprintf("дописано %d, переложено %d", pl.Counts["scopy"], pl.Counts["smove"])
	if extra > 0 {
		msg += fmt.Sprintf("; лишних файлов в копии: %d — они не тронуты. Нажмите «Сверить» и подтвердите удаление сами", extra)
	}
	if pl.Unread > 0 {
		msg += fmt.Sprintf("; не прочитано папок в главном архиве: %d (см. журнал)", pl.Unread)
	}
	if fails > 0 {
		msg += fmt.Sprintf("; ошибок %d (см. журнал)", fails)
	}
	saveSyncStatus(dataDir, SyncStatus{Time: now, OK: fails == 0 && extra == 0 && pl.Unread == 0, Message: msg, Auto: true})
}
