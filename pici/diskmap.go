// Вкладка 9 «Место»: что занимает место на диске — список папок, карта, самые большие файлы, типы файлов.
// Программа только считает. Удаляет — лишь то, что выбрал человек, и только в Корзину Windows.
package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const spaceVersion = "0.1"

const (
	spBigFile = 1 << 20  // файлы от 1 МБ помним поимённо, мелкие — общим числом
	spTopFile = 50 << 20 // «Самые большие файлы»
	spKidsMax = 60       // строк внутри одной папки
	spTiles   = 26       // плиток на карте
)

// dirEnt — одна запись папки, как её отдаёт Windows (space_windows.go).
type dirEnt struct {
	name string
	size int64 // сколько занимает на диске (файл, который лежит только в облаке, — 0)
	mod  int64 // секунды Unix
	dir  bool
}

type spDisk struct {
	Root  string `json:"root"` // «C:\»
	Label string `json:"label"`
	Total int64  `json:"total"`
	Free  int64  `json:"free"`
	Flash bool   `json:"flash,omitempty"`
	real  string // настоящая папка (на Windows то же, что Root)
}

type spFile struct {
	name string
	size int64
	mod  int64
}

type spNode struct {
	id     int
	name   string
	title  string // понятное имя: «Моя папка», «Игры Steam»
	abs    string // полный путь, если папка показана не на своём месте
	parent *spNode
	kids   []*spNode
	big    []spFile
	smallN int64
	smallB int64
	files  int64 // вместе с подпапками
	size   int64
	media  int64 // из них фото, видео, музыка
	mod    int64
	denied bool
}

type spExt struct{ n, size int64 }

type spTree struct {
	disk  spDisk
	root  *spNode
	nodes []*spNode
	exts  map[string]*spExt
	at    time.Time
	secs  float64
	deny  int
	env   spEnv
}

type spaceState struct {
	mu      sync.Mutex
	trees   map[string]*spTree
	running string // корень, который сейчас считается
	stop    atomic.Bool
	files   atomic.Int64
	bytes   atomic.Int64
	used    int64
	err     string
}

// ---------- подсчёт ----------

// spScan обходит диск в несколько потоков. Ярлыки-ссылки на другие папки пропускаются, чтобы не считать дважды.
func spScan(d spDisk, env spEnv, stop *atomic.Bool, files, bytes *atomic.Int64) *spTree {
	began := time.Now()
	t := &spTree{disk: d, exts: map[string]*spExt{}, env: env}
	t.root = &spNode{name: d.Root, abs: d.Root}
	t.nodes = []*spNode{t.root}
	type job struct {
		n    *spNode
		path string
	}
	var mu sync.Mutex
	cond := sync.NewCond(&mu)
	queue := []job{{t.root, d.real}}
	active := 0
	worker := func() {
		exts := map[string]*spExt{}
		var buf []dirEnt
		mu.Lock()
		for {
			for len(queue) == 0 && active > 0 {
				cond.Wait()
			}
			if len(queue) == 0 {
				break
			}
			j := queue[len(queue)-1]
			queue = queue[:len(queue)-1]
			active++
			mu.Unlock()

			var subs []*spNode
			if !stop.Load() {
				var err error
				buf, err = listDir(j.path, buf[:0])
				if err != nil {
					j.n.denied = true
				}
				for _, e := range buf {
					if e.dir {
						subs = append(subs, &spNode{name: e.name, parent: j.n})
						continue
					}
					ext := strings.ToLower(filepath.Ext(e.name))
					x := exts[ext]
					if x == nil {
						x = &spExt{}
						exts[ext] = x
					}
					x.n++
					x.size += e.size
					j.n.files++
					j.n.size += e.size
					j.n.mod = max(j.n.mod, e.mod)
					if k := spExtKind[ext]; k == "photo" || k == "video" || k == "audio" {
						j.n.media += e.size
					}
					if e.size >= spBigFile {
						j.n.big = append(j.n.big, spFile{e.name, e.size, e.mod})
					} else {
						j.n.smallN++
						j.n.smallB += e.size
					}
					bytes.Add(e.size)
				}
				files.Add(int64(len(buf) - len(subs)))
			}

			mu.Lock()
			j.n.kids = subs
			for _, s := range subs {
				s.id = len(t.nodes)
				t.nodes = append(t.nodes, s)
				queue = append(queue, job{s, filepath.Join(j.path, s.name)})
			}
			active--
			cond.Broadcast()
		}
		for k, v := range exts {
			if x := t.exts[k]; x != nil {
				x.n += v.n
				x.size += v.size
			} else {
				t.exts[k] = v
			}
		}
		cond.Broadcast()
		mu.Unlock()
	}
	var wg sync.WaitGroup
	for i := 0; i < min(8, max(2, runtime.NumCPU())); i++ {
		wg.Add(1)
		go func() { defer wg.Done(); worker() }()
	}
	wg.Wait()
	// родитель всегда раньше детей, поэтому складываем с конца
	for i := len(t.nodes) - 1; i > 0; i-- {
		n := t.nodes[i]
		n.parent.size += n.size
		n.parent.files += n.files
		n.parent.media += n.media
		if n.files > 0 {
			n.parent.mod = max(n.parent.mod, n.mod)
		}
		if n.denied {
			t.deny++
		}
	}
	t.hoist()
	t.at, t.secs = time.Now(), time.Since(began).Seconds()
	return t
}

