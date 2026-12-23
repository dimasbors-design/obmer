"""Проверка окна без экрана: открывает папку, листает, пробует правки и сохраняет снимки окна.
Запуск: python tests/ui_check.py ПАПКА_СО_СНИМКАМИ ПАПКА_ДЛЯ_СНИМКОВ_ОКНА
Вместо папки со снимками можно поставить «-»: тогда проверка нарисует два снимка сама."""
import os
import shutil
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
if sys.platform != 'win32':          # на Windows проверяем в настоящем окне, с настоящими шрифтами
    os.environ.setdefault('QT_QPA_PLATFORM', 'offscreen')
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

from PySide6.QtCore import QPoint, QPointF, QRectF, Qt
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication, QMessageBox

import foto
import selftest
from dialogs import CombineDialog, ConvertDialog, PlaceDialog, PuzzleDialog
from legodialog import LegoDialog

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
work = tempfile.mkdtemp()
if src == '-':
    selftest.picture(1600, 1200).save(os.path.join(work, 'b_photo_big.png'))
    selftest.picture(1200, 900).rotate(180).save(os.path.join(work, 'b_photo_small.jpg'), quality=90)
else:
    for n in os.listdir(src):
        shutil.copy(os.path.join(src, n), work)
own = sorted(os.listdir(work), key=lambda f: os.path.getsize(os.path.join(work, f)))
BIG = own[-1]                     # самый большой снимок: на нём пробуем правки
CUT_AT = (float(sys.argv[3]), float(sys.argv[4])) if len(sys.argv) > 4 else (0.25, 0.3)   # где щёлкнуть по предмету
BOX = [float(v) for v in sys.argv[5:9]] if len(sys.argv) > 8 else (0.0, 0.0, 0.52, 0.52)     # рамка вокруг предмета
selftest.make_samples(work)
HERE = os.path.dirname(os.path.abspath(__file__))
shutil.copy(os.path.join(HERE, 'sample.mp4'), os.path.join(work, 'z_video.mp4'))
os.environ['XDG_CONFIG_HOME'] = os.environ['XDG_DATA_HOME'] = os.environ['DOMOPLAN_DIR'] = tempfile.mkdtemp()     # настройки проверки не трогают настоящие

app = QApplication(sys.argv[:1])
app.setStyle('Fusion')
w = foto.Window()
w.resize(1360, 860)
w.show()
n = 0


def wait(ms=300):
    QTest.qWait(ms)


def shot(name, widget=None):
    global n
    n += 1
    wait()
    (widget or w).grab().save(os.path.join(out, '%02d_%s.png' % (n, name)))


def check(cond, text):
    print(('OK   ' if cond else 'FAIL ') + text)
    if not cond:
        sys.exit(1)


shot('pusto')
w.open_path(work)
wait(1500)
check(len(w.view) == len(own) + 13 + (1 if foto.VIDEO else 0), 'в ленте все снимки: %d' % len(w.view))
dates = [w.meta[p][0] for p in w.view]
check(dates == sorted(dates, reverse=True), 'порядок: сначала новые')
bad = []
for i in range(len(w.view)):
    w.load(i)
    if w.base is None and not w.video:
        bad.append(os.path.basename(w.path()))
