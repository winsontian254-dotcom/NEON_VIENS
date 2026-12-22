#!/usr/bin/env python3
"""The scripts in the assets must be exactly the script blocks of index.html. A real HTML parser does the comparison.
Usage: test_make_assets.py <repo> <assets>"""
import pathlib
import sys
import tempfile
from html.parser import HTMLParser

sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'tools'))
import make_assets

repo, assets = map(pathlib.Path, sys.argv[1:3])
html = (repo / 'index.html').read_text(encoding='utf-8')


class Blocks(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.scripts, self.styles, self.into = [], [], None

    def handle_starttag(self, tag, attrs):
        if tag == 'script' and 'src' not in dict(attrs):
            self.scripts.append('')
            self.into = self.scripts
        if tag == 'style':
            self.styles.append('')
            self.into = self.styles

    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.into = None

    def handle_data(self, data):
        if self.into is not None:
            self.into[-1] += data


failed = checks = 0


def check(ok, what):
    global failed, checks
    checks += 1
    if not ok:
        failed += 1
        print('  FAIL ' + what)


p = Blocks()
p.feed(html)
names = (assets / 'game/scripts.txt').read_text().split()
check(len(names) == len(p.scripts) > 5, f'{len(names)} files for {len(p.scripts)} script blocks')
lines = html.split('\n')
for name, source in zip(names, p.scripts):
    data = (assets / name).read_text(encoding='utf-8')
    check(data == source, name + ' is the block of index.html, unchanged')
    first = int(name.rsplit('-L', 1)[1][:-3])
    check(data.split('\n')[0] in lines[first - 1], name + ' starts at the line in its name')
check((assets / 'game/style.css').read_text(encoding='utf-8') == '\n'.join(p.styles) != '', 'style.css')
check('<script' not in (assets / 'game/body.html').read_text(encoding='utf-8'), 'body.html ends before the scripts')
if (assets / 'boot/game.txt').exists():
    boot = (assets / 'boot/game.txt').read_text().split()
    order = ['host/host.js', 'ui/dist/nvui.js', 'ui/host-babylon.js', 'host/game-boot.js', 'vendor/babylon.es5.js', 'engine/shim.js', *names, 'host/game-view.js', 'host/game-start.js']
    check([b for b in boot if b in order] == order, 'start order of native/README.md')

with tempfile.TemporaryDirectory() as tmp:  # an area that is switched on: its files are bundled, its scripts run in order
    tmp = pathlib.Path(tmp)
    area = tmp / 'native/ui'
    (area / 'fonts').mkdir(parents=True)
    (area / 'dist').mkdir()
    for f in ('dist/nvui.js', 'host-babylon.js', 'fonts/a.ttf', 'fonts/OFL.txt', 'other.js'):
        (area / f).write_text(f)
    got = make_assets.add_area(tmp / 'native', 'ui', tmp / 'out')
    check(got == ['ui/dist/nvui.js', 'ui/host-babylon.js'], f'scripts of an area: {got}')
    check((tmp / 'out/ui/fonts/a.ttf').exists() and (tmp / 'out/ui/fonts/OFL.txt').exists() and not (tmp / 'out/ui/other.js').exists(), 'the fonts with their licence, and nothing else')
print(f'test_make_assets: {checks} checks, {failed} failed')
sys.exit(1 if failed else 0)
