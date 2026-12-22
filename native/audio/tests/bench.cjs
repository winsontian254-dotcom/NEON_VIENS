// CPU time per second of audio, on one thread: node bench.cjs <neon_audio.node> [sample rate]
// The clock of the offline context is moved by hand, so that effects are scheduled one after another as in the game.
const path = require('path'), vm = require('vm'), { source, scenarios } = require('./extract.cjs');
(async () => {
  Object.assign(globalThis, require(path.resolve(process.argv[2]))); globalThis.window = globalThis; const rate = +process.argv[3] || 48000;
  vm.runInThisContext(scenarios()); vm.runInThisContext(source()); const A = NV.Audio;
  const run = async (label, secs, mood, fn) => {
    let oc, best = null;
    for (let k = 0; k < 3; k++) {
      NVScenarios.seed(5); A.setSpace({ space: 'street', surface: 'wet' }); A.listen(0, 1.6, 0, .4);
      const setup = c => { oc = c; let t = 0; Object.defineProperty(c, 'currentTime', { get: () => t, configurable: true }); if (fn) fn(x => { t = x; }, secs, c); t = 0; }, real = A.render;
      if (mood) { try { A.render = (f, s) => real(c => { setup(c); f(c); }, s, rate); await A.renderMusic(mood, secs - 1.5); } finally { A.render = real; } } else await A.render(setup, secs, rate);
      const i = oc.nvRenderInfo(); if (!best || i.cpuMsPerSecond < best.cpuMsPerSecond) best = i;
    }
    console.log(label.padEnd(58) + `${best.cpuMsPerSecond.toFixed(1).padStart(7)} ms per second (${(best.cpuMsPerSecond / 10).toFixed(2)} % of a core), worst quantum ${best.worstQuantumUs.toFixed(0)} us of ${(128e6 / rate).toFixed(0)}, ${best.activeNodes.toFixed(0)} active nodes on average`);
  };
  const at = i => ({ x: (i * 7) % 23 - 11, y: 1.6, z: (i * 5) % 19 - 9 });
  const fight = perSecond => (clock, secs) => { const n = ['shoot', 'shoot', 'down', 'hurt', 'alert', 'crash', 'boom'], m = ['rifle', 'smg', 'shotgun', 'sniper', 'pistol']; for (let i = 0; i / perSecond < secs - 1.5; i++) { clock(i / perSecond); const k = n[i % n.length]; A.sfx(k, k === 'shoot' ? { m: m[i % 5] } : undefined, at(i)); } };
  // Keeps `count` effect voices (sources, scheduled or sounding, as the game counts them) alive all the time, like the busiest moment the game allows: it stops adding above 64.
  let heard = 0; const crowd = count => (clock, secs, c) => {
    const live = []; const put = (o, n, value) => Object.defineProperty(o, n, { value, configurable: true }); let sum = 0, steps = 0, k = 0;
    for (const make of ['createOscillator', 'createBufferSource']) { const real = c[make].bind(c); put(c, make, () => { const s = real(), e = { to: 1e9 }, start = s.start.bind(s), stop = s.stop.bind(s); live.push(e); put(s, 'start', (t, o, d) => { if (d != null) e.to = (t || 0) + d; if (o == null) start(t); else start(t, o, d); }); put(s, 'stop', t => { e.to = t; stop(t); }); return s; }); }
    const n = ['shoot', 'shoot', 'down', 'hurt', 'alert', 'crash', 'boom'], m = ['rifle', 'smg', 'shotgun', 'sniper', 'pistol'];
    for (let t = 0; t < secs - 1.5; t += .01) { clock(t); const alive = () => live.filter(e => e.to > t).length; for (let guard = 0; alive() < count && guard < 20; guard++, k++) { const q = n[k % n.length]; A.sfx(q, q === 'shoot' ? { m: m[k % 5] } : undefined, { x: (k * 3) % 5 - 2, y: 1.6, z: (k * 5) % 5 - 2 }); } sum += alive(); steps++; }
    heard = sum / steps; delete c.createOscillator; delete c.createBufferSource;
  };
  const beds = () => { A.ambience('city', { rain: 1 }); A.engine(.6, 1, 1); A.tires(.5); A.alarm(true); };
  const crowds = async () => {
    await run('64 effect voices at once', 10, null, crowd(64));
    await run('64 effect voices and combat music', 10, 'combat', crowd(64)); console.log('  (on average ' + heard.toFixed(0) + ' effect voices alive)');
    await run('64 effect voices, boss music, all loops above', 10, 'boss', (k, s, c) => { beds(); crowd(64)(k, s, c); });
  };
  const only = process.argv[4]; if (only === 'crowd') { await crowds(); return; }
  await run('silence', 5, null, () => { });
  await run('ambience city with rain', 8, null, () => A.ambience('city', { rain: 1 }));
  await run('music combat', 10, 'combat');
  await run('music boss', 10, 'boss');
  await run('one rifle shot a second', 8, null, fight(1));
  await run('10 positional effects a second', 8, null, fight(10));
  await run('music, city, rain, engine, tyres, siren', 10, 'combat', beds);
  await crowds();
  await run('music, all loops and 10 positional effects a second', 10, 'combat', (c, s) => { beds(); fight(10)(c, s); });
  await run('boss music, all loops and 30 positional effects a second', 10, 'boss', (c, s) => { beds(); fight(30)(c, s); });
})();
