#!/usr/bin/env python3
"""Génère les icônes PWA de Faaroa sans dépendance externe (PNG pur Python).

Dessin : carré arrondi bleu océan (#073d49) + une pirogue à voile turquoise.
Anti-aliasing par supersampling x4.
"""
import struct, zlib, math, os

OCEAN = (7, 61, 73)
GLYPH = (127, 227, 214)
SS = 4  # supersampling


def rounded_rect_contains(x, y, w, h, r):
    """x,y en coordonnées unitaires [0,1]."""
    if x < 0 or y < 0 or x > w or y > h:
        return False
    cx = min(max(x, r), w - r)
    cy = min(max(y, r), h - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def _tri(x, y, a, b, c):
    def side(p, q, r):
        return (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1])
    d1, d2, d3 = side((x, y), a, b), side((x, y), b, c), side((x, y), c, a)
    neg = d1 < 0 or d2 < 0 or d3 < 0
    pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (neg and pos)


def _box(x, y, x0, y0, x1, y1):
    return x0 <= x <= x1 and y0 <= y <= y1


def vaka(x, y, scale=1.0, cx=0.5, cy=0.5):
    """Pirogue à voile (mât + grand-voile + foc + coque), en coordonnées unitaires."""
    lx = (x - cx) / scale + 0.5
    ly = (y - cy) / scale + 0.5
    mast = _box(lx, ly, 0.465, 0.20, 0.505, 0.745)
    main = _tri(lx, ly, (0.515, 0.225), (0.805, 0.705), (0.515, 0.705))
    jib = _tri(lx, ly, (0.435, 0.345), (0.435, 0.705), (0.225, 0.705))
    hull = _tri(lx, ly, (0.215, 0.765), (0.795, 0.765), (0.655, 0.845)) and ly >= 0.765
    hull_b = _tri(lx, ly, (0.215, 0.765), (0.655, 0.845), (0.345, 0.845)) and ly >= 0.765
    return mast or main or jib or hull or hull_b


def render(size, maskable=False):
    W = size * SS
    rows = []
    bg_r = 0.0 if maskable else 0.22
    scale = 0.78 if maskable else 1.0
    for py in range(W):
        row = bytearray()
        y = (py + 0.5) / W
        for px in range(W):
            x = (px + 0.5) / W
            in_bg = rounded_rect_contains(x, y, 1.0, 1.0, bg_r) if bg_r else True
            if in_bg:
                c = GLYPH if vaka(x, y, scale) else OCEAN
            else:
                c = (0, 0, 0, 0)
            row.extend(c if len(c) == 4 else (c[0], c[1], c[2], 255))
        rows.append(bytes(row))
    # downscale SS x SS -> 1, moyenne alpha-aware
    out = []
    for oy in range(size):
        line = bytearray()
        for ox in range(size):
            rs = gs = bs = as_ = 0
            for dy in range(SS):
                src = rows[oy * SS + dy]
                for dx in range(SS):
                    i = (ox * SS + dx) * 4
                    a = src[i + 3]
                    rs += src[i] * a
                    gs += src[i + 1] * a
                    bs += src[i + 2] * a
                    as_ += a
            n = SS * SS
            if as_ == 0:
                line.extend((0, 0, 0, 0))
            else:
                line.extend((rs // as_, gs // as_, bs // as_, as_ // n))
        out.append(bytes(line))
    return out


def write_png(path, size, pixels):
    raw = b"".join(b"\x00" + r for r in pixels)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)
    print(f"{path} ({size}x{size}, {len(png)} octets)")


here = os.path.dirname(os.path.abspath(__file__))
out = os.path.dirname(here)
for name, size, mask in [
    ("icon-192.png", 192, False),
    ("icon-512.png", 512, False),
    ("icon-maskable-512.png", 512, True),
    ("apple-touch-icon.png", 180, True),
    ("favicon-32.png", 32, False),
]:
    write_png(os.path.join(out, name), size, render(size, mask))
