//go:build !windows

package main

import (
	"errors"
	"image"
)

func shellThumb(p string, size int) (image.Image, error) {
	return nil, errors.New("только в Windows")
}
