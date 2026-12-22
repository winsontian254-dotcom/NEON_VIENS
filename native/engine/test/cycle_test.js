/* Starts the same level again and again (the dev hash loops) to find leaks and errors on a scene change: NV_TEST.cycles times. Watch the process' memory from outside. */
(() => {
  { const o = NV.Level.start; NV.Level.start = (...x) => o(...x).catch(e => { console.log('[level] start failed: ' + e + '\n' + (e && e.stack)); throw e; }); }   // the game does not catch it, and this runtime does not report unhandled rejections
  const T = globalThis.NV_TEST, log = (...a) => console.log('[cycle] ' + a.join(' ')); let k = 0, cur = null, f0 = 0, busy = false, t0 = performance.now();
  const iv = setInterval(() => {
    const L = NV.Level && NV.Level.active ? NV.Level.debug() : null; if (!L || !L.scene) return;
    if (!L.started) { const b = document.querySelector('#ui > .banner'); if (b) b.click(); return; }
    if (cur !== L.scene) { cur = L.scene; f0 = cur.getFrameId(); busy = false; log('level', ++k, 'started after', ((performance.now() - t0) / 1000).toFixed(1), 's; scenes', NV.G.engine.scenes.length, 'textures cached', NV.G.engine.getLoadedTexturesCache().length, 'effects', Object.keys(NV.G.engine._compiledEffects).length, 'errors', NV.G.errs || 0); }
    if (busy || cur.getFrameId() - f0 < (T.stay || 25)) return; busy = true;
    if (k >= (T.cycles || 6)) { clearInterval(iv); log('done'); setTimeout(() => TestUtils.exit(0), 200); return; }
    t0 = performance.now(); NV.Level.exitWith({ quit: true });
  }, 30);
})();
