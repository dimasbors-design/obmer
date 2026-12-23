package main

// Проверки партии 1 (пункты 1, 4, 5 и 9 из списка предложений 23.12).
// На Windows проверка удаления идёт через настоящую Корзину.

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
	"unicode/utf16"
)

func testApp(t *testing.T, files ...string) (*App, string) {
	t.Helper()
	root := t.TempDir()
	t.Setenv("DOMOPLAN_DIR", filepath.Join(root, "связка"))
	arc := filepath.Join(root, "архив")
	for i, f := range files {
		p := filepath.Join(arc, filepath.FromSlash(f))
		writeText(t, p, "содержимое "+f)
		mt := time.Date(2021, 7, 11, 14, 0, i, 0, time.Local)
		must(t, os.Chtimes(p, mt, mt))
	}
	logDir = filepath.Join(root, "журналы")
	t.Cleanup(func() {
		if t.Failed() {
			for _, f := range ls(logDir) {
				t.Log(readText(t, filepath.Join(logDir, f)))
			}
		}
	})
	data := filepath.Join(root, "данные")
	must(t, os.MkdirAll(data, 0o755))
	a := &App{dataDir: data, token: "t", marks: map[string]bool{}}
	a.ix = newIndex(data)
	a.settings = Settings{Archive: arc, Rule: "quality", MonthMin: 10, FileDate: true}
	a.hist = openHistory(data)
	recs, err := walkMedia(a.ix, arc, nil, &Job{})
	must(t, err)
	for _, r := range recs {
		readMeta(r)
		if r.DateSrc == SrcNone { // как у снимка с фотоаппарата
			r.Date, r.DateSrc = wallTime(time.Unix(0, r.MTime)).Unix(), SrcExif
		}
	}
	viewRecs = recs
	return a, arc
}

func call(t *testing.T, a *App, path string, body any) map[string]any {
	t.Helper()
	b, _ := json.Marshal(body)
	r := httptest.NewRequest(http.MethodPost, path, bytes.NewReader(b))
	r.Header.Set("X-Token", "t")
	w := httptest.NewRecorder()
	a.routes().ServeHTTP(w, r)
	var out map[string]any
	json.Unmarshal(w.Body.Bytes(), &out)
	return out
}

// undoLast — это Ctrl+Z в «Разборе».
func undoLast(t *testing.T, a *App) map[string]any {
	t.Helper()
	r := call(t, a, "/api/history/undo", map[string]any{})
	res, _ := r["result"].(map[string]any)
	if res == nil {
		t.Fatal(r)
	}
	return res
}

func wantFiles(t *testing.T, dir string, want ...string) {
	t.Helper()
	if got := ls(dir); !reflect.DeepEqual(got, want) {
		t.Fatalf("файлы:\n есть   %v\n должно %v", got, want)
	}
}

// Пункт 1: Ctrl+Z отменяет последнее действие, даже если это удаление.
func TestUndoRestoresDeletedThenMoved(t *testing.T) {
	a, arc := testApp(t, "IMG_1.jpg", "IMG_2.jpg", "IMG_2.jpg.xmp", "Дача/старое.jpg")
	r := call(t, a, "/api/boxes/move", map[string]any{"paths": []string{filepath.Join(arc, "IMG_1.jpg")}, "dir": filepath.Join(arc, "Дача")})
	if r["moved"] != 1.0 {
		t.Fatal(r)
	}
	r = call(t, a, "/api/boxes/trash", map[string]any{"paths": []string{filepath.Join(arc, "IMG_2.jpg")}})
	if r["deleted"] != 1.0 || r["failed"] != 0.0 {
		t.Fatal(r)
	}
	wantFiles(t, arc, "Дача/2021/IMG_1.jpg", "Дача/старое.jpg")
	r = undoLast(t, a)
	if r["kind"] != "trash" || r["back"] != 1.0 || r["failed"] != 0.0 {
		t.Fatal(r)
	}
	wantFiles(t, arc, "IMG_2.jpg", "IMG_2.jpg.xmp", "Дача/2021/IMG_1.jpg", "Дача/старое.jpg")
	if s := readText(t, filepath.Join(arc, "IMG_2.jpg")); s != "содержимое IMG_2.jpg" {
		t.Fatal("вернулось не то:", s)
	}
	seen := false
	for _, v := range viewRecs {
		seen = seen || filepath.Base(v.Path) == "IMG_2.jpg"
	}
	if !seen {
		t.Fatal("возвращённое фото не появилось в просмотре")
	}
	r = undoLast(t, a)
	if r["kind"] != "box" || r["back"] != 1.0 {
		t.Fatal(r)
	}
	wantFiles(t, arc, "IMG_1.jpg", "IMG_2.jpg", "IMG_2.jpg.xmp", "Дача/старое.jpg")
}

