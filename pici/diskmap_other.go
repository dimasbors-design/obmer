//go:build !windows

package main

import (
	"os"
	"path/filepath"
	"strings"
)

// На Linux — только для проверки: диски — это папки C, D, E внутри PICI_TEST_DISKS.
func listDir(path string, out []dirEnt) ([]dirEnt, error) {
	es, err := os.ReadDir(path)
	if err != nil {
		return out, err
	}
	for _, e := range es {
		in, err := e.Info()
		if err != nil || !e.IsDir() && !in.Mode().IsRegular() || strings.HasPrefix(e.Name(), quarantineName) {
			continue
		}
		x := dirEnt{name: e.Name(), dir: e.IsDir(), mod: in.ModTime().Unix()}
		if !x.dir {
			x.size = in.Size()
		}
		out = append(out, x)
	}
	return out, nil
}

func spaceDisks() []spDisk {
	base := os.Getenv("PICI_TEST_DISKS")
	if base == "" {
		return nil
	}
	const gb = 1 << 30
	var out []spDisk
	for _, d := range []spDisk{{Root: `C:\`, Label: "Система", Total: 476 * gb, Free: 85 * gb}, {Root: `D:\`, Label: "Фотоархив", Total: 1863 * gb, Free: 611 * gb},
		{Root: `E:\`, Label: "Флешка", Total: 58 * gb, Free: 9 * gb, Flash: true}} {
		d.real = filepath.Join(base, d.Root[:1])
		if _, err := os.Stat(d.real); err == nil {
			out = append(out, d)
		}
	}
	return out
}

func spaceEnv() spEnv { return demoEnv() }

func demoEnv() spEnv {
	h := `C:\Users\Пользователь`
	e := spEnv{win: `c:\windows`, data: `c:\programdata`, home: h, prog: []string{`c:\program files`, `c:\program files (x86)`}, known: map[string]string{}}
	for k, v := range map[string]string{"Desktop": "Рабочий стол", "Documents": "Документы", "Pictures": "Изображения", "Videos": "Видео", "Music": "Музыка", "Downloads": "Загрузки"} {
		e.known[strings.ToLower(h+`\`+k)] = v
	}
	return e
}

func recycleBin(root string) binInfo {
	return binInfo{ok: filepath.Base(root) != "E", max: 40 << 30}
}
