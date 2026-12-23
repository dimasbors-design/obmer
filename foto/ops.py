"""Правка снимков: улучшение, цвет, разрезка на кусочки. Только Pillow, без окон."""
import math

from PIL import Image, ImageChops, ImageEnhance, ImageFilter, ImageStat


def _split(im):
    if im.mode == 'RGBA':
        return im.convert('RGB'), im.getchannel('A')
    return im.convert('RGB'), None


def _join(rgb, alpha):
    if alpha is not None:
        rgb = rgb.convert('RGBA')
        rgb.putalpha(alpha)
    return rgb


def _clip(x):
    return 0 if x < 0 else 255 if x > 255 else int(x + 0.5)


def adjust(im, brightness=0, contrast=0, saturation=0, warmth=0, sharpness=0, scale=1.0):
    """Все значения от -100 до 100, ноль — без изменений. scale — во сколько раз снимок уменьшен
    против настоящего: резкость на уменьшенном должна выглядеть так же, как потом на полном."""
    if not (brightness or contrast or saturation or warmth or sharpness):
        return im
    rgb, alpha = _split(im)
    if brightness or contrast or warmth:
        k = 1 + contrast / 100 if contrast <= 0 else 1 + contrast / 50
        add = brightness * 1.1
        lut = []
        for gain in (1 + warmth / 400, 1, 1 - warmth / 400):
            lut += [_clip(((v - 128) * k + 128 + add) * gain) for v in range(256)]
        rgb = rgb.point(lut)
    if saturation:
        rgb = ImageEnhance.Color(rgb).enhance(1 + saturation / 100)
    if sharpness > 0:
        rgb = rgb.filter(ImageFilter.UnsharpMask(radius=2 * scale, percent=int(sharpness * 2), threshold=2))
    elif sharpness < 0:
        rgb = rgb.filter(ImageFilter.GaussianBlur(-sharpness / 25 * scale))
    return _join(rgb, alpha)


def apply(base, adj, fx=None, power=100, mask=None, scale=1.0):
    """Снимок со всеми правками: эффект fx (уже готовая картинка) с силой power, потом цвет.
    mask — где правки видны (белое), остальное остаётся как в base."""
    im = base
    if fx is not None:
        im = fx if power >= 100 else Image.blend(base.convert(fx.mode), fx, power / 100)
    im = adjust(im, scale=scale, **adj)
    if mask is not None and im is not base:
        im = Image.composite(im.convert(base.mode), base, mask)
    return im


def auto_enhance(im):
    """Улучшение одним нажатием: растянуть тона, поправить слишком тёмный или светлый снимок,
    слегка выровнять цветовой оттенок, добавить немного сочности и резкости."""
    rgb, alpha = _split(im)
    small = rgb.copy()
    small.thumbnail((400, 400))
    hist = small.convert('L').histogram()
    total = sum(hist)
    def level(share):
        acc = 0
        for v, n in enumerate(hist):
            acc += n
            if acc >= total * share:
                return v
        return 255
    lo, hi, mid = level(0.005), level(0.995), level(0.5)
    if hi - lo < 16:
        lo, hi = 0, 255
    m = min(max((mid - lo) / (hi - lo), 0.05), 0.95)
    gamma = min(max(math.log(0.47) / math.log(m), 0.7), 1.45)   # середину тонов к 47 %
    mean = ImageStat.Stat(small).mean
    avg = sum(mean) / 3 or 1
    lut = []
    for ch in range(3):
        gain = min(max(avg / (mean[ch] or 1), 0.93), 1.07)      # оттенок: не больше 7 %
        lut += [_clip(255 * (min(max((v - lo) / (hi - lo), 0), 1) ** gamma) * gain) for v in range(256)]
    rgb = rgb.point(lut)
    rgb = ImageEnhance.Color(rgb).enhance(1.1)
    rgb = rgb.filter(ImageFilter.UnsharpMask(radius=2, percent=45, threshold=3))
    return _join(rgb, alpha)


def tile_boxes(w, h, cols, rows):
    """Прямоугольники кусочков слева направо, сверху вниз; покрывают снимок целиком."""
    xs = [round(w * i / cols) for i in range(cols + 1)]
    ys = [round(h * j / rows) for j in range(rows + 1)]
    return [(xs[i], ys[j], xs[i + 1], ys[j + 1]) for j in range(rows) for i in range(cols)]


