//go:build windows

package main

import (
	"os/exec"
	"strings"
	"testing"
)

// Номер диска, файловая система и свободное место — с настоящей Windows.
func TestWindowsVolume(t *testing.T) {
	d := t.TempDir()
	serial, fs := volumeInfo(volumeRoot(d))
	if serial == "" || serial == "0" || !strings.EqualFold(fs, "NTFS") && !strings.EqualFold(fs, "ReFS") {
		t.Fatalf("номер %q, система %q", serial, fs)
	}
	if again, _ := volumeInfo(volumeRoot(d)); again != serial {
		t.Fatalf("номер диска меняется: %s и %s", serial, again)
	}
	if n := diskFree(d); n < 1<<20 {
		t.Fatalf("свободно %d", n)
	}
}

// Задания Планировщика создаются и заменяются без вопросов.
func TestWindowsTasks(t *testing.T) {
	root := t.TempDir()
	defer func() { setFilesTask(false); unscheduleSync() }()
	refreshTasks(root, `C:\новая папка\Чистка PiCi.exe`, true, 7, "20:00")
	refreshTasks(root, `C:\ещё одна\Чистка PiCi.exe`, true, 7, "20:00")
	for _, n := range []string{filesTaskName, syncTaskName} {
		if out, err := exec.Command("schtasks", "/Query", "/TN", n).CombinedOutput(); err != nil {
			t.Fatalf("нет задания %q: %s", n, oemText(out))
		}
	}
}
