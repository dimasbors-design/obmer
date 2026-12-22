package main

import (
	"bufio"
	"crypto/md5"
	"encoding/hex"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"math"
	"math/bits"
	"os"
	"path/filepath"
	"sort"
)

const workLong = 1024 // рабочий размер для анализа
const thumbLong = 400 // миниатюра

type rgbImg struct {
	w, h int
	p    []uint8 // RGB
}

func fit(w, h, long int) (int, int) {
	if w >= h {
		if w <= long {
			return w, h
		}
		return long, max(1, h*long/w)
	}
	if h <= long {
		return w, h
	}
	return max(1, w*long/h), long
}

// downsample — уменьшение с усреднением блоков (с прореживанием внутри крупных блоков ради скорости).
func downsample(img image.Image, dw, dh int) *rgbImg {
	b := img.Bounds()
	sw, sh := b.Dx(), b.Dy()
	out := &rgbImg{w: dw, h: dh, p: make([]uint8, dw*dh*3)}
	ycc, _ := img.(*image.YCbCr)
	for oy := 0; oy < dh; oy++ {
		y0 := oy * sh / dh
		y1 := max(y0+1, (oy+1)*sh/dh)
		sy := max(1, (y1-y0)/4)
		for ox := 0; ox < dw; ox++ {
			x0 := ox * sw / dw
			x1 := max(x0+1, (ox+1)*sw/dw)
			sx := max(1, (x1-x0)/4)
			var r, g, bl, n int
			for y := y0; y < y1; y += sy {
				for x := x0; x < x1; x += sx {
					var rr, gg, bb uint8
					if ycc != nil {
						yi := ycc.YOffset(b.Min.X+x, b.Min.Y+y)
						ci := ycc.COffset(b.Min.X+x, b.Min.Y+y)
						rr, gg, bb = color.YCbCrToRGB(ycc.Y[yi], ycc.Cb[ci], ycc.Cr[ci])
					} else {
						c := color.NRGBAModel.Convert(img.At(b.Min.X+x, b.Min.Y+y)).(color.NRGBA)
						rr, gg, bb = c.R, c.G, c.B
					}
					r += int(rr)
					g += int(gg)
					bl += int(bb)
					n++
				}
			}
			i := (oy*dw + ox) * 3
			out.p[i], out.p[i+1], out.p[i+2] = uint8(r/n), uint8(g/n), uint8(bl/n)
		}
	}
	return out
}

// orient поворачивает изображение по метке EXIF Orientation.
func orient(src *rgbImg, o uint8) *rgbImg {
	if o <= 1 || o > 8 {
		return src
	}
	w, h := src.w, src.h
	nw, nh := w, h
	if o >= 5 {
		nw, nh = h, w
	}
	dst := &rgbImg{w: nw, h: nh, p: make([]uint8, len(src.p))}
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			var dx, dy int
			switch o {
			case 2:
				dx, dy = w-1-x, y
			case 3:
				dx, dy = w-1-x, h-1-y
			case 4:
				dx, dy = x, h-1-y
			case 5:
				dx, dy = y, x
			case 6:
				dx, dy = h-1-y, x
			case 7:
				dx, dy = h-1-y, w-1-x
			case 8:
				dx, dy = y, w-1-x
			}
			si := (y*w + x) * 3
			di := (dy*nw + dx) * 3
			copy(dst.p[di:di+3], src.p[si:si+3])
		}
	}
	return dst
}

func (m *rgbImg) gray() []float32 {
	g := make([]float32, m.w*m.h)
	for i := range g {
		g[i] = 0.299*float32(m.p[i*3]) + 0.587*float32(m.p[i*3+1]) + 0.114*float32(m.p[i*3+2])
	}
	return g
}

func resizeGray(g []float32, w, h, dw, dh int) []float32 {
	out := make([]float32, dw*dh)
	for oy := 0; oy < dh; oy++ {
		y0 := oy * h / dh
		y1 := max(y0+1, (oy+1)*h/dh)
		for ox := 0; ox < dw; ox++ {
			x0 := ox * w / dw
			x1 := max(x0+1, (ox+1)*w/dw)
			var s float32
			for y := y0; y < y1; y++ {
				for x := x0; x < x1; x++ {
					s += g[y*w+x]
				}
			}
			out[oy*dw+ox] = s / float32((y1-y0)*(x1-x0))
		}
	}
	return out
}

// dhash — «отпечаток» картинки: 64 бита по горизонтали и 64 по вертикали.
func dhash(g []float32, w, h int) (uint64, uint64) {
	a := resizeGray(g, w, h, 9, 8)
	var dh uint64
	for y := 0; y < 8; y++ {
		for x := 0; x < 8; x++ {
			dh <<= 1
			if a[y*9+x] < a[y*9+x+1] {
				dh |= 1
			}
		}
	}
	b := resizeGray(g, w, h, 8, 9)
	var dv uint64
	for y := 0; y < 8; y++ {
		for x := 0; x < 8; x++ {
			dv <<= 1
			if b[y*8+x] < b[(y+1)*8+x] {
				dv |= 1
			}
		}
	}
	return dh, dv
}

func hamming(a, b *Rec) int {
	return bits.OnesCount64(a.DH^b.DH) + bits.OnesCount64(a.DV^b.DV)
}

