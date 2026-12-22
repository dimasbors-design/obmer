package main

// Проверки исправлений по ревизии 1.16 (пункты 1, 2, 3, 4, 22).
// Запуск: go test . (на Windows проверки с правами доступа пропускаются).

import (
	"image"
	"image/color"
	"image/png"
	"math/rand"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"testing"
	"time"
)

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func writeText(t *testing.T, p, s string) {
	t.Helper()
	must(t, os.MkdirAll(filepath.Dir(p), 0o755))
	must(t, os.WriteFile(p, []byte(s), 0o644))
}

func readText(t *testing.T, p string) string {
	t.Helper()
	b, err := os.ReadFile(p)
	must(t, err)
	return string(b)
}

// ls — все файлы под dir, пути относительные.
func ls(dir string) []string {
	var out []string
	filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			r, _ := filepath.Rel(dir, p)
			out = append(out, filepath.ToSlash(r))
		}
		return nil
	})
	sort.Strings(out)
	return out
}

// docPage — «скан документа»: белый лист со строками текста; seed задаёт содержимое.
func docPage(seed int64) *image.Gray {
	r := rand.New(rand.NewSource(seed))
	img := image.NewGray(image.Rect(0, 0, 1000, 1400))
	for i := range img.Pix {
		img.Pix[i] = 250
	}
	for y := 120; y < 1300; y += 34 {
		x := 90
		end := 600 + r.Intn(310)
		if r.Intn(7) == 0 {
			end = 200 + r.Intn(300)
		}
		for x < end {
			w := 6 + r.Intn(40)
			for yy := y; yy < y+14; yy++ {
				for xx := x; xx < x+w && xx < 1000; xx++ {
					if r.Intn(3) > 0 {
						img.SetGray(xx, yy, color.Gray{40})
					}
				}
			}
			x += w + 10
		}
	}
	return img
}

func savePNG(t *testing.T, p string, img image.Image) {
	t.Helper()
	must(t, os.MkdirAll(filepath.Dir(p), 0o755))
	f, err := os.Create(p)
	must(t, err)
	must(t, png.Encode(f, img))
	must(t, f.Close())
}

func writePNG(t *testing.T, p string, seed int64) { savePNG(t, p, docPage(seed)) }

func needPermissions(t *testing.T) {
	t.Helper()
	if runtime.GOOS == "windows" || os.Getuid() == 0 {
		t.Skip("проверка с правами доступа: нужен обычный пользователь не на Windows")
	}
}

// ---------- пункт 1: папка главного архива не читается ----------

func mirrorPair(t *testing.T) (A, B, data string, a *App) {
	d := t.TempDir()
	A, B, data = filepath.Join(d, "A"), filepath.Join(d, "B"), filepath.Join(d, "data")
	must(t, os.MkdirAll(data, 0o755))
	for _, root := range []string{A, B} {
		writePNG(t, filepath.Join(root, "Семья", "2020", "a.png"), 1)
		writePNG(t, filepath.Join(root, "Семья", "2021", "b.png"), 2)
		writePNG(t, filepath.Join(root, "Отпуск", "2022", "c.png"), 3)
		writePNG(t, filepath.Join(root, "Отпуск", "2022", "d.png"), 4)
	}
	a = &App{dataDir: data, marks: map[string]bool{}}
	a.ix = newIndex(data)
	return
}

// Папка в главном архиве перестала читаться, а в копии она есть: сверка обязана остановиться.
func TestMirrorStopsWhenMainFolderUnreadable(t *testing.T) {
	needPermissions(t)
	A, B, _, a := mirrorPair(t)
	before := ls(B)
	must(t, os.Chmod(filepath.Join(A, "Отпуск"), 0o000))
	defer os.Chmod(filepath.Join(A, "Отпуск"), 0o755)
	pl, err := runMirror(a, &Job{}, A, B)
	if err == nil {
		t.Fatalf("сверка не остановилась, план: %v", pl.Counts)
	}
	if !strings.Contains(err.Error(), "Отпуск") || !strings.Contains(err.Error(), "копия не тронута") {
		t.Errorf("непонятное сообщение: %v", err)
	}
	if after := ls(B); strings.Join(after, "|") != strings.Join(before, "|") {
		t.Errorf("копия изменилась: было %v, стало %v", before, after)
	}
}

