// Проверка свободного места перед копированием.
package main

import (
	"fmt"
	"os"
	"path/filepath"
)

const spaceReserve = 100 << 20 // запас, чтобы не забить диск под ноль

// existingDir: сама папка или ближайшая существующая выше (папку назначения программа создаст сама).
func existingDir(p string) string {
	for {
		if st, err := os.Stat(p); err == nil && st.IsDir() {
			return p
		}
		up := filepath.Dir(p)
		if up == p {
			return p
		}
		p = up
	}
}

// planSpace: сколько нужно для плана и сколько свободно. ok=false — копирования нет или место узнать не удалось.
func planSpace(pl *Plan) (need, free int64, ok bool) {
	if pl.Kind == "sort" && pl.Move || pl.Bytes <= 0 {
		return 0, 0, false
	}
	f, err := freeSpace(existingDir(pl.Dest))
	if err != nil {
		return pl.Bytes, 0, false
	}
	return pl.Bytes, int64(f), true
}

// spaceError: понятный отказ, если места не хватит.
func spaceError(pl *Plan) error {
	need, free, ok := planSpace(pl)
	if !ok || need+spaceReserve <= free {
		return nil
	}
	return fmt.Errorf("Не хватает места: нужно %s и %s про запас, свободно %s. Освободите ещё %s и запустите снова", humanSize(need), humanSize(spaceReserve), humanSize(free), humanSize(need+spaceReserve-free))
}
