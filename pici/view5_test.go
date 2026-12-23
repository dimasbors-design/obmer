package main

// Проверки партии 5 (пункты 14–16, 18): уменьшенные копии разом, одно правило серий, миниатюры HEIC, RAW и видео, план по папкам.

import (
	"encoding/json"
	"image/jpeg"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"testing"
)

// frame — кадр с готовым отпечатком: первая буква имени и dh отличают картинку, sec — секунда съёмки.
func frame(name string, sec int64, dh uint64, w, h int, sharp float32) *Rec {
	return &Rec{Path: filepath.FromSlash("/а/" + name), Ext: ".jpg", Kind: KindPhoto, AnDone: true, Size: int64(w * h), W: w, H: h,
		DH: dh, DV: uint64(name[0]) * 0x9E3779B97F4A7C15, Date: 1600000000 + sec, DateSrc: SrcExif, Model: "К", Sharp: sharp}
}

func bitsOn(n int) uint64 { return 1<<uint(n) - 1 }

func names(paths []string) string {
	out := []string{}
	for _, p := range paths {
		out = append(out, filepath.Base(p))
	}
	return strings.Join(out, " ")
}

func TestOneSeriesRule(t *testing.T) {
	recs := []*Rec{
		frame("a1", 0, 0, 400, 300, 5), frame("a2", 5, bitsOn(30), 400, 300, 9), // та же сцена, 5 секунд
		frame("b1", 100, 0, 400, 300, 5), frame("b2", 115, bitsOn(30), 400, 300, 9), // та же сцена, но 15 секунд
		frame("c1", 200, 0, 400, 300, 7), frame("c2", 218, bitsOn(8), 400, 300, 3), // почти тот же кадр, 18 секунд
		frame("d1", 300, 0, 400, 300, 5), frame("d2", 325, 1, 400, 300, 5), // 25 секунд
		frame("e1", 400, 0, 400, 300, 5), frame("e2", 402, bitsOn(50), 400, 300, 5), // разные сцены
	}
	check := func(copies bool) {
		t.Helper()
		var got []string
		for _, g := range seriesOf(recs, copies) {
			var ps []string
			for _, r := range g {
				ps = append(ps, r.Path)
			}
			got = append(got, names(ps)+"/"+filepath.Base(sharpest(g).Path))
		}
		if !reflect.DeepEqual(got, []string{"a1 a2/a2", "c1 c2/c1"}) {
			t.Fatal(got)
		}
	}
	check(false)
	check(true)
	// уменьшенная копия: в «Дубликатах» она в «Похожих», а в «Разборе» попадает в серию и лучшей не становится
	small := frame("a1 копия", 0, 0, 200, 150, 50)
	recs = append(recs, small)
	res := findDupes(filepath.FromSlash("/а"), recs, ruleCtx{rule: "quality"})
	if len(res.Series) != 2 || len(res.Similar) != 1 || names(res.Similar[0].Paths) != "a1 a1 копия" || names([]string{res.Series[0].Hint}) != "a2" {
		t.Fatalf("серии %d, похожие %d", len(res.Series), len(res.Similar))
	}
	if g := seriesOf(recs, true); len(g[0]) != 3 || sharpest(g[0]) == small {
		t.Fatalf("в серии %d, лучший %s", len(g[0]), sharpest(g[0]).Path)
	}
}

func TestSmallCopiesInAllGroups(t *testing.T) {
	a, _ := testApp(t, "x.jpg")
	recs := []*Rec{
		frame("a", 0, 0, 4000, 3000, 1), frame("a м", 0, 0, 1280, 960, 9), frame("a пережат", 0, 1, 4000, 3000, 1),
		frame("b", 900, ^uint64(0), 1000, 1500, 1), frame("b м", 900, ^uint64(0), 500, 750, 1),
	}
	recs[2].DateSrc = SrcName // у копии стёрты данные: размер тот же
	a.dupes = findDupes(filepath.FromSlash("/а"), recs, ruleCtx{rule: "quality"})
	got := smallCopies(a.dupes)
	if names(got) != "a м b м" {
		t.Fatal(got)
	}
	if r := call(t, a, "/api/dupes/small", map[string]bool{}); r["n"] != 2.0 || r["marked"] != 0.0 {
		t.Fatal(r)
	}
	if r := call(t, a, "/api/dupes/small", map[string]bool{"set": true, "del": true}); r["marked"] != 2.0 || len(a.marks) != 2 {
		t.Fatal(r, a.marks)
	}
	a.marks["чужая отметка"] = true
	if r := call(t, a, "/api/dupes/small", map[string]bool{"set": true}); r["marked"] != 0.0 || len(a.marks) != 1 {
		t.Fatal(r, a.marks)
	}
}

