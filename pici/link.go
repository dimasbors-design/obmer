// Связка с «Просмотром фото». Программы знают друг о друге по двум маленьким файлам в %LOCALAPPDATA%\DomoPlan:
// сюда пишем, где архив, какие в нём ящики и какого цвета окно, а Просмотр фото пишет, где он лежит.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	linkOurs   = "укладчик.json"
	linkViewer = "просмотр.json"
)

func linkDir() string {
	if v := os.Getenv("DOMOPLAN_DIR"); v != "" { // для проверок
		return v
	}
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		if base = os.Getenv("XDG_DATA_HOME"); base == "" {
			home, _ := os.UserHomeDir()
			base = filepath.Join(home, ".local", "share")
		}
	}
	return filepath.Join(base, "DomoPlan")
}

var linkMu sync.Mutex

// writeLink рассказывает Просмотру фото про архив, ящики и цвета.
func writeLink() {
	a := fotoApp
	if a == nil { // вкладку «Фото» ещё не открывали: настройки берём с диска
		a = &App{dataDir: fotoDataDir(), settings: loadSettings(fotoDataDir())}
	}
	a.writeLink()
}

func (a *App) writeLink() {
	linkMu.Lock()
	defer linkMu.Unlock()
	s := a.getSettings()
	word := func(name string) string {
		b, _ := os.ReadFile(filepath.Join(hubDataDir(), name))
		return strings.TrimSpace(string(b))
	}
	out := struct {
		Archive  string   `json:"archive"`
		MonthMin int      `json:"monthMin"`
		Boxes    []string `json:"boxes"`
		NoBox    []string `json:"noBox"`
		Theme    string   `json:"theme"`
		Bg       string   `json:"bg"`
	}{Archive: s.Archive, MonthMin: s.MonthMin, Theme: word("theme.txt"), Bg: word("bg.txt")}
	if s.Archive != "" {
		if _, err := os.Stat(s.Archive); err != nil && s.Boxes != nil { // диск с архивом сейчас отключён: порядок ящиков помним
			out.Boxes, out.NoBox = s.Boxes, s.NoBox
		}
		for _, b := range a.boxList() {
			if b.Box {
				out.Boxes = append(out.Boxes, b.Name)
			} else {
				out.NoBox = append(out.NoBox, b.Name)
			}
		}
	}
	b, _ := json.MarshalIndent(out, "", "  ")
	writeLinkFile(linkOurs, b)
}

