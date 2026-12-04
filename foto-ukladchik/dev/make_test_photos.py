import os, shutil, struct, time, subprocess
from PIL import Image, ImageFilter, ImageEnhance
P='/mnt/project-files/ScrapMechanic-AiBo/previews/'
T='/tmp/fu/t'; shutil.rmtree(T, ignore_errors=True)
A=T+'/archive'; S=T+'/source'
def mk(path, src, dt=None, size=None, blur=0, dark=0, shift=0, q=90, model='Phone X', subsec=None, orient=None):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im=Image.open(P+src).convert('RGB')
    if shift: im=im.crop((shift,0,im.width,im.height)).resize(im.size)
    if size: im=im.resize(size)
    if blur: im=im.filter(ImageFilter.GaussianBlur(blur))
    if dark: im=ImageEnhance.Brightness(im).enhance(dark)
    ex=Image.Exif()
    if dt:
        ex[0x0110]=model
        ex.get_ifd(0x8769)[0x9003]=dt
        if subsec: ex.get_ifd(0x8769)[0x9291]=subsec
    if orient: ex[0x0112]=orient
    if path.endswith('.png'): im.save(path)
    else: im.save(path, 'JPEG', quality=q, exif=ex)
mk(A+'/Акробатика/2011/02/a1.jpg','botanichka_266.png','2011:02:10 10:00:00')
open(A+'/Акробатика/2011/02/a1.jpg.xmp','w').write('<x/>')
mk(A+'/Акробатика/b.jpg','car_screen_258.png','2012:05:03 12:00:00')
open(A+'/Акробатика/b.jpg.xmp','w').write('<x/>')
mk(A+'/Дача/c.jpg','signs_259.png','2019:07:12 18:22:10', size=(1600,900))
shutil.copy(A+'/Дача/c.jpg', A+'/Отпуск/c_copy.jpg') if os.makedirs(A+'/Отпуск',exist_ok=True) is None else None
mk(A+'/Отпуск/c_small.jpg','signs_259.png', None, size=(800,450), q=60)
for i,sh in enumerate([0,6,12]):
    mk(A+f'/Дача/burst{i+1}.jpg','tower_shield_263.png',f'2020:06:01 09:00:0{i}', shift=sh, size=(1600,900))
mk(A+'/Дача/blurry.jpg','flags_299.png','2020:06:02 10:00:00', size=(1600,900), blur=6)
mk(A+'/Дача/dark.jpg','colors_265.png','2020:06:03 10:00:00', dark=0.08)
mk(A+'/Дача/IMG_20190712_182210.jpg','lamp_on_helmet_281.png')
mk(A+'/Дача/noexif.png','solar_autopilot_269.png')
mk(A+'/Дача/rot.jpg','explorer_green_294.png','2018:03:03 03:03:03', orient=6)
os.utime(A+'/Дача/noexif.png',(time.mktime((2015,8,9,12,0,0,0,0,-1)),)*2)
# видео
os.makedirs(A+'/Видео',exist_ok=True)
subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','testsrc=size=160x120:rate=5','-t','1','-metadata','creation_time=2021-12-31T22:30:00Z','-y',A+'/Видео/v.mp4'],check=True)
shutil.copy(A+'/Видео/v.mp4', A+'/Видео/v_copy.mp4')
os.makedirs(A+'/.dtrash',exist_ok=True); shutil.copy(A+'/Дача/c.jpg',A+'/.dtrash/c.jpg')
open(A+'/digikam4.db','w').write('db')
# первоисточник
os.makedirs(S+'/Акробатика',exist_ok=True)
shutil.copy(A+'/Акробатика/2011/02/a1.jpg', S+'/Акробатика/a1.jpg')
mk(S+'/Акробатика/new1.jpg','aistore_prof_ink_310.png','2013:04:05 06:07:08')
mk(S+'/НовоеСобытие/n.jpg','eng_build_left_301.png','2022:01:15 10:00:00')
os.makedirs(S+'/Разное',exist_ok=True); shutil.copy(S+'/Акробатика/new1.jpg', S+'/Разное/new1_copy.jpg')
# тот же снимок, но метки изменены (имитация digiKam, записавшего метки в архивный файл)
mk(S+'/Акробатика/b_orig.jpg','car_screen_258.png','2012:05:03 12:00:00')
mk(S+'/nodate.png','solar_autopilot_269.png')
print('ok')
