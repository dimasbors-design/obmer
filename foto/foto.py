"""Просмотр фото — программа для Windows: просмотр, листание, правка и эффекты.
Запуск: python foto.py [снимок или папка]"""
import os
import re
import shutil
import sys
import tempfile
import threading

from PIL import Image, ImageChops, ImageFilter
from PySide6.QtCore import (QDir, QEvent, QModelIndex, QObject, QPointF, QProcess, QRectF, QRunnable, QSettings, QSize,
                            QStandardPaths, Qt, QThread, QThreadPool, QTimer, QUrl, Signal)
from PySide6.QtGui import QAction, QActionGroup, QColor, QDesktopServices, QIcon, QImage, QPainter, QPixmap
from PySide6.QtWidgets import (QApplication, QComboBox, QFileDialog, QFileSystemModel, QFrame, QGridLayout, QHBoxLayout,
                               QHeaderView, QInputDialog, QLabel, QLineEdit, QListView, QListWidget, QListWidgetItem, QMainWindow,
                               QMenu, QMessageBox, QProgressDialog, QPushButton, QScrollArea, QSizePolicy, QSlider,
                               QSplitter, QStackedWidget, QToolBar, QToolButton, QTreeView, QVBoxLayout, QWidget,
                               QWidgetAction)

try:                                   # видео: если модуля нет, программа работает только с фото
    from PySide6.QtMultimedia import QAudioOutput, QMediaMetaData, QMediaPlayer
    from PySide6.QtMultimediaWidgets import QVideoWidget
    from film import Film
    VIDEO = True
except Exception:
    VIDEO = False

import cutout
import files
import link
import loader
import ops
import scan
from ahead import Ahead, read
from boxbar import BoxBar
from canvas import Canvas
from dialogs import (ButtonsDialog, ColorDialog, CombineDialog, ConvertDialog, PlaceDialog, PuzzleDialog, free_name,
                     qimage)
from edits import Steps
from icons import TickBox, icon
from legodialog import LegoDialog
from link import Layout, Link, tidy_up
from theme import Stripes, Theme
from tiles import Tiles, play_mark

APP = 'Просмотр фото'
VERSION = '0.5'
MAX_THUMBS = 1500       # сколько миниатюр держать в памяти (около 35 МБ)

PREVIEW = 1800          # пока двигают ползунок, считаем снимок с такой длинной стороной

# кнопка: имя, название, подсказка, отмечаемая ли
TOOLS = [
    ('lens', 'Лупа', 'Увеличение под курсором (L)', True),
    ('compare', 'Сравнить', 'Сравнить шторкой: было и стало, а если правок нет, то с другим снимком', True),
    ('info', 'Сведения', 'Сведения о снимке (I)', True),
    ('slide', 'Слайд-шоу', 'Листать снимки автоматически', True),
    ('full', 'Во весь экран', 'Во весь экран (F11), выход — Esc', False),
    ('rename', 'Переименовать', 'Переименовать файл (F2)', False),
    ('convert', 'В другой формат', 'Перевести в JPG, PNG, WebP и уменьшить для отправки', False),
    ('move', 'Перенести в другую папку', 'Перенести файл в любую папку на компьютере', False),
    ('edit', 'Править', 'Все инструменты правки справа (E)', True),
    ('box', 'В папку', 'Ящики архива, как в «Чистке PiCi»: цифра отправляет фото в папку', True),
    ('delete', 'Удалить', 'Отправить файл в Корзину (Delete)', False),
    ('enhance', 'Улучшить', 'Улучшить снимок одним нажатием', False),
    ('color', 'Цвет', 'Яркость, контраст, цвет и резкость', True),
    ('effects', 'Эффекты', 'Рисунок карандашом, мультфильм и фильтры', True),
    ('crop', 'Обрезать', 'Выделить область мышью и обрезать', True),
    ('rotate', 'Повернуть', 'Повернуть по часовой стрелке (R)', False),
    ('rotate_left', 'Повернуть влево', 'Повернуть против часовой стрелки', False),
    ('flip', 'Отразить', 'Отразить слева направо', False),
    ('cut', 'Предмет', 'Выделить предмет щелчком: вырезать, вставить в другой снимок, обработать отдельно', True),
    ('combine', 'Совместить', 'Соединить с другим снимком: рядом, друг под другом или наложением', False),
    ('lego', 'Собрать из кубиков', 'Картина из лего: список деталей и схема сборки', False),
    ('puzzle', 'Пазл', 'Разрезать снимок на кусочки и собрать', False),
    ('pick', 'Пипетка', 'Узнать цвет точки', True),
    ('undo', 'Отменить шаг', 'Отменить последний шаг правки (Ctrl+Z)', False),
    ('reset', 'Сбросить правки', 'Вернуть снимок как в файле. Ctrl+Z отменит и это', False),
    ('save', 'Сохранить копию', 'Сохранить правки отдельным файлом рядом с исходным (Ctrl+S)', False),
]
SHORT = {'rotate_left': 'Влево', 'lego': 'Кубики', 'move': 'Перенести', 'convert': 'В формат', 'full': 'Весь экран'}
PANEL = ['enhance', 'color', 'effects', 'crop', 'rotate', 'rotate_left', 'flip', 'cut', 'combine', 'lego', 'puzzle', 'pick']
TOOL_PAGES = ['color', 'effects', 'cut']
DEFAULT_BAR = ['lens', 'compare', 'info', 'edit', 'box', 'delete']
TILE_TOOLS = ('info', 'rename', 'convert', 'move', 'box', 'delete', 'full')    # работают прямо в плитке
CUT_HINT = ('Обведите предмет рамкой или щёлкните по нему: программа найдёт его границы. '
            'Ещё щелчок добавляет часть предмета, щелчок правой кнопкой убирает лишнее.')
SCOPES = ['Ко всему снимку', 'Только к предмету', 'Только к фону']
SORTS = ['Сначала новые', 'Сначала старые', 'По имени', 'По размеру файла']
SLIDERS = [('brightness', 'Яркость'), ('contrast', 'Контраст'), ('saturation', 'Насыщенность'),
           ('warmth', 'Теплее / холоднее'), ('sharpness', 'Резкость')]
KEYS_HELP = '''Клавиши те же, что в «Разборе» укладчика.

1–9  отправить фото в ящик (кнопка «В папку»)
Ctrl+1, 2, 3  другие ящики: 10–18, 19–27
0 или Пробел  оставить и показать следующее; на видео Пробел — пауза и пуск
← →  листать снимки, Backspace — назад
Delete  удалить в Корзину
Ctrl+Z  отменить шаг правки, а если правок нет, вернуть удалённый или перенесённый файл
E  инструменты правки
T  плитка и обратно
Esc  выйти из режима, потом в плитку

Только здесь:
Колесо мыши  приблизить и отдалить
Двойной щелчок  настоящий размер и обратно
L  лупа под курсором
R  повернуть
I  сведения о снимке
Ctrl+S  сохранить копию с правками
Ctrl+O  открыть снимок и всю его папку
F2  переименовать
F11  во весь экран

В плитке:
Ctrl+A  выбрать все, Shift и Ctrl со щелчком  выбрать несколько
Enter или двойной щелчок  открыть снимок'''


def natural(name):
    return [int(s) if s.isdigit() else s for s in re.split(r'(\d+)', name.lower())]


def count_text(n):
    """«1 файл», «3 файла», «12 файлов»."""
    k = n % 10 if n % 100 not in (11, 12, 13, 14) else 0
    return '%d %s' % (n, 'файл' if k == 1 else 'файла' if k in (2, 3, 4) else 'файлов')


def same_folder(a, b):
    """Одна ли это папка: путь к ней бывает записан по-разному."""
    try:
        return os.path.samefile(a, b)
    except OSError:
        return os.path.normcase(a) == os.path.normcase(b)


def exif_bytes(path):
    """Сведения исходного снимка для копии; поворот уже применён, поэтому метка поворота сбрасывается."""
    try:
        with Image.open(path) as im:
            ex = im.getexif()
        if not len(ex):
            return None
        ex[274] = 1
        return ex.tobytes()
    except Exception:
        return None


def plain_icon(pm):
    """Миниатюра, которую список не перекрашивает, когда она выбрана."""
    out = QIcon(pm)
    out.addPixmap(pm, QIcon.Selected)
    return out


class Loose(QWidget):
    """Страница, которая не мешает сделать окно узким."""
    resized = Signal(int)

    def minimumSizeHint(self):
        return QSize(320, 240)

    def resizeEvent(self, e):
        super().resizeEvent(e)
        self.resized.emit(self.width())


class ThumbSignal(QObject):
    done = Signal(int, str, QImage)


class ThumbJob(QRunnable):
    def __init__(self, sig, gen, path):
        super().__init__()
        self.sig, self.gen, self.path = sig, gen, path

    def run(self):
        try:
            q = qimage(loader.load_pil(self.path, thumb=64))
        except Exception:
            q = QImage()
        try:
            self.sig.done.emit(self.gen, self.path, q)
        except RuntimeError:        # окно уже закрыто
            pass


class FullSignal(QObject):
    done = Signal(int, QImage, object)


class FullJob(QRunnable):
    """Снимок со всеми правками в полном размере, в фоне: пока он считается, на экране уменьшенный."""

    def __init__(self, sig, ticket, base, fx, fx_im, power, adj, mask):
        super().__init__()
        self.sig, self.ticket, self.base, self.fx, self.fx_im = sig, ticket, base, fx, fx_im
        self.power, self.adj, self.mask = power, adj, mask

    def run(self):
        ready = None
        try:
            if self.fx and self.fx_im is None:
                self.fx_im = ops.effect(self.base, self.fx)
                ready = (self.base, self.fx, self.fx_im)
            q = qimage(ops.apply(self.base, self.adj, self.fx_im, self.power, self.mask))
        except Exception:               # не хватило памяти: на экране останется уменьшенный
            q = QImage()
        try:
            self.sig.done.emit(self.ticket, q, ready)
        except RuntimeError:            # окно уже закрыто
            pass


class ScanSignal(QObject):
    """Вести от фонового чтения папки: собран список, сколько дат осталось, всё готово."""
    listed = Signal(object)
    progress = Signal(object, int)
    done = Signal(object)


