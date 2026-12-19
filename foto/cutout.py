"""Выделение предмета щелчком (как на iPhone). Нейросеть Segment Anything (ViT-B, сжатая) работает
на самом компьютере, без интернета. Файлы сети лежат в папке models рядом с программой.

Сеть состоит из двух частей. Первая «изучает» снимок: это несколько секунд и около 2 ГБ памяти,
поэтому она запускается отдельным процессом (python foto.py --sam-encode ...) и сразу после работы
память возвращается системе. Вторая часть по щелчку находит границы предмета: это доли секунды."""
import os
import sys

from PIL import Image, ImageFilter

ENCODER = 'vit_b-encoder-quant.onnx'
DECODER = 'vit_b-decoder-quant.onnx'
SOURCE = 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/'
SIDE = 1024            # сеть смотрит на снимок, уменьшенный до 1024 точек
NEED_RAM_MB = 2600     # столько свободной памяти нужно первой части сети


def model_dir():
    base = getattr(sys, '_MEIPASS', os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, 'models')


def available():
    """Есть ли файлы сети и модуль для её запуска."""
    try:
        import onnxruntime  # noqa: F401
    except Exception:
        return False
    return all(os.path.isfile(os.path.join(model_dir(), f)) for f in (ENCODER, DECODER))


def free_ram_mb():
    """Свободная оперативная память в МБ или None, если узнать не удалось."""
    try:
        if sys.platform == 'win32':
            import ctypes

            class Mem(ctypes.Structure):
                _fields_ = [('length', ctypes.c_ulong), ('load', ctypes.c_ulong)] + \
                           [(n, ctypes.c_ulonglong) for n in ('total', 'avail', 'tpage', 'apage', 'tvirt', 'avirt', 'ext')]
            m = Mem()
            m.length = ctypes.sizeof(Mem)
            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
            return int(m.avail // (1024 * 1024))
        with open('/proc/meminfo') as f:
            for line in f:
                if line.startswith('MemAvailable'):
                    return int(line.split()[1]) // 1024
    except Exception:
        pass
    return None


def _session(name):
    import onnxruntime as ort
    so = ort.SessionOptions()
    so.enable_cpu_mem_arena = False      # память возвращается сразу после расчёта
    so.enable_mem_pattern = False
    so.log_severity_level = 3
    return ort.InferenceSession(os.path.join(model_dir(), name), so, providers=['CPUExecutionProvider'])


def small(im):
    """Снимок, уменьшенный для сети: длинная сторона не больше 1024."""
    im = im.convert('RGB')
    k = SIDE / max(im.size)
    if k < 1:
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.BILINEAR)
    return im


def encode(im):
    """Первая часть сети: «изучить» снимок. Возвращает массив, который нужен для щелчков."""
    import numpy as np
    im = small(im)
    k = SIDE / max(im.size)
    if k > 1:                                   # маленький снимок растягиваем до размера сети
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.BILINEAR)
    a = (np.asarray(im, dtype=np.float32) - [123.675, 116.28, 103.53]) / [58.395, 57.12, 57.375]
    x = np.zeros((1, 3, SIDE, SIDE), np.float32)
    x[0, :, :a.shape[0], :a.shape[1]] = a.transpose(2, 0, 1)
    return _session(ENCODER).run(None, {'x': x})[0]


def encode_cli(src, dst):
    """Отдельный процесс: прочитать уменьшенный снимок src, записать результат в dst (.npy)."""
    import numpy as np
    try:
        if sys.platform == 'win32':             # ниже обычного: компьютер остаётся отзывчивым
            import ctypes
            k32 = ctypes.windll.kernel32
            k32.SetPriorityClass(k32.GetCurrentProcess(), 0x4000)
    except Exception:
        pass
    try:
        with open(dst, 'wb') as f:              # имя без добавления .npy
            np.save(f, encode(Image.open(src)))
        return 0
    except Exception as err:
        try:
            with open(dst + '.err', 'w', encoding='utf8') as f:
                f.write(str(err))
        except OSError:
            pass
        return 1


def encode_command(src, dst):
    """Как запустить отдельный процесс для первой части сети: (программа, [параметры])."""
    if getattr(sys, 'frozen', False):
        return sys.executable, ['--sam-encode', src, dst]
    main = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'foto.py')
    return sys.executable, [main, '--sam-encode', src, dst]


