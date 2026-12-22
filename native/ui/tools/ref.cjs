// Reference pictures: runs the real game in Chromium and stores, per screen and size, a screenshot, the DOM as HTML and every element's rectangle.
// node ref.cjs <screen,screen|all> <phone|desk> [outDir]      (Playwright, Babylon and the converted fonts are found through the env vars below)
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../../..'), TMP = process.env.UITMP || '/tmp/claude-0/s/137799033243/scratchpad/native/ui';
const pw = require(process.env.PWMOD || '/opt/node-tools/node_modules/playwright');
const BD = process.env.BD || '/tmp/claude-0/s/137799033243/scratchpad/gt39/node_modules/babylonjs';
const FONTS = path.join(__dirname, '../fonts');
const SC = require('./screens.cjs');
const names = process.argv[2] === 'all' || !process.argv[2] ? Object.keys(SC.screens) : process.argv[2].split(',');
const size = SC.sizes[process.argv[3] || 'phone'], sizeName = process.argv[3] || 'phone', OUT = process.argv[4] || path.join(TMP, 'ref');
fs.mkdirSync(OUT, { recursive: true });
const FACES = [['Orbitron', [500, 700, 900], 'orbitron'], ['Rajdhani', [400, 500, 600, 700], 'rajdhani'], ['Share Tech Mono', [400], 'sharetechmono']];
const fontCss = () => FACES.map(([f, ws, k]) => ws.map(w => `@font-face{font-family:'${f}';font-weight:${w};src:url(data:font/ttf;base64,${fs.readFileSync(path.join(FONTS, k + '-' + w + '.ttf')).toString('base64')})}`).join('')).join('');
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html'); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': /\.html$/.test(f) ? 'text/html' : 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  const b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--font-render-hinting=none', '--enable-font-subpixel-positioning'] });
  try {
    for (const name of names) {
      const s = SC.screens[name], t0 = Date.now();
      const ctx = await b.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, isMobile: !!size.mobile, hasTouch: !!size.mobile, userAgent: size.ua, locale: 'en-US' });
      const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 200)));
      await p.route('**/*', r => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1')) return r.continue();
        if (u.includes('babylon.js') && u.includes('cdn.babylonjs.com')) return r.fulfill({ path: path.join(BD, 'babylon.js'), contentType: 'application/javascript' });
        if (u.includes('babylonjs.loaders')) return r.fulfill({ path: path.join(BD, '..', 'babylonjs-loaders', 'babylonjs.loaders.min.js'), contentType: 'application/javascript' });
        if (u.includes('fonts.googleapis.com')) return r.fulfill({ body: fontCss(), contentType: 'text/css' });
        if (u.includes('babylonjs.materials')) return r.fulfill({ body: '', contentType: 'application/javascript' }); return r.abort(); });
      await p.addInitScript(SC.pageInit, { lang: s.lang || 0 });
      await p.goto(`http://127.0.0.1:${port}/index.html#${s.hash || ''}`);
      await p.waitForFunction(() => window.NV && NV.UI && !document.getElementById('loading'), null, { timeout: 240000 });
      if (s.wait) await p.waitForFunction(s.wait, null, { timeout: 240000, polling: 250 });
      if (/^(journal|nuallink|chapters|slots|rewards|achievements|achstats)$/.test(name)) await p.evaluate(SC.saved); for (const f of [].concat(s.run || [])) { await p.evaluate(f); await p.waitForTimeout(700); }
      await p.evaluate(() => document.fonts.ready);
      const snap = await p.evaluate(SC.freezeAndSnap);
      fs.writeFileSync(path.join(OUT, `${name}-${sizeName}.json`), JSON.stringify(Object.assign({ w: size.w, h: size.h, dpr: size.dpr, mobile: !!size.mobile }, snap)));
      await p.screenshot({ path: path.join(OUT, `${name}-${sizeName}.png`), animations: 'allow', timeout: 120000 });
      console.log(name, sizeName, snap.rects.length + ' elements', ((Date.now() - t0) / 1000).toFixed(0) + 's', errs.length ? errs : '');
      await ctx.close();
    }
  } finally { await b.close(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });
