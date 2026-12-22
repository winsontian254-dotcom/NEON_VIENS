/* native/ui on Babylon Native: gives NVUI its canvases, images and fonts, and draws the finished picture over the 3D scene.
   Load order: dist/nvui.js, host-babylon.js, then NVUIHost.install({ ... }) before Babylon.js; NVUIHost.attach(engine) once the engine exists.
   Globals it uses: _native.Canvas, _native.Image (Babylon Native's Canvas polyfill). */
(function (G) {
  'use strict';
  const H = { tex: null, scene: null, every: 1, n: 0 };
  const mk = (w, h) => { const c = new G._native.Canvas(); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };
  const load = s => new Promise((ok, no) => { const i = new G._native.Image(); i.onload = () => ok(i); i.onerror = e => no(e || new Error('image')); i.src = s; });
  H.host = Object.assign({ createCanvas: mk, loadImage: load, play: G._native && G._native.nvuiPlay ? (cv, b, n, strs, objs) => { G._native.nvuiPlay(cv, b, n, strs, objs); } : null, measure: (name, ch) => { const c = H._mc || (H._mc = mk(8, 8).getContext('2d')); c.font = '100px "' + name + '"'; return c.measureText(ch).width / 100; } });
  /* fonts: [{ family, weight, name, data: ArrayBuffer, [fallback], [generic], [metrics only: asc, desc, has] }] */
  H.fonts = list => { for (const f of list) if (f.data) G._native.Canvas.loadTTF(f.name, f.data instanceof ArrayBuffer ? f.data : f.data.buffer); G.NVUI.fonts(list.map(f => f.metrics ? Object.assign({}, f, { data: undefined }, f.metrics) : f)); };
  H.install = o => { const h = Object.assign({}, H.host, o.host || {}); G.NVUI.install(Object.assign({}, o, { host: h })); return G.NVUI; };
  H.canvas = () => { const U = G.NVUI, w = Math.round(G.innerWidth * U.dpr), h = Math.round(G.innerHeight * U.dpr); if (!H.cv || H.cv.width !== w || H.cv.height !== h) { H.cv = mk(w, h); H.ctx = H.host.play ? U.recorder(H.cv) : H.cv.getContext('2d'); H.ctx.real && H.ctx.real.measureText('x'); if (H.host.play) U.flattenOpacity = true; U.damageAll(); } return H.ctx; };
  /* one overlay for every scene of the game: a second render function that runs after the game's own in the same frame */
  H.attach = engine => {
    const B = G.BABYLON, U = G.NVUI; U.overlay = true; U.damageAll(); const sc = H.scene = new B.Scene(engine, { virtual: true }); sc.autoClear = false; sc.autoClearDepthAndStencil = true; sc.skipPointerMovePicking = true; new B.FreeCamera('nvui', B.Vector3.Zero(), sc); let tex = null, layer = null, cv = null;
    const fit = () => { H.canvas(); if (cv === H.cv) return; cv = H.cv; if (tex) tex.dispose(); tex = H.tex = new B.DynamicTexture('nvui', cv, { scene: sc, generateMipMaps: false }, false, B.Texture.BILINEAR_SAMPLINGMODE); tex.hasAlpha = true; if (layer) layer.dispose(); layer = new B.Layer('nvui', null, sc, false); layer.texture = tex; layer.alphaBlendingMode = B.Constants.ALPHA_PREMULTIPLIED_PORTERDUFF || 7; };
    H.step = () => { fit(); if (H.n++ % H.every === 0 || U.ready !== true) { if (U.frame(undefined, H.ctx)) { const t = performance.now(); tex.update(true, true); U.stats.upload = performance.now() - t; } else U.stats.upload = 0; } sc.render(); }; engine.runRenderLoop(H.step); return H;
  };
  G.NVUIHost = H;
})(globalThis);
