// Вкладка 8 «Безопасность». Это не антивирус, а инспектор: осматривает компьютер, показывает
// подозрительное, объясняет простыми словами и даёт выбор — исправить, оставить или «это моё».
// Всё работает на этом компьютере: программа ничего никуда не отправляет.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

const secVersion = "0.1"

type secJournal struct {
	ID    string   `json:"id"`
	Time  string   `json:"time"`
	Key   string   `json:"key"`
	Title string   `json:"title"`
	What  string   `json:"what"`
	State string   `json:"state"` // run | done | part | fail | undoing | undone | undofail
	Msg   string   `json:"msg"`
	Undo  []secAct `json:"undo,omitempty"`
	Src   string   `json:"src,omitempty"` // пусто — «Безопасность», drv — старые драйверы, prog — «Программы»
	acts  []secAct
}

type secScanState struct {
	Running bool   `json:"running"`
	Kind    string `json:"kind"`
	Path    string `json:"path,omitempty"`
	Started string `json:"started,omitempty"`
	Mins    int    `json:"mins"`
	Last    string `json:"last,omitempty"`
	LastBad bool   `json:"lastBad,omitempty"`
	since   time.Time
	cancel  context.CancelFunc
	stopped bool
}

type secFolderState struct {
	Running bool      `json:"running"`
	Dir     string    `json:"dir,omitempty"`
	Step    string    `json:"step,omitempty"`
	Total   int       `json:"total"`
	Progs   int       `json:"progs"`
	At      string    `json:"at,omitempty"`
	Err     string    `json:"err,omitempty"`
	finds   []secFind // эвристики; находки Защитника добавляются из его журнала
	stop    bool
}

type secState struct {
	mu      sync.Mutex
	loaded  bool
	running bool
	elevOut string
	elevAt  time.Time
	raw     *secRaw
	at      time.Time
	err     string
	defBusy bool

	scan   secScanState
	folder secFolderState

	fixOut  string
	fixAt   time.Time
	fixIDs  []string
	fixUndo bool
	fixMsg  string
	fixSrc  string // чьё это задание: как Src в журнале
	fixProg string // сюда сценарий пишет, какое действие выполняет
	fixKeep string // сообщение, которое остаётся, если новая часть дела ничего не скажет
	fixDone func() // что сделать, когда сценарий закончил
	eicar   string

	journal []secJournal
	mine    map[string]string // ключ находки → её название: «это моё, больше не показывать»
}

type secStore struct {
	Journal []secJournal      `json:"journal"`
	Mine    map[string]string `json:"mine"`
}

func (h *Hub) secFile() string { return filepath.Join(h.dataDir, "безопасность.json") }
func (h *Hub) secRawFile() string {
	return filepath.Join(h.dataDir, "безопасность-осмотр.json")
}
func (h *Hub) secQDir() string { return filepath.Join(h.dataDir, "Карантин") }
func secDemo() bool            { return os.Getenv("PICI_DEMO") != "" }

// secLoad читает журнал, список «моё» и последний осмотр. Вызывать под замком.
func (h *Hub) secLoad() {
	s := &h.sec
	if s.loaded {
		return
	}
	s.loaded = true
	secSelfDir = h.dir
	s.mine = map[string]string{}
	var st secStore
	if b, err := os.ReadFile(h.secFile()); err == nil && json.Unmarshal(b, &st) == nil {
		s.journal = st.Journal
		if st.Mine != nil {
			s.mine = st.Mine
		}
	}
	for i := range s.journal { // программа закрылась посреди исправления
		switch s.journal[i].State {
		case "run":
			s.journal[i].State, s.journal[i].Msg = "fail", "Программа закрылась раньше, чем пришёл ответ. Проверьте заново."
		case "undoing":
			s.journal[i].State = "done"
		}
	}
	if b, err := os.ReadFile(h.secRawFile()); err == nil {
		var r secRaw
		if json.Unmarshal(b, &r) == nil && r.Time != "" {
			s.raw = &r
			s.at = secDate(r.Time)
		}
	}
}

func (h *Hub) secSave() {
	s := &h.sec
	if len(s.journal) > 300 {
		s.journal = s.journal[len(s.journal)-300:]
	}
	b, _ := json.MarshalIndent(secStore{Journal: s.journal, Mine: s.mine}, "", " ")
	os.WriteFile(h.secFile(), b, 0o644)
}

func (h *Hub) secScript() string {
	return h.psFile("безопасность-осмотр.ps1", secAuditPS)
}

// secSetRaw принимает ответ скрипта осмотра. Вызывать под замком.
func (h *Hub) secSetRaw(b []byte) bool {
	s := &h.sec
	b = []byte(strings.TrimPrefix(strings.TrimSpace(string(b)), "\xef\xbb\xbf"))
	var r secRaw
	if len(b) == 0 || b[0] != '{' || json.Unmarshal(b, &r) != nil {
		return false
	}
	if r.Part == "def" {
		if s.raw != nil && s.raw.Part != "def" { // обновляем только сведения о Защитнике
			s.raw.Def, s.raw.OtherAV, s.raw.Threats = r.Def, r.OtherAV, r.Threats
			if r.Admin {
				s.raw.Admin = true
			}
		} else {
			s.raw = &r
		}
		return true
	}
	s.raw, s.at, s.err = &r, time.Now(), ""
	os.WriteFile(h.secRawFile(), b, 0o644)
	return true
}

// secAudit — полный осмотр. admin — с правами администратора (окно UAC): тогда видны исключения
// Защитника и пути всех процессов.
func (h *Hub) secAudit(admin bool) error {
	s := &h.sec
	s.mu.Lock()
	if s.running {
		s.mu.Unlock()
		return nil
	}
	s.running, s.err = true, ""
	s.mu.Unlock()
	if admin && !secDemo() {
		out := filepath.Join(h.dataDir, "безопасность-ответ.json")
		os.Remove(out)
		args := `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "` + h.secScript() + `" -Out "` + out + `"`
		if err := shellRun("runas", "powershell.exe", args, h.dataDir, false); err != nil {
			s.mu.Lock()
			s.running = false
			s.mu.Unlock()
			return err
		}
		s.mu.Lock()
		s.elevOut, s.elevAt = out, time.Now()
		s.mu.Unlock()
		return nil
	}
	go func() {
		var out []byte
		var err error
		if secDemo() {
			time.Sleep(1500 * time.Millisecond)
			out = []byte(secDemoRaw(admin))
		} else {
			out, err = runPS("& '"+h.secScript()+"'", 5*time.Minute)
		}
		s.mu.Lock()
		s.running = false
		if err != nil || !h.secSetRaw(out) {
			s.err = "Не удалось осмотреть компьютер. Попробуйте ещё раз или запустите проверку с правами администратора."
		}
		s.mu.Unlock()
	}()
	return nil
}

