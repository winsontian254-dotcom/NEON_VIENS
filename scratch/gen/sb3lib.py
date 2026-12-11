"""A small Python DSL that writes Scratch 3 / TurboWarp projects (.sb3).

Statements are plain function calls that append blocks to the script being built; `with If(cond):` / `with Forever():` open sub-stacks;
expressions are `E` objects with operator overloading (`a + b`, `a < b`, `a & b`, `~a`, `a.eq(b)`).
Nothing here is specific to Neon Veins.
"""
import json, hashlib, zipfile, re

_n = [0]
def uid(p='b'):
    _n[0] += 1
    return '%s%x' % (p, _n[0])

class Ctx:
    target = None
    stack = []
CTX = Ctx()

# ---------------------------------------------------------------- expressions
class E:
    """A reporter / boolean block, built lazily when it is used."""
    def __init__(self, op, inputs=None, fields=None, mut=None, bool_=False, lit=None, var=None, lst=None):
        self.op, self.inputs, self.fields, self.mut, self.bool_ = op, inputs or {}, fields or {}, mut, bool_
        self.lit, self.var, self.lst = lit, var, lst
    __hash__ = object.__hash__
    def __add__(s, o): return E('operator_add', {'NUM1': s, 'NUM2': o})
    def __radd__(s, o): return E('operator_add', {'NUM1': o, 'NUM2': s})
    def __sub__(s, o): return E('operator_subtract', {'NUM1': s, 'NUM2': o})
    def __rsub__(s, o): return E('operator_subtract', {'NUM1': o, 'NUM2': s})
    def __mul__(s, o): return E('operator_multiply', {'NUM1': s, 'NUM2': o})
    def __rmul__(s, o): return E('operator_multiply', {'NUM1': o, 'NUM2': s})
    def __truediv__(s, o): return E('operator_divide', {'NUM1': s, 'NUM2': o})
    def __rtruediv__(s, o): return E('operator_divide', {'NUM1': o, 'NUM2': s})
    def __mod__(s, o): return E('operator_mod', {'NUM1': s, 'NUM2': o})
    def __neg__(s): return E('operator_subtract', {'NUM1': 0, 'NUM2': s})
    def __lt__(s, o): return E('operator_lt', {'OPERAND1': s, 'OPERAND2': o}, bool_=True)
    def __gt__(s, o): return E('operator_gt', {'OPERAND1': s, 'OPERAND2': o}, bool_=True)
    def __le__(s, o): return ~(s > o)
    def __ge__(s, o): return ~(s < o)
    def eq(s, o): return E('operator_equals', {'OPERAND1': s, 'OPERAND2': o}, bool_=True)
    def ne(s, o): return ~s.eq(o)
    def __and__(s, o): return E('operator_and', {'OPERAND1': s, 'OPERAND2': o}, bool_=True)
    def __or__(s, o): return E('operator_or', {'OPERAND1': s, 'OPERAND2': o}, bool_=True)
    def __invert__(s): return E('operator_not', {'OPERAND': s}, bool_=True)
    def __bool__(s): raise TypeError('an E is a Scratch block, not a Python value (use & | ~ and .eq())')
    def __eq__(s, o): raise TypeError('use .eq() to compare Scratch values')
    def __ne__(s, o): raise TypeError('use .ne() to compare Scratch values')

def lit(x):
    if isinstance(x, E): return x
    if isinstance(x, bool): x = 'true' if x else 'false'
    return E(None, lit=x)

def rnd(a, b): return E('operator_random', {'FROM': a, 'TO': b})
def join(*p):
    r = p[0]
    for x in p[1:]: r = E('operator_join', {'STRING1': r, 'STRING2': x})
    return r
