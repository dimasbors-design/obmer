//go:build windows

package main

import (
	"fmt"
	"syscall"
	"unsafe"
)

var (
	pGetVolumeInformationW = kernel32.NewProc("GetVolumeInformationW")
	pGetDiskFreeSpaceExW   = kernel32.NewProc("GetDiskFreeSpaceExW")
)

// volumeInfo — номер тома (у каждой флешки и диска свой) и файловая система. root — корень диска: «E:\».
func volumeInfo(root string) (serial, fsName string) {
	r, err := syscall.UTF16PtrFromString(root)
	if err != nil {
		return "", ""
	}
	var sn uint32
	fsn := make([]uint16, 64)
	ok, _, _ := pGetVolumeInformationW.Call(uintptr(unsafe.Pointer(r)), 0, 0, uintptr(unsafe.Pointer(&sn)), 0, 0,
		uintptr(unsafe.Pointer(&fsn[0])), uintptr(len(fsn)))
	if ok == 0 {
		return "", ""
	}
	if sn != 0 {
		serial = fmt.Sprintf("%08X", sn)
	}
	return serial, syscall.UTF16ToString(fsn)
}

// diskFree — сколько байт свободно на диске с папкой dir (-1 — узнать не удалось).
func diskFree(dir string) int64 {
	d, err := syscall.UTF16PtrFromString(dir)
	if err != nil {
		return -1
	}
	var free uint64
	ok, _, _ := pGetDiskFreeSpaceExW.Call(uintptr(unsafe.Pointer(d)), uintptr(unsafe.Pointer(&free)), 0, 0)
	if ok == 0 {
		return -1
	}
	return int64(free)
}