class Window(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle(APP)
        self.resize(1280, 820)
        self.setAcceptDrops(True)
        self.settings = QSettings('DomoPlan', 'Foto')
        self.link = Link()      # что рассказал укладчик: архив, ящики, цвета
        self.theme = self.own_theme()
        self.layouts = {}       # ящик -> сколько в нём фото по годам и месяцам, см. link.Layout
        self.folder = ''
        self.scan = None        # чтение открытой папки, см. scan.py
        self.scan_left = 0      # сколько дат съёмки ещё не прочитано
        self.scan_sig = ScanSignal()
        self.scan_sig.listed.connect(self.scan_listed)
        self.scan_sig.progress.connect(self.scan_progress)
        self.scan_sig.done.connect(self.scan_done)
        self.dates = scan.Dates(os.path.join(
            QStandardPaths.writableLocation(QStandardPaths.GenericDataLocation), 'DomoPlan', 'Foto', 'даты.json'))
        self.fresh = True       # папку только открыли, снимок сам человек ещё не выбирал
        self.hist = []          # открытые по очереди папки, как в Проводнике
        self.hist_i = -1        # где мы сейчас в этом списке
        self.files = []         # все снимки папки
        self.meta = {}          # путь -> (дата, размер файла)
        self.view = []          # что показано в ленте: после поиска и сортировки
        self.idx = -1
        self.orig = None        # снимок как в файле
        self.base = None        # после поворотов, обрезки, улучшения
        self.fx = None          # название эффекта
        self.fx_cache = None
        self.gps = None
        self.cut_points = []    # щелчки выделения предмета
        self.cut_mask = None    # маска предмета (уменьшенная), None — ничего не выделено
        self.cut_full = None    # она же в размер снимка
        self.cut_emb = None     # (снимок, для которого сеть уже «изучила» картинку, её результат)
        self.steps = Steps()    # шаги правки для Ctrl+Z
        self.file_log = []      # удалённое и перенесённое за этот запуск: (что сделано, [[(где был, где теперь)] на снимок])
        self.small = None       # (снимок, он же уменьшенный) для быстрых ползунков
        self.fx_small = None
        self.ticket = 0         # номер последней правки: опоздавшие картинки в полном размере не показываем
        self.full_busy = False
        self.scope = 0          # к чему применять правки: 0 всё, 1 предмет, 2 фон
        self.picker = None
        self.sam_proc = None
        self.video = None       # путь к видео, которое сейчас показано
        self.video_error = ''
        self.adj = {k: 0 for k, _ in SLIDERS}
        self.frames = None      # кадры анимации
        self.frame_i = 0
        self.gen = 0
        self.thumbs = {}
        self.thumb_asked = set()
        self.row_of = {}
        self.pool = QThreadPool()
        self.pool.setMaxThreadCount(2)
        self.pool.setThreadPriority(QThread.LowPriority)    # миниатюры не мешают остальной работе
        self.thumb_sig = ThumbSignal()
        self.thumb_sig.done.connect(self.thumb_done)
        self.ahead = Ahead()
        self.way = 1                                        # куда листают: вперёд или назад
        self.full_sig = FullSignal()
        self.full_sig.done.connect(self.full_done)
        self.full_pool = QThreadPool()
        self.full_pool.setMaxThreadCount(1)
        blank = QPixmap(96, 64)
        blank.fill(QColor(127, 127, 127, 40))
        self.blank = plain_icon(blank)

        self.canvas = Canvas()
        self.canvas.hint = ('Нажмите здесь и выберите любой снимок:\nвместе с ним откроются все снимки его папки.\n\n'
                            'Можно и перетащить снимок или папку в это окно.')
        self.canvas.lens = self.settings.value('lens', 'true') == 'true'
        self.canvas.step.connect(self.go)
        self.canvas.emptyClicked.connect(self.open_dialog)
        self.canvas.picked.connect(self.color_picked)
        self.canvas.hovered.connect(lambda c: self.zoom_label.setText(c or ' '))
        self.canvas.zoomed.connect(self.show_zoom)
        self.canvas.cutClicked.connect(self.cut_clicked)
        self.canvas.cutBoxed.connect(self.cut_boxed)

        self.strip = QListWidget()
        self.strip.setObjectName('strip')
        self.strip.setViewMode(QListView.IconMode)
        self.strip.setFlow(QListView.LeftToRight)
        self.strip.setWrapping(False)
        self.strip.setMovement(QListView.Static)
        self.strip.setIconSize(QSize(96, 64))
        self.strip.setGridSize(QSize(104, 72))
        self.strip.setUniformItemSizes(True)
        self.strip.setFixedHeight(92)
        self.strip.setFocusPolicy(Qt.NoFocus)
        self.strip.setVerticalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.strip.currentRowChanged.connect(self.row_changed)
        self.strip.horizontalScrollBar().valueChanged.connect(lambda *_: self.thumb_timer.start(60))

        self.status = QLabel(' ')
        self.status.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Fixed)
        self.zoom_label = QLabel(' ')
        self.note = QLabel()                   # «Фото в Корзине» и кнопка «Вернуть»
        self.back_btn = QPushButton('Вернуть  Ctrl+Z')
        self.back_btn.setObjectName('back')
        self.back_btn.setToolTip('Вернуть файлы туда, где они были')
        self.back_btn.setCursor(Qt.PointingHandCursor)
        self.back_btn.setFocusPolicy(Qt.NoFocus)
        self.back_btn.clicked.connect(self.undo_files)

        self.side = self.build_side()
        self.side.hide()

        self.stack = QStackedWidget()          # поле снимка или видео
        self.stack.addWidget(self.canvas)
        self.video_icon = plain_icon(self.video_tile())
        if VIDEO:
            self.stack.addWidget(self.build_video())
        self.film = Film(self) if VIDEO else None
        self.tiles = Tiles(self.theme, int(self.settings.value('tile', 180)), self.film)
        if VIDEO:
            self.film.done.connect(lambda p, q: self.thumb_done(self.gen, p, q))
        self.tiles.opened.connect(self.open_tile)
        self.tiles.asked.connect(lambda tid: self.act[tid].trigger())
        self.tiles.changed.connect(self.tile_changed)
        self.tiles.size.valueChanged.connect(lambda v: self.settings.setValue('tile', v))
        self.stack.addWidget(self.tiles)
        mid = QHBoxLayout()
        mid.setContentsMargins(0, 0, 0, 0)
        mid.setSpacing(0)
        mid.addWidget(self.stack, 1)
        mid.addWidget(self.side)
        line = QHBoxLayout()
        line.setContentsMargins(0, 0, 0, 0)
        line.setSpacing(0)
        line.addWidget(self.status, 1)
        line.addWidget(self.note)
        line.addWidget(self.back_btn)
        line.addWidget(self.zoom_label)
        self.note.hide()
        self.back_btn.hide()
        self.status_row = QWidget()
        self.status_row.setObjectName('statusRow')
        self.status_row.setLayout(line)
        lay = QVBoxLayout()
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(0)
        right = QWidget()
        right.setLayout(mid)
        self.folders = self.build_folders()
        self.split = QSplitter(Qt.Horizontal)      # слева папки, справа снимок
        self.split.addWidget(self.folders)
        self.split.addWidget(right)
        self.split.setStretchFactor(1, 1)
        self.split.setCollapsible(1, False)
        self.split.setSizes([260, 1020])
        if self.settings.value('split'):
            self.split.restoreState(self.settings.value('split'))
        self.box_bar = BoxBar(self.theme)
        self.box_bar.sent.connect(self.send_to)
        self.box_bar.other.connect(self.do_move)
        self.box_bar.hide()
        lay.addWidget(self.split, 1)
        lay.addWidget(self.box_bar)
        lay.addWidget(self.status_row)
        lay.addWidget(self.strip)
        center = QWidget()
        center.setLayout(lay)
        self.setCentralWidget(center)

        self.act = {}
        for tid, text, tip, checkable in TOOLS:
            a = QAction(text, self)
            a.setToolTip(tip)
            a.setCheckable(checkable)
            a.setIconText(SHORT.get(tid, text))
            a.triggered.connect(lambda on=False, t=tid: self.run_tool(t, on))
            self.act[tid] = a
        self.act['lens'].setChecked(self.canvas.lens)
        if self.settings.value('boxes') == 'true':
            self.act['box'].setChecked(True)
            self.do_box(True)
        for b in self.panel_btns:              # панель справа собрана раньше, чем появились сами действия
            b.setDefaultAction(self.act[b.property('tool')])
        self.folders_act = QAction('Папки', self)
        self.folders_act.setToolTip('Показать или убрать папки слева')
        self.folders_act.setCheckable(True)
        self.folders_act.setChecked(self.settings.value('folders', 'true') == 'true')
        self.folders_act.toggled.connect(self.folders_toggled)
        self.folders.setVisible(self.folders_act.isChecked())
        self.open_act = QAction('Открыть', self)
        self.open_act.setToolTip('Выбрать снимок: вместе с ним откроются все снимки его папки (Ctrl+O)')
        self.open_act.triggered.connect(self.open_dialog)
        self.tiles_act = QAction('Плитка', self)
        self.tiles_act.setToolTip('Все снимки сразу: выбрать несколько, удалить, перенести, перевести в другой формат (T)')
        self.tiles_act.setCheckable(True)
        self.tiles_act.triggered.connect(self.do_tiles)
        self.sort_mode = int(self.settings.value('sort', 0))
        self.sort_act = QAction('Порядок', self)
        menu = QMenu(self)
        self.sort_group = QActionGroup(self)
        for i, text in enumerate(SORTS):
            a = menu.addAction(text)
            a.setCheckable(True)
            a.setChecked(i == self.sort_mode)
            a.triggered.connect(lambda _=False, i=i: self.set_sort(i))
            self.sort_group.addAction(a)
        self.sort_act.setMenu(menu)
        self.sort_act.setToolTip('Порядок снимков: ' + SORTS[self.sort_mode].lower())
        self.more_act = QAction('Ещё', self)
        self.more_act.setToolTip('Остальные действия и настройки')
        self.bar = QToolBar()
        self.bar.setMovable(False)
        self.bar.setIconSize(QSize(24, 24))
        self.bar.setContextMenuPolicy(Qt.PreventContextMenu)
        self.stripes = Stripes(self.theme.stripe)
        top = QToolBar()
        top.setMovable(False)
        top.setContextMenuPolicy(Qt.PreventContextMenu)
        top.setStyleSheet('QToolBar { padding: 0; border: 0; spacing: 0; }')
        top.addWidget(self.stripes)
        self.stripes.setSizePolicy(QSizePolicy.Expanding, QSizePolicy.Fixed)
        self.stripes_bar = top
        self.addToolBar(top)
        self.addToolBarBreak()
        self.addToolBar(self.bar)
        self.search = QLineEdit()
        self.search.setPlaceholderText('Поиск по имени')
        self.search.setClearButtonEnabled(True)
        self.search.textChanged.connect(lambda *_: self.refill(self.path()))
        self.search.returnPressed.connect(self.canvas.setFocus)
        self.search_act = QWidgetAction(self)      # один и тот же на всё время: полосу собирают заново много раз
        self.search_act.setDefaultWidget(self.search)
        self.paint_theme()

        self.render_timer = QTimer(self, singleShot=True, timeout=self.render)
        self.thumb_timer = QTimer(self, singleShot=True, timeout=self.ask_thumbs)
        self.anim_timer = QTimer(self, singleShot=True, timeout=self.next_frame)
        self.slide_timer = QTimer(self, interval=3500, timeout=self.slide_tick)
        self.full_timer = QTimer(self, singleShot=True, interval=350, timeout=self.start_full)
        self.ahead_timer = QTimer(self, singleShot=True, interval=150, timeout=self.read_ahead)
        self.note_timer = QTimer(self, singleShot=True, interval=20000, timeout=self.hide_note)
        self.update_actions()

    # ---------- видео ----------
    def video_tile(self):
        """Значок видео для ленты: тёмная плитка с треугольником «пуск»."""
        pm = QPixmap(96, 64)
        pm.fill(QColor(44, 44, 49))
        p = QPainter(pm)
        p.setRenderHint(QPainter.Antialiasing)
        p.setPen(Qt.NoPen)
        p.setBrush(QColor(228, 228, 231))
        p.drawPolygon([QPointF(38, 18), QPointF(38, 46), QPointF(62, 32)])
        p.end()
        return pm

    def build_video(self):
        page = Loose()
        page.resized.connect(self.fit_video)
        lay = QVBoxLayout(page)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(0)
        self.video_view = QVideoWidget()
        lay.addWidget(self.video_view, 1)
        self.video_note = QLabel()
        self.video_note.setAlignment(Qt.AlignCenter)
        self.video_note.setWordWrap(True)
        self.video_note.hide()
        lay.addWidget(self.video_note, 1)
        row = QHBoxLayout()
        row.setContentsMargins(10, 6, 10, 6)
        row.setSpacing(10)
        self.play_btn = QPushButton('Пауза')
        self.play_btn.setFixedWidth(84)
        self.play_btn.setFocusPolicy(Qt.NoFocus)
        self.play_btn.clicked.connect(self.toggle_play)
        self.seek = QSlider(Qt.Horizontal)
        self.seek.setFocusPolicy(Qt.NoFocus)
        self.seek.sliderMoved.connect(lambda v: self.player.setPosition(v))
        self.time_label = QLabel('0:00 / 0:00')
        self.volume = QSlider(Qt.Horizontal)
        self.volume.setFocusPolicy(Qt.NoFocus)
        self.volume.setRange(0, 100)
        self.volume.setFixedWidth(110)
        self.volume.setValue(int(self.settings.value('volume', 70)))
        self.volume.setToolTip('Громкость')
        self.volume.valueChanged.connect(self.set_volume)
        prev, nxt = QPushButton('‹ Назад'), QPushButton('Дальше ›')    # листание мышью: на видео нет стрелок у краёв
        for b, d in ((prev, -1), (nxt, 1)):
            b.setFocusPolicy(Qt.NoFocus)
            b.clicked.connect(lambda _=False, d=d: self.go(d))
        row.addWidget(prev)
        row.addWidget(self.play_btn)
        row.addWidget(self.seek, 1)
        row.addWidget(self.time_label)
        row.addSpacing(14)
        self.volume_label = QLabel('Звук')
        row.addWidget(self.volume_label)
        row.addWidget(self.volume)
        row.addWidget(nxt)
        lay.addLayout(row)
        self.player = QMediaPlayer(self)
        self.audio = QAudioOutput(self)
        self.audio.setVolume(self.volume.value() / 100)
        self.player.setAudioOutput(self.audio)
        self.player.setVideoOutput(self.video_view)
        self.video_frames = 0                  # сколько кадров показано: для проверки
        self.video_view.videoSink().videoFrameChanged.connect(self.video_frame)
        self.player.positionChanged.connect(self.video_moved)
        self.player.durationChanged.connect(lambda d: (self.seek.setRange(0, d), self.show_status()))
        self.player.playbackStateChanged.connect(
            lambda st: self.play_btn.setText('Пауза' if st == QMediaPlayer.PlayingState else 'Пуск'))
        self.player.mediaStatusChanged.connect(self.video_status)
        self.player.errorOccurred.connect(self.video_failed)
        return page

    def fit_video(self, width):
        """В узком окне под видео остаются пуск, перемотка и листание."""
        for w in (self.volume_label, self.volume):
            w.setVisible(width > 640)

    @staticmethod
    def clock(ms):
        s = max(0, int(ms)) // 1000
        return '%d:%02d:%02d' % (s // 3600, s // 60 % 60, s % 60) if s >= 3600 else '%d:%02d' % (s // 60, s % 60)

    def set_volume(self, v):
        self.audio.setVolume(v / 100)
        self.settings.setValue('volume', v)

    def toggle_play(self):
        if self.video:
            if self.player.playbackState() == QMediaPlayer.PlayingState:
                self.player.pause()
            else:
                self.player.play()

    def video_frame(self, frame):
        if frame.isValid():
            self.video_frames += 1

    def video_moved(self, pos):
        if not self.seek.isSliderDown():
            self.seek.setValue(pos)
        self.time_label.setText('%s / %s' % (self.clock(pos), self.clock(self.player.duration())))

    def video_status(self, st):
        if st == QMediaPlayer.EndOfMedia and self.act['slide'].isChecked():
            self.go(1, wrap=True)                 # слайд-шоу: видео доиграло, дальше

    def video_failed(self, err, text=''):
        self.video_error = text or 'Не удалось воспроизвести это видео'
        self.video_view.hide()
        self.video_note.setText('%s\n%s' % (os.path.basename(self.video or ''), self.video_error))
        self.video_note.show()

    def show_video(self, path):
        self.video = path
        self.video_error = ''
        self.video_note.hide()
        self.video_view.show()
        self.stack.setCurrentIndex(1)
        self.seek.setValue(0)
        self.player.setSource(QUrl.fromLocalFile(path))
        self.player.play()

    def stop_video(self):
        """Остановить видео и отпустить файл: иначе Windows не даст его удалить или переименовать."""
        if self.video:
            self.video = None
            self.player.stop()
            self.player.setSource(QUrl())
        if not self.tiling():
            self.stack.setCurrentWidget(self.canvas)

    def slide_tick(self):
        if self.video and not self.video_error and self.player.playbackState() == QMediaPlayer.PlayingState:
            return                                # видео показываем до конца
        self.go(1, wrap=True)

    # ---------- папки слева ----------
    def build_folders(self):
        box = QFrame()
        box.setObjectName('folders')
        lay = QVBoxLayout(box)
        lay.setContentsMargins(6, 6, 0, 0)
        lay.setSpacing(6)
        row = QHBoxLayout()
        row.setContentsMargins(0, 0, 6, 0)
        row.setSpacing(6)
        self.dir_btns = []
        for text, tip, d in (('← Назад', 'Вернуться в папку, которая была открыта перед этой', -1),
                             ('Вперёд →', 'Снова в папку, из которой вернулись', 1),
                             ('↑ Вверх', 'В папку уровнем выше', 0)):
            b = QPushButton(text)
            b.setToolTip(tip)
            b.setFocusPolicy(Qt.NoFocus)
            b.clicked.connect(lambda _=False, d=d: self.folder_step(d))
            row.addWidget(b)
            self.dir_btns.append(b)
        lay.addLayout(row)
        self.nested = TickBox('Со вложенными папками')
        self.nested.setToolTip('Показывать снимки из папки и из всех папок внутри неё')
        self.nested.setFocusPolicy(Qt.NoFocus)
        self.nested.setChecked(self.settings.value('nested', 'true') == 'true')
        self.nested.toggled.connect(self.nested_toggled)
        lay.addWidget(self.nested)
        self.dir_model = QFileSystemModel(self)
        self.dir_model.setFilter(QDir.AllDirs | QDir.NoDotAndDotDot | QDir.Drives)
        self.dir_model.setRootPath('')
        self.dir_model.directoryLoaded.connect(self.dir_loaded)
        self.tree_wait = set()                 # папки на пути к открытой, которые дерево ещё дочитывает
        self.tree_timer = QTimer(self, singleShot=True, interval=150)    # дерево дочитало и расставило строки
        self.tree_timer.timeout.connect(self.reveal_folder)
        self.tree = QTreeView()
        self.tree.setModel(self.dir_model)
        self.tree.setHeaderHidden(True)
        for c in (1, 2, 3):                    # размер, тип и дата здесь не нужны
            self.tree.hideColumn(c)
        self.tree.header().setStretchLastSection(False)
        self.tree.header().setSectionResizeMode(0, QHeaderView.ResizeToContents)    # длинные имена не обрезаются
        self.tree.setFocusPolicy(Qt.NoFocus)   # стрелки на клавиатуре по-прежнему листают снимки
        self.tree.clicked.connect(self.tree_clicked)
        lay.addWidget(self.tree, 1)
        return box

    def folders_toggled(self, on):
        self.folders.setVisible(on)
        self.settings.setValue('folders', 'true' if on else 'false')

    def nested_toggled(self, on):
        if self.folder and not self.open_folder(self.folder, self.path()):
            self.nested.blockSignals(True)     # человек передумал уходить от правок
            self.nested.setChecked(not on)
            self.nested.blockSignals(False)
            return
        self.settings.setValue('nested', 'true' if on else 'false')

    def tree_clicked(self, index):
        path = os.path.normpath(self.dir_model.filePath(index))
        self.tree.expand(index)
        if not self.folder or not same_folder(path, self.folder):
            self.open_folder(path)
        self.show_folder()                     # если переход отменён, отметка остаётся на открытой папке

    def reveal_folder(self):
        """Раскрыть дерево до открытой папки. Если её строка не на виду, поставить её посередине."""
        index = self.tree.currentIndex()
        row = self.tree.visualRect(index)
        if not row.isValid() or not self.tree.viewport().rect().contains(row.center()):
            self.tree.scrollTo(index, QTreeView.PositionAtCenter)

    def dir_loaded(self, path):
        """Дерево дочитало папку. Пока читаются папки на пути к открытой, держим её на виду;
        остальные папки человек раскрывает сам, и дерево при этом никуда не прыгает."""
        key = os.path.normcase(os.path.normpath(path))
        if key in self.tree_wait:
            self.tree_wait.discard(key)
            self.tree_timer.start()

    def folder_step(self, d):
        """Стрелки над папками, как в Проводнике: -1 назад, 1 вперёд, 0 на уровень выше."""
        if d == 0:
            self.open_folder(os.path.dirname(self.folder))
        elif 0 <= self.hist_i + d < len(self.hist):
            was, self.hist_i = self.hist_i, self.hist_i + d
            folder = self.hist[self.hist_i]
            self.open_folder(folder)
            if self.folder != folder:          # переход не состоялся: папки уже нет или его отменили
                self.hist_i = was
                self.show_folder()

    def show_folder(self):
        """Отметить открытую папку в дереве и включить те стрелки, которым есть куда идти."""
        index = self.dir_model.index(self.folder) if self.folder else QModelIndex()
        self.tree.setCurrentIndex(index)
        self.reveal_folder()
        self.tree_timer.start()
        self.tree_wait = set()
        p = self.folder
        while p and os.path.dirname(p) != p:
            p = os.path.dirname(p)
            self.tree_wait.add(os.path.normcase(p))
        back, forward, up = self.dir_btns
        back.setEnabled(self.hist_i > 0)
        forward.setEnabled(self.hist_i < len(self.hist) - 1)
        up.setEnabled(bool(self.folder) and os.path.dirname(self.folder) != self.folder)

    # ---------- верхняя полоса ----------
    def build_bar(self):
        """Прикинуть, сколько места займёт полоса с надписями, со значками и с убранными в «Ещё» кнопками."""
        shown = self.settings.value('bar2')
        self.shown = shown.split(',') if isinstance(shown, str) else DEFAULT_BAR
        self.bar_levels = []                   # (нужная ширина, с надписями ли, какие кнопки на виду)
        self.bar_now = None
        tools = [t[0] for t in TOOLS if t[0] in self.shown]
        self.bar_levels.append((self.fill_bar(True, tools), True, tools))
        while True:
            self.bar_levels.append((self.fill_bar(False, tools), False, tools))
            if not tools:
                break
            keep = [t for t in tools if t in ('box', 'delete', 'edit')]     # эти уходят последними
            out = ([t for t in tools if t not in keep] or keep)
            tools = [t for t in tools if t != (out[-1] if out is not keep else 'box' if 'box' in keep else keep[-1])]
        self.fit_bar()

    def fit_bar(self):
        """Окно стало уже: сначала у кнопок остаются одни значки, потом лишние переходят в «Ещё»."""
        room = self.width()
        level = next((lv for lv in self.bar_levels if lv[0] <= room), self.bar_levels[-1])
        if level is not self.bar_now:
            self.bar_now = level
            self.fill_bar(level[1], level[2])

    def resizeEvent(self, e):
        super().resizeEvent(e)
        self.fit_bar()

    def fill_bar(self, text, shown):
        """Собрать полосу заново. Возвращает ширину, которая ей нужна."""
        self.bar.clear()
        self.bar.setToolButtonStyle(Qt.ToolButtonTextUnderIcon if text else Qt.ToolButtonIconOnly)
        self.search.setFixedWidth(200 if text else 130)
        self.bar.addActions([self.folders_act, self.open_act, self.tiles_act, self.sort_act, self.search_act])
        gap = QWidget()
        gap.setSizePolicy(QSizePolicy.Expanding, QSizePolicy.Preferred)
        gap.setStyleSheet('background: transparent')
        self.bar.addWidget(gap)
        for tid in shown:
            if tid == 'edit' and shown[0] != 'edit':          # слева от черты просмотр, справа то, что меняет
                self.bar.addSeparator()
            self.bar.addAction(self.act[tid])
        menu = QMenu(self)
        for tid, *_ in TOOLS:                  # то, что и так видно в панели «Править», сюда не повторяем
            if tid not in shown and tid not in PANEL and tid not in ('undo', 'reset', 'save'):
                menu.addAction(self.act[tid])
        menu.addSeparator()
        menu.addAction('Открыть папку целиком…', self.open_folder_dialog)
        menu.addAction('Какие кнопки показывать…', self.choose_buttons)
        menu.addAction('Цвет программы…', self.choose_colors)
        menu.addAction('Клавиши', lambda: QMessageBox.information(self, 'Клавиши', KEYS_HELP))
        self.more_act.setMenu(menu)
        self.bar.addAction(self.more_act)
        for a in (self.sort_act, self.more_act):
            self.bar.widgetForAction(a).setPopupMode(QToolButton.InstantPopup)
        for w in self.bar.findChildren(QWidget):
            w.setFocusPolicy(Qt.NoFocus if w is not self.search else Qt.ClickFocus)
            w.ensurePolished()                 # без этого ширина считается без отступов
        self.bar.layout().invalidate()
        return self.bar.sizeHint().width()

    # ---------- цвет программы ----------
    def paint_theme(self):
        """Раскрасить окно в выбранные цвета."""
        t = self.theme
        QApplication.instance().setStyleSheet(t.style())
        def look(name):
            return icon(name, t.ink, t.off, '#141414')
        for tid, a in self.act.items():
            a.setIcon(look(tid))
        for name, a in (('folders', self.folders_act), ('open', self.open_act), ('tiles', self.tiles_act),
                        ('sort', self.sort_act), ('more', self.more_act)):
            a.setIcon(look(name))
        self.stripes.color = QColor(t.stripe)
        self.stripes.update()
        self.tiles.theme = self.box_bar.theme = t
        self.box_bar.paint()
        self.tiles.view.viewport().update()
        self.build_bar()

    def choose_colors(self):
        ColorDialog(self, self.theme, self.set_theme, self.like_pici if self.link.accent or self.link.ground else None).exec()

    def own_theme(self):
        """Цвета выбраны здесь; если не выбирали, то как в «Чистке PiCi»."""
        return Theme(self.settings.value('accent') or self.link.accent, self.settings.value('ground') or self.link.ground)

    def like_pici(self):
        self.settings.remove('accent')
        self.settings.remove('ground')
        self.theme = self.own_theme()
        self.paint_theme()
        return self.theme

    def set_theme(self, accent, ground):
        self.settings.setValue('accent', accent)
        self.settings.setValue('ground', ground)
        self.theme = Theme(accent, ground)
        self.paint_theme()

    def choose_buttons(self):
        d = ButtonsDialog(self, TOOLS, self.shown)
        if d.exec():
            self.settings.setValue('bar2', ','.join(d.choice()))
            self.build_bar()

    def run_tool(self, tid, on=False):
        """Нажата кнопка. Правка и просмотр в плитке не работают, поэтому сначала открывается сам снимок."""
        if self.tiling() and tid not in TILE_TOOLS and not self.leave_tiles():
            self.act[tid].setChecked(False)
            return
        getattr(self, 'do_' + tid)(on)

    def update_actions(self):
        tiling = self.tiling()
        has = self.base is not None or tiling and bool(self.view)
        picked = len(self.targets())
        for tid, a in self.act.items():
            if tid in ('rename', 'info'):
                a.setEnabled(picked == 1)
            elif tid in ('delete', 'move', 'convert') and tiling or tid in ('delete', 'move'):
                a.setEnabled(picked > 0)
            elif tid == 'slide':
                a.setEnabled(bool(self.view))
            elif tid not in ('lens', 'full', 'box'):
                a.setEnabled(has)
        dirty = self.dirty()
        self.act['save'].setEnabled(dirty)
        self.act['reset'].setEnabled(dirty)
        self.act['undo'].setEnabled(len(self.steps) > 0)
        for b, tid in ((self.save_btn, 'save'), (self.undo_btn, 'undo'), (self.reset_btn, 'reset')):
            b.setEnabled(self.act[tid].isEnabled())
        for b in self.cut_btns:
            b.setEnabled(self.cut_mask is not None)
        self.scope_box.setEnabled(self.cut_mask is not None)
        for w in list(self.sliders.values()) + [self.fx_list]:
            w.setEnabled(self.base is not None)
        self.fx_power.setEnabled(bool(self.fx))
        self.show_steps()

    def show_steps(self):
        """Список шагов под инструментами: столько последних, сколько влезает."""
        got = list(enumerate(self.steps.titles(), 1))
        room = 5 if self.height() > 860 else 2 if self.height() > 740 else 1
        if not got:
            text = 'Исходный файл не меняется, правки идут в копию.'
        else:
            text = '\n'.join('%d. %s' % s for s in got[-room:])
            if len(got) > room > 1:
                text = '…\n' + text
        self.steps_label.setText(text)

    # ---------- боковая панель ----------
    def build_side(self):
        side = QFrame()
        side.setObjectName('side')
        side.setFixedWidth(340)
        lay = QVBoxLayout(side)
        lay.setContentsMargins(12, 10, 12, 12)
        lay.setSpacing(8)
        self.side_title = QLabel()
        self.side_title.setObjectName('title')
        lay.addWidget(self.side_title)
        self.side_stack = QStackedWidget()                # сведения или правка
        lay.addWidget(self.side_stack, 1)

        page = QWidget()                                  # сведения
        page.setObjectName('page')
        pl = QVBoxLayout(page)
        pl.setContentsMargins(0, 0, 0, 0)
        self.info_text = QLabel()
        self.info_text.setWordWrap(True)
        self.info_text.setTextInteractionFlags(Qt.TextSelectableByMouse)
        self.info_text.setAlignment(Qt.AlignTop)
        pl.addWidget(self.info_text)
        self.map_btn = QPushButton('Показать место на карте')
        self.map_btn.clicked.connect(self.open_map)
        pl.addWidget(self.map_btn)
        pl.addStretch()
        self.side_stack.addWidget(page)

        edit = QWidget()                                  # правка: все инструменты сразу
        edit.setObjectName('page')
        el = QVBoxLayout(edit)
        el.setContentsMargins(0, 0, 0, 0)
        el.setSpacing(8)
        grid = QGridLayout()
        grid.setSpacing(5)
        self.panel_btns = []
        for i, tid in enumerate(PANEL):
            b = QToolButton()
            b.setProperty('tool', tid)
            b.setToolButtonStyle(Qt.ToolButtonTextUnderIcon)
            b.setIconSize(QSize(22, 22))
            b.setSizePolicy(QSizePolicy.Expanding, QSizePolicy.Fixed)
            b.setFixedHeight(52)
            b.setFocusPolicy(Qt.NoFocus)
            self.panel_btns.append(b)
            grid.addWidget(b, i // 4, i % 4)
        el.addLayout(grid)
        self.pages = QStackedWidget()                     # настройки выбранного инструмента
        el.addWidget(self.pages, 1)
        for build in (self.build_color, self.build_effects, self.build_cut):
            self.pages.addWidget(build())
        self.steps_label = QLabel()
        self.steps_label.setObjectName('steps')
        self.steps_label.setWordWrap(True)
        self.steps_label.setToolTip('Шаги правки')
        el.addWidget(self.steps_label)
        row = QHBoxLayout()
        row.setSpacing(6)
        self.undo_btn = QPushButton('Отменить шаг  Ctrl+Z')
        self.undo_btn.setToolTip('Отменить последний шаг правки (Ctrl+Z)')
        self.undo_btn.clicked.connect(self.do_undo)
        self.reset_btn = QPushButton('Сбросить')
        self.reset_btn.setToolTip('Вернуть снимок как в файле. Ctrl+Z отменит и это')
        self.reset_btn.clicked.connect(self.do_reset)
        row.addWidget(self.undo_btn, 1)
        row.addWidget(self.reset_btn)
        el.addLayout(row)
        self.save_btn = QPushButton('Сохранить копию')
        self.save_btn.setObjectName('primary')
        self.save_btn.setToolTip('Сохранить правки отдельным файлом рядом с исходным (Ctrl+S)')
        self.save_btn.clicked.connect(self.do_save)
        el.addWidget(self.save_btn)
        for b in (self.undo_btn, self.reset_btn, self.save_btn):
            b.setFocusPolicy(Qt.NoFocus)
        self.side_stack.addWidget(edit)
        self.tool = 'color'
        return side

    @staticmethod
    def scroll_page():
        """Страница настроек: в невысоком окне прокручивается, а не распирает его."""
        page = QWidget()
        page.setObjectName('page')
        lay = QVBoxLayout(page)
        lay.setContentsMargins(0, 0, 4, 0)
        lay.setSpacing(6)
        area = QScrollArea()
        area.setWidgetResizable(True)
        area.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        area.setWidget(page)
        return area, lay

    def build_color(self):
        area, lay = self.scroll_page()
        self.sliders, self.slider_values = {}, {}
        grid = QGridLayout()
        grid.setHorizontalSpacing(8)
        grid.setVerticalSpacing(10)
        for i, (key, text) in enumerate(SLIDERS):
            s = QSlider(Qt.Horizontal)
            s.setRange(-100, 100)
            s.setFocusPolicy(Qt.NoFocus)
            s.setToolTip('%s: ползунок посередине ничего не меняет' % text)
            s.valueChanged.connect(lambda v, k=key: self.slider_moved(k, v))
            num = QLabel('0')
            num.setAlignment(Qt.AlignRight | Qt.AlignVCenter)
            num.setFixedWidth(36)
            self.sliders[key], self.slider_values[key] = s, num
            grid.addWidget(QLabel(text), i, 0)
            grid.addWidget(s, i, 1)
            grid.addWidget(num, i, 2)
        grid.setColumnStretch(1, 1)
        lay.addLayout(grid)
        lay.addStretch()
        return area

    def build_effects(self):
        page = QWidget()
        page.setObjectName('page')
        pl = QVBoxLayout(page)
        pl.setContentsMargins(0, 0, 0, 0)
        self.fx_list = QListWidget()
        self.fx_list.setViewMode(QListView.IconMode)
        self.fx_list.setMovement(QListView.Static)
        self.fx_list.setResizeMode(QListView.Adjust)
        self.fx_list.setIconSize(QSize(88, 60))
        self.fx_list.setGridSize(QSize(97, 86))
        self.fx_list.setTextElideMode(Qt.ElideRight)
        self.fx_list.setStyleSheet('font-size: 11px')
        self.fx_list.setFocusPolicy(Qt.NoFocus)
        self.fx_list.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.fx_list.currentRowChanged.connect(self.fx_chosen)
        pl.addWidget(self.fx_list, 1)
        row = QHBoxLayout()
        row.addWidget(QLabel('Сила'))
        self.fx_power = QSlider(Qt.Horizontal)
        self.fx_power.setRange(10, 100)
        self.fx_power.setValue(100)
        self.fx_power.setFocusPolicy(Qt.NoFocus)
        self.fx_power.setToolTip('Насколько заметен эффект')
        self.fx_was = 100                                 # сила до того, как ползунок сдвинули
        self.fx_power.valueChanged.connect(self.fx_power_moved)
        row.addWidget(self.fx_power, 1)
        pl.addLayout(row)
        return page

    def build_cut(self):
        area, pl = self.scroll_page()
        hint = QLabel(CUT_HINT)
        hint.setWordWrap(True)
        hint.setObjectName('muted')
        pl.addWidget(hint)
        self.cut_btns = []
        grid = QGridLayout()
        grid.setSpacing(6)
        for i, (text, tip, fn) in enumerate((
                ('Без фона', 'Оставить только предмет, фон станет прозрачным', self.cut_keep),
                ('Размыть фон', 'Предмет останется чётким', self.cut_blur),
                ('Вставить в…', 'Вставить предмет в другой снимок', self.cut_paste),
                ('Копировать', 'Скопировать предмет, чтобы вставить в другую программу', self.cut_copy),
                ('В файл', 'Сохранить предмет без фона отдельным файлом', self.cut_save),
                ('Снять рамку', 'Сбросить выделение', self.cut_reset))):
            b = QPushButton(text)
            b.setToolTip(tip)
            b.setFocusPolicy(Qt.NoFocus)
            b.clicked.connect(fn)
            self.cut_btns.append(b)
            grid.addWidget(b, i // 2, i % 2)
        pl.addLayout(grid)
        pl.addWidget(QLabel('Цвет и эффекты применять:'))
        self.scope_box = QComboBox()
        self.scope_box.addItems(SCOPES)
        self.scope_box.setFocusPolicy(Qt.NoFocus)
        self.scope_box.currentIndexChanged.connect(self.scope_changed)
        pl.addWidget(self.scope_box)
        pl.addStretch()
        return area

    def show_side(self, name, on=True):
        """Панель справа: info — сведения, edit — правка."""
        self.act['info'].setChecked(on and name == 'info')
        self.act['edit'].setChecked(on and name == 'edit')
        self.side.setVisible(on)
        if not on:
            return
        self.side_stack.setCurrentIndex(0 if name == 'info' else 1)
        self.side_title.setText('Сведения' if name == 'info' else 'Править')
        if name == 'info':
            self.fill_info()
        else:
            self.show_tool(self.tool)

    def editing(self):
        """Открыта ли панель правки."""
        return self.act['edit'].isChecked()

    def show_tool(self, name):
        """Настройки инструмента в панели правки: color, effects или cut."""
        if name != 'cut' and self.canvas.mode == 'cut':
            self.set_mode('view')              # выделение остаётся, щелчки больше не ловим
        self.tool = name
        for tid in TOOL_PAGES:
            self.act[tid].setChecked(tid == name)
        self.pages.setCurrentIndex(TOOL_PAGES.index(name))
        if not self.editing():
            self.show_side('edit')
        elif name == 'effects':
            self.fill_effects()

    def do_edit(self, on):
        if not on and self.canvas.mode in ('cut', 'crop'):
            self.set_mode('view')
            self.show_status()
        if on and self.tool == 'cut':
            self.tool = 'color'
        self.show_side('edit', on)

    def fill_info(self):
        if not self.act['info'].isChecked():
            return
        self.gps = None
        got = self.targets()
        if len(got) != 1:
            self.info_text.setText('Выберите один снимок.' if self.tiling() else '')
            self.map_btn.hide()
            return
        path = got[0]
        if self.video:
            rows, _ = loader.info(path)
            size = self.player.metaData().value(QMediaMetaData.Resolution)
            if size and size.isValid():
                rows.append(('Разрешение', '%d × %d' % (size.width(), size.height())))
            if self.player.duration() > 0:
                rows.append(('Длительность', self.clock(self.player.duration())))
        else:
            loaded = self.orig is not None and path == self.path()
            rows, self.gps = loader.info(path, self.orig.size if loaded else loader.dimensions(path))
        html = ''.join('<tr><td style="color:%s;padding:3px 10px 3px 0">%s</td><td>%s</td></tr>'
                       % (self.theme.muted, a, str(b).replace('&', '&amp;').replace('<', '&lt;')) for a, b in rows)
        self.info_text.setText('<table>%s</table>' % html)
        self.map_btn.setVisible(self.gps is not None)

    def open_map(self):
        if self.gps:
            QDesktopServices.openUrl(QUrl('https://www.google.com/maps?q=%f,%f' % self.gps))

    def fill_effects(self):
        if not self.editing() or self.tool != 'effects' or self.base is None:
            return
        small = ops.fit_side(self.base, 200)
        self.fx_list.blockSignals(True)
        self.fx_list.clear()
        names = ['Без эффекта'] + [n for n, _ in ops.EFFECTS]
        for n in names:
            im = small if n == 'Без эффекта' else ops.effect(small, n)
            pm = QPixmap.fromImage(qimage(im)).scaled(88, 60, Qt.KeepAspectRatioByExpanding, Qt.SmoothTransformation)
            pm = pm.copy((pm.width() - 88) // 2, (pm.height() - 60) // 2, 88, 60)
            it = QListWidgetItem(plain_icon(pm), n)
            it.setToolTip(n)
            self.fx_list.addItem(it)
        self.fx_list.setCurrentRow(names.index(self.fx) if self.fx else 0)
        self.fx_list.blockSignals(False)

    # ---------- папка и список ----------
    def path(self):
        return self.view[self.idx] if 0 <= self.idx < len(self.view) else None

    def targets(self):
        """С какими файлами работать: выбранные в плитке или тот, что на экране."""
        if self.tiling():
            return self.tiles.selected()
        return [self.path()] if self.path() else []

    def open_dialog(self):
        """Выбор снимка. Именно снимка, а не папки: в окне выбора папки Windows не показывает файлы,
        и папка со снимками выглядит пустой."""
        p, _ = QFileDialog.getOpenFileName(self, 'Выберите любой снимок: откроется вся его папка',
                                           self.folder or os.path.expanduser('~'),
                                           self.file_filter(video=True) + ';;Все файлы (*)')
        if p:
            self.open_path(p)

    def open_folder_dialog(self):
        folder = QFileDialog.getExistingDirectory(
            self, 'Папка со снимками (сами снимки в этом окне не видны, это нормально)',
            self.folder or os.path.expanduser('~'))
        if folder:
            self.open_path(folder)

    def open_path(self, path):
        path = os.path.abspath(path)
        if os.path.isdir(path):
            self.open_folder(path)
        elif os.path.isfile(path):
            if self.tiling():
                self.show_tiles(False)
            self.open_folder(os.path.dirname(path), path)

    def open_folder(self, folder, select=None):
        """Открыть папку. Возвращает False, если переход не состоялся."""
        if not self.leave_ok():
            return False
        job = scan.Scan(folder, self.nested.isChecked(), self.is_media, self.dates)
        QApplication.setOverrideCursor(Qt.WaitCursor)
        try:
            job.open()
        except OSError as err:
            job = err
        finally:
            QApplication.restoreOverrideCursor()
        if isinstance(job, OSError):
            QMessageBox.warning(self, APP, 'Не удалось открыть папку: %s' % job)
            return False
        self.stop_scan()
        self.scan = job
        self.scan_left = len(job.wait)
        self.fresh = select is None
        self.meta = job.meta
        self.folder = folder
        if not self.hist or self.hist[self.hist_i] != folder:      # новая папка: «вперёд» больше некуда
            del self.hist[self.hist_i + 1:]
            self.hist.append(folder)
            self.hist_i = len(self.hist) - 1
        self.files = list(job.meta)
        self.gen += 1
        self.thumbs = {}
        self.thumb_asked = set()
        self.settings.setValue('folder', folder)
        self.search.blockSignals(True)
        self.search.clear()
        self.search.blockSignals(False)
        self.refill(select)
        if self.tiling():
            self.tiles.clear()
            self.tiles.view.scrollToTop()
        self.show_folder()
        threading.Thread(target=self.scan_run, args=(job,), daemon=True).start()
        return True

    # ---------- дочитывание папки в фоне ----------
    def scan_run(self, job):
        """Идёт в отдельном потоке: окна не касается, только шлёт вести."""
        try:
            job.run(lambda: self.scan_sig.listed.emit(job), lambda left: self.scan_sig.progress.emit(job, left))
            self.scan_sig.done.emit(job)
        except RuntimeError:                   # окно уже закрыто
            pass

    def stop_scan(self):
        if self.scan:
            self.scan.stopped = True

    def scan_listed(self, job):
        if job is self.scan:
            self.files = list(job.meta)
            self.scan_left = len(job.wait)
            self.resort()

    def scan_progress(self, job, left):
        if job is self.scan:
            self.scan_left = left
            self.show_status()

    def scan_done(self, job):
        if job is not self.scan:
            return
        changed, self.scan_left = self.scan_left, 0
        if changed and self.sort_mode in (0, 1):
            self.resort()
        else:
            self.show_status()

    def resort(self):
        """Порядок уточнился. Если человек уже смотрит снимок, он остаётся на экране."""
        untouched = self.fresh and self.canvas.fit and not self.dirty()
        self.refill(None if untouched else self.path())

    @staticmethod
    def is_media(name):
        return loader.is_image(name) or (VIDEO and loader.is_video(name))

    def add_copy(self, out, src):
        """Новый файл с правками встаёт в ленту рядом с исходным снимком."""
        self.files.append(out)
        d, known = self.meta[src][::2] if src in self.meta else self.date_of(out)
        self.meta[out] = (d, os.path.getsize(out), known)

    def refill(self, select=None):
        """Собрать ленту заново: поиск и порядок. select — какой снимок показать."""
        current = self.path()
        q = self.search.text().strip().lower()
        files = [p for p in self.files if q in os.path.basename(p).lower()]
        mode = self.sort_mode
        if mode in (0, 1):
            files.sort(key=lambda p: (self.meta[p][0], natural(os.path.basename(p))), reverse=mode == 0)
        elif mode == 2:
            files.sort(key=lambda p: natural(os.path.basename(p)))
        else:
            files.sort(key=lambda p: self.meta[p][1], reverse=True)
        self.view = files
        self.row_of = {p: i for i, p in enumerate(files)}
        self.strip.blockSignals(True)
        self.strip.clear()
        for p in files:
            it = QListWidgetItem(self.thumbs.get(p) or (self.video_icon if loader.is_video(p) else self.blank), '')
            it.setToolTip(os.path.basename(p))
            it.setSizeHint(QSize(104, 72))
            self.strip.addItem(it)
        self.strip.blockSignals(False)
        self.canvas.can_step = len(files) > 1
        if not files and self.folder:
            name = os.path.basename(self.folder) or self.folder
            self.canvas.hint = (
                'Ничего не найдено' if q else
                'Ищу снимки в папке %s…' % name if self.scan and not self.scan.listed else
                'Выберите папку слева.\n\nНа диске %s снимков без папки нет.' % name if scan.is_root(self.folder) else
                'В папке %s и в её вложенных папках снимков нет.\n\nВыберите другую папку слева.' % name
                if self.nested.isChecked() else
                'В самой папке %s снимков нет.\n\nВключите слева «Со вложенными папками» или выберите другую папку.' % name)
        row = self.row_of.get(select, 0) if files else -1
        if select and select == current and row >= 0 and select in self.row_of and (self.base is not None or self.video):
            self.idx = row                          # тот же снимок: заново не читаем, правки целы
            self.select_row(row)
        elif self.tiling():
            self.forget()                           # в плитке сам снимок не нужен: прочитаем, когда откроют
            self.idx = row
            self.select_row(row)
        else:
            self.load(row)
        if self.tiling():
            self.tiles.set_paths(files, self.path(), self.meta)
        self.show_status()
        self.update_actions()

    def set_sort(self, i):
        self.sort_mode = i
        self.settings.setValue('sort', i)
        self.sort_group.actions()[i].setChecked(True)
        self.sort_act.setToolTip('Порядок снимков: ' + SORTS[i].lower())
        self.refill(self.path())

    # ---------- плитка ----------
    def tiling(self):
        return self.stack.currentWidget() is self.tiles

    def do_tiles(self, on=None):
        on = not self.tiling() if on is None else on
        if on:
            self.show_tiles(True)
        elif not self.leave_tiles():
            self.tiles_act.setChecked(True)

    def show_tiles(self, on):
        """Поменять плитку и просмотр местами. Сам снимок при этом не читается."""
        if on == self.tiling():
            return
        if on:
            if self.act['slide'].isChecked():
                self.act['slide'].trigger()
            self.set_mode('view')
            if self.editing():
                self.show_side('edit', False)
            if VIDEO:
                self.stop_video()
        self.stack.setCurrentWidget(self.tiles if on else self.canvas)
        self.strip.setVisible(not on and not self.isFullScreen())
        self.tiles_act.setChecked(on)
        self.settings.setValue('tiles', 'true' if on else 'false')
        if on:
            self.anim_timer.stop()
            self.tiles.set_paths(self.view, self.path(), self.meta, jump=True)
            self.tiles.setFocus()
        else:
            self.canvas.setFocus()
        self.show_status()
        self.update_actions()

    def leave_tiles(self, path=None):
        """Из плитки к одному снимку. Возвращает False, если человек остался из-за несохранённых правок."""
        path = path or self.tiles.current() or self.path()
        loaded = self.base is not None and path == self.path()
        if not loaded and not self.leave_ok():
            return False
        self.fresh = False
        self.show_tiles(False)
        if loaded:
            self.select_row(self.idx)
            if self.frames and not self.dirty():
                self.anim_timer.start(self.frames[self.frame_i][1])
        else:
            self.load(self.row_of.get(path, -1))
        return True

    def open_tile(self, path):
        self.leave_tiles(path)

    def tile_changed(self):
        if self.tiling():
            self.show_status()
            self.fill_info()
            self.update_actions()

    def ask_thumbs(self):
        if not self.view:
            return
        first = self.strip.indexAt(self.strip.viewport().rect().adjusted(6, 6, 0, 0).topLeft()).row()
        last = self.strip.indexAt(self.strip.viewport().rect().adjusted(0, 6, -6, 0).topRight()).row()
        if first < 0:
            first = max(self.idx, 0)
        if last < 0:
            last = first + 20
        films = []
        for row in range(max(0, first - 6), min(len(self.view), last + 24)):
            p = self.view[row]
            if loader.is_video(p):
                if p not in self.thumbs:
                    films.append(p)
            elif p not in self.thumb_asked:
                self.thumb_asked.add(p)
                self.pool.start(ThumbJob(self.thumb_sig, self.gen, p))
        if VIDEO:
            self.film.ask('лента', films)

    def thumb_done(self, gen, path, q):
        if gen != self.gen or q.isNull():
            return
        pm = QPixmap(96, 64)
        pm.fill(QColor(31, 31, 35))
        s = QPixmap.fromImage(q).scaled(96, 64, Qt.KeepAspectRatio, Qt.SmoothTransformation)
        p = QPainter(pm)
        p.drawPixmap((96 - s.width()) // 2, (64 - s.height()) // 2, s)
        if loader.is_video(path):
            play_mark(p, QRectF(5, 41, 22, 18))
        p.end()
        self.thumbs.pop(path, None)
        self.thumbs[path] = plain_icon(pm)
        if len(self.thumbs) > MAX_THUMBS:           # в огромной папке старые миниатюры убираем из памяти
            old = next(iter(self.thumbs))
            del self.thumbs[old]
            self.thumb_asked.discard(old)
            r = self.row_of.get(old)
            if r is not None and self.strip.item(r):
                self.strip.item(r).setIcon(self.video_icon if loader.is_video(old) else self.blank)
        row = self.row_of.get(path)
        if row is not None and self.strip.item(row):
            self.strip.item(row).setIcon(self.thumbs[path])

    def row_changed(self, row):
        if row == self.idx or row < 0:
            return
        self.fresh = False
        if self.leave_ok():
            self.load(row)
        else:
            self.select_row(self.idx)

    def select_row(self, row):
        self.strip.blockSignals(True)
        self.strip.setCurrentRow(row)
        self.strip.blockSignals(False)
        if row >= 0:
            self.strip.scrollToItem(self.strip.item(row), QListWidget.PositionAtCenter)
        self.thumb_timer.start(30)

    def go(self, d, wrap=False):
        if not self.view:
            return
        new = self.idx + d
        if wrap:
            new %= len(self.view)
        new = min(max(new, 0), len(self.view) - 1)
        self.fresh = False
        self.way = 1 if d > 0 else -1
        if new != self.idx and self.leave_ok():
            self.load(new)

    # ---------- показ снимка ----------
    def forget(self):
        """Убрать прежний снимок и всё, что к нему относится."""
        self.anim_timer.stop()
        self.set_mode('view')
        self.orig = self.base = self.frames = None
        self.steps.clear()
        self.ticket += 1
        self.full_timer.stop()
        self.fx = None
        self.fx_cache = self.fx_small = self.small = None
        self.cut_clear()
        self.cut_emb = None
        self.stop_sam()
        self.reset_sliders()
        if VIDEO:
            self.stop_video()

    def load(self, idx):
        self.forget()
        self.idx = idx
        p = self.path()
        error = ''
        if p and loader.is_video(p):
            self.canvas.set_image(None)
            self.select_row(idx)
            self.show_video(p)
            self.show_status()
            self.fill_info()
            self.update_actions()
            return
        if p:
            QApplication.setOverrideCursor(Qt.WaitCursor)
            try:
                frames, self.orig = self.ahead.take(p) or read(p)
                if frames:
                    self.frames = [(qimage(f), ms) for f, ms in frames]
                    self.orig = frames[0][0]
                self.base = self.orig
            except Exception as err:
                error = err.args[0].decode('utf-8', 'replace') if err.args and isinstance(err.args[0], bytes) else str(err)
                error = error or err.__class__.__name__
            finally:
                QApplication.restoreOverrideCursor()
        if error:
            self.canvas.hint = 'Не удалось открыть снимок\n%s\n%s' % (os.path.basename(p), error)
        self.select_row(idx)
        if self.frames:
            self.frame_i = 0
            self.canvas.set_image(self.frames[0][0])
            self.anim_timer.start(self.frames[0][1])
        else:
            self.render(keep=False)
        self.show_status()
        self.fill_info()
        self.fill_effects()
        self.update_actions()
        self.ahead_timer.start()

    def read_ahead(self):
        """Человек смотрит на снимок, а следующий уже читается. Мало свободной памяти: не читается."""
        i = self.idx + self.way
        if 0 <= i < len(self.view) and not self.tiling():
            self.ahead.start(self.view[i])

    def next_frame(self):
        if not self.frames or self.dirty():
            return
        self.frame_i = (self.frame_i + 1) % len(self.frames)
        img, ms = self.frames[self.frame_i]
        self.canvas.set_image(img, keep=True)
        self.anim_timer.start(ms)

    def result(self):
        """Снимок со всеми правками в полном размере."""
        if not self.fx and not any(self.adj.values()):
            return self.base
        QApplication.setOverrideCursor(Qt.WaitCursor)
        try:
            return ops.apply(self.base, self.adj, self.effect_full(), self.fx_power.value(), self.scope_mask())
        finally:
            QApplication.restoreOverrideCursor()

    def effect_full(self, make=True):
        if not self.fx:
            return None
        c = self.fx_cache
        if not c or c[0] is not self.base or c[1] != self.fx:
            if not make:
                return None
            c = self.fx_cache = (self.base, self.fx, ops.effect(self.base, self.fx))
        return c[2]

    def scope_mask(self, size=None):
        """Где видны правки: только предмет, только фон или везде (None)."""
        if not self.scope or self.cut_mask is None:
            return None
        mask = self.cut_sel() if size is None else cutout.full_mask(self.cut_mask, size)
        return mask if self.scope == 1 else ImageChops.invert(mask)

    def render(self, keep=True):
        if self.base is None:
            self.canvas.set_image(None)
            return
        if self.dirty():
            self.anim_timer.stop()
        self.ticket += 1
        self.full_timer.stop()
        if max(self.base.size) > PREVIEW * 1.3 and (self.fx or any(self.adj.values())):
            self.render_small(keep)
            self.full_timer.start()
        else:
            self.canvas.set_image(qimage(self.result()), keep)
        self.show_status()
        self.update_actions()

    def render_small(self, keep):
        """Быстрый ответ на ползунок: те же правки на уменьшенном снимке."""
        if not self.small or self.small[0] is not self.base:
            self.small = (self.base, ops.fit_side(self.base, PREVIEW))
        im = self.small[1]
        fx = None
        if self.fx:
            c = self.fx_small
            if not c or c[0] is not self.base or c[1] != self.fx:
                c = self.fx_small = (self.base, self.fx, ops.effect(im, self.fx))
            fx = c[2]
        im = ops.apply(im, self.adj, fx, self.fx_power.value(), self.scope_mask(im.size), im.width / self.base.width)
        self.canvas.set_image(qimage(im), keep, self.base.size)

    def start_full(self):
        """Ползунок отпустили: досчитать полный размер в фоне, чтобы при приближении и под лупой было чётко."""
        if self.full_busy or self.base is None:
            return                              # закончит прошлый и возьмётся за этот, см. full_done
        self.full_busy = True
        self.full_pool.start(FullJob(self.full_sig, self.ticket, self.base, self.fx, self.effect_full(False),
                                     self.fx_power.value(), dict(self.adj), self.scope_mask()))

    def full_done(self, ticket, q, ready):
        self.full_busy = False
        if self.base is None:
            return
        if ready and ready[0] is self.base and ready[1] == self.fx:
            self.fx_cache = ready
        if ticket != self.ticket:
            if self.canvas.img is not None and self.canvas.img.width() < self.base.width and not self.full_timer.isActive():
                self.start_full()
        elif not q.isNull():
            self.canvas.set_image(q, True)

    def dirty(self):
        return self.base is not None and (self.base is not self.orig or bool(self.fx) or any(self.adj.values()))

    def show_status(self):
        if self.tiling():
            self.status.setText('   ·   '.join([self.folder or ' ', 'снимков %d' % len(self.view)] + self.scan_parts()))
            self.setWindowTitle(APP)
            self.zoom_label.setText(' ')
            return
        p = self.path()
        if not p or (self.base is None and not self.video):
            self.status.setText(self.folder or ' ')
            self.setWindowTitle(APP)
            self.zoom_label.setText(' ')
            return
        date, size, known = self.meta.get(p, (None, 0, True))
        parts = [os.path.basename(p)]
        if date:
            parts.append(loader.date_text(date) + ('' if known or self.scan_left else ' (дата файла)'))
        if self.video:
            self.zoom_label.setText(' ')
            if self.player.duration() > 0:
                parts.append('видео ' + self.clock(self.player.duration()))
        else:
            parts.append('%d × %d' % self.base.size)
        parts.append(loader.size_text(size))
        parts.append('%d из %d' % (self.idx + 1, len(self.view)))
        if self.scope and self.cut_mask is not None:
            parts.append('правки: %s' % SCOPES[self.scope].lower())
        if self.dirty():
            parts.append('есть несохранённые правки')
        self.status.setText('   ·   '.join(parts + self.scan_parts()))
        self.setWindowTitle('%s — %s' % (os.path.basename(p), APP))
        if not self.video:
            self.show_zoom()

    def scan_parts(self):
        if self.scan and not self.scan.listed:
            return ['ищу остальные снимки…']
        if self.scan_left:
            return ['дочитываю даты съёмки: %d' % self.scan_left]
        if self.scan and self.scan.cut:
            return ['показаны первые %d' % scan.LIMIT]
        return []

    def show_zoom(self):
        if self.canvas.img and self.canvas.mode != 'pick':
            self.zoom_label.setText('%d %%' % round(self.canvas.scale * 100))

    def say(self, text):
        self.status.setText(text)

    # ---------- правки ----------
    def set_sliders(self, adj, power):
        """Поставить ползунки, не считая это новой правкой."""
        self.adj = dict(adj)
        for k, s in self.sliders.items():
            s.blockSignals(True)
            s.setValue(adj[k])
            s.blockSignals(False)
            self.slider_values[k].setText('%+d' % adj[k] if adj[k] else '0')
        self.fx_power.blockSignals(True)
        self.fx_power.setValue(power)
        self.fx_power.blockSignals(False)
        self.fx_was = power

    def reset_sliders(self):
        self.set_sliders({k: 0 for k, _ in SLIDERS}, 100)

    def state(self):
        return {'base': self.base, 'fx': self.fx, 'power': self.fx_was, 'adj': dict(self.adj), 'scope': self.scope,
                'points': list(self.cut_points), 'mask': self.cut_mask}

    def remember(self, key, title):
        """Запомнить снимок перед шагом правки. С одним key подряд идущие правки сливаются в один шаг."""
        self.steps.add(key, title, self.state(), self.orig)

    def tidy(self):
        """Ползунок вернули на место: такого шага не было."""
        was, now = self.steps.before(), self.state()
        if was and was['base'].im is self.base and all(was[k] == now[k] for k in ('fx', 'adj', 'scope', 'points')) \
                and (not self.fx or was['power'] == now['power']):
            self.steps.drop()

    def slider_moved(self, key, v):
        if self.base is None:
            return
        self.remember(key, '%s %+d' % (dict(SLIDERS)[key], v))
        self.adj[key] = v
        self.slider_values[key].setText('%+d' % v if v else '0')
        self.tidy()
        self.render_timer.start(15)

    def fx_title(self):
        power = self.fx_power.value()
        return 'Эффект «%s»%s' % (self.fx, '' if power == 100 else ' %d %%' % power)

    def fx_chosen(self, row):
        if self.base is None or row < 0:
            return
        fx = None if row == 0 else ops.EFFECTS[row - 1][0]
        self.remember('fx', '')
        self.fx = fx
        self.steps.add('fx', self.fx_title() if fx else 'Без эффекта', self.state(), self.orig)
        self.tidy()
        self.render()

    def fx_power_moved(self, v):
        if self.base is None or not self.fx:
            return
        self.remember('fx', self.fx_title())
        self.fx_was = v
        self.tidy()
        self.render_timer.start(15)

    def set_base(self, im, keep=False, keep_cut=False):
        self.base = im
        if not keep_cut:                    # снимок изменил форму: старое выделение к нему не подходит
            self.cut_clear()
        if not self.editing():              # чтобы «Сохранить копию» и «Отменить шаг» были на виду
            self.show_side('edit')
        self.render(keep)
        self.fill_effects()

    def do_enhance(self, *_):
        if self.base is not None:
            self.remember(None, 'Улучшить')
            self.set_base(ops.auto_enhance(self.base), keep=True, keep_cut=True)

    def turn(self, title, how, keep=False):
        if self.base is not None:
            self.remember(None, title)
            self.set_base(self.base.transpose(how), keep)

    def do_rotate(self, *_):
        self.turn('Повернуть', Image.ROTATE_270)

    def do_rotate_left(self, *_):
        self.turn('Повернуть влево', Image.ROTATE_90)

    def do_flip(self, *_):
        self.turn('Отразить', Image.FLIP_LEFT_RIGHT, keep=True)

    def do_undo(self, *_):
        """Ctrl+Z: на один шаг правки назад."""
        if self.base is None or not self.steps:
            return
        if self.canvas.mode in ('crop', 'compare', 'pick'):
            self.set_mode('view')
        was, title = self.base, self.steps.titles()[-1]
        s = self.steps.back()
        self.base, self.fx = s['base'], s['fx']
        self.set_sliders(s['adj'], s['power'])
        self.set_scope(s['scope'])
        self.cut_points, self.cut_mask, self.cut_full = s['points'], s['mask'], None
        self.cut_show()
        if self.cut_points and self.cut_mask is None and self.cut_emb and self.cut_emb[0] is self.base:
            self.cut_compute()
        self.render(keep=was.size == self.base.size)
        self.fill_effects()
        self.resume_frames()
        self.say('Отменено: %s' % title)

    def do_reset(self, *_):
        """Вернуть снимок как в файле. Это тоже шаг, его можно отменить."""
        if not self.dirty():
            return
        self.set_mode('view')
        self.remember(None, 'Сбросить правки')
        self.base = self.orig
        self.fx = None
        self.cut_clear()
        self.set_scope(0)
        self.reset_sliders()
        self.render(keep=False)
        self.fill_effects()
        self.resume_frames()

    def resume_frames(self):
        if self.frames and not self.dirty():
            self.anim_timer.start(self.frames[self.frame_i][1])

    def do_color(self, *_):
        self.show_tool('color')

    def do_effects(self, *_):
        self.show_tool('effects')

    def do_info(self, on):
        self.show_side('info', on)

    def do_lens(self, on):
        self.canvas.lens = on
        self.settings.setValue('lens', 'true' if on else 'false')
        self.canvas.update()

    # ----- режимы поля: обрезка, сравнение, пипетка -----
    def set_mode(self, mode, img2=None, names=('', '')):
        was_cut = self.canvas.mode == 'cut'
        for tid in ('crop', 'compare', 'pick', 'cut'):
            self.act[tid].setChecked(tid == mode)
        self.canvas.set_mode(mode, img2, names)
        if was_cut and mode != 'cut' and self.editing() and self.tool == 'cut':
            self.show_tool('color')
        self.show_zoom()

    # ----- предмет: выделить щелчком, вырезать, вставить, обработать отдельно -----
    def do_cut(self, on):
        if on and not cutout.available():
            self.act['cut'].setChecked(False)
            QMessageBox.information(self, APP, 'В этой сборке программы нет нейросети для выделения предметов.')
            return
        self.set_mode('cut' if on else 'view')
        if on:
            self.show_tool('cut')
            self.anim_timer.stop()
            self.cut_show()
            if self.ensure_embedding():
                self.say(CUT_HINT)
        else:
            self.show_status()

    def cut_clear(self):
        self.cut_points = []
        self.cut_mask = self.cut_full = None
        self.canvas.overlay = None
        self.canvas.marks = []
        self.canvas.box = None
        self.canvas.update()

    def cut_reset(self):
        self.remember(None, 'Снять выделение')
        self.cut_clear()
        self.render()

    def cut_sel(self):
        if self.cut_full is None or self.cut_full.size != self.base.size:
            self.cut_full = cutout.full_mask(self.cut_mask, self.base.size)
        return self.cut_full

    def cut_show(self):
        self.canvas.marks = [p for p in self.cut_points if p[2] in (0, 1)]
        corners = [p for p in self.cut_points if p[2] in (2, 3)]
        self.canvas.box = QRectF(QPointF(*corners[0][:2]), QPointF(*corners[1][:2])) if len(corners) == 2 else None
        self.canvas.overlay = qimage(cutout.overlay(self.cut_mask)) if self.cut_mask is not None else None
        self.canvas.update()

    def stop_sam(self):
        if self.sam_proc is not None:
            proc, self.sam_proc = self.sam_proc, None
            proc.kill()
            proc.waitForFinished(1000)
            shutil.rmtree(self.sam_tmp, ignore_errors=True)
        self.canvas.busy = ''

    def ensure_embedding(self):
        """Готова ли сеть отвечать на щелчки по этому снимку. Если нет, запускает «изучение» отдельным
        процессом: он занимает до 2 ГБ памяти на несколько секунд и сразу отдаёт её обратно."""
        if self.cut_emb and self.cut_emb[0] is self.base:
            return True
        if self.sam_proc is not None:
            return False
        free = cutout.free_ram_mb()
        if free is not None and free < cutout.NEED_RAM_MB:
            box = QMessageBox(self)
            box.setWindowTitle(APP)
            box.setText('Свободной памяти мало: %d МБ, а для выделения предмета нужно около %d МБ.\n'
                        'Закройте лишние программы и попробуйте снова. Если продолжить сейчас, '
                        'компьютер может на время начать работать медленно.' % (free, cutout.NEED_RAM_MB))
            go = box.addButton('Всё равно продолжить', QMessageBox.AcceptRole)
            box.addButton('Отмена', QMessageBox.RejectRole)
            box.exec()
            if box.clickedButton() is not go:
                self.set_mode('view')
                self.show_status()
                return False
        tmp = self.sam_tmp = tempfile.mkdtemp(prefix='foto-')
        src, dst = os.path.join(tmp, 'in.png'), os.path.join(tmp, 'out.npy')
        base = self.base
        cutout.small(base).save(src)
        proc = QProcess(self)
        self.sam_proc = proc
        proc.finished.connect(lambda code, status: self.sam_done(proc, base, dst, tmp))
        proc.errorOccurred.connect(lambda err: self.sam_done(proc, base, dst, tmp)
                                   if err == QProcess.FailedToStart else None)
        program, args = cutout.encode_command(src, dst)
        proc.start(program, args)
        self.canvas.busy = 'Изучаю снимок, это несколько секунд…'
        self.canvas.update()
        self.say('Изучаю снимок, это несколько секунд. Щёлкать по предмету уже можно.')
        return False

    def sam_done(self, proc, base, dst, tmp):
        if self.sam_proc is not proc:          # уже ушли с этого снимка
            shutil.rmtree(tmp, ignore_errors=True)
            return
        self.sam_proc = None
        self.canvas.busy = ''
        emb = None
        try:
            import numpy as np
            if os.path.isfile(dst) and os.path.getsize(dst) > 0:
                emb = np.load(dst)
        except Exception:
            emb = None
        shutil.rmtree(tmp, ignore_errors=True)
        if emb is None or base is not self.base:
            self.canvas.update()
            if emb is None and self.canvas.mode == 'cut':
                self.set_mode('view')
                self.show_status()
                QMessageBox.warning(self, APP, 'Не удалось изучить снимок: скорее всего, не хватило памяти.\n'
                                               'Закройте лишние программы и попробуйте снова.')
            return
        self.cut_emb = (base, emb)
        if self.cut_points:
            self.cut_compute()
        elif self.canvas.mode == 'cut':
            self.say(CUT_HINT)
        self.canvas.update()

    def cut_clicked(self, x, y, label):
        if self.base is None:
            return
        self.remember(None, 'Предмет: добавить часть' if label else 'Предмет: убрать лишнее')
        self.cut_points.append((x, y, label))
        self.cut_show()
        if self.ensure_embedding():
            self.cut_compute()

    def cut_boxed(self, x0, y0, x1, y1):
        if self.base is None:
            return
        self.remember(None, 'Предмет: рамка')
        self.cut_points = [(x0, y0, 2), (x1, y1, 3)]      # новая рамка начинает выделение заново
        self.cut_mask = self.cut_full = None
        self.cut_show()
        if self.ensure_embedding():
            self.cut_compute()

    def cut_compute(self):
        if not any(l for *_, l in self.cut_points):       # одни «не предмет»: выделять нечего (рамка считается)
            self.cut_mask = self.cut_full = None
        else:
            try:
                if self.picker is None:
                    self.picker = cutout.Picker()
                mask = self.picker.mask(self.cut_emb[1], self.base.size, self.cut_points)
            except Exception as err:
                QMessageBox.warning(self, APP, 'Не удалось выделить предмет: %s' % err)
                return
            self.cut_mask = mask if mask.getbbox() else None
            self.cut_full = None
        self.cut_show()
        if self.scope:
            self.render()
        self.update_actions()
        if self.cut_mask is None:
            self.say('Предмет не найден. Щёлкните по нему ещё раз, ближе к середине.')
        else:
            self.say('Предмет выделен. Щелчок добавляет часть, правый щелчок убирает лишнее. '
                     'Действия с предметом справа.')

    def set_scope(self, i):
        self.scope = i
        self.scope_box.blockSignals(True)
        self.scope_box.setCurrentIndex(i)
        self.scope_box.blockSignals(False)

    def scope_changed(self, i):
        if self.base is not None:
            self.remember('scope', 'Правки: ' + SCOPES[i].lower())
        self.scope = i
        if self.base is not None:
            self.tidy()
            self.render()

    def cut_object(self):
        """Выделенный предмет на прозрачном фоне, со всеми правками."""
        return cutout.cut(self.result(), self.cut_sel()) if self.cut_mask is not None else None

    def bake(self):
        """Снимок со всеми правками; сами ползунки и эффект после этого сбрасываются."""
        im = self.result()
        self.fx = None
        self.reset_sliders()
        return im

    def cut_keep(self):
        obj = self.cut_object()
        if obj is not None:
            self.remember(None, 'Убрать фон')
            self.bake()
            self.set_mode('view')
            self.set_base(obj)

    def cut_blur(self):
        if self.cut_mask is None:
            return
        mask = self.cut_sel()
        self.remember(None, 'Размыть фон')
        im = self.bake()
        blur = im.filter(ImageFilter.GaussianBlur(max(4, max(im.size) / 90)))
        self.set_base(Image.composite(im, blur, mask), keep=True, keep_cut=True)

    def cut_copy(self):
        obj = self.cut_object()
        if obj is not None:
            QApplication.clipboard().setImage(qimage(obj))
            self.say('Предмет скопирован: его можно вставить в другую программу (Ctrl+V).')

    def cut_save(self):
        obj = self.cut_object()
        src = self.path()
        if obj is None or not src:
            return
        out = free_name(os.path.dirname(src), os.path.splitext(os.path.basename(src))[0] + ' — предмет', '.png')
        try:
            obj.save(out)
        except Exception as err:
            QMessageBox.warning(self, APP, 'Не удалось сохранить: %s' % err)
            return
        self.add_copy(out, src)
        self.refill(src)
        self.say('Предмет сохранён без фона: %s' % os.path.basename(out))

    def cut_paste(self):
        obj = self.cut_object()
        if obj is None:
            return
        p, _ = QFileDialog.getOpenFileName(self, 'В какой снимок вставить предмет', self.folder, self.file_filter())
        if not p:
            return
        try:
            bg = loader.load_pil(p)
        except Exception as err:
            QMessageBox.warning(self, APP, 'Не удалось открыть снимок: %s' % err)
            return
        d = PlaceDialog(self, bg, obj)
        if not d.exec():
            return
        self.remember(None, 'Вставить предмет')
        self.bake()
        self.set_mode('view')
        self.set_base(cutout.place(bg, obj, **d.choice()))

    def do_crop(self, on):
        c = self.canvas.crop
        if not on and self.canvas.mode == 'crop' and c and c.width() >= 2 and c.height() >= 2:
            self.apply_crop()
            return
        self.set_mode('crop' if on else 'view')
        if on:
            self.say('Выделите область мышью. Enter или кнопка «Обрезать» — обрезать, Esc — отмена.')
        else:
            self.show_status()

    def apply_crop(self):
        c = self.canvas.crop
        self.set_mode('view')
        if c and c.width() >= 2 and c.height() >= 2:
            box = (round(c.left()), round(c.top()), round(c.right()), round(c.bottom()))
            self.remember(None, 'Обрезать')
            self.set_base(self.base.crop(box))
        else:
            self.show_status()

    def do_pick(self, on):
        self.set_mode('pick' if on else 'view')
        if on:
            self.say('Наведите на точку: цвет виден справа. Щелчок копирует его в буфер обмена. Esc — выход.')
        else:
            self.show_status()

    def color_picked(self, c):
        QApplication.clipboard().setText(c)
        self.say('Цвет %s скопирован в буфер обмена.' % c)

    def do_compare(self, on):
        if not on:
            self.set_mode('view')
            self.show_status()
            return
        if self.dirty():
            other, names = self.orig, ('Было', 'Стало')
        else:
            p, _ = QFileDialog.getOpenFileName(self, 'С каким снимком сравнить', self.folder, self.file_filter())
            if not p:
                self.act['compare'].setChecked(False)
                return
            try:
                other = loader.load_pil(p)
            except Exception as err:
                QMessageBox.warning(self, APP, 'Не удалось открыть снимок: %s' % err)
                self.act['compare'].setChecked(False)
                return
            names = (os.path.basename(self.path()), os.path.basename(p))
        self.anim_timer.stop()
        self.set_mode('compare', qimage(other), names)
        self.canvas.swap = names[0] == 'Было'     # исходный снимок слева
        self.say('Двигайте шторку мышью. Esc или кнопка «Сравнить» — выход.')

    @staticmethod
    def file_filter(video=False):
        exts = sorted(loader.EXT | loader.VIDEO_EXT) if video and VIDEO else sorted(loader.EXT)
        return '%s (%s)' % ('Снимки и видео' if video and VIDEO else 'Снимки', ' '.join('*' + e for e in exts))

    def do_combine(self, *_):
        p, _ = QFileDialog.getOpenFileName(self, 'С каким снимком совместить', self.folder, self.file_filter())
        if not p:
            return
        try:
            other = loader.load_pil(p)
        except Exception as err:
            QMessageBox.warning(self, APP, 'Не удалось открыть снимок: %s' % err)
            return
        cur = self.result()
        d = CombineDialog(self, cur, other)
        if not d.exec():
            return
        c = d.choice()
        a, b = (other, cur) if c['swap'] else (cur, other)
        self.remember(None, 'Совместить')
        self.fx = None
        self.reset_sliders()
        self.set_base(ops.combine(a, b, c['mode'], c['opacity']))

    def do_puzzle(self, *_):
        PuzzleDialog(self, self.result(), self.path()).exec()

    def do_lego(self, *_):
        # кубики подбираются по самому снимку, а не по картинке с эффектом «Лего»
        im = ops.adjust(self.base, **self.adj) if self.fx == 'Лего' else self.result()
        LegoDialog(self, im, self.path(), self.settings).exec()

    # ----- файлы -----
    def leave_ok(self):
        """Перед уходом со снимка: если есть правки, спросить, сохранить ли их."""
        if not self.dirty():
            return True
        box = QMessageBox(self)
        box.setWindowTitle(APP)
        box.setText('На этом снимке есть несохранённые правки.')
        save = box.addButton('Сохранить копию', QMessageBox.AcceptRole)
        drop = box.addButton('Не сохранять', QMessageBox.DestructiveRole)
        box.addButton('Отмена', QMessageBox.RejectRole)
        box.exec()
        if box.clickedButton() is save:
            return self.save_copy(stay=False)
        return box.clickedButton() is drop

    def do_save(self, *_):
        if self.dirty():
            self.save_copy()

    def save_copy(self, stay=True):
        src = self.path()
        stem, ext = os.path.splitext(os.path.basename(src))
        ext = ext.lower()
        if ext not in ops.SAVE_FORMATS or self.frames:
            ext = '.png' if self.base.mode == 'RGBA' else '.jpg'
        out = free_name(os.path.dirname(src), stem + ' — правка', ext)
        try:
            ops.save(self.result(), out, 93, exif_bytes(src))
        except Exception as err:
            QMessageBox.warning(self, APP, 'Не удалось сохранить: %s' % err)
            return False
        self.add_copy(out, src)
        self.base = self.orig          # правки сохранены: уходить можно без вопроса
        self.steps.clear()
        self.fx = None
        self.reset_sliders()
        if stay:
            self.refill(out)
            self.say('Сохранено: %s' % os.path.basename(out))
        else:
            self.view.append(out)      # лента обновится при следующем открытии списка
            self.row_of[out] = len(self.view) - 1
            it = QListWidgetItem(self.blank, '')
            it.setToolTip(os.path.basename(out))
            it.setSizeHint(QSize(104, 72))
            self.strip.blockSignals(True)
            self.strip.addItem(it)
            self.strip.blockSignals(False)
        return True

    def do_convert(self, *_):
        picked = [p for p in self.targets() if not loader.is_video(p)]
        if not picked:
            return
        d = ConvertDialog(self, len(self.view), len(picked))
        if not d.exec():
            return
        c = d.choice()
        cur = self.path()
        paths = [p for p in self.view if not loader.is_video(p)] if c['all'] else picked
        outdir = os.path.join(self.folder, 'Преобразованные')
        prog = QProgressDialog('Преобразование…', 'Остановить', 0, len(paths), self)
        prog.setWindowTitle(APP)
        prog.setWindowModality(Qt.WindowModal)
        prog.setMinimumDuration(400)
        ok, bad = 0, []
        try:
            os.makedirs(outdir, exist_ok=True)
            for i, p in enumerate(paths):
                prog.setValue(i)
                if prog.wasCanceled():
                    break
                try:
                    im = self.result() if p == cur and self.base is not None else loader.load_pil(p)
                    im = ops.fit_side(im, c['side'])
                    stem = os.path.splitext(os.path.basename(p))[0]
                    ops.save(im, free_name(outdir, stem, c['ext']), c['quality'], exif_bytes(p))
                    ok += 1
                except Exception as err:
                    bad.append('%s: %s' % (os.path.basename(p), err))
        except OSError as err:
            bad.append(str(err))
        prog.setValue(len(paths))
        text = 'Готово, снимков: %d.\nПапка: %s' % (ok, outdir)
        if bad:
            text += '\n\nНе получилось (%d):\n%s' % (len(bad), '\n'.join(bad[:8]))
        box = QMessageBox(self)
        box.setWindowTitle(APP)
        box.setText(text)
        show = box.addButton('Открыть папку', QMessageBox.ActionRole)
        box.addButton('Закрыть', QMessageBox.AcceptRole)
        box.exec()
        if box.clickedButton() is show:
            QDesktopServices.openUrl(QUrl.fromLocalFile(outdir))

    def do_rename(self, *_):
        got = self.targets()
        if len(got) != 1 or got[0] == self.path() and not self.leave_ok():
            return
        src = got[0]
        stem, ext = os.path.splitext(os.path.basename(src))
        name, ok = QInputDialog.getText(self, 'Переименовать', 'Новое имя файла:', text=stem)
        if ok and VIDEO:
            self.stop_video()                  # отпустить файл
        if ok:
            self.let_go()
        name = name.strip().rstrip('.')
        if not ok or not name or name == stem:
            return
        if re.search(r'[\\/:*?"<>|]', name):
            QMessageBox.warning(self, APP, 'В имени файла нельзя использовать знаки \\ / : * ? " < > |')
            return
        dst = os.path.join(os.path.dirname(src), name + ext)
        if os.path.exists(dst):
            QMessageBox.warning(self, APP, 'Файл с таким именем уже есть.')
            return
        try:
            os.rename(src, dst)
        except OSError as err:
            QMessageBox.warning(self, APP, 'Не удалось переименовать: %s' % err)
            return
        self.replace_path(src, dst)
        self.refill(dst)

    def replace_path(self, src, dst):
        """Файл сменил имя или место: лента, сведения и миниатюры переходят на новый путь."""
        if src in self.meta:
            self.files[self.files.index(src)] = dst
            self.meta[dst] = self.meta.pop(src)
        if src in self.thumbs:
            self.thumbs[dst] = self.thumbs.pop(src)
            self.thumb_asked.add(dst)
        self.tiles.forget(src)

    # ----- удаление и перенос, всё можно вернуть -----
    def in_view(self, path):
        """Показывается ли файл из этой папки сейчас, с учётом «Со вложенными папками»."""
        home = os.path.normcase(os.path.abspath(self.folder))
        at = os.path.normcase(os.path.dirname(os.path.abspath(path)))
        if at == home:
            return True
        inside = at.startswith(home.rstrip(os.sep) + os.sep)
        return inside and self.nested.isChecked() and os.path.normcase(files.BIN) not in at.split(os.sep)

    def after(self, gone):
        """Какой снимок показать, когда эти исчезнут: следующий за текущим, а если дальше нет, то предыдущий."""
        gone = set(gone)
        rest = [p for p in self.view[self.idx:] if p not in gone] or [p for p in self.view[:self.idx] if p not in gone][-1:]
        return rest[0] if rest else None

    def each(self, paths, title, work):
        """Сделать work с каждым файлом. Возвращает, что получилось и что нет. Много файлов: видно ход, можно остановить."""
        done, bad = [], []
        prog = QProgressDialog(title, 'Остановить', 0, len(paths), self)
        prog.setWindowTitle(APP)
        prog.setWindowModality(Qt.WindowModal)
        prog.setMinimumDuration(600)
        for i, p in enumerate(paths):
            prog.setValue(i)
            if prog.wasCanceled():
                break
            try:
                done.append((p, work(p)))
            except Exception as err:
                bad.append((p, err))
        prog.setValue(len(paths))
        return done, bad

    def tell_bad(self, title, bad):
        if bad:
            QMessageBox.warning(self, APP, '%s (%d):\n%s' % (
                title, len(bad), '\n'.join('%s: %s' % (os.path.basename(p), err) for p, err in bad[:8])))

    def let_go(self):
        """Файлы сейчас изменятся: закрыть всё, что программа читает заранее."""
        self.ahead_timer.stop()
        self.ahead.drop()
        if VIDEO:
            self.film.free()

    def take_away(self, kind, paths, title, work, where):
        """Общее для удаления и переноса: сделать, записать для «Вернуть», показать следующий снимок.
        work(путь) возвращает [(где был, где теперь)]: вместе со снимком уходит его пара. Отдаёт, что получилось."""
        if self.path() in paths:
            if not self.leave_ok():
                return []
            self.forget()                      # отпустить файл и не спрашивать о правках второй раз
        self.let_go()
        gone = {}

        def once(p):
            if p in gone:                      # уже ушёл вместе со своей парой
                return []
            group = work(p)
            gone.update(group)
            return group

        nxt_from = list(paths)
        paths = sorted(paths, key=lambda p: not p.lower().endswith(files.PHOTO))     # сначала главные файлы пар
        done, bad = self.each(paths, title, once)
        done = [group for _, group in done if group]
        nxt = self.after(set(nxt_from) | set(gone))
        if done:
            self.file_log.append((kind, done))
            self.files = [p for p in self.files if p not in gone]
            for p, new in gone.items():
                info = self.meta.pop(p, None)
                self.tiles.forget(p)
                if info and kind != 'trash' and self.in_view(new):     # перенесли внутри открытой папки
                    self.files.append(new)
                    self.meta[new] = info
            name = '«%s»' % os.path.basename(done[0][0][0]) if len(done) == 1 else count_text(len(done))
            more = len(gone) - len(done)
            self.show_note('%s%s %s' % (name, ' и его пара' if more and len(done) == 1 else ' с парными файлами' if more else '', where))
        self.refill(nxt if nxt in self.meta else None)
        self.tell_bad('Не получилось', bad)
        return done

    def do_delete(self, *_):
        paths = self.targets()
        if not paths:
            return
        if len(paths) > 1:
            box = QMessageBox(self)
            box.setWindowTitle(APP)
            box.setText('Удалить выбранные файлы (%d)?\nОни уйдут в Корзину, их можно будет вернуть.' % len(paths))
            yes = box.addButton('Удалить', QMessageBox.DestructiveRole)
            box.addButton('Отмена', QMessageBox.RejectRole)
            box.exec()
            if box.clickedButton() is not yes:
                return
        self.take_away('trash', paths, 'Удаляю в Корзину…', lambda p: files.trash_all(p, self.folder), 'в Корзине')

    def do_move(self, *_):
        paths = self.targets()
        if not paths:
            return
        folder = QFileDialog.getExistingDirectory(
            self, 'В какую папку перенести (файлов: %d)' % len(paths), self.settings.value('moved', self.folder))
        if folder:
            folder = os.path.normpath(folder)
            self.settings.setValue('moved', folder)
            self.move_to(paths, folder)

    def move_to(self, paths, folder):
        self.take_away('move', paths, 'Переношу…', lambda p: files.move(p, folder),
                       'в папке «%s»' % (os.path.basename(folder) or folder))

    # ----- ящики архива -----
    def do_box(self, on):
        """Показать или убрать полосу ящиков."""
        self.settings.setValue('boxes', 'true' if on else 'false')
        if on:
            self.show_boxes()
        self.box_bar.setVisible(on and not self.isFullScreen())

    def show_boxes(self):
        self.layouts.clear()
        self.box_bar.show_boxes(self.link.boxes(), self.link.archive)

    def box_key(self, digit):
        """Цифра работает, когда ящики видно. Если их не видно, первое нажатие только показывает их."""
        if self.box_bar.isVisible():
            folder = self.box_bar.at(digit)
            if folder:
                self.send_to(folder)
            else:
                self.show_note('Ящик %d свободен' % digit, False)
        elif not self.isFullScreen():
            self.act['box'].trigger()

    def send_to(self, folder):
        inside = os.path.normcase(folder) + os.sep
        paths = self.targets()
        todo = [p for p in paths if not os.path.normcase(os.path.abspath(p)).startswith(inside)]
        name = os.path.basename(folder)
        if not todo:
            self.show_note('Сначала выберите фото' if not paths else 'Фото уже в ящике «%s»' % name, False)
            return
        QApplication.setOverrideCursor(Qt.WaitCursor)
        try:
            plan = self.layouts.get(folder)
            if plan is None:
                plan = self.layouts[folder] = Layout(folder, self.link.month_min, self.dates.read)
            when = {}
            for p in todo:
                when[p] = self.date_of(p) if os.path.exists(p) else (None, False)
                if when[p][1]:
                    plan.add(when[p][0].year, when[p][0].month)
        finally:
            QApplication.restoreOverrideCursor()
        done = self.take_away('box', todo, 'Переношу…', lambda p: files.move(p, plan.folder(*when[p])), 'в ящике «%s»' % name)
        if len(done) < len(todo):               # что-то осталось: посчитать ящик заново в следующий раз
            self.layouts.pop(folder, None)
        self.box_bar.tick(folder, len(done))

    def box_of(self, path):
        """Ящик, в котором лежит файл, или ''."""
        return next((b for b in self.box_bar.folders if path.startswith(b + os.sep)), '')

    def undo_files(self, *_):
        """Вернуть последнее удалённое или перенесённое."""
        if not self.file_log or not self.leave_ok():
            return
        kind, groups = self.file_log.pop()
        self.hide_note()
        first_of = {g[0][0]: g for g in groups}
        restore = files.restore if kind == 'trash' else files.back
        if VIDEO and kind != 'trash' and self.path() in [new for g in groups for _, new in g]:
            self.stop_video()                  # отпустить файл
        self.let_go()

        def back(p):
            for old, now in reversed(first_of[p]):
                if os.path.lexists(now) or not now:
                    restore(old, now)
                elif old == p:
                    raise OSError('файла уже нет: %s' % now)
        ok, bad = self.each(list(first_of), 'Возвращаю…', back)
        for p, _ in ok:
            for old, now in first_of[p]:
                info = self.meta.pop(now, None)
                if info:
                    self.files.remove(now)
                if self.in_view(old) and old not in self.meta and self.is_media(old) and os.path.exists(old):
                    self.files.append(old)
                    d, known = self.date_of(old)
                    self.meta[old] = (d, os.path.getsize(old), known)
            if kind == 'box':
                now = first_of[p][0][1]
                box = self.box_of(now)
                if box:
                    self.box_bar.tick(box, -1)
                    self.layouts.pop(box, None)
                    tidy_up(os.path.dirname(now), box)
        if bad:
            self.file_log.append((kind, [first_of[p] for p, _ in bad]))
        first = next((p for p, _ in ok if p in self.meta), self.path())
        self.base = self.orig = None           # вернувшийся снимок читаем заново
        self.refill(first)
        if ok:
            self.show_note('Возвращено на место: %s' % (
                '«%s»' % os.path.basename(ok[0][0]) if len(ok) == 1 else count_text(len(ok))), False)
        self.tell_bad('Не вернулись', bad)

    def date_of(self, path):
        """(дата, известна ли дата съёмки)"""
        st = os.stat(path)
        return self.dates.read(path, st.st_size, st.st_mtime)

    def show_note(self, text, back=True):
        self.note.setText(text)
        self.note.show()
        self.back_btn.setVisible(back)
        self.note_timer.start()

    def hide_note(self):
        self.note.hide()
        self.back_btn.hide()

    # ----- показ -----
    def do_slide(self, on):
        if on:
            self.slide_timer.start()
        else:
            self.slide_timer.stop()

    def do_full(self, *_):
        full = not self.isFullScreen()
        self.bar.setVisible(not full)
        self.stripes_bar.setVisible(not full)
        self.strip.setVisible(not full and not self.tiling())
        self.status_row.setVisible(not full)
        self.box_bar.setVisible(not full and self.act['box'].isChecked())
        self.folders.setVisible(not full and self.folders_act.isChecked())
        if full:
            self.side_was = self.side.isVisible()
            self.side.hide()
            self.showFullScreen()
        else:
            self.side.setVisible(getattr(self, 'side_was', False))
            self.showNormal()

    # ---------- клавиши, перетаскивание, закрытие ----------
    def keyPressEvent(self, e):
        k = e.key()
        vk = e.nativeVirtualKey()          # буквы работают и в русской раскладке
        ctrl = bool(e.modifiers() & Qt.ControlModifier)
        def letter(ch):
            return k == getattr(Qt, 'Key_' + ch) or vk == ord(ch)
        tiling = self.tiling()
        if k == Qt.Key_Escape:
            if self.canvas.mode != 'view':
                self.set_mode('view')
                self.show_status()
            elif self.isFullScreen():
                self.do_full()
            elif self.act['slide'].isChecked():
                self.act['slide'].trigger()
            elif tiling:
                self.tiles.clear()
            elif self.view:
                self.show_tiles(True)
        elif ctrl and letter('Z'):
            if self.steps and not tiling:
                self.do_undo()
            else:
                self.undo_files()
        elif ctrl and letter('O'):
            self.open_dialog()
        elif k == Qt.Key_Delete:
            if not e.isAutoRepeat():           # зажатая клавиша не должна удалить всю папку
                self.do_delete()
        elif k == Qt.Key_F2:
            self.do_rename()
        elif k == Qt.Key_F11:
            self.do_full()
        elif not ctrl and letter('T'):
            self.do_tiles()
        elif not ctrl and letter('I'):
            self.act['info'].trigger()
        elif not ctrl and letter('E'):
            self.act['edit'].trigger()
        elif Qt.Key_1 <= k <= Qt.Key_9:
            if ctrl or e.modifiers() & Qt.AltModifier:
                if self.box_bar.isVisible():
                    self.box_bar.turn(k - Qt.Key_1)
            elif not e.isAutoRepeat():         # зажатая цифра не должна унести всю папку
                self.box_key(k - Qt.Key_0)
        elif tiling:
            super().keyPressEvent(e)
        elif k in (Qt.Key_Return, Qt.Key_Enter) and self.canvas.mode == 'crop':
            self.apply_crop()
        elif k in (Qt.Key_Left, Qt.Key_PageUp, Qt.Key_Backspace):
            self.go(-1)
        elif k == Qt.Key_Space and self.video:
            self.toggle_play()
        elif k in (Qt.Key_Right, Qt.Key_PageDown, Qt.Key_Space, Qt.Key_0):
            self.go(1)
        elif k == Qt.Key_Home:
            self.go(-len(self.view))
        elif k == Qt.Key_End:
            self.go(len(self.view))
        elif k in (Qt.Key_Plus, Qt.Key_Equal):
            self.canvas.zoom_at(self.canvas.rect().center().toPointF(), 1.25)
        elif k == Qt.Key_Minus:
            self.canvas.zoom_at(self.canvas.rect().center().toPointF(), 0.8)
        elif ctrl and letter('S'):
            self.do_save()
        elif not ctrl and letter('R'):
            self.do_rotate()
        elif not ctrl and letter('L'):
            self.act['lens'].trigger()
        else:
            super().keyPressEvent(e)

    def changeEvent(self, e):
        super().changeEvent(e)
        if e.type() == QEvent.ActivationChange and self.isActiveWindow():
            self.follow()

    def follow(self):
        """Вернулись в окно: вдруг в укладчике поменяли ящики или цвет."""
        if self.link.refresh() or self.box_bar.isVisible() and self.link.boxes() != self.box_bar.folders:
            self.show_boxes()
            theme = self.own_theme()
            if (theme.accent_name, theme.ground_name) != (self.theme.accent_name, self.theme.ground_name):
                self.theme = theme
                self.paint_theme()

    def dragEnterEvent(self, e):
        if e.mimeData().hasUrls():
            e.acceptProposedAction()

    def dropEvent(self, e):
        urls = e.mimeData().urls()
        if urls and urls[0].isLocalFile():
            self.open_path(urls[0].toLocalFile())

    def closeEvent(self, e):
        if self.leave_ok():
            self.settings.setValue('split', self.split.saveState())
            self.gen += 1
            self.stop_scan()
            self.stop_sam()
            if VIDEO:
                self.stop_video()
            self.let_go()
            self.steps.clear()
            self.pool.clear()
            self.pool.waitForDone(2000)
            self.tiles.stop()
            self.full_pool.waitForDone(5000)
            e.accept()
        else:
            e.ignore()


def main():
    args = sys.argv[1:]
    if args and args[0] == '--sam-encode':      # отдельный процесс для нейросети, см. cutout.py
        sys.exit(cutout.encode_cli(args[1], args[2]))
    if args and args[0] == '--thumbs':          # миниатюры для укладчика, без окна
        sys.exit(loader.thumbs_cli(args[1]))
    if args and args[0] == '--selftest':
        import selftest
        sys.exit(selftest.run(args[1] if len(args) > 1 else None))
    edit = args[:1] == ['--edit']               # так снимок присылает укладчик, кнопка «Править»
    if edit:
        args = args[1:]
    app = QApplication(sys.argv)
    app.setStyle('Fusion')
    app.setApplicationName(APP)
    link.tell()
    w = Window()
    w.show()
    if args and args[0] == '--shot':        # проверка сборки: открыть папку, сохранить снимок окна, выйти
        w.open_path(args[1])
        w.act['effects'].trigger()
        def shot_video():                   # видео снимаем с экрана на ходу: grab() его картинку не видит
            if w.video and not w.video_error and w.video_frames > 12:
                g = w.geometry()
                w.screen().grabWindow(0, g.x(), g.y(), g.width(), g.height()).save(args[2])
                kadr = w.video_view.videoSink().videoFrame().toImage()      # сам кадр, как его отдал проигрыватель
                app.exit(0 if kadr.save(args[2][:-4] + '_kadr.png') else 1)
        poll = QTimer(w)
        poll.timeout.connect(shot_video)
        poll.start(200)
        QTimer.singleShot(4000, lambda: (w.grab().save(args[2]), app.exit(0 if w.base is not None else 1)))
        sys.exit(app.exec())
    start = args[0] if args else w.settings.value('folder', '')
    if start and os.path.exists(start):
        if os.path.isdir(start) and w.settings.value('tiles') == 'true':
            w.show_tiles(True)
        w.open_path(start)
        if edit and w.base is not None:
            w.act['edit'].trigger()
    sys.exit(app.exec())


if __name__ == '__main__':
    main()