def letter(i, s): return E('operator_letter_of', {'LETTER': i, 'STRING': s})
def length(s): return E('operator_length', {'STRING': s})
def contains(s, t): return E('operator_contains', {'STRING1': s, 'STRING2': t}, bool_=True)
def mathop(name, x): return E('operator_mathop', {'NUM': x}, {'OPERATOR': name})
def floor(x): return mathop('floor', x)
def ceil(x): return mathop('ceiling', x)
def sqrt(x): return mathop('sqrt', x)
def absx(x): return mathop('abs', x)
def sin(x): return mathop('sin', x)
def cos(x): return mathop('cos', x)
def atan(x): return mathop('atan', x)
def maxe(a, b): return (lit(a) + b + absx(lit(a) - b)) / 2
def mine(a, b): return (lit(a) + b - absx(lit(a) - b)) / 2
def rround(x): return E('operator_round', {'NUM': x})

def key_down(k): return E('sensing_keypressed', {'KEY_OPTION': ('menu', 'sensing_keyoptions', 'KEY_OPTION', k)}, bool_=True)
def mouse_down(): return E('sensing_mousedown', bool_=True)
def mouse_x(): return E('sensing_mousex')
def mouse_y(): return E('sensing_mousey')
def timer(): return E('sensing_timer')
def days2000(): return E('sensing_dayssince2000')

# --------------------------------------------------------------- variables / lists
class Var(E):
    def __init__(self, tgt, name, vid, init):
        E.__init__(self, None, var=(name, vid))
        self.tgt, self.name, self.vid, self.init = tgt, name, vid, init
    def set(self, v): emit('data_setvariableto', {'VALUE': v}, {'VARIABLE': (self.name, self.vid)})
    def change(self, v=1): emit('data_changevariableby', {'VALUE': v}, {'VARIABLE': (self.name, self.vid)})

class ListE(E):
    def __init__(self, tgt, name, lid, init):
        E.__init__(self, None, lst=(name, lid))
        self.tgt, self.name, self.lid, self.init = tgt, name, lid, init
    def _f(self): return {'LIST': (self.name, self.lid)}
    def add(self, v): emit('data_addtolist', {'ITEM': v}, self._f())
    def delete(self, i): emit('data_deleteoflist', {'INDEX': i}, self._f())
    def clear(self): emit('data_deletealloflist', {}, self._f())
    def insert(self, i, v): emit('data_insertatlist', {'INDEX': i, 'ITEM': v}, self._f())
    def replace(self, i, v): emit('data_replaceitemoflist', {'INDEX': i, 'ITEM': v}, self._f())
    def item(self, i): return E('data_itemoflist', {'INDEX': i}, self._f())
    def length(self): return E('data_lengthoflist', {}, self._f())
    def has(self, v): return E('data_listcontainsitem', {'ITEM': v}, self._f(), bool_=True)
    def index(self, v): return E('data_itemnumoflist', {'ITEM': v}, self._f())

# --------------------------------------------------------------- materialising
def _lit_input(x):
    if isinstance(x, (int, float)) and not isinstance(x, bool):
        s = repr(x) if isinstance(x, float) else str(x)
        return [1, [4, s]]
    return [1, [10, str(x)]]

def mat(tgt, x, parent):
    """Turn a python value / E into an input value for a block of `tgt`."""
    x = lit(x)
    if x.lit is not None: return _lit_input(x.lit)
    if x.var: return [3, [12, x.var[0], x.var[1]], [10, '']]
    if x.lst: return [3, [13, x.lst[0], x.lst[1]], [10, '']]
    bid = build_block(tgt, x, parent)
    return [2, bid] if x.bool_ else [3, bid, [10, '']]

def emit(op, inputs=None, fields=None, mut=None):
    """Append a statement block to the sequence being built."""
    tgt = CTX.target
    e = E(op, inputs or {}, fields or {}, mut)
    bid = build_block(tgt, e, None)
    CTX.stack[-1].append(bid)
    return bid

def link(tgt, seq, parent=None):
    for i, bid in enumerate(seq):
        b = tgt.blocks[bid]
        b['next'] = seq[i + 1] if i + 1 < len(seq) else None
        b['parent'] = seq[i - 1] if i else parent
    return seq[0] if seq else None

# --------------------------------------------------------------- control structures
class _Sub:
    op = None
    def __init__(self, **inputs): self.inputs = inputs
    def __enter__(self):
        self.id = emit(self.op, self.inputs, mut=getattr(self, 'mut', None))
        CTX.stack.append([])
        return self
    def __exit__(self, *a):
        tgt = CTX.target
        seq = CTX.stack.pop()
        first = link(tgt, seq, self.id)
        if first: tgt.blocks[self.id]['inputs']['SUBSTACK'] = [2, first]
        return False

