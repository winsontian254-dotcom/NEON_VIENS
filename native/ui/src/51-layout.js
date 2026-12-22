/* ---- layout. Sizes are border-box device pixels, positions are relative to `org` (the containing block's border box) ---- */
const same = Object.is, NAN = NaN, dfn = x => x === x;
function edges(b, cw) {   // margins and padding against the containing width
  const st = b.st, c = dfn(cw) ? cw : 0, m = v => v === 'auto' ? 0 : typeof v === 'number' ? v : rl(v, c), p = v => typeof v === 'number' ? v : rl(v, c);
  b.mt = m(st.marginTop); b.mr = m(st.marginRight); b.mb = m(st.marginBottom); b.ml = m(st.marginLeft); b.pt = p(st.paddingTop); b.pr = p(st.paddingRight); b.pb = p(st.paddingBottom); b.pl = p(st.paddingLeft);
}
const boxX = b => b.bl + b.br + b.pl + b.pr, boxY = b => b.bt + b.bb + b.pt + b.pb;
const toBox = (b, v, e) => b.st.boxSizing === 'border-box' ? Math.max(v, e) : v + e;
const defLen = (v, base) => typeof v === 'number' || (typeof v === 'object' && v !== null && (dfn(base) || !isPct(v)));   // resolvable?
function clampW(b, w, cw) { const st = b.st, e = boxX(b); if (defLen(st.maxWidth, cw)) w = Math.min(w, toBox(b, rl(st.maxWidth, cw), e)); else if (st.maxWidth === 'min-content') w = Math.min(w, intrinsic(b)[0]); if (defLen(st.minWidth, cw)) w = Math.max(w, toBox(b, rl(st.minWidth, cw), e)); else if (st.minWidth === 'min-content') w = Math.max(w, intrinsic(b)[0]); else if (st.minWidth === 'max-content') w = Math.max(w, intrinsic(b)[1]); return Math.max(w, e); }
function clampH(b, h, ch) { const st = b.st, e = boxY(b); if (defLen(st.maxHeight, ch)) h = Math.min(h, toBox(b, rl(st.maxHeight, ch), e)); if (defLen(st.minHeight, ch)) h = Math.max(h, toBox(b, rl(st.minHeight, ch), e)); return Math.max(h, e); }

/* natural size of a replaced element: [w, h, ratio] content box; NaN = none */
function natural(b) {
  const el = b.el, z = b.z, t = el._t; if (t === 'canvas') return [el.width * z, el.height * z, el.width / el.height || NAN];
  if (t === 'img') { const w = el.width, h = el.height; return [w * z, h * z, w && h ? w / h : NAN]; }
  if (t === 'svg') { const a = el.getAttribute('width'), c = el.getAttribute('height'), vb = (el.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number), w = a && !/%/.test(a) ? parseFloat(a) * z : NAN, h = c && !/%/.test(c) ? parseFloat(c) * z : NAN; return [w, h, vb.length === 4 && vb[3] ? vb[2] / vb[3] : dfn(w) && dfn(h) ? w / h : NAN]; }
  if (t === 'input') { const y = el.type; if (y === 'checkbox' || y === 'radio') return [13 * z, 13 * z, NAN]; if (y === 'range') return [129 * z, 16 * z, NAN]; const f = fontOf(b.st); return [(+el.getAttribute('size') || 20) * b.st.fontSize * .55, Math.max(lineH(b.st), f.asc + f.desc), NAN]; }
  if (t === 'textarea') return [(+el.getAttribute('cols') || 20) * b.st.fontSize * .55, (+el.getAttribute('rows') || 2) * lineH(b.st), NAN];
  if (t === 'select') { let w = 0; for (const o of el.options) w = Math.max(w, textW(o.text, b.st)); return [w + 22 * z, lineH(b.st), NAN]; }
  return [300 * z, 150 * z, NAN];
}
function layoutReplaced(b, cw, ch, fw, fh) {
  const st = b.st, ex = boxX(b), ey = boxY(b), n = natural(b); let r = st.aspectRatio || n[2], w = fw, h = fh; const autoSvg = b.el._t === 'svg' && !dfn(n[0]);
  const sw = defLen(st.width, cw) ? toBox(b, rl(st.width, cw), ex) : NAN, sh = defLen(st.height, ch) ? toBox(b, rl(st.height, ch), ey) : NAN;
  if (!dfn(w)) w = sw; if (!dfn(h)) h = sh;
  if (!dfn(w)) w = dfn(h) && dfn(r) ? (h - ey) * r + ex : dfn(n[0]) ? n[0] + ex : dfn(cw) && dfn(r) ? cw - b.ml - b.mr : 300 * b.z + ex;
  if (!dfn(fw)) w = clampW(b, w, cw); if (!dfn(h)) h = dfn(r) && (autoSvg || dfn(sw) || dfn(fw) || w !== n[0] + ex) ? (w - ex) / r + ey : dfn(n[1]) ? n[1] + ey : 150 * b.z + ey;
  if (!dfn(fh)) { const h2 = clampH(b, h, ch); if (h2 !== h && dfn(r) && !dfn(sw) && !dfn(fw)) w = (h2 - ey) * r + ex; h = h2; }
  b.w = w; b.h = h; b.base = b.base2 = h + b.mb;
  if (b.el._t === 'input' && b.el.type !== 'checkbox' && b.el.type !== 'radio' && b.el.type !== 'range') { const f = fontOf(st), lh = Math.max(lineH(st), 0); b.base = b.base2 = b.bt + b.pt + (h - ey - lh) / 2 + Math.floor((lh - f.asc - f.desc) / 2) + f.asc; }
}

function layout(b, cw, ch, fw, fh, fit) {
  if (b.lk && same(b.lcw, cw) && same(b.lch, ch) && same(b.lfw, fw) && same(b.lfh, fh) && b.lfit === !!fit) return;
  b.lk = true; b.lcw = cw; b.lch = ch; b.lfw = fw; b.lfh = fh; b.lfit = !!fit; doc._nl++; b.pend = EMPTY; b.frags = null;
  edges(b, cw); if (b.kind === REPL) { layoutReplaced(b, cw, ch, fw, fh); b.mT = b.mB = null; return; }
  const st = b.st, ex = boxX(b), ey = boxY(b); let w = fw, h = fh, ar = st.aspectRatio;
  if (!dfn(h) && defLen(st.height, ch)) h = clampH(b, toBox(b, rl(st.height, ch), ey), ch);
  if (!dfn(w)) {
    const s = st.width;
    if (defLen(s, cw)) w = toBox(b, rl(s, cw), ex); else if (s === 'min-content') w = intrinsic(b)[0]; else if (s === 'max-content') w = intrinsic(b)[1];
    else if (ar && dfn(h) && (fit || isAbs(st))) w = (h - ey) * ar + ex; else if (fit || s === 'fit-content' || b.kind === TABLE) { const mm = intrinsic(b); w = Math.max(mm[0], Math.min(mm[1], cw - b.ml - b.mr)); } else if (b.el && b.el._t === 'button' && !b.ps) { const mm = intrinsic(b); edges(b, cw); w = Math.max(mm[0], Math.min(mm[1], cw - b.ml - b.mr)); } else w = cw - b.ml - b.mr;
    w = clampW(b, w, cw);
  }
  if (ar && !dfn(h)) h = clampH(b, (w - ex) / ar + ey, ch);
  b.w = w; const iw = Math.max(0, w - ex), ih = dfn(h) ? Math.max(0, h - ey) : NAN; let c = content(b, iw, ih);
  if (dfn(h)) b.h = h; else {
    const nat = c + ey; b.h = clampH(b, nat, ch);
    if (b.h !== nat && (b.kind === FLEX || (b.kind === GRID && b.h > nat) || b.st.display === 'table-cell')) { b.pend = EMPTY; content(b, iw, b.h - ey); }
  }
  if (b.el && b.el._t === 'button' && b.kind === BLOCK && !b.ps) { const sp = b.h - ey - c; if (sp !== 0) shiftKids(b, sp / 2); }
  b.shh = 0;
}
function shiftKids(b, d) { if (b.lines) { for (const l of b.lines) l.y += d; for (const it of b.items) if (it.b && it.b.org === b && it.k !== 'o' && it.k !== 'c') it.b.y += d; if (b.ib) for (const f of b.ib) f.y += d; } else for (const c of b.ch) if (c.org === b) c.y += d; b.base += d; b.base2 += d; }
const pushPend = (b, c) => { if (b.pend === EMPTY) b.pend = []; if (Array.isArray(c)) b.pend.push(...c); else b.pend.push(c); };
function content(b, iw, ih) {
  switch (b.kind) { case FLEX: return layoutFlex(b, iw, ih); case GRID: return layoutGrid(b, iw, ih); case TABLE: return layoutTable(b, iw, ih); }
  if (b.ifc) return layoutInline(b, iw, ih); return layoutBlocks(b, iw, ih);
}
const child = (b, c, x, y) => { c.org = b; c.x = x; c.y = y; if (c.pend.length) pushPend(b, c.pend); };