func TestPlanByFolders(t *testing.T) {
	root := filepath.FromSlash("/а")
	p := func(s string) string {
		if s == "" {
			return ""
		}
		return filepath.Join(root, filepath.FromSlash(s))
	}
	a, _ := testApp(t, "x.jpg")
	a.plan = &Plan{Kind: "sort", Root: root, Move: true, Rows: []PlanRow{
		{From: p("Дача/1.jpg"), To: p("Дача/2025/05/1.jpg"), Status: "move", Kind: "фото", Size: 10},
		{From: p("Дача/Камера/2.mp4"), To: p("Дача/2025/05/2.mp4"), Status: "move", Kind: "видео", Size: 20},
		{From: p("Дача/2025/05/x.jpg"), To: p("Дача/2025/05/3.jpg"), Status: "rename", Kind: "фото"},
		{From: p("Дача/2025/05/4.jpg"), Status: "placed", Kind: "фото"},
		{From: p("Архив/2020/5.jpg"), Status: "placed", Kind: "фото"},
		{From: p("Без имени.jpg"), Status: "ask", Kind: "фото"},
	}}
	parts := planParts(a.plan, "")
	f := parts[0]
	if len(parts) != 3 || f.Event != "Дача" || f.Date != filepath.FromSlash("2025/05") || f.Photos != 3 || f.Videos != 1 || f.idle ||
		!reflect.DeepEqual(f.Counts, map[string]int{"move": 2, "rename": 1, "placed": 1}) ||
		!reflect.DeepEqual(f.From, []string{"Дача", filepath.FromSlash("Дача/Камера")}) || len(f.Thumbs) != 3 {
		t.Fatalf("%d %+v", len(parts), f)
	}
	last := map[string]string{}
	for _, x := range parts[1:] { // то, что никуда не едет, стоит в конце
		if !x.idle || len(x.Thumbs) != 1 {
			t.Fatalf("%+v", x)
		}
		last[x.Event] = x.Date
	}
	if !reflect.DeepEqual(last, map[string]string{"": "", "Архив": "2020"}) {
		t.Fatal(last)
	}
	if got := planParts(a.plan, "rename"); len(got) != 1 || got[0].Photos != 1 {
		t.Fatal(got)
	}
	rows := func(q string) int {
		r := call(t, a, "/api/plan/rows?"+q, nil)
		return len(r["rows"].([]any))
	}
	if n := rows("folder=" + url.QueryEscape(f.Key)); n != 4 {
		t.Fatal(n)
	}
	if n := rows("status=move&folder=" + url.QueryEscape(f.Key)); n != 2 {
		t.Fatal(n)
	}
	// раскладка в другую папку: копируются и те, что уже на месте
	a.plan = &Plan{Kind: "sort", Root: root, Dest: filepath.FromSlash("/новый"), Rows: []PlanRow{
		{From: p("Дача/2025/4.jpg"), To: filepath.FromSlash("/новый/Дача/2025/4.jpg"), Status: "placed", Kind: "фото"}}}
	if x := planParts(a.plan, "")[0]; x.idle || x.Event != "Дача" || x.Date != "2025" || x.From[0] != filepath.FromSlash("Дача/2025") {
		t.Fatalf("%+v", x)
	}
}

func getThumb(a *App, p string, big bool) *httptest.ResponseRecorder {
	q := "/api/thumb?p=" + url.QueryEscape(p)
	if big {
		q += "&big=1"
	}
	r := httptest.NewRequest("GET", q, nil)
	r.Header.Set("X-Token", "t")
	w := httptest.NewRecorder()
	a.routes().ServeHTTP(w, r)
	return w
}

