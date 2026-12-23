package main

// Проверки версии 1.20 «Сохранность файлов» (номера — по разбору от 23.12.2026).

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

func testFiles(dir string) *MyFiles {
	return &MyFiles{path: filepath.Join(dir, "мои-файлы.json"), Keep: 5, quit: make(chan struct{})}
}

func put(t *testing.T, p, s string, mod time.Time) {
	t.Helper()
	writeText(t, p, s)
	must(t, os.Chtimes(p, mod, mod))
}

// needFakeDisk: подставной номер диска (.номер-диска) бывает только в проверке на Linux.
func needFakeDisk(t *testing.T) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("на Windows номер диска настоящий, подменить нельзя")
	}
}

func wantText(t *testing.T, p, want string) {
	t.Helper()
	if got := readText(t, p); got != want {
		t.Fatalf("%s: %q вместо %q", p, got, want)
	}
}

func allOK(t *testing.T, m *MyFiles) {
	t.Helper()
	for _, f := range m.Files {
		for _, x := range f.Targets {
			if x.Status != "ok" {
				t.Fatalf("%s → %s: %s (%s)", f.Path, x.Dir, x.Status, x.Msg)
			}
		}
	}
}

// пункт 2: одинаковые имена из разных папок
func TestSameNamesDoNotOverwrite(t *testing.T) {
	d, old := t.TempDir(), time.Now().Add(-time.Hour)
	a, b, c := d+"/Работа/Смета.xlsx", d+"/Дом/Смета.xlsx", d+"/архив/Дом/Смета.xlsx"
	put(t, a, "работа", old)
	put(t, b, "дом", old.Add(time.Minute))
	put(t, c, "архив дома", old.Add(2*time.Minute))
	m := testFiles(d)
	m.addFiles([]string{a, b, c})
	must(t, m.setCommon(d+"/флешка", true))
	for i := 0; i < 3; i++ {
		m.pass()
	}
	allOK(t, m)
	wantText(t, d+"/флешка/Смета.xlsx", "работа")
	wantText(t, d+"/флешка/Дом/Смета.xlsx", "дом")
	wantText(t, d+"/флешка/Дом (2)/Смета.xlsx", "архив дома")
	// правка второго файла не трогает первый; сверка по содержимому берёт свою копию
	put(t, b, "дом 2", old.Add(5*time.Minute))
	m.pass()
	m.verify(true)
	allOK(t, m)
	wantText(t, d+"/флешка/Смета.xlsx", "работа")
	wantText(t, d+"/флешка/Дом/Смета.xlsx", "дом 2")
}

// пункт 2: список из прежней версии, где второй файл уже затёр копию первого
func TestSameNamesOldList(t *testing.T) {
	d, old := t.TempDir(), time.Now().Add(-time.Hour)
	a, b := d+"/Работа/Смета.xlsx", d+"/Дом/Смета.xlsx"
	put(t, a, "работа", old)
	put(t, b, "дом", old.Add(time.Minute))
	put(t, d+"/флешка/Смета.xlsx", "дом", old.Add(time.Minute))
	writeText(t, d+"/флешка/.номер-диска", "AAAA") // в прежней версии номер не запоминался
	am, bm := old.UnixNano(), old.Add(time.Minute).UnixNano()
	m := testFiles(d)
	m.Files = []*MFFile{
		{ID: "1", Path: a, Targets: []*MFTarget{{Dir: d + "/флешка", SrcMod: am, SrcSize: 12, CopyMod: am, CopySize: 12, Status: "conflict"}}},
		{ID: "2", Path: b, Targets: []*MFTarget{{Dir: d + "/флешка", SrcMod: bm, SrcSize: 6, CopyMod: bm, CopySize: 6, Status: "ok"}}},
	}
	m.pass()
	m.pass()
	allOK(t, m)
	wantText(t, d+"/флешка/Смета.xlsx", "работа")
	wantText(t, d+"/флешка/Дом/Смета.xlsx", "дом")
}

