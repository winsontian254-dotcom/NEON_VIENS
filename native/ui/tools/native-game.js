// Last script of a native run: the real game with native/ui on top of the 3D view. GAME = { shot, screen (source of a function), wait (source), frames }
(() => {
  const T = globalThis.GAME; const log = (...a) => console.log('[ui] ' + a.join(' ')), t0 = performance.now(); let seen = -1, step = 0, n = 0, busy = false, last = 0; const cost = [];
  NVUI.onError = e => log('ERR', e && e.stack || e); NVUI.loaded();
  const line = (name, l) => { if (!l.length) return log(name, 'no frames'); const pct = (i, p) => { const a = l.map(c => c[i]).sort((x, y) => x - y); return a[Math.floor((a.length - 1) * p)]; }, v = i => pct(i, .5).toFixed(2) + ' / ' + pct(i, .95).toFixed(2); log(name + ':', l.length, 'frames, ms median / p95 | animations', v(0), '| style+layout', v(1), '| record', v(2), '| play+submit', v(3), '| device pixels', pct(4, .5), '| ops', pct(5, .5), '| numbers', pct(6, .5)); };
  const fin = () => { const full = cost.filter(c => c[4] > 1.4e6), part = cost.filter(c => c[4] > 0 && c[4] <= 1.4e6), warm = full.slice(1); line('partial repaints', part); line('full repaints (first left out)', warm); if (full[0]) line('first full repaint', [full[0]]); log('frames without any repaint', cost.length - full.length - part.length);
    TestUtils.getFrameBufferData(d => { const e = NV.G.engine; TestUtils.writePNG(d, e.getRenderWidth(), e.getRenderHeight(), TestUtils.getOutputDirectory() + '/' + T.shot + '.png'); log('wrote', T.shot, e.getRenderWidth() + 'x' + e.getRenderHeight()); setTimeout(() => TestUtils.exit(0), 50); }); };
  const tick = () => {
    if (busy) return; const now = performance.now(); if (now - last > 8000) { last = now; log('t', ((now - t0) / 1000).toFixed(0), 'step', step, 'errs', window.NV && NV.G && NV.G.errs || 0, (document.getElementById('loadmsg') || {}).textContent || ''); } if (now - t0 > (T.limit || 150) * 1000) { busy = true; log('TIMEOUT'); return fin(); }
    if (step === 0) { if (window.NV && NV.G && NV.G.engine && !NVUIHost.scene) { NVUIHost.attach(NV.G.engine); log('attached after', ((now - t0) / 1000).toFixed(1), 's'); } if (NVUIHost.scene && !document.getElementById('loading')) step = 1; return; }
    if (step === 1) { if (!T.q) { T.q = 1; try { NV.Quality.setAll(Object.assign({}, NV.Quality.raw(), { dynRes: 0, auto: 0, scale: 1 })); } catch (e) { log('quality', e); } } if (!T.wait || T.wait()) { step = 2; n = 0; } return; }
    if (step === 2) { if (T.run && T.run.length) { if (n++ % 25 === 0) { const f = T.run.shift(); try { f(); } catch (e) { log('run failed', e, e.stack); } } return; } step = 3; n = 0; return; }
    if (step === 3) { const s = NVUI.stats; if (s.frames === seen) return; seen = s.frames; if (T.drive) T.drive(n); cost.push([s.js, s.layout, s.paint - s.play, s.play + (s.upload || 0), s.px, s.ops, s.list]); if (++n >= (T.frames || 120)) { busy = true; fin(); } }
  };
  const poll = setInterval(tick, 16); void poll;
})();
