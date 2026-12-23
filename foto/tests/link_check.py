"""Проверка связки с укладчиком: общее правило даты, пары файлов, ящики и цифры, цвета, открытие по «Править».
Запуск: python tests/link_check.py ПАПКА_ДЛЯ_СНИМКОВ_ОКНА"""
import datetime
import json
import os
import shutil
import struct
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
os.environ['XDG_CONFIG_HOME'] = os.environ['XDG_DATA_HOME'] = os.environ['DOMOPLAN_DIR'] = shared = tempfile.mkdtemp()

from PIL import Image
from PySide6.QtCore import QEventLoop, QSettings, Qt, QTimer
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication

import dates
import files
import foto
import link
import selftest

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
tmp = os.path.realpath(tempfile.mkdtemp())
root = os.path.join(tmp, 'Архив')
D = datetime.datetime


def check(cond, text):
    print(('OK   ' if cond else 'FAIL ') + text)
    if not cond:
        sys.exit(1)


def rest(ms):
    loop = QEventLoop()
    QTimer.singleShot(ms, loop.quit)
    loop.exec()


def until(cond, sec=30):
    t = time.monotonic()
    while not cond() and time.monotonic() - t < sec:
        rest(20)
    return cond()


def shot(path, date=None, size=(300, 200), n=0):
    """Снимок с датой съёмки внутри или без неё."""
    path = os.path.join(root, *path.split('/'))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    ex = Image.Exif()
    ex[271] = 'Камера'
    if date:
        ex.get_ifd(0x8769)[36867] = date.strftime('%Y:%m:%d %H:%M:%S')
    selftest.picture(size[0], size[1] + n).save(path, exif=ex.tobytes())
    os.utime(path, (1600000000 + n, 1600000000 + n))
    return path


def write(path, data=b'x'):
    path = os.path.join(root, *path.split('/'))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(data)
    return path


def have(*names):
    return all(os.path.isfile(os.path.join(root, *n.split('/'))) for n in names)


# ---------- дата съёмки: правило укладчика ----------
os.makedirs(root)
moov = b'mvhd\0\0\0\0' + struct.pack('>II', 3700000000, 3700000000) + b'\0' * 80
moov = struct.pack('>I', len(moov) + 4) + moov
local = D.fromtimestamp(3700000000 - 2082844800)
ISO = b'com.apple.quicktime.creationdate2020-03-04T05:06:07+0200'
cases = [
    (shot('даты/IMG_20180102_030405.jpg', D(2021, 5, 6, 7, 8, 9)), D(2021, 5, 6, 7, 8, 9), 'сведения снимка важнее имени'),
    (shot('даты/IMG_20180102_030405 (2).jpg'), D(2018, 1, 2, 3, 4, 5), 'сведений нет: дата из имени'),
    (shot('даты/WhatsApp 2017.12.31 at 10.jpg'), D(2017, 12, 31, 12), 'в имени только день: полдень'),
    (shot('даты/2019-03-03 12-00-00.jpg', D(2023, 1, 1)), D(2019, 3, 3, 12), 'дату поставил человек в укладчике: она главная'),
    (shot('даты/2023-01-01 12-00-00.jpg', D(2023, 1, 1, 23)), D(2023, 1, 1, 23), 'разница меньше суток: верим снимку'),
    (shot('даты/photo_2016-02-30.jpg'), None, 'такого дня не бывает'),
    (shot('даты/IMG_0123456789.jpg'), None, 'в имени нет даты: известна только дата файла'),
    (write('даты/v.mp4', struct.pack('>I4s', 20, b'ftyp') + b'x' * 12 + struct.pack('>I4s', len(moov) + 8, b'moov') + moov), local, 'видео: время внутри файла'),
    (write('даты/i.mov', struct.pack('>I4s', len(ISO) + 8, b'moov') + ISO), D(2020, 3, 4, 5, 6, 7), 'видео iPhone: местное время'),
    (write('даты/a.avi', b'RIFF' + b'\0' * 40 + b'IDIT' + struct.pack('<I', 26) + b'Sun Jul  8 09:10:11 2018\n\0'), D(2018, 7, 8, 9, 10, 11), 'AVI'),
    (write('даты/c.mts', b'G' * 99 + b'MDPM\2' + bytes.fromhex('1800201605190607 0809'.replace(' ', '')) + b'\0' * 9), D(2016, 5, 6, 7, 8, 9), 'AVCHD'),
    (write('даты/bad.jpg'), None, 'испорченный файл'),
]
for path, want, text in cases:
    d, known = dates.when(path)
    check((d == want) if want else not known, 'дата: %s' % text)
