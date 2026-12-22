// Runs after scenarios.js and the extracted NV.Audio: writes the renderings that compare.cjs reads. OUT is set before.
(async () => {
  const list = NVScenarios.list(NV.Audio), index = [];
  for (let i = 0; i < list.length; i++) {
    const t = performance.now(), r = await NVScenarios.render(NV.Audio, list[i]);
    hostWrite(OUT + '/' + i + '.f32', r.channels[0], r.channels[1]); index.push({ file: i + '.f32', name: r.name, rate: r.rate, err: r.err, ms: performance.now() - t });
  }
  hostWrite(OUT + '/index.json', JSON.stringify({ engine: 'babylon native', index })); console.log(index.length + ' rendered on Babylon Native\'s JavaScript host'); hostExit(0);
})().catch(e => { console.log('failed: ' + (e && e.stack || e)); hostExit(1); });
