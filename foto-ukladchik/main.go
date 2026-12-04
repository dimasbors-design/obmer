// ФОТО-укладчик — простая программа для наведения порядка в домашнем фотоархиве.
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
const port = 47815

type App struct {
	dataDir  string
	ix       *Index
	jobs     Jobs
	token    string
	mu       sync.Mutex
	settings Settings

	dupes  *DupeResult
	marks  map[string]bool
	plan   *Plan
	lastPing atomic.Int64
	lastDone string
}

func main() {
	dataDir := defaultDataDir()
	if v := os.Getenv("FU_DATA"); v != "" {
		dataDir = v
	}
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		messageBox("Не удалось создать папку данных: " + err.Error())
		return
	}
	logDir = filepath.Join(dataDir, "журналы")
	for _, arg := range os.Args[1:] {
		if arg == "--sync" {
			runScheduledSync(dataDir)
			return
		}
	}

	// уже запущен? — просто открываем окно
	tokFile := filepath.Join(dataDir, "token")
	if b, err := os.ReadFile(tokFile); err == nil {
		if c, err := net.DialTimeout("tcp", fmt.Sprintf("127.0.0.1:%d", port), 300*time.Millisecond); err == nil {
			c.Close()
			openWindow(fmt.Sprintf("http://127.0.0.1:%d/#%s", port, string(b)), dataDir)
			return
		}
	}

	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		ln, err = net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			messageBox("Не удалось запустить: " + err.Error())
			return
		}
	}
	tb := make([]byte, 16)
	rand.Read(tb)
	a := &App{dataDir: dataDir, token: hex.EncodeToString(tb), marks: map[string]bool{}}
	os.WriteFile(tokFile, []byte(a.token), 0o600)
	a.settings = loadSettings(dataDir)
	a.ix = newIndex(dataDir)
	logLine("ЗАПУСК", "ФОТО-укладчик "+appVersion)

	srv := &http.Server{Handler: a.routes()}
	go srv.Serve(ln)

	url := fmt.Sprintf("http://%s/#%s", ln.Addr().String(), a.token)
	if os.Getenv("FU_PRINT_URL") != "" {
		fmt.Println(url)
	}
	win := openWindow(url, dataDir)
	a.lastPing.Store(time.Now().Unix())
	if win != nil {
		// окно закрыто — дожидаемся окончания текущей операции и выходим
		go func() {
			win.Wait()
			// окно могло передать работу уже открытому процессу — ориентируемся на пинги страницы
			for {
				time.Sleep(3 * time.Second)
				if time.Now().Unix()-a.lastPing.Load() > 15 {
					a.waitAndExit()
				}
			}
		}()
	}
	// страховка: если окно браузера закрыли и пинги прекратились
	for {
		time.Sleep(10 * time.Second)
		if time.Now().Unix()-a.lastPing.Load() > 120 && os.Getenv("FU_NO_EXIT") == "" {
			a.waitAndExit()
		}
	}
}

func (a *App) waitAndExit() {
	for a.jobs.Busy() {
		time.Sleep(time.Second)
	}
	a.ix.Save()
	logLine("ВЫХОД", "")
	os.Remove(filepath.Join(a.dataDir, "token"))
	os.Exit(0)
}
