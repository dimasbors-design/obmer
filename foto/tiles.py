"""Режим «Плитка»: все снимки папки сразу, размер на выбор, можно выделить несколько."""
import collections
import os

from PIL import Image
from PySide6.QtCore import (QAbstractListModel, QItemSelection, QItemSelectionModel, QModelIndex, QObject, QPointF, QRect,
                            QRectF, QRunnable, QSize, Qt, QThread, QThreadPool, QTimer, Signal)
from PySide6.QtGui import QColor, QImage, QPainter, QPen, QPixmap
from PySide6.QtWidgets import (QAbstractItemView, QHBoxLayout, QLabel, QListView, QPushButton, QSlider, QStyle,
                               QStyledItemDelegate, QVBoxLayout, QWidget)

import loader
from dialogs import qimage

SIZES = (160, 256, 384, 512)        # миниатюры готовим в одном из этих размеров, на экране подгоняем
CACHE_MB = 160                      # больше миниатюры в памяти не занимают
JOBS = 2                            # столько снимков читается одновременно
GAP = 8                             # поле вокруг плитки
TICK = 24                           # кружок выбора


def play_mark(p, r):
    """Значок видео поверх кадра: тёмная плашка с треугольником."""
    p.setRenderHint(QPainter.Antialiasing)
    p.setPen(Qt.NoPen)
    p.setBrush(QColor(0, 0, 0, 165))
    p.drawRoundedRect(r, 4, 4)
    c, k = r.center(), r.height() / 3.4
    p.setBrush(QColor(255, 255, 255))
    p.drawPolygon([QPointF(c.x() - k * .7, c.y() - k), QPointF(c.x() - k * .7, c.y() + k), QPointF(c.x() + k, c.y())])


class _Signal(QObject):
    done = Signal(str, int, QImage)


class _Job(QRunnable):
    def __init__(self, sig, path, size):
        super().__init__()
        self.sig, self.path, self.size = sig, path, size

    def run(self):
        try:
            im = loader.load_pil(self.path, thumb=self.size)
            im.thumbnail((self.size, self.size), Image.BILINEAR)
            q = qimage(im)
        except Exception:
            q = QImage()
        try:
            self.sig.done.emit(self.path, self.size, q)
        except RuntimeError:            # окно уже закрыто
            pass


class _Model(QAbstractListModel):
    def __init__(self):
        super().__init__()
        self.paths = []

    def rowCount(self, parent=QModelIndex()):
        return 0 if parent.isValid() else len(self.paths)

    def data(self, index, role=Qt.DisplayRole):
        if role == Qt.ToolTipRole and index.isValid():
            return os.path.basename(self.paths[index.row()])
        return None

    def reset(self, paths):
        self.beginResetModel()
        self.paths = paths
        self.endResetModel()


