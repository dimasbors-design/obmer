// «Мои файлы»: наборы в архив. Выбранные файлы и папки раз в день в заданное время
// собираются в ZIP «Имя ГГГГ-ММ-ДД.zip» (если что-то изменилось), архив проверяется
// и копируется во все выбранные места. Хранятся 2 последних архива.
package main

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

const packKeep = 2

type MFPack struct {
	ID      string    `json:"id"`
	Name    string    `json:"name"`
	Items   []string  `json:"items"`            // файлы и папки
	Dir     string    `json:"dir"`              // куда класть архив
	Targets []string  `json:"targets"`          // куда ещё копировать архив
	At      string    `json:"at"`               // ЧЧ:ММ
	Last    time.Time `json:"last,omitempty"`   // последняя проверка по расписанию
	Built   time.Time `json:"built,omitempty"`  // последняя сборка
	Sig     string    `json:"sig,omitempty"`    // отпечаток содержимого набора на момент сборки
	File    string    `json:"file,omitempty"`   // последний собранный архив
	Count   int       `json:"count,omitempty"`  // файлов в архиве
	Size    int64     `json:"size,omitempty"`   // размер архива
	Status  string    `json:"status,omitempty"` // ok | err | wait
	Msg     string    `json:"msg,omitempty"`
	// номер диска или флешки каждого места из Targets: буква бывает у разных, номер — нет
	Vols    map[string]string `json:"vols,omitempty"`
	running bool
}

type packEntry struct {
	src, name string
	size      int64
	mod       time.Time
}

func (m *MyFiles) findPack(id string) *MFPack {
	for _, p := range m.Packs {
		if p.ID == id {
			return p
		}
	}
	return nil
}

// packEntries — список файлов набора с именами внутри архива.
func packEntries(items []string) ([]packEntry, []string) {
	var out []packEntry
	var missing []string
	used := map[string]bool{}
	uniq := func(n string) string {
		k := strings.ToLower(n)
		if !used[k] {
			used[k] = true
			return n
		}
		ext := filepath.Ext(n)
		base := strings.TrimSuffix(n, ext)
		for i := 2; ; i++ {
			c := fmt.Sprintf("%s (%d)%s", base, i, ext)
			if !used[strings.ToLower(c)] {
				used[strings.ToLower(c)] = true
				return c
			}
		}
	}
	for _, it := range items {
		st, err := os.Stat(it)
		if err != nil {
			missing = append(missing, it)
			continue
		}
		if !st.IsDir() {
			out = append(out, packEntry{it, uniq(filepath.Base(it)), st.Size(), st.ModTime()})
			continue
		}
		top := filepath.Base(filepath.Clean(it))
		if top == "" || top == "." || top == string(filepath.Separator) || strings.HasSuffix(top, ":") {
			top = "Диск " + strings.TrimRight(filepath.VolumeName(it), ":")
		}
		filepath.WalkDir(it, func(p string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if d.IsDir() {
				if p != it && (d.Name() == oldDirName || strings.HasPrefix(d.Name(), ".")) {
					return filepath.SkipDir
				}
				return nil
			}
			if !d.Type().IsRegular() || strings.HasPrefix(d.Name(), "~$") || strings.HasSuffix(d.Name(), ".fu-tmp") {
				return nil
			}
			info, err := d.Info()
			if err != nil {
				return nil
			}
			rel, _ := filepath.Rel(it, p)
			out = append(out, packEntry{p, uniq(filepath.ToSlash(filepath.Join(top, rel))), info.Size(), info.ModTime()})
			return nil
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].name < out[j].name })
	return out, missing
}

func packSig(es []packEntry) string {
	h := sha256.New()
	for _, e := range es {
		fmt.Fprintf(h, "%s|%s|%d|%d\n", e.name, e.src, e.size, e.mod.UnixNano())
	}
	return hex.EncodeToString(h.Sum(nil))
}

func packFileName(name string, day time.Time) string {
	return name + " " + day.Format("2006-01-02") + ".zip"
}

