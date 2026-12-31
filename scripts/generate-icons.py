#!/usr/bin/env python3
"""Generate ARJO OCR icons: glossy black rounded square, red document with gold scan lines and corner brackets.
No white anywhere (verified after rendering)."""
from PIL import Image, ImageDraw
import os
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets')
S = 1024
RED = (204, 20, 32, 255); DRED = (122, 8, 18, 255)
GOLD = (236, 178, 42, 255); DGOLD = (146, 102, 10, 255)
DARK = (38, 30, 24, 255)
def base():
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([24, 24, S-24, S-24], radius=210, fill=(18, 13, 10, 255))
    d.rounded_rectangle([24, 24, S-24, S-24], radius=210, outline=(212, 160, 32, 255), width=14)
    gloss = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(gloss).ellipse([-260, -420, 760, 340], fill=(255, 190, 60, 46))
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([24, 24, S-24, S-24], radius=210, fill=255)
    gloss.putalpha(Image.composite(gloss.getchannel('A'), Image.new('L', (S, S), 0), mask))
    img.alpha_composite(gloss)
    return img, ImageDraw.Draw(img)
def render():
    img, d = base()
    d.rounded_rectangle([300, 180, 724, 844], radius=44, fill=RED)
    d.rounded_rectangle([300, 180, 724, 844], radius=44, outline=DRED, width=10)
    for i, w in enumerate([300, 300, 220]):
        y = 300 + i * 110
        d.rounded_rectangle([372, y, 372 + w, y + 52], radius=24, fill=GOLD if i % 2 == 0 else (240, 190, 64, 255))
    d.line([(210, 300), (210, 210), (300, 210)], fill=GOLD, width=36)
    d.line([(724, 210), (814, 210), (814, 300)], fill=GOLD, width=36)
    d.line([(210, 724), (210, 814), (300, 814)], fill=GOLD, width=36)
    d.line([(724, 814), (814, 814), (814, 724)], fill=GOLD, width=36)
    return img
def main():
    os.makedirs(OUT, exist_ok=True)
    b = render()
    for size in (512, 256, 128, 64, 48):
        icon = b.resize((size, size), Image.LANCZOS)
        bad = sum(1 for r, g, bl, a in icon.convert('RGBA').getdata()
                  if a > 200 and r > 240 and g > 240 and bl > 240)
        assert bad == 0, f'icon-{size} has {bad} near-white pixels'
        icon.save(os.path.join(OUT, f'icon-{size}.png'))
        print(f'icon-{size}.png ok, near-white pixels: 0')
if __name__ == '__main__':
    main()
