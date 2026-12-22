#!/usr/bin/env python3
"""pair.py <native.png> <webgl.png> <out.jpg>: the two pictures side by side, their difference (x4) below, and the numbers. Needs Pillow."""
import sys
from PIL import Image, ImageChops, ImageDraw
a, b = (Image.open(p).convert('RGB') for p in sys.argv[1:3]); d = ImageChops.difference(a, b); w, h = a.size
g = d.convert('L').histogram(); n = w * h
print('mean difference %.2f of 255, pixels off by more than 32: %.1f%%, mean brightness native %.1f webgl %.1f' % (sum(k * v for k, v in enumerate(g)) / n, 100 * sum(g[33:]) / n, *(sum(k * v for k, v in enumerate(i.convert('L').histogram())) / n for i in (a, b))))
s = Image.new('RGB', (w * 2 + 8, h), 'white'); s.paste(a, (0, 0)); s.paste(b, (w + 8, 0)); t = ImageDraw.Draw(s); t.text((8, 8), 'Babylon Native', fill='white'); t.text((w + 16, 8), 'WebGL (Chromium)', fill='white'); s.save(sys.argv[3], quality=80)
if len(sys.argv) > 4: d.point(lambda v: min(255, v * 4)).save(sys.argv[4], quality=80)
