/* Last script of a test run: lets the game that is already starting go on, waits for a level, takes a picture and prints counters.
   globalThis.NV_TEST: { hash, body, shot: 'name', frames: n rendered frames in the level before the picture, prep(L): optional, runs once in the level } */
(() => {
  { const o = NV.Level.start; NV.Level.start = (...x) => o(...x).catch(e => { console.log('[level] start failed: ' + e + '\n' + (e && e.stack)); throw e; }); }   // the game does not catch it, and this runtime does not report unhandled rejections
  const T = globalThis.NV_TEST, t0 = performance.now(), log = (...a) => console.log('[game] ' + a.join(' '));
  let level = null, seen = 0, done = false, js = [], last = 0, prev = 0;
  const count = () => { const e = NV.G.engine, c = e._drawCalls; if (!c) return 0; const n = c.current; c.fetchNewFrame(); return n; };
  const tick = () => {
    if (done) return;
    const L = NV.Level && NV.Level.active ? NV.Level.debug() : null, sc = NV.G.active;
    if (performance.now() - last > 5000) { last = performance.now(); log('t', ((last - t0) / 1000).toFixed(1), 'engine', !!NV.G.engine, 'level', !!L, 'started', L && L.started, 'frame', sc && sc.getFrameId ? sc.getFrameId() : '-', 'errors', NV.G.errs || 0, 'msg', (document.getElementById('loading') || {}).textContent || ''); }
    if (L && !L.started) { const b = document.querySelector('#ui > .banner'); if (b) b.click(); }   // the mission banner starts the level on a click
    if (T.title ? (NV.G.engine && sc) : (L && L.scene && L.started && sc === L.scene)) {
      if (!level) { level = L || { scene: sc }; log('level running after', ((performance.now() - t0) / 1000).toFixed(1), 's'); if (!T.keepQuality) { const q = Object.assign({}, NV.Quality.raw(), { dynRes: 0, auto: 0, scale: 1 }); NV.Quality.setAll(q); }   // full resolution, no automatic step-down
        if (T.prep) try { T.prep(level); } catch (e) { log('prep failed', e, e.stack); } }
      seen++;
      if (seen >= (T.frames || 60)) { done = true; finish(sc); return; }
    }
    if (performance.now() - t0 > (T.limit || 240) * 1000) { done = true; log('TIMEOUT'); if (sc) finish(sc); else TestUtils.exit(2); return; }
  };
  const finish = sc => {
    const e = NV.G.engine, n = []; let k = 0;
    const o = sc.render; const cpu = []; const si = new BABYLON.SceneInstrumentation(sc); ['captureActiveMeshesEvaluationTime','captureRenderTargetsRenderTime','captureParticlesRenderTime','captureCameraRenderTime','captureAnimationsTime','captureRenderTime','captureFrameTime'].forEach(k => { si[k] = true; });
    sc.render = function (...a) { count(); const t = performance.now(); const r = o.apply(this, a); cpu.push(performance.now() - t); n.push(count()); return r; };
    const wait = () => { if (n.length < 30 && k++ < 2000) return setTimeout(wait, 10);
      const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
      let tris = 0; sc.getActiveMeshes().forEach(m => { tris += (m.getTotalIndices ? m.getTotalIndices() / 3 : 0) * (m.hasThinInstances ? m.thinInstanceCount : 1); });
      log('size', e.getRenderWidth() + 'x' + e.getRenderHeight(), 'meshes', sc.meshes.length, 'active', sc.getActiveMeshes().length, 'materials', sc.materials.length, 'textures', sc.textures.length, 'draws/frame', med(n), 'JS ms in scene.render', med(cpu).toFixed(2), 'triangles (active, before LOD)', tris | 0, 'errors', NV.G.errs || 0);
      sc.render = o; log('ms (last second / average):', ['activeMeshesEvaluationTimeCounter','renderTargetsRenderTimeCounter','particlesRenderTimeCounter','cameraRenderTimeCounter','animationsTimeCounter','renderTimeCounter','frameTimeCounter'].map(k => k.replace('Counter', '').replace('Time', '') + ' ' + si[k].lastSecAverage.toFixed(1) + '/' + si[k].average.toFixed(1)).join(', '));
      TestUtils.getFrameBufferData(d => { const f = TestUtils.getOutputDirectory() + '/' + (T.shot || 'game') + '.png'; TestUtils.writePNG(d, e.getRenderWidth(), e.getRenderHeight(), f); log('wrote', f); setTimeout(() => TestUtils.exit(0), 50); });
    }; wait();
  };
  const iv = setInterval(tick, 16);
})();
