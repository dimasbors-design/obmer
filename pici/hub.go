// Чистка PiCi — комплекс программ для домашнего ПК в одном окне:
// Мастерская очистки, Оптимизатор, Мои файлы, ФОТО-укладчик (и место под новые).
package main

import (
	"crypto/rand"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

//go:embed hub
var hubFS embed.FS

const hubVersion = "1.20"
const hubPort = 47800

type Hub struct {
	dir      string // папка рядом с программой (там лежат Оптимизатор и Мастерская)
	dataDir  string
	token    string
	lastPing atomic.Int64
	files    *MyFiles
	netScan  *NetScan
	health   healthState
	sec      secState
	space    spaceState
	oldDrv   oldDrvState
	progs    progsState
	move     moveJob
	master   masterState

	optMu    sync.Mutex
	optFile  string
	optState string // off | starting | ready
	optURL   string
	optSince time.Time
	optPid   int
	optFails int
}

func hubDataDir() string { return dataRoot() }

func exeDir() string {
	if v := os.Getenv("PICI_DIR"); v != "" {
		return v
	}
	exe, err := os.Executable()
	if err != nil {
		return "."
	}
	return filepath.Dir(exe)
}

func main() {
	dataDir := hubDataDir()
	os.MkdirAll(dataDir, 0o755)
	background := slices.Contains(os.Args[1:], "--sync") || slices.Contains(os.Args[1:], "--files-sync")
	if !background && os.Getenv("PICI_DATA") == "" {
		checkPlace(lastPlaceFile(), herePlace())
	}
	migrateLegacy()
	cleanupOldData()
	for _, arg := range os.Args[1:] {
		switch arg {
		case "--restart-wait": // перезапуск после переноса данных: ждём, пока закроется прежняя копия
			time.Sleep(2500 * time.Millisecond)
		case "--sync": // сверка архивов ФОТО-укладчика по расписанию
			runScheduledSync(fotoDataDir())
			return
		case "--files-sync": // «Мои файлы»: один проход копирования по расписанию, когда окно закрыто
			if hubAlive(dataDir) {
				return
			}
			mf := loadMyFiles(dataDir)
			mf.pass()
			mf.packTick(true)
			mf.save()
			return
		}
	}

	// уже запущено — просто открываем окно
	if b, err := os.ReadFile(filepath.Join(dataDir, "token")); err == nil && hubAlive(dataDir) {
		openWindow(fmt.Sprintf("http://127.0.0.1:%d/#%s", hubPort, string(b)), dataDir)
		return
	}

	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", hubPort))
	if err != nil {
		ln, err = net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			messageBox("Не удалось запустить: " + err.Error())
			return
		}
	}
	tb := make([]byte, 16)
	rand.Read(tb)
	takeData(dataDir)
	if os.Getenv("PICI_DATA") == "" {
		checkPlace(lastPlaceFile(), herePlace()) // данные взяты — теперь помним новое место
	}
	h := &Hub{dir: exeDir(), dataDir: dataDir, token: hex.EncodeToString(tb), optState: "off"}
	os.WriteFile(filepath.Join(dataDir, "token"), []byte(h.token), 0o600)
	os.WriteFile(filepath.Join(dataDir, "port"), []byte(strconv.Itoa(ln.Addr().(*net.TCPAddr).Port)), 0o600)
	h.files = loadMyFiles(dataDir)
	h.netScan = loadNetScan(dataDir)
	writeLink()
	go h.files.loop()
	if exe, err := os.Executable(); err == nil {
		s := loadSettings(fotoDataDir())
		go refreshTasks(dataDir, exe, h.files.Bg, s.SyncDays, s.SyncAt)
	}

	go (&http.Server{Handler: h.routes()}).Serve(ln)
	url := fmt.Sprintf("http://%s/#%s", ln.Addr().String(), h.token)
	if os.Getenv("PICI_PRINT_URL") != "" {
		fmt.Println(url)
	}
	h.lastPing.Store(time.Now().Unix())
	win := openWindow(url, dataDir)
	mainWin = win
	if win != nil {
		go func() {
			win.Wait()
			h.watch(3*time.Second, 15)
		}()
	}
	h.watch(10*time.Second, 120)
}

// watch закрывает программу, когда окно молчит дольше limit секунд.
func (h *Hub) watch(step time.Duration, limit int64) {
	prev := time.Now().Unix()
	for {
		time.Sleep(step)
		now := time.Now().Unix()
		if h.idle(prev, now, int64(step.Seconds()), limit) && os.Getenv("PICI_NO_EXIT") == "" {
			h.exit()
		}
		prev = now
	}
}

// idle: пора ли закрываться. Если между проверками прошло намного больше шага, компьютер спал:
// окно тоже спало и не могло отозваться, поэтому отсчёт начинается заново. Пока идёт «Переезд», не закрываемся.
func (h *Hub) idle(prev, now, step, limit int64) bool {
	if now-prev > step+20 {
		h.lastPing.Store(now)
		return false
	}
	return now-h.lastPing.Load() > limit && !h.move.busy() && !h.secBusy() && !h.progsBusy()
}

