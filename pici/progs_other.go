//go:build !windows

package main

import "strings"

// На Linux — выдуманный список для проверки окна.
func installedDirs() []string { return nil }

func listProgs() ([]prog, error) {
	const pf, pf86, hk = `C:\Program Files\`, `C:\Program Files (x86)\`, `HKLM:\` + `SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\`
	gb, mb := int64(1<<30), int64(1<<20)
	list := []prog{
		{Name: "Cyberpunk 2077", Pub: "CD PROJEKT RED", Date: "2026-09-02", Size: 71 * gb, Dir: pf86 + `Steam\steamapps\common\Cyberpunk 2077`, reg: hk + "Steam App 1091500", cmd: `"C:\Program Files (x86)\Steam\steam.exe" steam://uninstall/1091500`},
		{Name: "Euro Truck Simulator 2", Pub: "SCS Software", Date: "2026-03-14", Size: 23 * gb, Dir: pf86 + `Steam\steamapps\common\Euro Truck Simulator 2`, reg: hk + "Steam App 227300", cmd: "steam"},
		{Name: "OBS Studio", Pub: "OBS Project", Ver: "30.2.3", Date: "2026-06-21", Size: 412 * mb, reg: hk + "OBS Studio", cmd: `"C:\Program Files\obs-studio\uninstall.exe"`},
		{Name: "Пример Toolbar 3.2", Date: "2026-11-05", Size: 96 * mb, Dir: pf86 + `Пример Toolbar`, reg: hk + "toolbar", cmd: pf86 + `Пример Toolbar\uninst.exe`},
		{Name: "Пробная игра из магазина", Pub: "Microsoft Store", Size: 188 * mb, full: "Trial.Game_1.0_x64__abc", user: true},
		{Name: "Старый проигрыватель", Pub: "Player Team", Date: "2024-01-11", reg: hk + "oldplayer", cmd: `C:\Program Files\Нет такой\uninst.exe`},
		{Name: "Old Player 2.4", Pub: "Old Player Ltd", Ver: "2.4", Date: "2025-04-30", Size: 57 * mb, Dir: pf86 + `Old Player`, reg: hk + "Old Player", cmd: `"C:\Program Files (x86)\Old Player\unins000.exe"`},
		{Name: "Canon IJ Scan Utility", Pub: "Canon Inc.", Date: "2025-04-30", Size: 304 * mb, reg: hk + "canon", cmd: `"C:\Program Files (x86)\Canon\u.exe"`},
		{Name: "Discord", Pub: "Discord Inc.", Date: "2026-10-12", Size: 540 * mb, reg: strings.Replace(hk, "HKLM", "HKCU", 1) + "Discord", user: true, cmd: `"C:\Users\Пользователь\AppData\Local\Discord\Update.exe" --uninstall`},
		{Name: "Microsoft Visual C++ 2015-2022 Redistributable (x64)", Pub: "Microsoft Corporation", Date: "2026-02-18", Size: 22 * mb, reg: hk + "{vc}", cmd: `"C:\ProgramData\Package Cache\vc.exe" /uninstall`},
		{Name: "NVIDIA Графический драйвер 591.86", Pub: "NVIDIA Corporation", Date: "2026-12-09", Size: 1126 * mb, reg: hk + "nv", cmd: `"C:\Windows\SysWOW64\RunDll32.EXE" x`},
	}
	for i := range list {
		p := &list[i]
		p.Key = p.reg + p.full
		p.sortOut(func(s string) bool { return !strings.Contains(s, "Нет такой") })
	}
	return list, nil
}

func progPlaces() leftPlaces {
	h := `C:\Users\Пользователь\AppData\`
	dirs := map[string][]string{`C:\Program Files (x86)`: {"Old Player", "Steam", "Canon"}, h + "Roaming": {"Old Player", "Discord"}, h + "Local": {"OldPlayerLtd", "Google"}}
	return leftPlaces{env: demoEnv(), dirs: []string{`C:\Program Files`, `C:\Program Files (x86)`, `C:\ProgramData`, h + "Roaming", h + "Local"}, regs: []string{`HKCU:\Software`},
		list: func(p string) []string { return dirs[p] }, keys: func(p string) []string { return []string{"Old Player", "Microsoft"} }, size: func(string) int64 { return 5 << 20 },
		ptrs: []pointer{{Kind: "run", Key: `HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run`, Name: "OldPlayer Update", Target: `C:\Program Files (x86)\Old Player\upd.exe`},
			{Kind: "lnk", Path: `C:\Users\Пользователь\Desktop\Old Player.lnk`, Name: "Old Player", Target: `C:\Program Files (x86)\Old Player\player.exe`}}}
}
