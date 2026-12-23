"""Кадр из видео для ленты и плитки. Видео открываются по одному, без звука, и сразу отпускаются."""
from PySide6.QtCore import QObject, Qt, QTimer, QUrl, Signal
from PySide6.QtGui import QImage
from PySide6.QtMultimedia import QMediaPlayer, QVideoSink

SIDE = 512              # кадр хватает и для крупной плитки
AT = 1000               # берём кадр на первой секунде: самый первый часто чёрный
LIMIT = 6000            # столько миллисекунд ждём одно видео


class Film(QObject):
    done = Signal(str, QImage)              # пустая картинка: кадр получить не удалось

    def __init__(self, parent=None):
        super().__init__(parent)
        self.player = QMediaPlayer(self)
        self.sink = QVideoSink(self)
        self.player.setVideoSink(self.sink)
        self.sink.videoFrameChanged.connect(self._frame)
        self.player.mediaStatusChanged.connect(self._status)
        self.player.errorOccurred.connect(lambda *_: self._finish())
        self.late = QTimer(self, singleShot=True, interval=LIMIT, timeout=self._finish)
        self.wanted = {}                    # кто просил -> какие видео ему видны
        self.bad = set()                    # из этих кадр не получить, второй раз не пробуем
        self.path = self.last = None
        self.at = 0

    def ask(self, who, paths):
        """Видео, которые сейчас видны. Прежняя просьба того же окна забывается."""
        self.wanted[who] = [p for p in paths if p not in self.bad]
        self._next()

    def _next(self):
        if self.path:
            return
        for paths in self.wanted.values():
            if paths:
                self.path, self.last = paths[0], None
                self.late.start()
                self.player.setSource(QUrl.fromLocalFile(self.path))
                return

    def _status(self, st):
        if self.path and st == QMediaPlayer.LoadedMedia and self.last is None:
            self.at = min(AT, self.player.duration() // 3)
            self.player.setPosition(self.at)
            self.player.pause()             # на паузе проигрыватель показывает кадр с этого места

    def _frame(self, frame):
        if self.path and frame.isValid():
            self.last = frame
            if frame.startTime() < 0 or frame.startTime() >= self.at * 600:     # микросекунды; до нужного места уже близко
                self._finish()

    def _finish(self):
        if not self.path:
            return
        path, frame, self.path, self.last = self.path, self.last, None, None
        self.late.stop()
        img = frame.toImage() if frame is not None else QImage()
        if img.isNull():
            self.bad.add(path)
        else:
            img = img.scaled(SIDE, SIDE, Qt.KeepAspectRatio, Qt.SmoothTransformation)
        for paths in self.wanted.values():
            if path in paths:
                paths.remove(path)
        QTimer.singleShot(0, lambda: self._pass(path, img))      # не из середины вызова самого проигрывателя

    def _pass(self, path, img):
        if not self.path:
            self.player.stop()
            self.player.setSource(QUrl())   # отпустить файл
        self.done.emit(path, img)
        self._next()

    def free(self):
        """Файл сейчас удалят или перенесут: отпустить его. Остальные видео дождутся следующей просьбы."""
        self.wanted.clear()
        self.path = self.last = None
        self.late.stop()
        self.player.stop()
        self.player.setSource(QUrl())
