"""Связка с укладчиком («Чистка PiCi», вкладка «Фото»). Программы знают друг о друге по двум маленьким файлам
в папке DomoPlan: укладчик пишет, где архив, какие в нём ящики и какого цвета окно, мы пишем, где лежим."""
import collections
import json
import os
import re
import sys

import files
import scan

NO_DATE = 'Без даты'
MAX_BOXES = 27
YEAR = re.compile(r'(19|20)\d\d')
MONTH = re.compile(r'0[1-9]|1[0-2]')


def home():
    if os.environ.get('DOMOPLAN_DIR'):          # для проверок
        return os.environ['DOMOPLAN_DIR']
    base = os.environ.get('LOCALAPPDATA') or os.environ.get('XDG_DATA_HOME') or os.path.expanduser('~/.local/share')
    return os.path.join(base, 'DomoPlan')


def tell():
    """Сообщить укладчику, чем открывать снимок по кнопке «Править»."""
    cmd = [sys.executable] if getattr(sys, 'frozen', False) else [
        sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'foto.py')]
    path = os.path.join(home(), 'просмотр.json')
    try:
        os.makedirs(home(), exist_ok=True)
        with open(path + '.tmp', 'w', encoding='utf-8') as f:
            json.dump({'cmd': cmd}, f, ensure_ascii=False)
        os.replace(path + '.tmp', path)
    except OSError:
        pass


class Link:
    """То, что рассказал укладчик. refresh() перечитывает его файл, только если тот изменился."""

    def __init__(self):
        self.stamp = None
        self.archive = ''
        self.month_min = 10
        self.accent = self.ground = ''
        self.order, self.hidden = [], set()
        self.refresh()

    def refresh(self):
        path = os.path.join(home(), 'укладчик.json')
        try:
            st = os.stat(path)
            stamp = (st.st_mtime_ns, st.st_size)
            if stamp == self.stamp:
                return False
            with open(path, encoding='utf-8') as f:
                d = json.load(f)
        except (OSError, ValueError):
            return False
        self.stamp = stamp
        self.archive = os.path.normpath(d['archive']) if d.get('archive') else ''
        self.month_min = int(d.get('monthMin') or 0)
        self.accent, self.ground = d.get('theme') or '', d.get('bg') or ''
        self.order = [n.lower() for n in d.get('boxes') or []]
        self.hidden = {n.lower() for n in d.get('noBox') or []}
        return True

    def boxes(self):
        """Папки ящиков по порядку номеров. Папка, которую завели только что, встаёт в конец, как в укладчике."""
        if not self.archive:
            return []
        try:
            names = [e.name for e in os.scandir(self.archive) if e.is_dir()]
        except OSError:
            return []
        names = sorted((n for n in names if not scan.skip(n) and not YEAR.fullmatch(n) and n.lower() != NO_DATE.lower()
                        and n.lower() not in self.hidden), key=str.lower)
        at = {n: i for i, n in enumerate(self.order)}
        names.sort(key=lambda n: at.get(n.lower(), len(at)))
        return [os.path.join(self.archive, n) for n in names[:MAX_BOXES]]


def folder_date(folder):
    """(год, месяц) папки «2025» или «2025\\05»; месяц 0, если папка только с годом; None, если папка не с датой."""
    parent, name = os.path.split(folder)
    if MONTH.fullmatch(name) and YEAR.fullmatch(os.path.basename(parent)):
        return int(os.path.basename(parent)), int(name)
    return (int(name), 0) if YEAR.fullmatch(name) else None


class Layout:
    """Куда в ящике класть снимок: «2025» или «2025\\05». Правило то же, что в укладчике: отдельная папка месяца
    появляется, когда за месяц набралось month_min фото, а за год вчетверо больше."""

    def __init__(self, box, month_min, when):
        """when(путь, размер, время файла) возвращает (дата, известна ли дата съёмки)."""
        self.box, self.month_min = box, month_min
        self.years, self.months = collections.Counter(), collections.Counter()
        try:
            for path, size, mtime in scan.walk(box, True, files.is_media):
                got = folder_date(os.path.dirname(path))
                if os.path.basename(os.path.dirname(path)).lower() == NO_DATE.lower():
                    continue
                if not got or not got[1]:                       # месяц виден только по самому снимку
                    d, known = when(path, size, mtime)
                    if not got:
                        if not known:
                            continue
                        got = d.year, d.month
                    elif known and d.year == got[0]:
                        got = d.year, d.month
                self.add(*got)
        except OSError:
            pass

    def add(self, year, month, n=1):
        self.years[year] += n
        if month:
            self.months[year, month] += n

    def folder(self, date, known):
        if not known:
            return os.path.join(self.box, NO_DATE)
        year = os.path.join(self.box, '%04d' % date.year)
        if self.month_min > 0 and (self.years[date.year] < 4 * self.month_min
                                   or self.months[date.year, date.month] < self.month_min):
            return year
        return os.path.join(year, '%02d' % date.month)


def tidy_up(folder, box):
    """После «Вернуть» убрать пустые папки года и месяца, которые остались в ящике."""
    while folder != box and folder.startswith(box) and (
            folder_date(folder) or os.path.basename(folder).lower() == NO_DATE.lower()):
        try:
            os.rmdir(folder)                    # непустую папку система не удалит
        except OSError:
            return
        folder = os.path.dirname(folder)