// secDefRefresh быстро перечитывает состояние Защитника и его находки (после проверки или исправления).
func (h *Hub) secDefRefresh() { go h.secDefRefreshNow() }

func (h *Hub) secDefRefreshNow() {
	s := &h.sec
	s.mu.Lock()
	if s.defBusy {
		s.mu.Unlock()
		return
	}
	s.defBusy = true
	s.mu.Unlock()
	if secDemo() {
		time.Sleep(400 * time.Millisecond)
		s.mu.Lock()
		if s.raw == nil {
			var r secRaw
			json.Unmarshal([]byte(secDemoRaw(false)), &r)
			r.Part = "def"
			s.raw = &r
		}
		s.defBusy = false
		s.mu.Unlock()
		return
	}
	out, _ := runPS("& '"+h.secScript()+"' -Part def", 90*time.Second)
	s.mu.Lock()
	h.secSetRaw(out)
	s.defBusy = false
	s.mu.Unlock()
}

// secFinds — текущий список находок: осмотр + проверка папки. Вызывать под замком.
func (h *Hub) secFinds() []secFind {
	s := &h.sec
	var fs []secFind
	if s.raw != nil {
		fs = secAnalyze(s.raw)
	}
	fs = append(fs, s.folder.finds...)
	return secClean(fs)
}

type secFindOut struct {
	secFind
	State  string `json:"state,omitempty"` // состояние последнего исправления из журнала
	Mine   bool   `json:"mine,omitempty"`
	CanFix bool   `json:"canFix,omitempty"`
}

func (h *Hub) secView() map[string]any {
	s := &h.sec
	s.mu.Lock()
	defer s.mu.Unlock()
	h.secLoad()
	h.secPoll()
	last := map[string]string{}
	for _, j := range s.journal {
		if j.Key != "" {
			last[j.Key] = j.State
		}
	}
	counts := map[string]int{}
	hidden := 0
	out := []secFindOut{}
	for _, f := range h.secFinds() {
		o := secFindOut{secFind: f, CanFix: len(f.acts) > 0}
		if st := last[f.Key]; st == "done" || st == "part" || st == "run" || st == "undoing" {
			o.State = st
		}
		if _, ok := s.mine[f.Key]; ok && !f.NoHide && f.Lvl != "green" {
			o.Mine = true
			hidden++
		} else if o.State != "done" {
			counts[f.Lvl]++
		}
		out = append(out, o)
	}
	if s.scan.Running {
		s.scan.Mins = int(time.Since(s.scan.since).Minutes())
	}
	v := map[string]any{"ver": secVersion, "running": s.running || s.elevOut != "", "err": s.err, "finds": out, "counts": counts, "hidden": hidden,
		"checks": secChecks, "scan": s.scan, "folder": s.folder, "fixBusy": s.fixOut != "", "fixMsg": s.fixMsg, "eicar": s.eicar,
		"journal": s.journal, "qdir": h.secQDir(), "full": s.raw != nil && s.raw.Part != "def", "defBusy": s.defBusy}
	if s.raw != nil {
		v["admin"] = s.raw.Admin
		v["def"] = s.raw.Def
		v["otherAV"] = s.raw.OtherAV
		v["os"] = s.raw.OS
		if s.raw.Part != "def" {
			v["sys"] = map[string]any{"smart": s.raw.Smart, "wuLast": secShortDate(s.raw.WULast), "uac": s.raw.UAC, "fw": s.raw.FW, "idle": s.raw.Idle}
		}
	}
	if !s.at.IsZero() {
		v["at"] = s.at.Format("02.01.2006 15:04")
	}
	return v
}

// secPoll подбирает ответы скриптов, запущенных с правами администратора. Вызывать под замком.
func (h *Hub) secPoll() {
	s := &h.sec
	if s.elevOut != "" {
		if b, err := os.ReadFile(s.elevOut); err == nil && h.secSetRaw(b) {
			os.Remove(s.elevOut)
			s.elevOut, s.running = "", false
		} else if time.Since(s.elevAt) > 6*time.Minute {
			s.elevOut, s.running = "", false
			s.err = "Проверка с правами администратора не ответила. Возможно, в окне Windows нажали «Нет»."
		}
	}
	if s.fixOut != "" {
		var res struct {
			RP  string `json:"rp"`
			Res []struct {
				ID   string            `json:"id"`
				OK   bool              `json:"ok"`
				Msg  string            `json:"msg"`
				Undo map[string]string `json:"undo"`
			} `json:"res"`
		}
		b, err := os.ReadFile(s.fixOut)
		b = []byte(strings.TrimPrefix(string(b), "\xef\xbb\xbf"))
		if err == nil && len(b) > 0 && json.Unmarshal(b, &res) == nil {
			os.Remove(s.fixOut)
			for _, id := range s.fixIDs {
				j := h.secJ(id)
				if j == nil {
					continue
				}
				ok, bad := 0, 0
				var msgs []string
				var undo []secAct
				for _, r := range res.Res {
					if !strings.HasPrefix(r.ID, id+".") {
						continue
					}
					if r.OK {
						ok++
						if kind := r.Undo["kind"]; kind != "" {
							a := secAct{Kind: kind, Args: map[string]string{}}
							for k, v := range r.Undo {
								if k != "kind" {
									a.Args[k] = v
								}
							}
							undo = append([]secAct{a}, undo...) // отменять в обратном порядке
						}
					} else {
						bad++
					}
					if r.Msg != "" && !strings.Contains(strings.Join(msgs, " "), r.Msg) {
						msgs = append(msgs, r.Msg)
					}
				}
				j.Msg = strings.Join(msgs, " ")
				if s.fixUndo {
					if bad == 0 {
						j.State, j.Undo = "undone", nil
					} else {
						j.State = "undofail"
					}
					continue
				}
				j.Undo = undo
				switch {
				case bad == 0:
					j.State = "done"
				case ok == 0:
					j.State = "fail"
				default:
					j.State = "part"
				}
			}
			switch {
			case s.fixUndo:
				s.fixMsg = "Отмена выполнена."
			case s.fixSrc == "prog" && res.RP != "" && res.RP != "ok":
				s.fixMsg = "Точку восстановления Windows создать не удалось (" + res.RP + "). Если удалённая программа понадобится, её придётся поставить заново."
			case res.RP == "ok" && s.fixSrc != "":
				s.fixMsg = "Перед началом создана точка восстановления Windows."
			case res.RP == "ok":
				s.fixMsg = "Перед исправлением создана точка восстановления Windows."
			case res.RP != "":
				s.fixMsg = "Точку восстановления Windows создать не удалось (" + res.RP + "). Исправления всё равно можно отменить в журнале ниже."
			default:
				s.fixMsg = s.fixKeep
			}
			h.secFinish()
		} else if time.Since(s.fixAt) > h.secPatience() {
			for _, id := range s.fixIDs {
				if j := h.secJ(id); j != nil {
					if s.fixUndo {
						j.State, j.Msg = "done", "Отмена не выполнена: Windows не ответила."
					} else {
						j.State, j.Msg = "fail", "Windows не ответила. Возможно, в окне разрешения нажали «Нет»."
					}
				}
			}
			h.secFinish()
		}
	}
}

