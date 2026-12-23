"""Небольшие окна: перевод в другой формат, совмещение, пазл, выбор кнопок."""
import os
import random

from PySide6.QtCore import QRectF, Qt, Signal
from PySide6.QtGui import QColor, QImage, QPainter, QPen, QPixmap
from PySide6.QtWidgets import (QButtonGroup, QCheckBox, QComboBox, QDialog, QDialogButtonBox, QGridLayout,
                               QHBoxLayout, QLabel, QMessageBox, QPushButton, QRadioButton, QSlider,
                               QVBoxLayout, QWidget)

import ops
from theme import ACCENTS, GROUNDS


def qimage(im):
    """Картинка Pillow -> QImage."""
    if im.mode == 'RGBA':
        q = QImage(im.tobytes('raw', 'RGBA'), im.width, im.height, im.width * 4, QImage.Format_RGBA8888)
    else:
        im = im.convert('RGB')
        q = QImage(im.tobytes('raw', 'RGB'), im.width, im.height, im.width * 3, QImage.Format_RGB888)
    return q.convertToFormat(QImage.Format_ARGB32_Premultiplied)


def free_name(folder, stem, ext):
    """Свободное имя файла в папке: «имя.jpg», «имя (2).jpg»…"""
    path = os.path.join(folder, stem + ext)
    n = 2
    while os.path.exists(path):
        path = os.path.join(folder, '%s (%d)%s' % (stem, n, ext))
        n += 1
    return path


def _buttons(dlg, ok_text):
    box = QDialogButtonBox()
    ok = box.addButton(ok_text, QDialogButtonBox.AcceptRole)
    ok.setObjectName('primary')
    box.addButton('Отмена', QDialogButtonBox.RejectRole)
    box.accepted.connect(dlg.accept)
    box.rejected.connect(dlg.reject)
    return box


class ConvertDialog(QDialog):
    FORMATS = [('JPG — фото, маленький файл', '.jpg'), ('PNG — без потерь, снимки экрана', '.png'),
               ('WebP — ещё меньше, чем JPG', '.webp'), ('TIFF', '.tif'), ('BMP', '.bmp')]
    SIDES = [('Не уменьшать', 0), ('До 3840 точек (4K)', 3840), ('До 2560 точек', 2560),
             ('До 1920 точек (Full HD)', 1920), ('До 1280 точек (для отправки)', 1280), ('До 800 точек', 800)]

    def __init__(self, parent, count, picked=1):
        super().__init__(parent)
        self.setWindowTitle('В другой формат')
        lay = QVBoxLayout(self)
        self.one = QRadioButton('Только этот снимок' if picked == 1 else 'Выбранные снимки (%d)' % picked)
        self.all = QRadioButton('Все снимки в списке (%d)' % count)
        self.one.setChecked(True)
        lay.addWidget(self.one)
        lay.addWidget(self.all)
        grid = QGridLayout()
        self.fmt = QComboBox()
        for text, ext in self.FORMATS:
            self.fmt.addItem(text, ext)
        self.side = QComboBox()
        for text, side in self.SIDES:
            self.side.addItem(text, side)
        self.quality = QSlider(Qt.Horizontal)
        self.quality.setRange(40, 100)
        self.quality.setValue(90)
        self.qtext = QLabel()
        self.quality.valueChanged.connect(self._q)
        self.fmt.currentIndexChanged.connect(self._q)
        grid.addWidget(QLabel('Формат'), 0, 0)
        grid.addWidget(self.fmt, 0, 1, 1, 2)
        grid.addWidget(QLabel('Размер'), 1, 0)
        grid.addWidget(self.side, 1, 1, 1, 2)
        grid.addWidget(QLabel('Качество'), 2, 0)
        grid.addWidget(self.quality, 2, 1)
        grid.addWidget(self.qtext, 2, 2)
        lay.addLayout(grid)
        lay.addWidget(QLabel('Исходные снимки не меняются. Новые файлы лягут в папку «Преобразованные».'))
        lay.addWidget(_buttons(self, 'Преобразовать'))
        self._q()

    def _q(self):
        on = self.fmt.currentData() in ('.jpg', '.webp')
        self.quality.setEnabled(on)
        self.qtext.setText('%d' % self.quality.value() if on else '—')

    def choice(self):
        return {'all': self.all.isChecked(), 'ext': self.fmt.currentData(),
                'side': self.side.currentData(), 'quality': self.quality.value()}