class If(_Sub):
    op = 'control_if'
    def __init__(self, cond): _Sub.__init__(self, CONDITION=cond)
class Else:
    def __enter__(self):
        tgt = CTX.target
        prev = CTX.stack[-1][-1]
        assert tgt.blocks[prev]['opcode'] == 'control_if', 'Else must follow If'
        tgt.blocks[prev]['opcode'] = 'control_if_else'
        self.id = prev
        CTX.stack.append([])
    def __exit__(self, *a):
        tgt = CTX.target
        seq = CTX.stack.pop(); first = link(tgt, seq, self.id)
        if first: tgt.blocks[self.id]['inputs']['SUBSTACK2'] = [2, first]
class Forever(_Sub):
    op = 'control_forever'
    def __init__(self): _Sub.__init__(self)
class Repeat(_Sub):
    op = 'control_repeat'
    def __init__(self, n): _Sub.__init__(self, TIMES=n)
class Until(_Sub):
    op = 'control_repeat_until'
    def __init__(self, cond): _Sub.__init__(self, CONDITION=cond)
class While(_Sub):
    op = 'control_repeat_until'
    def __init__(self, cond): _Sub.__init__(self, CONDITION=~cond)

def wait(s): emit('control_wait', {'DURATION': s})
def wait_until(c): emit('control_wait_until', {'CONDITION': c})
def stop_this(): emit('control_stop', {}, {'STOP_OPTION': 'this script'}, {'tagName': 'mutation', 'children': [], 'hasnext': 'false'})
def broadcast(msg, target=None): emit('event_broadcast', {'BROADCAST_INPUT': ('bcast', msg)})
def broadcast_wait(msg): emit('event_broadcastandwait', {'BROADCAST_INPUT': ('bcast', msg)})

# --------------------------------------------------------------- targets / scripts / procedures
class Proc:
    def __init__(self, tgt, name, args, warp):
        self.tgt, self.name, self.args, self.warp = tgt, name, args, warp
        self.argids = [uid('a') for _ in args]
        self.code = name + ''.join(' %s' for _ in args)
    def mutation(self, full=False):
        m = {'tagName': 'mutation', 'children': [], 'proccode': self.code, 'argumentids': json.dumps(self.argids), 'warp': 'true' if self.warp else 'false'}
        if full:
            m['argumentnames'] = json.dumps(self.args); m['argumentdefaults'] = json.dumps([''] * len(self.args))
        return m
    def __call__(self, *vals):
        assert len(vals) == len(self.args), (self.name, len(vals), len(self.args))
        emit('procedures_call', dict(zip(self.argids, vals)), None, self.mutation())
    def define(self):
        return Script(self.tgt, 'procedures_definition', proc=self)

class Script:
    def __init__(self, tgt, op, fields=None, proc=None, inputs=None):
        self.tgt, self.op, self.fields, self.proc, self.inputs = tgt, op, fields or {}, proc, inputs or {}
    def __enter__(self):
        CTX.prev = (CTX.target, CTX.stack)
        CTX.target = self.tgt; CTX.stack = [[]]
        tgt = self.tgt
        x, y = tgt.next_xy()
        self.hat = uid()
        b = {'opcode': self.op, 'next': None, 'parent': None, 'inputs': {}, 'fields': {}, 'shadow': False, 'topLevel': True, 'x': x, 'y': y}
        for k, v in self.fields.items():
            if isinstance(v, tuple) and v and v[0] == 'bcast': b['fields'][k] = [v[1], tgt.project.bcast_id(v[1])]
            else: b['fields'][k] = [v, None] if not isinstance(v, tuple) else list(v)
        tgt.blocks[self.hat] = b
        if self.proc:
            p = self.proc
            pid = uid()
            b['inputs']['custom_block'] = [1, pid]
            pb = {'opcode': 'procedures_prototype', 'next': None, 'parent': self.hat, 'inputs': {}, 'fields': {}, 'shadow': True, 'topLevel': False, 'mutation': p.mutation(True)}
            self.argrep = []
            for aid, an in zip(p.argids, p.args):
                rid = uid()
                tgt.blocks[rid] = {'opcode': 'argument_reporter_string_number', 'next': None, 'parent': pid, 'inputs': {}, 'fields': {'VALUE': [an, None]}, 'shadow': True, 'topLevel': False}
                pb['inputs'][aid] = [1, rid]
                self.argrep.append(E('argument_reporter_string_number', {}, {'VALUE': an}))
            tgt.blocks[pid] = pb
        return tuple(self.argrep) if self.proc and len(self.argrep) != 1 else (self.argrep[0] if self.proc else None)
    def __exit__(self, *a):
        seq = CTX.stack[0]
        first = link(self.tgt, seq, self.hat)
        self.tgt.blocks[self.hat]['next'] = first
        CTX.target, CTX.stack = CTX.prev
        return False

