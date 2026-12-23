"""Проверка: шаги правки, быстрый ползунок, плитка с выбором нескольких, удаление и перенос с возвратом.
Запуск: python tests/edit_check.py ПАПКА_ДЛЯ_СНИМКОВ_ОКНА"""
import os
import shutil
import struct
import sys
import tempfile
import time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
if sys.platform != 'win32':
    os.environ.setdefault('QT_QPA_PLATFORM', 'offscreen')
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
os.environ['XDG_CONFIG_HOME'] = os.environ['XDG_DATA_HOME'] = os.environ['DOMOPLAN_DIR'] = tempfile.mkdtemp()

from PIL import Image
from PySide6.QtCore import QEventLoop, QPoint, QPointF, QRectF, Qt, QTimer
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication, QDialog, QFileDialog, QMessageBox

import edits
import files
import foto
import selftest

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
tmp = os.path.realpath(tempfile.mkdtemp())
root = os.path.join(tmp, 'Фото')
other = os.path.join(tmp, 'Другая папка')
os.makedirs(os.path.join(root, '2025'))
os.makedirs(other)
selftest.picture(4500, 3000).save(os.path.join(root, 'большой.jpg'), quality=90)
for i in range(12):
    selftest.picture(300, 200 + i).save(os.path.join(root, '2025' if i > 7 else '', 'фото %02d.jpg' % i))
