// Вкладка «Безопасность»: правила осмотра. Здесь сырые сведения о компьютере превращаются
// в понятный список: что найдено, чем это может быть опасно, что делать. Красный — серьёзно,
// жёлтый — стоит проверить, зелёный — в порядке. Слова «вирус» нет: это не антивирус, а инспектор.
package main

import (
	"crypto/sha1"
	"encoding/hex"
	"fmt"
	"net"
	"regexp"
	"sort"
	"strings"
	"time"
)

// ---------- сырые сведения (как их отдаёт secAuditPS) ----------

type secSig struct {
	Path   string `json:"path"`
	Exists bool   `json:"exists"`
	Sig    string `json:"sig"`
	Signer string `json:"signer"`
	CTime  string `json:"ctime"`
	MTime  string `json:"mtime"`
}

type secDef struct {
	OK       bool     `json:"ok"`
	AM       bool     `json:"am"`
	AV       bool     `json:"av"`
	RTP      bool     `json:"rtp"`
	Tamper   bool     `json:"tamper"`
	Mode     string   `json:"mode"`
	SigAge   int      `json:"sigAge"`
	SigVer   string   `json:"sigVer"`
	Quick    string   `json:"quick"`
	Full     string   `json:"full"`
	PUA      int      `json:"pua"`
	CFA      int      `json:"cfa"`
	NetP     int      `json:"netp"`
	MAPS     int      `json:"maps"`
	ExPath   []string `json:"exPath"`
	ExProc   []string `json:"exProc"`
	ExExt    []string `json:"exExt"`
	ExHidden bool     `json:"exHidden"`
	PolOff   bool     `json:"polOff"`
	PolRtOff bool     `json:"polRtOff"`
}

type secThreat struct {
	ID     string   `json:"id"`
	Name   string   `json:"name"`
	Sev    int      `json:"sev"`
	Time   string   `json:"time"`
	Status int      `json:"status"`
	OK     bool     `json:"ok"`
	Res    []string `json:"res"`
	Proc   string   `json:"proc"`
}

type secAuto struct {
	Src    string  `json:"src"` // run | startup | task | svc
	Loc    string  `json:"loc"`
	Key    string  `json:"key"`
	Name   string  `json:"name"`
	Cmd    string  `json:"cmd"`
	File   *secSig `json:"file"`
	Target *secSig `json:"target"`
	Date   string  `json:"date"`
	Off    bool    `json:"off"`
	Extra  string  `json:"extra"`
}

type secProc struct {
	PID  int     `json:"pid"`
	Name string  `json:"name"`
	Path string  `json:"path"`
	CPU  float64 `json:"cpu"`
	GPU  int     `json:"gpu"`
	MB   int     `json:"mb"`
	File *secSig `json:"file"`
}

type secConn struct {
	PID int    `json:"pid"`
	RA  string `json:"ra"`
	RP  int    `json:"rp"`
	LP  int    `json:"lp"`
}

type secDNS struct {
	Idx     int      `json:"idx"`
	Name    string   `json:"name"`
	Servers []string `json:"servers"`
	Static  string   `json:"static"`
}

type secUser struct {
	Name    string `json:"name"`
	On      bool   `json:"on"`
	Admin   bool   `json:"admin"`
	PwdSet  string `json:"pwdSet"`
	Last    string `json:"last"`
	RID     string `json:"rid"`
	Me      bool   `json:"me"`
	Created string `json:"created"`
	Hidden  bool   `json:"hidden"`
}

type secRemote struct {
	Name  string `json:"name"`
	Where string `json:"where"` // inst | svc | proc
	Svc   string `json:"svc"`
	Extra string `json:"extra"`
}

type secExt struct {
	Br    string   `json:"br"`
	Prof  string   `json:"prof"`
	ID    string   `json:"id"`
	Name  string   `json:"name"`
	Ver   string   `json:"ver"`
	Date  string   `json:"date"`
	Perms []string `json:"perms"`
}

type secRaw struct {
	Part     string      `json:"part"`
	Admin    bool        `json:"admin"`
	Time     string      `json:"time"`
	OS       string      `json:"os"`
	Build    string      `json:"build"`
	User     string      `json:"user"`
	Def      secDef      `json:"def"`
	OtherAV  []string    `json:"otherAV"`
	Threats  []secThreat `json:"threats"`
	Auto     []secAuto   `json:"auto"`
	Winlogon struct {
		Shell     string `json:"shell"`
		Userinit  string `json:"userinit"`
		UserShell string `json:"userShell"`
	} `json:"winlogon"`
	IFEO []struct {
		Exe      string `json:"exe"`
		Debugger string `json:"debugger"`
	} `json:"ifeo"`
	AppInit   string    `json:"appinit"`
	AppInitOn int       `json:"appinitOn"`
	Procs     []secProc `json:"procs"`
	Idle      int       `json:"idle"`
	GPU       int       `json:"gpu"`
	Cores     int       `json:"cores"`
	Conns     []secConn `json:"conns"`
	Hosts     []string  `json:"hosts"`
	Proxy     struct {
		On     int    `json:"on"`
		Server string `json:"server"`
		PAC    string `json:"pac"`
	} `json:"proxy"`
	DNS   []secDNS  `json:"dns"`
	Users []secUser `json:"users"`
	RDP   bool      `json:"rdp"`
	RA    bool      `json:"ra"`
	UAC   int       `json:"uac"`
	UACP  int       `json:"uacPrompt"`
	FW    []struct {
		Name string `json:"name"`
		On   bool   `json:"on"`
	} `json:"fw"`
	Smart  string      `json:"smart"`
	WULast string      `json:"wuLast"`
	WUOff  bool        `json:"wuOff"`
	Remote []secRemote `json:"remote"`
	Ext    []secExt    `json:"ext"`
}

// ---------- находки ----------

// secAct — одно действие исправления; выполняет secFixPS.
type secAct struct {
	ID   string            `json:"id"`
	Kind string            `json:"kind"`
	Args map[string]string `json:"args"`
}

type secFind struct {
	Key    string   `json:"key"` // постоянный ключ: по нему «это моё, больше не показывать»
	Cat    string   `json:"cat"`
	Lvl    string   `json:"lvl"` // red | yellow | green
	Title  string   `json:"title"`
	Path   string   `json:"path,omitempty"`
	Facts  []string `json:"facts,omitempty"`  // что именно найдено
	Why    string   `json:"why,omitempty"`    // почему это подозрительно / чем опасно
	Advice string   `json:"advice,omitempty"` // что делать и как не допустить снова
	Fix    string   `json:"fix,omitempty"`    // надпись на кнопке «Исправить: …»
	FixDo  string   `json:"fixDo,omitempty"`  // что именно сделает исправление
	Open   string   `json:"open,omitempty"`   // кнопка «Открыть …» (настройки Windows и т.п.)
	OpenL  string   `json:"openL,omitempty"`
	NoHide bool     `json:"noHide,omitempty"` // нельзя скрыть как «моё»
	acts   []secAct
}

// secCheck — что проверяется в каждом разделе, как и зачем. Это же попадает в отчёт.
type secCheck struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Ico   string `json:"ico"`
	What  string `json:"what"`
	How   string `json:"how"`
	Why   string `json:"why"`
}

