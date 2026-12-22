/* Changes the render resolution every 6 frames, the way the game's dynamic resolution does (queued to the start of a frame), and says when. blank_frames.py watches the X server's frame buffer meanwhile. */
(() => {
  let n = 0, k = 0; const S = [1, 1.3, 1.6, 2, 1.45, 1.15];
  const iv = setInterval(() => { const L = NV.Level && NV.Level.active ? NV.Level.debug() : null; if (!L || !L.scene) return; if (!L.started) { const b = document.querySelector('#ui > .banner'); if (b) b.click(); return; } clearInterval(iv); NV.Quality.setAll(Object.assign({}, NV.Quality.raw(), { dynRes: 0, auto: 0, scale: 1 })); console.log('[scale] start');
    NV.G.engine.onEndFrameObservable.add(() => { if (++n % 6 === 0 && k < 60) { NV.G.queueScale(S[++k % S.length]); if (k === 60) { console.log('[scale] end, errors ' + (NV.G.errs || 0)); setTimeout(() => TestUtils.exit(0), 300); } } }); }, 30);
})();
