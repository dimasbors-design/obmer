package main

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"errors"
	"image"
	_ "image/gif"
	_ "image/png"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// exifInfo — то немногое из EXIF, что нужно программе.
type exifInfo struct {
	DTO, DTD, DT string // DateTimeOriginal, DateTimeDigitized, DateTime
	SubSec       string
	Make, Model  string
	Orient       int
	W, H         int
}

func (e *exifInfo) bestDate() (time.Time, bool) {
	for _, s := range []string{e.DTO, e.DTD, e.DT} {
		if t, ok := parseExifDate(s); ok {
			return t, true
		}
	}
	return time.Time{}, false
}

func parseExifDate(s string) (time.Time, bool) {
	s = strings.Trim(s, "\x00 \t\r\n")
	if len(s) < 19 {
		return time.Time{}, false
	}
	s = s[:19]
	for _, layout := range []string{"2006:01:02 15:04:05", "2006-01-02 15:04:05", "2006:01:02T15:04:05", "2006-01-02T15:04:05", "2006/01/02 15:04:05"} {
		if t, err := time.Parse(layout, s); err == nil {
			if validYear(t) {
				return t, true
			}
			return time.Time{}, false
		}
	}
	return time.Time{}, false
}

func validYear(t time.Time) bool {
	return t.Year() >= 1980 && t.Before(time.Now().AddDate(0, 0, 2))
}

// ---------- TIFF / EXIF ----------

func parseTIFF(r io.ReaderAt, base int64) (*exifInfo, error) {
	hdr := make([]byte, 8)
	if _, err := r.ReadAt(hdr, base); err != nil {
		return nil, err
	}
	var bo binary.ByteOrder
	switch string(hdr[:2]) {
	case "II":
		bo = binary.LittleEndian
	case "MM":
		bo = binary.BigEndian
	default:
		return nil, errors.New("не TIFF")
	}
	info := &exifInfo{}
	ifd0 := int64(bo.Uint32(hdr[4:]))
	seen := map[int64]bool{}
	var walk func(off int64, depth int)
	walk = func(off int64, depth int) {
		if off <= 0 || depth > 3 || seen[off] {
			return
		}
		seen[off] = true
		for _, sub := range readIFD(r, base, bo, off, info, depth == 0) {
			walk(sub, depth+1)
		}
	}
	walk(ifd0, 0)
	return info, nil
}

// readIFD читает теги одного каталога, возвращает смещения вложенных каталогов (Exif IFD).
func readIFD(r io.ReaderAt, base int64, bo binary.ByteOrder, off int64, info *exifInfo, isIFD0 bool) []int64 {
	cnt := make([]byte, 2)
	if _, err := r.ReadAt(cnt, base+off); err != nil {
		return nil
	}
	n := int(bo.Uint16(cnt))
	if n == 0 || n > 1000 {
		return nil
	}
	buf := make([]byte, n*12)
	if _, err := r.ReadAt(buf, base+off+2); err != nil {
		return nil
	}
	var subs []int64
	for i := 0; i < n; i++ {
		e := buf[i*12 : i*12+12]
		tag := bo.Uint16(e[0:2])
		typ := bo.Uint16(e[2:4])
		count := bo.Uint32(e[4:8])
		val := e[8:12]
		num := func() int {
			switch typ {
			case 3:
				return int(bo.Uint16(val[0:2]))
			case 4, 9:
				return int(bo.Uint32(val))
			case 1:
				return int(val[0])
			}
			return 0
		}
		str := func() string {
			if typ != 2 || count == 0 {
				return ""
			}
			c := count
			if c > 256 {
				c = 256
			}
			if c <= 4 {
				return strings.Trim(string(val[:c]), "\x00 ")
			}
			b := make([]byte, c)
			if _, err := r.ReadAt(b, base+int64(bo.Uint32(val))); err != nil {
				return ""
			}
			return strings.Trim(string(b), "\x00 ")
		}
		switch tag {
		case 0x010F:
			if info.Make == "" {
				info.Make = str()
			}
		case 0x0110:
			if info.Model == "" {
				info.Model = str()
			}
		case 0x0112:
			if isIFD0 && info.Orient == 0 {
				info.Orient = num()
			}
		case 0x0132:
			if info.DT == "" {
				info.DT = str()
			}
		case 0x8769:
			subs = append(subs, int64(bo.Uint32(val)))
		case 0x9003:
			info.DTO = str()
		case 0x9004:
			info.DTD = str()
		case 0x9291:
			info.SubSec = str()
		case 0xA002:
			info.W = num()
		case 0xA003:
			info.H = num()
		}
	}
	return subs
}

