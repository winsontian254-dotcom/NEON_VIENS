"""The authored plans of the game plus a few generated ones (city blocks for operations the story runs in the open city, a street for story scenes),
turned into numeric cell codes for the Scratch world builder.

Cell codes: 0 floor, 1 wall, 2 start, 3 exit, 4 terminal, 5 pickup, 6 enemy post, 7 medkit, 8 civilian, 9 crate, 10+d room centre d, 20 rail, 30+i furniture i of FURN."""
import json, os, random, re

HERE = os.path.dirname(os.path.abspath(__file__))
FURN = 'RBDCMKLYNUQFHOIJZEWpgoV'
# letter: (height, long side, short side, colour, accent (0 none, 1 palette A, 2 palette B))
FDEF = {'R': (3.0, 3.4, 1.0, '#2b2540', 1), 'B': (0.7, 2.3, 1.2, '#cfd3e0', 1), 'D': (1.0, 2.7, 1.3, '#4a3328', 2), 'C': (1.25, 3.9, 1.1, '#26212f', 1),
        'M': (2.6, 2.6, 2.3, '#3b3752', 2), 'K': (3.2, 1.8, 1.2, '#181522', 1), 'L': (1.0, 2.9, 1.2, '#7a1f33', 0), 'Y': (3.6, 2.0, 2.0, '#4a4e66', 1),
        'N': (2.0, 1.7, 1.7, '#1d5a3c', 0), 'U': (0.95, 1.9, 1.9, '#5a4030', 0), 'Q': (4.2, 1.5, 1.5, '#23202f', 1), 'F': (2.7, 1.6, 1.2, '#4a4c5a', 2),
        'H': (0.8, 2.3, 1.1, '#dfe4ee', 2), 'O': (1.0, 3.0, 2.0, '#2a3f7a', 0), 'I': (1.1, 3.6, 1.4, '#251f33', 2), 'J': (2.0, 2.4, 1.7, '#7a5a35', 0),
        'Z': (1.4, 2.4, 1.2, '#7b8196', 0), 'E': (2.8, 2.4, 2.4, '#1f7048', 0), 'W': (1.1, 2.9, 1.3, '#4a3328', 2), 'p': (0.95, 3.1, 0.9, '#5b3d2c', 0),
        'g': (2.4, 1.9, 1.9, '#555a6e', 1), 'o': (1.1, 2.7, 1.1, '#555a6e', 2), 'V': (1.7, 2.5, 0.7, '#14121c', 2)}

def hex_rgb(h):
    h = h.lstrip('#'); return [int(h[i:i + 2], 16) for i in (0, 2, 4)]

def code_of(ch):
    if ch == '.': return 0
    if ch == '#': return 1
    if ch == 'S': return 2
    if ch == 'X': return 3
    if ch == 'T': return 4
    if ch == 'P': return 5
    if ch == 'e': return 6
    if ch == 'm': return 7
    if ch == 'v': return 8
    if ch == 'c': return 9
    if ch == 'r': return 20
    if ch.isdigit(): return 10 + int(ch)
    if ch in FURN: return 30 + FURN.index(ch)
    return 0

def flood_ok(rows):
    H, W = len(rows), len(rows[0])
    blocking = set('#cRBDCMKLYNUQFHOIJZEWpgoV')
    S = next(((x, y) for y in range(H) for x in range(W) if rows[y][x] == 'S'), None)
    if not S: return False
    seen = {S}; q = [S]
    while q:
        x, y = q.pop()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < W and 0 <= ny < H and (nx, ny) not in seen and rows[ny][nx] not in blocking:
                seen.add((nx, ny)); q.append((nx, ny))
    for y in range(H):
        for x in range(W):
            if rows[y][x] not in blocking and (x, y) not in seen: return False
    return True

