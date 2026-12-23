//go:build windows

package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Проверки вкладок 6, 9 и 10 на настоящей Windows. Всё делается на пробных папках и записях.

func TestWindowsListDir(t *testing.T) {
	d := t.TempDir()
	os.MkdirAll(filepath.Join(d, "Папка", "Внутри"), 0o755)
	os.WriteFile(filepath.Join(d, "Папка", "Внутри", "файл.bin"), make([]byte, 12345), 0o644)
	os.WriteFile(filepath.Join(d, "один.txt"), make([]byte, 7), 0o644)
	if out, err := exec.Command("cmd", "/c", "mklink", "/J", filepath.Join(d, "ссылка"), filepath.Join(d, "Папка")).CombinedOutput(); err != nil {
		t.Fatal(string(out))
	}
	es, err := listDir(d, nil)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]dirEnt{}
	for _, e := range es {
		got[e.name] = e
	}
	if len(got) != 2 || !got["Папка"].dir || got["один.txt"].size != 7 {
		t.Fatalf("%+v", es)
	}
	if n := treeSize(d); n != 12345+7 {
		t.Fatalf("размер папки %d: ссылка посчитана второй раз?", n)
	}
	if _, err := listDir(filepath.Join(d, "нет такой"), nil); err == nil {
		t.Fatal("нет папки, а ошибки нет")
	}
}

func TestWindowsDisks(t *testing.T) {
	ds := spaceDisks()
	if len(ds) == 0 {
		t.Fatal("дисков не видно")
	}
	for _, d := range ds {
		t.Logf("%+v корзина %+v", d, recycleBin(d.Root))
		if d.Total <= 0 || d.Free <= 0 || d.Free > d.Total {
			t.Errorf("диск %+v", d)
		}
	}
	e := spaceEnv()
	if e.win == "" || e.home == "" || len(e.known) < 4 {
		t.Errorf("%+v", e)
	}
	if _, lock := e.rule(filepath.Join(os.Getenv("SystemRoot"), "System32")); lock != "win" {
		t.Error("System32 не под замком")
	}
}

