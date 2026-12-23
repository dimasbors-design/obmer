"""Удаление, перенос и возврат файлов. Удаление только в Корзину Windows; если у диска её нет
(сеть, флешка), файл уходит в папку «_Корзина ФОТО-укладчика», как в «Чистке PiCi»."""
import datetime
import os
import re
import shutil
import struct
import sys

BIN = '_Корзина ФОТО-укладчика'
WIN = sys.platform == 'win32'


def free_path(path):
    """Свободное имя: «имя.jpg», «имя (2).jpg»…"""
    stem, ext = os.path.splitext(path)
    out, n = path, 2
    while os.path.lexists(out):
        out = '%s (%d)%s' % (stem, n, ext)
        n += 1
    return out


def relocate(src, dst):
    """Перенести файл, в том числе на другой диск. Исходный убирается, только когда копия готова."""
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if os.path.lexists(dst):
        raise FileExistsError('такой файл уже есть: %s' % dst)
    try:
        os.rename(src, dst)
        return
    except FileNotFoundError:
        raise
    except OSError:
        if os.stat(src).st_dev == os.stat(os.path.dirname(dst)).st_dev:
            raise
    part = dst + '.часть'
    try:
        shutil.copy2(src, part)
        if os.path.getsize(part) != os.path.getsize(src):
            raise OSError('файл скопировался не целиком')
        os.rename(part, dst)
    except BaseException:
        if os.path.exists(part):
            os.remove(part)
        raise
    try:
        os.remove(src)
    except OSError:                     # исходный занят другой программой: двух копий не оставляем
        os.remove(dst)
        raise


def move(src, folder):
    """Перенести файл в папку. Возвращает новый путь."""
    if os.path.normcase(os.path.abspath(os.path.dirname(src))) == os.path.normcase(os.path.abspath(folder)):
        raise OSError('файл уже лежит в этой папке')
    dst = free_path(os.path.join(folder, os.path.basename(src)))
    relocate(src, dst)
    return dst


def trash(path, root):
    """Удалить с возможностью вернуть. Возвращает, где файл теперь: '' — в Корзине Windows, иначе путь."""
    if not os.path.lexists(path):
        raise FileNotFoundError('файла уже нет: %s' % path)
    if WIN and _has_bin(path):
        _shell_delete(path)
        if os.path.lexists(path):
            raise OSError('файл остался на месте')
        return ''
    root = os.path.abspath(root)
    try:
        inside = os.path.normcase(os.path.commonpath([root, os.path.abspath(path)])) == os.path.normcase(root)
    except ValueError:                  # другой диск
        inside = False
    if not inside:
        root = os.path.dirname(os.path.abspath(path))
    dst = free_path(os.path.join(root, BIN, datetime.date.today().isoformat(), os.path.relpath(path, root)))
    relocate(path, dst)
    return dst


def restore(path, where):
    """Вернуть удалённый файл на прежнее место."""
    if os.path.lexists(path):
        raise FileExistsError('на этом месте уже есть файл: %s' % path)
    if where:
        relocate(where, path)
    else:
        _from_bin(path)


