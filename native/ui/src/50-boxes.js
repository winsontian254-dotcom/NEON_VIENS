/* ---- the box tree: one Box per rendered element, kept between layouts ---- */
const BLOCK = 0, INLINE = 1, FLEX = 2, GRID = 3, TABLE = 4, REPL = 5, TEXT = 6, BRK = 7;
class Box {
  constructor(el, st, kind) {
    this.el = el; this.st = st; this.kind = kind; this.ps = null; this.ch = EMPTY; this.par = null; this.blk = true; this.anon = false; this.node = null; this.str = '';
    this.x = this.y = this.w = this.h = 0; this.ax = this.ay = 0; this.org = null; this.cb = null; this.z = 1;
    this.mt = this.mr = this.mb = this.ml = 0; this.bt = this.br = this.bb = this.bl = 0; this.pt = this.pr = this.pb = this.pl = 0;
    this.base = 0; this.base2 = 0; this.mT = null; this.mB = null; this.lines = null; this.items = null; this.ifc = false; this.mm = null; this.frags = null;
    this.lk = false; this.lcw = this.lch = this.lfw = this.lfh = 0; this.lfit = false; this.pend = EMPTY; this.sx = this.sy = 0; this.shh = this.sww = 0; this.ovr = this.ovb = 0;
    this.stx = this.sty = 0; this.sal = null; this.absk = null; this.clip = null; this.area = null; this.vr = null; this.vok = false; this.layer = false; this.sc = null; this.pk = -2; this.stale = false; this.chg = false; this.pax = this.pay = this.pw = this.ph = NaN; this.inner = null; this.cin = null; this.scr = false; this.sticky = false; this.src = null; this.sorg = undefined; this.ib = null; this.bfc = false;
  }
}
const isAbs = st => st.position === 'absolute' || st.position === 'fixed';
const REPLACED = new Set(['canvas', 'img', 'input', 'textarea', 'select', 'svg', 'video', 'iframe']);
const KIND = { block: BLOCK, 'inline-block': BLOCK, 'list-item': BLOCK, 'webkit-box': BLOCK, 'flow-root': BLOCK, inline: INLINE, flex: FLEX, 'inline-flex': FLEX, grid: GRID, 'inline-grid': GRID, table: TABLE, 'inline-table': TABLE, 'table-row-group': BLOCK, 'table-header-group': BLOCK, 'table-footer-group': BLOCK, 'table-row': BLOCK, 'table-cell': BLOCK, 'table-caption': BLOCK, contents: BLOCK };
const inlineLevel = d => d.startsWith('inline');

