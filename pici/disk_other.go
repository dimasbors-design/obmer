//go:build !windows

package main

import (
	"os"
	"path/filepath"
	"strings"
	"syscall"
)

// На Linux — только для проверки: «номер флешки» лежит в файле .номер-диска в любой папке выше,
// файловая система — в файле .фс рядом с ним.
func volumeInfo(root string) (serial, fsName string) {
	for d := filepath.Clean(root); ; d = filepath.Dir(d) {
		if b, err := os.ReadFile(filepath.Join(d, ".номер-диска")); err == nil {
			f, _ := os.ReadFile(filepath.Join(d, ".фс"))
			return strings.TrimSpace(string(b)), strings.TrimSpace(string(f))
		}
		if d == filepath.Dir(d) {
			return "", ""
		}
	}
}

// volumeRoot на Windows даёт корень диска, здесь — сама папка.
func volumeRoot(p string) string { return p }

func diskFree(dir string) int64 {
	var st syscall.Statfs_t
	if syscall.Statfs(dir, &st) != nil {
		return -1
	}
	return int64(st.Bavail) * int64(st.Bsize)
}