class CombineDialog(QDialog):
    MODES = [('Рядом', 'side'), ('Друг под другом', 'stack'), ('Наложить один на другой', 'blend')]

    def __init__(self, parent, a, b):
        super().__init__(parent)
        self.setWindowTitle('Совместить два снимка')
        self.a, self.b = ops.fit_side(a, 520), ops.fit_side(b, 520)
        lay = QVBoxLayout(self)
        self.view = QLabel()
        self.view.setAlignment(Qt.AlignCenter)
        self.view.setFixedSize(600, 400)
        lay.addWidget(self.view)
        row = QHBoxLayout()
        self.group = QButtonGroup(self)
        for i, (text, _) in enumerate(self.MODES):
            rb = QRadioButton(text)
            rb.setChecked(i == 0)
            self.group.addButton(rb, i)
            row.addWidget(rb)
        row.addStretch()
        lay.addLayout(row)
        row = QHBoxLayout()
        self.olabel = QLabel('Прозрачность второго снимка')
        self.opacity = QSlider(Qt.Horizontal)
        self.opacity.setRange(5, 95)
        self.opacity.setValue(50)
        row.addWidget(self.olabel)
        row.addWidget(self.opacity)
        lay.addLayout(row)
        self.swap = QCheckBox('Поменять снимки местами')
        lay.addWidget(self.swap)
        lay.addWidget(_buttons(self, 'Совместить'))
        self.group.idClicked.connect(self._show)
        self.opacity.valueChanged.connect(self._show)
        self.swap.toggled.connect(self._show)
        self._show()

    def choice(self):
        return {'mode': self.MODES[self.group.checkedId()][1], 'opacity': self.opacity.value(),
                'swap': self.swap.isChecked()}

    def _show(self, *_):
        c = self.choice()
        blend = c['mode'] == 'blend'
        self.olabel.setEnabled(blend)
        self.opacity.setEnabled(blend)
        a, b = (self.b, self.a) if c['swap'] else (self.a, self.b)
        pm = QPixmap.fromImage(qimage(ops.combine(a, b, c['mode'], c['opacity'])))
        self.view.setPixmap(pm.scaled(self.view.size(), Qt.KeepAspectRatio, Qt.SmoothTransformation))


