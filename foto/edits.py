"""Шаги правки: Ctrl+Z возвращает на один шаг. Без окон."""
import os
import shutil
import tempfile

from PIL import Image

KEEP_MB = 200       # столько прежних картинок держим в памяти, остальные ждут на диске


class _Held:
    """Картинка из истории: в памяти или, если картинок много, во временном файле."""

    def __init__(self, im):
        self.im, self.path = im, None
        self.bytes = im.width * im.height * 4            # Pillow и для RGB держит четыре байта на точку

    def spill(self, folder):
        self.path = os.path.join(folder, '%x.tif' % id(self))
        self.im.save(self.path, 'TIFF')             # без сжатия: быстро
        self.im = None

    def get(self):
        if self.im is None:
            with Image.open(self.path) as f:
                f.load()
                self.im = f.copy()
        return self.im


class Steps:
    def __init__(self, keep_mb=KEEP_MB):
        self.items = []             # [(ключ, название, состояние до шага)]
        self.keep = keep_mb * 1024 * 1024
        self.tmp = None

    def __len__(self):
        return len(self.items)

    def titles(self):
        return [t for _, t, _ in self.items]

    def add(self, key, title, state, orig):
        """Запомнить, что было до шага. Подряд идущие шаги с одним ключом (тот же ползунок) считаются одним."""
        if key and self.items and self.items[-1][0] == key:
            self.items[-1] = (key, title, self.items[-1][2])
            return
        state = dict(state)
        base = state['base']
        held = next((s['base'] for _, _, s in self.items if s['base'].im is base), None)
        state['base'] = held or _Held(base)
        self.items.append((key, title, state))
        self._limit(orig)

    def _limit(self, orig):
        held = {id(s['base']): s['base'] for _, _, s in self.items}.values()
        live = [h for h in held if h.im is not None and h.im is not orig]       # исходный снимок и так в памяти
        total = sum(h.bytes for h in live)
        for h in live[:-1]:                         # самую свежую не трогаем: к ней вернутся скорее всего
            if total <= self.keep:
                break
            try:
                if self.tmp is None:
                    self.tmp = tempfile.mkdtemp(prefix='foto-shagi-')
                h.spill(self.tmp)
            except OSError:                         # на диске нет места: оставляем в памяти
                break
            total -= h.bytes

    def before(self):
        """Состояние до последнего шага, без отмены."""
        return self.items[-1][2] if self.items else None

    def drop(self):
        self.items.pop()

    def back(self):
        """Отменить последний шаг: вернуть состояние, которое было до него."""
        state = dict(self.items.pop()[2])
        state['base'] = state['base'].get()
        return state

    def clear(self):
        self.items = []
        if self.tmp:
            shutil.rmtree(self.tmp, ignore_errors=True)
            self.tmp = None
