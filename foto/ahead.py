"""Следующий снимок читается заранее, пока человек смотрит на этот: при листании он появляется сразу."""
import os
from concurrent.futures import ThreadPoolExecutor

import cutout
import loader

SPARE = 4       # сколько ещё таких же снимков должно помещаться в свободную память, чтобы читать заранее


def read(path):
    """(кадры анимации, None) или (None, снимок)."""
    frames = loader.load_frames(path)
    return frames, None if frames else loader.load_pil(path)


def stamp(path):
    st = os.stat(path)
    return st.st_mtime_ns, st.st_size


def fits(path):
    """Хватит ли памяти, чтобы держать ещё один снимок. Не узнали размер снимка: считаем, что он на 50 мегапикселей."""
    free = cutout.free_ram_mb()
    w, h = loader.dimensions(path) or (8000, 6250)
    return free is None or free > w * h * 4 / 2 ** 20 * (1 + SPARE)


class Ahead:
    def __init__(self):
        self.pool = ThreadPoolExecutor(1, 'ahead')
        self.path = self.job = self.stamp = None

    def start(self, path):
        if path == self.path:
            return
        self.drop()
        try:
            if loader.is_video(path) or not fits(path):
                return
            self.stamp = stamp(path)
        except OSError:
            return
        self.path, self.job = path, self.pool.submit(read, path)

    def take(self, path):
        """Прочитанный снимок или None. Если он ещё читается, дождаться: это быстрее, чем начинать сначала."""
        job, ours, was = self.job, self.path == path, self.stamp
        self.path = self.job = None
        if not job:
            return None
        if not ours:
            job.cancel()
            return None
        try:
            return job.result() if was == stamp(path) else None
        except Exception:               # ошибку покажет обычное чтение
            return None

    def drop(self):
        """Забыть снимок и отпустить файл."""
        job, self.path, self.job = self.job, None, None
        if job and not job.cancel():
            job.exception()             # дождаться конца чтения
