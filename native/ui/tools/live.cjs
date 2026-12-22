// Runs the real game (index.html's own scripts, unmodified) on native/ui under Node. There is no GPU here, so BABYLON.Engine is Babylon's NullEngine:
// the menus, HUD, dialogue and mini-games are the game's own code; the 3D view is empty.
// node live.cjs <screen,...> <phone|desk>       screens are the ones of screens.cjs; writes live-<screen>-<size>.png
const fs = require('fs'), path = require('path'), vm = require('vm'), H = require('./node-host.cjs'), SC = require('./screens.cjs');
const BD = process.env.BD || '/tmp/claude-0/s/137799033243/scratchpad/gt39/node_modules/babylonjs', TMP = process.env.UITMP || '/tmp/claude-0/s/137799033243/scratchpad/native/ui', OUT = path.join(TMP, 'out');
exports.start = async (hash, size, o) => {
  o = o || {}; const logs = [], con = { log() { }, info() { }, debug() { }, warn: (...a) => logs.push('W ' + a.map(String).join(' ').slice(0, 300)), error: (...a) => logs.push('E ' + a.map(x => x && x.stack || String(x)).join(' ').slice(0, 700)) };
  const st = o.empty ? {} : { nv_lang_picked: '1' };   // empty: a true first start, which opens on the language picker
  if (o.lang) st.nv_settings_v1 = JSON.stringify({ lang: o.lang }); const { ctx, UI, canvas } = H.boot({ width: size.w, height: size.h, dpr: size.dpr, coarse: !!size.mobile, userAgent: size.ua, hash, storage: st, console: con }); const errs = []; UI.onError = e => errs.push(e && e.stack || String(e)); const pg = H.page();
  vm.runInContext("{ let s = 7; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }", ctx); UI.load(pg.css, pg.body); const run = (t, f) => vm.runInContext(t, ctx, { filename: f });
  run(fs.readFileSync(path.join(BD, 'babylon.js'), 'utf8'), 'babylon.js'); run(fs.readFileSync(path.join(BD, '../babylonjs-loaders/babylonjs.loaders.min.js'), 'utf8'), 'loaders.js');
  run(`{ const N = BABYLON.NullEngine, B = BABYLON.Engine; const E = function (canvas) { const e = new N({ renderWidth: innerWidth, renderHeight: innerHeight, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 4 }); e.getRenderingCanvas = () => canvas; e.getGlInfo = () => ({ vendor: 'x', renderer: 'NullEngine', version: '0' }); e._gl = null; e.getInputElement = () => canvas; const T = f => { try { f(); } catch (x) { console.error(x); } };
      e.runRenderLoop = f => { (e._activeRenderLoops || (e._activeRenderLoops = [])).push(f); }; e.stopRenderLoop = () => { e._activeRenderLoops = []; }; e.__tick = () => { for (const f of (e._activeRenderLoops || []).slice()) T(() => { e.beginFrame(); f(); e.endFrame(); }); }; window.__engine = e; return e; };
      E.prototype = B.prototype; for (const k of Object.getOwnPropertyNames(B)) if (!(k in E)) try { E[k] = B[k]; } catch (x) { } try { BABYLON.Engine = E; } catch (x) { } BABYLON.Scene.prototype.isReady = () => true; if (BABYLON.Engine !== E) Object.defineProperty(BABYLON, 'Engine', { value: E, configurable: true, writable: true }); }`, 'shim.js');
  pg.scripts.forEach((s, i) => { try { run(s, 'game' + i + '.js'); } catch (e) { errs.push('script ' + i + ': ' + e.stack); } }); UI.loaded();
  const c2 = canvas.getContext('2d'); let t = 0; const times = [];
  const api = { ctx, UI, canvas, logs, errs, times, eval: f => vm.runInContext('(' + f + ')()', ctx), frame(paint) { const a = performance.now(); if (ctx.__engine) ctx.__engine.__tick(); const b = performance.now(); UI.frame(undefined, paint === false ? null : c2); times.push([b - a, UI.stats.js, UI.stats.layout, UI.stats.paint, UI.stats.px, UI.stats.ops, UI.stats.styles, UI.stats.boxes]); t++; },
    async pump(ms, until) { const e = performance.now() + ms; while (performance.now() < e) { api.frame(); await new Promise(r => setTimeout(r, 4)); if (until && api.eval(until)) return true; } return !until; } };
  return api;
};
if (require.main === module) (async () => {
  const size = SC.sizes[process.argv[3] || 'phone'], sn = process.argv[3] || 'phone';
  for (const n of (process.argv[2] || 'title').split(',')) {
    const s = SC.screens[n], t0 = Date.now(), g = await exports.start(s.hash, size, { lang: s.lang }); let ok = await g.pump(30000, () => window.NV && NV.UI && !document.getElementById('loading'));
    if (ok && s.wait) ok = await g.pump(120000, s.wait); for (const f of [].concat(s.run || [])) { try { g.eval(f); } catch (e) { g.errs.push('run: ' + e.stack); } await g.pump(900); }
    g.UI.damageAll(); g.frame(); fs.mkdirSync(OUT, { recursive: true }); const o = H.canvas.createCanvas(g.canvas.width, g.canvas.height), k = o.getContext('2d'); k.fillStyle = '#05030b'; k.fillRect(0, 0, o.width, o.height); k.drawImage(g.canvas, 0, 0); fs.writeFileSync(path.join(OUT, `live-${n}-${sn}.png`), o.toBuffer('image/png'));
    console.log(n, sn, ok ? 'reached' : 'NOT REACHED', ((Date.now() - t0) / 1000).toFixed(1) + 's', 'frames ' + g.times.length, 'errors ' + g.errs.length, 'logs ' + g.logs.length); [...new Set(g.errs)].slice(0, 5).forEach(e => console.log('  ERR', e.slice(0, 700))); [...new Set(g.logs)].slice(0, 6).forEach(e => console.log('  ', e.slice(0, 500)));
  }
  process.exit(0);
})();
