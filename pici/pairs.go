// Пары одного снимка: RAW + JPG с фотоаппарата и «живое» фото iPhone (HEIC/JPG + короткий MOV).
// Файлы лежат рядом под одним именем и должны переезжать и удаляться вместе.
package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// livePhotoMax: ролик «живого» фото длится пару секунд. Файл больше — обычное видео, его не трогаем.
const livePhotoMax = 25 << 20

func stem(p string) string { return strings.TrimSuffix(p, filepath.Ext(p)) }

// pairLeads: может ли файл быть главным в паре (обычный снимок, который видно в просмотре).
func pairLeads(ext string) bool { return kindOf(ext) == KindPhoto && !rawExt[ext] }

// pairFollows: может ли файл быть вторым в паре.
func pairFollows(ext string, size int64) bool {
	return rawExt[ext] || (ext == ".mov" || ext == ".mp4") && size <= livePhotoMax
}

// pairMates: второй файл пары → главный (JPG или HEIC рядом под тем же именем).
func pairMates(recs []*Rec) map[*Rec]*Rec {
	leads := map[string]*Rec{}
	for _, r := range recs {
		if !pairLeads(r.Ext) {
			continue
		}
		k := strings.ToLower(stem(r.Path))
		if old := leads[k]; old == nil || r.Ext < old.Ext { // HEIC и JPG под одним именем: ролик идёт с HEIC
			leads[k] = r
		}
	}
	out := map[*Rec]*Rec{}
	for _, r := range recs {
		if pairFollows(r.Ext, r.Size) {
			if l := leads[strings.ToLower(stem(r.Path))]; l != nil {
				out[r] = l
			}
		}
	}
	return out
}

// leadsFirst: сначала главные файлы, потом вторые — чтобы второй ехал следом за главным.
func leadsFirst(recs []*Rec, mates map[*Rec]*Rec) []*Rec {
	if len(mates) == 0 {
		return recs
	}
	out := make([]*Rec, 0, len(recs))
	for _, r := range recs {
		if mates[r] == nil {
			out = append(out, r)
		}
	}
	for _, r := range recs {
		if mates[r] != nil {
			out = append(out, r)
		}
	}
	return out
}

// mateExts: главный → расширения его вторых файлов.
func mateExts(mates map[*Rec]*Rec) map[*Rec][]string {
	out := map[*Rec][]string{}
	for r, l := range mates {
		out[l] = append(out[l], filepath.Ext(r.Path))
	}
	return out
}

// matesOnDisk: вторые файлы пары, лежащие рядом с p.
func matesOnDisk(p string) []string {
	ext := strings.ToLower(filepath.Ext(p))
	if !pairLeads(ext) {
		return nil
	}
	near, _ := filepath.Glob(globEscape(stem(p)) + ".*")
	var out []string
	for _, m := range near {
		me := strings.ToLower(filepath.Ext(m))
		if pathKey(m) == pathKey(p) || pathKey(stem(m)) != pathKey(stem(p)) {
			continue
		}
		if pairLeads(me) && me < ext {
			return nil // главный в паре — другой снимок
		}
		if st, err := os.Stat(m); err == nil && st.Mode().IsRegular() && pairFollows(me, st.Size()) {
			out = append(out, m)
		}
	}
	return out
}

func extsOf(paths []string) []string {
	var out []string
	for _, p := range paths {
		out = append(out, filepath.Ext(p))
	}
	return out
}

// uniquePair: свободное имя сразу для всей пары, чтобы оба файла и дальше назывались одинаково.
func uniquePair(p string, exts []string, reserved map[string]bool) string {
	busy := func(x string) bool {
		if reserved[pathKey(x)] {
			return true
		}
		_, err := os.Lstat(x)
		return err == nil
	}
	ext, base := filepath.Ext(p), stem(p)
	for i := 1; i < 10000; i++ {
		b := base
		if i > 1 {
			b = fmt.Sprintf("%s (%d)", base, i)
		}
		ok := !busy(b + ext)
		for _, e := range exts {
			ok = ok && !busy(b+e)
		}
		if ok {
			return b + ext
		}
	}
	return p
}

// pairLabel: подпись второго файла на плитке.
func pairLabel(ext string) string {
	if rawExt[ext] {
		return "RAW"
	}
	return "живое фото"
}
