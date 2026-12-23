//go:build windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unsafe"
)

var (
	shell32  = syscall.NewLazyDLL("shell32.dll")
	ole32    = syscall.NewLazyDLL("ole32.dll")
	user32   = syscall.NewLazyDLL("user32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")

	pSHFileOperationW      = shell32.NewProc("SHFileOperationW")
	pShellExecuteW         = shell32.NewProc("ShellExecuteW")
	pSHBrowseForFolderW    = shell32.NewProc("SHBrowseForFolderW")
	pSHGetPathFromIDListW  = shell32.NewProc("SHGetPathFromIDListW")
	pCoInitializeEx        = ole32.NewProc("CoInitializeEx")
	pCoTaskMemFree         = ole32.NewProc("CoTaskMemFree")
	pMessageBoxW           = user32.NewProc("MessageBoxW")
	pGetForegroundWindow   = user32.NewProc("GetForegroundWindow")
	pGetDriveTypeW         = kernel32.NewProc("GetDriveTypeW")
	pGetVolumePathNameW    = kernel32.NewProc("GetVolumePathNameW")
	pGetLongPathNameW      = kernel32.NewProc("GetLongPathNameW")
	pFreeSpace   = kernel32.NewProc("GetDiskFreeSpaceExW")
)

type shFileOpStruct struct {
	hwnd                  uintptr
	wFunc                 uint32
	pFrom                 *uint16
	pTo                   *uint16
	fFlags                uint16
	fAnyOperationsAborted int32
	hNameMappings         uintptr
	lpszProgressTitle     *uint16
}

const (
	foDelete             = 3
	fofSilent            = 0x0004
	fofNoConfirmation    = 0x0010
	fofAllowUndo         = 0x0040
	fofNoErrorUI         = 0x0400
	fofWantNukeWarning   = 0x4000
	driveFixed           = 3
)

