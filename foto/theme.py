"""Внешний вид: цвета и фоны те же, что у «Чистки PiCi»."""
from PySide6.QtCore import QPointF, QSize, Qt
from PySide6.QtGui import QColor, QPainter, QPolygonF
from PySide6.QtWidgets import QWidget

ACCENTS = {     # цвет кнопок: основной, светлее, полосы шапки
    'orange': ('Оранжевый', '#f7941d', '#ffa634', '#f2b705'),
    'blue': ('Синий', '#3d9df6', '#6cb8ff', '#3d9df6'),
    'green': ('Зелёный', '#5bbf47', '#7fd36c', '#a6d63a'),
    'purple': ('Фиолетовый', '#a678f0', '#bf9bff', '#c39bff'),
}
_KEYS = ('title', 'bg', 'card', 'deep', 'btn', 'btnh', 'ink', 'muted', 'line', 'edge', 'off')
GROUNDS = {     # фон: окно, плашки, поля ввода, кнопки, надписи, линии
    'dark': ('Тёмный', '#23262b', '#2f3339', '#1d2024', '#3f434a', '#575c64', '#e8e2d6', '#9aa0a8', '#444a51', '#15171a', '#6a7078'),
    'light': ('Светлый', '#e6e9ee', '#ffffff', '#f1f3f6', '#dfe3e9', '#cdd3db', '#1f2328', '#5f6670', '#cfd4db', '#b9bfc8', '#a3a9b2'),
    'sepia': ('Бежевый', '#e9dcc0', '#f8f1e1', '#f2e8d4', '#e6d9bd', '#d9c8a3', '#3b2f22', '#7a6a55', '#d8c9a8', '#c6b58e', '#b3a385'),
    'navy': ('Тёмно-синий', '#111a2b', '#1a2740', '#0c1422', '#2c3f63', '#364c75', '#dfe7f5', '#8fa0bd', '#2a3a58', '#070b14', '#5d6d8a'),
}

