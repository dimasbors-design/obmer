//go:build windows

package main

import (
	"syscall"
	"unsafe"
)

var (
	pOpenProcess        = kernel32.NewProc("OpenProcess")
	pGetExitCodeProcess = kernel32.NewProc("GetExitCodeProcess")
	pCloseHandle        = kernel32.NewProc("CloseHandle")
	pEnumWindows        = user32.NewProc("EnumWindows")
	pGetWindowTextW     = user32.NewProc("GetWindowTextW")
	pGetClassNameW      = user32.NewProc("GetClassNameW")
	pIsWindowVisible    = user32.NewProc("IsWindowVisible")
	pIsWindow           = user32.NewProc("IsWindow")
)

// processAlive — работает ли ещё процесс (в том числе запущенный с правами администратора).
func processAlive(pid int) bool {
	if pid <= 0 {
		return false
	}
	h, _, err := pOpenProcess.Call(0x1000, 0, uintptr(pid)) // PROCESS_QUERY_LIMITED_INFORMATION
	if h == 0 {
		return err == syscall.ERROR_ACCESS_DENIED
	}
	defer pCloseHandle.Call(h)
	var code uint32
	if r, _, _ := pGetExitCodeProcess.Call(h, uintptr(unsafe.Pointer(&code))); r == 0 {
		return true
	}
	return code == 259 // STILL_ACTIVE
}

func winText(p *syscall.LazyProc, h uintptr) string {
	b := make([]uint16, 256)
	p.Call(h, uintptr(unsafe.Pointer(&b[0])), 256)
	return syscall.UTF16ToString(b)
}

var (
	enumFound uintptr
	enumCB    = syscall.NewCallback(func(h, _ uintptr) uintptr {
		if v, _, _ := pIsWindowVisible.Call(h); v == 0 {
			return 1
		}
		if winText(pGetWindowTextW, h) == "Чистка PiCi" && winText(pGetClassNameW, h) == "Chrome_WidgetWin_1" {
			enumFound = h
			return 0
		}
		return 1
	})
)

// hubWindow — окно комплекса (Edge/Chrome в режиме приложения с заголовком «Чистка PiCi»).
func hubWindow() uintptr {
	if h, _, _ := pGetForegroundWindow.Call(); h != 0 && winText(pGetWindowTextW, h) == "Чистка PiCi" {
		return h
	}
	enumFound = 0
	pEnumWindows.Call(enumCB, 0)
	return enumFound
}

func isWindow(h uintptr) bool { r, _, _ := pIsWindow.Call(h); return r != 0 }

