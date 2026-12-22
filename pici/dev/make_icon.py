# Иконка ФОТО-укладчика в стиле «Мастерской очистки»: оранжевая плитка, полосы, фото.
import sys
from PIL import Image, ImageDraw

S = 1024
im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
R = 150
d.rounded_rectangle((40, 40, S - 40, S - 40), R, fill=(26, 26, 26, 255))
d.rounded_rectangle((70, 70, S - 70, S - 70), R - 30, fill=(247, 148, 29, 255))

# полосы сверху
band = Image.new('RGBA', (S, S), (0, 0, 0, 0))
bd = ImageDraw.Draw(band)
for x in range(-S, 2 * S, 120):
    bd.polygon([(x, 70), (x + 60, 70), (x + 60 - 170, 240), (x - 170, 240)], fill=(27, 27, 27, 255))
mask = Image.new('L', (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle((70, 70, S - 70, S - 70), R - 30, fill=255)
strip = Image.new('L', (S, S), 0)
ImageDraw.Draw(strip).rectangle((0, 70, S, 240), fill=255)
from PIL import ImageChops
m = ImageChops.multiply(mask, strip)
yellow = Image.new('RGBA', (S, S), (242, 183, 5, 255))
im.paste(yellow, (0, 0), m)
im.paste(band, (0, 0), ImageChops.multiply(m, band.split()[3]))
d.rectangle((70, 236, S - 70, 252), fill=(27, 27, 27, 255))

# задняя фотография (стопка)
def photo(box, angle, inner):
    ph = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    pd = ImageDraw.Draw(ph)
    x0, y0, x1, y1 = box
    pd.rectangle((x0, y0, x1, y1), fill=(255, 255, 255, 255), outline=(27, 27, 27, 255), width=18)
    if inner:
        ix0, iy0, ix1, iy1 = x0 + 40, y0 + 40, x1 - 40, y1 - 90
        pd.rectangle((ix0, iy0, ix1, iy1), fill=(120, 190, 235, 255))
        pd.ellipse((ix1 - 150, iy0 + 40, ix1 - 60, iy0 + 130), fill=(255, 214, 10, 255))
        pd.polygon([(ix0, iy1), (ix0 + 170, iy0 + 140), (ix0 + 300, iy1)], fill=(46, 125, 50, 255))
        pd.polygon([(ix0 + 190, iy1), (ix0 + 350, iy0 + 90), (ix1, iy1 - 60), (ix1, iy1)], fill=(27, 94, 32, 255))
    return ph.rotate(angle, resample=Image.BICUBIC, center=((x0 + x1) / 2, (y0 + y1) / 2))

im.alpha_composite(photo((250, 330, 820, 800), 10, False))
im.alpha_composite(photo((200, 350, 770, 830), -6, True))

out = sys.argv[1] if len(sys.argv) > 1 else 'icon'
im.resize((256, 256), Image.LANCZOS).save(out + '.png')
im.save(out + '.ico', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
im.resize((64, 64), Image.LANCZOS).save(out + '-64.png')
