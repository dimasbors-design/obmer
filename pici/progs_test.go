package main

import (
	"strings"
	"testing"
)

func TestSplitUninstall(t *testing.T) {
	has := func(p string) bool {
		return p == `C:\Program Files\My App\unins.exe` || p == `C:\Tools\a.exe b\un.exe`
	}
	for _, c := range [][3]string{
		{`"C:\Program Files\X\unins000.exe" /SILENT`, `C:\Program Files\X\unins000.exe`, `/SILENT`},
		{`C:\Program Files\My App\unins.exe /x`, `C:\Program Files\My App\unins.exe`, `/x`},
		{`C:\Program Files\My App\unins.exe`, `C:\Program Files\My App\unins.exe`, ``},
		{`C:\Tools\a.exe b\un.exe -q`, `C:\Tools\a.exe b\un.exe`, `-q`},
		{`RunDll32.EXE "C:\Program Files\N\x.dll",Uninstall`, `RunDll32.EXE`, `"C:\Program Files\N\x.dll",Uninstall`},
		{`C:\Нет её\u.exe /S`, `C:\Нет её\u.exe`, `/S`},
	} {
		if e, a := splitCmd(c[0], has); e != c[1] || a != c[2] {
			t.Errorf("%s → %q %q", c[0], e, a)
		}
	}
}