/* ---- block formatting ---- */
const mz = () => ({ p: 0, n: 0 }), mAdd = (m, v) => { if (v > 0) m.p = Math.max(m.p, v); else m.n = Math.min(m.n, v); return m; }, mMix = (a, b) => { a.p = Math.max(a.p, b.p); a.n = Math.min(a.n, b.n); return a; };
function layoutBlocks(b, iw, ih) {
  b.lines = null; const x0 = b.bl + b.pl, y0 = b.bt + b.pt, open = !b.bfc; let y = 0, pm = mz(), first = true, topOpen = open && !b.bt && !b.pt; b.mT = mAdd(mz(), b.mt); b.mB = mAdd(mz(), b.mb); b.base = NAN; b.base2 = NAN;
  for (const c of b.ch) {
    if (isAbs(c.st)) { c.par = b; c.stx = x0; c.sty = y0 + y + (first && topOpen ? 0 : pm.p + pm.n); c.sal = null; c.sorg = b; pushPend(b, c); continue; }
    layout(c, iw, ih, NAN, NAN, false); const cT = c.mT || mAdd(mz(), c.mt), cB = c.mB || mAdd(mz(), c.mb);
    let x = x0 + c.ml; const free = iw - c.w; if (c.st.marginLeft === 'auto') x = x0 + Math.max(0, c.st.marginRight === 'auto' ? free / 2 : free - c.mr);
    if (c.h === 0 && !c.bfc && !(c.lines && c.lines.some(l => l.h > 0)) && !c.bt && !c.bb && !c.pt && !c.pb) { if (first && topOpen) mMix(mMix(b.mT, cT), cB); else mMix(mMix(pm, cT), cB); child(b, c, x, y0 + y + (first && topOpen ? 0 : pm.p + pm.n)); continue; }
    if (first && topOpen) mMix(b.mT, cT); else { mMix(pm, cT); y += pm.p + pm.n; } first = false;
    child(b, c, x, y0 + y); if (!dfn(b.base) && dfn(c.base) && c.kind !== REPL) b.base = c.y + c.base; if (dfn(c.base2) && c.kind !== REPL) b.base2 = c.y + c.base2; y += c.h; pm = mMix(mz(), cB);
  }
  if (first && topOpen && pm.p + pm.n === 0) return y; if (open && !b.bb && !b.pb && b.st.height === 'auto' && !defLen(b.st.minHeight, ih)) mMix(b.mB, pm); else y += pm.p + pm.n;
  return y;
}