def fit_side(im, side):
    """Уменьшить так, чтобы длинная сторона была не больше side."""
    if side and max(im.size) > side:
        im = im.copy()
        im.thumbnail((side, side), Image.LANCZOS)
    return im


SAVE_FORMATS = {'.jpg': 'JPEG', '.jpeg': 'JPEG', '.png': 'PNG', '.webp': 'WEBP',
                '.tif': 'TIFF', '.tiff': 'TIFF', '.bmp': 'BMP'}


def flat(im):
    """Снимок без прозрачности: прозрачное становится белым."""
    if im.mode != 'RGBA':
        return im.convert('RGB')
    bg = Image.new('RGB', im.size, (255, 255, 255))
    bg.paste(im, mask=im.getchannel('A'))
    return bg


def save(im, path, quality=92, exif=None):
    fmt = SAVE_FORMATS[path[path.rfind('.'):].lower()]
    kw = {}
    if fmt in ('JPEG', 'BMP') and im.mode == 'RGBA':
        bg = Image.new('RGB', im.size, (255, 255, 255))
        bg.paste(im, mask=im.getchannel('A'))
        im = bg
    if fmt in ('JPEG', 'WEBP'):
        kw['quality'] = quality
    if exif and fmt in ('JPEG', 'WEBP', 'PNG', 'TIFF'):
        kw['exif'] = exif
    im.save(path, fmt, **kw)


# ---------- Эффекты ----------

def _arr(im):
    import numpy as np
    return np.asarray(im, dtype=np.float32)


def _lines(rgb, side=1600, depth=0.9):
    """Тёмные линии по границам предметов: белый лист, чёрный контур."""
    import numpy as np
    g = fit_side(rgb, side).convert('L').filter(ImageFilter.MedianFilter(3))
    a = _arr(g)
    b = _arr(g.filter(ImageFilter.GaussianBlur(max(2, max(g.size) / 260))))
    m = np.clip((a / (b + 1) - (depth - 0.14)) / 0.14, 0, 1) * 255
    return Image.fromarray(m.astype('uint8')).resize(rgb.size, Image.BICUBIC)


def _vignette(rgb, power=0.6):
    g = Image.radial_gradient('L').resize(rgb.size, Image.BILINEAR)
    mask = g.point([_clip((v - 110) * 1.9 * power) for v in range(256)])
    return Image.composite(Image.new('RGB', rgb.size, (0, 0, 0)), rgb, mask)


def fx_pencil(rgb):
    import numpy as np
    g = rgb.convert('L').filter(ImageFilter.MedianFilter(3))
    blur = g.filter(ImageFilter.GaussianBlur(max(2, max(rgb.size) / 220)))
    # +14: в тёмных местах шум снимка не превращается в россыпь точек
    d = np.clip((_arr(g) + 14) / (_arr(blur) + 14), 0, 1) ** 2.4 * 255
    return Image.fromarray(d.astype('uint8')).convert('RGB')


def fx_color_pencil(rgb):
    soft = ImageEnhance.Color(rgb.filter(ImageFilter.GaussianBlur(max(1, max(rgb.size) / 500)))).enhance(1.4)
    soft = Image.blend(soft, Image.new('RGB', rgb.size, (255, 255, 255)), 0.3)
    return ImageChops.multiply(soft, fx_pencil(rgb))