var secChecks = []secCheck{
	{ID: "def", Ico: "🛡️", Title: "Защита Windows",
		What: "Работает ли встроенный антивирус (Защитник Windows), включена ли защита в реальном времени, свежие ли базы, нет ли подозрительных исключений, когда была последняя проверка.",
		How:  "Читаю состояние Защитника у самой Windows (Get-MpComputerStatus, Get-MpPreference). Ничего не меняю и никуда не отправляю.",
		Why:  "Первое, что делает вредоносная программа, — выключает защиту или добавляет себя в исключения, чтобы антивирус её «не видел»."},
	{ID: "threat", Ico: "🦠", Title: "Находки Защитника",
		What: "Что Защитник Windows уже находил на этом компьютере и удалось ли ему это обезвредить.",
		How:  "Читаю журнал обнаружений Защитника (Get-MpThreatDetection) — тот же, что в «Безопасность Windows» → «Журнал защиты».",
		Why:  "Если Защитник что-то нашёл, но не смог удалить, угроза может оставаться на компьютере."},
	{ID: "autorun", Ico: "🚀", Title: "Автозапуск",
		What: "Всё, что запускается само при включении компьютера: записи в реестре, папка «Автозагрузка», задания Планировщика, службы сторонних программ, подмены в системных ключах.",
		How:  "Для каждой записи нахожу файл программы и проверяю его цифровую подпись, расположение и дату появления. Подсвечиваю: без подписи, недавно появившиеся, запускаемые из временных папок и AppData, а также запуск скриптов через PowerShell, mshta, wscript.",
		Why:  "Вредоносной программе важно запускаться снова после перезагрузки, поэтому почти всегда она прописывает себя в автозапуск."},
	{ID: "proc", Ico: "⚙️", Title: "Запущенные программы",
		What: "Программы, которые работают прямо сейчас: есть ли у них подпись, откуда они запущены, сильно ли нагружают процессор и видеокарту, когда вы за компьютером не работаете.",
		How:  "Смотрю список процессов, дважды с паузой 3 секунды замеряю нагрузку процессора, читаю загрузку видеокарты, проверяю подписи файлов. Отдельно ищу программы, которые притворяются системными (например svchost.exe не из папки Windows).",
		Why:  "Скрытые майнеры (программы, которые «добывают» криптовалюту за ваш счёт) грузят процессор или видеокарту, когда вы отошли. Шпионские программы часто маскируются под системные имена."},
	{ID: "net", Ico: "🌐", Title: "Сетевые подключения",
		What: "Какая программа с каким адресом в интернете сейчас соединена. Особенно — соединения на порты майнинг-пулов и выходы в интернет программ без подписи.",
		How:  "Читаю таблицу соединений Windows (Get-NetTCPConnection) и сопоставляю с программами. Адреса никуда не отправляю и не проверяю в интернете.",
		Why:  "Майнеры подключаются к «пулам» на характерные порты (3333, 4444, 5555, 7777, 14444…), шпионские программы отправляют данные своему серверу."},
	{ID: "set", Ico: "🔧", Title: "Настройки системы",
		What: "Настройки, которые часто тайком меняют: файл hosts, прокси, DNS, новые и скрытые учётные записи, контроль учётных записей (UAC), брандмауэр, обновления Windows, политики, выключающие Защитник.",
		How:  "Читаю эти настройки в реестре и у самой Windows и сравниваю с безопасными значениями по умолчанию.",
		Why:  "Через hosts, прокси и DNS вас могут незаметно перенаправлять на поддельные сайты банков и почты. Новая скрытая учётная запись администратора — это «запасной ключ» от компьютера."},
	{ID: "remote", Ico: "🖥️", Title: "Удалённый доступ",
		What: "Включён ли удалённый рабочий стол и удалённый помощник, установлены ли программы удалённого управления (AnyDesk, TeamViewer, RustDesk и другие).",
		How:  "Смотрю настройки Windows, список установленных программ, служб и запущенных процессов.",
		Why:  "Мошенники по телефону просят поставить AnyDesk или TeamViewer «для помощи» — и получают полный доступ к компьютеру и банку. Если вы такую программу не ставили или ею не пользуетесь — её лучше удалить."},
	{ID: "ext", Ico: "🧩", Title: "Расширения браузеров",
		What: "Расширения в Chrome, Edge, Яндекс.Браузере, Brave, Opera и Firefox: название, когда появились, к каким сайтам имеют доступ.",
		How:  "Читаю папки расширений браузеров на диске. В интернет не обращаюсь.",
		Why:  "Расширение с доступом «ко всем сайтам» видит всё, что вы вводите, включая пароли и данные карт. Вредоносные расширения подменяют поиск и показывают рекламу."},
	{ID: "file", Ico: "📁", Title: "Проверка папки",
		What: "Файлы в выбранной папке: программы и скрипты с двойным расширением (фото.jpg.exe), с обратными буквами в имени, без подписи, программы во временных папках.",
		How:  "Перебираю файлы папки, смотрю имена и расширения, проверяю подписи программ. Плюс Защитник Windows проверяет эту папку своей базой.",
		Why:  "Так обычно выглядят вложения из писем и «кряки»: файл притворяется фото или документом, а на деле это программа."},
}

// ---------- помощники ----------

var secNow = time.Now

// secSelfDir — папка самой программы: исключение Защитника для неё не считается подозрительным.
var secSelfDir string

func secDate(s string) time.Time {
	t, err := time.ParseInLocation("2006-01-02 15:04", s, time.Local)
	if err != nil {
		return time.Time{}
	}
	return t
}

func secRecent(s string, days int) bool {
	t := secDate(s)
	return !t.IsZero() && secNow().Sub(t) < time.Duration(days)*24*time.Hour
}

func secShortDate(s string) string {
	t := secDate(s)
	if t.IsZero() {
		return s
	}
	return t.Format("02.01.2006")
}

func secHash(parts ...string) string {
	h := sha1.Sum([]byte(strings.Join(parts, "\n")))
	return hex.EncodeToString(h[:6])
}