// hoist выносит папку пользователя и игры Steam в начало списка отдельными строками:
// иначе их пришлось бы искать внутри «Users» и «Program Files».
func (t *spTree) hoist() {
	for _, n := range t.nodes[1:] {
		if n.parent == nil || n.size == 0 {
			continue
		}
		p := t.path(n)
		title := ""
		switch {
		case strings.EqualFold(p, t.env.home):
			title = "Моя папка (" + n.name + ")"
		case strings.EqualFold(n.name, "common") && strings.EqualFold(n.parent.name, "steamapps"):
			title = "Игры Steam"
		default:
			if k := t.env.known[strings.ToLower(p)]; k != "" {
				n.title = k
			}
			continue
		}
		n.title, n.abs = title, p
		old := n.parent
		for i, k := range old.kids {
			if k == n {
				old.kids = append(old.kids[:i:i], old.kids[i+1:]...)
				break
			}
		}
		for q := old; q != nil && q != t.root; q = q.parent {
			q.size, q.files, q.media = q.size-n.size, q.files-n.files, q.media-n.media
		}
		n.parent = t.root
		t.root.kids = append(t.root.kids, n)
	}
}

// path — полный путь для показа: «C:\Users\Имя\Downloads».
func (t *spTree) path(n *spNode) string {
	if n.abs != "" {
		return n.abs
	}
	p := t.path(n.parent)
	if strings.HasSuffix(p, `\`) {
		return p + n.name
	}
	return p + `\` + n.name
}

// real — путь, по которому файл открывается (на Windows такой же, в проверке на Linux — другая папка).
func (t *spTree) real(p string) string {
	if t.disk.real == t.disk.Root {
		return p
	}
	return filepath.Join(t.disk.real, strings.ReplaceAll(strings.TrimPrefix(p, t.disk.Root), `\`, "/"))
}

func (t *spTree) node(id string) *spNode {
	i, err := strconv.Atoi(id)
	if err != nil || i < 0 || i >= len(t.nodes) || (i > 0 && t.nodes[i].parent == nil) {
		return nil
	}
	return t.nodes[i]
}

// ---------- что можно трогать, а что нет ----------

// spEnv — где на этом компьютере Windows, программы и папка пользователя.
type spEnv struct {
	win, data, home string
	prog            []string
	known           map[string]string // «Загрузки», «Документы»… — ключ в нижнем регистре
	inst            []string          // папки установленных программ (в нижнем регистре)
	self            []string          // сама «Чистка PiCi», её данные и копии
}

func under(p, dir string) bool { // p и dir в нижнем регистре
	dir = strings.TrimRight(dir, `\`)
	return dir != "" && (p == dir || strings.HasPrefix(p, dir+`\`))
}

var spSysRoot = map[string]bool{"$recycle.bin": true, "system volume information": true, "recovery": true, "boot": true, "efi": true, "perflogs": true,
	"$winreagent": true, "$windows.~bt": true, "$windows.~ws": true, "$sysreset": true, "windows.old": true, "config.msi": true, "msocache": true, "inetpub": true, "documents and settings": true,
	"bootmgr": true, "bootnxt": true, "found.000": true}

var spGameDirs = map[string]bool{"games": true, "игры": true, "epic games": true, "gog games": true, "xboxgames": true, "riot games": true, "ubisoft game launcher": true, "battle.net": true}

// rule: к какой группе относится папка или файл и почему её нельзя удалять отсюда (lock пустой — можно).
// lock: win — Windows, app — программа, set — настройки программ, self — сама «Чистка PiCi», root — общая папка.
func (e spEnv) rule(path string) (cat, lock string) {
	p := strings.ToLower(strings.TrimRight(path, `\`))
	parts := strings.Split(p, `\`)
	if len(parts) == 1 {
		return "other", "root"
	}
	top := parts[1]
	switch {
	case under(p, e.win), under(p, e.data), spSysRoot[top], strings.HasPrefix(top, "found."):
		return "sys", "win"
	case len(parts) == 2 && strings.HasSuffix(top, ".sys"), len(parts) == 2 && strings.HasPrefix(top, "dumpstack.log"):
		return "sys", "win"
	}
	for _, s := range e.self {
		if under(p, s) || under(s, p) {
			return "app", "self"
		}
	}
	for _, x := range parts[1:] {
		if x == "steamapps" || spGameDirs[x] {
			cat = "game"
		}
	}
	if cat == "game" && strings.Contains(p, `\steamapps`) {
		return "game", "app"
	}
	for _, s := range e.prog {
		if under(p, s) {
			if cat == "" {
				cat = "app"
			}
			return cat, "app"
		}
	}
	if top == "windowsapps" || top == "program files" || top == "program files (x86)" {
		return "app", "app"
	}
	home := strings.ToLower(e.home)
	users := home[:max(0, strings.LastIndex(home, `\`))]
	switch {
	case home == "" || !under(p, users):
	case p == users:
		return "other", "root"
	case p == home:
		return "other", "root"
	case under(p, home+`\appdata`), strings.HasPrefix(p, home+`\ntuser`):
		return "sys", "set"
	case !under(p, home) && !under(p, users+`\public`):
		return "other", "user"
	}
	for _, s := range e.inst {
		if under(p, s) || under(s, p) {
			if cat == "" {
				cat = "app"
			}
			return cat, "app"
		}
	}
	for k, name := range e.known {
		if under(p, k) {
			switch name {
			case "Загрузки":
				return "down", ""
			case "Изображения", "Видео", "Музыка":
				return "media", ""
			}
		}
	}
	if cat == "" {
		cat = "other"
	}
	return cat, ""
}

var spLockWhy = map[string]string{
	"win":  "Это часть Windows. Лишнее отсюда убирает Мастерская (вкладка 2).",
	"app":  "Здесь установлена программа или игра. Удаляйте её во вкладке 10 «Программы»: так не останется мусора и ошибок.",
	"set":  "Здесь настройки программ, сохранения игр и пароли браузеров. Лишнее отсюда убирает Мастерская (вкладка 2).",
	"self": "Здесь сама «Чистка PiCi» или её данные.",
	"root": "Это общая папка. Откройте её и выберите то, что внутри.",
	"user": "Это папка другого пользователя этого компьютера.",
}

func (t *spTree) ruleOf(n *spNode) (cat, lock string) {
	cat, lock = t.env.rule(t.path(n))
	if lock == "" {
		for _, k := range n.kids {
			if strings.EqualFold(k.name, "steamapps") {
				return "game", "app"
			}
		}
		if cat == "other" && n.size > 0 && n.media*10 > n.size*6 {
			cat = "media"
		}
	}
	return
}

// ---------- показ ----------

type spRow struct {
	ID    string `json:"id"`
	Kind  string `json:"kind"` // dir | file | small | rest | swap | hidden
	Name  string `json:"name"`
	Path  string `json:"path,omitempty"`
	Size  int64  `json:"size"`
	Files int64  `json:"files"`
	Mod   int64  `json:"mod,omitempty"`
	Kids  bool   `json:"kids,omitempty"`
	Cat   string `json:"cat"`
	Lock  string `json:"lock,omitempty"`
}

func (n *spNode) label() string {
	if n.title != "" {
		return n.title
	}
	return n.name
}

func (t *spTree) row(n *spNode) spRow {
	cat, lock := t.ruleOf(n)
	return spRow{ID: strconv.Itoa(n.id), Kind: "dir", Name: n.label(), Path: t.path(n), Size: n.size, Files: n.files, Mod: n.mod,
		Kids: len(n.kids)+len(n.big) > 0, Cat: cat, Lock: lock}
}

func (t *spTree) fileRow(n *spNode, f spFile) spRow {
	p := strings.TrimSuffix(t.path(n), `\`) + `\` + f.name
	cat, lock := t.env.rule(p)
	if cat == "other" {
		if k := spExtKind[strings.ToLower(filepath.Ext(f.name))]; k == "photo" || k == "video" || k == "audio" {
			cat = "media"
		}
	}
	return spRow{ID: strconv.Itoa(n.id) + "/" + f.name, Kind: "file", Name: f.name, Path: p, Size: f.size, Files: 1, Mod: f.mod, Cat: cat, Lock: lock}
}

var spSwap = map[string]bool{"pagefile.sys": true, "hiberfil.sys": true, "swapfile.sys": true}

// rows — что лежит внутри папки, от большего к меньшему.
func (t *spTree) rows(n *spNode) []spRow {
	var out []spRow
	for _, k := range n.kids {
		if k.size > 0 {
			out = append(out, t.row(k))
		}
	}
	swap := spRow{Kind: "swap", Name: "Файл подкачки и сон", Cat: "sys", Lock: "win"}
	for _, f := range n.big {
		if n == t.root && spSwap[strings.ToLower(f.name)] {
			swap.Size += f.size
			swap.Files++
			swap.Mod = max(swap.Mod, f.mod)
			continue
		}
		out = append(out, t.fileRow(n, f))
	}
	if swap.Size > 0 {
		out = append(out, swap)
	}
	if n == t.root {
		if hid := t.disk.Total - t.disk.Free - n.size; hid > 1<<30 && hid > (t.disk.Total-t.disk.Free)/100 {
			out = append(out, spRow{Kind: "hidden", Name: "Не видно без прав администратора", Size: hid, Cat: "sys", Lock: "win"})
		}
	}
	sort.SliceStable(out, func(a, b int) bool { return out[a].Size > out[b].Size })
	rest := spRow{Kind: "rest", Cat: "other"}
	if len(out) > spKidsMax {
		for _, r := range out[spKidsMax:] {
			rest.Size += r.Size
			rest.Files += r.Files
		}
		rest.Name = fmt.Sprintf("Ещё %d папок и файлов поменьше", len(out)-spKidsMax)
		out = out[:spKidsMax]
	}
	if n.smallN > 0 {
		out = append(out, spRow{Kind: "small", Name: "Мелкие файлы", Size: n.smallB, Files: n.smallN, Cat: "other"})
	}
	if rest.Size > 0 {
		out = append(out, rest)
	}
	return out
}

// tiles — плитки карты: самые большие папки раскрываются, пока плиток не станет достаточно.
func (t *spTree) tiles(n *spNode) []spRow {
	type tile struct {
		r spRow
		n *spNode
	}
	expand := func(n *spNode) []tile {
		var out []tile
		for _, r := range t.rows(n) {
			if r.Size == 0 {
				continue
			}
			var k *spNode
			if r.Kind == "dir" {
				k = t.node(r.ID)
			}
			if r.Kind == "small" || r.Kind == "rest" {
				r.Name = "Остальное в «" + n.label() + "»"
			} else if n != t.root && len([]rune(r.Name)) <= 5 {
				r.Name = n.label() + " › " + r.Name // «Изображения › 2024»: одно «2024» ни о чём не говорит
			}
			out = append(out, tile{r, k})
		}
		return out
	}
	ts := expand(n)
	total := int64(1)
	for _, x := range ts {
		total += x.r.Size
	}
	for len(ts) < spTiles {
		best := -1
		for i, x := range ts {
			if x.n == nil || len(x.n.kids)+len(x.n.big) < 2 || x.r.Lock == "win" || x.r.Size*100 < total*7 {
				continue
			}
			if best < 0 || x.r.Size > ts[best].r.Size {
				best = i
			}
		}
		if best < 0 {
			break
		}
		sub := expand(ts[best].n)
		ts = append(append(ts[:best:best], sub...), ts[best+1:]...)
	}
	var out []spRow
	rest := spRow{Kind: "rest", Name: "Мелочь", Cat: "other"}
	for _, x := range ts {
		if x.r.Size*200 < total {
			rest.Size += x.r.Size
			rest.Files += x.r.Files
			continue
		}
		out = append(out, x.r)
	}
	if rest.Size*400 > total {
		out = append(out, rest)
	}
	sort.SliceStable(out, func(a, b int) bool { return out[a].Size > out[b].Size })
	return out
}

func (t *spTree) biggest(limit int) []spRow {
	type hit struct {
		n *spNode
		f spFile
	}
	var hs []hit
	for _, n := range t.nodes {
		if n.parent == nil && n != t.root {
			continue
		}
		for _, f := range n.big {
			if f.size >= spTopFile {
				hs = append(hs, hit{n, f})
			}
		}
	}
	sort.Slice(hs, func(a, b int) bool { return hs[a].f.size > hs[b].f.size })
	out := []spRow{}
	for _, h := range hs[:min(limit, len(hs))] {
		out = append(out, t.fileRow(h.n, h.f))
	}
	return out
}

var spExtKind = map[string]string{}

var spKindNames = [][2]string{{"video", "Видео"}, {"photo", "Фото и картинки"}, {"audio", "Музыка и звук"}, {"doc", "Документы"}, {"arch", "Архивы и образы дисков"},
	{"prog", "Программы и их части"}, {"game", "Данные игр"}, {"sys", "Служебные и временные"}, {"other", "Остальные"}}

func init() {
	for k, list := range map[string]string{
		"video": "mp4 mkv avi mov wmv m4v mpg mpeg ts mts m2ts webm flv vob 3gp",
		"photo": "jpg jpeg jpe png gif bmp heic heif webp tif tiff psd cr2 cr3 nef arw dng orf rw2 raf svg ico",
		"audio": "mp3 flac wav m4a aac ogg wma opus aiff",
		"doc":   "pdf doc docx xls xlsx xlsm ppt pptx odt ods txt rtf csv djvu epub fb2 html htm md",
		"arch":  "zip rar 7z gz tar bz2 xz cab iso img vhd vhdx wim esd bak dmg",
		"prog":  "exe dll msi msix appx sys ocx jar so pyd node cat mui winmd lib pdb",
		"game":  "pak vpk ucas utoc bsa ba2 forge rpf bundle assets ress resource wad big archive ypk pck dds uasset unity3d gcf xnb scs",
		"sys":   "tmp temp log etl dmp evtx db dat edb cache old manifest",
	} {
		for _, e := range strings.Fields(list) {
			spExtKind["."+e] = k
		}
	}
}

type spType struct {
	Name string   `json:"name"`
	Kind string   `json:"kind"`
	N    int64    `json:"n"`
	Size int64    `json:"size"`
	Top  []string `json:"top"` // самые заметные расширения
}

func (t *spTree) types() []spType {
	type e struct {
		ext  string
		size int64
	}
	by, top := map[string]*spType{}, map[string][]e{}
	for ext, x := range t.exts {
		k := spExtKind[ext]
		if k == "" {
			k = "other"
		}
		if by[k] == nil {
			by[k] = &spType{Kind: k}
		}
		by[k].N += x.n
		by[k].Size += x.size
		if ext != "" {
			top[k] = append(top[k], e{ext, x.size})
		}
	}
	out := []spType{}
	for _, k := range spKindNames {
		v := by[k[0]]
		if v == nil {
			continue
		}
		v.Name = k[1]
		sort.Slice(top[k[0]], func(a, b int) bool { return top[k[0]][a].size > top[k[0]][b].size })
		for _, x := range top[k[0]][:min(5, len(top[k[0]]))] {
			v.Top = append(v.Top, x.ext)
		}
		out = append(out, *v)
	}
	sort.SliceStable(out, func(a, b int) bool { return out[a].Size > out[b].Size })
	return out
}

// ---------- в Корзину ----------

type spPick struct {
	n     *spNode
	file  string
	name  string
	path  string
	size  int64
	files int64
	inner bool // «Загрузки», «Документы»…: сама папка остаётся, в Корзину уходит то, что внутри
}

// pick находит выбранное и проверяет, что его можно убрать. mine — файлы из «Моих файлов».
func (t *spTree) pick(id string, mine []string) (spPick, error) {
	dir, file, isFile := strings.Cut(id, "/")
	n := t.node(dir)
	if n == nil {
		return spPick{}, fmt.Errorf("Этого уже нет на диске. Нажмите «Посчитать заново».")
	}
	if isFile {
		for _, f := range n.big {
			if f.name == file {
				r := t.fileRow(n, f)
				if r.Lock != "" {
					return spPick{}, fmt.Errorf("«%s» убрать отсюда нельзя. %s", f.name, spLockWhy[r.Lock])
				}
				p := spPick{n: n, file: file, name: file, path: r.Path, size: f.size, files: 1}
				return p, spMine(p.path, mine)
			}
		}
		return spPick{}, fmt.Errorf("Этого уже нет на диске. Нажмите «Посчитать заново».")
	}
	if _, lock := t.ruleOf(n); lock != "" {
		return spPick{}, fmt.Errorf("«%s» убрать отсюда нельзя. %s", n.label(), spLockWhy[lock])
	}
	// внутри обычной папки может оказаться библиотека Steam или установленная программа
	var bad string
	var walk func(x *spNode)
	walk = func(x *spNode) {
		for _, k := range x.kids {
			if bad != "" {
				return
			}
			if _, lock := t.ruleOf(k); lock != "" {
				bad = t.path(k)
				return
			}
			walk(k)
		}
	}
	walk(n)
	if bad != "" {
		return spPick{}, fmt.Errorf("Внутри есть то, что удалять отсюда нельзя: %s", bad)
	}
	p := spPick{n: n, name: n.label(), path: t.path(n), size: n.size, files: n.files}
	p.inner = t.env.known[strings.ToLower(p.path)] != ""
	return p, spMine(p.path, mine)
}

func spMine(path string, mine []string) error {
	low := strings.ToLower(path)
	for _, m := range mine {
		if under(strings.ToLower(m), low) {
			return fmt.Errorf("Здесь лежит файл из вашего списка «Мои файлы» или его копия: %s. Сначала уберите его из списка (вкладка 4).", m)
		}
	}
	return nil
}

// drop убирает из подсчёта то, что ушло в Корзину.
func (t *spTree) drop(p spPick) {
	n := p.n
	if p.file != "" {
		for i, f := range n.big {
			if f.name == p.file {
				n.big = append(n.big[:i:i], n.big[i+1:]...)
				break
			}
		}
	} else if p.inner {
		n.kids, n.big, n.smallN, n.smallB = nil, nil, 0, 0
	} else {
		for i, k := range n.parent.kids {
			if k == n {
				n.parent.kids = append(n.parent.kids[:i:i], n.parent.kids[i+1:]...)
				break
			}
		}
	}
	for q := n; q != nil; q = q.parent {
		q.size, q.files = q.size-p.size, q.files-p.files
	}
	if p.file == "" && !p.inner {
		n.parent = nil
	}
}

// spFits: поместится ли выбранное в Корзину. Чего Корзина не вместит, Windows удалила бы насовсем.
func spFits(size int64, b binInfo) error {
	switch {
	case !b.ok:
		return fmt.Errorf("На этом диске нет Корзины (так бывает у флешек), а насовсем программа ничего не удаляет. Нажмите «Показать в папке» и удалите сами.")
	case b.nuke:
		return fmt.Errorf("Корзина для этого диска выключена: Windows удалила бы файлы насовсем. Включите её: щёлкните правой кнопкой по Корзине, «Свойства».")
	case b.max > 0 && size > b.max:
		return fmt.Errorf("Выбрано %s, а Корзина этого диска вмещает %s: лишнее Windows удалила бы насовсем. Выберите часть или увеличьте Корзину: щёлкните по ней правой кнопкой, «Свойства».", humanSize(size), humanSize(b.max))
	}
	return nil
}

type binInfo struct {
	ok   bool  // у диска есть Корзина
	nuke bool  // «удалять сразу, минуя Корзину»
	max  int64 // сколько вмещает (0 — неизвестно)
	used int64
}

func (h *Hub) spMineList() []string {
	var out []string
	h.files.mu.Lock()
	defer h.files.mu.Unlock()
	for _, f := range h.files.Files {
		out = append(out, f.Path)
		for _, t := range f.Targets {
			out = append(out, t.file(f))
		}
	}
	for _, p := range h.files.Packs {
		out = append(out, p.Items...)
	}
	return out
}

func (h *Hub) spPicks(root string, ids []string) (*spTree, []spPick, error) {
	t := h.space.trees[root]
	if t == nil || len(ids) == 0 {
		return nil, nil, fmt.Errorf("Ничего не выбрано.")
	}
	mine := h.spMineList()
	var ps []spPick
	var sum int64
	for _, id := range ids {
		p, err := t.pick(id, mine)
		if err != nil {
			return nil, nil, err
		}
		ps = append(ps, p)
		sum += p.size
	}
	return t, ps, spFits(sum, recycleBin(t.disk.real))
}

func (h *Hub) spTrash(root string, ids []string) (map[string]any, error) {
	s := &h.space
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.running == root {
		return nil, fmt.Errorf("Дождитесь конца подсчёта.")
	}
	t, ps, err := h.spPicks(root, ids)
	if err != nil {
		return nil, err
	}
	var freed int64
	n := 0
	var fails []string
	for _, p := range ps {
		if p.n != t.root && p.n.parent == nil {
			continue // папка, внутри которой лежало это, уже ушла в Корзину
		}
		real := t.real(p.path)
		list := []string{real}
		if p.inner {
			list = nil
			es, err := os.ReadDir(real)
			if err != nil {
				fails = append(fails, p.name+": папка не открывается")
				continue
			}
			for _, e := range es {
				if !strings.EqualFold(e.Name(), "desktop.ini") {
					list = append(list, filepath.Join(real, e.Name()))
				}
			}
		}
		if errs := only(recycle(list, t.disk.real)); len(errs) > 0 {
			for f, e := range errs {
				fails = append(fails, filepath.Base(f)+": "+e)
				break
			}
			continue
		}
		t.drop(p)
		freed += p.size
		n++
		logLine("В КОРЗИНУ", p.path)
	}
	res := map[string]any{"n": n, "size": freed}
	if len(fails) > 0 {
		res["fail"] = "Не получилось убрать: " + strings.Join(fails, "; ") + ". Возможно, файл открыт в другой программе. Нажмите «Посчитать заново»."
	}
	return res, nil
}

// only — первое из того, что вернула функция. В ветке темы 6.2 recycle возвращает ещё и список для отмены: с этой строкой собираются обе.
func only(errs map[string]string, _ ...map[string]string) map[string]string { return errs }

// ---------- кнопки ----------

func (h *Hub) spStart(root string) error {
	s := &h.space
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.running != "" {
		if s.running == root {
			return nil
		}
		return fmt.Errorf("Ещё считается диск %s Подождите или остановите подсчёт.", s.running)
	}
	var d *spDisk
	for _, x := range spaceDisks() {
		if x.Root == root {
			d = &x
			break
		}
	}
	if d == nil {
		return fmt.Errorf("Диск %s не подключён.", root)
	}
	s.running, s.err, s.used = root, "", d.Total-d.Free
	s.stop.Store(false)
	s.files.Store(0)
	s.bytes.Store(0)
	go func() {
		env := spaceEnv()
		env.self = append(env.self, strings.ToLower(h.dir), strings.ToLower(h.dataDir))
		t := spScan(*d, env, &s.stop, &s.files, &s.bytes)
		s.mu.Lock()
		defer s.mu.Unlock()
		s.running = ""
		switch {
		case s.stop.Load():
			s.err = "Подсчёт остановлен."
		case t.root.size == 0 && t.root.denied:
			s.err = "Диск " + root + " не открывается."
		default:
			if s.trees == nil {
				s.trees = map[string]*spTree{}
			}
			s.trees[root] = t
		}
	}()
	return nil
}

func (h *Hub) spaceRoutes(api func(string, func(http.ResponseWriter, *http.Request))) {
	s := &h.space
	type req struct {
		Root, ID, What string
		IDs            []string
	}
	tree := func(path string, fn func(t *spTree, q req) (any, error)) {
		api(path, func(w http.ResponseWriter, r *http.Request) {
			var q req
			json.NewDecoder(r.Body).Decode(&q)
			s.mu.Lock()
			t := s.trees[q.Root]
			var v any
			err := fmt.Errorf("Диск ещё не посчитан.")
			if t != nil {
				v, err = fn(t, q)
			}
			s.mu.Unlock()
			if err != nil {
				hubErr(w, err.Error())
				return
			}
			hubJSON(w, v)
		})
	}
	gone := fmt.Errorf("Этой папки уже нет. Нажмите «Посчитать заново».")
	api("/api/space", func(w http.ResponseWriter, r *http.Request) {
		disks := spaceDisks()
		s.mu.Lock()
		defer s.mu.Unlock()
		done := map[string]any{}
		for k, t := range s.trees {
			done[k] = map[string]any{"at": t.at.Format("15:04"), "secs": int(t.secs + 0.5), "size": t.root.size, "files": t.root.files, "deny": t.deny, "stamp": t.at.UnixNano()}
		}
		v := map[string]any{"disks": disks, "done": done, "running": s.running, "err": s.err, "files": s.files.Load(), "why": spLockWhy}
		if s.running != "" && s.used > 0 {
			v["pct"] = min(99, s.bytes.Load()*100/s.used)
		}
		hubJSON(w, v)
	})
	api("/api/space/scan", func(w http.ResponseWriter, r *http.Request) {
		var q req
		json.NewDecoder(r.Body).Decode(&q)
		if err := h.spStart(q.Root); err != nil {
			hubErr(w, err.Error())
			return
		}
		hubJSON(w, "ok")
	})
	api("/api/space/stop", func(w http.ResponseWriter, r *http.Request) { s.stop.Store(true); hubJSON(w, "ok") })
	tree("/api/space/dir", func(t *spTree, q req) (any, error) {
		n := t.node(q.ID)
		if n == nil {
			return nil, gone
		}
		return t.rows(n), nil
	})
	tree("/api/space/map", func(t *spTree, q req) (any, error) {
		n := t.node(q.ID)
		if n == nil {
			return nil, gone
		}
		chain := []map[string]string{}
		for p := n; p != nil; p = p.parent {
			name := p.label()
			if p == t.root {
				name = "Диск " + strings.TrimRight(t.disk.Root, `\`)
			}
			chain = append([]map[string]string{{"id": strconv.Itoa(p.id), "name": name}}, chain...)
		}
		return map[string]any{"chain": chain, "tiles": t.tiles(n), "size": n.size}, nil
	})
	tree("/api/space/files", func(t *spTree, q req) (any, error) { return t.biggest(200), nil })
	tree("/api/space/types", func(t *spTree, q req) (any, error) { return t.types(), nil })
	// что именно уйдёт в Корзину — для вопроса перед удалением
	tree("/api/space/check", func(t *spTree, q req) (any, error) {
		_, ps, err := h.spPicks(q.Root, q.IDs)
		if err != nil {
			return nil, err
		}
		var size, files int64
		names := []string{}
		inner := false
		for _, p := range ps {
			size += p.size
			files += p.files
			names = append(names, p.name)
			inner = inner || p.inner
		}
		b := recycleBin(t.disk.real)
		return map[string]any{"names": names, "size": size, "files": files, "inner": inner, "push": b.max > 0 && b.used+size > b.max}, nil
	})
	api("/api/space/trash", func(w http.ResponseWriter, r *http.Request) {
		var q req
		json.NewDecoder(r.Body).Decode(&q)
		v, err := h.spTrash(q.Root, q.IDs)
		if err != nil {
			hubErr(w, err.Error())
			return
		}
		hubJSON(w, v)
	})
	tree("/api/space/show", func(t *spTree, q req) (any, error) {
		dir, file, _ := strings.Cut(q.ID, "/")
		n := t.node(dir)
		if n == nil {
			return nil, gone
		}
		p := t.path(n)
		if file != "" {
			p = strings.TrimSuffix(p, `\`) + `\` + file
		}
		p = t.real(p)
		if _, err := os.Lstat(p); err != nil {
			return nil, gone
		}
		if n == t.root && file == "" {
			openPath(p)
		} else {
			showInFolder(p)
		}
		return "ok", nil
	})
	api("/api/space/bin", func(w http.ResponseWriter, r *http.Request) { openPath("shell:RecycleBinFolder"); hubJSON(w, "ok") })
}
