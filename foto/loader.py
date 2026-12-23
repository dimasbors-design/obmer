"""Чтение снимков разных форматов и сведений о них. Без окон: работает и в проверках."""
import io
import json
import os

from PIL import ExifTags, Image, ImageOps

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except Exception:  # нет библиотеки: HEIC просто не откроется
    pillow_heif = None
try:
    import rawpy
except Exception:
    rawpy = None

import dates

Image.MAX_IMAGE_PIXELS = 400_000_000

RAW_EXT = {'.cr2', '.cr3', '.nef', '.arw', '.dng', '.orf', '.rw2', '.raf', '.pef', '.srw'}
EXT = {'.jpg', '.jpeg', '.jfif', '.png', '.gif', '.webp', '.avif', '.bmp', '.ico', '.svg',
       '.heic', '.heif', '.tif', '.tiff', '.tga', '.dds', '.psd'} | RAW_EXT
VIDEO_EXT = {'.mp4', '.mov', '.m4v', '.avi', '.mkv', '.wmv', '.webm', '.3gp', '.mts', '.mpg'}
MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа',
          'сентября', 'октября', 'ноября', 'декабря']


def ext(path):
    return os.path.splitext(path)[1].lower()


def is_image(path):
    return ext(path) in EXT


def is_video(path):
    return ext(path) in VIDEO_EXT


def _svg(path, size):
    from PySide6.QtCore import QSize, Qt
    from PySide6.QtGui import QImage, QPainter
    from PySide6.QtSvg import QSvgRenderer
    r = QSvgRenderer(path)
    if not r.isValid():
        raise ValueError('не удалось прочитать SVG')
    s = r.defaultSize()
    if s.isEmpty():
        s = QSize(512, 512)
    s = s.scaled(size, size, Qt.KeepAspectRatio)
    img = QImage(s, QImage.Format_RGBA8888)
    img.fill(0)
    p = QPainter(img)
    r.render(p)
    p.end()
    return Image.frombuffer('RGBA', (img.width(), img.height()), bytes(img.constBits()),
                            'raw', 'RGBA', img.bytesPerLine(), 1).copy()


def _raw(path, thumb):
    with rawpy.imread(path) as raw:
        try:
            t = raw.extract_thumb()
            if t.format == rawpy.ThumbFormat.JPEG:
                im = Image.open(io.BytesIO(t.data))
                im.load()
            else:
                im = Image.fromarray(t.data)
            if thumb or max(im.size) >= 1400:   # маленькое превью годится только для миниатюры
                return ImageOps.exif_transpose(im)
        except Exception:
            pass
        return Image.fromarray(raw.postprocess(use_camera_wb=True, half_size=bool(thumb)))


def load_pil(path, thumb=None):
    """Снимок как картинка Pillow (RGB или RGBA), уже повёрнутая как надо.
    thumb — размер миниатюры; тогда читается быстрее и уменьшается."""
    e = ext(path)
    if e == '.svg':
        im = _svg(path, thumb or 2000)
    elif e in RAW_EXT:
        if rawpy is None:
            raise ValueError('нет модуля для RAW')
        im = _raw(path, thumb)
    else:
        im = Image.open(path)
        if thumb and im.format == 'JPEG':
            im.draft('RGB', (thumb * 2, thumb * 2))
        if e == '.ico':   # в значке несколько размеров: берём самый большой
            im.size = max(im.info.get('sizes', [im.size]))
        im = ImageOps.exif_transpose(im)
        im.load()
    if im.mode not in ('RGB', 'RGBA'):
        has_alpha = im.mode in ('LA', 'PA') or 'transparency' in im.info
        im = im.convert('RGBA' if has_alpha else 'RGB')
    if thumb:
        im.thumbnail((thumb * 2, thumb), Image.LANCZOS)
    return im


def thumbs_cli(task):
    """Миниатюры для укладчика, когда Windows не знает формат. В файле task список [[откуда, куда, размер], …]."""
    with open(task, encoding='utf-8') as f:
        jobs = json.load(f)
    for src, dst, size in jobs:
        try:
            im = load_pil(src, thumb=size)
            im.thumbnail((size, size), Image.LANCZOS)
            im.convert('RGB').save(dst + '.tmp', 'JPEG', quality=82)
            os.replace(dst + '.tmp', dst)
        except Exception:                       # не открылся: укладчик подпишет его форматом
            pass
    return 0


