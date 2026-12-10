#!/usr/bin/env python3
"""
scripts/make_icons.py — generate the PWA / Android launcher icon set.

Renders pure-Python (no external rasteriser) PNG icons: a dark rounded-square
ground, a golden four-point crown mark and four army-coloured quadrants that
echo the four-sided board. Outputs every size the manifest + Android project
refer to, plus maskable variants with the safe-zone padding Android needs.

usage: python3 scripts/make_icons.py
"""
import os
import struct
import zlib
import math

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets', 'icons')

BG_TOP = (27, 31, 35)
BG_BOT = (16, 18, 21)
GOLD = (240, 193, 75)
GOLD_DARK = (201, 154, 40)
ARMY = {
    'red': (198, 68, 62),
    'blue': (45, 127, 196),
    'green': (58, 150, 88),
    'yellow': (222, 173, 62),
}


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def rounded_rect(x, y, w, h, r):
    """Return a signed-ish mask function for a rounded rectangle."""
    def inside(px, py):
        if px < x or px > x + w or py < y or py > y + h:
            return False
        cx = min(max(px, x + r), x + w - r)
        cy = min(max(py, y + r), y + h - r)
        dx = px - cx
        dy = py - cy
        return dx * dx + dy * dy <= r * r or (x + r <= px <= x + w - r) or (y + r <= py <= y + h - r)
    return inside


def crown_mask(px, py, S, cx, cy, scale):
    """A five-point crown silhouette, drawn procedurally."""
    x = (px - cx) / scale
    y = (py - cy) / scale
    # crown body: wide base + three spikes, normalised to a ~1.6 wide shape
    if abs(x) > 0.86:
        return False
    # base band
    if -0.42 <= y <= 0.46 and abs(x) <= 0.86:
        # taper the very bottom
        if y > 0.28 + 0.18 * (1 - abs(x) / 0.86):
            return False
        return True
    # spikes
    for sx, h in ((-0.62, 0.72), (0.0, 0.98), (0.62, 0.72)):
        # triangle from base y=-0.42 up to (sx, -h)
        if y <= -0.42:
            t = (-0.42 - y) / (h - 0.42) if h > 0.42 else 0
            half = 0.30 * (1 - t * 0.82)
            # shift the spike centre with height for a slight flare
            if abs(x - sx * (1 - t * 0.10)) <= half and t <= 1.0:
                return True
    return False


def render(size, pad=0.14, maskable=False):
    S = size
    rows = []
    cx = cy = S / 2
    # maskable icons must keep art inside a 80% safe circle
    art_scale = S * (0.235 if maskable else 0.285)
    radius = S * (0.0 if maskable else 0.22)
    inner = rounded_rect(0, 0, S - 1, S - 1, radius)

    for yy in range(S):
        row = bytearray()
        for xx in range(S):
            px, py = xx + 0.5, yy + 0.5
            if not maskable and not inner(px, py):
                row += bytes((0, 0, 0, 0))
                continue
            # vertical gradient ground
            t = py / S
            col = lerp(BG_TOP, BG_BOT, t)
            # soft radial highlight behind the crown
            d = math.hypot(px - cx, py - cy) / (S * 0.62)
            if d < 1:
                col = lerp(col, (52, 60, 66), 0.42 * (1 - d) ** 2)

            # four army colours as a thin ring around the mark (the four sides
            # of the board), brightest at the diagonals so the quadrants read.
            ang = math.atan2(py - cy, px - cx)
            dist = math.hypot(px - cx, py - cy)
            ring_r = S * (0.385 if maskable else 0.415)
            band = S * 0.022
            if abs(dist - ring_r) < band:
                q = int(((ang + math.pi / 4) / (math.pi / 2))) % 4
                order = ('green', 'red', 'blue', 'yellow')
                col = lerp((26, 29, 33), ARMY[order[q]], 0.92)

            # crown (kept clear of the ring)
            if crown_mask(px, py, S, cx, cy - S * 0.012, art_scale):
                edge = crown_mask(px, py - S * 0.010, S, cx, cy - S * 0.012, art_scale * 1.04) and \
                       not crown_mask(px, py - S * 0.020, S, cx, cy - S * 0.012, art_scale * 0.99)
                hi = 1 - (py - (cy - art_scale * 0.9)) / (art_scale * 1.6)
                col = GOLD_DARK if edge else lerp(GOLD, (255, 238, 186), max(0.0, min(0.55, hi * 0.55)))

            row += bytes((col[0], col[1], col[2], 255))
        rows.append(bytes(row))
    return write_png(rows, S, S)


def write_png(rows, w, h):
    raw = b''.join(b'\x00' + r for r in rows)

    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)

    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) +
            chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def main():
    os.makedirs(OUT, exist_ok=True)
    targets = [
        ('icon-192.png', 192, 0.14, False),
        ('icon-512.png', 512, 0.14, False),
        ('icon-180.png', 180, 0.14, False),
        ('icon-maskable-192.png', 192, 0.0, True),
        ('icon-maskable-512.png', 512, 0.0, True),
    ]
    for name, size, pad, maskable in targets:
        data = render(size, pad, maskable)
        with open(os.path.join(OUT, name), 'wb') as f:
            f.write(data)
        print('wrote', name, len(data), 'bytes')


if __name__ == '__main__':
    main()