class Picker:
    """Вторая часть сети: по щелчкам вернуть маску предмета."""

    def __init__(self):
        self.session = _session(DECODER)

    def mask(self, embedding, size, points, out_side=1400):
        """size — размер снимка (ш, в); points — [(x, y, метка)] в точках снимка: 1 — это предмет,
        0 — это не предмет, 2 и 3 — левый верхний и правый нижний углы рамки вокруг предмета.
        Возвращает маску «L» (255 — предмет), длинная сторона не больше out_side."""
        import numpy as np
        w, h = size
        k = SIDE / max(w, h)
        ko = min(1.0, out_side / max(w, h))
        ow, oh = max(1, round(w * ko)), max(1, round(h * ko))
        pts = list(points)
        if not any(l in (2, 3) for *_, l in pts):       # без рамки сети нужна ещё одна «пустая» точка
            pts.append((0.0, 0.0, -1))
        coords = np.array([[(x * k, y * k) for x, y, _ in pts]], np.float32)
        labels = np.array([[float(l) for *_, l in pts]], np.float32)
        low = self.session.run(['low_res_masks'], {
            'image_embeddings': embedding, 'point_coords': coords, 'point_labels': labels,
            'mask_input': np.zeros((1, 1, 256, 256), np.float32), 'has_mask_input': np.zeros(1, np.float32),
            'orig_im_size': np.array([oh, ow], np.float32)})[0][0, 0]
        # Готовую маску сети не берём: она рассчитана на снимки одной формы. Растягиваем сами:
        # сеть видит снимок в левом верхнем углу квадрата 1024 × 1024.
        m = Image.fromarray(low.astype(np.float32), 'F').resize((SIDE, SIDE), Image.BILINEAR)
        m = m.crop((0, 0, max(1, round(w * k)), max(1, round(h * k)))).resize((ow, oh), Image.BILINEAR)
        m = Image.fromarray(((np.asarray(m) > 0) * 255).astype('uint8'))
        return _clicked_parts(m.filter(ImageFilter.MedianFilter(5)), [(x * ko, y * ko) for x, y, l in points if l == 1])


def _clicked_parts(mask, clicks):
    """Сеть иногда отмечает ещё и похожие пятна в других местах снимка. Оставляем только те части,
    по которым щёлкнули. Считаем на уменьшенной маске: так быстро."""
    from PIL import ImageChops, ImageDraw
    k = min(1.0, 256 / max(mask.size))
    small = mask.resize((max(1, round(mask.width * k)), max(1, round(mask.height * k))), Image.NEAREST)
    hit = False
    for x, y in clicks:
        p = (min(small.width - 1, int(x * k)), min(small.height - 1, int(y * k)))
        if small.getpixel(p) == 255:
            ImageDraw.floodfill(small, p, 128)
            hit = True
        elif small.getpixel(p) == 128:
            hit = True
    if not hit:
        return mask
    keep = small.point([255 if v == 128 else 0 for v in range(256)]).filter(ImageFilter.MaxFilter(5))
    return ImageChops.multiply(mask, keep.resize(mask.size, Image.NEAREST))


def full_mask(mask, size):
    """Маску растянуть до размера снимка, край сделать мягким в одну-две точки."""
    m = mask.resize(size, Image.BICUBIC)
    r = max(1.0, max(size) / 1400)
    m = m.filter(ImageFilter.GaussianBlur(r))
    return m.point([0 if v < 77 else 255 if v > 179 else int((v - 77) * 2.5) for v in range(256)])


def overlay(mask):
    """Картинка поверх снимка: всё, кроме предмета, затемнено, по краю предмета светлая линия."""
    from PIL import ImageChops
    dark = Image.new('RGBA', mask.size, (0, 0, 0, 0))
    dark.putalpha(ImageChops.invert(mask).point(lambda v: v * 150 // 255))
    edge = ImageChops.subtract(mask.filter(ImageFilter.MaxFilter(5)), mask.filter(ImageFilter.MinFilter(3)))
    line = Image.new('RGBA', mask.size, (255, 255, 255, 0))
    line.putalpha(edge)
    return Image.alpha_composite(dark, line)


def cut(im, mask):
    """Предмет на прозрачном фоне, обрезанный по своим границам. None, если маска пустая."""
    from PIL import ImageChops
    out = im.convert('RGBA')
    alpha = ImageChops.multiply(out.getchannel('A'), mask)
    box = alpha.getbbox()
    if not box:
        return None
    out.putalpha(alpha)
    return out.crop(box)


def place(background, obj, x, y, scale, flip=False):
    """Вставить предмет в другой снимок: x, y — левый верхний угол в точках фона, scale — множитель размера."""
    out = background.convert('RGB')
    o = obj.resize((max(1, round(obj.width * scale)), max(1, round(obj.height * scale))), Image.LANCZOS)
    if flip:
        o = o.transpose(Image.FLIP_LEFT_RIGHT)
    out.paste(o, (round(x), round(y)), o)
    return out


def download(folder=None):
    """Скачать файлы сети (около 110 МБ). Нужно один раз, при сборке программы."""
    import urllib.request
    folder = folder or model_dir()
    os.makedirs(folder, exist_ok=True)
    for name in (ENCODER, DECODER):
        path = os.path.join(folder, name)
        if not os.path.isfile(path):
            print('download', name, flush=True)
            urllib.request.urlretrieve(SOURCE + name, path + '.part')
            os.replace(path + '.part', path)


if __name__ == '__main__':
    download()