class Board(QWidget):
    solved = Signal()

    def __init__(self):
        super().__init__()
        self.img = None
        self.n = 3
        self.order = []
        self.sel = None
        self.moves = 0

    def start(self, img, n):
        self.img, self.n = img, n
        self.setFixedSize(img.size())
        self.order = list(range(n * n))
        while self.order == sorted(self.order):
            random.shuffle(self.order)
        self.sel = None
        self.moves = 0
        self.update()

    def _cell(self, k, w, h):
        x0, x1 = round(w * (k % self.n) / self.n), round(w * (k % self.n + 1) / self.n)
        y0, y1 = round(h * (k // self.n) / self.n), round(h * (k // self.n + 1) / self.n)
        return QRectF(x0, y0, x1 - x0, y1 - y0)

    def done(self):
        return self.order == sorted(self.order)

    def paintEvent(self, e):
        if not self.img:
            return
        p = QPainter(self)
        w, h = self.width(), self.height()
        for k, tile in enumerate(self.order):
            p.drawImage(self._cell(k, w, h), self.img, self._cell(tile, w, h))
        if not self.done():
            p.setPen(QPen(QColor(24, 24, 27), 2))
            for k in range(len(self.order)):
                p.drawRect(self._cell(k, w, h))
        if self.sel is not None:
            p.setPen(QPen(QColor(59, 130, 246), 4))
            p.drawRect(self._cell(self.sel, w, h).adjusted(2, 2, -2, -2))

    def mousePressEvent(self, e):
        if not self.img or self.done():
            return
        k = min(int(e.position().y() * self.n / self.height()), self.n - 1) * self.n \
            + min(int(e.position().x() * self.n / self.width()), self.n - 1)
        if self.sel is None:
            self.sel = k
        else:
            if k != self.sel:
                self.order[k], self.order[self.sel] = self.order[self.sel], self.order[k]
                self.moves += 1
            self.sel = None
            if self.done():
                self.solved.emit()
        self.update()


class PuzzleDialog(QDialog):
    def __init__(self, parent, im, path):
        super().__init__(parent)
        self.setWindowTitle('Пазл')
        self.im, self.path = im, path
        small = ops.fit_side(im.convert('RGB'), 760)
        if small.height > 560:
            small = small.resize((round(small.width * 560 / small.height), 560))
        self.small = qimage(small)
        lay = QVBoxLayout(self)
        row = QHBoxLayout()
        row.addWidget(QLabel('Кусочков:'))
        self.size = QComboBox()
        for n in (2, 3, 4, 5, 6, 8, 10):
            self.size.addItem('%d × %d' % (n, n), n)
        self.size.setCurrentIndex(1)
        row.addWidget(self.size)
        mix = QPushButton('Перемешать')
        row.addWidget(mix)
        self.note = QLabel('Щёлкните один кусочек, потом другой: они поменяются местами.')
        row.addWidget(self.note, 1)
        save = QPushButton('Сохранить кусочки в папку')
        row.addWidget(save)
        lay.addLayout(row)
        self.board = Board()
        lay.addWidget(self.board, 0, Qt.AlignCenter)
        self.size.currentIndexChanged.connect(self.mix)
        mix.clicked.connect(self.mix)
        save.clicked.connect(self.save)
        self.board.solved.connect(lambda: self.note.setText('Собрано! Ходов: %d.' % self.board.moves))
        self.mix()

    def mix(self, *_):
        self.note.setText('Щёлкните один кусочек, потом другой: они поменяются местами.')
        self.board.start(self.small, self.size.currentData())

    def save(self):
        n = self.size.currentData()
        stem = os.path.splitext(os.path.basename(self.path))[0]
        folder = free_name(os.path.dirname(self.path), '%s — пазл %dx%d' % (stem, n, n), '')
        ext = '.png' if self.im.mode == 'RGBA' else '.jpg'
        try:
            os.makedirs(folder)
            for k, box in enumerate(ops.tile_boxes(self.im.width, self.im.height, n, n)):
                name = '%s_ряд%02d_кусок%02d%s' % (stem, k // n + 1, k % n + 1, ext)
                ops.save(self.im.crop(box), os.path.join(folder, name), 95)
        except Exception as err:
            QMessageBox.warning(self, 'Пазл', 'Не удалось сохранить кусочки: %s' % err)
            return
        QMessageBox.information(self, 'Пазл', 'Сохранено кусочков: %d.\nПапка: %s' % (n * n, folder))


class ButtonsDialog(QDialog):
    def __init__(self, parent, tools, shown):
        super().__init__(parent)
        self.setWindowTitle('Какие кнопки показывать')
        lay = QVBoxLayout(self)
        lay.addWidget(QLabel('Отмеченные кнопки видны на верхней полосе.\nОстальные остаются в «Ещё».'))
        grid = QGridLayout()
        self.boxes = {}
        for i, (tid, text, tip, _) in enumerate(tools):
            cb = QCheckBox(text)
            cb.setToolTip(tip)
            cb.setChecked(tid in shown)
            self.boxes[tid] = cb
            grid.addWidget(cb, i % 10, i // 10)
        lay.addLayout(grid)
        lay.addWidget(_buttons(self, 'Готово'))

    def choice(self):
        return [tid for tid, cb in self.boxes.items() if cb.isChecked()]


class ColorDialog(QDialog):
    """Цвет кнопок и фон, как в «Чистке PiCi». Меняются сразу, пока окно открыто."""

    def __init__(self, parent, theme, apply, like=None):
        """like() возвращает цвета «Чистки PiCi»; None, если программа их не знает."""
        super().__init__(parent)
        self.setWindowTitle('Цвет программы')
        self.now = [theme.accent_name, theme.ground_name]
        lay = QVBoxLayout(self)
        self.buttons = {}
        for part, title, choice, color in ((0, 'Кнопки', ACCENTS, 1), (1, 'Фон', GROUNDS, 2)):
            lay.addWidget(QLabel(title))
            row = QHBoxLayout()
            for name, got in choice.items():
                b = QPushButton(got[0])
                dark = QColor(got[color]).lightness() < 128
                b.setStyleSheet('QPushButton { background: %s; color: %s; border: 3px solid transparent; min-width: 100px; }'
                                'QPushButton:checked { border-color: #3b82f6; }' % (got[color], 'white' if dark else '#141414'))
                b.setCheckable(True)
                b.setChecked(name == self.now[part])
                b.clicked.connect(lambda _=False, i=part, n=name: self.pick(i, n))
                self.buttons[part, name] = b
                row.addWidget(b)
            lay.addLayout(row)
        self.apply = apply
        lay.addSpacing(8)
        if like:
            same = QPushButton('Как в «Чистке PiCi»')
            same.setToolTip('Цвет и фон будут меняться вместе с «Чисткой PiCi»')
            same.clicked.connect(lambda: self.mark(like()))
            lay.addWidget(same)
        ok = QPushButton('Готово')
        ok.setObjectName('primary')
        ok.clicked.connect(self.accept)
        lay.addWidget(ok)

    def mark(self, theme):
        self.now = [theme.accent_name, theme.ground_name]
        for (i, n), b in self.buttons.items():
            b.setChecked(n == self.now[i])

    def pick(self, part, name):
        self.now[part] = name
        for (i, n), b in self.buttons.items():
            b.setChecked(n == self.now[i])
        self.apply(*self.now)


class PlaceBoard(QWidget):
    """Фон и предмет на нём: предмет двигают мышью, размер меняют колесом."""
    changed = Signal()

    def __init__(self, bg, obj):
        super().__init__()
        self.bg_size = bg.size
        k = min(860 / bg.width, 560 / bg.height, 4.0)   # маленький фон показываем крупнее
        view = bg.convert('RGB').resize((max(1, round(bg.width * k)), max(1, round(bg.height * k))))
        self.k = view.width / bg.width                 # точек окна на точку фона
        self.bg = qimage(view)
        self.obj = qimage(ops.fit_side(obj, 900))
        self.obj_size = obj.size
        self.flip = False
        self.scale = min(bg.height * 0.6 / obj.height, bg.width * 0.9 / obj.width)
        self.x = (bg.width - obj.width * self.scale) / 2
        self.y = (bg.height - obj.height * self.scale) / 2
        self._drag = None
        self.setFixedSize(self.bg.size())
        self.setCursor(Qt.SizeAllCursor)

    def set_scale(self, scale):
        cx, cy = self.x + self.obj_size[0] * self.scale / 2, self.y + self.obj_size[1] * self.scale / 2
        self.scale = min(max(scale, 0.02), 20.0)
        self.x, self.y = cx - self.obj_size[0] * self.scale / 2, cy - self.obj_size[1] * self.scale / 2
        self.update()

    def paintEvent(self, e):
        p = QPainter(self)
        p.setRenderHint(QPainter.SmoothPixmapTransform)
        p.drawImage(0, 0, self.bg)
        r = QRectF(self.x * self.k, self.y * self.k, self.obj_size[0] * self.scale * self.k,
                   self.obj_size[1] * self.scale * self.k)
        p.drawImage(r, self.obj.mirrored(True, False) if self.flip else self.obj)
        p.setPen(QPen(QColor(255, 255, 255, 170), 1, Qt.DashLine))
        p.drawRect(r)

    def mousePressEvent(self, e):
        self._drag = (e.position(), self.x, self.y)

    def mouseMoveEvent(self, e):
        if self._drag:
            start, x, y = self._drag
            self.x = x + (e.position().x() - start.x()) / self.k
            self.y = y + (e.position().y() - start.y()) / self.k
            self.update()

    def mouseReleaseEvent(self, e):
        self._drag = None

    def wheelEvent(self, e):
        self.set_scale(self.scale * 1.1 ** (e.angleDelta().y() / 120))
        self.changed.emit()


class PlaceDialog(QDialog):
    def __init__(self, parent, bg, obj):
        super().__init__(parent)
        self.setWindowTitle('Вставить предмет в другой снимок')
        lay = QVBoxLayout(self)
        lay.addWidget(QLabel('Двигайте предмет мышью. Размер меняется колесом мыши или ползунком.'))
        self.board = PlaceBoard(bg, obj)
        lay.addWidget(self.board, 0, Qt.AlignCenter)
        row = QHBoxLayout()
        row.addWidget(QLabel('Размер'))
        self.size = QSlider(Qt.Horizontal)
        self.size.setRange(2, 150)                     # высота предмета в процентах от высоты фона
        row.addWidget(self.size, 1)
        self.flip = QCheckBox('Отразить')
        row.addWidget(self.flip)
        lay.addLayout(row)
        lay.addWidget(_buttons(self, 'Вставить'))
        self._sync()
        self.size.valueChanged.connect(self._sized)
        self.board.changed.connect(self._sync)
        self.flip.toggled.connect(self._flipped)

    def _percent(self):
        return round(self.board.obj_size[1] * self.board.scale / self.board.bg_size[1] * 100)

    def _sync(self):
        self.size.blockSignals(True)
        self.size.setValue(self._percent())
        self.size.blockSignals(False)

    def _sized(self, v):
        self.board.set_scale(v / 100 * self.board.bg_size[1] / self.board.obj_size[1])

    def _flipped(self, on):
        self.board.flip = on
        self.board.update()

    def choice(self):
        b = self.board
        return {'x': b.x, 'y': b.y, 'scale': b.scale, 'flip': b.flip}