// список из прежней версии: одну копию изменили, другую удалили, третья на месте — флешка та же
func TestOldListKnowsItsStick(t *testing.T) {
	d, old := t.TempDir(), time.Now().Add(-time.Hour)
	m := testFiles(d)
	for i, n := range []string{"изменили", "удалили", "на месте"} {
		put(t, d+"/дом/"+n+".txt", "дом", old)
		put(t, d+"/флешка/"+n+".txt", "дом", old)
		m.Files = append(m.Files, &MFFile{ID: fmt.Sprint(i), Path: d + "/дом/" + n + ".txt", Targets: []*MFTarget{{
			Dir: d + "/флешка", SrcMod: old.UnixNano(), SrcSize: 6, CopyMod: old.UnixNano(), CopySize: 6, Status: "ok"}}})
	}
	put(t, d+"/флешка/изменили.txt", "правка на флешке", old.Add(time.Minute))
	must(t, os.Remove(d+"/флешка/удалили.txt"))
	writeText(t, d+"/флешка/.номер-диска", "AAAA")
	m.pass()
	for i, want := range []string{"conflict", "ok", "ok"} {
		if x := m.Files[i].Targets[0]; x.Status != want || x.Other || x.Vol == "" {
			t.Fatalf("%s: %s, номер %q (%s)", m.Files[i].Path, x.Status, x.Vol, x.Msg)
		}
	}
	wantText(t, d+"/флешка/изменили.txt", "правка на флешке")
	wantText(t, d+"/флешка/удалили.txt", "дом")
}

// копия одного файла не должна лечь на место оригинала другого
func TestCopyNeverHitsAnotherOriginal(t *testing.T) {
	d, old := t.TempDir(), time.Now().Add(-time.Hour)
	a, b := d+"/Дом/Смета.xlsx", d+"/Работа/Смета.xlsx"
	put(t, a, "дом", old)
	put(t, b, "работа", old.Add(time.Minute))
	m := testFiles(d)
	m.addFiles([]string{a, b})
	must(t, m.addTarget(m.Files[1].ID, d+"/Дом"))
	m.pass()
	wantText(t, a, "дом")
	wantText(t, d+"/Дом/Работа/Смета.xlsx", "работа")
}

// пункт 3: вчерашняя версия переживает много сохранений за день
func TestDailyVersionSurvives(t *testing.T) {
	dir := t.TempDir()
	now := time.Date(2026, 12, 23, 20, 0, 0, 0, time.Local)
	name := func(stem string, at time.Time) string {
		return filepath.Join(dir, fmt.Sprintf("%s (%s).xlsx", stem, at.Format(verStamp)))
	}
	morning := time.Date(2026, 12, 23, 9, 0, 0, 0, time.Local)
	for i := 0; i < 12; i++ { // сегодня: первая отложенная — вчерашнее состояние
		writeText(t, name("Смета", morning.Add(time.Duration(i)*time.Minute)), fmt.Sprint(i))
	}
	for i := 1; i <= 40; i++ { // по две в каждый из прошлых дней
		writeText(t, name("Смета", morning.AddDate(0, 0, -i)), "первая")
		writeText(t, name("Смета", morning.AddDate(0, 0, -i).Add(time.Hour)), "вторая")
	}
	copyName := name("Смета (копия)", morning)
	writeText(t, copyName, "чужая")
	pruneVersions(dir, "Смета", ".xlsx", 5, true, now)
	if _, err := os.Stat(name("Смета", morning)); err != nil {
		t.Fatal("вчерашнее состояние файла удалено")
	}
	if _, err := os.Stat(copyName); err != nil {
		t.Fatal("удалена версия другого файла «Смета (копия)»")
	}
	if n := len(ls(dir)); n != 1+5+1+29 { // сегодня 1+5, прошлые 29 дней по одной, и чужая
		t.Fatalf("осталось %d версий", n)
	}
	pruneVersions(dir, "Смета", ".xlsx", 5, false, now) // большой файл: только последние
	if n := len(ls(dir)); n != 5+1 {
		t.Fatalf("для большого файла осталось %d версий", n)
	}
}

func TestTwoVersionsInOneSecond(t *testing.T) {
	d := t.TempDir()
	m := testFiles(d)
	for _, s := range []string{"1", "2", "3"} {
		writeText(t, d+"/Смета.xlsx", s)
		must(t, m.backupOld(d+"/Смета.xlsx"))
	}
	if n := len(ls(d + "/" + oldDirName)); n != 3 {
		t.Fatalf("версий %d вместо 3", n)
	}
}

