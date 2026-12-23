// Вкладка 1 «Интернет и браузер»: сеть, кто подключён к Wi-Fi, скорость, роутер;
// сохранение вкладок, закладок и паролей браузеров.
package main

import (
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const netVersion = "0.4"

// ---------- сведения о сети ----------

type netInfo struct {
	Adapter  string  `json:"adapter"`
	IP       string  `json:"ip"`
	Prefix   int     `json:"prefix"`
	Gateway  string  `json:"gateway"`
	DNS      string  `json:"dns"`
	Wifi     bool    `json:"wifi"`
	SSID     string  `json:"ssid"`
	Signal   int     `json:"signal"`
	Channel  string  `json:"channel"`
	Rate     string  `json:"rate"`
	Band     string  `json:"band"`
	PingGw   float64 `json:"pingGw"`  // мс, -1 — нет ответа
	PingNet  float64 `json:"pingNet"` // мс
	DNSOK    bool    `json:"dnsOK"`
	RouterUI bool    `json:"routerUI"`
	Err      string  `json:"err,omitempty"`
}

func tcpPing(addr string, timeout time.Duration) float64 {
	best := -1.0
	for i := 0; i < 3; i++ {
		t := time.Now()
		c, err := net.DialTimeout("tcp", addr, timeout)
		if err == nil {
			c.Close()
			ms := float64(time.Since(t).Microseconds()) / 1000
			if best < 0 || ms < best {
				best = ms
			}
		} else if strings.Contains(err.Error(), "refused") {
			// закрытый порт тоже отвечает — значит, устройство живое
			ms := float64(time.Since(t).Microseconds()) / 1000
			if best < 0 || ms < best {
				best = ms
			}
		}
	}
	return best
}

func gatherNet() netInfo {
	var ni netInfo
	if os.Getenv("PICI_DEMO") != "" {
		return netInfo{Adapter: "Беспроводная сеть", IP: "192.168.0.105", Prefix: 24, Gateway: "192.168.0.1", DNS: "192.168.0.1", Wifi: true,
			SSID: "Kyivstar_5G", Signal: 78, Channel: "44", Rate: "433 Мбит/с", Band: "5 ГГц", PingGw: 2.4, PingNet: 21.7, DNSOK: true, RouterUI: true}
	}
	out, err := runPS(`$c = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1
if ($c) { [pscustomobject]@{ a = $c.InterfaceAlias; d = $c.InterfaceDescription; ip = ($c.IPv4Address | Select-Object -First 1).IPAddress; p = [int]($c.IPv4Address | Select-Object -First 1).PrefixLength; g = $c.IPv4DefaultGateway[0].NextHop; dns = (($c.DNSServer | Where-Object { $_.AddressFamily -eq 2 }).ServerAddresses -join ', ') } | ConvertTo-Json -Compress }`, 20*time.Second)
	if err == nil {
		var r struct {
			A, D, IP, G, DNS string
			P                int
		}
		if json.Unmarshal(out, &r) == nil {
			ni.Adapter, ni.IP, ni.Prefix, ni.Gateway, ni.DNS = r.A, r.IP, r.P, r.G, r.DNS
		}
	}
	if ni.IP == "" {
		// запасной путь: адрес, через который идёт интернет
		if c, err := net.Dial("udp", "1.1.1.1:80"); err == nil {
			ni.IP = c.LocalAddr().(*net.UDPAddr).IP.String()
			ni.Prefix = 24
			c.Close()
		}
		if ni.IP == "" {
			ni.Err = "Компьютер не подключён к сети."
			return ni
		}
	}
	if s, err := runHidden(10*time.Second, "netsh", "wlan", "show", "interfaces"); err == nil {
		ni.readWifi(parseKV(s))
		ni.Wifi = ni.SSID != ""
	}
	var wg sync.WaitGroup
	wg.Add(3)
	go func() {
		defer wg.Done()
		if ni.Gateway != "" {
			ni.PingGw = tcpPing(ni.Gateway+":80", 800*time.Millisecond)
			if ni.PingGw < 0 {
				ni.PingGw = tcpPing(ni.Gateway+":53", 800*time.Millisecond)
			} else {
				ni.RouterUI = true
			}
		}
	}()
	go func() { defer wg.Done(); ni.PingNet = tcpPing("1.1.1.1:443", 1500*time.Millisecond) }()
	go func() {
		defer wg.Done()
		_, err := net.LookupHost("www.google.com")
		ni.DNSOK = err == nil
	}()
	wg.Wait()
	return ni
}

var reKV = regexp.MustCompile(`^\s*([^:]+?)\s*:\s*(.+?)\s*$`)

// readWifi разбирает ответ «netsh wlan show interfaces». Слова в нём зависят от языка Windows (русский, украинский, английский),
// поэтому, где можно, смотрим на само значение: сигнал — с «%», скорость — в Мбит/с, диапазон — в ГГц или по номеру канала.
func (ni *netInfo) readWifi(kv map[string]string) {
	for k, v := range kv {
		kl := strings.ToLower(k)
		switch {
		case kl == "ssid":
			ni.SSID = v
		case strings.HasSuffix(v, "%"):
			fmt.Sscanf(strings.TrimSuffix(v, "%"), "%d", &ni.Signal)
		case strings.Contains(kl, "канал") || strings.Contains(kl, "channel"):
			ni.Channel = v
		case strings.HasSuffix(v, "GHz") || strings.HasSuffix(v, "ГГц"):
			ni.Band = v
		case (strings.Contains(kl, "мб") || strings.Contains(kl, "mbps")) && !strings.Contains(kl, "перед") && !strings.Contains(kl, "transmit"):
			ni.Rate = v + " Мбит/с"
		}
	}
	// старые Windows 10 диапазон не пишут
	if ch, err := strconv.Atoi(ni.Channel); err == nil && ni.Band == "" {
		if ch <= 14 {
			ni.Band = "2,4 ГГц"
		} else {
			ni.Band = "5 ГГц"
		}
	}
}

func parseKV(s string) map[string]string {
	m := map[string]string{}
	for _, l := range strings.Split(strings.ReplaceAll(s, "\r", ""), "\n") {
		if r := reKV.FindStringSubmatch(l); r != nil {
			if _, ok := m[r[1]]; !ok {
				m[r[1]] = r[2]
			}
		}
	}
	return m
}

// ---------- устройства в сети ----------

type netDevice struct {
	IP      string `json:"ip"`
	MAC     string `json:"mac"`
	Name    string `json:"name"`
	Label   string `json:"label"`
	Vendor  string `json:"vendor"`
	Kind    string `json:"kind"`
	Me      bool   `json:"me"`
	Router  bool   `json:"router"`
	New     bool   `json:"new"`
	Private bool   `json:"private"` // телефон со «скрытым» (случайным) адресом
}

type NetScan struct {
	mu      sync.Mutex
	path    string
	Known   map[string]string `json:"known"` // MAC → подпись человека
	Seen    map[string]string `json:"seen"`  // MAC → когда впервые увидели
	running bool
	done    int
	total   int
	devices []netDevice
	last    time.Time
}

func loadNetScan(dataDir string) *NetScan {
	n := &NetScan{path: filepath.Join(dataDir, "сеть.json"), Known: map[string]string{}, Seen: map[string]string{}}
	if b, err := os.ReadFile(n.path); err == nil {
		json.Unmarshal(b, n)
	}
	if n.Known == nil {
		n.Known = map[string]string{}
	}
	if n.Seen == nil {
		n.Seen = map[string]string{}
	}
	return n
}

func (n *NetScan) save() {
	b, _ := json.MarshalIndent(n, "", " ")
	os.WriteFile(n.path, b, 0o600)
}

var reArp = regexp.MustCompile(`(\d+\.\d+\.\d+\.\d+)\s+([0-9a-fA-F]{2}(?:[-:][0-9a-fA-F]{2}){5})`)

func (n *NetScan) start(ni netInfo) {
	n.mu.Lock()
	if n.running {
		n.mu.Unlock()
		return
	}
	n.running, n.done, n.total = true, 0, 254
	n.mu.Unlock()
	go func() {
		defer func() { n.mu.Lock(); n.running = false; n.last = time.Now(); n.mu.Unlock() }()
		var devs []netDevice
		if os.Getenv("PICI_DEMO") != "" {
			time.Sleep(1500 * time.Millisecond)
			devs = []netDevice{
				{IP: "192.168.0.1", MAC: "50-c7-bf-12-34-56", Name: "router.lan"},
				{IP: "192.168.0.105", MAC: "d8-bb-c1-aa-bb-cc", Name: "MAKS-PC"},
				{IP: "192.168.0.110", MAC: "a4-50-46-11-22-33", Name: "Galaxy-S21"},
				{IP: "192.168.0.123", MAC: "3a-1f-9c-44-55-66"},
				{IP: "192.168.0.131", MAC: "f0-27-2d-77-88-99", Name: "LGwebOSTV"},
				{IP: "192.168.0.140", MAC: "6e-2a-5b-00-11-22"},
				{IP: "192.168.0.152", MAC: "c8-2b-96-5a-6b-7c"},
				{IP: "192.168.0.160", MAC: "f4-81-39-0d-0e-0f", Name: "BRN3C2AF4"},
			}
			for i := range devs {
				devs[i].Vendor = macVendor(devs[i].MAC)
				devs[i].Kind = guessKind(devs[i].Vendor, map[string]bool{}, isPrivateMAC(devs[i].MAC))
			}
			devs[7].Kind = "принтер"
		} else {
			devs = scanSubnet(ni, func(d, t int) { n.mu.Lock(); n.done, n.total = d, t; n.mu.Unlock() })
		}
		now := time.Now().Format("02.01.2006 15:04")
		n.mu.Lock()
		first := len(n.Seen) == 0
		for i := range devs {
			d := &devs[i]
			d.MAC = strings.ToLower(strings.ReplaceAll(d.MAC, ":", "-"))
			d.Me = d.IP == ni.IP
			d.Router = d.IP == ni.Gateway
			d.Label = n.Known[d.MAC]
			d.Private = isPrivateMAC(d.MAC)
			if _, ok := n.Seen[d.MAC]; !ok {
				n.Seen[d.MAC] = now
				d.New = !first && !d.Me && !d.Router
			}
		}
		if os.Getenv("PICI_DEMO") != "" && len(devs) > 5 {
			devs[5].New = true
		}
		n.devices = devs
		n.save()
		n.mu.Unlock()
	}()
}

func ipToU(ip net.IP) uint32 {
	ip = ip.To4()
	return uint32(ip[0])<<24 | uint32(ip[1])<<16 | uint32(ip[2])<<8 | uint32(ip[3])
}
func uToIP(u uint32) string { return fmt.Sprintf("%d.%d.%d.%d", u>>24, u>>16&255, u>>8&255, u&255) }

func scanSubnet(ni netInfo, progress func(int, int)) []netDevice {
	me := net.ParseIP(ni.IP)
	if me == nil || me.To4() == nil {
		return nil
	}
	pfx := ni.Prefix
	if pfx < 24 || pfx > 30 {
		pfx = 24 // большие сети не перебираем целиком — только свои 254 адреса
	}
	mask := ^uint32(0) << (32 - pfx)
	base := ipToU(me) & mask
	count := int(^mask) - 1
	var ips []string
	for i := 1; i <= count; i++ {
		ips = append(ips, uToIP(base+uint32(i)))
	}
	// будим «сонные» телефоны и телевизоры: общий запрос SSDP и mDNS — многие отвечают на него
	wakeMulticast()
	// у каждого адреса прямо спрашиваем MAC (ARP); если не ответил — стучимся в порты,
	// а потом ещё раз спрашиваем тех, кто молчал (телефоны в режиме экономии отвечают не сразу)
	found := map[string]string{}
	var fmu sync.Mutex
	probe := func(list []string, withPorts bool, from, total int) {
		sem := make(chan struct{}, 64)
		var wg sync.WaitGroup
		done := from
		for _, ip := range list {
			wg.Add(1)
			sem <- struct{}{}
			go func(ip string) {
				defer wg.Done()
				defer func() { <-sem }()
				fin := make(chan struct{})
				go func() {
					defer close(fin)
					if mac := sendARP(ip); mac != "" {
						fmu.Lock()
						found[ip] = mac
						fmu.Unlock()
						return
					}
					if !withPorts {
						return
					}
					if c, err := net.DialTimeout("udp", ip+":137", time.Second); err == nil {
						c.SetDeadline(time.Now().Add(300 * time.Millisecond))
						c.Write([]byte{0})
						c.Close()
					}
					for _, p := range []string{"80", "443", "445", "62078", "8008", "5353"} {
						if c, err := net.DialTimeout("tcp", ip+":"+p, 300*time.Millisecond); err == nil {
							c.Close()
							break
						}
					}
				}()
				select {
				case <-fin:
				case <-time.After(4 * time.Second):
				}
				fmu.Lock()
				done++
				progress(done, total)
				fmu.Unlock()
			}(ip)
		}
		wg.Wait()
	}
	probe(ips, true, 0, len(ips)*2)
	var again []string
	for _, ip := range ips {
		if found[ip] == "" {
			again = append(again, ip)
		}
	}
	wakeMulticast()
	time.Sleep(700 * time.Millisecond)
	probe(again, false, len(ips)*2-len(again), len(ips)*2)
	out, _ := runHidden(10*time.Second, "arp", "-a")
	seen := map[string]bool{}
	var devs []netDevice
	for _, m := range reArp.FindAllStringSubmatch(out, -1) {
		ip := m[1]
		u := ipToU(net.ParseIP(ip))
		mac := strings.ToLower(m[2])
		if u&mask != base || seen[ip] || mac == "ff-ff-ff-ff-ff-ff" || strings.HasPrefix(mac, "01-00-5e") {
			continue
		}
		seen[ip] = true
		devs = append(devs, netDevice{IP: ip, MAC: mac})
	}
	for ip, mac := range found {
		if !seen[ip] && mac != "ff-ff-ff-ff-ff-ff" && mac != "00-00-00-00-00-00" {
			seen[ip] = true
			devs = append(devs, netDevice{IP: ip, MAC: mac})
		}
	}
	if !seen[ni.IP] {
		devs = append(devs, netDevice{IP: ni.IP, MAC: localMAC(ni.IP)})
	}
	// имена устройств (если роутер их знает)
	var nwg sync.WaitGroup
	for i := range devs {
		nwg.Add(1)
		go func(d *netDevice) {
			defer nwg.Done()
			ch := make(chan string, 1)
			go func() {
				if names, err := net.LookupAddr(d.IP); err == nil && len(names) > 0 {
					ch <- strings.TrimSuffix(names[0], ".")
				} else {
					ch <- ""
				}
			}()
			select {
			case s := <-ch:
				d.Name = s
			case <-time.After(2 * time.Second):
			}
		}(&devs[i])
	}
	nwg.Wait()
	if h, err := os.Hostname(); err == nil {
		for i := range devs {
			if devs[i].IP == ni.IP && devs[i].Name == "" {
				devs[i].Name = h
			}
		}
	}
	identify(devs, ni.IP)
	sort.Slice(devs, func(i, j int) bool { return ipToU(net.ParseIP(devs[i].IP)) < ipToU(net.ParseIP(devs[j].IP)) })
	return devs
}

// wakeMulticast — общий запрос «кто здесь?» по SSDP (телевизоры, приставки, роутеры) и mDNS (телефоны, Apple).
func wakeMulticast() {
	if c, err := net.Dial("udp4", "239.255.255.250:1900"); err == nil {
		c.Write([]byte("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 1\r\nST: ssdp:all\r\n\r\n"))
		c.Close()
	}
	if c, err := net.Dial("udp4", "224.0.0.251:5353"); err == nil {
		// запрос PTR _services._dns-sd._udp.local
		q := []byte{0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0}
		for _, l := range []string{"_services", "_dns-sd", "_udp", "local"} {
			q = append(q, byte(len(l)))
			q = append(q, l...)
		}
		q = append(q, 0, 0, 12, 0, 1)
		c.Write(q)
		c.Close()
	}
}

func localMAC(ip string) string {
	ifs, _ := net.Interfaces()
	for _, i := range ifs {
		addrs, _ := i.Addrs()
		for _, a := range addrs {
			if strings.HasPrefix(a.String(), ip+"/") {
				return strings.ReplaceAll(i.HardwareAddr.String(), ":", "-")
			}
		}
	}
	return ""
}

// ---------- скорость ----------

func speedTest() (float64, error) {
	if os.Getenv("PICI_DEMO") != "" {
		time.Sleep(2 * time.Second)
		return 87.4, nil
	}
	c := &http.Client{Timeout: 20 * time.Second}
	start := time.Now()
	var total int64
	deadline := start.Add(8 * time.Second)
	for time.Now().Before(deadline) {
		resp, err := c.Get("https://speed.cloudflare.com/__down?bytes=25000000")
		if err != nil {
			if total == 0 {
				return 0, fmt.Errorf("Не удалось проверить скорость: нет связи с сервером проверки.")
			}
			break
		}
		buf := make([]byte, 64<<10)
		for time.Now().Before(deadline) {
			n, err := resp.Body.Read(buf)
			total += int64(n)
			if err == io.EOF || err != nil {
				break
			}
		}
		resp.Body.Close()
	}
	sec := time.Since(start).Seconds()
	return float64(total) * 8 / 1e6 / sec, nil
}

// ---------- браузеры ----------

type browserDef struct {
	Key, Name string
	Dir       string // папка данных пользователя
	Exe       string // для открытия страницы паролей
	PwURL     string
	Firefox   bool
}

func browserDefs() []browserDef {
	L := os.Getenv("LOCALAPPDATA")
	R := os.Getenv("APPDATA")
	pf := os.Getenv("ProgramFiles")
	pf86 := os.Getenv("ProgramFiles(x86)")
	return []browserDef{
		{"chrome", "Google Chrome", filepath.Join(L, `Google\Chrome\User Data`), firstExisting(filepath.Join(pf, `Google\Chrome\Application\chrome.exe`), filepath.Join(pf86, `Google\Chrome\Application\chrome.exe`), filepath.Join(L, `Google\Chrome\Application\chrome.exe`)), "chrome://password-manager/settings", false},
		{"edge", "Microsoft Edge", filepath.Join(L, `Microsoft\Edge\User Data`), firstExisting(filepath.Join(pf86, `Microsoft\Edge\Application\msedge.exe`), filepath.Join(pf, `Microsoft\Edge\Application\msedge.exe`)), "edge://wallet/passwords", false},
		{"opera", "Opera", filepath.Join(R, `Opera Software\Opera Stable`), firstExisting(filepath.Join(L, `Programs\Opera\opera.exe`), filepath.Join(pf, `Opera\opera.exe`)), "opera://settings/passwords", false},
		{"yandex", "Яндекс Браузер", filepath.Join(L, `Yandex\YandexBrowser\User Data`), filepath.Join(L, `Yandex\YandexBrowser\Application\browser.exe`), "browser://passwords", false},
		{"brave", "Brave", filepath.Join(L, `BraveSoftware\Brave-Browser\User Data`), firstExisting(filepath.Join(pf, `BraveSoftware\Brave-Browser\Application\brave.exe`), filepath.Join(L, `BraveSoftware\Brave-Browser\Application\brave.exe`)), "brave://password-manager/settings", false},
		{"firefox", "Mozilla Firefox", filepath.Join(R, `Mozilla\Firefox\Profiles`), firstExisting(filepath.Join(pf, `Mozilla Firefox\firefox.exe`), filepath.Join(pf86, `Mozilla Firefox\firefox.exe`)), "about:logins", true},
	}
}

func firstExisting(ps ...string) string {
	for _, p := range ps {
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

// profiles: папки профилей браузера (Default, Profile 1… или профили Firefox; у Opera — сама папка)
func (b browserDef) profiles() []string {
	var out []string
	if b.Firefox {
		ents, _ := os.ReadDir(b.Dir)
		for _, e := range ents {
			if e.IsDir() {
				out = append(out, filepath.Join(b.Dir, e.Name()))
			}
		}
		return out
	}
	if _, err := os.Stat(filepath.Join(b.Dir, "Bookmarks")); err == nil {
		return []string{b.Dir}
	}
	ents, _ := os.ReadDir(b.Dir)
	for _, e := range ents {
		n := e.Name()
		if e.IsDir() && (n == "Default" || strings.HasPrefix(n, "Profile ")) {
			out = append(out, filepath.Join(b.Dir, n))
		}
	}
	return out
}

var reURL = regexp.MustCompile(`https?://[\x21-\x7e]{4,600}`)

// sessionTabs достаёт адреса открытых вкладок из файлов сессии браузера.
func (b browserDef) sessionTabs(prof string) []string {
	var files []string
	if b.Firefox {
		for _, n := range []string{"sessionstore-backups/recovery.jsonlz4", "sessionstore.jsonlz4"} {
			files = append(files, filepath.Join(prof, n))
		}
	} else {
		ents, _ := os.ReadDir(filepath.Join(prof, "Sessions"))
		var newest string
		var nt time.Time
		for _, e := range ents {
			if strings.HasPrefix(e.Name(), "Session_") || strings.HasPrefix(e.Name(), "Current Session") {
				if inf, err := e.Info(); err == nil && inf.ModTime().After(nt) {
					nt, newest = inf.ModTime(), filepath.Join(prof, "Sessions", e.Name())
				}
			}
		}
		if newest != "" {
			files = append(files, newest)
		}
	}
	seen := map[string]bool{}
	var urls []string
	for _, f := range files {
		data, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		if b.Firefox {
			data = mozLz4(data)
		}
		for _, m := range reURL.FindAll(data, -1) {
			u := strings.TrimRight(string(m), `"',)\`)
			if i := strings.IndexAny(u, "\"\\"); i > 0 {
				u = u[:i]
			}
			low := strings.ToLower(u)
			if seen[u] || strings.Contains(low, "favicon") || strings.HasSuffix(low, ".png") || strings.HasSuffix(low, ".ico") || strings.HasSuffix(low, ".svg") {
				continue
			}
			seen[u] = true
			urls = append(urls, u)
		}
		if len(urls) > 0 {
			break
		}
	}
	if len(urls) > 400 {
		urls = urls[:400]
	}
	return urls
}

// mozLz4 — распаковка формата Firefox (mozLz40 + LZ4 block).
func mozLz4(b []byte) []byte {
	if len(b) < 12 || string(b[:8]) != "mozLz40\x00" {
		return b
	}
	size := int(b[8]) | int(b[9])<<8 | int(b[10])<<16 | int(b[11])<<24
	if size <= 0 || size > 200<<20 {
		return nil
	}
	src := b[12:]
	dst := make([]byte, 0, size)
	for i := 0; i < len(src); {
		tok := src[i]
		i++
		lit := int(tok >> 4)
		if lit == 15 {
			for i < len(src) {
				x := src[i]
				i++
				lit += int(x)
				if x != 255 {
					break
				}
			}
		}
		if i+lit > len(src) {
			break
		}
		dst = append(dst, src[i:i+lit]...)
		i += lit
		if i+2 > len(src) {
			break
		}
		off := int(src[i]) | int(src[i+1])<<8
		i += 2
		ml := int(tok & 15)
		if ml == 15 {
			for i < len(src) {
				x := src[i]
				i++
				ml += int(x)
				if x != 255 {
					break
				}
			}
		}
		ml += 4
		if off == 0 || off > len(dst) {
			break
		}
		p := len(dst) - off
		for k := 0; k < ml; k++ {
			dst = append(dst, dst[p+k])
		}
	}
	return dst
}

type browserView struct {
	Key      string `json:"key"`
	Name     string `json:"name"`
	Profiles int    `json:"profiles"`
	Tabs     int    `json:"tabs"`
	Running  bool   `json:"running"`
	PwPage   bool   `json:"pwPage"`
}

func listBrowsers() []browserView {
	if os.Getenv("PICI_DEMO") != "" {
		return []browserView{{"chrome", "Google Chrome", 1, 23, true, true}, {"opera", "Opera", 1, 8, false, true}, {"edge", "Microsoft Edge", 1, 2, false, true}}
	}
	var out []browserView
	for _, b := range browserDefs() {
		ps := b.profiles()
		if len(ps) == 0 {
			continue
		}
		n := 0
		for _, p := range ps {
			n += len(b.sessionTabs(p))
		}
		out = append(out, browserView{Key: b.Key, Name: b.Name, Profiles: len(ps), Tabs: n, PwPage: b.Exe != ""})
	}
	return out
}

func picDocs() string {
	base := filepath.Join(os.Getenv("USERPROFILE"), "Documents")
	if os.Getenv("USERPROFILE") == "" {
		base, _ = os.UserHomeDir()
	}
	return filepath.Join(base, "Чистка PiCi")
}

// saveTabs сохраняет вкладки всех браузеров одной страницей со ссылками.
func saveTabs() (string, int, error) {
	dir := filepath.Join(picDocs(), "Вкладки браузеров")
	os.MkdirAll(dir, 0o755)
	var sb strings.Builder
	now := time.Now()
	sb.WriteString(`<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Вкладки ` + now.Format("02.01.2006 15:04") + `</title>
<style>body{font:15px Segoe UI,sans-serif;background:#23262b;color:#e8e2d6;max-width:1000px;margin:0 auto;padding:20px}h1{color:#f7941d}h2{color:#f7941d;border-bottom:2px solid #f7941d}a{color:#9cc9ff;word-break:break-all}li{margin:4px 0}</style></head><body>
<h1>Вкладки браузеров · ` + now.Format("02.01.2006 15:04") + `</h1><p>Сохранено программой «Чистка PiCi». Ссылки открываются щелчком.</p>`)
	total := 0
	for _, b := range browserDefs() {
		for _, p := range b.profiles() {
			urls := b.sessionTabs(p)
			if len(urls) == 0 {
				continue
			}
			sb.WriteString("<h2>" + html.EscapeString(b.Name) + " · " + html.EscapeString(filepath.Base(p)) + "</h2><ol>")
			for _, u := range urls {
				sb.WriteString(`<li><a href="` + html.EscapeString(u) + `" target="_blank">` + html.EscapeString(u) + "</a></li>")
			}
			sb.WriteString("</ol>")
			total += len(urls)
		}
	}
	sb.WriteString("</body></html>")
	if total == 0 {
		return "", 0, fmt.Errorf("Не нашёл открытых вкладок ни в одном браузере.")
	}
	f := filepath.Join(dir, "Вкладки "+now.Format("2006-01-02 15-04")+".html")
	return f, total, os.WriteFile(f, []byte(sb.String()), 0o644)
}

const browserBackupNote = "Копия закладок, вкладок и паролей браузеров (сделана программой «Чистка PiCi»).\r\n\r\n" +
	"Закладки и вкладки можно вернуть на любом компьютере.\r\n\r\n" +
	"Пароли Chrome, Edge, Opera, Brave и Яндекса зашифрованы ключом этой Windows.\r\n" +
	"Копия поможет, если испортился сам браузер: на этом же компьютере, у этого же пользователя.\r\n" +
	"После переустановки Windows и на другом компьютере эти пароли из копии НЕ откроются.\r\n" +
	"Для переезда и переустановки выгрузите пароли кнопкой «Выгрузить пароли» (файл CSV) или включите синхронизацию в браузере.\r\n\r\n" +
	"Пароли Firefox, наоборот, откроются на любом компьютере, если в Firefox не задан основной пароль.\r\n" +
	"Поэтому храните эту папку как пароль: не отправляйте и не оставляйте на чужих компьютерах.\r\n\r\n" +
	"Как вернуть: закройте браузер полностью и положите файлы на прежние места в папку браузера.\r\n" +
	"Файл «Local State» лежит на уровень выше папки профиля (Default). Он и файл паролей («Login Data» или «Ya Passman Data») нужны вместе.\r\n"

// backupBrowsers копирует закладки, сессии и файлы паролей всех браузеров в одну папку.
func backupBrowsers() (string, error) {
	dir := filepath.Join(picDocs(), "Копии браузеров", time.Now().Format("2006-01-02 15-04"))
	return dir, backupBrowsersTo(dir, browserDefs())
}

func backupBrowsersTo(dir string, defs []browserDef) error {
	n := 0
	for _, b := range defs {
		profs := b.profiles()
		// «Local State» — в нём ключ от паролей. Без него файл паролей не откроет даже сам браузер.
		if !b.Firefox && len(profs) > 0 && copyPlain(filepath.Join(b.Dir, "Local State"), filepath.Join(dir, b.Name, "Local State")) == nil {
			n++
		}
		for _, p := range profs {
			dst := filepath.Join(dir, b.Name, filepath.Base(p))
			var items []string
			if b.Firefox {
				items = []string{"places.sqlite", "favicons.sqlite", "logins.json", "key4.db", "sessionstore.jsonlz4", "sessionstore-backups"}
			} else {
				items = []string{"Bookmarks", "Login Data", "Login Data For Account", "Ya Passman Data", "Sessions", "Preferences"} // Ya Passman Data — пароли Яндекс Браузера
			}
			for _, it := range items {
				src := filepath.Join(p, it)
				if st, err := os.Stat(src); err == nil {
					if st.IsDir() {
						ents, _ := os.ReadDir(src)
						for _, e := range ents {
							if !e.IsDir() && copyPlain(filepath.Join(src, e.Name()), filepath.Join(dst, it, e.Name())) == nil {
								n++
							}
						}
					} else if copyPlain(src, filepath.Join(dst, it)) == nil {
						n++
					}
				}
			}
		}
	}
	if n == 0 {
		return fmt.Errorf("Не нашёл данных браузеров.")
	}
	return os.WriteFile(filepath.Join(dir, "ЧТО ЭТО.txt"), []byte("\uFEFF"+browserBackupNote), 0o644)
}

func copyPlain(src, dst string) error {
	os.MkdirAll(filepath.Dir(dst), 0o755)
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	if e := out.Close(); err == nil {
		err = e
	}
	return err
}

// ---------- HTTP ----------

func (h *Hub) netRoutes(api func(string, func(http.ResponseWriter, *http.Request))) {
	var infoMu sync.Mutex
	var info netInfo
	var infoAt time.Time
	getInfo := func(fresh bool) netInfo {
		infoMu.Lock()
		defer infoMu.Unlock()
		if fresh || time.Since(infoAt) > 30*time.Second {
			info = gatherNet()
			infoAt = time.Now()
		}
		return info
	}
	api("/api/net/info", func(w http.ResponseWriter, r *http.Request) { hubJSON(w, getInfo(r.URL.Query().Get("fresh") != "")) })
	api("/api/net/scan", func(w http.ResponseWriter, r *http.Request) { h.netScan.start(getInfo(false)); hubJSON(w, "ok") })
	api("/api/net/devices", func(w http.ResponseWriter, r *http.Request) {
		n := h.netScan
		n.mu.Lock()
		defer n.mu.Unlock()
		last := ""
		if !n.last.IsZero() {
			last = n.last.Format("15:04")
		}
		hubJSON(w, map[string]any{"running": n.running, "done": n.done, "total": n.total, "devices": n.devices, "last": last})
	})
	api("/api/net/label", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ MAC, Label string }
		json.NewDecoder(r.Body).Decode(&q)
		n := h.netScan
		n.mu.Lock()
		if strings.TrimSpace(q.Label) == "" {
			delete(n.Known, q.MAC)
		} else {
			n.Known[q.MAC] = strings.TrimSpace(q.Label)
		}
		for i := range n.devices {
			if n.devices[i].MAC == q.MAC {
				n.devices[i].Label = n.Known[q.MAC]
				n.devices[i].New = false
			}
		}
		n.save()
		n.mu.Unlock()
		hubJSON(w, "ok")
	})
	api("/api/net/speed", func(w http.ResponseWriter, r *http.Request) {
		mbps, err := speedTest()
		if err != nil {
			hubErr(w, err.Error())
			return
		}
		hubJSON(w, map[string]float64{"mbps": mbps})
	})
	api("/api/net/router", func(w http.ResponseWriter, r *http.Request) {
		if g := getInfo(false).Gateway; g != "" {
			openPath("http://" + g)
		}
		hubJSON(w, "ok")
	})
	api("/api/br/list", func(w http.ResponseWriter, r *http.Request) { hubJSON(w, listBrowsers()) })
	api("/api/br/savetabs", func(w http.ResponseWriter, r *http.Request) {
		f, n, err := saveTabs()
		if err != nil {
			hubErr(w, err.Error())
			return
		}
		openPath(f)
		hubJSON(w, map[string]any{"file": f, "count": n})
	})
	api("/api/br/backup", func(w http.ResponseWriter, r *http.Request) {
		d, err := backupBrowsers()
		if err != nil {
			hubErr(w, err.Error())
			return
		}
		openPath(d)
		hubJSON(w, map[string]any{"dir": d})
	})
	api("/api/br/pwpage", func(w http.ResponseWriter, r *http.Request) {
		var q struct{ Key string }
		json.NewDecoder(r.Body).Decode(&q)
		for _, b := range browserDefs() {
			if b.Key == q.Key && b.Exe != "" {
				if err := shellRun("open", b.Exe, b.PwURL, "", true); err != nil {
					hubErr(w, err.Error())
					return
				}
				hubJSON(w, "ok")
				return
			}
		}
		hubErr(w, "Браузер не найден.")
	})
}
