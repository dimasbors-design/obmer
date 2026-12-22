package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func secDemoFinds(t *testing.T, admin bool) map[string]secFind {
	var r secRaw
	if err := json.Unmarshal([]byte(secDemoRaw(admin)), &r); err != nil {
		t.Fatal(err)
	}
	m := map[string]secFind{}
	for _, f := range secClean(secAnalyze(&r)) {
		if _, dup := m[f.Key]; dup {
			t.Errorf("повтор ключа %s", f.Key)
		}
		if f.Lvl != "green" && (f.Why == "" || f.Advice == "") {
			t.Errorf("%s: нет объяснения или рекомендации", f.Key)
		}
		if f.Fix != "" && (len(f.acts) == 0 || f.FixDo == "") {
			t.Errorf("%s: кнопка исправления без действия или описания", f.Key)
		}
		m[f.Key] = f
	}
	return m
}

func TestSecAnalyzeDemo(t *testing.T) {
	m := secDemoFinds(t, false)
	want := map[string]string{
		`auto|run|hkcu:\software\microsoft\windows\currentversion\run|winupdatehelper`: "red",    // без подписи из Temp
		`auto|run|hklm:\software\microsoft\windows\currentversion\run|oldprintertool`:  "yellow", // файла нет
		`auto|task|\|syscheck`: "red", // зашифрованный PowerShell
		`auto|startup|c:\users\dima\appdata\roaming\microsoft\windows\start menu\programs\startup\helper.lnk|helper.lnk`: "red",
		`auto|svc|freevpnsvc|free vpn service`:               "yellow",
		`auto|ifeo|taskmgr.exe`:                              "yellow",
		`proc|c:\users\dima\appdata\roaming\svchost.exe`:     "red",
		`proc|d:\games\oldgame\oldgame.exe`:                  "yellow",
		`net|mine|c:\users\dima\appdata\roaming\svchost.exe`: "red",
		`net|unsigned|d:\games\oldgame\oldgame.exe`:          "yellow",
		`set|user|support`:                                   "red",
		`set|rdp`:                                            "yellow",
		`remote|anydesk`:                                     "yellow",
		`ext|chrome|abcdefghijklmnopabcdefghijklmnop`:        "yellow",
		`def|exhidden`:                                       "yellow",
		`def|tamper`:                                         "yellow",
		`def|rtp`:                                            "green",
		`set|uac`:                                            "green",
	}
	for k, lvl := range want {
		f, ok := m[k]
		if !ok {
			t.Errorf("нет находки %s", k)
			continue
		}
		if f.Lvl != lvl {
			t.Errorf("%s: уровень %s, ждали %s", k, f.Lvl, lvl)
		}
	}
	var hosts, dns bool
	for k, f := range m {
		if strings.HasPrefix(k, "set|hosts|") {
			hosts = f.Lvl == "red" && len(f.Facts) == 2
		}
		if strings.HasPrefix(k, "set|dns|") {
			dns = f.Lvl == "yellow"
		}
		if strings.Contains(k, "discord") || strings.Contains(k, "securityhealth") {
			t.Errorf("подписанная программа попала в находки: %s", k)
		}
	}
	if !hosts || !dns {
		t.Errorf("hosts=%v dns=%v", hosts, dns)
	}
	// файл из Temp уходит в карантин вместе с записью автозапуска
	if a := m[`auto|run|hkcu:\software\microsoft\windows\currentversion\run|winupdatehelper`].acts; len(a) != 2 || a[0].Kind != "regoff" || a[1].Kind != "quar" {
		t.Errorf("исправление автозапуска: %+v", a)
	}
	// системный svchost трогать нельзя
	if _, ok := m[`proc|c:\windows\system32\svchost.exe`]; ok {
		t.Error("настоящий svchost попал в находки")
	}
}

