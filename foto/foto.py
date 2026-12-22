"""Просмотр фото — программа для Windows: просмотр, листание, правка и эффекты.
Запуск: python foto.py [снимок или папка]"""
import os
import re
import shutil
import sys
import tempfile
import threading

from PIL import Image, ImageChops, ImageFilter
from PySide6.QtCore import (QDir, QModelIndex, QObject, QPointF, QProcess, QRectF, QRunnable, QSettings, QSize,
                            QStandardPaths, Qt, QThread, QThreadPool, QTimer, QUrl, Signal)
from PySide6.QtGui import QAction, QColor, QDesktopServices, QIcon, QImage, QPainter, QPixmap
from PySide6.QtWidgets import (QApplication, QComboBox, QFileDialog, QFileSystemModel, QFrame, QHBoxLayout,
                               QHeaderView, QInputDialog, QLabel, QLineEdit, QListView, QListWidget, QListWidgetItem, QMainWindow,
                               QMenu, QMessageBox, QProgressDialog, QPushButton, QSizePolicy, QSlider, QSplitter,
                               QStackedWidget, QToolBar, QToolButton, QTreeView, QVBoxLayout, QWidget,
                               QWidgetAction)

try:                                   # видео: если модуля нет, программа работает только с фото
    from PySide6.QtMultimedia import QAudioOutput, QMediaMetaData, QMediaPlayer
    from PySide6.QtMultimediaWidgets import QVideoWidget
    VIDEO = True
except Exception:
    VIDEO = False

import cutout
import loader
import ops
import scan
from canvas import Canvas
from dialogs import ButtonsDialog, CombineDialog, ConvertDialog, PlaceDialog, PuzzleDialog, free_name, qimage
from icons import TickBox, icon
from legodialog import LegoDialog

APP = 'Просмотр фото'
VERSION = '0.3'
MAX_THUMBS = 1500       # сколько миниатюр держать в памяти (около 35 МБ)

# кнопка: имя, надпись, подсказка, отмечаемая ли
TOOLS = [
    ('enhance', 'Улучшить', 'Улучшить снимок одним нажатием', False),
    ('color', 'Цвет', 'Яркость, контраст, цвет и резкость', True),
    ('effects', 'Эффекты', 'Рисунок карандашом, мультфильм и фильтры', True),
    ('cut', 'Предмет', 'Выделить предмет щелчком: вырезать, вставить в другой снимок, обработать отдельно', True),
    ('rotate', 'Повернуть', 'Повернуть по часовой стрелке (R)', False),
    ('rotate_left', 'Повернуть влево', 'Повернуть против часовой стрелки', False),
    ('flip', 'Отразить', 'Отразить слева направо', False),
    ('crop', 'Обрезать', 'Выделить область мышью и обрезать', True),
    ('combine', 'Совместить', 'Соединить с другим снимком: рядом, друг под другом или наложением', False),
    ('compare', 'Сравнить', 'Сравнить два снимка шторкой: было и стало', True),
    ('lens', 'Лупа', 'Увеличение под курсором (L)', True),
    ('pick', 'Пипетка', 'Узнать цвет точки', True),
    ('puzzle', 'Пазл', 'Разрезать снимок на кусочки и собрать', False),
    ('lego', 'Собрать из кубиков', 'Картина из лего: список деталей и схема сборки', False),
    ('info', 'Сведения', 'Сведения о снимке (I)', True),
    ('save', 'Сохранить копию', 'Сохранить правки отдельным файлом рядом с исходным (Ctrl+S)', False),
    ('undo', 'Отменить правки', 'Вернуть снимок как был', False),
    ('convert', 'В другой формат', 'Перевести в JPG, PNG, WebP и уменьшить для отправки', False),
    ('rename', 'Переименовать', 'Переименовать файл (F2)', False),
    ('delete', 'Удалить', 'Удалить файл в корзину (Delete)', False),
    ('slide', 'Слайд-шоу', 'Листать снимки автоматически', True),
    ('full', 'Во весь экран', 'Во весь экран (F11), выход — Esc', False),
]
DEFAULT_BAR = ['enhance', 'color', 'effects', 'cut', 'rotate', 'lens', 'info', 'save', 'delete']
CUT_HINT = ('Обведите предмет рамкой или щёлкните по нему: программа найдёт его границы. '
            'Ещё щелчок добавляет часть предмета, щелчок правой кнопкой убирает лишнее.')
