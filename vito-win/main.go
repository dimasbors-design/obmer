// Вито 638 — Windows-программа: окно WebView2, внутри весь каталог из site/vito (работает без интернета).
package main

import (
	"embed"
	"io/fs"
	"mime"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"syscall"

	"github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

//go:embed web
var webFS embed.FS

const title = "Вито 638"

// Ссылки на магазины и источники открываются в обычном браузере, а не внутри программы.
const linksJS = `document.addEventListener('click', function (e) {
  var a = e.target.closest && e.target.closest('a[target="_blank"]');
  if (a && /^https?:/.test(a.href)) { e.preventDefault(); openInBrowser(a.href); }
}, true);`

func openInBrowser(u string) {
	if !strings.HasPrefix(u, "https://") && !strings.HasPrefix(u, "http://") {
		return
	}
	verb, _ := windows.UTF16PtrFromString("open")
	if p, err := windows.UTF16PtrFromString(u); err == nil {
		windows.ShellExecute(0, verb, p, nil, nil, windows.SW_SHOWNORMAL)
	}
}

func fail(text string) {
	t, _ := windows.UTF16PtrFromString(text)
	c, _ := windows.UTF16PtrFromString(title)
	windows.MessageBox(0, t, c, windows.MB_ICONERROR)
	os.Exit(1)
}

// scaled: размер окна с учётом масштаба экрана Windows (100 %, 125 %, 150 %…), но не больше самого экрана.
func scaled() (w, h uint, k float64) {
	user32 := syscall.NewLazyDLL("user32.dll")
	k = 1
	if p := user32.NewProc("GetDpiForSystem"); p.Find() == nil {
		if d, _, _ := p.Call(); d > 0 {
			k = float64(d) / 96
		}
	}
	metric := user32.NewProc("GetSystemMetrics")
	sw, _, _ := metric.Call(0)
	sh, _, _ := metric.Call(1)
	return uint(min(1366*k, float64(sw)*0.95)), uint(min(860*k, float64(sh)*0.9)), k
}

func main() {
	// Типы файлов задаём сами: на некоторых компьютерах в реестре Windows для .js записан неверный.
	for ext, t := range map[string]string{".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
		".gz": "application/gzip", ".png": "image/png", ".webmanifest": "application/manifest+json"} {
		mime.AddExtensionType(ext, t)
	}
	sub, _ := fs.Sub(webFS, "web")
	// Только для этого компьютера, из сети программа не видна. Порт постоянный, а если занят, то любой свободный.
	ln, err := net.Listen("tcp", "127.0.0.1:47638")
	if err != nil {
		ln, err = net.Listen("tcp", "127.0.0.1:0")
	}
	if err != nil {
		fail("Не удалось запустить каталог: " + err.Error())
	}
	go http.Serve(ln, http.FileServer(http.FS(sub)))

	data := os.Getenv("WEBVIEW2_USER_DATA_FOLDER")
	if data == "" {
		data = filepath.Join(os.Getenv("LOCALAPPDATA"), "Vito638")
	}
	width, height, k := scaled()
	w := webview2.NewWithOptions(webview2.WebViewOptions{
		AutoFocus:     true,
		DataPath:      data,
		WindowOptions: webview2.WindowOptions{Title: title, Width: width, Height: height, IconId: 2, Center: true},
	})
	if w == nil {
		fail("Не найден компонент Windows «WebView2». Установите его с сайта Microsoft (Evergreen Bootstrapper) и запустите программу снова.")
	}
	defer w.Destroy()
	w.SetSize(int(min(960*k, float64(width))), int(min(620*k, float64(height))), webview2.HintMin)
	w.Bind("openInBrowser", openInBrowser)
	w.Init(linksJS)
	w.Navigate("http://" + ln.Addr().String() + "/vito/")
	w.Run()
}
