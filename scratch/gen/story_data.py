"""Compiles NV_DATA (the game's story) into flat parallel lists the Scratch interpreter walks.

Row types (column T):  1 LINE  2 NARR  3 SCENE  4 SYS  5 CHOICE  6 OPT  7 JMP  8 JNF  9 PLAY  10 FINAL  11 CHAPTER  12 CHEND  13 BR  14 BRO  15 FX  16 FLAG
Columns:  A text-ish, B text, C number, D number/aux, E facts "|stem|stem|", F flags, G fx "1:+4,3:-2"
Condition programs live in their own lists (cK, cA, cB) so a JNF row only holds the row where its program starts.
"""
import json, re, math, hashlib, os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
STAT_IDX = {'raven': 1, 'voss': 2, 'hope': 3, 'corp': 4, 'ai': 5}
STATP = [('raven', re.compile(r'raven trust|raven.?s trust')), ('voss', re.compile(r'voss integrity')), ('hope', re.compile(r'civilian hope|\bhope\b')),
         ('corp', re.compile(r'corporate leverage|leverage')), ('ai', re.compile(r'ai sympathy'))]

def load_nvdata():
    s = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    i = s.index('window.NV_DATA'); j = s.index('</script>', i)
    m = re.search(r'window\.NV_DATA\s*=\s*', s[i:j])
    d, _ = json.JSONDecoder().raw_decode(s[i:j][m.end():])
    return d

STOP = set("the a an of to and or in on at for with from by is are was were be been it its this that their them they ghost ghost's if into out as who what when not no".split())
def stems(text):
    """Mirror of U.stems in the game: keywords of three or more letters (minus stop words), numbers and a few story words dropped, cut to five letters."""
    ws = re.findall(r"[a-z0-9]+", str(text).lower().replace('\u2019', "'"))
    out = []
    for w in ws:
        if len(w) <= 2 or w in STOP or re.fullmatch(r'\d+', w) or w in ('chapter', 'chapters', 'ghost', 'mission'): continue
        if w[:5] not in out: out.append(w[:5])
    return out

def part(p):
    """NV.Cond part(): returns a list of terms (kind, a, b) or None. kinds: 1 stat>=thr, 2 stat<thr, 3 side quest done (a='SQ45', b=1/0), 5 true."""
    for k, re_ in STATP:
        if re_.search(p):
            if re.search(r'high|strong|maximum|max', p): return [(1, STAT_IDX[k], 58)]
            if re.search(r'low|weak', p): return [(2, STAT_IDX[k], 58)]
    m = re.search(r'sq ?(\d+)', p)
    if m:
        k = 'SQ' + m.group(1).zfill(2)
        return [(3, k, 0 if re.search(r'incomplete|not|fail|unfinished', p) else 1)]
    if re.search(r'(if|is) (alive|present)|\(if (alive|present)\)', p): return [(5, 0, 0)]
    m = re.search(r'(\w+) (dis)?trusts? ghost', p)
    if m:
        good = (1, 1, 50) if m.group(1) == 'raven' else (1, 3, 50)
        return [good] if not m.group(2) else [(2, good[1], 50)]
    return None

def compile_branch_test(b, cond_rows):
    """Append the program for one branch to cond_rows (kind, a, b); return its start row (1-based) or 0 for 'always' (no test)."""
    c = str(b.get('c') or '').lower()
    if not c: return 0
    start = len(cond_rows) + 1
    groups = []
    for o in re.split(r'\bor\b', c):
        terms = []
        for a in [x.strip() for x in re.split(r'\band\b|,', o) if x.strip()]:
            r = part(a)
            if r is not None: terms.extend(r)
        if terms: groups.append(terms)
    if groups:                                   # stat style: OR over groups of AND over terms
        for terms in groups:
            for t in terms: cond_rows.append(t)
            cond_rows.append((10, 0, 0))         # group end
        cond_rows.append((99, 0, 0))
        return start
    ck = b.get('ck') or stems(c)
    if len(ck) <= 2: cond_rows.append((11, '|' + '|'.join(ck) + '|', 6))
    else: cond_rows.append((12, '|' + '|'.join(ck) + '|', max(2, math.ceil(len(ck) * .34))))
    cond_rows.append((99, 0, 0))
    return start