SCOPES = ['Ко всему снимку', 'Только к предмету', 'Только к фону']
SORTS = ['Сначала новые', 'Сначала старые', 'По имени', 'По размеру файла']
SLIDERS = [('brightness', 'Яркость'), ('contrast', 'Контраст'), ('saturation', 'Насыщенность'),
           ('warmth', 'Теплее / холоднее'), ('sharpness', 'Резкость')]
KEYS_HELP = '''← →  листать снимки (или стрелки у краёв снимка)
Пробел  следующий снимок; на видео — пауза и пуск
Колесо мыши  приблизить и отдалить
Двойной щелчок  настоящий размер и обратно
L  лупа под курсором
R  повернуть
I  сведения о снимке
Ctrl+S  сохранить копию с правками
Ctrl+O  открыть снимок и всю его папку
F2  переименовать
Delete  удалить в корзину
F11  во весь экран
Esc  выйти из режима'''

STYLE = '''
QWidget { background: #18181b; color: #e4e4e7; font-size: 13px; }
QToolBar { background: #232327; border: 0; padding: 5px; spacing: 3px; }
QToolButton { padding: 6px 10px; border-radius: 6px; background: transparent; }
QToolButton:hover { background: #34343a; }
QToolButton:checked { background: #3b82f6; color: white; }
QToolButton::menu-indicator { image: none; }
QLineEdit, QComboBox { background: #2c2c31; border: 1px solid #3f3f46; border-radius: 6px; padding: 4px 8px; }
QComboBox QAbstractItemView { background: #2c2c31; selection-background-color: #3b82f6; }
QPushButton { background: #34343a; border: 0; border-radius: 6px; padding: 7px 12px; }
QPushButton:hover { background: #44444b; }
QPushButton:disabled { color: #71717a; }
QPushButton#primary { background: #3b82f6; color: white; }
QListWidget { background: #1f1f23; border: 0; outline: 0; }
QListWidget::item { border-radius: 4px; }
QListWidget::item:selected { background: #3b82f6; color: white; }
QMenu { background: #232327; border: 1px solid #3f3f46; }
QMenu::item { padding: 6px 24px; background: transparent; }
QMenu::item:selected { background: #3b82f6; }
QLabel#status, QLabel#zoom { background: #1f1f23; color: #a1a1aa; padding: 4px 10px; }
QFrame#side { background: #1f1f23; }
QFrame#folders, QTreeView { background: #1f1f23; border: 0; outline: 0; }
QFrame#folders QCheckBox { background: transparent; padding: 4px 2px; }
QTreeView::item { padding: 3px 2px; }
QTreeView::item:selected { background: #3b82f6; color: white; }
QSplitter::handle { background: #2c2c31; }
QFrame#side QLabel, QFrame#side QStackedWidget, QFrame#side QStackedWidget > QWidget { background: #1f1f23; }
QLabel#title { font-size: 15px; font-weight: bold; }
QCheckBox::indicator, QRadioButton::indicator { width: 14px; height: 14px; border: 1px solid #71717a; background: #2c2c31; }
QRadioButton::indicator { border-radius: 8px; }
QCheckBox::indicator { border-radius: 3px; }
QCheckBox::indicator:checked, QRadioButton::indicator:checked { background: #3b82f6; border-color: #93c5fd; }
QScrollBar:horizontal { height: 10px; background: #1f1f23; }
QScrollBar:vertical { width: 10px; background: #1f1f23; }
QScrollBar::handle { background: #52525b; border-radius: 4px; min-width: 30px; min-height: 30px; }
QScrollBar::handle:hover { background: #71717a; }
QScrollBar::add-line, QScrollBar::sub-line { width: 0; height: 0; }
QScrollBar::add-page, QScrollBar::sub-page { background: none; }
QToolTip { background: #2c2c31; color: #e4e4e7; border: 1px solid #3f3f46; }
'''