// пункт 4: другая флешка под той же буквой
func TestForeignStick(t *testing.T) {
	needFakeDisk(t)
	d, old := t.TempDir(), time.Now().Add(-time.Hour)
	src, stick := d+"/Паспорт.pdf", d+"/E"
	put(t, src, "секрет", old)
	writeText(t, stick+"/.номер-диска", "AAAA")
	m := testFiles(d)
	m.addFiles([]string{src})
	must(t, m.setCommon(stick, true))
	m.pass()
	allOK(t, m)
	// вставили чужую
	must(t, os.Rename(stick, d+"/моя"))
	writeText(t, stick+"/.номер-диска", "BBBB")
	put(t, src, "секрет 2", old.Add(time.Minute))
	m.pass()
	if _, err := os.Stat(stick + "/Паспорт.pdf"); err == nil {
		t.Fatal("файл скопирован на чужую флешку")
	}
	x := m.Files[0].Targets[0]
	if x.Status != "offline" || !x.Other {
		t.Fatalf("статус %s, other=%v", x.Status, x.Other)
	}
	// вернули свою: копия обновляется сама
	must(t, os.RemoveAll(stick))
	must(t, os.Rename(d+"/моя", stick))
	m.pass()
	allOK(t, m)
	wantText(t, stick+"/Паспорт.pdf", "секрет 2")
	// новая флешка, человек согласился
	must(t, os.RemoveAll(stick))
	writeText(t, stick+"/.номер-диска", "CCCC")
	m.pass()
	m.adoptDisk(m.Files[0].ID, stick)
	allOK(t, m)
	wantText(t, stick+"/Паспорт.pdf", "секрет 2")
	// номер сменился, но наша копия на месте (диск-облако, форматирование с возвратом файлов): вопросов нет
	writeText(t, stick+"/.номер-диска", "DDDD")
	m.pass()
	allOK(t, m)
	if m.Files[0].Targets[0].Vol != "DDDD" {
		t.Fatal("новый номер не запомнен")
	}
}

// мелочь: перевод часов на флешке FAT32
func TestClockChangeIsNotConflict(t *testing.T) {
	d, old := t.TempDir(), time.Now().Add(-48*time.Hour)
	src, dst := d+"/a.txt", d+"/флешка/a.txt"
	put(t, src, "текст", old)
	m := testFiles(d)
	m.addFiles([]string{src})
	must(t, m.setCommon(d+"/флешка", true))
	m.pass()
	must(t, os.Chtimes(dst, old.Add(time.Hour), old.Add(time.Hour)))
	m.pass()
	allOK(t, m)
	// настоящая правка копии по-прежнему видна, даже если размер и сдвиг совпали
	put(t, dst, "другй", old.Add(2*time.Hour))
	m.pass()
	if s := m.Files[0].Targets[0].Status; s != "conflict" {
		t.Fatalf("правка копии не замечена: %s", s)
	}
}

// пункт 4: наборы в архив тоже не уходят на чужую флешку
func TestPackForeignStick(t *testing.T) {
	needFakeDisk(t)
	d := t.TempDir()
	writeText(t, d+"/раб/a.txt", "1")
	writeText(t, d+"/E/.номер-диска", "AAAA")
	m := testFiles(d)
	m.Packs = []*MFPack{{ID: "p", Name: "Работа", Items: []string{d + "/раб"}, Dir: d + "/архив", Targets: []string{d + "/E"}, At: "20:00"}}
	m.buildPack("p", true)
	if m.Packs[0].Status != "ok" || len(ls(d+"/E")) != 2 {
		t.Fatalf("%s: %v", m.Packs[0].Msg, ls(d+"/E"))
	}
	must(t, os.Rename(d+"/E", d+"/моя"))
	writeText(t, d+"/E/.номер-диска", "BBBB")
	m.buildPack("p", true)
	if m.Packs[0].Status != "err" || len(ls(d+"/E")) != 1 {
		t.Fatalf("%s: %v", m.Packs[0].Msg, ls(d+"/E"))
	}
	must(t, os.RemoveAll(d+"/E"))
	must(t, os.Rename(d+"/моя", d+"/E"))
	m.buildPack("p", true)
	if m.Packs[0].Status != "ok" {
		t.Fatal(m.Packs[0].Msg)
	}
}

// ---------- пункт 5: «Переезд» ----------

func moveHome(t *testing.T) string {
	t.Helper()
	d := t.TempDir()
	t.Setenv("USERPROFILE", d+"/дом")
	t.Setenv("HOME", d+"/дом")
	t.Setenv("APPDATA", d+"/дом/AppData/Roaming")
	t.Setenv("LOCALAPPDATA", d+"/дом/AppData/Local")
	return d
}

