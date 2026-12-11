"""Shared project state for the Neon Veins Scratch generator: the project, the global lists and variables, the text sprites."""
import sys, os, json, math, random
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from sb3lib import *
from s3d import *
import story_data

NVD = story_data.load_nvdata()
import plans_data
PLAN_LIST, PLANS = plans_data.load_plans()
STORY = story_data.compile_story(NVD, PLANS, PLANS['speakers'], PLAN_LIST)

W_, H_ = 640, 360
P = Project(); P.use(S3D, S3D_URL); P.use(TXT, TXT_URL)
P.twconfig = {'framerate': 60, 'runtimeOptions': {'maxClones': 300, 'miscLimits': False, 'fencing': False}, 'interpolation': False, 'turbo': False, 'hq': True, 'width': W_, 'height': H_}
st = P.stage
EMPTY = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>'
st.costume('backdrop', '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#05060d"/></svg>', 320, 180)

def V(n, init=0): return st.var(n, init)
def Ls(n, items=None): return st.list(n, items)

# =============================================================== story data (parallel lists)
R = STORY['rows']
sT = Ls('sT', [r['T'] for r in R]); sA = Ls('sA', [r['A'] for r in R]); sB = Ls('sB', [r['B'] for r in R])
sC = Ls('sC', [r['C'] for r in R]); sD = Ls('sD', [r['D'] for r in R]); sE = Ls('sE', [r['E'] for r in R]); sF = Ls('sF', [r['F'] for r in R])
cK = Ls('cK', [c[0] for c in STORY['cond']]); cA = Ls('cA', [c[1] for c in STORY['cond']]); cB = Ls('cB', [c[2] for c in STORY['cond']])
spkCol = Ls('spkCol', STORY['spk_cols'])
CH = STORY['chap']
chStart = Ls('chStart', [c['start'] for c in CH]); chId = Ls('chId', [c['id'] for c in CH]); chTitle = Ls('chTitle', [c['title'] for c in CH])
chAct = Ls('chAct', [c['act'] for c in CH]); chEnd = Ls('chEnd', [1 if c['ending'] else 0 for c in CH])
ACTS = NVD['acts']; ENDS = NVD['endings']
actName = Ls('actName', ['', ACTS['1'], ACTS['2'], ACTS['3'], ACTS['4'], ACTS['5']])
endLetter = Ls('endLetter', list('ABCDEF')); endTitle = Ls('endTitle', [ENDS[k]['title'] for k in 'ABCDEF']); endDesc = Ls('endDesc', [ENDS[k]['desc'] for k in 'ABCDEF'])
mission_title = {}
for k, v in NVD['missions'].items(): mission_title[k] = v['title']

# =============================================================== game state
stats = Ls('stats', [50, 50, 50, 50, 50]); statName = Ls('statName', ['Raven Trust', 'Voss Integrity', 'Civilian Hope', 'Corporate Leverage', 'AI Sympathy'])
statCol = Ls('statCol', ['#ff3b6b', '#ffb238', '#3dffa8', '#f4e6b0', '#19f0ff'])
facts = Ls('facts'); sidesDone = Ls('sidesDone'); sidesOpen = Ls('sidesOpen'); journal = Ls('journal'); evidence = Ls('evidence'); mysteries = Ls('mysteries'); memories = Ls('memories')
flagAuto = V('flagAuto'); flagCtl = V('flagCtl'); stars = V('stars')
pc = V('pc'); typ = V('typ'); curCh = V('curCh', 1); story_on = V('story_on'); autoplay = V('autoplay'); autochoice = V('autochoice', 1); mode = V('mode')
ending = V('ending', 0); wantEnding = V('wantEnding', 0)
tmpSt = Ls('tmpSt'); cres = V('cres'); cand = V('cand'); fbest = V('fbest'); cpos = V('cpos'); ck_ = V('ck_'); bsel = V('bsel'); bbest = V('bbest')
tmp1 = V('tmp1'); tmp2 = V('tmp2'); tmp3 = V('tmp3'); tmp4 = V('tmp4'); ii = V('ii'); jj = V('jj')
opmode = V('opmode'); opdesc = V('opdesc'); opplan = V('opplan'); opdiff = V('opdiff'); opwin = V('opwin', 1)
stat_last = V('stat_last', '')
rowsSeen = V('rowsSeen')
mmoved = V('mmoved'); mlx = V('mlx'); mly = V('mly')
devPlan = V('devPlan', 0); devMode = V('devMode', 0); devRow = V('devRow', 0)

