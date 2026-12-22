// The live path: init(), music, ambience, effects and engine for some seconds against a running audio thread.
(async () => {
  const A = NV.Audio, wait = ms => new Promise(r => setTimeout(r, ms)), fail = []; let ctx = null, made = 0, ended = 0;
  const Real = AudioContext; globalThis.AudioContext = window.AudioContext = function (o) { return ctx = new Real(o); };
  globalThis.document = globalThis.document || { hidden: false, addEventListener(n, f) { this[n] = f; } };
  A.init(); if (!ctx) throw new Error('init() made no context');
  const own = ctx.createOscillator(); own.connect(ctx.destination); own.onended = e => { ended++; if (e.type !== 'ended' || e.target !== own) fail.push('event object'); }; own.start(); own.stop(ctx.currentTime + .1);
  const light = !!globalThis.LIVE_LIGHT;   // for emulators, which cannot render the full mix in real time
  if (!light) { A.setMood('combat'); A.ambience('city', { rain: 1 }); } const names = A.sfxNames(); let ms = 0, worst = 0;
  const t0 = performance.now(), c0 = ctx.currentTime; let peakNodes = 0, peakActive = 0;
  for (let i = 0; i < 400; i++) {
    const t = performance.now(); A.listen(0, 1.6, 0, i * .01); if (!light) A.engine(.3 + .5 * Math.abs(Math.sin(i * .05)), i % 50 > 25, 1);
    for (let k = 0; k < 2; k++) { if (light && (k || i % 25)) continue; const n = names[(i * 2 + k) % names.length]; A.sfx(n, n === 'rl' ? 'rack' : undefined, k ? { x: i % 9, z: -4 } : undefined); made++; }
    const d = performance.now() - t; ms += d; worst = Math.max(worst, d); const s = ctx.nvStatistics(); peakNodes = Math.max(peakNodes, s.nodes); peakActive = Math.max(peakActive, s.activeNodes); await wait(16);
  }
  const wall = (performance.now() - t0) / 1000, clock = ctx.currentTime - c0;
  if (Math.abs(wall - clock) > .1) fail.push(`clock: ${clock.toFixed(2)} s in ${wall.toFixed(2)} s`);
  if (ended !== 1) fail.push('onended fired ' + ended + ' times');
  if (A.err) fail.push(A.err.join('; '));
  await ctx.suspend(); if (ctx.state !== 'suspended') fail.push('state after suspend: ' + ctx.state); const at = ctx.currentTime; await wait(80); if (ctx.currentTime !== at) fail.push('the clock runs while suspended');
  await ctx.resume(); await wait(80); if (!(ctx.currentTime > at) || ctx.state !== 'running') fail.push('resume');
  if (typeof hostPause === 'function') { hostPause(true); const p = ctx.currentTime; await wait(80); if (ctx.currentTime !== p) fail.push('the clock runs while the app is in the background'); hostPause(false); await wait(80); if (!(ctx.currentTime > p)) fail.push('no sound after the app came back'); }
  A.setMood('silence'); A.ambience('none'); A.engine(0); if (typeof gc === 'function') gc(); await wait(4500); const s = ctx.nvStatistics();
  console.log(`live: ${made} effects in ${wall.toFixed(1)} s on "${s.output}"; JavaScript thread ${(ms / 400).toFixed(2)} ms per frame, worst ${worst.toFixed(1)} ms; nodes: at most ${peakNodes} existing, ${peakActive} active; after 4.5 s of silence ${s.nodes} existing, ${s.activeNodes} active`);
  await ctx.close(); if (ctx.state !== 'closed') fail.push('close');
  console.log(fail.length ? 'FAILED: ' + fail.join(' | ') : 'live test passed'); (globalThis.hostExit || (c => process.exit(c)))(fail.length ? 1 : 0);
})().catch(e => { console.log('failed: ' + (e && e.stack || e)); (globalThis.hostExit || (c => process.exit(c)))(1); });