func runCollect(t *testing.T, m *moveJob, dest string, keys ...string) string {
	t.Helper()
	if !m.begin() {
		t.Fatal("задание занято")
	}
	if m.parts == nil {
		m.parts = userFolders()
	}
	k := map[string]bool{}
	for _, x := range keys {
		k[x] = true
	}
	m.collect(dest, k)
	return filepath.Join(dest, "Переезд "+time.Now().Format("2006-01-02"))
}

func TestMoveListsWhatWasNotCopied(t *testing.T) {
	needFakeDisk(t)
	d, old := moveHome(t), time.Now().Add(-time.Hour)
	put(t, d+"/дом/Documents/план.txt", "план", old)
	put(t, d+"/дом/Documents/закрыто/важное.txt", "важное", old)
	big := d + "/дом/Documents/фильм.mkv"
	put(t, big, "", old)
	must(t, os.Truncate(big, 5<<30)) // «пустой» файл на 5 ГБ, места не занимает
	must(t, os.Chtimes(big, old, old))
	must(t, os.Symlink(d+"/дом", d+"/дом/Documents/Моя музыка"))
	writeText(t, d+"/E/.номер-диска", "AAAA")
	writeText(t, d+"/E/.фс", "FAT32")
	locked := os.Getuid() != 0
	if locked {
		must(t, os.Chmod(d+"/дом/Documents/закрыто", 0))
		defer os.Chmod(d+"/дом/Documents/закрыто", 0o755)
	}
	var m moveJob
	root := runCollect(t, &m, d+"/E", "docs")
	list := readText(t, filepath.Join(root, failListName))
	if !strings.Contains(list, "фильм.mkv") || !strings.Contains(list, "FAT32") {
		t.Fatalf("файл больше 4 ГБ не назван: %s", list)
	}
	if locked && (!strings.Contains(list, "закрыто") || !strings.Contains(list, "нет доступа")) {
		t.Fatalf("закрытая папка не названа: %s", list)
	}
	if strings.Contains(list, "Моя музыка") {
		t.Fatal("ссылка попала в список ошибок")
	}
	if !strings.Contains(m.err, "Не скопировалось") {
		t.Fatalf("окно молчит: %q", m.err)
	}
	wantText(t, root+"/Папки/Документы/план.txt", "план")
	// причину устранили — список исчезает
	must(t, os.Remove(big))
	if locked {
		must(t, os.Chmod(d+"/дом/Documents/закрыто", 0o755))
	}
	runCollect(t, &m, d+"/E", "docs")
	if _, err := os.Stat(filepath.Join(root, failListName)); err == nil || m.err != "" {
		t.Fatalf("старый список остался, %q", m.err)
	}
}

func TestMoveNoSpace(t *testing.T) {
	d := moveHome(t)
	big := d + "/дом/Documents/образ.iso"
	writeText(t, big, "")
	if runtime.GOOS == "windows" { // иначе Windows сразу занимает место под весь файл
		must(t, exec.Command("fsutil", "sparse", "setflag", filepath.FromSlash(big)).Run())
	}
	must(t, os.Truncate(big, 1<<43)) // 8 ТБ
	var m moveJob
	root := runCollect(t, &m, d+"/E", "docs")
	if !strings.Contains(m.err, "Нужно") || m.result != "" {
		t.Fatalf("%q %q", m.text, m.err)
	}
	if _, err := os.Stat(root); err == nil {
		t.Fatal("осталась пустая папка")
	}
}

func TestMoveStopAndContinue(t *testing.T) {
	d := moveHome(t)
	for i := 0; i < 5; i++ {
		writeText(t, fmt.Sprintf("%s/дом/Documents/%d.txt", d, i), "x")
	}
	var m moveJob
	m.begin()
	m.stop = true
	m.parts = userFolders()
	m.collect(d+"/E", map[string]bool{"docs": true})
	root := d + "/E/Переезд " + time.Now().Format("2006-01-02")
	if !strings.Contains(readText(t, root+"/ЧТО ВНУТРИ.txt"), "сбор остановлен") || !strings.HasPrefix(m.text, "Остановлено") {
		t.Fatalf("%q", m.text)
	}
	if m.begin(); !m.running || m.begin() {
		t.Fatal("второе задание не должно начинаться, пока идёт первое")
	}
	m.running = false
	runCollect(t, &m, d+"/E", "docs")
	if n := len(ls(root + "/Папки/Документы")); n != 5 {
		t.Fatalf("после продолжения файлов %d", n)
	}
}

