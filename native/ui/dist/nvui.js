/* Neon Veins native UI: DOM, CSS, layout and painting in plain JavaScript. Built from native/ui/src by build.cjs: do not edit. */
(function (globalThis) {
'use strict';
/* ===== 10-css-values.js ===== */
/* ---- CSS values: text -> computed values. Lengths are device pixels: a plain number, or an L object when a percentage is involved ---- */
class L { constructor(x, p, f) { this.x = x; this.p = p; this.f = f || null; } }
const rl = (v, base) => typeof v === 'number' ? v : v.x + v.p * base / 100 + (v.f ? v.f(base) : 0);        // resolve against a base
const isPct = v => typeof v === 'object' && v !== null && (v.p !== 0 || v.f !== null);
const mkL = (x, p, f) => !p && !f ? x : new L(x, p, f);
const V = v => typeof v === 'number' ? new L(v, 0) : v;

/* split a value at top level (outside parentheses and quotes) by a separator: ' ', ',' or '/' */
const splitCache = { ' ': new Map(), ',': new Map(), '/': new Map() };
function split(s, sep) {
  const M = splitCache[sep]; let r = M.get(s); if (r) return r;
  r = []; let d = 0, q = '', cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === q) q = ''; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === '(') d++; else if (c === ')') { d--; cur += c; if (d === 0 && sep === ' ' && s[i + 1] && !/[\s,/)]/.test(s[i + 1])) { r.push(cur); cur = ''; } continue; }   // minified CSS drops the space after a function
    if (d === 0 && (sep === ' ' ? /\s/.test(c) : c === sep)) { if (cur.trim()) r.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) r.push(cur.trim());
  if (M.size > 4000) M.clear(); M.set(s, r); return r;
}
const fnArgs = s => s.slice(s.indexOf('(') + 1, s.lastIndexOf(')'));

