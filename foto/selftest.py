"""Самопроверка: делает по образцу каждого формата, открывает их и пробует все правки.
Запуск: python foto.py --selftest [файл отчёта]. Код возврата 0 — всё в порядке."""
import os
import struct
import sys
import tempfile
import traceback

from PIL import Image, ImageDraw

import loader
import ops

SVG = ('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120">'
       '<rect width="160" height="120" fill="#3b82f6"/><circle cx="80" cy="60" r="40" fill="#fde047"/></svg>')


def picture(w=160, h=120):
    im = Image.linear_gradient('L').resize((w, h)).convert('RGB')
    d = ImageDraw.Draw(im)
    d.rectangle((10, 10, w // 2, h // 2), fill=(220, 40, 40))
    d.ellipse((w // 2, h // 3, w - 10, h - 10), fill=(40, 160, 220))
    return im


def write_psd(path, im):
    r, g, b = im.split()
    head = struct.pack('>4sH6xHIIHH', b'8BPS', 1, 3, im.height, im.width, 8, 3)
    with open(path, 'wb') as f:
        f.write(head + struct.pack('>III', 0, 0, 0) + struct.pack('>H', 0) + r.tobytes() + g.tobytes() + b.tobytes())


def make_samples(folder):
    """Образцы всех форматов, которые можно создать без фотоаппарата (кроме RAW)."""
    im = picture()
    out = []
    def add(name, fn):
        p = os.path.join(folder, name)
        fn(p)
        out.append(p)
    add('a.jpg', lambda p: im.save(p, quality=90))
    add('b.png', lambda p: im.convert('RGBA').save(p))
    add('c.gif', lambda p: im.save(p, save_all=True, append_images=[im.rotate(180)], duration=200, loop=0))
    add('d.webp', lambda p: im.save(p))
    add('e.avif', lambda p: im.save(p))
    add('f.bmp', lambda p: im.save(p))
    add('g.ico', lambda p: im.resize((64, 64)).save(p, sizes=[(16, 16), (64, 64)]))
    add('h.svg', lambda p: open(p, 'w').write(SVG))
    add('i.heic', lambda p: im.save(p))
    add('j.tif', lambda p: im.save(p))
    add('k.tga', lambda p: im.save(p))
    add('l.dds', lambda p: im.convert('RGBA').save(p))
    add('m.psd', lambda p: write_psd(p, im))
    return out


def run(report=None):
    lines, bad = [], 0
    def check(name, fn):
        nonlocal bad
        try:
            fn()
            lines.append('OK   ' + name)
        except Exception:
            bad += 1
            lines.append('FAIL ' + name + '\n' + traceback.format_exc())
    with tempfile.TemporaryDirectory() as tmp:
        if 'PySide6.QtWidgets' not in sys.modules or True:
            from PySide6.QtGui import QGuiApplication
            app = QGuiApplication.instance() or QGuiApplication(sys.argv[:1])
        samples = []
        check('создать образцы', lambda: samples.extend(make_samples(tmp)))
        for p in samples:
            def one(p=p):
                im = loader.load_pil(p)
                assert im.size[0] >= 64 and im.mode in ('RGB', 'RGBA'), (im.size, im.mode)
                t = loader.load_pil(p, thumb=64)
                assert t.height <= 64
                loader.info(p, im.size)
            check('открыть ' + os.path.basename(p), one)
        check('анимация GIF', lambda: len(loader.load_frames(os.path.join(tmp, 'c.gif'))) == 2 or 1 / 0)
        im = picture(400, 300)
        for name, _ in ops.EFFECTS:
            check('эффект ' + name, lambda n=name: ops.effect(im, n, 70).size == im.size or 1 / 0)
        check('улучшить', lambda: ops.auto_enhance(im))
        check('цвет', lambda: ops.adjust(im.convert('RGBA'), 20, -20, 30, -40, 50))
        check('совместить', lambda: [ops.combine(im, picture(), m, 40) for m in ('side', 'stack', 'blend')])
        for e in ('.jpg', '.png', '.webp', '.tif', '.bmp'):
            check('сохранить ' + e, lambda e=e: ops.save(im.convert('RGBA'), os.path.join(tmp, 'out' + e)))
        def trash():
            from send2trash import send2trash
            p = os.path.join(tmp, 'out.bmp')
            send2trash(p)
            assert not os.path.exists(p)
        if sys.platform == 'win32':
            check('удалить в корзину', trash)
        check('модуль RAW', lambda: __import__('rawpy'))
    text = '\n'.join(lines + ['', 'ИТОГО: %s' % ('всё в порядке' if not bad else 'ошибок: %d' % bad)])
    if report:
        with open(report, 'w', encoding='utf8') as f:
            f.write(text)
    else:
        if hasattr(sys.stdout, 'reconfigure'):       # консоль Windows не всегда умеет русские буквы
            sys.stdout.reconfigure(encoding='utf-8', errors='replace')
        print(text)
    return 1 if bad else 0