func TestCopyStopsInsideBigFile(t *testing.T) {
	d := t.TempDir()
	writeText(t, d+"/a", strings.Repeat("x", 3<<20))
	n := 0
	err := copyFileStop(d+"/a", d+"/b", time.Now(), func() bool { n++; return n > 1 })
	if err != errStopped || len(ls(d)) != 1 {
		t.Fatalf("%v %v", err, ls(d))
	}
}

func TestMoveGameSaves(t *testing.T) {
	d := moveHome(t)
	h := d + "/дом"
	files := map[string]string{
		"AppData/Roaming/Axolot Games/Scrap Mechanic/User/User_1/Save/Survival/мир.db": "Scrap Mechanic/Scrap Mechanic/User/User_1/Save/Survival/мир.db",
		"AppData/Roaming/.minecraft/saves/Мир/level.dat":                               "Minecraft/Мир/level.dat",
		"AppData/Local/Игра/Saved/SaveGames/1.sav":                                     "Local/Игра/Saved/SaveGames/1.sav",
		"AppData/LocalLow/Студия/Игра/save.json":                                       "LocalLow/Студия/Игра/save.json",
		"Saved Games/x/1.dat": "Saved Games/x/1.dat",
	}
	for p := range files {
		writeText(t, h+"/"+p, p)
	}
	writeText(t, h+"/AppData/LocalLow/Microsoft/мусор.bin", "нет")
	writeText(t, h+"/AppData/Local/Игра/Cache/мусор.bin", "нет")
	var m moveJob
	root := runCollect(t, &m, d+"/E", "saves")
	if got := ls(filepath.Join(root, savesDir)); len(got) != len(files) {
		t.Fatalf("скопировано: %v", got)
	}
	for from, to := range files {
		wantText(t, filepath.Join(root, savesDir, to), from)
	}
	// новый компьютер
	must(t, os.RemoveAll(h))
	m.begin()
	m.restore(root)
	for p := range files {
		wantText(t, h+"/"+p, p)
	}
}

// ---------- пункт 6: сон компьютера ----------

func TestSleepDoesNotCloseProgram(t *testing.T) {
	h := &Hub{}
	const t0 = int64(1_000_000)
	h.lastPing.Store(t0)
	if h.idle(t0+100, t0+110, 10, 120) {
		t.Fatal("закрылись раньше срока")
	}
	if h.idle(t0+110, t0+8*3600, 10, 120) {
		t.Fatal("закрылись сразу после сна")
	}
	if h.idle(t0+8*3600, t0+8*3600+10, 10, 120) {
		t.Fatal("не дали окну проснуться")
	}
	if !h.idle(t0+8*3600+120, t0+8*3600+130, 10, 120) {
		t.Fatal("окна нет, а программа не закрылась")
	}
	h.move.running = true
	if h.idle(t0+8*3600+120, t0+8*3600+130, 10, 120) {
		t.Fatal("закрылись посреди «Переезда»")
	}
}

// ---------- пункт 7: копия браузера ----------

func TestBrowserBackupHasKey(t *testing.T) {
	d := t.TempDir()
	writeText(t, d+"/Chrome/Local State", "ключ")
	writeText(t, d+"/Chrome/Default/Login Data", "пароли")
	writeText(t, d+"/Chrome/Default/Bookmarks", "закладки")
	writeText(t, d+"/Opera/Local State", "ключ оперы") // у Opera профиль и корень — одна папка
	writeText(t, d+"/Opera/Bookmarks", "закладки")
	writeText(t, d+"/FF/abc.default/key4.db", "ключ")
	defs := []browserDef{{Name: "Chrome", Dir: d + "/Chrome"}, {Name: "Opera", Dir: d + "/Opera"}, {Name: "Firefox", Dir: d + "/FF", Firefox: true}}
	out := d + "/копия"
	must(t, backupBrowsersTo(out, defs))
	wantText(t, out+"/Chrome/Local State", "ключ")
	wantText(t, out+"/Chrome/Default/Login Data", "пароли")
	wantText(t, out+"/Opera/Local State", "ключ оперы")
	wantText(t, out+"/Firefox/abc.default/key4.db", "ключ")
	if b, _ := os.ReadFile(out + "/ЧТО ЭТО.txt"); !strings.Contains(string(b), "НЕ откроются") {
		t.Fatal("в пояснении нет честного предупреждения")
	}
	if backupBrowsersTo(d+"/пусто", []browserDef{{Name: "Нет", Dir: d + "/нет"}}) == nil {
		t.Fatal("нет браузеров, а ошибки нет")
	}
}