/* ---- inline formatting ---- */
function flatten(b) {   // the inline content as a flat list; white space is collapsed across element borders
  const out = []; let sp = true;
  const go = (l, par) => {
    for (const c of l) {
      if (c.kind === TEXT) {
        const ws = c.st.whiteSpace, pre = ws === 'pre' || ws === 'pre-wrap' || ws === 'break-spaces'; let s = c.str; if (c.node) s = c.str = c.node._d;
        if (!pre) { s = ws === 'pre-line' ? s.replace(/[ \t\r]+/g, ' ').replace(/ ?\n ?/g, '\n') : s.replace(/[ \t\r\n]+/g, ' '); if (sp && s[0] === ' ') s = s.slice(1); if (!s) continue; sp = /[ \n]$/.test(s); } else { sp = false; s = s.replace(/\r/g, ''); if (!s) continue; }
        s = transformText(s, c.st.textTransform); out.push({ k: 't', c, st: c.st, segs: segments(s, c.st, pre || ws === 'pre-line'), nw: ws === 'nowrap' || ws === 'pre' });
      } else if (c.kind === BRK) { out.push({ k: 'br', c }); sp = true; } else if (isAbs(c.st)) { c.par = par; out.push({ k: 'x', b: c }); }
      else if (c.blk) { c.par = par; out.push({ k: 'b', b: c }); sp = true; } else if (c.kind === INLINE) { out.push({ k: 'o', b: c }); go(c.ch, c); out.push({ k: 'c', b: c }); } else { out.push({ k: 'a', b: c }); sp = false; }
    }
  };
  go(b.ch, b); return out;
}
const strut = st => { const f = fontOf(st), lh = lineH(st); if (st.lineHeight === 'normal') { const g = f.lh - f.asc - f.desc; return [f.asc + Math.floor(g / 2), f.desc + g - Math.floor(g / 2)]; } const a = f.asc + Math.floor((lh - f.asc - f.desc) / 2); return [a, lh - a]; };
function layoutInline(b, iw, ih) {
  const st = b.st, items = b.items || (b.items = flatten(b)), lines = []; b.lines = lines; b.mT = mAdd(mz(), b.mt); b.mB = mAdd(mz(), b.mb); b.ib = null; b.base = b.base2 = NAN;
  const x0 = b.bl + b.pl, y0 = b.bt + b.pt, wrapPar = st.whiteSpace !== 'nowrap' && st.whiteSpace !== 'pre', eps = .02; let y = 0, line = null;
  const open = []; let ind = st.textIndent ? rl(st.textIndent, iw) : 0;
  const newLine = () => { line = { p: [], x: ind, y: 0, h: 0, base: 0, w: 0, tr: 0, any: false }; ind = 0; for (const o of open) line.p.push({ k: 'o', b: o, x: line.x, w: 0, cont: true }); };
  const endLine = last => {
    if (!line) return; const L1 = line; for (const o of open) L1.p.push({ k: 'c', b: o, x: L1.x, w: 0, cont: true });
    if (!L1.any && !L1.p.some(p => p.k === 'a' || p.k === 'br' || (p.k === 'o' && !p.cont && (p.w || boxX(p.b))))) { if (L1.p.length) { L1.h = 0; lines.push(finish(L1, true)); } line = null; return; }
    lines.push(finish(L1, false)); line = null;
  };
  const finish = (ln, ghost) => {   // vertical placement, alignment, fragments
    const S0 = strut(st); let A = S0[0], D = S0[1]; const sh = new Map(), late = [];
    const shiftOf = bx => { if (bx === b || !bx || bx.kind !== INLINE) return 0; let v = sh.get(bx); if (v !== undefined) return v; const p = shiftOf(bx.par), va = bx.st.verticalAlign, pf = fontOf((bx.par || b).st); v = p; if (typeof va === 'number') v = p - va; else if (va === 'super') v = p - pf.size / 3; else if (va === 'sub') v = p + pf.size / 5; else if (typeof va === 'object') v = p - rl(va, lineH(bx.st)); else if (va === 'middle') { const f = fontOf(bx.st); v = p - pf.xh / 2 + (f.asc - f.desc) / 2; } sh.set(bx, v); return v; };
    if (!ghost) for (const p of ln.p) {
      if (p.k === 'o') { const s = strut(p.b.st), v = shiftOf(p.b); A = Math.max(A, s[0] - v); D = Math.max(D, s[1] + v); }
      else if (p.k === 't') { const pb = p.c.par, v = p.v = shiftOf(pb); if (p.st.lineHeight === 'normal') { const f = fontOf(p.st); for (const r of f.shape(p.s).runs) if (r.i) { const q = f.faces[r.i].f, a = Math.round(q.asc * f.size), d = Math.round(q.desc * f.size), g = Math.round(q.gap * f.size); A = Math.max(A, a + Math.floor(g / 2) - v); D = Math.max(D, d + g - Math.floor(g / 2) + v); } } }
      else if (p.k === 'a') { const c = p.b, va = c.st.verticalAlign, m = c.h + c.mt + c.mb, pv = shiftOf(c.par); let t; if (va === 'top' || va === 'bottom') { late.push(p); continue; } const cb = dfn(c.base2) && (c.st.overflowY === 'visible' || (c.el && c.el._t === 'button') || c.kind === FLEX || c.kind === GRID || c.kind === REPL) ? (c.kind === FLEX || c.kind === GRID || c.kind === REPL ? c.base : c.base2) + c.mt : m; if (va === 'middle') { t = pv - fontOf((c.par || b).st).xh / 2 - m / 2; } else if (typeof va === 'number') t = pv - va - cb; else if (va === 'text-top') t = pv - fontOf(c.par.st).asc; else if (va === 'text-bottom') t = pv + fontOf(c.par.st).desc - m; else t = pv - cb; p.t = t; A = Math.max(A, -t); D = Math.max(D, t + m); }
    }
    for (const p of late) { const m = p.b.h + p.b.mt + p.b.mb; if (m > A + D) { if (p.b.st.verticalAlign === 'top') D = m - A; else A = m - D; } p.t = p.b.st.verticalAlign === 'top' ? -A : D - m; }
    if (ln.tr) for (let k = ln.p.length - 1; k >= 0 && ln.p[k].k === 'c' && !(ln.p[k].w && !ln.p[k].cont); k--) ln.p[k].x -= ln.tr; ln.h = ghost ? 0 : A + D; ln.base = ghost ? 0 : A; ln.w = ln.x - ln.tr;
    const al = st.textAlign, free = iw - ln.w, off = free <= 0 ? 0 : al === 'center' || al === '-webkit-center' ? free / 2 : al === 'right' || al === 'end' ? free : 0;
    ln.y = y; ln.off = off; y += ln.h;
    const start = new Map(); for (const p of ln.p) {
      p.x += off + x0;
      if (p.k === 'a') child(b, p.b, p.x + p.b.ml, y0 + ln.y + ln.base + p.t + p.b.mt);
      else if (p.k === 'o') start.set(p.b, p.x + (p.cont ? 0 : p.b.ml)); else if (p.k === 'c') { const f = fontOf(p.b.st), v = shiftOf(p.b), c = p.b, X = start.get(c) || 0, fr = { b: c, x: X, y: y0 + ln.y + ln.base + v - f.asc - c.bt - c.pt, w: p.x + (p.cont ? 0 : p.w - c.mr) - X, h: f.asc + f.desc + c.bt + c.pt + c.bb + c.pb, first: !(c.frags && c.frags.length), last: !p.cont }; (c.frags || (c.frags = [])).push(fr); (b.ib || (b.ib = [])).push(fr); }
    }
    ln.y += y0; return ln;
  };
  const place = unit => {   // one unbreakable run of pieces
    let W = 0; for (const p of unit) W += p.w; const tail = unit.length ? unit[unit.length - 1].sp || 0 : 0;
    if (!line) newLine(); const real = unit.some(p => p.k === 'a' || (p.k === 't' && p.s));
    if (real && line.any && line.x + W > iw + eps) { endLine(); newLine(); }
    if (W > iw + eps && !line.any && unit.some(p => p.k === 't' && (p.st.overflowWrap !== 'normal' || p.st.wordBreak === 'break-word'))) { splitUnit(unit); return; }
    for (const p of unit) { if (p.k === 'o') open.push(p.b); else if (p.k === 'c') open.splice(open.lastIndexOf(p.b), 1); p.x = line.x; line.x += p.w + (p.sp || 0); if (p.k === 't') { const l = line.p[line.p.length - 1]; if (l && l.k === 't' && l.it === p.it && !line.brk) { l.s += ' '.repeat(l.ns) + p.s; l.w = p.x + p.w - l.x; l.sp = p.sp; l.ns = p.ns; } else line.p.push(p); if (p.s || p.pre) line.any = true; line.tr = p.pre ? 0 : p.sp || 0; } else { line.p.push(p); if (p.k === 'a') line.any = true; if (p.k !== 'o' || p.w) line.tr = p.k === 'c' && !p.w ? line.tr : 0; } }
  };
  const splitUnit = unit => { for (const p of unit) { if (p.k !== 't') { place([p]); continue; } let cur = ''; const flushC = (s, sp, ns) => { const r = fontOf(p.st).shape(s); const q = { k: 't', it: {}, c: p.c, st: p.st, s, w: r.w + r.n * p.st.letterSpacing, sp, ns }; if (!line) newLine(); q.x = line.x; line.x += q.w + sp; line.p.push(q); line.any = true; line.tr = sp; }; for (const ch of p.s) { const x = line ? line.x : 0; if (cur && x + textW(cur + ch, p.st) > iw + eps) { flushC(cur, 0, 0); endLine(); newLine(); cur = ch; } else cur += ch; } flushC(cur, p.sp, p.ns); } };
  let unit = [];
  const flushUnit = () => { if (unit.length) { place(unit); unit = []; } };
  for (const it of items) {
    if (it.k === 't') { for (const s of it.segs) { if (!(s.br && !s.s && !s.ns)) unit.push({ k: 't', it, c: it.c, st: it.st, s: s.s, w: s.w, sp: s.sp, ns: s.ns, x: 0 }); if (s.e && !it.nw) flushUnit(); if (s.br) { flushUnit(); if (!line) newLine(); line.any = true; endLine(); } } }
    else if (it.k === 'o') { edges(it.b, iw); it.b.frags = null; it.b.org = b; unit.push({ k: 'o', b: it.b, w: it.b.ml + it.b.bl + it.b.pl, x: 0 }); } else if (it.k === 'c') { unit.push({ k: 'c', b: it.b, w: it.b.mr + it.b.br + it.b.pr, x: 0 }); }
    else if (it.k === 'a') { if (wrapPar && unit.some(p => p.k !== 'o')) { const tailO = []; while (unit.length && unit[unit.length - 1].k === 'o') tailO.unshift(unit.pop()); flushUnit(); unit = tailO; } layout(it.b, iw, ih, NAN, NAN, true); unit.push({ k: 'a', b: it.b, w: it.b.w + it.b.ml + it.b.mr, x: 0 }); if (wrapPar) flushUnit(); }
    else if (it.k === 'br') { flushUnit(); if (!line) newLine(); line.p.push({ k: 'br', c: it.c, x: line.x, w: 0 }); it.c.x = line.x + x0; it.c.org = b; endLine(); }
    else if (it.k === 'x') { const c = it.b; flushUnit(); c.stx = x0 + (line ? line.x : 0); c.sty = y0 + y; c.sal = !line && st.textAlign === 'center' ? { ic: iw } : null; c.sorg = b; pushPend(b, c); }
    else if (it.k === 'b') { flushUnit(); endLine(); const c = it.b; layout(c, iw, ih, NAN, NAN, false); y += c.mt; child(b, c, x0 + c.ml, y0 + y); y += c.h + c.mb; }
  }
  flushUnit(); endLine();
  const real = lines.filter(l => l.h > 0), clamp = st.webkitLineClamp;
  if (clamp && real.length > clamp) { const L1 = real[clamp - 1]; ellipsis(L1, x0, iw, true); lines.length = lines.indexOf(L1) + 1; y = L1.y - y0 + L1.h; } else if (st.textOverflow === 'ellipsis' && st.overflowX !== 'visible') for (const l of real) if (l.w > iw + eps) ellipsis(l, x0, iw);
  if (real.length) { b.base = real[0].y + real[0].base; const l = real[Math.min(real.length, clamp || 1e9) - 1]; b.base2 = l.y + l.base; }
  for (const it of items) if (it.k === 'c') fragBox(it.b);
  return y;
}
function fragBox(c) { const f = c.frags; if (!f || !f.length) { c.w = c.h = 0; return; } let x = Infinity, y = Infinity, r = -Infinity, q = -Infinity; for (const k of f) { x = Math.min(x, k.x); y = Math.min(y, k.y); r = Math.max(r, k.x + k.w); q = Math.max(q, k.y + k.h); } c.x = x; c.y = y; c.w = r - x; c.h = q - y; }
function ellipsis(l, x0, iw, force) {
  let last = null; for (const p of l.p) if (p.k === 't') last = p; if (!last) return; const lim = x0 + iw;
  for (let i = 0; i < l.p.length; i++) { const p = l.p[i]; if (p.k !== 't') continue; const e = textW('…', p.st) - p.st.letterSpacing; if (p.x + p.w + (p === last && !force ? 0 : e) <= lim && !(force && p === last)) continue; let s = [...p.s]; while (s.length && p.x + textW(s.join(''), p.st) + e > lim) s.pop(); p.s = s.join('').replace(/\s+$/, '') + '…'; p.w = textW(p.s, p.st); for (let j = i + 1; j < l.p.length; j++) if (l.p[j].k === 't') { l.p[j].s = ''; l.p[j].w = 0; } break; }
}
function inlineIntrinsic(b) {
  const items = b.items || (b.items = flatten(b)); let mn = 0, mx = 0, cur = 0, run = 0, tr = 0, ct = 0; const nw = b.st.whiteSpace === 'nowrap' || b.st.whiteSpace === 'pre'; const brk = () => { mn = Math.max(mn, cur); cur = 0; ct = 0; }, nl = () => { cur -= ct; brk(); mx = Math.max(mx, run - tr); run = 0; tr = 0; };
  for (const it of items) {
    if (it.k === 't') { const bw = it.st.wordBreak === 'break-word' || it.st.overflowWrap === 'anywhere'; for (const s of it.segs) { if (bw) mn = Math.max(mn, s.w / Math.max(1, s.s.length)); else cur += s.w; run += s.w + s.sp; tr = s.sp; if (s.e && !it.nw) brk(); else { ct = bw ? 0 : s.sp; cur += ct; } if (s.br) nl(); } }
    else if (it.k === 'o') { edges(it.b, NAN); const w = it.b.ml + it.b.bl + it.b.pl; cur += w; run += w; if (w) tr = ct = 0; } else if (it.k === 'c') { const w = it.b.mr + it.b.br + it.b.pr; cur += w; run += w; if (w) tr = ct = 0; }
    else if (it.k === 'a') { const m = intrinsic(it.b), e = it.b.ml + it.b.mr; if (!nw) brk(); cur += m[0] + e; run += m[1] + e; tr = ct = 0; if (!nw) brk(); } else if (it.k === 'br') nl(); else if (it.k === 'b') { nl(); const m = intrinsic(it.b), e = it.b.ml + it.b.mr; mn = Math.max(mn, m[0] + e); mx = Math.max(mx, m[1] + e); }
  }
  nl(); return [mn, mx];
}

