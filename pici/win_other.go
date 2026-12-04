//go:build !windows

package main

import "syscall"

func processAlive(pid int) bool { return pid > 0 && syscall.Kill(pid, 0) == nil }
func hubWindow() uintptr          { return 0 }
func isWindow(h uintptr) bool     { return false }