def when_flag(tgt): return Script(tgt, 'event_whenflagclicked')
def when_key(tgt, key): return Script(tgt, 'event_whenkeypressed', {'KEY_OPTION': key})
def when_msg(tgt, msg): return Script(tgt, 'event_whenbroadcastreceived', {'BROADCAST_OPTION': ('bcast', msg)})
def when_clicked(tgt): return Script(tgt, 'event_whenthisspriteclicked')

class Target:
    def __init__(self, project, name, stage=False):
        self.project, self.name, self.stage = project, name, stage
        self.vars, self.lists, self.blocks, self.costumes = {}, {}, {}, []
        self.y = 0; self.col = 0
        self.props = {}
    def next_xy(self):
        self.y += 1
        return (self.col * 420, (self.y - 1) * 40 if False else (self.y - 1) * 360)
    def var(self, name, init=0):
        if name in self.vars: return self.vars[name]
        v = Var(self, name, uid('v'), init); self.vars[name] = v; return v
    def list(self, name, init=None):
        if name in self.lists: return self.lists[name]
        l = ListE(self, name, uid('l'), init if init is not None else []); self.lists[name] = l; return l
    def proc(self, name, args=(), warp=True): return Proc(self, name, list(args), warp)
    def costume(self, name, svg, cx=0, cy=0):
        data = svg.encode('utf-8'); md5 = hashlib.md5(data).hexdigest()
        self.costumes.append({'assetId': md5, 'name': name, 'bitmapResolution': 1, 'md5ext': md5 + '.svg', 'dataFormat': 'svg', 'rotationCenterX': cx, 'rotationCenterY': cy, '_data': data})
        return len(self.costumes) - 1

    def json(self, project, order):
        gvars = project.stage.vars if not self.stage else {}
        d = {'isStage': self.stage, 'name': self.name,
             'variables': {v.vid: [v.name, v.init] for v in self.vars.values()},
             'lists': {l.lid: [l.name, l.init] for l in self.lists.values()},
             'broadcasts': {}, 'blocks': self.blocks, 'comments': {}, 'currentCostume': 0,
             'costumes': [{k: v for k, v in c.items() if k != '_data'} for c in self.costumes],
             'sounds': [], 'volume': 100, 'layerOrder': order}
        if self.stage:
            d['broadcasts'] = {bid: nm for nm, bid in project.bcasts.items()}
            d['tempo'] = 60; d['videoTransparency'] = 50; d['videoState'] = 'on'; d['textToSpeechLanguage'] = None
            if project.twconfig:
                cid = uid('c')
                d['comments'] = {cid: {'blockId': None, 'x': 0, 'y': 0, 'width': 350, 'height': 170, 'minimized': False,
                                       'text': ' Configuration for https://turbowarp.org/\nYou can move, resize, and minimize this comment, but don\'t edit it by hand. This comment can be deleted to remove the stored settings.\n// _twconfig_ ' + json.dumps(project.twconfig)}}
        else:
            p = dict({'visible': True, 'x': 0, 'y': 0, 'size': 100, 'direction': 90, 'draggable': False, 'rotationStyle': 'all around'}, **self.props)
            d.update(p)
        return d

