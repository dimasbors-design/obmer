"""Окно «Собрать из кубиков»: картина, список деталей и схема сборки для печати."""
import os

import numpy as np
from PySide6.QtCore import QMarginsF, QRectF, Qt, QTimer, QUrl, Signal
from PySide6.QtGui import (QColor, QDesktopServices, QFont, QIcon, QImage, QPageSize, QPainter, QPdfWriter, QPen,
                           QPixmap)
from PySide6.QtWidgets import (QCheckBox, QComboBox, QDialog, QGridLayout, QHBoxLayout, QHeaderView, QLabel,
                               QMessageBox, QPushButton, QTableWidget, QTableWidgetItem, QVBoxLayout, QWidget)

import lego
import ops
from dialogs import free_name, qimage

VIEW = 600              # сторона картины в окне
SIZE_NAMES = [lego.size_name(*s) for s in lego.SIZES]


def ink(rgb):
    """Чёрная или белая надпись, чтобы читалась на этом цвете."""
    r, g, b = rgb
    return QColor('black') if r * 0.3 + g * 0.59 + b * 0.11 > 125 else QColor('white')


def font(px, bold=False):
    f = QFont()
    f.setPixelSize(max(1, round(px)))
    f.setBold(bold)
    return f


def paint_part(p, r, bricks, names, y0, x0):
    """Одна часть схемы 16×16: детали с номерами цветов, по краям номера рядов и столбцов."""
    n = lego.PART
    cell = r.width() / (n + 1)
    left, top = r.left() + cell, r.top() + cell
    p.setPen(QColor('black'))
    p.setFont(font(cell * 0.42))
    for i in range(n):
        p.drawText(QRectF(left + i * cell, r.top(), cell, cell), Qt.AlignCenter, str(x0 + i + 1))
        p.drawText(QRectF(r.left(), top + i * cell, cell, cell), Qt.AlignCenter, str(y0 + i + 1))
    p.setFont(font(cell * 0.5, True))
    for y, x, h, w, c in bricks:
        if not (y0 <= y < y0 + n and x0 <= x < x0 + n):
            continue
        rgb = lego.RGB[names[c]]
        box = QRectF(left + (x - x0) * cell, top + (y - y0) * cell, w * cell, h * cell)
        p.setBrush(QColor(*rgb))
        p.setPen(QPen(QColor(70, 70, 70), cell * 0.06))
        p.drawRect(box)
        p.setBrush(Qt.NoBrush)
        tone = ink(rgb)
        tone.setAlpha(70)
        p.setPen(QPen(tone, cell * 0.03))
        for j in range(h):
            for i in range(w):
                p.drawEllipse(QRectF(box.left() + (i + 0.14) * cell, box.top() + (j + 0.14) * cell,
                                     cell * 0.72, cell * 0.72))
        p.setPen(ink(rgb))
        p.drawText(box, Qt.AlignCenter, str(c + 1))


class Frame(QWidget):
    """Снимок с квадратной рамкой: рамку двигают мышью, размер меняют колесом."""
    changed = Signal()

    def __init__(self, im):
        super().__init__()
        self.k = 250 / max(im.size)
        self.im_size = im.size
        self.img = qimage(ops.fit_side(im, 250))
        self.setFixedSize(max(1, round(im.width * self.k)), max(1, round(im.height * self.k)))
        self.setCursor(Qt.SizeAllCursor)
        self.side = float(min(im.size))
        self.x, self.y = (im.width - self.side) / 2, (im.height - self.side) / 2
        self._drag = None

    def box(self):
        x, y, s = round(self.x), round(self.y), max(1, round(self.side))
        return x, y, x + s, y + s

    def _fit(self):
        self.x = min(max(self.x, 0), self.im_size[0] - self.side)
        self.y = min(max(self.y, 0), self.im_size[1] - self.side)
        self.update()
        self.changed.emit()

    def paintEvent(self, e):
        p = QPainter(self)
        p.drawImage(self.rect(), self.img)
        r = QRectF(self.x * self.k, self.y * self.k, self.side * self.k, self.side * self.k)
        for dark in (QRectF(0, 0, self.width(), r.top()), QRectF(0, r.bottom(), self.width(), self.height()),
                     QRectF(0, r.top(), r.left(), r.height()), QRectF(r.right(), r.top(), self.width(), r.height())):
            p.fillRect(dark, QColor(0, 0, 0, 140))
        p.setPen(QPen(QColor(59, 130, 246), 2))
        p.drawRect(r.adjusted(1, 1, -1, -1))

    def mousePressEvent(self, e):
        self._drag = (e.position(), self.x, self.y)

    def mouseMoveEvent(self, e):
        if self._drag:
            start, x, y = self._drag
            self.x = x + (e.position().x() - start.x()) / self.k
            self.y = y + (e.position().y() - start.y()) / self.k
            self._fit()

    def mouseReleaseEvent(self, e):
        self._drag = None

    def wheelEvent(self, e):
        full = min(self.im_size)
        side = min(max(self.side * 0.9 ** (e.angleDelta().y() / 120), full * 0.1), full)
        self.x += (self.side - side) / 2
        self.y += (self.side - side) / 2
        self.side = side
        self._fit()


