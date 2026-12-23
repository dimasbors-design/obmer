//go:build windows

package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

const uninstKey = `SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall`

type uninstPlace struct {
	root syscall.Handle
	path string // для чтения
	ps   string // для сценария
	user bool
}

var uninstPlaces = []uninstPlace{
	{syscall.HKEY_LOCAL_MACHINE, uninstKey, `HKLM:\` + uninstKey, false},
	{syscall.HKEY_LOCAL_MACHINE, `32:` + uninstKey, `HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall`, false},
	{syscall.HKEY_CURRENT_USER, uninstKey, `HKCU:\` + uninstKey, true},
}

func pathExists(p string) bool { _, err := os.Stat(p); return err == nil }

// installedDirs — папки установленных программ: вкладка «Место» не даёт удалять их мимо «Программ».
func installedDirs() []string {
	var out []string
	for _, u := range uninstPlaces {
		for _, k := range regKeys(u.root, u.path) {
			if d := strings.Trim(regStr(u.root, u.path+`\`+k, "InstallLocation"), `" `); len(d) > 3 {
				out = append(out, filepath.Clean(d))
			}
		}
	}
	return out
}

func listProgs() ([]prog, error) {
	var out []prog
	seen := map[string]bool{}
	for _, u := range uninstPlaces {
		for _, k := range regKeys(u.root, u.path) {
			h, ok := regOpen(u.root, u.path+`\`+k)
			if !ok {
				continue
			}
			p := prog{Key: u.ps + `\` + k, reg: u.ps + `\` + k, user: u.user, Name: strings.TrimSpace(regText(h, "DisplayName")), Pub: strings.TrimSpace(regText(h, "Publisher")), Ver: regText(h, "DisplayVersion"),
				cmd: strings.TrimSpace(regText(h, "UninstallString"))}
			if d := strings.Trim(regText(h, "InstallLocation"), `" `); len(d) > 3 {
				p.Dir = filepath.Clean(d)
			}
			if d := regText(h, "InstallDate"); len(d) == 8 {
				if t, err := time.Parse("20060102", d); err == nil {
					p.Date = t.Format("2006-01-02")
				}
			}
			if n, ok := regDword(h, "EstimatedSize"); ok {
				p.Size = int64(n) << 10
			}
			sys, _ := regDword(h, "SystemComponent")
			msi, _ := regDword(h, "WindowsInstaller")
			p.msi = msi == 1
			child := regText(h, "ParentKeyName") != "" || strings.Contains(strings.ToLower(regText(h, "ReleaseType")), "update") || strings.EqualFold(regText(h, "ReleaseType"), "Hotfix")
			var ft syscall.Filetime
			if p.Date == "" && syscall.RegQueryInfoKey(h, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, &ft) == nil {
				p.Date = time.Unix(0, ft.Nanoseconds()).Format("2006-01-02")
			}
			syscall.RegCloseKey(h)
			if p.Name == "" || sys == 1 || child {
				continue
			}
			id := strings.ToLower(p.Name + "|" + p.Ver + "|" + p.cmd)
			if seen[id] {
				continue
			}
			seen[id] = true
			p.sortOut(pathExists)
			out = append(out, p)
		}
	}
	store := []struct{ Name, Full, Pub, Dir, Date string }{}
	b, err := runPS(storeAppsPS, 90*time.Second)
	if err == nil {
		err = json.Unmarshal(b, &store)
	}
	for _, a := range store {
		p := prog{Key: "APPX|" + a.Full, full: a.Full, Name: a.Name, Pub: a.Pub, Dir: a.Dir, Date: a.Date, user: true}
		p.sortOut(pathExists)
		out = append(out, p)
	}
	if err != nil {
		return out, errText("Приложения из магазина Windows прочитать не удалось, остальное в списке есть.")
	}
	return out, nil
}

func subDirs(p string) []string {
	es, err := listDir(p, nil)
	if err != nil {
		return nil
	}
	out := []string{}
	for _, e := range es {
		if e.dir {
			out = append(out, e.name)
		}
	}
	return out
}

func progPlaces() leftPlaces {
	pl := leftPlaces{env: spaceEnv(), list: subDirs, size: treeSize}
	pl.keys = func(k string) []string {
		root := syscall.Handle(syscall.HKEY_LOCAL_MACHINE)
		if strings.HasPrefix(k, "HKCU") {
			root = syscall.HKEY_CURRENT_USER
		}
		return regKeys(root, k[strings.Index(k, `\`)+1:])
	}
	for _, v := range []string{"ProgramFiles", "ProgramFiles(x86)", "ProgramData", "APPDATA", "LOCALAPPDATA"} {
		if d := os.Getenv(v); d != "" {
			pl.dirs = append(pl.dirs, d)
			if v == "LOCALAPPDATA" {
				pl.dirs = append(pl.dirs, filepath.Join(d, "Programs"), filepath.Join(filepath.Dir(d), "LocalLow"))
			}
		}
	}
	pl.regs = []string{`HKCU:\Software`, `HKLM:\SOFTWARE`, `HKLM:\SOFTWARE\WOW6432Node`}
	if b, err := runPS(pointersPS, 90*time.Second); err == nil {
		json.Unmarshal(b, &pl.ptrs)
	}
	return pl
}