// Непрочитанная папка, которой в копии нет, сверку не останавливает, но попадает в отчёт.
func TestMirrorGoesOnWhenUnreadableFolderIsNotInCopy(t *testing.T) {
	needPermissions(t)
	A, B, _, a := mirrorPair(t)
	writePNG(t, filepath.Join(A, "Служебная", "x.png"), 9)
	must(t, os.Chmod(filepath.Join(A, "Служебная"), 0o000))
	defer os.Chmod(filepath.Join(A, "Служебная"), 0o755)
	pl, err := runMirror(a, &Job{}, A, B)
	must(t, err)
	if pl.Unread != 1 || pl.Counts["sdel"] != 0 {
		t.Errorf("ожидалось: не прочитано 1, удалений 0; получено: не прочитано %d, план %v", pl.Unread, pl.Counts)
	}
}

// Ручная сверка (человек нажал «Выполнить») по-прежнему убирает лишнее из копии.
func TestManualSyncStillRemovesExtra(t *testing.T) {
	A, B, _, a := mirrorPair(t)
	extra := filepath.Join(B, "Семья", "2020", "extra.png")
	writePNG(t, extra, 5)
	pl, err := runMirror(a, &Job{}, A, B)
	must(t, err)
	if pl.Counts["sdel"] != 1 || pl.Unread != 0 {
		t.Fatalf("план: %v, не прочитано %d", pl.Counts, pl.Unread)
	}
	if _, fails := applyMirror(a, &Job{}, pl, true); fails != 0 {
		t.Errorf("ошибок: %d", fails)
	}
	if _, err := os.Stat(extra); err == nil {
		t.Errorf("лишний файл остался в копии")
	}
}

func TestUnreadCovered(t *testing.T) {
	A, B := filepath.Join("x", "A"), filepath.Join("x", "B")
	b := []*Rec{
		{Path: filepath.Join(B, "Отпуск", "2022", "c.png")},
		{Path: filepath.Join(B, "Отпуск", "2022", "d.png")},
		{Path: filepath.Join(B, "Отпуск 2", "e.png")},
		{Path: filepath.Join(B, "Семья", "a.png")},
	}
	if first, n := unreadCovered(A, B, []string{filepath.Join(A, "Отпуск")}, b); n != 2 || first != filepath.Join(A, "Отпуск") {
		t.Errorf("папка: получено %q, %d", first, n)
	}
	if _, n := unreadCovered(A, B, []string{filepath.Join(A, "Семья", "a.png")}, b); n != 1 {
		t.Errorf("файл: получено %d", n)
	}
	if _, n := unreadCovered(A, B, []string{filepath.Join(A, "Нет такой")}, b); n != 0 {
		t.Errorf("папки нет в копии: получено %d", n)
	}
	if _, n := unreadCovered(A, B, []string{A}, b); n != 4 {
		t.Errorf("корень: получено %d", n)
	}
	if _, n := unreadCovered(A, B, nil, b); n != 0 {
		t.Errorf("всё прочитано: получено %d", n)
	}
}

// ---------- пункты 2 и 3: сверка по расписанию ----------