/* min-content and max-content border-box widths */
function intrinsic(b) {
  if (b.mm) return b.mm; edges(b, NAN); const st = b.st, ex = boxX(b); let r;
  if (b.kind === REPL) { const s = st.width; if (defLen(s, NAN)) { const w = clampW(b, toBox(b, rl(s, 0), ex), NAN); r = [w, w]; } else { layoutReplaced(b, NAN, NAN, NAN, NAN); const w = b.w; r = [isPct(s) ? ex : w, w]; b.lk = false; } return b.mm = r; }
  if (defLen(st.width, NAN)) { const w = clampW(b, toBox(b, rl(st.width, 0), ex), NAN); return b.mm = [w, w]; }
  if (st.aspectRatio && defLen(st.height, NAN)) { const w = clampW(b, (toBox(b, rl(st.height, 0), boxY(b)) - boxY(b)) * st.aspectRatio + ex, NAN); return b.mm = [w, w]; }
  if (b.kind === FLEX) {
    const row = st.flexDirection[0] === 'r', g = rl(st.columnGap, 0), wrap = st.flexWrap !== 'nowrap'; let mn = 0, mx = 0, k = 0;
    for (const c of b.ch) { if (isAbs(c.st)) continue; const m = intrinsic(c), e = c.ml + c.mr; k++; let a = m[0], z = m[1]; if (row) { const fb = c.st.flexBasis; if (defLen(fb, NAN) && c.st.flexGrow === 0) { const v = clampW(c, toBox(c, rl(fb, 0), boxX(c)), NAN); z = v; if (c.st.flexShrink === 0) a = v; else a = Math.min(a, v); } if (c.st.flexShrink === 0 && !wrap) a = z; else if (c.st.overflowX !== 'visible' && c.st.minWidth === 'auto') a = Math.min(a, boxX(c)); mx += z + e; mn = wrap ? Math.max(mn, a + e) : mn + a + e; } else { mn = Math.max(mn, a + e); mx = Math.max(mx, z + e); } }
    if (row && k > 1) { mx += g * (k - 1); if (!wrap) mn += g * (k - 1); } r = [mn, Math.max(mn, mx)];
  } else if (b.kind === GRID) { const t = gridSetup(b, NAN); const g = rl(st.columnGap, 0) * Math.max(0, t.cols.length - 1); const size = i => { const c = t.cols.map(x => ({ min: x.min, max: x.max })); sizeTracks(c, NAN, rl(st.columnGap, 0), t.items.map(q => { const m = intrinsic(q.b), e = q.b.ml + q.b.mr; return { s: q.c, n: q.cn, mn: m[0] + e, mx: m[i] + e, lo: loW(q.b, m[0]) + e }; }), 'x', i === 0); return c.reduce((a, x) => a + x.size, 0) + g; }; r = [size(0), size(1)]; }
  else if (b.kind === TABLE) { const t = tableCols(b); r = [t.reduce((a, c) => a + c[0], 0), t.reduce((a, c) => a + c[1], 0)]; }
  else if (b.ifc) r = inlineIntrinsic(b); else { let mn = 0, mx = 0; for (const c of b.ch) { if (isAbs(c.st)) continue; const m = intrinsic(c), e = c.ml + c.mr; mn = Math.max(mn, m[0] + e); mx = Math.max(mx, m[1] + e); } r = [mn, mx]; }
  const f = w => { w += ex; if (defLen(st.maxWidth, NAN)) w = Math.min(w, toBox(b, rl(st.maxWidth, 0), ex)); if (defLen(st.minWidth, NAN)) w = Math.max(w, toBox(b, rl(st.minWidth, 0), ex)); return w; };
  return b.mm = [f(r[0]), f(r[1])];
}

