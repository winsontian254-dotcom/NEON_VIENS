#!/usr/bin/env node
/* Cross-checks the Scratch port's story branching against the real game.
   Phase 1 (the HTML game, headless): random saves (stats, finished side quests, remembered choices) -> which branch of each of the 49 conditional
   nodes NV.Cond.pick takes.  Phase 2 (TurboWarp, headless): the same saves loaded into the .sb3's lists, every branch test run by the project's own
   eval_cond blocks (the dev_eval message), the pick rule applied.  Every disagreement is printed.

     PWMOD=/path/to/playwright BABYLON_DIR=... node scratch/gen/check_conds.cjs scratch/NeonVeins_Scratch.sb3 [samples]
   (needs network for turbowarp.org; set HTTPS_PROXY if your network needs one.)  The cond_nodes map comes from `python3 scratch/gen/nvgame.py --cond-index file`. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const pw = require(process.env.PWMOD || 'playwright');
const SB3 = process.argv[2], N = +(process.argv[3] || 60), INDEX = process.argv[4] || path.join(__dirname, 'data', 'cond_index.json');
(async () => {
  const idx = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
  // ---------- phase 1: the game
  const srv = http.createServer((req, res) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0].split('#')[0]).replace(/^\/+/, '') || 'index.html');
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': /\.html$/.test(f) ? 'text/html' : /\.js$/.test(f) ? 'text/javascript' : 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  let b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  let p = await (await b.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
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
  await p.goto('http://127.0.0.1:' + srv.address().port + '/index.html#allowgl&q=low');
  await p.waitForTimeout(6000);
  for (let i = 0; i < 5; i++) { if (await p.$('#title .menu .btn')) break; await p.keyboard.press('Space'); await p.waitForTimeout(3000); }
  await p.waitForSelector('#title .menu .btn', { timeout: 60000 });
  const game = await p.evaluate(N => {
    const nodes = [];
    const walk = ns => { for (const n of ns) { if (n.t === 'cond') { nodes.push(n); for (const bb of n.b) walk(bb.n || []); } if (n.t === 'choice') for (const o of n.o) walk(o.b || []); } };
    for (const c of NV_DATA.chapters) walk(c.n);
    const pool = [], cks = [], sqs = new Set();
    const collect = ns => { for (const n of ns) { if (n.t === 'choice') for (const o of n.o) { if (o.ok) pool.push(o.ok); collect(o.b || []); } if (n.t === 'cond') for (const bb of n.b) { if (bb.ck) cks.push(bb.ck); collect(bb.n || []); } if (n.t === 'sys' && /SQ\s?\d+/i.test(n.v || '')) { const m = n.v.match(/SQ\s?(\d+)/i); sqs.add('SQ' + m[1].padStart(2, '0')); } } };
    for (const c of NV_DATA.chapters) collect(c.n);
    NV.State.newGame({ name: 'Check', look: NV.LOOK.norm(), voice: 1, difficulty: 'normal', tags: ['street'], attr: NV.BG.floor('street'), v: 3 });
    const S = NV.State.get(); let seed = 987654321; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const sqList = [...sqs];
    const samples = [];
    for (let s = 0; s < N; s++) {
      const stats = {}; for (const k of ['raven', 'voss', 'hope', 'corp', 'ai']) { const r = rnd(); stats[k] = r < .12 ? 57.9 : r < .24 ? 58 : r < .3 ? 49.9 : r < .36 ? 50 : Math.round((20 + rnd() * 70) * 10) / 10; }
      const sides = {}; for (const q of sqList) if (rnd() < .5) sides[q] = 'done'; else if (rnd() < .3) sides[q] = 'open';
      const facts = []; const nf = Math.floor(rnd() * 160);
      for (let i = 0; i < nf; i++) facts.push(pool[Math.floor(rnd() * pool.length)]);
      const nc = Math.floor(rnd() * 14); for (let i = 0; i < nc; i++) facts.splice(Math.floor(rnd() * (facts.length + 1)), 0, cks[Math.floor(rnd() * cks.length)]);
      Object.assign(S.stats, stats); S.sides = sides; S.facts = facts.slice(-450);
      const exp = nodes.map(n => NV.Cond.pick(n).map(b => n.b.indexOf(b)));
      samples.push({ stats: ['raven', 'voss', 'hope', 'corp', 'ai'].map(k => stats[k]), sides: Object.keys(sides).filter(k => sides[k] === 'done'), facts: S.facts.map(f => '|' + f.join('|') + '|'), exp });
    }
    return { n: nodes.length, samples };
  }, N);
  await b.close(); srv.close();
  console.log('game: ' + game.n + ' conditional nodes, ' + game.samples.length + ' saves');
  if (game.n !== idx.length) { console.log('node count differs from the index: ' + idx.length); process.exit(1); }
  // ---------- phase 2: TurboWarp
  b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'], proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined });
  p = await (await b.newContext({ viewport: { width: 1100, height: 700 }, ignoreHTTPSErrors: true })).newPage();
  p.on('dialog', d => d.accept());
  await p.goto('https://turbowarp.org/editor', { waitUntil: 'load', timeout: 90000 });
  await p.waitForFunction(() => window.vm && vm.runtime && vm.editingTarget, { timeout: 60000 });
  const flat = []; idx.forEach((n, i) => n.starts.forEach((s, j) => { if (s > 0) flat.push([i, j, s]); }));
  const res = await p.evaluate(async ([b64, samples, idx, flat]) => {
    const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    await vm.loadProject(u.buffer);
    const st = vm.runtime.getTargetForStage();
    const L = n => Object.values(st.variables).find(v => v.name === n && v.type === 'list'), Vv = n => Object.values(st.variables).find(v => v.name === n && v.type !== 'list');
    L('devStarts').value = flat.map(f => f[2]);
    const bad = [];
    for (let si = 0; si < samples.length; si++) {
      const s = samples[si];
      L('stats').value = s.stats.slice(); L('sidesDone').value = s.sides.slice(); L('facts').value = s.facts.slice();
      Vv('devDone').value = 0;
      vm.runtime.startHats('event_whenbroadcastreceived', { BROADCAST_OPTION: 'dev_eval' });
      const t0 = Date.now(); while (Vv('devDone').value !== 1 && Date.now() - t0 < 20000) await new Promise(r => setTimeout(r, 15));
      const R = L('devOutR').value, F = L('devOutF').value;
      if (R.length !== flat.length) { bad.push(['sample ' + si + ': got ' + R.length + ' results for ' + flat.length]); continue; }
      const byNode = idx.map(() => []); flat.forEach((f, k) => byNode[f[0]].push([f[1], +R[k], +F[k]]));
      idx.forEach((n, ni) => {
        const rec = n.starts; let pick = [];
        if (n.kind === 'first') { let els = -1, hit = -1; rec.forEach((sv, j) => { if (sv === 0) { if (els < 0) els = j; } else if (hit < 0 && byNode[ni].find(x => x[0] === j)[1] === 1) hit = j; }); pick = hit >= 0 ? [hit] : els >= 0 ? [els] : []; }
        else if (n.kind === 'each') { byNode[ni].forEach(x => { if (x[1] === 1) pick.push(x[0]); }); }
        else { let bs = 1, bb = 0; byNode[ni].forEach((x, k) => { if (x[2] > bb) { bb = x[2]; bs = k + 1; } }); pick = [bs - 1]; }
        const want = s.exp[ni];
        if (JSON.stringify(pick) !== JSON.stringify(want)) bad.push({ sample: si, node: ni, kind: n.kind, got: pick, want });
      });
    }
    return { bad, checked: samples.length * idx.length };
  }, [fs.readFileSync(SB3).toString('base64'), game.samples, idx, flat]);
  await b.close();
  console.log('checked ' + res.checked + ' (save, node) pairs: ' + res.bad.length + ' disagreements');
  res.bad.slice(0, 20).forEach(x => console.log(JSON.stringify(x)));
  process.exit(res.bad.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
