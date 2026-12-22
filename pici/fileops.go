package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// sidecars — файлы-спутники digiKam/Lightroom: photo.jpg.xmp и photo.xmp.
func sidecars(p string) []string { return sidecarsWith(p, nil) }

// sidecarsWith: going — файлы, которые уходят вместе с p (они не удерживают общий спутник).
func sidecarsWith(p string, going map[string]bool) []string {
	var out []string
	cands := []string{p + ".xmp", p + ".XMP", strings.TrimSuffix(p, filepath.Ext(p)) + ".xmp", strings.TrimSuffix(p, filepath.Ext(p)) + ".XMP"}
	seen := map[string]bool{}
	for _, c := range cands {
		k := pathKey(c)
		if seen[k] {
			continue
		}
		if st, err := os.Stat(c); err == nil && st.Mode().IsRegular() {
			// photo.xmp общий для photo.jpg и photo.cr2 — переносим только если других «хозяев» нет
			if !strings.HasSuffix(strings.ToLower(c), strings.ToLower(filepath.Ext(p))+".xmp") && sharedSidecar(p, c, going) {
				continue
			}
			seen[k] = true
			out = append(out, c)
		}
	}
	return out
}

func sharedSidecar(p, side string, going map[string]bool) bool {
	base := strings.TrimSuffix(p, filepath.Ext(p))
	matches, _ := filepath.Glob(globEscape(base) + ".*")
	for _, m := range matches {
		if pathKey(m) == pathKey(p) || pathKey(m) == pathKey(side) || going[pathKey(m)] {
			continue
		}
		if kindOf(strings.ToLower(filepath.Ext(m))) != KindOther {
			return true
		}
	}
	return false
}

func globEscape(s string) string {
	r := strings.NewReplacer("[", "[[]", "*", "[*]", "?", "[?]")
	return r.Replace(s)
}

// sidecarTarget: куда переезжает спутник, если фото переезжает в dst.
func sidecarTarget(src, side, dst string) string {
	sb := filepath.Base(side)
	b := filepath.Base(src)
	if strings.HasPrefix(strings.ToLower(sb), strings.ToLower(b)) {
		return dst + sb[len(b):] // photo.jpg.xmp
	}
	return strings.TrimSuffix(dst, filepath.Ext(dst)) + filepath.Ext(sb) // photo.xmp
}

// uniqueTarget: если имя занято — «имя (2).jpg».
func uniqueTarget(p string, reserved map[string]bool) string {
	return uniquePair(p, nil, reserved)
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	st, err := in.Stat()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return err
	}
	tmp := dst + ".fu-tmp"
	out, err := os.OpenFile(tmp, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	n, err := io.CopyBuffer(out, in, make([]byte, 1<<20))
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err == nil && n != st.Size() {
		err = errors.New("скопировано не полностью")
	}
	if err != nil {
		os.Remove(tmp)
		return err
	}
	os.Chtimes(tmp, st.ModTime(), st.ModTime())
	if _, err := os.Lstat(dst); err == nil {
		os.Remove(tmp)
		return errors.New("файл с таким именем уже есть")
	}
	return os.Rename(tmp, dst)
}

func moveFile(src, dst string) error {
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return err
	}
	if _, err := os.Lstat(dst); err == nil {
		return errors.New("файл с таким именем уже есть")
	}
	if err := os.Rename(src, dst); err == nil {
		return nil
	}
	// другой диск: копия + проверка + удаление оригинала
	if err := copyFile(src, dst); err != nil {
		return err
	}
	a, _ := os.Stat(src)
	b, err := os.Stat(dst)
	if err != nil || a == nil || a.Size() != b.Size() {
		return errors.New("проверка копии не прошла, оригинал оставлен")
	}
	return os.Remove(src)
}

// Op — одна операция для журнала и отмены.
type Op struct {
	Action string `json:"a"` // move | copy | trash
	From   string `json:"f"`
	To     string `json:"t"`           // trash: куда отложен файл; пусто — он в корзине Windows
	Main   bool   `json:"m,omitempty"` // сам снимок; у спутников и второго файла пары — false
}

// transfer переносит или копирует файл вместе со спутниками. Возвращает выполненные операции.
func transfer(src, dst string, move bool) ([]Op, error) {
	var ops []Op
	act, word := "copy", "СКОПИРОВАНО"
	fn := copyFile
	if move {
		act, word, fn = "move", "ПЕРЕМЕЩЕНО", moveFile
	}
	sides := sidecars(src)
	if err := fn(src, dst); err != nil {
		logLine("ОШИБКА", fmt.Sprintf("%s → %s: %v", src, dst, err))
		return nil, err
	}
	ops = append(ops, Op{Action: act, From: src, To: dst, Main: true})
	logLine(word, src+"  →  "+dst)
	for _, s := range sides {
		t := sidecarTarget(src, s, dst)
		if _, err := os.Lstat(t); err == nil {
			logLine("ПРОПУЩЕНО", fmt.Sprintf("спутник %s: %s уже существует", s, t))
			continue
		}
		if err := fn(s, t); err != nil {
			logLine("ОШИБКА", fmt.Sprintf("спутник %s → %s: %v", s, t, err))
			continue
		}
		ops = append(ops, Op{Action: act, From: s, To: t})
		logLine(word, s+"  →  "+t)
	}
	return ops, nil
}