/* ---- flex ---- */
const FA = v => v === 'normal' || v === 'stretch' ? 'stretch' : v === 'start' || v === 'self-start' ? 'flex-start' : v === 'end' || v === 'self-end' ? 'flex-end' : v;
function spread(kind, free, n, gap) {   // justify-content / align-content -> [start offset, gap between]
  if (kind === 'center') return [free / 2, gap]; if (kind === 'flex-end' || kind === 'end' || kind === 'right') return [free, gap]; if (free <= 0 || n === 0) return [0, gap];
  if (kind === 'space-between') return [0, gap + (n > 1 ? free / (n - 1) : 0)]; if (kind === 'space-around') return [free / n / 2, gap + free / n]; if (kind === 'space-evenly') return [free / (n + 1), gap + free / (n + 1)]; return [0, gap];
}
function layoutFlex(b, iw, ih) {
  const st = b.st, row = st.flexDirection[0] === 'r', rev = st.flexDirection.length > 6 && /rev/.test(st.flexDirection), wrap = st.flexWrap !== 'nowrap', x0 = b.bl + b.pl, y0 = b.bt + b.pt; b.lines = null; b.mT = mAdd(mz(), b.mt); b.mB = mAdd(mz(), b.mb);
  const gM = rl(row ? st.columnGap : st.rowGap, row ? iw : ih || 0), gC = rl(row ? st.rowGap : st.columnGap, row ? ih || 0 : iw), avail = row ? iw : ih; let its = [];
  for (const c of b.ch) { if (isAbs(c.st)) { c.par = b; c.sorg = b; c.stx = x0; c.sty = y0; c.sal = { flex: b, row }; pushPend(b, c); } else its.push({ b: c, a: FA(c.st.alignSelf === 'auto' ? st.alignItems : c.st.alignSelf) }); }
  if (its.some(i => i.b.st.order)) its = its.map((x, k) => [x, k]).sort((p, q) => p[0].b.st.order - q[0].b.st.order || p[1] - q[1]).map(x => x[0]);
  const colW = i => { const c = i.b, s = c.st; return i.a === 'stretch' && s.width === 'auto' && s.marginLeft !== 'auto' && s.marginRight !== 'auto' && !(c.kind === REPL) && !wrap ? clampW(c, iw - c.ml - c.mr, iw) : NAN; };
  for (const i of its) {
    const c = i.b, s = c.st; edges(c, iw); const e = row ? boxX(c) : boxY(c), size = row ? s.width : s.height; i.m = row ? c.ml + c.mr : c.mt + c.mb; i.e = e;
    let bs = s.flexBasis === 'auto' ? size : s.flexBasis, base; if (defLen(bs, avail)) base = toBox(c, rl(bs, avail), e);
    else if (row) { if (s.aspectRatio && defLen(s.height, ih)) base = (toBox(c, rl(s.height, ih), boxY(c)) - boxY(c)) * s.aspectRatio + e; else base = intrinsic(c)[1]; edges(c, iw); } else { const w = colW(i); layout(c, iw, NAN, w, NAN, !dfn(w)); base = i.nat = c.h; }
    let mn = 0, mx = Infinity; const mnS = row ? s.minWidth : s.minHeight, mxS = row ? s.maxWidth : s.maxHeight; if (defLen(mxS, avail)) mx = toBox(c, rl(mxS, avail), e);
    if (defLen(mnS, avail)) mn = toBox(c, rl(mnS, avail), e); else if ((row ? s.overflowX : s.overflowY) === 'visible' || s.overflowX === 'clip') { let k; if (row) { k = intrinsic(c)[0]; edges(c, iw); } else { if (i.nat === undefined) { const w = colW(i); if (s.flexShrink === 0 || !dfn(avail)) k = base; else { const hs = s.height; if (hs !== 'auto') { k = Infinity; } else { layout(c, iw, NAN, w, NAN, !dfn(w)); k = c.h; } } } else k = i.nat; } if (defLen(size, avail)) k = Math.min(k, toBox(c, rl(size, avail), e)); if (k === Infinity) k = base; mn = Math.min(k, mx); }
    i.min = Math.max(mn, e); i.max = Math.max(mx, i.min); i.base = base; i.hyp = Math.max(i.min, Math.min(i.max, base));
  }
  const lines = []; if (!wrap || !dfn(avail)) { if (its.length) lines.push(its); } else { let cur = [], u = 0; for (const i of its) { const w = i.hyp + i.m; if (cur.length && u + gM + w > avail + .02) { lines.push(cur); cur = []; u = 0; } u += (cur.length ? gM : 0) + w; cur.push(i); } if (cur.length) lines.push(cur); }
  let mainMax = 0; const crosses = [];
  for (const ln of lines) {
    const gaps = gM * (ln.length - 1); let used = gaps; for (const i of ln) used += i.hyp + i.m; const total = dfn(avail) ? avail : used;
    const grow = used < total; for (const i of ln) { i.fz = grow ? i.b.st.flexGrow === 0 || i.base > i.hyp : i.b.st.flexShrink === 0 || i.base < i.hyp; i.t = i.fz ? i.hyp : i.base; }
    if (Math.abs(used - total) < .001) for (const i of ln) { i.fz = true; i.t = i.hyp; }
    for (let guard = 0; guard < 20 && ln.some(i => !i.fz); guard++) {
      let free = total - gaps, sg = 0, ss = 0; for (const i of ln) { free -= (i.fz ? i.t : i.base) + i.m; if (!i.fz) { sg += i.b.st.flexGrow; ss += i.b.st.flexShrink * (i.base - i.e); } } if (grow && sg < 1) free *= sg; let viol = 0;
      for (const i of ln) if (!i.fz) { const t = grow ? i.base + (sg ? free * i.b.st.flexGrow / sg : 0) : i.base + (ss ? free * i.b.st.flexShrink * (i.base - i.e) / ss : 0); i.t = Math.max(i.min, Math.min(i.max, t)); i.v = i.t - t; viol += i.v; }
      for (const i of ln) if (!i.fz && (Math.abs(viol) < 1e-6 || (viol > 0 && i.v > 0) || (viol < 0 && i.v < 0))) i.fz = true;
    }
    let cr = 0, ba = 0, bd = 0; for (const i of ln) {
      const c = i.b; if (row) layout(c, iw, ih, i.t, NAN, false); else { const w = colW(i); layout(c, iw, dfn(ih) ? ih : NAN, w, dfn(avail) || i.t !== i.nat ? i.t : NAN, !dfn(w)); }
      const o = row ? c.h + c.mt + c.mb : c.w + c.ml + c.mr; if (row && i.a === 'baseline') { const bl = (dfn(c.base) ? c.base : c.h) + c.mt; ba = Math.max(ba, bl); bd = Math.max(bd, o - bl); i.bl = bl; } else cr = Math.max(cr, o);
    }
    cr = Math.max(cr, ba + bd); ln.ba = ba; crosses.push(cr); let sum = gaps; for (const i of ln) sum += i.t + i.m; mainMax = Math.max(mainMax, sum); ln.sum = sum; ln.total = total;
  }
  const cAvail = row ? ih : iw; if (!wrap && lines.length === 1 && dfn(cAvail)) crosses[0] = cAvail; let sumC = crosses.reduce((a, c) => a + c, 0) + gC * Math.max(0, crosses.length - 1), c0 = 0, cg = gC;
  if (wrap && dfn(cAvail)) { const free = cAvail - sumC, ac = st.alignContent === 'normal' ? 'stretch' : st.alignContent; if (ac === 'stretch') { if (free > 0) for (let k = 0; k < crosses.length; k++) crosses[k] += free / crosses.length; } else [c0, cg] = spread(ac, free, crosses.length, gC); }
  let cp = c0; b.base = NAN; if (st.flexWrap === 'wrap-reverse') { lines.reverse(); crosses.reverse(); }
  lines.forEach((ln, k) => {
    const cr = crosses[k]; let free = ln.total - ln.sum, autos = 0; for (const i of ln) { const s = i.b.st; autos += row ? (s.marginLeft === 'auto') + (s.marginRight === 'auto') : (s.marginTop === 'auto') + (s.marginBottom === 'auto'); }
    let jc = st.justifyContent; if (jc === 'normal' || jc === 'stretch' || jc === 'start' || jc === 'left') jc = 'flex-start'; let [mp, mg] = autos && free > 0 ? [0, gM] : spread(rev ? (jc === 'flex-start' ? 'flex-end' : jc === 'flex-end' ? 'flex-start' : jc) : jc, free, ln.length, gM); const am = autos && free > 0 ? free / autos : 0;
    for (const i of rev ? ln.slice().reverse() : ln) {
      const c = i.b, s = c.st; if (row && i.a === 'stretch' && s.height === 'auto' && s.marginTop !== 'auto' && s.marginBottom !== 'auto' && !(c.kind === REPL && false)) { const h = clampH(c, cr - c.mt - c.mb, ih); if (Math.abs(h - c.h) > .005 || c.hasPct) layout(c, iw, ih, i.t, h, false); }
      if (!row && wrap && i.a === 'stretch' && s.width === 'auto') layout(c, iw, ih, clampW(c, cr - c.ml - c.mr, iw), i.t, false);
      const o = row ? c.h + c.mt + c.mb : c.w + c.ml + c.mr; let off = 0; const aS = row ? s.marginTop === 'auto' : s.marginLeft === 'auto', aE = row ? s.marginBottom === 'auto' : s.marginRight === 'auto';
      if (aS || aE) off = aS && aE ? (cr - o) / 2 : aS ? cr - o : 0; else if (i.a === 'center') off = (cr - o) / 2; else if (i.a === 'flex-end') off = cr - o; else if (i.a === 'baseline' && row) off = ln.ba - i.bl;
      if (am && (row ? s.marginLeft : s.marginTop) === 'auto') mp += am; const m0 = mp + (row ? c.ml : c.mt); if (row) child(b, c, x0 + m0, y0 + cp + off + c.mt); else child(b, c, x0 + cp + off + c.ml, y0 + m0); mp += i.t + i.m + mg; if (am && (row ? s.marginRight : s.marginBottom) === 'auto') mp += am;
      if (!dfn(b.base) && dfn(c.base)) b.base = c.y + c.base;
    }
    cp += cr + cg;
  });
  b.base2 = b.base; return row ? sumC : mainMax;
}

