package main

// Проверки партии 4 (пункты 25–28): связка с Просмотром фото.

import (
	"encoding/json"
	"image"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

type linkFile struct {
	Archive      string
	MonthMin     int
	Boxes, NoBox []string
	Theme, Bg    string
}

func readLink(t *testing.T) (l linkFile) {
	t.Helper()
	must(t, json.Unmarshal([]byte(readText(t, filepath.Join(linkDir(), linkOurs))), &l))
	return l
}

func TestLinkTellsViewer(t *testing.T) {
	a, arc := testApp(t, "Дача/1.jpg", "Море/2.jpg", "Черновики/3.jpg", "2020/4.jpg", "Без даты/5.jpg")
	s := a.getSettings()
	s.Boxes, s.NoBox = []string{"Море", "Дача", "Черновики"}, []string{"Черновики"}
	call(t, a, "/api/settings", s)
	l := readLink(t)
	if l.Archive != arc || l.MonthMin != 10 || !reflect.DeepEqual(l.Boxes, []string{"Море", "Дача"}) || !reflect.DeepEqual(l.NoBox, []string{"Черновики"}) {
		t.Fatalf("%+v", l)
	}
	// диск с архивом отключили: порядок ящиков не теряется
	must(t, os.Rename(arc, arc+"-нет"))
	a.writeLink()
	if l = readLink(t); !reflect.DeepEqual(l.Boxes[:2], []string{"Море", "Дача"}) || len(l.NoBox) != 1 {
		t.Fatalf("%+v", l)
	}
	a.settings.Archive = ""
	a.writeLink()
	if l = readLink(t); l.Archive != "" || len(l.Boxes) != 0 {
		t.Fatalf("архива нет, а ящики остались: %+v", l)
	}
}

// Вместо Просмотра фото запускается сама программа проверки: она записывает, с чем её вызвали.
func TestMain(m *testing.M) {
	if out := os.Getenv("LINK_TEST_OUT"); out != "" {
		os.WriteFile(out, []byte(strings.Join(os.Args[1:], "\n")), 0o644)
		return
	}
	if log := os.Getenv("LINK_TEST_THUMBS"); log != "" && len(os.Args) == 3 && os.Args[1] == "--thumbs" { // просят нарисовать миниатюры
		f, _ := os.OpenFile(log, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
		f.WriteString("+")
		f.Close()
		var jobs [][3]any
		b, _ := os.ReadFile(os.Args[2])
		json.Unmarshal(b, &jobs)
		for _, j := range jobs {
			if n := int(j[2].(float64)); !strings.Contains(j[0].(string), "нет") {
				saveJPEG(j[1].(string), image.NewRGBA(image.Rect(0, 0, n, n/2)))
			}
		}
		return
	}
	os.Exit(m.Run())
}

func TestEditOpensViewer(t *testing.T) {
	a, arc := testApp(t, "Дача/фото 1.jpg", "Дача/фото 2.jpg")
	p := filepath.Join(arc, "Дача", "фото 1.jpg")
	if r := call(t, a, "/api/edit", map[string]any{"p": p}); r["need"] != true {
		t.Fatal("Просмотра фото нет, а программа этого не заметила:", r)
	}
	if r := call(t, a, "/api/edit", map[string]any{"p": filepath.Join(filepath.Dir(arc), "чужое.jpg")}); r["error"] == nil {
		t.Fatal("открылся файл не из архива")
	}
	exe, err := os.Executable()
	must(t, err)
	b, _ := json.Marshal(map[string]any{"cmd": []string{exe, "-test.run=нет"}})
	must(t, writeLinkFile(linkViewer, b))
	out := filepath.Join(t.TempDir(), "вызов.txt")
	t.Setenv("LINK_TEST_OUT", out)
	if r := call(t, a, "/api/edit", map[string]any{"p": p}); r["ok"] != true {
		t.Fatal(r)
	}
	want, got := "-test.run=нет\n--edit\n"+p, ""
	for i := 0; i < 200 && got != want; i++ {
		time.Sleep(20 * time.Millisecond)
		if b, err := os.ReadFile(out); err == nil {
			got = string(b)
		}
	}
	if got != want {
		t.Fatalf("вызвано: %q", got)
	}
}

// Вернулись из Просмотра фото: копия с правками появилась, перенесённый снимок исчез.
func TestEditDone(t *testing.T) {
	a, arc := testApp(t, "Дача/фото 1.jpg", "Дача/фото 2.jpg", "Море/фото 3.jpg")
	p := filepath.Join(arc, "Дача", "фото 1.jpg")
	done := func() map[string]any { return call(t, a, "/api/edit/done", map[string]any{"p": p}) }
	if r := done(); r["added"] != 0.0 || r["gone"] != 0.0 {
		t.Fatal(r)
	}
	writeText(t, filepath.Join(arc, "Дача", "фото 1 — правка.jpg"), "правка")
	writeText(t, filepath.Join(arc, "Дача", "заметка.txt"), "не фото")
	if r := done(); r["added"] != 1.0 || r["gone"] != 0.0 {
		t.Fatal(r)
	}
	must(t, os.Rename(p, filepath.Join(arc, "Море", "фото 1.jpg")))
	if r := done(); r["added"] != 0.0 || r["gone"] != 1.0 {
		t.Fatal(r)
	}
	var names []string
	for _, r := range viewRecs {
		names = append(names, filepath.Base(r.Path))
	}
	if got := strings.Join(names, ", "); strings.Contains(got, "фото 1.jpg") || !strings.Contains(got, "фото 1 — правка.jpg") || len(names) != 3 {
		t.Fatal(got)
	}
}