// ---------- JPEG ----------

func readJPEGMeta(f *os.File) (*exifInfo, int, int) {
	br := bufio.NewReaderSize(f, 64*1024)
	var a [2]byte
	if _, err := io.ReadFull(br, a[:]); err != nil || a[0] != 0xFF || a[1] != 0xD8 {
		return nil, 0, 0
	}
	var info *exifInfo
	w, h := 0, 0
	total := 0
	for total < 4<<20 {
		b, err := br.ReadByte()
		if err != nil {
			break
		}
		if b != 0xFF {
			total++
			continue
		}
		m, err := br.ReadByte()
		for err == nil && m == 0xFF {
			m, err = br.ReadByte()
		}
		if err != nil {
			break
		}
		if m == 0xD8 || (m >= 0xD0 && m <= 0xD7) || m == 0x01 {
			continue
		}
		if m == 0xD9 || m == 0xDA {
			break
		}
		var lb [2]byte
		if _, err := io.ReadFull(br, lb[:]); err != nil {
			break
		}
		l := int(binary.BigEndian.Uint16(lb[:])) - 2
		if l < 0 {
			break
		}
		total += l + 4
		isSOF := m >= 0xC0 && m <= 0xCF && m != 0xC4 && m != 0xC8 && m != 0xCC
		if (m == 0xE1 && info == nil) || isSOF {
			data := make([]byte, l)
			if _, err := io.ReadFull(br, data); err != nil {
				break
			}
			if m == 0xE1 && bytes.HasPrefix(data, []byte("Exif\x00\x00")) {
				if ei, err := parseTIFF(bytes.NewReader(data[6:]), 0); err == nil {
					info = ei
				}
			}
			if isSOF && len(data) >= 5 {
				h = int(binary.BigEndian.Uint16(data[1:3]))
				w = int(binary.BigEndian.Uint16(data[3:5]))
				break // SOF идёт после APP1
			}
		} else if _, err := br.Discard(l); err != nil {
			break
		}
	}
	return info, w, h
}

// scanExif ищет блок EXIF внутри первых байтов файла (HEIC, WEBP, CR3, AVI и пр.).
func scanExif(f *os.File, limit int) *exifInfo {
	buf := make([]byte, limit)
	n, _ := io.ReadFull(f, buf)
	buf = buf[:n]
	try := func(pos int) *exifInfo {
		ei, err := parseTIFF(bytes.NewReader(buf), int64(pos))
		if err == nil {
			if _, ok := ei.bestDate(); ok {
				return ei
			}
		}
		return nil
	}
	off := 0
	for k := 0; k < 8; k++ {
		i := bytes.Index(buf[off:], []byte("Exif\x00\x00"))
		if i < 0 {
			break
		}
		if ei := try(off + i + 6); ei != nil {
			return ei
		}
		off += i + 6
	}
	for _, magic := range [][]byte{[]byte("II*\x00"), []byte("MM\x00*")} {
		off = 0
		for k := 0; k < 8; k++ {
			i := bytes.Index(buf[off:], magic)
			if i < 0 {
				break
			}
			if ei := try(off + i); ei != nil {
				return ei
			}
			off += i + 4
		}
	}
	return nil
}

// ---------- видео ----------

var isoDateRe = regexp.MustCompile(`((?:19|20)\d\d)-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d+)?(Z|[+-]\d\d:?\d\d)`)