/* ---- grid ---- */
function gridSetup(b, iw) {
  const st = b.st, gap = rl(st.columnGap, dfn(iw) ? iw : 0); let cols = (st.gridTemplateColumns || []).slice(), rows = (st.gridTemplateRows || []).slice(); const au = st.gridTemplateColumns && st.gridTemplateColumns.auto; const col = st.gridAutoFlow.startsWith('column'); let fit = null;
  if (au) { const w = au.l.reduce((a, t) => a + (typeof t.min === 'number' ? t.min : typeof t.max === 'number' ? t.max : typeof t.min === 'object' && t.min && t.min.x !== undefined ? rl(t.min, iw || 0) : 0) + gap, 0), n = dfn(iw) && w > 0 ? Math.max(1, Math.floor((iw + gap + .01) / w)) : 1; const x = []; for (let i = 0; i < n; i++) x.push(...au.l); cols.splice(au.at, 0, ...x); if (au.k === 'auto-fit') fit = [au.at, x.length]; }
  const items = [], ax = (s, e, n) => { let a = null, sp = 1; const L = v => v.n < 0 ? n + 2 + v.n : v.n; if (s && s.n) a = L(s) - 1; if (e && e.n) { const z = L(e) - 1; if (a !== null) { sp = z - a; if (sp <= 0) { a = Math.min(a, z); sp = Math.max(1, -sp); } } else { sp = s && s.span || 1; a = z - sp; } } else if (e && e.span) sp = e.span; else if (s && s.span) sp = s.span; return [a, sp]; };
  for (const c of b.ch) { if (isAbs(c.st)) continue; const s = c.st, [x, xn] = ax(s.gridColumnStart, s.gridColumnEnd, cols.length), [y, yn] = ax(s.gridRowStart, s.gridRowEnd, rows.length); items.push({ b: c, c: x, cn: xn, r: y, rn: yn }); }
  if (items.some(i => i.b.st.order)) items.sort((p, q) => p.b.st.order - q.b.st.order);
  const occ = new Set(), key = (r, c) => r * 1000 + c, free = (r, c, i) => { for (let y = r; y < r + i.rn; y++) for (let x = c; x < c + i.cn; x++) if (occ.has(key(y, x))) return false; return true; }, take = i => { for (let y = i.r; y < i.r + i.rn; y++) for (let x = i.c; x < i.c + i.cn; x++) occ.add(key(y, x)); };
  let nc = Math.max(1, cols.length); for (const i of items) if (i.c !== null) nc = Math.max(nc, i.c + i.cn); for (const i of items) if (i.r !== null && i.c !== null) take(i);
  if (!col) { let cr = 0, cc = 0; for (const i of items) { if (i.cn > nc) nc = i.cn; if (i.r !== null && i.c === null) { let c = 0; while (!free(i.r, c, i)) c++; i.c = c; take(i); } } for (const i of items) { if (i.r !== null) continue; if (i.c !== null) { if (i.c < cc) cr++; cc = i.c; while (!free(cr, cc, i)) cr++; i.r = cr; } else { while (cc + i.cn > nc || !free(cr, cc, i)) { cc++; if (cc + i.cn > nc) { cc = 0; cr++; } } i.r = cr; i.c = cc; } take(i); cc = i.c + i.cn; } }
  else { const nr = Math.max(1, rows.length); let cr = 0, cc = 0; for (const i of items) { if (i.c !== null && i.r !== null) continue; if (i.r !== null) { let c = 0; while (!free(i.r, c, i)) c++; i.c = c; } else { while (cr + i.rn > nr || !free(cr, cc, i)) { cr++; if (cr + i.rn > nr) { cr = 0; cc++; } } i.r = cr; i.c = cc; } take(i); } }
  let nr = rows.length; for (const i of items) { nc = Math.max(nc, i.c + i.cn); nr = Math.max(nr, i.r + i.rn); } const A = { min: 'auto', max: 'auto' }, acs = st.gridAutoColumns, ars = st.gridAutoRows; const nc0 = cols.length, nr0 = rows.length;
  while (cols.length < nc) cols.push(acs ? acs[(cols.length - nc0) % acs.length] : A); while (rows.length < nr) rows.push(ars ? ars[(rows.length - nr0) % ars.length] : A);
  if (fit) { const used = new Set(); for (const i of items) for (let x = i.c; x < i.c + i.cn; x++) used.add(x); cols = cols.map((t, k) => k >= fit[0] && k < fit[0] + fit[1] && !used.has(k) ? { min: 0, max: 0, gone: 1 } : t); }
  return { cols, rows, items };
}
/* items: [{ s: start, n: span, mn, mx, lo: contribution to an auto minimum }]; sets track.size */
const loW = (b, m) => { const s = b.st; return s.width === 'auto' && (s.minWidth !== 'auto' || s.overflowX !== 'visible') ? Math.max(boxX(b), defLen(s.minWidth, NAN) ? toBox(b, rl(s.minWidth, 0), boxX(b)) : 0) : m; };
function sizeTracks(tr, avail, gap, items, axis, minOnly) {
  const fix = v => typeof v === 'number' || (typeof v === 'object' && v !== null && v.fr === undefined && (dfn(avail) || !isPct(v)));
  for (const t of tr) { t.fr = t.max && t.max.fr !== undefined ? t.max.fr : 0; t.isFr = !!(t.max && t.max.fr !== undefined); t.im = !fix(t.min); t.size = t.im ? 0 : rl(t.min, avail || 0); t.lim = fix(t.max) ? Math.max(t.size, rl(t.max, avail || 0)) : Infinity; t.iM = !t.isFr && !fix(t.max); }
  for (const span1 of [true, false]) for (const i of items) {
    if ((i.n === 1) !== span1) continue; const ts = tr.slice(i.s, i.s + i.n), g = gap * (i.n - 1), hasFr = ts.some(t => t.isFr); const mins = ts.filter(t => t.im); let need;
    if (mins.length) { const useMax = mins.some(t => t.min === 'max-content'); need = (useMax ? i.mx : mins.every(t => t.min === 'auto') ? i.lo : i.mn) - g - ts.reduce((a, t) => a + t.size, 0); if (need > 0 && !(i.n > 1 && hasFr)) { for (const t of mins) t.size += need / mins.length; } else if (need > 0 && hasFr && i.n === 1) for (const t of mins) t.size += need / mins.length; }
    if (i.n === 1) { const t = ts[0]; if (t.iM) t.gl = Math.max(t.gl || 0, t.max === 'min-content' ? i.mn : i.mx); else if (t.isFr) t.fm = Math.max(t.fm || 0, i.mx); } else { const ms = ts.filter(t => t.iM); if (ms.length && !hasFr) { const nd = i.mx - g - ts.reduce((a, t) => a + Math.max(t.gl || 0, t.size), 0); if (nd > 0) for (const t of ms) t.gl = Math.max(t.gl || 0, t.size) + nd / ms.length; } }
  }
  for (const t of tr) { if (t.iM) t.lim = Math.max(t.gl || 0, t.size); if (t.lim < t.size) t.lim = t.size; }
  const n = tr.filter(t => !t.gone).length, gaps = gap * Math.max(0, n - 1); let free = dfn(avail) ? avail - gaps - tr.reduce((a, t) => a + t.size, 0) : minOnly ? 0 : Infinity;
  if (free > 0) { const g = tr.filter(t => !t.isFr && t.lim > t.size); if (free === Infinity) for (const t of g) t.size = t.lim === Infinity ? t.size : t.lim; else { let l = g; while (free > 1e-6 && l.length) { const each = free / l.length; let used = 0; for (const t of l) { const a = Math.min(each, t.lim - t.size); t.size += a; used += a; } free -= used; l = l.filter(t => t.lim - t.size > 1e-6); if (used < 1e-9) break; } } }
  const fr = tr.filter(t => t.isFr); if (fr.length) {
    if (dfn(avail)) { let l = fr, unit = 0; for (;;) { const used = tr.reduce((a, t) => a + (l.includes(t) ? 0 : t.size), 0), sum = l.reduce((a, t) => a + t.fr, 0); unit = Math.max(0, avail - gaps - used) / Math.max(1, sum); const bad = l.filter(t => t.fr * unit < t.size - 1e-6); if (!bad.length) break; l = l.filter(t => !bad.includes(t)); if (!l.length) break; } for (const t of l) t.size = Math.max(t.size, t.fr * unit); }
    else if (!minOnly) { let u = 0; for (const t of fr) u = Math.max(u, t.size / Math.max(1, t.fr), (t.fm || 0) / Math.max(1, t.fr)); for (const t of fr) t.size = Math.max(t.size, t.fr * u); }
  }
}
function stretchTracks(tr, avail, gap, how) { if (!dfn(avail) || !(how === 'normal' || how === 'stretch')) return; const a = tr.filter(t => t.max === 'auto'); if (!a.length) return; const f = avail - gap * Math.max(0, tr.length - 1) - tr.reduce((x, t) => x + t.size, 0); if (f > 0) for (const t of a) t.size += f / a.length; }
function layoutGrid(b, iw, ih) {
  const st = b.st, gx = rl(st.columnGap, iw), gy = rl(st.rowGap, ih || 0), x0 = b.bl + b.pl, y0 = b.bt + b.pt, g = gridSetup(b, iw), cp = t => ({ min: t.min, max: t.max, gone: t.gone }), cols = g.cols.map(cp), rows = g.rows.map(cp); b.lines = null; b.mT = mAdd(mz(), b.mt); b.mB = mAdd(mz(), b.mb);
  sizeTracks(cols, iw, gx, g.items.map(q => { const m = intrinsic(q.b); edges(q.b, iw); const e = q.b.ml + q.b.mr; return { s: q.c, n: q.cn, mn: m[0] + e, mx: m[1] + e, lo: loW(q.b, m[0]) + e }; }), 'x', false); stretchTracks(cols, iw, gx, st.justifyContent);
  const span = (t, s, n, gp) => { let w = 0; for (let k = s; k < s + n; k++) w += t[k].size; return w + gp * (n - 1); };
  const J = c => { let j = c.st.justifySelf === 'auto' ? st.justifyItems : c.st.justifySelf; return j === 'normal' ? (c.kind === REPL ? 'start' : 'stretch') : j; }, Al = c => { let a = c.st.alignSelf === 'auto' ? st.alignItems : c.st.alignSelf; return a === 'normal' ? (c.kind === REPL || c.st.aspectRatio ? 'start' : 'stretch') : a; };
  const lay = (i, H) => { const c = i.b, W = span(cols, i.c, i.cn, gx), s = c.st, str = J(c) === 'stretch' && s.width === 'auto' && s.marginLeft !== 'auto' && s.marginRight !== 'auto'; layout(c, W, H === undefined ? NAN : H, str ? clampW(c, W - c.ml - c.mr, W) : NAN, H !== undefined && Al(c) === 'stretch' && s.height === 'auto' && s.marginTop !== 'auto' && s.marginBottom !== 'auto' && !s.aspectRatio ? clampH(c, H - c.mt - c.mb, H) : NAN, !str); };
  for (const i of g.items) lay(i);
  sizeTracks(rows, ih, gy, g.items.map(q => { const h = q.b.h + q.b.mt + q.b.mb; const s = q.b.st, z = s.height === 'auto' && (s.minHeight !== 'auto' || s.overflowY !== 'visible'); return { s: q.r, n: q.rn, mn: h, mx: h, lo: z ? Math.max(boxY(q.b), defLen(s.minHeight, NAN) ? toBox(q.b, rl(s.minHeight, 0), boxY(q.b)) : 0) + q.b.mt + q.b.mb : h }; }), 'y', false); stretchTracks(rows, ih, gy, st.alignContent);
  const tw = cols.reduce((a, t) => a + t.size, 0) + gx * Math.max(0, cols.filter(t => !t.gone).length - 1), th = rows.reduce((a, t) => a + t.size, 0) + gy * Math.max(0, rows.length - 1);
  const [sx, dx] = spread(st.justifyContent, iw - tw, cols.length, gx), [sy, dy] = dfn(ih) ? spread(st.alignContent, ih - th, rows.length, gy) : [0, gy]; const X = [], Y = []; let p = sx; for (const t of cols) { X.push(p); p += t.size + (t.gone ? 0 : dx); } p = sy; for (const t of rows) { Y.push(p); p += t.size + dy; } b.base = NAN;
  for (const i of g.items) {
    const c = i.b, W = span(cols, i.c, i.cn, dx), H = span(rows, i.r, i.rn, dy), s = c.st; lay(i, H); let j = J(c), a = Al(c), ox = 0, oy = 0; const fx = W - c.w - c.ml - c.mr, fy = H - c.h - c.mt - c.mb;
    if (s.marginLeft === 'auto' || s.marginRight === 'auto') ox = s.marginLeft === 'auto' ? (s.marginRight === 'auto' ? fx / 2 : fx) : 0; else if (j === 'center') ox = fx / 2; else if (j === 'end' || j === 'flex-end' || j === 'right') ox = fx; if (s.marginTop === 'auto' || s.marginBottom === 'auto') oy = s.marginTop === 'auto' ? (s.marginBottom === 'auto' ? fy / 2 : fy) : 0; else if (a === 'center') oy = fy / 2; else if (a === 'end' || a === 'flex-end') oy = fy;
    child(b, c, x0 + X[i.c] + ox + c.ml, y0 + Y[i.r] + oy + c.mt); if (!dfn(b.base) && dfn(c.base)) b.base = c.y + c.base;
  }
  for (const c of b.ch) if (isAbs(c.st)) { c.par = b; c.sorg = b; c.stx = x0; c.sty = y0; c.sal = { grid: b, j: J(c), a: Al(c) }; pushPend(b, c); }
  b.base2 = b.base; return th;
}

