//go:build windows

package main

import (
	"syscall"
	"unsafe"
)

// Чтение реестра (только чтение: всё, что меняет реестр, делают сценарии с журналом и отменой).
// path с «32:» впереди — ветка 32-разрядных программ.

func regOpen(root syscall.Handle, path string) (syscall.Handle, bool) {
	access := uint32(syscall.KEY_READ) | 0x0100
	if len(path) > 3 && path[:3] == "32:" {
		path, access = path[3:], uint32(syscall.KEY_READ)|0x0200
	}
	p, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return 0, false
	}
	var h syscall.Handle
	if syscall.RegOpenKeyEx(root, p, 0, access, &h) != nil {
		return 0, false
	}
	return h, true
}

func regKeys(root syscall.Handle, path string) []string {
	h, ok := regOpen(root, path)
	if !ok {
		return nil
	}
	defer syscall.RegCloseKey(h)
	var out []string
	for i := uint32(0); ; i++ {
		buf := make([]uint16, 256)
		n := uint32(len(buf))
		if syscall.RegEnumKeyEx(h, i, &buf[0], &n, nil, nil, nil, nil) != nil {
			return out
		}
		out = append(out, syscall.UTF16ToString(buf[:n]))
	}
}

func regRaw(h syscall.Handle, name string) (uint32, []byte, bool) {
	p, err := syscall.UTF16PtrFromString(name)
	if err != nil {
		return 0, nil, false
	}
	var typ, n uint32
	if syscall.RegQueryValueEx(h, p, nil, &typ, nil, &n) != nil {
		return 0, nil, false
	}
	if n == 0 {
		return typ, nil, true
	}
	b := make([]byte, n)
	if syscall.RegQueryValueEx(h, p, nil, &typ, &b[0], &n) != nil {
		return 0, nil, false
	}
	return typ, b[:n], true
}

func regText(h syscall.Handle, name string) string {
	typ, b, ok := regRaw(h, name)
	if !ok || len(b) < 2 || (typ != syscall.REG_SZ && typ != syscall.REG_EXPAND_SZ && typ != syscall.REG_MULTI_SZ) {
		return ""
	}
	u := make([]uint16, len(b)/2)
	for i := range u {
		u[i] = uint16(b[2*i]) | uint16(b[2*i+1])<<8
	}
	s := syscall.UTF16ToString(u)
	if typ == syscall.REG_EXPAND_SZ {
		s = expandEnv(s)
	}
	return s
}

func regDword(h syscall.Handle, name string) (uint32, bool) {
	typ, b, ok := regRaw(h, name)
	if !ok || typ != syscall.REG_DWORD || len(b) < 4 {
		return 0, false
	}
	return uint32(b[0]) | uint32(b[1])<<8 | uint32(b[2])<<16 | uint32(b[3])<<24, true
}

func regStr(root syscall.Handle, path, name string) string {
	h, ok := regOpen(root, path)
	if !ok {
		return ""
	}
	defer syscall.RegCloseKey(h)
	return regText(h, name)
}

func regNum(root syscall.Handle, path, name string) (uint32, bool) {
	h, ok := regOpen(root, path)
	if !ok {
		return 0, false
	}
	defer syscall.RegCloseKey(h)
	return regDword(h, name)
}

var pExpandEnvironmentStringsW = kernel32.NewProc("ExpandEnvironmentStringsW")

func expandEnv(s string) string {
	p, err := syscall.UTF16PtrFromString(s)
	if err != nil {
		return s
	}
	buf := make([]uint16, 4096)
	n, _, _ := pExpandEnvironmentStringsW.Call(uintptr(unsafe.Pointer(p)), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if n == 0 || int(n) > len(buf) {
		return s
	}
	return syscall.UTF16ToString(buf)
}
