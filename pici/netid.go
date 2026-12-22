// «Кто это?» — опознание устройств в сети: производитель по MAC, имя компьютера (NetBIOS),
// тип устройства по открытым портам.
package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	_ "embed"
	"net"
	"strings"
	"sync"
	"time"
)

//go:embed oui.txt.gz
var ouiGz []byte

var (
	ouiOnce sync.Once
	ouiMap  map[string]string
)

// macVendor — производитель сетевой карты по первым трём байтам MAC.
func macVendor(mac string) string {
	ouiOnce.Do(func() {
		ouiMap = map[string]string{}
		zr, err := gzip.NewReader(bytes.NewReader(ouiGz))
		if err != nil {
			return
		}
		sc := bufio.NewScanner(zr)
		for sc.Scan() {
			if k, v, ok := strings.Cut(sc.Text(), "\t"); ok {
				ouiMap[k] = v
			}
		}
	})
	m := strings.ToLower(strings.NewReplacer("-", "", ":", "").Replace(mac))
	if len(m) < 6 {
		return ""
	}
	return ouiMap[m[:6]]
}

// nbName — имя компьютера Windows (или накопителя) через запрос NetBIOS.
func nbName(ip string) string {
	c, err := net.DialTimeout("udp", ip+":137", time.Second)
	if err != nil {
		return ""
	}
	defer c.Close()
	q := []byte{0x13, 0x37, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0x20, 'C', 'K'}
	for i := 0; i < 30; i++ {
		q = append(q, 'A')
	}
	q = append(q, 0, 0, 0x21, 0, 1)
	c.SetDeadline(time.Now().Add(700 * time.Millisecond))
	if _, err := c.Write(q); err != nil {
		return ""
	}
	b := make([]byte, 1024)
	n, err := c.Read(b)
	if err != nil || n < 57 {
		return ""
	}
	cnt := int(b[56])
	for i := 0; i < cnt; i++ {
		o := 57 + i*18
		if o+18 > n {
			break
		}
		if b[o+15] == 0 && b[o+16]&0x80 == 0 { // имя устройства, не группы
			return strings.TrimSpace(string(b[o : o+15]))
		}
	}
	return ""
}

var probePorts = []string{"62078", "7000", "8008", "8009", "9100", "631", "554", "3389", "445", "5000", "22", "80"}

func openPorts(ip string) map[string]bool {
	res := map[string]bool{}
	var mu sync.Mutex
	var wg sync.WaitGroup
	for _, p := range probePorts {
		wg.Add(1)
		go func(p string) {
			defer wg.Done()
			if c, err := net.DialTimeout("tcp", ip+":"+p, 600*time.Millisecond); err == nil {
				c.Close()
				mu.Lock()
				res[p] = true
				mu.Unlock()
			}
		}(p)
	}
	wg.Wait()
	return res
}

// guessKind — что это за устройство, простыми словами.
func guessKind(vendor string, ports map[string]bool, private bool) string {
	v := strings.ToLower(vendor)
	has := func(s ...string) bool {
		for _, x := range s {
			if strings.Contains(v, x) {
				return true
			}
		}
		return false
	}
	switch {
	case ports["62078"]:
		return "iPhone или iPad"
	case ports["9100"] || ports["631"] || has("canon", "epson", "brother", "kyocera", "lexmark", "xerox"):
		return "принтер"
	case ports["8008"] || ports["8009"]:
		return "телевизор или приставка (Chromecast)"
	case has("nintendo", "sony interactive"):
		return "игровая приставка"
	case has("hikvision", "dahua", "ezviz", "imou", "reolink", "uniview") || (ports["554"] && !ports["445"]):
		return "камера видеонаблюдения"
	case has("synology", "qnap"):
		return "сетевой накопитель"
	case ports["3389"] || ports["445"]:
		return "компьютер с Windows"
	case has("espressif", "tuya", "shenzhen bilian", "lumi", "yeelink", "broadlink", "sonoff", "itead"):
		return "умное устройство (розетка, лампа, датчик)"
	case has("amazon"):
		return "колонка Alexa или Fire TV"
	case has("raspberry"):
		return "мини-компьютер Raspberry Pi"
	case ports["7000"] || has("apple"):
		return "техника Apple"
	case private:
		return "телефон или планшет (скрытый адрес)"
	case has("lg electronics", "hisense", "tcl", "vizio", "skyworth", "vestel"):
		return "телевизор"
	case has("samsung", "xiaomi", "huawei", "honor", "oppo", "vivo", "realme", "oneplus", "motorola", "nokia", "zte", "meizu", "google"):
		return "телефон, планшет или телевизор"
	case has("hon hai", "foxconn", "intel", "liteon", "lite-on", "azurewave", "murata", "realtek", "qualcomm", "mediatek", "micro-star", "asustek", "gigabyte", "dell", "lenovo", "hewlett", "acer"):
		return "компьютер или ноутбук"
	case has("tp-link", "netgear", "zyxel", "mikrotik", "d-link", "tenda", "keenetic", "ubiquiti", "mercusys", "netis"):
		return "сетевое устройство (роутер, усилитель Wi-Fi)"
	case ports["22"] || ports["5000"]:
		return "компьютер или накопитель"
	case ports["80"]:
		return "устройство с веб-настройкой"
	}
	return ""
}

// identify дополняет найденные устройства: производитель, имя, тип.
func identify(devs []netDevice, me string) {
	var wg sync.WaitGroup
	sem := make(chan struct{}, 16)
	for i := range devs {
		d := &devs[i]
		d.Vendor = macVendor(d.MAC)
		if d.IP == me {
			continue
		}
		wg.Add(1)
		sem <- struct{}{}
		go func() {
			defer wg.Done()
			defer func() { <-sem }()
			if d.Name == "" {
				d.Name = nbName(d.IP)
			}
			d.Kind = guessKind(d.Vendor, openPorts(d.IP), isPrivateMAC(d.MAC))
		}()
	}
	wg.Wait()
}

func isPrivateMAC(mac string) bool {
	if len(mac) < 2 {
		return false
	}
	c := mac[1]
	return c == '2' || c == '6' || c == 'a' || c == 'e'
}