def natural(name):
    return [int(s) if s.isdigit() else s for s in re.split(r'(\d+)', name.lower())]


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
        self.blank = QPixmap(96, 64)
        self.blank.fill(QColor(44, 44, 49))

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
        self.status.setObjectName('status')
        self.status.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Fixed)
        self.zoom_label = QLabel(' ')
        self.zoom_label.setObjectName('zoom')

        self.side = self.build_side()
        self.side.hide()

        self.stack = QStackedWidget()          # поле снимка или видео
        self.stack.addWidget(self.canvas)
        self.video_icon = QIcon(self.video_tile())
        if VIDEO:
            self.stack.addWidget(self.build_video())
        mid = QHBoxLayout()
        mid.setContentsMargins(0, 0, 0, 0)
        mid.setSpacing(0)
        mid.addWidget(self.stack, 1)
        mid.addWidget(self.side)
        line = QHBoxLayout()
        line.setContentsMargins(0, 0, 0, 0)
        line.setSpacing(0)
        line.addWidget(self.status, 1)
        line.addWidget(self.zoom_label)
        self.status_row = QWidget()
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
        lay.addWidget(self.split, 1)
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
            a.setIcon(icon(tid))
            a.triggered.connect(getattr(self, 'do_' + tid))
            self.act[tid] = a
        self.act['lens'].setChecked(self.canvas.lens)
        self.folders_act = QAction(icon('folders'), 'Папки', self)
        self.folders_act.setToolTip('Показать или убрать папки слева')
        self.folders_act.setCheckable(True)
        self.folders_act.setChecked(self.settings.value('folders', 'true') == 'true')
        self.folders_act.toggled.connect(self.folders_toggled)
        self.folders.setVisible(self.folders_act.isChecked())
        self.bar = QToolBar()
        self.bar.setMovable(False)
        self.bar.setIconSize(QSize(20, 20))
        self.bar.setContextMenuPolicy(Qt.PreventContextMenu)
        self.addToolBar(self.bar)
        self.sort = QComboBox()
        self.sort.addItems(SORTS)
        self.sort.setCurrentIndex(int(self.settings.value('sort', 0)))
        self.sort.setToolTip('Порядок снимков')
        self.sort.currentIndexChanged.connect(self.sort_changed)
        self.search = QLineEdit()
        self.search.setPlaceholderText('Поиск по имени')
        self.search.setClearButtonEnabled(True)
        self.search.setFixedWidth(170)
        self.search.textChanged.connect(lambda *_: self.refill(self.path()))
        self.search.returnPressed.connect(self.canvas.setFocus)
        self.bar_fields = []                   # одни и те же на всё время: полосу собирают заново много раз
        for field in (self.sort, self.search):
            a = QWidgetAction(self)
            a.setDefaultWidget(field)
            self.bar_fields.append(a)
        self.build_bar()

        self.render_timer = QTimer(self, singleShot=True, timeout=self.render)
        self.thumb_timer = QTimer(self, singleShot=True, timeout=self.ask_thumbs)
        self.anim_timer = QTimer(self, singleShot=True, timeout=self.next_frame)
        self.slide_timer = QTimer(self, interval=3500, timeout=self.slide_tick)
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
        page = QWidget()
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
        row.addWidget(QLabel('Звук'))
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
        self.stack.setCurrentIndex(0)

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
        shown = self.settings.value('bar')
        self.shown = shown.split(',') if isinstance(shown, str) else DEFAULT_BAR
        self.bar_levels = []                   # (нужная ширина, с надписями ли, какие кнопки на виду)
        self.bar_now = None
        tools = [t[0] for t in TOOLS if t[0] in self.shown]
        self.bar_levels.append((self.fill_bar(True, tools), True, tools))
        while True:
            self.bar_levels.append((self.fill_bar(False, tools), False, tools))
            extra = [t for t in tools if t not in ('save', 'delete')]     # эти две уходят последними
            if not tools:
                break
            tools = [t for t in tools if t != (extra or tools)[-1]]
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
        self.bar.setToolButtonStyle(Qt.ToolButtonTextOnly if text else Qt.ToolButtonIconOnly)
        self.search.setFixedWidth(170 if text else 130)
        self.bar.addAction(self.folders_act)
        a = self.bar.addAction(icon('open'), 'Открыть')
        a.setToolTip('Выбрать снимок: вместе с ним откроются все снимки его папки (Ctrl+O)')
        a.triggered.connect(self.open_dialog)
        self.bar.addActions(self.bar_fields)
        gap = QWidget()
        gap.setSizePolicy(QSizePolicy.Expanding, QSizePolicy.Preferred)
        gap.setStyleSheet('background: transparent')
        self.bar.addWidget(gap)
        menu = QMenu(self)
        for tid, *_ in TOOLS:
            if tid in shown:
                self.bar.addAction(self.act[tid])
            else:
                menu.addAction(self.act[tid])
        menu.addSeparator()
        menu.addAction('Открыть папку целиком…', self.open_folder_dialog)
        menu.addAction('Какие кнопки показывать…', self.choose_buttons)
        menu.addAction('Клавиши', lambda: QMessageBox.information(self, 'Клавиши', KEYS_HELP))
        more = QToolButton()
        more.setText('Ещё ▾')
        more.setPopupMode(QToolButton.InstantPopup)
        more.setMenu(menu)
        self.bar.addWidget(more)
        for w in self.bar.findChildren(QWidget):
            w.ensurePolished()                 # без этого ширина считается без отступов
        self.bar.layout().invalidate()
        return self.bar.sizeHint().width()

    def choose_buttons(self):
        d = ButtonsDialog(self, TOOLS, self.shown)
        if d.exec():
            self.settings.setValue('bar', ','.join(d.choice()))
            self.build_bar()

    def update_actions(self):
        has = self.base is not None
        for tid, a in self.act.items():
            if tid in ('rename', 'delete', 'slide', 'info'):
                a.setEnabled(self.path() is not None)      # это работает и для видео
            elif tid not in ('lens', 'full'):
                a.setEnabled(has)
        dirty = self.dirty()
        self.act['save'].setEnabled(dirty)
        self.act['undo'].setEnabled(dirty)
        self.save_btn.setEnabled(dirty)
        self.undo_btn.setEnabled(dirty)
        for b in self.cut_btns:
            b.setEnabled(self.cut_mask is not None)
        self.scope_box.setEnabled(self.cut_mask is not None)

    # ---------- боковая панель ----------
    def build_side(self):
        side = QFrame()
        side.setObjectName('side')
        side.setFixedWidth(290)
        lay = QVBoxLayout(side)
        self.side_title = QLabel()
        self.side_title.setObjectName('title')
        lay.addWidget(self.side_title)
        self.pages = QStackedWidget()
        lay.addWidget(self.pages, 1)

        page = QWidget()                                  # сведения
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
        self.pages.addWidget(page)

        page = QWidget()                                  # цвет
        pl = QVBoxLayout(page)
        pl.setContentsMargins(0, 0, 0, 0)
        auto = QPushButton('Улучшить автоматически')
        auto.clicked.connect(self.do_enhance)
        pl.addWidget(auto)
        self.sliders = {}
        for key, text in SLIDERS:
            pl.addWidget(QLabel(text))
            s = QSlider(Qt.Horizontal)
            s.setRange(-100, 100)
            s.valueChanged.connect(lambda v, k=key: self.slider_moved(k, v))
            self.sliders[key] = s
            pl.addWidget(s)
        pl.addStretch()
        self.pages.addWidget(page)

        page = QWidget()                                  # эффекты
        pl = QVBoxLayout(page)
        pl.setContentsMargins(0, 0, 0, 0)
        self.fx_list = QListWidget()
        self.fx_list.setViewMode(QListView.IconMode)
        self.fx_list.setMovement(QListView.Static)
        self.fx_list.setResizeMode(QListView.Adjust)
        self.fx_list.setIconSize(QSize(112, 76))
        self.fx_list.setGridSize(QSize(126, 104))
        self.fx_list.setFocusPolicy(Qt.NoFocus)
        self.fx_list.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.fx_list.currentRowChanged.connect(self.fx_chosen)
        pl.addWidget(self.fx_list, 1)
        pl.addWidget(QLabel('Сила эффекта'))
        self.fx_power = QSlider(Qt.Horizontal)
        self.fx_power.setRange(10, 100)
        self.fx_power.setValue(100)
        self.fx_power.valueChanged.connect(lambda *_: self.render_timer.start(80))
        pl.addWidget(self.fx_power)
        self.pages.addWidget(page)

        page = QWidget()                                  # предмет
        pl = QVBoxLayout(page)
        pl.setContentsMargins(0, 0, 0, 0)
        hint = QLabel(CUT_HINT)
        hint.setWordWrap(True)
        pl.addWidget(hint)
        self.cut_btns = []
        for text, fn in (('Сбросить выделение', self.cut_reset), ('Оставить только предмет', self.cut_keep),
                         ('Размыть фон', self.cut_blur), ('Вставить в другой снимок…', self.cut_paste),
                         ('Копировать предмет', self.cut_copy), ('Сохранить предмет в файл', self.cut_save)):
            b = QPushButton(text)
            b.clicked.connect(fn)
            self.cut_btns.append(b)
            pl.addWidget(b)
        pl.addSpacing(8)
        pl.addWidget(QLabel('Цвет и эффекты применять:'))
        self.scope_box = QComboBox()
        self.scope_box.addItems(SCOPES)
        self.scope_box.currentIndexChanged.connect(self.scope_changed)
        pl.addWidget(self.scope_box)
        pl.addStretch()
        self.pages.addWidget(page)

        self.save_btn = QPushButton('Сохранить копию')
        self.save_btn.setObjectName('primary')
        self.save_btn.clicked.connect(self.do_save)
        self.undo_btn = QPushButton('Отменить правки')
        self.undo_btn.clicked.connect(self.do_undo)
        lay.addWidget(self.save_btn)
        lay.addWidget(self.undo_btn)
        return side

    def show_side(self, name, on):
        names = ['info', 'color', 'effects', 'cut']
        if on and name != 'cut' and self.canvas.mode == 'cut':
            self.set_mode('view')              # выделение остаётся, щелчки больше не ловим
        for n in names:
            self.act[n].setChecked(on and n == name)
        self.side.setVisible(on)
        if on:
            self.pages.setCurrentIndex(names.index(name))
            self.side_title.setText({'info': 'Сведения', 'color': 'Цвет и яркость', 'effects': 'Эффекты', 'cut': 'Предмет'}[name])
            self.save_btn.setVisible(name != 'info')
            self.undo_btn.setVisible(name != 'info')
            if name == 'info':
                self.fill_info()
            if name == 'effects':
                self.fill_effects()

    def fill_info(self):
        if not self.side.isVisible() or self.pages.currentIndex() != 0:
            return
        self.gps = None
        if self.base is None and not self.video:
            self.info_text.setText('')
            self.map_btn.hide()
            return
        if self.video:
            rows, _ = loader.info(self.video)
            size = self.player.metaData().value(QMediaMetaData.Resolution)
            if size and size.isValid():
                rows.append(('Разрешение', '%d × %d' % (size.width(), size.height())))
            if self.player.duration() > 0:
                rows.append(('Длительность', self.clock(self.player.duration())))
        else:
            rows, self.gps = loader.info(self.path(), self.orig.size)
        html = ''.join('<tr><td style="color:#a1a1aa;padding:3px 10px 3px 0">%s</td><td>%s</td></tr>'
                       % (a, str(b).replace('&', '&amp;').replace('<', '&lt;')) for a, b in rows)
        self.info_text.setText('<table>%s</table>' % html)
        self.map_btn.setVisible(self.gps is not None)

    def open_map(self):
        if self.gps:
            QDesktopServices.openUrl(QUrl('https://www.google.com/maps?q=%f,%f' % self.gps))

    def fill_effects(self):
        if not self.side.isVisible() or self.pages.currentIndex() != 2 or self.base is None:
            return
        small = ops.fit_side(self.base, 224)
        self.fx_list.blockSignals(True)
        self.fx_list.clear()
        names = ['Без эффекта'] + [n for n, _ in ops.EFFECTS]
        for n in names:
            im = small if n == 'Без эффекта' else ops.effect(small, n)
            pm = QPixmap.fromImage(qimage(im)).scaled(112, 76, Qt.KeepAspectRatioByExpanding, Qt.SmoothTransformation)
            pm = pm.copy((pm.width() - 112) // 2, (pm.height() - 76) // 2, 112, 76)
            self.fx_list.addItem(QListWidgetItem(QIcon(pm), n))
        self.fx_list.setCurrentRow(names.index(self.fx) if self.fx else 0)
        self.fx_list.blockSignals(False)

    # ---------- папка и список ----------
    def path(self):
        return self.view[self.idx] if 0 <= self.idx < len(self.view) else None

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
        if changed and self.sort.currentIndex() in (0, 1):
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
        self.meta[out] = (self.meta[src][0] if src in self.meta else loader.date_taken(out), os.path.getsize(out))

    def refill(self, select=None):
        """Собрать ленту заново: поиск и порядок. select — какой снимок показать."""
        current = self.path()
        q = self.search.text().strip().lower()
        files = [p for p in self.files if q in os.path.basename(p).lower()]
        mode = self.sort.currentIndex()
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
            it = QListWidgetItem(self.video_icon if loader.is_video(p) else self.thumbs.get(p) or QIcon(self.blank), '')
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
        if select and select == current and select in self.row_of and (self.base is not None or self.video):
            self.idx = self.row_of[select]          # тот же снимок: заново не читаем, правки целы
            self.select_row(self.idx)
            self.show_status()
        else:
            self.load(self.row_of.get(select, 0) if files else -1)

    def sort_changed(self, i):
        self.settings.setValue('sort', i)
        self.refill(self.path())

    def ask_thumbs(self):
        if not self.view:
            return
        first = self.strip.indexAt(self.strip.viewport().rect().adjusted(6, 6, 0, 0).topLeft()).row()
        last = self.strip.indexAt(self.strip.viewport().rect().adjusted(0, 6, -6, 0).topRight()).row()
        if first < 0:
            first = max(self.idx, 0)
        if last < 0:
            last = first + 20
        for row in range(max(0, first - 6), min(len(self.view), last + 24)):
            p = self.view[row]
            if p not in self.thumb_asked and not loader.is_video(p):
                self.thumb_asked.add(p)
                self.pool.start(ThumbJob(self.thumb_sig, self.gen, p))

    def thumb_done(self, gen, path, q):
        if gen != self.gen or q.isNull():
            return
        pm = QPixmap(96, 64)
        pm.fill(QColor(31, 31, 35))
        s = QPixmap.fromImage(q).scaled(96, 64, Qt.KeepAspectRatio, Qt.SmoothTransformation)
        p = QPainter(pm)
        p.drawPixmap((96 - s.width()) // 2, (64 - s.height()) // 2, s)
        p.end()
        self.thumbs[path] = QIcon(pm)
        if len(self.thumbs) > MAX_THUMBS:           # в огромной папке старые миниатюры убираем из памяти
            old = next(iter(self.thumbs))
            del self.thumbs[old]
            self.thumb_asked.discard(old)
            r = self.row_of.get(old)
            if r is not None and self.strip.item(r):
                self.strip.item(r).setIcon(QIcon(self.blank))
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
        if new != self.idx and self.leave_ok():
            self.load(new)

    # ---------- показ снимка ----------
    def load(self, idx):
        self.anim_timer.stop()
        self.set_mode('view')
        self.idx = idx
        self.orig = self.base = self.frames = None
        self.fx = None
        self.fx_cache = None
        self.cut_clear()
        self.cut_emb = None
        self.stop_sam()
        self.reset_sliders()
        if VIDEO:
            self.stop_video()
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
                frames = loader.load_frames(p)
                if frames:
                    self.frames = [(qimage(f), ms) for f, ms in frames]
                    self.orig = frames[0][0]
                else:
                    self.orig = loader.load_pil(p)
                self.base = self.orig
            except Exception as err:
                error = str(err) or err.__class__.__name__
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

    def next_frame(self):
        if not self.frames or self.dirty():
            return
        self.frame_i = (self.frame_i + 1) % len(self.frames)
        img, ms = self.frames[self.frame_i]
        self.canvas.set_image(img, keep=True)
        self.anim_timer.start(ms)

    def result(self):
        """Снимок со всеми правками в полном размере."""
        im = self.base
        if self.fx:
            c = self.fx_cache
            if not c or c[0] is not self.base or c[1] != self.fx:
                c = self.fx_cache = (self.base, self.fx, ops.effect(self.base, self.fx))
            power = self.fx_power.value()
            im = c[2]
            if power < 100:
                im = Image.blend(self.base.convert(im.mode), im, power / 100)
        im = ops.adjust(im, **self.adj)
        if self.scope and self.cut_mask is not None and im is not self.base:
            mask = self.cut_sel() if self.scope == 1 else ImageChops.invert(self.cut_sel())
            im = Image.composite(im.convert(self.base.mode), self.base, mask)
        return im

    def render(self, keep=True):
        if self.base is None:
            self.canvas.set_image(None)
            return
        if self.dirty():
            self.anim_timer.stop()
        QApplication.setOverrideCursor(Qt.WaitCursor)
        try:
            self.canvas.set_image(qimage(self.result()), keep)
        finally:
            QApplication.restoreOverrideCursor()
        self.show_status()
        self.update_actions()

    def dirty(self):
        return self.base is not None and (self.base is not self.orig or bool(self.fx) or any(self.adj.values()))

    def show_status(self):
        p = self.path()
        if not p or (self.base is None and not self.video):
            self.status.setText(self.folder or ' ')
            self.setWindowTitle(APP)
            self.zoom_label.setText(' ')
            return
        date, size = self.meta.get(p, (None, 0))
        parts = [os.path.basename(p)]
        if date:
            parts.append(loader.date_text(date))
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
        if self.scan and not self.scan.listed:
            parts.append('ищу остальные снимки…')
        elif self.scan_left:
            parts.append('дочитываю даты съёмки: %d' % self.scan_left)
        elif self.scan and self.scan.cut:
            parts.append('показаны первые %d' % scan.LIMIT)
        self.status.setText('   ·   '.join(parts))
        self.setWindowTitle('%s — %s' % (os.path.basename(p), APP))
        if not self.video:
            self.show_zoom()

    def show_zoom(self):
        if self.canvas.img and self.canvas.mode != 'pick':
            self.zoom_label.setText('%d %%' % round(self.canvas.scale * 100))

    def say(self, text):
        self.status.setText(text)

    # ---------- правки ----------
    def reset_sliders(self):
        self.adj = {k: 0 for k, _ in SLIDERS}
        for s in self.sliders.values():
            s.blockSignals(True)
            s.setValue(0)
            s.blockSignals(False)
        self.fx_power.blockSignals(True)
        self.fx_power.setValue(100)
        self.fx_power.blockSignals(False)

    def slider_moved(self, key, v):
        if self.base is None:
            return
        self.adj[key] = v
        self.render_timer.start(80)

    def fx_chosen(self, row):
        if self.base is None or row < 0:
            return
        self.fx = None if row == 0 else ops.EFFECTS[row - 1][0]
        self.render()

    def set_base(self, im, keep=False, keep_cut=False):
        self.base = im
        if not keep_cut:                    # снимок изменил форму: старое выделение к нему не подходит
            self.cut_clear()
        self.render(keep)
        self.fill_effects()

    def do_enhance(self, *_):
        if self.base is not None:
            self.set_base(ops.auto_enhance(self.base), keep=True, keep_cut=True)

    def do_rotate(self, *_):
        if self.base is not None:
            self.set_base(self.base.transpose(Image.ROTATE_270))

    def do_rotate_left(self, *_):
        if self.base is not None:
            self.set_base(self.base.transpose(Image.ROTATE_90))

    def do_flip(self, *_):
        if self.base is not None:
            self.set_base(self.base.transpose(Image.FLIP_LEFT_RIGHT), keep=True)

    def do_undo(self, *_):
        if self.base is None:
            return
        self.set_mode('view')
        self.base = self.orig
        self.fx = None
        self.cut_clear()
        self.reset_sliders()
        self.render(keep=False)
        self.fill_effects()
        if self.frames:
            self.anim_timer.start(self.frames[self.frame_i][1])

    def do_color(self, on):
        self.show_side('color', on)

    def do_effects(self, on):
        self.show_side('effects', on)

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
        if was_cut and mode != 'cut' and self.side.isVisible() and self.pages.currentIndex() == 3:
            self.show_side('cut', False)
        self.show_zoom()

    # ----- предмет: выделить щелчком, вырезать, вставить, обработать отдельно -----
    def do_cut(self, on):
        if on and not cutout.available():
            self.act['cut'].setChecked(False)
            QMessageBox.information(self, APP, 'В этой сборке программы нет нейросети для выделения предметов.')
            return
        self.set_mode('cut' if on else 'view')
        self.show_side('cut', on)
        if on:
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
        self.cut_points.append((x, y, label))
        self.cut_show()
        if self.ensure_embedding():
            self.cut_compute()

    def cut_boxed(self, x0, y0, x1, y1):
        if self.base is None:
            return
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

    def scope_changed(self, i):
        self.scope = i
        if self.base is not None:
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
            self.bake()
            self.set_mode('view')
            self.set_base(obj)

    def cut_blur(self):
        if self.cut_mask is None:
            return
        mask = self.cut_sel()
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
        self.fx = None
        self.reset_sliders()
        if stay:
            self.refill(out)
            self.say('Сохранено: %s' % os.path.basename(out))
        else:
            self.view.append(out)      # лента обновится при следующем открытии списка
            self.row_of[out] = len(self.view) - 1
            it = QListWidgetItem(QIcon(self.blank), '')
            it.setToolTip(os.path.basename(out))
            it.setSizeHint(QSize(104, 72))
            self.strip.blockSignals(True)
            self.strip.addItem(it)
            self.strip.blockSignals(False)
        return True

    def do_convert(self, *_):
        d = ConvertDialog(self, len(self.view))
        if not d.exec():
            return
        c = d.choice()
        cur = self.path()
        paths = [p for p in self.view if not loader.is_video(p)] if c['all'] else [cur]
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
                    im = self.result() if p == cur else loader.load_pil(p)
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
        src = self.path()
        if not src or not self.leave_ok():
            return
        stem, ext = os.path.splitext(os.path.basename(src))
        name, ok = QInputDialog.getText(self, 'Переименовать', 'Новое имя файла:', text=stem)
        if ok and VIDEO:
            self.stop_video()                  # отпустить файл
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
        self.files[self.files.index(src)] = dst
        self.meta[dst] = self.meta.pop(src)
        if src in self.thumbs:
            self.thumbs[dst] = self.thumbs.pop(src)
            self.thumb_asked.add(dst)
        self.refill(dst)

    def do_delete(self, *_):
        src = self.path()
        if not src:
            return
        box = QMessageBox(self)
        box.setWindowTitle(APP)
        box.setText('Удалить «%s» в корзину?' % os.path.basename(src))
        yes = box.addButton('Удалить', QMessageBox.DestructiveRole)
        box.addButton('Отмена', QMessageBox.RejectRole)
        box.exec()
        if box.clickedButton() is not yes:
            return
        try:
            from send2trash import send2trash
            if VIDEO:
                self.stop_video()              # отпустить файл
            send2trash(src)
        except Exception as err:
            QMessageBox.warning(self, APP, 'Не удалось удалить: %s' % err)
            return
        self.base = self.orig = None       # правки удалённого снимка не спрашиваем
        self.files.remove(src)
        self.meta.pop(src, None)
        nxt = self.view[self.idx + 1] if self.idx + 1 < len(self.view) else \
            (self.view[self.idx - 1] if self.idx > 0 else None)
        self.refill(nxt)

    # ----- показ -----
    def do_slide(self, on):
        if on:
            self.slide_timer.start()
        else:
            self.slide_timer.stop()

    def do_full(self, *_):
        full = not self.isFullScreen()
        self.bar.setVisible(not full)
        self.strip.setVisible(not full)
        self.status_row.setVisible(not full)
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
        if k == Qt.Key_Escape:
            if self.canvas.mode != 'view':
                self.set_mode('view')
                self.show_status()
            elif self.isFullScreen():
                self.do_full()
            elif self.act['slide'].isChecked():
                self.act['slide'].trigger()
        elif k in (Qt.Key_Return, Qt.Key_Enter) and self.canvas.mode == 'crop':
            self.apply_crop()
        elif k in (Qt.Key_Left, Qt.Key_PageUp, Qt.Key_Backspace):
            self.go(-1)
        elif k == Qt.Key_Space and self.video:
            self.toggle_play()
        elif k in (Qt.Key_Right, Qt.Key_PageDown, Qt.Key_Space):
            self.go(1)
        elif k == Qt.Key_Home:
            self.go(-len(self.view))
        elif k == Qt.Key_End:
            self.go(len(self.view))
        elif k == Qt.Key_Delete:
            self.do_delete()
        elif k == Qt.Key_F2:
            self.do_rename()
        elif k == Qt.Key_F11:
            self.do_full()
        elif k in (Qt.Key_Plus, Qt.Key_Equal):
            self.canvas.zoom_at(self.canvas.rect().center().toPointF(), 1.25)
        elif k == Qt.Key_Minus:
            self.canvas.zoom_at(self.canvas.rect().center().toPointF(), 0.8)
        elif k == Qt.Key_0:
            self.canvas.zoom_fit()
        elif k == Qt.Key_1:
            self.canvas.zoom_fit()
            self.canvas.zoom_actual()
        elif ctrl and letter('S'):
            self.do_save()
        elif ctrl and letter('O'):
            self.open_dialog()
        elif not ctrl and letter('R'):
            self.do_rotate()
        elif not ctrl and letter('L'):
            self.act['lens'].trigger()
        elif not ctrl and letter('I'):
            self.act['info'].trigger()
        else:
            super().keyPressEvent(e)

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
            self.pool.clear()
            self.pool.waitForDone(2000)
            e.accept()
        else:
            e.ignore()


def main():
    args = sys.argv[1:]
    if args and args[0] == '--sam-encode':      # отдельный процесс для нейросети, см. cutout.py
        sys.exit(cutout.encode_cli(args[1], args[2]))
    if args and args[0] == '--selftest':
        import selftest
        sys.exit(selftest.run(args[1] if len(args) > 1 else None))
    app = QApplication(sys.argv)
    app.setStyle('Fusion')
    app.setStyleSheet(STYLE)
    app.setApplicationName(APP)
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
        w.open_path(start)
    sys.exit(app.exec())


if __name__ == '__main__':
    main()
