// Вкладка 2 «Мастерская очистки»: программа на WinForms запускается с правами администратора
// и встраивается в окно комплекса — без рамки, точно на месте вкладки, двигается вместе с окном.
// Положение передаётся через файл: Мастерская (она «выше» по правам) сама ставит своё окно.
package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

type masterState struct {
	mu    sync.Mutex
	state string // off | starting | ready
	since time.Time
	pid   int
	last  string
}

func (h *Hub) masterDockFile() string { return filepath.Join(h.dataDir, "мастерская-место.txt") }
func (h *Hub) masterOkFile() string   { return filepath.Join(h.dataDir, "мастерская-готова.txt") }

func (h *Hub) masterWrite(line string) {
	m := &h.master
	if line == m.last {
		return
	}
	m.last = line
	os.WriteFile(h.masterDockFile(), []byte(line), 0o644)
}

func (h *Hub) masterCheck() {
	m := &h.master
	switch m.state {
	case "starting":
		if b, err := os.ReadFile(h.masterOkFile()); err == nil {
			if pid, err := strconv.Atoi(strings.TrimSpace(strings.TrimPrefix(string(b), "\ufeff"))); err == nil {
				m.pid, m.state = pid, "ready"
			}
		} else if time.Since(m.since) > 90*time.Second {
			m.state = "off"
		}
	case "ready":
		if !processAlive(m.pid) {
			m.state, m.pid = "off", 0
		}
	}
}

// masterErr — что Мастерская записала о сбоях за последний запуск (последние строки).
func (h *Hub) masterErr() string {
	f := filepath.Join(h.dataDir, "мастерская-ошибки.txt")
	st, err := os.Stat(f)
	if err != nil || h.master.since.IsZero() || st.ModTime().Before(h.master.since) {
		return ""
	}
	b, _ := os.ReadFile(f)
	s := strings.TrimSpace(strings.TrimPrefix(string(b), "\ufeff"))
	if len(s) > 1500 {
		s = s[len(s)-1500:]
	}
	return strings.ToValidUTF8(s, "")
}

func (h *Hub) masterQuit() {
	m := &h.master
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.state != "off" {
		h.masterWrite("quit")
	}
}

func (h *Hub) masterRoutes(api func(string, func(http.ResponseWriter, *http.Request))) {
	m := &h.master
	api("/api/master/status", func(w http.ResponseWriter, r *http.Request) {
		m.mu.Lock()
		defer m.mu.Unlock()
		if m.state == "" {
			m.state = "off"
		}
		h.masterCheck()
		res := map[string]string{"state": m.state}
		if m.state == "off" {
			res["err"] = h.masterErr()
		}
		hubJSON(w, res)
	})
	api("/api/master/start", func(w http.ResponseWriter, r *http.Request) {
		m.mu.Lock()
		defer m.mu.Unlock()
		h.masterCheck()
		if m.state == "ready" || (m.state == "starting" && time.Since(m.since) < 90*time.Second) {
			hubJSON(w, map[string]string{"state": m.state})
			return
		}
		ps1 := h.masterPath()
		if _, err := os.Stat(ps1); err != nil {
			hubErr(w, "Не найдена папка «Мастерская очистки» рядом с программой.")
			return
		}
		os.Remove(h.masterOkFile())
		m.last = ""
		h.masterWrite(fmt.Sprintf("%d 0 0 0 0 0", hubWindow()))
		args := fmt.Sprintf(`-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%s" -Dock "%s" -Ready "%s" -HubPid %d`, ps1, h.masterDockFile(), h.masterOkFile(), os.Getpid())
		if err := shellRun("runas", "powershell.exe", args, filepath.Dir(ps1), false); err != nil {
			hubErr(w, err.Error())
			return
		}
		m.state, m.since = "starting", time.Now()
		hubJSON(w, map[string]string{"state": m.state})
	})
	// место под Мастерскую на странице (в точках CSS, от левого верхнего угла окна)
	api("/api/master/dock", func(w http.ResponseWriter, r *http.Request) {
		var q struct {
			Show       bool
			X, Y, W, H, VW, VH float64
		}
		json.NewDecoder(r.Body).Decode(&q)
		m.mu.Lock()
		defer m.mu.Unlock()
		if m.state == "off" || m.state == "" {
			hubJSON(w, "ok")
			return
		}
		show := 0
		if q.Show {
			show = 1
		}
		h.masterWrite(fmt.Sprintf("%d %d %d %d %d %d %d %d", hubWindow(), show, int(q.X+.5), int(q.Y+.5), int(q.W+.5), int(q.H+.5), int(q.VW+.5), int(q.VH+.5)))
		hubJSON(w, "ok")
	})
	api("/api/master/close", func(w http.ResponseWriter, r *http.Request) {
		m.mu.Lock()
		defer m.mu.Unlock()
		m.last = ""
		h.masterWrite(fmt.Sprintf("close %d", time.Now().UnixNano()))
		hubJSON(w, "ok")
	})
}