// pruneArchives оставляет packKeep самых новых «Имя ГГГГ-ММ-ДД.zip» в папке.
func pruneArchives(dir, name string) {
	matches, _ := filepath.Glob(filepath.Join(dir, globEscape(name)+" ????-??-??.zip"))
	if len(matches) <= packKeep {
		return
	}
	sort.Strings(matches) // дата в имени — сортировка по имени = по дате
	for _, p := range matches[:len(matches)-packKeep] {
		os.Remove(p)
	}
}

func writeZip(dst string, es []packEntry) error {
	tmp := dst + ".fu-tmp"
	os.Remove(tmp)
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	zw := zip.NewWriter(f)
	fail := func(e error) error { zw.Close(); f.Close(); os.Remove(tmp); return e }
	for _, e := range es {
		in, err := os.Open(e.src)
		if err != nil {
			return fail(fmt.Errorf("не открылся %s: %v", e.src, err))
		}
		hdr := &zip.FileHeader{Name: e.name, Method: zip.Deflate, Modified: e.mod}
		hdr.Flags |= 0x800 // имена в UTF-8 (русские буквы)
		w, err := zw.CreateHeader(hdr)
		if err == nil {
			_, err = io.CopyBuffer(w, in, make([]byte, 1<<20))
		}
		in.Close()
		if err != nil {
			return fail(fmt.Errorf("%s: %v", e.src, err))
		}
	}
	if err := zw.Close(); err != nil {
		return fail(err)
	}
	if err := f.Close(); err != nil {
		os.Remove(tmp)
		return err
	}
	// проверка: архив открывается и каждый файл читается без ошибок контрольной суммы
	if err := verifyZip(tmp, len(es)); err != nil {
		os.Remove(tmp)
		return fmt.Errorf("проверка архива не прошла: %v", err)
	}
	os.Remove(dst)
	return os.Rename(tmp, dst)
}

func verifyZip(p string, want int) error {
	zr, err := zip.OpenReader(p)
	if err != nil {
		return err
	}
	defer zr.Close()
	if len(zr.File) != want {
		return fmt.Errorf("в архиве %d файлов вместо %d", len(zr.File), want)
	}
	for _, zf := range zr.File {
		rc, err := zf.Open()
		if err != nil {
			return err
		}
		_, err = io.Copy(io.Discard, rc)
		rc.Close()
		if err != nil {
			return fmt.Errorf("%s: %v", zf.Name, err)
		}
	}
	return nil
}

// buildPack собирает архив набора (force — даже если ничего не менялось). Вызывается без замка.
func (m *MyFiles) buildPack(id string, force bool) {
	m.mu.Lock()
	p := m.findPack(id)
	if p == nil || p.running {
		m.mu.Unlock()
		return
	}
	p.running = true
	items := append([]string(nil), p.Items...)
	name, dir, targets, oldSig, oldFile := p.Name, p.Dir, append([]string(nil), p.Targets...), p.Sig, p.File
	p.Status, p.Msg = "wait", "Собираю архив…"
	vols := map[string]string{}
	for k, v := range p.Vols {
		vols[k] = v
	}
	m.mu.Unlock()

	finish := func(status, msg string, upd func(p *MFPack)) {
		m.mu.Lock()
		if p := m.findPack(id); p != nil {
			p.running = false
			p.Status, p.Msg = status, msg
			p.Last = time.Now()
			p.Vols = map[string]string{}
			for _, t := range p.Targets { // места могли поменять, пока собирался архив
				if v := vols[pathKey(t)]; v != "" {
					p.Vols[pathKey(t)] = v
				}
			}
			if upd != nil {
				upd(p)
			}
			m.logf(status == "err", "Архив «%s»: %s", name, msg)
		}
		m.dirty = true
		m.mu.Unlock()
	}
	if len(items) == 0 {
		finish("err", "в наборе нет файлов", nil)
		return
	}
	if dir == "" {
		finish("err", "не выбрано, куда класть архив", nil)
		return
	}
	es, missing := packEntries(items)
	if len(es) == 0 {
		finish("err", "файлы набора не найдены — диск отключён или их переименовали", nil)
		return
	}
	sig := packSig(es)
	if !force && sig == oldSig && oldFile != "" {
		if _, err := os.Stat(oldFile); err == nil {
			// ничего не менялось — только докопировать туда, где архива нет (например, флешку подключили)
			fails := copyPackTo(oldFile, name, targets, vols)
			msg := "без изменений, новый архив не нужен"
			if fails != "" {
				finish("err", msg+"; не скопировано: "+fails, nil)
			} else {
				finish("ok", msg, nil)
			}
			return
		}
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		finish("err", "папка для архива недоступна: "+err.Error(), nil)
		return
	}
	dst := filepath.Join(dir, packFileName(name, time.Now()))
	if err := writeZip(dst, es); err != nil {
		finish("err", err.Error(), nil)
		return
	}
	pruneArchives(dir, name)
	st, _ := os.Stat(dst)
	var size int64
	if st != nil {
		size = st.Size()
	}
	fails := copyPackTo(dst, name, targets, vols)
	msg := fmt.Sprintf("собран %s: %d файлов, %s", filepath.Base(dst), len(es), humanSize(size))
	status := "ok"
	if len(missing) > 0 {
		msg += fmt.Sprintf("; не найдено и пропущено: %d (%s)", len(missing), strings.Join(missing, ", "))
		status = "err"
	}
	if fails != "" {
		msg += "; не скопировано: " + fails
		status = "err"
	}
	finish(status, msg, func(p *MFPack) {
		p.Sig, p.File, p.Count, p.Size, p.Built = sig, dst, len(es), size, time.Now()
	})
}

