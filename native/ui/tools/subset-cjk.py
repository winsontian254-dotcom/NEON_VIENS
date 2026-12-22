#!/usr/bin/env python3
"""Cut Noto Sans SC / TC (OFL-1.1) down to the characters index.html uses: fonts/notosans-sc.ttf (Simplified) and notosans-tc.ttf (Traditional).
The signs those two lack go into fonts/notosans-symbols.ttf, merged from the Noto fonts that follow.
subset-cjk.py <NotoSansSC-Regular.ttf> <NotoSansTC-Regular.ttf> <Symbols2.ttf> <Symbols.ttf> <Math.ttf> <NotoSans.ttf>
Needs fontTools; run it again after new translations. Sources used: npm @expo-google-fonts/noto-sans-{sc,tc,symbols-2,symbols,math} and noto-sans (OFL-1.1)."""
import json, sys, pathlib, tempfile
from fontTools import subset, merge
from fontTools.ttLib import TTFont
HERE = pathlib.Path(__file__).resolve().parent.parent
html = (HERE.parent.parent / 'index.html').read_text(encoding='utf8')
i = html.index('window.NV_ZH=') + len('window.NV_ZH='); Z, _ = json.JSONDecoder().raw_decode(html[i:])
cjk = lambda s: {c for c in s if ord(c) >= 0x2e80 or 0x2010 <= ord(c) <= 0x2e7f}
rest = cjk(html[:i] + html[i + _:])                       # symbols and names used outside the translations
def cut(src, want, p):
    want = want | {0x20, 0xa0}                           # a space next to a Chinese character is drawn with that character's font
    font = TTFont(src); have = set(font.getBestCmap())
    o = subset.Options(); o.hinting = False; o.layout_features = []; o.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]; o.notdef_outline = True
    o.drop_tables += ['GPOS', 'GSUB', 'GDEF', 'BASE', 'MATH', 'vhea', 'vmtx', 'VORG', 'STAT', 'meta']
    s = subset.Subsetter(o); s.populate(unicodes=sorted(want & have)); s.subset(font); font.save(p)
    return want & have
lack = set()
for k, (src, out) in enumerate(((sys.argv[1], 'notosans-sc.ttf'), (sys.argv[2], 'notosans-tc.ttf'))):
    t = set(rest)
    for s in Z['story'][k]: t |= cjk(s or '')
    for s, v in Z['ui'].items(): t |= cjk(v[k] or '')
    want = {ord(c) for c in t}; p = HERE / 'fonts' / out; got = cut(src, want, p); lack |= want - got
    print(out, len(got), 'characters', p.stat().st_size, 'bytes')
lack = {c for c in lack if c < 0x4e00}; parts = []; tmp = pathlib.Path(tempfile.mkdtemp())
for n, src in enumerate(sys.argv[3:]):
    q = tmp / f'{n}.ttf'; got = cut(src, lack, q); lack -= got
    if got - {0x20, 0xa0}: parts.append(str(q))
p = HERE / 'fonts/notosans-symbols.ttf'; font = merge.Merger().merge(parts); u = font['head'].unitsPerEm
# the Math and Symbols fonts have very tall lines: one sign must not stretch the row it stands in
h, o = font['hhea'], font['OS/2']; h.ascent = o.sTypoAscender = o.usWinAscent = round(.928 * u); h.descent = o.sTypoDescender = round(-.236 * u); o.usWinDescent = round(.236 * u); h.lineGap = o.sTypoLineGap = 0; font.save(p); print(p.name, p.stat().st_size, 'bytes; still missing:', ''.join(map(chr, sorted(lack))) or 'none')
