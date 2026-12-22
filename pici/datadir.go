// Где программа хранит свои данные (настройки, списки, журналы, миниатюры фото, профиль окна).
// По умолчанию — папка «Данные» рядом с программой, чтобы не засорять диск C:.
// Своё место можно выбрать: путь записывается в файл «данные-где.txt» рядом с программой.
// Если рядом с программой писать нельзя — как раньше, %LOCALAPPDATA%\Чистка PiCi.
package main

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const dataPointer = "данные-где.txt"

var (
	dataRootOnce sync.Once
	dataRootVal  string
	dataRootNote string // почему выбрано именно это место (для экрана)
)

func legacyHubDir() string {
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		base, _ = os.UserCacheDir()
	}
	return filepath.Join(base, "Чистка PiCi")
}

func writable(dir string) bool {
	if os.MkdirAll(dir, 0o755) != nil {
		return false
	}
	f, err := os.CreateTemp(dir, ".проверка-*")
	if err != nil {
		return false
	}
	n := f.Name()
	f.Close()
	os.Remove(n)
	return true
}

// dataRoot — корень данных комплекса.
func dataRoot() string {
	dataRootOnce.Do(func() {
		if v := os.Getenv("PICI_DATA"); v != "" {
			dataRootVal, dataRootNote = v, "задано для проверки"
			return
		}
		if b, err := os.ReadFile(filepath.Join(exeDir(), dataPointer)); err == nil {
			if p := strings.TrimSpace(strings.TrimPrefix(string(b), "\uFEFF")); p != "" && writable(p) {
				dataRootVal, dataRootNote = p, "выбрано вами"
				return
			}
		}
		if p := filepath.Join(exeDir(), "Данные"); writable(p) {
			dataRootVal, dataRootNote = p, "рядом с программой"
			return
		}
		dataRootVal, dataRootNote = legacyHubDir(), "рядом с программой писать нельзя, поэтому на диске C:"
	})
	return dataRootVal
}

// fotoRoot — данные ФОТО-укладчика внутри корня.
func fotoRoot() string {
	if v := os.Getenv("FU_DATA"); v != "" {
		return v
	}
	return filepath.Join(dataRoot(), "Фото")
}

func dataDirSize(dir string) (int64, int) {
	var n int64
	c := 0
	filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			if i, e := d.Info(); e == nil {
				n += i.Size()
				c++
			}
		}
		return nil
	})
	return n, c
}

func isEmptyDir(dir string) bool {
	ents, err := os.ReadDir(dir)
	return err != nil || len(ents) == 0
}

// moveTree переносит содержимое папки src в dst (с другого диска — копированием), не затирая существующее.
func moveTree(src, dst string, skip func(rel string) bool) error {
	var firstErr error
	filepath.WalkDir(src, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		rel, _ := filepath.Rel(src, p)
		if rel == "." {
			return nil
		}
		if skip != nil && skip(rel) {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		t := filepath.Join(dst, rel)
		if d.IsDir() {
			os.MkdirAll(t, 0o755)
			return nil
		}
		if _, err := os.Lstat(t); err == nil {
			return nil
		}
		os.MkdirAll(filepath.Dir(t), 0o755)
		if os.Rename(p, t) == nil {
			return nil
		}
		if err := copyDataFile(p, t); err != nil {
			if firstErr == nil {
				firstErr = fmt.Errorf("%s: %v", rel, err)
			}
			return nil
		}
		os.Remove(p)
		return nil
	})
	// убрать опустевшие папки
	var dirs []string
	filepath.WalkDir(src, func(p string, d fs.DirEntry, err error) error {
		if err == nil && d.IsDir() {
			dirs = append(dirs, p)
		}
		return nil
	})
	for i := len(dirs) - 1; i >= 0; i-- {
		os.Remove(dirs[i])
	}
	return firstErr
}

func copyDataFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	st, _ := in.Stat()
	tmp := dst + ".fu-tmp"
	out, err := os.Create(tmp)
	if err != nil {
		return err
	}
	_, err = io.CopyBuffer(out, in, make([]byte, 1<<20))
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		os.Remove(tmp)
		return err
	}
	if st != nil {
		os.Chtimes(tmp, st.ModTime(), st.ModTime())
	}
	return os.Rename(tmp, dst)
}

// migrateLegacy: при первом запуске с новым местом старые данные с диска C: переезжают.
// Всё, кроме миниатюр, — сразу; миниатюры (их может быть много) — в фоне после запуска.
func migrateLegacy() {
	root := dataRoot()
	old := legacyHubDir()
	oldFoto := defaultDataDir()
	if os.Getenv("PICI_DATA") != "" || pathKey(root) == pathKey(old) {
		return
	}
	marker := filepath.Join(root, ".перенесено-с-C.txt")
	if _, err := os.Stat(marker); err == nil {
		return
	}
	os.MkdirAll(root, 0o755)
	moved := false
	if !isEmptyDir(old) {
		moveTree(old, root, func(rel string) bool { return strings.EqualFold(rel, "окно") }) // профиль окна занят браузером — создастся заново
		moved = true
	}
	fr := fotoRoot()
	if !isEmptyDir(oldFoto) && pathKey(oldFoto) != pathKey(fr) {
		moveTree(oldFoto, fr, func(rel string) bool { return strings.EqualFold(rel, "миниатюры") || strings.EqualFold(rel, "окно") })
		moved = true
		go func() {
			time.Sleep(20 * time.Second)
			moveTree(filepath.Join(oldFoto, "миниатюры"), filepath.Join(fr, "миниатюры"), nil)
			os.RemoveAll(filepath.Join(oldFoto, "окно"))
			os.Remove(oldFoto)
		}()
	}
	if moved {
		go func() {
			time.Sleep(60 * time.Second)
			os.RemoveAll(filepath.Join(old, "окно")) // старый профиль окна — к этому времени уже не занят
			os.Remove(old)
		}()
	}
	os.WriteFile(marker, []byte("Данные программы перенесены с диска C: "+time.Now().Format("02.01.2006 15:04")+"\r\n"), 0o644)
}

