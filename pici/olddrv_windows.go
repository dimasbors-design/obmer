//go:build windows

package main

import (
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)

var (
	setupapi                      = syscall.NewLazyDLL("setupapi.dll")
	pSetupGetInfDriverStoreLocW   = setupapi.NewProc("SetupGetInfDriverStoreLocationW")
	pSetupDiGetClassDevsW         = setupapi.NewProc("SetupDiGetClassDevsW")
	pSetupDiEnumDeviceInfo        = setupapi.NewProc("SetupDiEnumDeviceInfo")
	pSetupDiGetDeviceRegPropertyW = setupapi.NewProc("SetupDiGetDeviceRegistryPropertyW")
	pSetupDiDestroyDeviceInfoList = setupapi.NewProc("SetupDiDestroyDeviceInfoList")
)

type spDevinfoData struct {
	size     uint32
	guid     [16]byte
	inst     uint32
	reserved uintptr
}

// presentDrivers — ключи драйверов («{класс}\0001») тех устройств, которые подключены сейчас.
func presentDrivers() map[string]bool {
	out := map[string]bool{}
	h, _, _ := pSetupDiGetClassDevsW.Call(0, 0, 0, 2|4) // подключённые, все виды
	if h == ^uintptr(0) {
		return out
	}
	defer pSetupDiDestroyDeviceInfoList.Call(h)
	for i := 0; ; i++ {
		var d spDevinfoData
		d.size = uint32(unsafe.Sizeof(d))
		if r, _, _ := pSetupDiEnumDeviceInfo.Call(h, uintptr(i), uintptr(unsafe.Pointer(&d))); r == 0 {
			return out
		}
		buf := make([]uint16, 256)
		if r, _, _ := pSetupDiGetDeviceRegPropertyW.Call(h, uintptr(unsafe.Pointer(&d)), 9, 0, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)*2), 0); r != 0 {
			out[strings.ToLower(syscall.UTF16ToString(buf))] = true
		}
	}
}

func listDrivers() ([]oldDrv, error) {
	win := os.Getenv("SystemRoot")
	infs, _ := filepath.Glob(filepath.Join(win, "INF", "oem*.inf"))
	var out []oldDrv
	for _, p := range infs {
		b, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		d, ok := readInf(b)
		if !ok {
			continue
		}
		d.Oem = strings.ToLower(filepath.Base(p))
		fp, _ := syscall.UTF16PtrFromString(p)
		buf := make([]uint16, 1024)
		var need uint32
		if r, _, _ := pSetupGetInfDriverStoreLocW.Call(uintptr(unsafe.Pointer(fp)), 0, 0, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)), uintptr(unsafe.Pointer(&need))); r == 0 {
			continue // в хранилище его нет — удалять нечего
		}
		loc := syscall.UTF16ToString(buf)
		d.Inf, d.Dir = filepath.Base(loc), filepath.Dir(loc)
		d.Size = treeSize(d.Dir)
		out = append(out, d)
	}
	mark := func(match func(d *oldDrv) bool, live bool, name string) {
		for i := range out {
			if match(&out[i]) {
				if name != "" && (!out[i].inUse || live && !out[i].live) {
					out[i].Dev = name
				}
				out[i].inUse, out[i].live = true, out[i].live || live
			}
		}
	}
	// устройства, подключённые и те, что Windows помнит
	const classes = `SYSTEM\CurrentControlSet\Control\Class`
	present := presentDrivers()
	for _, g := range regKeys(syscall.HKEY_LOCAL_MACHINE, classes) {
		for _, n := range regKeys(syscall.HKEY_LOCAL_MACHINE, classes+`\`+g) {
			k := classes + `\` + g + `\` + n
			if inf := strings.ToLower(regStr(syscall.HKEY_LOCAL_MACHINE, k, "InfPath")); strings.HasPrefix(inf, "oem") {
				mark(func(d *oldDrv) bool { return d.Oem == inf }, present[strings.ToLower(g+`\`+n)], regStr(syscall.HKEY_LOCAL_MACHINE, k, "DriverDesc"))
			}
		}
	}
	inDir := func(path string) func(d *oldDrv) bool {
		path = strings.ToLower(path)
		return func(d *oldDrv) bool { return strings.Contains(path, strings.ToLower(filepath.Base(d.Dir))+`\`) }
	}
	// принтеры держат драйвер отдельно от устройств
	const envs = `SYSTEM\CurrentControlSet\Control\Print\Environments`
	for _, e := range regKeys(syscall.HKEY_LOCAL_MACHINE, envs) {
		for _, v := range regKeys(syscall.HKEY_LOCAL_MACHINE, envs+`\`+e+`\Drivers`) {
			for _, n := range regKeys(syscall.HKEY_LOCAL_MACHINE, envs+`\`+e+`\Drivers\`+v) {
				if p := regStr(syscall.HKEY_LOCAL_MACHINE, envs+`\`+e+`\Drivers\`+v+`\`+n, "InfPath"); p != "" {
					mark(inDir(p), true, n)
				}
			}
		}
	}
	// службы и драйверы без устройств, которые запускаются прямо из хранилища
	const svcs = `SYSTEM\CurrentControlSet\Services`
	for _, n := range regKeys(syscall.HKEY_LOCAL_MACHINE, svcs) {
		if p := regStr(syscall.HKEY_LOCAL_MACHINE, svcs+`\`+n, "ImagePath"); strings.Contains(strings.ToLower(p), `\filerepository\`) {
			mark(inDir(p), true, "")
		}
	}
	return out, nil
}
