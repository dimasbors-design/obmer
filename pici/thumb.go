package main

import (
	"encoding/json"
	"errors"
	"image"
	"image/jpeg"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Миниатюры того, что программа сама не открывает: HEIC, RAW, TIFF, видео. Картинку даёт Windows, та же, что в Проводнике.
// Если у Windows нет нужного кодека (так бывает с HEIC), снимок рисует Просмотр фото.

const bigLong = 1600 // картинка вместо снимка, который браузер не показывает

var noThumb sync.Map // чего показать не удалось: до перезапуска не пробуем снова

func (a *App) otherThumb(rec *Rec, big bool) (string, bool) {
	tp, size := thumbFile(a.dataDir, rec), thumbLong
	if big {
		tp, size = strings.TrimSuffix(tp, ".jpg")+"-b.jpg", bigLong
	}
	ready := func() bool { _, err := os.Stat(tp); return err == nil }
	if ready() {
		return tp, true
	}
	if _, no := noThumb.Load(tp); no {
		return "", false
	}
	defer lockRec(tp)()
	if ready() {
		return tp, true
	}
	os.MkdirAll(filepath.Dir(tp), 0o755)
	thumbSem <- struct{}{}
	img, err := shellThumbSoon(rec.Path, size)
	<-thumbSem
	if err == nil {
		saveJPEG(tp, img)
	} else if rec.Kind == KindPhoto {
		viewerThumb(rec.Path, tp, size)
	}
	if !ready() {
		noThumb.Store(tp, true)
		return "", false
	}
	return tp, true
}

func saveJPEG(p string, img image.Image) {
	f, err := os.Create(p + ".tmp")
	if err != nil {
		return
	}
	err = jpeg.Encode(f, img, &jpeg.Options{Quality: 82})
	if f.Close(); err == nil {
		os.Rename(p+".tmp", p)
	}
}

// shellThumbSoon: на испорченном видео Windows может задуматься надолго, поэтому ждём не больше 20 секунд.
func shellThumbSoon(p string, size int) (image.Image, error) {
	type res struct {
		img image.Image
		err error
	}
	c := make(chan res, 1)
	go func() {
		img, err := shellThumb(p, size)
		c <- res{img, err}
	}()
	select {
	case r := <-c:
		return r.img, r.err
	case <-time.After(20 * time.Second):
		return nil, errors.New("Windows не ответила")
	}
}

// Просмотр фото запускается сразу на пачку снимков: пока он рисует одни, набираются следующие.
var viewerQueue struct {
	sync.Mutex
	jobs [][3]any
	wait []chan struct{}
	busy bool
}

func viewerThumb(src, dst string, size int) {
	done := make(chan struct{})
	q := &viewerQueue
	q.Lock()
	q.jobs, q.wait = append(q.jobs, [3]any{src, dst, size}), append(q.wait, done)
	if !q.busy {
		q.busy = true
		go func() {
			time.Sleep(100 * time.Millisecond) // браузер просит миниатюры почти разом
			for {
				q.Lock()
				jobs, wait := q.jobs, q.wait
				q.jobs, q.wait = nil, nil
				q.busy = len(jobs) > 0
				q.Unlock()
				if len(jobs) == 0 {
					return
				}
				viewerThumbs(jobs)
				for _, c := range wait {
					close(c)
				}
			}
		}()
	}
	q.Unlock()
	<-done
}

func viewerThumbs(jobs [][3]any) {
	cmd := knownViewer()
	if cmd == nil {
		return
	}
	f, err := os.CreateTemp("", "pici-*.json")
	if err != nil {
		return
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(jobs)
	if f.Close(); err == nil {
		waitViewer(cmd, 90*time.Second, "--thumbs", f.Name())
	}
}
