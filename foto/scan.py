"""Список снимков папки и даты съёмки. Долгая часть работы идёт в фоне, прочитанные даты запоминаются."""
import datetime
import json
import os
import threading
import time

import dates as taken
import files

LIMIT = 50000           # больше за один раз не показываем
QUICK = 0.4             # столько секунд можно читать сразу, остальное дочитывает фон
HIDDEN = 2 | 4          # скрытые и системные папки Windows (AppData и подобные)
KEEP = 300000           # сколько дат помнить


def is_root(folder):
    return os.path.dirname(os.path.abspath(folder)) == os.path.abspath(folder)


def skip(name):
    """Служебные папки: скрытые, миниатюры сетевого диска (@eaDir), наша папка-корзина."""
    return name[:1] in '.$@' or name.lower() in ('system volume information', files.BIN.lower())


def walk(folder, nested, is_media):
    """Снимки папки: (путь, размер, время файла). Ошибка чтения самой папки идёт наверх, вложенных — нет."""
    todo = [folder]
    first = True
    while todo:
        cur = todo.pop()
        dirs = []
        try:
            with os.scandir(cur) as it:
                for e in it:
                    try:
                        if e.is_file():
                            if is_media(e.name):
                                st = e.stat()
                                yield e.path, st.st_size, st.st_mtime
                        elif nested and not skip(e.name) and e.is_dir(follow_symlinks=False):
                            if not getattr(e.stat(follow_symlinks=False), 'st_file_attributes', 0) & HIDDEN:
                                dirs.append(e.path)
                    except OSError:
                        continue
        except OSError:
            if first:
                raise
        first = False
        todo += sorted(dirs, reverse=True)


class Dates:
    """Прочитанные даты съёмки: путь → (время файла, размер, дата, дата ли это съёмки). Живут между запусками."""

    def __init__(self, path):
        self.path = path
        self.data = None
        self.changed = 0
        self.lock = threading.Lock()

    def _load(self):
        if self.data is None:
            try:
                with open(self.path, encoding='utf-8') as f:
                    self.data = json.load(f)
            except (OSError, ValueError):
                self.data = {}

    def get(self, path, size, mtime):
        with self.lock:
            self._load()
            r = self.data.get(path)
        if r and len(r) == 4 and r[0] == int(mtime) and r[1] == size:       # три поля было до общего правила дат
            return datetime.datetime.fromisoformat(r[2]), bool(r[3])
        return None

    def put(self, path, size, mtime, date, known):
        with self.lock:
            self._load()
            self.data[path] = [int(mtime), size, date.isoformat(timespec='seconds'), int(known)]
            self.changed += 1

    def read(self, path, size, mtime):
        """Дата из памяти, а если её там нет, из самого файла."""
        got = self.get(path, size, mtime)
        if got is None:
            got = taken.when(path)
            self.put(path, size, mtime, *got)
        return got

    def save(self):
        with self.lock:
            if not self.changed:
                return
            if len(self.data) > KEEP:                       # самые старые записи забываем
                self.data = dict(list(self.data.items())[-KEEP:])
            tmp = self.path + '.tmp'
            try:
                os.makedirs(os.path.dirname(self.path), exist_ok=True)
                with open(tmp, 'w', encoding='utf-8') as f:
                    json.dump(self.data, f, ensure_ascii=False, separators=(',', ':'))
                os.replace(tmp, self.path)
                self.changed = 0
            except OSError:
                pass


def file_date(mtime):
    try:
        return datetime.datetime.fromtimestamp(mtime)
    except (OSError, OverflowError, ValueError):
        return datetime.datetime.fromtimestamp(0)


class Scan:
    """Чтение одной папки. open() быстро отдаёт то, что успели, run() в отдельном потоке доделывает остальное."""

    def __init__(self, folder, nested, is_media, dates):
        self.source = walk(folder, nested and not is_root(folder), is_media)
        self.dates = dates
        self.meta = {}              # путь -> (дата, размер файла, дата ли это съёмки)
        self.wait = []              # у этих дата пока взята у файла: (путь, размер, время файла)
        self.listed = False         # список файлов собран целиком
        self.cut = False            # снимков больше, чем LIMIT
        self.stopped = False

    def _take(self, until=None):
        """Собирать список до конца или до момента until."""
        for n, (p, size, mtime) in enumerate(self.source, 1):
            d = self.dates.get(p, size, mtime)
            self.meta[p] = (d[0], size, d[1]) if d else (file_date(mtime), size, False)
            if d is None:
                self.wait.append((p, size, mtime))
            if len(self.meta) >= LIMIT:
                self.cut = True
                break
            if self.stopped or until and n % 32 == 0 and time.monotonic() > until:
                return
        self.listed = True

    def _date(self):
        p, size, mtime = self.wait[-1]
        d, known = self.dates.read(p, size, mtime)
        self.meta[p] = (d, size, known)
        self.wait.pop()

    def open(self):
        """Первые полсекунды. Возвращает True, если в фоне делать уже нечего."""
        self._take(time.monotonic() + QUICK)
        if self.listed:
            until = time.monotonic() + QUICK
            while self.wait and time.monotonic() < until:
                self._date()
        return self.listed and not self.wait

    def run(self, listed, progress):
        """Остальное, в фоне. listed() — собран весь список, progress(осталось) — раз в полсекунды."""
        if not self.listed:
            self._take()
            if self.stopped:
                return
            listed()
        tick = time.monotonic()
        while self.wait and not self.stopped:
            self._date()
            if time.monotonic() - tick > .5:
                tick = time.monotonic()
                progress(len(self.wait))
        self.dates.save()
