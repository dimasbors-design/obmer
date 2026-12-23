"""Дата съёмки. Правило то же, что в укладчике («Чистка PiCi», meta.go): сведения внутри снимка или видео,
потом дата в имени файла. Имя вида «2019-03-03 12-00-00» даёт укладчик, когда дату поставил человек:
оно важнее сведений внутри, если расходится с ними больше чем на сутки."""
import datetime
import os
import re
import struct

VIDEO = {'.mp4', '.mov', '.m4v', '.3gp', '.3g2', '.avi', '.mts', '.m2ts', '.mpg', '.mpeg', '.wmv', '.mkv',
         '.webm', '.vob', '.flv', '.mod', '.tod', '.asf'}
NAME = re.compile(r'(?:^|[^0-9])((?:19|20)\d\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])'
                  r'(?:[-_ T.]?([01]\d|2[0-3])[-_.:h]?([0-5]\d)[-_.:m]?([0-5]\d))?(?:[^0-9]|$)', re.A)
OWN = re.compile(r'\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}(?:\D|$)', re.A)
EXIF = re.compile(r'(\d{4})([:/-])(\d\d)\2(\d\d)[ T](\d\d):(\d\d):(\d\d)', re.A)
ISO = re.compile(rb'((?:19|20)\d\d)-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)')
IDIT = re.compile(r'[A-Z][a-z]{2} ([A-Z][a-z]{2}) +(\d{1,2}) (\d\d):(\d\d):(\d\d) (\d{4})', re.A)
MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
DAY = datetime.timedelta(days=1)


def _make(*parts):
    """Дата из чисел или None, если такого дня не бывает или год явно неверный."""
    try:
        d = datetime.datetime(*map(int, parts))
    except ValueError:
        return None
    return d if d.year >= 1980 and d < datetime.datetime.now() + 2 * DAY else None


def in_name(name):
    m = NAME.search(os.path.splitext(name)[0])
    if not m:
        return None
    return _make(*m.groups()[:3], *(m.groups()[3:] if m[4] else (12, 0, 0)))


def _exif_text(b):
    m = EXIF.match(b.decode('latin-1').strip('\0 \t\r\n'))
    return _make(m[1], m[3], m[4], m[5], m[6], m[7]) if m else None


def _tiff(f, base):
    """Дата из блока TIFF, который начинается с места base: снято, оцифровано, изменено."""
    f.seek(base)
    head = f.read(8)
    order = {b'II': '<', b'MM': '>'}.get(head[:2])
    if not order or len(head) < 8:
        return None
    todo, seen, got = [struct.unpack(order + 'I', head[4:])[0]], set(), {}
    while todo and len(seen) < 8:
        off = todo.pop(0)
        if off <= 0 or off in seen:
            continue
        seen.add(off)
        f.seek(base + off)
        n = f.read(2)
        n = struct.unpack(order + 'H', n)[0] if len(n) == 2 else 0
        rows = f.read(n * 12) if n <= 1000 else b''
        for i in range(0, len(rows) - 11, 12):
            tag, kind, count, val = struct.unpack(order + 'HHII', rows[i:i + 12])
            if tag == 0x8769:
                todo.append(val)
            elif tag in (0x9003, 0x9004, 0x0132) and kind == 2 and count >= 19 and tag not in got:
                f.seek(base + val)
                got[tag] = f.read(min(count, 64))
    return next((d for d in (_exif_text(got[t]) for t in (0x9003, 0x9004, 0x0132) if t in got) if d), None)


def _scan(f, limit):
    """Блок EXIF где-то в начале файла: JPG, HEIC, WebP, CR3, AVI."""
    f.seek(0)
    buf = f.read(limit)
    for mark, skip in ((b'Exif\0\0', 6), (b'II*\0', 0), (b'MM\0*', 0)):
        at = -1
        for _ in range(8):
            at = buf.find(mark, at + 1)
            if at < 0:
                break
            d = _tiff(f, at + skip)
            if d:
                return d
    return None