// secZone — в какой «неудобной» папке лежит файл: так проще объяснить, почему это странно.
func secZone(p string) (zone, why string) {
	l := strings.ToLower(strings.ReplaceAll(p, "/", `\`))
	switch {
	case l == "":
		return "", ""
	case strings.Contains(l, `\appdata\local\temp\`) || strings.Contains(l, `\windows\temp\`) || regexp.MustCompile(`^[a-z]:\\temp\\`).MatchString(l):
		return "temp", "Файл лежит во временной папке (Temp). Туда программы кладут одноразовые файлы при установке; постоянно запускаемая программа из Temp — частый признак вредоносной."
	case strings.Contains(l, `$recycle.bin`):
		return "recycle", "Файл запускается из Корзины. Нормальные программы так не делают."
	case strings.Contains(l, `\users\public\`):
		return "public", "Файл лежит в общей папке «Общие» (Public), куда может писать любой пользователь и любая программа."
	case strings.Contains(l, `\downloads\`):
		return "downloads", "Программа запускается прямо из папки «Загрузки», а не из Program Files, где живут установленные программы."
	case strings.Contains(l, `\appdata\`):
		return "appdata", "Файл лежит в папке AppData. Туда может записать любая программа без прав администратора, поэтому её любят вредоносные программы. Нормальные программы (Discord, Telegram, Zoom) там тоже живут, но они подписаны."
	case regexp.MustCompile(`^[a-z]:\\programdata\\[^\\]+$`).MatchString(l):
		return "programdata", "Программа лежит прямо в корне скрытой папки ProgramData, без своей подпапки. Нормальные программы так обычно не делают."
	}
	return "", ""
}

func secMS(s *secSig) bool {
	return s != nil && s.Sig == "Valid" && strings.Contains(strings.ToLower(s.Signer), "microsoft")
}

func secSignedOK(s *secSig) bool { return s != nil && s.Sig == "Valid" }

// secSigFact — подпись файла человеческими словами.
func secSigFact(s *secSig) string {
	if s == nil {
		return ""
	}
	if !s.Exists {
		return "Файл не найден на диске"
	}
	switch s.Sig {
	case "Valid":
		return "Подпись: " + s.Signer
	case "NotSigned":
		return "Без цифровой подписи"
	case "HashMismatch":
		return "Подпись повреждена: файл изменили после подписания"
	case "NotTrusted", "UnknownError":
		return "Подпись есть, но Windows ей не доверяет" + secIf(s.Signer != "", " ("+s.Signer+")")
	}
	return "Подпись: не удалось проверить"
}

func secIf(c bool, s string) string {
	if c {
		return s
	}
	return ""
}

const secWhySig = "Цифровая подпись — это «паспорт» программы: издатель подтверждает, что файл его и не изменён. Почти все нормальные программы подписаны. Отсутствие подписи само по себе не значит, что программа вредная (маленькие бесплатные утилиты часто без подписи), но вместе с другими признаками — повод проверить."

var secLOL = []struct {
	re  *regexp.Regexp
	why string
}{
	{regexp.MustCompile(`(?i)powershell.*\s-(e|en|enc|enco|encodedcommand)\s`), "Запускается PowerShell с зашифрованной командой (-EncodedCommand). Так прячут, что именно выполняется; нормальные программы почти никогда так не делают."},
	{regexp.MustCompile(`(?i)powershell.*(-w(indowstyle)?\s+h(idden)?|downloadstring|iex\s*\(|invoke-expression|frombase64string|net\.webclient|invoke-webrequest)`), "Запускается PowerShell со скрытым окном или скачиванием кода из интернета. Это типичный приём вредоносных программ."},
	{regexp.MustCompile(`(?i)mshta(\.exe)?["\s]+(https?:|javascript:|vbscript:)`), "Через mshta запускается код из интернета или скрипт. Это старый, но частый приём вредоносных программ."},
	{regexp.MustCompile(`(?i)regsvr32.*\/i:\s*https?:`), "regsvr32 загружает код из интернета (приём «Squiblydoo»)."},
	{regexp.MustCompile(`(?i)rundll32(\.exe)?["\s,]+.*(javascript:|https?:)`), "rundll32 запускает скрипт или адрес из интернета."},
	{regexp.MustCompile(`(?i)certutil.*-urlcache|bitsadmin.*\/transfer`), "Системная утилита используется для скачивания файлов из интернета — так вредоносные программы докачивают себя."},
	{regexp.MustCompile(`(?i)(wscript|cscript)(\.exe)?["\s].*\.(vbs|vbe|js|jse|wsf)`), "При запуске компьютера выполняется скрипт (VBS/JS). Нормальные программы почти всегда запускают обычный .exe; скрипты в автозапуске часто оставляют вредоносные программы."},
	{regexp.MustCompile(`(?i)cmd(\.exe)?["\s]+\/c.*https?:`), "Командная строка при запуске обращается к адресу в интернете."},
}

func secLOLWhy(cmd string) string {
	for _, l := range secLOL {
		if l.re.MatchString(cmd + " ") {
			return l.why
		}
	}
	return ""
}

var secMasq = map[string]string{"svchost": `\windows\system32\`, "lsass": `\windows\system32\`, "csrss": `\windows\system32\`, "winlogon": `\windows\system32\`,
	"services": `\windows\system32\`, "smss": `\windows\system32\`, "wininit": `\windows\system32\`, "taskhostw": `\windows\system32\`, "spoolsv": `\windows\system32\`,
	"conhost": `\windows\system32\`, "dllhost": `\windows\`, "rundll32": `\windows\`, "explorer": `\windows\`}

var secMinePorts = map[int]bool{3333: true, 3334: true, 3357: true, 4444: true, 5555: true, 6666: true, 7777: true, 8888: true, 9999: true, 14433: true, 14444: true, 20535: true, 45560: true, 45700: true}

var secKnownDNS = map[string]string{"8.8.8.8": "Google", "8.8.4.4": "Google", "1.1.1.1": "Cloudflare", "1.0.0.1": "Cloudflare", "9.9.9.9": "Quad9", "149.112.112.112": "Quad9",
	"208.67.222.222": "OpenDNS", "208.67.220.220": "OpenDNS", "77.88.8.8": "Яндекс", "77.88.8.1": "Яндекс", "77.88.8.88": "Яндекс (безопасный)", "77.88.8.2": "Яндекс (безопасный)",
	"94.140.14.14": "AdGuard", "94.140.15.15": "AdGuard", "76.76.2.0": "Control D", "76.76.10.0": "Control D"}

func secPrivateIP(s string) bool {
	ip := net.ParseIP(s)
	return ip != nil && (ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast())
}

var secHostsBad = regexp.MustCompile(`(?i)(google|youtube|gmail|microsoft|windowsupdate|live\.com|outlook|office|apple|icloud|facebook|instagram|vk\.com|ok\.ru|mail\.ru|yandex|ya\.ru|telegram|whatsapp|privat24|privatbank|monobank|sberbank|tinkoff|alfa|vtb|raiffeisen|oschadbank|pumb|paypal|kaspersky|eset|drweb|avast|avg|malwarebytes|bitdefender|norton|virustotal|steam|binance)`)

// ---------- главное: сырые сведения → находки ----------

func secAnalyze(r *secRaw) []secFind {
	var out []secFind
	add := func(f secFind) { out = append(out, f) }
	secDefFinds(r, add)
	secThreatFinds(r.Threats, add)
	if r.Part == "def" {
		return out
	}
	secAutoFinds(r, add)
	secProcFinds(r, add)
	secNetFinds(r, add)
	secSetFinds(r, add)
	secRemoteFinds(r, add)
	secExtFinds(r, add)
	rank := map[string]int{"red": 0, "yellow": 1, "green": 2}
	cat := map[string]int{}
	for i, c := range secChecks {
		cat[c.ID] = i
	}
	sort.SliceStable(out, func(i, j int) bool {
		if cat[out[i].Cat] != cat[out[j].Cat] {
			return cat[out[i].Cat] < cat[out[j].Cat]
		}
		return rank[out[i].Lvl] < rank[out[j].Lvl]
	})
	return out
}

func secDefFinds(r *secRaw, add func(secFind)) {
	d := r.Def
	other := strings.Join(r.OtherAV, ", ")
	switch {
	case !d.OK && other != "":
		add(secFind{Key: "def|other", Cat: "def", Lvl: "green", Title: "Компьютер защищает " + other,
			Why:    "Установлен другой антивирус, поэтому Защитник Windows отдыхает. Это нормально: два антивируса одновременно только мешают друг другу.",
			Advice: "Следите, чтобы у " + other + " не закончилась лицензия: просроченный антивирус не обновляет базы. Кнопки проверки Защитником в этом случае могут не работать."})
		return
	case !d.OK:
		add(secFind{Key: "def|none", Cat: "def", Lvl: "red", Title: "Не удалось узнать состояние Защитника Windows", NoHide: true,
			Why:    "Windows не ответила на запрос о Защитнике. Так бывает, если его службу остановили или удалили, — в том числе вредоносные программы.",
			Advice: "Откройте «Безопасность Windows» и посмотрите, что там написано. Если антивирус выключен и другого нет — компьютер без защиты.",
			Open:   "wdsec", OpenL: "Открыть «Безопасность Windows»"})
		return
	}
	if strings.Contains(strings.ToLower(d.Mode), "passive") && other != "" {
		add(secFind{Key: "def|passive", Cat: "def", Lvl: "green", Title: "Основной антивирус — " + other + ", Защитник в запасе",
			Why: "Защитник Windows работает в пассивном режиме: он не мешает основному антивирусу, но может проверять по кнопке."})
	}
	if d.PolOff || d.PolRtOff {
		f := secFind{Key: "def|policy", Cat: "def", Lvl: "red", Title: "Защитник выключен через политику Windows", NoHide: true,
			Facts:  []string{secIf(d.PolOff, "DisableAntiSpyware = 1") + secIf(d.PolOff && d.PolRtOff, ", ") + secIf(d.PolRtOff, "DisableRealtimeMonitoring = 1")},
			Why:    "В реестре стоит запрет на работу Защитника. Так делают «твикеры» и программы для ускорения игр, но так же делают и вредоносные программы, чтобы антивирус им не мешал.",
			Advice: "Если вы сами это не включали — уберите запрет. После исправления перезагрузите компьютер.",
			Fix:    "Убрать запрет", FixDo: "Удалю запрещающие значения из раздела политик Защитника (копия сохранится в журнале)."}
		if d.PolOff {
			f.acts = append(f.acts, secAct{Kind: "regoff", Args: map[string]string{"key": `HKLM:\SOFTWARE\Policies\Microsoft\Windows Defender`, "name": "DisableAntiSpyware"}})
		}
		if d.PolRtOff {
			f.acts = append(f.acts, secAct{Kind: "regoff", Args: map[string]string{"key": `HKLM:\SOFTWARE\Policies\Microsoft\Windows Defender\Real-Time Protection`, "name": "DisableRealtimeMonitoring"}})
		}
		add(f)
	}
	if !d.RTP && other == "" {
		add(secFind{Key: "def|rtp", Cat: "def", Lvl: "red", Title: "Защита в реальном времени выключена", NoHide: true,
			Why:    "Защитник не проверяет файлы в момент открытия и скачивания. Пока она выключена, вредоносная программа может запуститься без помех. Иногда её выключают, чтобы поставить игру или «кряк», и забывают включить.",
			Advice: "Включите защиту. Если она сама выключается снова — это серьёзный признак, что её выключает какая-то программа: проверьте автозапуск ниже и сделайте полную проверку.",
			Fix:    "Включить защиту", FixDo: "Включу защиту в реальном времени Защитника Windows.",
			acts: []secAct{{Kind: "rtpon"}}})
	} else if d.RTP {
		add(secFind{Key: "def|rtp", Cat: "def", Lvl: "green", Title: "Защита в реальном времени включена",
			Why: "Защитник проверяет каждый файл в момент открытия и скачивания."})
	}
	if d.SigAge > 7 {
		add(secFind{Key: "def|sig", Cat: "def", Lvl: "yellow", Title: fmt.Sprintf("Базы Защитника не обновлялись %d дн.", d.SigAge),
			Facts:  []string{"Версия баз: " + d.SigVer},
			Why:    "Каждый день появляются новые вредоносные программы. Со старыми базами Защитник их не узнаёт. Обычно базы обновляются сами через Windows Update.",
			Advice: "Обновите базы. Если они перестали обновляться сами — проверьте, работает ли Windows Update.",
			Fix:    "Обновить базы", FixDo: "Попрошу Защитник Windows скачать свежие базы с сайта Microsoft (это делает сама Windows).",
			acts: []secAct{{Kind: "sigupd"}}})
	} else if d.SigAge >= 0 {
		add(secFind{Key: "def|sig", Cat: "def", Lvl: "green", Title: "Базы Защитника свежие", Facts: []string{"Версия баз: " + d.SigVer}})
	}
	if !d.Tamper {
		add(secFind{Key: "def|tamper", Cat: "def", Lvl: "yellow", Title: "«Защита от подделки» выключена",
			Why:    "Эта функция не даёт программам тайком выключить Защитник. Без неё вредоносной программе проще его отключить.",
			Advice: "Включите её вручную: «Безопасность Windows» → «Защита от вирусов и угроз» → «Управление настройками» → «Защита от подделки». Программно её включить нельзя — так задумано Microsoft.",
			Open:   "wdsettings", OpenL: "Открыть настройки защиты"})
	}
	if d.ExHidden {
		add(secFind{Key: "def|exhidden", Cat: "def", Lvl: "yellow", Title: "Исключения Защитника не проверены", NoHide: true,
			Why:    "Список исключений Windows показывает только с правами администратора. Вредоносные программы часто добавляют себя в исключения.",
			Advice: "Нажмите «Проверить с правами администратора» вверху страницы."})
	}
	type ex struct{ t, v string }
	var exs []ex
	for _, v := range d.ExPath {
		exs = append(exs, ex{"path", v})
	}
	for _, v := range d.ExProc {
		exs = append(exs, ex{"proc", v})
	}
	for _, v := range d.ExExt {
		exs = append(exs, ex{"ext", v})
	}
	for _, e := range exs {
		if d := strings.ToLower(strings.TrimRight(secSelfDir, `\`)); d != "" && e.t == "path" && strings.HasPrefix(strings.ToLower(e.v), d) {
			add(secFind{Key: "excl|self", Cat: "def", Lvl: "green", Title: "Исключение Защитника: папка самой программы «Чистка PiCi»", Path: e.v,
				Why: "Это исключение для папки, из которой запущена эта программа. Его добавляют, если Защитник по ошибке убирал её файл."})
			continue
		}
		lvl, why := secExclRisk(e.t, e.v)
		what := map[string]string{"path": "Папка или файл", "proc": "Программа", "ext": "Тип файлов"}[e.t]
		add(secFind{Key: "excl|" + e.t + "|" + strings.ToLower(e.v), Cat: "def", Lvl: lvl, Title: "Исключение Защитника: " + e.v, Path: secIf(e.t != "ext", e.v),
			Facts:  []string{what + ", которые Защитник не проверяет"},
			Why:    why,
			Advice: "Если вы не добавляли это исключение сами (или его не просила добавить знакомая вам программа) — уберите его. Исключения стоит держать только для конкретных папок известных программ.",
			Fix:    "Убрать исключение", FixDo: "Уберу «" + e.v + "» из исключений Защитника. Если оно окажется нужным, вернуть его можно вручную: «Безопасность Windows» → «Защита от вирусов и угроз» → «Исключения».",
			acts: []secAct{{Kind: "exclrm", Args: map[string]string{"type": e.t, "value": e.v}}}})
	}
	if len(exs) == 0 && !d.ExHidden {
		add(secFind{Key: "def|noexcl", Cat: "def", Lvl: "green", Title: "Исключений в Защитнике нет", Why: "Защитник проверяет все папки и программы."})
	}
	if d.Full == "" && d.Quick == "" {
		add(secFind{Key: "def|scan", Cat: "def", Lvl: "yellow", Title: "Проверок Защитником ещё не было",
			Advice: "Запустите быструю проверку кнопкой в разделе «Проверка Защитником Windows». Полную проверку достаточно делать раз в месяц или при подозрениях."})
	} else {
		f := secFind{Key: "def|scan", Cat: "def", Lvl: "green", Title: "Последние проверки Защитником"}
		if d.Quick != "" {
			f.Facts = append(f.Facts, "Быстрая: "+secShortDate(d.Quick))
		}
		if d.Full != "" {
			f.Facts = append(f.Facts, "Полная: "+secShortDate(d.Full))
		} else {
			f.Facts = append(f.Facts, "Полной проверки ещё не было")
		}
		add(f)
	}
}

func secExclRisk(t, v string) (string, string) {
	l := strings.ToLower(strings.TrimRight(v, `\`))
	switch t {
	case "ext":
		if regexp.MustCompile(`^\.?(exe|dll|scr|com|bat|cmd|ps1|vbs|js|msi|hta)$`).MatchString(l) {
			return "red", "Защитник не проверяет вообще все файлы типа «" + v + "». Это программы и скрипты — ровно то, чем бывают вредоносные файлы. Такое исключение почти всегда добавляет вредоносная программа."
		}
		return "yellow", "Защитник не проверяет файлы этого типа."
	case "proc":
		if regexp.MustCompile(`(?i)(powershell|cmd|wscript|cscript|mshta|rundll32|regsvr32|explorer|svchost)\.exe$`).MatchString(l) {
			return "red", "Из проверки исключена системная программа, через которую обычно запускаются вредоносные скрипты. Всё, что она делает, Защитник не видит."
		}
	}
	if regexp.MustCompile(`^[a-z]:$`).MatchString(l) || l == `c:\users` || regexp.MustCompile(`^[a-z]:\\users\\[^\\]+$`).MatchString(l) || l == `%userprofile%` {
		return "red", "Из проверки исключён целый диск или вся папка пользователя. Защитник фактически ничего не проверяет. Такое исключение почти всегда добавляет вредоносная программа."
	}
	if z, _ := secZone(l + `\x`); z == "temp" || z == "public" || z == "downloads" || z == "recycle" || regexp.MustCompile(`\\appdata(\\(roaming|local))?$`).MatchString(l) || strings.HasSuffix(l, `\temp`) || strings.HasSuffix(l, `\programdata`) {
		return "red", "Из проверки исключена папка, куда любая программа может записать файлы (Temp, AppData, Загрузки, ProgramData). Вредоносные программы любят прятаться именно там и добавляют такие исключения."
	}
	return "yellow", "Защитник не проверяет это место. Исключения иногда добавляют сами программы (игры, средства разработки), но так же делают и вредоносные."
}

func secThreatFinds(ts []secThreat, add func(secFind)) {
	if len(ts) == 0 {
		add(secFind{Key: "thr|none", Cat: "threat", Lvl: "green", Title: "Защитник ничего не находил", Why: "В журнале обнаружений Защитника записей нет."})
		return
	}
	stTxt := map[int]string{1: "обнаружено", 2: "вылечено", 3: "в карантине", 4: "удалено", 5: "разрешено пользователем", 6: "заблокировано",
		102: "не удалось поместить в карантин", 103: "не удалось удалить", 104: "не удалось разрешить", 105: "брошено", 107: "не удалось заблокировать"}
	sev := map[int]string{1: "низкая", 2: "средняя", 4: "высокая", 5: "серьёзная"}
	for _, t := range ts {
		lvl := "yellow"
		active := t.Status == 1 || t.Status >= 100 || !t.OK
		if active {
			lvl = "red"
		}
		if t.Status == 5 {
			lvl = "yellow"
		}
		name := t.Name
		if name == "" {
			name = "угроза " + t.ID
		}
		f := secFind{Key: "thr|" + t.ID + "|" + t.Time, Cat: "threat", Lvl: lvl, Title: name, NoHide: true,
			Facts: []string{"Найдено: " + secShortDate(t.Time), "Состояние: " + stTxt[t.Status] + secIf(sev[t.Sev] != "", ", опасность: "+sev[t.Sev])},
			Open:  "wdhistory", OpenL: "Журнал защиты"}
		for _, r := range t.Res {
			f.Facts = append(f.Facts, strings.TrimPrefix(strings.TrimPrefix(r, "file:_"), "containerfile:_"))
		}
		self := false
		for _, r := range t.Res {
			if strings.HasSuffix(strings.ToLower(r), `\чистка pici.exe`) {
				self = true
			}
		}
		if self {
			f.Lvl = "green"
			f.Why = "Это сама программа «Чистка PiCi». Окончание «!ml» значит, что Защитник не узнал файл по базе, а заподозрил по общим признакам («машинное обучение»): новая, никем не подписанная программа, которая запускает PowerShell и меняет настройки Windows. Для самодельных программ это частая ложная тревога."
			f.Advice = "Ничего делать не нужно: эта копия уже в карантине, а работающая программа — другая копия. Чтобы такое не повторялось, добавьте папку программы в исключения Защитника (это исключение осмотр покажет зелёным)."
			add(f)
			continue
		}
		if strings.HasSuffix(strings.ToLower(name), "!ml") {
			f.Why = "Окончание «!ml» значит, что Защитник не узнал файл по базе, а заподозрил по общим признакам (машинное обучение). Так бывают и ложные тревоги на новые неподписанные программы, и настоящие новые угрозы. "
		} else if strings.HasPrefix(strings.ToLower(name), "virtool:") || strings.Contains(strings.ToLower(name), "hacktool") {
			f.Why = "Это «инструмент для взлома» — часто так Защитник называет активаторы Windows и кряки игр. Сами они могут быть безвредны, но в такие сборки нередко вшивают вредоносные программы."
		} else if strings.HasPrefix(strings.ToLower(name), "pua:") || strings.HasPrefix(strings.ToLower(name), "program:") {
			f.Why = "Нежелательная программа: реклама, навязанные тулбары, «оптимизаторы». Не вирус, но мешает и следит."
		} else if strings.Contains(name, "EICAR") {
			f.Why = "Это безвредный тестовый файл EICAR: им проверяют, что антивирус срабатывает."
		} else {
			f.Why = "Защитник Windows опознал этот файл по своей базе как вредоносный."
		}
		if active {
			f.Advice = "Защитник нашёл угрозу, но не смог её обезвредить. Запустите полную проверку, а если не поможет — автономную проверку (она идёт до загрузки Windows). Затем посмотрите автозапуск ниже."
		} else if t.Status == 5 {
			f.Advice = "Вы (или кто-то за компьютером) разрешили эту находку. Если не уверены, что это — отмените разрешение в «Журнале защиты»."
		} else {
			f.Advice = "Защитник уже обезвредил это. Если находка повторяется — значит, источник остаётся: посмотрите автозапуск, расширения браузера и откуда вы скачивали файлы."
		}
		add(f)
	}
}

func secAutoFinds(r *secRaw, add func(secFind)) {
	green := 0
	var greenFacts []string
	for _, a := range r.Auto {
		if a.Off {
			continue
		}
		file := a.File
		tgt := a.Target
		check := file
		// у скриптов и rundll32 важнее сам скрипт/библиотека, а не системная программа-запускатель
		if tgt != nil && (secMS(file) || file == nil) {
			check = tgt
		}
		cp := ""
		if check != nil {
			cp = check.Path
		}
		zone, zwhy := secZone(cp)
		lol := secLOLWhy(a.Cmd)
		lvl, why := "green", ""
		switch {
		case lol != "":
			lvl, why = "red", lol
		case check != nil && check.Sig == "HashMismatch":
			lvl, why = "red", "Подпись файла повреждена: его изменили после того, как издатель подписал. Так бывает, когда вредоносная программа «вшивается» в нормальную."
		case check != nil && check.Exists && !secSignedOK(check) && zone != "":
			lvl, why = "red", zwhy+" И у файла нет действительной подписи. "+secWhySig
		case check != nil && !check.Exists:
			lvl, why = "yellow", "Запись автозапуска есть, а файла уже нет. Обычно это хвост от удалённой программы — безвредно, но лишнее. Иногда так выглядит заготовка вредоносной программы, которая докачает себя позже."
		case check != nil && !secSignedOK(check):
			lvl, why = "yellow", secWhySig
		case zone == "temp" || zone == "recycle" || zone == "public":
			lvl, why = "yellow", zwhy
		case check != nil && !secMS(check) && (secRecent(check.CTime, 14) || secRecent(a.Date, 14)):
			lvl, why = "yellow", "Появилось в автозапуске за последние две недели. Если вы в это время ничего не устанавливали — стоит разобраться, что это."
		}
		if lvl == "green" && !(check != nil && !secMS(check) && (secRecent(check.CTime, 14) || secRecent(a.Date, 14))) {
			green++
			if len(greenFacts) < 60 {
				who := ""
				if check != nil && check.Signer != "" {
					who = " — " + check.Signer
				}
				greenFacts = append(greenFacts, a.Name+who+" ("+a.Loc+")")
			}
			continue
		}
		f := secFind{Key: "auto|" + a.Src + "|" + strings.ToLower(a.Key) + "|" + strings.ToLower(a.Name), Cat: "autorun", Lvl: lvl, Path: secIf(cp != "", cp),
			Title: a.Name, Why: why}
		f.Facts = append(f.Facts, "Где прописано: "+a.Loc+secIf(a.Src == "task" && a.Key != `\`, " "+a.Key))
		f.Facts = append(f.Facts, "Команда: "+a.Cmd)
		if s := secSigFact(check); s != "" {
			f.Facts = append(f.Facts, s)
		}
		if check != nil && check.CTime != "" && !secMS(check) {
			f.Facts = append(f.Facts, "Файл появился: "+secShortDate(check.CTime))
		}
		if a.Date != "" && a.Src == "task" {
			f.Facts = append(f.Facts, "Задание создано: "+secShortDate(a.Date))
		}
		if a.Src == "task" && a.Extra != "" {
			f.Facts = append(f.Facts, "Автор задания: "+a.Extra)
		}
		quarFile := lvl == "red" && check != nil && check.Exists && zone != "" && !secMS(check)
		switch a.Src {
		case "run":
			f.Fix, f.FixDo = "Убрать из автозапуска", "Удалю эту запись из автозапуска в реестре (копия сохранится в журнале, вернуть можно кнопкой «Отменить»)."
			f.acts = []secAct{{Kind: "regoff", Args: map[string]string{"key": a.Key, "name": a.Name}}}
		case "startup":
			f.Fix, f.FixDo = "Убрать из автозагрузки", "Перенесу ярлык из папки «Автозагрузка» в карантин программы (не удалю, можно вернуть)."
			f.acts = []secAct{{Kind: "quar", Args: map[string]string{"path": a.Key}}}
		case "task":
			f.Fix, f.FixDo = "Отключить задание", "Отключу это задание в Планировщике (не удалю, можно включить обратно)."
			f.acts = []secAct{{Kind: "taskoff", Args: map[string]string{"path": a.Key, "name": a.Name}}}
		case "svc":
			f.Title = "Служба: " + a.Name
			f.Fix, f.FixDo = "Отключить службу", "Остановлю службу и поставлю ей тип запуска «Отключена» (не удалю, можно вернуть)."
			f.acts = []secAct{{Kind: "svcoff", Args: map[string]string{"name": a.Key}}}
		}
		if quarFile && a.Src != "startup" {
			f.FixDo += " Сам файл программы перенесу в карантин: он не сможет запуститься, но ничего не удаляется."
			f.acts = append(f.acts, secAct{Kind: "quar", Args: map[string]string{"path": check.Path}})
		}
		if lvl == "red" {
			f.Advice = "Если вы не знаете эту программу — уберите её из автозапуска (кнопка ниже), перезагрузите компьютер и сделайте полную проверку Защитником. Чтобы не повторилось: не запускайте файлы из писем и мессенджеров, не ставьте «кряки» и программы с непроверенных сайтов."
		} else {
			f.Advice = "Если узнаёте программу и пользуетесь ею — нажмите «Это моё», и она больше не будет показываться. Если не узнаёте — уберите из автозапуска: ничего не сломается, а вернуть можно в журнале."
		}
		add(f)
	}
	// подмены в системных ключах
	wl := r.Winlogon
	if wl.Shell != "" && !strings.EqualFold(strings.TrimSpace(wl.Shell), "explorer.exe") {
		add(secFind{Key: "auto|winlogon|shell|" + strings.ToLower(wl.Shell), Cat: "autorun", Lvl: "red", Title: "Подменена оболочка Windows (Winlogon Shell)",
			Facts:  []string{"Сейчас: " + wl.Shell, "Должно быть: explorer.exe"},
			Why:    "Вместо обычного рабочего стола (explorer.exe) при входе запускается что-то ещё. Это старый приём вредоносных программ, чтобы запускаться раньше всех.",
			Advice: "Верните значение по умолчанию. После этого перезагрузите компьютер и сделайте полную проверку.",
			Fix:    "Вернуть explorer.exe", FixDo: "Запишу в реестр стандартное значение explorer.exe (старое сохранится в журнале).",
			acts: []secAct{{Kind: "regval", Args: map[string]string{"key": `HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon`, "name": "Shell", "type": "String", "data": "explorer.exe"}}}})
	}
	if wl.UserShell != "" {
		add(secFind{Key: "auto|winlogon|ushell|" + strings.ToLower(wl.UserShell), Cat: "autorun", Lvl: "red", Title: "Своя оболочка Windows для этого пользователя",
			Facts:  []string{"HKCU Winlogon Shell: " + wl.UserShell},
			Why:    "При входе этого пользователя запускается не обычный рабочий стол, а указанная программа. Нормальные программы так не делают.",
			Advice: "Уберите эту запись, если вы не настраивали её сами (например, для киоска).",
			Fix:    "Убрать запись", FixDo: "Удалю значение Shell из раздела пользователя (копия в журнале).",
			acts: []secAct{{Kind: "regoff", Args: map[string]string{"key": `HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Winlogon`, "name": "Shell"}}}})
	}
	ui := strings.ToLower(strings.TrimRight(strings.TrimSpace(wl.Userinit), ","))
	if ui != "" && !regexp.MustCompile(`^[a-z]:\\windows\\system32\\userinit\.exe$`).MatchString(ui) {
		add(secFind{Key: "auto|winlogon|userinit|" + ui, Cat: "autorun", Lvl: "red", Title: "Изменён запуск при входе (Winlogon Userinit)",
			Facts:  []string{"Сейчас: " + wl.Userinit, `Должно быть: C:\Windows\system32\userinit.exe,`},
			Why:    "К стандартной программе входа в Windows дописана ещё одна. Так вредоносные программы запускаются при каждом входе.",
			Advice: "Верните стандартное значение и сделайте полную проверку.",
			Fix:    "Вернуть стандартное", FixDo: "Запишу стандартное значение userinit.exe (старое сохранится в журнале).",
			acts: []secAct{{Kind: "regval", Args: map[string]string{"key": `HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon`, "name": "Userinit", "type": "String", "data": `C:\Windows\system32\userinit.exe,`}}}})
	}
	for _, x := range r.IFEO {
		lvl := "red"
		if regexp.MustCompile(`(?i)vsjitdebugger|windbg|procexp|systemexplorer`).MatchString(x.Debugger) {
			lvl = "yellow"
		}
		add(secFind{Key: "auto|ifeo|" + strings.ToLower(x.Exe), Cat: "autorun", Lvl: lvl, Title: "Перехват запуска " + x.Exe,
			Facts:  []string{"Вместо " + x.Exe + " запускается: " + x.Debugger},
			Why:    "Через раздел реестра «Image File Execution Options» можно сделать так, что при запуске одной программы запускается другая. Так вредоносные программы не дают открыть антивирус или Диспетчер задач. Программисты используют это для отладки, а Process Explorer — чтобы заменить Диспетчер задач.",
			Advice: "Если вы не ставили Process Explorer и не занимаетесь программированием — уберите перехват.",
			Fix:    "Убрать перехват", FixDo: "Удалю значение Debugger для " + x.Exe + " (копия в журнале).",
			acts: []secAct{{Kind: "regoff", Args: map[string]string{"key": `HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\` + x.Exe, "name": "Debugger"}}}})
	}
	if strings.TrimSpace(r.AppInit) != "" && r.AppInitOn == 1 {
		add(secFind{Key: "auto|appinit|" + strings.ToLower(r.AppInit), Cat: "autorun", Lvl: "red", Title: "Библиотека подгружается во все программы (AppInit_DLLs)",
			Facts:  []string{"AppInit_DLLs: " + r.AppInit},
			Why:    "Указанная библиотека загружается в каждую программу с окнами. Сейчас этим почти не пользуются нормальные программы, зато пользуются шпионские.",
			Advice: "Выключите подгрузку и сделайте полную проверку.",
			Fix:    "Выключить подгрузку", FixDo: "Поставлю LoadAppInit_DLLs = 0 (старое значение сохранится в журнале).",
			acts: []secAct{{Kind: "regval", Args: map[string]string{"key": `HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Windows`, "name": "LoadAppInit_DLLs", "type": "DWord", "data": "0"}}}})
	}
	if green > 0 {
		add(secFind{Key: "auto|green", Cat: "autorun", Lvl: "green", Title: fmt.Sprintf("Остальное в автозапуске подписано известными издателями: %d", green), Facts: greenFacts,
			Why: "У этих программ есть действительная цифровая подпись, и они запускаются из обычных мест. Если какая-то вам не нужна при старте — её можно отключить в Оптимизаторе (вкладка 3)."})
	}
}

func secProcFinds(r *secRaw, add func(secFind)) {
	idle := r.Idle >= 120
	type grp struct {
		p      secProc
		n      int
		cpu    float64
		gpu    int
		pids   []string
		pidOne int
	}
	byPath := map[string]*grp{}
	var order []string
	for _, p := range r.Procs {
		k := strings.ToLower(p.Path)
		if k == "" {
			k = "name:" + strings.ToLower(p.Name)
		}
		g := byPath[k]
		if g == nil {
			g = &grp{p: p, pidOne: p.PID}
			byPath[k] = g
			order = append(order, k)
		}
		g.n++
		g.cpu += p.CPU
		g.gpu += p.GPU
		if len(g.pids) < 8 {
			g.pids = append(g.pids, fmt.Sprint(p.PID))
		}
	}
	ok := 0
	for _, k := range order {
		g := byPath[k]
		p := g.p
		name := strings.ToLower(p.Name)
		path := strings.ToLower(p.Path)
		zone, zwhy := secZone(p.Path)
		lvl, why := "", ""
		if want, isSys := secMasq[name]; isSys && p.Path != "" && !strings.Contains(path, want) && !(name == "explorer" && strings.HasSuffix(path, `\windows\explorer.exe`)) {
			lvl, why = "red", "Программа называется как системная ("+p.Name+".exe), но запущена не из папки Windows. Так маскируются вредоносные программы, чтобы их не замечали в Диспетчере задач."
		} else if p.File != nil && p.File.Sig == "HashMismatch" {
			lvl, why = "red", "Подпись файла повреждена: его изменили после подписания."
		} else if p.File != nil && p.File.Exists && !secSignedOK(p.File) && zone != "" {
			lvl, why = "red", zwhy+" И у программы нет действительной подписи. "+secWhySig
		} else if idle && (g.cpu >= 25 || g.gpu >= 40) && !secMS(p.File) && p.Path != "" {
			lvl = "yellow"
			if p.File != nil && !secSignedOK(p.File) {
				lvl = "red"
			}
			why = fmt.Sprintf("Вы не трогали компьютер %d мин., а программа нагружает %s. Так ведут себя скрытые майнеры: они работают, когда вы отошли. Но это может быть и нормальная работа: обновление игры, архиватор, видеоредактор, антивирус.", r.Idle/60, secLoad(g.cpu, g.gpu))
		} else if p.File != nil && p.File.Exists && !secSignedOK(p.File) {
			lvl, why = "yellow", secWhySig
		}
		if lvl == "" {
			ok++
			continue
		}
		f := secFind{Key: "proc|" + path, Cat: "proc", Lvl: lvl, Title: p.Name + ".exe", Path: p.Path, Why: why}
		if p.Path == "" {
			f.Key = "proc|name:" + name
		}
		if s := secSigFact(p.File); s != "" {
			f.Facts = append(f.Facts, s)
		}
		if g.cpu > 0.5 || g.gpu > 0 {
			f.Facts = append(f.Facts, "Нагрузка сейчас: "+secLoad(g.cpu, g.gpu))
		}
		f.Facts = append(f.Facts, fmt.Sprintf("Память: %d МБ, процессов: %d", p.MB, g.n))
		if p.File != nil && p.File.CTime != "" {
			f.Facts = append(f.Facts, "Файл появился: "+secShortDate(p.File.CTime))
		}
		if p.Path != "" && !secMS(p.File) && !strings.Contains(path, `\windows\system32\`) {
			f.Fix, f.FixDo = "Остановить и в карантин", "Остановлю программу и перенесу её файл в карантин (не удалю, вернуть можно в журнале). Если она прописана в автозапуске — уберите и запись ниже."
			f.acts = []secAct{{Kind: "procstop", Args: map[string]string{"pid": fmt.Sprint(g.pidOne), "path": p.Path}}, {Kind: "quar", Args: map[string]string{"path": p.Path}}}
		}
		if lvl == "red" {
			f.Advice = "Если вы не знаете эту программу — остановите её и перенесите в карантин, затем сделайте полную проверку Защитником и посмотрите автозапуск."
		} else {
			f.Advice = "Если это ваша программа (игра, лаунчер, утилита) — нажмите «Это моё». Если не узнаёте — найдите название в интернете с телефона или перенесите в карантин."
		}
		add(f)
	}
	if r.GPU >= 50 && idle {
		add(secFind{Key: "proc|gpuidle", Cat: "proc", Lvl: "yellow", Title: fmt.Sprintf("Видеокарта загружена на %d%%, хотя компьютер простаивает", r.GPU), NoHide: true,
			Why:    "Без игр и видео видеокарта должна отдыхать. Постоянная нагрузка в простое — главный признак скрытого майнера на видеокарте.",
			Advice: "Посмотрите в списке выше, какая программа грузит видеокарту. Также откройте Диспетчер задач → вкладка «Процессы» → столбец «Графический процессор»."})
	}
	if ok > 0 {
		add(secFind{Key: "proc|green", Cat: "proc", Lvl: "green", Title: fmt.Sprintf("Остальные программы (%d) — системные или подписанные", ok),
			Why: secIf(!r.Admin, "Без прав администратора Windows не показывает путь к части системных процессов, поэтому они проверены не все. ") + secIf(idle, "Сильной нагрузки в простое не замечено.")})
	}
}

func secLoad(cpu float64, gpu int) string {
	var s []string
	if cpu > 0.5 {
		s = append(s, fmt.Sprintf("процессор %.0f%%", cpu))
	}
	if gpu > 0 {
		s = append(s, fmt.Sprintf("видеокарту %d%%", gpu))
	}
	if len(s) == 0 {
		return "почти не нагружает"
	}
	return strings.Join(s, " и ")
}

func secNetFinds(r *secRaw, add func(secFind)) {
	procs := map[int]secProc{}
	for _, p := range r.Procs {
		procs[p.PID] = p
	}
	type grp struct {
		p     secProc
		addrs map[string]bool
		ports map[int]bool
		mine  []string
	}
	m := map[string]*grp{}
	var order []string
	for _, c := range r.Conns {
		if secPrivateIP(c.RA) {
			continue
		}
		p, ok := procs[c.PID]
		if !ok {
			p = secProc{PID: c.PID, Name: fmt.Sprintf("процесс %d", c.PID)}
		}
		k := strings.ToLower(p.Path)
		if k == "" {
			k = "name:" + strings.ToLower(p.Name)
		}
		g := m[k]
		if g == nil {
			g = &grp{p: p, addrs: map[string]bool{}, ports: map[int]bool{}}
			m[k] = g
			order = append(order, k)
		}
		g.addrs[fmt.Sprintf("%s:%d", c.RA, c.RP)] = true
		g.ports[c.RP] = true
		if secMinePorts[c.RP] {
			g.mine = append(g.mine, fmt.Sprintf("%s:%d", c.RA, c.RP))
		}
	}
	var greenFacts []string
	for _, k := range order {
		g := m[k]
		p := g.p
		addrs := make([]string, 0, len(g.addrs))
		for a := range g.addrs {
			addrs = append(addrs, a)
		}
		sort.Strings(addrs)
		short := addrs
		if len(short) > 6 {
			short = append(append([]string{}, short[:6]...), fmt.Sprintf("и ещё %d", len(addrs)-6))
		}
		name := p.Name + secIf(p.Path != "", ".exe")
		switch {
		case len(g.mine) > 0:
			lvl := "yellow"
			if p.File != nil && !secSignedOK(p.File) || p.Path == "" {
				lvl = "red"
			}
			add(secFind{Key: "net|mine|" + k, Cat: "net", Lvl: lvl, Title: name + " подключён к порту майнинг-пула", Path: p.Path,
				Facts:  append([]string{"Соединения: " + strings.Join(g.mine, ", "), secSigFact(p.File)}, ""),
				Why:    "Порты 3333, 4444, 5555, 7777, 14444 и подобные — стандартные для пулов, где «добывают» криптовалюту. Если вы сами не майните, это признак скрытого майнера. Иногда эти порты используют и обычные программы, поэтому смотрите на подпись и название.",
				Advice: "Если вы не знаете эту программу — остановите её и перенесите в карантин (раздел «Запущенные программы» выше или кнопка ниже), затем сделайте полную проверку.",
				Fix:    secIf(p.Path != "" && !secMS(p.File), "Остановить и в карантин"), FixDo: "Остановлю программу и перенесу её файл в карантин (не удалю).",
				acts: func() []secAct {
					if p.Path == "" || secMS(p.File) {
						return nil
					}
					return []secAct{{Kind: "procstop", Args: map[string]string{"pid": fmt.Sprint(p.PID), "path": p.Path}}, {Kind: "quar", Args: map[string]string{"path": p.Path}}}
				}()})
		case p.File != nil && p.File.Exists && !secSignedOK(p.File):
			add(secFind{Key: "net|unsigned|" + k, Cat: "net", Lvl: "yellow", Title: name + " без подписи выходит в интернет", Path: p.Path,
				Facts:  []string{"Соединения: " + strings.Join(short, ", ")},
				Why:    "Программа без цифровой подписи передаёт данные в интернет. У игр, лаунчеров и маленьких утилит такое бывает, но шпионские программы ведут себя так же.",
				Advice: "Если вы знаете эту программу — нажмите «Это моё». Если нет — посмотрите её в разделе «Запущенные программы»."})
		default:
			if len(greenFacts) < 40 {
				greenFacts = append(greenFacts, fmt.Sprintf("%s → %s", name, strings.Join(short, ", ")))
			}
		}
	}
	if len(greenFacts) > 0 {
		add(secFind{Key: "net|green", Cat: "net", Lvl: "green", Title: fmt.Sprintf("Кто куда подключён: %d программ, подозрительного не видно", len(greenFacts)), Facts: greenFacts,
			Why: "Подписанные программы, соединения на обычные порты (443 — защищённые сайты, 80 — обычные). Адреса показаны как есть: программа их никуда не отправляет."})
	} else if len(order) == 0 {
		add(secFind{Key: "net|none", Cat: "net", Lvl: "green", Title: "Активных соединений с интернетом нет"})
	}
}

func secSetFinds(r *secRaw, add func(secFind)) {
	// hosts
	var hl []string
	bad := false
	for _, l := range r.Hosts {
		f := strings.Fields(l)
		if len(f) < 2 {
			continue
		}
		if (f[0] == "127.0.0.1" || f[0] == "::1") && strings.EqualFold(f[1], "localhost") {
			continue
		}
		hl = append(hl, l)
		for _, h := range f[1:] {
			if secHostsBad.MatchString(h) {
				bad = true
			}
		}
	}
	if len(hl) > 0 {
		lvl := "yellow"
		why := "В файле hosts есть записи. Этот файл говорит Windows, по какому адресу открывать сайт, раньше любого DNS. Иногда туда записывают блокировку рекламы или телеметрии; но через него же подменяют сайты."
		if bad {
			lvl = "red"
			why = "В файле hosts переопределены адреса известных сайтов (почта, банки, соцсети, антивирусы, обновления Windows). Так вас могут отправлять на поддельный сайт с тем же адресом или не давать обновить антивирус. Ещё так делают «активаторы» и блокировщики телеметрии."
		}
		facts := hl
		if len(facts) > 25 {
			facts = append(append([]string{}, facts[:25]...), fmt.Sprintf("… и ещё %d строк", len(hl)-25))
		}
		add(secFind{Key: "set|hosts|" + secHash(hl...), Cat: "set", Lvl: lvl, Title: fmt.Sprintf("Файл hosts изменён (%d записей)", len(hl)), Path: `C:\Windows\System32\drivers\etc\hosts`, Facts: facts, Why: why,
			Advice: "Если вы не добавляли эти строки сами (или их не добавляла знакомая вам программа) — восстановите стандартный hosts.",
			Fix:    "Восстановить hosts", FixDo: "Сохраню текущий hosts в карантин и запишу стандартный, пустой. Вернуть можно кнопкой «Отменить».",
			acts: []secAct{{Kind: "hosts"}}})
	} else {
		add(secFind{Key: "set|hosts", Cat: "set", Lvl: "green", Title: "Файл hosts стандартный"})
	}
	// прокси
	px := r.Proxy
	if px.On == 1 || px.PAC != "" {
		lvl := "yellow"
		why := "Весь интернет браузеров идёт через посредника (прокси). На работе так бывает, дома — редко. Через чужой прокси можно подглядывать и подменять страницы."
		if px.PAC != "" && regexp.MustCompile(`(?i)^https?://`).MatchString(px.PAC) {
			lvl = "red"
			why = "Включён сценарий автоматической настройки прокси с адреса в интернете. Это классический приём банковских троянов: выбранные сайты (банки, почта) тайком пропускаются через сервер мошенников."
		}
		add(secFind{Key: "set|proxy|" + secHash(px.Server, px.PAC), Cat: "set", Lvl: lvl, Title: "Включён прокси-сервер",
			Facts:  []string{secIf(px.On == 1, "Прокси: "+px.Server), secIf(px.PAC != "", "Сценарий настройки: "+px.PAC)},
			Why:    why,
			Advice: "Если вы не настраивали прокси сами (VPN, работа) — выключите.",
			Fix:    "Выключить прокси", FixDo: "Выключу прокси в настройках Windows (прежние значения сохранятся, вернуть можно в журнале).",
			acts: []secAct{{Kind: "proxyoff"}}})
	} else {
		add(secFind{Key: "set|proxy", Cat: "set", Lvl: "green", Title: "Прокси не включён", Why: "Интернет идёт напрямую, без посредников."})
	}
	// DNS
	for _, d := range r.DNS {
		if strings.TrimSpace(d.Static) == "" {
			continue
		}
		var unknown, known []string
		for _, s := range d.Servers {
			if n, ok := secKnownDNS[s]; ok {
				known = append(known, s+" ("+n+")")
			} else if secPrivateIP(s) {
				known = append(known, s+" (роутер или домашняя сеть)")
			} else if strings.Contains(s, ":") {
				known = append(known, s)
			} else {
				unknown = append(unknown, s)
			}
		}
		if len(unknown) == 0 {
			add(secFind{Key: "set|dns|" + d.Name, Cat: "set", Lvl: "green", Title: "DNS на «" + d.Name + "» задан вручную, известные серверы", Facts: known})
			continue
		}
		add(secFind{Key: "set|dns|" + d.Name + "|" + strings.Join(unknown, ","), Cat: "set", Lvl: "yellow", Title: "Незнакомый DNS-сервер на «" + d.Name + "»",
			Facts:  append([]string{"Незнакомые: " + strings.Join(unknown, ", ")}, known...),
			Why:    "DNS — это «телефонная книга» интернета: по имени сайта он сообщает адрес. Подменённый DNS может отправлять вас на поддельные сайты. Обычно DNS выдаёт роутер или стоят известные (Google 8.8.8.8, Cloudflare 1.1.1.1).",
			Advice: "Если вы не меняли DNS сами (или его не прописал ваш интернет-провайдер) — верните автоматический.",
			Fix:    "Вернуть автоматический DNS", FixDo: "Верну получение DNS автоматически от роутера (прежние адреса сохранятся в журнале).",
			acts: []secAct{{Kind: "dnsreset", Args: map[string]string{"idx": fmt.Sprint(d.Idx)}}}})
	}
	// учётные записи
	for _, u := range r.Users {
		if !u.On {
			continue
		}
		var why string
		lvl := ""
		switch {
		case u.RID == "500":
			lvl, why = "yellow", "Включена встроенная учётная запись «Администратор». Обычно она выключена: у неё полные права и нет контроля UAC. Её любят включать при взломе."
		case u.RID == "501":
			lvl, why = "yellow", "Включена учётная запись «Гость». Через неё любой может войти в компьютер без пароля."
		case u.Hidden && !u.Me:
			lvl, why = "red", "Учётная запись скрыта с экрана входа. Её не видно, но ею можно войти, в том числе удалённо. Так злоумышленники оставляют себе «запасной ключ»."
		case u.Admin && !u.Me && (secRecent(u.Created, 30) || secRecent(u.PwdSet, 30)) && u.RID != "500":
			lvl, why = "yellow", "Недавно появилась (или сменила пароль) ещё одна учётная запись с правами администратора. Если её создавали не вы — это может быть «запасной ключ» злоумышленника."
		}
		if lvl == "" {
			continue
		}
		f := secFind{Key: "set|user|" + strings.ToLower(u.Name), Cat: "set", Lvl: lvl, Title: "Учётная запись «" + u.Name + "»", Why: why,
			Facts:  []string{secIf(u.Admin, "Администратор"), secIf(u.Created != "", "Папка профиля создана: "+secShortDate(u.Created)), secIf(u.Last != "", "Последний вход: "+secShortDate(u.Last))},
			Advice: "Если вы этой учётной записью не пользуетесь — отключите её. Файлы и настройки сохранятся, удалять ничего не буду."}
		if !u.Me {
			f.Fix, f.FixDo = "Отключить учётную запись", "Отключу учётную запись «"+u.Name+"» (не удалю, включить можно обратно в журнале)."
			f.acts = []secAct{{Kind: "useroff", Args: map[string]string{"name": u.Name}}}
		}
		add(f)
	}
	// UAC
	if r.UAC == 0 {
		add(secFind{Key: "set|uac", Cat: "set", Lvl: "red", Title: "Контроль учётных записей (UAC) выключен", NoHide: true,
			Why:    "Окно «Разрешить этому приложению вносить изменения?» не появляется, и любая программа сразу получает полные права. Это сильно облегчает жизнь вредоносным программам.",
			Advice: "Включите UAC. После исправления нужна перезагрузка.",
			Fix:    "Включить UAC", FixDo: "Включу контроль учётных записей (EnableLUA = 1). Потребуется перезагрузка.",
			acts: []secAct{{Kind: "regval", Args: map[string]string{"key": `HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System`, "name": "EnableLUA", "type": "DWord", "data": "1"}}}})
	} else if r.UACP == 0 {
		add(secFind{Key: "set|uacp", Cat: "set", Lvl: "yellow", Title: "UAC не спрашивает разрешения",
			Why:    "Контроль учётных записей стоит на самом низком уровне «Не уведомлять»: программы получают права администратора без вопроса.",
			Advice: "Верните уровень по умолчанию.",
			Fix:    "Вернуть по умолчанию", FixDo: "Поставлю стандартный уровень UAC (ConsentPromptBehaviorAdmin = 5).",
			acts: []secAct{{Kind: "regval", Args: map[string]string{"key": `HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System`, "name": "ConsentPromptBehaviorAdmin", "type": "DWord", "data": "5"}}}})
	} else {
		add(secFind{Key: "set|uac", Cat: "set", Lvl: "green", Title: "Контроль учётных записей (UAC) включён"})
	}
	// брандмауэр
	fwOff := []string{}
	for _, f := range r.FW {
		if !f.On {
			fwOff = append(fwOff, f.Name)
		}
	}
	if len(fwOff) > 0 && len(r.OtherAV) == 0 {
		var acts []secAct
		for _, n := range fwOff {
			acts = append(acts, secAct{Kind: "fwon", Args: map[string]string{"name": n}})
		}
		add(secFind{Key: "set|fw|" + strings.Join(fwOff, ","), Cat: "set", Lvl: "red", Title: "Брандмауэр Windows выключен: " + strings.Join(fwOff, ", "), NoHide: true,
			Why:    "Брандмауэр не пускает к компьютеру чужие подключения из сети. Без него любая служба с открытым портом видна всем, особенно в общественном Wi-Fi.",
			Advice: "Включите брандмауэр.",
			Fix:    "Включить брандмауэр", FixDo: "Включу брандмауэр Windows для профилей: " + strings.Join(fwOff, ", ") + ".", acts: acts})
	} else if len(fwOff) == 0 && len(r.FW) > 0 {
		add(secFind{Key: "set|fw", Cat: "set", Lvl: "green", Title: "Брандмауэр Windows включён"})
	}
	// обновления
	if r.WUOff {
		add(secFind{Key: "set|wuoff", Cat: "set", Lvl: "yellow", Title: "Автоматические обновления Windows запрещены политикой",
			Why:    "Обновления закрывают дыры, через которые заражают компьютеры. Их часто отключают «твикеры», но без обновлений Windows с каждым месяцем уязвимее.",
			Advice: "Уберите запрет, если ставили его не вы.",
			Fix:    "Убрать запрет", FixDo: "Удалю значение NoAutoUpdate из политик Windows Update (копия в журнале).",
			acts: []secAct{{Kind: "regoff", Args: map[string]string{"key": `HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU`, "name": "NoAutoUpdate"}}}})
	}
	if t := secDate(r.WULast); !t.IsZero() {
		days := int(secNow().Sub(t).Hours() / 24)
		if days > 60 {
			add(secFind{Key: "set|wu", Cat: "set", Lvl: "yellow", Title: fmt.Sprintf("Обновления Windows не ставились %d дн.", days),
				Facts: []string{"Последнее обновление: " + secShortDate(r.WULast)}, Why: "Обновления безопасности выходят каждый месяц.", Advice: "Откройте Windows Update и установите обновления.",
				Open: "wu", OpenL: "Открыть Windows Update"})
		} else {
			add(secFind{Key: "set|wu", Cat: "set", Lvl: "green", Title: "Обновления Windows ставятся", Facts: []string{"Последнее обновление: " + secShortDate(r.WULast)}})
		}
	}
	if strings.EqualFold(r.Smart, "Off") {
		add(secFind{Key: "set|smart", Cat: "set", Lvl: "yellow", Title: "SmartScreen выключен",
			Why:    "SmartScreen предупреждает перед запуском незнакомых скачанных программ. Без него проще случайно запустить вредоносный файл.",
			Advice: "Включите в «Безопасность Windows» → «Управление приложениями и браузером».", Open: "wdapp", OpenL: "Открыть настройки"})
	}
}

var secRemoteNames = regexp.MustCompile(`(?i)AnyDesk|TeamViewer|RustDesk|Ammyy|AeroAdmin|Radmin|UltraVNC|TightVNC|RealVNC|VNC|Supremo|LiteManager|Remote Utilities|Remote Manipulator|rutserv|rfusclient|Splashtop|ScreenConnect|ConnectWise|Atera|Chrome Remote Desktop|remoting_host|Parsec|DWService|MeshAgent|Mesh Agent|Getscreen|Zoho Assist|LogMeIn|GoTo|NinjaRMM|Action1|SimpleHelp|DameWare|NetSupport|ToDesk|Sunlogin|HopToDesk`)

func secRemoteFinds(r *secRaw, add func(secFind)) {
	if r.RDP {
		add(secFind{Key: "set|rdp", Cat: "remote", Lvl: "yellow", Title: "Включён удалённый рабочий стол (RDP)",
			Why:    "К компьютеру можно подключиться по сети и работать за ним, зная пароль. Дома это почти никогда не нужно, а подбор паролей к RDP — частый способ взлома.",
			Advice: "Если вы не подключаетесь к этому компьютеру удалённо — выключите.",
			Fix:    "Выключить RDP", FixDo: "Запрещу подключения к удалённому рабочему столу (fDenyTSConnections = 1).",
			acts: []secAct{{Kind: "regval", Args: map[string]string{"key": `HKLM:\System\CurrentControlSet\Control\Terminal Server`, "name": "fDenyTSConnections", "type": "DWord", "data": "1"}}}})
	} else {
		add(secFind{Key: "set|rdp", Cat: "remote", Lvl: "green", Title: "Удалённый рабочий стол выключен"})
	}
	if r.RA {
		add(secFind{Key: "set|ra", Cat: "remote", Lvl: "yellow", Title: "Разрешён «Удалённый помощник» Windows",
			Why:    "Через приглашение «Удалённого помощника» другой человек может видеть экран и управлять компьютером. Мошенники «из поддержки» иногда просят им воспользоваться.",
			Advice: "Если вы им не пользуетесь — выключите. Включить обратно можно в журнале.",
			Fix:    "Выключить", FixDo: "Запрещу приглашения «Удалённого помощника» (fAllowToGetHelp = 0).",
			acts: []secAct{{Kind: "regval", Args: map[string]string{"key": `HKLM:\System\CurrentControlSet\Control\Remote Assistance`, "name": "fAllowToGetHelp", "type": "DWord", "data": "0"}}}})
	}
	type prod struct {
		name, inst string
		svcs       []string
		svcInfo    []string
		running    bool
	}
	ps := map[string]*prod{}
	var order []string
	for _, x := range r.Remote {
		m := secRemoteNames.FindString(x.Name + " " + x.Extra)
		if m == "" {
			m = x.Name
		}
		k := strings.ToLower(m)
		switch k {
		case "rutserv", "rfusclient", "remote manipulator":
			k, m = "rms", "Remote Manipulator (RMS)"
		case "remoting_host":
			k, m = "chrome remote desktop", "Chrome Remote Desktop"
		case "mesh agent":
			k, m = "meshagent", "MeshAgent"
		}
		p := ps[k]
		if p == nil {
			p = &prod{name: m}
			ps[k] = p
			order = append(order, k)
		}
		switch x.Where {
		case "inst":
			p.inst = x.Name
		case "svc":
			p.svcs = append(p.svcs, x.Svc)
			p.svcInfo = append(p.svcInfo, x.Name+" ("+x.Extra+")")
		case "proc":
			p.running = true
		}
	}
	for _, k := range order {
		p := ps[k]
		lvl := "yellow"
		why := "Программа удалённого управления даёт другому человеку полный доступ к экрану, файлам и банку на этом компьютере. Мошенники по телефону («служба безопасности банка», «техподдержка») просят её поставить."
		if p.inst == "" && len(p.svcs) > 0 {
			lvl = "red"
			why = "Программа удалённого управления работает как служба, но её нет в списке установленных программ. Так её прячут, чтобы владелец не заметил и не удалил. Это серьёзный признак постороннего доступа."
		}
		f := secFind{Key: "remote|" + k, Cat: "remote", Lvl: lvl, Title: p.name, Why: why,
			Facts:  []string{secIf(p.inst != "", "Установлена: "+p.inst), secIf(len(p.svcInfo) > 0, "Служба: "+strings.Join(p.svcInfo, ", ")), secIf(p.running, "Запущена сейчас")},
			Advice: "Если вы её ставили сами и пользуетесь — нажмите «Это моё». Если не ставили или ставили по просьбе незнакомца по телефону — удалите её через «Приложения», смените пароли от банка и почты (с другого устройства) и позвоните в банк.",
			Open:   "apps", OpenL: "Открыть «Приложения»"}
		if len(p.svcs) > 0 {
			f.Fix, f.FixDo = "Отключить её службу", "Остановлю и отключу службу "+strings.Join(p.svcs, ", ")+": программа перестанет принимать подключения (не удалю, можно вернуть)."
			for _, s := range p.svcs {
				f.acts = append(f.acts, secAct{Kind: "svcoff", Args: map[string]string{"name": s}})
			}
		}
		add(f)
	}
	if len(order) == 0 {
		add(secFind{Key: "remote|none", Cat: "remote", Lvl: "green", Title: "Программ удалённого управления не найдено", Why: "Искал AnyDesk, TeamViewer, RustDesk, Ammyy, RMS, VNC, Radmin и ещё около тридцати."})
	}
}

func secExtFinds(r *secRaw, add func(secFind)) {
	var greenFacts []string
	broad := regexp.MustCompile(`^(<all_urls>|\*://\*/\*|https?://\*/\*)$`)
	for _, e := range r.Ext {
		all := false
		var risky []string
		for _, p := range e.Perms {
			if broad.MatchString(p) {
				all = true
			}
			switch p {
			case "proxy", "debugger", "nativeMessaging", "management", "webRequestBlocking", "cookies", "history", "downloads":
				risky = append(risky, p)
			}
		}
		name := e.Name
		if name == "" {
			name = e.ID
		}
		if !secRecent(e.Date, 14) {
			if len(greenFacts) < 60 {
				greenFacts = append(greenFacts, e.Br+": "+name+secIf(all, " (доступ ко всем сайтам)"))
			}
			continue
		}
		f := secFind{Key: "ext|" + strings.ToLower(e.Br) + "|" + e.ID, Cat: "ext", Lvl: "yellow", Title: e.Br + ": " + name,
			Facts:  []string{"Появилось: " + secShortDate(e.Date), "Версия: " + e.Ver, "Код расширения: " + e.ID, secIf(all, "Доступ: ко всем сайтам"), secIf(len(risky) > 0, "Права: "+strings.Join(risky, ", "))},
			Why:    "Расширение появилось за последние две недели. Вредоносные расширения часто ставятся сами вместе с бесплатными программами." + secIf(all, " У него доступ ко всем сайтам: оно видит всё, что вы открываете и вводите."),
			Advice: "Если вы ставили его сами — нажмите «Это моё». Если нет — удалите в браузере: откройте страницу расширений (" + map[string]string{"Chrome": "chrome://extensions", "Edge": "edge://extensions", "Яндекс": "browser://tune", "Brave": "brave://extensions", "Opera": "opera://extensions", "Opera GX": "opera://extensions", "Firefox": "about:addons"}[e.Br] + ") и нажмите «Удалить». Чтобы не повторялось: при установке бесплатных программ выбирайте «Выборочная установка» и снимайте лишние галочки.",
			Open:   "ext:" + e.Br, OpenL: "Открыть расширения " + e.Br}
		add(f)
	}
	if len(greenFacts) > 0 {
		add(secFind{Key: "ext|green", Cat: "ext", Lvl: "green", Title: fmt.Sprintf("Остальные расширения (%d) стоят давно", len(greenFacts)), Facts: greenFacts,
			Why: "Расширения, которые вы видите тут впервые и не узнаёте, лучше удалить. Хорошее правило: оставить только те, которыми пользуетесь каждую неделю."})
	} else if len(r.Ext) == 0 {
		add(secFind{Key: "ext|none", Cat: "ext", Lvl: "green", Title: "Расширений в браузерах не найдено"})
	}
}

// secClean убирает пустые строки из фактов.
func secClean(fs []secFind) []secFind {
	for i := range fs {
		var f []string
		for _, s := range fs[i].Facts {
			if strings.TrimSpace(s) != "" {
				f = append(f, s)
			}
		}
		fs[i].Facts = f
	}
	return fs
}
