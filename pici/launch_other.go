//go:build !windows

package main

import (
	"errors"
	"os"
	"strings"
)

func shellRun(verb, file, args, dir string, show bool) error {
	return errors.New("запуск программ работает только в Windows")
}

// для проверки на Linux: пути берутся из переменной PICI_TEST_FILES через «|»
func openFiles(title string) []string {
	v := os.Getenv("PICI_TEST_FILES")
	if v == "" {
		return nil
	}
	return strings.Split(v, "|")
}

func setFilesTask(on bool) error { return nil }