// Удалили одно и то же имя дважды: возвращается именно последнее.
func TestUndoSameNameTwice(t *testing.T) {
	a, arc := testApp(t, "A.jpg")
	p := filepath.Join(arc, "A.jpg")
	call(t, a, "/api/boxes/trash", map[string]any{"paths": []string{p}})
	time.Sleep(1100 * time.Millisecond)
	writeText(t, p, "второе")
	call(t, a, "/api/boxes/trash", map[string]any{"paths": []string{p}})
	undoLast(t, a)
	if s := readText(t, p); s != "второе" {
		t.Fatal(s)
	}
	must(t, os.Remove(p))
	undoLast(t, a)
	if s := readText(t, p); s != "содержимое A.jpg" {
		t.Fatal(s)
	}
}

// Пункт 4: пара переезжает, возвращается и удаляется целиком, общий .xmp тоже.
func TestPairsStayTogether(t *testing.T) {
	a, arc := testApp(t, "DSC_1.JPG", "DSC_1.NEF", "DSC_1.xmp", "IMG_5.HEIC", "IMG_5.MOV", "другое.jpg", "Дача/x.jpg")
	box := map[string]any{"paths": []string{filepath.Join(arc, "DSC_1.JPG"), filepath.Join(arc, "IMG_5.HEIC")}, "dir": filepath.Join(arc, "Дача")}
	r := call(t, a, "/api/boxes/move", box)
	if r["moved"] != 2.0 || r["mates"] != 2.0 || r["failed"] != 0.0 {
		t.Fatal(r)
	}
	wantFiles(t, arc, "Дача/2021/DSC_1.JPG", "Дача/2021/DSC_1.NEF", "Дача/2021/DSC_1.xmp", "Дача/2021/IMG_5.HEIC", "Дача/2021/IMG_5.MOV", "Дача/x.jpg", "другое.jpg")
	r = undoLast(t, a)
	if r["back"] != 2.0 || r["failed"] != 0.0 {
		t.Fatal(r)
	}
	all := []string{"DSC_1.JPG", "DSC_1.NEF", "DSC_1.xmp", "IMG_5.HEIC", "IMG_5.MOV", "Дача/x.jpg", "другое.jpg"}
	wantFiles(t, arc, all...)
	r = call(t, a, "/api/boxes/trash", map[string]any{"paths": []string{filepath.Join(arc, "DSC_1.JPG"), filepath.Join(arc, "IMG_5.HEIC")}})
	if r["deleted"] != 2.0 || r["mates"] != 2.0 {
		t.Fatal(r)
	}
	wantFiles(t, arc, "Дача/x.jpg", "другое.jpg")
	r = undoLast(t, a)
	if r["back"] != 2.0 || r["failed"] != 0.0 {
		t.Fatal(r)
	}
	wantFiles(t, arc, all...)
}

// Имя занято только у второго файла: новое имя получает вся пара.
func TestPairGetsCommonFreeName(t *testing.T) {
	a, arc := testApp(t, "IMG_5.jpg", "IMG_5.MOV", "Дача/2021/IMG_5.MOV")
	call(t, a, "/api/boxes/move", map[string]any{"paths": []string{filepath.Join(arc, "IMG_5.jpg")}, "dir": filepath.Join(arc, "Дача")})
	wantFiles(t, arc, "Дача/2021/IMG_5 (2).MOV", "Дача/2021/IMG_5 (2).jpg", "Дача/2021/IMG_5.MOV")
}