/* ---- math ---- */
const unitCache = new Map();
function unitOf(s) { let u = unitCache.get(s); if (u !== undefined) return u; const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]*)$/i.exec(s); u = m ? { n: +m[1], u: m[2].toLowerCase() } : null; if (unitCache.size > 6000) unitCache.clear(); unitCache.set(s, u); return u; }
function fromUnit(n, u, cx) {
  switch (u) {
    case 'px': return n * cx.z; case '%': return n ? new L(0, n) : 0; case '': return n; case 'em': return n * cx.fs; case 'rem': return n * cx.rfs;
    case 'vw': return n * cx.vw * cx.z; case 'vh': case 'dvh': case 'svh': case 'lvh': return n * cx.vh * cx.z; case 'vmin': return n * Math.min(cx.vw, cx.vh) * cx.z; case 'vmax': return n * Math.max(cx.vw, cx.vh) * cx.z;
    case 'ch': return n * cx.fs * .5; case 'ex': return n * cx.fs * .5; case 'pt': return n * cx.z * 4 / 3; case 'deg': return n; case 'turn': return n * 360; case 'rad': return n * 180 / Math.PI; case 's': return n; case 'ms': return n / 1000; case 'fr': return n;
  }
  return NaN;
}
const add = (a, b, k) => { a = V(a); b = V(b); const f = a.f && b.f ? (af => bf => t => af(t) + k * bf(t))(a.f)(b.f) : a.f || (b.f ? (bf => t => k * bf(t))(b.f) : null); return mkL(a.x + k * b.x, a.p + k * b.p, f); };
const mul = (a, k) => typeof a === 'number' ? a * k : mkL(a.x * k, a.p * k, a.f ? (f => t => f(t) * k)(a.f) : null);
const pick = (op, vs) => { if (vs.every(v => typeof v === 'number')) return op === 'min' ? Math.min(...vs) : Math.max(...vs); const F = op === 'min' ? Math.min : Math.max; return new L(0, 0, t => { let r = rl(vs[0], t); for (let i = 1; i < vs.length; i++) r = F(r, rl(vs[i], t)); return r; }); };
const mathTok = new Map();
function tokMath(s) {
  let t = mathTok.get(s); if (t) return t; t = [];
  const re = /\s*(?:([a-z-]+\()|([(),*/])|([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]*)|([+-]))/iy; let m; re.lastIndex = 0;
  while (re.lastIndex < s.length && (m = re.exec(s))) {
    if (m[1]) t.push(m[1].toLowerCase()); else if (m[2]) t.push(m[2]); else if (m[5]) t.push(m[5]);
    else { const last = t[t.length - 1], sign = m[3][0] === '+' || m[3][0] === '-'; if (sign && last !== undefined && (last === ')' || typeof last === 'object')) { t.push(m[3][0]); t.push({ n: +m[3].slice(1), u: m[4].toLowerCase() }); } else t.push({ n: +m[3], u: m[4].toLowerCase() }); }
  }
  if (mathTok.size > 3000) mathTok.clear(); mathTok.set(s, t); return t;
}
function evalMath(s, cx) {
  const t = tokMath(s); let i = 0;
  const sum = () => { let a = prod(); while (t[i] === '+' || t[i] === '-') { const k = t[i++] === '+' ? 1 : -1; a = add(a, prod(), k); } return a; };
  const prod = () => { let a = atom(); while (t[i] === '*' || t[i] === '/') { const op = t[i++], b = atom(); if (op === '/') a = mul(a, 1 / (typeof b === 'number' ? b : b.x)); else a = typeof b === 'number' ? mul(a, b) : typeof a === 'number' ? mul(b, a) : NaN; } return a; };
  const list = () => { const r = [sum()]; while (t[i] === ',') { i++; r.push(sum()); } i++; return r; };
  const atom = () => {
    const k = t[i++]; if (k === undefined) return NaN;
    if (typeof k === 'object') return fromUnit(k.n, k.u, cx);
    if (k === '(' || k === 'calc(' || k === '-webkit-calc(') { const r = sum(); i++; return r; }
    if (k === 'min(' || k === 'max(') return pick(k.slice(0, 3), list());
    if (k === 'clamp(') { const [a, b, c] = list(); return pick('max', [a, pick('min', [b, c])]); }
    if (k === 'env(') { while (i < t.length && t[i] !== ')' && t[i] !== ',') i++; let r = 0; if (t[i] === ',') { i++; r = sum(); } i++; return r; }
    if (k === '-') return mul(atom(), -1); if (k === '+') return atom();
    if (k === 'abs(') { const r = sum(); i++; return typeof r === 'number' ? Math.abs(r) : r; }
    return NaN;
  };
  return sum();
}
const isLen = s => /^[+-]?[\d.]/.test(s) || /^(calc|min|max|clamp|env)\(/.test(s);
/* one length; keywords come back as strings, rubbish as null */
function len(s, cx) {
  const u = unitOf(s); if (u) { const r = fromUnit(u.n, u.u, cx); return r !== r ? null : r; }
  if (s.indexOf('(') > 0) { if (!/^(calc|min|max|clamp|env|-webkit-calc)\(/.test(s)) return null; const r = evalMath(s, cx); return typeof r === 'number' && r !== r ? null : r; }
  return s;
}
const num = (s, cx) => { const u = unitOf(s); if (u) return u.u === '%' ? u.n / 100 : u.n; const r = evalMath(s, cx || NOCX); return typeof r === 'number' ? r : r.p / 100; };
const NOCX = { z: 1, fs: 16, rfs: 16, vw: 0, vh: 0 };

/* ---- colours: { r, g, b, a, s } (s = a canvas string) ---- */
const NAMED = { black: '000', white: 'fff', red: 'f00', green: '008000', blue: '00f', yellow: 'ff0', cyan: '0ff', aqua: '0ff', magenta: 'f0f', fuchsia: 'f0f', gray: '808080', grey: '808080', silver: 'c0c0c0', orange: 'ffa500', gold: 'ffd700', lime: '0f0', navy: '000080', teal: '008080', purple: '800080', maroon: '800000', olive: '808000', pink: 'ffc0cb', brown: 'a52a2a', buttontext: '000', buttonface: 'efefef', canvastext: '000', canvas: 'fff', fieldtext: '000', field: 'fff', graytext: '808080', darkgray: 'a9a9a9', lightgray: 'd3d3d3' };
const mkC = (r, g, b, a) => { r = Math.max(0, Math.min(255, Math.round(r))); g = Math.max(0, Math.min(255, Math.round(g))); b = Math.max(0, Math.min(255, Math.round(b))); a = Math.max(0, Math.min(1, a)); return { r, g, b, a, s: a >= 1 ? 'rgb(' + r + ', ' + g + ', ' + b + ')' : 'rgba(' + r + ', ' + g + ', ' + b + ', ' + +a.toFixed(4) + ')' }; };
const CLEAR = mkC(0, 0, 0, 0), BLACK = mkC(0, 0, 0, 1);
function hsl(h, s, l) { h = ((h % 360) + 360) % 360 / 360; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q, f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255]; }
const colCache = new Map();
function color(s, cur) {
  if (s === 'currentcolor' || s === 'currentColor') return cur || BLACK;
  let c = colCache.get(s); if (c !== undefined) return c; c = null;
  const t = s.toLowerCase();
  if (t === 'transparent') c = CLEAR;
  else if (t[0] === '#' || NAMED[t]) {
    let h = t[0] === '#' ? t.slice(1) : NAMED[t]; if (h.length <= 4) h = h.replace(/./g, '$&$&');
    if (/^([0-9a-f]{6}|[0-9a-f]{8})$/.test(h)) c = mkC(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1);
  } else if (/^rgba?\(/.test(t)) { const a = fnArgs(t).split(/[\s,/]+/).filter(Boolean), f = (v, m) => v.endsWith('%') ? parseFloat(v) * m / 100 : parseFloat(v); if (a.length >= 3) c = mkC(f(a[0], 255), f(a[1], 255), f(a[2], 255), a.length > 3 ? f(a[3], 1) : 1); }
  else if (/^hsla?\(/.test(t)) { const a = fnArgs(t).split(/[\s,/]+/).filter(Boolean), v = hsl(parseFloat(a[0]), parseFloat(a[1]) / 100, parseFloat(a[2]) / 100); c = mkC(v[0], v[1], v[2], a.length > 3 ? (a[3].endsWith('%') ? parseFloat(a[3]) / 100 : +a[3]) : 1); }
  else if (/^color-mix\(/.test(t)) {
    const a = split(fnArgs(s), ','), one = x => { const w = split(x, ' '); let p = null, k = null; for (const y of w) if (/%$/.test(y)) p = parseFloat(y) / 100; else k = color(y, cur); return [k, p]; };
    let [c1, p1] = one(a[1]), [c2, p2] = one(a[2]); if (c1 && c2) { if (p1 == null) p1 = p2 == null ? .5 : 1 - p2; if (p2 == null) p2 = 1 - p1; const q = p1 + p2, w = p1 / q, A = c1.a * w + c2.a * (1 - w), m = k => A ? (c1[k] * c1.a * w + c2[k] * c2.a * (1 - w)) / A : 0; c = mkC(m('r'), m('g'), m('b'), A * Math.min(1, q)); }
    return c;   // may depend on currentcolor: not cached
  }
  if (colCache.size > 3000) colCache.clear(); colCache.set(s, c); return c;
}
const isColor = s => /^(#|rgba?\(|hsla?\(|color-mix\()/i.test(s) || /^(transparent|currentcolor)$/i.test(s) || !!NAMED[s.toLowerCase()];

/* ---- images (gradients and url()) ---- */
const isImage = s => /^(-webkit-)?(repeating-)?(linear|radial|conic)-gradient\(|^url\(/.test(s);
const SIDES = { left: 0, right: 1, top: 0, bottom: 1 };
function position(words, cx) {   // background-position / transform-origin / gradient centre -> [x, y]
  let x = null, y = null; const w = words.slice();
  if (w.length === 4 || w.length === 3) {   // right 10px bottom 5px
    for (let i = 0; i < w.length; i++) { const k = w[i], nx = w[i + 1] && isLen(w[i + 1]) ? len(w[++i], cx) : 0; if (k === 'left') x = nx; else if (k === 'right') x = add(new L(0, 100), nx, -1); else if (k === 'top') y = nx; else if (k === 'bottom') y = add(new L(0, 100), nx, -1); else if (k === 'center') { if (x === null) x = new L(0, 50); else y = new L(0, 50); } }
    return [x === null ? new L(0, 50) : x, y === null ? new L(0, 50) : y];
  }
  for (const k of w) {
    if (k === 'left' || k === 'right') { if (x !== null && y === null) y = x; x = mkL(0, SIDES[k] * 100); } else if (k === 'top' || k === 'bottom') y = mkL(0, SIDES[k] * 100);
    else { const v = k === 'center' ? new L(0, 50) : len(k, cx); if (x === null) x = v; else if (y === null) y = v; }
  }
  return [x === null ? new L(0, 50) : x, y === null ? new L(0, 50) : y];
}
function stops(parts, cx, cur, angular) {
  const r = [];
  for (const p of parts) {
    const w = split(p, ' '); let c = null; const at = [];
    for (const k of w) if (isLen(k)) at.push(angular ? (() => { const v = len(k, cx); return typeof v === 'number' ? v / 360 * 100 : v.p; })() : len(k, cx)); else c = color(k, cur) || c;
    if (!c) { if (at.length) r.push({ hint: at[0] }); continue; }
    if (!at.length) r.push({ c, p: null }); else at.forEach(v => r.push({ c, p: angular ? new L(0, v) : v }));
  }
  return r;
}
function image(s, cx, cur) {
  if (/^url\(/.test(s)) return { k: 'url', url: fnArgs(s).trim().replace(/^["']|["']$/g, '') };
  const m = /^(?:-webkit-)?(repeating-)?(linear|radial|conic)-gradient\(/.exec(s); if (!m) return null;
  const parts = split(fnArgs(s), ','), g = { k: m[2], rep: !!m[1] }; let first = parts[0], rest = parts;
  if (g.k === 'linear') {
    g.ang = 180; if (/^to\s/.test(first)) { const w = first.split(/\s+/).slice(1); g.to = [w.includes('left') ? -1 : w.includes('right') ? 1 : 0, w.includes('top') ? -1 : w.includes('bottom') ? 1 : 0]; if (!g.to[0]) g.ang = g.to[1] < 0 ? 0 : 180; else if (!g.to[1]) g.ang = g.to[0] < 0 ? 270 : 90; else g.corner = 1; rest = parts.slice(1); }
    else if (/^[+-]?[\d.]+(deg|turn|rad)$/.test(first)) { g.ang = len(first, cx); rest = parts.slice(1); }
  } else if (g.k === 'radial') {
    g.shape = 'ellipse'; g.size = 'farthest-corner'; g.at = [new L(0, 50), new L(0, 50)]; const w = split(first, ' ');
    if (!isColor(w[0])) { const ai = w.indexOf('at'), pre = ai < 0 ? w : w.slice(0, ai); if (ai >= 0) g.at = position(w.slice(ai + 1), cx); const ls = []; let sh = null; for (const k of pre) if (k === 'circle' || k === 'ellipse') sh = k; else if (/^(closest|farthest)/.test(k)) g.size = k; else if (isLen(k)) ls.push(len(k, cx)); if (ls.length) g.size = ls; g.shape = sh || (ls.length === 1 ? 'circle' : 'ellipse'); rest = parts.slice(1); }
  } else { g.from = 0; g.at = [new L(0, 50), new L(0, 50)]; const w = split(first, ' '); if (w[0] === 'from' || w[0] === 'at') { const fi = w.indexOf('from'), ai = w.indexOf('at'); if (fi >= 0) g.from = len(w[fi + 1], cx); if (ai >= 0) g.at = position(w.slice(ai + 1), cx); rest = parts.slice(1); } }
  g.stops = stops(rest, cx, cur, g.k === 'conic'); return g;
}
/* background / mask layers: [{ img, pos: [x, y], size, rep: [x, y], clip, origin }] */
function bgLayer(s, cx, cur) {
  const o = { img: null, pos: null, size: 'auto', rep: ['repeat', 'repeat'], clip: 'border-box', origin: 'padding-box' }; let c = null, slash = false; const pos = [], size = [], box = [], rep = [];
  for (let part of split(s, '/')) {
    for (const k of split(part, ' ')) {
      if (isImage(k)) o.img = image(k, cx, cur); else if (k === 'none') continue;
      else if (isColor(k)) c = color(k, cur);
      else if (/^(no-repeat|repeat|repeat-x|repeat-y|space|round)$/.test(k)) rep.push(k);
      else if (/^(border|padding|content)-box$/.test(k) || k === 'text') box.push(k);
      else if (k === 'fixed' || k === 'scroll' || k === 'local') continue;
      else if (slash && size.length < 2 && !pos._after && (isLen(k) || /^(auto|cover|contain)$/.test(k))) size.push(k);
      else pos.push(k);
    }
    slash = true;
  }
  if (rep.length) o.rep = repPair(rep); if (pos.length) o.pos = position(pos, cx); if (size.length) o.size = sizePair(size, cx); if (box.length) { o.origin = box[0] === 'text' ? 'padding-box' : box[0]; o.clip = box[box.length - 1]; }
  return [o, c];
}
const repPair = r => r[0] === 'repeat-x' ? ['repeat', 'no-repeat'] : r[0] === 'repeat-y' ? ['no-repeat', 'repeat'] : [r[0], r[1] || r[0]];
const sizePair = (w, cx) => /^(cover|contain)$/.test(w[0]) ? w[0] : [w[0] === 'auto' ? 'auto' : len(w[0], cx), !w[1] || w[1] === 'auto' ? 'auto' : len(w[1], cx)];
function shadows(s, cx, cur, box) {
  if (s === 'none') return null; const r = [];
  for (const one of split(s, ',')) { const o = { x: 0, y: 0, b: 0, sp: 0, c: cur, inset: false }, n = []; for (const k of split(one, ' ')) if (k === 'inset') o.inset = true; else if (isLen(k)) n.push(len(k, cx)); else { const c = color(k, cur); if (c) o.c = c; } o.x = n[0] || 0; o.y = n[1] || 0; o.b = Math.max(0, n[2] || 0); o.sp = n[3] || 0; if (o.c.a > 0) r.push(o); }
  return r.length ? r : null;
}
/* transform -> list of [name, ...args] (kept as a list so animations can interpolate it) */
function transform(s, cx) {
  if (s === 'none') return null; const r = [];
  for (const f of s.match(/[a-z0-9]+\([^()]*(?:\([^()]*(?:\([^()]*\)[^()]*)*\)[^()]*)*\)/gi) || []) {
    const n = f.slice(0, f.indexOf('(')).toLowerCase(), a = split(fnArgs(f), ',').map(x => len(x, cx));
    switch (n) {
      case 'translate': r.push(['t', a[0], a[1] || 0]); break; case 'translate3d': r.push(['t', a[0], a[1]]); break; case 'translatex': r.push(['t', a[0], 0]); break; case 'translatey': r.push(['t', 0, a[0]]); break; case 'translatez': break;
      case 'scale': r.push(['s', a[0], a.length > 1 ? a[1] : a[0]]); break; case 'scalex': r.push(['s', a[0], 1]); break; case 'scaley': r.push(['s', 1, a[0]]); break; case 'scale3d': r.push(['s', a[0], a[1]]); break;
      case 'rotate': case 'rotatez': r.push(['r', a[0]]); break; case 'skewx': r.push(['k', a[0], 0]); break; case 'skewy': r.push(['k', 0, a[0]]); break; case 'skew': r.push(['k', a[0], a[1] || 0]); break;
      case 'matrix': r.push(['m', a[0], a[1], a[2], a[3], a[4] * cx.z, a[5] * cx.z]); break; case 'rotatex': r.push(['rx', a[0]]); break; case 'rotatey': r.push(['ry', a[0]]); break; case 'perspective': r.push(['p', a[0]]); break;
    }
  }
  return r.length ? r : null;
}
/* filter -> [[name, ...]] */
function filter(s, cx, cur) {
  if (s === 'none' || !s) return null; const r = [];
  for (const f of split(s.replace(/\)\s*(?=[a-z])/g, ') '), ' ')) {
    const n = f.slice(0, f.indexOf('(')), a = fnArgs(f);
    if (n === 'drop-shadow') { const x = shadows(a, cx, cur); if (x) r.push(['drop-shadow', x[0].x, x[0].y, x[0].b, x[0].c]); } else if (n === 'blur') r.push(['blur', a ? len(a, cx) : 0]);
    else if (n === 'hue-rotate') r.push([n, len(a, cx)]); else if (n === 'url') r.push(['url', a.replace(/["'#]/g, '')]); else if (n) r.push([n, a ? num(a) : 1]);
  }
  return r.length ? r : null;
}
/* clip-path */
function clipPath(s, cx) {
  if (s === 'none') return null; const n = s.slice(0, s.indexOf('(')), a = fnArgs(s);
  if (n === 'polygon') return { k: 'poly', pts: split(a.replace(/^(evenodd|nonzero)\s*,/, ''), ',').map(p => split(p, ' ').map(x => len(x, cx))) };
  if (n === 'inset') { const w = split(a.split(/\bround\b/)[0], ' ').map(x => len(x, cx)); return { k: 'inset', e: [w[0], w.length > 1 ? w[1] : w[0], w.length > 2 ? w[2] : w[0], w.length > 3 ? w[3] : w.length > 1 ? w[1] : w[0]] }; }
  if (n === 'circle') { const w = split(a, ' '), i = w.indexOf('at'); return { k: 'circle', r: i === 0 || !w.length ? new L(0, 50) : len(w[0], cx), at: i >= 0 ? position(w.slice(i + 1), cx) : [new L(0, 50), new L(0, 50)] }; }
  return null;
}
/* timing functions */
const bez = (x1, y1, x2, y2) => { const f = (t, a, b) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t, d = (t, a, b) => 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a; return x => { if (x <= 0) return 0; if (x >= 1) return 1; let t = x; for (let i = 0; i < 8; i++) { const e = f(t, x1, x2) - x, k = d(t, x1, x2); if (Math.abs(e) < 1e-5) break; if (Math.abs(k) < 1e-6) break; t -= e / k; } return f(t, y1, y2); }; };
const EASE = { linear: x => x, ease: bez(.25, .1, .25, 1), 'ease-in': bez(.42, 0, 1, 1), 'ease-out': bez(0, 0, .58, 1), 'ease-in-out': bez(.42, 0, .58, 1), 'step-start': x => 1, 'step-end': x => x >= 1 ? 1 : 0 };
function easing(s) {
  if (EASE[s]) return EASE[s]; const a = split(fnArgs(s), ',');
  if (/^cubic/.test(s)) return EASE[s] = bez(+a[0], +a[1], +a[2], +a[3]);
  if (/^steps/.test(s)) { const n = +a[0], k = a[1] || 'end'; return EASE[s] = k === 'start' || k === 'jump-start' ? x => Math.min(1, (Math.floor(x * n) + 1) / n) : k === 'jump-none' ? x => Math.min(1, Math.floor(x * n) / (n - 1)) : x => x >= 1 ? 1 : Math.floor(x * n) / n; }
  return EASE.ease;
}

/* ===== 20-css-props.js ===== */
/* ---- properties: P[name] = { i: inherited, c: compute(text, cx), d: initial value, l: 1 = changes layout }. Computed styles are plain objects keyed by camelCase name ---- */
const camel = s => s.replace(/^-webkit-/, 'webkit-').replace(/-([a-z])/g, (m, c) => c.toUpperCase());
const P = {}, PN = [];
function def(name, d, c, o) { const p = P[name] = Object.assign({ n: name, k: camel(name), d, c, i: 0, l: 0, id: PN.length }, o || {}); PN.push(p); return p; }
const kw = s => s, INH = { i: 1 }, INHL = { i: 1, l: 1 }, LAY = { l: 1 };
const lenA = (s, cx) => s === 'auto' || s === 'none' || s === 'normal' ? 'auto' : /^(min|max|fit)-content/.test(s) ? s : len(s, cx);
const len0 = (s, cx) => { const v = len(s, cx); return v === null || typeof v === 'string' ? 0 : v; };
const colC = (s, cx) => color(s, cx.color) || CLEAR;
const bw = (s, cx) => { const v = s === 'thin' ? cx.z : s === 'medium' ? 3 * cx.z : s === 'thick' ? 5 * cx.z : len0(s, cx); return v > 0 && v < 1 ? 1 : Math.floor(v); };
def('display', 'inline', s => s === '-webkit-box' ? 'webkit-box' : s, LAY);
def('position', 'static', kw, LAY);
for (const s of ['top', 'right', 'bottom', 'left', 'width', 'height']) def(s, 'auto', lenA, LAY);
for (const s of ['min-width', 'min-height', 'max-width', 'max-height']) def(s, 'auto', lenA, LAY);
for (const s of ['top', 'right', 'bottom', 'left']) { def('margin-' + s, 0, lenA, LAY); }
for (const s of ['top', 'right', 'bottom', 'left']) { def('padding-' + s, 0, len0, LAY); }
for (const s of ['top', 'right', 'bottom', 'left']) { def('border-' + s + '-width', 0, bw, LAY); def('border-' + s + '-style', 'none', kw, LAY); def('border-' + s + '-color', null, colC); }
for (const s of ['top-left', 'top-right', 'bottom-right', 'bottom-left']) def('border-' + s + '-radius', 0, (t, cx) => { const w = split(t, ' '); const a = len0(w[0], cx); return w.length > 1 ? [a, len0(w[1], cx)] : a; });
def('box-sizing', 'content-box', kw, LAY); def('overflow-x', 'visible', kw, LAY); def('overflow-y', 'visible', kw, LAY);
def('z-index', 'auto', s => s === 'auto' ? s : num(s)); def('opacity', 1, s => Math.max(0, Math.min(1, num(s)))); def('visibility', 'visible', kw, INH);
def('transform', null, transform); def('transform-origin', null, (s, cx) => position(split(s, ' ').slice(0, 2), cx)); def('translate', null, (s, cx) => { if (s === 'none') return null; const w = split(s, ' '); return ['t', len0(w[0], cx), w[1] ? len0(w[1], cx) : 0]; });
def('rotate', null, (s, cx) => s === 'none' ? null : ['r', len(s, cx)]); def('scale', null, s => { if (s === 'none') return null; const w = split(s, ' '); return ['s', num(w[0]), w[1] ? num(w[1]) : num(w[0])]; });
def('filter', null, (s, cx) => filter(s, cx, cx.color)); def('backdrop-filter', null, (s, cx) => filter(s, cx, cx.color)); def('clip-path', null, clipPath); def('mix-blend-mode', 'normal', kw); def('isolation', 'auto', kw);
def('background-color', CLEAR, colC);
def('background-layers', null, (s, cx) => { const r = split(s, ',').map(x => bgLayer(x, cx, cx.color)[0]).filter(l => l.img); return r.length ? r : null; });   // internal: the image layers of `background`
def('background-position', null, (s, cx) => split(s, ',').map(x => position(split(x, ' '), cx))); def('background-size', null, (s, cx) => split(s, ',').map(x => sizePair(split(x, ' '), cx))); def('background-repeat', null, s => split(s, ',').map(x => repPair(split(x, ' ')))); def('background-clip', null, kw);
def('mask-layers', null, P['background-layers'].c); def('mask-size', null, P['background-size'].c); def('mask-position', null, P['background-position'].c); def('mask-repeat', null, P['background-repeat'].c);
def('box-shadow', null, (s, cx) => shadows(s, cx, cx.color)); def('outline-width', 0, bw); def('outline-style', 'none', kw); def('outline-color', null, colC); def('outline-offset', 0, len0);
def('flex-direction', 'row', kw, LAY); def('flex-wrap', 'nowrap', kw, LAY); def('flex-grow', 0, s => num(s), LAY); def('flex-shrink', 1, s => num(s), LAY); def('flex-basis', 'auto', (t, cx) => /^0(\.0+)?%$/.test(t) ? new L(0, 1e-9) : lenA(t, cx), LAY);   // 0% of an unknown height means `content`, plain 0 does not def('order', 0, s => num(s), LAY);
for (const s of ['align-items', 'justify-content', 'align-content', 'justify-items']) def(s, 'normal', kw, LAY); def('align-self', 'auto', kw, LAY); def('justify-self', 'auto', kw, LAY);
def('row-gap', 0, len0, LAY); def('column-gap', 0, len0, LAY);
def('grid-template-columns', null, tracks, LAY); def('grid-template-rows', null, tracks, LAY); def('grid-auto-rows', null, tracks, LAY); def('grid-auto-columns', null, tracks, LAY); def('grid-auto-flow', 'row', kw, LAY);
const gl = s => { if (s === 'auto') return null; const m = /^span\s+(\d+)$/.exec(s); return m ? { span: +m[1] } : { n: parseInt(s) }; };
for (const s of ['grid-column-start', 'grid-column-end', 'grid-row-start', 'grid-row-end']) def(s, null, gl, LAY);
def('aspect-ratio', null, s => { if (s === 'auto') return null; const w = split(s.replace('auto', ''), '/'); return num(w[0]) / (w[1] ? num(w[1]) : 1); }, LAY);
def('animation', null, s => { if (s === 'none') return null; return split(s, ',').map(one => { const a = { name: 'none', dur: 0, delay: 0, ease: 'ease', n: 1, dir: 'normal', fill: 'none', play: 'running' }; let t = 0; for (const k of split(one, ' ')) { const u = unitOf(k); if (u && (u.u === 's' || u.u === 'ms')) { const v = u.u === 'ms' ? u.n / 1000 : u.n; if (t++ === 0) a.dur = v; else a.delay = v; } else if (u) a.n = u.n; else if (k === 'infinite') a.n = Infinity; else if (/^(ease|linear|step-start|step-end)|^(cubic-bezier|steps)\(/.test(k)) a.ease = k; else if (/^(normal|reverse|alternate|alternate-reverse)$/.test(k)) a.dir = k; else if (/^(forwards|backwards|both)$/.test(k)) a.fill = k; else if (k === 'paused' || k === 'running') a.play = k; else if (k !== 'none') a.name = k; } return a; }); });
const secs = s => split(s, ',').map(x => { const u = unitOf(x); return u ? (u.u === 'ms' ? u.n / 1000 : u.n) : 0; });
def('animation-delay', null, secs); def('animation-name', null, s => split(s, ',')); def('animation-duration', null, secs); def('animation-play-state', null, s => split(s, ',')); def('animation-timing-function', null, s => split(s, ',')); def('animation-iteration-count', null, s => split(s, ',').map(x => x === 'infinite' ? Infinity : +x)); def('animation-fill-mode', null, s => split(s, ',')); def('animation-direction', null, s => split(s, ','));
def('transition', null, s => { if (s === 'none') return null; return split(s, ',').map(one => { const a = { p: 'all', dur: 0, delay: 0, ease: 'ease' }; let t = 0; for (const k of split(one, ' ')) { const u = unitOf(k); if (u) { const v = u.u === 'ms' ? u.n / 1000 : u.n; if (t++ === 0) a.dur = v; else a.delay = v; } else if (/^(ease|linear|step-start|step-end)|^(cubic-bezier|steps)\(/.test(k)) a.ease = k; else a.p = k; } return a; }); });
def('transition-duration', null, secs); def('transition-property', null, s => split(s, ','));
def('text-overflow', 'clip', kw); def('text-decoration-line', 'none', kw); def('text-decoration-color', null, colC); def('text-decoration-style', 'solid', kw); def('text-decoration-thickness', 'auto', lenA); def('vertical-align', 'baseline', (s, cx) => isLen(s) ? len(s, cx) : s, LAY);
def('object-fit', 'fill', kw); def('content', 'normal', kw, LAY); def('zoom', 1, s => s === 'normal' ? 1 : num(s), LAY); def('-webkit-line-clamp', 0, s => s === 'none' ? 0 : num(s), LAY); def('appearance', 'auto', kw); def('accent-color', null, (s, cx) => s === 'auto' ? null : colC(s, cx)); def('resize', 'none', kw); def('will-change', 'auto', kw); def('scrollbar-width', 'auto', kw); def('text-underline-offset', 'auto', lenA, { i: 1 }); def('float', 'none', kw, LAY); def('unicode-bidi', 'normal', kw);
def('touch-action', 'auto', kw); def('table-layout', 'auto', kw, LAY); def('overscroll-behavior', 'auto', kw);
// inherited
def('color', BLACK, (s, cx) => color(s, cx.pcolor) || cx.pcolor, INH); def('font-size', 16, (s, cx) => { const p = cx.pfs, K = { 'xx-small': 9, 'x-small': 10, small: 13, medium: 16, large: 18, 'x-large': 24, 'xx-large': 32 }; if (K[s]) return K[s] * cx.z; if (s === 'smaller') return p / 1.2; if (s === 'larger') return p * 1.2; const v = len(s, { z: cx.z, fs: p, rfs: cx.rfs, vw: cx.vw, vh: cx.vh }); return typeof v === 'number' ? v : v && typeof v === 'object' ? rl(v, p) : p; }, INHL);
def('font-family', 'system-ui', kw, INHL); def('font-weight', 400, (s, cx) => s === 'normal' ? 400 : s === 'bold' ? 700 : s === 'bolder' ? (cx.pfw < 350 ? 400 : cx.pfw < 550 ? 700 : 900) : s === 'lighter' ? (cx.pfw < 550 ? 100 : 400) : num(s), INHL); def('font-style', 'normal', kw, INHL); def('font-variant-numeric', 'normal', kw, INHL);
def('line-height', 'normal', (s, cx) => { if (s === 'normal') return s; const u = unitOf(s); if (u && !u.u) return { k: u.n }; const v = len(s, cx); if (s.indexOf('(') > 0 && typeof v === 'number' && !/px|em|vw|vh|%/.test(s)) return { k: v }; return typeof v === 'number' ? v : rl(v, cx.fs); }, INHL);
def('letter-spacing', 0, (s, cx) => s === 'normal' ? 0 : rl(len0(s, cx), cx.fs), INHL); def('word-spacing', 0, (s, cx) => s === 'normal' ? 0 : len0(s, cx), INHL); def('text-align', 'start', kw, INHL); def('text-transform', 'none', kw, INHL); def('text-indent', 0, len0, INHL);
def('white-space', 'normal', kw, INHL); def('word-break', 'normal', kw, INHL); def('overflow-wrap', 'normal', kw, INHL); def('cursor', 'auto', kw, INH); def('pointer-events', 'auto', kw, INH); def('text-shadow', null, (s, cx) => shadows(s, cx, cx.color), INH); def('list-style-type', 'disc', s => s, INHL); def('user-select', 'auto', kw, INH); def('writing-mode', 'horizontal-tb', kw, INHL); def('border-collapse', 'separate', kw, INHL); def('border-spacing', 0, (s, cx) => len0(split(s, ' ')[0], cx), INHL); def('caret-color', null, (s, cx) => s === 'auto' ? null : colC(s, cx), INH); def('image-rendering', 'auto', kw, INH); def('direction', 'ltr', kw, INHL); def('fill', BLACK, (s, cx) => s === 'none' ? null : /^url/.test(s) ? s : colC(s, cx), INH); def('stroke', null, (s, cx) => s === 'none' ? null : /^url/.test(s) ? s : colC(s, cx), INH); def('stroke-width', 1, (s, cx) => { const v = len(s, NOCX); return typeof v === 'number' ? v : 1; }, INH);
const ALIAS = { 'overflow-wrap': 'overflow-wrap', 'word-wrap': 'overflow-wrap', '-webkit-user-select': 'user-select', '-webkit-backdrop-filter': 'backdrop-filter', '-webkit-clip-path': 'clip-path', '-webkit-mask': 'mask', '-webkit-mask-image': 'mask-image', '-webkit-mask-size': 'mask-size', '-webkit-mask-position': 'mask-position', '-webkit-mask-repeat': 'mask-repeat', '-webkit-appearance': 'appearance', 'grid-gap': 'gap', 'grid-column-gap': 'column-gap', 'grid-row-gap': 'row-gap', '-webkit-background-clip': 'background-clip', '-webkit-text-fill-color': 'color', '-webkit-animation': 'animation', '-webkit-transform': 'transform' };

/* grid track lists: a flat list of { min, max } where a size is a number / L, 'auto', 'min-content', 'max-content' or { fr } */
function tracks(s, cx) {
  if (s === 'none') return null;
  const size = t => { const u = unitOf(t); if (u && u.u === 'fr') return { fr: u.n }; return t === 'auto' || /-content$/.test(t) ? t : len(t, cx); }, one = t => { const m = /^minmax\((.*)\)$/.exec(t); if (m) { const a = split(m[1], ','); return { min: size(a[0]), max: size(a[1]) }; } const v = size(t); return { min: v && v.fr !== undefined ? 'auto' : v, max: v }; };
  const r = []; for (const t of split(s, ' ')) { if (t[0] === '[') continue; const m = /^repeat\((.*)\)$/.exec(t); if (m) { const a = split(m[1], ','), l = split(a.slice(1).join(','), ' ').map(one); if (/^auto-/.test(a[0])) { r.auto = { k: a[0], l, at: r.length }; } else for (let i = 0; i < +a[0]; i++) r.push(...l); } else r.push(one(t)); } return r;
}

/* shorthands -> [[longhand, text], ...] */
const box4 = (n, suf) => s => { const w = split(s, ' '), v = [w[0], w[1] || w[0], w[2] || w[0], w[3] || w[1] || w[0]]; return ['top', 'right', 'bottom', 'left'].map((d, i) => [n + '-' + d + (suf || ''), v[i]]); };
const STY = /^(none|hidden|solid|dashed|dotted|double|groove|ridge|inset|outset)$/;
const border1 = s => { let w = 'medium', st = 'none', c = 'currentcolor'; for (const k of split(s, ' ')) if (STY.test(k)) st = k; else if (isLen(k) || /^(thin|medium|thick)$/.test(k)) w = k; else c = k; return [w, st, c]; };
const SH = {
  margin: box4('margin'), padding: box4('padding'), inset: s => box4('x')(s).map(([k, v]) => [k.slice(2), v]), 'border-width': box4('border', '-width'), 'border-style': box4('border', '-style'), 'border-color': box4('border', '-color'),
  border: s => { const [w, st, c] = border1(s), r = []; for (const d of ['top', 'right', 'bottom', 'left']) r.push(['border-' + d + '-width', w], ['border-' + d + '-style', st], ['border-' + d + '-color', c]); return r; },
  'border-radius': s => { const [a, b] = split(s, '/'), q = x => { const w = split(x, ' '); return [w[0], w[1] || w[0], w[2] || w[0], w[3] || w[1] || w[0]]; }, h = q(a), v = b ? q(b) : null; return ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((k, i) => ['border-' + k + '-radius', v ? h[i] + ' ' + v[i] : h[i]]); },
  outline: s => { if (s === 'none' || s === '0') return [['outline-width', '0'], ['outline-style', 'none']]; const [w, st, c] = border1(s); return [['outline-width', w], ['outline-style', st], ['outline-color', c]]; },
  overflow: s => { const w = split(s, ' '); return [['overflow-x', w[0]], ['overflow-y', w[1] || w[0]]]; }, gap: s => { const w = split(s, ' '); return [['row-gap', w[0]], ['column-gap', w[1] || w[0]]]; },
  flex: s => { if (s === 'none') s = '0 0 auto'; else if (s === 'auto') s = '1 1 auto'; else if (s === 'initial') s = '0 1 auto'; const w = split(s, ' '); let g = null, k = null, b = null; for (const x of w) { const u = unitOf(x); if (u && !u.u && g === null) g = x; else if (u && !u.u && k === null) k = x; else b = x; } return [['flex-grow', g === null ? '1' : g], ['flex-shrink', k === null ? '1' : k], ['flex-basis', b === null ? '0%' : b]]; },
  'flex-flow': s => split(s, ' ').map(k => [/wrap/.test(k) ? 'flex-wrap' : 'flex-direction', k]),
  'place-items': s => { const w = split(s, ' '); return [['align-items', w[0]], ['justify-items', w[1] || w[0]]]; }, 'place-content': s => { const w = split(s, ' '); return [['align-content', w[0]], ['justify-content', w[1] || w[0]]]; }, 'place-self': s => { const w = split(s, ' '); return [['align-self', w[0]], ['justify-self', w[1] || w[0]]]; },
  'grid-column': s => { const w = split(s, '/'); return [['grid-column-start', w[0]], ['grid-column-end', w[1] || 'auto']]; }, 'grid-row': s => { const w = split(s, '/'); return [['grid-row-start', w[0]], ['grid-row-end', w[1] || 'auto']]; },
  background: s => { const L0 = split(s, ','), last = split(L0[L0.length - 1], '/').flatMap(x => split(x, ' ')); let c = 'transparent'; for (const k of last) if (isColor(k)) c = k; return [['background-color', c], ['background-layers', s], ['background-position', '@'], ['background-size', '@'], ['background-repeat', '@'], ['background-clip', '@']]; },
  'background-image': s => [['background-layers', s]], mask: s => [['mask-layers', s], ['mask-size', '@'], ['mask-position', '@'], ['mask-repeat', '@']], 'mask-image': s => [['mask-layers', s]],
  font: s => { if (s === 'inherit') return [['font-size', s], ['font-family', s], ['font-weight', s], ['font-style', s], ['line-height', s]]; const r = [['font-style', 'normal'], ['font-weight', '400'], ['line-height', 'normal'], ['font-variant-numeric', 'normal']], w = split(s, ' '); let i = 0; for (; i < w.length; i++) { const k = w[i]; if (k === 'italic' || k === 'oblique') r[0][1] = 'italic'; else if (/^(bold|bolder|lighter|[1-9]00)$/.test(k)) r[1][1] = k; else if (k !== 'normal') break; } const a = split(w[i] || '', '/'); r.push(['font-size', a[0]]); let j = i + 1; if (a[1]) r[2][1] = a[1]; else if (w[j] === '/') { r[2][1] = w[j + 1]; j += 2; } r.push(['font-family', w.slice(j).join(' ')]); return r; },
  'text-decoration': s => { const r = [['text-decoration-line', 'none'], ['text-decoration-style', 'solid'], ['text-decoration-color', 'currentcolor']]; for (const k of split(s, ' ')) if (/^(underline|overline|line-through)$/.test(k)) r[0][1] = r[0][1] === 'none' ? k : r[0][1] + ' ' + k; else if (/^(solid|double|dotted|dashed|wavy)$/.test(k)) r[1][1] = k; else if (isColor(k)) r[2][1] = k; return r; },
  'list-style': s => [['list-style-type', /none/.test(s) ? 'none' : 'disc']], 'border-block': s => [...SH['border-top'](s), ...SH['border-bottom'](s)],
};
for (const d of ['top', 'right', 'bottom', 'left']) SH['border-' + d] = s => { const [w, st, c] = border1(s); return [['border-' + d + '-width', w], ['border-' + d + '-style', st], ['border-' + d + '-color', c]]; };

/* a declaration list -> [{ p: property object | '--x', v: text, w: important, vr: has var() }] */
const expandCache = new Map();
function expand(name, v) {
  const key = name + ':' + v; let r = expandCache.get(key); if (r) return r;
  const n = ALIAS[name] || name; r = [];
  if (/^(inherit|initial|unset|revert)$/.test(v) && SH[n]) { SH[n](n === 'font' ? '16px x' : n === 'background' || n === 'mask' ? 'none' : n === 'border-radius' || n === 'flex' ? '0' : '0').forEach(([k]) => r.push([P[k], v])); }
  else if (SH[n]) { try { SH[n](v).forEach(([k, t]) => { if (P[k] && t !== undefined) r.push([P[k], t]); }); } catch (e) { } }
  else if (P[n]) r.push([P[n], v]);
  if (expandCache.size > 8000) expandCache.clear(); expandCache.set(key, r); return r;
}
function parseDecls(txt) {
  const out = []; let d = 0, q = '', st = 0;
  const push = s => { const c = s.indexOf(':'); if (c < 1) return; let n = s.slice(0, c).trim(), v = s.slice(c + 1).trim(), w = false; if (/!\s*important$/i.test(v)) { w = true; v = v.replace(/\s*!\s*important$/i, ''); } if (n.startsWith('--')) { out.push({ n, v, w, x: 1 }); return; } n = n.toLowerCase(); if (v) out.push({ n, v, w, vr: v.indexOf('var(') >= 0 }); };
  for (let i = 0; i < txt.length; i++) { const c = txt[i]; if (q) { if (c === q) q = ''; continue; } if (c === '"' || c === "'") q = c; else if (c === '(') d++; else if (c === ')') d--; else if (c === ';' && d <= 0) { push(txt.slice(st, i)); st = i + 1; } }
  push(txt.slice(st)); return out;
}
/* var() substitution; null = invalid */
function subst(v, vars, depth) {
  let i = v.indexOf('var('); if (i < 0) return v; if (depth > 12) return null; let out = '', at = 0;
  while (i >= 0) {
    let d = 0, j = i + 3; for (; j < v.length; j++) { if (v[j] === '(') d++; else if (v[j] === ')' && --d === 0) break; }
    const body = v.slice(i + 4, j), c = body.indexOf(','), n = (c < 0 ? body : body.slice(0, c)).trim(); let r = vars[n];
    if (r === undefined || r === null || r === '') { if (r === undefined || r === null) { if (c < 0) return null; r = body.slice(c + 1).trim(); } }
    r = subst(r, vars, depth + 1); if (r === null) return null;
    out += v.slice(at, i) + r; at = j + 1; i = v.indexOf('var(', at);
  }
  return out + v.slice(at);
}

/* ===== 21-css-select.js ===== */
/* ---- selectors: compiled right to left; matching marks what an element's style depended on so later DOM changes restyle only what they must ---- */
const SEL_TOK = /\s*([>+~])\s*|(\s+)|([#.])((?:\\.|[\w-]|[^\x00-\x7f])+)|\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+))\s*)?\]|(::?)([\w-]+)|(\*)|((?:[\w-]|[^\x00-\x7f])+)/y;
function parseSelector(s) {   // one complex selector -> { c: [compound...] (subject first, comb = how it relates to the next), spec, pe }
  s = s.trim(); const out = []; let cur = { tag: null, id: null, cls: [], attr: [], ps: [], comb: '' }, spec = 0, pe = null, i = 0;
  while (i < s.length) {
    SEL_TOK.lastIndex = i; const m = SEL_TOK.exec(s); if (!m) throw new Error('bad selector ' + s); i = SEL_TOK.lastIndex;
    if (m[1] || m[2]) { out.push(cur); cur = { tag: null, id: null, cls: [], attr: [], ps: [], comb: m[1] || ' ' }; }
    else if (m[3] === '#') { cur.id = m[4]; spec += 1 << 20; } else if (m[3] === '.') { cur.cls.push(m[4]); spec += 1 << 10; }
    else if (m[5]) { cur.attr.push({ n: m[5].toLowerCase(), op: m[6] || '', v: m[7] !== undefined ? m[7] : m[8] !== undefined ? m[8] : m[9] }); spec += 1 << 10; }
    else if (m[10]) {
      let arg = null; if (s[i] === '(') { let d = 0, j = i; for (; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')' && --d === 0) break; } arg = s.slice(i + 1, j); i = j + 1; }
      const n = m[11].toLowerCase(); if (m[10] === '::' || n === 'before' || n === 'after') { pe = n; spec += 1; continue; }
      const p = { n }; if (n === 'not' || n === 'is' || n === 'where' || n === 'has') { p.l = parseList(arg); if (n !== 'where') spec += Math.max(...p.l.map(x => x.spec)); } else { spec += 1 << 10; if (/^nth-/.test(n)) { const a = arg.replace(/\s+/g, ''), k = a === 'odd' ? [2, 1] : a === 'even' ? [2, 0] : (z => z ? [z[1] === '' || z[1] === '+' ? 1 : z[1] === '-' ? -1 : +z[1], +(z[2] || 0)] : [0, +a])(/^([+-]?\d*)n([+-]\d+)?$/.exec(a)); p.a = k[0]; p.b = k[1]; } }
      cur.ps.push(p);
    } else if (m[13]) { cur.tag = m[13].toUpperCase(); spec += 1; }
  }
  out.push(cur); out.reverse(); for (let k = 0; k < out.length - 1; k++) out[k].rel = out[k].comb; return { c: out, spec, pe, t: s };
}
const listCache = new Map();
function parseList(s) { let r = listCache.get(s); if (!r) { r = split(s, ',').map(parseSelector); listCache.set(s, r); } return r; }

const DEP = { SELF: 1, DESC: 2, SIB: 4 };
let trackDeps = false;
function nthOf(el, type, last) { const l = el.parentNode ? el.parentNode._c : [el]; let k = 0; if (!last) { for (const x of l) { if (x.nodeType === 1 && (!type || x._t === el._t)) k++; if (x === el) return k; } } else for (let i = l.length - 1; i >= 0; i--) { const x = l[i]; if (x.nodeType === 1 && (!type || x._t === el._t)) k++; if (x === el) return k; } return k; }
const nthOk = (a, b, k) => a === 0 ? k === b : (k - b) / a >= 0 && (k - b) % a === 0;
function pseudo(el, p) {
  switch (p.n) {
    case 'not': return !p.l.some(x => matchComplex(el, x)); case 'is': case 'where': return p.l.some(x => matchComplex(el, x));
    case 'hover': return !!el._hover; case 'active': return !!el._active; case 'focus': return el.ownerDocument._focus === el; case 'focus-visible': return el.ownerDocument._focus === el && el.ownerDocument._kbd; case 'focus-within': { let f = el.ownerDocument._focus; while (f) { if (f === el) return true; f = f.parentNode; } return false; }
    case 'root': return el === el.ownerDocument.documentElement; case 'checked': return !!el.checked; case 'disabled': return el.hasAttribute('disabled'); case 'enabled': return !el.hasAttribute('disabled'); case 'scope': return el === pseudo.scope;
    case 'empty': if (trackDeps) el._emptyDep = 1; return !el._c.some(x => x.nodeType === 1 || (x.nodeType === 3 && x._d)); case 'placeholder-shown': return !el.value;
  }
  if (trackDeps && el.parentNode) el.parentNode._structDep = 1;
  switch (p.n) {
    case 'first-child': return nthOf(el, 0, 0) === 1; case 'last-child': return nthOf(el, 0, 1) === 1; case 'only-child': return nthOf(el, 0, 0) === 1 && nthOf(el, 0, 1) === 1; case 'first-of-type': return nthOf(el, 1, 0) === 1; case 'last-of-type': return nthOf(el, 1, 1) === 1;
    case 'nth-child': return nthOk(p.a, p.b, nthOf(el, 0, 0)); case 'nth-last-child': return nthOk(p.a, p.b, nthOf(el, 0, 1)); case 'nth-of-type': return nthOk(p.a, p.b, nthOf(el, 1, 0));
  }
  return false;
}
function matchCompound(el, c) {
  if (c.tag && c.tag !== el._tu) return false; if (c.id && el._id !== c.id) return false;
  for (const k of c.cls) if (!el._cls.has(k)) return false;
  for (const a of c.attr) { const v = el.getAttribute(a.n); if (v === null) return false; if (a.op) { if (a.op === '=' ? v !== a.v : a.op === '^=' ? !v.startsWith(a.v) : a.op === '$=' ? !v.endsWith(a.v) : a.op === '*=' ? !v.includes(a.v) : a.op === '~=' ? !v.split(/\s+/).includes(a.v) : !(v === a.v || v.startsWith(a.v + '-'))) return false; } }
  for (const p of c.ps) if (!pseudo(el, p)) return false;
  return true;
}
function matchFrom(el, cs, i) {   // compound i matched el; match the rest
  if (i === cs.length - 1) return true; const rel = cs[i].rel;
  if (rel === ' ' || rel === '>') { for (let p = el.parentNode; p && p.nodeType === 1; p = p.parentNode) { if (matchCompound(p, cs[i + 1]) && matchFrom(p, cs, i + 1)) return true; if (rel === '>') return false; } return false; }
  if (trackDeps && el.parentNode) el.parentNode._sibDep = 1;
  for (let p = el.previousElementSibling; p; p = p.previousElementSibling) { if (matchCompound(p, cs[i + 1]) && matchFrom(p, cs, i + 1)) return true; if (rel === '+') return false; } return false;
}
const matchComplex = (el, s) => matchCompound(el, s.c[0]) && matchFrom(el, s.c, 0);

/* ---- stylesheets ---- */
function stripComments(s) { return s.replace(/\/\*[\s\S]*?\*\//g, ''); }
function parseSheet(css) {   // -> { rules: [{ sel, body, media }], keyframes: Map }
  css = stripComments(css); const rules = [], kf = new Map();
  const block = i => { let d = 0, q = ''; for (; i < css.length; i++) { const c = css[i]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '{') d++; else if (c === '}' && --d === 0) return i; } return css.length; };
  const run = (i, end, media) => {
    while (i < end) {
      while (i < end && /[\s;]/.test(css[i])) i++; if (i >= end) break;
      let j = i, q = '', par = 0; for (; j < end; j++) { const c = css[j]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '(') par++; else if (c === ')') par--; else if (!par && (c === '{' || c === ';')) break; }
      const head = css.slice(i, j).trim(); if (css[j] !== '{') { i = j + 1; continue; }
      const e = block(j);
      if (head[0] === '@') {
        const m = /^@([\w-]+)\s*([\s\S]*)$/.exec(head), n = m[1];
        if (n === 'media') run(j + 1, e, media ? media.concat(m[2]) : [m[2]]); else if (n === 'supports' || n === 'layer') run(j + 1, e, media);
        else if (/keyframes$/.test(n)) { const fr = [], txt = css.slice(j + 1, e); const re = /([^{}]+)\{([^{}]*)\}/g; let x; while ((x = re.exec(txt))) for (const k of x[1].split(',')) { const t = k.trim(); fr.push({ o: t === 'from' ? 0 : t === 'to' ? 1 : parseFloat(t) / 100, d: parseDecls(x[2]) }); } fr.sort((a, b) => a.o - b.o); kf.set(m[2].trim(), fr); }
      } else rules.push({ s: head, b: css.slice(j + 1, e), media });
      i = e + 1;
    }
  };
  run(0, css.length, null); return { rules, kf };
}
function mediaOk(q, env) {   // a media query list against { w, h, coarse, reduce }
  return split(q, ',').some(one => {
    let neg = false; one = one.trim().replace(/^not\s+/, () => { neg = true; return ''; }).replace(/^only\s+/, '');
    const ok = one.split(/\band\b/).every(p => {
      p = p.trim(); if (p === 'screen' || p === 'all') return true; if (p === 'print') return false; const m = /^\(\s*([\w-]+)\s*(?::\s*([^)]+))?\)$/.exec(p); if (!m) return false; const v = m[2] ? m[2].trim() : '', px = parseFloat(v) * (/em$/.test(v) ? 16 : 1);
      switch (m[1]) { case 'max-width': return env.w <= px; case 'min-width': return env.w >= px; case 'max-height': return env.h <= px; case 'min-height': return env.h >= px; case 'pointer': case 'any-pointer': return v === (env.coarse ? 'coarse' : 'fine'); case 'hover': case 'any-hover': return v === (env.coarse ? 'none' : 'hover'); case 'prefers-reduced-motion': return v === (env.reduce ? 'reduce' : 'no-preference'); case 'orientation': return v === (env.w >= env.h ? 'landscape' : 'portrait'); case 'prefers-color-scheme': return v === 'light'; case 'display-mode': return v === 'fullscreen'; }
      return false;
    });
    return ok !== neg;
  });
}

/* ===== 22-cascade.js ===== */
/* ---- style engine: rule index, matching, computed styles, restyling ---- */
const UA = `html,body,div,p,h1,h2,h3,h4,h5,h6,ul,ol,section,nav,header,footer,article,main,form,pre,blockquote,details,summary,hr,fieldset,dl,dt,dd,figure{display:block}
head,script,style,title,meta,link,template,option,noscript{display:none}
h1{font-size:2em}h2{font-size:1.5em}h3{font-size:1.17em}h4{font-size:1em}h5{font-size:.83em}h6{font-size:.67em}h1,h2,h3,h4,h5,h6,b,strong,th{font-weight:bold}
h1{margin:.67em 0}h2{margin:.83em 0}h3,p,ul,ol,pre{margin:1em 0}h4{margin:1.33em 0}ul,ol{padding-left:40px}li{display:list-item}
i,em,cite,var,dfn{font-style:italic}u,ins{text-decoration:underline}s,strike,del{text-decoration:line-through}small{font-size:smaller}sub{vertical-align:sub;font-size:smaller}sup{vertical-align:super;font-size:smaller}
code,kbd,samp,tt,pre{font-family:monospace;font-size:.8125em}pre,textarea{white-space:pre-wrap}pre{white-space:pre}mark{background:#ff0;color:#000}center{text-align:center}
table{display:table;border-spacing:2px;border-collapse:separate}thead,tbody,tfoot{display:table-row-group;vertical-align:middle}tr{display:table-row}td,th{display:table-cell;padding:1px;vertical-align:middle}th{text-align:center}
a[href]{color:#0000ee;text-decoration:underline;cursor:pointer}hr{border:1px inset gray;margin:.5em auto}
button,input,select,textarea{display:inline-block;font:13.3333px Arial;letter-spacing:normal;word-spacing:normal;text-transform:none;text-indent:0;text-align:start;color:#000;line-height:normal;text-shadow:none;box-sizing:border-box}
button{text-align:center;padding:1px 6px;border:2px outset #000;background:#efefef;cursor:default}input,textarea,select{background:#fff;border:2px inset #767676;padding:1px 2px;cursor:text}textarea{padding:2px;border-width:1px;border-style:solid}select{padding:0;border:1px solid #767676;cursor:default}
input[type=checkbox],input[type=radio]{padding:0;border:0;background:none;cursor:default;margin:3px 3px 3px 4px}input[type=range]{background:none;border:0;padding:0;margin:2px}
canvas,svg,img{display:inline}svg{overflow:hidden}[hidden]{display:none}summary{cursor:pointer}`;
const INIT = {}, INHERITED = [], LAYOUTP = [], INHK = new Set(); for (const p of PN) { INIT[p.k] = p.d; if (p.i) { INHERITED.push(p.k); INHK.add(p.k); } if (p.l) LAYOUTP.push(p.k); }
Object.assign(INIT, { _z: 1, vars: null, _font: null, _anon: null, _uid: 0, _kf: null, _rl: null, _cx: null, _imp: null, _base: null, _tn: 0 });
let styleUid = 1;
function newStyle(par) { const s = { ...INIT }; if (par) { for (const k of INHERITED) s[k] = par[k]; s.vars = par.vars; s._z = par._z; } s._uid = styleUid++; return s; }

/* rule index */
function loadSheets() {
  const env = media(), R = doc._rules = { id: new Map(), cls: new Map(), tag: new Map(), any: [] }, inv = doc._inv = new Map(); doc._kf = new Map(); let order = 0; const feat = (k, bit) => inv.set(k, (inv.get(k) || 0) | bit);
  const addSheet = (sh, origin) => {
    sh.kf.forEach((v, k) => doc._kf.set(k, v));
    for (const r of sh.rules) {
      if (r.media && !r.media.every(q => mediaOk(q, env))) { order++; continue; } let sels; try { sels = r.sels || (r.sels = parseList(r.s)); } catch (e) { continue; }
      for (const s of sels) {
        const o = { id: ++order, s, r, key: origin * 1e12 + s.spec * 256, ord: order }, c = s.c[0]; let list = c.id ? (R.id.get(c.id) || R.id.set(c.id, []).get(c.id)) : c.cls.length ? (R.cls.get(c.cls[0]) || R.cls.set(c.cls[0], []).get(c.cls[0])) : c.tag ? (R.tag.get(c.tag) || R.tag.set(c.tag, []).get(c.tag)) : R.any; list.push(o);
        let sib = false; const reg = (x, bit) => { if (x.id) feat('#' + x.id, bit); for (const k of x.cls) feat('.' + k, bit); for (const a of x.attr) feat('[' + a.n, bit); for (const p of x.ps) { feat(':' + p.n, bit); if (p.l) for (const q of p.l) for (const y of q.c) reg(y, bit); } };
        s.c.forEach((x, i) => { if (i > 0 && (s.c[i - 1].rel === '+' || s.c[i - 1].rel === '~')) sib = true; reg(x, i === 0 ? DEP.SELF : sib ? DEP.SIB | DEP.DESC : DEP.DESC); });
      }
    }
  };
  addSheet(uaSheet || (uaSheet = parseSheet(UA)), 0);
  for (const st of allStyles(doc, [])) { const t = st.textContent; if (st._pt !== t) { st._ps = parseSheet(t); st._pt = t; } addSheet(st._ps, 1); }
  doc._sheets = true; styleCache = new WeakMap();
}
const allStyles = (n, out) => { for (const c of n._c) if (c.nodeType === 1) { if (c._t === 'style') out.push(c); else allStyles(c, out); } return out; };
let uaSheet = null, styleCache = new WeakMap();
const media = () => ({ w: win.innerWidth, h: win.innerHeight, coarse: NVUI.coarse, reduce: NVUI.reducedMotion });
function ruleDecls(r) { if (r.d) return r.d; const out = []; for (const d of parseDecls(r.b)) { if (d.x) out.push(d); else if (d.vr) out.push(d); else for (const [p, v] of expand(d.n, d.v)) out.push({ p, v, w: d.w }); } return r.d = out; }

const matched = [];
function collect(el, pe) {
  const R = doc._rules; matched.length = 0; const run = l => { if (l) for (const o of l) if (o.s.pe === pe && matchCompound(el, o.s.c[0]) && matchFrom(el, o.s.c, 0)) matched.push(o); };
  trackDeps = true; if (el._id) run(R.id.get(el._id)); el._cls.forEach(c => run(R.cls.get(c))); run(R.tag.get(el._tu)); run(R.any); trackDeps = false;
  if (matched.length > 1) matched.sort((a, b) => a.key - b.key || a.ord - b.ord); return matched;
}
const wv = [], wg = []; let gen = 0;
function cascade(list, inl, par, el, pres) {
  gen++; const ids = []; let own = null; const put = (p, v) => { if (wg[p.id] !== gen) { wg[p.id] = gen; ids.push(p.id); } wv[p.id] = v; };
  const each = (f) => { if (pres) for (const d of pres) f(d); for (const o of list) for (const d of ruleDecls(o.r)) if (!d.w) f(d); if (inl) for (const d of inl) if (!d.w) f(d); for (const o of list) for (const d of ruleDecls(o.r)) if (d.w) f(d); if (inl) for (const d of inl) if (d.w) f(d); };
  each(d => { if (d.x) (own || (own = {}))[d.n] = d.v; }); let vars = par ? par.vars : {};
  if (own) { const pv = vars; vars = Object.create(pv); for (const k in own) vars[k] = own[k]; for (const k in own) { const raw = own[k]; if (raw === 'inherit') { delete vars[k]; continue; } if (raw === 'initial') { vars[k] = null; continue; } if (raw.indexOf('var(') >= 0) { if (new RegExp('var\\(\\s*' + k + '\\s*[,)]').test(raw)) vars[k] = pv[k] === undefined ? null : pv[k]; const r = subst(raw, vars, 0); vars[k] = r; } } }
  each(d => { if (d.x) return; if (d.vr) { const v = subst(d.v, vars, 0); if (v === null) return; for (const [p, t] of expand(d.n, v.trim())) put(p, t); } else put(d.p, d.v); });
  const s = newStyle(par); s.vars = vars; const pfs = par ? par.fontSize : 16 * NVUI.lz, has = p => wg[p.id] === gen;
  const kwd = (p, v) => v === 'inherit' || ((v === 'unset' || v === 'revert') && p.i) ? (par ? par[p.k] : p.d) : v === 'initial' || v === 'unset' || v === 'revert' || v === '@' ? p.d : undefined;
  const set = (p, cx) => { const v = wv[p.id]; let r = kwd(p, v); if (r === undefined) { try { r = p.c(v, cx); } catch (e) { r = undefined; } if (r === undefined || (r === null && p.d !== null && p !== P.fill)) r = p.i && par ? par[p.k] : p.d; if (typeof r === 'number' && r !== r) r = p.d; } s[p.k] = r; };
  let z = par ? par._z : NVUI.lz; if (has(P.zoom)) { set(P.zoom, NOCX); if (s.zoom && s.zoom !== 1) { z *= s.zoom; const k = s.zoom; if (par) { s.fontSize *= k; s.letterSpacing *= k; if (typeof s.lineHeight === 'number') s.lineHeight *= k; if (typeof s.textIndent === 'number') s.textIndent *= k; } } } s._z = z;
  const root = doc._rootStyle, cx = { z, fs: s.fontSize, rfs: root ? root.fontSize : 16 * NVUI.lz, vw: win.innerWidth / 100, vh: win.innerHeight / 100, color: s.color, pcolor: par ? par.color : BLACK, pfs: s.zoom !== 1 ? pfs * s.zoom : pfs, pfw: par ? par.fontWeight : 400 };
  if (!par) s.fontSize = cx.fs = 16 * z; if (has(P['font-size'])) set(P['font-size'], cx); cx.fs = s.fontSize; if (has(P.color)) set(P.color, cx); cx.color = s.color;
  for (const id of ids) { const p = PN[id]; if (p !== P.zoom && p !== P['font-size'] && p !== P.color) set(p, cx); } s._font = null; s._cx = cx; for (const o of list) if (o.r.hasImp === undefined ? (o.r.hasImp = ruleDecls(o.r).some(d => d.w)) : o.r.hasImp) for (const d of ruleDecls(o.r)) if (d.w) (s._imp || (s._imp = new Set())).add(d.p ? d.p.k : d.n);
  fixup(s); return s;
}
function fixup(s) {   // the parts of longhands that override what a shorthand layer carried, and overflow's mixed values
  if (s.backgroundLayers && (s.backgroundPosition || s.backgroundSize || s.backgroundRepeat || s.backgroundClip)) s.backgroundLayers = over(s.backgroundLayers, s.backgroundPosition, s.backgroundSize, s.backgroundRepeat, s.backgroundClip); if (s.maskLayers && (s.maskPosition || s.maskSize || s.maskRepeat)) s.maskLayers = over(s.maskLayers, s.maskPosition, s.maskSize, s.maskRepeat, null);
  if (s.overflowX !== 'visible' && s.overflowY === 'visible') s.overflowY = 'auto'; else if (s.overflowY !== 'visible' && s.overflowX === 'visible') s.overflowX = 'auto';
}
const over = (l, p, z, r, c) => l.map((o, i) => Object.assign({}, o, p ? { pos: p[i % p.length] } : null, z ? { size: z[i % z.length] } : null, r ? { rep: r[i % r.length] } : null, c ? { clip: c } : null));
function computeStyle(el, par, pe) {
  const list = collect(el, pe); if (pe && !list.length) return null; const inl = pe ? null : el._st && el._st._m.size ? (el._inl || (el._inl = inlineDecls(el._st))) : null;
  const pres = !pe && el._ns ? svgPres(el) : null; if (inl || pres) return cascade(list, inl, par, el, pres);
  let M = styleCache.get(par || doc); if (!M) styleCache.set(par || doc, M = new Map()); let key = pe || ''; for (const o of list) key += '.' + o.id; let s = M.get(key); if (!s) M.set(key, s = cascade(list, null, par, el)); return s;
}
function inlineDecls(st) { const out = []; st._m.forEach((v, n) => { if (n.startsWith('--')) out.push({ n, v: v[0], w: v[1], x: 1 }); else if (v[0].indexOf('var(') >= 0) out.push({ n, v: v[0], w: v[1], vr: 1 }); else for (const [p, t] of expand(n, v[0])) out.push({ p, v: t, w: v[1] }); }); return out; }

/* the frequent case: only non-inherited inline properties changed (style.transform = ..., style.width = ...) -> patch a copy of the last style; null = do it properly */
let fastD = 0;
function inlineFast(el, old, names) {
  const m = el._st._m, cx = old._cx; if (!cx || old.display === 'none') return null; let d = 0; const l = []; for (const n of names) { const v = m.get(n), p = P[n]; if (!v || !p || p.i || v[1] || n === 'display' || n === 'position' || n === 'zoom' || (old._imp && (old._imp.has(p.k) || old._imp.has(n)))) return null; if (v[0].indexOf('var(') >= 0 || /^(inherit|initial|unset|revert)$/.test(v[0])) return null; let c; try { c = p.c(v[0], cx); } catch (e) { return null; } if (c === null && p.d !== null || c === undefined || c !== c) return null; l.push(p.k, c); if (p.l && !eq(old[p.k], c)) d = Math.max(d, POSP.has(p.k) && (old[p.k] === 'auto') === (c === 'auto') ? 1 : 2); } fastD = d;
  let same = true; for (let i = 0; i < l.length; i += 2) if (!eq(old[l[i]], l[i + 1])) { same = false; break; } if (same) return old; const s = { ...old }; s._uid = styleUid++; s._anon = null; s._kf = null; for (let i = 0; i < l.length; i += 2) s[l[i]] = l[i + 1]; if (l.indexOf('overflowX') >= 0 || l.indexOf('overflowY') >= 0 || l.indexOf('backgroundPosition') >= 0) return null; return s;
}

/* deep equality of computed values */
function eq(a, b) { if (a === b) return true; if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return a !== a && b !== b; if (Array.isArray(a)) { if (!Array.isArray(b) || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!eq(a[i], b[i])) return false; return true; } if (a instanceof L) return b instanceof L && a.x === b.x && a.p === b.p && !a.f && !b.f; if (a.s !== undefined && a.r !== undefined) return a.s === b.s; for (const k in a) if (!eq(a[k], b[k])) return false; for (const k in b) if (!(k in a)) return false; return true; }
const inhEq = (a, b) => { if (a.vars !== b.vars || a._z !== b._z) return false; for (const k of INHERITED) if (a[k] !== b[k] && !eq(a[k], b[k])) return false; return true; };
const POSP = new Set(['left', 'top', 'right', 'bottom']);
function layoutDiff(a, b) { let r = 0; if (a._z !== b._z) return 2; for (const k of LAYOUTP) { const x = a[k], y = b[k]; if (x === y || eq(x, y)) continue; if (POSP.has(k)) { r = 1; if ((x === 'auto') !== (y === 'auto')) return 2; } else return 2; } return r; }

/* the tree walk */
function updateStyles() {
  if (!doc._sheets) { loadSheets(); const e = doc.documentElement; if (e) e._rs = 2; doc._dirtyS = true; }
  if (!doc._dirtyS) return; doc._dirtyS = false; const e = doc.documentElement; if (e && (e._rs || e._rsd)) restyle(e, null, 0);
}
function restyle(el, par, force) {
  const lvl = Math.max(force, el._rs); let deep = force === 2 || el._rs === 2 ? 2 : 0; el._rs = 0; const ic = el._rf ? null : el._ic; el._ic = null; el._rf = false;
  if (lvl || !el._cs) {
    const old = el._cs, fst = ic && lvl === 1 && !force && old && !el._ns ? inlineFast(el, old, ic) : null, st = fst || computeStyle(el, par, null); doc._ns++; if (el === doc.documentElement) doc._rootStyle = st; if (st !== old) { if (!old || deep === 2 || (!fst && !inhEq(old, st))) deep = 2; el._cs = st; }
    if (st.display === 'none') { if (el._anim) stopAnims(el); el._as = null; if (old && old.display !== 'none') styleChanged(el, old, st); el._rsd = false; el._shut = true; return; }
    if (el._shut) { deep = 2; el._shut = false; }
    el._csb = st.display === 'none' ? null : withPseudo(el, st, 'before', el._csb); el._csa = withPseudo(el, st, 'after', el._csa);
    if (st !== old) { animTriggers(el, '', old, st); const prev = el._as || old; el._as = null; if (el._anim) animate(el, '', true); styleChanged(el, prev, el._as || st, fst && !el._as && prev === old ? fastD : undefined); }
  }
  if (el._shut) { el._rsd = false; return; } const st = el._as && !inhEq(el._cs, el._as) ? el._as : el._cs;
  if (deep || el._rsd) { el._rsd = false; for (const c of el._c) if (c.nodeType === 1 && (deep || c._rs || c._rsd || !c._cs)) restyle(c, st, deep); }
}
function withPseudo(el, st, pe, old) {
  const s = computeStyle(el, st, pe), key = pe === 'before' ? '_asb' : '_asa'; if (s === old) return s; animTriggers(el, pe, old, s); const prev = el[key] || old; el[key] = null; if (s && el._anim) animate(el, pe, true); const now = el[key] || s; const b = el[pe === 'before' ? '_bb' : '_ba'];
  if (b && now && prev && prev.content === now.content && prev.display === now.display && prev.position === now.position && !layoutDiff(prev, now)) { damageBox(b); restBox(b, now); invVis(b); if (prev.zIndex !== now.zIndex || scBits(prev) !== scBits(now)) doc._order = true; damageBox(b); } else if (now || prev) { if (b) damageBox(b); markTree(el); } return s;
}
function restBox(b, st) { b.st = st; for (const c of b.ch) if (c.kind === TEXT || c.kind === BRK) c.st = st; else if (c.anon) { restBox(c, anonStyle(st)); } if (b.items) for (const it of b.items) if (it.k === 't' && it.c.par === b) it.st = st; if (b.lines) for (const l of b.lines) for (const p of l.p) if (p.k === 't') p.st = p.c.st; else void 0; let q = b; while (q && q.kind === INLINE) q = q.par; if (q && q !== b && q.lines) for (const l of q.lines) for (const p of l.p) if (p.k === 't') p.st = p.c.st; }
const scBits = s => (s.opacity < 1 ? 1 : 0) | (tf(s) ? 2 : 0) | (s.filter ? 4 : 0) | (s.clipPath ? 8 : 0) | (s.maskLayers ? 16 : 0) | (s.mixBlendMode !== 'normal' ? 32 : 0) | (s.isolation !== 'auto' ? 64 : 0) | (s.willChange !== 'auto' ? 128 : 0);
function styleChanged(el, old, st, known) {   // old -> st is what is shown now
  if (el._ns && el._t !== 'svg') { let r = el; while (r && r._t !== 'svg') r = r.parentNode; if (r && r._box) damageBox(r._box); return; }
  const b = el._box; if (st.display === 'none') { if (b) { dropBoxes(el); } const p = el.parentNode; if (p && p.nodeType === 1) markTree(p); return; }
  const p = el.parentNode; if (!old || !b || old.display !== st.display || old.position !== st.position || old.float !== st.float) { if (b) damageBox(b); if (b) b.stale = true; if (p && p.nodeType === 1) markTree(p); else markTree(el); if (b) markTree(el); return; }
  const d = known !== undefined ? known : layoutDiff(old, st); damageBox(b);
  if (d === 2) { b.stale = true; b.st = st; markTree(el); if (p && p.nodeType === 1) dirtyLayout(b); else dirtyLayout(b); } else { restBox(b, st); if (d === 1) { if (isAbs(st) && b.absk) { b.absk = null; doc._roots.add(b); } else dirtyLayout(b); } if (old.zIndex !== st.zIndex || scBits(old) !== scBits(st)) doc._order = true; invVis(b); if (d === 0) damageBox(b); }
}

/* boxes for everything whose children or display changed */
function updateBoxes() {
  const l = doc._dirtyT; if (!l.length) { if (!doc._rootBox) { const e = doc.documentElement; if (e) { doc._rootBox = boxFor(e, -1); if (doc._rootBox) doc._roots.add(doc._rootBox); doc._order = true; } } return; } doc._dirtyT = [];
  if (!doc._rootBox) { const e = doc.documentElement; for (const el of l) el._bd = false; if (e && e._cs) { doc._rootBox = boxFor(e, -1); doc._roots.add(doc._rootBox); doc._order = true; } return; }
  for (const el of l) {
    if (!el._bd && !(el._box && el._box.stale)) continue; el._bd = false; const st = el._as || el._cs; if (!el.isConnected || !st || st.display === 'none') { continue; } if (st.display === 'contents') { if (el.parentNode) { el.parentNode._bd = true; markTree(el.parentNode); } continue; }
    let b = el._box; if (!b) { continue; } const parBox = b.par, pk = b.pk, wasBlk = b.blk; damageBox(b); b.chg = true; b.st = st; setupBox(b, pk); invVis(b); b.stale = false; if (b.kind !== REPL || b.ch.length) { fillBox(b); } else { fresh(b); } b.par = parBox; dirtyLayout(b);
    if (wasBlk !== b.blk && el.parentNode && el.parentNode.nodeType === 1) { const p = el.parentNode; if (p._box) { p._bd = false; fillBox(p._box); dirtyLayout(p._box); } }
  }
  if (doc._dirtyT.length) updateBoxes();
}

/* ===== 23-anim.js ===== */
/* ---- CSS animations and transitions ---- */
const lerpN = (a, b, t) => a + (b - a) * t;
const lerpL = (a, b, t) => typeof a === 'number' && typeof b === 'number' ? a + (b - a) * t : add(mul(a, 1 - t), b, t);
const lerpC = (a, b, t) => { const A = lerpN(a.a, b.a, t); if (A <= 0) return CLEAR; const m = k => (a[k] * a.a * (1 - t) + b[k] * b.a * t) / A; return mkC(m('r'), m('g'), m('b'), A); };
const IDT = { t: ['t', 0, 0], s: ['s', 1, 1], r: ['r', 0], k: ['k', 0, 0], rx: ['rx', 0], ry: ['ry', 0], p: ['p', 1e9] }, IDF = { blur: 0, brightness: 1, contrast: 1, saturate: 1, 'hue-rotate': 0, opacity: 1, grayscale: 0, sepia: 0, invert: 0 };
function lerpT(a, b, t) { a = a || []; b = b || []; const l = Math.max(a.length, b.length); const r = []; for (let i = 0; i < l; i++) { const x = a[i] || IDT[b[i][0]], y = b[i] || IDT[a[i][0]]; if (!x || !y || x[0] !== y[0]) return t < .5 ? a : b; r.push([x[0], ...x.slice(1).map((v, k) => lerpL(v, y[k + 1], t))]); } return r.length ? r : null; }
function lerpF(a, b, t) { a = a || []; b = b || []; const l = Math.max(a.length, b.length), r = []; for (let i = 0; i < l; i++) { const n = (a[i] || b[i])[0]; if (n === 'drop-shadow') { const x = a[i] || [n, 0, 0, 0, CLEAR], y = b[i] || [n, 0, 0, 0, CLEAR]; if (x[0] !== y[0]) return t < .5 ? a : b; r.push([n, lerpN(x[1], y[1], t), lerpN(x[2], y[2], t), lerpN(x[3], y[3], t), lerpC(x[4], y[4], t)]); continue; } const x = a[i] || [n, IDF[n]], y = b[i] || [n, IDF[n]]; if (x[0] !== y[0]) return t < .5 ? a : b; r.push([n, lerpN(x[1], y[1], t)]); } return r.length ? r : null; }
function lerpS(a, b, t) { a = a || []; b = b || []; const l = Math.max(a.length, b.length), r = []; for (let i = 0; i < l; i++) { const y = b[i], x = a[i] || { x: 0, y: 0, b: 0, sp: 0, c: CLEAR, inset: y.inset }, z = y || { x: 0, y: 0, b: 0, sp: 0, c: CLEAR, inset: x.inset }; r.push({ x: lerpN(x.x, z.x, t), y: lerpN(x.y, z.y, t), b: lerpN(x.b, z.b, t), sp: lerpN(x.sp, z.sp, t), c: lerpC(x.c, z.c, t), inset: x.inset }); } return r.length ? r : null; }
function interp(k, a, b, t) {
  if (t === 0) return a; if (t === 1) return b;
  switch (k) { case 'transform': return lerpT(a, b, t); case 'filter': case 'backdropFilter': return lerpF(a, b, t); case 'boxShadow': case 'textShadow': return lerpS(a, b, t); case 'visibility': return a === 'visible' || b === 'visible' ? 'visible' : a; case 'translate': return lerpT(a && [a], b && [b], t)[0]; case 'scale': return lerpT(a && [a], b && [b], t)[0]; case 'rotate': return lerpT(a && [a], b && [b], t)[0];
    case 'clipPath': if (a && b && a.k === b.k) { if (a.k === 'poly' && a.pts.length === b.pts.length) return { k: 'poly', pts: a.pts.map((p, i) => [lerpL(p[0], b.pts[i][0], t), lerpL(p[1], b.pts[i][1], t)]) }; if (a.k === 'inset') return { k: 'inset', e: a.e.map((v, i) => lerpL(v, b.e[i], t)) }; } return t < .5 ? a : b;
    case 'backgroundPosition': if (a && b && a.length === b.length) return a.map((p, i) => [lerpL(p[0], b[i][0], t), lerpL(p[1], b[i][1], t)]); return t < .5 ? a : b;
    case 'gridTemplateRows': case 'gridTemplateColumns': if (a && b && a.length === b.length && a.every((x, i) => x.max && b[i].max && x.max.fr !== undefined && b[i].max.fr !== undefined)) return a.map((x, i) => ({ min: b[i].min, max: { fr: lerpN(x.max.fr, b[i].max.fr, t) } })); return t < .5 ? a : b;
    case 'zIndex': return typeof a === 'number' && typeof b === 'number' ? Math.round(lerpN(a, b, t)) : t < .5 ? a : b; }
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t; if (a && b && a.s !== undefined && b.s !== undefined) return lerpC(a, b, t);
  if ((typeof a === 'number' || a instanceof L) && (typeof b === 'number' || b instanceof L)) return lerpL(a, b, t); return t < .5 ? a : b;
}
const TRANSALL = PN.filter(p => !/^(transition|animation|content|display|position|cursor|font-family|will-change|touch-action|user-select|pointer-events)/.test(p.n) && p.n.indexOf('-layers') < 0).map(p => p.k);
const longs = new Map();   // transition property name -> computed keys
const keysOf = n => { let r = longs.get(n); if (!r) { r = n === 'all' ? TRANSALL : P[n] ? [P[n].k] : SH[n] ? [...new Set(expand(n, n === 'background' ? 'none' : '0').map(x => x[0].k))] : ALIAS[n] ? keysOf(ALIAS[n]) : []; longs.set(n, r); } return r; };
const slotOf = pe => pe || 'el';
function animList(st) { if (!st) return null; let l = st.animation; if (!l) { if (!st.animationName || st.animationName[0] === 'none') return null; l = st.animationName.map(n => ({ name: n, dur: 0, delay: 0, ease: 'ease', n: 1, dir: 'normal', fill: 'none', play: 'running' })); } const o = (k, f) => { const v = st[k]; if (v) l = l.map((a, i) => Object.assign({}, a, { [f]: v[i % v.length] })); }; o('animationName', 'name'); o('animationDuration', 'dur'); o('animationDelay', 'delay'); o('animationTimingFunction', 'ease'); o('animationIterationCount', 'n'); o('animationFillMode', 'fill'); o('animationDirection', 'dir'); o('animationPlayState', 'play'); l = l.filter(a => a.name !== 'none' && doc._kf.has(a.name)); return l.length ? l : null; }
function animTriggers(el, pe, old, st) {
  const want = animList(st), A = el._anim, cur = A && A[slotOf(pe)]; if (!want && !cur && !(old && st && st.transition)) return; const now = doc._now; let s = cur || { a: [], t: new Map() };
  const was = s.a; s.a = (want || []).map(w => { const k = was.find(x => x.name === w.name && !x.used); if (k) { k.used = 1; return Object.assign(k, w); } return Object.assign({ t0: now, used: 1, done: false }, w); }); for (const x of s.a) x.used = 0;
  if (old && st && st.transition && old.display !== 'none' && !NVUI.noTransitions) {
    const shown = el[pe === 'before' ? '_asb' : pe === 'after' ? '_asa' : '_as'] || old; let tl = st.transition; if (st.transitionDuration) tl = tl.map((t, i) => Object.assign({}, t, { dur: st.transitionDuration[i % st.transitionDuration.length] }));
    for (const t of tl) { if (t.dur + t.delay <= 0) continue; for (const k of keysOf(t.p)) { if (eq(old[k], st[k])) continue; const run = s.t.get(k); if (run && eq(run.to, st[k])) continue; const from = run ? interp(k, run.from, run.to, run.v || 0) : shown[k]; if (eq(from, st[k])) { s.t.delete(k); continue; } if ((from === 'auto') !== (st[k] === 'auto')) continue; s.t.set(k, { from, to: st[k], t0: now, dur: t.dur, delay: t.delay, ease: t.ease, v: 0 }); } }
  }
  s.t.forEach((v, k) => { if (!st || !eq(v.to, st[k])) s.t.delete(k); });
  if (s.a.length || s.t.size) { (el._anim || (el._anim = {}))[slotOf(pe)] = s; doc._anims.add(el); wake(); } else if (cur) { delete A[slotOf(pe)]; if (!Object.keys(A).length) { el._anim = null; doc._anims.delete(el); } }
}
function stopAnims(el) { el._anim = null; el._as = el._asb = el._asa = null; doc._anims.delete(el); }
function frames(st, name) {   // computed keyframes for a style: Map(key -> [[offset, value, easing]])
  const M = st._kf || (st._kf = new Map()); let r = M.get(name); if (r) return r; r = new Map(); const cx = Object.assign({}, st._cx || NOCX, { color: st.color, fs: st.fontSize });
  for (const f of doc._kf.get(name)) { let ez = null; for (const d of f.d) if (d.n === 'animation-timing-function') ez = d.v; for (const d of f.d) { if (d.x || d.n === 'animation-timing-function') continue; const v = subst(d.v, st.vars || {}, 0); if (v === null) continue; for (const [p, t] of expand(d.n, v)) { if (t === '@') continue; let c; try { c = t === 'inherit' ? st[p.k] : p.c(t, cx); } catch (e) { continue; } if (c === undefined) continue; let l = r.get(p.k); if (!l) r.set(p.k, l = []); if (l.length && l[l.length - 1][0] === f.o) l.pop(); l.push([f.o, c, ez]); } } }
  M.set(name, r); return r;
}
const LAYK = new Set(LAYOUTP); const LAYSET = { has: k => LAYK.has(k) };
function animate(el, pe, quiet) {   // recompute the animated style of one element (or pseudo element); returns true while something still runs
  const s = el._anim && el._anim[slotOf(pe)], base = pe === 'before' ? el._csb : pe === 'after' ? el._csa : el._cs, slot = pe === 'before' ? '_asb' : pe === 'after' ? '_asa' : '_as'; if (!s || !base) { el[slot] = null; return false; }
  const now = doc._now, out = { ...base }; out._anon = null; out._font = null; out._kf = null; let run = false, any = false; s.lay = false; s.inh = false; const frz = NVUI.freeze;
  for (const a of s.a) {
    let t = now - a.t0 - a.delay; const total = a.dur * a.n; if (a.play === 'paused') t = -a.delay; if (frz) t = a.n === Infinity ? (NVUI.freezeAt || 0) - a.delay : 1e9; let p;
    if (t < 0) { if (!frz) run = true; if (a.fill !== 'backwards' && a.fill !== 'both') continue; p = 0; } else if (t >= total) { if (!a.done && !frz) { a.done = true; const nm = a.name; later(() => fire(el, Object.assign(new NVEvent('animationend', { bubbles: true }), { animationName: nm }))); } if (a.fill !== 'forwards' && a.fill !== 'both') continue; p = a.n === Infinity ? 0 : a.n; } else { if (!frz && a.play !== 'paused') run = true; p = a.dur ? t / a.dur : a.n; }
    let it = Math.floor(p), f = p - it; if (p >= a.n && p > 0) { it = Math.ceil(a.n) - 1; f = p - it; } if (a.dir === 'reverse' || (a.dir === 'alternate' && it % 2) || (a.dir === 'alternate-reverse' && !(it % 2))) f = 1 - f; const kf = frames(base, a.name); any = true;
    kf.forEach((l, k) => { let i = 0; while (i < l.length && l[i][0] <= f) i++; const lo = i > 0 ? l[i - 1] : [0, base[k], null], hi = i < l.length ? l[i] : l[l.length - 1][0] < 1 ? [1, base[k], null] : l[l.length - 1], w = hi[0] - lo[0], u = w > 0 ? (f - lo[0]) / w : 1; out[k] = interp(k, lo[1], hi[1], w > 0 ? easing(lo[2] || a.ease)(u) : 1); if (LAYSET.has(k)) s.lay = true; if (INHK.has(k)) s.inh = true; });
  }
  s.t.forEach((t, k) => { const u = (now - t.t0 - t.delay) / t.dur; if (u >= 1 || frz) { s.t.delete(k); return; } run = true; any = true; t.v = u <= 0 ? 0 : easing(t.ease)(u); out[k] = interp(k, t.from, t.to, t.v); if (LAYSET.has(k)) s.lay = true; if (INHK.has(k)) s.inh = true; });
  if (any && (out.overflowX !== base.overflowX || out.backgroundPosition !== base.backgroundPosition)) fixup(out); if (any) { const was = el[slot]; if (was && was._base === base) { let same = true; for (const a of s.a) frames(base, a.name).forEach((l, k) => { if (same && !eq(was[k], out[k])) same = false; }); if (same && (s.t.size || was._tn)) same = false; if (!same) el[slot] = out; } else el[slot] = out; out._base = base; out._tn = s.t.size; } else el[slot] = null; if (!run && !s.a.length && !s.t.size) { delete el._anim[slotOf(pe)]; if (!Object.keys(el._anim).length) el._anim = null; } void quiet; return run;
}
function stepAnims() {   // once per frame
  for (const el of [...doc._anims]) {
    if (!el._anim || !el._cs || !el.isConnected) { doc._anims.delete(el); continue; } let run = false;
    for (const pe of ['', 'before', 'after']) { const sl = slotOf(pe); if (!el._anim || !el._anim[sl]) continue; const slot = pe === 'before' ? '_asb' : pe === 'after' ? '_asa' : '_as', base = pe === 'before' ? el._csb : pe === 'after' ? el._csa : el._cs, prev = el[slot] || base, S = el._anim[sl], lay0 = S.lay, inh0 = S.inh; if (animate(el, pe)) run = true; const now = el[slot] || base; if (prev === now || !now) continue; const lay = lay0 || S.lay, inh = inh0 || S.inh;
      if (pe === '') { styleChanged(el, prev, now, lay ? undefined : 0); if (inh && !inhEq(prev, now)) for (const c of el._c) if (c.nodeType === 1) markStyle(c, 1); } else { const b = el[pe === 'before' ? '_bb' : '_ba']; if (!b) { markTree(el); continue; } damageBox(b); if (lay && layoutDiff(prev, now)) markTree(el); else { restBox(b, now); invVis(b); if (scBits(prev) !== scBits(now)) doc._order = true; } damageBox(b); } }
    if (!run) { doc._anims.delete(el); }
  }
}
function scriptAnim(el, frs, o) { const r = { finished: Promise.resolve(), cancel() { }, finish() { }, pause() { }, play() { }, onfinish: null }; void el; void frs; void o; later(() => { if (r.onfinish) r.onfinish(); }); return r; }   // element.animate is not used by the game

/* ===== 30-events.js ===== */
/* ---- events ---- */
class NVEventTarget {
  addEventListener(type, fn, o) {
    if (!fn) return; const cap = o === true || !!(o && o.capture), M = this._ev || (this._ev = new Map()); let l = M.get(type); if (!l) M.set(type, l = []);
    if (l.some(x => x.fn === fn && x.cap === cap)) return; const e = { fn, cap, once: !!(o && o.once), dead: false }; l.push(e);
    if (o && o.signal) o.signal.addEventListener('abort', () => this.removeEventListener(type, fn, cap));
  }
  removeEventListener(type, fn, o) { const cap = o === true || !!(o && o.capture), l = this._ev && this._ev.get(type); if (!l) return; const i = l.findIndex(x => x.fn === fn && x.cap === cap); if (i >= 0) { l[i].dead = true; this._ev.set(type, l.filter((x, k) => k !== i)); } }
  dispatchEvent(e) { return fire(this, e); }
}
class NVEvent {
  constructor(type, o) { this.type = type; o = o || {}; this.bubbles = !!o.bubbles; this.cancelable = !!o.cancelable; this.composed = !!o.composed; this.detail = o.detail !== undefined ? o.detail : 0; this.defaultPrevented = false; this.isTrusted = false; this.target = this.currentTarget = null; this.eventPhase = 0; this.timeStamp = nowMs(); this._stop = 0; }
  preventDefault() { if (this.cancelable) this.defaultPrevented = true; } stopPropagation() { this._stop = Math.max(this._stop, 1); } stopImmediatePropagation() { this._stop = 2; }
  composedPath() { return this._path || []; } get srcElement() { return this.target; } get returnValue() { return !this.defaultPrevented; }
}
const evClass = (Base, props, name) => { const C = class extends Base { constructor(type, o) { super(type, o); o = o || {}; for (const k in props) this[k] = o[k] !== undefined ? o[k] : props[k]; } }; Object.defineProperty(C, 'name', { value: name }); return C; };
const NVCustomEvent = evClass(NVEvent, { detail: null }, 'CustomEvent'), NVUIEvent = evClass(NVEvent, { view: null }, 'UIEvent');
const MODS = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };
const NVMouseEvent = evClass(NVUIEvent, Object.assign({ clientX: 0, clientY: 0, screenX: 0, screenY: 0, pageX: 0, pageY: 0, offsetX: 0, offsetY: 0, movementX: 0, movementY: 0, button: 0, buttons: 0, relatedTarget: null }, MODS), 'MouseEvent');
const NVPointerEvent = evClass(NVMouseEvent, { pointerId: 1, pointerType: 'mouse', isPrimary: true, pressure: 0, width: 1, height: 1, tiltX: 0, tiltY: 0 }, 'PointerEvent');
const NVWheelEvent = evClass(NVMouseEvent, { deltaX: 0, deltaY: 0, deltaZ: 0, deltaMode: 0 }, 'WheelEvent');
const NVKeyboardEvent = evClass(NVUIEvent, Object.assign({ key: '', code: '', repeat: false, location: 0, isComposing: false, keyCode: 0, which: 0 }, MODS), 'KeyboardEvent');
NVKeyboardEvent.prototype.getModifierState = function (k) { return !!this[k.toLowerCase() + 'Key']; };
const NVInputEvent = evClass(NVUIEvent, { data: null, inputType: '' }, 'InputEvent'), NVFocusEvent = evClass(NVUIEvent, { relatedTarget: null }, 'FocusEvent'), NVTouchEvent = evClass(NVUIEvent, Object.assign({ touches: [], targetTouches: [], changedTouches: [] }, MODS), 'TouchEvent');

function call(t, e, cap, atTarget) {
  const l = t._ev && t._ev.get(e.type); e.currentTarget = t;
  if (l) for (const x of l) { if (x.dead || (x.cap !== cap && !atTarget) || (atTarget && x.cap !== cap)) continue; if (x.once) t.removeEventListener(e.type, x.fn, x.cap); try { typeof x.fn === 'function' ? x.fn.call(t, e) : x.fn.handleEvent(e); } catch (err) { reportError(err); } if (e._stop === 2) return; }
  if (!cap) { const h = t['on' + e.type]; if (typeof h === 'function') { try { if (h.call(t, e) === false) e.preventDefault(); } catch (err) { reportError(err); } } }
}
function reportError(err) { if (NVUI.onError) NVUI.onError(err); else if (typeof console !== 'undefined') console.error(err && err.stack || err); }
function fire(target, e) {
  e.target = target; const path = []; let n = target; while (n) { path.push(n); n = n.parentNode || (n.nodeType === 9 ? n.defaultView : null); } e._path = path;
  if (path[path.length - 1] !== win && target.nodeType === undefined && target !== win) path.length = 1;
  for (let i = path.length - 1; i > 0 && !e._stop; i--) { e.eventPhase = 1; call(path[i], e, true, false); }
  if (!e._stop) { e.eventPhase = 2; call(target, e, true, true); if (e._stop < 2) call(target, e, false, true); }
  if (e.bubbles) for (let i = 1; i < path.length && !e._stop; i++) { e.eventPhase = 3; call(path[i], e, false, false); }
  e.eventPhase = 0; e.currentTarget = null; return !e.defaultPrevented;
}

/* ===== 31-dom.js ===== */
/* ---- DOM ---- */
let win = null, doc = null;
const VOID = new Set(['AREA', 'BASE', 'BR', 'COL', 'EMBED', 'HR', 'IMG', 'INPUT', 'LINK', 'META', 'SOURCE', 'TRACK', 'WBR']), RAWT = new Set(['SCRIPT', 'STYLE']);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', mdash: '—', ndash: '–', hellip: '…', middot: '·', times: '×', copy: '©', rarr: '→', larr: '←', bull: '•', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', deg: '°', check: '✓' };
const unent = s => s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, (m, k) => k[0] === '#' ? String.fromCodePoint(k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : +k.slice(1)) : ENT[k] !== undefined ? ENT[k] : m);
const escT = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;'), escA = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

class NVNode extends NVEventTarget {
  constructor(d, type) { super(); this.ownerDocument = d; this.nodeType = type; this.parentNode = null; this._c = EMPTY; }
  get childNodes() { return this._c; } get firstChild() { return this._c[0] || null; } get lastChild() { return this._c[this._c.length - 1] || null; }
  get parentElement() { const p = this.parentNode; return p && p.nodeType === 1 ? p : null; }
  get nextSibling() { const l = this.parentNode && this.parentNode._c; return l && l[l.indexOf(this) + 1] || null; } get previousSibling() { const l = this.parentNode && this.parentNode._c; return l && l[l.indexOf(this) - 1] || null; }
  get nextElementSibling() { let n = this.nextSibling; while (n && n.nodeType !== 1) n = n.nextSibling; return n; }
  get previousElementSibling() { const l = this.parentNode && this.parentNode._c; if (!l) return null; for (let i = l.indexOf(this) - 1; i >= 0; i--) if (l[i].nodeType === 1) return l[i]; return null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.nodeType === 9; }
  getRootNode() { let n = this; while (n.parentNode) n = n.parentNode; return n; }
  hasChildNodes() { return this._c.length > 0; }
  contains(n) { while (n) { if (n === this) return true; n = n.parentNode; } return false; }
  compareDocumentPosition(o) { if (o === this) return 0; if (this.contains(o)) return 20; if (o.contains(this)) return 10; const p = n => { const r = []; while (n) { r.unshift(n); n = n.parentNode; } return r; }, a = p(this), b = p(o); let i = 0; while (a[i] === b[i]) i++; return a[i - 1]._c.indexOf(a[i]) < a[i - 1]._c.indexOf(b[i]) ? 4 : 2; }
  insertBefore(n, ref) {
    if (n.nodeType === 11) { const l = n._c.slice(); for (const x of l) this.insertBefore(x, ref); return n; }
    if (n.parentNode) n.parentNode._detach(n); if (this._c === EMPTY) this._c = [];
    const i = ref ? this._c.indexOf(ref) : -1; if (i < 0) this._c.push(n); else this._c.splice(i, 0, n);
    n.parentNode = this; inserted(this, n); return n;
  }
  appendChild(n) { return this.insertBefore(n, null); }
  removeChild(n) { if (n.parentNode === this) this._detach(n); return n; }
  replaceChild(n, o) { this.insertBefore(n, o); this._detach(o); return o; }
  _detach(n) { const i = this._c.indexOf(n); if (i < 0) return; this._c.splice(i, 1); removed(this, n, i); n.parentNode = null; }
  remove() { if (this.parentNode) this.parentNode._detach(this); }
  replaceWith(...a) { const p = this.parentNode; if (!p) return; for (const x of a) p.insertBefore(typeof x === 'string' ? new NVText(this.ownerDocument, x) : x, this); p._detach(this); }
  before(...a) { for (const x of a) this.parentNode.insertBefore(typeof x === 'string' ? new NVText(this.ownerDocument, x) : x, this); } after(...a) { const r = this.nextSibling; for (const x of a) this.parentNode.insertBefore(typeof x === 'string' ? new NVText(this.ownerDocument, x) : x, r); }
  get textContent() { let s = ''; for (const c of this._c) if (c.nodeType !== 8) s += c.textContent; return s; }
  set textContent(v) {
    v = v === null || v === undefined ? '' : String(v); const c = this._c;
    if (c.length === 1 && c[0].nodeType === 3 && v !== '') { if (c[0]._d === v && !doc._obs.length) return; if (!doc._obs.length) { c[0]._set(v); return; } }   // the HUD rewrites the same text every frame
    if (c.length === 0 && v === '') return; this._clear(); if (v !== '') this.appendChild(new NVText(this.ownerDocument, v));
  }
  _clear() { const l = this._c; if (!l.length) return; this._c = []; for (let i = l.length - 1; i >= 0; i--) { removed(this, l[i], i); l[i].parentNode = null; } }
  append(...a) { for (const x of a) this.appendChild(x && x.nodeType ? x : new NVText(this.ownerDocument, String(x))); } prepend(...a) { const f = this.firstChild; for (const x of a) this.insertBefore(x && x.nodeType ? x : new NVText(this.ownerDocument, String(x)), f); }
  replaceChildren(...a) { this._clear(); this.append(...a); }
  normalize() { }
  get children() { return this._c.filter(x => x.nodeType === 1); } get childElementCount() { let k = 0; for (const x of this._c) if (x.nodeType === 1) k++; return k; }
  get firstElementChild() { for (const x of this._c) if (x.nodeType === 1) return x; return null; } get lastElementChild() { for (let i = this._c.length - 1; i >= 0; i--) if (this._c[i].nodeType === 1) return this._c[i]; return null; }
  querySelector(s) {
    const m = /^#([\w-]+)$/.exec(s); if (m && this.nodeType === 9) return this.getElementById(m[1]);
    const l = parseList(s); pseudo.scope = this; const t = trackDeps; trackDeps = false; try { return walkFind(this, l); } finally { trackDeps = t; }
  }
  querySelectorAll(s) { const l = parseList(s), out = []; pseudo.scope = this; const t = trackDeps; trackDeps = false; try { walkAll(this, l, out); } finally { trackDeps = t; } out.item = i => out[i] || null; return out; }
  getElementsByTagName(t) { return this.querySelectorAll(t); } getElementsByClassName(c) { return this.querySelectorAll(c.trim().split(/\s+/).map(x => '.' + x).join('')); }
}
const EMPTY = Object.freeze([]);
const hit = (el, l) => { for (const s of l) if (!s.pe && matchComplex(el, s)) return true; return false; };
function walkFind(n, l) { for (const c of n._c) { if (c.nodeType !== 1) continue; if (hit(c, l)) return c; if (c._c.length) { const r = walkFind(c, l); if (r) return r; } } return null; }
function walkAll(n, l, out) { for (const c of n._c) { if (c.nodeType !== 1) continue; if (hit(c, l)) out.push(c); if (c._c.length) walkAll(c, l, out); } }
Object.assign(NVNode, { ELEMENT_NODE: 1, TEXT_NODE: 3, COMMENT_NODE: 8, DOCUMENT_NODE: 9, DOCUMENT_FRAGMENT_NODE: 11 });

class NVText extends NVNode {
  constructor(d, s) { super(d, 3); this._d = s; } get nodeName() { return '#text'; } get data() { return this._d; } set data(v) { this._set(String(v)); } get nodeValue() { return this._d; } set nodeValue(v) { this._set(String(v)); } get textContent() { return this._d; } set textContent(v) { this._set(String(v)); } get length() { return this._d.length; }
  _set(v) { if (v === this._d) return; const was = this._d; this._d = v; this._seg = null; const p = this.parentNode; if (p) { if (p._emptyDep && !was !== !v) markStyle(p, 2); markTree(p); } if (doc._obs.length) note({ type: 'characterData', target: this, addedNodes: [], removedNodes: [], oldValue: was }); }
  cloneNode() { return new NVText(this.ownerDocument, this._d); }
}
class NVComment extends NVNode { constructor(d, s) { super(d, 8); this._d = s; } get nodeName() { return '#comment'; } get data() { return this._d; } get textContent() { return this._d; } cloneNode() { return new NVComment(this.ownerDocument, this._d); } }
class NVFragment extends NVNode { constructor(d) { super(d, 11); } get nodeName() { return '#document-fragment'; } }

/* what a tree change dirties */
function inserted(p, n) {   // markStyle stops at an element that is already marked, because its ancestors have been told; these ancestors are new (a fresh element is born marked, others were marked while detached or hidden)
  if (n.nodeType === 1) { indexIds(n, true); n._rs = 0; markStyle(n, 2); if (n._t === 'style' || n._t === 'link') doc._sheets = null; } else if (n.nodeType === 3 && n._t === undefined && p._t === 'style') doc._sheets = null;
  siblings(p, n); markTree(p); if (doc._obs.length) note({ type: 'childList', target: p, addedNodes: [n], removedNodes: [] });
}
function removed(p, n) { if (n.nodeType === 1) { indexIds(n, false); if (doc._focus && n.contains(doc._focus)) doc._focus = null; if (doc._hoverEl && n.contains(doc._hoverEl)) doc._hoverEl = p.nodeType === 1 ? p : null; if (n._t === 'style') doc._sheets = null; dropBoxes(n); } siblings(p, n); markTree(p); if (doc._obs.length) note({ type: 'childList', target: p, addedNodes: [], removedNodes: [n] }); }
function siblings(p, n) { if (p.nodeType !== 1) return; if (p._emptyDep) markStyle(p, 2); if (n.nodeType === 1 && (p._structDep || p._sibDep)) for (const c of p._c) if (c.nodeType === 1 && c !== n) markStyle(c, 2); }
function indexIds(n, on) { if (n._id) { const M = doc._ids; if (on) M.set(n._id, n); else if (M.get(n._id) === n) M.delete(n._id); } for (const c of n._c) if (c.nodeType === 1) indexIds(c, on); }
function markStyle(el, lvl) { if (el.nodeType !== 1) return; el._rf = true; if (el._rs >= lvl) return; el._rs = lvl; doc._dirtyS = true; for (let p = el.parentNode; p && p.nodeType === 1 && !p._rsd; p = p.parentNode) p._rsd = true; wake(); }
function markTree(el) { if (el.nodeType !== 1 || el._bd) return; el._bd = true; doc._dirtyT.push(el); wake(); }

class ClassList {
  constructor(el) { this._e = el; } get length() { return this._e._cls.size; } contains(c) { return this._e._cls.has(c); } item(i) { return [...this._e._cls][i] || null; } [Symbol.iterator]() { return this._e._cls[Symbol.iterator](); } forEach(f) { this._e._cls.forEach(f); }
  add(...a) { const s = this._e._cls; for (const c of a) if (c && !s.has(c)) { s.add(c); classChanged(this._e, c); } } remove(...a) { const s = this._e._cls; for (const c of a) if (s.delete(c)) classChanged(this._e, c); }
  toggle(c, f) { const h = this._e._cls.has(c); if (f === undefined) f = !h; if (f && !h) this.add(c); else if (!f && h) this.remove(c); return !!f; } replace(a, b) { if (!this.contains(a)) return false; this.remove(a); this.add(b); return true; } get value() { return this._e.className; } toString() { return this._e.className; }
}
function classChanged(el, c) { el._at.set('class', null); invalidate(el, '.' + c); }
function invalidate(el, feat) {   // restyle what a selector feature can reach
  const m = doc._inv.get(feat); if (!m) return; if (m & DEP.DESC) markStyle(el, 2); else if (m & DEP.SELF) markStyle(el, 1);
  if (m & DEP.SIB && el.parentNode && el.parentNode._sibDep) for (let n = el.nextElementSibling; n; n = n.nextElementSibling) markStyle(n, 2);
}

/* inline style */
class CSSStyle {
  constructor(el) { Object.defineProperty(this, '_e', { value: el }); Object.defineProperty(this, '_m', { value: new Map() }); }
  getPropertyValue(n) { const v = this._m.get(ALIAS[n] || n); return v ? v[0] : ''; } getPropertyPriority(n) { const v = this._m.get(n); return v && v[1] ? 'important' : ''; }
  setProperty(n, v, w) { n = ALIAS[n] || n; if (v === null || v === undefined || v === '') return this.removeProperty(n); v = String(v).trim(); w = w === 'important'; const o = this._m.get(n); if (o && o[0] === v && o[1] === w) return; if (!n.startsWith('--') && !validInline(n, v)) return; if (o) this._m.delete(n); this._m.set(n, [v, w]); styled(this._e, n); }
  removeProperty(n) { n = ALIAS[n] || n; const o = this._m.get(n); if (SH[n] && !o) { let any = false; for (const [k] of this._m) if (k.startsWith(n + '-') || expand(n, '0').some(x => x[0].n === k)) { this._m.delete(k); any = true; } if (any) styled(this._e, n); return ''; } if (!o) return ''; this._m.delete(n); styled(this._e, n); return o[0]; }
  get cssText() { let s = ''; this._m.forEach((v, k) => { s += (s ? ' ' : '') + k + ': ' + v[0] + (v[1] ? ' !important' : '') + ';'; }); return s; }
  set cssText(t) { this._m.clear(); for (const d of parseDecls(String(t))) this._m.set(ALIAS[d.n] || d.n, [d.v, d.w]); styled(this._e, null); }
  get length() { return this._m.size; } item(i) { return [...this._m.keys()][i] || ''; }
}
const validInline = (n, v) => { if (v.indexOf('var(') >= 0) return true; if (/NaN|undefined/.test(v)) return false; const p = P[n]; if (!p || !p.l) return true; if (/^(width|height|top|left|right|bottom|margin|padding|min-|max-)/.test(n)) { const u = unitOf(v); if (u && !u.u && u.n !== 0) return false; } return true; };
function styled(el, n) { el._inl = null; el._at.set('style', null); const p = n && P[n]; if (n && !p && !SH[n] && !n.startsWith('--')) return; const rf = el._rf; markStyle(el, 1); el._rf = rf || !p; if (p) (el._ic || (el._ic = [])).push(n); }
{ const names = new Set([...Object.keys(P), ...Object.keys(SH), ...Object.keys(ALIAS)]); for (const n of names) { if (n.indexOf('-layers') > 0) continue; const d = { get() { return this.getPropertyValue(n); }, set(v) { this.setProperty(n, v); }, configurable: true, enumerable: false }; const k = n[0] === '-' ? n.slice(1).replace(/-([a-z])/g, (m, c) => c.toUpperCase()) : n.replace(/-([a-z])/g, (m, c) => c.toUpperCase()); Object.defineProperty(CSSStyle.prototype, k, d); if (n[0] === '-') Object.defineProperty(CSSStyle.prototype, k[0].toUpperCase() + k.slice(1), d); if (n !== k) Object.defineProperty(CSSStyle.prototype, n, d); }
  Object.defineProperty(CSSStyle.prototype, 'cssFloat', { get() { return this.getPropertyValue('float'); }, set(v) { this.setProperty('float', v); } }); }

class NVElement extends NVNode {
  constructor(d, tag, ns) {
    super(d, 1); this._t = tag; this._tu = tag.toUpperCase(); this._ns = ns || null; this._at = new Map(); this._cls = new Set(); this._id = ''; this._rs = 2; this._rf = true; this._ic = null; this._rsd = false; this._bd = false; this._cs = null; this._box = null; this._inl = null; this._st = null; this._hover = false; this._active = false; this._sl = 0; this._stp = 0;
  }
  get nodeName() { return this._ns ? this._t : this._tu; } get tagName() { return this._ns ? this._t : this._tu; } get localName() { return this._t; } get namespaceURI() { return this._ns || 'http://www.w3.org/1999/xhtml'; }
  get id() { return this._id; } set id(v) { this.setAttribute('id', v); }
  get className() { return this._ns ? { baseVal: [...this._cls].join(' ') } : this.getAttribute('class') || ''; } set className(v) { this.setAttribute('class', v); }
  get classList() { return this._cl || (this._cl = new ClassList(this)); }
  get style() { return this._st || (this._st = new CSSStyle(this)); } set style(v) { this.style.cssText = v; }
  get dataset() { if (this._ds) return this._ds; const el = this, a = k => 'data-' + String(k).replace(/[A-Z]/g, m => '-' + m.toLowerCase()); return this._ds = new Proxy({}, { get: (o, k) => { if (typeof k !== 'string') return undefined; const v = el.getAttribute(a(k)); return v === null ? undefined : v; }, set: (o, k, v) => { el.setAttribute(a(k), v); return true; }, has: (o, k) => typeof k === 'string' && el.hasAttribute(a(k)), deleteProperty: (o, k) => { el.removeAttribute(a(k)); return true; }, ownKeys: () => [...el._at.keys()].filter(k => k.startsWith('data-')).map(k => k.slice(5).replace(/-([a-z])/g, (m, c) => c.toUpperCase())), getOwnPropertyDescriptor: (o, k) => ({ enumerable: true, configurable: true, value: this._ds[k] }) }); }
  getAttribute(n) { let v = this._at.get(n); if (v === undefined) { v = this._at.get(n.toLowerCase()); if (v === undefined) return null; } if (v === null) { if (n === 'class') { v = [...this._cls].join(' '); this._at.set('class', v); } else if (n === 'style') { v = this._st ? this._st.cssText : ''; this._at.set('style', v); } } return v; }
  setAttribute(n, v) {
    v = String(v); if (!this._ns) n = n.toLowerCase();
    if (n === 'class') { const nx = new Set(v.split(/\s+/).filter(Boolean)), was = this._cls; this._cls = nx; this._at.set('class', v); was.forEach(c => { if (!nx.has(c)) invalidate(this, '.' + c); }); nx.forEach(c => { if (!was.has(c)) invalidate(this, '.' + c); }); return; }
    if (n === 'style') { this._at.set('style', v); this.style.cssText = v; return; }
    const was = this._at.get(n); if (was === v) return; this._at.set(n, v);
    if (n === 'id') { if (this._id && doc._ids.get(this._id) === this) doc._ids.delete(this._id); this._id = v; if (this.isConnected) doc._ids.set(v, this); if (was !== undefined) invalidate(this, '#' + was); invalidate(this, '#' + v); }
    else { invalidate(this, '[' + n); if (n === 'disabled') invalidate(this, ':disabled'); this._attr(n, v); if (n === 'lang' && this === doc.documentElement) restyleAll(); }
    if (doc._obs.length) note({ type: 'attributes', target: this, attributeName: n, addedNodes: [], removedNodes: [] });
  }
  setAttributeNS(ns, n, v) { this.setAttribute(n, v); } removeAttribute(n) { if (!this._ns) n = n.toLowerCase(); if (n === 'class') { this.setAttribute('class', ''); this._at.delete('class'); return; } if (n === 'style') { this.style.cssText = ''; this._at.delete('style'); return; } if (!this._at.has(n)) return; this._at.delete(n); if (n === 'id') { doc._ids.delete(this._id); this._id = ''; } invalidate(this, '[' + n); this._attr(n, null); }
  hasAttribute(n) { return this._at.has(this._ns ? n : n.toLowerCase()); } toggleAttribute(n, f) { const h = this.hasAttribute(n); if (f === undefined) f = !h; if (f) this.setAttribute(n, ''); else this.removeAttribute(n); return f; } get attributes() { return [...this._at.keys()].map(k => ({ name: k, value: this.getAttribute(k) })); } getAttributeNames() { return [...this._at.keys()]; }
  _attr(n) { if (this._ns) damageEl(this); else if (n === 'open' || n === 'width' || n === 'height' || n === 'placeholder' || n === 'rows') markTree(this); else if (n === 'hidden') markStyle(this, 1); }
  matches(s) { const t = trackDeps; trackDeps = false; try { pseudo.scope = this; return hit(this, parseList(s)); } finally { trackDeps = t; } } closest(s) { const l = parseList(s), t = trackDeps; trackDeps = false; try { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (hit(n, l)) return n; return null; } finally { trackDeps = t; } }
  get innerHTML() { return this._c.map(ser).join(''); } set innerHTML(h) { h = h === null || h === undefined ? '' : String(h); this._clear(); if (h) for (const n of parseHTML(h, this.ownerDocument, this)) this.appendChild(n); }
  get outerHTML() { return ser(this); } set outerHTML(h) { this.replaceWith(...parseHTML(String(h), this.ownerDocument, this.parentNode)); }
  insertAdjacentHTML(w, h) { const ns = parseHTML(String(h), this.ownerDocument, this); if (w === 'beforeend') for (const n of ns) this.appendChild(n); else if (w === 'afterbegin') { const f = this.firstChild; for (const n of ns) this.insertBefore(n, f); } else if (w === 'beforebegin') for (const n of ns) this.parentNode.insertBefore(n, this); else { const r = this.nextSibling; for (const n of ns) this.parentNode.insertBefore(n, r); } }
  insertAdjacentElement(w, n) { if (w === 'beforeend') this.appendChild(n); else if (w === 'afterbegin') this.insertBefore(n, this.firstChild); else if (w === 'beforebegin') this.parentNode.insertBefore(n, this); else this.parentNode.insertBefore(n, this.nextSibling); return n; }
  get innerText() { return this.textContent; } set innerText(v) { this.textContent = v; }
  cloneNode(deep) { const e = this.ownerDocument._make(this._t, this._ns); this._at.forEach((v, k) => e.setAttribute(k, this.getAttribute(k))); if (deep) for (const c of this._c) e.appendChild(c.cloneNode(true)); return e; }
  get title() { return this.getAttribute('title') || ''; } set title(v) { this.setAttribute('title', v); } get hidden() { return this.hasAttribute('hidden'); } set hidden(v) { this.toggleAttribute('hidden', !!v); } get tabIndex() { const v = this.getAttribute('tabindex'); return v === null ? (/^(BUTTON|INPUT|SELECT|TEXTAREA|A)$/.test(this._tu) ? 0 : -1) : +v; } set tabIndex(v) { this.setAttribute('tabindex', v); } get lang() { return this.getAttribute('lang') || ''; } set lang(v) { this.setAttribute('lang', v); }
  click() { if (this.hasAttribute('disabled') && /^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(this._tu)) return; const e = new NVPointerEvent('click', { bubbles: true, cancelable: true, detail: 1, pointerType: '' }); activate(this, e); }
  focus() { focusEl(this); } blur() { if (doc._focus === this) focusEl(null); }
  setPointerCapture(id) { doc._capture.set(id, this); } releasePointerCapture(id) { doc._capture.delete(id); } hasPointerCapture(id) { return doc._capture.get(id) === this; }
  requestPointerLock() { return Promise.reject(new Error('no pointer lock')); } requestFullscreen() { return Promise.resolve(); }
  animate(frames, o) { return scriptAnim(this, frames, o); } getAnimations() { return []; }
  // geometry (CSS pixels, as in a browser)
  getBoundingClientRect() { flush(); return clientRect(this); } getClientRects() { flush(); const r = clientRect(this); return r.width || r.height ? [r] : []; }
  get offsetWidth() { flush(); const b = this._box; return b ? Math.round(b.w / b.z) : 0; } get offsetHeight() { flush(); const b = this._box; return b ? Math.round(b.h / b.z) : 0; }
  get clientWidth() { flush(); const b = this._box; return this === doc.documentElement ? doc.defaultView.innerWidth : b && b.kind !== INLINE ? Math.round((b.w - b.bl - b.br) / b.z) : 0; } get clientHeight() { flush(); const b = this._box; return this === doc.documentElement ? doc.defaultView.innerHeight : b && b.kind !== INLINE ? Math.round((b.h - b.bt - b.bb) / b.z) : 0; }
  get offsetParent() { flush(); const b = this._box; if (!b || b.st.position === 'fixed' || this._t === 'body') return null; for (let p = this.parentNode; p && p.nodeType === 1; p = p.parentNode) if (p._t === 'body' || (p._box && (p._box.st.position !== 'static' || p._box.st.transform))) return p; return null; }
  get offsetLeft() { flush(); const b = this._box, p = this.offsetParent, q = p && p._box; return b ? Math.round((b.ax - (q ? q.ax + q.bl : 0)) / b.z) : 0; } get offsetTop() { flush(); const b = this._box, p = this.offsetParent, q = p && p._box; return b ? Math.round((b.ay - (q ? q.ay + q.bt : 0)) / b.z) : 0; }
  get scrollTop() { flush(); const b = this._box; return b ? b.sy / b.z : 0; } set scrollTop(v) { flush(); const b = this._box; if (b) scrollBox(b, b.sx, v * b.z); }
  get scrollLeft() { flush(); const b = this._box; return b ? b.sx / b.z : 0; } set scrollLeft(v) { flush(); const b = this._box; if (b) scrollBox(b, v * b.z, b.sy); }
  get scrollHeight() { flush(); const b = this._box; return b ? Math.round(Math.max(b.shh || 0, b.h - b.bt - b.bb) / b.z) : 0; } get scrollWidth() { flush(); const b = this._box; return b ? Math.round(Math.max(b.sww || 0, b.w - b.bl - b.br) / b.z) : 0; }
  scrollTo(x, y) { if (typeof x === 'object') { y = x.top; x = x.left; } if (y !== undefined) this.scrollTop = y; if (x !== undefined) this.scrollLeft = x; } scrollBy(x, y) { if (typeof x === 'object') { y = x.top; x = x.left; } if (y) this.scrollTop += y; if (x) this.scrollLeft += x; }
  scrollIntoView(o) { flush(); scrollIntoViewBox(this, o === false ? 'end' : o && o.block || 'start'); }
}
const refl = (C, names, bool) => names.forEach(n => Object.defineProperty(C.prototype, n === 'for' ? 'htmlFor' : n, bool ? { get() { return this.hasAttribute(n); }, set(v) { this.toggleAttribute(n, !!v); }, configurable: true } : { get() { return this.getAttribute(n) || ''; }, set(v) { this.setAttribute(n, v); }, configurable: true }));
class HTMLElement extends NVElement { }
class HTMLButton extends HTMLElement { } refl(HTMLButton, ['name', 'value', 'type']); refl(HTMLButton, ['disabled'], true);
class HTMLAnchor extends HTMLElement { } refl(HTMLAnchor, ['href', 'target', 'download', 'rel']);
class HTMLLabel extends HTMLElement { get control() { const f = this.getAttribute('for'); return f ? doc.getElementById(f) : this.querySelector('input,select,textarea,button'); } } refl(HTMLLabel, ['for']);
class HTMLDetails extends HTMLElement { } refl(HTMLDetails, ['open'], true);
class HTMLOption extends HTMLElement { get value() { const v = this.getAttribute('value'); return v === null ? this.textContent.trim() : v; } set value(v) { this.setAttribute('value', v); } get text() { return this.textContent.trim(); } get selected() { const s = this.closest('select'); return !!s && s.options[s.selectedIndex] === this; } set selected(v) { const s = this.closest('select'); if (s && v) s.selectedIndex = s.options.indexOf(this); } }
class HTMLSelect extends HTMLElement { get options() { return this.querySelectorAll('option'); } get selectedIndex() { if (this._si !== undefined) return this._si; const i = this.options.findIndex(o => o.hasAttribute('selected')); return i < 0 ? 0 : i; } set selectedIndex(v) { this._si = v; markTree(this); } get value() { const o = this.options[this.selectedIndex]; return o ? o.value : ''; } set value(v) { this.selectedIndex = this.options.findIndex(o => o.value === String(v)); } } refl(HTMLSelect, ['name']); refl(HTMLSelect, ['disabled'], true);
class HTMLInput extends HTMLElement {
  get type() { return (this.getAttribute('type') || 'text').toLowerCase(); } set type(v) { this.setAttribute('type', v); markTree(this); }
  get value() { return this._v !== undefined ? this._v : this.getAttribute('value') || (this.type === 'checkbox' ? 'on' : ''); } set value(v) { v = v === null || v === undefined ? '' : String(v); if (this._v === v) return; this._v = v; this._ss = this._se = v.length; damageEl(this); wake(); }
  get checked() { return this._ck !== undefined ? this._ck : this.hasAttribute('checked'); } set checked(v) { v = !!v; if (this.checked === v) return; this._ck = v; invalidate(this, ':checked'); damageEl(this); wake(); }
  get selectionStart() { return this._ss === undefined ? this.value.length : this._ss; } set selectionStart(v) { this._ss = v; damageEl(this); } get selectionEnd() { return this._se === undefined ? this.value.length : this._se; } set selectionEnd(v) { this._se = v; damageEl(this); }
  setSelectionRange(a, b) { this._ss = a; this._se = b; damageEl(this); wake(); } select() { this.setSelectionRange(0, this.value.length); } get valueAsNumber() { return parseFloat(this.value); }
  _attr(n, v) { if (n === 'value' && this._v === undefined) damageEl(this); super._attr(n, v); }
} refl(HTMLInput, ['name', 'placeholder', 'min', 'max', 'step', 'autocomplete']); refl(HTMLInput, ['disabled', 'readonly', 'required', 'autofocus'], true); Object.defineProperty(HTMLInput.prototype, 'maxLength', { get() { const v = this.getAttribute('maxlength'); return v === null ? -1 : +v; }, set(v) { this.setAttribute('maxlength', v); } }); Object.defineProperty(HTMLInput.prototype, 'readOnly', { get() { return this.hasAttribute('readonly'); }, set(v) { this.toggleAttribute('readonly', !!v); } });
class HTMLTextArea extends HTMLInput { get type() { return 'textarea'; } get value() { return this._v !== undefined ? this._v : this.textContent; } set value(v) { super.value = v; } }
class HTMLImage extends HTMLElement {
  get src() { return this.getAttribute('src') || ''; } set src(v) { this.setAttribute('src', v); }
  _attr(n, v) { if (n === 'src' && v) { this.complete = false; host.loadImage(v).then(im => { this._img = im; this.naturalWidth = im.width; this.naturalHeight = im.height; this.complete = true; markTree(this); fire(this, new NVEvent('load')); }, e => { this.complete = true; fire(this, new NVEvent('error')); }); } super._attr(n, v); }
  get width() { return this.hasAttribute('width') ? +this.getAttribute('width') : this.naturalWidth || 0; } set width(v) { this.setAttribute('width', v); } get height() { return this.hasAttribute('height') ? +this.getAttribute('height') : this.naturalHeight || 0; } set height(v) { this.setAttribute('height', v); } decode() { return Promise.resolve(); }
}
class HTMLCanvas extends HTMLElement {
  get width() { return this._w === undefined ? 300 : this._w; } set width(v) { v = Math.max(0, v | 0); this._w = v; this._at.set('width', String(v)); if (this._hc) this._hc.width = v; markTree(this); } get height() { return this._h === undefined ? 150 : this._h; } set height(v) { v = Math.max(0, v | 0); this._h = v; this._at.set('height', String(v)); if (this._hc) this._hc.height = v; markTree(this); }
  _attr(n, v) { if (n === 'width' && v !== null) this.width = v; else if (n === 'height' && v !== null) this.height = v; else super._attr(n, v); }
  get _native() { return this._hc || (this._hc = host.createCanvas(this.width, this.height)); }
  getContext(t, o) { if (t !== '2d') return host.glContext ? host.glContext(this, t, o) : null; if (this._ctx) return this._ctx; const c = this._native.getContext('2d', o); this._ctx = c; try { if (c.canvas !== this) Object.defineProperty(c, 'canvas', { value: this, configurable: true }); } catch (e) { } doc._canv.push(this); return c; }
  toDataURL(...a) { return this._native.toDataURL(...a); } toBlob(cb, ...a) { cb(new NVBlob([this.toDataURL(...a)], { type: a[0] || 'image/png' })); }
}
class SVGElement extends NVElement { }
const TAGS = { BUTTON: HTMLButton, A: HTMLAnchor, LABEL: HTMLLabel, DETAILS: HTMLDetails, OPTION: HTMLOption, SELECT: HTMLSelect, INPUT: HTMLInput, TEXTAREA: HTMLTextArea, IMG: HTMLImage, CANVAS: HTMLCanvas };

class NVDocument extends NVNode {
  constructor() { super(null, 9); this.ownerDocument = null; this._ids = new Map(); this._obs = []; this._inv = new Map(); this._dirtyT = []; this._dirtyS = true; this._focus = null; this._hoverEl = null; this._capture = new Map(); this._canv = []; this._sheets = null; this.readyState = 'loading'; this.hidden = false; this.visibilityState = 'visible'; this.title = ''; this.cookie = ''; this.defaultView = null; this.pointerLockElement = null; this.fullscreenElement = null; this.fonts = { ready: Promise.resolve(), load: () => Promise.resolve([]), check: () => true, add() { } }; this.fullscreenEnabled = false; this.compatMode = 'CSS1Compat'; }
  get nodeName() { return '#document'; } get documentElement() { return this._c.find(x => x.nodeType === 1) || null; } get head() { return this.documentElement && this.documentElement._c.find(x => x._t === 'head') || null; } get body() { return this.documentElement && this.documentElement._c.find(x => x._t === 'body') || null; }
  _make(t, ns) { const u = t.toUpperCase(); return ns ? new SVGElement(this, t, ns) : new (TAGS[u] || HTMLElement)(this, t.toLowerCase()); }
  createElement(t) { return this._make(String(t), null); } createElementNS(ns, t) { return this._make(t, /svg/.test(ns) ? ns : null); } createTextNode(s) { return new NVText(this, String(s)); } createDocumentFragment() { return new NVFragment(this); } createComment(s) { return new NVComment(this, s); } createEvent() { const e = new NVEvent(''); e.initEvent = (t, b, c) => { e.type = t; e.bubbles = b; e.cancelable = c; }; return e; }
  getElementById(id) { return this._ids.get(id) || null; }
  get activeElement() { return this._focus || this.body; } hasFocus() { return true; } exitPointerLock() { } exitFullscreen() { return Promise.resolve(); }
  elementFromPoint(x, y) { flush(); return hitTest(x, y) || this.documentElement; } execCommand() { return false; } get scrollingElement() { return this.documentElement; }
}

/* ---- HTML parsing and serialising ---- */
const TOK = /<!--([\s\S]*?)-->|<!doctype[^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+|\/(?!>)|[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>`]+))?)*)\s*(\/?)>/gi;
const ATT = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/g;
const CLOSE_P = new Set(['P', 'DIV', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TABLE', 'SECTION', 'FORM', 'PRE', 'HR', 'BLOCKQUOTE', 'NAV', 'HEADER', 'FOOTER', 'ARTICLE', 'DETAILS']);
function parseHTML(html, d, ctxEl) {
  const root = new NVFragment(d), st = [root]; let at = 0, m; TOK.lastIndex = 0; let svg = ctxEl && ctxEl._ns ? 1 : 0;
  const top = () => st[st.length - 1], link = (p, n) => { if (p._c === EMPTY) p._c = []; p._c.push(n); n.parentNode = p; };   // building a detached tree needs no invalidation
  const text = s => { if (s) link(top(), new NVText(d, unent(s))); };
  while ((m = TOK.exec(html))) {
    text(html.slice(at, m.index)); at = TOK.lastIndex;
    if (m[1] !== undefined) { link(top(), new NVComment(d, m[1])); continue; }
    if (m[2]) { const t = m[2].toLowerCase(); for (let i = st.length - 1; i > 0; i--) if (st[i]._t.toLowerCase() === t) { while (st.length > i) { if (st.pop()._t === 'svg') svg--; } break; } continue; }
    if (!m[3]) continue;
    const U = m[3].toUpperCase(); if (U === 'SVG') svg++;
    if (!svg) { const T = top()._tu; if (T === 'P' && CLOSE_P.has(U)) st.pop(); else if (U === 'LI' && T === 'LI') st.pop(); else if (U === 'OPTION' && T === 'OPTION') st.pop(); else if ((U === 'TD' || U === 'TH') && (T === 'TD' || T === 'TH')) st.pop(); else if (U === 'TR') { while (/^(TD|TH|TR)$/.test(top()._tu)) st.pop(); if (top()._tu === 'TABLE') { const tb = d._make('tbody'); link(top(), tb); st.push(tb); } } }
    const el = d._make(m[3], svg ? 'http://www.w3.org/2000/svg' : null); if (m[4]) { ATT.lastIndex = 0; let a; while ((a = ATT.exec(m[4]))) { const v = a[2] !== undefined ? a[2] : a[3] !== undefined ? a[3] : a[4]; el.setAttribute(a[1], v === undefined ? '' : unent(v)); } }
    link(top(), el); if (m[5] && svg) { if (U === 'SVG') svg--; continue; } if (VOID.has(U)) continue;
    if (RAWT.has(U) || U === 'TEXTAREA') { const e = html.toLowerCase().indexOf('</' + m[3].toLowerCase(), at), z = e < 0 ? html.length : e; const s = html.slice(at, z); if (s) link(el, new NVText(d, U === 'TEXTAREA' ? unent(s) : s)); at = html.indexOf('>', z) + 1 || html.length; TOK.lastIndex = at; continue; }
    st.push(el);
  }
  text(html.slice(at)); const out = root._c.slice(); for (const n of out) n.parentNode = null; return out;
}
function ser(n) { if (n.nodeType === 3) return n.parentNode && RAWT.has(n.parentNode._tu) ? n._d : escT(n._d); if (n.nodeType === 8) return '<!--' + n._d + '-->'; let s = '<' + n._t; for (const k of n._at.keys()) s += ' ' + k + '="' + escA(n.getAttribute(k) || '') + '"'; s += '>'; if (VOID.has(n._tu) && !n._ns) return s; return s + n._c.map(ser).join('') + '</' + n._t + '>'; }

/* ---- MutationObserver ---- */
let obsQueued = false;
function note(rec) { for (const o of doc._obs) for (const t of o._t) if (t.n === rec.target || (t.o.subtree && t.n.contains(rec.target))) { if (rec.type === 'childList' ? t.o.childList : rec.type === 'characterData' ? t.o.characterData : t.o.attributes) { o._q.push(rec); break; } } if (!obsQueued && doc._obs.some(o => o._q.length)) { obsQueued = true; Promise.resolve().then(deliver); } }
function deliver() { obsQueued = false; for (const o of doc._obs.slice()) { const q = o._q; if (!q.length) continue; o._q = []; try { o._f(q, o); } catch (e) { reportError(e); } } }
class NVMutationObserver { constructor(f) { this._f = f; this._q = []; this._t = []; } observe(n, o) { this._t.push({ n, o }); if (!doc._obs.includes(this)) doc._obs.push(this); } disconnect() { this._t = []; this._q = []; const i = doc._obs.indexOf(this); if (i >= 0) doc._obs.splice(i, 1); } takeRecords() { const q = this._q; this._q = []; return q; } }

/* ===== 40-text.js ===== */
/* ---- fonts and text measuring. The advances come straight from the font files (cmap, hmtx, GPOS kerning), so measuring never leaves JavaScript ---- */
class Face {
  constructor(name, buf, o) {   // buf: ArrayBuffer / Uint8Array of a ttf / otf / ttc
    this.name = name; this.o = o || {}; const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf), d = this.d = new DataView(u.buffer, u.byteOffset, u.byteLength); let off = 0;
    if (d.getUint32(0) === 0x74746366) off = d.getUint32(12 + 4 * (this.o.index || 0)); const T = this.t = {}, n = d.getUint16(off + 4); for (let i = 0; i < n; i++) { const p = off + 12 + i * 16; T[String.fromCharCode(d.getUint8(p), d.getUint8(p + 1), d.getUint8(p + 2), d.getUint8(p + 3))] = [d.getUint32(p + 8), d.getUint32(p + 12)]; }
    this.upm = d.getUint16(T.head[0] + 18); this.asc = d.getInt16(T.hhea[0] + 4) / this.upm; this.desc = -d.getInt16(T.hhea[0] + 6) / this.upm; this.gap = Math.max(0, d.getInt16(T.hhea[0] + 8)) / this.upm; this.nh = d.getUint16(T.hhea[0] + 34); this.hm = T.hmtx[0];
    if (T.post) { this.ulp = d.getInt16(T.post[0] + 8) / this.upm; this.ult = d.getInt16(T.post[0] + 10) / this.upm; } if (T['OS/2']) { const p = T['OS/2'][0]; this.xh = d.getUint16(p) >= 2 ? d.getInt16(p + 86) / this.upm : .5; } else this.xh = .5;
    this._cmap(); this.gid = new Map(); this.adv = new Map(); this._gpos();
  }
  _cmap() { const d = this.d, p = this.t.cmap[0], n = d.getUint16(p + 2); let best = 0; for (let i = 0; i < n; i++) { const pid = d.getUint16(p + 4 + i * 8), eid = d.getUint16(p + 6 + i * 8), o = p + d.getUint32(p + 8 + i * 8), f = d.getUint16(o); if (f === 12 && (pid === 3 || pid === 0)) { best = 2; this.cm = o; this.cf = 12; } else if (f === 4 && best < 2 && (pid === 3 || pid === 0) && eid !== 0) { best = 1; this.cm = o; this.cf = 4; } } }
  glyph(c) {
    let g = this.gid.get(c); if (g !== undefined) return g; g = 0; const d = this.d, o = this.cm;
    if (this.cf === 12) { let lo = 0, hi = d.getUint32(o + 12) - 1; while (lo <= hi) { const m = (lo + hi) >> 1, p = o + 16 + m * 12; if (c < d.getUint32(p)) hi = m - 1; else if (c > d.getUint32(p + 4)) lo = m + 1; else { g = d.getUint32(p + 8) + c - d.getUint32(p); break; } } }
    else if (this.cf === 4 && c < 65536) { const sc = d.getUint16(o + 6) / 2; let lo = 0, hi = sc - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (d.getUint16(o + 14 + m * 2) < c) lo = m + 1; else hi = m; } const s = d.getUint16(o + 16 + sc * 2 + lo * 2); if (s <= c) { const dl = d.getInt16(o + 16 + sc * 4 + lo * 2), rp = o + 16 + sc * 6 + lo * 2, ro = d.getUint16(rp); g = ro === 0 ? (c + dl) & 65535 : (x => x ? (x + dl) & 65535 : 0)(d.getUint16(rp + ro + (c - s) * 2)); } }
    this.gid.set(c, g); return g;
  }
  advance(g) { let a = this.adv.get(g); if (a === undefined) { a = this.d.getUint16(this.hm + 4 * Math.min(g, this.nh - 1)) / this.upm; this.adv.set(g, a); } return a; }
  _gpos() {   // pair kerning lookups (types 2 and 9 -> 2) of the `kern` feature
    this.pairs = []; this.kc = new Map(); const t = this.t.GPOS; if (!t || this.o.nokern) return; const d = this.d, p = t[0];
    try {
      const fl = p + d.getUint16(p + 6), ll = p + d.getUint16(p + 8), nf = d.getUint16(fl), idx = new Set(); for (let i = 0; i < nf; i++) if (d.getUint32(fl + 2 + i * 6) === 0x6b65726e) { const f = fl + d.getUint16(fl + 6 + i * 6), k = d.getUint16(f + 2); for (let j = 0; j < k; j++) idx.add(d.getUint16(f + 4 + j * 2)); }
      for (const i of [...idx].sort((a, b) => a - b)) { const lk = ll + d.getUint16(ll + 2 + i * 2), ty = d.getUint16(lk), ns = d.getUint16(lk + 4), subs = []; for (let j = 0; j < ns; j++) { let s = lk + d.getUint16(lk + 6 + j * 2), y = ty; if (y === 9) { y = d.getUint16(s + 2); s += d.getUint32(s + 4); } if (y === 2) subs.push(s); } if (subs.length) this.pairs.push(subs); }
    } catch (e) { this.pairs = []; }
  }
  _cov(o, g) { const d = this.d, f = d.getUint16(o), n = d.getUint16(o + 2); let lo = 0, hi = n - 1; if (f === 1) { while (lo <= hi) { const m = (lo + hi) >> 1, x = d.getUint16(o + 4 + m * 2); if (g < x) hi = m - 1; else if (g > x) lo = m + 1; else return m; } } else while (lo <= hi) { const m = (lo + hi) >> 1, p = o + 4 + m * 6; if (g < d.getUint16(p)) hi = m - 1; else if (g > d.getUint16(p + 2)) lo = m + 1; else return d.getUint16(p + 4) + g - d.getUint16(p); } return -1; }
  _cls(o, g) { const d = this.d, f = d.getUint16(o); if (f === 1) { const s = d.getUint16(o + 2), n = d.getUint16(o + 4); return g >= s && g < s + n ? d.getUint16(o + 6 + (g - s) * 2) : 0; } let lo = 0, hi = d.getUint16(o + 2) - 1; while (lo <= hi) { const m = (lo + hi) >> 1, p = o + 4 + m * 6; if (g < d.getUint16(p)) hi = m - 1; else if (g > d.getUint16(p + 2)) lo = m + 1; else return d.getUint16(p + 4); } return 0; }
  kern(a, b) {
    if (!this.pairs.length) return 0; const key = a * 65536 + b; let k = this.kc.get(key); if (k !== undefined) return k; k = 0; const d = this.d, bits = x => { let n = 0; while (x) { n += x & 1; x >>= 1; } return n * 2; };
    for (const subs of this.pairs) for (const s of subs) {
      const ci = this._cov(s + d.getUint16(s + 2), a); if (ci < 0) continue; const f = d.getUint16(s), v1 = d.getUint16(s + 4), v2 = d.getUint16(s + 6), z1 = bits(v1), z2 = bits(v2), xo = bits(v1 & 3); let r = -1;
      if (f === 1) { const ps = s + d.getUint16(s + 10 + ci * 2), n = d.getUint16(ps), sz = 2 + z1 + z2; let lo = 0, hi = n - 1; while (lo <= hi) { const m = (lo + hi) >> 1, q = ps + 2 + m * sz, g = d.getUint16(q); if (b < g) hi = m - 1; else if (b > g) lo = m + 1; else { r = q + 2; break; } } if (r < 0) continue; }
      else { const c1 = this._cls(s + d.getUint16(s + 8), a), c2 = this._cls(s + d.getUint16(s + 10), b), n2 = d.getUint16(s + 14); r = s + 16 + (c1 * n2 + c2) * (z1 + z2); }
      if (v1 & 4) k += d.getInt16(r + xo) / this.upm; break;
    }
    this.kc.set(key, k); return k;
  }
}
/* a face without a file in JavaScript (the phone's own CJK font): only what layout needs */
class HostFace { constructor(name, o) { this.name = name; this.o = o || {}; this.asc = this.o.asc || .88; this.desc = this.o.desc || .12; this.gap = 0; this.xh = .5; this.adv = new Map(); this.has = this.o.has || (() => true); this.ulp = -.1; this.ult = .05; } glyph(c) { return this.has(c) ? c : 0; } advance(c) { let a = this.adv.get(c); if (a === undefined) { a = c >= 0x2e80 && c < 0xa4d0 || c >= 0xac00 && c < 0xd7a4 || c >= 0xf900 && c < 0xfb00 || c >= 0xff00 && c < 0xff61 || c >= 0x20000 ? 1 : host.measure ? host.measure(this.name, String.fromCodePoint(c)) : .5; this.adv.set(c, a); } return a; } kern() { return 0; } }

const families = new Map(), fallbacks = []; let genericSans = null, genericMono = null;
const addFace = (family, weight, face) => { const k = family.toLowerCase(); let l = families.get(k); if (!l) families.set(k, l = []); l.push({ w: weight, f: face }); l.sort((a, b) => a.w - b.w); fontCache.clear(); };
function pickWeight(l, w) {   // CSS font matching
  let best = l[0]; if (w >= 400 && w <= 500) { const a = l.filter(x => x.w >= w && x.w <= 500); if (a.length) return a[0]; const b = l.filter(x => x.w < w); if (b.length) return b[b.length - 1]; return l.find(x => x.w > 500) || best; }
  if (w < 400) { const b = l.filter(x => x.w <= w); return b.length ? b[b.length - 1] : best; } const a = l.filter(x => x.w >= w); return a.length ? a[0] : l[l.length - 1];
}
const fontCache = new Map();
/* fallback fonts in order: those for the page's language, those for any, the rest (one Chinese character has different shapes in Simplified and Traditional) */
const fallbacksFor = () => { const e = doc && doc.documentElement, L = (e && e._at.get('lang')) || '', k = f => !f.lang ? 1 : L.startsWith(f.lang) ? 0 : 2; return fallbacks.map((f, i) => [k(f), i, f]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]); };
class Font {
  constructor(fam, size, weight, italic) {
    this.size = size; this.faces = []; this.it = italic; this.key = fam + '|' + size + '|' + weight + (italic ? 'i' : '');
    for (let n of split(fam, ',')) { n = n.replace(/^["']|["']$/g, '').toLowerCase(); const l = families.get(n); if (l) { const p = pickWeight(l, weight); this.faces.push({ f: p.f, b: weight >= 600 && p.w < 600 }); } else if (/^(ui-monospace|monospace)$/.test(n) && genericMono) this.faces.push({ f: genericMono, b: weight >= 600 }); else if (/^(sans-serif|system-ui|arial|helvetica)$/.test(n) && genericSans) this.faces.push({ f: weight >= 600 && genericSans.bold ? genericSans.bold : genericSans.f, b: weight >= 600 && !genericSans.bold }); }
    if (!this.faces.length && genericSans) this.faces.push({ f: genericSans.f, b: weight >= 600 }); for (const f of fallbacksFor()) this.faces.push({ f, b: weight >= 600 });
    const p = this.faces[0].f; this.asc = Math.round(p.asc * size); this.desc = Math.round(p.desc * size); this.lh = this.asc + this.desc + Math.round(p.gap * size); this.xh = p.xh * size; this.wc = new Map(); this.runs = new Map();
  }
  faceOf(c) { for (let i = 0; i < this.faces.length; i++) if (this.faces[i].f.glyph(c)) return i; return 0; }
  /* [{ i: face index, s, w }] and the total width without letter-spacing */
  shape(s) {
    let r = this.wc.get(s); if (r) return r; r = { w: 0, runs: [], n: 0 }; let cur = null, prev = 0;
    for (const ch of s) { const c = ch.codePointAt(0); r.n++; if (c === 0xfe0f || c === 0x200b) continue; const sp = c === 32 || c === 0xa0, i = sp && cur ? cur.i : this.faceOf(sp ? 32 : c), f = this.faces[i].f; if (!cur || cur.i !== i) { cur = { i, s: '', w: 0, n: 0 }; r.runs.push(cur); prev = 0; } const g = f.glyph(sp ? 32 : c); const a = (f.advance(g) + (prev ? f.kern(prev, g) : 0)) * this.size; cur.s += ch; cur.w += a; cur.n++; r.w += a; prev = g; }
    if (this.wc.size > 3000) this.wc.clear(); this.wc.set(s, r); return r;
  }
}
function fontOf(st) { if (st._font) return st._font; const k = st.fontFamily + '|' + st.fontSize + '|' + st.fontWeight + (st.fontStyle !== 'normal' ? 'i' : ''); let f = fontCache.get(k); if (!f) { if (fontCache.size > 400) fontCache.clear(); fontCache.set(k, f = new Font(st.fontFamily, st.fontSize, st.fontWeight, st.fontStyle !== 'normal')); } return st._font = f; }
const textW = (s, st) => { const r = fontOf(st).shape(s); return r.w + r.n * st.letterSpacing; };
const lineH = st => { const l = st.lineHeight; return l === 'normal' ? fontOf(st).lh : Math.floor((typeof l === 'number' ? l : l.k * st.fontSize) * 64) / 64; };   // browsers keep 1/64 px

/* ---- segments: pieces of text between break opportunities ---- */
const isCJK = c => c >= 0x2e80 && c < 0xa4d0 || c >= 0xac00 && c < 0xd7a4 || c >= 0xf900 && c < 0xfb00 || c >= 0xfe30 && c < 0xfe50 || c >= 0xff00 && c < 0xffa0 || c >= 0x20000 && c < 0x30000;
const NOSTART = new Set('、。，．：；！？）］｝」』】〕〉》〗〙”’…‥—～·ー々%)]}!,.:;?/'), NOEND = new Set('（［｛「『【〔〈《〖〘“‘([{');
const canBreak = (a, b) => {   // between two characters, no space involved
  const ca = a.codePointAt(0), cb = b.codePointAt(0); if (NOSTART.has(b) && b !== '—') return false; if (NOEND.has(a)) return false; if (ca === 0x200b) return true;
  if (isCJK(ca) || isCJK(cb)) return !(b === '—' && a === '—') && !(b === '—' && isCJK(ca)); if (a === '-' ) return /[A-Za-z\u00c0-\u024f]/.test(b); if (a === '—' || b === '—') return a !== b; if (a === '/' ) return /[A-Za-z]/.test(b); if (a === '…') return /[A-Za-z0-9]/.test(b); return a === '?' || a === '!' ? /[A-Za-z]/.test(b) && false : false;
};
const segCache = new Map();
/* text (already collapsed and transformed) -> [{ s, w, sp: width of trailing spaces, ss: spaces, br: forced break after }] ; the last piece says whether a break is allowed after it (e: 1) */
function segments(t, st, pre) {
  const f = fontOf(st), ls = st.letterSpacing, key = f.key + '|' + ls + (pre ? 'p' : '') + (st.wordBreak === 'break-all' ? 'a' : '') + '|' + t; let r = segCache.get(key); if (r) return r; r = [];
  let i = 0; const spw = f.shape(' ').w + ls + st.wordSpacing, L0 = t.length;
  while (i < L0) {
    if (t[i] === '\n') { r.push({ s: '', w: 0, sp: 0, ns: 0, br: 1, e: 1 }); i++; continue; }
    let j = i, brk = 0; const all = st.wordBreak === 'break-all'; while (j < L0 && t[j] !== ' ' && t[j] !== '\n' && t[j] !== '\t') { const cp = t.codePointAt(j), n = cp > 65535 ? 2 : 1; if (j > i && j < L0) { const a = t.slice(t.charCodeAt(j - 1) >= 0xdc00 && t.charCodeAt(j - 1) < 0xe000 ? j - 2 : j - 1, j), b = t.slice(j, j + n); if (all || canBreak(a, b)) { brk = 1; break; } } j += n; }
    const s = t.slice(i, j); let k = j; while (k < L0 && (t[k] === ' ' || t[k] === '\t')) k++; const ns = k - j; r.push({ s, w: s ? f.shape(s).w + f.shape(s).n * ls : 0, sp: ns * spw, ns, br: 0, e: ns > 0 || brk }); if (k < L0 && t[k] === '\n' && pre) { r[r.length - 1].br = 1; k++; } i = k; }
  if (segCache.size > 3000) segCache.clear(); segCache.set(key, r); return r;
}
const transformText = (s, tt) => tt === 'uppercase' ? s.toUpperCase() : tt === 'lowercase' ? s.toLowerCase() : tt === 'capitalize' ? s.replace(/(^|[\s\-(\[])([A-Za-z\u00AA-\u02AF\u0370-\u1FFF\u2C00-\uD7FF])/g, (m, a, b) => a + b.toUpperCase()) : s;   // letters by range: the app's V8 has no Unicode property classes

/* ===== 50-boxes.js ===== */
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

/* ===== 51-layout.js ===== */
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

/* ===== 60-paint.js ===== */
/* ---- painting onto a 2D context (the host's canvas). Only damaged rectangles are repainted ---- */
const mulM = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const RAD = Math.PI / 180, tf = st => st.transform || st.translate || st.rotate || st.scale;
function matrixOf(b) {   // in global (untransformed) coordinates
  const st = b.st; if (!tf(st) || b.kind === INLINE) return null; const o = st.transformOrigin, ox = b.ax + (o ? rl(o[0], b.w) : b.w / 2), oy = b.ay + (o ? rl(o[1], b.h) : b.h / 2); let m = [1, 0, 0, 1, ox, oy], persp = 0;
  const ap = f => { switch (f[0]) { case 't': m = mulM(m, [1, 0, 0, 1, rl(f[1], b.w), rl(f[2], b.h)]); break; case 's': m = mulM(m, [f[1], 0, 0, f[2], 0, 0]); break; case 'r': { const c = Math.cos(f[1] * RAD), s = Math.sin(f[1] * RAD); m = mulM(m, [c, s, -s, c, 0, 0]); break; } case 'k': m = mulM(m, [1, Math.tan(f[2] * RAD), Math.tan(f[1] * RAD), 1, 0, 0]); break; case 'm': m = mulM(m, f.slice(1)); break; case 'rx': m = mulM(m, [1, 0, 0, Math.cos(f[1] * RAD), 0, 0]); break; case 'ry': m = mulM(m, [Math.cos(f[1] * RAD), 0, 0, 1, 0, 0]); break; case 'p': persp = f[1]; break; } };
  if (st.translate) ap(st.translate); if (st.rotate) ap(st.rotate); if (st.scale) ap(st.scale); if (st.transform) for (const f of st.transform) ap(f); void persp; return mulM(m, [1, 0, 0, 1, -ox, -oy]);
}
const mapRect = (m, r) => { const xs = [], ys = []; for (const [x, y] of [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]]) { xs.push(m[0] * x + m[2] * y + m[4]); ys.push(m[1] * x + m[3] * y + m[5]); } return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const inv = m => { const d = m[0] * m[3] - m[1] * m[2]; if (Math.abs(d) < 1e-9) return null; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };

/* the area a box (with its descendants) can touch, before its own transform */
function visual(b) {
  if (b.vok) return b.vr; const st = b.st; let x = b.ax, y = b.ay, r = x + b.w, q = y + b.h, e = 0;
  if (b.kind === INLINE && b.frags) for (const f of b.frags) { const ox = b.org ? b.org.ax : 0, oy = b.org ? b.org.ay : 0; x = Math.min(x, ox + f.x); r = Math.max(r, ox + f.x + f.w); q = Math.max(q, oy + f.y + f.h); }
  let l = 0, t = 0, R = 0, B = 0; if (st.boxShadow) for (const s of st.boxShadow) if (!s.inset) { const k = s.b * 1.5 + s.sp + 1; l = Math.max(l, k - s.x); R = Math.max(R, k + s.x); t = Math.max(t, k - s.y); B = Math.max(B, k + s.y); } if (st.outlineStyle !== 'none' && st.outlineWidth) e = st.outlineWidth + Math.max(0, st.outlineOffset); let out = [x - Math.max(l, e), y - Math.max(t, e), r + Math.max(R, e), q + Math.max(B, e)];
  const inn = b.scr ? [b.ax + b.bl, b.ay + b.bt, b.ax + b.w - b.br, b.ay + b.h - b.bb] : null; let k = null; const un = v => { k = k ? [Math.min(k[0], v[0]), Math.min(k[1], v[1]), Math.max(k[2], v[2]), Math.max(k[3], v[3])] : v.slice(); };
  if (b.lines) { let sh = 0, big = 0; for (const ln of b.lines) for (const p of ln.p) if (p.k === 't' && p.s) { let g = p.st.fontSize * .35; if (p.st.textShadow) for (const s of p.st.textShadow) g = Math.max(g, s.b * 1.5 + Math.max(Math.abs(s.x), Math.abs(s.y)) + p.st.fontSize * .2); un([b.ax + p.x - g, b.ay + ln.y - g - Math.max(0, big), b.ax + p.x + p.w + g, b.ay + ln.y + ln.h + g]); } void sh; }
  if (b.items) { for (const it of b.items) if (it.k === 'o' && it.b.frags) un(visualT(it.b)); }
  for (const c of b.ch) if (c.kind !== TEXT && c.kind !== BRK && !isAbs(c.st)) un(visualT(c)); else if (c.kind !== TEXT && c.kind !== BRK) { const v = visualT(c); if (inn && c.cb !== b && !within(b, c.cb)) { out = [Math.min(out[0], v[0]), Math.min(out[1], v[1]), Math.max(out[2], v[2]), Math.max(out[3], v[3])]; } else un(v); }
  if (k) { if (inn) k = [Math.max(k[0], inn[0]), Math.max(k[1], inn[1]), Math.min(k[2], inn[2]), Math.min(k[3], inn[3])]; if (k[2] > k[0] && k[3] > k[1]) out = [Math.min(out[0], k[0]), Math.min(out[1], k[1]), Math.max(out[2], k[2]), Math.max(out[3], k[3])]; }
  if (st.filter) { let g = 0; for (const f of st.filter) if (f[0] === 'blur') g += f[1] * 3; else if (f[0] === 'drop-shadow') g += f[3] * 1.5 + Math.max(Math.abs(f[1]), Math.abs(f[2])); out = [out[0] - g, out[1] - g, out[2] + g, out[3] + g]; }
  if (st.clipPath && b.kind !== INLINE) { const c = clipBounds(b); out = [Math.max(out[0], c[0]), Math.max(out[1], c[1]), Math.min(out[2], c[2]), Math.min(out[3], c[3])]; if (out[2] < out[0]) out[2] = out[0]; if (out[3] < out[1]) out[3] = out[1]; }
  b.vr = out; b.vok = true; return out;
}
/* the cached area of b and of everything round it is out of date */
function invVis(b) { b.vok = false; for (let p = b.par; p && p.vok; p = p.par) p.vok = false; }
const visualT = b => { const v = visual(b), m = matrixOf(b); return m ? mapRect(m, v) : v; };
function screenRect(b) { let v = visual(b); for (let p = b; p; p = p.par) { const m = p.anon ? null : matrixOf(p); if (m) v = mapRect(m, v); } return v; }
function clipBounds(b) { const c = b.st.clipPath; if (c.k === 'inset') return [b.ax + rl(c.e[3], b.w), b.ay + rl(c.e[0], b.h), b.ax + b.w - rl(c.e[1], b.w), b.ay + b.h - rl(c.e[2], b.h)]; if (c.k === 'poly') { const xs = c.pts.map(p => b.ax + rl(p[0], b.w)), ys = c.pts.map(p => b.ay + rl(p[1], b.h)); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; } return [b.ax, b.ay, b.ax + b.w, b.ay + b.h]; }

function damageRect(r) {
  if (!(r[2] > r[0] && r[3] > r[1])) return; let x = Math.max(0, Math.floor(r[0]) - 1), y = Math.max(0, Math.floor(r[1]) - 1), a = Math.min(doc._vw, Math.ceil(r[2]) + 1), b = Math.min(doc._vh, Math.ceil(r[3]) + 1); if (a <= x || b <= y) return; const D = doc._damage;
  for (let i = 0; i < D.length; i++) { const d = D[i]; if (x >= d[0] && y >= d[1] && a <= d[2] && b <= d[3]) return; const ux = Math.min(x, d[0]), uy = Math.min(y, d[1]), ua = Math.max(a, d[2]), ub = Math.max(b, d[3]), area = (ua - ux) * (ub - uy), sum = (a - x) * (b - y) + (d[2] - d[0]) * (d[3] - d[1]); if (area <= sum * 1.4 + 12000 || D.length >= 6) { D.splice(i, 1); x = ux; y = uy; a = ua; b = ub; i = -1; } }
  D.push([x, y, a, b]); wake();
}
const hiddenBox = b => { for (let p = b; p; p = p.par) if (p.st.opacity === 0) return true; return b.st.visibility === 'hidden' && !b.ch.length; };
/* not laid out yet = no origin box, unless it is positioned against the page itself (absk: laid out as a positioned box) */
function damageBox(b) { if (!b || !b.org && b.par && !b.absk || hiddenBox(b)) return; if (b.w === undefined) return; damageRect(screenRect(b)); }
const damageEl = el => { if (el._box) damageBox(el._box); wake(); };

/* paint order: stacking contexts hold their layers sorted by z-index */
const makesSC = b => { const s = b.st; return s.opacity < 1 || tf(s) || s.filter || s.clipPath || s.maskLayers || s.mixBlendMode !== 'normal' || s.position === 'fixed' || s.position === 'sticky' || s.isolation === 'isolate' || (s.zIndex !== 'auto' && (s.position !== 'static' || (b.par && (b.par.kind === FLEX || b.par.kind === GRID)))) || (s.willChange !== 'auto' && /transform|opacity/.test(s.willChange)); };
function order() { doc._order = false; const go = (b, sc) => { for (const c of b.ch) { if (c.kind === TEXT || c.kind === BRK) continue; const S = c.anon ? false : makesSC(c), lay = S || (!c.anon && c.st.position !== 'static'); c.layer = lay; c.sc = null; if (lay) { const z = c.st.zIndex === 'auto' || (c.st.position === 'static' && !(b.kind === FLEX || b.kind === GRID)) ? 0 : c.st.zIndex; sc.l.push({ b: c, z }); } if (S) { const n = c.sc = { b: c, l: [] }; go(c, n); fin(n); } else go(c, sc); } }, fin = n => { n.l.forEach((e, i) => { e.i = i; }); n.l.sort((a, b) => a.z - b.z || a.i - b.i); }; const r = doc._rootBox, n = r.sc = { b: r, l: [] }; go(r, n); fin(n); }

let PS = 1, SN = 1; const sn = v => Math.round(v * SN) / SN;   // snap to device pixels (NVUI.snapCss: to CSS pixels, as Chromium does while it only emulates a phone's pixel ratio)
let g = null, cull = null, alpha = 1, curM = [1, 0, 0, 1, 0, 0];
const pushM = m => { const o = curM; curM = mulM(curM, m); return o; }, popM = o => { curM = o; }, curScale = () => Math.sqrt(Math.abs(curM[0] * curM[3] - curM[1] * curM[2])) || 1;
const caps = { shadow: true, filter: true, spacing: true };
const vis = r => r[2] > cull[0] && r[0] < cull[2] && r[3] > cull[1] && r[1] < cull[3];
const pool = [], used = []; const round64 = v => Math.ceil(Math.max(1, v) / 64) * 64;
function layerCanvas(w, h) { let k = pool.findIndex(c => c.width >= w && c.height >= h && c.width * c.height <= (w * h + 65536) * 4), c; if (k >= 0) c = pool.splice(k, 1)[0]; else if (g && g.nv) { const n = host.createCanvas(round64(w), round64(h)), r = new Rec(n); c = { width: n.width, height: n.height, _c: n, getContext: () => r }; } else c = host.createCanvas(round64(w), round64(h)); return c; }
const freeCanvas = c => { if (c._c) used.push(c); else pool.push(c); };
/* a convex clip-path is cut out of the shapes themselves instead of using a clip mask (cheap on every canvas) */
let poly = null, rshape = null;
const convex = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(z) < 1e-6) continue; if (s && Math.sign(z) !== s) return 0; s = Math.sign(z); } return s; };
function cut(P1, Q) { let out = Q; for (let i = 0; i < P1.length && out.length; i++) { const a = P1[i], b = P1[(i + 1) % P1.length], ex = b[0] - a[0], ey = b[1] - a[1], sd = q => ex * (q[1] - a[1]) - ey * (q[0] - a[0]), src = out; out = []; for (let k = 0; k < src.length; k++) { const p = src[k], q = src[(k + 1) % src.length], u = sd(p), v = sd(q); if (u >= -1e-6) out.push(p); if ((u > 1e-6 && v < -1e-6) || (u < -1e-6 && v > 1e-6)) { const t = u / (u - v); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } } return out; }
const polyHas = (x, y, w, h) => { for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1]; if (ex * (y - a[1]) - ey * (x - a[0]) < -1e-3 || ex * (y - a[1]) - ey * (x + w - a[0]) < -1e-3 || ex * (y + h - a[1]) - ey * (x - a[0]) < -1e-3 || ex * (y + h - a[1]) - ey * (x + w - a[0]) < -1e-3) return false; } return true; };
const trace = q => { q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); };
function rectFill(x, y, w, h) { if (rshape) { g.beginPath(); rrect(...rshape); g.fill(); return; } if (!poly || polyHas(x, y, w, h)) { g.fillRect(x, y, w, h); return; } const q = cut(poly, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]); if (q.length > 2) { g.beginPath(); trace(q); g.fill(); } }
function pathRect(x, y, w, h) { if (!poly || polyHas(x, y, w, h)) { g.rect(x, y, w, h); return; } const q = cut(poly, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]); if (q.length > 2) trace(q); }
function paintFrame(ctx) {   // -> number of repainted pixels
  if (doc._order) order(); const D = doc._damage; doc._damage = []; if (!D.length || !doc._rootBox) return 0; let px = 0; doc._ops = 0;
  const S = PS = NVUI.dpr / NVUI.lz; SN = NVUI.snapCss ? 1 : PS; for (const r of D) { const x = Math.floor(r[0] * S), y = Math.floor(r[1] * S), w = Math.ceil(r[2] * S) - x, h = Math.ceil(r[3] * S) - y; px += w * h; g = ctx; alpha = 1; curM = [S, 0, 0, S, 0, 0]; cull = [x / S, y / S, (x + w) / S, (y + h) / S]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.clearRect(x, y, w, h); if (S !== 1) g.scale(S, S); poly = null; paintSC(doc._rootBox); g.restore(); } if (ctx.nv) { ctx.end(); while (used.length) pool.push(used.pop()); } return px;
}
function paintSC(b) {   // a stacking context: effects, then background, negative layers, flow, layers
  const st = b.st; if (st.opacity === 0) return; const m = matrixOf(b); let C = cull, Z = null; const P0 = poly; if (m) { const v = visualT(b); if (!vis(v)) return; const i = inv(m); if (!i) return; g.save(); g.transform(m[0], m[1], m[2], m[3], m[4], m[5]); Z = pushM(m); cull = mapRect(i, cull); if (poly) { poly = poly.map(p => [i[0] * p[0] + i[2] * p[1] + i[4], i[1] * p[0] + i[3] * p[1] + i[5]]); if (convex(poly) < 0) poly.reverse(); } } else if (!vis(visual(b))) return;
  let cp = st.clipPath, bx = null; if (cp && cp.k === 'poly') { let q = cp.pts.map(p => [b.ax + rl(p[0], b.w), b.ay + rl(p[1], b.h)]); const s = convex(q); if (s) { if (s < 0) q.reverse(); poly = poly ? cut(poly, q) : q; cp = null; if (poly.length < 3) { poly = P0; if (m) { popM(Z); g.restore(); } cull = C; return; } bx = clipBounds(b); } } if (cp) { g.save(); clipShape(b, cp); } else if (bx) { g.save(); g.beginPath(); g.rect(bx[0], bx[1], bx[2] - bx[0], bx[3] - bx[1]); g.clip(); }   /* boxes are cut to the polygon, text only to its bounds */
  const eff = (st.filter && (!g.nv || st.filter.some(f => f[0] === 'blur'))) || st.maskLayers || st.mixBlendMode !== 'normal', A = alpha; if (eff || (st.opacity < 1 && !flat(b))) group(b, () => inner(b)); else { alpha *= st.opacity; if (g.nv && st.filter) boxGlow(b, st.filter); inner(b); alpha = A; }
  if (cp || bx) g.restore(); if (m) { popM(Z); g.restore(); } cull = C; poly = P0;
}
function inner(b) { const L = b.sc ? b.sc.l : EMPTY; let i = 0; decorate(b); for (; i < L.length && L[i].z < 0; i++) layerAt(L[i].b, b); flow(b); for (; i < L.length; i++) layerAt(L[i].b, b); }
function layerAt(c, scb) {   // a layer painted from its stacking context: apply the clips between the two
  const chain = []; for (let k = c.clip; k && k !== scb.clip; k = k.p) chain.push(k.b); const n = chain.length; const C = cull; if (n) { g.save(); for (let i = n - 1; i >= 0; i--) clipBox(chain[i]); }
  if (c.sc) paintSC(c); else { decorate(c); flow(c); } if (n) g.restore(); cull = C;
}
function flat(b) {   // may the opacity simply be multiplied into the parts? yes when nothing in the subtree overlaps
  if (NVUI.flattenOpacity) return true; let paints = 0; const go = c => { if (c.kind === TEXT || c.kind === BRK) return; const s = c.st; if (s.backgroundColor.a > 0 || s.backgroundLayers || s.boxShadow || (c.bt + c.br + c.bb + c.bl > 0) || c.kind === REPL) paints += 1; if (c.lines && c.lines.some(l => l.p.some(p => p.k === 't' && p.s))) paints += paints ? 1 : .5; for (const k of c.ch) if (paints < 2) go(k); }; go(b); return paints < 2;
}
function clipBox(b) { const x = b.ax + b.bl, y = b.ay + b.bt, w = b.w - b.bl - b.br, h = b.h - b.bt - b.bb; g.beginPath(); const r = g.nv ? null : radii(b, true); if (r) rrect(x, y, w, h, r); else { const X = sn(x), Y = sn(y); g.rect(X, Y, sn(x + w) - X, sn(y + h) - Y); } g.clip(); cull = [Math.max(cull[0], x), Math.max(cull[1], y), Math.min(cull[2], x + w), Math.min(cull[3], y + h)]; }
function flow(b) {   // everything in normal flow inside b that is not a layer
  const C = cull; if (b.scr) { if (!(b.st.overflowX === 'visible')) { g.save(); clipBox(b); } }
  if (b.kind === REPL) { if (b.st.visibility === 'visible') replaced(b); if (b.scr) g.restore(); cull = C; return; }
  if (b.lines) inlineContent(b); else for (const c of b.ch) if (c.kind !== TEXT && c.kind !== BRK && !c.layer && vis(visual(c))) { decorate(c); flow(c); }
  if (b.scr) g.restore(); cull = C; if (b.st.display === 'list-item' && b.st.listStyleType !== 'none' && b.lines && b.lines[0]) marker(b);
}
function inlineContent(b) {
  for (const l of b.lines) for (const p of l.p) if (p.k === 'o' && !p.b.layer) { const c = p.b; if (c.frags) for (const f of c.frags) if (!f.done) decoFrag(c, f, b); }
  for (const l of b.lines) { const y = b.ay + l.y; if (y + l.h * 1.5 < cull[1] - 40 || y - l.h * .5 > cull[3] + 40) continue; for (const p of l.p) { if (p.k === 't') { if (p.s && !(p.c.par !== b && layered(p.c.par, b))) text(p, b, l); } else if (p.k === 'a' && !p.b.layer) { decorate(p.b); flow(p.b); } } }
  if (b.items) for (const it of b.items) if (it.k === 'b' && !it.b.layer) { decorate(it.b); flow(it.b); }
}
const layered = (c, b) => { for (; c && c !== b; c = c.par) if (c.layer) return true; return false; };
function inlineLayer(c) { let b = c.org; if (!b) return; if (c.frags) for (const f of c.frags) decoFrag(c, f, b); if (b.lines) for (const l of b.lines) for (const p of l.p) { if (p.k === 't' && p.s) { let q = p.c.par, on = false; for (; q && q !== b; q = q.par) if (q === c) { on = true; break; } else if (q.layer) break; if (on) text(p, b, l); } else if (p.k === 'a' && !p.b.layer && within(c, p.b.par)) { decorate(p.b); flow(p.b); } } }

/* ---- shapes ---- */
function radii(b, inner) { const s = b.st, a = s.borderTopLeftRadius, c = s.borderTopRightRadius, d = s.borderBottomRightRadius, e = s.borderBottomLeftRadius; if (!a && !c && !d && !e) return null; const R = v => Array.isArray(v) ? [rl(v[0], b.w), rl(v[1], b.h)] : [rl(v, b.w), rl(v, b.h)]; const r = [R(a), R(c), R(d), R(e)]; let k = 1; k = Math.min(k, b.w / Math.max(1e-6, r[0][0] + r[1][0]), b.w / Math.max(1e-6, r[3][0] + r[2][0]), b.h / Math.max(1e-6, r[0][1] + r[3][1]), b.h / Math.max(1e-6, r[1][1] + r[2][1])); const i = inner ? [[b.bl, b.bt], [b.br, b.bt], [b.br, b.bb], [b.bl, b.bb]] : [[0, 0], [0, 0], [0, 0], [0, 0]]; return r.map((v, n) => [Math.max(0, v[0] * k - i[n][0]), Math.max(0, v[1] * k - i[n][1])]); }
const KP = .5522847498;
function rrect(x, y, w, h, r) { const [a, b, c, d] = r; g.moveTo(x + a[0], y); g.lineTo(x + w - b[0], y); if (b[0]) g.bezierCurveTo(x + w - b[0] * (1 - KP), y, x + w, y + b[1] * (1 - KP), x + w, y + b[1]); g.lineTo(x + w, y + h - c[1]); if (c[0]) g.bezierCurveTo(x + w, y + h - c[1] * (1 - KP), x + w - c[0] * (1 - KP), y + h, x + w - c[0], y + h); g.lineTo(x + d[0], y + h); if (d[0]) g.bezierCurveTo(x + d[0] * (1 - KP), y + h, x, y + h - d[1] * (1 - KP), x, y + h - d[1]); g.lineTo(x, y + a[1]); if (a[0]) g.bezierCurveTo(x, y + a[1] * (1 - KP), x + a[0] * (1 - KP), y, x + a[0], y); g.closePath(); }
function clipShape(b, c) { g.beginPath(); if (c.k === 'poly') c.pts.forEach((p, i) => { const x = b.ax + rl(p[0], b.w), y = b.ay + rl(p[1], b.h); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); else if (c.k === 'inset') { const q = clipBounds(b); g.rect(q[0], q[1], Math.max(0, q[2] - q[0]), Math.max(0, q[3] - q[1])); } else { const r = rl(c.r, Math.min(b.w, b.h)); g.arc(b.ax + rl(c.at[0], b.w), b.ay + rl(c.at[1], b.h), r, 0, 6.283185); } g.closePath(); g.clip(); }
const setA = c => { const a = c.a * alpha; return a; };
function fill(c) { g.globalAlpha = alpha; g.fillStyle = c.s; doc._ops++; }

function decorate(b) {
  if (b.kind === INLINE) { if (b.layer) inlineLayer(b); return; } if (NVUI.overlay && b.el && !b.ps && (b.el._t === 'html' || b.el._t === 'body')) return; /* the 3D view is behind */ if (b.st.visibility !== 'visible' || b.w <= 0 && !b.st.boxShadow && !b.bt) return; const r = visual(b); if (!vis([r[0], r[1], r[2], r[3]])) return; deco(b, b.ax, b.ay, b.w, b.h, b.st, true, true);
}
function decoFrag(b, f, blk) { if (b.st.visibility !== 'visible') return; const x = blk.ax + f.x, y = blk.ay + f.y; if (!vis([x - 60, y - 60, x + f.w + 60, y + f.h + 60])) return; const w0 = b.w, h0 = b.h; b.w = f.w; b.h = f.h; deco(b, x, y, f.w, f.h, b.st, f.first, f.last); b.w = w0; b.h = h0; }
function deco(b, ax, ay, w, h, st, first, last) {
  const x = sn(ax), y = sn(ay), W = sn(ax + w) - x, H = sn(ay + h) - y, bt = b.bt, bb = b.bb, bl = first ? b.bl : 0, br = last ? b.br : 0; const r = radii(b);
  const path = () => { g.beginPath(); if (r) rrect(x, y, W, H, r); else g.rect(x, y, W, H); };
  if (st.boxShadow && !(st.clipPath && st.clipPath.k === 'poly')) for (let i = st.boxShadow.length - 1; i >= 0; i--) if (!st.boxShadow[i].inset) outerShadow(st.boxShadow[i], x, y, W, H, r);
  if (st.backgroundColor.a > 0 && W > 0 && H > 0) { fill(st.backgroundColor); if (r) { path(); g.fill(); } else rectFill(x, y, W, H); }
  if (st.backgroundLayers && W > 0 && H > 0) { const nv = g.nv && r, need = r && !nv; if (need) { g.save(); path(); g.clip(); } for (let i = st.backgroundLayers.length - 1; i >= 0; i--) { if (nv && st.backgroundLayers[i].size === 'auto' && !st.backgroundLayers[i].img.rep) rshape = [x, y, W, H, r]; bgPaint(st.backgroundLayers[i], b, x, y, W, H, [bt, br, bb, bl], st); rshape = null; } if (need) g.restore(); }
  if (st.boxShadow) for (let i = st.boxShadow.length - 1; i >= 0; i--) if (st.boxShadow[i].inset) insetShadow(st.boxShadow[i], x + bl, y + bt, W - bl - br, H - bt - bb, r && radii(b, true));
  if (bt || br || bb || bl) borders(st, x, y, W, H, bt, br, bb, bl, r, r && radii(b, true));
  if (st.outlineStyle !== 'none' && st.outlineWidth > 0) { const o = st.outlineOffset, k = st.outlineWidth, c = st.outlineColor || st.color; if (c.a > 0) { fill(c); frame(x - o - k, y - o - k, W + 2 * (o + k), H + 2 * (o + k), k, k, k, k); } }
}
function frame(x, y, w, h, t, r, b, l) { if (t) rectFill(x, y, w, t); if (b) rectFill(x, y + h - b, w, b); if (l) rectFill(x, y + t, l, h - t - b); if (r) rectFill(x + w - r, y + t, r, h - t - b); }
function borders(st, x, y, w, h, t, r, b, l, rad, irad) {
  const ct = st.borderTopColor || st.color, cr = st.borderRightColor || st.color, cb = st.borderBottomColor || st.color, cl = st.borderLeftColor || st.color, S = [st.borderTopStyle, st.borderRightStyle, st.borderBottomStyle, st.borderLeftStyle], all = (!t || !r || ct.s === cr.s) && (!r || !b || cr.s === cb.s) && (!b || !l || cb.s === cl.s) && (!l || !t || cl.s === ct.s), one = t ? ct : r ? cr : b ? cb : cl, plain = S.every((k, i) => ![t, r, b, l][i] || k === 'solid' || k === 'inset' || k === 'outset');
  if (rad) { if (all && one.a > 0 && t + r + b + l > 0) { fill(one); g.beginPath(); rrect(x, y, w, h, rad); rrect(x + l, y + t, Math.max(0, w - l - r), Math.max(0, h - t - b), irad); if (t && r && b && l || !t || !r || !b || !l) g.fill('evenodd'); } else { const side = (c, k, pts) => { if (!k || c.a <= 0) return; g.save(); g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.clip(); fill(c); g.beginPath(); rrect(x, y, w, h, rad); rrect(x + l, y + t, Math.max(0, w - l - r), Math.max(0, h - t - b), irad); g.fill('evenodd'); g.restore(); }; const mx = x + w / 2, my = y + h / 2; side(ct, t, [[x, y], [x + w, y], [mx, my]]); side(cr, r, [[x + w, y], [x + w, y + h], [mx, my]]); side(cb, b, [[x, y + h], [x + w, y + h], [mx, my]]); side(cl, l, [[x, y], [x, y + h], [mx, my]]); } return; }
  if (all && plain) { if (one.a > 0) { fill(one); frame(x, y, w, h, t, r, b, l); } return; }
  const side = (c, k, st1, X, Y, W, H, horiz, trap) => { if (!k || c.a <= 0) return; fill(c); if (st1 === 'dashed' || st1 === 'dotted') { const d = st1 === 'dotted' ? k : Math.max(k * 2, 3 * NVUI.lz), len2 = horiz ? W : H, n = Math.max(1, Math.round((len2 / d - 1) / 2)), gap = (len2 - d * (n + 1)) / Math.max(1, n); for (let i = 0; i <= n; i++) { const o = i * (d + gap); if (horiz) g.fillRect(X + o, Y, d, H); else g.fillRect(X, Y + o, W, d); } } else if (trap) { g.beginPath(); trap.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); } else g.fillRect(X, Y, W, H); };
  const mit = (a, k) => a && k; side(ct, t, S[0], x, y, w, t, true, mit(t, l || r) ? [[x, y], [x + w, y], [x + w - r, y + t], [x + l, y + t]] : null); side(cb, b, S[2], x, y + h - b, w, b, true, mit(b, l || r) ? [[x, y + h], [x + w, y + h], [x + w - r, y + h - b], [x + l, y + h - b]] : null); side(cl, l, S[3], x, y, l, h, false, mit(l, t || b) ? [[x, y], [x + l, y + t], [x + l, y + h - b], [x, y + h]] : null); side(cr, r, S[1], x + w - r, y, r, h, false, mit(r, t || b) ? [[x + w, y], [x + w - r, y + t], [x + w - r, y + h - b], [x + w, y + h]] : null);
}
const FAR = 20000;
function outerShadow(s, x, y, w, h, r) {
  const X = x + s.x - s.sp, Y = y + s.y - s.sp, W = w + 2 * s.sp, H = h + 2 * s.sp; if (W <= 0 || H <= 0 || !vis([X - s.b * 1.5 - 1, Y - s.b * 1.5 - 1, X + W + s.b * 1.5 + 1, Y + H + s.b * 1.5 + 1])) return; doc._ops++; if (g.nv) { g.globalAlpha = alpha; g.shadow(X, Y, W, H, r ? r[0][0] + s.sp : 0, Math.max(.5, s.b * 1.55), s.c, x, y, w, h, r ? r[0][0] : 0); return; }
  g.save(); if (w > 0 && h > 0) { g.beginPath(); g.rect(X - s.b * 2 - 10, Y - s.b * 2 - 10, W + s.b * 4 + 20 + Math.abs(s.x), H + s.b * 4 + 20 + Math.abs(s.y)); if (r) rrect(x, y, w, h, r); else g.rect(x, y, w, h); g.clip('evenodd'); } const rr = r && r.map(v => [Math.max(0, v[0] ? v[0] + s.sp : 0), Math.max(0, v[1] ? v[1] + s.sp : 0)]);
  if (s.b > 0 && !caps.shadow) { blurRect(s.c, X, Y, W, H, rr ? rr[0][0] : 0, s.b, false); g.restore(); return; }
  g.globalAlpha = alpha; let dx = 0, dy = 0; if (s.b > 0) { [dx, dy] = caster(s.c, s.b); } else g.fillStyle = s.c.s; g.beginPath(); if (rr) rrect(X - dx, Y - dy, W, H, rr); else g.rect(X - dx, Y - dy, W, H); g.fill(); g.restore();
}
/* canvas shadows ignore the transform: the caster is parked FAR device pixels to the left, which is (dx, dy) in local units */
function caster(c, blur) { g.shadowColor = c.s; g.shadowBlur = blur * curScale(); g.shadowOffsetX = FAR; g.shadowOffsetY = 0; g.fillStyle = '#000'; const d = curM[0] * curM[3] - curM[1] * curM[2] || 1; return [curM[3] / d * FAR, -curM[1] / d * FAR]; }
function insetShadow(s, x, y, w, h, r) {
  if (w <= 0 || h <= 0 || !vis([x, y, x + w, y + h])) return; doc._ops++; if (g.nv) { g.globalAlpha = alpha; g.inset(x, y, w, h, r ? r[0][0] : 0, x + s.x + s.sp, y + s.y + s.sp, w - 2 * s.sp, h - 2 * s.sp, Math.max(.5, s.b * 1.55), s.c); return; } g.save(); g.beginPath(); if (r) rrect(x, y, w, h, r); else g.rect(x, y, w, h); g.clip(); const X = x + s.x + s.sp, Y = y + s.y + s.sp, W = Math.max(0, w - 2 * s.sp), H = Math.max(0, h - 2 * s.sp), M = s.b * 2 + 50 + Math.abs(s.x) + Math.abs(s.y);
  if (s.b > 0 && !caps.shadow) { blurRect(s.c, X, Y, W, H, r ? r[0][0] : 0, s.b, true, [x, y, w, h]); g.restore(); return; }
  g.globalAlpha = alpha; let dx = 0, dy = 0; if (s.b > 0) { [dx, dy] = caster(s.c, s.b); } else g.fillStyle = s.c.s; g.beginPath(); g.rect(x - M - dx, y - M - dy, w + 2 * M, h + 2 * M); if (W > 0 && H > 0) { if (r) rrect(X - dx, Y - dy, W, H, r.map(v => [Math.max(0, v[0] - s.sp), Math.max(0, v[1] - s.sp)])); else g.rect(X - dx, Y - dy, W, H); } g.fill('evenodd'); g.restore();
}

/* ---- backgrounds ---- */
function bgPaint(l, b, x, y, w, h, bd, st) {
  let px = x + bd[3], py = y + bd[0], pw = w - bd[1] - bd[3], ph = h - bd[0] - bd[2]; if (l.origin === 'border-box') { px = x; py = y; pw = w; ph = h; } const cur = st.color; let cx = x, cy = y, cw = w, ch = h; if (l.clip === 'padding-box') { cx = x + bd[3]; cy = y + bd[0]; cw = w - bd[1] - bd[3]; ch = h - bd[0] - bd[2]; }
  let tw = pw, th = ph; const im = l.img; let src = null; if (im.k === 'url') { src = bgImage(im.url); if (!src) return; tw = src.width * b.z; th = src.height * b.z; }
  if (l.size === 'cover' || l.size === 'contain') { const k = src ? (l.size === 'cover' ? Math.max : Math.min)(pw / tw, ph / th) : 1; if (src) { tw *= k; th *= k; } } else if (l.size !== 'auto') { const rw = tw, rh = th; tw = l.size[0] === 'auto' ? NaN : rl(l.size[0], pw); th = l.size[1] === 'auto' ? NaN : rl(l.size[1], ph); if (tw !== tw) tw = src && th === th ? rw * th / rh : rw; if (th !== th) th = src ? rh * tw / rw : rh; }
  if (tw <= 0 || th <= 0) return; let ox = px, oy = py; if (l.pos) { ox = px + rl(l.pos[0], pw - tw) - (isPct(l.pos[0]) ? 0 : 0); oy = py + rl(l.pos[1], ph - th); }
  const rx = l.rep[0] !== 'no-repeat', ry = l.rep[1] !== 'no-repeat'; void cur;
  const X0 = Math.max(cx, cull[0]), Y0 = Math.max(cy, cull[1]), X1 = Math.min(cx + cw, cull[2]), Y1 = Math.min(cy + ch, cull[3]); if (X1 <= X0 || Y1 <= Y0) return;
  let i0 = 0, i1 = 0, j0 = 0, j1 = 0; if (rx) { i0 = Math.floor((X0 - ox) / tw); i1 = Math.ceil((X1 - ox) / tw) - 1; } if (ry) { j0 = Math.floor((Y0 - oy) / th); j1 = Math.ceil((Y1 - oy) / th) - 1; } if ((i1 - i0 + 1) * (j1 - j0 + 1) > 4000) return;
  const single = ox <= cx + .01 && oy <= cy + .01 && ox + tw >= cx + cw - .01 && oy + th >= cy + ch - .01; const R0 = rshape, round1 = !single && !src && R0 && i0 <= 0 && i1 >= 0 && j0 <= 0 && j1 >= 0 && tw > cw * .8 && th > ch * .8; if (single || round1) { i0 = i1 = j0 = j1 = 0; } else if (R0 && i1 - i0 + j1 - j0 > 0) rshape = null;   /* a rounded box is filled as one shape: one tile (only the border shows its repeats), or square tiles */
  if (im.k === 'linear' && !src && !single && im.stops.every(s => s.c && s.c.s === im.stops[0].c.s)) { fill(im.stops[0].c); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = Math.max(cx, ox + i * tw), q = Math.max(cy, oy + j * th); rectFill(a, q, Math.min(cx + cw, ox + (i + 1) * tw) - a, Math.min(cy + ch, oy + (j + 1) * th) - q); } rshape = R0; return; }
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const tx = ox + i * tw, ty = oy + j * th, a = Math.max(cx, tx), c = Math.max(cy, ty), e = Math.min(cx + cw, tx + tw), f = Math.min(cy + ch, ty + th); if (e <= a || f <= c) continue; if (src) { g.globalAlpha = alpha; g.drawImage(src, (a - tx) / tw * src.width, (c - ty) / th * src.height, (e - a) / tw * src.width, (f - c) / th * src.height, a, c, e - a, f - c); } else gradFill(im, tx, ty, tw, th, a, c, e - a, f - c, b.z); }
  rshape = R0;
}
const bgImgs = new Map(); function bgImage(u) { const e = bgImgs.get(u); if (e) return e.im; const o = { im: null }; bgImgs.set(u, o); host.loadImage(u).then(im => { o.im = im; doc._damage.push([0, 0, doc._vw, doc._vh]); wake(); }, () => { }); return null; }
function resolveStops(im, len1) {   // -> [[position 0..1 along len1, colour]], monotonous
  const s = im.stops.filter(q => q.c), n = s.length, p = s.map(q => q.p === null ? NaN : rl(q.p, len1) / (len1 || 1)); if (!n) return []; if (p[0] !== p[0]) p[0] = 0; if (p[n - 1] !== p[n - 1]) p[n - 1] = 1; let m = p[0]; for (let i = 1; i < n; i++) if (p[i] === p[i]) { p[i] = Math.max(p[i], m); m = p[i]; } for (let i = 1; i < n; i++) if (p[i] !== p[i]) { let j = i; while (p[j] !== p[j]) j++; for (let k = i; k < j; k++) p[k] = p[i - 1] + (p[j] - p[i - 1]) * (k - i + 1) / (j - i + 1); } return s.map((q, i) => [p[i], q.c]);
}
function premul(s) {   // CSS interpolates premultiplied colours, canvas gradients do not: add stops where it matters
  const out = []; for (let i = 0; i < s.length; i++) { const a = s[i], b = s[i + 1]; if (a[1].a === 0) { const p = s[i - 1], q = s[i + 1]; if (p && p[1].a > 0) out.push([a[0], mkC(p[1].r, p[1].g, p[1].b, 0)]); if (q && q[1].a > 0) out.push([a[0], mkC(q[1].r, q[1].g, q[1].b, 0)]); if ((!p || !p[1].a) && (!q || !q[1].a)) out.push(a); } else out.push(a); if (b && a[1].a > 0 && b[1].a > 0 && Math.abs(a[1].a - b[1].a) > .05 && (a[1].r !== b[1].r || a[1].g !== b[1].g || a[1].b !== b[1].b) && b[0] > a[0]) for (const t of [.25, .5, .75]) out.push([a[0] + (b[0] - a[0]) * t, lerpC(a[1], b[1], t)]); } return out;
}
const addStops = (gr, s) => { let last = 0; if (gr.nv) { for (const [p, c] of s) { last = Math.max(last, Math.min(1, p)); gr.s.push([last, c]); } return; } for (const [p, c] of premul(s)) { const q = Math.max(last, Math.min(1, p)); gr.addColorStop(q, c.s); last = q; } };
function clampStops(s) {   // stops outside 0..1 cannot be given to a canvas gradient
  if (s.length < 2 || (s[0][0] >= 0 && s[s.length - 1][0] <= 1)) return s; const at = t => { if (t <= s[0][0]) return s[0][1]; for (let i = 1; i < s.length; i++) if (t <= s[i][0]) { const w = s[i][0] - s[i - 1][0]; return w > 0 ? lerpC(s[i - 1][1], s[i][1], (t - s[i - 1][0]) / w) : s[i][1]; } return s[s.length - 1][1]; }; return [[0, at(0)], ...s.filter(x => x[0] > 0 && x[0] < 1), [1, at(1)]];
}
/* a striped background over a large area (the scan lines) is drawn once into a bitmap and copied from then on */
function stripes(im, tx, ty, tw, th, x, y, w, h) {
  if (g.nv || !im.rep || im.k !== 'linear' || tw * th < 90000 || Math.abs(curM[1]) + Math.abs(curM[2]) > 1e-6 || curM[0] !== PS) return false; const W = Math.ceil(tw * PS), H = Math.ceil(th * PS); if (W * H > 6e6) return false; let c = im._bmp;
  if (!c || c.width !== W || c.height !== H) { c = im._bmp = host.createCanvas(W, H); const G = g, A = alpha, C = cull, M = curM, k = c.getContext('2d'); g = k; alpha = 1; curM = [PS, 0, 0, PS, 0, 0]; k.save(); k.scale(PS, PS); im._raw = true; gradFill(im, 0, 0, tw, th, 0, 0, tw, th); im._raw = false; k.restore(); g = G; alpha = A; cull = C; curM = M; }
  const a = Math.max(x, cull[0]), b = Math.max(y, cull[1]), r = Math.min(x + w, cull[2]), q = Math.min(y + h, cull[3]); if (r <= a || q <= b) return true; g.globalAlpha = alpha; doc._ops++; g.drawImage(c, (a - tx) * PS, (b - ty) * PS, (r - a) * PS, (q - b) * PS, a, b, r - a, q - b); return true;
}
function gradFill(im, tx, ty, tw, th, x, y, w, h) {   // the gradient image of box t, drawn inside x y w h
  if (!im._raw && stripes(im, tx, ty, tw, th, x, y, w, h)) return;
  g.globalAlpha = alpha; doc._ops++;
  if (im.k === 'linear') {
    let ang = im.ang; if (im.corner) { ang = Math.atan2(im.to[1] < 0 ? 1 : -1, im.to[0] > 0 ? 1 : -1); const a = Math.atan2(th, tw); ang = im.to[0] > 0 ? (im.to[1] < 0 ? a : 180 * RAD - a) : (im.to[1] < 0 ? -a : 180 * RAD + a); ang = im.to[0] > 0 ? (im.to[1] < 0 ? Math.atan(th / tw) : Math.PI - Math.atan(th / tw)) : (im.to[1] < 0 ? -Math.atan(th / tw) : Math.PI + Math.atan(th / tw)); } else ang *= RAD;
    const sx = Math.sin(ang), sy = -Math.cos(ang), ln = Math.abs(tw * sx) + Math.abs(th * sy), mx = tx + tw / 2, my = ty + th / 2, s = resolveStops(im, ln); if (!s.length) return; if (s.length === 1) { g.fillStyle = s[0][1].s; rectFill(x, y, w, h); return; }
    if (im.rep) { repLinear(s, ln, sx, sy, mx, my, x, y, w, h); return; }
    const q = clampStops(s); if (hard(q) && (Math.abs(sx) < 1e-6 || Math.abs(sy) < 1e-6)) { for (let i = 0; i < q.length - 1; i++) { if (q[i + 1][0] <= q[i][0]) continue; band(q[i][1], q[i][0] * ln, q[i + 1][0] * ln, ln, sx, sy, mx, my, x, y, w, h); } const a = q[0], z = q[q.length - 1]; if (a[0] > 0) band(a[1], 0, a[0] * ln, ln, sx, sy, mx, my, x, y, w, h); if (z[0] < 1) band(z[1], z[0] * ln, ln, ln, sx, sy, mx, my, x, y, w, h); return; }
    const gr = g.createLinearGradient(mx - sx * ln / 2, my - sy * ln / 2, mx + sx * ln / 2, my + sy * ln / 2); addStops(gr, q); g.fillStyle = gr; rectFill(x, y, w, h);
  } else if (im.k === 'radial') {
    const cx = rl(im.at[0], tw), cy = rl(im.at[1], th); let rx, ry; const dx = [cx, tw - cx], dy = [cy, th - cy], far = /farthest/.test(im.size), F = far ? Math.max : Math.min;
    if (Array.isArray(im.size)) { rx = rl(im.size[0], tw); ry = im.size[1] !== undefined ? rl(im.size[1], th) : rx; } else if (im.shape === 'circle') { if (/side/.test(im.size)) rx = ry = F(...dx, ...dy); else { const d = []; for (const a of dx) for (const c of dy) d.push(Math.hypot(a, c)); rx = ry = F(...d); } } else { rx = F(...dx); ry = F(...dy); if (/corner/.test(im.size)) { rx *= Math.SQRT2; ry *= Math.SQRT2; } }
    let s = resolveStops(im, rx); if (rx <= 0 || ry <= 0) { g.fillStyle = s[s.length - 1][1].s; g.fillRect(x, y, w, h); return; } if (im.rep) { const span = s[s.length - 1][0] - s[0][0], o = [], mxr = 1; if (span > 0) for (let k = Math.floor(-s[0][0] / span); k * span < mxr; k++) for (const q of s) o.push([q[0] + k * span, q[1]]); s = o; } let R = 1; if (s.length && s[s.length - 1][0] > 1) { R = s[s.length - 1][0]; s = s.map(q => [q[0] / R, q[1]]); } const X = tx + cx, Y = ty + cy;
    g.save(); g.translate(X, Y); g.scale(1, ry / rx); const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx * R); addStops(gr, clampStops(s)); g.fillStyle = gr; const P0 = poly, R0 = rshape, k = rx / ry; if (poly) poly = poly.map(p => [p[0] - X, (p[1] - Y) * k]); if (R0 && Math.abs(k - 1) < .01) rshape = [R0[0] - X, R0[1] - Y, R0[2], R0[3], R0[4]]; else rshape = null; rectFill(x - X, (y - Y) * k, w, h * k); poly = P0; rshape = R0; g.restore();
  } else conic(im, tx, ty, tw, th, x, y, w, h);
}
const hard = s => { for (let i = 1; i < s.length; i++) if (s[i][0] > s[i - 1][0] + 1e-9 && s[i][1].s !== s[i - 1][1].s) return false; return true; };
function band(c, a, b, ln, sx, sy, mx, my, x, y, w, h) { if (c.a <= 0) return; fill(c); if (Math.abs(sx) < 1e-6) { const p = my - sy * ln / 2 + sy * a, q = my - sy * ln / 2 + sy * b, t = Math.max(y, Math.min(p, q)), e = Math.min(y + h, Math.max(p, q)); if (e > t) rectFill(x, t, w, e - t); } else { const p = mx - sx * ln / 2 + sx * a, q = mx - sx * ln / 2 + sx * b, t = Math.max(x, Math.min(p, q)), e = Math.min(x + w, Math.max(p, q)); if (e > t) rectFill(t, y, e - t, h); } }
function repLinear(s, ln, sx, sy, mx, my, x, y, w, h) {
  const a0 = s[0][0] * ln, per = (s[s.length - 1][0] - s[0][0]) * ln; if (per <= 0) return; const px = mx - sx * ln / 2, py = my - sy * ln / 2; let lo = Infinity, hi = -Infinity; for (const [X, Y] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { const d = (X - px) * sx + (Y - py) * sy; lo = Math.min(lo, d); hi = Math.max(hi, d); } const k0 = Math.floor((lo - a0) / per), k1 = Math.ceil((hi - a0) / per); if (k1 - k0 > 3000) return; const axis = Math.abs(sx) < 1e-6 || Math.abs(sy) < 1e-6;
  if (hard(s)) {   // stripes: one path per colour
    const by = new Map(); for (let i = 0; i < s.length - 1; i++) if (s[i + 1][0] > s[i][0] && s[i][1].a > 0) { const l = by.get(s[i][1].s) || by.set(s[i][1].s, [s[i][1], []]).get(s[i][1].s); l[1].push([s[i][0] * ln, s[i + 1][0] * ln]); }
    by.forEach(([c, bands]) => { fill(c); g.beginPath(); const nx = -sy, ny = sx, D = w + h + 10; if (!axis) { g.save(); g.rect(x, y, w, h); g.clip(); g.beginPath(); } for (let k = k0; k < k1; k++) for (const [p, q] of bands) { const a = p + k * per, e = q + k * per; if (e < lo || a > hi) continue; if (Math.abs(sx) < 1e-6) { const A = py + sy * a, E = py + sy * e, t = Math.max(y, Math.min(A, E)), z = Math.min(y + h, Math.max(A, E)); if (z > t) pathRect(x, t, w, z - t); } else if (axis) { const A = px + sx * a, E = px + sx * e, t = Math.max(x, Math.min(A, E)), z = Math.min(x + w, Math.max(A, E)); if (z > t) pathRect(t, y, z - t, h); } else { const mid = (x + w / 2 - px) * nx + (y + h / 2 - py) * ny; const P = (d, n) => [px + sx * d + nx * n, py + sy * d + ny * n], A = P(a, mid - D), B = P(a, mid + D), C = P(e, mid + D), E = P(e, mid - D); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.lineTo(C[0], C[1]); g.lineTo(E[0], E[1]); g.closePath(); } } g.fill(); if (!axis) g.restore(); }); return;
  }
  const a = a0 + k0 * per, n = Math.min(120, k1 - k0), L2 = n * per, gr = g.createLinearGradient(px + sx * a, py + sy * a, px + sx * (a + L2), py + sy * (a + L2)); const o = []; for (let k = 0; k < n; k++) for (const q of s) o.push([(k + (q[0] - s[0][0]) * ln / per) / n, q[1]]); addStops(gr, o); g.fillStyle = gr; rectFill(x, y, w, h);
}
function conic(im, tx, ty, tw, th, x, y, w, h) { const cx = tx + rl(im.at[0], tw), cy = ty + rl(im.at[1], th), s = resolveStops(im, 1), R = Math.hypot(tw, th), at = t => { if (t <= s[0][0]) return s[0][1]; for (let i = 1; i < s.length; i++) if (t <= s[i][0]) { const d = s[i][0] - s[i - 1][0]; return d > 0 ? lerpC(s[i - 1][1], s[i][1], (t - s[i - 1][0]) / d) : s[i][1]; } return s[s.length - 1][1]; }; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); const N = hard(s) ? 0 : 96, cut = []; if (N) for (let i = 0; i <= N; i++) cut.push(i / N); for (const q of s) cut.push(Math.min(1, Math.max(0, q[0]))); cut.push(0, 1); cut.sort((a, b) => a - b); for (let i = 1; i < cut.length; i++) { if (cut[i] - cut[i - 1] < 1e-6) continue; const c = at((cut[i] + cut[i - 1]) / 2); if (c.a <= 0) continue; const A = (im.from + cut[i - 1] * 360 - 90) * RAD, B = (im.from + cut[i] * 360 - 90) * RAD + (N ? .004 : 0); fill(c); g.beginPath(); g.moveTo(cx, cy); const st = Math.max(1, Math.ceil((B - A) / .4)); for (let k = 0; k <= st; k++) { const t = A + (B - A) * k / st; g.lineTo(cx + Math.cos(t) * R, cy + Math.sin(t) * R); } g.closePath(); g.fill(); } g.restore(); }

/* ---- offscreen groups: opacity, filter, mask, blend ---- */
/* without filters: a drop-shadow as the soft shadow of the element's own boxes (one draw each); text and pictures get none */
function boxGlow(b, fl) { for (const f of fl) if (f[0] === 'drop-shadow' && f[3] > 0) for (const c of [b, ...b.ch]) { const q = c.st; if (c.w > 0 && c.h > 0 && q && c.kind !== TEXT && ((q.backgroundColor && q.backgroundColor.a > .05) || q.backgroundImage)) { g.globalAlpha = alpha; g.shadow(c.ax + f[1], c.ay + f[2], c.w, c.h, 0, f[3] * 2.2, f[4], 0, 0, 0, 0, 0); doc._ops++; } } }
const cssFilter = (f, k) => f.map(x => x[0] === 'blur' ? 'blur(' + x[1] * k + 'px)' : x[0] === 'drop-shadow' ? 'drop-shadow(' + x[1] * k + 'px ' + x[2] * k + 'px ' + x[3] * k + 'px ' + x[4].s + ')' : x[0] === 'hue-rotate' ? 'hue-rotate(' + x[1] + 'deg)' : x[0] + '(' + x[1] + ')').join(' ');
function offscreen(box, pad, body, after) {   // draws body on its own canvas in device pixels (box: local bounds), lets `after` work on it, then puts it back
  const M = curM.slice(), dv = mapRect(M, box), x0 = Math.floor(dv[0] - pad), y0 = Math.floor(dv[1] - pad), w = Math.ceil(dv[2] + pad) - x0, h = Math.ceil(dv[3] + pad) - y0; if (!(w > 0 && h > 0) || w > 8000 || h > 8000) return;
  const sm = [M[0], M[1], M[2], M[3], M[4] - x0, M[5] - y0], I = inv(sm); if (!I) return; const G = g, A = alpha, C = cull, c = layerCanvas(w, h), k = c.getContext('2d'); const fresh = q => { q.save(); q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 1; q.clearRect(0, 0, w + 1, h + 1); q.setTransform(sm[0], sm[1], sm[2], sm[3], sm[4], sm[5]); };
  fresh(k); g = k; alpha = 1; curM = sm; cull = mapRect(I, [0, 0, w, h]); body(); k.restore();
  const mask = paint => { const mc = layerCanvas(w, h), q = mc.getContext('2d'); fresh(q); g = q; alpha = 1; paint(q); q.restore(); k.save(); k.setTransform(1, 0, 0, 1, 0, 0); k.globalAlpha = 1; k.globalCompositeOperation = 'destination-in'; k.beginPath(); k.rect(0, 0, w, h); k.clip(); if (mc._c) q.end(true); k.drawImage(mc, 0, 0, w, h, 0, 0, w, h); k.restore(); freeCanvas(mc); };
  const res = after(mask); if (c._c) k.end(true); g = G; alpha = A; cull = C; curM = M; g.save(); const J = inv(M); g.transform(J[0], J[1], J[2], J[3], J[4], J[5]); g.globalAlpha = A * res.a; if (res.blend) g.globalCompositeOperation = res.blend; if (res.filter && caps.filter) g.filter = res.filter; g.drawImage(c, 0, 0, w, h, x0, y0, w, h); g.restore(); gCtx = null; freeCanvas(c); doc._ops += 2;
}
function group(b, fn) {
  const st = b.st, v = visual(b), k = curScale(); let pad = 0; if (st.filter) for (const f of st.filter) if (f[0] === 'blur') pad += f[1] * 3 * k; else if (f[0] === 'drop-shadow') pad += (f[3] * 1.5 + Math.max(Math.abs(f[1]), Math.abs(f[2]))) * k;
  const m = pad / k, box = [Math.max(v[0], cull[0] - m), Math.max(v[1], cull[1] - m), Math.min(v[2], cull[2] + m), Math.min(v[3], cull[3] + m)]; if (box[2] <= box[0] || box[3] <= box[1]) return; const op = b.st.opacity;
  offscreen(box, 0, fn, mask => { if (st.maskLayers) mask(() => { for (const l of st.maskLayers) bgPaint(l, b, b.ax, b.ay, b.w, b.h, [0, 0, 0, 0], st); }); return { a: op, blend: st.mixBlendMode !== 'normal' ? st.mixBlendMode : null, filter: st.filter ? cssFilter(st.filter, k) : null }; });
}

/* ---- text ---- */
let gFont = '', gCtx = null, gLs = 0; const fam = f => '"' + f.name + '"';
function setFont(F, i) { const f = F.faces[i], s = F.size + 'px ' + fam(f.f); if (g !== gCtx || gFont !== s) { g.font = s; gFont = s; gCtx = g; } }
function runsAt(F, s, x, ls, fn) { const sh = F.shape(s); for (const r of sh.runs) { fn(r, x); x += r.w + r.n * ls; } }
const cjkBold = (F, i) => F.faces[i].b;
function glyphs(s, x, y, F, ls, st) {   // one string at a baseline; fillStyle and alpha are set by the caller
  if (g.nv) { const c = g.fillStyle; if (F.it) { g.save(); g.transform(1, 0, -.2126, 1, .2126 * y, 0); } runsAt(F, s, x, ls, (r, X) => g.text(r.s, F.faces[r.i].f.name, F.size, X, y, ls, c, F.faces[r.i].b ? F.size * curScale() / 56 : 0)); if (F.it) g.restore(); return; }
  runsAt(F, s, x, ls, (r, X) => { setFont(F, r.i); g.letterSpacing = ls + 'px'; const it = F.it; if (it) { g.save(); g.transform(1, 0, -.2126, 1, .2126 * y, 0); } g.fillText(r.s, X, y); if (cjkBold(F, r.i)) { g.lineWidth = F.size / (F.size < 13 ? 24 : F.size > 36 ? 32 : 28); g.strokeStyle = g.fillStyle; g.lineJoin = 'round'; g.strokeText(r.s, X, y); } if (it) g.restore(); });
}
function text(p, b, l) {
  const st = p.st; if (st.visibility !== 'visible') return; const F = fontOf(st), x = b.ax + p.x; let y = b.ay + l.y + l.base + (p.v || 0); const m = F.size; if (x > cull[2] + m || x + p.w < cull[0] - m) { if (!st.textShadow) return; } y = sn(y); g.save(); gCtx = null; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.globalAlpha = alpha; doc._ops++; const ls = st.letterSpacing;
  if (st.textShadow) for (let i = st.textShadow.length - 1; i >= 0; i--) textShadow(st.textShadow[i], p.s, x, y, F, ls, st, p.w);
  g.fillStyle = st.color.s; if (st.color.a > 0) glyphs(p.s, x, y, F, ls, st);
  const d = decoOf(p.c); if (d) for (const [k, c, z] of d) { fill(c || z.color); g.globalAlpha = alpha; const f0 = F.faces[0].f, t = Math.max(1, Math.round(f0.ult ? f0.ult * z.fontSize : z.fontSize / 16)); let yy; if (k === 'underline') yy = y + Math.round(z.textUnderlineOffset !== 'auto' ? rl(z.textUnderlineOffset, z.fontSize) : Math.max(1, -(f0.ulp || -.1) * z.fontSize - t / 2)); else yy = Math.round(y - F.size * .33); g.fillRect(x, yy, p.w, t); }
  g.restore();
}
function decoOf(t) { let out = null; for (let b = t.par; b; b = b.par) { const s = b.st; if (s.textDecorationLine !== 'none' && !b.anon) for (const k of s.textDecorationLine.split(' ')) (out || (out = [])).push([k, s.textDecorationColor, s]); if (b.kind !== INLINE && !b.anon && (isAbs(s) || (b.par && (b.kind !== BLOCK || s.display === 'inline-block')))) break; } return out; }
function textShadow(s, str, x, y, F, ls, st, w) {
  if (g.nv && s.b > 0) { const k = curScale(), sg = s.b / 2 * k, sw = F.size * k * (F.faces[0].b ? .16 : .12), a = Math.min(1, .5 * sw / (sw + sg)) * s.c.a; runsAt(F, str, x + s.x, ls, (r, X) => g.glow(r.s, F.faces[r.i].f.name, F.size, X, y + s.y, ls, s.c, a, s.b * k * 1.1)); return; }
  if (s.b > 0 && !caps.shadow) { blurText(s, str, x, y, F, ls, st, w); return; } if (s.b <= 0) { g.fillStyle = s.c.s; glyphs(str, x + s.x, y + s.y, F, ls, st); return; }
  g.save(); gCtx = null; const [dx, dy] = caster(s.c, s.b); glyphs(str, x + s.x - dx, y + s.y - dy, F, ls, st); g.restore(); gCtx = null;
}
function marker(b) { const l = b.lines[0], F = fontOf(b.st), r = F.size * .18; fill(b.st.color); g.beginPath(); g.arc(b.ax - F.size * .75, b.ay + l.y + l.base - F.size * .33, r, 0, 6.2832); g.fill(); }

/* ---- replaced elements ---- */
function replaced(b) {
  const el = b.el, x = b.ax + b.bl + b.pl, y = b.ay + b.bt + b.pt, w = b.w - boxX(b), h = b.h - boxY(b), t = el._t; if (!vis([x - 2, y - 2, x + w + 2, y + h + 2])) return; doc._ops++;
  if (t === 'canvas' || t === 'img') { const im = t === 'canvas' ? el._hc : el._img; if (!im || !el.width || !el.height || w <= 0 || h <= 0) return; g.globalAlpha = alpha; const f = b.st.objectFit; const iw = t === 'canvas' ? el.width : im.width, ih = t === 'canvas' ? el.height : im.height; g.imageSmoothingEnabled = b.st.imageRendering !== 'pixelated'; if (f === 'cover' || f === 'contain') { const k = (f === 'cover' ? Math.max : Math.min)(w / iw, h / ih), W = iw * k, H = ih * k; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.drawImage(im, x + (w - W) / 2, y + (h - H) / 2, W, H); g.restore(); } else g.drawImage(im, x, y, w, h); g.imageSmoothingEnabled = true; return; }
  if (t === 'svg') { paintSvg(el, b, x, y, w, h); return; }
  control(el, b, x, y, w, h);
}
function control(el, b, x, y, w, h) {
  const st = b.st, F = fontOf(st), z = b.z, ty = el._t === 'input' ? el.type : el._t;
  if (ty === 'checkbox' || ty === 'radio') { const on = el.checked, ac = st.accentColor || mkC(0, 117, 255, 1), q = Math.min(w, h), X = Math.round(x + (w - q) / 2), Y = Math.round(y + (h - q) / 2), R = q * .15; g.globalAlpha = alpha; g.fillStyle = on ? ac.s : '#fff'; g.beginPath(); rrect(X, Y, q, q, [[R, R], [R, R], [R, R], [R, R]]); g.fill(); if (on) { const lum = ac.r * .3 + ac.g * .59 + ac.b * .11; g.strokeStyle = lum > 150 ? '#000' : '#fff'; g.lineWidth = q * .13; g.beginPath(); g.moveTo(X + q * .2, Y + q * .52); g.lineTo(X + q * .42, Y + q * .73); g.lineTo(X + q * .8, Y + q * .28); g.stroke(); } else { g.strokeStyle = '#767676'; g.lineWidth = z; g.stroke(); } return; }
  if (ty === 'range') { const mn = +(el.min || 0), mx = +(el.max || 100), k = (el.value - mn) / (mx - mn || 1), ac = st.accentColor || mkC(0, 117, 255, 1), r = 8 * z; g.globalAlpha = alpha; g.fillStyle = '#efefef'; g.fillRect(x, y + h / 2 - 3 * z, w, 6 * z); g.fillStyle = ac.s; g.fillRect(x, y + h / 2 - 3 * z, w * k, 6 * z); g.beginPath(); g.arc(x + r + (w - 2 * r) * k, y + h / 2, r, 0, 6.2832); g.fill(); return; }
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); gCtx = null; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; const lh = lineH(st), by = Math.round((ty === 'textarea' ? y : y + (h - lh) / 2) + Math.floor((lh - F.asc - F.desc) / 2) + F.asc); let s = ty === 'select' ? (el.options[el.selectedIndex] || { text: '' }).text : el.value, col = st.color; const foc = doc._focus === el;
  if (ty === 'password') s = '•'.repeat([...s].length); if (!s && ty !== 'select' && el.placeholder) { s = el.placeholder; const ps = computeStyle(el, st, 'placeholder'); col = ps ? ps.color : mkC(117, 117, 117, 1); if (ps && ps.opacity < 1) g.globalAlpha = alpha * ps.opacity; } s = transformText(s, st.textTransform); g.globalAlpha = alpha; g.fillStyle = col.s;
  if (ty === 'textarea') { let yy = by; for (const ln of wrapLines(s, st, w)) { glyphs(ln, x, yy, F, st.letterSpacing, st); yy += lh; } } else { const cw = textW(s.slice(0, el.selectionEnd), st), sc = ty === 'select' ? 0 : Math.max(0, cw - w + 2 * z), X = ty !== 'select' && st.textAlign === 'center' ? Math.max(x, x + (w - textW(s, st)) / 2) : x - sc; if (foc && el.value && el.selectionStart !== el.selectionEnd) { const a = textW(s.slice(0, el.selectionStart), st); g.fillStyle = 'rgba(80,140,255,.5)'; g.fillRect(X + a, by - F.asc, cw - a, F.asc + F.desc); g.fillStyle = col.s; } if (s) glyphs(s, X, by, F, st.letterSpacing, st); if (foc && ty !== 'select' && (doc._now * 2 | 0) % 2 === 0) { g.fillStyle = (st.caretColor || st.color).s; g.fillRect(Math.round(X + (el.value ? cw : 0)), by - F.asc, Math.max(1, Math.round(z)), F.asc + F.desc); } }
  if (ty === 'select') { g.strokeStyle = st.color.s; g.lineWidth = 1.5 * z; const ax = x + w - 10 * z, ay = y + h / 2; g.beginPath(); g.moveTo(ax - 4 * z, ay - 2 * z); g.lineTo(ax, ay + 2 * z); g.lineTo(ax + 4 * z, ay - 2 * z); g.stroke(); } g.restore(); gCtx = null;
}
function wrapLines(s, st, w) { const out = []; for (const para of s.split('\n')) { let cur = ''; for (const seg of segments(para, st, true)) { const t = seg.s + ' '.repeat(seg.ns); if (cur && textW(cur + seg.s, st) > w) { out.push(cur); cur = t; } else cur += t; } out.push(cur); } return out; }

/* ===== 61-svg.js ===== */
/* ---- inline SVG: shapes, groups, gradients, clips, masks (black / white), blur; turbulence and displacement are skipped ---- */
const SVGP = new Set(['fill', 'stroke', 'stroke-width', 'opacity', 'color', 'display', 'visibility', 'font-size', 'font-family', 'font-weight', 'letter-spacing', 'overflow', 'filter', 'pointer-events']);
function svgPres(el) { let r = null; el._at.forEach((v, k) => { if (SVGP.has(k) && P[k]) { v = el.getAttribute(k); (r || (r = [])).push({ p: P[k], v: k === 'font-size' && unitOf(v) && !unitOf(v).u ? v + 'px' : v, w: false }); } }); return r; }
const pathCache = new Map();
function parsePath(d) {   // -> flat list of absolute commands: ['M', x, y, 'L', x, y, 'C', ..., 'Q', ..., 'Z']
  let r = pathCache.get(d); if (r) return r; r = []; const t = d.match(/[a-df-z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) || []; let i = 0, c = '', x = 0, y = 0, sx = 0, sy = 0, px = 0, py = 0, pc = ''; const n = () => +t[i++];
  while (i < t.length) {
    if (/[a-z]/i.test(t[i])) c = t[i++]; else if (!c) { i++; continue; } const R = c === c.toLowerCase(), C = c.toUpperCase(), ox = R ? x : 0, oy = R ? y : 0;
    if (C === 'Z') { r.push('Z'); x = sx; y = sy; pc = 'Z'; continue; }
    if (C === 'M') { x = ox + n(); y = oy + n(); sx = x; sy = y; r.push('M', x, y); c = R ? 'l' : 'L'; } else if (C === 'L') { x = ox + n(); y = oy + n(); r.push('L', x, y); } else if (C === 'H') { x = ox + n(); r.push('L', x, y); } else if (C === 'V') { y = oy + n(); r.push('L', x, y); }
    else if (C === 'C') { const a = ox + n(), b = oy + n(); px = ox + n(); py = oy + n(); x = ox + n(); y = oy + n(); r.push('C', a, b, px, py, x, y); } else if (C === 'S') { const a = /[CS]/.test(pc) ? 2 * x - px : x, b = /[CS]/.test(pc) ? 2 * y - py : y; px = ox + n(); py = oy + n(); x = ox + n(); y = oy + n(); r.push('C', a, b, px, py, x, y); }
    else if (C === 'Q') { px = ox + n(); py = oy + n(); x = ox + n(); y = oy + n(); r.push('Q', px, py, x, y); } else if (C === 'T') { px = /[QT]/.test(pc) ? 2 * x - px : x; py = /[QT]/.test(pc) ? 2 * y - py : y; x = ox + n(); y = oy + n(); r.push('Q', px, py, x, y); }
    else if (C === 'A') { const s = t.slice(i, i + 7); let rx = Math.abs(n()), ry = Math.abs(n()), ph = n() * RAD, fl = t[i++], sw; if (fl.length > 1) { t.splice(i, 0, ...(fl.length > 2 ? [fl[1], fl.slice(2)] : [fl[1]])); fl = fl[0]; } sw = t[i++]; if (sw.length > 1) { t.splice(i, 0, sw.slice(1)); sw = sw[0]; } void s; const X = ox + n(), Y = oy + n(); arc(r, x, y, rx, ry, ph, +fl, +sw, X, Y); x = X; y = Y; } else { i++; }
    pc = C;
  }
  if (pathCache.size > 800) pathCache.clear(); pathCache.set(d, r); return r;
}
function arc(r, x1, y1, rx, ry, ph, fl, sw, x2, y2) {   // SVG arc -> cubic pieces
  if (!rx || !ry) { r.push('L', x2, y2); return; } const c = Math.cos(ph), s = Math.sin(ph), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, x = c * dx + s * dy, y = -s * dx + c * dy, l = x * x / (rx * rx) + y * y / (ry * ry); if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); } if (!x && !y) return;
  let k = Math.max(0, (rx * rx * ry * ry - rx * rx * y * y - ry * ry * x * x) / (rx * rx * y * y + ry * ry * x * x)); k = Math.sqrt(k) * (fl === sw ? -1 : 1); const cx0 = k * rx * y / ry, cy0 = -k * ry * x / rx, cx = c * cx0 - s * cy0 + (x1 + x2) / 2, cy = s * cx0 + c * cy0 + (y1 + y2) / 2, a1 = Math.atan2((y - cy0) / ry, (x - cx0) / rx); let da = Math.atan2((-y - cy0) / ry, (-x - cx0) / rx) - a1; if (!sw && da > 0) da -= 2 * Math.PI; if (sw && da < 0) da += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(da) / (Math.PI / 2) - 1e-6)), d = da / n, q = 4 / 3 * Math.tan(d / 4), at = (u, v) => [cx + c * rx * u - s * ry * v, cy + s * rx * u + c * ry * v]; for (let i = 0; i < n; i++) { const a = a1 + i * d, b = a + d, C1 = at(Math.cos(a) - q * Math.sin(a), Math.sin(a) + q * Math.cos(a)), C2 = at(Math.cos(b) + q * Math.sin(b), Math.sin(b) - q * Math.cos(b)), E = at(Math.cos(b), Math.sin(b)); r.push('C', C1[0], C1[1], C2[0], C2[1], E[0], E[1]); }
}
function tracePath(p, sink) { for (let i = 0; i < p.length;) { switch (p[i++]) { case 'M': sink.moveTo(p[i++], p[i++]); break; case 'L': sink.lineTo(p[i++], p[i++]); break; case 'C': sink.bezierCurveTo(p[i++], p[i++], p[i++], p[i++], p[i++], p[i++]); break; case 'Q': sink.quadraticCurveTo(p[i++], p[i++], p[i++], p[i++]); break; case 'Z': sink.closePath(); break; } } }
const pathBox = p => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < p.length;) { const k = p[i++], n = k === 'Z' ? 0 : k === 'C' ? 6 : k === 'Q' ? 4 : 2; for (let j = 0; j < n; j += 2) { const x = p[i + j], y = p[i + j + 1]; a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } i += n; } return [a, b, c, d]; };
const numA = (el, n, d) => { const v = el.getAttribute(n); return v === null ? d || 0 : parseFloat(v) || 0; };
function shapeOf(el) {
  switch (el._t) {
    case 'path': return parsePath(el.getAttribute('d') || ''); case 'rect': { const x = numA(el, 'x'), y = numA(el, 'y'), w = numA(el, 'width'), h = numA(el, 'height'), r = Math.min(numA(el, 'rx', numA(el, 'ry')), w / 2, h / 2); return r ? parsePath(`M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`) : ['M', x, y, 'L', x + w, y, 'L', x + w, y + h, 'L', x, y + h, 'Z']; }
    case 'circle': case 'ellipse': { const x = numA(el, 'cx'), y = numA(el, 'cy'), rx = el._t === 'circle' ? numA(el, 'r') : numA(el, 'rx'), ry = el._t === 'circle' ? rx : numA(el, 'ry'); return parsePath(`M${x - rx} ${y}A${rx} ${ry} 0 0 1 ${x + rx} ${y}A${rx} ${ry} 0 0 1 ${x - rx} ${y}Z`); }
    case 'line': return ['M', numA(el, 'x1'), numA(el, 'y1'), 'L', numA(el, 'x2'), numA(el, 'y2')]; case 'polyline': case 'polygon': { const v = (el.getAttribute('points') || '').split(/[\s,]+/).filter(Boolean).map(Number), r = []; for (let i = 0; i + 1 < v.length; i += 2) r.push(i ? 'L' : 'M', v[i], v[i + 1]); if (el._t === 'polygon') r.push('Z'); return r; }
  } return null;
}
function attrM(s) { let m = [1, 0, 0, 1, 0, 0]; const re = /(\w+)\s*\(([^)]*)\)/g; let x; while ((x = re.exec(s))) { const a = x[2].split(/[\s,]+/).filter(Boolean).map(Number); switch (x[1]) { case 'translate': m = mulM(m, [1, 0, 0, 1, a[0], a[1] || 0]); break; case 'scale': m = mulM(m, [a[0], 0, 0, a.length > 1 ? a[1] : a[0], 0, 0]); break; case 'rotate': { const c = Math.cos(a[0] * RAD), s1 = Math.sin(a[0] * RAD); if (a.length > 2) m = mulM(mulM(mulM(m, [1, 0, 0, 1, a[1], a[2]]), [c, s1, -s1, c, 0, 0]), [1, 0, 0, 1, -a[1], -a[2]]); else m = mulM(m, [c, s1, -s1, c, 0, 0]); break; } case 'skewX': m = mulM(m, [1, 0, Math.tan(a[0] * RAD), 1, 0, 0]); break; case 'matrix': m = mulM(m, a); break; } } return m; }
const refId = v => { const m = /url\(\s*["']?#([^"')]+)/.exec(v || ''); return m && doc.getElementById(m[1]); };
function svgPaint(v, st, bb) {   // fill / stroke value -> canvas style
  if (!v) return null; if (typeof v !== 'string') return v.a > 0 ? v.s : null; const gr = refId(v); if (!gr) return null; const u = gr.getAttribute('gradientUnits') === 'userSpaceOnUse', pc = (n, d) => { const s = gr.getAttribute(n); const q = s === null ? d : s; return /%$/.test(q) ? parseFloat(q) / 100 : parseFloat(q); }, W = bb[2] - bb[0], H = bb[3] - bb[1]; let o; const X = t => u ? t : bb[0] + t * W, Y = t => u ? t : bb[1] + t * H;
  if (gr._t === 'linearGradient') o = g.createLinearGradient(X(pc('x1', '0')), Y(pc('y1', '0')), X(pc('x2', '1')), Y(pc('y2', '0'))); else o = g.createRadialGradient(X(pc('cx', '.5')), Y(pc('cy', '.5')), 0, X(pc('cx', '.5')), Y(pc('cy', '.5')), pc('r', '.5') * (u ? 1 : Math.max(W, H)));
  for (const s of gr._c) if (s._t === 'stop') { const c = color(s.getAttribute('stop-color') || (s._st && s._st.getPropertyValue('stop-color')) || '#000', st.color) || BLACK, a = s.getAttribute('stop-opacity'); const of = s.getAttribute('offset') || '0'; o.addColorStop(Math.max(0, Math.min(1, /%$/.test(of) ? parseFloat(of) / 100 : +of)), a === null ? c.s : mkC(c.r, c.g, c.b, c.a * a).s); } return o;
}
function paintSvg(el, b, x, y, w, h) {
  const vb = (el.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number), has = vb.length === 4 && vb[2] > 0 && vb[3] > 0; let sx = b.z, sy = b.z, tx = x, ty = y; if (has) { const pa = el.getAttribute('preserveAspectRatio') || 'xMidYMid meet'; sx = w / vb[2]; sy = h / vb[3]; if (!/none/.test(pa)) { const s = /slice/.test(pa) ? Math.max(sx, sy) : Math.min(sx, sy); const fx = /xMin/.test(pa) ? 0 : /xMax/.test(pa) ? 1 : .5, fy = /YMin/.test(pa) ? 0 : /YMax/.test(pa) ? 1 : .5; tx += (w - vb[2] * s) * fx; ty += (h - vb[3] * s) * fy; sx = sy = s; } tx -= vb[0] * sx; ty -= vb[1] * sy; }
  g.save(); if (b.st.overflowX !== 'visible' && el.getAttribute('overflow') !== 'visible') { g.beginPath(); g.rect(x, y, w, h); g.clip(); } g.transform(sx, 0, 0, sy, tx, ty); const Z = pushM([sx, 0, 0, sy, tx, ty]), C = cull; cull = mapRect(inv([sx, 0, 0, sy, tx, ty]), cull); for (const c of el._c) if (c.nodeType === 1) svgNode(c, b.z, b.st); cull = C; popM(Z); g.restore();
}
const SVGSKIP = new Set(['defs', 'linearGradient', 'radialGradient', 'filter', 'mask', 'clipPath', 'symbol', 'title', 'desc', 'style']);
function svgNode(el, z, pst) {
  if (SVGSKIP.has(el._t)) return; const st = el._as || el._cs || pst; if (st.display === 'none' || st.opacity === 0) return; const at = el.getAttribute('transform'); let m = at ? attrM(at) : null;
  if (st.transform) { m = [1, 0, 0, 1, 0, 0]; for (const f of st.transform) { const k = f[0]; if (k === 't') m = mulM(m, [1, 0, 0, 1, rl(f[1], 0) / z, rl(f[2], 0) / z]); else if (k === 's') m = mulM(m, [f[1], 0, 0, f[2], 0, 0]); else if (k === 'r') { const c = Math.cos(f[1] * RAD), s = Math.sin(f[1] * RAD); m = mulM(m, [c, s, -s, c, 0, 0]); } else if (k === 'k') m = mulM(m, [1, Math.tan(f[2] * RAD), Math.tan(f[1] * RAD), 1, 0, 0]); } }
  const cl = refId(el.getAttribute('clip-path')), mk = refId(el.getAttribute('mask')), fl = refId(el.getAttribute('filter')), bl = fl && fl._c.find(c => c._t === 'feGaussianBlur'); let Z = null; const C = cull; if (m) { g.save(); g.transform(m[0], m[1], m[2], m[3], m[4], m[5]); Z = pushM(m); const i = inv(m); if (i) cull = mapRect(i, cull); }
  if (cl) { g.save(); g.beginPath(); for (const c of cl._c) { const s = c.nodeType === 1 && shapeOf(c); if (s) tracePath(s, g); } g.clip(); }
  const A = alpha, body = () => { if (el._t === 'g' || el._t === 'svg' || el._t === 'a') { for (const c of el._c) if (c.nodeType === 1) svgNode(c, z, st); } else if (el._t === 'use') { const r = doc.getElementById((el.getAttribute('href') || el.getAttribute('xlink:href') || '').slice(1)); if (r) { g.save(); g.translate(numA(el, 'x'), numA(el, 'y')); svgNode(r, z, st); g.restore(); } } else svgShape(el, st, z); };
  if ((mk || bl) && (caps.filter || mk)) svgGroup(body, mk, bl ? numA(bl, 'stdDeviation') : 0, st, z, el); else { alpha *= st.opacity; body(); alpha = A; }
  if (cl) g.restore(); if (m) { popM(Z); g.restore(); } cull = C;
}
function svgShape(el, st, z) {
  if (st.visibility !== 'visible') return; if (el._t === 'text') { const F = fontOf(st); g.save(); const k = 1 / z; g.scale(k, k); g.globalAlpha = alpha; const f = svgPaint(st.fill, st, [0, 0, 1, 1]); if (f) { g.fillStyle = f; const s = el.textContent.trim(), an = el.getAttribute('text-anchor'), w = textW(s, st); gCtx = null; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; glyphs(s, numA(el, 'x') * z - (an === 'middle' ? w / 2 : an === 'end' ? w : 0), numA(el, 'y') * z, F, st.letterSpacing, st); gCtx = null; } g.restore(); return; }
  const p = shapeOf(el); if (!p || !p.length) return; const bb = el._pb && el._pp === p ? el._pb : (el._pp = p, el._pb = pathBox(p)), sw = st.stroke ? st.strokeWidth : 0; if (bb[2] + sw < cull[0] || bb[0] - sw > cull[2] || bb[3] + sw < cull[1] || bb[1] - sw > cull[3]) return; doc._ops++;
  g.globalAlpha = alpha * numA(el, 'fill-opacity', 1); g.beginPath(); tracePath(p, g); const f = svgPaint(st.fill, st, bb); if (f) { g.fillStyle = f; if (up(el, 'fill-rule') === 'evenodd') g.fill('evenodd'); else g.fill(); }
  const s = svgPaint(st.stroke, st, bb); if (s && sw > 0) { g.globalAlpha = alpha * numA(el, 'stroke-opacity', 1); g.strokeStyle = s; g.lineWidth = sw; g.lineCap = up(el, 'stroke-linecap') || 'butt'; g.lineJoin = up(el, 'stroke-linejoin') || 'miter'; const d = up(el, 'stroke-dasharray'); if (d && d !== 'none' && g.setLineDash) g.setLineDash(d.split(/[\s,]+/).map(Number)); g.stroke(); if (d && g.setLineDash) g.setLineDash([]); }
}
const up = (el, n) => { for (; el && el.nodeType === 1; el = el.parentNode) { const v = el.getAttribute(n); if (v !== null) return v; if (el._t === 'svg') break; } return null; };
/* a group on its own canvas, then masked (white keeps, black cuts) and blurred */
function svgGroup(body, mask, blur, st) {
  const k = curScale(), m = blur * 3; offscreen([cull[0] - m, cull[1] - m, cull[2] + m, cull[3] + m], 0, body, cut => {
    if (mask) cut(q => { for (const c of mask._c) { const s = c.nodeType === 1 && shapeOf(c); if (!s) continue; const f = (c._cs || st).fill, lum = f && f.r !== undefined ? (f.r * .2126 + f.g * .7152 + f.b * .0722) / 255 * f.a : 0; q.globalAlpha = 1; q.globalCompositeOperation = 'destination-out'; q.fillStyle = '#fff'; q.beginPath(); tracePath(s, q); q.fill(); if (lum > 0) { q.globalCompositeOperation = 'source-over'; q.globalAlpha = lum; q.beginPath(); tracePath(s, q); q.fill(); } } q.globalCompositeOperation = 'source-over'; });
    return { a: st.opacity, filter: blur > 0 ? 'blur(' + blur * k + 'px)' : null }; });
}

/* ===== 62-record.js ===== */
/* ---- the display list: a stand-in for a 2D context that writes numbers into an array; the host plays the array natively in one call (cpp/UiPlay.cpp) ---- */
const OP = { Save: 1, Restore: 2, Transform: 3, SetTransform: 4, ClearRect: 5, Scissor: 6, BeginPath: 7, MoveTo: 8, LineTo: 9, Bezier: 10, Quad: 11, Close: 12, Rect: 13, RoundRect: 14, Hole: 15, Fill: 16, Stroke: 17, FillColor: 18, FillLinear: 19, FillRadial: 20, FillObject: 21, StrokeColor: 22, FillRect: 23, Text: 24, Glow: 25, Image: 26, Alpha: 27, Composite: 28, Shadow: 29, InsetShadow: 30, AntiAlias: 31, Blur: 32, NoBlur: 33, FillRectSharp: 34 };
const NCOMP = { 'source-over': 0, 'source-in': 1, 'source-out': 2, 'source-atop': 3, 'destination-over': 4, 'destination-in': 5, 'destination-out': 6, 'destination-atop': 7, lighter: 8, copy: 9, xor: 10, screen: 11 }, NCAP = { butt: 0, round: 1, square: 2 }, NJOIN = { round: 1, bevel: 3, miter: 4 };
class RecGradient { constructor(t, a) { this.t = t; this.a = a; this.s = []; this.nv = true; } addColorStop(p, c) { this.s.push([p, typeof c === 'string' ? color(c) || CLEAR : c]); } }
class Rec {
  constructor(cv) { this.nv = true; this.canvas = this.cv = cv; this.real = cv.getContext('2d'); this.b = new Float32Array(1 << 15); this.n = 0; this.strs = []; this.sm = new Map(); this.objs = []; this.om = new Map(); this.grads = new Map(); this.P = []; this.subs = 0; this.st = []; this.reset(); }
  reset() { this.fillStyle = '#000'; this.strokeStyle = '#000'; this.globalAlpha = 1; this.lineWidth = 1; this.lineCap = 'butt'; this.lineJoin = 'miter'; this.globalCompositeOperation = 'source-over'; this.filter = 'none'; this._a = 1; this._c = 'source-over'; this._sharp = true; this._sk = 0; }
  room(k) { if (this.n + k > this.b.length) { const o = this.b; this.b = new Float32Array(o.length * 2 + k); this.b.set(o); } return this.b; }
  w(...a) { const b = this.room(a.length); let n = this.n; for (let i = 0; i < a.length; i++) b[n++] = a[i]; this.n = n; }
  w1(a) { const b = this.room(1); b[this.n++] = a; } w5(o, x, y, w, h) { const b = this.room(5), n = this.n; b[n] = o; b[n + 1] = x; b[n + 2] = y; b[n + 3] = w; b[n + 4] = h; this.n = n + 5; }
  str(s) { let i = this.sm.get(s); if (i === undefined) { i = this.strs.length; this.strs.push(s); this.sm.set(s, i); } return i; } obj(o) { let i = this.om.get(o); if (i === undefined) { i = this.objs.length; this.objs.push(o); this.om.set(o, i); } return i; }
  save() { this.st.push([this.fillStyle, this.strokeStyle, this.globalAlpha, this.lineWidth, this.globalCompositeOperation, this.filter, this._a, this._c, this._sk]); this.w1(OP.Save); }
  restore() { const s = this.st.pop(); if (!s) return;[this.fillStyle, this.strokeStyle, this.globalAlpha, this.lineWidth, this.globalCompositeOperation, this.filter, this._a, this._c, this._sk] = s; this.w1(OP.Restore); }
  transform(a, b, c, d, e, f) { if (Math.abs(b) + Math.abs(c) > 1e-6) this._sk++; this.w(OP.Transform, a, b, c, d, e, f); } setTransform(a, b, c, d, e, f) { this._sk = Math.abs(b) + Math.abs(c) > 1e-6 ? 1 : 0; this.w(OP.SetTransform, a, b, c, d, e, f); } scale(x, y) { this.w(OP.Transform, x, 0, 0, y, 0, 0); } translate(x, y) { this.w(OP.Transform, 1, 0, 0, 1, x, y); }
  mode() { if (this._a !== this.globalAlpha) { this._a = this.globalAlpha; const b = this.room(2); b[this.n++] = OP.Alpha; b[this.n++] = this._a; } if (this._c !== this.globalCompositeOperation) { this._c = this.globalCompositeOperation; this.w(OP.Composite, NCOMP[this._c] || 0); } }
  clearRect(x, y, w, h) { this.w5(OP.ClearRect, x, y, w, h); }
  beginPath() { this.P = []; this.subs = 0; this.one = null; } moveTo(x, y) { this.P.push(OP.MoveTo, x, y); this.subs++; this.one = null; } lineTo(x, y) { this.P.push(OP.LineTo, x, y); } bezierCurveTo(a, b, c, d, e, f) { this.P.push(OP.Bezier, a, b, c, d, e, f); } quadraticCurveTo(a, b, c, d) { this.P.push(OP.Quad, a, b, c, d); } closePath() { this.P.push(OP.Close); }
  rect(x, y, w, h) { this.P.push(OP.Rect, x, y, w, h); this.subs++; this.one = this.subs === 1 ? [x, y, w, h] : null; }
  arc(x, y, r, a0, a1) { const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 1.5708 - 1e-6)), d = (a1 - a0) / n, k = 4 / 3 * Math.tan(d / 4); let c = Math.cos(a0), s = Math.sin(a0); if (this.P.length && this.P[this.P.length - 1] !== OP.Close) this.lineTo(x + r * c, y + r * s); else this.moveTo(x + r * c, y + r * s); for (let i = 1; i <= n; i++) { const a = a0 + d * i, c2 = Math.cos(a), s2 = Math.sin(a); this.bezierCurveTo(x + r * (c - k * s), y + r * (s + k * c), x + r * (c2 + k * s2), y + r * (s2 - k * c2), x + r * c2, y + r * s2); c = c2; s = s2; } }
  /* the recorded path; with evenodd, contours that lie inside an odd number of others become holes */
  emit(eo) {
    const P1 = this.P, b = this.room(P1.length + this.subs * 2 + 2); let n = this.n; b[n++] = OP.BeginPath; if (!eo || this.subs < 2) { for (let i = 0; i < P1.length; i++) b[n++] = P1[i]; this.n = n; return; }
    const S = []; let cur = null; for (let i = 0; i < P1.length;) { const o = P1[i], k = o === OP.MoveTo || o === OP.LineTo ? 2 : o === OP.Bezier ? 6 : o === OP.Quad || o === OP.Rect ? 4 : 0; if (o === OP.MoveTo || o === OP.Rect) { cur = { i, e: 0, p: [] }; S.push(cur); } if (cur) { if (o === OP.Rect) { const [x, y, w, h] = P1.slice(i + 1, i + 5); cur.p.push([x, y], [x + w, y], [x + w, y + h], [x, y + h]); } else if (k) cur.p.push([P1[i + k - 1], P1[i + k]]); } i += k + 1; if (cur) cur.e = i; }
    const inside = (q, p) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > q[1]) !== (p[j][1] > q[1]) && q[0] < (p[j][0] - p[i][0]) * (q[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };
    for (const s of S) { let A = 0; s.p.forEach((q, i) => { const r = s.p[(i + 1) % s.p.length]; A += q[0] * r[1] - r[0] * q[1]; }); s.A = Math.abs(A); }   /* only a larger contour can hold another: the test point of a rounded box can lie within its own hole */
    for (const s of S) { let d = 0; const m = s.p[0], q = s.p.length > 2 ? [(s.p[0][0] + s.p[1][0] + s.p[2][0]) / 3, (s.p[0][1] + s.p[1][1] + s.p[2][1]) / 3] : m; for (const t of S) if (t !== s && t.A > s.A && (inside(q, t.p) || inside(m, t.p) && !inside(t.p[0], s.p))) d++; for (let i = s.i; i < s.e; i++) b[n++] = P1[i]; if (d & 1) b[n++] = OP.Hole; } this.n = n;
  }
  paint(s) {   // the current fill style; false = nothing to draw
    if (typeof s === 'string') { const c = color(s) || BLACK; if (c.a <= 0) return false; const b = this.room(5); let n = this.n; b[n++] = OP.FillColor; b[n++] = c.r / 255; b[n++] = c.g / 255; b[n++] = c.b / 255; b[n++] = c.a; this.n = n; return true; }
    const q = s.s; if (!q.length) return false; const C = c => [c.r / 255, c.g / 255, c.b / 255, c.a]; let u = q; if (u.length > 2) { u = [q[0]]; for (let i = 1; i < q.length; i++) if (!(q[i][1].s === u[u.length - 1][1].s && (i + 1 >= q.length || q[i + 1][1].s === q[i][1].s))) u.push(q[i]); if (u.length > 2 && u[0][1].s === u[1][1].s) u.shift(); }
    if (u.length === 1) return this.paint(u[0][1].s); if (u.length === 2) { let [p0, c0] = u[0], [p1, c1] = u[1]; if (p1 - p0 < 1e-4) p1 = p0 + 1e-4; c0 = C(c0); c1 = C(c1); if (c0[3] === 0) { c0 = [c1[0], c1[1], c1[2], 0]; } if (c1[3] === 0) { c1 = [c0[0], c0[1], c0[2], 0]; } const a = s.a; if (s.t === 'l') { const dx = a[2] - a[0], dy = a[3] - a[1]; this.w(OP.FillLinear, a[0] + dx * p0, a[1] + dy * p0, a[0] + dx * p1, a[1] + dy * p1, ...c0, ...c1); } else this.w(OP.FillRadial, a[3], a[4], a[5] * p0, a[5] * p1, ...c0, ...c1); return true; }
    const key = s.t + s.a.map(v => v.toFixed(2)) + q.map(x => x[0].toFixed(4) + x[1].s); let G1 = this.grads.get(key); if (!G1) { G1 = s.t === 'l' ? this.real.createLinearGradient(...s.a) : this.real.createRadialGradient(...s.a); let last = 0; for (const [p, c] of premul(q)) { const v = Math.max(last, Math.min(1, p)); G1.addColorStop(v, c.s); last = v; } if (this.grads.size > 200) this.grads.clear(); this.grads.set(key, G1); } this.w(OP.FillObject, this.obj(G1)); return true;
  }
  fill(rule) { this.mode(); if (!this.paint(this.fillStyle)) return; this.emit(rule === 'evenodd'); this.w1(OP.Fill); }
  stroke() { const c = color(typeof this.strokeStyle === 'string' ? this.strokeStyle : '#fff') || BLACK; if (c.a <= 0) return; this.mode(); this.w(OP.StrokeColor, c.r / 255, c.g / 255, c.b / 255, c.a); this.emit(false); this.w(OP.Stroke, this.lineWidth, NCAP[this.lineCap] || 0, NJOIN[this.lineJoin] || 4); }
  strokeRect(x, y, w, h) { this.beginPath(); this.rect(x, y, w, h); this.stroke(); }
  fillRect(x, y, w, h) {
    if (w === 0 || h === 0) return; this.mode(); const s = this.fillStyle, op = this._sk ? OP.FillRect : OP.FillRectSharp;
    if (typeof s !== 'string' && s.t === 'l' && s.s.length > 2 && !this._sk && (Math.abs(s.a[0] - s.a[2]) < 1e-3 || Math.abs(s.a[1] - s.a[3]) < 1e-3)) {   // an axis-aligned gradient with several stops: one strip per pair of stops
      const V1 = Math.abs(s.a[0] - s.a[2]) < 1e-3, a = V1 ? s.a[1] : s.a[0], d = (V1 ? s.a[3] : s.a[2]) - a, lo = V1 ? y : x, hi = lo + (V1 ? h : w), q = s.s, seg = (p, r, c0, c1) => { let t0 = Math.max(lo, Math.min(hi, sn(a + d * p))), t1 = Math.max(lo, Math.min(hi, sn(a + d * r))); if (t0 > t1) [t0, t1] = [t1, t0]; if (t1 <= t0) return; const G2 = new RecGradient('l', V1 ? [0, a + d * p, 0, a + d * r] : [a + d * p, 0, a + d * r, 0]); G2.s = [[0, c0], [1, c1]]; if ((c0.a || c1.a) && this.paint(c0.s === c1.s ? c0.s : G2)) { if (V1) this.w5(op, x, t0, w, t1 - t0); else this.w5(op, t0, y, t1 - t0, h); } };
      const ext = (hi - lo) / Math.abs(d) + 2; seg(q[0][0] - ext, q[0][0], q[0][1], q[0][1]); for (let i = 1; i < q.length; i++) seg(q[i - 1][0], q[i][0], q[i - 1][1], q[i][1]); const z = q[q.length - 1]; seg(z[0], z[0] + ext, z[1], z[1]); return;
    }
    if (this.paint(s)) this.w5(op, x, y, w, h);
  }
  clip() { let r = this.one; if (!r) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; const P1 = this.P; for (let i = 0; i < P1.length;) { const o = P1[i], k = o === OP.MoveTo || o === OP.LineTo ? 2 : o === OP.Bezier ? 6 : o === OP.Quad || o === OP.Rect ? 4 : 0; if (o === OP.Rect) { a = Math.min(a, P1[i + 1]); b = Math.min(b, P1[i + 2]); c = Math.max(c, P1[i + 1] + P1[i + 3]); d = Math.max(d, P1[i + 2] + P1[i + 4]); } else for (let j = 1; j < k; j += 2) { a = Math.min(a, P1[i + j]); b = Math.min(b, P1[i + j + 1]); c = Math.max(c, P1[i + j]); d = Math.max(d, P1[i + j + 1]); } i += k + 1; } r = c > a ? [a, b, c - a, d - b] : [0, 0, 0, 0]; } this.w5(OP.Scissor, r[0], r[1], r[2], r[3]); }   // only rectangles clip natively; other shapes fall back to their bounds
  createLinearGradient(...a) { return new RecGradient('l', a); } createRadialGradient(...a) { return new RecGradient('r', a); }
  text(s, face, size, x, y, ls, col, grow) { const c = typeof col === 'string' ? color(col) || BLACK : col; if (c.a <= 0) return; this.mode(); const b = this.room(12); let n = this.n; b[n++] = OP.Text; b[n++] = this.str(s); b[n++] = this.str(face); b[n++] = size; b[n++] = x; b[n++] = y; b[n++] = ls; b[n++] = c.r / 255; b[n++] = c.g / 255; b[n++] = c.b / 255; b[n++] = c.a; b[n++] = grow; this.n = n; }
  glow(s, face, size, x, y, ls, c, a, reach) { this.mode(); this.w(OP.Glow, this.str(s), this.str(face), size, x, y, ls, c.r / 255, c.g / 255, c.b / 255, a, reach); }
  shadow(X, Y, W, H, r, f, c, x, y, w, h, hr) { this.mode(); this.w(OP.Shadow, X, Y, W, H, r, f, c.r / 255, c.g / 255, c.b / 255, c.a, x, y, w, h, hr); }
  inset(x, y, w, h, r, X, Y, W, H, f, c) { this.mode(); this.w(OP.InsetShadow, x, y, w, h, r, X, Y, W, H, f, c.r / 255, c.g / 255, c.b / 255, c.a); }
  drawImage(im, ...a) { const o = im._c || im, W = im.width, H = im.height; if (o.getContext && !im._c) { const r = o.getContext('2d'); if (r && r.flush && !this.om.has(o)) r.flush(); } const v = a.length === 2 ? [0, 0, W, H, a[0], a[1], W, H] : a.length === 4 ? [0, 0, W, H, ...a] : a; this.mode(); const bl = /blur\(([\d.]+)px\)/.exec(this.filter || ''); if (bl) this.w(OP.Blur, +bl[1]); this.w(OP.Image, this.obj(o), ...v, 1); if (bl) this.w1(OP.NoBlur); }
  end(flushNow) { if (this.n) { const t = nowMs(); host.play(this.cv, this.b, this.n, this.strs, this.objs); if (flushNow && this.real.flush) this.real.flush(); NVUI.stats.play += nowMs() - t; NVUI.stats.list += this.n; } this.n = 0; if (this.strs.length > 3000) { this.sm.clear(); } if (this.strs.length) { this.strs = []; this.sm.clear(); } this.objs = []; this.om.clear(); this.st.length = 0; this.reset(); }
}

/* ===== 70-input.js ===== */
/* ---- hit testing and input: raw pointers and keys from the host become DOM events ---- */
const inv2 = (m, x, y) => { const i = inv(m); return i ? [i[0] * x + i[2] * y + i[4], i[1] * x + i[3] * y + i[5]] : null; };
function hitTest(cx, cy) { if (doc._order) order(); const r = doc._rootBox; if (!r || !r.sc) return null; const h = hitSC(r, cx * NVUI.lz, cy * NVUI.lz); return h || (doc.body && doc.body._box ? doc.body : null); }
function hitSC(b, x, y) {
  const m = matrixOf(b); if (m) { const p = inv2(m, x, y); if (!p) return null; x = p[0]; y = p[1]; } const c = b.st.clipPath; if (c) { if (c.k === 'poly') { const P1 = c.pts.map(p => [b.ax + rl(p[0], b.w), b.ay + rl(p[1], b.h)]); let i = false; for (let a = 0, z = P1.length - 1; a < P1.length; z = a++) if ((P1[a][1] > y) !== (P1[z][1] > y) && x < (P1[z][0] - P1[a][0]) * (y - P1[a][1]) / (P1[z][1] - P1[a][1]) + P1[a][0]) i = !i; if (!i) return null; } else { const q = clipBounds(b); if (x < q[0] || y < q[1] || x > q[2] || y > q[3]) return null; } }
  const L = b.sc.l; let i = L.length - 1; for (; i >= 0 && L[i].z >= 0; i--) { const h = hitLayer(L[i].b, b, x, y); if (h) return h; } const f = hitFlow(b, x, y); if (f) return f; for (; i >= 0; i--) { const h = hitLayer(L[i].b, b, x, y); if (h) return h; } return hitSelf(b, x, y);
}
function hitLayer(c, scb, x, y) { for (let k = c.clip; k && k !== scb.clip; k = k.p) if (!inPad(k.b, x, y)) return null; if (c.sc) return hitSC(c, x, y); return hitFlow(c, x, y) || hitSelf(c, x, y); }
const inPad = (b, x, y) => x >= b.ax + b.bl && y >= b.ay + b.bt && x < b.ax + b.w - b.br && y < b.ay + b.h - b.bb;
const elOf = b => { for (; b; b = b.par) if (b.el) return b.el; return null; };
function hitSelf(b, x, y) { if (b.st.pointerEvents === 'none' || b.st.visibility !== 'visible' || b.anon) return null; if (b.kind === INLINE) { const o = b.org; if (!o || !b.frags) return null; for (const f of b.frags) if (x >= o.ax + f.x && x < o.ax + f.x + f.w && y >= o.ay + f.y && y < o.ay + f.y + f.h) return b.el; return null; } return x >= b.ax && y >= b.ay && x < b.ax + b.w && y < b.ay + b.h ? b.el : null; }
function hitFlow(b, x, y) {
  if (b.scr && !inPad(b, x, y)) return null; const l = b.ch; for (let i = l.length - 1; i >= 0; i--) { const c = l[i]; if (c.kind === TEXT || c.kind === BRK || c.layer) continue; const h = hitFlow(c, x, y) || hitSelf(c, x, y); if (h) return h; }
  if (b.lines) for (const ln of b.lines) if (y >= b.ay + ln.y && y < b.ay + ln.y + ln.h) for (const p of ln.p) if (p.k === 't' && p.s && x >= b.ax + p.x && x < b.ax + p.x + p.w) { const q = p.c.par; if (q && q !== b && q.st.pointerEvents !== 'none' && !q.layer) return elOf(q); } return null;
}
function clientRect(el) {
  const b = el._box; let r = [0, 0, 0, 0]; if (b) { r = b.kind === INLINE && b.org ? [b.org.ax + b.x, b.org.ay + b.y, b.org.ax + b.x + b.w, b.org.ay + b.y + b.h] : [b.ax, b.ay, b.ax + b.w, b.ay + b.h]; for (let p = b; p; p = p.par) { const m = p.anon ? null : matrixOf(p); if (m) r = mapRect(m, r); } } else if (el._ns) { let s = el; while (s && s._t !== 'svg') s = s.parentNode; if (s && s !== el && s._box) return svgRect(el, s); }
  const d = NVUI.lz, x = r[0] / d, y = r[1] / d, w = (r[2] - r[0]) / d, h = (r[3] - r[1]) / d; return { x, y, left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, toJSON() { return this; } };
}
function svgRect(el, s) { return clientRect(s); }

const PT = new Map();   // live pointers: id -> { x, y, down element, scroll state }
const ptrInit = (x, y, id, type, btns, button, q) => ({ bubbles: true, cancelable: true, composed: true, view: win, clientX: x, clientY: y, screenX: x, screenY: y, pageX: x, pageY: y, pointerId: id, pointerType: type, isPrimary: q ? q.prim : true, buttons: btns, button, movementX: q ? x - q.lx : 0, movementY: q ? y - q.ly : 0, pressure: btns ? .5 : 0, detail: 0 });
const send = (t, C, type, init) => { const e = new C(type, init); e.isTrusted = true; if (t.getBoundingClientRect && (type === 'click' || type === 'pointerdown' || type === 'mousemove')) { const r = clientRect(t); e.offsetX = init.clientX - r.left; e.offsetY = init.clientY - r.top; } fire(t, e); return e; };
function setHover(el, x, y, type) {
  const old = doc._hoverEl; if (old === el) return; const chain = e => { const r = []; for (; e && e.nodeType === 1; e = e.parentNode) r.push(e); return r; }, A = chain(old), B = chain(el); doc._hoverEl = el; const o = ptrInit(x, y, 1, type, 0, 0), nb = Object.assign({}, o, { bubbles: false });
  if (old) { send(old, NVPointerEvent, 'pointerout', o); send(old, NVMouseEvent, 'mouseout', o); } for (const e of A) if (!B.includes(e)) { e._hover = false; invalidate(e, ':hover'); send(e, NVPointerEvent, 'pointerleave', nb); send(e, NVMouseEvent, 'mouseleave', nb); }
  if (el) { send(el, NVPointerEvent, 'pointerover', o); send(el, NVMouseEvent, 'mouseover', o); } for (const e of B.slice().reverse()) if (!A.includes(e)) { e._hover = true; invalidate(e, ':hover'); send(e, NVPointerEvent, 'pointerenter', nb); send(e, NVMouseEvent, 'mouseenter', nb); }
}
const scrollerOf = (el, ax) => { for (let b = el && el._box; b; b = b.org || b.par) if (b.scr && b.el) { const st = b.st, ov = ax === 'y' ? st.overflowY : st.overflowX, room = ax === 'y' ? b.shh > b.h - b.bt - b.bb + 1 : b.sww > b.w - b.bl - b.br + 1; if ((ov === 'auto' || ov === 'scroll') && room) return b; } return null; };
const touchList = () => [...PT.entries()].filter(([, q]) => q.type === 'touch' && q.on).map(([id, q]) => ({ identifier: id, target: q.t, clientX: q.x, clientY: q.y, pageX: q.x, pageY: q.y, screenX: q.x, screenY: q.y, force: .5 }));
const sendTouch = (t, type, q, id) => { const one = { identifier: id, target: t, clientX: q.x, clientY: q.y, pageX: q.x, pageY: q.y, screenX: q.x, screenY: q.y }, l = touchList(); return send(t, NVTouchEvent, type, { bubbles: true, cancelable: true, touches: l, targetTouches: l.filter(x => x.target === t), changedTouches: [one] }); };
/* phase: 'down' | 'move' | 'up' | 'cancel'; x, y in CSS pixels; type: 'touch' | 'mouse' | 'pen' */
function pointer(phase, x, y, id, type, button) {
  type = type || 'touch'; id = id === undefined ? 1 : id; button = button || 0; flush(); let q = PT.get(id); const mouse = type === 'mouse'; if (!q) { q = { x, y, lx: x, ly: y, on: false, type, t: null, prim: !PT.size, sc: null }; PT.set(id, q); }
  q.lx = q.x; q.ly = q.y; q.x = x; q.y = y; const over = hitTest(x, y) || doc.documentElement; const cap = doc._capture.get(id), tg = cap && cap.isConnected ? cap : !mouse && q.t && q.t.isConnected ? q.t : over;
  if (phase === 'down') {
    q.on = true; q.t = over; q.sx = x; q.sy = y; q.drag = false; q.t0 = nowMs(); q.vy = 0; q.btn = button; stopFling(); const bt = button === 2 ? 2 : button === 1 ? 4 : 1; if (mouse) setHover(over, x, y, type); const pd = send(over, NVPointerEvent, 'pointerdown', ptrInit(x, y, id, type, bt, button, q)); q.np = pd.defaultPrevented; if (!mouse) q.nt = sendTouch(over, 'touchstart', q, id).defaultPrevented; for (let e = over; e && e.nodeType === 1; e = e.parentNode) { e._active = true; invalidate(e, ':active'); }
    if (mouse && !q.np) { const e = send(over, NVMouseEvent, 'mousedown', ptrInit(x, y, id, type, bt, button, q)); if (!e.defaultPrevented) focusFrom(over, x); if (button === 2) send(over, NVMouseEvent, 'contextmenu', ptrInit(x, y, id, type, bt, button, q)); }
    const ta = !mouse && touchAct(over); q.sc = !mouse && !q.nt && ta !== 'none' ? { y: scrollerOf(over, 'y'), x: ta === 'pan-y' ? null : scrollerOf(over, 'x') } : null; q.lm = nowMs(); return tg;
  }
  if (phase === 'move') {
    if (q.on && q.sc && (q.sc.y || q.sc.x) && !q.drag && Math.hypot(x - q.sx, y - q.sy) > 8) { const vert = Math.abs(y - q.sy) >= Math.abs(x - q.sx); q.ax = vert ? 'y' : 'x'; if (q.sc[q.ax]) { q.drag = true; send(tg, NVPointerEvent, 'pointercancel', ptrInit(x, y, id, type, 0, 0, q)); } else q.sc = null; }
    if (q.drag) { const b = q.sc[q.ax], z = NVUI.lz, dt = Math.max(1, nowMs() - q.lm); q.lm = nowMs(); if (q.ax === 'y') { scrollBox(b, b.sx, b.sy - (y - q.ly) * z); q.vy = q.vy * .6 + (y - q.ly) / dt * .4; } else { scrollBox(b, b.sx - (x - q.lx) * z, b.sy); q.vy = q.vy * .6 + (x - q.lx) / dt * .4; } return b.el; }
    if (Math.hypot(x - q.sx, y - q.sy) > 12) q.moved = true; if (mouse) setHover(over, x, y, type); send(tg, NVPointerEvent, 'pointermove', ptrInit(x, y, id, type, q.on ? 1 : 0, -1, q)); if (mouse) send(over, NVMouseEvent, 'mousemove', ptrInit(x, y, id, type, q.on ? 1 : 0, 0, q)); else if (q.on) sendTouch(q.t, 'touchmove', q, id); return tg;
  }
  for (let e = q.t; e && e.nodeType === 1; e = e.parentNode) { e._active = false; invalidate(e, ':active'); } q.on = false; const was = q.t, drag = q.drag; if (!mouse) PT.delete(id); else q.t = null; doc._capture.delete(id);
  if (phase === 'cancel') { if (!drag) send(tg, NVPointerEvent, 'pointercancel', ptrInit(x, y, id, type, 0, 0, q)); if (!mouse && was) sendTouch(was, 'touchcancel', q, id); return tg; }
  if (drag) { if (Math.abs(q.vy) > .15 && nowMs() - q.lm < 80) fling = { b: q.sc[q.ax], ax: q.ax, v: -q.vy * NVUI.lz, t: nowMs() }; if (was) sendTouch(was, 'touchend', q, id); wake(); return tg; }
  send(tg, NVPointerEvent, 'pointerup', ptrInit(x, y, id, type, 0, button, q)); if (!mouse) { send(tg, NVPointerEvent, 'pointerout', ptrInit(x, y, id, type, 0, 0, q)); for (let e = tg; e && e.nodeType === 1; e = e.parentNode) send(e, NVPointerEvent, 'pointerleave', Object.assign(ptrInit(x, y, id, type, 0, 0, q), { bubbles: false })); const te = sendTouch(was, 'touchend', q, id); if (te.defaultPrevented || q.nt || q.moved) return tg; }
  const anc = commonAnc(was, over); if (!mouse) { flush(); if (!was.isConnected) return tg; setHover(over, x, y, type); if (!q.np) { send(over, NVMouseEvent, 'mousemove', ptrInit(x, y, id, 'mouse', 0, 0, q)); const e = send(over, NVMouseEvent, 'mousedown', ptrInit(x, y, id, 'mouse', 1, 0, q)); if (!e.defaultPrevented) focusFrom(over, x); send(over, NVMouseEvent, 'mouseup', ptrInit(x, y, id, 'mouse', 0, 0, q)); } } else if (!q.np) send(over, NVMouseEvent, 'mouseup', ptrInit(x, y, id, type, 0, button, q));
  if (anc && button === 0) { const e = new NVPointerEvent('click', Object.assign(ptrInit(x, y, id, type, 0, 0, q), { detail: 1 })); e.isTrusted = true; activate(anc, e); } return tg;
}
const touchAct = el => { for (; el && el.nodeType === 1; el = el.parentNode) { const s = el._cs; if (s && s.touchAction !== 'auto') return s.touchAction; if (el._box && el._box.scr) return 'auto'; } return 'auto'; };
function commonAnc(a, b) { if (!a || !b) return null; for (let n = a; n; n = n.parentNode) if (n.contains(b)) return n.nodeType === 1 ? n : null; return null; }
let fling = null; const stopFling = () => { fling = null; };
function stepFling() { if (!fling) return; const f = fling, t = nowMs(), dt = Math.min(50, t - f.t); f.t = t; const b = f.b, was = f.ax === 'y' ? b.sy : b.sx; if (f.ax === 'y') scrollBox(b, b.sx, b.sy + f.v * dt); else scrollBox(b, b.sx + f.v * dt, b.sy); f.v *= Math.pow(.998, dt); if (Math.abs(f.v) < .02 || (f.ax === 'y' ? b.sy : b.sx) === was) fling = null; else wake(); }
function wheel(x, y, dx, dy) { flush(); const t = hitTest(x, y) || doc.documentElement, e = send(t, NVWheelEvent, 'wheel', Object.assign(ptrInit(x, y, 1, 'mouse', 0, 0), { deltaX: dx, deltaY: dy })); if (e.defaultPrevented) return; const b = scrollerOf(t, 'y'); if (b && dy) scrollBox(b, b.sx, b.sy + dy * NVUI.lz); }

/* click, with what a browser does by itself afterwards */
function activate(el, e) {
  const D = n => n && n.nodeType === 1 && /^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(n._tu) && n.hasAttribute('disabled'); for (let n = el; n; n = n.parentNode) if (D(n)) return; let ctl = null, was; for (let n = el; n && n.nodeType === 1; n = n.parentNode) if (/^(INPUT|A|LABEL|SUMMARY|BUTTON|SELECT)$/.test(n._tu)) { ctl = n; break; }
  const ck = ctl && ctl._tu === 'INPUT' && (ctl.type === 'checkbox' || ctl.type === 'radio'); if (ck) { was = ctl.checked; ctl.checked = ctl.type === 'radio' ? true : !was; } fire(el, e); if (e.defaultPrevented) { if (ck) ctl.checked = was; return; } if (!ctl) return;
  if (ck) { if (ctl.checked !== was) { fire(ctl, new NVInputEvent('input', { bubbles: true })); fire(ctl, new NVEvent('change', { bubbles: true })); } } else if (ctl._tu === 'LABEL') { const c = ctl.control; if (c && !c.contains(el)) { if (/^(checkbox|radio)$/.test(c.type)) c.click(); else focusEl(c); } } else if (ctl._tu === 'SUMMARY') { const d = ctl.parentNode; if (d && d._t === 'details') { d.toggleAttribute('open'); markTree(d); fire(d, new NVEvent('toggle')); } }
  else if (ctl._tu === 'A') { const h = ctl.getAttribute('href'); if (h && h[0] !== '#' && host.openURL) host.openURL(h, ctl); } else if (ctl._tu === 'SELECT') { if (host.pickOption) host.pickOption(ctl, i => { ctl.selectedIndex = i; fire(ctl, new NVInputEvent('input', { bubbles: true })); fire(ctl, new NVEvent('change', { bubbles: true })); }); else { ctl.selectedIndex = (ctl.selectedIndex + 1) % ctl.options.length; fire(ctl, new NVInputEvent('input', { bubbles: true })); fire(ctl, new NVEvent('change', { bubbles: true })); } }
  else if (ctl._tu === 'BUTTON' && ctl.closest('form') && ctl.type !== 'button') { fire(ctl.closest('form'), new NVEvent('submit', { bubbles: true, cancelable: true })); }
}
const focusable = el => { for (; el && el.nodeType === 1; el = el.parentNode) if ((/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el._tu) && !el.hasAttribute('disabled')) || el.hasAttribute('tabindex') || (el._tu === 'A' && el.hasAttribute('href'))) return el; return null; };
function focusFrom(el, x) { const f = focusable(el); if (f !== doc._focus) focusEl(f); if (f && isText(f) && f._box) { const b = f._box, st = b.st, X = x * NVUI.lz - (b.ax + b.bl + b.pl), s = f.value; let i = 0; while (i < s.length && textW(s.slice(0, i + 1), st) - textW(s[i], st) / 2 < X) i++; f._ss = f._se = i; damageEl(f); } }
const isText = el => el && (el._tu === 'TEXTAREA' || (el._tu === 'INPUT' && !/^(checkbox|radio|range|button|submit|color)$/.test(el.type)));
function focusEl(el) {
  const old = doc._focus; if (old === el || (el && !el.isConnected)) return; doc._focus = el; const inval = n => { for (; n && n.nodeType === 1; n = n.parentNode) { invalidate(n, ':focus-within'); } };
  if (old) { invalidate(old, ':focus'); invalidate(old, ':focus-visible'); inval(old); damageEl(old); if (old._chg) { old._chg = false; fire(old, new NVEvent('change', { bubbles: true })); } fire(old, new NVFocusEvent('blur', { relatedTarget: el })); fire(old, new NVFocusEvent('focusout', { bubbles: true, relatedTarget: el })); }
  if (el) { invalidate(el, ':focus'); invalidate(el, ':focus-visible'); inval(el); damageEl(el); fire(el, new NVFocusEvent('focus', { relatedTarget: old })); fire(el, new NVFocusEvent('focusin', { bubbles: true, relatedTarget: old })); }
  const t = isText(doc._focus); if (host.keyboard && t !== doc._kb) host.keyboard(t, t ? { type: doc._focus.type, value: doc._focus.value } : null); doc._kb = t;
}
/* keys: down = true / false. Text for inputs comes with `key` (one character) or through insertText (soft keyboard) */
function keyEvent(down, code, key, mods, repeat) {
  doc._kbd = true; const t = doc._focus || doc.body || doc, e = send(t, NVKeyboardEvent, down ? 'keydown' : 'keyup', Object.assign({ bubbles: true, cancelable: true, code, key: key || '', repeat: !!repeat, keyCode: 0, view: win }, mods || {})); if (!down || e.defaultPrevented) return !e.defaultPrevented; const f = doc._focus;
  if (isText(f)) { const v = f.value, a = Math.min(f.selectionStart, f.selectionEnd), b = Math.max(f.selectionStart, f.selectionEnd), ctl = mods && (mods.ctrlKey || mods.metaKey); if (key === 'Backspace') { if (a !== b) edit(f, v.slice(0, a) + v.slice(b), a, 'deleteContentBackward'); else if (a > 0) { const k = [...v.slice(0, a)].pop().length; edit(f, v.slice(0, a - k) + v.slice(a), a - k, 'deleteContentBackward'); } } else if (key === 'Delete') edit(f, a !== b ? v.slice(0, a) + v.slice(b) : v.slice(0, a) + v.slice(a + 1), a, 'deleteContentForward'); else if (key === 'ArrowLeft') f.setSelectionRange(Math.max(0, a - (a === b ? 1 : 0)), Math.max(0, a - (a === b ? 1 : 0))); else if (key === 'ArrowRight') { const n = Math.min(v.length, b + (a === b ? 1 : 0)); f.setSelectionRange(n, n); } else if (key === 'Home') f.setSelectionRange(0, 0); else if (key === 'End') f.setSelectionRange(v.length, v.length); else if (key === 'Enter') { if (f._tu === 'TEXTAREA') insertText('\n'); else { if (f._chg) { f._chg = false; fire(f, new NVEvent('change', { bubbles: true })); } const fm = f.closest('form'); if (fm) fire(fm, new NVEvent('submit', { bubbles: true, cancelable: true })); } } else if (ctl && key === 'a') f.select(); else if (!ctl && key && [...key].length === 1) insertText(key); }
  else if (f && (key === 'Enter' || key === ' ') && /^(BUTTON|SUMMARY|A)$/.test(f._tu)) f.click(); if (key === 'Tab') tabFocus(mods && mods.shiftKey); return true;
}
function edit(f, v, at, kind, data) { const m = f.maxLength; if (m >= 0 && v.length > m && v.length > f.value.length) { v = v.slice(0, m); at = Math.min(at, m); } if (fire(f, new NVInputEvent('beforeinput', { bubbles: true, cancelable: true, data, inputType: kind })) === false) return; f._v = v; f._ss = f._se = at; f._chg = true; damageEl(f); fire(f, new NVInputEvent('input', { bubbles: true, data, inputType: kind })); }
function insertText(s) { const f = doc._focus; if (!isText(f) || f.hasAttribute('readonly') || f.hasAttribute('disabled')) return; if (f._tu !== 'TEXTAREA') s = s.replace(/[\r\n]+/g, ' '); const v = f.value, a = Math.min(f.selectionStart, f.selectionEnd), b = Math.max(f.selectionStart, f.selectionEnd); edit(f, v.slice(0, a) + s + v.slice(b), a + s.length, 'insertText', s); }
function tabFocus(back) { const l = doc.querySelectorAll('input,textarea,select,button,a[href],[tabindex]').filter(e => e._box && !e.hasAttribute('disabled') && e.tabIndex >= 0 && clientRect(e).width > 0); if (!l.length) return; const i = l.indexOf(doc._focus); const n = l[(i + (back ? -1 : 1) + l.length) % l.length]; focusEl(n); if (n) n.scrollIntoView({ block: 'nearest' }); }

/* ===== 80-window.js ===== */
/* ---- window, the frame loop and what the host has to give ----
   host = { createCanvas(w, h), loadImage(src) -> Promise, [measure(face, char)], [keyboard(show, info)], [openURL(url)], [reload()], [vibrate(ms)], [requestFrame()], [clipboard(text)] } */
let host = null; const T0 = Date.now(); const nowMs = () => typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now() - T0; const later = f => setTimeout(f, 0);
let busy = false; const wake = () => { if (!NVUI.dirty) { NVUI.dirty = true; if (host && host.requestFrame) host.requestFrame(); } };
const G0 = globalThis;

function flush() {   // styles -> boxes -> layout, until nothing is dirty
  if (busy || !doc || !doc.documentElement) return; busy = true;
  try { for (let i = 0; i < 6; i++) { if (!doc._dirtyS && !doc._dirtyT.length && !doc._roots.size && doc._rootBox && doc._sheets && !doc._relayoutAll) break; updateStyles(); updateBoxes(); doc._post = []; const did = runLayout(); const post = doc._post; doc._post = null; if (did) for (const b of post) damageBox(b); } } finally { busy = false; }
}
/* one frame: callbacks, animations, layout, paint. t in ms; returns true when something was painted */
function frame1(t, ctx) {
  const s = NVUI.stats, a = nowMs(); doc._now = NVUI.clock ? NVUI.clock() / 1000 : (t === undefined ? a : t) / 1000; const q = rafQ; rafQ = []; for (const r of q) if (r) { try { r.f(t === undefined ? a : t); } catch (e) { reportError(e); } }
  stepFling(); if (doc._anims.size) stepAnims(); const f = doc._focus; if (isText(f) && ((doc._now * 2 | 0) !== doc._blink)) { doc._blink = doc._now * 2 | 0; damageEl(f); } const b = nowMs(); flush(); const c = nowMs(); let px = 0; for (const cv of doc._canv) if (cv._box && NVUI.canvasDamage !== false && cv.isConnected) damageBox(cv._box);
  s.play = 0; s.list = 0; NVUI.dirty = doc._anims.size > 0 || rafQ.length > 0 || !!fling; if (doc._damage.length && ctx) px = paintFrame(ctx); const d = nowMs(); s.js = b - a; s.layout = c - b; s.paint = d - c; s.px = px; s.ops = px ? doc._ops : 0; s.styles = doc._ns; s.boxes = doc._nl; doc._ns = doc._nl = 0; s.frames++; return px > 0;
}
let rafQ = [], rafN = 1;

class NVBlob { constructor(parts, o) { this._p = parts || []; this.type = o && o.type || ''; } get size() { return this._p.reduce((a, p) => a + (p.length || p.byteLength || p.size || 0), 0); } text() { return Promise.resolve(this._p.map(p => p instanceof NVBlob ? p._p.join('') : String(p)).join('')); } }
/* layout runs in CSS pixels (lz = 1) and the picture is scaled to device pixels; lz = dpr would lay out in device pixels instead */
/* other fonts for the same styles: measure and lay out everything again */
function restyleAll() { fontCache.clear(); styleCache = new WeakMap(); doc._relayoutAll = true; if (doc.documentElement) markStyle(doc.documentElement, 2); doc._damage = [[0, 0, doc._vw, doc._vh]]; wake(); }
function resize(w, h, dpr) { NVUI.dpr = dpr || NVUI.dpr; NVUI.lz = NVUI.deviceLayout ? NVUI.dpr : 1; win.innerWidth = w; win.innerHeight = h; win.outerWidth = w; win.outerHeight = h; try { win.devicePixelRatio = NVUI.dpr; } catch (e) { } doc._vw = w * NVUI.lz; doc._vh = h * NVUI.lz; if (win.visualViewport) { win.visualViewport.width = w; win.visualViewport.height = h; } doc._sheets = null; styleCache = new WeakMap(); doc._relayoutAll = true; const e = doc.documentElement; if (e) markStyle(e, 2); doc._damage = [[0, 0, doc._vw, doc._vh]]; fontCache.clear(); for (const m of mqls) { const v = m.matches; if (v !== m._was) { m._was = v; fire(m, Object.assign(new NVEvent('change'), { matches: v, media: m.media })); } } if (NVUI.ready) fire(win, new NVEvent('resize')); wake(); }
const mqls = [];

const NVUI = {
  overlay: false, dpr: 1, lz: 1, deviceLayout: false, coarse: false, reducedMotion: false, freeze: false, dirty: true, ready: false, flattenOpacity: false, onError: null, clock: null, canvasDamage: true, stats: { js: 0, layout: 0, paint: 0, play: 0, list: 0, px: 0, ops: 0, frames: 0 }, caps,
  recorder: cv => new Rec(cv), get document() { return doc; }, get window() { return win; }, flush, frame: frame1, resize, pointer, wheel, key: keyEvent, insertText, hitTest, addFace, Face, HostFace, damageAll() { doc._damage = [[0, 0, doc._vw, doc._vh]]; wake(); },
  /* fonts: [{ family, weight, data }], fallback: [{ name, data | host face options }] */
  fonts(list) { for (const f of list) { const face = f.data ? new Face(f.name || f.family + '-' + (f.weight || 400), f.data, f) : new HostFace(f.name || f.family, f); if (f.generic === 'sans') genericSans = { f: face, bold: genericSans && genericSans.bold }; else if (f.generic === 'sans-bold') genericSans = Object.assign(genericSans || {}, { bold: face }); else if (f.generic === 'mono') genericMono = face; if (f.fallback) { face.lang = f.lang || ''; fallbacks.push(face); } else if (f.family) addFace(f.family, f.weight || 400, face); } fontCache.clear(); },
  /* install window / document into the global object. o: { width, height, dpr, host, coarse, userAgent, language, hash, html } */
  install(o) {
    host = o.host; NVUI.coarse = !!o.coarse; win = G0; const put = (k, v, force) => { if (force || !(k in G0) || G0[k] === undefined) { try { Object.defineProperty(G0, k, { value: v, writable: true, configurable: true, enumerable: true }); } catch (e) { try { G0[k] = v; } catch (e2) { } } } };
    Object.defineProperty(G0, '_ev', { value: new Map(), writable: true, configurable: true }); for (const m of ['addEventListener', 'removeEventListener', 'dispatchEvent']) put(m, NVEventTarget.prototype[m].bind(G0), true);
    doc = new NVDocument(); doc.defaultView = G0; Object.assign(doc, { _damage: [], _roots: new Set(), _anims: new Set(), _now: nowMs() / 1000, _vgen: 1, _order: true, _nl: 0, _ns: 0, _rootBox: null, _rules: null, _kf: new Map(), _rootStyle: null, _post: null, _ops: 0 });
    for (const [k, v] of [['window', G0], ['self', G0], ['top', G0], ['parent', G0], ['document', doc]]) put(k, v, true); put('innerWidth', o.width, true); put('innerHeight', o.height, true); put('devicePixelRatio', o.dpr || 1, true); put('outerWidth', o.width, true); put('outerHeight', o.height, true); put('scrollX', 0); put('scrollY', 0); put('pageXOffset', 0); put('pageYOffset', 0);
    const loc = { protocol: 'https:', host: 'localhost', hostname: 'localhost', port: '', origin: 'https://localhost', pathname: '/index.html', search: '', _h: o.hash ? '#' + String(o.hash).replace(/^#/, '') : '', get hash() { return this._h; }, set hash(v) { v = v ? '#' + String(v).replace(/^#/, '') : ''; if (v === this._h) return; this._h = v; later(() => fire(win, new NVEvent('hashchange'))); }, get href() { return this.origin + this.pathname + this.search + this._h; }, set href(u) { if (host.openURL) host.openURL(u); }, reload() { if (host.reload) host.reload(); }, replace(u) { if (host.reload) host.reload(u); }, assign(u) { if (host.openURL) host.openURL(u); }, toString() { return this.href; } }; put('location', loc, true); doc.location = loc;
    put('history', { length: 1, state: null, replaceState(s, t, u) { this.state = s; if (typeof u === 'string') { const i = u.indexOf('#'); loc._h = i >= 0 ? u.slice(i) : ''; } }, pushState(s, t, u) { this.replaceState(s, t, u); }, back() { }, forward() { }, go() { } }, true);
    const nav = { userAgent: o.userAgent || 'NeonVeinsNative', language: o.language || 'en-US', languages: [o.language || 'en-US'], platform: 'Linux', onLine: true, maxTouchPoints: o.coarse ? 5 : 0, hardwareConcurrency: 4, vibrate: ms => host.vibrate ? (host.vibrate(ms), true) : false, getGamepads: () => host.gamepads ? host.gamepads() : [], clipboard: { writeText: s => host.clipboard ? Promise.resolve(host.clipboard(s)) : Promise.reject(new Error('no clipboard')) }, serviceWorker: undefined }; if (G0.navigator && typeof G0.navigator === 'object') { for (const k in nav) { try { Object.defineProperty(G0.navigator, k, { value: nav[k], configurable: true, writable: true }); } catch (e) { } } } put('navigator', nav, !G0.navigator || o.ownNavigator);
    const orient = { type: 'landscape-primary', angle: 90, lock: () => Promise.resolve(), unlock() { }, addEventListener() { }, removeEventListener() { } }; put('screen', { width: o.width, height: o.height, availWidth: o.width, availHeight: o.height, orientation: orient, colorDepth: 24 }, true); const vv = new NVEventTarget(); Object.assign(vv, { width: o.width, height: o.height, scale: 1, offsetLeft: 0, offsetTop: 0 }); put('visualViewport', vv, true);
    put('matchMedia', q => { const m = new NVEventTarget(); m.media = q; m.onchange = null; Object.defineProperty(m, 'matches', { get: () => mediaOk(q, media()) }); m._was = m.matches; m.addListener = f => m.addEventListener('change', f); m.removeListener = f => m.removeEventListener('change', f); mqls.push(m); return m; }, true);
    put('getComputedStyle', (el, pe) => compStyle(el, pe), true); put('requestAnimationFrame', f => { const n = rafN++; rafQ.push({ n, f }); wake(); return n; }, o.ownRaf !== false); put('cancelAnimationFrame', n => { const i = rafQ.findIndex(r => r && r.n === n); if (i >= 0) rafQ[i] = null; }, o.ownRaf !== false);
    put('MutationObserver', NVMutationObserver, true); put('ResizeObserver', class { observe() { } unobserve() { } disconnect() { } }); put('IntersectionObserver', class { observe() { } unobserve() { } disconnect() { } });
    for (const [k, v] of Object.entries({ Event: NVEvent, CustomEvent: NVCustomEvent, UIEvent: NVUIEvent, MouseEvent: NVMouseEvent, PointerEvent: NVPointerEvent, WheelEvent: NVWheelEvent, KeyboardEvent: NVKeyboardEvent, InputEvent: NVInputEvent, FocusEvent: NVFocusEvent, TouchEvent: NVTouchEvent, EventTarget: NVEventTarget, Node: NVNode, Element: NVElement, HTMLElement, HTMLCanvasElement: HTMLCanvas, HTMLImageElement: HTMLImage, HTMLInputElement: HTMLInput, HTMLTextAreaElement: HTMLTextArea, HTMLSelectElement: HTMLSelect, HTMLButtonElement: HTMLButton, HTMLAnchorElement: HTMLAnchor, SVGElement, Text: NVText, Document: NVDocument, HTMLDocument: NVDocument, DocumentFragment: NVFragment, CSSStyleDeclaration: CSSStyle })) put(k, v, true);
    put('Image', function (w, h) { const i = doc._make('img'); if (w !== undefined) i.width = w; if (h !== undefined) i.height = h; return i; }, true); put('Blob', NVBlob); put('alert', () => { }); put('confirm', () => true); put('prompt', () => null); put('open', u => { if (host.openURL) host.openURL(u); return null; }, true); put('scrollTo', () => { }, true); put('focus', () => { }, true); put('blur', () => { }, true); put('getSelection', () => ({ removeAllRanges() { }, addRange() { }, toString: () => '' }), true); put('isSecureContext', true); put('NVUI', NVUI, true);
    NVUI.dpr = o.dpr || 1; const html = doc._make('html'), head = doc._make('head'), body = doc._make('body'); doc.appendChild(html); html.appendChild(head); html.appendChild(body); resize(o.width, o.height, o.dpr || 1); return NVUI;
  },
  /* the page's own <style> and <body> markup (from index.html); scripts are left to the host */
  load(cssText, bodyHtml) { const s = doc._make('style'); s.appendChild(new NVText(doc, cssText)); doc.head.appendChild(s); if (bodyHtml !== undefined) doc.body.innerHTML = bodyHtml; NVUI.ready = true; },
  loaded() { doc.readyState = 'interactive'; fire(doc, new NVEvent('DOMContentLoaded', { bubbles: true })); doc.readyState = 'complete'; fire(win, new NVEvent('load')); },
  visibility(v) { doc.hidden = !v; doc.visibilityState = v ? 'visible' : 'hidden'; fire(doc, new NVEvent('visibilitychange', { bubbles: true })); if (!v) fire(win, new NVEvent('blur')); else fire(win, new NVEvent('focus')); },
};
function compStyle(el, pe) {   // enough of getComputedStyle: px strings for lengths, text for the rest
  flush(); const st = pe ? (/before/.test(pe) ? el._csb : el._csa) : el._as || el._cs, z = st ? st._z : 1, out = v => v === null || v === undefined ? 'none' : typeof v === 'number' ? v / z + 'px' : v.s !== undefined ? v.s : typeof v === 'object' ? v.k !== undefined ? String(v.k) : 'auto' : String(v); const get = n => { if (!st) return ''; if (n.startsWith('--')) { const v = st.vars && st.vars[n]; return v === undefined || v === null ? '' : v; } const p = P[ALIAS[n] || n]; if (!p) return ''; const v = st[p.k], b = el._box; if ((n === 'width' || n === 'height') && b && !pe) return (n === 'width' ? b.w - (st.boxSizing === 'border-box' ? 0 : boxX(b)) : b.h - (st.boxSizing === 'border-box' ? 0 : boxY(b))) / z + 'px'; if (n === 'zoom' || n === 'opacity' || n === 'z-index' || n === 'font-weight' || /^flex-(grow|shrink)$/.test(n)) return String(v); return out(v); };
  return new Proxy({ getPropertyValue: get }, { get: (o, k) => k === 'getPropertyValue' ? get : typeof k === 'string' ? get(k.replace(/^webkit/, '-webkit').replace(/[A-Z]/g, m => '-' + m.toLowerCase())) : undefined });
}

globalThis.NVUI = NVUI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
