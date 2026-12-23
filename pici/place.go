// Новая папка программы: новую версию часто распаковывают рядом со старой, а данные лежат в папке «Данные» у прежней.
// Программа помнит прежнее место и предлагает взять оттуда списки, настройки и историю.
// Ничего не решает сама: пока человек не ответил, вопрос остаётся, а прежняя папка не меняется.
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	askTakeFile = ".взять-данные-спросить.txt" // предложение ждёт ответа
	doTakeFile  = ".взять-данные.txt"          // человек согласился: взять при запуске
	tasksFile   = ".задания-Windows.txt"       // для какого exe созданы задания в Планировщике
)

var takeResult string // что сказать человеку после переноса, один раз за запуск

type lastPlace struct {
	Root   string `json:"данные"`
	Exe    string `json:"программа"` // папка программы
	Custom bool   `json:"своё"`      // место выбрал человек, оно общее для всех копий программы
}

// lastPlaceFile лежит в профиле пользователя, поэтому его видит программа из любой папки.
func lastPlaceFile() string {
	return filepath.Join(filepath.Dir(legacyHubDir()), "Чистка PiCi — где данные.txt")
}

func readPlace(file string) (lp lastPlace) {
	if b, err := os.ReadFile(file); err == nil {
		json.Unmarshal(b, &lp)
	}
	return
}

func writePlace(file string, lp lastPlace) error {
	b, _ := json.MarshalIndent(lp, "", "  ")
	return os.WriteFile(file, b, 0o644)
}

// checkPlace вызывается при запуске, пока в новой папке данных ещё пусто.
func checkPlace(memo string, now lastPlace) {
	last := readPlace(memo)
	ask := filepath.Join(now.Root, askTakeFile)
	if isEmptyDir(now.Root) && last.Root != "" && pathKey(last.Root) != pathKey(now.Root) && !isEmptyDir(last.Root) {
		os.MkdirAll(now.Root, 0o755)
		writePlace(ask, last)
		return
	}
	for _, f := range []string{ask, filepath.Join(now.Root, doTakeFile)} {
		if _, err := os.Stat(f); err == nil {
			return // человек ещё не ответил — прежнее место не забываем
		}
	}
	writePlace(memo, now)
}

func herePlace() lastPlace {
	return lastPlace{Root: dataRoot(), Exe: exeDir(), Custom: dataRootNote == "выбрано вами"}
}

// pendingTake: откуда предлагаем взять данные; пусто, если предлагать нечего.
func pendingTake(root string) string {
	if lp := readPlace(filepath.Join(root, askTakeFile)); !isEmptyDir(lp.Root) {
		return lp.Root
	}
	return ""
}

// findPlace: человек показал папку прежней программы или саму папку данных.
func findPlace(dir string) (lastPlace, error) {
	if b, err := os.ReadFile(filepath.Join(dir, dataPointer)); err == nil {
		if p := strings.TrimSpace(strings.TrimPrefix(string(b), "\uFEFF")); p != "" && !isEmptyDir(p) {
			return lastPlace{Root: p, Exe: dir, Custom: true}, nil
		}
	}
	if p := filepath.Join(dir, "Данные"); looksLikeData(p) {
		return lastPlace{Root: p, Exe: dir}, nil
	}
	if looksLikeData(dir) {
		return lastPlace{Root: dir, Exe: filepath.Dir(dir)}, nil
	}
	return lastPlace{}, errors.New("В этой папке нет данных «Чистки PiCi». Выберите папку прежней программы или её папку «Данные».")
}

func looksLikeData(dir string) bool {
	for _, n := range []string{"token", "Фото", ".перенесено-с-C.txt"} {
		if _, err := os.Stat(filepath.Join(dir, n)); err == nil {
			return true
		}
	}
	return false
}

// agreeTake: согласие получено. Сами данные копируются при следующем запуске, пока программа ничего не открыла.
func agreeTake(now, from lastPlace) error {
	if pathKey(from.Root) == pathKey(now.Root) {
		return errors.New("Это и есть данные этой программы.")
	}
	if isEmptyDir(from.Root) {
		return errors.New("Прежняя папка с данными не найдена: " + from.Root)
	}
	copyMissing(filepath.Join(from.Exe, "Оптимизатор"), filepath.Join(now.Exe, "Оптимизатор"), "journal.json", "backup")
	if from.Custom { // место общее — просто снова указываем на него
		if err := os.WriteFile(filepath.Join(now.Exe, dataPointer), []byte("\uFEFF"+from.Root+"\r\n"), 0o644); err != nil {
			return fmt.Errorf("не удалось запомнить место рядом с программой: %v", err)
		}
	} else if err := writePlace(filepath.Join(now.Root, doTakeFile), from); err != nil {
		return err
	}
	os.Remove(filepath.Join(now.Root, askTakeFile))
	return nil
}