def _mp4(f, size):
    """MP4 и MOV: местное время с поясом, если его записали, иначе время файла внутри (всемирное)."""
    off = 0
    while off + 8 <= size:
        f.seek(off)
        h = f.read(16)
        n, head = struct.unpack('>I', h[:4])[0], 8
        if n == 1 and len(h) == 16:
            n, head = struct.unpack('>Q', h[8:])[0], 16
        elif n == 0:
            n = size - off
        if n < head:
            return None
        if h[4:8] == b'moov':
            f.seek(off + head)
            moov = f.read(min(n - head, 32 << 20))
            m = ISO.search(moov)
            d = _make(*m.groups()) if m else None
            if d:
                return d
            at = moov.find(b'mvhd')
            p = moov[at + 4:at + 16]
            if at < 4 or len(p) < 12:
                return None
            sec = struct.unpack('>Q', p[4:12])[0] if p[0] == 1 else struct.unpack('>I', p[4:8])[0]
            try:
                d = datetime.datetime.fromtimestamp(sec - 2082844800) if sec > 2082844800 else None
            except (OSError, OverflowError, ValueError):
                return None
            return _make(*d.timetuple()[:6]) if d else None
        off += n
    return None


def _avi(f):
    f.seek(0)
    buf = f.read(256 * 1024)
    at = buf.find(b'IDIT')
    if at >= 0:
        n = struct.unpack('<I', (buf[at + 4:at + 8] + b'\0' * 4)[:4])[0]
        text = buf[at + 8:at + 8 + n] if n < 64 else b''
        m = IDIT.match(text.decode('latin-1').strip('\0 \r\n'))
        d = _make(m[6], MONTHS.index(m[1]) + 1, *m.groups()[1:5]) if m and m[1] in MONTHS else _exif_text(text)
        if d:
            return d
    return _scan(f, 256 * 1024)


def _mts(f):
    """AVCHD с видеокамер: дата в служебном блоке MDPM, цифры записаны парами."""
    f.seek(0)
    buf = f.read(4 << 20)
    at = buf.find(b'MDPM')
    if at < 0 or at + 5 >= len(buf):
        return None
    got = {}
    for k in range(buf[at + 4]):
        p = at + 5 + k * 5
        if p + 5 <= len(buf):
            got[buf[p]] = [(b >> 4) * 10 + (b & 15) for b in buf[p + 1:p + 5]]
    if 0x18 not in got or 0x19 not in got:
        return None
    a, b = got[0x18], got[0x19]
    return _make(a[1] * 100 + a[2], a[3], *b)


def inside(path):
    """Дата, записанная внутри файла, или None."""
    e = os.path.splitext(path)[1].lower()
    try:
        with open(path, 'rb') as f:
            if e in ('.mp4', '.mov', '.m4v', '.3gp', '.3g2'):
                return _mp4(f, os.path.getsize(path))
            if e == '.avi':
                return _avi(f)
            if e in ('.mts', '.m2ts'):
                return _mts(f)
            if e in VIDEO:
                return None
            if f.read(4) in (b'II*\0', b'MM\0*'):
                d = _tiff(f, 0)
                if d:
                    return d
            return _scan(f, 256 * 1024 if e in ('.jpg', '.jpeg', '.jpe', '.jfif', '.png', '.gif') else 2 << 20)
    except (OSError, struct.error):
        return None


def when(path):
    """(дата, известна ли дата съёмки). Если не известна, это дата файла."""
    name = os.path.basename(path)
    d, named = inside(path), in_name(name)
    if d is None or named and OWN.match(name) and abs(named - d) > DAY:
        d = named or d
    return (d, True) if d else (of_file(path), False)


def of_file(path):
    try:
        return datetime.datetime.fromtimestamp(os.path.getmtime(path))
    except (OSError, OverflowError, ValueError):
        return datetime.datetime.fromtimestamp(0)
