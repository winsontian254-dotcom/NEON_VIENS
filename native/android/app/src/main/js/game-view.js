/* The real game, between its engine and the screen. Runs before game-start.js, which calls NVView.attach(engine) once the interface is attached.
   1. A sharp interface. The game draws at a lower resolution than the screen has (its graphics presets, and less when a level runs slowly). In a browser only the
      3D picture gets softer; here the interface is drawn into the same back buffer. So the back buffer keeps every pixel of the screen, the 3D goes into a
      texture of the size the game asked for, and the overlay scene of the interface draws that texture first. The game's own scaling goes on working and no
      longer rebuilds the swap chain. Cardboard keeps the plain way: it has a camera per eye, with lens correction.
   2. Times per frame, split into game, 3D, HUD layout and HUD drawing, in the log every 15 seconds (NVHost.mark). */
globalThis.NVView = (() => {
  'use strict';
  const V = { where: 'menus', sharp: true }, now = () => performance.now(), EVERY = 15000;
  let engine, B, real, width0, height0, full = 1, level = 1, plain = false, onScreen = false;
  let screen = [1, 1], world = [1, 1], target = null, layer = null;

  const measure = () => {
    screen = [width0.call(engine, true), height0.call(engine, true)];
    const k = plain ? 1 : Math.min(1, full / level); world = screen.map(n => Math.max(1, Math.round(n * k)));
  };
  // Babylon keeps the level in a field as well, and divides picking positions by it: it has to be the one that belongs to the size the game sees
  const apply = () => { real.call(engine, plain ? level : full); engine._hardwareScalingLevel = level; measure(); };

  const texture = () => {
    const [w, h] = world;
    if (plain || w >= screen[0]) { if (layer) layer.isEnabled = false; return null; }
    if (!target) {
      const sc = NVUIHost.scene;
      target = new B.RenderTargetTexture('nv3d', { width: w, height: h }, sc, { generateMipMaps: false, generateDepthBuffer: true, generateStencilBuffer: true, samplingMode: B.Texture.BILINEAR_SAMPLINGMODE });
      target.wrapU = target.wrapV = B.Texture.CLAMP_ADDRESSMODE;
      const i = sc.customRenderTargets.indexOf(target); if (i >= 0) sc.customRenderTargets.splice(i, 1); // nothing draws it but the game's scenes
      Object.defineProperty(target, 'renderPassId', { get: () => B.Constants.RENDERPASS_MAIN }); // the same shaders as on the screen, already compiled
      layer = new B.Layer('nv3d', null, sc, true); layer.texture = target; layer.alphaBlendingMode = B.Constants.ALPHA_DISABLE;
    } else if (target.getRenderWidth() !== w || target.getRenderHeight() !== h) target.resize({ width: w, height: h });
    layer.isEnabled = true;
    return target;
  };

  const wrap = scene => {
    if (scene === NVUIHost.scene || scene._nvView) return; scene._nvView = true;
    // the game's own code runs inside render(), from these two: it counts as game, not as 3D
    for (const o of [scene.onBeforeRenderObservable, scene.onAfterRenderObservable]) { const tell = o.notifyObservers; o.notifyObservers = function () { const t = now(); try { return tell.apply(this, arguments); } finally { logic += now() - t; } }; }
    const render = scene.render;
    scene.render = function () {
      const t = now(), mine = logic, cam = this.activeCamera, simple = !V.sharp || !!(cam && cam.rigCameras && cam.rigCameras.length);
      if (simple !== plain) { plain = simple; apply(); }
      const to = cam ? texture() : null, before = to && cam.outputRenderTarget;
      if (to) cam.outputRenderTarget = to;
      try { return render.apply(this, arguments); } finally {
        if (to) { cam.outputRenderTarget = before; if (engine._currentRenderTarget === to.renderTarget) engine.unBindFramebuffer(to.renderTarget, true); }
        draw += now() - t - (logic - mine);
      }
    };
  };

  // ---- times: one sum and one highest value for each part
  const PARTS = ['game', '3D', 'HUD scripts', 'HUD layout', 'HUD drawing'];
  let began = 0, draw = 0, logic = 0, sums, tops, gaps, since;
  const clear = () => { sums = PARTS.map(() => 0); tops = PARTS.map(() => 0); gaps = []; since = now(); NVNative.frames(); };
  const add = ms => ms.forEach((v, i) => { sums[i] += v; if (v > tops[i]) tops[i] = v; });
  const report = () => {
    const n = gaps.length, [frames, driver, gpu, draws, driverTop, gpuTop] = NVNative.frames(), sorted = gaps.slice().sort((a, b) => a - b), f = (v, d = 1) => v.toFixed(d);
    if (n < 10) return null;
    return `frames · ${V.where}: ${f(1000 * n / gaps.reduce((a, b) => a + b, 0), 0)} a second, 95% within ${f(sorted[Math.floor(n * .95)], 0)} ms, longest ${f(sorted[n - 1], 0)} ms · average (longest) in ms: `
      + PARTS.map((p, i) => `${p} ${f(sums[i] / n)} (${f(tops[i], 0)})`).join(', ') + (frames ? `, driver ${f(driver / frames)} (${f(driverTop, 0)}), GPU ${gpu ? f(gpu / frames) + ' (' + f(gpuTop, 0) + ')' : 'unknown'} · ${f(draws / frames, 0)} draws` : '')
      + ` · 3D ${world.join('x')} on a screen of ${screen.join('x')}, preset ${NV.Quality.get().key}`;
  };
  V.report = () => { const text = report(); clear(); if (text) NVHost.mark(text); return text; };
  V.size = () => ({ screen, world, level, plain });

  V.attach = e => {
    engine = e; B = BABYLON; real = e.setHardwareScalingLevel; width0 = e.getRenderWidth; height0 = e.getRenderHeight; level = e.getHardwareScalingLevel(); full = 1 / (devicePixelRatio || 1);
    e.setHardwareScalingLevel = v => { level = v; if (plain) apply(); else { e._hardwareScalingLevel = v; measure(); } };
    const size = i => all => !all && e._currentRenderTarget ? (i ? e._currentRenderTarget.height : e._currentRenderTarget.width) : (onScreen ? screen : world)[i];
    e.getRenderWidth = size(0); e.getRenderHeight = size(1);
    const sc = NVUIHost.scene, compose = sc.render;
    sc.render = function () { onScreen = true; try { return compose.apply(this, arguments); } finally { onScreen = false; } };
    e.scenes.forEach(wrap); e.onNewSceneAddedObservable.add(wrap);
    apply(); clear();

    e.onBeginFrameObservable.add(() => {
      const t = now(), gap = t - began; if (began && gap < 5000 && !document.hidden) gaps.push(gap); began = t; draw = logic = 0; measure();
      if (t - since > EVERY) V.report();
    }, -1, true);
    const step = NVUIHost.step; e.stopRenderLoop(step);
    e.runRenderLoop(() => {
      const a = now(), s = NVUI.stats; s.js = s.layout = 0; step(); const all = now() - a;
      add([Math.max(0, a - began - draw), draw, s.js, s.layout, Math.max(0, all - s.js - s.layout)]);
    });
    addEventListener('visibilitychange', () => { began = 0; });
  };
  return V;
})();
