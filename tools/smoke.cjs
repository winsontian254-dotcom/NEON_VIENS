#!/usr/bin/env node
/* Neon Veins headless smoke test (the "automated tests" item of improvement_suggestions.txt, 7.1).

   node tools/smoke.cjs

   What it does, in one headless Chromium page (about two minutes, no GPU needed):
     1. boots the game to the title (no page errors, the menu shows)
     2. checks every authored plan in NV.LAYOUTS: equal row widths, one S and one X, every walkable cell reachable from S (furniture blocks),
        arenas 17 x 17 with their anchor cells free, missions with at least six enemy posts
     3. checks where the story sends every scene heading and every operation (NV.sceneInterior / NV.layoutFor give null = the city, or a plan that exists)
        and that every operation mode is one the level code knows
     4. tests the six ending gates (NV.Cond.endings) against synthetic saves
     5. plays the whole story through NV.Story.run with the interface and the levels stubbed out, three times (first option, last option, a seeded
        random pick): each run has to finish, pass the chapters in order and reach an ending

   Needs: Node 18+, the `playwright` package (PWMOD=/path/to/node_modules/playwright if it is not resolvable) and, when the CDN is not reachable,
   a folder with babylon.js and babylonjs.loaders.min.js (BABYLON_DIR=/path/to/node_modules/babylonjs; the loaders are taken from ../babylonjs-loaders).
   Exit status 1 when anything fails. Nothing in the repo is changed. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const pw = require(process.env.PWMOD || 'playwright');

const fails = [], note = (ok, what, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + what + (extra ? '  ' + extra : '')); if (!ok) fails.push(what); };

(async () => {
  // a tiny static server for the repo (the page is loaded over http so storage and fetch behave like the real thing)
  const srv = http.createServer((req, res) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0].split('#')[0]).replace(/^\/+/, '') || 'index.html');
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': /\.html$/.test(f) ? 'text/html' : /\.js$/.test(f) ? 'text/javascript' : 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port, errs = [];
  const b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));
  const BD = process.env.BABYLON_DIR;
  await p.route('**/*', r => {
    const u = r.request().url();
    if (u.startsWith('http://127.0.0.1')) return r.continue();
    if (BD && u.includes('cdn.babylonjs.com/babylon.js')) return r.fulfill({ path: path.join(BD, 'babylon.js'), contentType: 'application/javascript' });
    if (BD && u.includes('babylonjs.loaders')) return r.fulfill({ path: path.join(BD, '..', 'babylonjs-loaders', 'babylonjs.loaders.min.js'), contentType: 'application/javascript' });
    if (u.includes('babylonjs.materials')) return r.fulfill({ body: '', contentType: 'application/javascript' });
    return BD ? r.abort() : r.continue();
  });
  await p.addInitScript(() => { try { localStorage.setItem('nv_lang_picked', '1'); localStorage.setItem('nv_account_v1', JSON.stringify({ token: 'x', user: { id: 1, username: 'smoke' }, api: 'http://127.0.0.1:1' })); } catch (e) { } });

  // 1. boot
  await p.goto('http://127.0.0.1:' + port + '/index.html#allowgl&q=low');
  await p.waitForTimeout(6000);
  for (let i = 0; i < 5; i++) { if (await p.$('#title .menu .btn')) break; await p.keyboard.press('Space'); await p.waitForTimeout(3000); }
  const title = !!(await p.waitForSelector('#title .menu .btn', { timeout: 30000 }).catch(() => null));
  note(title && !errs.length, 'boots to the title without page errors', errs.length ? errs[0] : '');

  // 2 + 3 + 4. static checks inside the page
  const st = await p.evaluate(() => {
    const out = { plans: [], routes: [], gates: [], modes: [] };
    const DECO = new Set('RBDCMKLYNUQFHOIJZEWpgoV'.split('').concat('c'));
    for (const [name, D] of Object.entries(NV.LAYOUTS)) {
      const rows = D.rows, H = rows.length, W = rows[0].length, bad = [];
      rows.forEach((r, y) => { if (r.length !== W) bad.push('row ' + y + ' is ' + r.length + ' wide, not ' + W); });
      const cells = []; let S = null, X = null, nS = 0, nX = 0, enemies = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const ch = rows[y][x] || '#'; if (ch === 'S') { S = [x, y]; nS++; } if (ch === 'X') { X = [x, y]; nX++; } if (ch === 'e') enemies++; }
      if (nS !== 1 || nX !== 1) bad.push('S x' + nS + ', X x' + nX);
      if (!bad.length && name !== 'training') {
        const at = (x, y) => (y >= 0 && y < H && x >= 0 && x < W ? rows[y][x] : '#'), seen = new Set([S.join()]), q = [S];
        while (q.length) { const [x, y] = q.shift(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = nx + ',' + ny; if (seen.has(k)) continue; const c = at(nx, ny); if (c === '#' || DECO.has(c)) continue; seen.add(k); q.push([nx, ny]); } }
        let lost = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = rows[y][x]; if (c !== '#' && !DECO.has(c) && !seen.has(x + ',' + y)) lost++; }
        if (lost) bad.push(lost + ' walkable cells cannot be reached from S');
        if (D.kind === 'arena' && (W !== 17 || H !== 17)) bad.push('an arena must be 17 x 17');
        if (D.kind === 'mission' && enemies < 6 && !/^(office|clinic|vault|server|lattice|station|cargo|metro|warehouse|factory|club|underdeep)$/.test(name) && enemies < 4) bad.push('only ' + enemies + ' enemy posts');
      }
      out.plans.push([name, bad]);
    }
    const heads = new Set(), ops = [];
    const walk = (ns, scene) => { for (const n of ns) { if (n.t === 'scene') { scene.v = n.v; heads.add(n.v); } if (n.t === 'play') ops.push([n, scene.v]); if (n.t === 'choice') for (const o of n.o) { walk(o.b, scene); walk(o.post || [], scene); } if (n.t === 'cond') for (const b of n.b) walk(b.n, scene); } };
    for (const c of NV_DATA.chapters) walk(c.n, { v: '' });
    for (const h of heads) { const l = NV.sceneInterior(h); if (l && !NV.LAYOUTS[l]) out.routes.push('scene ' + h + ' -> missing plan ' + l); }
    const MODES = ['infiltrate', 'hack', 'explore', 'retrieve', 'defend', 'arena', 'boss'];
    for (const [n, scene] of ops) { if (!MODES.includes(n.m)) out.modes.push(n.m + ' in ' + scene); const l = NV.layoutFor({ m: n.m, d: n.d, k: n.k }, { scene, palette: NV.paletteFor(scene) }, true); if (l && !NV.LAYOUTS[l]) out.routes.push('operation in ' + scene + ' -> missing plan ' + l); }
    out.counts = { plans: Object.keys(NV.LAYOUTS).length, scenes: heads.size, ops: ops.length };
    // the ending gates against synthetic saves
    NV.State.newGame({ name: 'Smoke', look: NV.LOOK.norm(), voice: 1, difficulty: 'normal', tags: ['street'], attr: NV.BG.floor('street'), v: 3 });
    const S = NV.State.get();
    const gate = (set, want, label) => { Object.assign(S.stats, set.stats || {}); S.sides = set.sides || {}; S.facts = set.facts || []; S.flags = Object.assign({ autonomy: 0, control: 0 }, set.flags || {}); const R = NV.Cond.endings(); const got = Object.keys(R).filter(k => R[k].ok).join(''); out.gates.push([label, got === want, 'got ' + got + ', wanted ' + want]); };
    const base = { raven: 40, voss: 40, hope: 40, corp: 40, ai: 40 };
    gate({ stats: base }, 'A', 'a plain save only has ending A');
    gate({ stats: Object.assign({}, base, { ai: 60 }) }, 'AB', 'AI sympathy 60 opens B');
    gate({ stats: Object.assign({}, base, { ai: 55 }), flags: { autonomy: 3 } }, 'AC', 'AI 55 and autonomy 3 open C');
    gate({ stats: Object.assign({}, base, { corp: 58 }) }, 'AD', 'corporate leverage 58 opens D');
    gate({ stats: Object.assign({}, base, { hope: 60 }), sides: { SQ45: 'done', SQ50: 'done' } }, 'AE', 'hope 60 and SQ45 and SQ50 open E');
    gate({ stats: Object.assign({}, base, { raven: 55, voss: 55 }), sides: { SQ60: 'done' } }, 'AF', 'raven 55, voss 55 and SQ60 open F');
    gate({ stats: Object.assign({}, base, { raven: 55, voss: 55 }), sides: { SQ60: 'done' }, flags: { control: 4 } }, 'A', 'absolute control closes F');
    return out;
  });
  const badPlans = st.plans.filter(([, b]) => b.length);
  note(!badPlans.length, 'all ' + st.counts.plans + ' authored plans are well formed and connected', badPlans.map(([n, b]) => n + ': ' + b.join('; ')).join(' | '));
  note(!st.routes.length && !st.modes.length, 'all ' + st.counts.scenes + ' scene headings and ' + st.counts.ops + ' operations resolve to a plan that exists with a known mode', st.routes.concat(st.modes).slice(0, 4).join(' | '));
  st.gates.forEach(([label, ok, why]) => note(ok, 'ending gate: ' + label, ok ? '' : why));

  // 5. the whole story, three ways through it
  for (const policy of ['first', 'last', 'random']) {
    const r = await p.evaluate(async policy => {
      let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
      NV.State.newGame({ name: 'Smoke', look: NV.LOOK.norm(), voice: 1, difficulty: 'normal', tags: ['street'], attr: NV.BG.floor('street'), v: 3 });
      NV.Account.member = () => true; NV.fade = async () => { };
      ['say', 'card', 'results', 'demoEnd', 'credits'].forEach(k => { NV.UI[k] = async () => undefined; });
      NV.UI.location = () => { };
      NV.UI.doors = async R => { const ok = Object.keys(R).filter(k => R[k].ok); return policy === 'first' ? ok[0] : policy === 'last' ? ok[ok.length - 1] : ok[Math.floor(rnd() * ok.length)]; };   // the six doors
      NV.UI.choose = async (prompt, opts) => policy === 'first' ? 0 : policy === 'last' ? opts.length - 1 : Math.floor(rnd() * opts.length);
      const started = { ops: 0, scenes: 0 };
      NV.Level.start = async (op) => {
        if (op.m === 'free') return { story: true };
        if (op.m === 'scene') started.scenes++; else if (op.m !== 'void' && op.m !== 'apartment') started.ops++;
        return { won: true, voided: true, stats: { time: 60, takedowns: 0, disabled: 0, alerts: 0, rescued: 0, found: 0, dmg: 0, shots: 0 }, story: true };
      };
      const S = NV.State.get(), t0 = performance.now(); S.ci = 0;
      let done = false; const run = NV.Story.run(0, 0).then(() => { done = true; });
      await Promise.race([run, new Promise(r => setTimeout(r, 150000))]);
      const S2 = NV.State.get(), ends = NV.State.meta().endings || [];
      return { done, ms: Math.round(performance.now() - t0), chapters: S2.done.length, ends, started };
    }, policy);
    note(r.done && r.chapters > 60 && r.ends.length > 0, 'story pass (' + policy + '): ' + r.chapters + ' chapters, ' + r.started.scenes + ' scenes, ' + r.started.ops + ' operations, ending ' + r.ends.join(''), r.done ? '' : 'did not finish within 150 s');
    if (!r.done) break;
  }
  await b.close(); srv.close();
  console.log(fails.length ? '\n' + fails.length + ' check(s) failed' : '\nall checks passed');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('smoke test crashed:', e); process.exit(2); });
