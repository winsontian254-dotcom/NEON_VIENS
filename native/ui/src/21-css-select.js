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
