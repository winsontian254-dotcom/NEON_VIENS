/* Neon Veins native: host globals. The first script that runs (step 1 of native/README.md).
 *
 * C++ (HostServices.cpp) installs `NVNative` with the raw calls; this file turns it into what a page expects:
 *   localStorage, sessionStorage, fetch (http and https with every method), navigator.*, screen.*, window.NVAndroid
 * and into `NVHost`, which the other native areas use:
 *   NVHost.on(type, handler)   subscribe to an event of the app, returns a function that unsubscribes. Types:
 *     'pointer'     { type: 'pointerdown|pointermove|pointerup|pointercancel', pointerId, clientX, clientY (CSS pixels), pressure, pointerType, button, buttons, isPrimary, timeStamp }
 *     'wheel'       { clientX, clientY, deltaX, deltaY }
 *     'key'         { type: 'keydown|keyup', code, key, repeat, shiftKey, ctrlKey, altKey, metaKey }   (hardware keyboards)
 *     'text'        { value, start, end, done, enter }  the text field opened with NVHost.text.open() changed; done: it was closed, enter: with the keyboard's Done key
 *     'back'        {}                               Android Back; without a handler, window.NVAndroidBack() decides as in the WebView app
 *     'lifecycle'   { state: 'pause' | 'resume' }    JavaScript stops running shortly after 'pause': save now
 *     'surface'     { width, height (pixels), ratio, angle, insets: { left, top, right, bottom }, lost }
 *     'orientation' { alpha, beta, gamma }           only between NVHost.gyro(true) and NVHost.gyro(false)
 *     'gamepad'     { type: 'gamepadconnected|gamepaddisconnected', gamepad }
 *   Without a subscriber, events go to window.dispatchEvent / document.dispatchEvent as DOM events if those exist.
 *   NVHost.info                 { model, sdk, language, languages, cores, memory (GB), refresh (Hz), version, code, width, height, ratio, angle, insets }
 *   NVHost.text.open({ value, type: 'text|password|email|number', max, hint, multiline, start, end }) / .set(value, start, end) / .close()
 *   NVHost.gyro(on), NVHost.vibrate(pattern), NVHost.restart() (location.reload), NVHost.exit(), NVHost.status(text) (text over the picture, '' hides it)
 *   NVHost.mark(text), .memory()  time and memory use, for the log the owner can share
 *   NVHost.openUrl(url), NVHost.runScripts([assets]), NVHost.readText(asset) / readBytes(asset): null when it does not exist; '/system/fonts/<file>' reads a font of the phone
 *   NVHost.uiHost(more), NVHost.connectUI(NVUI): everything above, wired to native/ui (see there)
 */
