//go:build windows

package main

import (
	"fmt"
	"os"
	"runtime"
	"strings"
	"syscall"
	"unsafe"
)

var (
	comdlg32           = syscall.NewLazyDLL("comdlg32.dll")
	pGetOpenFileNameW  = comdlg32.NewProc("GetOpenFileNameW")
)

// shellRun запускает программу через оболочку Windows. verb "runas" — с правами администратора (окно UAC).
func shellRun(verb, file, args, dir string, show bool) error {
	v, _ := syscall.UTF16PtrFromString(verb)
	f, _ := syscall.UTF16PtrFromString(file)
	a, _ := syscall.UTF16PtrFromString(args)
	d, _ := syscall.UTF16PtrFromString(dir)
	sw := uintptr(0)
	if show {
		sw = 1
	}
	r, _, _ := pShellExecuteW.Call(0, uintptr(unsafe.Pointer(v)), uintptr(unsafe.Pointer(f)), uintptr(unsafe.Pointer(a)), uintptr(unsafe.Pointer(d)), sw)
	if r <= 32 {
		if r == 5 && verb == "runas" {
			return fmt.Errorf("Запуск отменён: без прав администратора эта программа работать не может.")
		}
		return fmt.Errorf("Не удалось запустить (код %d).", r)
	}
	return nil
}

type openFileNameW struct {
	lStructSize       uint32
	hwndOwner         uintptr
	hInstance         uintptr
	lpstrFilter       *uint16
	lpstrCustomFilter *uint16
	nMaxCustFilter    uint32
	nFilterIndex      uint32
	lpstrFile         *uint16
	nMaxFile          uint32
	lpstrFileTitle    *uint16
	nMaxFileTitle     uint32
	lpstrInitialDir   *uint16
	lpstrTitle        *uint16
	flags             uint32
	nFileOffset       uint16
	nFileExtension    uint16
	lpstrDefExt       *uint16
	lCustData         uintptr
	lpfnHook          uintptr
	lpTemplateName    *uint16
	pvReserved        uintptr
	dwReserved        uint32
	flagsEx           uint32
}

// openFiles — стандартное окно Windows «Открыть» с выбором нескольких файлов.
func openFiles(title string) []string {
	res := make(chan []string, 1)
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		pCoInitializeEx.Call(0, 2)
		buf := make([]uint16, 65536)
		filter := utf16z("Все файлы\x00*.*\x00Документы (Word, Excel, PDF)\x00*.doc;*.docx;*.xls;*.xlsx;*.xlsm;*.pdf;*.txt;*.odt;*.ods\x00\x00")
		t, _ := syscall.UTF16PtrFromString(title)
		owner, _, _ := pGetForegroundWindow.Call()
		ofn := openFileNameW{hwndOwner: owner, lpstrFilter: &filter[0], nFilterIndex: 1, lpstrFile: &buf[0], nMaxFile: uint32(len(buf)), lpstrTitle: t,
			flags: 0x00080000 | 0x00000200 | 0x00001000 | 0x00000800 | 0x00000008}
		ofn.lStructSize = uint32(unsafe.Sizeof(ofn))
		r, _, _ := pGetOpenFileNameW.Call(uintptr(unsafe.Pointer(&ofn)))
		if r == 0 {
			res <- nil
			return
		}
		// формат: папка\0файл1\0файл2\0\0 — или один полный путь\0\0
		var parts []string
		start := 0
		for i := 0; i < len(buf); i++ {
			if buf[i] == 0 {
				if i == start {
					break
				}
				parts = append(parts, syscall.UTF16ToString(buf[start:i]))
				start = i + 1
			}
		}
		if len(parts) == 1 {
			res <- parts
			return
		}
		var out []string
		for _, p := range parts[1:] {
			out = append(out, strings.TrimRight(parts[0], `\`)+`\`+p)
		}
		res <- out
	}()
	return <-res
}

func utf16z(s string) []uint16 {
	u := make([]uint16, 0, len(s)+1)
	for _, r := range s {
		if r < 0x10000 {
			u = append(u, uint16(r))
		}
	}
	return u
}

const filesTaskName = `Чистка PiCi - Мои файлы`

// setFilesTask: копирование «Моих файлов» каждые 10 минут, даже когда окно закрыто.
func setFilesTask(on bool) error {
	if !on {
		hiddenCmd("schtasks", "/Delete", "/TN", filesTaskName, "/F").Run()
		return nil
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	out, err := hiddenCmd("schtasks", "/Create", "/TN", filesTaskName, "/TR", `"`+exe+`" --files-sync`, "/SC", "MINUTE", "/MO", "10", "/F").CombinedOutput()
	if err != nil {
		return fmt.Errorf("Планировщик Windows отказал: %s", strings.TrimSpace(oemText(out)))
	}
	return nil
}
