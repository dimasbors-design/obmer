//go:build !windows

package main

import (
	"context"
	"errors"
	"os/exec"
	"time"
)

func runPS(script string, timeout time.Duration) ([]byte, error) {
	return nil, errors.New("работает только в Windows")
}

func runHidden(timeout time.Duration, name string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	out, err := exec.CommandContext(ctx, name, args...).Output()
	return string(out), err
}

func openConsole(cmdline string, admin bool) error { return errors.New("работает только в Windows") }
func isWindows() bool                               { return false }

func runHiddenCtx(ctx context.Context, name string, args ...string) (string, error) {
	out, err := exec.CommandContext(ctx, name, args...).Output()
	return string(out), err
}
