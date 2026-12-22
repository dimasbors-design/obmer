//go:build windows

package main

import (
	"encoding/binary"
	"fmt"
	"net"
	"syscall"
	"unsafe"
)

var pSendARP = syscall.NewLazyDLL("iphlpapi.dll").NewProc("SendARP")

// sendARP спрашивает устройство напрямую «какой у тебя MAC?» (ARP-запрос).
// Отвечает любое включённое устройство в сети, даже если все его порты закрыты.
func sendARP(ip string) string {
	v4 := net.ParseIP(ip).To4()
	if v4 == nil {
		return ""
	}
	var mac [8]byte
	n := uint32(len(mac))
	r, _, _ := pSendARP.Call(uintptr(binary.LittleEndian.Uint32(v4)), 0, uintptr(unsafe.Pointer(&mac[0])), uintptr(unsafe.Pointer(&n)))
	if r != 0 || n < 6 {
		return ""
	}
	return fmt.Sprintf("%02x-%02x-%02x-%02x-%02x-%02x", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5])
}