// Большое видео с тем же именем — отдельная съёмка, с фото не едет.
func TestLongVideoIsNotPair(t *testing.T) {
	jpg := &Rec{Path: "/a/DSC_1.JPG", Ext: ".jpg", Kind: KindPhoto}
	mov := &Rec{Path: "/a/DSC_1.MOV", Ext: ".mov", Kind: KindVideo, Size: 300 << 20}
	live := &Rec{Path: "/a/dsc_1.mov", Ext: ".mov", Kind: KindVideo, Size: 3 << 20}
	if m := pairMates([]*Rec{jpg, mov}); len(m) != 0 {
		t.Fatal(m)
	}
	if m := pairMates([]*Rec{jpg, live}); m[live] != jpg {
		t.Fatal(m)
	}
}

func rowFor(pl *Plan, name string) PlanRow {
	for _, r := range pl.Rows {
		if filepath.Base(r.From) == name {
			return r
		}
	}
	return PlanRow{}
}

// Раскладка по датам: у ролика своя дата, но едет он со снимком и под его новым именем.
func TestSortPlanKeepsPairs(t *testing.T) {
	a, arc := testApp(t, "Отпуск/IMG_5.jpg", "Отпуск/IMG_5.MOV", "Отпуск/IMG_6.jpg")
	recs, _ := walkMedia(a.ix, arc, nil, &Job{})
	for _, r := range recs {
		r.MetaDone, r.DateSrc = true, SrcExif
		r.Date = time.Date(2019, 3, 5, 10, 11, 12, 0, time.UTC).Unix()
		if r.Ext == ".mov" {
			r.DateSrc, r.Date = SrcVideo, time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC).Unix()
		}
	}
	pl := planSort(arc, "", true, recs, renameOpts{Mode: "date", All: true}, 0, false)
	j, m := rowFor(pl, "IMG_5.jpg"), rowFor(pl, "IMG_5.MOV")
	if m.To == "" || stem(j.To) != stem(m.To) || !strings.Contains(m.To, filepath.Join("Отпуск", "2019", "03")) {
		t.Fatalf("снимок → %s, ролик → %s", j.To, m.To)
	}
	done, fails := applyPlan(a, &Job{}, pl)
	if done != 3 || fails != 0 {
		t.Fatal(done, fails, ls(arc))
	}
	if got := ls(arc); len(got) != 3 || strings.TrimSuffix(got[0], ".MOV") == got[0] && strings.TrimSuffix(got[1], ".MOV") == got[1] {
		t.Fatal(got)
	}
}

// Добавление: снимок уже в архиве под другим именем — ролик ложится рядом с ним.
func TestAddPlanPutsMateNextToExisting(t *testing.T) {
	a, arc := testApp(t, "Отпуск/2021/2021-07-11 14-00-00.jpg")
	src := filepath.Join(filepath.Dir(arc), "телефон")
	writeText(t, filepath.Join(src, "IMG_5.jpg"), "содержимое Отпуск/2021/2021-07-11 14-00-00.jpg")
	writeText(t, filepath.Join(src, "IMG_5.MOV"), "ролик")
	writeText(t, filepath.Join(src, "IMG_7.jpg"), "новое")
	writeText(t, filepath.Join(src, "IMG_7.NEF"), "новое raw")
	j := &Job{}
	arcRecs, _ := walkMedia(a.ix, arc, nil, j)
	srcRecs, _ := walkMedia(a.ix, src, nil, j)
	pl := planAdd(a, j, src, arc, true, srcRecs, arcRecs, renameOpts{Mode: "none"}, 10)
	if m := rowFor(pl, "IMG_5.MOV"); m.To != filepath.Join(arc, "Отпуск", "2021", "2021-07-11 14-00-00.MOV") {
		t.Fatalf("%+v", m)
	}
	if a, b := rowFor(pl, "IMG_7.jpg"), rowFor(pl, "IMG_7.NEF"); a.To == "" || stem(a.To) != stem(b.To) {
		t.Fatalf("%s / %s", a.To, b.To)
	}
}

