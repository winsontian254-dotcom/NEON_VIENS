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
