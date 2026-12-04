// ФОТО-укладчик внутри комплекса «Чистка PiCi»: запускается на своём локальном адресе,
// а комплекс показывает его во вкладке.
package main

import (
	"crypto/rand"
	"embed"
	"encoding/hex"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"
)

//go:embed web
var webFS embed.FS

const appVersion = "0.4"

type App struct {
	dataDir  string
	ix       *Index
	jobs     Jobs
	token    string
	mu       sync.Mutex
	settings Settings

	dupes    *DupeResult
	marks    map[string]bool
	plan     *Plan
	lastPing atomic.Int64
	lastDone string
}

var (
	fotoOnce sync.Once
	fotoApp  *App
	fotoURL  string
	fotoErr  error
)

func fotoDataDir() string {
	d := defaultDataDir()
	if v := os.Getenv("FU_DATA"); v != "" {
		d = v
	}
	return d
}

// startFoto запускает ФОТО-укладчик один раз и возвращает адрес его страницы.
func startFoto() (string, error) {
	fotoOnce.Do(func() {
		dataDir := fotoDataDir()
		if err := os.MkdirAll(dataDir, 0o755); err != nil {
			fotoErr = err
			return
		}
		logDir = filepath.Join(dataDir, "журналы")
		ln, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			fotoErr = err
			return
		}
		tb := make([]byte, 16)
		rand.Read(tb)
		a := &App{dataDir: dataDir, token: hex.EncodeToString(tb), marks: map[string]bool{}}
		a.settings = loadSettings(dataDir)
		a.ix = newIndex(dataDir)
		a.lastPing.Store(time.Now().Unix())
		logLine("ЗАПУСК", "ФОТО-укладчик "+appVersion+" (в комплексе Чистка PiCi)")
		go (&http.Server{Handler: a.routes()}).Serve(ln)
		fotoApp = a
		fotoURL = fmt.Sprintf("http://%s/?embed=1#%s", ln.Addr().String(), a.token)
	})
	return fotoURL, fotoErr
}

// stopFoto: дождаться текущей операции и сохранить индекс.
func stopFoto() {
	a := fotoApp
	if a == nil {
		return
	}
	for a.jobs.Busy() {
		time.Sleep(time.Second)
	}
	a.ix.Save()
	logLine("ВЫХОД", "")
}

func fotoBusy() bool { return fotoApp != nil && fotoApp.jobs.Busy() }