/* ---- tables (auto layout, no spans across rows) ---- */
function tableRows(b) { const r = []; const go = l => { for (const c of l) { const d = c.st.display; if (d === 'table-row') r.push(c); else if (c.ch.length && c.kind !== TEXT) go(c.ch); } }; go(b.ch); return r; }
const cells = r => r.ch.filter(c => c.kind !== TEXT && !isAbs(c.st)), cspan = c => c.el ? Math.max(1, +(c.el.getAttribute('colspan') || 1)) : 1;
function tableCols(b) { const col = []; for (const r of tableRows(b)) { let k = 0; for (const c of cells(r)) { const m = intrinsic(c), n = cspan(c); for (let i = 0; i < n; i++, k++) { const o = col[k] || (col[k] = [0, 0, null]); o[0] = Math.max(o[0], m[0] / n); o[1] = Math.max(o[1], m[1] / n); if (n === 1 && c.st.width !== 'auto') o[2] = c.st.width; } } } return col; }
function layoutTable(b, iw, ih) {
  const col = tableCols(b), x0 = b.bl + b.pl, y0 = b.bt + b.pt, sp = b.st.borderCollapse === 'collapse' ? 0 : b.st.borderSpacing; b.mT = mAdd(mz(), b.mt); b.mB = mAdd(mz(), b.mb); b.lines = null; const W = iw - sp * (col.length + 1); let ws = col.map(c => c[2] !== null && defLen(c[2], W) ? Math.max(c[0], rl(c[2], W)) : NAN), fix = ws.reduce((a, w) => a + (dfn(w) ? w : 0), 0); const fr = col.filter((c, i) => !dfn(ws[i])), mn = fr.reduce((a, c) => a + c[0], 0), mx = fr.reduce((a, c) => a + c[1], 0), rest = W - fix;
  ws = ws.map((w, i) => dfn(w) ? w : rest >= mx ? (mx ? col[i][1] * rest / mx : rest / fr.length) : mx > mn ? col[i][0] + (col[i][1] - col[i][0]) * Math.max(0, rest - mn) / (mx - mn) : col[i][0]); let y = sp; b.base = NAN;
  const groups = new Set(); for (const r of tableRows(b)) {
    let h = 0, k = 0, x = sp; const cs = cells(r); edges(r, iw); if (defLen(r.st.height, ih)) h = rl(r.st.height, ih); let bl = 0; for (const c of cs) { let w = 0; for (let i = cspan(c); i > 0; i--) w += ws[k++] + (i > 1 ? sp : 0); c._w = w; layout(c, w, NAN, w, NAN, false); h = Math.max(h, c.h); if (c.st.verticalAlign === 'baseline' && dfn(c.base)) bl = Math.max(bl, c.base); }
    for (const c of cs) { const n = c.h, bs = c.base; c.lk = false; layout(c, c._w, NAN, c._w, h, false); const va = c.st.verticalAlign, off = va === 'middle' ? (h - n) / 2 : va === 'bottom' ? h - n : va === 'baseline' && dfn(bs) ? bl - bs : 0; if (off > 0) shiftKids(c, off); child(r, c, x, 0); x += c._w + sp; }
    r.w = iw; r.h = h; r.lk = true; r.pend = EMPTY; for (const c of cs) if (c.pend.length) pushPend(r, c.pend); child(b, r, x0, y0 + y); if (!dfn(b.base) && cs[0] && dfn(cs[0].base)) b.base = y0 + y + cs[0].base; y += h + sp; for (let p = r.par; p && p !== b; p = p.par) { p.org = b; if (!groups.has(p)) { groups.add(p); p.x = x0; p.y = y0 + y - h - sp; p.w = iw; } p.h = y0 + y - sp - p.y; }
  }
  b.base2 = b.base; return y;
}

/* ---- absolutely placed boxes ---- */
const cbFor = b => {   // the containing block: null = the viewport
  const fixed = b.st.position === 'fixed'; for (let p = b.par; p; p = p.par) { if (p.anon || (p.kind === TEXT)) continue; const s = p.st; if ((!fixed && s.position !== 'static') || s.transform || s.filter || s.translate || s.scale || s.rotate || (s.backdropFilter && false) || (s.willChange && /transform/.test(s.willChange))) return p; } return null;
};
function layoutAbs(b) {
  const cb = b.cb = cbFor(b), st = b.st; let W, H, ox, oy; if (cb) { W = cb.w - cb.bl - cb.br; H = cb.h - cb.bt - cb.bb; ox = cb.bl; oy = cb.bt; } else { W = doc._vw; H = doc._vh; ox = oy = 0; }
  // the static position, in the containing block's coordinates
  let sx = b.stx, sy = b.sty; for (let o = b.sorg; o && o !== cb; o = o.org) { sx += o.x - (o.sx || 0); sy += o.y - (o.sy || 0); } sx -= ox; sy -= oy;
  const k = b.absk; if (k && b.lk && k.W === W && k.H === H && k.sx === sx && k.sy === sy && k.sorg === b.sorg) return; b.absk = { W, H, sx, sy, sorg: b.sorg };
  edges(b, W); const g = v => v === 'auto' ? NAN : rl(v, W), gy = v => v === 'auto' ? NAN : rl(v, H), l = g(st.left), r = g(st.right), t = gy(st.top), bt = gy(st.bottom), ex = boxX(b), ey = boxY(b);
  let fw = NAN, fh = NAN, fit = true; if (st.width === 'auto' && dfn(l) && dfn(r) && b.kind !== REPL && !(st.aspectRatio && st.height !== 'auto')) fw = clampW(b, W - l - r - b.ml - b.mr, W); if (st.height === 'auto' && dfn(t) && dfn(bt) && b.kind !== REPL && !st.aspectRatio) fh = clampH(b, H - t - bt - b.mt - b.mb, H);
  if (b.kind === REPL) layout(b, W, H, NAN, NAN, true); else { let aw = W; if (!dfn(fw)) { if (dfn(l)) aw = W - l; else if (dfn(r)) aw = W - r; else aw = W - sx; if (st.width !== 'auto') { fw = defLen(st.width, W) ? clampW(b, toBox(b, rl(st.width, W), ex), W) : NAN; } if (!dfn(fw) && !(st.aspectRatio && st.height !== 'auto')) { const mm = intrinsic(b); edges(b, W); fw = st.width === 'max-content' ? mm[1] : st.width === 'min-content' ? mm[0] : clampW(b, Math.max(mm[0], Math.min(mm[1], aw - b.ml - b.mr)), W); } } layout(b, W, H, fw, fh, fit); }
  let x, y; const mla = st.marginLeft === 'auto', mra = st.marginRight === 'auto', mta = st.marginTop === 'auto', mba = st.marginBottom === 'auto';
  if (dfn(l)) { x = l + b.ml; if (dfn(r) && (mla || mra)) { const f = W - l - r - b.w - b.ml - b.mr; x += mla && mra ? Math.max(0, f / 2) : mla ? f : 0; } } else if (dfn(r)) x = W - r - b.mr - b.w; else x = sx + b.ml;
  if (dfn(t)) { y = t + b.mt; if (dfn(bt) && (mta || mba)) { const f = H - t - bt - b.h - b.mt - b.mb; y += mta && mba ? f / 2 : mta ? f : 0; } } else if (dfn(bt)) y = H - bt - b.mb - b.h; else y = sy + b.mt;
  const s = b.sal; if (s) { const p = s.flex || s.grid; if (p) { const pw = p.w - boxX(p), ph = p.h - boxY(p), fx = pw - b.w - b.ml - b.mr, fy = ph - b.h - b.mt - b.mb, al = v => v === 'center' ? .5 : v === 'flex-end' || v === 'end' ? 1 : 0; let jx, ay; if (s.flex) { const A = FA(st.alignSelf === 'auto' ? p.st.alignItems : st.alignSelf), J = p.st.justifyContent; jx = al(s.row ? J : A); ay = al(s.row ? A : J); } else { jx = al(s.j); ay = al(s.a); } if (!dfn(l) && !dfn(r)) x += fx * jx; if (!dfn(t) && !dfn(bt)) y += fy * ay; } else if (s.ic && !dfn(l) && !dfn(r)) x += s.ic / 2; }
  b.org = cb; b.x = x + ox; b.y = y + oy;
}