def fx_cartoon(rgb):
    c = fit_side(rgb, 900).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MedianFilter(5))
    c = ImageEnhance.Color(c).enhance(1.4)
    c = c.quantize(colors=24, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB')
    c = c.filter(ImageFilter.MedianFilter(3)).resize(rgb.size, Image.BICUBIC)
    return ImageChops.multiply(c, _lines(rgb).convert('RGB'))


def fx_ink(rgb):
    return _lines(rgb, depth=0.93).convert('RGB')


def fx_paint(rgb):
    c = fit_side(rgb, 1000)
    c = ImageEnhance.Color(c).enhance(1.25)
    for _ in range(2):
        c = c.filter(ImageFilter.MedianFilter(7))
    c = c.resize(rgb.size, Image.BICUBIC)
    return c.filter(ImageFilter.UnsharpMask(radius=3, percent=60, threshold=2))


def fx_bw(rgb):
    return ImageEnhance.Contrast(rgb.convert('L')).enhance(1.1).convert('RGB')


def fx_sepia(rgb):
    from PIL import ImageOps
    return ImageOps.colorize(rgb.convert('L'), (35, 22, 10), (255, 242, 214))


def fx_vintage(rgb):
    lut = []
    for gain, lift in ((1.0, 34), (0.95, 30), (0.82, 26)):
        lut += [_clip(v * 0.8 * gain + lift) for v in range(256)]
    return _vignette(ImageEnhance.Color(rgb).enhance(0.7).point(lut), 0.5)


def fx_warm(rgb):
    return adjust(rgb, warmth=70, saturation=10, brightness=3)


def fx_cold(rgb):
    return adjust(rgb, warmth=-70, saturation=-5)


def fx_vivid(rgb):
    return adjust(rgb, saturation=55, contrast=12)


def fx_drama(rgb):
    c = ImageEnhance.Color(ImageEnhance.Contrast(rgb).enhance(1.45)).enhance(0.75)
    c = c.filter(ImageFilter.UnsharpMask(radius=max(3, max(rgb.size) / 300), percent=70, threshold=2))
    return _vignette(c, 0.7)


def fx_glow(rgb):
    blur = rgb.filter(ImageFilter.GaussianBlur(max(3, max(rgb.size) / 90)))
    return Image.blend(rgb, ImageChops.screen(rgb, blur), 0.6)


def fx_vignette(rgb):
    return _vignette(rgb, 0.9)


def fx_poster(rgb):
    from PIL import ImageOps
    return ImageOps.posterize(ImageEnhance.Color(rgb).enhance(1.3), 2)


def fx_pixel(rgb):
    s = rgb.copy()
    s.thumbnail((96, 96), Image.BILINEAR)
    return s.resize(rgb.size, Image.NEAREST)


def fx_lego(rgb):
    import lego
    return lego.picture(rgb)


def fx_negative(rgb):
    from PIL import ImageOps
    return ImageOps.invert(rgb)


EFFECTS = [
    ('Карандаш', fx_pencil), ('Цветной карандаш', fx_color_pencil), ('Мультфильм', fx_cartoon),
    ('Тушь', fx_ink), ('Живопись', fx_paint), ('Чёрно-белое', fx_bw), ('Сепия', fx_sepia),
    ('Старое фото', fx_vintage), ('Тёплый', fx_warm), ('Холодный', fx_cold), ('Сочный', fx_vivid),
    ('Драма', fx_drama), ('Мягкий свет', fx_glow), ('Виньетка', fx_vignette), ('Плакат', fx_poster),
    ('Пиксели', fx_pixel), ('Лего', fx_lego), ('Негатив', fx_negative),
]


def effect(im, name, strength=100):
    """Наложить эффект по названию; strength 0–100 — насколько сильно."""
    rgb, alpha = _split(im)
    out = dict(EFFECTS)[name](rgb)
    if strength < 100:
        out = Image.blend(rgb, out, strength / 100)
    return _join(out, alpha)


def combine(a, b, mode='side', opacity=50):
    """Совместить два снимка: 'side' — рядом, 'stack' — друг под другом,
    'blend' — второй поверх первого с прозрачностью opacity (0–100)."""
    from PIL import ImageOps
    a, b = a.convert('RGB'), b.convert('RGB')
    if mode == 'blend':
        return Image.blend(a, ImageOps.fit(b, a.size, Image.LANCZOS), opacity / 100)
    if mode == 'side':
        b = b.resize((max(1, round(b.width * a.height / b.height)), a.height), Image.LANCZOS)
        out = Image.new('RGB', (a.width + b.width, a.height))
        out.paste(a, (0, 0))
        out.paste(b, (a.width, 0))
    else:
        b = b.resize((a.width, max(1, round(b.height * a.width / b.width))), Image.LANCZOS)
        out = Image.new('RGB', (a.width, a.height + b.height))
        out.paste(a, (0, 0))
        out.paste(b, (0, a.height))
    return out