// Пункт 5: при равном размере кадра лучше файл с датой съёмки, а не тот, что тяжелее.
func TestBestKeepsCaptureDate(t *testing.T) {
	orig := &Rec{Path: "/a/orig.jpg", W: 4000, H: 3000, Size: 100, DateSrc: SrcExif}
	heavy := &Rec{Path: "/a/heavy.jpg", W: 4000, H: 3000, Size: 200}
	big := &Rec{Path: "/a/big.jpg", W: 6000, H: 4000, Size: 150}
	c := ruleCtx{root: "/a", prio: map[string]int{}, rule: "quality"}
	if c.best([]*Rec{heavy, orig}) != orig {
		t.Fatal("выбран файл без даты")
	}
	if c.best([]*Rec{heavy, orig, big}) != big {
		t.Fatal("кадр крупнее всё равно важнее")
	}
}

// Пункт 9: места не хватает — план не запускается.
func TestSpaceCheck(t *testing.T) {
	dir := t.TempDir()
	free, err := freeSpace(dir)
	must(t, err)
	if free == 0 {
		t.Fatal("свободно 0")
	}
	pl := &Plan{Kind: "add", Dest: filepath.Join(dir, "ещё", "нет"), Bytes: 1000}
	if err := spaceError(pl); err != nil && free > spaceReserve+1000 {
		t.Fatal(err)
	}
	pl.Bytes = int64(free) + 1
	if err := spaceError(pl); err == nil {
		t.Fatal("нехватка не замечена")
	}
	pl.Kind, pl.Move = "sort", true
	if err := spaceError(pl); err != nil {
		t.Fatal("переезд внутри архива места не требует")
	}
}

// Файлы $I из Корзины: форматы Windows 7 и Windows 10.
func TestBinInfoAndRestore(t *testing.T) {
	old := filepath.Join(t.TempDir(), "Фото", "лето.jpg")
	enc := func(ver int) []byte {
		u := utf16.Encode([]rune(old + "\x00"))
		var b bytes.Buffer
		binary.Write(&b, binary.LittleEndian, uint64(ver))
		binary.Write(&b, binary.LittleEndian, uint64(5))
		binary.Write(&b, binary.LittleEndian, uint64(133000000000000000))
		if ver == 1 {
			u = append(u, make([]uint16, 260-len(u))...)
		} else {
			binary.Write(&b, binary.LittleEndian, uint32(len(u)))
		}
		binary.Write(&b, binary.LittleEndian, u)
		return b.Bytes()
	}
	for _, ver := range []int{1, 2} {
		if p, ok := parseBinInfo(enc(ver)); !ok || p != old {
			t.Fatalf("версия %d: %q", ver, p)
		}
	}
	if _, ok := parseBinInfo([]byte("мусор")); ok {
		t.Fatal("мусор принят")
	}
	bin := t.TempDir()
	for i, n := range []string{"AAA111.jpg", "BBB222.jpg"} {
		writeText(t, filepath.Join(bin, "$I"+n), string(enc(2)))
		writeText(t, filepath.Join(bin, "$R"+n), n)
		at := time.Now().Add(time.Duration(i-5) * time.Minute)
		must(t, os.Chtimes(filepath.Join(bin, "$I"+n), at, at))
	}
	other := filepath.Join(filepath.Dir(old), "нет.jpg")
	errs := restoreFromBinDir(bin, []string{old, other})
	if len(errs) != 1 || errs[other] == nil {
		t.Fatal(errs)
	}
	if s := readText(t, old); s != "BBB222.jpg" {
		t.Fatal("вернулся не последний удалённый:", s)
	}
	wantFiles(t, bin, "$IAAA111.jpg", "$RAAA111.jpg")
}
