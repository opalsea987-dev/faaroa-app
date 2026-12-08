#!/usr/bin/env python3
"""Génère les icônes PWA de Faaroa sans dépendance externe (PNG pur Python).

Dessin : carré arrondi sarcelle (#0d6b6b) + un « F » blanc.
Anti-aliasing par supersampling x4.
"""
import struct, zlib, math, os

TEAL = (13, 107, 107)
WHITE = (255, 255, 255)
SS = 4  # supersampling


def rounded_rect_contains(x, y, w, h, r):
    """x,y en coordonnées unitaires [0,1]."""
    if x < 0 or y < 0 or x > w or y > h:
        return False
    cx = min(max(x, r), w - r)
    cy = min(max(y, r), h - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def letter_f(x, y, scale=1.0, cx=0.5, cy=0.5):
    """« F » défini en coordonnées unitaires, recentré et mis à l'échelle."""
    # coordonnées locales dans une boîte 0..1
    lx = (x - cx) / scale + 0.5
    ly = (y - cy) / scale + 0.5
    stem = 0.30 <= lx <= 0.41 and 0.22 <= ly <= 0.78
    top = 0.30 <= lx <= 0.70 and 0.22 <= ly <= 0.34
    mid = 0.30 <= lx <= 0.63 and 0.45 <= ly <= 0.57
    return stem or top or mid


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
                c = WHITE if letter_f(x, y, scale) else TEAL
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
