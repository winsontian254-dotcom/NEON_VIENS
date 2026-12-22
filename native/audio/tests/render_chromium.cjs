// Renders every scenario in Chromium: node render_chromium.cjs <outdir> [filter]
// PLAYWRIGHT=<path to the playwright module>
const fs = require('fs'), path = require('path'), { source, scenarios } = require('./extract.cjs');
const pw = require(process.env.PLAYWRIGHT || 'playwright');
(async () => {
  const dir = process.argv[2], filter = process.argv[3]; fs.mkdirSync(dir, { recursive: true });
  const browser = await pw.chromium.launch(), page = await browser.newPage(); page.on('pageerror', e => console.log('page error', e.message));
  await page.goto('about:blank'); await page.addScriptTag({ content: scenarios() }); await page.addScriptTag({ content: source() });
  const names = await page.evaluate(() => (window.L = NVScenarios.list(NV.Audio)).map(e => e[0])), index = [];
  for (let i = 0; i < names.length; i++) {
    if (filter && !names[i].includes(filter)) continue;
    const r = await page.evaluate(async i => {
      const t = performance.now(), r = await NVScenarios.render(NV.Audio, L[i]), ms = performance.now() - t, b = new Uint8Array(r.channels[0].length * 8);
      b.set(new Uint8Array(r.channels[0].buffer), 0); b.set(new Uint8Array(r.channels[1].buffer), r.channels[0].length * 4);
      let s = ''; for (let k = 0; k < b.length; k += 32768) s += String.fromCharCode.apply(null, b.subarray(k, k + 32768));
      return { name: r.name, rate: r.rate, err: r.err, ms, data: btoa(s) };
    }, i);
    fs.writeFileSync(path.join(dir, i + '.f32'), Buffer.from(r.data, 'base64')); index.push({ file: i + '.f32', name: r.name, rate: r.rate, err: r.err, ms: r.ms });
  }
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ engine: browser.version(), index }, null, 1)); await browser.close(); console.log(index.length + ' rendered in Chromium ' + browser.version());
})();
