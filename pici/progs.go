// Вкладка 10 «Программы»: список установленного, удаление по очереди — каждую программу удаляет её собственное
// удаление, — потом поиск остатков. Остатки уходят в карантин, их можно вернуть из журнала.
package main

import (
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

const progsVersion = "0.1"

type prog struct {
	Key  string `json:"key"`
	Name string `json:"name"`
	Pub  string `json:"pub"`
	Ver  string `json:"ver,omitempty"`
	Date string `json:"date,omitempty"` // ГГГГ-ММ-ДД
	Size int64  `json:"size"`
	Kind string `json:"kind"`           // game | app | store | broken
	Lock string `json:"lock,omitempty"` // почему удалить нельзя
	Dir  string `json:"dir,omitempty"`

	reg    string // ключ реестра для PowerShell: «HKLM:\SOFTWARE\…»
	user   bool   // установлена только для этого пользователя: прав администратора не нужно
	cmd    string // строка удаления из реестра
	msi    bool
	steam  string // номер игры в Steam
	full   string // полное имя приложения из магазина
	exe    string // разобранная команда удаления
	args   string
	exeDir string
}

type progsState struct {
	mu      sync.Mutex
	loaded  bool
	running bool
	sizing  bool
	err     string
	list    []prog
	at      time.Time
	picks   []prog // что удаляется сейчас
	stop    bool   // просили остановиться после текущей
	looking bool   // ищу остатки
	left    []progLeft
}

// ---------- разбор команды удаления ----------

var (
	reMsiCmd  = regexp.MustCompile(`(?i)^\s*"?[^"]*msiexec(?:\.exe)?"?\s.*?(\{[0-9A-F]{8}-[0-9A-F-]{27}\})`)
	reGUID    = regexp.MustCompile(`(?i)^\{[0-9A-F]{8}-[0-9A-F-]{27}\}$`)
	reExeStop = regexp.MustCompile(`(?i)\.(exe|bat|cmd|com)(\s|,|$)`)
	reSteam   = regexp.MustCompile(`(?i)^Steam App (\d+)$`)
)

// splitCmd делит строку на программу и то, что ей передать. Путь с пробелами бывает и без кавычек.
func splitCmd(s string, exists func(string) bool) (exe, args string) {
	s = strings.TrimSpace(s)
	if strings.HasPrefix(s, `"`) {
		if i := strings.Index(s[1:], `"`); i > 0 {
			return s[1 : i+1], strings.TrimSpace(s[i+2:])
		}
		s = strings.Trim(s, `"`)
	}
	first := ""
	for _, m := range reExeStop.FindAllStringSubmatchIndex(s, -1) {
		end := m[4] // конец «.exe»
		if first == "" {
			first = s[:end]
		}
		if exists(s[:end]) {
			return s[:end], strings.TrimSpace(s[end:])
		}
	}
	if first != "" {
		return first, strings.TrimSpace(s[len(first):])
	}
	exe, args, _ = strings.Cut(s, " ")
	return exe, strings.TrimSpace(args)
}

// winDir — папка из пути Windows (на Linux filepath.Dir таких путей не понимает).
func winDir(p string) string {
	if i := strings.LastIndex(p, `\`); i > 2 {
		return p[:i]
	}
	return ""
}

func winBase(p string) string { return p[strings.LastIndex(p, `\`)+1:] }

var (
	reNeedLib = regexp.MustCompile(`(?i)visual c\+\+|\.net (framework|runtime|core|desktop|sdk|host|apphost)|windows desktop runtime|asp\.net|directx|webview2|vulkan run ?time|\bopenal\b|physx|xna framework|visual studio 20\d\d tools for|vsto|\bo(dbc|le db) driver`)
	reDriver  = regexp.MustCompile(`(?i)драйвер|\bdrivers?\b|chipset|чипсет|rapid storage|management engine|high definition audio|^amd software|graphics command cent|панель управления nvidia|nvidia control panel|realtek audio|serial io`)
	reJunkDrv = regexp.MustCompile(`(?i)принтер|printer|\bscan|\bmp drivers|canon|epson|brother|xerox|pantum|driver\s?(booster|easy|genius|pack|max|hub|updater|fix|reviver|talent)|driverpack|snappy`)
	reWinPart = regexp.MustCompile(`(?i)^microsoft edge( update| webview.*)?$|update health tools|^обновление для windows|^update for (microsoft )?windows|безопасность windows|windows security|windows defender`)
	reStoreOK = regexp.MustCompile(`(?i)^(microsoft\.windowsstore|microsoft\.desktopappinstaller|microsoft\.storepurchaseapp|microsoft\.sechealthui)_`)
)

var progLockWhy = map[string]string{
	"need": "Без этого не запустятся другие программы и игры.",
	"drv":  "Это драйвер: без него устройство перестанет работать. Старые копии драйверов убирает вкладка 6 «Здоровье».",
	"win":  "Это часть Windows.",
	"off":  "Программа стоит на диске, который сейчас не подключён. Подключите его и обновите список.",
	"none": "У программы нет собственного удаления. Если она не нужна, удалите её папку во вкладке 9 «Место».",
	"self": "Это сама «Чистка PiCi».",
}

// sortOut решает, что это: игра, программа, приложение магазина, битая запись — и можно ли удалять отсюда.
func (p *prog) sortOut(exists func(string) bool) {
	switch {
	case reNeedLib.MatchString(p.Name):
		p.Lock = "need"
	case reDriver.MatchString(p.Name) && !reJunkDrv.MatchString(p.Name): // принтеры и «ускорители драйверов» удалять можно
		p.Lock = "drv"
	case reWinPart.MatchString(p.Name) || reStoreOK.MatchString(p.full):
		p.Lock = "win"
	}
	if p.full != "" {
		p.Kind = "store"
		return
	}
	p.Kind = "app"
	low := strings.ToLower(p.Dir)
	for _, g := range []string{`\steamapps\`, `\games\`, `\игры\`, `\epic games\`, `\gog games\`, `\gog galaxy\games\`, `\riot games\`, `\xboxgames\`} {
		if strings.Contains(low+`\`, g) {
			p.Kind = "game"
		}
	}
	if m := reSteam.FindStringSubmatch(winBase(p.reg)); m != nil {
		p.Kind, p.steam = "game", m[1]
		return
	}
	if m := reMsiCmd.FindStringSubmatch(p.cmd); m != nil {
		p.exe, p.args = "msiexec.exe", "/x"+m[1]+" /qb /norestart"
		return
	}
	if id := winBase(p.reg); p.msi && reGUID.MatchString(id) {
		p.exe, p.args = "msiexec.exe", "/x"+id+" /qb /norestart"
		return
	}
	dirOK := p.Dir != "" && exists(p.Dir)
	if p.cmd == "" {
		if p.Dir != "" && !dirOK && p.Lock == "" {
			p.Kind = "broken"
		} else if p.Lock == "" {
			p.Lock = "none"
		}
		return
	}
	p.exe, p.args = splitCmd(p.cmd, exists)
	if len(p.exe) > 3 && p.exe[1] == ':' {
		p.exeDir = winDir(p.exe)
		switch {
		case exists(p.exe):
		case !exists(p.exe[:3]):
			p.Lock = "off"
		case p.Lock == "":
			p.Kind = "broken" // удалять уже нечем: осталась только запись
		}
	}
}

// ---------- остатки ----------

type progLeft struct {
	ID    string     `json:"id"`
	Name  string     `json:"name"`
	Time  string     `json:"time"`
	Items []leftItem `json:"items"`
}

type leftItem struct {
	Kind string            `json:"kind"` // dir | lnk | run | task | svc | reg
	What string            `json:"what"`
	Path string            `json:"path"`
	Size int64             `json:"size,omitempty"`
	Sure bool              `json:"sure"`
	Note string            `json:"note,omitempty"`
	Act  string            `json:"act"` // действие сценария
	Args map[string]string `json:"args"`
}

// pointer — запись, которая указывает на файл: ярлык, автозапуск, задание, служба.
type pointer struct {
	Kind, Path, Key, Name, Target string
}

var (
	reNameTail = regexp.MustCompile(`(?i)\s*(\(.*?\)|\[.*?\]|\b(version|версия|v)\s*[\d.]+.*|\b\d+(\.\d+)+.*|\b(x64|x86|64-bit|32-bit|64 bit|32 bit|ru|en|setup|win64|win32)\b)\s*`)
	reNotWord  = regexp.MustCompile(`[^\p{L}\p{N}+#]+`)
	rePubTail  = regexp.MustCompile(`(?i)[,.]?\s+(inc|llc|ltd|gmbh|corp|corporation|software|ооо|co|s\.?r\.?o|a\.?s|s\.?a|team|project|limited|technologies|studios?|games|entertainment|group)\b\.?`)
)

// normName: «OBS Studio 30.1 (64-bit)» и «obs-studio» — одно и то же.
func normName(s string) string {
	t := reNameTail.ReplaceAllString(" "+s+" ", " ")
	if strings.TrimSpace(t) == "" {
		t = s
	}
	return reNotWord.ReplaceAllString(strings.ToLower(t), "")
}

func normPub(s string) string {
	for i := 0; i < 3; i++ {
		s = rePubTail.ReplaceAllString(s, " ")
	}
	return normName(s)
}

// слишком общие названия: папку с таким именем нельзя считать остатком программы
var commonNames = map[string]bool{"": true, "microsoft": true, "windows": true, "google": true, "common": true, "commonfiles": true, "temp": true, "programs": true, "packages": true, "intel": true, "nvidia": true,
	"amd": true, "adobe": true, "apple": true, "mozilla": true, "steam": true, "games": true, "игры": true, "data": true, "app": true, "setup": true, "update": true, "software": true, "classes": true, "policies": true, "clients": true,
	"packagecache": true, "installshieldinstallationinformation": true, "windowsapps": true, "internetexplorer": true, "system": true, "drivers": true, "default": true, "user": true, "cache": true, "java": true, "wow6432node": true}

type leftPlaces struct {
	env  spEnv
	dirs []string              // где искать папки программ
	regs []string              // где искать ключи: «HKCU:\Software»…
	list func(string) []string // папки внутри папки
	keys func(string) []string // ключи внутри ключа
	size func(string) int64    // размер папки
	ptrs []pointer
}

// findLeft ищет, что осталось от программы p. others — то, что ещё установлено: их папки не трогаем.
func findLeft(p prog, others []prog, pl leftPlaces) []leftItem {
	var out []leftItem
	seen := map[string]bool{}
	name, pub := normName(p.Name), normPub(p.Pub)
	if len([]rune(name)) < 3 || commonNames[name] {
		name = ""
	}
	if len([]rune(pub)) < 3 || commonNames[pub] {
		pub = ""
	}
	pubBusy := false
	for _, o := range others {
		pubBusy = pubBusy || pub != "" && normPub(o.Pub) == pub
		if normName(o.Name) == name {
			name = "" // стоит ещё одна программа с таким же именем (другая версия)
		}
	}
	used := func(dir string) bool {
		d := strings.ToLower(dir)
		for _, o := range others {
			for _, x := range []string{o.Dir, o.exeDir} {
				x = strings.ToLower(strings.TrimRight(x, `\`))
				if x != "" && (under(x, d) || under(d, x) && strings.Count(x, `\`) > 1) {
					return true
				}
			}
		}
		return false
	}
	bad := func(dir string) bool { // слишком общая или системная папка
		d := strings.ToLower(strings.TrimRight(dir, `\`))
		if strings.Count(d, `\`) < 2 || under(d, pl.env.win) || commonNames[normName(winBase(d))] || pl.env.known[d] != "" || d == strings.ToLower(pl.env.home) {
			return true
		}
		for _, r := range pl.dirs {
			if under(strings.ToLower(r), d) {
				return true
			}
		}
		for _, s := range pl.env.self {
			if under(s, d) || under(d, s) {
				return true
			}
		}
		return strings.Contains(d, `\package cache`) || strings.Contains(d, `\installshield installation information`)
	}
	addDir := func(dir, what string, sure bool, note string) {
		dir = strings.TrimRight(dir, `\`)
		k := strings.ToLower(dir)
		for s := range seen {
			if under(k, s) {
				return
			}
		}
		if bad(dir) || used(dir) {
			return
		}
		seen[k] = true
		low := strings.ToLower(dir)
		if p.Kind == "game" && sure && (strings.Contains(low, `\appdata\`) || strings.Contains(low, `\programdata\`)) {
			sure, note = false, "здесь могут быть сохранения игры"
		}
		out = append(out, leftItem{Kind: "dir", What: what, Path: dir, Size: pl.size(dir), Sure: sure, Note: note, Act: "quardir", Args: map[string]string{"path": dir}})
	}
	var own []string // папки самой программы: по ним узнаём её ярлыки и автозапуск
	for _, d := range []string{p.Dir, p.exeDir} {
		if d != "" && !bad(d) && !used(d) {
			own = append(own, strings.ToLower(strings.TrimRight(d, `\`)))
			if pl.list(winDir(strings.TrimRight(d, `\`))) != nil {
				for _, n := range pl.list(winDir(strings.TrimRight(d, `\`))) {
					if strings.EqualFold(n, winBase(strings.TrimRight(d, `\`))) {
						addDir(d, "Папка программы", true, "")
					}
				}
			}
		}
	}
	for _, root := range pl.dirs {
		what := "Папка в " + winBase(root)
		if l := strings.ToLower(root); strings.Contains(l, `\appdata`) || strings.HasSuffix(l, `\programdata`) {
			what = "Настройки в " + winBase(root)
		}
		for _, n := range pl.list(root) {
			nn := normName(n)
			switch {
			case name != "" && nn == name:
				addDir(root+`\`+n, what, true, "")
			case pub != "" && nn == pub:
				hit := false
				for _, m := range pl.list(root + `\` + n) {
					if name != "" && normName(m) == name {
						addDir(root+`\`+n+`\`+m, what, true, "")
						hit = true
					}
				}
				if !hit && !pubBusy {
					addDir(root+`\`+n, "Папка производителя", false, "может быть общей с другой программой")
				}
			}
		}
	}
	for _, x := range pl.ptrs {
		t := strings.ToLower(x.Target)
		hit := false
		for _, o := range own {
			hit = hit || under(t, o)
		}
		if !hit {
			continue
		}
		it := leftItem{Kind: x.Kind, Path: x.Target, Sure: true}
		switch x.Kind {
		case "lnk":
			it.What, it.Path, it.Act, it.Args = "Ярлык «"+strings.TrimSuffix(winBase(x.Path), ".lnk")+"»", x.Path, "quar", map[string]string{"path": x.Path}
		case "run":
			it.What, it.Act, it.Args = "Автозапуск «"+x.Name+"»", "regoff", map[string]string{"key": x.Key, "name": x.Name}
		case "task":
			it.What, it.Act, it.Args = "Задание Windows «"+x.Name+"»", "taskoff", map[string]string{"path": x.Path, "name": x.Name}
		case "svc":
			it.What, it.Act, it.Args = "Служба «"+x.Name+"»", "svcoff", map[string]string{"name": x.Key}
		default:
			continue
		}
		out = append(out, it)
	}
	if name != "" {
		for _, root := range pl.regs {
			for _, n := range pl.keys(root) {
				nn := normName(n)
				add := func(k string) {
					out = append(out, leftItem{Kind: "reg", What: "Настройки в реестре", Path: strings.Replace(k, ":", "", 1), Sure: p.Kind != "game", Act: "regkeyoff", Args: map[string]string{"key": k}})
				}
				if nn == name {
					add(root + `\` + n)
				} else if pub != "" && nn == pub {
					for _, m := range pl.keys(root + `\` + n) {
						if normName(m) == name {
							add(root + `\` + n + `\` + m)
						}
					}
				}
			}
		}
	}
	return out
}

// ---------- хранение ----------

func (h *Hub) progsFile() string { return filepath.Join(h.dataDir, "программы.json") }

func (h *Hub) progsLoad() { // под замком
	s := &h.progs
	if s.loaded {
		return
	}
	s.loaded = true
	if b, err := os.ReadFile(h.progsFile()); err == nil {
		json.Unmarshal(b, &s.left)
	}
}

func (h *Hub) progsSave() {
	b, _ := json.MarshalIndent(h.progs.left, "", " ")
	os.WriteFile(h.progsFile(), b, 0o644)
}

// ---------- список ----------

func (h *Hub) progsScan() {
	s := &h.progs
	s.mu.Lock()
	if s.running {
		s.mu.Unlock()
		return
	}
	s.running = true
	s.mu.Unlock()
	list, err := listProgs()
	sort.SliceStable(list, func(a, b int) bool { return strings.ToLower(list[a].Name) < strings.ToLower(list[b].Name) })
	s.mu.Lock()
	old := map[string]int64{}
	for _, p := range s.list {
		old[p.Key] = p.Size
	}
	for i := range list {
		if list[i].Size == 0 {
			list[i].Size = old[list[i].Key]
		}
	}
	s.running, s.err, s.list, s.at = false, "", list, time.Now()
	if err != nil {
		s.err = err.Error()
	}
	if s.sizing {
		s.mu.Unlock()
		return
	}
	s.sizing = true
	s.mu.Unlock()
	// у многих программ размер не указан: считаем их папки, пока человек смотрит список
	for _, p := range list {
		if p.Size == 0 && p.Dir != "" && strings.Count(strings.TrimRight(p.Dir, `\`), `\`) > 1 && p.Kind != "broken" && p.Lock != "off" {
			n := treeSize(p.Dir)
			s.mu.Lock()
			for i := range s.list {
				if s.list[i].Key == p.Key {
					s.list[i].Size = n
				}
			}
			s.mu.Unlock()
		}
	}
	s.mu.Lock()
	s.sizing = false
	s.mu.Unlock()
}

// ---------- удаление ----------

func (p prog) journal() secJournal {
	j := secJournal{Key: "prog:" + p.Key, Title: "Удаление: " + p.Name, What: "Программу удаляет её собственное удаление."}
	switch {
	case p.full != "":
		j.What = "Приложение из магазина Windows."
		j.acts = []secAct{{Kind: "appxrm", Args: map[string]string{"full": p.full}}}
	case p.steam != "":
		j.What = "Игру удаляет Steam."
		j.acts = []secAct{{Kind: "steamuninst", Args: map[string]string{"id": p.steam, "key": p.reg}}}
	case p.Kind == "broken":
		j.Title, j.What = "Битая запись: "+p.Name, "Программы уже нет, убрана только запись о ней."
		j.acts = []secAct{{Kind: "regkeyoff", Args: map[string]string{"key": p.reg}}}
	default:
		j.acts = []secAct{{Kind: "proguninst", Args: map[string]string{"exe": p.exe, "args": p.args, "cwd": p.exeDir, "key": p.reg}}}
	}
	return j
}

func (h *Hub) progsRemove(keys []string) error {
	s := &h.progs
	want := map[string]bool{}
	for _, k := range keys {
		want[k] = true
	}
	s.mu.Lock()
	if len(s.picks) > 0 || s.looking {
		s.mu.Unlock()
		return fmt.Errorf("Удаление уже идёт.")
	}
	var picks []prog
	for _, p := range s.list {
		if want[p.Key] && p.Lock == "" {
			picks = append(picks, p)
		}
	}
	s.mu.Unlock()
	if len(picks) == 0 {
		return fmt.Errorf("Не выбрано ни одной программы.")
	}
	// для всех пользователей — с правами администратора; свои, из магазина и Steam — без них
	var adm, usr []secJournal
	var first, last []prog
	for _, p := range picks {
		if p.user || p.full != "" || p.steam != "" {
			usr, last = append(usr, p.journal()), append(last, p)
		} else {
			adm, first = append(adm, p.journal()), append(first, p)
		}
	}
	picks = append(first, last...)
	finish := func() { h.progsAfter(picks) }
	next := func() {
		s.mu.Lock()
		stop := s.stop
		s.mu.Unlock()
		if len(usr) == 0 || stop {
			finish()
			return
		}
		if err := h.secStart("prog", usr, "", false, finish); err != nil {
			finish()
		}
	}
	if err := h.secStart("prog", adm, "перед удалением программ", true, next); err != nil {
		return err
	}
	s.mu.Lock()
	s.picks, s.stop = picks, false
	s.mu.Unlock()
	return nil
}

// progsAfter: всё удалено (или нет) — обновляем список и ищем остатки удалённого.
func (h *Hub) progsAfter(picks []prog) {
	s := &h.progs
	s.mu.Lock()
	s.looking = true
	s.mu.Unlock()
	h.sec.mu.Lock()
	state := map[string]string{}
	for _, j := range h.sec.journal {
		state[j.Key] = j.State
	}
	h.sec.mu.Unlock()
	others, _ := listProgs()
	var gone []prog
	still := map[string]bool{}
	for _, p := range others {
		still[p.Key] = true
	}
	for _, p := range picks {
		if state["prog:"+p.Key] == "done" && (!still[p.Key] || secDemo()) && p.full == "" {
			gone = append(gone, p)
		}
	}
	var found []progLeft
	if len(gone) > 0 {
		pl := progPlaces()
		pl.env.self = append(pl.env.self, strings.ToLower(h.dir), strings.ToLower(h.dataDir))
		if secDemo() {
			var o []prog
			for _, x := range others {
				if state["prog:"+x.Key] != "done" {
					o = append(o, x)
				}
			}
			others = o
		}
		for i, p := range gone {
			if it := findLeft(p, others, pl); len(it) > 0 {
				found = append(found, progLeft{ID: fmt.Sprintf("l%d%d", time.Now().UnixNano()/1000, i), Name: p.Name, Time: time.Now().Format("02.01.2006 15:04"), Items: it})
			}
		}
	}
	h.progsScan()
	s.mu.Lock()
	h.progsLoad()
	s.left = append(found, s.left...)
	if len(s.left) > 10 {
		s.left = s.left[:10]
	}
	h.progsSave()
	s.picks, s.looking = nil, false
	s.mu.Unlock()
}

// progsClean убирает отмеченные остатки одной программы в карантин. drop — оставить всё как есть.
func (h *Hub) progsClean(id string, items []int, drop bool) error {
	s := &h.progs
	s.mu.Lock()
	h.progsLoad()
	var l *progLeft
	for i := range s.left {
		if s.left[i].ID == id {
			l = &s.left[i]
		}
	}
	if l == nil {
		s.mu.Unlock()
		return fmt.Errorf("Этих остатков уже нет в списке.")
	}
	forget := func() {
		s.mu.Lock()
		var nl []progLeft
		for _, x := range s.left {
			if x.ID != id {
				nl = append(nl, x)
			}
		}
		s.left = nl
		h.progsSave()
		s.mu.Unlock()
	}
	if drop {
		s.mu.Unlock()
		forget()
		return nil
	}
	j := secJournal{Title: "Остатки: " + l.Name}
	var names []string
	for _, i := range items {
		if i >= 0 && i < len(l.Items) {
			it := l.Items[i]
			j.acts = append(j.acts, secAct{Kind: it.Act, Args: it.Args})
			names = append(names, it.Path)
		}
	}
	s.mu.Unlock()
	if len(j.acts) == 0 {
		return fmt.Errorf("Ничего не отмечено.")
	}
	j.What = strings.Join(names, "; ")
	// сначала остановить службу и убрать запуск, папку — последней: иначе она может быть занята
	sort.SliceStable(j.acts, func(a, b int) bool { return j.acts[a].Kind != "quardir" && j.acts[b].Kind == "quardir" })
	return h.secStart("prog", []secJournal{j}, "перед уборкой остатков", true, forget)
}

func (h *Hub) progsBusy() bool {
	h.progs.mu.Lock()
	defer h.progs.mu.Unlock()
	return len(h.progs.picks) > 0 || h.progs.looking
}

func (h *Hub) progsRoutes(api func(string, func(http.ResponseWriter, *http.Request))) {
	s := &h.progs
	api("/api/progs", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		h.progsLoad()
		if s.list == nil && !s.running && s.err == "" {
			go h.progsScan()
			s.mu.Unlock()
			time.Sleep(50 * time.Millisecond)
			s.mu.Lock()
		}
		picks := []map[string]string{}
		for _, p := range s.picks {
			picks = append(picks, map[string]string{"key": "prog:" + p.Key, "name": p.Name})
		}
		v := map[string]any{"running": s.running, "sizing": s.sizing, "err": s.err, "list": append([]prog{}, s.list...), "left": append([]progLeft{}, s.left...), "picks": picks, "stop": s.stop, "looking": s.looking, "why": progLockWhy}
		s.mu.Unlock()
		for k, x := range h.secWork("prog") {
			v[k] = x
		}
		hubJSON(w, v)
	})
	api("/api/progs/refresh", func(w http.ResponseWriter, r *http.Request) { go h.progsScan(); hubJSON(w, "ok") })
	done := func(w http.ResponseWriter, err error) {
		if err != nil {
			hubErr(w, err.Error())
			return
		}
		hubJSON(w, "ok")
	}
	api("/api/progs/remove", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Keys []string }
		json.NewDecoder(r.Body).Decode(&q)
		done(w, h.progsRemove(q.Keys))
	})
	// «Дальше, не ждать» и «Остановить после этой»
	api("/api/progs/flag", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ What string }
		json.NewDecoder(r.Body).Decode(&q)
		if q.What == "stop" {
			s.mu.Lock()
			s.stop = true
			s.mu.Unlock()
		}
		h.sec.mu.Lock()
		if h.sec.fixOut != "" && h.sec.fixSrc == "prog" {
			switch q.What {
			case "skip":
				os.WriteFile(h.sec.fixProg+".дальше", nil, 0o644)
			case "stop":
				os.WriteFile(h.sec.fixProg+".стоп", nil, 0o644)
			}
		}
		h.sec.mu.Unlock()
		hubJSON(w, "ok")
	})
	api("/api/progs/clean", func(w http.ResponseWriter, r *http.Request) {
		var q struct {
			ID    string
			Items []int
			Drop  bool
		}
		json.NewDecoder(r.Body).Decode(&q)
		done(w, h.progsClean(q.ID, q.Items, q.Drop))
	})
	api("/api/progs/show", func(w http.ResponseWriter, r *http.Request) {
		var q struct {
			Key, ID string
			Item    int
		}
		json.NewDecoder(r.Body).Decode(&q)
		s.mu.Lock()
		p := ""
		for _, x := range s.list {
			if x.Key == q.Key {
				p = x.Dir
				if p == "" {
					p = x.exeDir
				}
			}
		}
		for _, l := range s.left {
			if l.ID == q.ID && q.Item >= 0 && q.Item < len(l.Items) {
				p = l.Items[q.Item].Path
			}
		}
		s.mu.Unlock()
		if p == "" {
			hubErr(w, "Папка этой программы неизвестна.")
			return
		}
		showInFolder(p)
		hubJSON(w, "ok")
	})
}
