// Chromium side of the canvas comparison: node canvas_chromium.cjs <fonts dir with index.json> <out.png>
const fs = require('fs'), path = require('path'), pw = require(process.env.PWMOD || '/opt/node-tools/node_modules/playwright');
(async () => {
  const [dir, out] = process.argv.slice(2), index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const faces = Object.entries(index).filter(([n]) => !n.startsWith('fallback')).map(([n, f]) => { const [fam, w] = n.split(':'); return `@font-face{font-family:"${fam}";font-weight:${w || 400};src:url(data:font/ttf;base64,${fs.readFileSync(path.join(dir, f)).toString('base64')})}`; }).join('');
  const b = await pw.chromium.launch(), p = await b.newPage();
  await p.setContent('<style>' + faces + '</style><canvas id=c width=960 height=640></canvas>');
  await p.addScriptTag({ path: path.join(__dirname, 'canvas_draw.js') });
  const url = await p.evaluate(async () => { for (const f of document.fonts) await f.load(); const c = document.getElementById('c'); drawCanvasSheet(c.getContext('2d'), 960, 640, (w, h) => { const k = document.createElement('canvas'); k.width = w; k.height = h; return k; }); return c.toDataURL(); });
  fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64')); await b.close();
})();
