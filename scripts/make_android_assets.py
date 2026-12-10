#!/usr/bin/env python3
"""
scripts/make_android_assets.py — launcher icons + splash screens for the
Capacitor Android shell (android-pwa/).

Consumes the already-generated PWA icons (assets/icons/icon-*.png) and writes:
  · mipmap-*/ic_launcher.png, ic_launcher_round.png   (legacy launchers)
  · mipmap-*/ic_launcher_foreground.png               (adaptive foreground)
  · values/ic_launcher_background.xml                 (adaptive background)
  · drawable*/splash.png                              (launch + splash screen)
  · values/colors.xml, values/styles.xml              (theme colours)
"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICONS = os.path.join(ROOT, 'assets', 'icons')
RES = os.path.join(ROOT, 'android-pwa', 'app', 'src', 'main', 'res')

DENSITIES = {
    'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4,
}
BG = (29, 33, 36)
GOLD = (240, 193, 75)


def ensure(path):
    os.makedirs(path, exist_ok=True)


def load_icon(size):
    src = Image.open(os.path.join(ICONS, 'icon-512.png')).convert('RGBA')
    return src.resize((size, size), Image.LANCZOS)


def splash(w, h):
    img = Image.new('RGB', (w, h), BG)
    d = ImageDraw.Draw(img)
    # vertical gradient
    for y in range(h):
        t = y / max(1, h - 1)
        d.line([(0, y), (w, y)], fill=(int(23 + 12 * t), int(26 + 13 * t), int(29 + 14 * t)))
    logo_size = int(min(w, h) * 0.34)
    logo = load_icon(logo_size)
    img.paste(logo, ((w - logo_size) // 2, (h - logo_size) // 2 - int(h * 0.02)), logo)
    return img


def main():
    for dpi, scale in DENSITIES.items():
        folder = os.path.join(RES, 'mipmap-' + dpi)
        ensure(folder)
        # legacy square icon
        size = int(48 * scale)
        load_icon(size).save(os.path.join(folder, 'ic_launcher.png'))
        # round icon
        r = load_icon(size)
        mask = Image.new('L', (size, size), 0)
        ImageDraw.Draw(mask).ellipse([0, 0, size - 1, size - 1], fill=255)
        out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
        out.paste(r, (0, 0), mask)
        out.save(os.path.join(folder, 'ic_launcher_round.png'))
        # adaptive foreground: 108dp canvas, art inside the 72dp safe circle
        fg_size = int(108 * scale)
        fg = Image.new('RGBA', (fg_size, fg_size), (0, 0, 0, 0))
        art = int(72 * scale)
        fg.paste(load_icon(art), ((fg_size - art) // 2, (fg_size - art) // 2), load_icon(art))
        fg.save(os.path.join(folder, 'ic_launcher_foreground.png'))

    # splash screens (portrait + landscape, every density)
    portraits = {'drawable-port-mdpi': (320, 480), 'drawable-port-hdpi': (480, 800),
                 'drawable-port-xhdpi': (720, 1280), 'drawable-port-xxhdpi': (960, 1600),
                 'drawable-port-xxxhdpi': (1280, 1920)}
    landscapes = {'drawable-land-mdpi': (480, 320), 'drawable-land-hdpi': (800, 480),
                  'drawable-land-xhdpi': (1280, 720), 'drawable-land-xxhdpi': (1600, 960),
                  'drawable-land-xxxhdpi': (1920, 1280)}
    for folder, (w, h) in {**portraits, **landscapes}.items():
        path = os.path.join(RES, folder)
        ensure(path)
        splash(w, h).save(os.path.join(path, 'splash.png'))
    # generic fallback used by the launch theme
    ensure(os.path.join(RES, 'drawable'))
    splash(1280, 1920).save(os.path.join(RES, 'drawable', 'splash.png'))

    # adaptive-icon background must match the app background
    ensure(os.path.join(RES, 'values'))
    with open(os.path.join(RES, 'values', 'ic_launcher_background.xml'), 'w') as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
                '    <color name="ic_launcher_background">#1D2124</color>\n</resources>\n')
    print('android assets written to', RES)


if __name__ == '__main__':
    main()
