#!/usr/bin/env python3
"""Writes the script blocks of index.html, untouched, as separate files: game_00.js, game_01.js ... in document order.
Usage: extract.py <index.html> <output dir>. Blocks with a src attribute (Babylon from the CDN) are skipped: the host loads its own."""
import re, sys, pathlib
src, out = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8'), pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
for old in out.glob('game_*.js'): old.unlink()
n = 0
for m in re.finditer(r'<script([^>]*)>(.*?)</script>', src, re.S):
    if 'src=' in m.group(1): continue
    # the first line comment keeps the line number, so an error message can be traced back to index.html
    (out / f'game_{n:02d}.js').write_text(m.group(2) + f'\n//# sourceURL=game_{n:02d}.js (index.html line {src.count(chr(10), 0, m.start(2)) + 1})\n', encoding='utf-8'); n += 1
css = re.findall(r'<style[^>]*>(.*?)</style>', src, re.S); (out / 'game.css').write_text('\n'.join(css), encoding='utf-8')
body = re.search(r'<body[^>]*>(.*?)<script', src, re.S); (out / 'game_body.html').write_text(body.group(1).strip(), encoding='utf-8')
print(n, 'script blocks')