def dimensions(path):
    """Размер снимка в точках, не читая его целиком. None, если так не узнать."""
    if ext(path) in RAW_EXT or ext(path) == '.svg' or is_video(path):
        return None
    try:
        with Image.open(path) as im:
            turned = im.getexif().get(274) in (5, 6, 7, 8)
            return im.size[::-1] if turned else im.size
    except Exception:
        return None


def load_frames(path, limit=400):
    """Кадры анимации [(картинка, мс)] или None, если снимок обычный."""
    if ext(path) not in ('.gif', '.webp', '.png', '.avif'):
        return None
    im = Image.open(path)
    n = getattr(im, 'n_frames', 1)
    if n < 2:
        return None
    frames = []
    for i in range(min(n, limit)):
        im.seek(i)
        frames.append((im.convert('RGBA'), max(20, int(im.info.get('duration', 100) or 100))))
    return frames


def _exif(path):
    """Сведения снимка тремя словарями: основные, съёмка, место. None, если их нет."""
    if ext(path) in ('.svg', '.dds', '.tga', '.bmp', '.ico', '.gif', '.psd') or is_video(path):
        return None
    try:
        with Image.open(path) as im:
            ex = im.getexif()
            out = [dict(ex), {}, {}]
            for i, ifd in ((1, ExifTags.IFD.Exif), (2, ExifTags.IFD.GPSInfo)):
                try:
                    out[i] = dict(ex.get_ifd(ifd))
                except Exception:
                    pass
            return out
    except Exception:
        return None


def date_text(d):
    return '%d %s %d, %02d:%02d' % (d.day, MONTHS[d.month - 1], d.year, d.hour, d.minute)


def size_text(n):
    if n < 1024:
        return '%d Б' % n
    if n < 1024 * 1024:
        return '%.0f КБ' % (n / 1024)
    return ('%.1f МБ' % (n / 1024 / 1024)).replace('.', ',')


def _num(v):
    try:
        return float(v)
    except Exception:
        return None


def _gps(g):
    try:
        def deg(v, ref):
            d = float(v[0]) + float(v[1]) / 60 + float(v[2]) / 3600
            return -d if ref in ('S', 'W') else d
        if 2 in g and 4 in g:
            return round(deg(g[2], g.get(1, 'N')), 6), round(deg(g[4], g.get(3, 'E')), 6)
    except Exception:
        pass
    return None


def info(path, size=None):
    """Сведения о снимке: список (название, значение) и место съёмки (широта, долгота) или None."""
    rows = [('Файл', os.path.basename(path)), ('Папка', os.path.dirname(path))]
    try:
        rows.append(('Размер файла', size_text(os.path.getsize(path))))
    except OSError:
        pass
    if size:
        mp = size[0] * size[1] / 1e6
        rows.append(('Разрешение', '%d × %d (%s Мп)' % (size[0], size[1], ('%.1f' % mp).replace('.', ','))))
    ex = _exif(path)
    d, known = dates.when(path)
    rows.append(('Снято' if known else 'Дата файла', date_text(d)))
    gps = None
    if ex:
        main, sub, place = ex
        make, model = (str(main.get(k) or '').strip('\x00 ') for k in (271, 272))
        cam = model if model.lower().startswith(make.lower().split(' ')[0]) and make else (make + ' ' + model).strip()
        if cam:
            rows.append(('Камера', cam))
        if sub.get(42036):
            rows.append(('Объектив', str(sub[42036]).strip('\x00 ')))
        t = _num(sub.get(33434))
        if t:
            rows.append(('Выдержка', ('1/%d с' % round(1 / t)) if t < 1 else ('%g с' % t)))
        f = _num(sub.get(33437))
        if f:
            rows.append(('Диафрагма', 'f/%g' % round(f, 1)))
        iso = sub.get(34855)
        if iso:
            rows.append(('ISO', str(iso[0] if isinstance(iso, tuple) else iso)))
        fl = _num(sub.get(37386))
        if fl:
            rows.append(('Фокусное', '%g мм' % round(fl, 1)))
        gps = _gps(place)
        if gps:
            rows.append(('Место', '%.5f, %.5f' % gps))
    return rows, gps