// copyPackTo копирует архив в каждое место и чистит там старые. Возвращает список неудач.
// vols — запомненные номера дисков: на чужую флешку под той же буквой архив не попадёт.
func copyPackTo(src, name string, targets []string, vols map[string]string) string {
	var fails []string
	sst, err := os.Stat(src)
	if err != nil {
		return "архив не найден"
	}
	for _, t := range targets {
		dst := filepath.Join(t, filepath.Base(src))
		if dst == src {
			continue
		}
		if st, err := os.Stat(dst); err == nil && st.Size() == sst.Size() && st.ModTime().Equal(sst.ModTime()) {
			pruneArchives(t, name)
			continue
		}
		if _, err := os.Stat(t); err != nil {
			fails = append(fails, t+" (недоступно — диск или флешка не подключены?)")
			continue
		}
		if vol, _ := volumeInfo(volumeRoot(t)); vol != "" {
			if old := vols[pathKey(t)]; old != "" && old != vol {
				if mine, _ := filepath.Glob(filepath.Join(t, globEscape(name)+" ????-??-??.zip")); len(mine) == 0 {
					fails = append(fails, t+" (под этой буквой другой диск или флешка; если это ваша новая — уберите это место и добавьте снова)")
					continue
				}
			}
			vols[pathKey(t)] = vol
		}
		os.Remove(dst)
		if err := copyFile(src, dst); err != nil {
			fails = append(fails, t+" ("+err.Error()+")")
			continue
		}
		pruneArchives(t, name)
	}
	return strings.Join(fails, "; ")
}

// dueAt — последний момент «ЧЧ:ММ», который уже наступил.
func dueAt(at string, now time.Time) time.Time {
	t, err := time.ParseInLocation("15:04", at, now.Location())
	if err != nil {
		t, _ = time.ParseInLocation("15:04", "20:00", now.Location())
	}
	d := time.Date(now.Year(), now.Month(), now.Day(), t.Hour(), t.Minute(), 0, 0, now.Location())
	if d.After(now) {
		d = d.AddDate(0, 0, -1)
	}
	return d
}

// packTick — проверка расписания: если время сборки прошло (в том числе пока ПК был выключен), собрать.
func (m *MyFiles) packTick(wait bool) {
	now := time.Now()
	var due []string
	m.mu.Lock()
	for _, p := range m.Packs {
		if !p.running && !m.Pause && p.Last.Before(dueAt(p.At, now)) && len(p.Items) > 0 && p.Dir != "" {
			due = append(due, p.ID)
		}
	}
	m.mu.Unlock()
	for _, id := range due {
		if wait {
			m.buildPack(id, false)
		} else {
			go m.buildPack(id, false)
		}
	}
}