// mp4Date: дата из MP4/MOV/3GP. Сначала «местная» дата Apple/Android с часовым поясом,
// затем mvhd (UTC) с переводом в местное время компьютера.
func mp4Date(f *os.File, size int64) (time.Time, bool) {
	var off int64
	for off+8 <= size {
		var h [16]byte
		if _, err := f.ReadAt(h[:8], off); err != nil {
			return time.Time{}, false
		}
		bsz := int64(binary.BigEndian.Uint32(h[:4]))
		typ := string(h[4:8])
		hdr := int64(8)
		if bsz == 1 {
			if _, err := f.ReadAt(h[8:16], off+8); err != nil {
				return time.Time{}, false
			}
			bsz = int64(binary.BigEndian.Uint64(h[8:16]))
			hdr = 16
		} else if bsz == 0 {
			bsz = size - off
		}
		if bsz < hdr {
			return time.Time{}, false
		}
		if typ == "moov" {
			n := bsz - hdr
			if n > 32<<20 {
				n = 32 << 20
			}
			moov := make([]byte, n)
			if _, err := f.ReadAt(moov, off+hdr); err != nil && err != io.EOF {
				return time.Time{}, false
			}
			return moovDate(moov)
		}
		off += bsz
	}
	return time.Time{}, false
}

func moovDate(moov []byte) (time.Time, bool) {
	// местная дата съёмки с поясом (iPhone: com.apple.quicktime.creationdate, многие Android: ©day)
	if m := isoDateRe.FindSubmatch(moov); m != nil {
		t, err := time.Parse("2006-01-02T15:04:05", string(m[1])+"-"+string(m[2])+"-"+string(m[3])+"T"+string(m[4])+":"+string(m[5])+":"+string(m[6]))
		if err == nil && validYear(t) {
			return t, true
		}
	}
	i := bytes.Index(moov, []byte("mvhd"))
	if i < 4 || i+16 > len(moov) {
		return time.Time{}, false
	}
	p := moov[i+4:]
	var secs uint64
	if p[0] == 1 {
		if len(p) < 12 {
			return time.Time{}, false
		}
		secs = binary.BigEndian.Uint64(p[4:12])
	} else {
		secs = uint64(binary.BigEndian.Uint32(p[4:8]))
	}
	if secs == 0 {
		return time.Time{}, false
	}
	epoch := time.Date(1904, 1, 1, 0, 0, 0, 0, time.UTC)
	t := epoch.Add(time.Duration(secs) * time.Second)
	if !validYear(t) {
		return time.Time{}, false
	}
	l := t.In(time.Local)
	return time.Date(l.Year(), l.Month(), l.Day(), l.Hour(), l.Minute(), l.Second(), 0, time.UTC), true
}

func aviDate(f *os.File) (time.Time, bool) {
	buf := make([]byte, 256*1024)
	n, _ := f.ReadAt(buf, 0)
	buf = buf[:n]
	i := bytes.Index(buf, []byte("IDIT"))
	if i >= 0 && i+8 < len(buf) {
		l := int(binary.LittleEndian.Uint32(buf[i+4 : i+8]))
		if l > 0 && l < 64 && i+8+l <= len(buf) {
			s := strings.Trim(string(buf[i+8:i+8+l]), "\x00 \r\n")
			for _, layout := range []string{"Mon Jan _2 15:04:05 2006", "Mon Jan 2 15:04:05 2006", "2006:01:02 15:04:05", "2006/01/02 15:04:05"} {
				if t, err := time.Parse(layout, s); err == nil && validYear(t) {
					return t, true
				}
			}
		}
	}
	f.Seek(0, 0)
	if ei := scanExif(f, 256*1024); ei != nil {
		return ei.bestDate()
	}
	return time.Time{}, false
}

// mtsDate: AVCHD (.MTS/.M2TS) — дата в блоке MDPM потока H.264.
func mtsDate(f *os.File) (time.Time, bool) {
	buf := make([]byte, 4<<20)
	n, _ := f.ReadAt(buf, 0)
	buf = buf[:n]
	i := bytes.Index(buf, []byte("MDPM"))
	if i < 0 || i+5 >= len(buf) {
		return time.Time{}, false
	}
	cnt := int(buf[i+4])
	p := i + 5
	var y, mo, d, hh, mm, ss int
	got := 0
	bcd := func(b byte) int { return int(b>>4)*10 + int(b&15) }
	for k := 0; k < cnt && p+5 <= len(buf); k++ {
		tag := buf[p]
		v := buf[p+1 : p+5]
		switch tag {
		case 0x18:
			y = bcd(v[1])*100 + bcd(v[2])
			mo = bcd(v[3])
			got++
		case 0x19:
			d, hh, mm, ss = bcd(v[0]), bcd(v[1]), bcd(v[2]), bcd(v[3])
			got++
		}
		p += 5
	}
	if got < 2 || mo < 1 || mo > 12 || d < 1 || d > 31 {
		return time.Time{}, false
	}
	t := time.Date(y, time.Month(mo), d, hh, mm, ss, 0, time.UTC)
	return t, validYear(t)
}

