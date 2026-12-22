// Возврат файлов из Корзины Windows (для Ctrl+Z после удаления).
// Каждому удалённому файлу в «$Recycle.Bin\<пользователь>» соответствуют два: $Iхххххх — откуда он и когда удалён,
// $Rхххххх — сам файл. Чтобы вернуть, ищем по старому пути самый свежий $I и ставим $R на место.
package main

import (
	"encoding/binary"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"unicode/utf16"
)

// parseBinInfo читает файл $I: возвращает старый путь удалённого файла.
func parseBinInfo(b []byte) (string, bool) {
	if len(b) < 28 {
		return "", false
	}
	var name []byte
	switch binary.LittleEndian.Uint64(b) {
	case 1: // Windows Vista – 8.1: 260 знаков фиксированной длины
		name = b[24:]
	case 2: // Windows 10 и новее: перед путём его длина
		n := int(binary.LittleEndian.Uint32(b[24:])) * 2
		if n <= 0 || 28+n > len(b) {
			return "", false
		}
		name = b[28 : 28+n]
	default:
		return "", false
	}
	u := make([]uint16, 0, len(name)/2)
	for i := 0; i+1 < len(name); i += 2 {
		c := binary.LittleEndian.Uint16(name[i:])
		if c == 0 {
			break
		}
		u = append(u, c)
	}
	return string(utf16.Decode(u)), len(u) > 0
}

// restoreFromBinDir возвращает файлы paths из папки корзины dir на старые места. Ошибки — по путям.
func restoreFromBinDir(dir string, paths []string) map[string]error {
	errs := map[string]error{}
	want := map[string]string{}
	for _, p := range paths {
		want[pathKey(longPath(p))] = p
		errs[p] = errors.New("в Корзине не найден")
	}
	ents, err := os.ReadDir(dir)
	if err != nil {
		return errs
	}
	type info struct {
		name string
		at   int64
	}
	var list []info
	for _, e := range ents {
		if !strings.HasPrefix(strings.ToUpper(e.Name()), "$I") {
			continue
		}
		if st, err := e.Info(); err == nil {
			list = append(list, info{e.Name(), st.ModTime().UnixNano()})
		}
	}
	sort.Slice(list, func(i, j int) bool { return list[i].at > list[j].at }) // свежие первыми
	for _, it := range list {
		if len(want) == 0 {
			break
		}
		ip := filepath.Join(dir, it.name)
		b, err := os.ReadFile(ip)
		if err != nil {
			continue
		}
		orig, ok := parseBinInfo(b)
		if !ok {
			continue
		}
		k := pathKey(longPath(orig))
		p, ok := want[k]
		if !ok {
			continue
		}
		delete(want, k)
		if err := moveFile(filepath.Join(dir, "$R"+it.name[2:]), p); err != nil {
			errs[p] = err
			continue
		}
		os.Remove(ip)
		delete(errs, p)
	}
	return errs
}