// sharpness — резкость: дисперсия лапласиана по участкам 8×8, берётся один из самых резких участков
// (чтобы размытый фон при резком лице не считался «смазанным»).
func sharpness(g []float32, w, h int) float32 {
	if w < 16 || h < 16 {
		return 0
	}
	const T = 8
	var vars []float64
	for ty := 0; ty < T; ty++ {
		for tx := 0; tx < T; tx++ {
			x0, x1 := max(1, tx*w/T), min(w-1, (tx+1)*w/T)
			y0, y1 := max(1, ty*h/T), min(h-1, (ty+1)*h/T)
			var s, s2 float64
			n := 0
			for y := y0; y < y1; y++ {
				for x := x0; x < x1; x++ {
					i := y*w + x
					l := float64(4*g[i] - g[i-1] - g[i+1] - g[i-w] - g[i+w])
					s += l
					s2 += l * l
					n++
				}
			}
			if n > 0 {
				m := s / float64(n)
				vars = append(vars, s2/float64(n)-m*m)
			}
		}
	}
	sort.Float64s(vars)
	return float32(vars[len(vars)*9/10])
}

func brightness(g []float32) (mean, clip float32) {
	var s float64
	c := 0
	for _, v := range g {
		s += float64(v)
		if v >= 250 {
			c++
		}
	}
	return float32(s / float64(len(g))), float32(c) / float32(len(g))
}

func thumbFile(dataDir string, r *Rec) string {
	h := md5.Sum([]byte(fmt.Sprintf("%s|%d|%d", pathKey(r.Path), r.Size, r.MTime)))
	k := hex.EncodeToString(h[:])
	return filepath.Join(dataDir, "миниатюры", k[:2], k+".jpg")
}

// analyze открывает фото, считает отпечаток, резкость, яркость и сохраняет миниатюру.
func analyze(r *Rec, dataDir string) {
	r.AnDone = true
	r.AnErr = ""
	if !decodableExt[r.Ext] {
		r.AnErr = "формат не поддерживается для сравнения"
		return
	}
	f, err := os.Open(r.Path)
	if err != nil {
		r.AnErr = "не открывается"
		return
	}
	defer f.Close()
	img, _, err := image.Decode(bufio.NewReaderSize(f, 1<<20))
	if err != nil {
		r.AnErr = "файл повреждён или не читается"
		return
	}
	b := img.Bounds()
	r.W, r.H = b.Dx(), b.Dy()
	sw, sh := fit(r.W, r.H, workLong)
	small := orient(downsample(img, sw, sh), r.Orient)
	img = nil
	g := small.gray()
	r.DH, r.DV = dhash(g, small.w, small.h)
	r.Sharp = sharpness(g, small.w, small.h)
	r.Bright, r.Clip = brightness(g)

	tw, th := fit(small.w, small.h, thumbLong)
	t := resizeRGB(small, tw, th)
	tp := thumbFile(dataDir, r)
	os.MkdirAll(filepath.Dir(tp), 0o755)
	if out, err := os.Create(tp); err == nil {
		jpeg.Encode(out, t, &jpeg.Options{Quality: 82})
		out.Close()
		r.Thumb = true
	}
}

func resizeRGB(src *rgbImg, dw, dh int) *image.RGBA {
	out := image.NewRGBA(image.Rect(0, 0, dw, dh))
	for oy := 0; oy < dh; oy++ {
		y0 := oy * src.h / dh
		y1 := max(y0+1, (oy+1)*src.h/dh)
		for ox := 0; ox < dw; ox++ {
			x0 := ox * src.w / dw
			x1 := max(x0+1, (ox+1)*src.w/dw)
			var r, g, b, n int
			for y := y0; y < y1; y++ {
				for x := x0; x < x1; x++ {
					i := (y*src.w + x) * 3
					r += int(src.p[i])
					g += int(src.p[i+1])
					b += int(src.p[i+2])
					n++
				}
			}
			o := out.PixOffset(ox, oy)
			out.Pix[o], out.Pix[o+1], out.Pix[o+2], out.Pix[o+3] = uint8(r/n), uint8(g/n), uint8(b/n), 255
		}
	}
	return out
}

// ---------- хэши содержимого ----------

func quickHash(p string, size int64) (string, error) {
	f, err := os.Open(p)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := md5.New()
	const chunk = 64 * 1024
	buf := make([]byte, chunk)
	n, _ := io.ReadFull(f, buf)
	h.Write(buf[:n])
	if size > 2*chunk {
		if _, err := f.Seek(size-chunk, 0); err == nil {
			n, _ = io.ReadFull(f, buf)
			h.Write(buf[:n])
		}
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func fullHash(p string) (string, error) {
	f, err := os.Open(p)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := md5.New()
	if _, err := io.CopyBuffer(h, f, make([]byte, 1<<20)); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// ensureFullHash считает полный хэш, если его ещё нет.
func ensureFullHash(r *Rec) string {
	if r.FHash == "" {
		if h, err := fullHash(r.Path); err == nil {
			r.FHash = h
		}
	}
	return r.FHash
}

// ensureFullHashJ — то же, но чтение большого файла прерывается кнопкой «Остановить».
func ensureFullHashJ(r *Rec, j *Job) string {
	if r.FHash != "" {
		return r.FHash
	}
	f, err := os.Open(r.Path)
	if err != nil {
		return ""
	}
	defer f.Close()
	h := md5.New()
	buf := make([]byte, 1<<20)
	for {
		if j != nil && j.Cancelled() {
			return ""
		}
		n, err := f.Read(buf)
		h.Write(buf[:n])
		if err == io.EOF {
			break
		}
		if err != nil {
			return ""
		}
	}
	r.FHash = hex.EncodeToString(h.Sum(nil))
	return r.FHash
}

func ensureQuickHash(r *Rec) string {
	if r.QHash == "" {
		if h, err := quickHash(r.Path, r.Size); err == nil {
			r.QHash = h
		}
	}
	return r.QHash
}

var _ = math.Abs
