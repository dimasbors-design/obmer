"""Проверка окна: вложенные папки, даты съёмки в фоне и верхняя полоса в узком окне.
Запуск: python tests/folder_check.py ПАПКА_ДЛЯ_СНИМКОВ_ОКНА"""
import datetime
import os
import shutil
import sys
import tempfile
import time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
if sys.platform != 'win32':
    os.environ.setdefault('QT_QPA_PLATFORM', 'offscreen')
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
os.environ['XDG_CONFIG_HOME'] = os.environ['XDG_DATA_HOME'] = tempfile.mkdtemp()

from PIL import Image
from PySide6.QtCore import QEventLoop, Qt, QTimer
from PySide6.QtWidgets import QApplication, QToolButton

import foto
import loader
import scan
import selftest

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
root = os.path.join(tempfile.mkdtemp(), 'Фото')


def picture(path, date, seed=0):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    ex = Image.Exif()
    ex.get_ifd(0x8769)[0x9003] = date.strftime('%Y:%m:%d %H:%M:%S')
    Image.new('RGB', (60, 40), (seed * 7 % 256, seed * 13 % 256, 90)).save(path, exif=ex)


def check(cond, text):
    print(('OK   ' if cond else 'FAIL ') + text)
    if not cond:
        sys.exit(1)


def rest(ms):
    """Пауза, в которой живёт и окно, и фоновый поток (QTest.qWait поток не пускает)."""
    loop = QEventLoop()
    QTimer.singleShot(ms, loop.quit)
    loop.exec()


def until(cond, sec=30):
    t = time.monotonic()
    while not cond() and time.monotonic() - t < sec:
        rest(30)
    return cond()


D = datetime.datetime
for i in range(3):
    picture(os.path.join(root, 'Дача', '2025', '05', 'd%d.jpg' % i), D(2025, 5, 1 + i), i)
picture(os.path.join(root, 'Дача', '2024', 'e.jpg'), D(2024, 1, 1))
picture(os.path.join(root, 'сам.jpg'), D(2020, 2, 2))
os.makedirs(os.path.join(root, 'Пусто', 'совсем'))
selftest.picture(1200, 800).save(os.path.join(root, 'Дача', '2025', '05', 'большой.jpg'))
N = 3500
many = os.path.join(root, 'много')
os.makedirs(many)
for i in range(N):                        # чем больше номер, тем старее снимок, а файл записан позже
    p = os.path.join(many, 'm%04d.jpg' % i)
    picture(p, D(2019, 1, 1) - datetime.timedelta(days=i), i)
    os.utime(p, (1700000000 + i, 1700000000 + i))

app = QApplication(sys.argv[:1])
app.setStyle('Fusion')
app.setStyleSheet(foto.STYLE)
w = foto.Window()
w.resize(1500, 860)
w.show()


def folder(*parts):
    p = os.path.join(root, *parts)
    w.dir_model.fetchMore(w.dir_model.index(os.path.dirname(p)))
    until(lambda: w.dir_model.index(p).isValid(), 5)
    w.tree_clicked(w.dir_model.index(p))
    rest(200)


names = lambda: [os.path.basename(p) for p in w.view]
check(w.nested.isChecked(), 'галочка «Со вложенными папками» включена с самого начала')
folder('Дача')
check(until(lambda: len(w.view) == 5), 'щелчок по «Дача» показывает снимки из 2025/05 и 2024: %s' % names())
check(names().index('d2.jpg') < names().index('d0.jpg') < names().index('e.jpg'), 'порядок по дате съёмки сквозь папки')
w.load(names().index('большой.jpg'))
rest(300)
w.grab().save(os.path.join(out, '30_vlozhennye.png'))
w.nested.click()
check(len(w.view) == 0 and 'Включите слева' in w.canvas.hint, 'без галочки в самой «Дача» снимков нет, есть подсказка')
folder('Дача', '2024')
w.nested.click()
check(w.settings.value('nested') == 'true' and names() == ['e.jpg'], 'галочка вернулась и запомнилась')
folder('Пусто')
check(until(lambda: w.scan_left == 0 and w.scan.listed) and 'вложенных папках снимков нет' in w.canvas.hint, 'пустая папка говорит об этом')