func hubAlive(dataDir string) bool {
	p, err := os.ReadFile(filepath.Join(dataDir, "port"))
	if err != nil {
		return false
	}
	c, err := net.DialTimeout("tcp", "127.0.0.1:"+strings.TrimSpace(string(p)), 300*time.Millisecond)
	if err != nil {
		return false
	}
	c.Close()
	return true
}

func (h *Hub) exit() {
	h.files.stop()
	stopFoto()
	h.masterQuit()
	h.optMu.Lock()
	u := h.optURL
	h.optMu.Unlock()
	if u != "" {
		c := &http.Client{Timeout: 2 * time.Second}
		if r, err := c.Get(u + "act?id=quit"); err == nil {
			r.Body.Close()
		}
	}
	os.Remove(filepath.Join(h.dataDir, "token"))
	os.Remove(filepath.Join(h.dataDir, "port"))
	os.Exit(0)
}

// ---------- версии программ ----------

var reVer = regexp.MustCompile(`(?m)^\s*\$(?:VER|AppVersion)\s*=\s*'([^']+)'`)

func psVersion(path string) string {
	f, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer f.Close()
	b := make([]byte, 8192)
	n, _ := io.ReadFull(f, b)
	if m := reVer.FindSubmatch(b[:n]); m != nil {
		return string(m[1])
	}
	return ""
}

func (h *Hub) optPath() string    { return filepath.Join(h.dir, "Оптимизатор", "PCOpt.ps1") }
func (h *Hub) masterPath() string { return filepath.Join(h.dir, "Мастерская очистки", "MasterOchistki.ps1") }

// ---------- HTTP ----------

func hubJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(v)
}

func hubErr(w http.ResponseWriter, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(400)
	json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

func (h *Hub) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		if p == "/" {
			p = "/index.html"
		}
		b, err := hubFS.ReadFile("hub" + p)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		switch filepath.Ext(p) {
		case ".html":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
		case ".js":
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		case ".css":
			w.Header().Set("Content-Type", "text/css; charset=utf-8")
		case ".png":
			w.Header().Set("Content-Type", "image/png")
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Write(b)
	})
	api := func(path string, fn func(w http.ResponseWriter, r *http.Request)) {
		mux.HandleFunc(path, func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("X-Token") != h.token {
				http.Error(w, "нет доступа", 403)
				return
			}
			fn(w, r)
		})
	}
	api("/api/ping", func(w http.ResponseWriter, r *http.Request) { h.lastPing.Store(time.Now().Unix()); hubJSON(w, "ok") })
	api("/api/lang", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Lang string }
		json.NewDecoder(r.Body).Decode(&q)
		if q.Lang == "uk" || q.Lang == "ru" {
			os.WriteFile(filepath.Join(h.dataDir, "lang.txt"), []byte(q.Lang), 0o644)
		}
		hubJSON(w, "ok")
	})
	api("/api/theme", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Theme, Bg string }
		json.NewDecoder(r.Body).Decode(&q)
		switch q.Theme {
		case "orange", "blue", "green", "purple":
			os.WriteFile(filepath.Join(h.dataDir, "theme.txt"), []byte(q.Theme), 0o644)
		}
		switch q.Bg {
		case "dark", "light", "sepia", "navy":
			os.WriteFile(filepath.Join(h.dataDir, "bg.txt"), []byte(q.Bg), 0o644)
		}
		writeLink()
		hubJSON(w, "ok")
	})
	api("/api/info", func(w http.ResponseWriter, r *http.Request) {
		lang, _ := os.ReadFile(filepath.Join(h.dataDir, "lang.txt"))
		theme, _ := os.ReadFile(filepath.Join(h.dataDir, "theme.txt"))
		bg, _ := os.ReadFile(filepath.Join(h.dataDir, "bg.txt"))
		hubJSON(w, map[string]any{
			"theme":  strings.TrimSpace(string(theme)),
			"bg":     strings.TrimSpace(string(bg)),
			"lang":   strings.TrimSpace(string(lang)),
			"hub":    hubVersion,
			"foto":   appVersion,
			"files":  myFilesVersion,
			"opt":    psVersion(h.optPath()),
			"master": psVersion(h.masterPath()),
			"net":    netVersion,
			"health": healthVersion,
			"move":   moveVersion,
			"sec":    secVersion,
			"space":  spaceVersion,
			"progs":  progsVersion,
			"take":   pendingTake(h.dataDir),
			"taken":  takeResult,
		})
	})
	api("/api/foto/start", func(w http.ResponseWriter, r *http.Request) {
		u, err := startFoto()
		if err != nil {
			hubErr(w, "ФОТО-укладчик не запустился: "+err.Error())
			return
		}
		hubJSON(w, map[string]string{"url": u})
	})
	api("/api/quit", func(w http.ResponseWriter, r *http.Request) {
		if h.move.busy() {
			hubErr(w, "Идёт «Переезд»: если закрыть программу сейчас, часть файлов не скопируется. Дождитесь конца или нажмите «Остановить» во вкладке 7.")
			return
		}
		if h.secBusy() || h.progsBusy() {
			hubErr(w, "Идёт удаление программ или старых драйверов. Дождитесь конца, потом закройте программу.")
			return
		}
		hubJSON(w, "ok")
		go func() { time.Sleep(400 * time.Millisecond); h.exit() }()
	})
	// Оптимизатор показывается через комплекс (тот же адрес), чтобы работали язык и цветовая тема
	mux.HandleFunc("/optp/", func(w http.ResponseWriter, r *http.Request) {
		h.optMu.Lock()
		base := h.optURL
		h.optMu.Unlock()
		u, err := url.Parse(base)
		if base == "" || err != nil {
			http.NotFound(w, r)
			return
		}
		target := &url.URL{Scheme: u.Scheme, Host: u.Host}
		p := httputil.NewSingleHostReverseProxy(target)
		d := p.Director
		p.Director = func(q *http.Request) {
			d(q)
			q.URL.Path = strings.TrimPrefix(q.URL.Path, "/optp")
			q.URL.RawPath = ""
			q.Host = u.Host
		}
		p.ErrorHandler = func(w http.ResponseWriter, r *http.Request, e error) { http.Error(w, "Оптимизатор не отвечает", 502) }
		p.ServeHTTP(w, r)
	})
	api("/api/opt/start", h.hOptStart)
	api("/api/opt/status", h.hOptStatus)
	h.masterRoutes(api)
	h.filesRoutes(api)
	dataRoutes(api, h.exit)
	placeRoutes(api)
	h.netRoutes(api)
	h.healthRoutes(api)
	h.moveRoutes(api)
	h.secRoutes(api)
	h.spaceRoutes(api)
	h.oldDrvRoutes(api)
	h.progsRoutes(api)
	return mux
}

