"""Проверка: следующий снимок читается заранее, у видео в ленте и плитке виден кадр, миниатюры для укладчика.
Запуск: python tests/ahead_check.py ПАПКА_ДЛЯ_СНИМКОВ_ОКНА"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
if sys.platform != 'win32':
    os.environ.setdefault('QT_QPA_PLATFORM', 'offscreen')
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
os.environ['XDG_CONFIG_HOME'] = os.environ['XDG_DATA_HOME'] = os.environ['DOMOPLAN_DIR'] = tempfile.mkdtemp()

from PIL import Image
from PySide6.QtCore import QEventLoop, QSettings, QSize, Qt, QTimer
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication

import ahead
import foto
import selftest

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
root = os.path.join(os.path.realpath(tempfile.mkdtemp()), 'Фото')
os.makedirs(root)


def check(cond, text):
    print(('OK   ' if cond else 'FAIL ') + text)
    if not cond:
        sys.exit(1)


def until(cond, sec=30):
    t = time.monotonic()
    while not cond() and time.monotonic() - t < sec:
        loop = QEventLoop()
        QTimer.singleShot(20, loop.quit)
        loop.exec()
    return cond()


P = lambda n: os.path.join(root, n)
for i in range(6):
    selftest.picture(2400, 1600 + i * 10).save(P('%d.jpg' % i), quality=90)
shutil.copy(os.path.join(HERE, 'sample.mp4'), P('видео.mp4'))
with open(P('битое.mp4'), 'wb') as f:
    f.write(b'\0' * 5000)

# ---------- миниатюры для укладчика ----------
want = P('0.heic')
Image.open(P('0.jpg')).save(want)
small = [os.path.join(os.path.dirname(root), n) for n in ('heic.jpg', 'нет.jpg')]
task = os.path.join(os.path.dirname(root), 'задание.json')
with open(task, 'w', encoding='utf-8') as f:
    json.dump([[P('битое.mp4'), small[1], 400], [want, small[0], 400]], f, ensure_ascii=False)
got = subprocess.run([sys.executable, os.path.join(HERE, '..', 'foto.py'), '--thumbs', task], timeout=120)
check(got.returncode == 0 and Image.open(small[0]).size == (400, 267) and not os.path.exists(small[1]),
      'HEIC для укладчика уменьшен до 400 точек, негодный файл пропущен')
os.remove(want)

# ---------- следующий снимок заранее ----------
if os.environ.get('GITHUB_ACTIONS'):          # в Windows настройки общие с прошлой проверкой
    QSettings('DomoPlan', 'Foto').clear()
app = QApplication(sys.argv[:1])
app.setStyle('Fusion')
w = foto.Window()
w.resize(1300, 800)
w.show()
w.sort_mode = 2                               # по имени
reads = []
plain = ahead.read
foto.read = lambda p: reads.append(os.path.basename(p)) or plain(p)
w.open_path(P('0.jpg'))
until(lambda: w.scan.listed and not w.scan_left)
name = lambda: os.path.basename(w.path())
ready = lambda n: until(lambda: w.ahead.path == P(n) and w.ahead.job.done(), 10)
check(name() == '0.jpg' and ready('1.jpg'), 'пока смотрим на первый, второй уже прочитан')
del reads[:]
t = time.monotonic()
QTest.keyClick(w, Qt.Key_Right)
print('     показан за %d мс' % ((time.monotonic() - t) * 1000))
check(name() == '1.jpg' and not reads and w.base.size == (2400, 1610), 'второй показан из готового')
check(ready('2.jpg'), 'и следующий уже готов')
QTest.keyClick(w, Qt.Key_Right)
QTest.keyClick(w, Qt.Key_Left)
check(name() == '1.jpg' and ready('0.jpg'), 'листаем назад: заранее читается предыдущий')
QTest.keyClick(w, Qt.Key_Right)
check(ready('3.jpg'), 'снова вперёд')
Image.new('RGB', (500, 400), 'red').save(P('3.jpg'))
del reads[:]
QTest.keyClick(w, Qt.Key_Right)
check(name() == '3.jpg' and reads == ['3.jpg'] and w.base.size == (500, 400), 'файл успели изменить: прочитан заново')
ready('4.jpg')
foto.files.move(P('4.jpg'), os.path.dirname(root))
check(not os.path.exists(P('4.jpg')), 'прочитанный заранее файл можно перенести')
os.rename(os.path.join(os.path.dirname(root), '4.jpg'), P('4.jpg'))
free = ahead.cutout.free_ram_mb
ahead.cutout.free_ram_mb = lambda: 60
w.ahead.drop()
QTest.keyClick(w, Qt.Key_Right)
until(lambda: False, .6)
check(name() == '4.jpg' and w.ahead.path is None, 'памяти мало: заранее не читаем')
ahead.cutout.free_ram_mb = free

# ---------- кадр из видео ----------
film, bad = P('видео.mp4'), P('битое.mp4')
check(until(lambda: film in w.thumbs, 15), 'в ленте вместо треугольника кадр из видео')
until(lambda: bad in w.film.bad, 15)
check(bad in w.film.bad and bad not in w.thumbs, 'из негодного видео кадра нет, остался значок')
im = w.thumbs[film].pixmap(QSize(96, 64)).toImage()
tones = {im.pixelColor(x, 20).name() for x in range(4, 92, 4)}
check(len(tones) > 3, 'кадр не пустой: %d цветов в строке' % len(tones))
w.strip.scrollToItem(w.strip.item(w.row_of[film]))
until(lambda: False, .3)
w.grab().save(os.path.join(out, '61_lenta_video.png'))
w.show_tiles(True)
check(until(lambda: w.tiles.cache.get(film, (0, None))[1] is not None, 15), 'и в плитке кадр')
until(lambda: w.film.path is None, 10)
until(lambda: False, .4)
w.grab().save(os.path.join(out, '62_plitka_video.png'))
os.rename(film, film + '.1')
os.rename(film + '.1', film)
check(True, 'после этого видео свободно: его можно переименовать')
w.tiles.view.setFocus()
w.show_tiles(False)
w.load(w.row_of[film])
check(until(lambda: w.video_frames > 2, 15) and not w.video_error, 'само видео тоже идёт')
w.close()
until(lambda: False, .3)
print('\nГОТОВО')
