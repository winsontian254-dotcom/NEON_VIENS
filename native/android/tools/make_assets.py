#!/usr/bin/env python3
"""Builds the assets folder of the APK. The game comes from the repo's index.html on every build; no copy of it is kept in git.

  host/      host.js, selftest.js                          (native/android/app/src/main/js)
  vendor/    Babylon.js, its loaders and materials         (npm packages, given with --babylon)
  game/      the script blocks of index.html, unchanged, in document order: NN-L<line>.js (line = where the block starts in
             index.html, so "03-L512.js line 10" is line 521 of index.html), scripts.txt (their list), style.css (every
             <style> block), body.html (the markup before the first script), version.json
  <area>/    what AREAS below lists, only with --game
  boot/      which scripts to run, in order: selftest.txt, and game.txt only with --game
  licenses.txt  the licence texts that have to come with the app
"""
import argparse
import pathlib
import re
import shutil
import sys

# With --game: what the app takes from the other native areas, relative to native/<area>. Scripts run in this order, at the area's
# place in the start-up order of native/README.md; the other files are only bundled. The C++ side is in CMakeLists.txt and build.sh.
AREAS = {
    'ui': {'scripts': ['dist/nvui.js', 'host-babylon.js'], 'files': ['fonts/*']},
    'audio': {'scripts': [], 'files': []},  # C++ only: AudioContext exists before the first script
    'engine': {'scripts': ['shim.js'], 'files': []},
}
NOTICES = ['ui/fonts/OFL-*.txt', 'audio/Source/Core/LICENSE*']


SRC_SCRIPT = re.compile(r'<script\b([^>]*)>(.*?)</script\s*>', re.S | re.I)


def extract_game(html, out):
    out.mkdir(parents=True, exist_ok=True)
    names = []
    for m in SRC_SCRIPT.finditer(html):
        attrs, code = m.group(1), m.group(2)
        if re.search(r'\bsrc\s*=', attrs, re.I):
            continue  # Babylon.js from the CDN: bundled in vendor/
        kind = re.search(r'\btype\s*=\s*["\']?([^"\'\s>]+)', attrs, re.I)
        if kind and kind.group(1).lower() not in ('text/javascript', 'application/javascript', 'module'):
            continue  # data, not code
        name = f'{len(names):02d}-L{html.count(chr(10), 0, m.start(2)) + 1}.js'
        (out / name).write_text(code, encoding='utf-8', newline='')
        names.append('game/' + name)
    if not names:
        sys.exit('make_assets: index.html has no script blocks')
    (out / 'scripts.txt').write_text('\n'.join(names) + '\n', encoding='utf-8')
    (out / 'style.css').write_text('\n'.join(re.findall(r'<style\b[^>]*>(.*?)</style\s*>', html, re.S | re.I)), encoding='utf-8', newline='')
    body = re.search(r'<body\b[^>]*>(.*?)(?=<script\b|</body\s*>)', html, re.S | re.I)
    (out / 'body.html').write_text(body.group(1).strip() if body else '', encoding='utf-8', newline='')
    return names


def add_area(native, area, out):
    scripts = []
    for item in AREAS[area]['scripts']:
        source, target = native / area / item, out / area / item
        if not source.is_file():
            sys.exit(f'make_assets: native/{area}/{item} does not exist')
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
        scripts.append(f'{area}/{item}')
    for pattern in AREAS[area]['files']:
        for source in sorted((native / area).glob(pattern)):
            target = out / source.relative_to(native)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
    return scripts


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--repo', type=pathlib.Path, required=True)
    p.add_argument('--babylon', type=pathlib.Path, required=True, help='node_modules with babylonjs, babylonjs-loaders and babylonjs-materials')
    p.add_argument('--out', type=pathlib.Path, required=True)
    p.add_argument('--notice', type=pathlib.Path, help='licence texts of the bundled software (NOTICE.md of Babylon Native)')
    p.add_argument('--game', action='store_true', help='include native/ui, native/audio and native/engine and the start list of the real game')
    a = p.parse_args()
    native, out = a.repo / 'native', a.out
    if out.exists() and any(out.iterdir()):
        sys.exit(f'make_assets: {out} is not empty') # build.sh starts with a fresh folder
    for d in ('host', 'vendor', 'boot'):
        (out / d).mkdir(parents=True)

    for f in ('host.js', 'selftest.js', 'game-boot.js', 'game-view.js', 'game-start.js'):
        shutil.copyfile(native / 'android/app/src/main/js' / f, out / 'host' / f)
    if a.notice:
        texts = [a.notice, *sorted((native / 'android/licenses').glob('*.md'))]
        for pattern in NOTICES if a.game else []:
            texts += sorted(native.glob(pattern))
        (out / 'licenses.txt').write_text('\n\n'.join(f'==== {t.name} ====\n\n' + t.read_text(encoding='utf-8') for t in texts), encoding='utf-8')
    vendor = []
    for f in ('babylonjs/babylon.es5.js', 'babylonjs-loaders/babylonjs.loaders.es5.js', 'babylonjs-materials/babylonjs.materials.es5.js'):
        shutil.copyfile(a.babylon / f, out / 'vendor' / pathlib.Path(f).name)
        vendor.append('vendor/' + pathlib.Path(f).name)

    game = extract_game((a.repo / 'index.html').read_text(encoding='utf-8'), out / 'game')
    shutil.copyfile(a.repo / 'version.json', out / 'game/version.json')

    (out / 'boot/selftest.txt').write_text('\n'.join(['host/host.js', vendor[0], 'host/selftest.js']) + '\n', encoding='utf-8')
    if a.game:
        area = {name: add_area(native, name, out) for name in AREAS}
        boot = ['host/host.js', *area['ui'], 'host/game-boot.js', *area['audio'], *vendor, *area['engine'], *game, 'host/game-view.js', 'host/game-start.js']
        (out / 'boot/game.txt').write_text('\n'.join(boot) + '\n', encoding='utf-8')
    print(f'assets: {len(game)} game scripts, ' + ('with the start list of the game' if a.game else 'self-test only'))


if __name__ == '__main__':
    main()