// removeEmptyDirs убирает опустевшие папки (только пустые, снизу вверх, не выше root).
func removeEmptyDirs(dirs map[string]bool, root string) {
	for d := range dirs {
		for cur := d; isUnder(cur, root) && pathKey(cur) != pathKey(root); cur = filepath.Dir(cur) {
			ents, err := os.ReadDir(cur)
			if err != nil || len(ents) > 0 {
				break
			}
			if os.Remove(cur) != nil {
				break
			}
			logLine("ПАПКА", "удалена пустая папка "+cur)
		}
	}
}

// ---------- файл операций для отмены ----------

func saveOps(dataDir, kind string, ops []Op) string {
	dir := filepath.Join(dataDir, "операции")
	os.MkdirAll(dir, 0o755)
	p := filepath.Join(dir, kind+"_"+time.Now().Format("2006-01-02_15-04-05")+".json")
	b, _ := json.MarshalIndent(ops, "", " ")
	os.WriteFile(p, b, 0o644)
	return p
}

func lastOps(dataDir, kind string) (string, []Op) {
	matches, _ := filepath.Glob(filepath.Join(dataDir, "операции", kind+"_*.json"))
	if len(matches) == 0 {
		return "", nil
	}
	last := matches[len(matches)-1]
	for _, m := range matches {
		if m > last {
			last = m
		}
	}
	b, err := os.ReadFile(last)
	if err != nil {
		return "", nil
	}
	var ops []Op
	json.Unmarshal(b, &ops)
	return last, ops
}

// ---------- корзина ----------

// toTrash отправляет файлы (и их спутники) в корзину Windows. Возвращает удалённые.
func toTrash(paths []string, archiveRoot string) (deleted []string, failed map[string]string) {
	ops, failed := toTrashOps(paths, archiveRoot)
	for _, o := range ops {
		if o.Main {
			deleted = append(deleted, o.From)
		}
	}
	return deleted, failed
}

// toTrashOps — то же, но с записью, что куда ушло: по ней удаление можно отменить.
func toTrashOps(paths []string, archiveRoot string) (ops []Op, failed map[string]string) {
	failed = map[string]string{}
	var all []string
	owner := map[string]string{}
	going := map[string]bool{}
	for _, p := range paths {
		going[pathKey(p)] = true
	}
	for _, p := range paths {
		if owner[p] != "" {
			continue
		}
		all = append(all, p)
		owner[p] = p
		for _, s := range sidecarsWith(p, going) {
			if owner[s] == "" {
				all = append(all, s)
				owner[s] = p
			}
		}
	}
	errs, kept := recycle(all, archiveRoot)
	for _, p := range all {
		if e, ok := errs[p]; ok {
			if owner[p] == p {
				failed[p] = e
				logLine("ОШИБКА", "не удалось удалить "+p+": "+e)
			}
			continue
		}
		ops = append(ops, Op{Action: "trash", From: p, To: kept[p], Main: owner[p] == p})
		if owner[p] == p {
			logLine("В КОРЗИНУ", p)
		} else {
			logLine("В КОРЗИНУ", p+"  (спутник)")
		}
	}
	return
}

// restoreTrash возвращает удалённое на старые места. Ошибки — по путям.
func restoreTrash(ops []Op) map[string]error {
	errs := map[string]error{}
	var bin []string
	for _, o := range ops {
		if _, err := os.Lstat(o.From); err == nil {
			errs[o.From] = errors.New("на старом месте уже лежит другой файл")
		} else if o.To == "" {
			bin = append(bin, o.From)
		} else if err := moveFile(o.To, o.From); err != nil {
			errs[o.From] = err
		}
	}
	if len(bin) > 0 {
		for p, e := range restoreFromBin(bin) {
			errs[p] = e
		}
	}
	for _, o := range ops {
		if e := errs[o.From]; e != nil {
			logLine("ОШИБКА", "не удалось вернуть "+o.From+": "+e.Error())
		} else {
			logLine("ВОЗВРАЩЕНО", "из корзины: "+o.From)
		}
	}
	return errs
}

// quarantine — запасной вариант, если у диска нет корзины (сетевой диск, флешка):
// файл переносится в папку «_Корзина ФОТО-укладчика» рядом с архивом.
func quarantine(p, archiveRoot string) (string, error) {
	base := filepath.Dir(filepath.Clean(archiveRoot))
	if base == filepath.Clean(archiveRoot) {
		base = archiveRoot
	}
	rel := relPath(base, p)
	dst := filepath.Join(base, quarantineName, time.Now().Format("2006-01-02"), rel)
	dst = uniqueTarget(dst, nil)
	return dst, moveFile(p, dst)
}