func TestProgSortOut(t *testing.T) {
	exists := func(p string) bool { return !strings.Contains(p, "Нет") && !strings.HasPrefix(p, `E:`) }
	const g = `{12345678-1234-1234-1234-123456789ABC}`
	for _, c := range []struct {
		p          prog
		kind, lock string
	}{
		{prog{Name: "VLC media player", cmd: `"C:\Program Files\VLC\uninstall.exe"`}, "app", ""},
		{prog{Name: "Microsoft Visual C++ 2015-2022 Redistributable (x64)", cmd: `"C:\a\vc.exe" /uninstall`}, "app", "need"},
		{prog{Name: "Microsoft .NET Runtime - 8.0.1 (x64)", cmd: `MsiExec.exe /X` + g}, "app", "need"},
		{prog{Name: "Microsoft Edge", cmd: `"C:\a\setup.exe"`}, "app", "win"},
		{prog{Name: "NVIDIA Графический драйвер 591.86", cmd: `x.exe`}, "app", "drv"},
		{prog{Name: "Realtek High Definition Audio Driver", cmd: `x.exe`}, "app", "drv"},
		{prog{Name: "Canon G3010 series MP Drivers", cmd: `x.exe`}, "app", ""},
		{prog{Name: "Microsoft ODBC Driver 17 for SQL Server", cmd: `x.exe`}, "app", "need"},
		{prog{Name: "Driver Booster 11", cmd: `"C:\a\u.exe"`}, "app", ""}, // «ускорители драйверов» удалять можно
		{prog{Name: "Старая", cmd: `"C:\Нет\u.exe"`}, "broken", ""},
		{prog{Name: "На флешке", cmd: `"E:\x\u.exe"`}, "app", "off"},
		{prog{Name: "Без удаления", Dir: `C:\x`}, "app", "none"},
		{prog{Name: "Пустая", Dir: `C:\Нет\x`}, "broken", ""},
		{prog{Name: "Игра", reg: `HKLM:\S\Steam App 42`, cmd: "steam"}, "game", ""},
		{prog{Name: "Игра 2", Dir: `D:\Игры\Игра 2`, cmd: `"D:\Игры\Игра 2\u.exe"`}, "game", ""},
		{prog{Name: "Калькулятор", full: "Microsoft.WindowsCalculator_1_x64__8wekyb3d8bbwe"}, "store", ""},
		{prog{Name: "Microsoft Store", full: "Microsoft.WindowsStore_1_x64__8wekyb3d8bbwe"}, "store", "win"},
	} {
		c.p.sortOut(exists)
		if c.p.Kind != c.kind || c.p.Lock != c.lock {
			t.Errorf("%s: %s/%s, а нужно %s/%s", c.p.Name, c.p.Kind, c.p.Lock, c.kind, c.lock)
		}
	}
	p := prog{Name: "x", cmd: `MsiExec.exe /I` + g}
	if p.sortOut(exists); p.exe != "msiexec.exe" || p.args != "/x"+g+" /qb /norestart" {
		t.Errorf("MSI: %s %s", p.exe, p.args)
	}
	p = prog{Name: "x", msi: true, reg: `HKLM:\S\` + g}
	if p.sortOut(exists); p.exe != "msiexec.exe" || p.Kind != "app" {
		t.Errorf("MSI без строки: %+v", p)
	}
}

func TestProgNames(t *testing.T) {
	for _, c := range [][2]string{{"OBS Studio 30.1.2 (64-bit)", "obs-studio"}, {"Old Player 2.4", "Old Player"}, {"7-Zip 23.01 (x64)", "7-Zip"}, {"Notepad++ (64-bit x64)", "Notepad++"}} {
		if normName(c[0]) != normName(c[1]) {
			t.Errorf("%s ≠ %s: %s %s", c[0], c[1], normName(c[0]), normName(c[1]))
		}
	}
	if normName("Player 2") == normName("Player 3") {
		t.Error("Player 2 и Player 3 — разные программы")
	}
	if normPub("Canon Inc.") != "canon" || normPub("Old Player Ltd") != "oldplayer" {
		t.Error("издатель:", normPub("Canon Inc."), normPub("Old Player Ltd"))
	}
}

// Остатки: своё берём, чужое и общее — никогда.
func TestFindLeft(t *testing.T) {
	const pf, ad = `C:\Program Files`, `C:\Users\Я\AppData\Roaming`
	tree := map[string][]string{
		pf:                 {"Old Player", "Common Files", "Media Soft", "Steam", "Google"},
		pf + `\Media Soft`: {"Old Player", "Other"},
		ad:                 {"old-player", "Microsoft", "MediaSoft"},
	}
	low := map[string][]string{}
	for k, v := range tree {
		low[strings.ToLower(k)] = v
	}
	pl := leftPlaces{env: spEnv{win: `c:\windows`, home: `C:\Users\Я`, known: map[string]string{}}, dirs: []string{pf, ad}, regs: []string{`HKCU:\Software`}, size: func(string) int64 { return 1 },
		list: func(p string) []string { return low[strings.ToLower(p)] },
		keys: func(k string) []string {
			return map[string][]string{`HKCU:\Software`: {"Old Player", "Media Soft", "Microsoft"}, `HKCU:\Software\Media Soft`: {"Old Player", "Other"}}[k]
		},
		ptrs: []pointer{{Kind: "lnk", Path: `C:\Users\Я\Desktop\Old Player.lnk`, Target: pf + `\Old Player\p.exe`}, {Kind: "lnk", Path: `C:\Users\Я\Desktop\Steam.lnk`, Target: pf + `\Steam\steam.exe`}, {Kind: "svc", Key: "ops", Name: "OP", Target: pf + `\Old Player\s.exe`}},
	}
	p := prog{Name: "Old Player 2.4", Pub: "Media Soft Ltd", Dir: pf + `\Old Player`, Kind: "app"}
	show := func(l []leftItem) string {
		var s []string
		for _, x := range l {
			m := "?"
			if x.Sure {
				m = "+"
			}
			s = append(s, m+x.Kind+" "+x.Path)
		}
		return strings.Join(s, "\n")
	}
	got := show(findLeft(p, nil, pl))
	for _, w := range []string{`+dir ` + pf + `\Old Player`, `+dir ` + pf + `\Media Soft\Old Player`, `+dir ` + ad + `\old-player`, `?dir ` + ad + `\MediaSoft`, `+lnk C:\Users\Я\Desktop\Old Player.lnk`, `+svc `, `+reg HKCU\Software\Old Player`, `+reg HKCU\Software\Media Soft\Old Player`} {
		if !strings.Contains(got, w) {
			t.Errorf("не нашёл %s\n%s", w, got)
		}
	}
	for _, no := range []string{"Steam", "Common Files", "Google", "Microsoft", `Media Soft` + "\n", "Other"} {
		if strings.Contains(got+"\n", no) {
			t.Errorf("чужое в остатках: %s\n%s", no, got)
		}
	}
	// другая программа того же издателя ещё стоит: общую папку не предлагаем
	got = show(findLeft(p, []prog{{Name: "Other", Pub: "Media Soft", Dir: pf + `\Media Soft\Other`}}, pl))
	if strings.Contains(got, `\MediaSoft`) || !strings.Contains(got, `Media Soft\Old Player`) {
		t.Error("общая папка издателя:\n" + got)
	}
	// стоит другая версия той же программы: её папки и настройки не трогаем
	got = show(findLeft(p, []prog{{Name: "Old Player 3.0", Pub: "Media Soft", Dir: pf + `\Old Player`}}, pl))
	if got != "" {
		t.Error("вторая версия ещё стоит, а нашлось:\n" + got)
	}
	// опасные записи: папка программы — весь диск, Program Files, папка пользователя, Windows
	for _, d := range []string{`C:\`, pf, `C:\Users\Я`, `C:\Windows\System32`, `C:\Windows`, pf + `\Common Files`} {
		if got := show(findLeft(prog{Name: "Zzz", Dir: d, Kind: "app"}, nil, pl)); got != "" {
			t.Errorf("папка %s предложена к уборке:\n%s", d, got)
		}
	}
	// у игры настройки могут быть сохранениями: сами не отмечаем
	p.Kind = "game"
	if got = show(findLeft(p, nil, pl)); !strings.Contains(got, `?dir `+ad+`\old-player`) || !strings.Contains(got, `?reg `) {
		t.Error("игра:\n" + got)
	}
}
