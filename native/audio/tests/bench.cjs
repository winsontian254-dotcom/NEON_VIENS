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
      const setup = c => { oc = c; let t = 0; Object.defineProperty(c, 'currentTime', { get: () => t, configurable: true }); if (fn) fn(x => { t = x; }, secs); t = 0; }, real = A.render;
      if (mood) { try { A.render = (f, s) => real(c => { setup(c); f(c); }, s, rate); await A.renderMusic(mood, secs - 1.5); } finally { A.render = real; } } else await A.render(setup, secs, rate);
      const i = oc.nvRenderInfo(); if (!best || i.cpuMsPerSecond < best.cpuMsPerSecond) best = i;
    }
    console.log(label.padEnd(58) + `${best.cpuMsPerSecond.toFixed(1).padStart(7)} ms per second (${(best.cpuMsPerSecond / 10).toFixed(2)} % of a core), worst quantum ${best.worstQuantumUs.toFixed(0)} us of ${(128e6 / rate).toFixed(0)}, ${best.activeNodes.toFixed(0)} active nodes on average`);
  };
  const at = i => ({ x: (i * 7) % 23 - 11, y: 1.6, z: (i * 5) % 19 - 9 });
  const fight = perSecond => (clock, secs) => { const n = ['shoot', 'shoot', 'down', 'hurt', 'alert', 'crash', 'boom'], m = ['rifle', 'smg', 'shotgun', 'sniper', 'pistol']; for (let i = 0; i / perSecond < secs - 1.5; i++) { clock(i / perSecond); const k = n[i % n.length]; A.sfx(k, k === 'shoot' ? { m: m[i % 5] } : undefined, at(i)); } };
  const beds = () => { A.ambience('city', { rain: 1 }); A.engine(.6, 1, 1); A.tires(.5); A.alarm(true); };
  await run('silence', 5, null, () => { });
  await run('ambience city with rain', 8, null, () => A.ambience('city', { rain: 1 }));
  await run('music combat', 10, 'combat');
  await run('music boss', 10, 'boss');
  await run('one rifle shot a second', 8, null, fight(1));
  await run('10 positional effects a second', 8, null, fight(10));
  await run('music, city, rain, engine, tyres, siren', 10, 'combat', beds);
  await run('the same with 10 positional effects a second', 10, 'combat', (c, s) => { beds(); fight(10)(c, s); });
  await run('the same with 30 positional effects a second (worst case)', 10, 'boss', (c, s) => { beds(); fight(30)(c, s); });
})();
