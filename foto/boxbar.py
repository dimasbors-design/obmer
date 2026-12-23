"""Полоса ящиков под снимком: те же папки архива, цвета и цифры, что в «Разборе» укладчика."""
import os

from PySide6.QtCore import QRectF, QSize, Qt, Signal
from PySide6.QtGui import QColor, QFont, QPainter, QPen
from PySide6.QtWidgets import QAbstractButton, QHBoxLayout, QLabel, QPushButton, QSizePolicy, QVBoxLayout, QWidget

COLORS = ['#e07b00', '#2563eb', '#16a34a', '#9333ea', '#dc2626', '#0891b2', '#ca8a04', '#db2777', '#4b5563']
PAGE = 9


class _Box(QAbstractButton):
    def __init__(self, owner, i):
        super().__init__()
        self.owner, self.i = owner, i
        self.folder = ''
        self.count = 0          # сколько снимков сюда отправили за этот запуск
        self.setFocusPolicy(Qt.NoFocus)
        self.setSizePolicy(QSizePolicy.Expanding, QSizePolicy.Expanding)
        self.setMouseTracking(True)

    def sizeHint(self):
        return QSize(120, 48)

    def minimumSizeHint(self):
        return QSize(34, 48)

    def paintEvent(self, e):
        th = self.owner.theme
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        r = QRectF(self.rect()).adjusted(1.5, 1.5, -1.5, -1.5)
        color = QColor(COLORS[self.i] if self.folder else th.line)
        fill = QColor(th.btnh if self.underMouse() and self.folder else th.card)
        p.setPen(QPen(color, 2, Qt.SolidLine if self.folder else Qt.DashLine))
        p.setBrush(fill)
        p.drawRoundedRect(r, 8, 8)
        num = QRectF(r.x() + 5, r.center().y() - 11, 22, 22)
        p.setPen(Qt.NoPen)
        p.setBrush(color)
        p.drawRoundedRect(num, 5, 5)
        f = QFont(p.font())
        f.setPixelSize(14)
        f.setWeight(QFont.ExtraBold)
        p.setFont(f)
        p.setPen(QColor('white') if self.folder else QColor(th.off))
        p.drawText(num, Qt.AlignCenter, str(self.i + 1))
        x, w = num.right() + 8, r.right() - num.right() - 13
        if w < 24:
            return
        name = os.path.basename(self.folder) if self.folder else 'свободно'
        full = self.folder and w > 74               # в узком окне остаётся одно имя
        if self.folder and self.owner.pages > 1 and w > 60:
            name = '%d. %s' % (self.owner.page * PAGE + self.i + 1, name)
        f.setPixelSize(13)
        f.setWeight(QFont.Bold)
        p.setFont(f)
        p.setPen(QColor(th.ink if self.folder else th.off))
        up = QRectF(x, r.center().y() - (17 if full else 9), w, 18)
        p.drawText(up, Qt.AlignVCenter, p.fontMetrics().elidedText(name, Qt.ElideRight, int(w)))
        if full:
            f.setPixelSize(11)
            f.setWeight(QFont.Normal)
            p.setFont(f)
            p.setPen(QColor(th.muted))
            p.drawText(up.translated(0, 17), Qt.AlignVCenter, p.fontMetrics().elidedText(self.folder, Qt.ElideMiddle, int(w)))
        if self.count:
            f.setPixelSize(11)
            f.setWeight(QFont.Bold)
            p.setFont(f)
            text = '+%d' % self.count
            tw = p.fontMetrics().horizontalAdvance(text) + 8
            tag = QRectF(r.right() - tw - 1, r.y() + 1, tw, 15)
            p.setPen(Qt.NoPen)
            p.setBrush(color)
            p.drawRoundedRect(tag, 4, 4)
            p.setPen(QColor('white'))
            p.drawText(tag, Qt.AlignCenter, text)

    def enterEvent(self, e):
        self.update()

    def leaveEvent(self, e):
        self.update()