# =============================================================== text sprites (Animated Text)
TS = {}
def tsprite(name, x, y, stage_w, sz, col='#ffffff', align='left', outline=3, outcol='#000000'):
    """A text sprite driven by the global variables <name>_txt / _col / _on / _x / _y."""
    sp = P.sprite(name, x=x, y=y, size=sz)
    sp.costume('c', EMPTY, 1, 1)
    tv = V(name + '_txt', ''); cv = V(name + '_col', col); on = V(name + '_on', 0); xv = V(name + '_x', x); yv = V(name + '_y', y); sv = V(name + '_sz', sz); wv = V(name + '_w', stage_w)
    last = sp.var('last', '')
    with when_flag(sp):
        t_font('Sans Serif'); t_align(align); t_outline(outline); t_outline_color(outcol)
        last.set('')
        with Forever():
            with If(on.eq(1)):
                goto(xv, yv); setsize(sv); show()
                with If(last.ne(join(tv, '|', cv, '|', wv, '|', sv))):
                    last.set(join(tv, '|', cv, '|', wv, '|', sv))
                    t_color(cv); t_width(wv); t_show(tv)
            with Else():
                hide()
    TS[name] = dict(txt=tv, col=cv, on=on, x=xv, y=yv, sz=sv, w=wv, sprite=sp)
    return TS[name]

# panels (a plain rectangle sprite, tinted by its own variable)
def panel(name, x, y, w, h, color, alpha, grad=False):
    sp = P.sprite(name, x=x, y=y, size=100)
    if grad:
        svg = '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="%s" stop-opacity="0"/><stop offset="0.55" stop-color="%s" stop-opacity="%s"/><stop offset="1" stop-color="%s" stop-opacity="%s"/></linearGradient></defs><rect width="%d" height="%d" fill="url(#g)"/></svg>' % (w, h, color, color, alpha, color, min(1, alpha + .1), w, h)
    else:
        svg = '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d"><rect width="%d" height="%d" fill="%s" fill-opacity="%s"/></svg>' % (w, h, w, h, color, alpha)
    sp.costume('c', svg, w // 2, h // 2)
    on = V(name + '_on', 0)
    with when_flag(sp):
        goto(x, y)
        with Forever():
            with If(on.eq(1)): show()
            with Else(): hide()
    return on

dim_story = panel('DimStory', 0, -100, 640, 160, '#000000', .78, True)
dim_full = panel('DimFull', 0, 0, 640, 360, '#02030a', .82)

# create text sprites in drawing order (later = in front)
HEAD = tsprite('Head', 0, 40, 560, 100, '#ffd400', 'center', 4)         # location / chapter cards
SUB = tsprite('Sub', 0, -10, 520, 50, '#b9c0d8', 'center', 3)
TOAST = tsprite('Toast', 0, 156, 600, 46, '#19f0ff', 'center', 3)
WHO = tsprite('Who', 0, -92, 600, 50, '#19f0ff', 'left', 3)
BODY = tsprite('Body', 0, -130, 600, 44, '#ffffff', 'left', 3)
PROMPT = tsprite('Prompt', 0, 112, 560, 50, '#ffd400', 'center', 3)
OPTS = [tsprite('Opt%d' % i, 0, 60 - 38 * (i - 1), 600, 40, '#ffffff', 'left', 3) for i in range(1, 7)]
HINT = tsprite('Hint', 0, -166, 560, 34, '#7d86a8', 'center', 2)
CONT = tsprite('Cont', 300, -166, 40, 60, '#ffd400', 'center', 2)

def show_(t, txt=None, col=None, on=1):
    if txt is not None: t['txt'].set(txt)
    if col is not None: t['col'].set(col)
    t['on'].set(on)
def hide_(t): t['on'].set(0)


P_journal = st.proc('show_journal', [], warp=False)
P_stats = st.proc('show_stats', [], warp=False)

# procedures implemented by later modules (declared here so the story can call them)
P_mission = st.proc('run_mission', [], warp=False)
P_backdrop = st.proc('set_backdrop', ['plan', 'pal'], warp=False)

P_mouse = st.proc('mouse_moved', [], warp=True)      # mmoved = 1 when the pointer moved since the last call (a resting pointer must not override the keyboard)
with P_mouse.define():
    mmoved.set(0)
    with If(mouse_x().ne(mlx) | mouse_y().ne(mly)): mmoved.set(1)
    mlx.set(mouse_x()); mly.set(mouse_y())