// ---------- Оптимизатор (PowerShell, нужны права администратора) ----------

func (h *Hub) hOptStart(w http.ResponseWriter, r *http.Request) {
	h.optMu.Lock()
	defer h.optMu.Unlock()
	if h.optState == "ready" || (h.optState == "starting" && time.Since(h.optSince) < 90*time.Second) {
		hubJSON(w, map[string]string{"state": h.optState})
		return
	}
	ps1 := h.optPath()
	if err := checkScript(ps1); err != nil {
		hubErr(w, err.Error())
		return
	}
	h.optFile = filepath.Join(h.dataDir, "opt-url.txt")
	os.Remove(h.optFile)
	args := fmt.Sprintf(`-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%s" -Embed "%s" -HubPid %d`, ps1, h.optFile, os.Getpid())
	if err := shellRun("runas", "powershell.exe", args, filepath.Dir(ps1), false); err != nil {
		hubErr(w, err.Error())
		return
	}
	h.optState = "starting"
	h.optSince = time.Now()
	hubJSON(w, map[string]string{"state": h.optState})
}

func (h *Hub) hOptStatus(w http.ResponseWriter, r *http.Request) {
	h.optMu.Lock()
	defer h.optMu.Unlock()
	switch h.optState {
	case "starting":
		if b, err := os.ReadFile(h.optFile); err == nil {
			lines := strings.Fields(strings.TrimPrefix(string(b), "\ufeff"))
			if len(lines) > 0 && strings.HasPrefix(lines[0], "http://127.0.0.1:") {
				h.optURL = lines[0]
				h.optState = "ready"
				h.optPid, h.optFails = 0, 0
				if len(lines) > 1 {
					h.optPid, _ = strconv.Atoi(lines[1])
				}
			}
		} else if time.Since(h.optSince) > 90*time.Second {
			h.optState = "off"
		}
	case "ready":
		// Оптимизатор закрылся или упал. Во время проверки дисков он может долго не отвечать,
		// поэтому смотрим, жив ли сам процесс, а не ответ на запрос.
		dead := false
		if h.optPid > 0 {
			dead = !processAlive(h.optPid)
		} else {
			c := &http.Client{Timeout: 4 * time.Second}
			if resp, err := c.Get(h.optURL + "status"); err == nil {
				resp.Body.Close()
				h.optFails = 0
			} else {
				h.optFails++
				dead = h.optFails >= 5
			}
		}
		if dead {
			h.optState = "off"
			h.optURL = ""
		}
	}
	pu := ""
	if u, err := url.Parse(h.optURL); err == nil && h.optURL != "" {
		pu = "/optp" + u.Path
	}
	hubJSON(w, map[string]string{"state": h.optState, "url": pu})
}
