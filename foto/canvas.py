"""Поле просмотра: снимок, приближение, лупа, стрелки листания, обрезка, сравнение, пипетка,
выделение предмета щелчком."""
from PySide6.QtCore import QPointF, QRectF, Qt, Signal
from PySide6.QtGui import QColor, QFont, QPainter, QPainterPath, QPen
from PySide6.QtWidgets import QWidget

BG = QColor(13, 13, 15)
ZONE = 72        # ширина полосы у края, где работают стрелки листания
LENS_R = 140     # радиус лупы


class Canvas(QWidget):
    step = Signal(int)          # листать: -1 назад, +1 вперёд
    picked = Signal(str)        # пипетка: выбран цвет
    hovered = Signal(str)       # пипетка: цвет под курсором
    emptyClicked = Signal()     # щелчок по пустому полю: открыть папку
    zoomed = Signal()
    cutClicked = Signal(float, float, int)   # выделение предмета: точка снимка, 1 — предмет, 0 — не предмет
    cutBoxed = Signal(float, float, float, float)   # выделение предмета рамкой: углы в точках снимка

    def __init__(self):
        super().__init__()
        self.setMouseTracking(True)
        self.setFocusPolicy(Qt.StrongFocus)
        self.setMinimumSize(320, 240)
        self.img = None
        self.w = self.h = 0         # размер снимка в точках; картинка на экране бывает уменьшенной
        self.img2 = None            # второй снимок для сравнения
        self.names = ('', '')
        self.scale = 1.0
        self.off = QPointF()
        self.fit = True
        self.lens = True
        self.can_step = False
        self.mode = 'view'          # view | crop | pick | compare | cut
        self.overlay = None         # выделение предмета: затемнение всего остального
        self.marks = []             # щелчки выделения: (x, y, 1 или 0) в точках снимка
        self.busy = ''              # надпись, пока сеть изучает снимок
        self.box = None             # рамка вокруг предмета (QRectF в точках снимка)
        self._cut = None            # нажатие в режиме выделения: (точка окна, кнопка)
        self.crop = None            # QRectF в точках снимка
        self.split = 0.5
        self.swap = False           # при сравнении второй снимок слева
        self.hint = ''
        self.mouse = None
        self._drag = None
        self._moved = False
        self._cache = {}

    # ----- положение снимка -----
    def set_image(self, img, keep=False, size=None):
        """size — настоящий размер снимка, если img пока уменьшенная."""
        size = size or ((img.width(), img.height()) if img is not None else (0, 0))
        same = keep and self.img is not None and img is not None and size == (self.w, self.h)
        self.img = img
        self.w, self.h = size
        self._cache.pop(0, None)
        if not same:
            self.fit = True
            self.crop = None
        self._place()
        self.update()

    def set_mode(self, mode, img2=None, names=('', '')):
        self.mode = mode
        self.img2 = img2
        self.names = names
        self.crop = None
        self.split = 0.5
        self.swap = False
        self._cache.pop(1, None)
        if mode not in ('view', 'cut'):
            self.fit = True
            self._place()
        self.setCursor(Qt.CrossCursor if mode in ('crop', 'pick', 'cut') else Qt.ArrowCursor)
        self.update()

    def fit_scale(self):
        if not self.img or self.img.isNull():
            return 1.0
        return min(self.width() / self.w, self.height() / self.h, 1.0)

    def _place(self):
        if not self.img:
            return
        if self.fit:
            self.scale = self.fit_scale()
        w, h = self.w * self.scale, self.h * self.scale
        x, y = self.off.x(), self.off.y()
        x = (self.width() - w) / 2 if w <= self.width() or self.fit else min(0, max(self.width() - w, x))
        y = (self.height() - h) / 2 if h <= self.height() or self.fit else min(0, max(self.height() - h, y))
        self.off = QPointF(x, y)

    def rect_on_screen(self):
        return QRectF(self.off.x(), self.off.y(), self.w * self.scale, self.h * self.scale)

    def to_img(self, p):
        return QPointF((p.x() - self.off.x()) / self.scale, (p.y() - self.off.y()) / self.scale)

    def zoom_at(self, pos, factor):
        if not self.img or self.mode not in ('view', 'cut'):
            return
        fs = self.fit_scale()
        new = min(max(self.scale * factor, fs), 16.0)
        pt = self.to_img(pos)
        self.fit = new <= fs * 1.001
        self.scale = new
        self.off = QPointF(pos.x() - pt.x() * new, pos.y() - pt.y() * new)
        self._place()
        self.zoomed.emit()
        self.update()

    def zoom_fit(self):
        self.fit = True
        self._place()
        self.zoomed.emit()
        self.update()

    def zoom_actual(self, pos=None):
        if not self.img:
            return
        pos = pos or QPointF(self.width() / 2, self.height() / 2)
        target = 1.0 if self.fit_scale() < 1 else 2.0
        self.zoom_at(pos, target / self.scale)

    def resizeEvent(self, e):
        self._place()

    # ----- рисование -----
    def _scaled(self, slot, img, w, h):
        key = (img.cacheKey(), w, h)
        got = self._cache.get(slot)
        if not got or got[0] != key:
            got = (key, img.scaled(w, h, Qt.IgnoreAspectRatio, Qt.SmoothTransformation))
            self._cache[slot] = got
        return got[1]

    def _draw(self, p, slot, img, r):
        if r.width() < img.width():
            p.drawImage(r.topLeft(), self._scaled(slot, img, max(1, round(r.width())), max(1, round(r.height()))))
        else:
            p.setRenderHint(QPainter.SmoothPixmapTransform, r.width() < img.width() * 3)
            vis = r.intersected(QRectF(self.rect()))
            k = img.width() / r.width()
            src = QRectF((vis.x() - r.x()) * k, (vis.y() - r.y()) * k, vis.width() * k, vis.height() * k)
            p.drawImage(vis, img, src)

    def _zone(self, pos):
        if not (self.can_step and self.mode == 'view' and pos is not None):
            return 0
        return -1 if pos.x() < ZONE else 1 if pos.x() > self.width() - ZONE else 0

    def paintEvent(self, e):
        p = QPainter(self)
        p.fillRect(self.rect(), BG)
        if not self.img or self.img.isNull():
            p.setPen(QColor(150, 150, 158))
            f = QFont(self.font())
            f.setPointSize(13)
            p.setFont(f)
            p.drawText(self.rect(), Qt.AlignCenter, self.hint)
            return
        r = self.rect_on_screen()
        if self.mode == 'compare' and self.img2:
            sx = self.width() * self.split
            k = min(r.width() / self.img2.width(), r.height() / self.img2.height())
            w2, h2 = self.img2.width() * k, self.img2.height() * k
            r2 = QRectF(r.center().x() - w2 / 2, r.center().y() - h2 / 2, w2, h2)
            left, right = QRectF(0, 0, sx, self.height()), QRectF(sx, 0, self.width() - sx, self.height())
            p.save()
            p.setClipRect(right if self.swap else left)
            self._draw(p, 0, self.img, r)
            p.restore()
            p.save()
            p.setClipRect(left if self.swap else right)
            self._draw(p, 1, self.img2, r2)
            p.restore()
            p.setPen(QPen(QColor(255, 255, 255), 2))
            p.drawLine(QPointF(sx, 0), QPointF(sx, self.height()))
            p.setBrush(QColor(255, 255, 255))
            p.drawEllipse(QPointF(sx, self.height() / 2), 9, 9)
            self._label(p, self.names[0], 12, Qt.AlignLeft)
            self._label(p, self.names[1], 12, Qt.AlignRight)
            return
        self._draw(p, 0, self.img, r)
        if self.mode == 'cut':
            if self.overlay is not None:
                self._draw(p, 2, self.overlay, r)
            p.setRenderHint(QPainter.Antialiasing)
            for x, y, label in self.marks:
                c = QPointF(self.off.x() + x * self.scale, self.off.y() + y * self.scale)
                p.setPen(QPen(QColor(255, 255, 255), 2))
                p.setBrush(QColor(34, 197, 94) if label else QColor(239, 68, 68))
                p.drawEllipse(c, 6, 6)
            if self.box is not None:
                p.setBrush(Qt.NoBrush)
                p.setPen(QPen(QColor(255, 255, 255, 200), 1.5, Qt.DashLine))
                p.drawRect(QRectF(self.off.x() + self.box.x() * self.scale, self.off.y() + self.box.y() * self.scale,
                                  self.box.width() * self.scale, self.box.height() * self.scale))
            self._label(p, self.busy, 12, Qt.AlignHCenter)
            return
        if self.mode == 'crop' and self.crop and self.crop.width() > 1:
            c = QRectF(self.off.x() + self.crop.x() * self.scale, self.off.y() + self.crop.y() * self.scale,
                       self.crop.width() * self.scale, self.crop.height() * self.scale)
            path = QPainterPath()
            path.addRect(QRectF(self.rect()))
            inner = QPainterPath()
            inner.addRect(c)
            p.fillPath(path.subtracted(inner), QColor(0, 0, 0, 150))
            p.setPen(QPen(QColor(255, 255, 255), 1.5))
            p.setBrush(Qt.NoBrush)
            p.drawRect(c)
            self._label(p, '%d × %d' % (round(self.crop.width()), round(self.crop.height())), 12, Qt.AlignHCenter)
        z = self._zone(self.mouse)
        if z:
            cx = 36 if z < 0 else self.width() - 36
            p.setRenderHint(QPainter.Antialiasing)
            p.setPen(Qt.NoPen)
            p.setBrush(QColor(0, 0, 0, 130))
            p.drawEllipse(QPointF(cx, self.height() / 2), 24, 24)
            p.setPen(QPen(QColor(255, 255, 255), 3, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin))
            d = 7 * z
            cy = self.height() / 2
            p.drawPolyline([QPointF(cx - d / 2, cy - 10), QPointF(cx + d, cy), QPointF(cx - d / 2, cy + 10)])
        elif self._lens_on():
            self._draw_lens(p)

    def _label(self, p, text, y, align):
        if not text:
            return
        fm = p.fontMetrics()
        w = fm.horizontalAdvance(text) + 16
        x = 12 if align == Qt.AlignLeft else self.width() - w - 12 if align == Qt.AlignRight else (self.width() - w) / 2
        box = QRectF(x, y, w, fm.height() + 8)
        p.setPen(Qt.NoPen)
        p.setBrush(QColor(0, 0, 0, 150))
        p.drawRoundedRect(box, 6, 6)
        p.setPen(QColor(255, 255, 255))
        p.drawText(box, Qt.AlignCenter, text)

    def _lens_on(self):
        return (self.lens and self.mode == 'view' and self.fit and self.mouse is not None
                and self._drag is None and self.rect_on_screen().contains(self.mouse))

    def _draw_lens(self, p):
        zoom = max(1.0, self.scale * 2.5) if self.scale < 1 else self.scale * 2.5
        k = self.img.width() / self.w           # меньше 1, пока на экране уменьшенная картинка
        c = self.mouse
        pt = self.to_img(c)
        half = LENS_R / zoom
        clip = QPainterPath()
        clip.addEllipse(c, LENS_R, LENS_R)
        p.save()
        p.setRenderHint(QPainter.Antialiasing)
        p.setClipPath(clip)
        p.fillRect(QRectF(c.x() - LENS_R, c.y() - LENS_R, 2 * LENS_R, 2 * LENS_R), BG)
        p.setRenderHint(QPainter.SmoothPixmapTransform, zoom < 3)
        p.drawImage(QRectF(c.x() - LENS_R, c.y() - LENS_R, 2 * LENS_R, 2 * LENS_R), self.img,
                    QRectF((pt.x() - half) * k, (pt.y() - half) * k, 2 * half * k, 2 * half * k))
        p.restore()
        p.setRenderHint(QPainter.Antialiasing)
        p.setBrush(Qt.NoBrush)
        p.setPen(QPen(QColor(0, 0, 0, 160), 4))
        p.drawEllipse(c, LENS_R + 1, LENS_R + 1)
        p.setPen(QPen(QColor(255, 255, 255), 2))
        p.drawEllipse(c, LENS_R, LENS_R)

    # ----- мышь -----
    def _clamp(self, pt):
        return QPointF(min(max(pt.x(), 0), self.w), min(max(pt.y(), 0), self.h))

    def _color(self, pos):
        pt = self.to_img(pos)
        if 0 <= pt.x() < self.w and 0 <= pt.y() < self.h:
            k = self.img.width() / self.w
            c = self.img.pixelColor(min(int(pt.x() * k), self.img.width() - 1), min(int(pt.y() * k), self.img.height() - 1))
            return '#%02X%02X%02X' % (c.red(), c.green(), c.blue())
        return ''

    def mousePressEvent(self, e):
        if self.mode == 'cut' and self.img and e.button() in (Qt.LeftButton, Qt.RightButton):
            self._cut = (e.position(), e.button())      # щелчок или рамка: решится, когда кнопку отпустят
            return
        if e.button() != Qt.LeftButton:
            return
        self.setFocus()
        pos = e.position()
        if not self.img:
            self.emptyClicked.emit()
        elif self.mode == 'crop':
            self._drag = self._clamp(self.to_img(pos))
            self.crop = QRectF(self._drag, self._drag)
        elif self.mode == 'pick':
            c = self._color(pos)
            if c:
                self.picked.emit(c)
        elif self.mode == 'compare':
            self._drag = pos
            self.split = min(max(pos.x() / self.width(), 0.0), 1.0)
        else:
            self._drag = (pos, QPointF(self.off))
            self._moved = False
        self.update()

    def mouseMoveEvent(self, e):
        pos = e.position()
        self.mouse = pos
        if self.mode == 'cut' and self._cut and self._cut[1] == Qt.LeftButton and self.img:
            start = self._cut[0]
            if abs(pos.x() - start.x()) + abs(pos.y() - start.y()) > 8:
                self.box = QRectF(self._clamp(self.to_img(start)), self._clamp(self.to_img(pos))).normalized()
                self.update()
            return
        if self._drag is not None and self.img:
            if self.mode == 'crop':
                self.crop = QRectF(self._drag, self._clamp(self.to_img(pos))).normalized()
            elif self.mode == 'compare':
                self.split = min(max(pos.x() / self.width(), 0.0), 1.0)
            elif self.mode == 'view':
                start, off = self._drag
                d = pos - start
                if abs(d.x()) + abs(d.y()) > 4:
                    self._moved = True
                if not self.fit:
                    self.off = off + d
                    self._place()
        elif self.mode == 'pick' and self.img:
            self.hovered.emit(self._color(pos))
        self.update()

    def mouseReleaseEvent(self, e):
        if self.mode == 'cut' and self._cut and self.img:
            start, button = self._cut
            self._cut = None
            pos = e.position()
            if button == Qt.LeftButton and abs(pos.x() - start.x()) + abs(pos.y() - start.y()) > 8:
                b = QRectF(self._clamp(self.to_img(start)), self._clamp(self.to_img(pos))).normalized()
                if b.width() > 2 and b.height() > 2:
                    self.cutBoxed.emit(b.left(), b.top(), b.right(), b.bottom())
                return
            pt = self.to_img(start)
            if 0 <= pt.x() < self.w and 0 <= pt.y() < self.h:
                self.cutClicked.emit(pt.x(), pt.y(), 1 if button == Qt.LeftButton else 0)
            return
        if e.button() != Qt.LeftButton:
            return
        if self.mode == 'view' and self._drag is not None and not self._moved:
            z = self._zone(e.position())
            if z:
                self._drag = None
                self.step.emit(z)
                return
        self._drag = None
        self.update()

    def mouseDoubleClickEvent(self, e):
        if self.img and self.mode == 'view' and not self._zone(e.position()):
            if self.fit:
                self.zoom_actual(e.position())
            else:
                self.zoom_fit()

    def wheelEvent(self, e):
        self.zoom_at(e.position(), 1.2 ** (e.angleDelta().y() / 120))

    def leaveEvent(self, e):
        self.mouse = None
        self.update()