class Project:
    def __init__(self):
        self.stage = Target(self, 'Stage', True)
        self.sprites = []
        self.bcasts = {}
        self.ext = {}
        self.twconfig = None
    def sprite(self, name, **props):
        t = Target(self, name); t.props = props; self.sprites.append(t); return t
    def bcast_id(self, name):
        if name not in self.bcasts: self.bcasts[name] = uid('m')
        return self.bcasts[name]
    def use(self, ext_id, url): self.ext[ext_id] = url

    def save(self, path):
        targets = [self.stage.json(self, 0)] + [s.json(self, i + 1) for i, s in enumerate(self.sprites)]
        proj = {'targets': targets, 'monitors': [], 'extensions': list(self.ext.keys()), 'extensionURLs': dict(self.ext),
                'meta': {'semver': '3.0.0', 'vm': '0.2.0-prerelease', 'agent': 'neon-veins-scratch-gen'}}
        with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            z.writestr('project.json', json.dumps(proj, ensure_ascii=False, separators=(',', ':')))
            seen = set()
            for t in [self.stage] + self.sprites:
                for c in t.costumes:
                    if c['md5ext'] not in seen: z.writestr(c['md5ext'], c['_data']); seen.add(c['md5ext'])
        return proj

# build_block: turns an E into a block (menu shadows, colours, broadcasts)
def build_block(tgt, e, parent, top=False):
    bid = uid()
    b = {'opcode': e.op, 'next': None, 'parent': parent, 'inputs': {}, 'fields': {}, 'shadow': False, 'topLevel': top}
    tgt.blocks[bid] = b
    for k, v in e.inputs.items():
        if isinstance(v, tuple) and v and v[0] == 'menu':
            _, sop, fname, val = v
            sid = uid()
            tgt.blocks[sid] = {'opcode': sop, 'next': None, 'parent': bid, 'inputs': {}, 'fields': {fname: [val, None]}, 'shadow': True, 'topLevel': False}
            b['inputs'][k] = [1, sid]
        elif isinstance(v, tuple) and v and v[0] == 'color':
            b['inputs'][k] = [1, [9, v[1]]]
        elif isinstance(v, tuple) and v and v[0] == 'bcast':
            b['inputs'][k] = [1, [11, v[1], tgt.project.bcast_id(v[1])]]
        else:
            b['inputs'][k] = mat(tgt, v, bid)
    for k, v in e.fields.items():
        if isinstance(v, tuple) and v and v[0] == 'bcast':
            b['fields'][k] = [v[1], tgt.project.bcast_id(v[1])]
        elif isinstance(v, tuple): b['fields'][k] = [v[0], v[1]]
        else: b['fields'][k] = [v, None]
    if e.mut: b['mutation'] = e.mut
    return bid

# --------------------------------------------------------------- statement helpers (current target)
def say(t): emit('looks_say', {'MESSAGE': t})
def show(): emit('looks_show')
def hide(): emit('looks_hide')
def goto(x, y): emit('motion_gotoxy', {'X': x, 'Y': y})
def setx(x): emit('motion_setx', {'X': x})
def sety(y): emit('motion_sety', {'Y': y})
def setsize(s): emit('looks_setsizeto', {'SIZE': s})
def switch_costume(c): emit('looks_switchcostumeto', {'COSTUME': ('menu', 'looks_costume', 'COSTUME', c)})
def effect(name, v): emit('looks_seteffectto', {'VALUE': v}, {'EFFECT': name})
def front(): emit('looks_gotofrontback', {}, {'FRONT_BACK': 'front'})
def timer_reset(): emit('sensing_resettimer')

def ext(ext_id, op, args=None, fields=None, reporter=False, boolean=False):
    """Call an extension block. args: name -> value (python / E / ('menu', shadow_opcode, field, value) / ('color', '#rrggbb')); fields: name -> value."""
    full = ext_id + '_' + op
    if reporter or boolean: return E(full, args or {}, fields or {}, bool_=boolean)
    emit(full, args or {}, fields or {})