func volumeRoot(p string) string {
	buf := make([]uint16, 1024)
	pp, _ := syscall.UTF16PtrFromString(p)
	r, _, _ := pGetVolumePathNameW.Call(uintptr(unsafe.Pointer(pp)), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if r == 0 {
		return filepath.VolumeName(p) + `\`
	}
	return syscall.UTF16ToString(buf)
}

func hasRecycleBin(p string) bool {
	root := volumeRoot(p)
	rp, _ := syscall.UTF16PtrFromString(root)
	t, _, _ := pGetDriveTypeW.Call(uintptr(unsafe.Pointer(rp)))
	return t == driveFixed
}

func shDelete(p string) error {
	// двойной ноль в конце обязателен
	u, err := syscall.UTF16FromString(p)
	if err != nil {
		return err
	}
	u = append(u, 0)
	op := shFileOpStruct{
		wFunc:  foDelete,
		pFrom:  &u[0],
		fFlags: fofAllowUndo | fofNoConfirmation | fofSilent | fofNoErrorUI | fofWantNukeWarning,
	}
	r, _, _ := pSHFileOperationW.Call(uintptr(unsafe.Pointer(&op)))
	if r != 0 {
		return syscall.Errno(r)
	}
	if op.fAnyOperationsAborted != 0 {
		return errText("отменено")
	}
	return nil
}

type errText string

func (e errText) Error() string { return string(e) }

// recycle — удаление только в корзину Windows. Если у диска нет корзины (сеть, флешка),
// файл переносится в папку «_Корзина ФОТО-укладчика» рядом с архивом.
// kept — куда попали такие файлы (для отмены); остальные лежат в корзине Windows.
func recycle(paths []string, archiveRoot string) (errs, kept map[string]string) {
	errs, kept = map[string]string{}, map[string]string{}
	for _, p := range paths {
		if _, err := os.Lstat(p); err != nil {
			errs[p] = "файл не найден"
			continue
		}
		if !hasRecycleBin(p) {
			if to, err := quarantine(p, archiveRoot); err != nil {
				errs[p] = err.Error()
			} else {
				kept[p] = to
			}
			continue
		}
		if err := shDelete(p); err != nil {
			errs[p] = "корзина отказала: " + err.Error()
			continue
		}
		if _, err := os.Lstat(p); err == nil {
			errs[p] = "файл остался на месте"
		}
	}
	return errs, kept
}

// restoreFromBin возвращает файлы из корзины Windows на старые места.
func restoreFromBin(paths []string) map[string]error {
	errs := map[string]error{}
	sid, err := currentSID()
	byRoot := map[string][]string{}
	for _, p := range paths {
		if err != nil {
			errs[p] = err
			continue
		}
		root := volumeRoot(p)
		byRoot[root] = append(byRoot[root], p)
	}
	for root, ps := range byRoot {
		for p, e := range restoreFromBinDir(filepath.Join(root, "$Recycle.Bin", sid), ps) {
			errs[p] = e
		}
	}
	return errs
}

// longPath разворачивает короткие имена папок (RUNNER~1 → runneradmin): в корзине путь записан полностью.
func longPath(p string) string {
	dir, err := syscall.UTF16PtrFromString(filepath.Dir(p))
	if err != nil {
		return p
	}
	buf := make([]uint16, 32768)
	n, _, _ := pGetLongPathNameW.Call(uintptr(unsafe.Pointer(dir)), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if n == 0 || int(n) >= len(buf) {
		return p
	}
	return filepath.Join(syscall.UTF16ToString(buf[:n]), filepath.Base(p))
}

func currentSID() (string, error) {
	t, err := syscall.OpenCurrentProcessToken()
	if err != nil {
		return "", err
	}
	defer t.Close()
	u, err := t.GetTokenUser()
	if err != nil {
		return "", err
	}
	return u.User.Sid.String()
}

// freeSpace: сколько байт свободно на диске, где лежит папка dir.
func freeSpace(dir string) (uint64, error) {
	p, err := syscall.UTF16PtrFromString(strings.TrimRight(dir, `\`) + `\`)
	if err != nil {
		return 0, err
	}
	var free uint64
	r, _, e := pFreeSpace.Call(uintptr(unsafe.Pointer(p)), uintptr(unsafe.Pointer(&free)), 0, 0)
	if r == 0 {
		return 0, e
	}
	return free, nil
}

func shellOpen(p string) {
	verb, _ := syscall.UTF16PtrFromString("open")
	file, _ := syscall.UTF16PtrFromString(p)
	pShellExecuteW.Call(0, uintptr(unsafe.Pointer(verb)), uintptr(unsafe.Pointer(file)), 0, 0, 1)
}

func openPath(p string) { shellOpen(p) }

func showInFolder(p string) {
	cmd := exec.Command("explorer.exe")
	cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `explorer.exe /select,"` + p + `"`}
	cmd.Start()
}

type browseInfo struct {
	hwndOwner      uintptr
	pidlRoot       uintptr
	pszDisplayName *uint16
	lpszTitle      *uint16
	ulFlags        uint32
	lpfn           uintptr
	lParam         uintptr
	iImage         int32
}

// browseFolder — стандартное окно Windows «Выбор папки».
func browseFolder(title string) string {
	res := make(chan string, 1)
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		pCoInitializeEx.Call(0, 2) // COINIT_APARTMENTTHREADED
		name := make([]uint16, 1024)
		t, _ := syscall.UTF16PtrFromString(title)
		owner, _, _ := pGetForegroundWindow.Call()
		bi := browseInfo{hwndOwner: owner, pszDisplayName: &name[0], lpszTitle: t, ulFlags: 0x0001 | 0x0040 | 0x0200}
		pidl, _, _ := pSHBrowseForFolderW.Call(uintptr(unsafe.Pointer(&bi)))
		if pidl == 0 {
			res <- ""
			return
		}
		defer pCoTaskMemFree.Call(pidl)
		buf := make([]uint16, 1024)
		r, _, _ := pSHGetPathFromIDListW.Call(pidl, uintptr(unsafe.Pointer(&buf[0])))
		if r == 0 {
			res <- ""
			return
		}
		res <- syscall.UTF16ToString(buf)
	}()
	return <-res
}

func messageBox(text string) {
	t, _ := syscall.UTF16PtrFromString(text)
	c, _ := syscall.UTF16PtrFromString("Чистка PiCi — ФОТО-укладчик")
	pMessageBoxW.Call(0, uintptr(unsafe.Pointer(t)), uintptr(unsafe.Pointer(c)), 0x10)
}

func findEdge() string {
	for _, env := range []string{"ProgramFiles(x86)", "ProgramFiles", "LocalAppData"} {
		base := os.Getenv(env)
		if base == "" {
			continue
		}
		p := filepath.Join(base, "Microsoft", "Edge", "Application", "msedge.exe")
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

func findChrome() string {
	for _, env := range []string{"ProgramFiles", "ProgramFiles(x86)", "LocalAppData"} {
		base := os.Getenv(env)
		if base == "" {
			continue
		}
		p := filepath.Join(base, "Google", "Chrome", "Application", "chrome.exe")
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

// openWindow открывает интерфейс отдельным окном (Edge/Chrome в режиме приложения).
// Возвращает процесс окна или nil, если открыт обычный браузер.
func openWindow(url, dataDir string) *exec.Cmd {
	for _, b := range []string{findEdge(), findChrome()} {
		if b == "" {
			continue
		}
		prof := filepath.Join(dataDir, "окно")
		cmd := exec.Command(b, "--app="+url, "--user-data-dir="+prof, "--no-first-run", "--no-default-browser-check",
			"--disable-features=Translate", "--window-size=1400,900", "--lang=ru")
		if err := cmd.Start(); err == nil {
			return cmd
		}
	}
	shellOpen(url)
	return nil
}

func defaultDataDir() string {
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		base, _ = os.UserCacheDir()
	}
	return filepath.Join(base, "Чистка PiCi — ФОТО-укладчик")
}

var _ = strings.ToLower

const syncTaskName = `Чистка PiCi - сверка архивов`

func hiddenCmd(name string, args ...string) *exec.Cmd {
	c := exec.Command(name, args...)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
	return c
}

// scheduleSync создаёт (или заменяет) задание в Планировщике Windows.
func scheduleSync(days int, at string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	out, err := hiddenCmd("schtasks", "/Create", "/TN", syncTaskName, "/TR", `"`+exe+`" --sync`,
		"/SC", "DAILY", "/MO", fmt.Sprint(days), "/ST", at, "/F").CombinedOutput()
	if err != nil {
		return fmt.Errorf("Планировщик Windows отказал: %s", strings.TrimSpace(oemText(out)))
	}
	return nil
}

func unscheduleSync() error {
	out, err := hiddenCmd("schtasks", "/Delete", "/TN", syncTaskName, "/F").CombinedOutput()
	if err != nil {
		return fmt.Errorf("%s", strings.TrimSpace(oemText(out)))
	}
	return nil
}

// oemText: вывод консольных программ в кодировке OEM (cp866) → UTF-8.
func oemText(b []byte) string {
	var sb strings.Builder
	for _, c := range b {
		switch {
		case c < 0x80:
			sb.WriteByte(c)
		case c >= 0x80 && c <= 0xAF:
			sb.WriteRune(rune(0x410 + int(c) - 0x80))
		case c >= 0xE0 && c <= 0xEF:
			sb.WriteRune(rune(0x440 + int(c) - 0xE0))
		case c == 0xF0:
			sb.WriteRune('Ё')
		case c == 0xF1:
			sb.WriteRune('ё')
		case c >= 0xF2 && c <= 0xF7:
			sb.WriteRune([]rune("ЄєЇїЎў")[c-0xF2])
		default:
			sb.WriteRune('?')
		}
	}
	return sb.String()
}
