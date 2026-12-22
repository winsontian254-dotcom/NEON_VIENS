// Last script of a native run: the real game with native/ui on top of the 3D view. GAME = { shot, screen (source of a function), wait (source), frames }
(() => {
  const T = globalThis.GAME, log = (...a) => console.log('[ui] ' + a.join(' ')), t0 = performance.now(); let step = 0, n = 0, busy = false, last = 0; const cost = [];
  NVUI.onError = e => log('ERR', e && e.stack || e); NVUI.loaded();
  const fin = () => { const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * p)], C = i => cost.map(c => c[i]); if (cost.length) log('frames', cost.length, '| ui ms median / p95: animations', pct(C(0), .5).toFixed(2), pct(C(0), .95).toFixed(2), '| layout', pct(C(1), .5).toFixed(2), pct(C(1), .95).toFixed(2), '| paint', pct(C(2), .5).toFixed(2), pct(C(2), .95).toFixed(2), '| pixels', pct(C(3), .5), '| ops', pct(C(4), .5));
    TestUtils.getFrameBufferData(d => { const e = NV.G.engine; TestUtils.writePNG(d, e.getRenderWidth(), e.getRenderHeight(), TestUtils.getOutputDirectory() + '/' + T.shot + '.png'); log('wrote', T.shot, e.getRenderWidth() + 'x' + e.getRenderHeight()); setTimeout(() => TestUtils.exit(0), 50); }); };
  const tick = () => {
    if (busy) return; const now = performance.now(); if (now - last > 8000) { last = now; log('t', ((now - t0) / 1000).toFixed(0), 'step', step, 'errs', window.NV && NV.G && NV.G.errs || 0, (document.getElementById('loadmsg') || {}).textContent || ''); } if (now - t0 > (T.limit || 150) * 1000) { busy = true; log('TIMEOUT'); return fin(); }
    if (step === 0) { if (window.NV && NV.G && NV.G.engine && !NVUIHost.scene) { NVUIHost.attach(NV.G.engine); log('attached after', ((now - t0) / 1000).toFixed(1), 's'); } if (NVUIHost.scene && !document.getElementById('loading')) step = 1; return; }
    if (step === 1) { if (!T.wait || T.wait()) { step = 2; n = 0; } return; }
    if (step === 2) { if (T.run && T.run.length) { if (n++ % 25 === 0) { const f = T.run.shift(); try { f(); } catch (e) { log('run failed', e, e.stack); } } return; } step = 3; n = 0; return; }
    if (step === 3) { const s = NVUI.stats; cost.push([s.js, s.layout, s.paint, s.px, s.ops]); if (++n >= (T.frames || 120)) { busy = true; fin(); } }
  };
  const poll = setInterval(tick, 16); void poll;
})();