// ---------- экран «Данные программы» ----------

var (
	dataMoveMu sync.Mutex
	mainWin    *exec.Cmd
)

func dataRoutes(api func(string, func(http.ResponseWriter, *http.Request)), exit func()) {
	api("/api/data", func(w http.ResponseWriter, r *http.Request) {
		root := dataRoot()
		size, n := dataDirSize(root)
		hubJSON(w, map[string]any{"path": root, "note": dataRootNote, "size": size, "files": n,
			"def": filepath.Join(exeDir(), "Данные"), "custom": dataRootNote == "выбрано вами"})
	})
	api("/api/data/open", func(w http.ResponseWriter, r *http.Request) {
		openPath(dataRoot())
		hubJSON(w, "ok")
	})
	// перезапуск после переноса: новая копия программы стартует через пару секунд, эта закрывается
	api("/api/data/restart", func(w http.ResponseWriter, r *http.Request) {
		exe, err := os.Executable()
		if err != nil {
			hubErr(w, err.Error())
			return
		}
		if err := startDetached(exe, "--restart-wait"); err != nil {
			hubErr(w, "Не удалось перезапустить: "+err.Error()+". Закройте программу и откройте снова.")
			return
		}
		hubJSON(w, "ok")
		go func() {
			time.Sleep(300 * time.Millisecond)
			if mainWin != nil && mainWin.Process != nil {
				mainWin.Process.Kill() // старое окно закрываем — откроется новое
			}
			exit()
		}()
	})
	// перенос: данные копируются в новое место, путь запоминается, программа перезапускается
	api("/api/data/move", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Default bool }
		readBody(r, &q)
		dst := filepath.Join(exeDir(), "Данные")
		if !q.Default {
			dst = browseFolder("Где хранить данные программы (лучше не диск C:)")
			if dst == "" {
				hubErr(w, "Папка не выбрана")
				return
			}
			if filepath.Base(dst) != "Чистка PiCi — данные" {
				dst = filepath.Join(dst, "Чистка PiCi — данные")
			}
		}
		if err := moveDataTo(dst, q.Default); err != nil {
			hubErr(w, err.Error())
			return
		}
		hubJSON(w, map[string]any{"path": dst, "restart": true})
	})
}

func startDetached(exe string, args ...string) error {
	c := exec.Command(exe, args...)
	c.Dir = filepath.Dir(exe)
	return c.Start()
}

func moveDataTo(dst string, isDefault bool) error {
	dataMoveMu.Lock()
	defer dataMoveMu.Unlock()
	src := dataRoot()
	if pathKey(filepath.Clean(dst)) == pathKey(filepath.Clean(src)) {
		return errors.New("данные уже лежат здесь")
	}
	if isUnder(dst, src) {
		return errors.New("нельзя переносить внутрь текущей папки данных")
	}
	if !writable(dst) {
		return errors.New("в эту папку нельзя записывать — выберите другую")
	}
	// копируем всё, кроме профиля окна (он занят) — он создастся заново
	err := filepath.WalkDir(src, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		rel, _ := filepath.Rel(src, p)
		if rel == "." {
			return nil
		}
		if d.IsDir() && strings.EqualFold(rel, "окно") {
			return filepath.SkipDir
		}
		if !d.IsDir() && (rel == "token" || rel == "port") {
			return nil // признаки работающей программы не переносим
		}
		t := filepath.Join(dst, rel)
		if d.IsDir() {
			return os.MkdirAll(t, 0o755)
		}
		if _, e := os.Lstat(t); e == nil {
			return nil
		}
		return copyDataFile(p, t)
	})
	if err != nil {
		return fmt.Errorf("перенос не удался: %v", err)
	}
	ptr := filepath.Join(exeDir(), dataPointer)
	if isDefault {
		os.Remove(ptr)
	} else if err := os.WriteFile(ptr, []byte("\uFEFF"+dst+"\r\n"), 0o644); err != nil {
		return fmt.Errorf("не удалось запомнить новое место рядом с программой: %v", err)
	}
	// старая копия удалится при следующем запуске (сейчас часть файлов занята)
	os.WriteFile(filepath.Join(dst, ".удалить-старое.txt"), []byte(src), 0o644)
	logLine("ДАННЫЕ", "данные программы перенесены: "+src+" → "+dst)
	return nil
}

// cleanupOldData — после переноса удаляет старую папку данных (при следующем запуске).
func cleanupOldData() {
	mark := filepath.Join(dataRoot(), ".удалить-старое.txt")
	b, err := os.ReadFile(mark)
	if err != nil {
		return
	}
	old := strings.TrimSpace(string(b))
	os.Remove(mark)
	if old == "" || pathKey(old) == pathKey(dataRoot()) || isUnder(dataRoot(), old) {
		return
	}
	// удаляем только то, что похоже на нашу папку данных
	if _, err := os.Stat(filepath.Join(old, "token")); err != nil {
		if _, err2 := os.Stat(filepath.Join(old, "Фото")); err2 != nil {
			return
		}
	}
	go func() { time.Sleep(30 * time.Second); os.RemoveAll(old) }()
}
