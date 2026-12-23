// «Старые копии драйверов» (вкладка 6): после каждого обновления Windows оставляет прежний драйвер
// в хранилище. Программа читает .inf-файлы, узнаёт, какие драйверы работают, и предлагает убрать только
// те, которые заменены более новыми. Перед удалением копия сохраняется туда, куда укажет человек.
package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf16"
	"unicode/utf8"
)

type oldDrv struct {
	Oem   string `json:"oem"` // под каким именем драйвер знает Windows: «oem12.inf»
	Inf   string `json:"inf"` // исходное имя: «nv_dispi.inf»
	Dir   string `json:"dir"` // папка в хранилище
	Dev   string `json:"dev"`
	Prov  string `json:"prov"`
	Class string `json:"cls"`
	Ver   string `json:"ver"`
	Date  string `json:"date"`
	Size  int64  `json:"size"`
	State string `json:"state"` // used — работает, off — устройство не подключено, old — старая копия, spare — без устройства
	ext   string // у дополнений драйверов — к чему дополнение
	cls   string
	inUse bool // к нему привязано устройство, подключённое или нет
	live  bool // устройство подключено сейчас
}

type oldDrvState struct {
	mu      sync.Mutex
	running bool
	err     string
	list    []oldDrv
	at      time.Time
}

// ---------- чтение .inf ----------

func infDecode(b []byte) string {
	switch {
	case len(b) > 1 && b[0] == 0xFF && b[1] == 0xFE, len(b) > 1 && b[0] == 0xFE && b[1] == 0xFF:
		lo, hi := 0, 1
		if b[0] == 0xFE {
			lo, hi = 1, 0
		}
		u := make([]uint16, 0, len(b)/2)
		for i := 2; i+1 < len(b); i += 2 {
			u = append(u, uint16(b[i+lo])|uint16(b[i+hi])<<8)
		}
		return string(utf16.Decode(u))
	case utf8.Valid(b):
		return strings.TrimPrefix(string(b), "\ufeff")
	}
	r := make([]rune, len(b))
	for i, c := range b {
		r[i] = rune(c)
	}
	return string(r)
}

type infFile map[string][][2]string // раздел → строки «ключ = значение» (в нижнем регистре только разделы)

func parseInf(b []byte) infFile {
	f := infFile{}
	sec := ""
	for _, line := range strings.Split(infDecode(b), "\n") {
		q := false
		for i, c := range line { // комментарий — после «;», но не внутри кавычек
			if c == '"' {
				q = !q
			} else if c == ';' && !q {
				line = line[:i]
				break
			}
		}
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		if line[0] == '[' {
			if i := strings.IndexByte(line, ']'); i > 0 {
				sec = strings.ToLower(strings.TrimSpace(line[1:i]))
			}
			continue
		}
		k, v, _ := strings.Cut(line, "=")
		f[sec] = append(f[sec], [2]string{strings.TrimSpace(k), strings.TrimSpace(v)})
	}
	return f
}

func (f infFile) get(sec, key string) string {
	for _, kv := range f[sec] {
		if strings.EqualFold(strings.Trim(kv[0], `"`), key) {
			return f.text(kv[1])
		}
	}
	return ""
}

var reInfVar = regexp.MustCompile(`%([^%]+)%`)

func (f infFile) text(s string) string {
	s = reInfVar.ReplaceAllStringFunc(s, func(m string) string {
		for _, kv := range f["strings"] {
			if strings.EqualFold(strings.Trim(kv[0], `"`), m[1:len(m)-1]) {
				return strings.Trim(kv[1], `"`)
			}
		}
		return m
	})
	return strings.TrimSpace(strings.Trim(strings.TrimSpace(s), `"`))
}

// firstDevice — название первого устройства из списка внутри .inf: для драйверов, у которых устройства сейчас нет.
func (f infFile) firstDevice() string {
	for _, m := range f["manufacturer"] {
		parts := strings.Split(m[1], ",")
		base := strings.ToLower(strings.TrimSpace(strings.Trim(strings.TrimSpace(parts[0]), `"`)))
		if m[1] == "" {
			base = strings.ToLower(strings.Trim(m[0], `"%`))
		}
		secs := []string{base}
		for _, p := range parts[1:] {
			secs = append(secs, base+"."+strings.ToLower(strings.TrimSpace(p)))
		}
		for _, s := range secs {
			for _, d := range f[s] {
				if n := f.text(d[0]); n != "" && !strings.Contains(n, "%") {
					return n
				}
			}
		}
	}
	return ""
}