// secFinish: сценарий закончил или не ответил. Вызывать под замком.
func (h *Hub) secFinish() {
	s := &h.sec
	os.Remove(s.fixProg)
	done := s.fixDone
	s.fixOut, s.fixIDs, s.fixDone = "", nil, nil
	h.secSave()
	if s.fixSrc == "" {
		go h.secDefRefresh()
	}
	if done != nil {
		go done()
	}
}

// secPatience — сколько ждать ответа. Большой драйвер на медленную флешку копируется долго,
// поэтому для него отсчёт идёт от последнего шага сценария.
func (h *Hub) secPatience() time.Duration {
	s := &h.sec
	if s.fixSrc == "" {
		return 6 * time.Minute
	}
	step := 25 * time.Minute
	if s.fixSrc == "prog" {
		step = 45 * time.Minute // окно удаления может ждать ответа человека; сам сценарий ждёт не дольше 40 минут
	}
	wait := 6 * time.Minute // пока человек не ответил на вопрос Windows, шагов нет
	if st, err := os.Stat(s.fixProg); err == nil {
		wait = st.ModTime().Sub(s.fixAt) + step
	}
	return wait
}

// secStart выполняет подготовленные действия вкладки src и записывает их в общий журнал.
// what — название точки восстановления (пусто — без неё), admin — с правами администратора.
func (h *Hub) secStart(src string, js []secJournal, what string, admin bool, done func()) error {
	s := &h.sec
	s.mu.Lock()
	defer s.mu.Unlock()
	h.secLoad()
	h.secPoll()
	if s.fixOut != "" {
		return fmt.Errorf("Предыдущее действие ещё выполняется. Подождите минуту.")
	}
	var ids []string
	var acts []secAct
	for i := range js {
		j := &js[i]
		j.ID, j.Time, j.State, j.Src = fmt.Sprintf("%s%d", secNewID(), i), time.Now().Format("02.01.2006 15:04"), "run", src
		ids = append(ids, j.ID)
		for n, a := range j.acts {
			a.ID = fmt.Sprintf("%s.%d", j.ID, n)
			acts = append(acts, a)
		}
	}
	s.fixSrc, s.fixKeep = src, ""
	if what == "" {
		s.fixKeep = s.fixMsg // вторая часть того же дела: сообщение о точке восстановления остаётся
	}
	if err := h.secRunAs(ids, acts, admin, what != "", false, what); err != nil {
		return err
	}
	s.fixDone = done
	s.journal = append(s.journal, js...)
	h.secSave()
	return nil
}

// secWork — для вкладок с собственными действиями: идёт ли задание, на каком шаге, что сделано раньше.
func (h *Hub) secWork(src string) map[string]any {
	s := &h.sec
	s.mu.Lock()
	defer s.mu.Unlock()
	h.secLoad()
	h.secPoll()
	js := []secJournal{}
	for i := len(s.journal) - 1; i >= 0 && len(js) < 60; i-- {
		if s.journal[i].Src == src {
			js = append(js, s.journal[i])
		}
	}
	v := map[string]any{"fixBusy": s.fixOut != "", "journal": js}
	if s.fixSrc == src {
		v["fixMsg"] = s.fixMsg
		if s.fixOut != "" {
			v["work"], v["total"], v["undoing"] = true, len(s.fixIDs), s.fixUndo
			b, _ := os.ReadFile(s.fixProg)
			step := strings.TrimSpace(string(b))
			for i, id := range s.fixIDs {
				if strings.HasPrefix(step, id+".") {
					v["step"] = i + 1
					if j := h.secJ(id); j != nil {
						v["now"], v["nowKey"] = j.Title, j.Key
					}
				}
			}
			if step == "restore" {
				v["now"] = "Создаю точку восстановления Windows"
			}
		}
	}
	return v
}

func (h *Hub) secBusy() bool {
	s := &h.sec
	s.mu.Lock()
	defer s.mu.Unlock()
	h.secPoll()
	return s.fixOut != "" && s.fixSrc != ""
}

func (h *Hub) secJ(id string) *secJournal {
	for i := range h.sec.journal {
		if h.sec.journal[i].ID == id {
			return &h.sec.journal[i]
		}
	}
	return nil
}

// secRun выполняет действия в скрипте с правами администратора. Вызывать под замком.
func (h *Hub) secRun(ids []string, acts []secAct, restore, undo bool) error {
	h.sec.fixSrc, h.sec.fixKeep = "", ""
	return h.secRunAs(ids, acts, true, restore, undo, "перед исправлениями (Безопасность)")
}

func (h *Hub) secRunAs(ids []string, acts []secAct, admin, restore, undo bool, what string) error {
	s := &h.sec
	s.fixProg = filepath.Join(h.dataDir, "безопасность-ход.txt")
	os.Remove(s.fixProg)
	os.Remove(s.fixProg + ".стоп")
	os.Remove(s.fixProg + ".дальше")
	in := filepath.Join(h.dataDir, "безопасность-задание.json")
	out := filepath.Join(h.dataDir, "безопасность-итог.json")
	os.Remove(out)
	os.MkdirAll(h.secQDir(), 0o755)
	b, _ := json.Marshal(map[string]any{"qdir": h.secQDir(), "restore": restore, "acts": acts, "prog": s.fixProg, "what": what})
	if err := os.WriteFile(in, b, 0o644); err != nil {
		return err
	}
	if secDemo() {
		go func() {
			time.Sleep(1800 * time.Millisecond)
			type r struct {
				ID   string            `json:"id"`
				OK   bool              `json:"ok"`
				Msg  string            `json:"msg"`
				Undo map[string]string `json:"undo"`
			}
			var rs []r
			for _, a := range acts {
				x := r{ID: a.ID, OK: true, Msg: "Сделано (демонстрация)."}
				if !undo && a.Kind != "proguninst" && a.Kind != "steamuninst" && a.Kind != "appxrm" {
					x.Undo = map[string]string{"kind": "demo"}
				}
				rs = append(rs, x)
			}
			rp := ""
			if restore {
				rp = "ok"
			}
			jb, _ := json.Marshal(map[string]any{"rp": rp, "res": rs})
			os.WriteFile(out, jb, 0o644)
		}()
	} else {
		args := `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "` + h.psFile("безопасность-исправление.ps1", secFixPS) + `" -In "` + in + `" -Out "` + out + `"`
		verb := "runas"
		if !admin {
			verb = "open"
		}
		if err := shellRun(verb, "powershell.exe", args, h.dataDir, false); err != nil {
			return err
		}
	}
	s.fixOut, s.fixAt, s.fixIDs, s.fixUndo, s.fixMsg = out, time.Now(), ids, undo, ""
	return nil
}