check(dates.when(cases[6][0])[0] == D.fromtimestamp(1600000000), 'неизвестная дата: показываем дату файла')
shutil.rmtree(os.path.join(root, 'даты'))

# ---------- пары ----------
other = os.path.join(root, 'Прочее')
names = ['п/IMG_1.jpg', 'п/IMG_1.NEF', 'п/IMG_1.jpg.xmp', 'п/IMG_1.xmp', 'п/IMG_10.jpg', 'п/IMG_2.heic', 'п/IMG_2.jpg', 'п/IMG_2.MOV']
for n in names:
    write(n)
fam = lambda n: sorted(os.path.basename(p) for p in files.family(os.path.join(root, 'п', n)))
check(fam('IMG_1.jpg') == ['IMG_1.NEF', 'IMG_1.jpg', 'IMG_1.jpg.xmp', 'IMG_1.xmp'], 'RAW и .xmp едут вместе со снимком')
check(fam('IMG_1.NEF') == ['IMG_1.NEF'], 'RAW сам по себе снимок за собой не тянет')
check(fam('IMG_2.heic') == ['IMG_2.MOV', 'IMG_2.heic'] and fam('IMG_2.jpg') == ['IMG_2.jpg'], 'ролик «живого» фото идёт с HEIC, а не с его копией JPG')
write('Прочее/IMG_1.NEF')
got = files.move(os.path.join(root, 'п', 'IMG_1.jpg'), other)
check(got[0][1].endswith('IMG_1 (2).jpg') and have('Прочее/IMG_1 (2).jpg', 'Прочее/IMG_1 (2).NEF', 'Прочее/IMG_1 (2).jpg.xmp',
                                                      'Прочее/IMG_1 (2).xmp', 'Прочее/IMG_1.NEF'), 'имя занято у одного из пары: новое имя получают все')
for old, now in got:
    files.back(old, now)
real, files.relocate = files.relocate, lambda a, b: real(a, b) if not a.endswith('.NEF') else (_ for _ in ()).throw(OSError('занят'))
try:
    files.move(os.path.join(root, 'п', 'IMG_1.jpg'), other)
    check(False, 'ошибка потерялась')
except OSError:
    pass
files.relocate = real
check(have(*names), 'один файл пары занят: остальные возвращаются на место')
gone = files.trash_all(os.path.join(root, 'п', 'IMG_1.jpg'), root)
check(len(gone) == 4 and not have('п/IMG_1.NEF') and have('п/IMG_10.jpg'), 'удаляется вся пара')
for p, where in reversed(gone):
    files.restore(p, where)
check(have(*names), 'и вся возвращается')
shutil.rmtree(os.path.join(root, 'п'))
shutil.rmtree(other)
shutil.rmtree(os.path.join(root, files.BIN), ignore_errors=True)

# ---------- ящики ----------
order = ['Дача', 'Море', 'Кошка'] + ['Ящик %02d' % i for i in range(4, 12)]
for n in order + ['Черновики', 'Новая папка', '2020', link.NO_DATE, '.скрытая', '@eaDir']:
    os.makedirs(os.path.join(root, n))


def tell(**k):
    with open(os.path.join(shared, 'укладчик.json'), 'w', encoding='utf-8') as f:
        json.dump(dict({'archive': root, 'monthMin': 10, 'boxes': order, 'noBox': ['Черновики'], 'theme': 'green', 'bg': 'navy'}, **k), f)
    time.sleep(.02)


check(link.Link().boxes() == [], 'укладчика ещё не было: ящиков нет, ошибок тоже')
tell()
L = link.Link()
check([os.path.basename(b) for b in L.boxes()] == order + ['Новая папка'], 'ящики по порядку укладчика, новая папка в конце')
check(not L.refresh(), 'без изменений файл заново не читается')

when = lambda p, *a: dates.when(p)
for i in range(9):
    write('Дача/2025/2025-06-%02d 10-00-00.jpg' % (i + 1))
lay = link.Layout(os.path.join(root, 'Дача'), 10, when)
lay.add(2025, 6)
check(lay.months[2025, 6] == 10 and lay.folder(D(2025, 6, 20), True).endswith('2025'), 'за год мало фото: папки месяца нет')
for i in range(30):
    write('Дача/2025/%02d/%d.jpg' % (i % 3 + 1, i))
