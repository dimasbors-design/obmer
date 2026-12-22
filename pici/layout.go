// Раскладка «год» или «год\месяц» — смотря сколько фото.
// Если за год в папке события мало фото, месяцев нет: всё лежит в папке года (дата и так в имени файла).
// Отдельная папка месяца появляется только там, где за месяц набралось не меньше N фото.
package main

import (
	"fmt"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type dateLayout struct {
	monthMin int // N: папка месяца — от N фото; 0 — всегда по месяцам
	years    map[string]int
	months   map[string]int
}

func newLayout(monthMin int) *dateLayout {
	return &dateLayout{monthMin: monthMin, years: map[string]int{}, months: map[string]int{}}
}

func (l *dateLayout) add(ev string, y, m int) {
	k := pathKey(ev) + "|" + strconv.Itoa(y)
	l.years[k]++
	if m > 0 {
		l.months[k+"|"+strconv.Itoa(m)]++
	}
}

// sub — «ГГГГ» или «ГГГГ\ММ» для файла этого года и месяца в папке события ev.
func (l *dateLayout) sub(ev string, y, m int) string {
	ys := fmt.Sprintf("%04d", y)
	if m <= 0 {
		return ys
	}
	if l.monthMin > 0 {
		k := pathKey(ev) + "|" + strconv.Itoa(y)
		if l.years[k] < 4*l.monthMin || l.months[k+"|"+strconv.Itoa(m)] < l.monthMin {
			return ys
		}
	}
	return filepath.Join(ys, fmt.Sprintf("%02d", m))
}

// folderDate: лежит ли файл уже в папке даты — «год», «год\месяц» или «Без даты»; и какой это год/месяц.
func folderDate(dir string) (ev string, y, m int, nodate, inDate bool) {
	base := filepath.Base(dir)
	parent := filepath.Dir(dir)
	switch {
	case strings.EqualFold(base, noDateFolder):
		return parent, 0, 0, true, true
	case monthRe.MatchString(base) && yearRe.MatchString(filepath.Base(parent)):
		y, _ = strconv.Atoi(filepath.Base(parent))
		m, _ = strconv.Atoi(base)
		return filepath.Dir(parent), y, m, false, true
	case yearRe.MatchString(base):
		y, _ = strconv.Atoi(base)
		return parent, y, 0, false, true
	}
	return dir, 0, 0, false, false
}

// fileYM — год и месяц файла для раскладки: у разложенного руками — по его папке (не трогаем чужой выбор года),
// иначе — по дате снимка. ok=false — даты нет.
func fileYM(dir string, t time.Time) (ev string, y, m int, ok bool) {
	ev, fy, fm, nodate, inDate := folderDate(dir)
	if inDate && !nodate {
		if fm == 0 && !t.IsZero() && t.Year() == fy {
			fm = int(t.Month())
		}
		return ev, fy, fm, true
	}
	if nodate {
		return ev, 0, 0, false // «Без даты» не трогаем
	}
	if t.IsZero() {
		return ev, 0, 0, false
	}
	return ev, t.Year(), int(t.Month()), true
}

func (a *App) monthMin() int { return a.getSettings().MonthMin }

// layoutUnder — раскладка для папки (ящика) по тому, что в ней уже лежит, плюс новые файлы.
func (a *App) layoutUnder(dir string, extra []*Rec) *dateLayout {
	s := a.getSettings()
	l := newLayout(s.MonthMin)
	var recs []*Rec
	a.ix.mu.Lock()
	for _, r := range a.ix.m {
		if isUnder(r.Path, dir) {
			recs = append(recs, r)
		}
	}
	a.ix.mu.Unlock()
	recs = append(recs, extra...)
	for _, r := range recs {
		t, _ := r.EffectiveDate(s.FileDate)
		d := filepath.Dir(r.Path)
		if !isUnder(r.Path, dir) {
			d = dir // новый файл: считается так, будто он уже в ящике
		}
		if _, y, m, ok := fileYM(d, t); ok {
			l.add(dir, y, m)
		}
	}
	return l
}