func secNewID() string { return fmt.Sprintf("j%d", time.Now().UnixNano()/1000) }

// secFix исправляет выбранные находки (по ключам) одной пачкой: одно окно UAC, одна точка восстановления.
func (h *Hub) secFix(keys []string) error {
	s := &h.sec
	s.mu.Lock()
	defer s.mu.Unlock()
	h.secLoad()
	if s.fixOut != "" {
		return fmt.Errorf("Предыдущее исправление ещё выполняется.")
	}
	want := map[string]bool{}
	for _, k := range keys {
		want[k] = true
	}
	var ids []string
	var acts []secAct
	var js []secJournal
	n := 0
	for _, f := range h.secFinds() {
		if !want[f.Key] || len(f.acts) == 0 {
			continue
		}
		n++
		id := fmt.Sprintf("%s%d", secNewID(), n)
		ids = append(ids, id)
		for i, a := range f.acts {
			a.ID = fmt.Sprintf("%s.%d", id, i)
			if a.Args == nil {
				a.Args = map[string]string{}
			}
			acts = append(acts, a)
		}
		js = append(js, secJournal{ID: id, Time: time.Now().Format("02.01.2006 15:04"), Key: f.Key, Title: f.Title, What: f.FixDo, State: "run"})
	}
	if len(acts) == 0 {
		return fmt.Errorf("Нечего исправлять: для выбранного нет автоматического исправления.")
	}
	if err := h.secRun(ids, acts, true, false); err != nil {
		return err
	}
	s.journal = append(s.journal, js...)
	h.secSave()
	return nil
}

func (h *Hub) secUndo(id string) error {
	s := &h.sec
	s.mu.Lock()
	defer s.mu.Unlock()
	h.secLoad()
	if s.fixOut != "" {
		return fmt.Errorf("Дождитесь окончания предыдущего действия.")
	}
	j := h.secJ(id)
	if j == nil || (j.State != "done" && j.State != "part" && j.State != "undofail") || len(j.Undo) == 0 {
		return fmt.Errorf("Это действие нельзя отменить.")
	}
	acts := make([]secAct, len(j.Undo))
	for i, a := range j.Undo {
		a.ID = fmt.Sprintf("%s.%d", id, i)
		acts[i] = a
	}
	s.fixSrc = j.Src
	if err := h.secRunAs([]string{id}, acts, true, false, true, ""); err != nil {
		return err
	}
	if j.Src == "drv" {
		s.fixDone = h.oldDrvScan
	}
	j.State = "undoing"
	h.secSave()
	return nil
}

// secPref — переключатели профилактики (настройки Защитника). Тоже через журнал, с отменой.
func (h *Hub) secPref(what string, on bool) error {
	names := map[string][3]string{
		"pua":  {"PUAProtection", "Защита от нежелательных программ", "1"},
		"cfa":  {"EnableControlledFolderAccess", "Контролируемый доступ к папкам", "1"},
		"netp": {"EnableNetworkProtection", "Защита сети", "1"},
	}
	p, ok := names[what]
	if !ok {
		return fmt.Errorf("Неизвестная настройка.")
	}
	s := &h.sec
	s.mu.Lock()
	defer s.mu.Unlock()
	h.secLoad()
	if s.fixOut != "" {
		return fmt.Errorf("Дождитесь окончания предыдущего действия.")
	}
	val, word := "0", "выключена"
	if on {
		val, word = p[2], "включена"
	}
	id := secNewID()
	if err := h.secRun([]string{id}, []secAct{{ID: id + ".0", Kind: "mppref", Args: map[string]string{"name": p[0], "value": val}}}, false, false); err != nil {
		return err
	}
	if secDemo() && s.raw != nil {
		v := 0
		if on {
			v = 1
		}
		switch what {
		case "pua":
			s.raw.Def.PUA = v
		case "cfa":
			s.raw.Def.CFA = v
		case "netp":
			s.raw.Def.NetP = v
		}
	}
	s.journal = append(s.journal, secJournal{ID: id, Time: time.Now().Format("02.01.2006 15:04"), Title: "Профилактика: «" + p[1] + "» " + word, What: "Изменена настройка Защитника Windows.", State: "run"})
	h.secSave()
	return nil
}

// ---------- проверки Защитником Windows ----------

func secMpCmd() string {
	pd := os.Getenv("ProgramData")
	if pd != "" {
		if m, _ := filepath.Glob(filepath.Join(pd, "Microsoft", "Windows Defender", "Platform", "*", "MpCmdRun.exe")); len(m) > 0 {
			sort.Strings(m)
			return m[len(m)-1]
		}
	}
	p := filepath.Join(os.Getenv("ProgramFiles"), "Windows Defender", "MpCmdRun.exe")
	if _, err := os.Stat(p); err == nil {
		return p
	}
	return ""
}

var secScanNames = map[string]string{"quick": "Быстрая проверка", "full": "Полная проверка", "folder": "Проверка папки"}