lay = link.Layout(os.path.join(root, 'Дача'), 10, when)
lay.add(2025, 6)
check(lay.folder(D(2025, 6, 20), True) == os.path.join(root, 'Дача', '2025', '06'), 'за год 40, за месяц 10: появляется папка месяца')
check(lay.folder(D(2025, 7, 1), True).endswith('2025') and lay.folder(D(2024, 7, 1), True).endswith('2024'), 'в других месяцах и годах её нет')
check(lay.folder(D(2024, 7, 1), False).endswith(link.NO_DATE), 'дата съёмки не известна: папка «Без даты»')
check(link.Layout(os.path.join(root, 'Дача'), 0, when).folder(D(2024, 7, 1), True).endswith('07'), 'настройка «всегда по месяцам» работает')

# ---------- окно ----------
for i in range(6):
    shot('Входящие/IMG_%d.jpg' % i, D(2024, 3, 10 - i, 12), n=i)
write('Входящие/IMG_1.NEF')
shot('Входящие/без даты.jpg', n=9)
tell(boxes=order, noBox=['Черновики', 'Входящие'])
app = QApplication(sys.argv[:1])
app.setStyle('Fusion')
if os.environ.get('GITHUB_ACTIONS'):          # в Windows настройки общие с прошлой проверкой
    QSettings('DomoPlan', 'Foto').clear()
w = foto.Window()
w.resize(1400, 900)
w.show()
check((w.theme.accent_name, w.theme.ground_name) == ('green', 'navy'), 'цвета как в «Чистке PiCi»')
w.open_path(os.path.join(root, 'Входящие', 'IMG_0.jpg'))
until(lambda: w.scan.listed and not w.scan_left)
name = lambda: os.path.basename(w.path())
check(len(w.view) == 8 and name() == 'IMG_0.jpg' and not w.box_bar.isVisible(), 'снимок открыт')
QTest.keyClick(w, Qt.Key_1)
check(w.box_bar.isVisible() and w.act['box'].isChecked() and have('Входящие/IMG_0.jpg'), 'первая цифра только показывает ящики')
bar = w.box_bar
check([b.isVisible() for b in bar.page_btns] == [True, True, False] and bar.at(1).endswith('Дача'), 'две страницы ящиков')
rest(300)
w.grab().save(os.path.join(out, '50_yaschiki.png'))
QTest.keyClick(w, Qt.Key_2)
check(have('Море/2024/IMG_0.jpg') and name() == 'IMG_1.jpg' and bar.boxes[1].count == 1, 'цифра 2: фото в «Море\\2024», показано следующее')
check('в ящике «Море»' in w.note.text() and w.back_btn.isVisible(), 'внизу: %s' % w.note.text())
QTest.keyClick(w, Qt.Key_1)
check(have('Дача/2024/IMG_1.jpg', 'Дача/2024/IMG_1.NEF') and name() == 'IMG_2.jpg' and len(w.view) == 5, 'RAW уехал вместе со снимком')
QTest.keyClick(w, Qt.Key_Z, Qt.ControlModifier)
check(have('Входящие/IMG_1.jpg', 'Входящие/IMG_1.NEF') and name() == 'IMG_1.jpg' and not os.path.exists(os.path.join(root, 'Дача', '2024')),
      'Ctrl+Z вернул пару, пустая папка года убрана')
QTest.keyClick(w, Qt.Key_Z, Qt.ControlModifier)
check(have('Входящие/IMG_0.jpg') and name() == 'IMG_0.jpg' and bar.boxes[1].count == 0 and len(w.view) == 8, 'ещё раз: вернулось и первое')
QTest.keyClick(w, Qt.Key_0)
check(name() == 'IMG_1.jpg' and w.canvas.fit, '0 оставляет снимок и показывает следующий, масштаб не меняется')
QTest.keyClick(w, Qt.Key_Backspace)
check(name() == 'IMG_0.jpg', 'Backspace возвращает к предыдущему')
QTest.keyClick(w, Qt.Key_2, Qt.ControlModifier)
check(bar.page == 1 and bar.at(3).endswith('Новая папка') and not bar.at(4) and bar.page_btns[1].isChecked(), 'Ctrl+2 открывает ящики 10–18')
QTest.keyClick(w, Qt.Key_9)
check(name() == 'IMG_0.jpg' and 'свободен' in w.note.text(), 'пустое место ничего не переносит')
QTest.keyClick(w, Qt.Key_1, Qt.AltModifier)
check(bar.page == 0, 'Alt+1 возвращает первую страницу')
w.load(w.row_of[os.path.join(root, 'Входящие', 'без даты.jpg')])
check('дата файла' in w.status.text(), 'внизу сказано, что это дата файла')
QTest.mouseClick(bar.boxes[2], Qt.LeftButton)
check(have('Кошка/Без даты/без даты.jpg'), 'щелчок по ящику тоже работает, снимок без даты лёг в «Без даты»')