(() => {
  'use strict';
  const G = globalThis, N = G.NVNative;
  if (!G.window) G.window = G;
  const call = (name, arg, body) => N.call(name, JSON.stringify(arg === undefined ? null : arg), body);
  const define = (target, key, get) => Object.defineProperty(target, key, { get, set(v) { Object.defineProperty(target, key, { value: v, writable: true, configurable: true, enumerable: true }); }, configurable: true, enumerable: true });
  const report = e => { try { const s = e && e.stack || ''; console.error(s.includes(e && e.message) ? s : e + '\n' + s); } catch (_) { } }; // JavaScriptCore's stack has no message

  /* ---- storage ---- */
  class Storage {
    getItem() { return null; }
    setItem() { }
    removeItem() { }
    clear() { }
    key() { return null; }
  }
  const makeStorage = back => {
    const need = (n, args) => { if (args.length < n) throw new TypeError(n + ' argument' + (n > 1 ? 's' : '') + ' required, but only ' + args.length + ' present.'); };
    const api = {
      getItem(...a) { need(1, a); return back.get(String(a[0])); },
      setItem(...a) { need(2, a); back.set(String(a[0]), String(a[1])); },
      removeItem(...a) { need(1, a); back.remove(String(a[0])); },
      clear() { back.clear(); },
      key(...a) { need(1, a); return back.key(Math.trunc(Number(a[0])) || 0); },
    };
    const target = Object.assign(Object.create(Storage.prototype), {});
    const own = p => typeof p === 'string' && !(p in api) && p !== 'length';
    const keys = () => { const out = []; for (let i = 0, n = back.length(); i < n; i++) out.push(back.key(i)); return out; };
    return new Proxy(target, { // localStorage.foo, localStorage['foo'] = 1, delete, `in`, Object.keys and for-in work as in a page
      get(t, p) { if (p === 'length') return back.length(); if (own(p)) { const v = back.get(p); return v === null ? t[p] : v; } return p in api ? api[p] : t[p]; },
      set(t, p, v) { if (own(p)) back.set(p, String(v)); return true; },
      deleteProperty(t, p) { if (own(p)) back.remove(p); return true; },
      has(t, p) { return own(p) ? back.get(p) !== null || p in t : true; },
      ownKeys: () => keys(),
      getOwnPropertyDescriptor(t, p) { const v = own(p) ? back.get(p) : null; return v === null ? undefined : { value: v, writable: true, enumerable: true, configurable: true }; },
    });
  };
  G.Storage = Storage;
  G.localStorage = makeStorage({ get: k => N.storageGet(k), set: (k, v) => N.storageSet(k, v), remove: k => N.storageRemove(k), clear: () => N.storageClear(), length: () => N.storageLength(), key: i => N.storageKey(i) });
  const session = new Map();
  G.sessionStorage = makeStorage({ get: k => session.has(k) ? session.get(k) : null, set: (k, v) => { session.set(k, v); }, remove: k => { session.delete(k); }, clear: () => session.clear(), length: () => session.size, key: i => { const k = [...session.keys()][i]; return k === undefined ? null : k; } });

  /* ---- events ---- */
  const subs = new Map();
  const H = G.NVHost = {
    info: JSON.parse(call('info')),
    on(type, handler) { if (!subs.has(type)) subs.set(type, new Set()); subs.get(type).add(handler); return () => subs.get(type).delete(handler); },
    gyro(on) { call('gyro', !!on); },
    vibrate(pattern) { const p = (Array.isArray(pattern) ? pattern : [pattern]).map(v => Math.max(0, Math.min(10000, Math.round(Number(v) || 0)))).slice(0, 99); call('vibrate', p); return true; },
    restart() { call('restart'); },
    exit() { call('exit'); },
    mark(text) { call('mark', String(text)); }, // into the log with the time since the start of the app, followed by a line about memory
    memory: () => call('memory'),
    openUrl(url) { call('openUrl', String(url)); },
    status(text) { call('status', String(text == null ? '' : text)); },
    text: {
      open(o) { call('textOpen', Object.assign({ value: '', type: 'text', max: 0, hint: '', multiline: false }, o)); },
      set(value, start, end) { call('textSet', { value: String(value), start: start == null ? -1 : start, end: end == null ? -1 : end }); },
      close() { call('textClose'); },
    },
    readText: path => N.readText(path),
    readBytes: path => N.readBytes(path),
    runScripts: list => N.runScripts(list),
  };
  const deliver = (type, e) => {
    const set = subs.get(type); if (!set || !set.size) return false;
    [...set].forEach(f => { try { f(e); } catch (err) { report(err); } });
    return true;
  };
  // DOM events for scripts that run without native/ui (the self-test, or a page before the interface subscribes)
  const dom = (target, Ctor, type, props) => {
    if (!target || typeof target.dispatchEvent !== 'function') return;
    let e; try { e = typeof Ctor === 'function' ? new Ctor(type, props) : Object.assign({ type, preventDefault() { }, stopPropagation() { } }, props); } catch (_) { return; }
    try { target.dispatchEvent(e); } catch (err) { report(err); }
  };
  const ACTION = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'], KIND = ['touch', 'mouse', 'pen'];
  N.onpointer = (action, id, x, y, pressure, kind, button, buttons, primary, time) => {
    const r = H.info.ratio || 1, e = { type: ACTION[action], pointerId: id, clientX: x / r, clientY: y / r, pressure, pointerType: KIND[kind] || 'touch', button, buttons, isPrimary: primary, timeStamp: time };
    if (!deliver('pointer', e)) dom(G, G.PointerEvent, e.type, Object.assign({ bubbles: true, cancelable: true }, e));
  };
  const handlers = {
    wheel(e) { if (!deliver('wheel', e)) dom(G, G.WheelEvent, 'wheel', Object.assign({ bubbles: true, cancelable: true }, e)); },
    key(e) { if (!deliver('key', e)) dom(G, G.KeyboardEvent, e.type, Object.assign({ bubbles: true, cancelable: true }, e)); },
    text(e) { deliver('text', e); },
    back() {
      if (deliver('back', {})) return;
      let r = 'exit'; try { if (typeof G.NVAndroidBack === 'function') r = G.NVAndroidBack(); } catch (err) { report(err); }
      if (r != null && String(r).includes('exit')) H.exit(); else call('backHandled');
    },
    lifecycle(e) {
      hidden = e.state === 'pause';
      if (deliver('lifecycle', e)) return;
      dom(G.document, G.Event, 'visibilitychange', {});
      if (hidden) dom(G, G.Event, 'pagehide', {}); else dom(G, G.Event, 'pageshow', {});
    },
    surface(e) { Object.assign(H.info, e); if (!deliver('surface', e) && !e.lost) dom(G, G.Event, 'resize', {}); },
    orientation(e) { if (!deliver('orientation', e)) dom(G, G.DeviceOrientationEvent, 'deviceorientation', Object.assign({ absolute: false }, e)); },
    gamepad(e) { const ev = { type: e.type, gamepad: { id: e.name, index: 0, connected: e.type === 'gamepadconnected', mapping: 'standard' } }; if (!deliver('gamepad', ev)) dom(G, G.Event, e.type, {}); },
    http(e, body) { const p = pending.get(e.id); if (p) { pending.delete(e.id); p(e, body); } },
    error(e) { report(new Error(e.message)); },
  };
  N.onevent = (type, json, body) => { const f = handlers[type]; if (f) f(JSON.parse(json), body); else console.warn('NVHost: unknown event ' + type); };

  /* ---- document.hidden, in case native/ui does not set it itself ---- */
  let hidden = false;
  H.isHidden = () => hidden;

  /* ---- fetch: Babylon Native's own only does GET and POST, and loses the body of an error answer ---- */
  let nextId = 1; const pending = new Map(), nativeFetch = G.fetch;
  const abortError = () => { const e = new Error('The user aborted a request.'); e.name = 'AbortError'; e.code = 20; return e; };
  class Headers {
    constructor(init) { this._m = new Map(); if (!init) return; if (typeof init.forEach === 'function' && !Array.isArray(init)) init.forEach((v, k) => this.append(k, v)); else (Array.isArray(init) ? init : Object.entries(init)).forEach(([k, v]) => this.append(k, v)); }
    append(k, v) { k = String(k).toLowerCase(); this._m.set(k, this._m.has(k) ? this._m.get(k) + ', ' + v : String(v)); }
    set(k, v) { this._m.set(String(k).toLowerCase(), String(v)); }
    get(k) { k = String(k).toLowerCase(); return this._m.has(k) ? this._m.get(k) : null; }
    has(k) { return this._m.has(String(k).toLowerCase()); }
    delete(k) { this._m.delete(String(k).toLowerCase()); }
    forEach(f, t) { this._m.forEach((v, k) => f.call(t, v, k, this)); }
    entries() { return this._m.entries(); }
    keys() { return this._m.keys(); }
    values() { return this._m.values(); }
    [Symbol.iterator]() { return this._m.entries(); }
  }
  class Response {
    constructor(body, o = {}) { this._b = body == null ? new ArrayBuffer(0) : typeof body === 'string' ? new TextEncoder().encode(body).buffer : ArrayBuffer.isView(body) ? body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) : body; this.status = o.status == null ? 200 : o.status; this.statusText = o.statusText || ''; this.headers = new Headers(o.headers); this.url = o.url || ''; this.redirected = !!o.redirected; this.type = 'basic'; this.bodyUsed = false; }
    get ok() { return this.status >= 200 && this.status < 300; }
    _take() { if (this.bodyUsed) return Promise.reject(new TypeError('Body has already been read')); this.bodyUsed = true; return Promise.resolve(this._b); }
    arrayBuffer() { return this._take(); }
    text() { return this._take().then(b => new TextDecoder('utf-8').decode(new Uint8Array(b))); }
    json() { return this.text().then(JSON.parse); }
    blob() { return this._take().then(b => new Blob([b], { type: this.headers.get('content-type') || '' })); }
    clone() { return new Response(this._b, { status: this.status, statusText: this.statusText, headers: this.headers, url: this.url, redirected: this.redirected }); }
  }
  if (!G.Headers) G.Headers = Headers;
  G.Response = Response;
  G.fetch = function fetch(input, init = {}) {
    const url = typeof input === 'object' && input && input.url ? input.url : String(input);
    if (/^(data|blob):/i.test(url)) return nativeFetch ? nativeFetch(input, init) : Promise.reject(new TypeError('Failed to fetch'));
    if (!/^https?:/i.test(url)) { // a file of the app: next to index.html in a page, assets/game/ here
      const path = url.replace(/^app:\/\/\/?/, '').replace(/[?#].*$/, '').replace(/^(\.?\/)+/, ''), data = N.readBytes(/^app:/i.test(url) ? path : 'game/' + path);
      return Promise.resolve(new Response(data, { status: data ? 200 : 404, statusText: data ? 'OK' : 'Not Found', url }));
    }
    return new Promise((resolve, reject) => {
      const signal = init.signal;
      if (signal && signal.aborted) { reject(abortError()); return; }
      const headers = []; new Headers(init.headers || (typeof input === 'object' && input.headers)).forEach((v, k) => headers.push(k, v));
      let body = init.body; const id = nextId++, method = String(init.method || 'GET').toUpperCase();
      if (body != null && (method === 'GET' || method === 'HEAD')) { reject(new TypeError('Request with GET/HEAD method cannot have body.')); return; }
      if (body != null && !(body instanceof ArrayBuffer) && !ArrayBuffer.isView(body)) { body = new TextEncoder().encode(String(body)); if (!headers.some((h, i) => !(i & 1) && h === 'content-type')) headers.push('content-type', 'text/plain;charset=UTF-8'); }
      const onAbort = () => { if (pending.delete(id)) { call('httpAbort', id); reject(abortError()); } };
      pending.set(id, (e, data) => {
        if (signal && signal.removeEventListener) signal.removeEventListener('abort', onAbort);
        if (!e.status) { const err = new TypeError('Failed to fetch'); err.cause = e.error; reject(err); return; }
        const h = new Headers(); for (let i = 0; i + 1 < e.headers.length; i += 2) h.append(e.headers[i], e.headers[i + 1]);
        resolve(new Response(data, { status: e.status, statusText: e.statusText, headers: h, url: e.url, redirected: e.url !== url }));
      });
      if (signal && signal.addEventListener) signal.addEventListener('abort', onAbort);
      call('http', { id, url, method, headers, hasBody: body != null }, body == null ? undefined : body);
    });
  };

  /* ---- navigator and screen (native/ui may add to these objects, not replace them) ---- */
  const I = H.info, nav = G.navigator || (G.navigator = {});
  nav.userAgent = 'Mozilla/5.0 (Linux; Android ' + I.release + '; ' + I.model + ') NeonVeinsNative/' + I.version + ' Mobile'; // "Android" and "Mobile" switch the touch controls on
  nav.platform = 'Linux aarch64'; nav.vendor = '';
  nav.language = I.language; nav.languages = I.languages;
  nav.hardwareConcurrency = I.cores; nav.deviceMemory = I.memory; nav.maxTouchPoints = 10;
  define(nav, 'onLine', () => call('online') !== 'false');
  nav.vibrate = pattern => H.vibrate(pattern);
  nav.clipboard = { writeText: text => { call('clipboard', String(text)); return Promise.resolve(); }, readText: () => Promise.reject(new Error('Reading the clipboard is not supported')) };
  const actuator = device => ({
    type: 'dual-rumble',
    playEffect(type, o = {}) { call('rumble', { device, strong: Math.min(1, Math.max(0, +o.strongMagnitude || 0)), weak: Math.min(1, Math.max(0, +o.weakMagnitude || 0)), ms: Math.min(5000, Math.max(0, +o.duration || 0)) }); return Promise.resolve('complete'); },
    reset() { call('rumble', { device, strong: 0, weak: 0, ms: 0 }); return Promise.resolve('complete'); },
  });
  const slots = []; // a pad keeps its index while it is connected, as in a browser
  nav.getGamepads = () => {
    const raw = N.pads(), out = [null, null, null, null];
    for (let i = 0; i < slots.length; i++) if (slots[i] && !raw.some(p => p[0] === slots[i].device)) slots[i] = null;
    for (const p of raw) {
      let index = slots.findIndex(s => s && s.device === p[0]);
      if (index < 0) { index = slots.findIndex(s => !s); if (index < 0) index = slots.length; slots[index] = { device: p[0], actuator: actuator(p[0]) }; }
      const buttons = []; for (let b = 0; b < 17; b++) { const value = p[2 + b]; buttons.push({ pressed: value > .5, touched: value > 0, value }); }
      out[index] = { id: p[23], index, connected: true, mapping: 'standard', timestamp: p[1], buttons, axes: [p[19], p[20], p[21], p[22]], vibrationActuator: slots[index].actuator };
    }
    return out;
  };
  const scr = G.screen || (G.screen = {});
  define(scr, 'width', () => I.width / (I.ratio || 1)); define(scr, 'height', () => I.height / (I.ratio || 1));
  define(scr, 'availWidth', () => scr.width); define(scr, 'availHeight', () => scr.height);
  if (!scr.orientation) { scr.orientation = { type: 'landscape-primary', lock: () => Promise.resolve(), unlock() { }, addEventListener() { }, removeEventListener() { } }; define(scr.orientation, 'angle', () => I.angle || 0); }

  /* ---- window.NVAndroid: the same methods as GameActivity.Bridge of the WebView app ---- */
  G.NVAndroid = {
    getMode: () => call('getMode'),
    setMode: m => { call('setMode', String(m)); },
    exitToLauncher: () => H.exit(),
    version: () => I.version,
    share: (name, text) => { call('share', { name: String(name), text: String(text) }); },
  };

  /* ---- native/ui ----
     NVUI.install({ width, height, dpr, userAgent: navigator.userAgent, language: navigator.language, coarse: true, ownRaf: false,
                    host: NVHost.uiHost({ createCanvas, loadImage }) });   // the two functions come from whoever paints the interface
     NVHost.connectUI(NVUI);                                              // from here on events go to the interface */
  H.uiHost = more => Object.assign({
    keyboard(on) { if (!on) H.text.close(); }, // opened by the focus itself, see connectUI: the interface does not call this when the focus goes from one field to the next
    openURL: H.openUrl, reload: H.restart, vibrate: H.vibrate, clipboard: text => nav.clipboard.writeText(text), gamepads: nav.getGamepads,
  }, more);
  H.connectUI = ui => {
    if (G.navigator !== nav) for (const k of Object.keys(nav)) Object.defineProperty(G.navigator, k, Object.getOwnPropertyDescriptor(nav, k)); // install() made its own navigator and screen
    if (G.screen !== scr && G.screen.orientation) define(G.screen.orientation, 'angle', () => I.angle || 0);
    H.on('pointer', e => ui.pointer(e.type.slice(7), e.clientX, e.clientY, e.pointerId, e.pointerType, Math.max(0, e.button)));
    H.on('wheel', e => ui.wheel(e.clientX, e.clientY, e.deltaX, e.deltaY));
    H.on('key', e => ui.key(e.type === 'keydown', e.code, e.key, { shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey }, e.repeat));
    H.on('surface', e => { if (!e.lost) ui.resize(Math.floor(e.width / e.ratio), Math.floor(e.height / e.ratio), e.ratio); });
    H.on('lifecycle', e => { ui.visibility(e.state !== 'pause'); if (e.state === 'pause') dom(G, G.Event, 'pagehide', {}); });
    const typing = f => f && (f.tagName === 'TEXTAREA' || f.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|color)$/.test(f.type)) ? f : null;
    G.document.addEventListener('focusin', () => {
      const f = typing(G.document.activeElement); if (!f) return;
      const n = f.value.length, at = v => typeof v === 'number' ? v : n;
      H.text.open({ value: f.value, type: /^(password|email|number)$/.test(f.type) ? f.type : 'text', multiline: f.tagName === 'TEXTAREA', max: f.maxLength > 0 ? f.maxLength : 0, start: at(f.selectionStart), end: at(f.selectionEnd) });
    });
    H.on('text', e => {
      const f = typing(G.document.activeElement); if (!f) return;
      if (f.value !== e.value) {
        f.value = e.value; if (f.setSelectionRange) f.setSelectionRange(e.start, e.end);
        dom(f, G.InputEvent || G.Event, 'input', { bubbles: true, inputType: 'insertText' });
        if (f.value !== e.value && !e.done) H.text.set(f.value); // the page changed what was typed
      } else if (f.setSelectionRange && !e.done) f.setSelectionRange(e.start, e.end);
      if (e.enter) { ui.key(true, 'Enter', 'Enter', {}, false); ui.key(false, 'Enter', 'Enter', {}, false); }
      if (e.done && G.document.activeElement === f) f.blur();
    });
    // the sensor runs only while the page listens to it
    const add = G.addEventListener, remove = G.removeEventListener, listeners = new Set();
    G.addEventListener = (type, f, o) => { if (type === 'deviceorientation') { listeners.add(f); H.gyro(true); } return add(type, f, o); };
    G.removeEventListener = (type, f, o) => { if (type === 'deviceorientation' && listeners.delete(f) && !listeners.size) H.gyro(false); return remove(type, f, o); };
    H.on('orientation', e => { const ev = new G.Event('deviceorientation'); Object.assign(ev, { alpha: e.alpha, beta: e.beta, gamma: e.gamma, absolute: false }); G.dispatchEvent(ev); });
  };

  /* ---- the bundled V8 has no Intl: numbers and dates would come out bare ---- */
  if (typeof Intl === 'undefined') {
    Number.prototype.toLocaleString = function (l, o) {
      const n = Number(this); if (!isFinite(n)) return String(n);
      const max = o && o.maximumFractionDigits != null ? o.maximumFractionDigits : Math.max(3, o && o.minimumFractionDigits || 0), min = o && o.minimumFractionDigits || 0;
      let [a, b = ''] = Math.abs(n).toFixed(Math.min(20, max)).split('.'); b = b.replace(/0+$/, '').padEnd(min, '0');
      a = a.replace(/\B(?=(\d{3})+(?!\d))/g, ','); const zero = !/[1-9]/.test(a + b);
      return (n < 0 && !zero ? '-' : '') + a + (b ? '.' + b : '');
    };
    const two = v => String(v).padStart(2, '0');
    Date.prototype.toLocaleDateString = function () { return isNaN(this) ? 'Invalid Date' : this.getFullYear() + '-' + two(this.getMonth() + 1) + '-' + two(this.getDate()); };
    Date.prototype.toLocaleTimeString = function () { return isNaN(this) ? 'Invalid Date' : two(this.getHours()) + ':' + two(this.getMinutes()) + ':' + two(this.getSeconds()); };
    Date.prototype.toLocaleString = function () { return isNaN(this) ? 'Invalid Date' : this.toLocaleDateString() + ' ' + this.toLocaleTimeString(); };
  }
})();