func TestScheduledSyncDeletesNothingAndWritesJournal(t *testing.T) {
	d := t.TempDir()
	A, B, data := filepath.Join(d, "A"), filepath.Join(d, "B"), filepath.Join(d, "data")
	writePNG(t, filepath.Join(A, "2020", "a.png"), 1)
	writePNG(t, filepath.Join(A, "2020", "new.png"), 3)
	writePNG(t, filepath.Join(B, "2020", "a.png"), 1)
	writePNG(t, filepath.Join(B, "2020", "extra.png"), 2)
	must(t, os.MkdirAll(data, 0o755))
	saveSettings(data, Settings{SyncA: A, SyncB: B})
	defer func(old string) { logDir = old }(logDir)
	logDir = ""
	runScheduledSync(data)
	got := strings.Join(ls(B), "|")
	if got != "2020/a.png|2020/extra.png|2020/new.png" {
		t.Errorf("в копии должно быть: старый файл, лишний файл (не тронут) и дописанный; получено: %s", got)
	}
	st := loadSyncStatus(data)
	if st == nil || st.OK || !strings.Contains(st.Message, "лишних файлов в копии: 1") || !strings.Contains(st.Message, "дописано 1") {
		t.Errorf("статус: %+v", st)
	}
	logs := ls(filepath.Join(data, "журналы"))
	if len(logs) != 1 {
		t.Fatalf("журнал не записан: %v", logs)
	}
	text := readText(t, filepath.Join(data, "журналы", logs[0]))
	for _, want := range []string{"Сверка архивов", "ПРОПУЩЕНО", "new.png"} {
		if !strings.Contains(text, want) {
			t.Errorf("в журнале нет «%s»:\n%s", want, text)
		}
	}
}

// Когда лишнего нет, сверка по расписанию заканчивается без замечаний.
func TestScheduledSyncCleanRun(t *testing.T) {
	d := t.TempDir()
	A, B, data := filepath.Join(d, "A"), filepath.Join(d, "B"), filepath.Join(d, "data")
	writePNG(t, filepath.Join(A, "2020", "a.png"), 1)
	must(t, os.MkdirAll(B, 0o755))
	must(t, os.MkdirAll(data, 0o755))
	saveSettings(data, Settings{SyncA: A, SyncB: B})
	defer func(old string) { logDir = old }(logDir)
	runScheduledSync(data)
	if st := loadSyncStatus(data); st == nil || !st.OK {
		t.Errorf("статус: %+v", st)
	}
	if got := strings.Join(ls(B), "|"); got != "2020/a.png" {
		t.Errorf("копия: %s", got)
	}
}

// ---------- пункт 4: похожие сами не отмечаются ----------

func TestSimilarAreNotAutoMarked(t *testing.T) {
	d := t.TempDir()
	arc, data := filepath.Join(d, "Архив"), filepath.Join(d, "data")
	must(t, os.MkdirAll(data, 0o755))
	savePNG(t, filepath.Join(arc, "Сканы", "договор без подписи.png"), docPage(1))
	signed := docPage(1)
	for y := 1180; y < 1260; y++ { // подпись и печать внизу
		for x := 560; x < 860; x++ {
			if (x+y)%3 == 0 || (x-560)*(x-560)+(y-1220)*(y-1220) < 1500 {
				signed.SetGray(x, y, color.Gray{60})
			}
		}
	}
	savePNG(t, filepath.Join(arc, "Сканы", "договор с подписью.png"), signed)
	sum := docPage(1)
	for y := 460; y < 474; y++ { // другая сумма в одной строке
		for x := 500; x < 640; x++ {
			sum.SetGray(x, y, color.Gray{250})
		}
		for x := 500; x < 560; x++ {
			sum.SetGray(x, y, color.Gray{40})
		}
	}
	savePNG(t, filepath.Join(arc, "Сканы", "договор другая сумма.png"), sum)
	// и одна точная копия — она отмечаться должна
	savePNG(t, filepath.Join(arc, "Фото", "кадр.png"), docPage(7))
	savePNG(t, filepath.Join(arc, "Фото", "кадр копия.png"), docPage(7))
	ix := newIndex(data)
	recs, err := walkMedia(ix, arc, nil, nil)
	must(t, err)
	for _, r := range recs {
		readMeta(r)
		analyze(r, data)
		ensureFullHash(r)
	}
	c := ruleCtx{root: arc, prio: map[string]int{}, rule: "quality"}
	res := findDupes(arc, recs, c)
	if len(res.Similar) != 1 || len(res.Exact) != 1 {
		t.Fatalf("ожидалась 1 группа похожих и 1 точная; получено похожих %d, точных %d", len(res.Similar), len(res.Exact))
	}
	marks := autoMarks(res, c)
	if len(marks) != 1 {
		t.Fatalf("должна быть отмечена только одна точная копия; отмечено: %v", marks)
	}
	for p := range marks {
		if !strings.Contains(p, "кадр") {
			t.Errorf("отмечен файл из группы похожих: %s", p)
		}
	}
}