// ---------- пункт 8: «Фото» не удаляет последнюю копию ----------

func TestDupesKeepLastCopy(t *testing.T) {
	d := t.TempDir()
	mk := func(name string) string {
		p := filepath.Join(d, name)
		writeText(t, p, "снимок")
		return p
	}
	res := &DupeResult{Recs: map[string]*Rec{}}
	group := func(names ...string) *Group {
		g := &Group{}
		for _, n := range names {
			p := mk(n)
			st, _ := os.Stat(p)
			res.Recs[p] = &Rec{Path: p, Size: st.Size(), MTime: st.ModTime().UnixNano()}
			g.Paths = append(g.Paths, p)
		}
		return g
	}
	res.Exact = []*Group{group("a1", "a2"), group("b1", "b2"), group("c1", "c2", "c3"), group("d1", "d2"), group("e1", "e2")}
	res.Similar = []*Group{group("s1", "s2"), group("t1", "t2")}
	p := func(n string) string { return filepath.Join(d, n) }
	must(t, os.Remove(p("b1")))                                    // остающийся пропал
	must(t, os.Remove(p("c1")))                                    // один пропал, другой остающийся на месте
	must(t, os.WriteFile(p("d1"), []byte("другое фото"), 0o644))   // остающийся изменили
	must(t, os.WriteFile(p("s1"), []byte("подправленное"), 0o644)) // похожий может отличаться
	must(t, os.Remove(p("t1")))                                    // похожий пропал
	marks := map[string]bool{p("a2"): true, p("b2"): true, p("c3"): true, p("d2"): true, p("e1"): true, p("e2"): true, p("s2"): true, p("t2"): true}
	got := res.lastCopies(marks)
	want := map[string]bool{p("b2"): true, p("d2"): true, p("t2"): true}
	if len(got) != len(want) {
		t.Fatalf("не трогаю %v, а надо %v", got, want)
	}
	for k := range want {
		if !got[k] {
			t.Fatalf("удалил бы последнюю копию %s", k)
		}
	}
}

// ---------- пункт 11: новая папка программы ----------

func TestNewFolderOffersOldData(t *testing.T) {
	d := t.TempDir()
	memo := d + "/профиль.txt"
	old := lastPlace{Root: d + "/v1/Данные", Exe: d + "/v1"}
	now := lastPlace{Root: d + "/v2/Данные", Exe: d + "/v2"}
	// первый запуск: предлагать нечего, место запомнили
	must(t, os.MkdirAll(old.Root, 0o755))
	checkPlace(memo, old)
	writeText(t, old.Root+"/token", "1")
	writeText(t, old.Root+"/files.json", "список")
	writeText(t, old.Root+"/Фото/settings.json", "архив")
	writeText(t, old.Root+"/окно/мусор", "профиль окна")
	writeText(t, old.Root+"/.задания-Windows.txt", "старый exe")
	writeText(t, d+"/v1/Оптимизатор/journal.json", "отмена")
	writeText(t, d+"/v1/Оптимизатор/backup/a.reg", "реестр")
	checkPlace(memo, old)
	if pendingTake(old.Root) != "" {
		t.Fatal("предлагаем взять данные у самих себя")
	}
	// новая версия в новой папке
	must(t, os.MkdirAll(now.Root, 0o755))
	checkPlace(memo, now)
	if pendingTake(now.Root) != old.Root {
		t.Fatalf("не предложили прежние данные: %q", pendingTake(now.Root))
	}
	writeText(t, now.Root+"/files.json", "пусто")
	checkPlace(memo, now) // ещё один запуск без ответа
	if pendingTake(now.Root) != old.Root || readPlace(memo).Root != old.Root {
		t.Fatal("после перезапуска вопрос потерялся")
	}
	must(t, agreeTake(now, readPlace(filepath.Join(now.Root, askTakeFile))))
	checkPlace(memo, now)
	takeData(now.Root)
	wantText(t, now.Root+"/files.json", "список")
	wantText(t, now.Root+"/Фото/settings.json", "архив")
	wantText(t, now.Exe+"/Оптимизатор/journal.json", "отмена")
	wantText(t, now.Exe+"/Оптимизатор/backup/a.reg", "реестр")
	wantText(t, old.Root+"/files.json", "список") // прежняя папка не тронута
	if g, _ := filepath.Glob(now.Root + "/до переноса */files.json"); len(g) != 1 {
		t.Fatal("файл новой папки пропал, а должен был отложиться")
	}
	for _, n := range []string{"token", "окно", ".задания-Windows.txt", doTakeFile, askTakeFile} {
		if _, err := os.Stat(filepath.Join(now.Root, n)); err == nil {
			t.Fatalf("лишнее в новой папке: %s", n)
		}
	}
	checkPlace(memo, now)
	if readPlace(memo).Root != now.Root || pendingTake(now.Root) != "" {
		t.Fatal("новое место не запомнилось")
	}
}