shutil.copy(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sample.mp4'), os.path.join(root, 'видео.mp4'))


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


# ---------- файлы, без окна ----------
def bin_info(path, version=2):
    name = (path + '\0').encode('utf-16-le')
    head = struct.pack('<QQQ', version, 5, 0)
    return head + (struct.pack('<I', len(name) // 2) + name if version == 2 else name.ljust(520, b'\0'))


fake = os.path.join(tmp, 'bin')
os.makedirs(fake)
lost = os.path.join(other, 'пропажа.jpg')
for n, (name, text, v) in enumerate((('AAA', 'старое', 1), ('BBB', 'новое', 2))):
    for kind, data in (('I', bin_info(lost, v)), ('R', text.encode())):
        with open(os.path.join(fake, '$%s%s.jpg' % (kind, name)), 'wb') as f:
            f.write(data)
        os.utime(f.name, (1700000000 + n, 1700000000 + n))
files.restore_from(fake, lost)
with open(lost, encoding='utf-8') as f:
    check(f.read() == 'новое', 'из Корзины возвращается самый свежий файл с этого места')
check(sorted(os.listdir(fake)) == ['$IAAA.jpg', '$RAAA.jpg'], 'запись о нём из Корзины убрана, остальные целы')
os.remove(lost)
check(files.parse_bin_info(b'\2' + b'\0' * 40) is None and files.parse_bin_info(b'xx') is None, 'чужие файлы в Корзине не мешают')

p = os.path.join(other, 'удалить.txt')
with open(p, 'w') as f:
    f.write('1')
where = files.trash(p, other)
check(not os.path.exists(p) and (where == '' if sys.platform == 'win32' else files.BIN in where),
      'файл удалён в %s' % ('Корзину Windows' if not where else 'папку «%s»' % files.BIN))
files.restore(p, where)
with open(p) as f:
    check(f.read() == '1', 'и вернулся на место')
if not where:                                # запасной путь для сети и флешек проверяем и на Windows
    real, files._has_bin = files._has_bin, lambda path: False
    where = files.trash(p, other)
    check(files.BIN in where and not os.path.exists(p), 'у диска без Корзины файл уходит в папку «%s»' % files.BIN)
    files.restore(p, where)
    files._has_bin = real
    check(os.path.exists(p), 'и возвращается оттуда')
os.remove(p)
shutil.rmtree(os.path.join(other, files.BIN), ignore_errors=True)

steps = edits.Steps(keep_mb=1)
ims = [Image.new('RGB', (600, 500), (i * 20, 0, 0)) for i in range(5)]
for i, im in enumerate(ims):
    steps.add(None, str(i), {'base': im}, ims[0])
check(steps.tmp and len(os.listdir(steps.tmp)) >= 2, 'лишние картинки истории ждут на диске, а не в памяти')
check(all(steps.back()['base'].getpixel((5, 5)) == (i * 20, 0, 0) for i in (4, 3, 2, 1)) and steps.back()['base'] is ims[0],
      'и возвращаются оттуда целыми')
steps.clear()

# ---------- окно ----------
app = QApplication(sys.argv[:1])
app.setStyle('Fusion')
w = foto.Window()
w.resize(1400, 900)
w.show()
w.open_path(os.path.join(root, 'большой.jpg'))
until(lambda: w.scan.listed and not w.scan_left)
check(len(w.view) == 14 and os.path.basename(w.path()) == 'большой.jpg', 'открыт нужный снимок, всего %d' % len(w.view))


def full():
    return until(lambda: not w.full_busy and not w.full_timer.isActive() and not w.render_timer.isActive())


# шаги правки
w.act['edit'].trigger()
check(w.side.isVisible() and len([b for b in w.panel_btns if b.isVisible()]) == 12, '«Править» показывает все 12 инструментов сразу')
s = w.sliders['sharpness']
for v in (10, 25, 40):
    s.setValue(v)
rest(60)
check(w.steps.titles() == ['Резкость +40'], 'один ползунок считается одним шагом: %s' % w.steps.titles())
check(until(lambda: w.canvas.img.width() == foto.PREVIEW, 5) and w.canvas.w == 4500, 'пока двигают ползунок, считается уменьшенный снимок')
place = w.canvas.rect_on_screen()
check(full() and w.canvas.img.width() == 4500, 'потом на экране появляется полный размер')
check(w.canvas.rect_on_screen() == place, 'снимок при этом не сдвигается')
check(w.canvas.img == foto.qimage(w.result()), 'на экране ровно то, что сохранится')
s.setValue(0)
check(not len(w.steps) and not w.dirty(), 'ползунок вернули на место: шага нет')
s.setValue(40)
w.act['rotate'].trigger()
w.sliders['brightness'].setValue(24)
w.act['effects'].trigger()
w.fx_list.setCurrentRow(3)
w.fx_list.setCurrentRow(5)
w.fx_power.setValue(60)
check(w.steps.titles() == ['Резкость +40', 'Повернуть', 'Яркость +24', 'Эффект «Живопись» 60 %'], 'шаги по порядку: %s' % w.steps.titles())
check('4. Эффект' in w.steps_label.text(), 'шаги видны в панели')
full()
w.grab().save(os.path.join(out, '40_shagi.png'))
QTest.keyClick(w, Qt.Key_Z, Qt.ControlModifier)
check(w.fx is None and w.adj['brightness'] == 24 and w.fx_power.value() == 100, 'Ctrl+Z отменил только эффект')
QTest.keyClick(w, Qt.Key_Z, Qt.ControlModifier)
check(w.adj['brightness'] == 0 and w.sliders['brightness'].value() == 0 and w.base.size == (3000, 4500), 'ещё раз: только яркость')
w.act['crop'].trigger()
w.canvas.crop = QRectF(0, 0, 1000, 800)
QTest.keyClick(w, Qt.Key_Return)
check(w.base.size == (1000, 800), 'обрезано')
w.reset_btn.click()
check(not w.dirty() and w.base is w.orig, '«Сбросить» возвращает исходный снимок')
QTest.keyClick(w, Qt.Key_Z, Qt.ControlModifier)
check(w.base.size == (1000, 800) and w.adj['sharpness'] == 40, 'и это тоже отменяется')
for _ in range(3):
    w.undo_btn.click()
check(not len(w.steps) and w.base is w.orig and not w.dirty() and not w.undo_btn.isEnabled(), 'все шаги отменены, снимок исходный')
w.sliders['contrast'].setValue(30)
rest(60)
w.act['save'].trigger()
until(lambda: w.path().endswith('правка.jpg'))
check(w.base.size == (4500, 3000) and not len(w.steps), 'сохранена копия в полном размере')
os.remove(w.path())
w.act['edit'].trigger()
check(not w.side.isVisible(), 'повторный щелчок по «Править» убирает панель')
w.open_folder(root)
until(lambda: w.scan.listed and not w.scan_left)

# плитка
t, v = w.tiles, w.tiles.view
QTest.keyClick(w, Qt.Key_Escape)
check(w.tiling() and w.tiles_act.isChecked() and not w.strip.isVisible(), 'Esc из просмотра открывает плитку')
until(lambda: len([p for p in t.cache]) >= 13)
check(all(pm is not None for _, pm in t.cache.values()) and len(t.cache) == 13, 'миниатюры готовы: %d' % len(t.cache))
check(all(max(pm.width(), pm.height()) >= 180 for _, pm in t.cache.values()), 'и достаточно крупные для плитки')


def cell(i):
    return v.visualRect(t.model.index(i))


def tick(i):
    QTest.mouseClick(v.viewport(), Qt.LeftButton, Qt.NoModifier, t.tick_rect(cell(i)).center())


for i in (1, 3, 4):
    tick(i)
check(t.selected() and sorted(t.selected()) == sorted(w.view[i] for i in (1, 3, 4)), 'кружками выбраны три снимка')
tick(3)
check(len(t.selected()) == 2, 'второй щелчок по кружку снимает выбор')
QTest.mouseClick(v.viewport(), Qt.LeftButton, Qt.NoModifier, cell(2).center())
check(t.selected() == [w.view[2]], 'щелчок по снимку выбирает только его')
QTest.mouseClick(v.viewport(), Qt.LeftButton, Qt.ShiftModifier, cell(5).center())
check(len(t.selected()) == 4, 'Shift выбирает подряд')
QTest.mouseClick(v.viewport(), Qt.LeftButton, Qt.ControlModifier, cell(7).center())
check(len(t.selected()) == 5 and 'Выбрано 5 из 14' in t.note.text(), 'Ctrl добавляет: %s' % t.note.text())
rest(200)
w.grab().save(os.path.join(out, '41_plitka.png'))
check(w.base is None or w.path() is not None, 'сам снимок в плитке не читается')
QTest.keyClick(v, Qt.Key_Escape)
check(not t.selected() and w.tiling() and not t.buttons[0].isVisible(), 'Esc снимает выбор')
QTest.keyClick(v, Qt.Key_A, Qt.ControlModifier)
check(len(t.selected()) == 14, 'Ctrl+A выбирает все')
t.clear()
size = cell(0).width()
t.size.setValue(320)
rest(100)
check(cell(0).width() > size and w.settings.value('tile') in (320, '320'), 'размер плитки меняется и запоминается')
until(lambda: t.cache[w.view[1]][0] >= 384 if w.view[1] in t.cache else False, 5)
t.size.setValue(180)
rest(100)

# удаление нескольких и возврат
asked = []
answer = ['Удалить']
QMessageBox.exec = lambda box: asked.append(box.text())
QMessageBox.clickedButton = lambda box: next((b for b in box.buttons() if b.text() == answer[0]), None)
victims = [w.view[i] for i in (1, 3, 4)]
for i in (1, 3, 4):
    tick(i)
answer[0] = 'Отмена'
QTest.keyClick(v, Qt.Key_Delete)
check(len(asked) == 1 and all(os.path.exists(p) for p in victims), 'перед удалением нескольких программа спрашивает')
answer[0] = 'Удалить'
QTest.keyClick(v, Qt.Key_Delete)
check(not any(os.path.exists(p) for p in victims) and len(w.view) == 11 and w.tiling(), 'три файла удалены')
check(w.back_btn.isVisible() and '3' in w.note.text(), 'внизу «%s» и кнопка «Вернуть»' % w.note.text())
w.grab().save(os.path.join(out, '42_vernut.png'))
QTest.keyClick(v, Qt.Key_Z, Qt.ControlModifier)
check(all(os.path.exists(p) for p in victims) and len(w.view) == 14, 'Ctrl+Z вернул все три')

# перенос
busy = os.path.join(other, os.path.basename(w.view[1]))
Image.new('RGB', (9, 9)).save(busy)
moved = [w.view[1], w.view[2]]
QFileDialog.getExistingDirectory = staticmethod(lambda *a, **k: other)
t.clear()
tick(1)
tick(2)
w.act['move'].trigger()
stem, ext = os.path.splitext(busy)
check(os.path.getsize(busy) < 1000 and os.path.exists(stem + ' (2)' + ext), 'файл с тем же именем в новой папке не затёрт')
check(not any(os.path.exists(p) for p in moved) and len(w.view) == 12, 'два файла перенесены')
w.back_btn.click()
check(all(os.path.exists(p) for p in moved) and len(w.view) == 14 and len(os.listdir(other)) == 1, 'кнопка «Вернуть» вернула их на место')
QFileDialog.getExistingDirectory = staticmethod(lambda *a, **k: os.path.join(root, '2025'))
t.clear()
one = next(p for p in w.view if os.path.dirname(p) == root and p.endswith('.jpg'))
tick(w.row_of[one])
w.act['move'].trigger()
check(len(w.view) == 14 and os.path.join(root, '2025', os.path.basename(one)) in w.view, 'перенос внутри открытой папки: снимок остаётся в плитке')
w.undo_files()
check(one in w.view, 'и возвращается')

# перевод выбранных в другой формат
foto.ConvertDialog.exec = lambda d: (d.fmt.setCurrentIndex(1), True)[1]
t.clear()
tick(w.row_of[one])
QTest.mouseClick(v.viewport(), Qt.LeftButton, Qt.ControlModifier, cell((w.row_of[one] + 1) % 14).center())
n = len([p for p in t.selected() if not foto.loader.is_video(p)])
w.act['convert'].trigger()
made = os.listdir(os.path.join(root, 'Преобразованные'))
check(len(made) == n and all(p.endswith('.png') for p in made), 'в другой формат переведены только выбранные: %s' % made)

# один снимок удаляется без вопроса
t.clear()
row = w.row_of[one]
QTest.mouseDClick(v.viewport(), Qt.LeftButton, Qt.NoModifier, cell(row).center())
check(not w.tiling() and w.path() == one and w.base is not None and w.strip.isVisible(), 'двойной щелчок открывает снимок')
asked.clear()
nxt = w.view[row + 1] if row + 1 < len(w.view) else w.view[row - 1]
QTest.keyClick(w, Qt.Key_Delete)
check(not asked and not os.path.exists(one) and w.path() == nxt, 'один снимок удаляется без вопроса, показан следующий')
QTest.keyClick(w, Qt.Key_Z, Qt.ControlModifier)
check(os.path.exists(one) and w.path() == one and w.base is not None, 'Ctrl+Z вернул его на экран')
if foto.VIDEO:
    film = next(p for p in w.view if p.endswith('.mp4'))
    w.load(w.row_of[film])
    until(lambda: w.video_frames > 2, 10)
    QTest.keyClick(w, Qt.Key_Delete)
    check(not os.path.exists(film), 'видео удаляется, даже когда идёт')
    w.undo_files()
    check(os.path.exists(film) and w.video == film, 'и возвращается')
w.do_tiles(True)
QTest.keyClick(v, Qt.Key_Home)
QTest.keyClick(v, Qt.Key_Right)
QTest.keyClick(v, Qt.Key_Return)
check(not w.tiling() and w.idx == 1, 'в плитке работают стрелки и Enter')

# цвета
for ground in ('light', 'navy'):
    w.set_theme('green', ground)
    w.show_tiles(ground == 'light')
    if ground == 'navy':
        w.act['edit'].trigger()
    rest(400)
    w.grab().save(os.path.join(out, '43_cvet_%s.png' % ground))
check(w.settings.value('accent') == 'green' and w.settings.value('ground') == 'navy', 'цвет программы запоминается')
w.close()
print('ГОТОВО')
shutil.rmtree(tmp, ignore_errors=True)