// copyMissing копирует журнал изменений Оптимизатора и его копии реестра: без них «Отменить» не сработает.
func copyMissing(src, dst string, names ...string) {
	for _, n := range names {
		filepath.WalkDir(filepath.Join(src, n), func(p string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			rel, _ := filepath.Rel(src, p)
			t := filepath.Join(dst, rel)
			if _, e := os.Lstat(t); e != nil && os.MkdirAll(filepath.Dir(t), 0o755) == nil {
				copyDataFile(p, t)
			}
			return nil
		})
	}
}

// takeData выполняет согласие: копирует данные прежней программы. Прежняя папка остаётся как была.
// Если в новой папке такой файл уже есть, он откладывается в «до переноса …», а не пропадает.
func takeData(root string) {
	mark := filepath.Join(root, doTakeFile)
	from := readPlace(mark)
	if from.Root == "" {
		return
	}
	aside := filepath.Join(root, "до переноса "+time.Now().Format("2006-01-02 15-04-05"))
	thumbs := filepath.Join("Фото", "миниатюры")
	n, bad := 0, 0
	filepath.WalkDir(from.Root, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			bad++
			return nil
		}
		rel, _ := filepath.Rel(from.Root, p)
		if d.IsDir() {
			if strings.EqualFold(d.Name(), "окно") || strings.EqualFold(rel, thumbs) || strings.HasPrefix(rel, "до переноса ") {
				return filepath.SkipDir
			}
			return nil
		}
		if rel == "token" || rel == "port" || rel == "opt-url.txt" || strings.HasPrefix(rel, ".") {
			return nil // признаки работающей программы и её пометки
		}
		t := filepath.Join(root, rel)
		if _, e := os.Lstat(t); e == nil {
			old := filepath.Join(aside, rel)
			os.MkdirAll(filepath.Dir(old), 0o755)
			if os.Rename(t, old) != nil {
				bad++
				return nil
			}
		}
		os.MkdirAll(filepath.Dir(t), 0o755)
		if copyDataFile(p, t) != nil {
			bad++
		} else {
			n++
		}
		return nil
	})
	os.Remove(mark)
	takeResult = fmt.Sprintf("Данные прежней программы взяты: %d файлов. Прежняя папка осталась как была.", n)
	if bad > 0 {
		takeResult = fmt.Sprintf("Данные прежней программы взяты: %d файлов, не удалось скопировать: %d. Прежняя папка осталась как была, не удаляйте её.", n, bad)
	}
	// миниатюр бывает много, они копируются потом в фоне; не хватит места — программа создаст их заново
	go func() {
		time.Sleep(20 * time.Second)
		if size, _ := dataDirSize(filepath.Join(from.Root, thumbs)); diskFree(root) > 2*size {
			copyMissing(from.Root, root, thumbs)
		}
	}()
}

// refreshTasks: программа переехала в другую папку, а задания Планировщика запускают её по прежнему пути.
func refreshTasks(root, exe string, filesOn bool, syncDays int, syncAt string) {
	mark := filepath.Join(root, tasksFile)
	if b, _ := os.ReadFile(mark); string(b) == exe || !filesOn && syncDays <= 0 {
		return
	}
	var err error
	if filesOn {
		err = setFilesTask(true)
	}
	if syncDays > 0 {
		err = errors.Join(err, scheduleSync(syncDays, syncAt))
	}
	if err != nil {
		logLine("ОШИБКА", "не удалось обновить задания Планировщика: "+err.Error())
		return
	}
	os.WriteFile(mark, []byte(exe), 0o644)
}

func placeRoutes(api func(string, func(http.ResponseWriter, *http.Request))) {
	// what: yes — взять данные прежней программы, no — начать заново, pick — показать папку самому
	api("/api/data/take", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ What string }
		readBody(r, &q)
		now := herePlace()
		ask := filepath.Join(now.Root, askTakeFile)
		from := readPlace(ask)
		switch q.What {
		case "no":
			os.Remove(ask)
			writePlace(lastPlaceFile(), now)
			hubJSON(w, "ok")
			return
		case "pick":
			dir := browseFolder("Папка прежней программы «Чистка PiCi» или её папка «Данные»")
			if dir == "" {
				hubJSON(w, map[string]any{"cancel": true})
				return
			}
			var err error
			if from, err = findPlace(dir); err != nil {
				hubErr(w, err.Error())
				return
			}
		}
		if err := agreeTake(now, from); err != nil {
			hubErr(w, err.Error())
			return
		}
		hubJSON(w, map[string]any{"path": from.Root, "restart": true})
	})
}