func writeLinkFile(name string, b []byte) error {
	p := filepath.Join(linkDir(), name)
	if old, err := os.ReadFile(p); err == nil && string(old) == string(b) {
		return nil
	}
	if err := os.MkdirAll(linkDir(), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(p+".tmp", b, 0o644); err != nil {
		return err
	}
	return os.Rename(p+".tmp", p)
}

// knownViewer: чем запустить Просмотр фото, который сам рассказал о себе; nil — такого нет.
func knownViewer() []string {
	var v struct {
		Cmd []string `json:"cmd"`
	}
	if b, err := os.ReadFile(filepath.Join(linkDir(), linkViewer)); err == nil && json.Unmarshal(b, &v) == nil && len(v.Cmd) > 0 {
		if _, err := os.Stat(v.Cmd[0]); err == nil {
			return v.Cmd
		}
	}
	return nil
}

// viewerCmd: то же, но если его ещё не запускали, поищем рядом с собой.
func viewerCmd() []string {
	if cmd := knownViewer(); cmd != nil {
		return cmd
	}
	for _, dir := range []string{exeDir(), filepath.Dir(exeDir())} {
		for _, sub := range []string{"ProsmotrFoto", "ProsmotrFoto-windows", "Просмотр фото", ""} {
			p := filepath.Join(dir, sub, "ProsmotrFoto.exe")
			if _, err := os.Stat(p); err == nil {
				return []string{p}
			}
		}
	}
	return nil
}

func (a *App) linkRoutes(api func(string, http.HandlerFunc)) {
	// «Править»: открыть снимок в Просмотре фото сразу с панелью правки
	api("/api/edit", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			P    string `json:"p"`
			Find bool   `json:"find"` // человек хочет сам показать, где лежит программа
		}
		readBody(r, &req)
		if !a.allowed(req.P) {
			writeErr(w, "нет доступа")
			return
		}
		if req.Find {
			got := openFiles("Где лежит ProsmotrFoto.exe")
			if len(got) == 0 {
				writeJSON(w, map[string]any{"cancel": true})
				return
			}
			if !strings.EqualFold(filepath.Base(got[0]), "ProsmotrFoto.exe") {
				writeErr(w, "Нужен файл ProsmotrFoto.exe, а выбран "+filepath.Base(got[0]))
				return
			}
			b, _ := json.Marshal(map[string]any{"cmd": got[:1]})
			if err := writeLinkFile(linkViewer, b); err != nil {
				writeErr(w, "Не удалось запомнить: "+err.Error())
				return
			}
		}
		cmd := viewerCmd()
		if cmd == nil {
			writeJSON(w, map[string]any{"need": true})
			return
		}
		if err := runViewer(cmd, req.P); err != nil {
			writeErr(w, "Просмотр фото не запустился: "+err.Error())
			return
		}
		writeJSON(w, map[string]any{"ok": true})
	})
	// вернулись из Просмотра фото: что изменилось рядом с этим снимком
	api("/api/edit/done", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			P string `json:"p"`
		}
		readBody(r, &req)
		if !a.allowed(req.P) {
			writeErr(w, "нет доступа")
			return
		}
		added, gone := a.lookAround(filepath.Dir(req.P))
		writeJSON(w, map[string]any{"added": added, "gone": gone})
	})
}

func runViewer(cmd []string, p string) error {
	if _, err := os.Stat(p); err != nil {
		return errors.New("этого файла уже нет")
	}
	c := exec.Command(cmd[0], append(append([]string{}, cmd[1:]...), "--edit", p)...)
	c.Dir = filepath.Dir(cmd[0])
	if err := c.Start(); err != nil {
		return err
	}
	go c.Wait()
	return nil
}

// waitViewer запускает Просмотр фото без окна, для работы на пару секунд, и ждёт её конца.
func waitViewer(cmd []string, limit time.Duration, args ...string) error {
	ctx, cancel := context.WithTimeout(context.Background(), limit)
	defer cancel()
	c := exec.CommandContext(ctx, cmd[0], append(append([]string{}, cmd[1:]...), args...)...)
	c.Dir = filepath.Dir(cmd[0])
	return c.Run()
}

// lookAround сверяет просмотр с папкой на диске: копия с правками появляется, перенесённое и удалённое исчезает.
func (a *App) lookAround(dir string) (added, gone int) {
	boxMu.Lock()
	defer boxMu.Unlock()
	viewMu.Lock()
	known := map[string]string{}
	if viewRecs == nil {
		viewMu.Unlock()
		return 0, 0
	}
	for _, r := range viewRecs {
		if pathKey(filepath.Dir(r.Path)) == pathKey(dir) {
			known[pathKey(r.Path)] = r.Path
		}
	}
	viewMu.Unlock()
	ents, err := os.ReadDir(dir)
	if err != nil && !errors.Is(err, os.ErrNotExist) { // диск отвалился: ничего не выдумываем
		return 0, 0
	}
	for _, e := range ents {
		p := filepath.Join(dir, e.Name())
		if e.IsDir() || kindOf(filepathExtLower(p)) == KindOther {
			continue
		}
		if known[pathKey(p)] != "" {
			delete(known, pathKey(p))
			continue
		}
		a.backToView(p)
		added++
	}
	var lost []string
	for _, p := range known {
		lost = append(lost, p)
	}
	if len(lost) > 0 {
		a.dropFromView(lost)
	}
	if added+len(lost) > 0 {
		a.ix.Save()
	}
	return added, len(lost)
}