type mfPackView struct {
	*MFPack
	Running bool   `json:"running"`
	Next    string `json:"next"`
	BuiltS  string `json:"builtS"`
	Changed bool   `json:"changed"`
}

// packsView — под замком m.mu.
func (m *MyFiles) packsView() []mfPackView {
	out := []mfPackView{}
	now := time.Now()
	for _, p := range m.Packs {
		v := mfPackView{MFPack: p, Running: p.running}
		n := dueAt(p.At, now).AddDate(0, 0, 1)
		if n.YearDay() == now.YearDay() {
			v.Next = "сегодня в " + n.Format("15:04")
		} else {
			v.Next = "завтра в " + n.Format("15:04")
		}
		if !p.Built.IsZero() {
			v.BuiltS = p.Built.Format("02.01.2006 15:04")
		}
		out = append(out, v)
	}
	return out
}

func (m *MyFiles) packRoutes(api func(string, func(http.ResponseWriter, *http.Request))) {
	type req struct {
		ID, What, Name, At, Path string
	}
	reply := func(w http.ResponseWriter) {
		m.save()
		hubJSON(w, m.view())
	}
	api("/api/files/pack", func(w http.ResponseWriter, r *http.Request) {
		var q req
		readBody(r, &q)
		var pick []string
		var dir string
		switch q.What {
		case "addfiles":
			pick = openFiles("Какие файлы положить в архив")
		case "addfolder":
			dir = browseFolder("Какую папку положить в архив (целиком, с вложенными)")
		case "dir":
			dir = browseFolder("Куда класть архив")
		case "addtarget":
			dir = browseFolder("Куда ещё копировать архив (флешка, другой диск, облако)")
		case "build":
			go m.buildPack(q.ID, true)
			time.Sleep(200 * time.Millisecond)
			hubJSON(w, m.view())
			return
		}
		m.mu.Lock()
		var err error
		if q.What == "new" {
			name := strings.TrimSpace(q.Name)
			if name == "" {
				name = "Архив"
			}
			m.Packs = append(m.Packs, &MFPack{ID: newID(), Name: name, At: "20:00", Last: time.Now()})
		} else if p := m.findPack(q.ID); p == nil {
			err = errors.New("набор не найден")
		} else {
			has := func(list []string, x string) bool {
				for _, l := range list {
					if sameDir(l, x) {
						return true
					}
				}
				return false
			}
			switch q.What {
			case "addfiles":
				for _, f := range pick {
					if !has(p.Items, f) {
						p.Items = append(p.Items, f)
					}
				}
			case "addfolder":
				if dir != "" && !has(p.Items, dir) {
					p.Items = append(p.Items, dir)
				}
			case "rmitem", "rmtarget":
				list := &p.Items
				if q.What == "rmtarget" {
					list = &p.Targets
					delete(p.Vols, pathKey(q.Path))
				}
				var nl []string
				for _, x := range *list {
					if x != q.Path {
						nl = append(nl, x)
					}
				}
				*list = nl
			case "dir":
				if dir != "" {
					p.Dir = dir
				}
			case "addtarget":
				if dir != "" && !has(p.Targets, dir) && !sameDir(dir, p.Dir) {
					p.Targets = append(p.Targets, dir)
				}
			case "name":
				n := strings.TrimSpace(q.Name)
				if n == "" || strings.ContainsAny(n, `\/:*?"<>|`) {
					err = errors.New("в имени архива нельзя использовать \\ / : * ? \" < > |")
				} else {
					p.Name = n
				}
			case "at":
				if _, e := time.Parse("15:04", q.At); e != nil {
					err = errors.New("время в виде ЧЧ:ММ, например 20:00")
				} else {
					p.At = q.At
					p.Last = time.Now() // новое время — считаем от сейчас
				}
			case "remove":
				var np []*MFPack
				for _, x := range m.Packs {
					if x.ID != p.ID {
						np = append(np, x)
					}
				}
				m.Packs = np
			case "open":
				if p.File != "" {
					go showInFolder(p.File)
				} else if p.Dir != "" {
					go openPath(p.Dir)
				}
			}
		}
		m.dirty = true
		m.mu.Unlock()
		if err != nil {
			hubErr(w, err.Error())
			return
		}
		reply(w)
	})
}