// secScanStart запускает проверку Защитником. Возвращает канал, который закроется по окончании.
func (h *Hub) secScanStart(kind, path string) (<-chan struct{}, error) {
	s := &h.sec
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.scan.Running {
		return nil, fmt.Errorf("Проверка Защитником уже идёт.")
	}
	exe := secMpCmd()
	if exe == "" && !secDemo() {
		return nil, fmt.Errorf("Не найден Защитник Windows (MpCmdRun.exe). Возможно, его заменяет другой антивирус.")
	}
	args := []string{"-Scan", "-ScanType", map[string]string{"quick": "1", "full": "2", "folder": "3"}[kind]}
	if kind == "folder" {
		args = append(args, "-File", path)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 24*time.Hour)
	s.scan = secScanState{Running: true, Kind: kind, Path: path, Started: time.Now().Format("15:04"), since: time.Now(), cancel: cancel}
	done := make(chan struct{})
	go func() {
		defer close(done)
		defer cancel()
		var err error
		start := time.Now()
		if secDemo() {
			select {
			case <-time.After(4 * time.Second):
			case <-ctx.Done():
			}
		} else {
			_, err = runHiddenCtx(ctx, exe, args...)
			if err != nil && ctx.Err() == nil && time.Since(start) < 8*time.Second {
				// MpCmdRun отказал сразу (нет прав или Защитник занят): просим то же самое через PowerShell
				cmd := map[string]string{"quick": "Start-MpScan -ScanType QuickScan", "full": "Start-MpScan -ScanType FullScan",
					"folder": "Start-MpScan -ScanType CustomScan -ScanPath '" + strings.ReplaceAll(path, "'", "''") + "'"}[kind]
				o, _ := runPS("$ErrorActionPreference='Stop'; try { "+cmd+"; 'PICI-OK' } catch { 'PICI-ERR ' + $_.Exception.Message }", 24*time.Hour)
				if strings.Contains(string(o), "PICI-OK") {
					err = nil
				} else {
					err = fmt.Errorf("%s", strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(string(o)), "PICI-ERR")))
				}
			} else {
				err = nil // код возврата MpCmdRun ненадёжен: итог считаем по журналу Защитника
			}
		}
		s.mu.Lock()
		took := time.Since(s.scan.since)
		stopped := s.scan.stopped
		s.mu.Unlock()
		if !stopped && err == nil {
			h.secDefRefreshNow()
		}
		name := secScanNames[kind]
		st := secScanState{Kind: kind, Path: path}
		s.mu.Lock()
		switch {
		case stopped:
			st.Last = name + " остановлена."
		case err != nil:
			st.Last = name + " не началась: Защитник Windows отказал (" + err.Error() + "). Возможно, его заменяет другой антивирус или уже идёт другая проверка. Можно запустить проверку в «Безопасности Windows»."
			st.LastBad = true
		default:
			found := 0
			if s.raw != nil {
				for _, t := range s.raw.Threats {
					if d := secDate(t.Time); !d.IsZero() && !d.Before(start.Truncate(time.Minute)) {
						found++
					}
				}
			}
			if secDemo() {
				found = 0
			}
			if found > 0 {
				st.Last = fmt.Sprintf("%s закончена за %s. Защитник нашёл: %d — смотрите «Находки Защитника» ниже.", name, secDur(took), found)
				st.LastBad = true
			} else {
				st.Last = fmt.Sprintf("%s закончена за %s. Новых угроз Защитник не нашёл.", name, secDur(took))
			}
		}
		s.scan = st
		s.mu.Unlock()
	}()
	return done, nil
}

func secDur(d time.Duration) string {
	if d < time.Minute {
		return fmt.Sprintf("%d сек", int(d.Seconds()))
	}
	if d < time.Hour {
		return fmt.Sprintf("%d мин", int(d.Minutes()))
	}
	return fmt.Sprintf("%d ч %d мин", int(d.Hours()), int(d.Minutes())%60)
}

func (h *Hub) secScanStop() {
	s := &h.sec
	s.mu.Lock()
	run := s.scan.Running
	if run {
		s.scan.stopped = true
		if s.scan.cancel != nil {
			s.scan.cancel()
		}
	}
	s.folder.stop = true
	s.mu.Unlock()
	if run && !secDemo() {
		if exe := secMpCmd(); exe != "" {
			go runHidden(30*time.Second, exe, "-Scan", "-Cancel")
		}
	}
}

// ---------- проверка папки: свои признаки + Защитник ----------

var (
	secReDouble = regexp.MustCompile(`(?i)\.(jpe?g|png|gif|bmp|pdf|docx?|xlsx?|pptx?|txt|rtf|mp[34]|avi|mkv|mov|zip|rar|7z)\s*\.(exe|scr|com|pif|bat|cmd|vbs|vbe|js|jse|wsf|hta|ps1|lnk|msi)$`)
	secReSpaces = regexp.MustCompile(`(?i)\s{5,}\.(exe|scr|com|pif|bat|cmd|vbs|js|hta|msi)$`)
	secReBidi   = regexp.MustCompile("[‪-‮⁦-⁩]")
	secReLnkBad = regexp.MustCompile(`(?i)powershell|mshta|wscript|cscript|cmd\.exe\s*/c|regsvr32|rundll32|certutil|bitsadmin`)
)

type secSigRes struct {
	Path   string `json:"path"`
	Sig    string `json:"sig"`
	Signer string `json:"signer"`
}

// secFolderWalk перебирает папку и отмечает подозрительные по имени и месту файлы.
// progs — программы, у которых ещё надо проверить подпись.
func secFolderWalk(dir string, stop func() bool, tick func(n int)) (finds []secFind, progs []string, total int) {
	filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if stop() {
			return filepath.SkipAll
		}
		if d.IsDir() {
			return nil
		}
		total++
		if total%500 == 0 {
			tick(total)
		}
		name := d.Name()
		ext := strings.ToLower(strings.TrimPrefix(filepath.Ext(name), "."))
		zone, zwhy := secZone(p)
		f := secFind{Key: "file|" + strings.ToLower(p), Cat: "file", Path: p, Title: name,
			Fix: "В карантин", FixDo: "Перенесу файл в карантин программы: он не сможет запуститься, но ничего не удаляется. Вернуть можно в журнале.",
			acts: []secAct{{Kind: "quar", Args: map[string]string{"path": p}}}}
		const adv = "Не открывайте этот файл. Если вы не знаете, откуда он, — перенесите в карантин. Чтобы не попадаться: включите показ расширений файлов (Проводник → Вид → «Расширения имён файлов») и не запускайте вложения из писем и мессенджеров."
		switch {
		case secReBidi.MatchString(name):
			f.Lvl, f.Why, f.Advice = "red", "В имени файла спрятан невидимый знак, который переворачивает буквы: файл выглядит как «…gpj.exe» → «…exe.jpg». Это намеренный обман, чтобы программа выглядела как картинка или документ.", adv
			f.Title = secReBidi.ReplaceAllString(name, "⟲")
		case secReDouble.MatchString(name):
			f.Lvl, f.Why, f.Advice = "red", "Двойное расширение: файл притворяется документом, картинкой или архивом, а на самом деле это программа или скрипт (настоящее расширение — последнее: ."+ext+"). Windows по умолчанию прячет последнее расширение, и вы видите только «безобидное».", adv
		case secReSpaces.MatchString(name):
			f.Lvl, f.Why, f.Advice = "red", "Перед расширением ."+ext+" вставлено много пробелов, чтобы оно не поместилось в окне и файл выглядел как документ. Это намеренный обман.", adv
		case ext == "lnk":
			b := make([]byte, 64<<10)
			fh, err := os.Open(p)
			if err != nil {
				return nil
			}
			n, _ := fh.Read(b)
			fh.Close()
			txt := strings.ReplaceAll(string(b[:n]), "\x00", "")
			if !secReLnkBad.MatchString(txt) {
				return nil
			}
			f.Lvl, f.Advice = "yellow", "Не открывайте ярлык, если не знаете, откуда он. Особенно если он пришёл в архиве по почте или лежал на флешке вместо ваших папок."
			f.Why = "Ярлык запускает не программу, а командную строку или скрипт (PowerShell, cmd, mshta). Так устроены вредоносные ярлыки: с виду папка или документ, а внутри команда."
		case ext == "scr" || ext == "pif" || ext == "com":
			f.Lvl, f.Advice = "yellow", adv
			f.Why = "Редкий тип программы (." + ext + "). Сегодня такие файлы почти не встречаются в нормальных программах, зато их любят рассылать: Windows запускает их как обычный .exe."
			progs = append(progs, p)
		case ext == "vbs" || ext == "vbe" || ext == "jse" || ext == "wsf" || ext == "hta":
			f.Lvl, f.Advice = "yellow", "Если вы не знаете, что это за скрипт и откуда он, — не запускайте и перенесите в карантин."
			f.Why = "Это скрипт (." + ext + "): при двойном щелчке Windows выполнит записанные в нём команды. Обычным пользователям такие файлы почти не нужны, а вредоносные рассылки ими полны."
		case (ext == "bat" || ext == "cmd" || ext == "ps1" || ext == "js") && (zone == "temp" || zone == "downloads" || zone == "public"):
			f.Lvl, f.Advice = "yellow", "Если вы не знаете, что это за скрипт и откуда он, — не запускайте и перенесите в карантин."
			f.Why = "Скрипт (." + ext + ") лежит в папке, куда попадают скачанные и временные файлы. " + zwhy
		case ext == "exe" || ext == "msi":
			progs = append(progs, p)
			if zone == "temp" || zone == "recycle" || zone == "public" {
				f.Lvl, f.Why = "yellow", zwhy
				f.Advice = "Обычно это остатки установщиков, и их можно спокойно убрать. Если программа из этой папки ещё и запущена или стоит в автозапуске — это уже серьёзно, смотрите полный осмотр."
			} else {
				return nil
			}
		default:
			return nil
		}
		finds = append(finds, f)
		return nil
	})
	return
}

