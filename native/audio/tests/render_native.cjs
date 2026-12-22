// Renders every scenario with the native implementation: node render_native.cjs <neon_audio.node> <outdir> [filter]
const fs = require('fs'), path = require('path'), vm = require('vm'), { source, scenarios } = require('./extract.cjs');
(async () => {
  const addon = require(path.resolve(process.argv[2])), dir = process.argv[3], filter = process.argv[4]; fs.mkdirSync(dir, { recursive: true });
  globalThis.window = globalThis; Object.assign(globalThis, addon);
  vm.runInThisContext(scenarios()); vm.runInThisContext(source());
  const list = NVScenarios.list(NV.Audio), index = [];
  for (let i = 0; i < list.length; i++) {
    if (filter && !list[i][0].includes(filter)) continue;
    const t = performance.now(), r = await NVScenarios.render(NV.Audio, list[i]), ms = performance.now() - t, n = r.channels[0].length;
    const b = new Float32Array(n * 2); b.set(r.channels[0], 0); b.set(r.channels[1], n);
    fs.writeFileSync(path.join(dir, i + '.f32'), Buffer.from(b.buffer)); index.push({ file: i + '.f32', name: r.name, rate: r.rate, err: r.err, ms });
  }
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ engine: 'native', index }, null, 1)); console.log(index.length + ' rendered natively');
})();
