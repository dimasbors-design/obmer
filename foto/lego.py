"""Картина из кубиков: подбор цветов, раскладка деталей и рисунок (без окон)."""
from collections import Counter

import numpy as np
from PIL import Image, ImageOps

# Цвета кубиков: название, цвет, отмечен ли сразу в окне «Собрать из кубиков».
# Чтобы поменять набор, достаточно поправить этот список. Оттенки приблизительные.
COLORS = [
    ('Белый', (244, 244, 244), True), ('Светло-серый', (160, 165, 169), True),
    ('Тёмно-серый', (108, 110, 104), True), ('Чёрный', (27, 42, 52), True),
    ('Бежевый', (228, 205, 158), True), ('Коричневый', (88, 57, 39), True),
    ('Жёлтый', (242, 205, 55), True), ('Оранжевый', (254, 138, 24), True),
    ('Красный', (201, 26, 9), True), ('Синий', (0, 85, 191), True), ('Зелёный', (35, 120, 65), True),
    ('Телесный', (246, 215, 179), False), ('Тёмно-телесный', (208, 145, 104), False),
    ('Тёмно-бежевый', (149, 138, 115), False), ('Тёмно-красный', (114, 14, 15), False),
    ('Розовый', (228, 173, 200), False), ('Тёмно-синий', (10, 52, 99), False),
    ('Голубой', (54, 174, 191), False), ('Салатовый', (187, 233, 11), False),
]
RGB = {name: rgb for name, rgb, _ in COLORS}
SIZES = [(2, 4), (2, 3), (2, 2), (1, 4), (1, 3), (1, 2), (1, 1)]     # от больших деталей к маленьким
PART = 16               # схема делится на части 16×16 точек, детали не переходят из части в часть
STUD_CM = 0.8           # расстояние между точками кубика


def size_name(h, w):
    return '%d×%d' % (min(h, w), max(h, w))


def _lab(rgb):
    a = np.asarray(rgb, dtype=np.float64) / 255
    a = np.where(a > 0.04045, ((a + 0.055) / 1.055) ** 2.4, a / 12.92)
    m = np.array([[.4124, .2126, .0193], [.3576, .7152, .1192], [.1805, .0722, .9505]])
    x = a @ m / np.array([.9505, 1, 1.089])
    f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def grid(rgb, cols, rows, names, by_light=False):
    """Снимок -> таблица номеров цветов из names. by_light: подбирать только по светлоте."""
    small = ImageOps.autocontrast(rgb.resize((cols, rows), Image.BOX), cutoff=1)
    a, pal = _lab(small), _lab([RGB[n] for n in names])
    if by_light:
        light, lo, hi = a[..., 0], pal[:, 0].min(), pal[:, 0].max()
        light = lo + (light - light.min()) / max(1e-6, light.max() - light.min()) * (hi - lo)
        dist = (light[..., None] - pal[:, 0]) ** 2
    else:
        dist = ((a[:, :, None] - pal) ** 2).sum(-1)
    g = dist.argmin(-1)
    for _ in range(2):          # одиночная точка берёт цвет соседа: меньше деталей 1×1
        h = g.copy()
        for y in range(rows):
            for x in range(cols):
                near = {int(g[j, i]) for j, i in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1))
                        if 0 <= j < rows and 0 <= i < cols}
                if near and g[y, x] not in near:
                    h[y, x] = min(near, key=lambda c: dist[y, x, c])
        g = h
    return g


def pack(g):
    """Разложить поле на детали: список (ряд, столбец, высота, ширина, номер цвета)."""
    rows, cols = g.shape
    cells = g.tolist()
    free = [[True] * cols for _ in range(rows)]
    out = []
    for size in SIZES:
        for h, w in dict.fromkeys((size, size[::-1])):
            for y in range(rows - h + 1):
                if y % PART + h > PART:
                    continue
                for x in range(cols - w + 1):
                    if x % PART + w > PART:
                        continue
                    c = cells[y][x]
                    area = [(j, i) for j in range(y, y + h) for i in range(x, x + w)]
                    if all(free[j][i] and cells[j][i] == c for j, i in area):
                        for j, i in area:
                            free[j][i] = False
                        out.append((y, x, h, w, c))
    return sorted(out)


def count(bricks):
    """Сколько нужно деталей: {(номер цвета, '2×4'): штук}."""
    return Counter((c, size_name(h, w)) for _, _, h, w, c in bricks)


def draw(g, bricks, names, cell):
    """Нарисовать картину: cell — точек экрана на одну точку кубика."""
    rows, cols = g.shape
    a = np.array([RGB[n] for n in names], dtype=np.float32)[g].repeat(cell, 0).repeat(cell, 1)
    yy, xx = (np.mgrid[0:cell, 0:cell] + 0.5) / cell - 0.5
    r = np.hypot(yy, xx)
    edge = 1.0 / cell
    stud = np.clip((0.31 - r) / edge + 0.5, 0, 1)
    shadow = np.clip((0.33 - np.hypot(yy - 0.06, xx - 0.06)) / edge + 0.5, 0, 1) * (1 - stud)
    a *= np.tile(1 - 0.28 * shadow, (rows, cols))[..., None]
    a += np.tile(16 * stud, (rows, cols))[..., None]
    for y, x, h, w, _ in bricks:                    # тёмный край детали снизу и справа
        a[(y + h) * cell - 1, x * cell:(x + w) * cell] *= 0.62
        a[y * cell:(y + h) * cell, (x + w) * cell - 1] *= 0.62
    return Image.fromarray(np.clip(a, 0, 255).astype('uint8'))


def picture(rgb):
    """Эффект «Лего»: весь снимок из кубиков всех цветов, размер снимка не меняется."""
    side = max(rgb.size)
    n = min(72, max(8, side // 8))                  # точек по длинной стороне
    cols, rows = (max(1, round(s * n / side)) for s in rgb.size)
    names = list(RGB)
    g = grid(rgb, cols, rows, names)
    cell = min(32, max(4, round(side / n)))
    return draw(g, pack(g), names, cell).resize(rgb.size, Image.LANCZOS)
