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
