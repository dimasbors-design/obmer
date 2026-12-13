//go:build windows

package main

import (
	"context"
	"os/exec"
	"syscall"
	"time"
)

// runPS выполняет команду PowerShell без окна и возвращает вывод (UTF-8).
func runPS(script string, timeout time.Duration) ([]byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	c := exec.CommandContext(ctx, "powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command",
		"[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'; "+script)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
	return c.Output()
}

// runHidden — консольная программа без окна; вывод в кодировке OEM переводится в UTF-8.
func runHidden(timeout time.Duration, name string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	c := exec.CommandContext(ctx, name, args...)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
	out, err := c.Output()
	return oemText(out), err
}

// openConsole открывает видимое окно консоли с командой (admin — с правами администратора).
func openConsole(cmdline string, admin bool) error {
	verb := "open"
	if admin {
		verb = "runas"
	}
	return shellRun(verb, "cmd.exe", "/c chcp 65001 >nul & "+cmdline+" & echo. & pause", "", true)
}

func isWindows() bool { return true }

// runHiddenCtx — как runHidden, но останавливается по отмене контекста (долгие проверки Защитника).
func runHiddenCtx(ctx context.Context, name string, args ...string) (string, error) {
	c := exec.CommandContext(ctx, name, args...)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
	out, err := c.Output()
	return oemText(out), err
}
