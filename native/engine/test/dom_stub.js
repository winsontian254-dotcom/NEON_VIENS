/* THROW-AWAY DOM for the engine tests: just enough window / document / AudioContext for index.html to get past start-up
   and run a level. native/ui and native/audio provide the real ones; nothing here is meant to ship.
   Set globalThis.NV_TEST = { hash, body } before this script. */
(() => {
  { let s = 12345; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; }   // the same "random" world in every run, here and in web_ref.cjs
  const G = globalThis, T = G.NV_TEST || (G.NV_TEST = {});
  const defs = o => { for (const k of Object.keys(o)) try { Object.defineProperty(G, k, { value: o[k], writable: true, configurable: true }); } catch (e) { G[k] = o[k]; } };
  // ---- events
  class Ev { constructor(t, o) { Object.assign(this, o || {}); this.type = t; this.defaultPrevented = false; } preventDefault() { this.defaultPrevented = true; } stopPropagation() { this._stop = true; } stopImmediatePropagation() { this._stop = true; } }
  class Target {
    addEventListener(t, f, o) { const L = this._ev || (this._ev = {}); (L[t] || (L[t] = [])).push({ f, once: !!(o && o.once) }); }
    removeEventListener(t, f) { const L = this._ev && this._ev[t]; if (L) this._ev[t] = L.filter(x => x.f !== f); }
    dispatchEvent(e) { e.target = e.target || this; let n = this; while (n) { e.currentTarget = n; const L = n._ev && n._ev[e.type]; if (L) L.slice().forEach(x => { if (x.once) n.removeEventListener(e.type, x.f); typeof x.f === 'function' ? x.f.call(n, e) : x.f.handleEvent(e); }); const h = n['on' + e.type]; if (typeof h === 'function') h.call(n, e); if (e._stop || !e.bubbles) break; n = n.parentNode || (n === G.document ? null : n !== G ? G.document : null); } return !e.defaultPrevented; }
  }
  // ---- nodes
  const VOID = /^(br|img|input|hr|meta|link|source|path|rect|circle|line|polygon|use|stop|feTurbulence|feDisplacementMap|feColorMatrix)$/i;
  const styleOf = () => { const m = {}; return new Proxy(m, { get: (o, k) => k === 'setProperty' ? (a, b) => { o[a] = String(b); } : k === 'removeProperty' ? a => { delete o[a]; } : k === 'getPropertyValue' ? a => o[a] || '' : k === 'cssText' ? (o.cssText || '') : (o[k] === undefined ? '' : o[k]), set: (o, k, v) => { o[k] = v; return true; } }); };
  class Node extends Target {
    constructor() { super(); this.childNodes = []; this.parentNode = null; }
    get children() { return this.childNodes.filter(n => n.nodeType === 1); }
    get firstChild() { return this.childNodes[0] || null; } get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
    get firstElementChild() { return this.children[0] || null; } get lastElementChild() { const c = this.children; return c[c.length - 1] || null; }
    get parentElement() { return this.parentNode; }
    get nextSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) + 1] || null : null; } get nextElementSibling() { const p = this.parentNode; if (!p) return null; const c = p.children; return c[c.indexOf(this) + 1] || null; } get previousElementSibling() { const p = this.parentNode; if (!p) return null; const c = p.children; return c[c.indexOf(this) - 1] || null; }
    get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === G.document.documentElement || n === G.document; }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = ref ? this.childNodes.indexOf(ref) : -1; i < 0 ? this.childNodes.push(n) : this.childNodes.splice(i, 0, n); n.parentNode = this; return n; }
    appendChild(n) { return this.insertBefore(n, null); } append(...a) { a.forEach(n => this.appendChild(typeof n === 'string' ? text(n) : n)); } prepend(...a) { a.reverse().forEach(n => this.insertBefore(typeof n === 'string' ? text(n) : n, this.childNodes[0] || null)); }
    before(n) { this.parentNode && this.parentNode.insertBefore(n, this); } after(n) { this.parentNode && this.parentNode.insertBefore(n, this.nextSibling); }
    removeChild(n) { const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1); n.parentNode = null; return n; } remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    replaceWith(n) { if (this.parentNode) { this.parentNode.insertBefore(n, this); this.remove(); } } replaceChildren(...a) { this.childNodes.slice().forEach(n => n.remove()); this.append(...a); }
    contains(n) { while (n) { if (n === this) return true; n = n.parentNode; } return false; }
    get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map(n => n.textContent).join(''); }
    set textContent(v) { if (this.nodeType === 3) { this.data = String(v); return; } this.childNodes.forEach(n => { n.parentNode = null; }); this.childNodes = []; if (v !== '' && v != null) this.appendChild(text(String(v))); }
  }
  class Text extends Node { constructor(d) { super(); this.nodeType = 3; this.data = d; } get nodeValue() { return this.data; } set nodeValue(v) { this.data = v; } }
  const text = d => new Text(d);
  const elementMembers = {
    init(tag) { this.nodeType = 1; this.tagName = tag.toUpperCase(); this.localName = tag; this.attrs = {}; this.style = styleOf(); this.dataset = {}; this.id = ''; this.className = ''; this.value = ''; this.scrollTop = 0; this.scrollHeight = 0; this.clientHeight = 400; this.offsetWidth = 100; this.offsetHeight = 20; },
  };
  class Element extends Node {
    constructor(tag) { super(); elementMembers.init.call(this, tag); }
    get clientWidth() { return this.id === 'rc' ? G.innerWidth : 100; }
    get classList() { const el = this, get = () => String(el.className).split(/\s+/).filter(Boolean); return { add: (...a) => { const s = new Set(get()); a.forEach(x => s.add(x)); el.className = [...s].join(' '); }, remove: (...a) => { el.className = get().filter(x => !a.includes(x)).join(' '); }, contains: x => get().includes(x), toggle: (x, f) => { const on = f === undefined ? !get().includes(x) : !!f; on ? el.classList.add(x) : el.classList.remove(x); return on; }, get length() { return get().length; } }; }
    getAttribute(k) { return k === 'id' ? this.id || null : k === 'class' ? this.className || null : k in this.attrs ? this.attrs[k] : null; } hasAttribute(k) { return this.getAttribute(k) !== null; } removeAttribute(k) { delete this.attrs[k]; } getAttributeNames() { return Object.keys(this.attrs); }
    setAttribute(k, v) { v = String(v); if (k === 'id') this.id = v; else if (k === 'class') this.className = v; else { this.attrs[k] = v; if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-(.)/g, (_, c) => c.toUpperCase())] = v; if (k === 'value' || k === 'type') this[k] = v; if (k === 'disabled') this.disabled = true; if (k === 'checked') this.checked = true; } }
    get innerHTML() { return this._html || ''; } set innerHTML(h) { this._html = String(h); this.childNodes.forEach(n => { n.parentNode = null; }); this.childNodes = []; parse(String(h), this); }
    get outerHTML() { return '<' + this.localName + '>'; } insertAdjacentHTML(p, h) { const t = new Element('x'); parse(h, t); t.childNodes.slice().forEach(n => (p === 'afterbegin' ? this.insertBefore(n, this.childNodes[0] || null) : p === 'beforebegin' ? this.before(n) : p === 'afterend' ? this.after(n) : this.appendChild(n))); }
    get innerText() { return this.textContent; } set innerText(v) { this.textContent = v; }
    querySelectorAll(s) { const out = []; const walk = n => n.children.forEach(c => { if (matches(c, s, this)) out.push(c); walk(c); }); walk(this); return out; }
    querySelector(s) { return this.querySelectorAll(s)[0] || null; } matches(s) { return matches(this, s, null); } closest(s) { let n = this; while (n && n.nodeType === 1) { if (matches(n, s, null)) return n; n = n.parentNode; } return null; }
    getElementsByTagName(t) { return this.querySelectorAll(t); } getElementsByClassName(c) { return this.querySelectorAll('.' + c); }
    getBoundingClientRect() { const w = this.id === 'rc' ? G.innerWidth : 100, h = this.id === 'rc' ? G.innerHeight : 20; return { left: 0, top: 0, right: w, bottom: h, x: 0, y: 0, width: w, height: h }; } getClientRects() { return [this.getBoundingClientRect()]; }
    focus() { G.document.activeElement = this; } blur() { G.document.activeElement = G.document.body; } click() { this.dispatchEvent(new Ev('click', { bubbles: true })); } select() { } scrollIntoView() { } scrollTo() { } animate() { return { finished: Promise.resolve(), cancel() { }, onfinish: null }; }
    requestPointerLock() { } setPointerCapture() { } releasePointerCapture() { } requestFullscreen() { return Promise.resolve(); } play() { return Promise.resolve(); } pause() { }
    cloneNode() { const c = new Element(this.localName); c.className = this.className; c.innerHTML = this.innerHTML; return c; }
  }
  const matches = (el, sel, root) => sel.split(',').some(s => { const parts = s.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/); const one = (e, p) => { const m = p.match(/^[a-z][\w-]*|\*|#[\w-]+|\.[\w-]+|\[[^\]]+\]|:[\w-]+(\([^)]*\))?/gi) || []; return m.every(t => t === '*' ? true : t[0] === '#' ? e.id === t.slice(1) : t[0] === '.' ? e.classList.contains(t.slice(1)) : t[0] === '[' ? (() => { const q = t.slice(1, -1).match(/^([\w-]+)(?:([\^$*]?=)["']?([^"']*)["']?)?$/); if (!q) return false; const v = e.getAttribute(q[1]); return q[2] ? v !== null && (q[2] === '=' ? v === q[3] : q[2] === '^=' ? v.startsWith(q[3]) : q[2] === '$=' ? v.endsWith(q[3]) : v.includes(q[3])) : v !== null; })() : t[0] === ':' ? (/^:not/.test(t) ? !one(e, t.slice(5, -1)) : t === ':scope' ? e === root : true) : e.localName === t.toLowerCase()); }; const go = (e, i) => { if (!one(e, parts[i])) return false; if (i === 0) return true; let child = false, j = i - 1; if (parts[j] === '>') { child = true; j--; } let p = e.parentNode; while (p && p.nodeType === 1) { if (go(p, j)) return true; if (child) return false; p = p.parentNode; } return false; }; return go(el, parts.length - 1); });
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0', times: '×', middot: '·' }, dec = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] || m);
  const parse = (h, root) => { const re = /<!--[\s\S]*?-->|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+|<)/g; let cur = root, m; while ((m = re.exec(h))) { if (m[1]) { let n = cur; while (n !== root && n.localName !== m[1].toLowerCase()) n = n.parentNode; if (n !== root) cur = n.parentNode; } else if (m[2]) { const e = G.document.createElement(m[2].toLowerCase()); const ar = /([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+)))?/g; let a; while ((a = ar.exec(m[3] || ''))) e.setAttribute(a[1], dec(a[2] !== undefined ? a[2] : a[3] !== undefined ? a[3] : a[4] || '')); cur.appendChild(e); if (!m[4] && !VOID.test(m[2])) cur = e; } else if (m[5]) cur.appendChild(text(dec(m[5]))); } };
  // ---- canvas: the native canvas object itself, with the element members mixed in (drawImage(canvas) checks for the native object)
  const mixin = (o, proto) => { for (let p = proto; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) for (const k of Object.getOwnPropertyNames(p)) if (k !== 'constructor' && !(k in o)) Object.defineProperty(o, k, Object.assign(Object.getOwnPropertyDescriptor(p, k), { configurable: true })); };
  const canvas = () => { const c = new _native.Canvas(); c.childNodes = []; c.parentNode = null; elementMembers.init.call(c, 'canvas'); mixin(c, Element.prototype); c.width = 300; c.height = 150; return c; };
  // ---- document
  const doc = new Element('#document'); doc.nodeType = 9; doc.documentElement = new Element('html'); doc.appendChild(doc.documentElement); doc.head = new Element('head'); doc.body = new Element('body'); doc.documentElement.append(doc.head, doc.body);
  doc.createElement = t => String(t).toLowerCase() === 'canvas' ? canvas() : new Element(String(t).toLowerCase()); doc.createElementNS = (n, t) => new Element(t); doc.createTextNode = text; doc.createDocumentFragment = () => new Element('fragment');
  doc.getElementById = id => doc.querySelector('#' + id); doc.activeElement = doc.body; doc.hidden = false; doc.visibilityState = 'visible'; doc.readyState = 'complete'; doc.pointerLockElement = null; doc.fullscreenElement = null; doc.exitPointerLock = () => { }; doc.exitFullscreen = () => Promise.resolve(); doc.execCommand = () => false; doc.fonts = { ready: Promise.resolve(), load: () => Promise.resolve([]) }; doc.title = '';
  const winT = new Target(), hash = T.hash ? '#' + T.hash : '';
  const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear(), key: i => [...m.keys()][i] || null, get length() { return m.size; } }; };
  const nativeAdd = G.addEventListener;
  defs({
    document: doc, innerWidth: T.w || 600, innerHeight: T.h || 400, devicePixelRatio: 1,
    addEventListener: (t, f, o) => winT.addEventListener(t, f, o), removeEventListener: (t, f) => winT.removeEventListener(t, f), dispatchEvent: e => winT.dispatchEvent(e),
    location: { hash, search: '', pathname: '/index.html', href: 'https://localhost/index.html' + hash, origin: 'https://localhost', protocol: 'https:', reload() { console.log('[stub] location.reload'); }, replace() { } }, history: { replaceState() { }, pushState() { } },
    screen: { width: T.w || 600, height: T.h || 400, orientation: { type: 'landscape-primary', addEventListener() { }, lock: () => Promise.resolve() } },
    navigator: { userAgent: T.ua || 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140 NeonVeinsNative', language: 'en-US', languages: ['en-US'], hardwareConcurrency: 8, deviceMemory: 8, onLine: false, maxTouchPoints: 0, getGamepads: () => [], clipboard: { writeText: () => Promise.resolve() }, platform: 'Linux' },
    matchMedia: q => ({ matches: false, media: q, addEventListener() { }, removeEventListener() { }, addListener() { } }), getComputedStyle: e => e.style || styleOf(), localStorage: store(), sessionStorage: store(),
    MutationObserver: class { observe() { } disconnect() { } takeRecords() { return []; } }, ResizeObserver: class { observe() { } unobserve() { } disconnect() { } }, IntersectionObserver: class { observe() { } disconnect() { } },
    Event: Ev, CustomEvent: Ev, KeyboardEvent: Ev, MouseEvent: Ev, PointerEvent: Ev, Element, HTMLElement: Element, Node, NodeFilter: { SHOW_TEXT: 4 }, alert() { }, confirm: () => true, scrollTo() { }, getSelection: () => null,
  });
  if (typeof G.Image === 'undefined') defs({ Image: _native.Image });
  G.localStorage.setItem('nv_lang_picked', '1');
  if (T.body) doc.body.innerHTML = T.body;
  // ---- sound: every node and parameter accepts anything and does nothing
  const param = () => new Proxy({ value: 0 }, { get: (o, k) => k === 'value' ? o.value : k === 'then' ? undefined : () => param0 }), param0 = {};
  const node = () => { const p = {}; const n = new Proxy({}, { get: (o, k) => k in o ? o[k] : k === 'then' ? undefined : k === 'connect' ? x => x : /^(disconnect|start|stop|setPeriodicWave|cancelScheduledValues|addEventListener)$/.test(k) ? () => { } : k === 'getFloatTimeDomainData' || k === 'getByteFrequencyData' ? () => { } : p[k] || (p[k] = param()), set: (o, k, v) => { o[k] = v; return true; } }); return n; };
  class AC { constructor(a, b, r) { this.sampleRate = r || 48000; this.state = 'running'; this.t0 = performance.now(); this.destination = node(); this.listener = node(); } get currentTime() { return (performance.now() - this.t0) / 1000; } resume() { return Promise.resolve(); } suspend() { return Promise.resolve(); } close() { return Promise.resolve(); } createBuffer(c, n, r) { const d = Array.from({ length: c }, () => new Float32Array(n)); return { numberOfChannels: c, length: n, sampleRate: r, duration: n / r, getChannelData: i => d[i], copyToChannel() { } }; } addEventListener() { } startRendering() { return Promise.resolve(this.createBuffer(2, 128, 48000)); } }
  ['Gain', 'Oscillator', 'BufferSource', 'BiquadFilter', 'Delay', 'Convolver', 'DynamicsCompressor', 'WaveShaper', 'StereoPanner', 'Panner', 'Analyser', 'ConstantSource', 'ChannelMerger', 'ChannelSplitter', 'PeriodicWave', 'IIRFilter'].forEach(k => { AC.prototype['create' + k] = node; });
  defs({ AudioContext: AC, OfflineAudioContext: AC, webkitAudioContext: undefined });
})();