// ---------- дата из имени файла ----------

var nameDateRe = regexp.MustCompile(`(?:^|[^0-9])((?:19|20)\d\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?:[-_ T.]?([01]\d|2[0-3])[-_.:h]?([0-5]\d)[-_.:m]?([0-5]\d))?(?:[^0-9]|$)`)

func nameDate(name string) (time.Time, bool) {
	base := strings.TrimSuffix(name, filepath.Ext(name))
	m := nameDateRe.FindStringSubmatch(base)
	if m == nil {
		return time.Time{}, false
	}
	at := func(s string) int { v, _ := strconv.Atoi(s); return v }
	y, mo, d := at(m[1]), at(m[2]), at(m[3])
	hh, mi, ss := 12, 0, 0
	if m[4] != "" {
		hh, mi, ss = at(m[4]), at(m[5]), at(m[6])
	}
	t := time.Date(y, time.Month(mo), d, hh, mi, ss, 0, time.UTC)
	if t.Day() != d || !validYear(t) {
		return time.Time{}, false
	}
	return t, true
}

// ---------- общий разбор ----------

func readMeta(r *Rec) {
	r.MetaDone = true
	f, err := os.Open(r.Path)
	if err != nil {
		return
	}
	defer f.Close()
	var ei *exifInfo
	switch r.Ext {
	case ".jpg", ".jpeg", ".jpe":
		var w, h int
		ei, w, h = readJPEGMeta(f)
		r.W, r.H = w, h
	case ".png", ".gif":
		if c, _, err := image.DecodeConfig(bufio.NewReader(f)); err == nil {
			r.W, r.H = c.Width, c.Height
		}
		f.Seek(0, 0)
		ei = scanExif(f, 256*1024)
	case ".mp4", ".mov", ".m4v", ".3gp", ".3g2":
		if t, ok := mp4Date(f, r.Size); ok {
			r.Date, r.DateSrc = t.Unix(), SrcVideo
		}
	case ".avi":
		if t, ok := aviDate(f); ok {
			r.Date, r.DateSrc = t.Unix(), SrcVideo
		}
	case ".mts", ".m2ts":
		if t, ok := mtsDate(f); ok {
			r.Date, r.DateSrc = t.Unix(), SrcVideo
		}
	default:
		if r.Kind == KindPhoto {
			var hdr [4]byte
			f.ReadAt(hdr[:], 0)
			if string(hdr[:]) == "II*\x00" || string(hdr[:]) == "MM\x00*" {
				ei, _ = parseTIFF(f, 0)
				if ei != nil {
					if _, ok := ei.bestDate(); !ok {
						ei = nil
					}
				}
			}
			if ei == nil {
				f.Seek(0, 0)
				ei = scanExif(f, 2<<20)
			}
		}
	}
	if ei != nil {
		if t, ok := ei.bestDate(); ok {
			r.Date, r.DateSrc = t.Unix(), SrcExif
		}
		r.SubSec = ei.SubSec
		r.Make, r.Model = ei.Make, ei.Model
		r.Orient = uint8(ei.Orient)
		if r.W == 0 && ei.W > 0 && ei.H > 0 {
			r.W, r.H = ei.W, ei.H
		}
	}
	base := filepath.Base(r.Path)
	if r.DateSrc == SrcNone {
		if t, ok := nameDate(base); ok {
			r.Date, r.DateSrc = t.Unix(), SrcName
		}
	} else if t, ok := ownNameDate(base); ok && (t.Unix()-r.Date > 86400 || r.Date-t.Unix() > 86400) {
		r.Date, r.DateSrc = t.Unix(), SrcName // дату поставил человек в «Дата под вопросом»
	}
}