/* ---- running it: every dirty root, then final positions ---- */
function runLayout() {
  if (doc._relayoutAll) { doc._relayoutAll = false; const rb = doc._rootBox; if (rb) { const clr = b => { b.lk = false; b.mm = null; b.items = null; b.absk = null; for (const c of b.ch) clr(c); }; clr(rb); doc._roots.add(rb); } }
  if (!doc._roots.size) return false; const l = [...doc._roots]; doc._roots.clear(); const dep = b => { let n = 0; for (; b; b = b.par) n++; return n; }; l.sort((a, b) => dep(a) - dep(b));
  const seen = new Set();
  for (const r of l) {
    let p = r, live = true; for (; p.par; p = p.par); if (p !== doc._rootBox) live = false; if (!live) continue;
    if (!r.par) { layout(r, doc._vw, doc._vh, doc._vw, doc._vh, false); r.org = null; r.x = r.y = 0; } else { if (r.lk && r.absk) continue; if (r.sorg === undefined) continue; layoutAbs(r); }
    const q = [r]; for (let i = 0; i < q.length; i++) for (const c of q[i].pend) if (!seen.has(c)) { seen.add(c); layoutAbs(c); q.push(c); }
    settle(r); let u = r.org; while (u) { if (u.scr) settleScroll(u); u = u.org; }
  }
  return true;
}
/* final positions (ax, ay), clip chains and scroll extents for a subtree */
function settle(r) { const a = originOf(r); r.ax = a[0] + r.x; r.ay = a[1] + r.y; relShift(r); if (r.par) r.clip = isAbs(r.st) ? (r.cb ? r.cb.inner : null) : r.par.inner; walk(r, moved(r, false)); extents(r); }
/* a box that moved, changed size or changed content: repaint where it was and (after layout) where it is. cov = an ancestor already covers it */
function moved(c, cov) { const m = c.pax !== c.ax || c.pay !== c.ay || c.pw !== c.w || c.ph !== c.h || c.chg; if (!m) return cov; c.pax = c.ax; c.pay = c.ay; c.pw = c.w; c.ph = c.h; c.chg = false; const old = c.vr; invVis(c); if (!cov) { if (old) { let v = old; for (let p = c; p; p = p.par) { const t = p.anon ? null : matrixOf(p); if (t) v = mapRect(t, v); } damageRect(v); } if (doc._post) doc._post.push(c); } return true; }
function originOf(b) { const o = b.org; if (!o) return [0, 0]; const s = o.scr && !(b.st.position === 'fixed'); return [o.ax - (s ? o.sx : 0), o.ay - (s ? o.sy : 0)]; }
function relShift(b) { const st = b.st; if (st.position !== 'relative' && st.position !== 'sticky') return; const W = b.lcw || 0, H = b.lch; if (st.position === 'sticky') { b.sticky = true; return; } if (st.left !== 'auto') b.ax += rl(st.left, W); else if (st.right !== 'auto') b.ax -= rl(st.right, W); if (st.top !== 'auto') { if (typeof st.top === 'number' || dfn(H)) b.ay += rl(st.top, H || 0); } else if (st.bottom !== 'auto') { if (typeof st.bottom === 'number' || dfn(H)) b.ay -= rl(st.bottom, H || 0); } }
const scrolls = st => st.overflowX !== 'visible' && st.overflowX !== 'clip' || st.overflowY !== 'visible' && st.overflowY !== 'clip';
function walk(b, cov) {
  b.scr = b.kind !== INLINE && scrolls(b.st); let inner = b.clip; if (b.scr) inner = b.cin && b.cin.p === b.clip ? b.cin : (b.cin = { b, p: b.clip });
  b.inner = inner; if (b.kind === INLINE) b.inner = b.clip;
  for (const c of b.ch) { if (c.kind === TEXT || c.kind === BRK) { c.ax = b.ax; c.ay = b.ay; continue; } const o = originOf(c); c.ax = o[0] + c.x; c.ay = o[1] + c.y; relShift(c); c.clip = isAbs(c.st) ? (c.cb ? c.cb.inner : null) : b.inner; if (c.sticky && c.st.position === 'sticky') stick(c); walk(c, moved(c, cov)); }
}
function stick(c) { let s = c.org; while (s && !s.scr) s = s.org; if (!s || c.st.top === 'auto') return; const y = s.ay + s.bt + rl(c.st.top, s.h); if (c.ay < y) { const p = c.org; const mx = p === s ? Infinity : p.ay + p.h - p.bb - p.pb - c.h; c.ay = Math.max(c.ay, Math.min(y, mx)); } }
function extents(b) {   // furthest right / bottom reached by the content, relative to the box
  let r = b.w, q = b.h; for (const c of b.ch) { if (c.kind === TEXT || c.kind === BRK) continue; extents(c); if (isAbs(c.st) && c.cb !== b && !within(b, c.cb)) continue; const dx = c.ax - b.ax + (b.scr ? b.sx : 0), dy = c.ay - b.ay + (b.scr ? b.sy : 0), clipX = c.scr; r = Math.max(r, dx + (clipX ? c.w : c.ovr)); q = Math.max(q, dy + (clipX ? c.h : c.ovb)); }
  if (b.lines) for (const l of b.lines) { q = Math.max(q, l.y + l.h); r = Math.max(r, b.bl + b.pl + (l.off || 0) + l.w); } b.ovr = r; b.ovb = q; if (b.scr) settleScroll(b);
}
const within = (b, c) => { for (; c; c = c.par) if (c === b) return true; return false; };
function settleScroll(b) {
  let r = b.w - b.bl - b.br, q = b.h - b.bt - b.bb; const one = c => { if (c.kind === TEXT || c.kind === BRK) return; if (isAbs(c.st) && c.cb !== b && !within(b, c.cb)) return; const dx = c.ax - b.ax + b.sx - b.bl, dy = c.ay - b.ay + b.sy - b.bt, flow = !isAbs(c.st); r = Math.max(r, dx + (c.scr ? c.w : c.ovr) + (flow ? c.mr : 0)); q = Math.max(q, dy + (c.scr ? c.h : c.ovb) + (flow && c.par === b ? c.mb + b.pb : 0)); };
  for (const c of b.ch) one(c); if (b.lines) for (const l of b.lines) { q = Math.max(q, l.y + l.h - b.bt + b.pb); r = Math.max(r, b.pl + (l.off || 0) + l.w + b.pr); }
  b.sww = r; b.shh = q; const my = Math.max(0, q - (b.h - b.bt - b.bb)), mx = Math.max(0, r - (b.w - b.bl - b.br)); if (b.sy > my) scrollBox(b, b.sx, my, true); if (b.sx > mx) scrollBox(b, mx, b.sy, true);
}
function scrollBox(b, x, y, quiet) {
  if (!b.scr && !scrolls(b.st)) return; const my = Math.max(0, b.shh - (b.h - b.bt - b.bb)), mx = Math.max(0, b.sww - (b.w - b.bl - b.br)); x = Math.max(0, Math.min(mx, x || 0)); y = Math.max(0, Math.min(my, y || 0)); if (x === b.sx && y === b.sy) return; b.sx = x; b.sy = y; if (b.el) { b.el._sl = x; b.el._stp = y; }
  for (const c of b.ch) if (c.kind !== TEXT && c.kind !== BRK) { const o = originOf(c); c.ax = o[0] + c.x; c.ay = o[1] + c.y; relShift(c); if (c.st.position === 'sticky') stick(c); walk(c, true); } damageBox(b); wake(); if (!quiet && b.el) { const el = b.el; later(() => fire(el, new NVEvent('scroll'))); }
}
function scrollIntoViewBox(el, mode) { const b = el._box; if (!b) return; for (let s = b.org; s; s = s.org) if (s.scr) { const top = b.ay - s.ay - s.bt, vh = s.h - s.bt - s.bb; let d = 0; if (mode === 'start') d = top; else if (mode === 'end') d = top + b.h - vh; else if (mode === 'center') d = top + b.h / 2 - vh / 2; else if (top < 0) d = top; else if (top + b.h > vh) d = Math.min(top, top + b.h - vh); if (d) scrollBox(s, s.sx, s.sy + d); } }