// secFolderSig дополняет находки сведениями о подписи программ.
func secFolderSig(finds []secFind, sigs []secSigRes) []secFind {
	idx := map[string]int{}
	for i, f := range finds {
		idx[f.Key] = i
	}
	for _, s := range sigs {
		key := "file|" + strings.ToLower(s.Path)
		fact := secSigFact(&secSig{Path: s.Path, Exists: true, Sig: s.Sig, Signer: s.Signer})
		if i, ok := idx[key]; ok {
			finds[i].Facts = append(finds[i].Facts, fact)
			if s.Sig == "Valid" && finds[i].Lvl == "yellow" && strings.HasSuffix(strings.ToLower(s.Path), ".exe") {
				finds[i].Lvl = "green" // подписанный установщик во временной папке — обычное дело
			}
			continue
		}
		if s.Sig == "Valid" {
			continue
		}
		zone, zwhy := secZone(s.Path)
		f := secFind{Key: key, Cat: "file", Lvl: "yellow", Path: s.Path, Title: filepath.Base(strings.ReplaceAll(s.Path, `\`, "/")), Facts: []string{fact},
			Why:    secWhySig + secIf(zone != "", " "+zwhy),
			Advice: "Если вы сами скачали эту программу с сайта её автора — нажмите «Это моё». Если не помните, откуда она, — перенесите в карантин: ничего не удалится.",
			Fix:    "В карантин", FixDo: "Перенесу файл в карантин программы: он не сможет запуститься, но ничего не удаляется. Вернуть можно в журнале.",
			acts: []secAct{{Kind: "quar", Args: map[string]string{"path": s.Path}}}}
		if s.Sig == "HashMismatch" {
			f.Lvl, f.Why = "red", "Подпись файла повреждена: его изменили после того, как издатель подписал. Так бывает, когда в нормальную программу «вшивают» вредоносную."
		}
		finds = append(finds, f)
	}
	rank := map[string]int{"red": 0, "yellow": 1, "green": 2}
	sort.SliceStable(finds, func(i, j int) bool { return rank[finds[i].Lvl] < rank[finds[j].Lvl] })
	return finds
}

func (h *Hub) secSigCheck(paths []string) []secSigRes {
	if len(paths) == 0 || secDemo() || !isWindows() {
		return nil
	}
	list := filepath.Join(h.dataDir, "безопасность-подписи.txt")
	os.WriteFile(list, append([]byte{0xEF, 0xBB, 0xBF}, []byte(strings.Join(paths, "\r\n"))...), 0o644)
	defer os.Remove(list)
	out, err := runPS("& '"+h.psFile("безопасность-подписи.ps1", secSigPS)+"' -List '"+list+"'", 10*time.Minute)
	var res []secSigRes
	if err != nil || json.Unmarshal(out, &res) != nil {
		return nil
	}
	return res
}

func (h *Hub) secFolder(dir string) {
	s := &h.sec
	s.mu.Lock()
	if s.folder.Running {
		s.mu.Unlock()
		return
	}
	s.folder = secFolderState{Running: true, Dir: dir, Step: "Перебираю файлы…"}
	s.mu.Unlock()
	go func() {
		stop := func() bool { s.mu.Lock(); defer s.mu.Unlock(); return s.folder.stop }
		finds, progs, total := secFolderWalk(dir, stop, func(n int) { s.mu.Lock(); s.folder.Total = n; s.mu.Unlock() })
		if len(progs) > 800 {
			progs = progs[:800]
		}
		s.mu.Lock()
		s.folder.Total, s.folder.Progs, s.folder.Step = total, len(progs), fmt.Sprintf("Проверяю подписи программ (%d)…", len(progs))
		s.mu.Unlock()
		if !stop() {
			finds = secFolderSig(finds, h.secSigCheck(progs))
		}
		s.mu.Lock()
		s.folder.Step = "Защитник Windows проверяет папку своей базой…"
		s.mu.Unlock()
		errTxt := ""
		if !stop() {
			if done, err := h.secScanStart("folder", dir); err == nil {
				<-done
			} else {
				errTxt = "Свои признаки проверены, а Защитник папку не проверил: " + err.Error()
			}
		}
		if len(finds) == 0 {
			finds = []secFind{{Key: "file|none|" + strings.ToLower(dir), Cat: "file", Lvl: "green", Title: fmt.Sprintf("Подозрительных по виду файлов не найдено (просмотрено %d)", total),
				Why: "Нет двойных расширений, перевёрнутых имён, скриптов и программ без подписи. Что нашёл сам Защитник — в разделе «Находки Защитника»."}}
		}
		s.mu.Lock()
		s.folder = secFolderState{Dir: dir, Total: total, Progs: len(progs), At: time.Now().Format("15:04"), Err: errTxt, finds: finds}
		s.mu.Unlock()
	}()
}

// ---------- проверка «срабатывает ли защита»: безвредный тестовый файл EICAR ----------

// Строка EICAR хранится зашифрованной, чтобы антивирус не принял за тестовый файл саму программу.
const secEicarX = "026f157b0a7f1a1b0a016e060a00026f6e720a04736d1919736d277e1f13191b0877090e1b141e1b081e771b140e130c13080f09770e1f090e771c13161f7b7e12711270"

func secEicarTest() string {
	if secDemo() {
		time.Sleep(1200 * time.Millisecond)
		return "ok|Защита сработала: тестовый файл исчез сразу после создания. Это безвредный файл EICAR — запись о нём появится в «Находках Защитника»."
	}
	b := make([]byte, len(secEicarX)/2)
	for i := range b {
		var v byte
		fmt.Sscanf(secEicarX[i*2:i*2+2], "%02x", &v)
		b[i] = v ^ 0x5a
	}
	dir := filepath.Join(os.TempDir(), "PiCi-проверка-защиты")
	os.MkdirAll(dir, 0o755)
	defer os.Remove(dir)
	p := filepath.Join(dir, "eicar-test.com")
	if err := os.WriteFile(p, b, 0o644); err != nil {
		return "ok|Защита сработала: антивирус не дал даже создать тестовый файл."
	}
	for i := 0; i < 12; i++ {
		time.Sleep(500 * time.Millisecond)
		if got, err := os.ReadFile(p); err != nil || len(got) != len(b) {
			os.Remove(p)
			return "ok|Защита сработала: антивирус заметил тестовый файл и убрал его за несколько секунд. Это безвредный файл EICAR — запись о нём появится в «Находках Защитника»."
		}
	}
	os.Remove(p)
	return "bad|Защита НЕ сработала: тестовый файл пролежал 6 секунд, и антивирус его не тронул. Проверьте, включена ли защита в реальном времени."
}

// ---------- отчёт ----------

var secReUser = regexp.MustCompile(`(?i)(\\Users\\)[^\\"'\s,;]+`)

func (h *Hub) secReport() string {
	s := &h.sec
	s.mu.Lock()
	defer s.mu.Unlock()
	h.secLoad()
	var b strings.Builder
	w := func(f string, a ...any) { fmt.Fprintf(&b, f+"\r\n", a...) }
	w("ЧИСТКА PiCi — ОТЧЁТ РАЗДЕЛА «БЕЗОПАСНОСТЬ»")
	w("Составлен: %s", time.Now().Format("02.01.2006 15:04"))
	if s.raw != nil {
		if s.raw.OS != "" {
			w("Система: %s (сборка %s)", s.raw.OS, s.raw.Build)
		}
		if !s.at.IsZero() {
			w("Осмотр проведён: %s, %s", s.at.Format("02.01.2006 15:04"), map[bool]string{true: "с правами администратора", false: "без прав администратора (часть сведений недоступна)"}[s.raw.Admin])
		}
	}
	w("")
	w("Важно. Это не антивирус, а инспектор: он показывает подозрительное и объясняет, почему.")
	w("«Подозрительно» не значит «вирус». Отчёт составлен на этом компьютере и никуда не отправлялся.")
	w("В отчёте нет паролей; имя пользователя в путях заменено на <пользователь>.")
	w("")
	finds := h.secFinds()
	fixed := map[string]bool{}
	for _, j := range s.journal {
		if j.Key != "" {
			fixed[j.Key] = j.State == "done"
		}
	}
	cnt := map[string]int{}
	for _, f := range finds {
		if _, ok := s.mine[f.Key]; (ok && !f.NoHide) || fixed[f.Key] {
			continue
		}
		cnt[f.Lvl]++
	}
	if s.raw == nil || s.raw.Part == "def" {
		w("Полный осмотр ещё не проводился: в отчёте только сведения о Защитнике Windows.")
	}
	w("ИТОГ: серьёзно — %d, стоит проверить — %d, в порядке — %d.", cnt["red"], cnt["yellow"], cnt["green"])
	w("")
	lv := map[string]string{"red": "[КРАСНЫЙ]", "yellow": "[ЖЁЛТЫЙ]", "green": "[зелёный]"}
	for _, c := range secChecks {
		var fs []secFind
		for _, f := range finds {
			if f.Cat == c.ID {
				fs = append(fs, f)
			}
		}
		if len(fs) == 0 {
			continue
		}
		w("==================================================================")
		w("%s", strings.ToUpper(c.Title))
		w("Что проверялось: %s", c.What)
		w("Как: %s", c.How)
		w("Зачем: %s", c.Why)
		w("")
		for _, f := range fs {
			tag := lv[f.Lvl]
			if fixed[f.Key] {
				tag += " (исправлено, см. журнал)"
			}
			if _, ok := s.mine[f.Key]; ok && !f.NoHide && f.Lvl != "green" {
				tag += " (отмечено «это моё»)"
			}
			w("%s %s", tag, f.Title)
			if f.Path != "" {
				w("    Файл: %s", f.Path)
			}
			if !(f.Cat == "net" && f.Lvl == "green") { // адреса соединений в отчёт не пишем
				for _, x := range f.Facts {
					w("    - %s", x)
				}
			}
			if f.Why != "" {
				w("    Почему: %s", f.Why)
			}
			if f.Advice != "" {
				w("    Что делать: %s", f.Advice)
			}
			w("")
		}
	}
	if len(s.journal) > 0 {
		w("==================================================================")
		w("ЖУРНАЛ ИСПРАВЛЕНИЙ")
		st := map[string]string{"run": "выполняется", "done": "сделано", "part": "сделано частично", "fail": "не получилось", "undoing": "отменяется", "undone": "отменено", "undofail": "отмена не получилась"}
		for _, j := range s.journal {
			w("%s  %s — %s. %s", j.Time, j.Title, st[j.State], j.Msg)
		}
		w("")
	}
	w("==================================================================")
	w("КАК НЕ ДОПУСТИТЬ ПОВТОРЕНИЯ")
	for _, t := range secAdvice {
		w("- %s", t)
	}
	txt := secReUser.ReplaceAllString(b.String(), "${1}<пользователь>")
	if s.raw != nil && len(s.raw.User) >= 3 {
		txt = regexp.MustCompile(`(?i)\b`+regexp.QuoteMeta(s.raw.User)+`\b`).ReplaceAllString(txt, "<пользователь>")
	}
	return txt
}

// secAdvice — короткая памятка; показывается в «Профилактике» и в конце отчёта.
var secAdvice = []string{
	"Не выключайте Защитник Windows «на минутку», чтобы поставить игру или «кряк»: именно в эту минуту и заражаются.",
	"Программы скачивайте с сайта автора или из Microsoft Store, а не из первой ссылки в поиске и не с файлообменников.",
	"Не открывайте вложения и ссылки из писем и сообщений, которых не ждали, — даже от знакомых: их могли взломать.",
	"Включите показ расширений файлов: «фото.jpg.exe» сразу станет видно.",
	"При установке бесплатных программ выбирайте «Выборочная установка» и снимайте галочки с «дополнительных предложений».",
	"Ставьте обновления Windows и браузера: они закрывают дыры, через которые заражают без вашего участия.",
	"Никому не давайте удалённый доступ к компьютеру по просьбе по телефону. Банк и техподдержка так не делают.",
	"Пароли храните в менеджере паролей, а не в браузере и не в текстовом файле. На почте и в банке включите вход с подтверждением (двухфакторный).",
	"Держите копию важных файлов на отдельном диске, который не подключён постоянно (вкладка «Мои файлы»).",
	"Раз в месяц заходите сюда и нажимайте «Осмотреть компьютер»: новые строки в автозапуске будут сразу заметны.",
}

func (h *Hub) secSaveReport() (string, error) {
	home, _ := os.UserHomeDir()
	dir := filepath.Join(home, "Documents")
	if _, err := os.Stat(dir); err != nil {
		dir = h.dataDir
	}
	p := filepath.Join(dir, "Чистка PiCi — отчёт Безопасность "+time.Now().Format("2006-01-02 15-04")+".txt")
	txt := h.secReport()
	if err := os.WriteFile(p, append([]byte{0xEF, 0xBB, 0xBF}, []byte(txt)...), 0o644); err != nil {
		return "", fmt.Errorf("Не удалось сохранить отчёт: %v", err)
	}
	return p, nil
}

// ---------- HTTP ----------

func (h *Hub) secRoutes(api func(string, func(http.ResponseWriter, *http.Request))) {
	s := &h.sec
	ok := func(w http.ResponseWriter, err error) {
		if err != nil {
			hubErr(w, err.Error())
			return
		}
		hubJSON(w, "ok")
	}
	api("/api/sec", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		h.secLoad()
		need := s.raw == nil && !s.running && !s.defBusy
		s.mu.Unlock()
		if need {
			h.secDefRefresh()
		}
		hubJSON(w, h.secView())
	})
	api("/api/sec/audit", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Admin bool }
		json.NewDecoder(r.Body).Decode(&q)
		ok(w, h.secAudit(q.Admin))
	})
	api("/api/sec/scan", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Kind string }
		json.NewDecoder(r.Body).Decode(&q)
		switch q.Kind {
		case "quick", "full":
			_, err := h.secScanStart(q.Kind, "")
			ok(w, err)
		case "folder":
			dir := browseFolder("Какую папку проверить (Защитник Windows + свои признаки)")
			if dir == "" {
				hubJSON(w, map[string]string{"cancel": "1"})
				return
			}
			h.secFolder(dir)
			hubJSON(w, map[string]string{"dir": dir})
		case "offline":
			if secDemo() {
				hubJSON(w, "ok")
				return
			}
			ok(w, shellRun("runas", "powershell.exe", `-NoProfile -WindowStyle Hidden -Command "Start-MpWDOScan"`, "", false))
		default:
			hubErr(w, "Неизвестный вид проверки.")
		}
	})
	api("/api/sec/stop", func(w http.ResponseWriter, r *http.Request) { h.secScanStop(); hubJSON(w, "ok") })
	api("/api/sec/fix", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Keys []string }
		json.NewDecoder(r.Body).Decode(&q)
		ok(w, h.secFix(q.Keys))
	})
	api("/api/sec/undo", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ ID string }
		json.NewDecoder(r.Body).Decode(&q)
		ok(w, h.secUndo(q.ID))
	})
	api("/api/sec/mine", func(w http.ResponseWriter, r *http.Request) {
		var q struct {
			Key string
			On  bool
		}
		json.NewDecoder(r.Body).Decode(&q)
		s.mu.Lock()
		h.secLoad()
		if q.On {
			title := q.Key
			for _, f := range h.secFinds() {
				if f.Key == q.Key {
					title = f.Title
				}
			}
			s.mine[q.Key] = title
		} else {
			delete(s.mine, q.Key)
		}
		h.secSave()
		s.mu.Unlock()
		hubJSON(w, "ok")
	})
	api("/api/sec/pref", func(w http.ResponseWriter, r *http.Request) {
		var q struct {
			What string
			On   bool
		}
		json.NewDecoder(r.Body).Decode(&q)
		ok(w, h.secPref(q.What, q.On))
	})
	api("/api/sec/eicar", func(w http.ResponseWriter, r *http.Request) {
		res := secEicarTest()
		s.mu.Lock()
		s.eicar = res
		s.mu.Unlock()
		h.secDefRefresh()
		hubJSON(w, map[string]string{"res": res})
	})
	api("/api/sec/report", func(w http.ResponseWriter, r *http.Request) {
		p, err := h.secSaveReport()
		if err != nil {
			hubErr(w, err.Error())
			return
		}
		showInFolder(p)
		hubJSON(w, map[string]string{"path": p})
	})
	api("/api/sec/open", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ What, Key string }
		json.NewDecoder(r.Body).Decode(&q)
		uris := map[string]string{"wdsec": "windowsdefender:", "wdsettings": "windowsdefender://threatsettings", "wdhistory": "windowsdefender://threat",
			"wdapp": "windowsdefender://appbrowser", "wdransom": "windowsdefender://ransomwareprotection", "wdfw": "windowsdefender://network",
			"wu": "ms-settings:windowsupdate", "apps": "ms-settings:appsfeatures", "signin": "ms-settings:signinoptions"}
		ext := map[string][2]string{"Chrome": {"chrome.exe", "chrome://extensions"}, "Edge": {"msedge.exe", "edge://extensions"}, "Яндекс": {"browser.exe", "browser://tune"},
			"Brave": {"brave.exe", "brave://extensions"}, "Opera": {"opera.exe", "opera://extensions"}, "Opera GX": {"opera.exe", "opera://extensions"}, "Firefox": {"firefox.exe", "about:addons"}}
		switch {
		case uris[q.What] != "":
			openPath(uris[q.What])
		case q.What == "restore":
			shellRun("open", "rstrui.exe", "", "", true)
		case q.What == "taskmgr":
			shellRun("open", "taskmgr.exe", "", "", true)
		case q.What == "quar":
			os.MkdirAll(h.secQDir(), 0o755)
			openPath(h.secQDir())
		case strings.HasPrefix(q.What, "ext:"):
			if e, found := ext[strings.TrimPrefix(q.What, "ext:")]; found {
				if err := shellRun("open", e[0], e[1], "", true); err != nil {
					hubErr(w, "Не получилось открыть браузер сам. Откройте его и введите в адресной строке: "+e[1])
					return
				}
			}
		case q.What == "file": // показать файл находки в Проводнике: путь берём из самой находки
			s.mu.Lock()
			p := ""
			for _, f := range h.secFinds() {
				if f.Key == q.Key {
					p = f.Path
				}
			}
			s.mu.Unlock()
			if p != "" {
				showInFolder(p)
			}
		}
		hubJSON(w, "ok")
	})
}