func TestNewFolderCustomPlace(t *testing.T) {
	d := t.TempDir()
	data := d + "/D/Чистка PiCi — данные"
	writeText(t, data+"/files.json", "список")
	writeText(t, d+"/v1/"+dataPointer, "\uFEFF"+data+"\r\n")
	now := lastPlace{Root: d + "/v2/Данные", Exe: d + "/v2"}
	must(t, os.MkdirAll(now.Root, 0o755))
	from, err := findPlace(d + "/v1")
	if err != nil || !from.Custom || from.Root != data {
		t.Fatalf("%+v %v", from, err)
	}
	must(t, agreeTake(now, from))
	b, _ := os.ReadFile(filepath.Join(now.Exe, dataPointer))
	if !strings.Contains(string(b), data) {
		t.Fatal("новая папка не указывает на выбранное место")
	}
	if _, err := findPlace(d + "/D"); err == nil {
		t.Fatal("приняли случайную папку за данные программы")
	}
}

// ---------- мелочи ----------

func TestWifiAnyLanguage(t *testing.T) {
	for name, s := range map[string]string{
		"ru": "    SSID                   : Дом\r\n    BSSID                  : aa:bb:cc:dd:ee:ff\r\n    Диапазон               : 5 ГГц\r\n    Канал                  : 44\r\n    Скорость приема (Мбит/с)  : 433.3\r\n    Скорость передачи (Мбит/с): 866\r\n    Сигнал                 : 78%\r\n",
		"uk": "    SSID                   : Дом\r\n    Канал                  : 44\r\n    Швидкiсть прийому (Мбiт/с)  : 433.3\r\n    Швидкiсть передавання (Мбiт/с): 866\r\n    Сигнал                 : 78%\r\n",
		"en": "    SSID                   : Дом\r\n    Band                   : 5 GHz\r\n    Channel                : 44\r\n    Receive rate (Mbps)    : 433.3\r\n    Transmit rate (Mbps)   : 866\r\n    Signal                 : 78%\r\n",
	} {
		var ni netInfo
		ni.readWifi(parseKV(s))
		if ni.SSID != "Дом" || ni.Signal != 78 || ni.Channel != "44" || ni.Rate != "433.3 Мбит/с" || !strings.HasPrefix(ni.Band, "5 ") {
			t.Fatalf("%s: %+v", name, ni)
		}
	}
}

func TestScriptSums(t *testing.T) {
	files := []string{"../masterskaya/MasterOchistki.ps1", "../optimizer/PCOpt.ps1"}
	if os.Getenv("PICI_UPDATE_SUMS") != "" {
		scriptSums = ""
		for _, f := range files {
			b, err := os.ReadFile(f)
			must(t, err)
			scriptSums += scriptSum(b) + "  " + filepath.Base(f) + "\n"
		}
		must(t, os.WriteFile("scripts.sha256", []byte(scriptSums), 0o644))
	}
	for _, f := range files {
		if err := checkScript(f); err != nil {
			t.Fatalf("сценарий изменился, а сумма в scripts.sha256 старая: %v", err)
		}
	}
	bad := filepath.Join(t.TempDir(), "PCOpt.ps1")
	b, _ := os.ReadFile(files[1])
	must(t, os.WriteFile(bad, append(b, ' '), 0o644))
	if checkScript(bad) == nil || checkScript(bad+".нет") == nil {
		t.Fatal("изменённый или пропавший сценарий прошёл проверку")
	}
}