// Формат, которого не знает Windows, рисует Просмотр фото: вместо него здесь сама программа проверки (см. TestMain).
func TestThumbFromViewer(t *testing.T) {
	a, arc := testApp(t, "Дача/1.nef", "Дача/2.nef", "Дача/нет.nef", "Дача/3.txt")
	p := func(n string) string { return filepath.Join(arc, "Дача", n) }
	if w := getThumb(a, p("1.nef"), false); w.Code != 404 {
		t.Fatal("Просмотра фото нет, а картинка есть", w.Code)
	}
	noThumb.Clear()
	log := filepath.Join(t.TempDir(), "вызовы")
	t.Setenv("LINK_TEST_THUMBS", log)
	b, _ := json.Marshal(map[string]any{"cmd": []string{os.Args[0]}})
	must(t, writeLinkFile(linkViewer, b))
	done := make(chan int, 2)
	for _, n := range []string{"1.nef", "2.nef"} {
		go func() { done <- getThumb(a, p(n), false).Code }()
	}
	if x, y := <-done, <-done; x != 200 || y != 200 {
		t.Fatal(x, y)
	}
	if n := len(readText(t, log)); n != 1 {
		t.Fatalf("Просмотр фото запускался %d раз, а должен один на пачку", n)
	}
	w := getThumb(a, p("1.nef"), true)
	img, err := jpeg.Decode(w.Body)
	must(t, err)
	if img.Bounds().Dx() != bigLong {
		t.Fatal(img.Bounds())
	}
	calls := len(readText(t, log))
	for range 2 { // не получилось: второй раз не пробуем
		if w := getThumb(a, p("нет.nef"), false); w.Code != 404 {
			t.Fatal(w.Code)
		}
	}
	if n := len(readText(t, log)); n != calls+1 {
		t.Fatal(n, calls)
	}
	if w := getThumb(a, p("3.txt"), false); w.Code != 404 {
		t.Fatal(w.Code)
	}
}

// То, что Windows показывает в Проводнике, видно и у нас.
func TestShellThumb(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("только в Windows")
	}
	dir := t.TempDir()
	pic := filepath.Join(dir, "лист.png")
	savePNG(t, pic, docPage(1)) // 1000×1400
	img, err := shellThumbSoon(pic, thumbLong)
	must(t, err)
	b := img.Bounds()
	if b.Dy() != thumbLong || b.Dx() < 280 || b.Dx() > 290 {
		t.Fatal("размер", b)
	}
	if r, _, _, _ := img.At(5, 5).RGBA(); r < 0xE000 {
		t.Fatal("угол листа должен быть белым", r)
	}
	for _, src := range []string{"../foto/tests/sample.mp4", "testdata/снимок.heic"} {
		data, err := os.ReadFile(src)
		must(t, err)
		p := filepath.Join(dir, "файл"+filepath.Ext(src))
		must(t, os.WriteFile(p, data, 0o644))
		img, err := shellThumbSoon(p, thumbLong)
		if err != nil {
			t.Logf("%s: Windows не показывает: %v", filepath.Base(src), err)
			continue
		}
		dark := true
		for x := 0; x < img.Bounds().Dx(); x += 7 {
			r, g, b, _ := img.At(x, img.Bounds().Dy()/2).RGBA()
			dark = dark && r+g+b < 0x3000
		}
		t.Logf("%s: %v, чёрная: %v", filepath.Base(src), img.Bounds(), dark)
		if out := os.Getenv("SHOTS"); out != "" { // посмотреть глазами
			os.MkdirAll(out, 0o755)
			saveJPEG(filepath.Join(out, "windows"+filepath.Ext(src)+".jpg"), img)
		}
	}
	if _, err := shellThumbSoon(filepath.Join(dir, "нет.jpg"), thumbLong); err == nil {
		t.Fatal("файла нет, а картинка есть")
	}
	txt := filepath.Join(dir, "письмо.dat")
	writeText(t, txt, "просто текст")
	if _, err := shellThumbSoon(txt, thumbLong); err == nil {
		t.Fatal("вместо картинки пришёл значок")
	}
}