function setupBox(b, parKind) {   // everything that follows from the style alone
  const st = b.st, abs = isAbs(st), d = st.display, item = parKind === FLEX || parKind === GRID; b.z = st._z; b.blk = abs || item || !inlineLevel(d) || st.float !== 'none';
  const r = b.el && !b.ps && REPLACED.has(b.el._t); b.kind = r ? REPL : d === 'inline' && b.blk ? BLOCK : KIND[d] !== undefined ? KIND[d] : BLOCK;
  b.bt = st.borderTopStyle === 'none' || st.borderTopStyle === 'hidden' ? 0 : st.borderTopWidth; b.br = st.borderRightStyle === 'none' || st.borderRightStyle === 'hidden' ? 0 : st.borderRightWidth; b.bb = st.borderBottomStyle === 'none' || st.borderBottomStyle === 'hidden' ? 0 : st.borderBottomWidth; b.bl = st.borderLeftStyle === 'none' || st.borderLeftStyle === 'hidden' ? 0 : st.borderLeftWidth;
  b.bfc = abs || item || !b.blk || b.kind !== BLOCK || st.overflowX !== 'visible' || st.overflowY !== 'visible' || d === 'table-cell' || d === 'flow-root' || d === 'webkit-box' || (b.el && b.el._t === 'button') || parKind === -1;
}
function anonStyle(st) { if (st._anon) return st._anon; const a = newStyle(st); a.display = 'block'; a._z = st._z; a.vars = st.vars; a._font = st._font; return st._anon = a; }
function boxFor(el, parKind) {   // the (reused) box of an element, children included; null when it is not rendered
  const st = el._as || el._cs; if (!st || st.display === 'none') { if (el._box) dropBoxes(el); return null; }
  if (st.display === 'contents') return null;
  let b = el._box; const fresh = !b || b.pk !== parKind; if (!b) b = el._box = new Box(el, st, 0); b.st = st; b.pk = parKind; setupBox(b, parKind);
  if (fresh || el._bd || b.stale) { el._bd = false; b.stale = false; fillBox(b); }
  return b;
}
function kids(el, out, b) {
  const pb = pseudoBox(el, 'before', b); if (pb) out.push(pb);
  if (b.kind !== REPL && !(el._t === 'details' && !el.hasAttribute('open'))) nodeBoxes(el, out, b); else if (el._t === 'details') for (const c of el._c) if (c._t === 'summary') { const x = boxFor(c, b.kind); if (x) out.push(x); }
  const pa = pseudoBox(el, 'after', b); if (pa) out.push(pa);
}
function nodeBoxes(el, out, b) {
  for (const c of el._c) {
    if (c.nodeType === 3) { if (c._d) { const t = new Box(null, b.st, TEXT); t.node = c; t.str = c._d; t.blk = false; t.src = el; out.push(t); } }
    else if (c.nodeType === 1) { if (c._t === 'br') { const t = new Box(c, b.st, BRK); t.blk = false; c._box = t; out.push(t); continue; } const s = c._as || c._cs; if (s && s.display === 'contents') { nodeBoxes(c, out, b); continue; } const x = boxFor(c, b.kind); if (x) out.push(x); }
  }
}
function pseudoBox(el, ps, b) {
  const st = ps === 'before' ? (el._asb || el._csb) : (el._asa || el._csa), slot = ps === 'before' ? '_bb' : '_ba'; if (!st || st.display === 'none' || st.content === 'none' || st.content === 'normal') { if (el[slot]) damageBox(el[slot]); el[slot] = null; return null; }
  let p = el[slot]; if (!p) p = el[slot] = new Box(el, st, 0); p.st = st; p.ps = ps; p.pk = b.kind; p.par = b; setupBox(p, b.kind); const t = contentText(st.content, el); p.ch = EMPTY; if (t) { const x = new Box(null, st, TEXT); x.str = t; x.blk = false; x.par = p; x.src = el; p.ch = [x]; } wrapKids(p); fresh(p); p.vok = false; return p;
}
function contentText(c, el) { let s = ''; for (const k of split(c, ' ')) { if (k[0] === '"' || k[0] === "'") s += k.slice(1, -1).replace(/\\([0-9a-f]{1,6})\s?/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, '$1'); else if (/^attr\(/.test(k)) s += el.getAttribute(fnArgs(k).trim()) || ''; } return s; }
function fresh(b) { b.lk = false; b.mm = null; b.items = null; }
const elKids = (l, out) => { for (const c of l) if (c.anon) elKids(c.ch, out); else if (c.kind !== TEXT) out.push(c); return out; };
function fillBox(b) { const was = b.ch, l = []; kids(b.el, l, b); b.ch = l; for (const c of l) c.par = b; wrapKids(b); fresh(b); if (!doc._order) { const x = elKids(was, []), y = elKids(b.ch, []); if (x.length !== y.length || y.some((c, i) => c !== x[i])) doc._order = true; } }
const blank = b => b.kind === TEXT && /^[ \t\r\n]*$/.test(b.str) && !/pre/.test(b.st.whiteSpace);
function wrapKids(b) {   // anonymous blocks round inline runs that sit next to blocks (or in a flex / grid container)
  b.ifc = false; if (b.kind === INLINE || b.kind === REPL || b.kind === TABLE) return; const l = b.ch, box = b.kind === FLEX || b.kind === GRID;
  if (!box) { let blk = false, inl = false; for (const c of l) if (isAbs(c.st) && c.kind !== TEXT) continue; else if (c.blk) blk = true; else if (!blank(c)) inl = true; if (!blk) { b.ifc = true; return; } if (!inl) { b.ch = l.filter(c => !blank(c)); return; } }
  const out = []; let run = null; const flushRun = () => { if (!run) return; if (run.some(c => !blank(c))) { const a = new Box(null, anonStyle(b.st), BLOCK); a.anon = true; a.par = b; a.blk = true; a.bfc = box; a.z = b.z; a.ch = run; a.ifc = true; a.src = b.el; for (const c of run) c.par = a; out.push(a); } run = null; };
  for (const c of l) { if (c.blk && !(isAbs(c.st) && run && !box)) { flushRun(); out.push(c); } else (run || (run = [])).push(c); } flushRun(); b.ch = out;
}
function dropBoxes(el) { if (el._box) { damageBox(el._box); doc._roots.delete(el._box); el._box = null; } el._bb = el._ba = null; for (const c of el._c) if (c.nodeType === 1) dropBoxes(c); }
/* a box whose content or style changed: forget cached sizes up to the nearest layout root (an absolutely placed box: nothing outside depends on its size) */
function dirtyLayout(b) { for (; b; b = b.par) { b.lk = false; b.mm = null; b.items = null; if (!b.par || (b.absk !== null && isAbs(b.st))) { doc._roots.add(b); return; } } }
