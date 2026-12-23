//go:build !windows

package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
)

// На Linux/macOS программа нужна только для проверки: «корзина» — папка рядом с архивом.
func recycle(paths []string, archiveRoot string) (errs, kept map[string]string) {
	errs, kept = map[string]string{}, map[string]string{}
	for _, p := range paths {
		if to, err := quarantine(p, archiveRoot); err != nil {
			errs[p] = err.Error()
		} else {
			kept[p] = to
		}
	}
	return errs, kept
}

func restoreFromBin(paths []string) map[string]error {
	errs := map[string]error{}
	for _, p := range paths {
		errs[p] = errors.New("корзина есть только в Windows")
	}
	return errs
}

func freeSpace(dir string) (uint64, error) {
	var st syscall.Statfs_t
	if err := syscall.Statfs(dir, &st); err != nil {
		return 0, err
	}
	return st.Bavail * uint64(st.Bsize), nil
}

func longPath(p string) string { return p }

func openPath(p string)               { exec.Command("xdg-open", p).Start() }
func showInFolder(p string)           { exec.Command("xdg-open", filepath.Dir(p)).Start() }
func browseFolder(title string) string { return os.Getenv("PICI_TEST_DIR") }
func messageBox(text string)          { os.Stderr.WriteString(text + "\n") }

func openWindow(url, dataDir string) *exec.Cmd {
	if os.Getenv("FU_NO_BROWSER") != "" {
		return nil
	}
	exec.Command("xdg-open", url).Start()
	return nil
}

func defaultDataDir() string {
	base, _ := os.UserCacheDir()
	return filepath.Join(base, "foto-ukladchik")
}

func scheduleSync(days int, at string) error { return errors.New("расписание работает только в Windows") }
func unscheduleSync() error                    { return nil }
