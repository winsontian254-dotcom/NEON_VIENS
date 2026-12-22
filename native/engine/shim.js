/* native/engine/shim.js: runs after babylon.es5.js + loaders and before the script blocks of index.html.
   The game starts with `new BABYLON.Engine(canvas, antialias, options, adaptToDeviceRatio)`; here that builds a
   BABYLON.NativeEngine instead. Everything else in this file fills in what NativeEngine or the runtime lacks and the
   game relies on. The game itself is not changed. Hooks for the host (all optional, set before this script):
     globalThis.NV_GPU_NAME   the renderer string of the graphics driver (GL_RENDERER / VkPhysicalDeviceProperties.deviceName);
                              the game's automatic graphics preset is chosen from it
*/
(() => {
  // ---- standard globals the runtime has not got, or has got wrong
  const G = globalThis, need = (k, v) => { if (typeof G[k] === 'undefined') Object.defineProperty(G, k, { value: v, writable: true, configurable: true }); };
  // JsRuntimeHost's URLSearchParams neither decodes %20 nor knows a key without '=': the game reads its hash flags that way.
  if (typeof G.URLSearchParams === 'undefined' || !new G.URLSearchParams('a&b=%20').has('a') || new G.URLSearchParams('a&b=%20').get('b') !== ' ') {
    const dec = s => { s = s.replace(/\+/g, ' '); try { return decodeURIComponent(s); } catch (e) { return s; } }, enc = s => encodeURIComponent(s).replace(/%20/g, '+');
    const Params = class URLSearchParams {
      constructor(init) {
        this._l = [];
        if (init == null) return;
        if (typeof init === 'string') { init.replace(/^\?/, '').split('&').forEach(p => { if (!p) return; const i = p.indexOf('='); this._l.push(i < 0 ? [dec(p), ''] : [dec(p.slice(0, i)), dec(p.slice(i + 1))]); }); return; }
        const list = typeof init[Symbol.iterator] === 'function' ? [...init] : Object.entries(init); list.forEach(([k, v]) => this._l.push([String(k), String(v)]));
      }
      get(k) { const e = this._l.find(x => x[0] === k); return e ? e[1] : null; }
      getAll(k) { return this._l.filter(x => x[0] === k).map(x => x[1]); }
      has(k) { return this._l.some(x => x[0] === k); }
      append(k, v) { this._l.push([String(k), String(v)]); }
      set(k, v) { const e = this._l.find(x => x[0] === k); if (e) { this._l = this._l.filter(x => x === e || x[0] !== k); e[1] = String(v); } else this.append(k, v); }
      delete(k) { this._l = this._l.filter(x => x[0] !== k); }
      forEach(f, t) { this._l.forEach(([k, v]) => f.call(t, v, k, this)); }
      entries() { return this._l.map(x => x.slice())[Symbol.iterator](); } keys() { return this._l.map(x => x[0])[Symbol.iterator](); } values() { return this._l.map(x => x[1])[Symbol.iterator](); }
      [Symbol.iterator]() { return this.entries(); }
      toString() { return this._l.map(([k, v]) => enc(k) + '=' + enc(v)).join('&'); }
    };
    Object.defineProperty(G, 'URLSearchParams', { value: Params, writable: true, configurable: true });
  }
  need('queueMicrotask', f => { Promise.resolve().then(f); });
  need('structuredClone', v => v === undefined ? v : JSON.parse(JSON.stringify(v)));
  need('btoa', s => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; let o = ''; s = String(s); for (let i = 0; i < s.length; i += 3) { const a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2), n = (a << 16) | ((b || 0) << 8) | (c || 0); o += A[n >> 18 & 63] + A[n >> 12 & 63] + (i + 1 < s.length ? A[n >> 6 & 63] : '=') + (i + 2 < s.length ? A[n & 63] : '='); } return o; });
  need('requestAnimationFrame', f => setTimeout(() => f(performance.now()), 16)); need('cancelAnimationFrame', id => clearTimeout(id));

  // ---- the engine
  const B0 = globalThis.BABYLON, Native = B0.NativeEngine, Real = B0.Engine;

  // ---- a second engine on another canvas (the character creator's live figure, NV.Human.preview). There is one graphics device
  // and one window, so the second one is the first behind a Proxy: its scenes render into a texture of the canvas' size, at the
  // start of every frame of the main engine, and the texture is then drawn into that canvas for the interface to show.
  let main = null;
  const second = (canvas) => {
    const own = Object.create(null), loops = [], ctx = canvas.getContext('2d'), Obs = B0.Observable; let rtt = null, beat = null, last = performance.now(), delta = 16;
    const size = () => [Math.max(1, canvas.width | 0), Math.max(1, canvas.height | 0)];
    const target = scene => {
      const [w, h] = size();
      if (rtt && (rtt.getRenderWidth() !== w || rtt.getRenderHeight() !== h || rtt.getScene() !== scene)) { rtt.dispose(); rtt = null; }
      if (!rtt) { rtt = new B0.RenderTargetTexture('nvSecondEngine', { width: w, height: h }, scene, { generateMipMaps: false, generateDepthBuffer: true, generateStencilBuffer: true, samples: 4 }); const i = scene.customRenderTargets.indexOf(rtt); if (i >= 0) scene.customRenderTargets.splice(i, 1); }
      return rtt;
    };
    const frame = () => {
      const now = performance.now(); delta = now - last; last = now;
      if (!loops.length) return;
      own.scenes.forEach(s => { if (s.activeCamera) s.activeCamera.outputRenderTarget = target(s); });
      loops.slice().forEach(f => { try { f(); } catch (e) { console.error('second engine', e); } });
      if (own.isDisposed || !rtt || !loops.length) return;
      const it = rtt.getInternalTexture(), [w, h] = size(); if (!it || !it._hardwareTexture) return;
      ctx.clearRect(0, 0, w, h); ctx.drawNativeTexture(it._hardwareTexture.underlyingResource, FLIP, 0, 0, w, h);
      main.wipeCaches(true);
    };
    Object.assign(own, {
      scenes: [], isDisposed: false, onDisposeObservable: new Obs(), onResizeObservable: new Obs(), onNewSceneAddedObservable: new Obs(),
      getRenderWidth: () => size()[0], getRenderHeight: () => size()[1], getRenderingCanvas: () => canvas, getInputElement: () => canvas, getScreenAspectRatio: () => size()[0] / size()[1], getAspectRatio: () => size()[0] / size()[1],
      resize() { }, setSize() { return false; }, setHardwareScalingLevel() { }, getHardwareScalingLevel: () => 1, getDeltaTime: () => delta,
      runRenderLoop(f) { if (loops.indexOf(f) < 0) loops.push(f); if (!beat) beat = main.onBeginFrameObservable.add(frame); },
      stopRenderLoop(f) { if (f) { const i = loops.indexOf(f); if (i >= 0) loops.splice(i, 1); } else loops.length = 0; if (!loops.length && beat) { main.onBeginFrameObservable.remove(beat); beat = null; } },
      dispose() { if (own.isDisposed) return; own.stopRenderLoop(); own.scenes.slice().forEach(s => s.dispose()); if (rtt) rtt.dispose(); rtt = null; own.isDisposed = true; own.onDisposeObservable.notifyObservers(own); },
    });
    return new Proxy(main, { get: (t, k) => k in own ? own[k] : t[k], set: (t, k, v) => { if (k in own) own[k] = v; else t[k] = v; return true; }, has: (t, k) => k in own || k in t });
  };
  const FLIP = true;   // the render target's first row is the bottom of the picture

  function Engine(canvas, antialias, options, adapt) {
    if (main && !main.isDisposed && canvas && canvas !== main._nvCanvas) return second(canvas);
    const e = new Native({ adaptToDeviceRatio: !!adapt, antialias: !!antialias, stencil: !options || options.stencil !== false });
    e._nvCanvas = canvas || null;
    e.onEndFrameObservable.add(sweep);
    main = e;
    try { keep(e); } catch (x) { console.warn('canvas keeper', x); }
    return e;
  }
  // `BABYLON.Engine.ALPHA_ADD`, `.Version` and the other statics keep working, and so does `instanceof BABYLON.Engine`.
  Object.setPrototypeOf(Engine, Real);
  Engine.prototype = Native.prototype;

  // The game keeps `BABYLON` in no other place than the global, so a derived namespace is enough when the bundle's own
  // property is read-only.
  try { B0.Engine = Engine; } catch (e) { }
  if (B0.Engine !== Engine) {
    const ns = Object.create(B0); Object.defineProperty(ns, 'Engine', { value: Engine, writable: true, configurable: true });
    Object.defineProperty(globalThis, 'BABYLON', { value: ns, writable: true, configurable: true });
  }

  // ---- memory: a DynamicTexture keeps the canvas it was painted on. In a browser that canvas is ordinary memory; here it is a
  // GPU render target with a depth buffer, up to two converted copies and the blur buffers, five to ten times the texture
  // itself, and the city has eighty of them. The game paints a texture once and shows it for the whole level, so the canvas is
  // given back after update(), once the copy into the texture has been handed to the GPU. Painting again later gets a new, empty canvas: every texture the game repaints is repainted in full.
  const DT = B0.DynamicTexture.prototype, dtUpdate = DT.update, dtGet = DT.getContext, KEEP_FRAMES = 12, waiting = new Map();
  // A released context has no NanoVG state behind it any more: a late call through an old reference must not reach native code.
  const dead = new Proxy({}, { get: (o, k) => k === 'canvas' ? null : typeof k === 'symbol' || k === 'then' ? undefined : () => undefined, set: () => true });
  const release = t => {
    const c = t._canvas, x = t._context; if (!c || !t._ownCanvas || !c.supportsDeferredDispose) return;
    t._canvas = null; t._context = null; if (t._texture) t._texture._dynamicTextureSource = null;
    try { c.dispose(); if (x) { x.dispose(); Object.setPrototypeOf(x, dead); } } catch (e) { console.warn('canvas release', e); }
  };
  DT.getContext = function () {
    if (!this._context && this._texture && this._ownCanvas) { const s = this.getSize(), c = this._getEngine().createCanvas(s.width, s.height); c.width = s.width; c.height = s.height; this._canvas = c; this._context = c.getContext('2d'); }
    return dtGet.call(this);
  };
  DT.update = function (...a) {
    if (!this._canvas) return;
    dtUpdate.apply(this, a);
    // Outside a frame (a level being built) commands run at once, so the canvas can go now: keeping all of the city's until the
    // level shows needed over a gigabyte. Inside a frame the copy is still queued.
    const q = this._getEngine()._commandBufferEncoder; if (q && !q._commandScopeOwner) { waiting.delete(this); release(this); } else waiting.set(this, KEEP_FRAMES);
  };
  // One canvas stays for good. Canvases share shaders and uniforms by name while any of them is alive; with none left, every new
  // canvas would create them again, and a level's worth in a single frame runs out of uniform slots.
  let keeper = null;
  const keep = e => {
    const c = keeper = e.createCanvas(4, 4), g = c.getContext('2d'); c.width = c.height = 4; g.fillRect(0, 0, 4, 4); g.shadowColor = '#fff'; g.shadowBlur = 8; g.fillRect(1, 1, 2, 2); g.flush(); c.getCanvasTexture(false, true, true);
  };
  const sweep = () => { waiting.forEach((n, t) => { if (n > 0) waiting.set(t, n - 1); else { waiting.delete(t); release(t); } }); };

  const P = Native.prototype;
  // NV.Quality reads the renderer name through getGlInfo(); NativeEngine has none.
  P.getGlInfo = function () { return { vendor: '', renderer: String(globalThis.NV_GPU_NAME || ''), version: 'Babylon Native' }; };
})();