real = loader.date_taken
loader.date_taken = lambda p: (time.sleep(.002), real(p))[1]        # как на обычном жёстком диске
t = time.monotonic()
w.open_folder(many)
took = time.monotonic() - t
check(len(w.view) == N, 'в большой папке %d снимков, открылась за %.1f с' % (len(w.view), took))
check(w.scan_left > 0, 'даты дочитываются в фоне, осталось %d' % w.scan_left)
check('дочитываю даты' in w.status.text(), 'об этом сказано внизу: %s' % w.status.text())
w.grab().save(os.path.join(out, '31_daty.png'))
worst = 0
while w.scan_left and time.monotonic() - t < 60:
    a = time.monotonic()
    rest(10)
    worst = max(worst, time.monotonic() - a)
check(w.scan_left == 0, 'даты дочитаны за %.1f с, самая долгая заминка окна %.2f с' % (time.monotonic() - t, worst))
rest(200)
check(names() == ['m%04d.jpg' % i for i in range(N)], 'порядок «Сначала новые» — по дате съёмки')
check(w.idx == 0, 'снимок ещё не выбирали: показан самый новый')

keep = w.view[1200]
w.load(1200)
w.fresh = False
w.sort.setCurrentIndex(1)
check(w.path() == keep and w.idx == N - 1 - 1200, 'при смене порядка снимок остаётся на экране')
w.sort.setCurrentIndex(0)

w2 = scan.Dates(w.dates.path)
loader.date_taken = lambda *a: check(False, 'дата прочитана заново')
until(lambda: os.path.exists(w.dates.path), 5)
again = scan.Scan(many, True, w.is_media, w2)
t = time.monotonic()
ready = again.open()
check(ready and again.meta[os.path.join(many, 'm0007.jpg')][0] == D(2019, 1, 1) - datetime.timedelta(days=7),
      'второй раз даты берутся из памяти программы: %.2f с' % (time.monotonic() - t))
loader.date_taken = real
picture(os.path.join(many, 'm0007.jpg'), D(2022, 2, 2))
third = scan.Scan(many, True, w.is_media, scan.Dates(w.dates.path))
third.open()
check(third.meta[os.path.join(many, 'm0007.jpg')][0] == D(2022, 2, 2), 'изменённый файл перечитан')

# верхняя полоса
w.open_folder(os.path.join(root, 'Дача'))
until(lambda: w.scan.listed and not w.scan_left)


def bar(width):
    w.resize(width, 760)
    rest(150)
    out = [b for b in w.bar.findChildren(QToolButton) if b.isVisible()]
    ext = [b for b in out if b.objectName() == 'qt_toolbar_ext_button']
    return [b.text() for b in out if b not in ext], ext, w.bar.toolButtonStyle(), max(b.mapTo(w, b.rect().topRight()).x() for b in out)


for width in (1600, 1280, 1080, 900, 760, 620):
    got, ext, style, right = bar(width)
    w.grab().save(os.path.join(out, '32_polosa_%d.png' % width))
    width = w.width()                      # уже определённого предела окно не сжимается
    print('     %d: %s, %d кнопок, правый край %d' % (width, 'значки' if style == Qt.ToolButtonIconOnly else 'надписи', len(got), right))
    check(not ext and right < width, 'при ширине %d ничего не уходит за край' % width)
    check('Ещё ▾' in got and 'Сохранить копию' in got and 'Удалить' in got, 'при ширине %d видны «Сохранить копию», «Удалить» и «Ещё»' % width)
    check(w.sort.isVisible() and w.search.isVisible(), 'при ширине %d видны порядок и поиск' % width)
    if width >= 1080:
        check(len(got) == 12, 'при ширине %d на месте все кнопки' % width)
w.settings.setValue('bar', ','.join(t[0] for t in foto.TOOLS))
w.build_bar()
got, ext, style, right = bar(900)
check(not ext and 'Удалить' in got and 'Ещё ▾' in got, 'все 22 кнопки в узком окне: лишние ушли в «Ещё», на виду %d' % len(got))
bar(1900)
w.close()
print('ГОТОВО')
shutil.rmtree(os.path.dirname(root), ignore_errors=True)