// Весь диск C: сервера, как его посчитает вкладка «Место»: сумма должна сойтись с занятым местом.
func TestWindowsSpaceScan(t *testing.T) {
	h := &Hub{dir: t.TempDir(), dataDir: t.TempDir()}
	start := time.Now()
	if err := h.spStart(`C:\`); err != nil {
		t.Fatal(err)
	}
	s := &h.space
	for {
		time.Sleep(200 * time.Millisecond)
		s.mu.Lock()
		run := s.running
		s.mu.Unlock()
		if run == "" {
			break
		}
		if time.Since(start) > 100*time.Second && !s.stop.Load() {
			s.stop.Store(true)
			t.Logf("остановил через 100 с")
		}
	}
	d := time.Since(start)
	t.Logf("файлов %d, посчитано %d МБ из занятых %d МБ за %v (%.0f файлов в секунду)", s.files.Load(), s.bytes.Load()>>20, s.used>>20, d, float64(s.files.Load())/d.Seconds())
	tr := s.trees[`C:\`]
	if tr == nil {
		t.Skip("не успел за отведённое время: ", s.err)
	}
	for _, r := range tr.rows(tr.root) {
		t.Logf("%-40s %8d МБ %s %s", r.Name, r.Size>>20, r.Cat, r.Lock)
	}
	if got := s.bytes.Load(); got < s.used/2 || got > s.used*13/10 {
		t.Errorf("сумма не сходится с занятым местом: %d и %d", got, s.used)
	}
}

func TestWindowsDrivers(t *testing.T) {
	l, err := listDrivers()
	if err != nil {
		t.Fatal(err)
	}
	infs, _ := filepath.Glob(filepath.Join(os.Getenv("SystemRoot"), "INF", "oem*.inf"))
	t.Logf("oem*.inf: %d, в списке: %d, подключённых устройств с драйвером: %d", len(infs), len(l), len(presentDrivers()))
	for _, d := range l {
		t.Logf("%+v", d)
		if d.Ver == "" || d.Prov == "" || d.Size == 0 {
			t.Errorf("неполная запись: %+v", d)
		}
	}
	if len(infs) > 0 && len(l) == 0 {
		t.Error("драйверы есть, а список пуст")
	}
	if len(presentDrivers()) == 0 {
		t.Error("не видно ни одного подключённого устройства")
	}
}

func TestWindowsProgs(t *testing.T) {
	l, err := listProgs()
	if err != nil {
		t.Error(err)
	}
	if len(l) < 5 {
		t.Fatalf("в списке только %d", len(l))
	}
	n := map[string]int{}
	for _, p := range l {
		n[p.Kind+"/"+p.Lock]++
		t.Logf("%-7s %-5s %s | %s | %s | %s %s", p.Kind, p.Lock, p.Name, p.Pub, p.Date, p.exe, p.args)
	}
	t.Log(n)
	if len(installedDirs()) == 0 {
		t.Error("папок программ не видно")
	}
	start := time.Now()
	pl := progPlaces()
	k := map[string]int{}
	for _, x := range pl.ptrs {
		k[x.Kind]++
	}
	t.Logf("ярлыки, автозапуск, задания, службы: %v за %v; папки: %v", k, time.Since(start), pl.dirs)
	if k["svc"] == 0 || k["lnk"] == 0 {
		t.Error("ярлыков или служб не видно")
	}
	if len(pl.keys(`HKCU:\Software`)) == 0 || len(pl.keys(`HKLM:\SOFTWARE`)) == 0 {
		t.Error("ключей реестра не видно")
	}
}

type fixRes struct {
	RP  string `json:"rp"`
	Res []struct {
		ID, Msg string
		OK      bool
		Undo    map[string]string
	}
}

func runFix(t *testing.T, h *Hub, acts ...secAct) fixRes {
	t.Helper()
	in, out := filepath.Join(h.dataDir, "задание.json"), filepath.Join(h.dataDir, "итог.json")
	os.Remove(out)
	b, _ := json.Marshal(map[string]any{"qdir": h.secQDir(), "restore": false, "acts": acts, "prog": filepath.Join(h.dataDir, "ход.txt"), "what": ""})
	os.WriteFile(in, b, 0o644)
	if o, err := exec.Command("powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", h.psFile("исправление.ps1", secFixPS), "-In", in, "-Out", out).CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, oemText(o))
	}
	b, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	var r fixRes
	if err := json.Unmarshal(b, &r); err != nil {
		t.Fatal(err, string(b))
	}
	for _, x := range r.Res {
		t.Logf("%s %v %s %v", x.ID, x.OK, x.Msg, x.Undo)
	}
	return r
}

func hasKey(k string) bool { return exec.Command("reg", "query", k).Run() == nil }

// Пробная программа со своим удалением: удаление запускает вторую программу и заканчивается раньше неё, как бывает у настоящих.
func TestWindowsUninstall(t *testing.T) {
	d := t.TempDir()
	h := &Hub{dir: d, dataDir: filepath.Join(d, "данные")}
	os.MkdirAll(h.dataDir, 0o755)
	app := filepath.Join(d, "Пробная программа")
	os.MkdirAll(filepath.Join(app, "внутри"), 0o755)
	os.WriteFile(filepath.Join(app, "внутри", "настройки.ini"), []byte("x=1"), 0o644)
	const reg, ps = `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\PiciProba`, `HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\PiciProba`
	defer exec.Command("reg", "delete", reg, "/f").Run()
	un := filepath.Join(app, "un.cmd")
	os.WriteFile(filepath.Join(d, "late.cmd"), []byte("@echo off\r\nping -n 4 127.0.0.1 >nul\r\nreg delete "+reg+" /f\r\n"), 0o644)
	os.WriteFile(un, []byte("@echo off\r\nstart \"\" /min cmd /c \"%~dp0..\\late.cmd\"\r\nexit /b 0\r\n"), 0o644)
	add := func() {
		for _, v := range [][]string{{"DisplayName", "Пробная программа 1.0"}, {"UninstallString", `"` + un + `" /тихо`}, {"InstallLocation", app}} {
			if o, err := exec.Command("reg", "add", reg, "/v", v[0], "/d", v[1], "/f").CombinedOutput(); err != nil {
				t.Fatal(oemText(o))
			}
		}
	}
	find := func() *prog {
		l, _ := listProgs()
		for i := range l {
			if strings.EqualFold(l[i].reg, ps) {
				return &l[i]
			}
		}
		return nil
	}
	add()
	p := find()
	if p == nil {
		t.Fatal("пробной программы нет в списке")
	}
	if p.Name != "Пробная программа 1.0" || p.Kind != "app" || p.Lock != "" || p.exe != un || p.args != "/тихо" || !p.user {
		t.Fatalf("%+v", *p)
	}
	act := p.journal().acts[0]
	act.ID = "a.0"
	start := time.Now()
	r := runFix(t, h, act)
	t.Logf("удаление заняло %v", time.Since(start))
	if !r.Res[0].OK || hasKey(reg) {
		t.Fatal("не удалилась или не дождались")
	}
	// человек отменил удаление: запись на месте — так и говорим
	add()
	os.WriteFile(un, []byte("@exit /b 1\r\n"), 0o644)
	if r = runFix(t, h, act); r.Res[0].OK {
		t.Fatal("удаление отменено, а записано как сделанное")
	}
	// остановлено человеком
	os.WriteFile(filepath.Join(h.dataDir, "ход.txt.стоп"), nil, 0o644)
	if r = runFix(t, h, act); r.Res[0].OK || !strings.Contains(r.Res[0].Msg, "Остановлено") {
		t.Fatal("«Остановить» не сработало")
	}
	os.Remove(filepath.Join(h.dataDir, "ход.txt.стоп"))
	// битая запись
	os.Remove(un)
	p = find()
	if p == nil || p.Kind != "broken" {
		t.Fatalf("битая запись: %+v", p)
	}
	act = p.journal().acts[0]
	if r = runFix(t, h, act); !r.Res[0].OK || hasKey(reg) {
		t.Fatal("битая запись осталась")
	}
	if r = runFix(t, h, secAct{Kind: r.Res[0].Undo["kind"], Args: r.Res[0].Undo}); !r.Res[0].OK || find() == nil {
		t.Fatal("запись не вернулась")
	}
	// остатки: папка в карантин и обратно
	r = runFix(t, h, secAct{Kind: "quardir", Args: map[string]string{"path": app}})
	if !r.Res[0].OK || pathExists(app) || !pathExists(filepath.Join(r.Res[0].Undo["from"], "внутри", "настройки.ini")) {
		t.Fatal("папка не в карантине")
	}
	if r = runFix(t, h, secAct{Kind: "unquardir", Args: r.Res[0].Undo}); !r.Res[0].OK || !pathExists(filepath.Join(app, "внутри", "настройки.ini")) {
		t.Fatal("папка не вернулась")
	}
	// занятая папка остаётся на месте целой
	f, _ := os.Open(filepath.Join(app, "внутри", "настройки.ini"))
	r = runFix(t, h, secAct{Kind: "quardir", Args: map[string]string{"path": app}})
	f.Close()
	if r.Res[0].OK || !pathExists(filepath.Join(app, "внутри", "настройки.ini")) {
		t.Fatal("занятая папка")
	}
	// Windows и корни трогать нельзя
	for _, bad := range []string{`C:\Users`, os.Getenv("SystemRoot") + `\Temp`} {
		if r = runFix(t, h, secAct{Kind: "quardir", Args: map[string]string{"path": bad}}); r.Res[0].OK {
			t.Fatal("унесла " + bad)
		}
	}
}

// Старый драйвер: копия, удаление, возврат — на настоящем драйвере, которым на сервере никто не пользуется.
func TestWindowsDriverRoundTrip(t *testing.T) {
	if os.Getenv("GITHUB_ACTIONS") == "" {
		t.Skip("только на сервере GitHub")
	}
	d := t.TempDir()
	h := &Hub{dir: d, dataDir: d}
	l, _ := listDrivers()
	for _, x := range l {
		if x.State == "used" {
			continue
		}
		dst := filepath.Join(d, "копии", "драйвер")
		r := runFix(t, h, secAct{Kind: "drvdel", Args: map[string]string{"oem": x.Oem, "inf": x.Inf, "dir": x.Dir, "dst": dst}})
		if !r.Res[0].OK {
			t.Logf("%s: %s", x.Dev, r.Res[0].Msg)
			continue
		}
		if r = runFix(t, h, secAct{Kind: "drvadd", Args: r.Res[0].Undo}); !r.Res[0].OK {
			t.Fatal("драйвер не вернулся: ", r.Res[0].Msg)
		}
		return
	}
	t.Skip("на сервере нет свободных драйверов")
}

// Весь путь вкладки «Программы», как по кнопкам: список, удаление двух пробных программ (для всех и только для себя),
// поиск остатков, уборка в карантин и возврат. Точка восстановления и права администратора настоящие.
func TestWindowsProgsWholePath(t *testing.T) {
	if os.Getenv("GITHUB_ACTIONS") == "" {
		t.Skip("только на сервере GitHub")
	}
	d := t.TempDir()
	h := &Hub{dir: filepath.Join(d, "программа"), dataDir: filepath.Join(d, "данные")}
	os.MkdirAll(h.dataDir, 0o755)
	run := func(name string, a ...string) {
		t.Helper()
		if o, err := exec.Command(name, a...).CombinedOutput(); err != nil {
			t.Fatal(name, a, oemText(o))
		}
	}
	type app struct{ name, root, key, dir, cfg, lnk string }
	apps := []app{{name: "Писи Проба Общая", root: "HKLM"}, {name: "Писи Проба Своя", root: "HKCU"}}
	for i := range apps {
		a := &apps[i]
		a.key = a.root + `\Software\Microsoft\Windows\CurrentVersion\Uninstall\` + a.name
		a.dir = filepath.Join(os.Getenv("ProgramFiles"), a.name)
		a.cfg = filepath.Join(os.Getenv("APPDATA"), a.name)
		a.lnk = filepath.Join(os.Getenv("USERPROFILE"), "Desktop", a.name+".lnk")
		os.MkdirAll(a.dir, 0o755)
		os.MkdirAll(a.cfg, 0o755)
		os.WriteFile(filepath.Join(a.dir, "prog.exe"), []byte("x"), 0o644)
		os.WriteFile(filepath.Join(a.cfg, "настройки.ini"), []byte("x"), 0o644)
		// удаление убирает только свою запись, всё остальное бросает
		os.WriteFile(filepath.Join(a.dir, "un.cmd"), []byte("@chcp 65001 >nul\r\n@reg delete \""+a.key+"\" /f\r\n"), 0o644)
		run("reg", "add", a.key, "/v", "DisplayName", "/d", a.name+" 1.2", "/f")
		run("reg", "add", a.key, "/v", "UninstallString", "/d", filepath.Join(a.dir, "un.cmd"), "/f")
		run("reg", "add", a.key, "/v", "InstallLocation", "/d", a.dir, "/f")
		run("reg", "add", `HKCU\Software\`+a.name, "/v", "x", "/d", "1", "/f")
		run("reg", "add", `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, "/v", a.name, "/d", `"`+filepath.Join(a.dir, "prog.exe")+`" /фон`, "/f")
		run("powershell", "-NoProfile", "-Command", `$s=(New-Object -ComObject WScript.Shell).CreateShortcut('`+a.lnk+`'); $s.TargetPath='`+filepath.Join(a.dir, "prog.exe")+`'; $s.Save()`)
		defer func() {
			exec.Command("reg", "delete", a.key, "/f").Run()
			exec.Command("reg", "delete", `HKCU\Software\`+a.name, "/f").Run()
			exec.Command("reg", "delete", `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, "/v", a.name, "/f").Run()
			os.RemoveAll(a.dir)
			os.RemoveAll(a.cfg)
			os.Remove(a.lnk)
		}()
	}
	wait := func(what string) {
		t.Helper()
		start := time.Now()
		for time.Since(start) < 3*time.Minute {
			time.Sleep(300 * time.Millisecond)
			w := h.secWork("prog")
			if w["fixBusy"] != true && !h.progsBusy() {
				t.Logf("%s: %v, %v", what, time.Since(start), w["fixMsg"])
				for _, j := range w["journal"].([]secJournal) {
					t.Logf("    %s | %s | %s | отмен: %d", j.Title, j.State, j.Msg, len(j.Undo))
				}
				return
			}
		}
		t.Fatal(what, ": не дождался")
	}
	h.progsScan()
	var keys []string
	for _, p := range h.progs.list {
		if strings.HasPrefix(p.Name, "Писи Проба") {
			t.Logf("%+v", p)
			keys = append(keys, p.Key)
		}
	}
	if len(keys) != 2 {
		t.Fatal("в списке не обе пробные программы: ", keys)
	}
	if err := h.progsRemove(keys); err != nil {
		t.Fatal(err)
	}
	wait("удаление")
	for _, a := range apps {
		if hasKey(a.key) {
			t.Error("осталась запись: " + a.name)
		}
	}
	if len(h.progs.left) != 2 {
		t.Fatalf("остатки: %+v", h.progs.left)
	}
	for len(h.progs.left) > 0 {
		l := h.progs.left[0]
		var all []int
		kinds := map[string]int{}
		for i, it := range l.Items {
			t.Logf("  остаток %s: %+v", l.Name, it)
			kinds[it.Kind]++
			all = append(all, i)
		}
		if kinds["dir"] != 2 || kinds["lnk"] != 1 || kinds["run"] != 1 || kinds["reg"] != 1 || len(l.Items) != 5 {
			t.Errorf("%s: нашлось не то: %v", l.Name, kinds)
		}
		n := len(h.progs.left)
		if err := h.progsClean(l.ID, all, false); err != nil {
			t.Fatal(err)
		}
		wait("уборка")
		if len(h.progs.left) >= n {
			time.Sleep(time.Second)
			if len(h.progs.left) >= n {
				t.Fatal("остатки не ушли из списка")
			}
		}
	}
	there := func(a app) string {
		s := ""
		for _, x := range []bool{pathExists(filepath.Join(a.dir, "prog.exe")), pathExists(filepath.Join(a.cfg, "настройки.ini")), pathExists(a.lnk), hasKey(`HKCU\Software\` + a.name),
			exec.Command("reg", "query", `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, "/v", a.name).Run() == nil} {
			if x {
				s += "1"
			} else {
				s += "0"
			}
		}
		return s
	}
	for _, a := range apps {
		if s := there(a); s != "00000" {
			t.Errorf("%s: после уборки осталось %s", a.name, s)
		}
	}
	for _, j := range h.secWork("prog")["journal"].([]secJournal) {
		if strings.HasPrefix(j.Title, "Остатки") {
			if err := h.secUndo(j.ID); err != nil {
				t.Fatal(err)
			}
			wait("возврат")
		}
	}
	for _, a := range apps {
		if s := there(a); s != "11111" {
			t.Errorf("%s: вернулось не всё: %s", a.name, s)
		}
	}
}