var reDrvVer = regexp.MustCompile(`^\s*(\d{1,2})[/-](\d{1,2})[/-](\d{4})\s*(?:,\s*([\d.]+))?`)

func readInf(b []byte) (oldDrv, bool) {
	f := parseInf(b)
	d := oldDrv{Prov: f.get("version", "provider"), cls: f.get("version", "class"), ext: strings.ToLower(f.get("version", "extensionid")), Dev: f.firstDevice()}
	m := reDrvVer.FindStringSubmatch(f.get("version", "driverver"))
	if m == nil {
		return d, false
	}
	mon, _ := strconv.Atoi(m[1])
	day, _ := strconv.Atoi(m[2])
	d.Date, d.Ver = fmt.Sprintf("%s-%02d-%02d", m[3], mon, day), m[4]
	d.Class = drvClass[strings.ToLower(d.cls)]
	if d.Class == "" {
		d.Class = "устройство"
	}
	return d, true
}

var drvClass = map[string]string{"display": "видеокарта", "media": "звук", "audioprocessingobject": "звук", "audioendpoint": "звук", "net": "сеть", "printer": "принтер", "image": "сканер или камера", "camera": "камера",
	"bluetooth": "Bluetooth", "system": "системное устройство", "usb": "USB", "usbdevice": "USB", "hidclass": "устройство ввода", "mouse": "мышь", "keyboard": "клавиатура", "monitor": "монитор", "ports": "порты",
	"hdc": "диски", "scsiadapter": "диски", "softwarecomponent": "часть драйвера", "extension": "дополнение драйвера", "firmware": "прошивка", "wpd": "телефон", "androidusbdeviceclass": "телефон",
	"biometric": "отпечаток пальца", "modem": "модем", "computeaccelerator": "ускоритель", "volume": "диски", "diskdrive": "диски", "cdrom": "дисковод"}

func verLess(a, b string) bool {
	x, y := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < len(x) || i < len(y); i++ {
		p, q := 0, 0
		if i < len(x) {
			p, _ = strconv.Atoi(x[i])
		}
		if i < len(y) {
			q, _ = strconv.Atoi(y[i])
		}
		if p != q {
			return p < q
		}
	}
	return false
}

// newerDrv — как Windows: сначала дата, потом версия.
func newerDrv(a, b oldDrv) bool {
	if a.Date != b.Date {
		return a.Date > b.Date
	}
	return verLess(b.Ver, a.Ver)
}

// classifyDrv решает, что из этого старая копия. Старая — только если ни одно устройство за ней не числится
// и рядом есть такой же драйвер (то же имя, производитель и вид) новее. Остальное не трогаем.
func classifyDrv(list []oldDrv) []oldDrv {
	fam := map[string][]int{}
	for i, d := range list {
		k := strings.ToLower(d.Inf + "|" + d.Prov + "|" + d.cls + "|" + d.ext)
		fam[k] = append(fam[k], i)
	}
	for _, ix := range fam {
		sort.Slice(ix, func(a, b int) bool { return newerDrv(list[ix[a]], list[ix[b]]) })
		name := ""
		for _, i := range ix {
			if list[i].inUse && name == "" {
				name = list[i].Dev
			}
		}
		for n, i := range ix {
			d := &list[i]
			isExt := strings.EqualFold(d.cls, "Extension")
			switch {
			case d.live, isExt && n == 0: // у дополнений Windows берёт самое новое
				d.State = "used"
			case d.inUse:
				d.State = "off"
			case n > 0 && newerDrv(list[ix[0]], *d) && !strings.EqualFold(d.cls, "Firmware"):
				d.State = "old"
			default:
				d.State = "spare"
			}
			if name != "" && !d.inUse {
				d.Dev = name
			}
			if d.Dev == "" {
				d.Dev = d.Inf
			}
		}
	}
	// рядом: одинаковые драйверы от нового к старому, сверху те, где есть что убрать
	weight := map[string]int64{}
	key := func(d oldDrv) string { return strings.ToLower(d.Inf + "|" + d.Prov + "|" + d.cls + "|" + d.ext) }
	for _, d := range list {
		if d.State == "old" {
			weight[key(d)] += d.Size + 1
		}
	}
	sort.SliceStable(list, func(a, b int) bool {
		x, y := list[a], list[b]
		kx, ky := key(x), key(y)
		if kx != ky {
			if weight[kx] != weight[ky] {
				return weight[kx] > weight[ky]
			}
			if x.Dev != y.Dev {
				return strings.ToLower(x.Dev) < strings.ToLower(y.Dev)
			}
			return kx < ky
		}
		return newerDrv(x, y)
	})
	return list
}

