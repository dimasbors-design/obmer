package main

import (
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

func testEnv() spEnv {
	h := `C:\Users\Имя`
	return spEnv{win: `c:\windows`, data: `c:\programdata`, home: h, prog: []string{`c:\program files`, `c:\program files (x86)`},
		known: map[string]string{`c:\users\имя\downloads`: "Загрузки", `c:\users\имя\videos`: "Видео", `c:\users\имя\documents`: "Документы"},
		inst:  []string{`d:\soft\редактор`}, self: []string{`d:\чистка pici`}}
}

// Что можно убрать в Корзину, а что под замком.
func TestSpaceRules(t *testing.T) {
	e := testEnv()
	for p, want := range map[string]string{
		`C:\`: "root", `C:\Windows`: "win", `C:\Windows\Temp`: "win", `C:\ProgramData\X`: "win", `C:\pagefile.sys`: "win", `C:\Windows.old`: "win",
		`C:\$Recycle.Bin`: "win", `D:\System Volume Information`: "win", `C:\Users`: "root", `C:\Users\Имя`: "root", `C:\Users\Другой`: "user",
		`C:\Users\Имя\AppData\Local`: "set", `C:\Users\Имя\NTUSER.DAT`: "set", `C:\Program Files\Игра`: "app", `D:\Program Files\X`: "app",
		`D:\SteamLibrary\steamapps\common\Игра`: "app", `D:\Soft`: "app", `D:\Soft\Редактор\plugins`: "app", `D:\Чистка PiCi\Данные`: "self", `D:\WindowsApps`: "app",
		`C:\Users\Имя\Downloads`: "", `C:\Users\Имя\Downloads\a.iso`: "", `D:\Фото`: "", `C:\Старое`: "", `C:\WindowsX`: "", `D:\Игры\Старая`: "", `C:\Users\Public\Videos`: "",
	} {
		if _, lock := e.rule(p); lock != want {
			t.Errorf("%s: замок %q, а должен быть %q", p, lock, want)
		}
	}
	for p, want := range map[string]string{`C:\Users\Имя\Downloads\x`: "down", `C:\Users\Имя\Videos`: "media", `D:\Игры\X`: "game", `C:\Program Files\Epic Games\X`: "game", `C:\Program Files\X`: "app", `D:\X`: "other"} {
		if cat, _ := e.rule(p); cat != want {
			t.Errorf("%s: группа %q, а должна быть %q", p, cat, want)
		}
	}
}

func testTree(t *testing.T, root, real string) *spTree {
	t.Helper()
	var stop atomic.Bool
	var f, b atomic.Int64
	env := testEnv()
	if real == root { // настоящая Windows: диск — временная папка
		env.home = root + `\Users\Имя`
		env.known = map[string]string{strings.ToLower(root + `\Users\Имя\Downloads`): "Загрузки"}
	}
	return spScan(spDisk{Root: root, real: real, Total: 100 << 30, Free: 100<<30 - 22<<20}, env, &stop, &f, &b)
}

func findNode(t *spTree, name string) *spNode {
	for _, n := range t.nodes {
		if n.label() == name && (n.parent != nil || n == t.root) {
			return n
		}
	}
	return nil
}

func TestSpaceScanAndTrash(t *testing.T) {
	d := t.TempDir()
	mk := func(p string, mb int) {
		p = filepath.Join(d, filepath.FromSlash(p))
		must(t, os.MkdirAll(filepath.Dir(p), 0o755))
		must(t, os.WriteFile(p, make([]byte, mb<<20), 0o644))
	}
	mk("Users/Имя/Downloads/большой.iso", 5)
	mk("Users/Имя/Downloads/папка/внутри.zip", 3)
	mk("Users/Имя/Фильмы/кино.mkv", 4)
	mk("Program Files (x86)/Steam/steamapps/common/Игра/data.pak", 7)
	mk("Program Files (x86)/Steam/steam.dll", 1)
	mk("Разное/SteamLibrary/steamapps/common/Ещё/x.pak", 2)
	mk("Разное/список.txt", 0)
	root := `C:\`
	if filepath.Separator == '\\' {
		root = d
	}
	tr := testTree(t, root, d)
	if tr.root.size != 22<<20 || tr.root.files != 7 {
		t.Fatalf("всего %d МБ, файлов %d", tr.root.size>>20, tr.root.files)
	}
	home, steam := findNode(tr, "Моя папка (Имя)"), findNode(tr, "Игры Steam")
	if home == nil || steam == nil || home.size != 12<<20 {
		t.Fatalf("папка пользователя и игры Steam не вынесены: %v %v", home, steam)
	}
	var sum int64
	for _, r := range tr.rows(tr.root) {
		if r.Kind != "hidden" {
			sum += r.Size
		}
	}
	if sum != tr.root.size {
		t.Fatalf("строки в сумме %d, диск %d", sum, tr.root.size)
	}
	sum = 0
	for _, r := range tr.tiles(tr.root) {
		if r.Kind != "hidden" {
			sum += r.Size
		}
	}
	if sum != tr.root.size {
		t.Fatalf("карта в сумме %d, диск %d", sum, tr.root.size)
	}
	id := func(n *spNode) string { return tr.row(n).ID }
	if root == `C:\` { // правила путей проверяются с настоящими буквами дисков
		if _, err := tr.pick(id(findNode(tr, "Разное")), nil); err == nil || !strings.Contains(err.Error(), "steamapps") && !strings.Contains(err.Error(), "SteamLibrary") {
			t.Fatalf("папка с библиотекой Steam внутри: %v", err)
		}
		if _, err := tr.pick(id(findNode(tr, "Игра")), nil); err == nil {
			t.Fatal("игру Steam нельзя удалять отсюда")
		}
	}
	films := findNode(tr, "Фильмы")
	if _, err := tr.pick(id(films), []string{tr.path(films) + `\кино.mkv`}); err == nil || !strings.Contains(err.Error(), "Мои файлы") {
		t.Fatalf("файл из «Моих файлов»: %v", err)
	}
	down := findNode(tr, "Загрузки")
	p, err := tr.pick(id(down), nil)
	if err != nil || !p.inner || p.size != 8<<20 {
		t.Fatalf("%v %+v", err, p)
	}
	f, err := tr.pick(id(down)+"/большой.iso", nil)
	if err != nil || f.size != 5<<20 {
		t.Fatalf("%v %+v", err, f)
	}
	tr.drop(f)
	if down.size != 3<<20 || home.size != 7<<20 || tr.root.size != 17<<20 {
		t.Fatalf("после удаления: %d %d %d", down.size>>20, home.size>>20, tr.root.size>>20)
	}
	if _, err := tr.pick(id(down)+"/большой.iso", nil); err == nil {
		t.Fatal("удалённый файл выбрался ещё раз")
	}
	tr.drop(p2(tr.pick(id(down), nil)))
	if down.size != 0 || findNode(tr, "Загрузки") == nil {
		t.Fatal("сама папка «Загрузки» должна остаться")
	}
	tr.drop(p2(tr.pick(id(films), nil)))
	if findNode(tr, "Фильмы") != nil || home.size != 0 {
		t.Fatalf("папка осталась в списке, %d", home.size)
	}
}

func p2(p spPick, _ error) spPick { return p }

func TestSpaceBinFits(t *testing.T) {
	if spFits(10, binInfo{}) == nil || spFits(10, binInfo{ok: true, nuke: true}) == nil || spFits(10, binInfo{ok: true, max: 5}) == nil {
		t.Fatal("насовсем удалять нельзя")
	}
	if err := spFits(10, binInfo{ok: true, max: 20}); err != nil {
		t.Fatal(err)
	}
}