check(not bad, 'все форматы открываются в окне %s' % bad)
w.set_sort(2)
big = [i for i, p in enumerate(w.view) if os.path.basename(p) == BIG][0]
w.load(big)
wait(800)
shot('prosmotr')
c = w.canvas
r = c.rect_on_screen()
QTest.mouseMove(c, QPoint(int(r.center().x() - 120), int(r.center().y() + 40)))
shot('lupa')
QTest.mouseMove(c, QPoint(20, c.height() // 2))
shot('strelka')
QTest.mouseClick(c, Qt.LeftButton, Qt.NoModifier, QPoint(c.width() - 20, c.height() // 2))
check(w.idx == big + 1, 'стрелка у края листает вперёд')
QTest.keyClick(w, Qt.Key_Left)
check(w.idx == big, 'клавиша ← листает назад')
c.zoom_at(QPointF(400, 300), 1.2 ** 6)
check(not c.fit and c.scale > c.fit_scale(), 'колесо приближает')
shot('priblizheno')
c.zoom_fit()

w.act['info'].trigger()
shot('svedeniya')
w.act['color'].trigger()
w.sliders['saturation'].setValue(60)
w.sliders['brightness'].setValue(15)
wait(300)
check(w.dirty(), 'ползунки меняют снимок')
shot('cvet')
w.act['effects'].trigger()
for row, name in ((3, 'multfilm'), (1, 'karandash'), (2, 'cvetnoy_karandash'), (5, 'zhivopis'), (8, 'staroe_foto')):
    w.fx_list.setCurrentRow(row)
    shot('effekt_' + name)
w.act['compare'].trigger()
c.split = 0.5
shot('sravnenie_bylo_stalo')
QTest.keyClick(w, Qt.Key_Escape)
before = set(os.listdir(work))
w.do_save()
new = set(os.listdir(work)) - before
check(len(new) == 1 and 'правка' in list(new)[0], 'копия сохранена: %s' % new)
check(not w.dirty() and w.path().endswith(list(new)[0]), 'после сохранения открыта копия')

w.act['effects'].trigger()
big = [i for i, p in enumerate(w.view) if os.path.basename(p) == BIG][0]
w.load(big)
w.do_enhance()
w.do_rotate()
check(w.base.size == (w.orig.height, w.orig.width), 'поворот')
w.do_undo()
check(w.base.size == w.orig.size and w.dirty(), 'первый Ctrl+Z отменяет только поворот')
w.do_undo()
check(not w.dirty(), 'второй отменяет «Улучшить»')
w.act['crop'].trigger()
c.crop = QRectF(100, 80, 600, 400)
shot('obrezka')
QTest.keyClick(w, Qt.Key_Return)
check(w.base.size == (600, 400), 'обрезка до выделенной области')
w.do_undo()

d = CombineDialog(w, w.base, foto.loader.load_pil(w.view[big + 1]))
d.show()
shot('sovmestit_ryadom', d)
d.group.button(2).click()
shot('sovmestit_nalozhenie', d)
d.close()
d = PuzzleDialog(w, w.base, w.path())
d.show()
shot('pazl', d)
d.board.order = sorted(d.board.order)
d.board.order[0], d.board.order[1] = d.board.order[1], d.board.order[0]
QTest.mouseClick(d.board, Qt.LeftButton, Qt.NoModifier, QPoint(10, 10))
QTest.mouseClick(d.board, Qt.LeftButton, Qt.NoModifier, QPoint(d.board.width() // 3 + 10, 10))
check(d.board.done(), 'пазл собирается перестановкой кусочков')
d.close()
d = LegoDialog(w, w.base, w.path(), w.settings)
d.show()
shot('iz_kubikov', d)
check(sum(h * k for _, _, h, k, _ in d.bricks) == d.n ** 2, 'кубики закрывают всё поле, деталей: %d' % len(d.bricks))
check(d.rows()[-1][-1] == len(d.bricks), 'список деталей сходится со схемой')
d.boxes['Бежевый'].setChecked(False)
wait(400)
check('Бежевый' not in d.names, 'снятый цвет не используется')
d.part.setCurrentIndex(1)
shot('iz_kubikov_chast', d)
pdf = os.path.join(out, 'shema_iz_kubikov.pdf')
d.write_pdf(pdf)
check(os.path.getsize(pdf) > 10000, 'схема сохраняется в PDF')
d.close()
d = ConvertDialog(w, len(w.view))
d.show()
shot('v_drugoy_format', d)
d.close()

if foto.cutout.available():
    big = [i for i, p in enumerate(w.view) if os.path.basename(p) == BIG][0]
    w.load(big)
    w.act['cut'].trigger()
    ir = c.rect_on_screen()
    spot = QPoint(int(ir.x() + ir.width() * CUT_AT[0]), int(ir.y() + ir.height() * CUT_AT[1]))
    QTest.mouseClick(c, Qt.LeftButton, Qt.NoModifier, spot)
    shot('predmet_izuchayu')
    for _ in range(600):
        if w.cut_mask is not None or w.canvas.mode != 'cut':
            break
        wait(100)
    check(w.cut_mask is not None, 'щелчок выделяет предмет')
    shot('predmet_vydelen')
    w.scope_box.setCurrentIndex(2)
    w.act['effects'].trigger()
    w.fx_list.setCurrentRow(6)
    check(w.cut_mask is not None and w.dirty(), 'эффект только к фону')
    shot('predmet_fon_cherno_belyy')
    w.do_reset()
    w.act['cut'].trigger()
    QTest.mouseClick(c, Qt.LeftButton, Qt.NoModifier, spot)
    for _ in range(600):
        if w.cut_mask is not None:
            break
        wait(100)
    obj = w.cut_object()
    d = PlaceDialog(w, foto.loader.load_pil(w.view[big + 1]), obj)
    d.show()
    shot('predmet_vstavit', d)
    d.close()
    ir = c.rect_on_screen()
    a = QPoint(int(ir.x() + ir.width() * BOX[0]), int(ir.y() + ir.height() * BOX[1]))
    b = QPoint(int(ir.x() + ir.width() * BOX[2]), int(ir.y() + ir.height() * BOX[3]))
    QTest.mousePress(c, Qt.LeftButton, Qt.NoModifier, a)
    QTest.mouseMove(c, b)
    QTest.mouseRelease(c, Qt.LeftButton, Qt.NoModifier, b)
    wait(300)
    check(w.cut_mask is not None and len(w.cut_points) == 2, 'рамка выделяет предмет целиком')
    shot('predmet_ramkoy')
    obj = w.cut_object()
    w.cut_blur()
    shot('predmet_razmyt_fon')
    before = set(os.listdir(work))
    w.cut_save()
    check(len(set(os.listdir(work)) - before) == 1, 'предмет сохранён в файл без фона')
    w.cut_keep()
    check(w.base.mode == 'RGBA' and w.base.size == obj.size, 'оставлен только предмет: %s' % (w.base.size,))
    shot('predmet_bez_fona')
    w.do_reset()
else:
    print('--   нейросети нет, выделение предмета не проверялось')
if foto.VIDEO:
    vid = [i for i, p in enumerate(w.view) if p.endswith('z_video.mp4')][0]
    w.load(vid)
    for _ in range(100):
        if w.player.duration() > 0 or w.video_error:
            break
        wait(100)
    wait(700)
    check(w.video and not w.video_error and w.player.duration() > 2000,
          'видео открывается: %s %s' % (w.clock(w.player.duration()), w.video_error))
    check(w.player.position() > 0, 'видео идёт: %d мс' % w.player.position())
    check(w.video_frames > 3, 'кадры видео показываются: %d' % w.video_frames)
    shot('video')
    QTest.keyClick(w, Qt.Key_Space)
    wait(200)
    check(w.player.playbackState() == foto.QMediaPlayer.PausedState, 'пробел ставит видео на паузу')
    w.act['info'].trigger()
    check('Длительность' in w.info_text.text(), 'сведения о видео')
    w.act['info'].trigger()
    QTest.keyClick(w, Qt.Key_Left)
    check(w.video is None and w.base is not None and w.stack.currentIndex() == 0, 'с видео обратно на снимок')
w.search.setText(os.path.splitext(own[0])[0])
wait()
check(len(w.view) == 1, 'поиск по имени')
w.search.setText('')
w.act['pick'].trigger()
QTest.mouseClick(c, Qt.LeftButton, Qt.NoModifier, QPoint(int(c.rect_on_screen().center().x()), int(c.rect_on_screen().center().y())))
check(app.clipboard().text().startswith('#'), 'пипетка копирует цвет: ' + app.clipboard().text())
QTest.keyClick(w, Qt.Key_Escape)
w.do_full()
shot('ves_ekran')
w.do_full()

# папки слева и стрелки по папкам, как в Проводнике
root = os.path.realpath(tempfile.mkdtemp(dir=out))     # не во временной папке Windows: она скрытая, дерево её не показывает
pap = [os.path.join(root, 'papka_%d' % i) for i in (1, 2)]
for i, d in enumerate([root] + pap):
    os.makedirs(d, exist_ok=True)
    for k in range(i or 3):                 # в самой папке три снимка, во вложенных один и два
        selftest.picture(400, 300).save(os.path.join(d, 'foto_%d.jpg' % k))
m, t = w.dir_model, w.tree
back, forward, up = w.dir_btns
same = os.path.samefile


def click_folder(path):
    spot = lambda: t.visualRect(m.index(path)).center()     # строку ищем каждый раз заново: дерево дочитывает папки
    seen = lambda: t.viewport().rect().contains(spot())
    for _ in range(40):                     # дерево читает папки в фоне: строки добавляются, и нужная сдвигается
        t.scrollTo(m.index(path))
        wait(250)
        if seen():
            break
    at = spot()
    check(seen() and same(m.filePath(t.indexAt(at)), path), 'папка видна в дереве: %s (точка %d, %d в поле %d × %d, под ней %s)'
          % (os.path.basename(path), at.x(), at.y(), t.viewport().width(), t.viewport().height(), m.filePath(t.indexAt(at))))
    QTest.mouseClick(t.viewport(), Qt.LeftButton, Qt.NoModifier, at)
    wait()


check(w.folders.isVisible() and same(m.filePath(t.currentIndex()), w.folder), 'слева отмечена открытая папка')
check(not back.isEnabled() and not forward.isEnabled() and up.isEnabled(), 'в начале идти можно только вверх')
click_folder(pap[0])
check(same(w.folder, pap[0]) and len(w.view) == 1,
      'щелчок по папке слева открывает её снимки (открыта %s, снимков %d)' % (w.folder, len(w.view)))
click_folder(pap[1])
check(same(w.folder, pap[1]) and len(w.view) == 2 and same(m.filePath(t.currentIndex()), pap[1]), 'щелчок по другой папке')
shot('papki')
QTest.mouseClick(back, Qt.LeftButton)
check(same(w.folder, pap[0]) and forward.isEnabled(), 'стрелка «Назад» возвращает в прежнюю папку')
QTest.mouseClick(forward, Qt.LeftButton)
check(same(w.folder, pap[1]) and not forward.isEnabled(), 'стрелка «Вперёд» снова открывает следующую')
QTest.mouseClick(up, Qt.LeftButton)
check(same(w.folder, root) and len(w.view) == 6, 'стрелка «Вверх» открывает папку уровнем выше, вместе с вложенными')
QTest.mouseClick(back, Qt.LeftButton)
check(same(w.folder, pap[1]), '«Назад» после «Вверх» возвращает во вложенную папку')
QTest.keyClick(w, Qt.Key_Right)
check(w.idx == 1, 'стрелки на клавиатуре по-прежнему листают снимки')
w.folders_act.trigger()
check(not w.folders.isVisible(), 'кнопка «Папки» убирает панель')
w.folders_act.trigger()
check(w.folders.isVisible(), 'кнопка «Папки» возвращает панель')
t.collapseAll()
t.scrollToTop()
w.open_path(os.path.join(pap[0], 'foto_0.jpg'))         # как кнопкой «Открыть»: дерево само раскрывается до папки
wait(1500)
row = t.visualRect(t.currentIndex())
check(same(m.filePath(t.currentIndex()), pap[0]) and t.viewport().rect().contains(row.center()),
      'после «Открыть» дерево само показывает открытую папку (строка на высоте %d из %d)' % (row.center().y(), t.viewport().height()))
shot('papki_posle_otkryt')
print('ГОТОВО')
w.open_folder(work)                         # отпустить проверочные папки перед удалением
shutil.rmtree(root, ignore_errors=True)
shutil.rmtree(work, ignore_errors=True)
