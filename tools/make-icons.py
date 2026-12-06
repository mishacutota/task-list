#!/usr/bin/env python3
"""Генерация PNG-иконок для PWA «Фокус» без внешних зависимостей.

Запуск:  python3 tools/make-icons.py
"""
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'icons')

COLOR_A = (124, 92, 255)   # #7c5cff
COLOR_B = (34, 211, 238)   # #22d3ee
CHECK = ((0.27, 0.53), (0.43, 0.70), (0.74, 0.32))


def render(size, maskable=False, ss=2, radius_ratio=0.235, check_scale=1.0, stroke=0.088):
    """RGBA-байты иконки size x size: градиент + галочка, с суперсэмплингом."""
    radius = 0.0 if maskable else size * radius_ratio
    radius_sq = radius * radius
    limit = size - radius
    half_sq = (size * stroke * check_scale / 2.0) ** 2

    def point(nx, ny):
        return (size * 0.5 + (nx - 0.5) * size * check_scale,
                size * 0.5 + (ny - 0.5) * size * check_scale)

    ax, ay = point(*CHECK[0])
    bx, by = point(*CHECK[1])
    cx, cy = point(*CHECK[2])

    v1x, v1y = bx - ax, by - ay
    l1 = v1x * v1x + v1y * v1y
    v2x, v2y = cx - bx, cy - by
    l2 = v2x * v2x + v2y * v2y

    ca0, ca1, ca2 = COLOR_A
    cb0, cb1, cb2 = COLOR_B
    da0, da1, da2 = cb0 - ca0, cb1 - ca1, cb2 - ca2

    offsets = [(i + 0.5) / ss for i in range(ss)]
    total = ss * ss
    double_size = 2.0 * size
    buf = bytearray(size * size * 4)

    for y in range(size):
        base = y * size * 4
        for x in range(size):
            r_acc = g_acc = b_acc = 0
            covered = 0
            for oy in offsets:
                py = y + oy
                for ox in offsets:
                    px = x + ox
                    if radius:
                        qx = px if px < radius else (limit if px > limit else px)
                        qy = py if py < radius else (limit if py > limit else py)
                        ddx = px - qx
                        ddy = py - qy
                        if ddx * ddx + ddy * ddy > radius_sq:
                            continue
                    covered += 1

                    wx = px - ax
                    wy = py - ay
                    s = (wx * v1x + wy * v1y) / l1
                    s = 0.0 if s < 0.0 else (1.0 if s > 1.0 else s)
                    dx = px - (ax + s * v1x)
                    dy = py - (ay + s * v1y)
                    if dx * dx + dy * dy <= half_sq:
                        r_acc += 255
                        g_acc += 255
                        b_acc += 255
                        continue

                    wx = px - bx
                    wy = py - by
                    s = (wx * v2x + wy * v2y) / l2
                    s = 0.0 if s < 0.0 else (1.0 if s > 1.0 else s)
                    dx = px - (bx + s * v2x)
                    dy = py - (by + s * v2y)
                    if dx * dx + dy * dy <= half_sq:
                        r_acc += 255
                        g_acc += 255
                        b_acc += 255
                        continue

                    t = (px + py) / double_size
                    r_acc += int(ca0 + da0 * t)
                    g_acc += int(ca1 + da1 * t)
                    b_acc += int(ca2 + da2 * t)

            if covered:
                i = base + x * 4
                buf[i] = r_acc // covered
                buf[i + 1] = g_acc // covered
                buf[i + 2] = b_acc // covered
                buf[i + 3] = (255 * covered) // total

    return bytes(buf)


def png_bytes(width, height, rgba):
    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw += rgba[y * stride:(y + 1) * stride]

    def chunk(kind, data):
        return (struct.pack('>I', len(data)) + kind + data
                + struct.pack('>I', zlib.crc32(kind + data) & 0xFFFFFFFF))

    header = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    return (b'\x89PNG\r\n\x1a\n'
            + chunk(b'IHDR', header)
            + chunk(b'IDAT', zlib.compress(bytes(raw), 9))
            + chunk(b'IEND', b''))


def save(name, size, **kwargs):
    os.makedirs(OUT_DIR, exist_ok=True)
    data = png_bytes(size, size, render(size, **kwargs))
    with open(os.path.join(OUT_DIR, name), 'wb') as handle:
        handle.write(data)
    print('  %-22s %4dx%-4d %6.1f КБ' % (name, size, size, len(data) / 1024.0), flush=True)


def main():
    print('Генерация иконок «Фокус»:', flush=True)
    save('icon-512.png', 512)
    save('maskable-512.png', 512, maskable=True, check_scale=0.66, stroke=0.10)
    save('icon-192.png', 192, ss=3)
    save('apple-touch-180.png', 180, maskable=True, check_scale=0.74, stroke=0.10, ss=3)
    save('favicon-32.png', 32, ss=5, radius_ratio=0.26)
    print('Готово. Файлы в', OUT_DIR, flush=True)


if __name__ == '__main__':
    main()