SYS_KIND = {'mission': 1, 'unlock': 2, 'side': 3, 'sidedone': 4, 'journal': 5, 'objective': 6, 'star': 7, 'memory': 8, 'mystery': 9, 'evidence': 10,
            'area': 11, 'consequence': 12, 'relation': 12, 'interlude': 13, 'quote': 14, 'boss': 15}

def compile_story(nv, plans, spk_cols, plan_list):
    """plans: dict from game_plans.json (layouts, scenes, ops). Returns a dict of lists."""
    rows = []           # dicts with T A B C D E F
    cond = []
    chap = []
    plan_names = [p['name'] for p in plan_list]
    pidx = {n: i + 1 for i, n in enumerate(plan_names)}
    by_name = {p['name']: p for p in plan_list}
    pal_reg = []
    def hexrgb(h): h = h.lstrip('#'); return [int(h[i:i + 2], 16) for i in (0, 2, 4)]
    def pal_of(heading, plan_name):
        base = plans['palettes'].get(heading) or {'a': '#19f0ff', 'b': '#ff2bd6', 'fog': '#070b18', 'sky': ['#01020a', '#070b18', '#1a2a55']}
        a, b = base.get('a', '#19f0ff'), base.get('b', '#ff2bd6')
        ov = (by_name.get(plan_name) or {}).get('pal')
        if ov: a, b = ov.get('a', a), ov.get('b', b)
        sky = (base.get('sky') or ['#01020a', '#070b18'])
        ent = hexrgb(a) + hexrgb(b) + hexrgb(base.get('fog', '#070b18')) + hexrgb(sky[1] if len(sky) > 1 else sky[0])
        if ent not in pal_reg: pal_reg.append(ent)
        return pal_reg.index(ent) + 1
    def city_for(text): return 'city_' + 'abc'[sum(map(ord, text)) % 3]
    spk = {}            # speaker name -> index
    def row(t, a='', b='', c=0, d=0, e='', f=''):
        rows.append({'T': t, 'A': a, 'B': b, 'C': c, 'D': d, 'E': e, 'F': f}); return len(rows)
    def fx_rows(fx):
        for k, v in (fx or {}).items(): row(15, STAT_IDX[k], '', v)
    cur_scene = ['']
    cond_nodes = []
    def walk(nodes):
        for n in nodes:
            t = n['t']
            if t == 'scene':
                cur_scene[0] = n['v']; key = plans['scenes'].get(n['v']) or 'street'
                head, _, rest = n['v'].partition(' \u2014 ')
                row(3, head.strip(), n['v'], pidx[key], pal_of(n['v'], key), rest.strip())
            elif t == 'n': row(2, '', n['v'])
            elif t == 'l':
                if n['s'] not in spk: spk[n['s']] = len(spk) + 1
                row(1, n['s'], n['v'], 0, spk[n['s']])
            elif t == 'sys':
                kind = n.get('k', '')
                m = re.search(r'SQ\s?(\d+)', n.get('v', ''), re.I)
                sq = ('SQ' + m.group(1).zfill(2)) if (m and kind in ('side', 'sidedone')) else ''
                if kind == 'evidence': sq = '|' + '|'.join(stems(n.get('v', ''))) + '|'
                code = SYS_KIND.get(kind, 16)
                if code == 16 and re.search(r'LATER|FINAL SCENE|ENDING |EPILOGUE|MISSION 50|CHOICE IS PERMANENT|DOOR', n.get('v', ''), re.I): code = 17
                row(4, n.get('h') or '', n.get('v', ''), 0, code, sq)
                fx_rows(n.get('fx'))
            elif t == 'choice':
                opts = n['o']
                ci = row(5, '', n.get('p', ''), len(opts))
                oi = [row(6, o.get('label', ''), o.get('text', ''), 0, 0, '|' + '|'.join(o.get('ok') or stems(o.get('label', '') + ' ' + o.get('text', ''))) + '|', ','.join(o.get('f', []))) for o in opts]
                jmps = []
                for k, o in enumerate(opts):
                    rows[oi[k] - 1]['D'] = len(rows) + 1           # body starts at the next row
                    fx_rows(o.get('fx'))
                    for f in o.get('f', []): row(16, 1 if f == 'autonomy' else 2)
                    if o.get('text'):
                        if 'Ghost' not in spk: spk['Ghost'] = len(spk) + 1
                        row(1, 'Ghost', o['text'], 0, spk['Ghost'])
                    walk(o.get('b', []))
                    jmps.append(row(7, '', '', 0))
                end = len(rows) + 1
                for j in jmps: rows[j - 1]['C'] = end
            elif t == 'cond':
                rec = {'kind': 'br' if n.get('br') else ('each' if n.get('each') else 'first'), 'starts': [], 'node': len(cond_nodes)}
                cond_nodes.append(rec)
                if n.get('br'):
                    bs = n['b']; row(13, '', '', len(bs))
                    bro = []
                    for b in bs:
                        ck = b.get('ck') or stems(str(b.get('c', '')))
                        start = len(cond) + 1
                        cond.append((15, '|' + '|'.join(ck) + '|', 4)); cond.append((99, 0, 0))
                        rec['starts'].append(start)
                        bro.append(row(14, '', '', 0, start))
                    jmps = []
                    for k, b in enumerate(bs):
                        rows[bro[k] - 1]['C'] = len(rows) + 1
                        walk(b.get('n', [])); jmps.append(row(7, '', '', 0))
                    end = len(rows) + 1
                    for j in jmps: rows[j - 1]['C'] = end
                else:
                    each = bool(n.get('each')); jmps = []
                    for b in n['b']:
                        start = compile_branch_test(b, cond)
                        rec['starts'].append(start)
                        if start:
                            jn = row(8, '', '', 0, start)
                            walk(b.get('n', []))
                            if not each: jmps.append(row(7, '', '', 0))
                            rows[jn - 1]['C'] = len(rows) + 1
                        else:                                    # the else branch
                            walk(b.get('n', []))
                    end = len(rows) + 1
                    for j in jmps: rows[j - 1]['C'] = end
            elif t == 'play':
                key = n['m'] + '|' + (n.get('d') or '') + '|' + cur_scene[0]
                lay = plans['ops'].get(key) or city_for(key)
                row(9, n['m'], n.get('d', ''), pidx[lay], pal_of(cur_scene[0], lay), '', str(int(n.get('k') or 0) + (100 if n.get('tut') else 0)))
            elif t == 'final': row(10)
    for ci, ch in enumerate(nv['chapters']):
        start = len(rows) + 1
        row(11, ch['id'], ch['title'], ch.get('act', 0), 1 if ch.get('ending') else 0)
        cur_scene[0] = ''
        walk(ch['n'])
        row(12)
        chap.append({'start': start, 'id': ch['id'], 'title': ch['title'], 'act': ch.get('act', 0), 'ending': bool(ch.get('ending'))})
    speakers = sorted(spk, key=lambda k: spk[k])
    return {'rows': rows, 'cond': cond, 'chap': chap, 'plan_names': plan_names, 'pals': pal_reg, 'cond_nodes': cond_nodes, 'speakers': speakers, 'spk_cols': [spk_cols.get(s) or '#ffffff' for s in speakers]}

if __name__ == '__main__':
    import plans_data
    nv = load_nvdata(); pl, plans = plans_data.load_plans()
    S = compile_story(nv, plans, plans.get('speakers', {}), pl)
    from collections import Counter
    print(len(S['rows']), 'rows', len(S['cond']), 'cond rows', len(S['chap']), 'chapters')
    print(Counter(r['T'] for r in S['rows']))
    print(sum(len(r['B']) for r in S['rows']), 'chars of text', len(S['speakers']), 'speakers')
