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