class _Delegate(QStyledItemDelegate):
    def __init__(self, owner):
        super().__init__(owner)
        self.owner = owner

    def sizeHint(self, option, index):
        return self.owner.cell

    def paint(self, p, o, index):
        t, th = self.owner, self.owner.theme
        path = t.model.paths[index.row()]
        on = bool(o.state & QStyle.State_Selected)
        hover = bool(o.state & QStyle.State_MouseOver)
        r = o.rect.adjusted(GAP // 2, GAP // 2, -GAP // 2, -GAP // 2)
        p.save()
        p.setRenderHints(QPainter.Antialiasing | QPainter.SmoothPixmapTransform)
        p.setPen(QPen(QColor(th.accent), 3) if on else Qt.NoPen)
        p.setBrush(QColor(th.btn if hover or on else th.card))
        p.drawRoundedRect(QRectF(r).adjusted(1.5, 1.5, -1.5, -1.5), 7, 7)
        box = QRect(r.x() + 6, r.y() + 6, r.width() - 12, t.side)
        pm = t.cache.get(path)
        video = loader.is_video(path)
        if video and (pm is None or pm[1] is None):
            self._video(p, box)
        elif pm is None or pm[1] is None:
            p.setPen(QColor(th.muted))
            p.drawText(box, Qt.AlignCenter, '…' if pm is None else 'не открылось')
        else:
            s = pm[1].size().scaled(box.size(), Qt.KeepAspectRatio)
            if s.width() > pm[1].width():               # маленький значок не растягиваем
                s = pm[1].size()
            at = QRect(box.x() + (box.width() - s.width()) // 2, box.y() + (box.height() - s.height()) // 2, s.width(), s.height())
            p.drawPixmap(at, pm[1])
            if video:
                play_mark(p, QRectF(at.x() + 6, at.bottom() - 29, 32, 24))
        f = p.font()
        f.setPixelSize(12)
        p.setFont(f)
        p.setPen(QColor(th.ink))
        line = QRect(box.x(), box.bottom() + 5, box.width(), 17)
        p.drawText(line, Qt.AlignCenter, p.fontMetrics().elidedText(os.path.basename(path), Qt.ElideMiddle, line.width()))
        if on or hover:
            c = QRectF(t.tick_rect(o.rect))
            p.setPen(QPen(QColor(255, 255, 255), 2))
            p.setBrush(QColor(th.accent) if on else QColor(0, 0, 0, 120))
            p.drawEllipse(c)
            if on:
                p.setPen(QPen(QColor('#141414'), 2.5, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin))
                p.drawPolyline([QPointF(c.x() + c.width() * x, c.y() + c.height() * y) for x, y in ((.27, .52), (.44, .69), (.74, .34))])
        p.restore()

    def _video(self, p, box):
        p.setPen(Qt.NoPen)
        p.setBrush(QColor(0, 0, 0, 70))
        p.drawRoundedRect(QRectF(box), 5, 5)
        c, k = QRectF(box).center(), min(box.width(), box.height()) / 7
        p.setBrush(QColor(self.owner.theme.ink))
        p.drawPolygon([QPointF(c.x() - k * .8, c.y() - k), QPointF(c.x() - k * .8, c.y() + k), QPointF(c.x() + k, c.y())])


class _View(QListView):
    def __init__(self, owner):
        super().__init__()
        self.owner = owner
        self.setObjectName('tiles')
        self.setViewMode(QListView.IconMode)
        self.setMovement(QListView.Static)
        self.setResizeMode(QListView.Adjust)
        self.setUniformItemSizes(True)
        self.setSelectionMode(QAbstractItemView.ExtendedSelection)
        self.setVerticalScrollMode(QAbstractItemView.ScrollPerPixel)
        self.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.setVerticalScrollBarPolicy(Qt.ScrollBarAlwaysOn)       # ширина плитки не прыгает
        self.setDragEnabled(False)
        self.setMouseTracking(True)
        self.setFrameShape(QListView.NoFrame)

    def _on_tick(self, pos):
        i = self.indexAt(pos)
        return i if i.isValid() and self.owner.tick_rect(self.visualRect(i)).adjusted(-6, -6, 6, 6).contains(pos) else None

    def mousePressEvent(self, e):
        i = self._on_tick(e.position().toPoint()) if e.button() == Qt.LeftButton and not e.modifiers() else None
        if i is None:
            super().mousePressEvent(e)
            return
        self.selectionModel().select(i, QItemSelectionModel.Toggle)     # щелчок по кружку: добавить или убрать
        self.selectionModel().setCurrentIndex(i, QItemSelectionModel.NoUpdate)

    def mouseMoveEvent(self, e):
        if not e.buttons() or self.state() == QAbstractItemView.DragSelectingState or self._on_tick(e.position().toPoint()) is None:
            super().mouseMoveEvent(e)

    def mouseDoubleClickEvent(self, e):
        i = self.indexAt(e.position().toPoint())
        if e.button() == Qt.LeftButton and i.isValid():
            if self._on_tick(e.position().toPoint()) is not None:
                self.mousePressEvent(e)
            else:
                self.owner.opened.emit(self.owner.model.paths[i.row()])

    def wheelEvent(self, e):
        if e.modifiers() & Qt.ControlModifier:
            self.owner.size.setValue(self.owner.size.value() + (20 if e.angleDelta().y() > 0 else -20))
        else:
            super().wheelEvent(e)

    def resizeEvent(self, e):
        self.owner.arrange()
        super().resizeEvent(e)

    def keyPressEvent(self, e):
        k = e.key()
        if k in (Qt.Key_Return, Qt.Key_Enter):
            if self.owner.current():
                self.owner.opened.emit(self.owner.current())
        elif k == Qt.Key_Space:
            if self.currentIndex().isValid():
                self.selectionModel().select(self.currentIndex(), QItemSelectionModel.Toggle)
        elif e.modifiers() & Qt.ControlModifier and (k == Qt.Key_A or e.nativeVirtualKey() == ord('A')):
            self.selectAll()
        elif k in (Qt.Key_Left, Qt.Key_Right, Qt.Key_Up, Qt.Key_Down, Qt.Key_Home, Qt.Key_End, Qt.Key_PageUp, Qt.Key_PageDown):
            super().keyPressEvent(e)
        else:
            e.ignore()                      # остальное решает окно: Delete, F2, Esc, Ctrl+Z


class Tiles(QWidget):
    opened = Signal(str)                    # двойной щелчок или Enter: показать снимок целиком
    asked = Signal(str)                     # кнопка над плиткой: delete, move, convert
    changed = Signal()                      # изменился выбор

    def __init__(self, theme, side=180, film=None):
        super().__init__()
        self.film = film                    # достаёт кадры из видео; None, если видео не поддерживается
        if film:
            film.done.connect(self._film)
        self.theme = theme
        self.side = side
        self.cell = QSize(side, side)
        self.model = _Model()
        self.cache = collections.OrderedDict()      # путь -> (размер, картинка или None, если не открылось)
        self.bytes = 0
        self.queue = []
        self.busy = set()
        self.weight = {}                    # путь -> размер файла, для «Выбрано 5 · 23 МБ»
        self.sig = _Signal()
        self.sig.done.connect(self._done)
        self.pool = QThreadPool()
        self.pool.setMaxThreadCount(JOBS)
        self.pool.setThreadPriority(QThread.LowPriority)

        self.head = QWidget()
        self.head.setObjectName('tilesHead')
        row = QHBoxLayout(self.head)
        row.setContentsMargins(10, 6, 12, 6)
        row.setSpacing(8)
        self.note = QLabel()
        self.note.setTextFormat(Qt.PlainText)
        self.note.setMinimumWidth(60)
        row.addWidget(self.note, 1)
        self.buttons = []
        for name, text, tip in (('move', ('Перенести в папку…', 'Перенести'), 'Перенести выбранные файлы в другую папку'),
                                ('convert', ('В другой формат…', 'Формат'), 'Сделать копии выбранных снимков в JPG, PNG или WebP'),
                                ('delete', ('Удалить', 'Удалить'), 'Отправить выбранные файлы в Корзину (Delete)')):
            b = QPushButton(text[0])
            b.setProperty('texts', text)
            b.setToolTip(tip)
            b.setFocusPolicy(Qt.NoFocus)
            if name == 'delete':
                b.setObjectName('danger')
            b.clicked.connect(lambda _=False, n=name: self.asked.emit(n))
            row.addWidget(b)
            self.buttons.append(b)
        self.none = QPushButton('Снять выбор')
        self.none.setToolTip('Ничего не выбирать (Esc)')
        self.none.setFocusPolicy(Qt.NoFocus)
        self.none.clicked.connect(self.clear)
        row.addWidget(self.none)
        row.addSpacing(14)
        self.size_label = QLabel('Размер')
        row.addWidget(self.size_label)
        self.size = QSlider(Qt.Horizontal)
        self.size.setRange(90, 360)
        self.size.setValue(side)
        self.size.setFixedWidth(130)
        self.size.setFocusPolicy(Qt.NoFocus)
        self.size.setToolTip('Размер плитки. Ещё можно крутить колесо мыши, удерживая Ctrl')
        self.size.valueChanged.connect(self._resized)
        row.addWidget(self.size)

        self.view = _View(self)
        self.view.setItemDelegate(_Delegate(self))
        self.view.setModel(self.model)
        self.view.selectionModel().selectionChanged.connect(lambda *_: self._selected())
        self.view.verticalScrollBar().valueChanged.connect(lambda *_: self.timer.start(40))
        self.timer = QTimer(self, singleShot=True, timeout=self.ask)
        lay = QVBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(0)
        lay.addWidget(self.head)
        lay.addWidget(self.view, 1)
        self.setFocusProxy(self.view)
        self._selected()

    # ---------- размеры ----------
    def minimumSizeHint(self):
        """Кнопки над плиткой не мешают сделать окно узким."""
        return QSize(320, 240)

    def resizeEvent(self, e):
        super().resizeEvent(e)
        wide = self.width() > 860
        for b in self.buttons:
            b.setText(b.property('texts')[0 if wide else 1])
        self.none.setText('Снять выбор' if wide else 'Снять')
        self.size_label.setVisible(wide)
        self.size.setVisible(self.width() > 620)

    def arrange(self):
        """Плитки делят ширину поровну, пустой полосы справа не остаётся."""
        room = self.view.viewport().width()
        cols = max(1, room // (self.side + 12 + GAP))
        cell = QSize(max((room - 4) // cols, 60), self.side + 34 + GAP)
        if cell != self.cell:
            self.cell = cell
            self.view.setGridSize(cell)
        self.cols = cols
        self.timer.start(40)

    def _resized(self, v):
        keep = self.view.currentIndex()
        if not keep.isValid() or not self.view.viewport().rect().intersects(self.view.visualRect(keep)):
            keep = self.model.index(self._first())
        self.side = v
        self.arrange()
        self.view.doItemsLayout()
        self.view.scrollTo(keep)
        self.view.viewport().update()

    def tick_rect(self, cell):
        return QRect(cell.x() + GAP // 2 + 9, cell.y() + GAP // 2 + 9, TICK, TICK)

    def _first(self):
        return self.view.verticalScrollBar().value() // self.cell.height() * self.cols

    # ---------- список и выбор ----------
    def set_paths(self, paths, current=None, weight=None, jump=False):
        """Новый список. Выбранные снимки, которые в нём остались, остаются выбранными.
        jump — показать снимок current, иначе прокрутка остаётся где была."""
        was = set(self.selected()) if self.model.paths else set()
        top = self.view.verticalScrollBar().value()
        self.weight = weight if weight is not None else self.weight
        self.model.reset(list(paths))
        row = {p: i for i, p in enumerate(paths)}
        keep = [row[p] for p in was if p in row]
        if keep:
            sel = QItemSelection()
            for i in keep:
                sel.select(self.model.index(i), self.model.index(i))
            self.view.selectionModel().select(sel, QItemSelectionModel.ClearAndSelect)
        if current in row:
            self.view.selectionModel().setCurrentIndex(self.model.index(row[current]), QItemSelectionModel.NoUpdate)
        self.view.doItemsLayout()
        if jump and current in row:
            self.view.scrollTo(self.model.index(row[current]), QAbstractItemView.PositionAtCenter)
        else:
            self.view.verticalScrollBar().setValue(top)
        self._selected()
        self.timer.start(10)

    def selected(self):
        out = []
        for r in self.view.selectionModel().selection():
            out += self.model.paths[r.top():r.bottom() + 1]
        return out

    def current(self):
        i = self.view.currentIndex()
        return self.model.paths[i.row()] if i.isValid() and i.row() < len(self.model.paths) else None

    def clear(self):
        self.view.clearSelection()

    def _selected(self):
        got = self.selected()
        n = len(got)
        if n:
            text = 'Выбрано %d из %d' % (n, len(self.model.paths))
            size = sum(self.weight.get(p, (0, 0))[1] for p in got)
            if size:
                text += '  ·  ' + loader.size_text(size)
        else:
            text = 'Щёлкните по кружку на снимке, чтобы выбрать несколько. Ctrl+A выбирает все'
        self.note.setText(text)
        for b in self.buttons + [self.none]:
            b.setVisible(bool(n))
        self.changed.emit()

    # ---------- миниатюры ----------
    def _bucket(self):
        need = self.side * self.devicePixelRatioF()
        return next((s for s in SIZES if s >= need), SIZES[-1])

    def ask(self):
        """Прочитать миниатюры, которые видны сейчас, и ещё пару рядов ниже и выше."""
        if not self.isVisible() or not self.model.paths:
            return
        size, first = self._bucket(), self._first()
        shown = (self.view.viewport().height() // self.cell.height() + 2) * self.cols
        ahead = 2 * self.cols
        paths = self.model.paths
        want = paths[first:first + shown + ahead] + paths[max(0, first - ahead):first]
        self.queue = [p for p in want if not loader.is_video(p) and p not in self.busy and self.cache.get(p, (0,))[0] < size]
        for p in want:
            if p in self.cache:
                self.cache.move_to_end(p)
        self._feed()
        if self.film:
            self.film.ask('плитка', [p for p in want if loader.is_video(p) and p not in self.cache])

    def _film(self, path, q):
        if self.isVisible():
            self._done(path, SIZES[-1], q)

    def _feed(self):
        while self.queue and len(self.busy) < JOBS:
            p = self.queue.pop(0)
            self.busy.add(p)
            self.pool.start(_Job(self.sig, p, self._bucket()))

    def _done(self, path, size, q):
        self.busy.discard(path)
        self.forget(path)
        pm = None
        if not q.isNull():
            pm = QPixmap.fromImage(q)
            self.bytes += pm.width() * pm.height() * 4
        self.cache[path] = (size, pm)
        while self.bytes > CACHE_MB * 1024 * 1024 and len(self.cache) > 1:
            self.forget(next(iter(self.cache)))
        self.view.viewport().update()
        self._feed()

    def forget(self, path):
        """Забыть миниатюру: файл удалён, перенесён или давно не показывался."""
        old = self.cache.pop(path, None)
        if old and old[1] is not None:
            self.bytes -= old[1].width() * old[1].height() * 4

    def showEvent(self, e):
        super().showEvent(e)
        self.timer.start(10)

    def stop(self):
        self.queue = []
        self.pool.clear()
        self.pool.waitForDone(3000)