# ---------- Корзина Windows ----------
def parse_bin_info(b):
    """Файл $I из Корзины: возвращает прежний путь удалённого файла или None."""
    if len(b) < 28:
        return None
    version = struct.unpack_from('<Q', b)[0]
    if version == 1:                    # Windows Vista – 8.1: имя фиксированной длины
        raw = b[24:24 + 520]
    elif version == 2:                  # Windows 10 и новее: перед путём его длина
        n = struct.unpack_from('<I', b, 24)[0] * 2
        if n <= 0 or 28 + n > len(b):
            return None
        raw = b[28:28 + n]
    else:
        return None
    return raw[:len(raw) // 2 * 2].decode('utf-16-le', 'replace').split('\0')[0] or None


def restore_from(folder, path):
    """Найти в папке корзины самый свежий файл, удалённый с этого места, и вернуть его."""
    want = os.path.normcase(_long(path))
    infos = []
    for e in os.scandir(folder):
        if e.name[:2].upper() == '$I':
            infos.append((e.stat().st_mtime_ns, e.name))
    for _, name in sorted(infos, reverse=True):
        info = os.path.join(folder, name)
        try:
            with open(info, 'rb') as f:
                orig = parse_bin_info(f.read())
        except OSError:
            continue
        if orig and os.path.normcase(_long(orig)) == want:
            relocate(os.path.join(folder, '$R' + name[2:]), path)
            try:
                os.remove(info)
            except OSError:
                pass
            return
    raise FileNotFoundError('в Корзине не найден: %s' % os.path.basename(path))


def _long(path):
    """Короткие имена папок (RUNNER~1) разворачиваются: в Корзине путь записан полностью."""
    if not WIN or not re.search(r'~\d', path):
        return path
    import ctypes
    buf = ctypes.create_unicode_buffer(32768)
    n = ctypes.windll.kernel32.GetLongPathNameW(os.path.dirname(path), buf, len(buf))
    return os.path.join(buf.value, os.path.basename(path)) if n else path


def _volume(path):
    import ctypes
    buf = ctypes.create_unicode_buffer(1024)
    if ctypes.windll.kernel32.GetVolumePathNameW(path, buf, len(buf)):
        return buf.value
    return os.path.splitdrive(path)[0] + '\\'


def _has_bin(path):
    import ctypes
    return ctypes.windll.kernel32.GetDriveTypeW(_volume(path)) == 3        # обычный диск


def _shell_delete(path):
    import ctypes
    from ctypes import wintypes

    class Op(ctypes.Structure):
        _fields_ = [('hwnd', wintypes.HWND), ('wFunc', wintypes.UINT), ('pFrom', wintypes.LPCWSTR),
                    ('pTo', wintypes.LPCWSTR), ('fFlags', wintypes.WORD), ('aborted', wintypes.BOOL),
                    ('maps', ctypes.c_void_p), ('title', wintypes.LPCWSTR)]

    # без вопросов и окон, в Корзину; если файл в неё не влезает, Windows предупредит, а не сотрёт молча
    flags = 0x0004 | 0x0010 | 0x0040 | 0x0400 | 0x4000
    names = ctypes.create_unicode_buffer(os.path.abspath(path) + '\0')      # два нуля в конце обязательны
    op = Op(None, 3, ctypes.cast(names, wintypes.LPCWSTR), None, flags, False, None, None)
    fn = ctypes.windll.shell32.SHFileOperationW
    fn.argtypes, fn.restype = [ctypes.POINTER(Op)], ctypes.c_int
    code = fn(ctypes.byref(op))
    if code:
        raise OSError('Корзина отказала, код %d' % code)
    if op.aborted:
        raise OSError('отменено')


def _sid():
    """Метка пользователя Windows: так называется его папка в Корзине."""
    import ctypes
    from ctypes import wintypes
    adv, ker = ctypes.WinDLL('advapi32', use_last_error=True), ctypes.WinDLL('kernel32', use_last_error=True)
    ker.GetCurrentProcess.restype = wintypes.HANDLE
    adv.OpenProcessToken.argtypes = [wintypes.HANDLE, wintypes.DWORD, ctypes.POINTER(wintypes.HANDLE)]
    adv.GetTokenInformation.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD,
                                        ctypes.POINTER(wintypes.DWORD)]
    adv.ConvertSidToStringSidW.argtypes = [ctypes.c_void_p, ctypes.POINTER(wintypes.LPWSTR)]
    ker.CloseHandle.argtypes = [wintypes.HANDLE]
    ker.LocalFree.argtypes = [ctypes.c_void_p]
    token = wintypes.HANDLE()
    if not adv.OpenProcessToken(ker.GetCurrentProcess(), 8, ctypes.byref(token)):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        size = wintypes.DWORD()
        adv.GetTokenInformation(token, 1, None, 0, ctypes.byref(size))
        buf = ctypes.create_string_buffer(size.value)
        if not adv.GetTokenInformation(token, 1, buf, size, ctypes.byref(size)):
            raise ctypes.WinError(ctypes.get_last_error())
        text = wintypes.LPWSTR()
        if not adv.ConvertSidToStringSidW(ctypes.cast(buf, ctypes.POINTER(ctypes.c_void_p))[0], ctypes.byref(text)):
            raise ctypes.WinError(ctypes.get_last_error())
        out = text.value
        ker.LocalFree(ctypes.cast(text, ctypes.c_void_p))
        return out
    finally:
        ker.CloseHandle(token)


def _from_bin(path):
    restore_from(os.path.join(_volume(path), '$Recycle.Bin', _sid()), path)
