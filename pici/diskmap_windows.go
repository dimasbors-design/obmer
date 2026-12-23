//go:build windows

package main

import (
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

var (
	pFindFirstFileExW       = kernel32.NewProc("FindFirstFileExW")
	pFindNextFileW          = kernel32.NewProc("FindNextFileW")
	pGetCompressedFileSizeW = kernel32.NewProc("GetCompressedFileSizeW")
	pGetVolumeNameForMountW = kernel32.NewProc("GetVolumeNameForVolumeMountPointW")
	pSHQueryRecycleBinW     = shell32.NewProc("SHQueryRecycleBinW")
)

type findDataW struct {
	attrs               uint32
	ctime, atime, wtime syscall.Filetime
	sizeHigh, sizeLow   uint32
	reparse, reserved   uint32
	name                [260]uint16
	alt                 [14]uint16
}

// listDir читает папку напрямую через Windows: так за один проход видны размер, время и вид ссылки.
func listDir(path string, out []dirEnt) ([]dirEnt, error) {
	p := path
	if !strings.HasPrefix(p, `\\`) {
		p = `\\?\` + p
	}
	pat, err := syscall.UTF16PtrFromString(strings.TrimRight(p, `\`) + `\*`)
	if err != nil {
		return out, err
	}
	var fd findDataW
	h, _, e := pFindFirstFileExW.Call(uintptr(unsafe.Pointer(pat)), 1, uintptr(unsafe.Pointer(&fd)), 0, 0, 2) // без коротких имён, большими порциями
	if h == ^uintptr(0) {
		return out, e
	}
	defer syscall.FindClose(syscall.Handle(h))
	for {
		name := syscall.UTF16ToString(fd.name[:])
		link := fd.attrs&0x400 != 0 && fd.reparse&0x20000000 != 0 // ссылка на другую папку или файл
		if name != "." && name != ".." && !link {
			x := dirEnt{name: name, dir: fd.attrs&0x10 != 0, mod: fd.wtime.Nanoseconds() / int64(time.Second)}
			if !x.dir {
				x.size = int64(fd.sizeHigh)<<32 | int64(fd.sizeLow)
				switch {
				case fd.attrs&(0x1000|0x40000|0x400000) != 0:
					x.size = 0 // файл OneDrive, который лежит только в облаке
				case fd.attrs&(0x800|0x200) != 0 && x.size > 0: // сжатый или разрежённый
					if fp, err := syscall.UTF16PtrFromString(strings.TrimRight(p, `\`) + `\` + name); err == nil {
						var hi uint32
						lo, _, le := pGetCompressedFileSizeW.Call(uintptr(unsafe.Pointer(fp)), uintptr(unsafe.Pointer(&hi)))
						if uint32(lo) != 0xFFFFFFFF || le == syscall.Errno(0) {
							x.size = int64(hi)<<32 | int64(uint32(lo))
						}
					}
				}
			}
			out = append(out, x)
		}
		if r, _, _ := pFindNextFileW.Call(h, uintptr(unsafe.Pointer(&fd))); r == 0 {
			return out, nil
		}
	}
}

func spaceDisks() []spDisk {
	var out []spDisk
	for _, r := range listDrives() {
		rp, err := syscall.UTF16PtrFromString(r)
		if err != nil {
			continue
		}
		kind, _, _ := pGetDriveTypeW.Call(uintptr(unsafe.Pointer(rp)))
		if kind != 2 && kind != 3 { // только диски и флешки: не дисководы и не сеть
			continue
		}
		d := spDisk{Root: r, real: r, Flash: kind == 2}
		var avail, total, free uint64
		if ok, _, _ := pGetDiskFreeSpaceExW.Call(uintptr(unsafe.Pointer(rp)), uintptr(unsafe.Pointer(&avail)), uintptr(unsafe.Pointer(&total)), uintptr(unsafe.Pointer(&free))); ok == 0 || total == 0 {
			continue
		}
		d.Total, d.Free = int64(total), int64(free)
		lab := make([]uint16, 261)
		pGetVolumeInformationW.Call(uintptr(unsafe.Pointer(rp)), uintptr(unsafe.Pointer(&lab[0])), uintptr(len(lab)), 0, 0, 0, 0, 0)
		d.Label = syscall.UTF16ToString(lab)
		if d.Label == "" {
			switch {
			case d.Flash:
				d.Label = "Флешка"
			case strings.EqualFold(r[:2], os.Getenv("SystemDrive")):
				d.Label = "Система"
			default:
				d.Label = "Диск"
			}
		}
		out = append(out, d)
	}
	return out
}

func spaceEnv() spEnv {
	low := strings.ToLower
	e := spEnv{win: low(os.Getenv("SystemRoot")), data: low(os.Getenv("ProgramData")), home: os.Getenv("USERPROFILE"), known: map[string]string{}}
	for _, v := range []string{"ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"} {
		if p := os.Getenv(v); p != "" {
			e.prog = append(e.prog, low(p))
		}
	}
	for _, f := range userFolders() {
		if f.Path != "" {
			e.known[low(filepath.Clean(f.Path))] = f.Name
		}
	}
	for _, p := range installedDirs() {
		p = low(strings.TrimRight(p, `\`))
		if strings.Count(p, `\`) >= 1 && p != low(e.home) && e.known[p] == "" && !spGameDirs[filepath.Base(p)] {
			e.inst = append(e.inst, p)
		}
	}
	return e
}

// recycleBin — есть ли Корзина у диска, сколько она вмещает и сколько в ней уже лежит.
func recycleBin(root string) binInfo {
	b := binInfo{ok: hasRecycleBin(root)}
	if !b.ok {
		return b
	}
	const key = `Software\Microsoft\Windows\CurrentVersion\Explorer\BitBucket`
	rp, _ := syscall.UTF16PtrFromString(volumeRoot(root))
	guid := make([]uint16, 64)
	if r, _, _ := pGetVolumeNameForMountW.Call(uintptr(unsafe.Pointer(rp)), uintptr(unsafe.Pointer(&guid[0])), uintptr(len(guid))); r != 0 {
		g := syscall.UTF16ToString(guid)
		if i, j := strings.Index(g, "{"), strings.Index(g, "}"); i > 0 && j > i {
			vol := key + `\Volume\` + g[i:j+1]
			if n, ok := regNum(syscall.HKEY_CURRENT_USER, vol, "NukeOnDelete"); ok && n == 1 {
				b.nuke = true
			}
			if n, ok := regNum(syscall.HKEY_CURRENT_USER, vol, "MaxCapacity"); ok {
				b.max = int64(n) << 20
			}
		}
	}
	if n, ok := regNum(syscall.HKEY_LOCAL_MACHINE, `Software\Microsoft\Windows\CurrentVersion\Policies\Explorer`, "NoRecycleFiles"); ok && n == 1 {
		b.nuke = true
	}
	if n, ok := regNum(syscall.HKEY_CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Policies\Explorer`, "NoRecycleFiles"); ok && n == 1 {
		b.nuke = true
	}
	var q struct { // SHQUERYRBINFO
		size  uint32
		_     uint32
		bytes int64
		items int64
	}
	q.size = uint32(unsafe.Sizeof(q))
	if r, _, _ := pSHQueryRecycleBinW.Call(uintptr(unsafe.Pointer(rp)), uintptr(unsafe.Pointer(&q))); r == 0 {
		b.used = q.bytes
	}
	return b
}