# плитка: несколько сразу
w.open_folder(root)
until(lambda: w.scan.listed and not w.scan_left)
w.show_tiles(True)
t = w.tiles
QTest.keyClick(t.view, Qt.Key_4)
check('выберите' in w.note.text(), 'в плитке ничего не выбрано: программа просит выбрать')
for n in ('IMG_3.jpg', 'IMG_4.jpg', 'IMG_5.jpg'):
    i = t.model.index(w.row_of[os.path.join(root, 'Входящие', n)])
    t.view.scrollTo(i)
    QTest.mouseClick(t.view.viewport(), Qt.LeftButton, Qt.NoModifier, t.tick_rect(t.view.visualRect(i)).center())
total = len(w.view)
QTest.keyClick(t.view, Qt.Key_4)
check(have('Ящик 04/2024/IMG_3.jpg', 'Ящик 04/2024/IMG_4.jpg', 'Ящик 04/2024/IMG_5.jpg') and len(w.view) == total, 'три выбранных уехали в ящик 4')
QTest.keyClick(t.view, Qt.Key_4)
rest(200)
w.grab().save(os.path.join(out, '51_yaschiki_plitka.png'))
moved = os.path.join(root, 'Ящик 04', '2024', 'IMG_3.jpg')
w.leave_tiles(moved)
QTest.keyClick(w, Qt.Key_4)
check('уже в ящике' in w.note.text() and os.path.exists(moved), 'фото уже в этом ящике: остаётся на месте')

# укладчик что-то поменял, пока окно было не на виду
tell(boxes=order[::-1], noBox=['Входящие'], theme='blue', bg='light')
w.follow()
check(bar.at(1).endswith('Ящик 11') and w.theme.accent_name == 'blue', 'новый порядок ящиков и цвет подхватились')
w.set_theme('orange', 'dark')
tell(theme='purple', bg='sepia')
w.follow()
check(w.theme.accent_name == 'orange', 'цвет, выбранный здесь, важнее')
w.like_pici()
check((w.theme.accent_name, w.theme.ground_name) == ('purple', 'sepia') and not w.settings.contains('accent'), '«Как в Чистке PiCi» возвращает общий цвет')
for width in (1000, 640):
    w.resize(width, 700)
    rest(200)
    w.grab().save(os.path.join(out, '52_yaschiki_%d.png' % width))
check(w.width() <= 700, 'полоса ящиков помещается в узкое окно: %d' % w.width())
w.resize(1400, 900)
tell(archive='')
w.follow()
rest(100)
check('Чистки PiCi' in bar.hint.text() and not bar.boxes[0].isVisible(), 'архив не выбран: полоса объясняет, откуда берутся ящики')
w.grab().save(os.path.join(out, '53_net_arhiva.png'))
w.act['box'].trigger()
check(not bar.isVisible() and w.settings.value('boxes') == 'false', 'кнопка «В папку» убирает ящики')
w.close()

# «Править» из укладчика
with open(os.path.join(shared, 'просмотр.json'), 'w') as f:
    f.write('старое')
main = 'import sys; sys.path.insert(0, %r); import foto; from PySide6.QtCore import QTimer; from PySide6.QtWidgets import QApplication\n' % os.path.dirname(HERE)
main += '''run = foto.QApplication.exec
def go(*a):
    w = next(x for x in QApplication.topLevelWidgets() if isinstance(x, foto.Window))
    QTimer.singleShot(300, lambda: (print(w.path(), w.editing()), QApplication.exit(0)))
    return run()
foto.QApplication.exec = go
foto.main()'''
r = subprocess.run([sys.executable, '-c', main, '--edit', moved], capture_output=True, text=True, encoding='utf-8', timeout=60,
                   env=dict(os.environ, PYTHONUTF8='1'))
check(r.stdout.strip().endswith(moved + ' True'), 'с ключом --edit снимок открыт сразу с панелью «Править» %s' % r.stderr[-300:])
with open(os.path.join(shared, 'просмотр.json'), encoding='utf-8') as f:
    cmd = json.load(f)['cmd']
check(os.path.isfile(cmd[0]) and cmd[1].endswith('foto.py'), 'программа записала, где она лежит')
print('ГОТОВО')
shutil.rmtree(tmp, ignore_errors=True)