// ---------- пункт 22: «Разложить на этом ПК» ----------

func TestRestoreKeepsFilesOnThisPC(t *testing.T) {
	d := t.TempDir()
	src, dst := filepath.Join(d, "Переезд", "Папки", "Документы"), filepath.Join(d, "Documents")
	old := time.Now().Add(-240 * time.Hour)
	stick := func(name, text string) {
		writeText(t, filepath.Join(src, name), text)
		must(t, os.Chtimes(filepath.Join(src, name), old, old))
	}
	stick("план.txt", "старая версия с флешки")
	stick("новый.txt", "этого файла на компьютере нет")
	stick("тот же.txt", "одинаковое содержимое")
	stick(filepath.Join("Сметы", "смета.txt"), "смета с флешки")
	writeText(t, filepath.Join(dst, "план.txt"), "НОВАЯ версия, неделя работы на новом ПК")
	writeText(t, filepath.Join(dst, "тот же.txt"), "одинаковое содержимое")
	older := old.Add(-time.Hour) // на компьютере тот же файл, но дата старше
	must(t, os.Chtimes(filepath.Join(dst, "тот же.txt"), older, older))

	var m moveJob
	ok, fail, kept := m.copyTree(src, dst, true)
	if fail != 0 || kept != 1 || ok != 4 {
		t.Errorf("первый проход: ok=%d fail=%d kept=%d", ok, fail, kept)
	}
	if got := readText(t, filepath.Join(dst, "план.txt")); got != "НОВАЯ версия, неделя работы на новом ПК" {
		t.Errorf("файл на компьютере затёрт: %q", got)
	}
	if got := readText(t, filepath.Join(dst, "план (из переезда).txt")); got != "старая версия с флешки" {
		t.Errorf("версия с флешки рядом: %q", got)
	}
	want := "Сметы/смета.txt|новый.txt|план (из переезда).txt|план.txt|тот же.txt"
	if got := strings.Join(ls(dst), "|"); got != want {
		t.Errorf("файлы на компьютере:\n получено %s\n ожидалось %s", got, want)
	}
	// повторная раскладка не плодит копии
	_, fail, kept = m.copyTree(src, dst, true)
	if got := strings.Join(ls(dst), "|"); got != want || fail != 0 || kept != 1 {
		t.Errorf("повторный проход: fail=%d kept=%d, файлы %s", fail, kept, got)
	}
}

// Сбор на флешку работает по-старому: свежая версия с компьютера заменяет старую на флешке.
func TestCollectStillRefreshesStick(t *testing.T) {
	d := t.TempDir()
	pc, stick := filepath.Join(d, "Documents"), filepath.Join(d, "Переезд", "Папки", "Документы")
	writeText(t, filepath.Join(stick, "план.txt"), "вчерашний сбор")
	old := time.Now().Add(-24 * time.Hour)
	must(t, os.Chtimes(filepath.Join(stick, "план.txt"), old, old))
	writeText(t, filepath.Join(pc, "план.txt"), "сегодняшняя версия")
	var m moveJob
	if _, fail, kept := m.copyTree(pc, stick, false); fail != 0 || kept != 0 {
		t.Errorf("fail=%d kept=%d", fail, kept)
	}
	if got := strings.Join(ls(stick), "|"); got != "план.txt" || readText(t, filepath.Join(stick, "план.txt")) != "сегодняшняя версия" {
		t.Errorf("флешка: %s", got)
	}
}

func TestSideName(t *testing.T) {
	for in, want := range map[string]string{
		filepath.Join("d", "план.txt"):       filepath.Join("d", "план (из переезда).txt"),
		filepath.Join("d", "архив.tar.gz"):   filepath.Join("d", "архив.tar (из переезда).gz"),
		filepath.Join("d", "без расширения"): filepath.Join("d", "без расширения (из переезда)"),
		filepath.Join("d", ".настройки"):     filepath.Join("d", ".настройки (из переезда)"),
	} {
		if got := sideName(in); got != want {
			t.Errorf("%s → %s, ожидалось %s", in, got, want)
		}
	}
}
