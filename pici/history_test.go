package main

// Проверки партии 2 (пункты 10–13 и 17 из списка предложений 23.12).

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func waitJob(t *testing.T, a *App) JobView {
	t.Helper()
	for i := 0; i < 600; i++ {
		if j := a.jobs.Current(); j != nil && !j.View().Running {
			return j.View()
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("задание не закончилось")
	return JobView{}
}

// Пункт 12: программу закрыли и открыли снова — отменить можно и старое действие, и любое по списку.
func TestHistorySurvivesRestart(t *testing.T) {
	a, arc := testApp(t, "IMG_1.jpg", "IMG_2.jpg", "IMG_2.jpg.xmp", "IMG_3.jpg", "Дача/старое.jpg")
	dir := filepath.Join(arc, "Дача")
	call(t, a, "/api/boxes/move", map[string]any{"paths": []string{filepath.Join(arc, "IMG_1.jpg")}, "dir": dir})
	call(t, a, "/api/boxes/trash", map[string]any{"paths": []string{filepath.Join(arc, "IMG_2.jpg")}})
	call(t, a, "/api/boxes/move", map[string]any{"paths": []string{filepath.Join(arc, "IMG_3.jpg")}, "dir": dir})
	a.ix.Save()
	b := &App{dataDir: a.dataDir, token: "t", marks: map[string]bool{}, settings: a.settings, ix: newIndex(a.dataDir), hist: openHistory(a.dataDir)}
	items, total := b.hist.Page(0, 10)
	if total != 3 || items[0].Title != "В «Дача»" || items[1].Kind != histTrash || items[2].N != 1 {
		t.Fatalf("%d %+v", total, items)
	}
	r := call(t, b, "/api/history/undo", map[string]any{"id": items[1].ID})
	if r["error"] != nil || r["text"] != "Возвращено из Корзины: IMG_2.jpg." {
		t.Fatal(r)
	}
	wantFiles(t, arc, "IMG_2.jpg", "IMG_2.jpg.xmp", "Дача/2021/IMG_1.jpg", "Дача/2021/IMG_3.jpg", "Дача/старое.jpg")
	if r = call(t, b, "/api/history/undo", map[string]any{"id": items[1].ID}); r["error"] == nil {
		t.Fatal("одно действие отменилось дважды")
	}
	undoLast(t, b)
	undoLast(t, b)
	wantFiles(t, arc, "IMG_1.jpg", "IMG_2.jpg", "IMG_2.jpg.xmp", "IMG_3.jpg", "Дача/старое.jpg")
	if r = call(t, b, "/api/history/undo", map[string]any{}); r["error"] != "Отменять нечего" {
		t.Fatal(r)
	}
	if items, _ = openHistory(a.dataDir).Page(0, 10); !items[0].Undone || !items[1].Undone || !items[2].Undone {
		t.Fatalf("отметки об отмене не сохранились: %+v", items)
	}
}

// Программу закрыли на середине раскладки: уже перенесённое видно в истории и возвращается.
func TestHistoryAfterCrash(t *testing.T) {
	a, arc := testApp(t, "Отпуск/IMG_1.jpg", "Отпуск/IMG_2.jpg")
	rec := a.hist.Begin(histSort, "Разложено по датам")
	ops, err := transfer(filepath.Join(arc, "Отпуск", "IMG_1.jpg"), filepath.Join(arc, "Отпуск", "2021", "IMG_1.jpg"), true)
	must(t, err)
	rec.Add(ops...) // Done не вызван
	rec.f.Close()
	b := &App{dataDir: a.dataDir, token: "t", marks: map[string]bool{}, settings: a.settings, ix: newIndex(a.dataDir), hist: openHistory(a.dataDir)}
	r := call(t, b, "/api/history/undo", map[string]any{"kind": "sort"})
	if r["job"] != false {
		t.Fatal(r)
	}
	wantFiles(t, arc, "Отпуск/IMG_1.jpg", "Отпуск/IMG_2.jpg")
	if ls := dirNames(filepath.Join(arc, "Отпуск")); strings.Contains(ls, "2021") {
		t.Fatal("пустая папка года осталась:", ls)
	}
}

func dirNames(dir string) string {
	ents, _ := os.ReadDir(dir)
	var out []string
	for _, e := range ents {
		out = append(out, e.Name())
	}
	return strings.Join(out, " ")
}

// Запись прежней версии программы: действие видно в истории и отменяется.
func TestHistoryImportsOldFiles(t *testing.T) {
	a, arc := testApp(t, "Дача/2021/IMG_1.jpg")
	dir := filepath.Join(a.dataDir, "операции")
	from, to := filepath.Join(arc, "IMG_1.jpg"), filepath.Join(arc, "Дача", "2021", "IMG_1.jpg")
	esc := func(s string) string { return strings.ReplaceAll(s, `\`, `\\`) }
	writeText(t, filepath.Join(dir, "ящики_2026-12-01_10-20-30.json"), `[ {"a": "move", "f": "`+esc(from)+`", "t": "`+esc(to)+`"} ]`)
	a.hist = openHistory(a.dataDir)
	items, n := a.hist.Page(0, 5)
	if n != 1 || items[0].Title != "В «Дача»" || items[0].N != 1 || items[0].Time.Day() != 1 {
		t.Fatalf("%+v", items)
	}
	undoLast(t, a)
	wantFiles(t, arc, "IMG_1.jpg")
}

// Дальше переехавший файл не ищем наугад: просим отменить сначала более поздние действия.
func TestUndoOutOfOrder(t *testing.T) {
	a, arc := testApp(t, "IMG_1.jpg", "Дача/x.jpg", "Море/y.jpg")
	call(t, a, "/api/boxes/move", map[string]any{"paths": []string{filepath.Join(arc, "IMG_1.jpg")}, "dir": filepath.Join(arc, "Дача")})
	call(t, a, "/api/boxes/move", map[string]any{"paths": []string{filepath.Join(arc, "Дача", "2021", "IMG_1.jpg")}, "dir": filepath.Join(arc, "Море")})
	items, _ := a.hist.Page(0, 5)
	r := call(t, a, "/api/history/undo", map[string]any{"id": items[1].ID})
	if e, _ := r["error"].(string); !strings.Contains(e, "более поздние") {
		t.Fatal(r)
	}
	undoLast(t, a)
	undoLast(t, a)
	wantFiles(t, arc, "IMG_1.jpg", "Дача/x.jpg", "Море/y.jpg")
}

// Пункт 13: «Оставить всё в „Отпуск“» одной кнопкой, потом удаление и отмена удаления.
func TestDupePairsKeepAndUndo(t *testing.T) {
	a, arc := testApp(t, "Отпуск/a.jpg", "Телефон/x.jpg", "Телефон/y.jpg")
	for _, p := range []string{"Телефон/a.jpg", "Телефон/a (2).jpg"} {
		writeText(t, filepath.Join(arc, filepath.FromSlash(p)), "содержимое Отпуск/a.jpg")
	}
	writeText(t, filepath.Join(arc, "Отпуск", "x.jpg"), "содержимое Телефон/x.jpg")
	call(t, a, "/api/dupes/scan", map[string]any{})
	if j := waitJob(t, a); j.Err != "" {
		t.Fatal(j.Err)
	}
	r := call(t, a, "/api/dupes/pairs", nil)
	pairs := r["pairs"].([]any)
	if len(pairs) != 1 {
		t.Fatal(r)
	}
	p := pairs[0].(map[string]any)
	if p["groups"] != 2.0 || p["extra"] != 3.0 {
		t.Fatal(p)
	}
	for _, folder := range []string{"Телефон", "Отпуск"} {
		r = call(t, a, "/api/dupes/keep", map[string]any{"key": p["key"], "folder": folder})
		if r["count"] != 3.0 || r["allGone"] != 0.0 {
			t.Fatal(folder, r)
		}
	}
	call(t, a, "/api/dupes/delete", map[string]any{})
	if j := waitJob(t, a); j.Err != "" {
		t.Fatal(j.Err)
	}
	wantFiles(t, arc, "Отпуск/a.jpg", "Отпуск/x.jpg", "Телефон/y.jpg")
	if n := a.loadDupesNote(); n == nil || n.Extra != 0 {
		t.Fatal(n)
	}
	r = call(t, a, "/api/history/undo", map[string]any{"kind": "dupes"})
	if r["text"] != "Возвращено из Корзины: 3." {
		t.Fatal(r)
	}
	wantFiles(t, arc, "Отпуск/a.jpg", "Отпуск/x.jpg", "Телефон/a (2).jpg", "Телефон/a.jpg", "Телефон/x.jpg", "Телефон/y.jpg")
}

// noDate: у этих файлов нет даты съёмки.
func noDate(a *App, arc string, files ...string) []string {
	var out []string
	for _, f := range files {
		p := filepath.Join(arc, filepath.FromSlash(f))
		r := a.ix.Get(p)
		r.Date, r.DateSrc = 0, SrcNone
		out = append(out, p)
	}
	return out
}

// Пункт 17: без даты сами не переезжают; дату можно поставить сразу нескольким; всё отменяется.
func TestDatesInQuestion(t *testing.T) {
	a, arc := testApp(t, "Отпуск/b.jpg", "Отпуск/a.jpg", "Отпуск/a.NEF", "Отпуск/c.jpg", "Отпуск/2025/d.jpg", "Отпуск/2021/e.jpg", "f.jpg")
	ps := noDate(a, arc, "Отпуск/a.jpg", "Отпуск/b.jpg", "f.jpg")
	noDate(a, arc, "Отпуск/a.NEF")
	pl := planSort(arc, "", true, viewRecs, renameOpts{Mode: "date", All: true}, 10, false)
	for _, n := range []string{"a.jpg", "b.jpg", "a.NEF", "f.jpg"} {
		if r := rowFor(pl, n); r.Status != "ask" || r.To != "" {
			t.Fatalf("%s: %+v", n, r)
		}
	}
	if r := rowFor(pl, "c.jpg"); r.Status != "move" {
		t.Fatalf("%+v", r)
	}
	r := call(t, a, "/api/dates/list?group=mismatch", nil)
	c := r["counts"].(map[string]any)
	if c["none"] != 3.0 || c["mismatch"] != 1.0 || c["placed"] != 0.0 {
		t.Fatal(c)
	}
	all := ls(arc)
	r = call(t, a, "/api/dates/set", map[string]any{"paths": ps, "mode": "date", "date": "2019-03-03"})
	if r["done"] != 3.0 || r["failed"] != 0.0 {
		t.Fatal(r)
	}
	wantFiles(t, arc, "2019-03-03 12-00-02.jpg", "Отпуск/2019/2019-03-03 12-00-00.NEF", "Отпуск/2019/2019-03-03 12-00-00.jpg",
		"Отпуск/2019/2019-03-03 12-00-01.jpg", "Отпуск/2021/e.jpg", "Отпуск/2025/d.jpg", "Отпуск/c.jpg")
	nr := a.ix.Get(filepath.Join(arc, "Отпуск", "2019", "2019-03-03 12-00-01.jpg"))
	if d, ok := nr.DateTime(); !ok || d.Format("2006-01-02 15:04:05") != "2019-03-03 12:00:01" {
		t.Fatal(d, ok)
	}
	undoLast(t, a)
	wantFiles(t, arc, all...)
	if r := a.ix.Get(ps[0]); r == nil || r.DateSrc != SrcNone {
		t.Fatalf("после отмены дата осталась: %+v", r)
	}
	// снимок 2021 года в папке 2025: переложить по дате снимка, потом оставить как есть
	d := filepath.Join(arc, "Отпуск", "2025", "d.jpg")
	r = call(t, a, "/api/dates/set", map[string]any{"paths": []string{d}, "mode": "folder"})
	if r["done"] != 1.0 {
		t.Fatal(r)
	}
	if _, err := os.Stat(filepath.Join(arc, "Отпуск", "2021", "d.jpg")); err != nil {
		t.Fatal(ls(arc))
	}
	undoLast(t, a)
	a.ix.Get(d).Date, a.ix.Get(d).DateSrc = time.Date(2021, 7, 11, 0, 0, 0, 0, time.UTC).Unix(), SrcExif
	call(t, a, "/api/dates/set", map[string]any{"paths": []string{d}, "mode": "keep"})
	r = call(t, a, "/api/dates/list?group=mismatch", nil)
	if c := r["counts"].(map[string]any); c["mismatch"] != 0.0 {
		t.Fatal(c)
	}
	undoLast(t, a)
	r = call(t, a, "/api/dates/list?group=mismatch", nil)
	if c := r["counts"].(map[string]any); c["mismatch"] != 1.0 {
		t.Fatal(c)
	}
}

// Дата, поставленная человеком, важнее даты внутри файла; совпадающая с точностью до суток — нет.
func TestOwnNameDateWins(t *testing.T) {
	if _, ok := ownNameDate("2019-03-03 12-00-00.jpg"); !ok {
		t.Fatal("своё имя не узнано")
	}
	if _, ok := ownNameDate("IMG_20190303_120000.jpg"); ok {
		t.Fatal("имя с телефона принято за своё")
	}
	if _, ok := ownNameDate("2019-03-03 12-00-00 Отпуск (2).jpg"); !ok {
		t.Fatal("имя с папкой не узнано")
	}
}

// Пункт 11: порядок ящиков и галочка «обрабатывать» не связаны.
func TestBoxOrderIsSeparate(t *testing.T) {
	a, _ := testApp(t, "Б/1.jpg", "А/1.jpg", "В/1.jpg")
	names := func() string {
		var s []string
		for _, b := range a.boxList() {
			n := b.Name
			if !b.Box {
				n = "(" + n + ")"
			}
			s = append(s, n)
		}
		return strings.Join(s, " ")
	}
	a.settings.Order, a.settings.Excluded = []string{"В", "А", "Б"}, []string{"А"}
	if names() != "В (А) Б" {
		t.Fatal("настройки прежней версии:", names())
	}
	a.settings.Boxes, a.settings.NoBox = []string{"Б", "А"}, []string{"В"}
	if names() != "Б А (В)" {
		t.Fatal(names())
	}
	if tops, _ := a.scope(); tops["А"] || !tops["В"] {
		t.Fatal("галочка «обрабатывать» сбилась", tops)
	}
}

// Пункт 10: числа на «Обзоре» сходятся с архивом.
func TestOverview(t *testing.T) {
	a, arc := testApp(t, "IMG_1.jpg", "IMG_2.jpg", "IMG_2.NEF", "Дача/2021/3.jpg", "Дача/2025/4.jpg", "Море/клип.mp4")
	noDate(a, arc, "IMG_1.jpg")
	a.settings.NoBox, a.settings.Boxes = []string{"Море"}, []string{"Дача"}
	r := call(t, a, "/api/overview", nil)
	f, d := r["files"].(map[string]any), r["dates"].(map[string]any)
	if r["left"] != 3.0 || r["all"] != 5.0 || f["photo"] != 4.0 || f["raw"] != 1.0 || f["video"] != 1.0 || d["none"] != 1.0 || d["mismatch"] != 1.0 {
		t.Fatal(r)
	}
	if r["dupes"] != nil && r["dupes"].(map[string]any)["extra"] != nil {
		t.Fatal("дубликаты ещё не искали")
	}
}
