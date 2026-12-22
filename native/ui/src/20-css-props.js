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