class LegoDialog(QDialog):
    def __init__(self, parent, im, path, settings):
        super().__init__(parent)
        self.setWindowTitle('Собрать из кубиков')
        self.im, self.path, self.settings = ops.flat(im), path, settings
        self.timer = QTimer(self, singleShot=True, interval=120, timeout=self.rebuild)
        lay = QHBoxLayout(self)

        left = QVBoxLayout()
        left.addWidget(QLabel('Рамку двигайте мышью,\nразмер меняйте колесом.'))
        self.frame = Frame(self.im)
        left.addWidget(self.frame, 0, Qt.AlignHCenter)
        row = QHBoxLayout()
        row.addWidget(QLabel('Размер'))
        self.size = QComboBox()
        for n in (32, 48, 64):
            self.size.addItem('%d × %d точек, %.0f см' % (n, n, n * lego.STUD_CM), n)
        self.size.setCurrentIndex(max(0, self.size.findData(int(settings.value('lego_size', 48)))))
        row.addWidget(self.size, 1)
        left.addLayout(row)
        left.addWidget(QLabel('Какие цвета у вас есть:'))
        chosen = settings.value('lego_colors')
        chosen = chosen.split(',') if chosen else [n for n, _, on in lego.COLORS if on]
        cells = QGridLayout()
        self.boxes = {}
        for i, (name, rgb, _) in enumerate(lego.COLORS):
            pm = QPixmap(14, 14)
            pm.fill(QColor(*rgb))
            cb = QCheckBox(name)
            cb.setIcon(QIcon(pm))
            cb.setChecked(name in chosen)
            cb.toggled.connect(self.timer.start)
            self.boxes[name] = cb
            cells.addWidget(cb, i % 10, i // 10)
        left.addLayout(cells)
        self.light = QCheckBox('Как плакат: подбирать по светлоте')
        self.light.setToolTip('Выручает, когда нет бежевого, коричневого и серого')
        self.light.setChecked(settings.value('lego_light', 'false') == 'true')
        left.addWidget(self.light)
        left.addStretch()
        lay.addLayout(left)

        mid = QVBoxLayout()
        self.part = QComboBox()
        mid.addWidget(self.part)
        self.view = QLabel()
        self.view.setFixedSize(VIEW, VIEW)
        self.view.setAlignment(Qt.AlignCenter)
        mid.addWidget(self.view)
        mid.addStretch()
        lay.addLayout(mid)

        right = QVBoxLayout()
        self.total = QLabel()
        right.addWidget(self.total)
        self.table = QTableWidget(0, len(SIZE_NAMES) + 2)
        self.table.setHorizontalHeaderLabels(['Цвет'] + SIZE_NAMES + ['Всего'])
        self.table.verticalHeader().hide()
        self.table.setEditTriggers(QTableWidget.NoEditTriggers)
        self.table.setSelectionMode(QTableWidget.NoSelection)
        self.table.setFocusPolicy(Qt.NoFocus)
        head = self.table.horizontalHeader()
        head.setMinimumSectionSize(30)
        head.setSectionResizeMode(QHeaderView.ResizeToContents)
        self.table.setMinimumWidth(420)
        right.addWidget(self.table, 1)
        self.save_btn = QPushButton('Сохранить схему для печати (PDF)')
        self.save_btn.setObjectName('primary')
        self.save_btn.clicked.connect(self.save)
        right.addWidget(self.save_btn)
        lay.addLayout(right, 1)

        self.frame.changed.connect(self.timer.start)
        self.size.currentIndexChanged.connect(self.timer.start)
        self.light.toggled.connect(self.timer.start)
        self.part.currentIndexChanged.connect(self.show_part)
        self.rebuild()

    def rebuild(self):
        names = [n for n, cb in self.boxes.items() if cb.isChecked()]
        self.save_btn.setEnabled(len(names) >= 2)
        if len(names) < 2:
            self.total.setText('Отметьте хотя бы два цвета.')
            return
        n = self.size.currentData()
        self.settings.setValue('lego_size', n)
        self.settings.setValue('lego_colors', ','.join(names))
        self.settings.setValue('lego_light', 'true' if self.light.isChecked() else 'false')
        g = lego.grid(self.im.crop(self.frame.box()), n, n, names, self.light.isChecked())
        used = sorted(set(g.ravel().tolist()), key=lambda c: -int((g == c).sum()))
        order = np.zeros(len(names), dtype=int)       # цвет №1 — самый нужный
        order[used] = range(len(used))
        g = order[g]
        self.n, self.grid, self.names = n, g, [names[c] for c in used]
        self.bricks = lego.pack(g)
        self.counts = lego.count(self.bricks)
        self.parts = [(y, x) for y in range(0, n, lego.PART) for x in range(0, n, lego.PART)]
        if self.part.count() != len(self.parts) + 1:
            self.part.blockSignals(True)
            self.part.clear()
            self.part.addItem('Вся картина')
            for i, (y, x) in enumerate(self.parts):
                self.part.addItem(self.part_title(i))
            self.part.blockSignals(False)
        self.total.setText('Нужно деталей: %d. Готовая картина %.0f × %.0f см.'
                           % (len(self.bricks), n * lego.STUD_CM, n * lego.STUD_CM))
        self.table.setRowCount(len(self.names) + 1)
        for c, name in enumerate(self.names):
            pm = QPixmap(14, 14)
            pm.fill(QColor(*lego.RGB[name]))
            self.table.setItem(c, 0, QTableWidgetItem(QIcon(pm), '%d. %s' % (c + 1, name)))
        self.table.setItem(len(self.names), 0, QTableWidgetItem('Всего'))
        for r, values in enumerate(self.rows()):
            for i, v in enumerate(values):
                item = QTableWidgetItem(str(v) if v else '')
                item.setTextAlignment(Qt.AlignCenter)
                self.table.setItem(r, i + 1, item)
        self.show_part()

    def part_title(self, i):
        y, x = self.parts[i]
        return 'Часть %d из %d: ряды %d–%d, столбцы %d–%d' % (i + 1, len(self.parts), y + 1, y + lego.PART,
                                                             x + 1, x + lego.PART)

    def rows(self):
        """Строки списка деталей: штук каждого размера и всего; последняя строка — итог."""
        out = [[self.counts[c, s] for s in SIZE_NAMES] for c in range(len(self.names))]
        out.append([sum(col) for col in zip(*out)])
        return [r + [sum(r)] for r in out]

    def show_part(self, *_):
        i = self.part.currentIndex() - 1
        if i < 0:
            im = qimage(lego.draw(self.grid, self.bricks, self.names, 20))
        else:
            im = QImage(VIEW * 2, VIEW * 2, QImage.Format_RGB32)
            im.fill(Qt.white)
            p = QPainter(im)
            p.setRenderHint(QPainter.Antialiasing)
            paint_part(p, QRectF(8, 8, VIEW * 2 - 24, VIEW * 2 - 24), self.bricks, self.names, *self.parts[i])
            p.end()
        self.view.setPixmap(QPixmap.fromImage(im).scaled(VIEW, VIEW, Qt.KeepAspectRatio, Qt.SmoothTransformation))

    def write_pdf(self, path):
        """Первая страница — картина и список деталей, дальше по странице на каждую часть 16×16."""
        pdf = QPdfWriter(path)
        pdf.setPageSize(QPageSize(QPageSize.A4))
        pdf.setPageMargins(QMarginsF(0, 0, 0, 0))
        pdf.setResolution(200)
        pdf.setTitle('Картина из кубиков')
        p = QPainter()
        if not p.begin(pdf):
            raise OSError('файл не открывается для записи')
        w, m = pdf.width(), 100
        side = w - 2 * m
        p.setFont(font(50, True))
        p.drawText(QRectF(m, m, side, 70), Qt.AlignLeft | Qt.AlignVCenter,
                   'Картина из кубиков %d × %d' % (self.n, self.n))
        p.setFont(font(32))
        p.drawText(QRectF(m, m + 75, side, 50), Qt.AlignLeft | Qt.AlignVCenter, self.total.text())
        pic = 950
        p.drawImage(QRectF(m, 250, pic, pic), qimage(lego.draw(self.grid, self.bricks, self.names, 20)))
        k = self.n // lego.PART                     # где какая часть
        note = 'Картина делится на %d частей по 16 × 16. Каждая часть на своей странице. ' \
               'Число на детали это номер цвета из списка.' % len(self.parts)
        p.drawText(QRectF(m + pic + 40, 250, side - pic - 40, 420), Qt.AlignLeft | Qt.TextWordWrap, note)
        box = 110
        p.setPen(QPen(QColor('black'), 3))
        for i in range(k * k):
            r = QRectF(m + pic + 40 + i % k * box, 720 + i // k * box, box, box)
            p.drawRect(r)
            p.drawText(r, Qt.AlignCenter, str(i + 1))
        y, h = 1260, min(56, (pdf.height() - 1260 - m) / (len(self.names) + 2))
        first, col = 480, (side - 480) / (len(SIZE_NAMES) + 1)
        p.setFont(font(h * 0.6, True))
        for i, s in enumerate(SIZE_NAMES + ['Всего']):
            p.drawText(QRectF(m + first + i * col, y, col, h), Qt.AlignCenter, s)
        p.setFont(font(h * 0.6))
        for c, values in enumerate(self.rows()):
            y += h
            p.setPen(QPen(QColor(190, 190, 190), 2))
            p.drawLine(m, round(y), m + side, round(y))
            p.setPen(QPen(QColor('black'), 2))
            if c < len(self.names):
                p.setBrush(QColor(*lego.RGB[self.names[c]]))
                p.drawRect(QRectF(m + 4, y + h * 0.15, h * 0.7, h * 0.7))
                p.setBrush(Qt.NoBrush)
            p.drawText(QRectF(m + h * 1.1, y, first, h), Qt.AlignLeft | Qt.AlignVCenter,
                       '%d. %s' % (c + 1, self.names[c]) if c < len(self.names) else 'Всего')
            for i, v in enumerate(values):
                p.drawText(QRectF(m + first + i * col, y, col, h), Qt.AlignCenter, str(v) if v else '–')
        for i, (y0, x0) in enumerate(self.parts):
            pdf.newPage()
            p.setPen(QColor('black'))
            p.setFont(font(40, True))
            p.drawText(QRectF(m, m, side, 70), Qt.AlignLeft | Qt.AlignVCenter, self.part_title(i))
            paint_part(p, QRectF(m, m + 80, side, side), self.bricks, self.names, y0, x0)
            self._legend(p, QRectF(m, m + side + 120, side, 540), y0, x0)
        p.end()

    def _legend(self, p, r, y0, x0):
        """Детали только для этой части: их удобно отобрать заранее."""
        n = lego.PART
        need = lego.count([b for b in self.bricks if y0 <= b[0] < y0 + n and x0 <= b[1] < x0 + n])
        colors = sorted({c for c, _ in need})
        h = min(48, r.height() / (len(colors) + 1))
        p.setFont(font(h * 0.62, True))
        p.setPen(QColor('black'))
        p.drawText(QRectF(r.left(), r.top(), r.width(), h), Qt.AlignLeft | Qt.AlignVCenter, 'Детали для этой части')
        p.setFont(font(h * 0.6))
        for i, c in enumerate(colors):
            x, y = r.left(), r.top() + (i + 1) * h
            p.setPen(QPen(QColor('black'), 2))
            p.setBrush(QColor(*lego.RGB[self.names[c]]))
            p.drawRect(QRectF(x, y + h * 0.15, h * 0.7, h * 0.7))
            p.setBrush(Qt.NoBrush)
            text = ', '.join('%s: %d' % (s, need[c, s]) for s in SIZE_NAMES if need[c, s])
            p.drawText(QRectF(x + h, y, 380, h), Qt.AlignLeft | Qt.AlignVCenter,
                       '%d. %s' % (c + 1, self.names[c]))
            p.drawText(QRectF(x + h + 380, y, r.width() - h - 380, h), Qt.AlignLeft | Qt.AlignVCenter, text)

    def save(self):
        if self.timer.isActive():
            self.timer.stop()
            self.rebuild()
        if not self.save_btn.isEnabled():
            return
        stem = os.path.splitext(os.path.basename(self.path))[0]
        path = free_name(os.path.dirname(self.path), '%s — схема из кубиков %d' % (stem, self.n), '.pdf')
        try:
            self.write_pdf(path)
        except Exception as err:
            QMessageBox.warning(self, 'Собрать из кубиков', 'Не удалось сохранить схему: %s' % err)
            return
        box = QMessageBox(self)
        box.setWindowTitle('Собрать из кубиков')
        box.setText('Схема сохранена:\n%s' % path)
        show = box.addButton('Открыть', QMessageBox.AcceptRole)
        box.addButton('Закрыть', QMessageBox.RejectRole)
        box.exec()
        if box.clickedButton() is show:
            QDesktopServices.openUrl(QUrl.fromLocalFile(path))