STYLE = '''
QWidget { background: %(bg)s; color: %(ink)s; font-size: 14px; }
QToolTip { background: %(card)s; color: %(ink)s; border: 1px solid %(accent)s; padding: 3px; }
QToolBar { background: %(card)s; border: 0; border-bottom: 3px solid %(accent)s; padding: 5px 6px; spacing: 2px; }
QToolBar QToolButton { font-size: 12px; font-weight: 600; padding: 5px 8px 4px 8px; }
QToolBar::separator { background: %(line)s; width: 1px; margin: 6px 5px; }
QToolButton { padding: 6px 8px; border-radius: 6px; border: 0; background: transparent; }
QToolButton:hover { background: %(btnh)s; }
QToolButton:checked { background: %(accent)s; color: #141414; }
QToolButton:disabled { color: %(off)s; }
QToolButton::menu-indicator { image: none; }
QLineEdit, QComboBox { background: %(deep)s; border: 1px solid %(line)s; border-radius: 6px; padding: 5px 8px; }
QLineEdit:focus { border-color: %(accent)s; }
QComboBox QAbstractItemView { background: %(card)s; selection-background-color: %(accent)s; selection-color: #141414; }
QPushButton { background: %(btn)s; border: 0; border-bottom: 3px solid %(edge)s; border-radius: 6px; padding: 6px 12px; font-weight: 600; }
QPushButton:hover { background: %(btnh)s; }
QPushButton:disabled { color: %(off)s; }
QPushButton#primary { background: %(accent)s; color: #141414; }
QPushButton#primary:hover { background: %(accent2)s; }
QPushButton#primary:disabled { background: %(btn)s; color: %(off)s; }
QPushButton#danger { background: #dc2626; color: white; }
QPushButton#danger:disabled { background: %(btn)s; color: %(off)s; }
QListWidget { background: %(card)s; border: 0; outline: 0; }
QListWidget#strip { background: %(bg)s; }
QListWidget::item { border-radius: 5px; }
QListWidget::item:selected { background: %(accent)s; color: #141414; }
QMenu { background: %(card)s; border: 1px solid %(line)s; }
QMenu::item { padding: 7px 26px; background: transparent; }
QMenu::item:selected { background: %(accent)s; color: #141414; }
QMenu::item:disabled { color: %(off)s; }
QMenu::separator { background: %(line)s; height: 1px; margin: 4px 8px; }
QWidget#statusRow, QWidget#statusRow QLabel { background: %(card)s; color: %(muted)s; }
QWidget#statusRow QLabel { padding: 4px 10px; }
QPushButton#back { background: transparent; border: 0; color: %(accent2)s; padding: 2px 12px; }
QPushButton#back:hover { text-decoration: underline; }
QFrame#side, QFrame#side QLabel, QFrame#side QStackedWidget, QFrame#side QScrollArea, QWidget#page { background: %(card)s; border: 0; }
QFrame#side QListWidget { background: %(card)s; }
QFrame#side QToolButton { background: %(btn)s; font-size: 11px; font-weight: 600; padding: 5px 0 4px 0; }
QFrame#side QToolButton:hover { background: %(btnh)s; }
QFrame#side QToolButton:checked { background: %(accent)s; }
QLabel#title { font-size: 17px; font-weight: bold; }
QFrame#side QLabel#steps { background: %(deep)s; border-radius: 6px; padding: 6px 10px; }
QLabel#muted, QFrame#side QLabel#muted { color: %(muted)s; }
QWidget#boxbar { background: %(bg)s; border-top: 1px solid %(line)s; }
QWidget#boxbar QLabel { background: transparent; font-size: 12px; }
QPushButton#page { padding: 2px 8px; font-size: 12px; border-bottom-width: 2px; }
QPushButton#page:checked { background: %(accent)s; color: #141414; }
QWidget#tilesHead { background: %(card)s; }
QWidget#tilesHead QLabel { background: transparent; }
QListView#tiles { background: %(deep)s; border: 0; outline: 0; }
QFrame#folders, QTreeView { background: %(card)s; border: 0; outline: 0; }
QFrame#folders QCheckBox { background: transparent; padding: 4px 2px; }
QTreeView::item { padding: 4px 2px; }
QTreeView::item:selected { background: %(accent)s; color: #141414; }
QSplitter::handle { background: %(line)s; }
QCheckBox::indicator, QRadioButton::indicator { width: 15px; height: 15px; border: 1px solid %(muted)s; background: %(deep)s; }
QRadioButton::indicator { border-radius: 8px; }
QCheckBox::indicator { border-radius: 3px; }
QCheckBox::indicator:checked, QRadioButton::indicator:checked { background: %(accent)s; border-color: %(accent2)s; }
QSlider { background: transparent; }
QSlider::groove:horizontal { height: 5px; background: %(line)s; border-radius: 2px; }
QSlider::handle:horizontal { width: 16px; height: 16px; margin: -6px 0; border-radius: 8px; background: %(accent)s; }
QSlider::handle:horizontal:disabled { background: %(off)s; }
QScrollBar:horizontal { height: 11px; background: %(card)s; }
QScrollBar:vertical { width: 11px; background: %(card)s; }
QScrollBar::handle { background: %(btnh)s; border-radius: 4px; min-width: 34px; min-height: 34px; }
QScrollBar::handle:hover { background: %(muted)s; }
QScrollBar::add-line, QScrollBar::sub-line { width: 0; height: 0; }
QScrollBar::add-page, QScrollBar::sub-page { background: none; }
'''


class Theme:
    def __init__(self, accent='orange', ground='dark'):
        self.accent_name = accent if accent in ACCENTS else 'orange'
        self.ground_name = ground if ground in GROUNDS else 'dark'
        _, self.accent, self.accent2, self.stripe = ACCENTS[self.accent_name]
        self.colors = dict(zip(_KEYS, GROUNDS[self.ground_name]), accent=self.accent, accent2=self.accent2)

    def __getattr__(self, name):
        try:
            return self.__dict__['colors'][name]
        except KeyError:
            raise AttributeError(name) from None

    def style(self):
        return STYLE % self.colors


class Stripes(QWidget):
    """Полоска с косыми чёрными и цветными полосами над кнопками, как в «Чистке PiCi»."""

    def __init__(self, color):
        super().__init__()
        self.color = QColor(color)
        self.setFixedHeight(9)

    def sizeHint(self):
        return QSize(100, 9)

    def paintEvent(self, e):
        p = QPainter(self)
        p.fillRect(self.rect(), QColor('#1b1b1b'))
        p.setRenderHint(QPainter.Antialiasing)
        p.setPen(Qt.NoPen)
        p.setBrush(self.color)
        h, step = self.height(), 28
        for x in range(-step, self.width() + step, step):
            p.drawPolygon(QPolygonF([QPointF(x, h), QPointF(x + step / 2, h), QPointF(x + step / 2 + h, 0), QPointF(x + h, 0)]))
        p.end()
