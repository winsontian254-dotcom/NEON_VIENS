#!/usr/bin/env python3
"""compare_cells.py <native.png> <chromium.png>: mean absolute difference (0-255) of each cell of the canvas sheet (labels left out). Needs Pillow."""
import sys
from PIL import Image, ImageChops
N = ['ellipse', 'bezier', 'textAlign', 'textBaseline', 'shadow text', 'shadow shapes', 'shadow offset/clip', 'dash', 'lighter', 'destination-in', 'gradients', 'maxWidth', 'CJK', 'translucent', 'imageData', 'transforms']
a, b = (Image.open(p).convert('RGB') for p in sys.argv[1:3]); d = ImageChops.difference(a, b).convert('L')
for i, n in enumerate(N):
    x, y = (i % 4) * 240, (i // 4) * 160; h = d.crop((x, y, x + 240, y + 140)).histogram(); print(f'{n:20s}{sum(k * v for k, v in enumerate(h)) / 33600:6.2f}')