class BoxBar(QWidget):
    sent = Signal(str)          # папка ящика, в который отправить снимок
    other = Signal()            # «Другая папка…»

    def __init__(self, theme):
        super().__init__()
        self.setObjectName('boxbar')
        self.theme = theme
        self.folders = []
        self.counts = {}
        self.page, self.pages = 0, 1
        self.page_btns = []
        side = QVBoxLayout()
        side.setSpacing(3)
        for n in range(3):
            b = QPushButton('%d–%d' % (n * PAGE + 1, n * PAGE + PAGE))
            b.setObjectName('page')
            b.setCheckable(True)
            b.setFocusPolicy(Qt.NoFocus)
            b.setToolTip('Ящики %d–%d (Ctrl+%d или Alt+%d)' % (n * PAGE + 1, n * PAGE + PAGE, n + 1, n + 1))
            b.clicked.connect(lambda _=False, n=n: self.turn(n))
            side.addWidget(b)
            self.page_btns.append(b)
        self.row = QHBoxLayout()
        self.row.setSpacing(6)
        self.row.addLayout(side)
        self.boxes = []
        for i in range(PAGE):
            b = _Box(self, i)
            b.clicked.connect(lambda _=False, b=b: b.folder and self.sent.emit(b.folder))
            self.row.addWidget(b, 1)
            self.boxes.append(b)
        self.hint = QLabel()
        self.hint.setObjectName('muted')
        self.hint.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Preferred)
        more = QPushButton('Другая папка…')
        more.setObjectName('back')
        more.setCursor(Qt.PointingHandCursor)
        more.setFocusPolicy(Qt.NoFocus)
        more.setToolTip('Перенести в папку, которой нет среди ящиков')
        more.clicked.connect(self.other)
        low = QHBoxLayout()
        low.addWidget(self.hint, 1)
        low.addWidget(more)
        lay = QVBoxLayout(self)
        lay.setContentsMargins(8, 7, 8, 2)
        lay.setSpacing(2)
        lay.addLayout(self.row)
        lay.addLayout(low)
        self.show_boxes([], '')

    def show_boxes(self, folders, archive):
        """Показать ящики. Если их нет, объяснить, откуда они берутся."""
        self.folders = folders
        self.pages = max(1, (len(folders) + PAGE - 1) // PAGE)
        self.page = min(self.page, self.pages - 1)
        if folders:
            text = 'Цифра или щелчок отправляет фото в ящик, 0 оставляет его и показывает следующее.'
            if self.pages > 1:
                text += ' Страницы: Ctrl+1/2/3.'
        elif archive:
            text = 'В архиве %s ящиков нет. Папки‑ящики заводят в «Чистке PiCi», вкладка «Фото», «Разбор».' % archive
        else:
            text = 'Ящики берутся из «Чистки PiCi»: откройте её и выберите папку архива на вкладке «Фото».'
        self.hint.setText(text)
        self.hint.setToolTip(text)
        for n, b in enumerate(self.page_btns):
            b.setVisible(1 < self.pages > n)
        self.paint()

    def paint(self):
        for n, b in enumerate(self.page_btns):
            b.setChecked(n == self.page)
        for b in self.boxes:
            k = self.page * PAGE + b.i
            b.folder = self.folders[k] if k < len(self.folders) else ''
            b.count = self.counts.get(b.folder, 0)
            b.setVisible(bool(self.folders))
            b.setCursor(Qt.PointingHandCursor if b.folder else Qt.ArrowCursor)
            b.setToolTip('%s\nЦифра %d или щелчок' % (b.folder, b.i + 1) if b.folder else 'Свободное место: новые ящики заводят в «Чистке PiCi»')
            b.update()

    def turn(self, page):
        if 0 <= page < self.pages:
            self.page = page
        self.paint()

    def at(self, digit):
        """Папка ящика под этой цифрой на открытой странице, '' если место свободно."""
        return self.boxes[digit - 1].folder

    def tick(self, folder, n):
        """Отметить на ящике, что туда добавилось или вернулось n снимков."""
        self.counts[folder] = max(0, self.counts.get(folder, 0) + n)
        self.paint()