func TestSecExclusions(t *testing.T) {
	m := secDemoFinds(t, true)
	for k, lvl := range map[string]string{`excl|path|c:\users\dima\appdata\local\temp`: "red", `excl|ext|.exe`: "red", `excl|path|d:\games\steam`: "yellow"} {
		if m[k].Lvl != lvl {
			t.Errorf("%s: %q, ждали %s", k, m[k].Lvl, lvl)
		}
	}
	if _, ok := m["def|exhidden"]; ok {
		t.Error("с правами администратора исключения видны")
	}
	for v, lvl := range map[string]string{`C:\`: "red", `C:\Users\Vasya`: "red", `C:\ProgramData`: "red", `C:\Program Files\Game`: "yellow"} {
		if l, _ := secExclRisk("path", v); l != lvl {
			t.Errorf("исключение %s: %s, ждали %s", v, l, lvl)
		}
	}
}

func TestSecFolderWalk(t *testing.T) {
	d := t.TempDir()
	names := []string{"фото.jpg.exe", "договор.pdf     .scr", "отчёт\u202egpj.exe", "письмо.vbs", "обычный.txt", "картинка.jpg", "setup.exe", "notes.js"}
	for _, n := range names {
		os.WriteFile(filepath.Join(d, n), []byte("x"), 0o644)
	}
	os.WriteFile(filepath.Join(d, "папка.lnk"), []byte("L\x00\x00p\x00o\x00w\x00e\x00r\x00s\x00h\x00e\x00l\x00l\x00.\x00e\x00x\x00e\x00"), 0o644)
	os.WriteFile(filepath.Join(d, "блокнот.lnk"), []byte("L\x00\x00notepad.exe"), 0o644)
	finds, progs, total := secFolderWalk(d, func() bool { return false }, func(int) {})
	if total != len(names)+2 {
		t.Errorf("файлов %d", total)
	}
	got := map[string]string{}
	for _, f := range finds {
		got[filepath.Base(f.Path)] = f.Lvl
		if f.Why == "" || f.Advice == "" || len(f.acts) != 1 || f.acts[0].Kind != "quar" {
			t.Errorf("%s: неполная находка", f.Path)
		}
	}
	want := map[string]string{"фото.jpg.exe": "red", "договор.pdf     .scr": "red", "отчёт\u202egpj.exe": "red", "письмо.vbs": "yellow", "папка.lnk": "yellow"}
	if len(got) != len(want) {
		t.Errorf("находки: %v", got)
	}
	for n, l := range want {
		if got[n] != l {
			t.Errorf("%s: %q, ждали %s", n, got[n], l)
		}
	}
	if len(progs) != 1 || filepath.Base(progs[0]) != "setup.exe" {
		t.Errorf("программы на проверку подписи: %v", progs)
	}
	// неподписанная программа добавляется жёлтой, подписанная — нет
	out := secFolderSig(finds, []secSigRes{{Path: progs[0], Sig: "NotSigned"}, {Path: filepath.Join(d, "good.exe"), Sig: "Valid", Signer: "Good Inc."}})
	if len(out) != len(finds)+1 || out[0].Lvl != "red" {
		t.Errorf("после подписей: %d", len(out))
	}
}

func TestSecReportNoUser(t *testing.T) {
	h := &Hub{dataDir: t.TempDir()}
	var r secRaw
	json.Unmarshal([]byte(secDemoRaw(true)), &r)
	h.sec.raw = &r
	txt := h.secReport()
	if strings.Contains(txt, "Dima") {
		t.Error("в отчёте осталось имя пользователя")
	}
	for _, s := range []string{"не антивирус", "АВТОЗАПУСК", "Что проверялось", "Почему:", "Что делать:", "КАК НЕ ДОПУСТИТЬ", "[КРАСНЫЙ]"} {
		if !strings.Contains(txt, s) {
			t.Errorf("в отчёте нет «%s»", s)
		}
	}
	if strings.Contains(txt, "142.250.74.110") {
		t.Error("в отчёт попали адреса обычных соединений")
	}
}

func TestSecEicarString(t *testing.T) {
	// расшифрованная строка — стандартный тестовый файл: 68 знаков, начинается с X5O!
	if len(secEicarX) != 136 {
		t.Fatal("длина")
	}
}

func TestSecSelfExclusion(t *testing.T) {
	secSelfDir = `D:\Games\Steam`
	defer func() { secSelfDir = "" }()
	m := secDemoFinds(t, true)
	if f, ok := m["excl|self"]; !ok || f.Lvl != "green" {
		t.Error("исключение для папки самой программы должно быть зелёным")
	}
	if _, ok := m[`excl|path|d:\games\steam`]; ok {
		t.Error("папка программы показана как подозрительное исключение")
	}
}

func TestSecSelfThreat(t *testing.T) {
	var got []secFind
	secThreatFinds([]secThreat{{ID: "1", Name: "Trojan:Win32/Bearfoos.A!ml", Sev: 5, Status: 3, OK: true, Time: "2026-12-06 10:00",
		Res: []string{`file:_C:\Users\Maks\AppData\Local\Temp\Rar$DRa11580.13262\Чистка PiCi\Чистка PiCi.exe`}}}, func(f secFind) { got = append(got, f) })
	if len(got) != 1 || got[0].Lvl != "green" || !strings.Contains(got[0].Why, "ложная тревога") {
		t.Errorf("находка на саму программу: %+v", got)
	}
}