func treeSize(dir string) int64 {
	var n int64
	es, _ := listDir(dir, nil)
	for _, e := range es {
		if e.dir {
			n += treeSize(filepath.Join(dir, e.name))
		} else {
			n += e.size
		}
	}
	return n
}

// ---------- кнопки ----------

func (h *Hub) oldDrvScan() {
	s := &h.oldDrv
	s.mu.Lock()
	if s.running {
		s.mu.Unlock()
		return
	}
	s.running = true
	s.mu.Unlock()
	list, err := listDrivers()
	s.mu.Lock()
	s.running, s.err = false, ""
	if err != nil {
		s.err = "Не удалось прочитать список драйверов: " + err.Error()
	} else {
		s.list, s.at = classifyDrv(list), time.Now()
	}
	s.mu.Unlock()
}

// oldDrvDelete: копия в папку dir, потом удаление. Каждый драйвер — отдельная строка журнала с отменой.
func (h *Hub) oldDrvDelete(oems []string, dir string) (string, error) {
	s := &h.oldDrv
	s.mu.Lock()
	want := map[string]bool{}
	for _, o := range oems {
		want[o] = true
	}
	var pick []oldDrv
	var size int64
	for _, d := range s.list {
		if want[d.Oem] && d.State != "used" {
			pick = append(pick, d)
			size += d.Size
		}
	}
	s.mu.Unlock()
	if len(pick) == 0 {
		return "", fmt.Errorf("Не выбрано ни одного драйвера.")
	}
	if free := diskFree(dir); lowSpace(size, free) {
		return "", fmt.Errorf("В выбранном месте мало свободного: нужно %s, есть %s. Выберите другой диск или флешку.", humanSize(size), humanSize(free))
	}
	base := filepath.Join(dir, "Старые драйверы "+time.Now().Format("2006-01-02 15-04"))
	var js []secJournal
	for _, d := range pick {
		sub := fmt.Sprintf("%s %s (%s)", d.Prov, d.Ver, strings.TrimSuffix(d.Oem, ".inf"))
		js = append(js, secJournal{Title: "Старая копия драйвера: " + d.Dev, What: fmt.Sprintf("%s %s от %s. Копия: %s", d.Prov, d.Ver, ruDate(d.Date), base),
			acts: []secAct{{Kind: "drvdel", Args: map[string]string{"oem": d.Oem, "inf": d.Inf, "dir": d.Dir, "dst": filepath.Join(base, safeName(sub))}}}})
	}
	if err := h.secStart("drv", js, "перед удалением старых драйверов", true, h.oldDrvScan); err != nil {
		return "", err
	}
	return base, nil
}

func ruDate(s string) string {
	if t, err := time.Parse("2006-01-02", s); err == nil {
		return t.Format("02.01.2006")
	}
	return s
}

var reBadName = regexp.MustCompile(`[<>:"/\\|?*\x00-\x1f]+`)

func safeName(s string) string {
	return strings.Trim(reBadName.ReplaceAllString(s, " "), " .")
}

func (h *Hub) oldDrvRoutes(api func(string, func(http.ResponseWriter, *http.Request))) {
	s := &h.oldDrv
	api("/api/olddrv", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		if s.list == nil && !s.running && s.err == "" {
			go h.oldDrvScan()
			s.mu.Unlock()
			time.Sleep(50 * time.Millisecond)
			s.mu.Lock()
		}
		v := map[string]any{"running": s.running, "err": s.err, "list": s.list}
		s.mu.Unlock()
		for k, x := range h.secWork("drv") {
			v[k] = x
		}
		hubJSON(w, v)
	})
	api("/api/olddrv/refresh", func(w http.ResponseWriter, r *http.Request) { go h.oldDrvScan(); hubJSON(w, "ok") })
	api("/api/olddrv/delete", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Oems []string }
		json.NewDecoder(r.Body).Decode(&q)
		dir := browseFolder("Куда сохранить копию старых драйверов (лучше другой диск или флешка)")
		if dir == "" {
			hubJSON(w, map[string]string{"cancel": "1"})
			return
		}
		dst, err := h.oldDrvDelete(q.Oems, dir)
		if err != nil {
			hubErr(w, err.Error())
			return
		}
		v := map[string]string{"dir": dst}
		if sd := os.Getenv("SystemDrive"); sd != "" && strings.EqualFold(filepath.VolumeName(dst), sd) {
			v["note"] = "Копия ляжет на тот же диск, где Windows. Место освободится, когда вы перенесёте её на другой диск или флешку."
		}
		hubJSON(w, v)
	})
}
