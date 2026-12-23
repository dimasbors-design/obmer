//go:build windows

package main

import (
	"fmt"
	"image"
	"path/filepath"
	"runtime"
	"syscall"
	"unsafe"
)

var (
	gdi32                        = syscall.NewLazyDLL("gdi32.dll")
	pSHCreateItemFromParsingName = shell32.NewProc("SHCreateItemFromParsingName")
	pCoUninitialize              = ole32.NewProc("CoUninitialize")
	pGetDC                       = user32.NewProc("GetDC")
	pReleaseDC                   = user32.NewProc("ReleaseDC")
	pGetObjectW                  = gdi32.NewProc("GetObjectW")
	pGetDIBits                   = gdi32.NewProc("GetDIBits")
	pDeleteObject                = gdi32.NewProc("DeleteObject")
)

// IShellItemImageFactory {BCC18B79-BA16-442F-80C4-8A59C30C463B}
var iidImageFactory = syscall.GUID{Data1: 0xBCC18B79, Data2: 0xBA16, Data3: 0x442F, Data4: [8]byte{0x80, 0xC4, 0x8A, 0x59, 0xC3, 0x0C, 0x46, 0x3B}}

type imageFactory struct {
	vtbl *struct{ QueryInterface, AddRef, Release, GetImage uintptr }
}

// shellThumb берёт у Windows миниатюру файла, ту же, что в Проводнике. Значок программы вместо картинки не годится.
func shellThumb(p string, size int) (image.Image, error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if hr, _, _ := pCoInitializeEx.Call(0, 2|4); int32(hr) >= 0 { // COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE
		defer pCoUninitialize.Call()
	}
	name, err := syscall.UTF16PtrFromString(filepath.FromSlash(p))
	if err != nil {
		return nil, err
	}
	var f *imageFactory
	hr, _, _ := pSHCreateItemFromParsingName.Call(uintptr(unsafe.Pointer(name)), 0, uintptr(unsafe.Pointer(&iidImageFactory)), uintptr(unsafe.Pointer(&f)))
	if int32(hr) < 0 || f == nil {
		return nil, fmt.Errorf("SHCreateItemFromParsingName: %#x", uint32(hr))
	}
	defer syscall.SyscallN(f.vtbl.Release, uintptr(unsafe.Pointer(f)))
	var bmp uintptr
	const thumbnailOnly = 8
	hr, _, _ = syscall.SyscallN(f.vtbl.GetImage, uintptr(unsafe.Pointer(f)), uintptr(size)|uintptr(size)<<32, thumbnailOnly, uintptr(unsafe.Pointer(&bmp)))
	if int32(hr) < 0 || bmp == 0 {
		return nil, fmt.Errorf("GetImage: %#x", uint32(hr))
	}
	defer pDeleteObject.Call(bmp)
	return bitmapImage(bmp)
}

func bitmapImage(bmp uintptr) (image.Image, error) {
	var b struct {
		Type, Width, Height, WidthBytes int32
		Planes, BitsPixel               uint16
		Bits                            uintptr
	}
	if n, _, _ := pGetObjectW.Call(bmp, unsafe.Sizeof(b), uintptr(unsafe.Pointer(&b))); n == 0 || b.Width <= 0 || b.Height == 0 {
		return nil, fmt.Errorf("GetObject не ответил")
	}
	w, h := int(b.Width), int(max(b.Height, -b.Height))
	head := struct {
		Size                         uint32
		Width, Height                int32
		Planes, BitCount             uint16
		Compression, SizeImage       uint32
		XPels, YPels                 int32
		ClrUsed, ClrImportant, _pad1 uint32
	}{Size: 40, Width: int32(w), Height: int32(-h), Planes: 1, BitCount: 32}
	out := image.NewRGBA(image.Rect(0, 0, w, h))
	dc, _, _ := pGetDC.Call(0)
	defer pReleaseDC.Call(0, dc)
	n, _, _ := pGetDIBits.Call(dc, bmp, 0, uintptr(h), uintptr(unsafe.Pointer(&out.Pix[0])), uintptr(unsafe.Pointer(&head)), 0)
	if int(n) != h {
		return nil, fmt.Errorf("GetDIBits: %d строк из %d", n, h)
	}
	for i := 0; i < len(out.Pix); i += 4 { // BGRA → RGBA, прозрачность не нужна
		out.Pix[i], out.Pix[i+2], out.Pix[i+3] = out.Pix[i+2], out.Pix[i], 255
	}
	return out, nil
}