def gen_city(seed, W=44, H=34):
    rnd = random.Random(seed)
    g = [['#'] * W for _ in range(H)]
    # streets: three cells wide every 10-12 cells in both directions, blocks in between, a few plazas
    xs, ys = [], []
    x = 1
    while x + 3 < W: xs.append(x); x += 3 + rnd.choice((6, 7, 8))
    y = 1
    while y + 3 < H: ys.append(y); y += 3 + rnd.choice((6, 7, 8))
    for yy in range(H):
        for xx in range(W):
            if any(a <= xx < a + 3 for a in xs) or any(b <= yy < b + 3 for b in ys): g[yy][xx] = '.'
    # cut a few alleys through blocks
    for _ in range(5):
        a = rnd.randrange(3, W - 3); b = rnd.randrange(3, H - 3)
        if rnd.random() < .5:
            for yy in range(max(1, b - 5), min(H - 1, b + 5)): g[yy][a] = '.'
        else:
            for xx in range(max(1, a - 5), min(W - 1, a + 5)): g[b][xx] = '.'
    for xx in range(W): g[0][xx] = g[H - 1][xx] = '#'
    for yy in range(H): g[yy][0] = g[yy][W - 1] = '#'
    free = [(x, y) for y in range(H) for x in range(W) if g[y][x] == '.']
    def far(a, b): return abs(a[0] - b[0]) + abs(a[1] - b[1])
    S = min(free, key=lambda p: p[0] + (H - p[1]) * 1.0); X = max(free, key=lambda p: p[0] + (H - p[1]) * -1.0 + 0)
    X = max(free, key=lambda p: far(p, S))
    g[S[1]][S[0]] = 'S'; g[X[1]][X[0]] = 'X'
    free = [p for p in free if g[p[1]][p[0]] == '.']
    rnd.shuffle(free)
    def put(ch, n, mind=0, avoid=()):
        c = 0
        for p in free:
            if c >= n: break
            if g[p[1]][p[0]] != '.': continue
            if far(p, S) < mind or far(p, X) < 4: continue
            g[p[1]][p[0]] = ch; c += 1
    put('e', 14, 16); put('T', 3, 8); put('P', 4, 6); put('m', 3, 8); put('v', 4, 6)
    def put_solid(ch, n, mind):                      # cover: kept only where every walkable cell stays reachable
        c = 0
        for p in free:
            if c >= n: break
            if g[p[1]][p[0]] != '.' or far(p, S) < mind: continue
            g[p[1]][p[0]] = ch
            if flood_ok([''.join(r) for r in g]): c += 1
            else: g[p[1]][p[0]] = '.'
    put_solid('c', 36, 3); put_solid('Y', 6, 5); put_solid('E', 5, 4)
    rows = [''.join(r) for r in g]
    assert flood_ok(rows), 'generated city is not connected'
    return rows

def gen_street(W=44):
    rows = ['#' * W]
    rows += ['#' * W, '#' * W]
    rows += ['#' + '.' * (W - 2) + '#' for _ in range(3)]
    rows += ['#' * W, '#' * W, '#' * W]
    g = [list(r) for r in rows]
    g[4][W // 2] = 'S'
    for x in range(8, W - 4, 11):
        if abs(x - W // 2) > 5: g[3][x] = 'Y'
        if abs(x + 4 - W // 2) > 5: g[5][x + 4] = 'c'
    return [''.join(r) for r in g]

def augment(rows, kind):
    """Plans the game fills in by code (arenas, the Tideline missions) get markers here: terminals, pickups, medkits, enemy posts spread over the floor."""
    if kind == 2: return rows
    g = [list(r) for r in rows]; H, W = len(g), len(g[0])
    flat = ''.join(rows)
    need = {'T': 3 if kind == 1 else 0, 'P': 4, 'm': 2, 'e': 6 if kind == 3 else 0}
    S = next(((x, y) for y in range(H) for x in range(W) if g[y][x] == 'S'), None)
    if not S: return rows
    # BFS distance from S over free cells
    dist = {S: 0}; q = [S]
    while q:
        x, y = q.pop(0)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (x + dx, y + dy)
            if 0 <= n[0] < W and 0 <= n[1] < H and n not in dist and g[n[1]][n[0]] not in '#cRBDCMKLYNUQFHOIJZEWpgoV':
                dist[n] = dist[(x, y)] + 1; q.append(n)
    cand = [p for p, d in dist.items() if g[p[1]][p[0]] == '.' and d >= 5]
    chosen = []
    def pick(ch, n):
        for _ in range(n):
            best = None; bs = -1
            for p in cand:
                if g[p[1]][p[0]] != '.': continue
                md = min([abs(p[0] - c[0]) + abs(p[1] - c[1]) for c in chosen] + [99])
                sc = min(md, 9) * 100 + dist[p]
                if sc > bs: bs, best = sc, p
            if best is None: return
            g[best[1]][best[0]] = ch; chosen.append(best)
    for ch in 'TPme':
        if flat.count(ch) == 0: pick(ch, need[ch])
    return [''.join(r) for r in g]

def load_plans():
    d = json.load(open(os.path.join(HERE, 'data', 'game_plans.json')))
    plans = []
    for name, D in d['layouts'].items():
        kd = {'mission': 1, 'scene': 2, 'arena': 3}.get(D.get('kind'), 1)
        plans.append({'name': name, 'kind': kd, 'rows': augment(D['rows'], kd) if name != 'training' else D['rows'], 'pal': D.get('pal'), 'out': 0, 'wh': 4.4})
    plans.append({'name': 'street', 'kind': 2, 'rows': gen_street(), 'pal': None, 'out': 1, 'wh': 22})
    for i, seed in enumerate((11, 23, 37)):
        plans.append({'name': 'city_' + 'abc'[i], 'kind': 1, 'rows': gen_city(seed), 'pal': None, 'out': 1, 'wh': 16})
    return plans, d

if __name__ == '__main__':
    plans, d = load_plans()
    print(len(plans), [p['name'] for p in plans][-5:])
    for p in plans[-4:]:
        print(p['name'], len(p['rows'][0]), len(p['rows']))
    print('\n'.join(plans[-1]['rows']))
