#!/usr/bin/env node
/* Dumps what the Scratch generator needs from the real game (the authored plans and where the story sends every scene and operation).
   node scratch/gen/extract_game.cjs data/game_plans.json
   Needs the `playwright` package (PWMOD=/path/to/playwright) and, when the CDN is not reachable, BABYLON_DIR like tools/smoke.cjs. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const pw = require(process.env.PWMOD || 'playwright');
(async () => {
  const srv = http.createServer((req, res) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0].split('#')[0]).replace(/^\/+/, '') || 'index.html');
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': /\.html$/.test(f) ? 'text/html' : /\.js$/.test(f) ? 'text/javascript' : 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const BD = process.env.BABYLON_DIR;
  await p.route('**/*', r => {
    const u = r.request().url();
    if (u.startsWith('http://127.0.0.1')) return r.continue();
    if (BD && u.includes('cdn.babylonjs.com/babylon.js')) return r.fulfill({ path: path.join(BD, 'babylon.js'), contentType: 'application/javascript' });
    if (BD && u.includes('babylonjs.loaders')) return r.fulfill({ path: path.join(BD, '..', 'babylonjs-loaders', 'babylonjs.loaders.min.js'), contentType: 'application/javascript' });
    if (u.includes('babylonjs.materials')) return r.fulfill({ body: '', contentType: 'application/javascript' });
    return BD ? r.abort() : r.continue();
  });
  await p.addInitScript(() => { try { localStorage.setItem('nv_lang_picked', '1'); } catch (e) {} });
  await p.goto('http://127.0.0.1:' + port + '/index.html#allowgl&q=low');
  await p.waitForTimeout(6000);
  for (let i = 0; i < 5; i++) { if (await p.$('#title .menu .btn')) break; await p.keyboard.press('Space'); await p.waitForTimeout(3000); }
  await p.waitForSelector('#title .menu .btn', { timeout: 60000 });
  const out = await p.evaluate(() => {
    const res = { layouts: {}, scenes: {}, ops: {}, palettes: {} };
    for (const [k, D] of Object.entries(NV.LAYOUTS)) { const o = {}; for (const [kk, vv] of Object.entries(D)) { try { JSON.stringify(vv); o[kk] = vv; } catch (e) {} } res.layouts[k] = o; }
    const walk = (ns, scene, cb) => { for (const n of ns) { if (n.t === 'scene') scene.v = n.v; cb(n, scene.v); if (n.t === 'choice') for (const o of n.o) walk(o.b || [], scene, cb); if (n.t === 'cond') for (const bb of n.b) walk(bb.n || [], scene, cb); } };
    for (const c of NV_DATA.chapters) walk(c.n, { v: '' }, (n, scene) => {
      if (n.t === 'scene') { if (!(n.v in res.scenes)) { res.scenes[n.v] = NV.sceneInterior(n.v) || null; try { res.palettes[n.v] = NV.paletteFor(n.v); } catch (e) {} } }
      if (n.t === 'play') { const key = n.m + '|' + (n.d || '') + '|' + scene; if (!(key in res.ops)) { let l = null; try { l = NV.layoutFor({ m: n.m, d: n.d, k: n.k }, { scene, palette: NV.paletteFor(scene) }, true) || null; } catch (e) { l = 'ERR ' + e.message; } res.ops[key] = l; } }
    });
    res.speakers = {};
    for (const c of NV_DATA.chapters) walk(c.n, { v: '' }, n => { if (n.t === 'l' && !(n.s in res.speakers)) { try { res.speakers[n.s] = NV.speakerInfo(n.s).c || null; } catch (e) { res.speakers[n.s] = null; } } });
    res.paletteSample = res.palettes[Object.keys(res.palettes)[0]];
    return res;
  });
  fs.mkdirSync(path.dirname(process.argv[2]), { recursive: true });
  fs.writeFileSync(process.argv[2], JSON.stringify(out));
  console.log('layouts', Object.keys(out.layouts).length, 'scenes', Object.keys(out.scenes).length, 'ops', Object.keys(out.ops).length);
  await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
