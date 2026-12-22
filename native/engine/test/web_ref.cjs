// The same level in Chromium / WebGL, for comparison: node web_ref.cjs "<hash>" <out.png> [frames] [w] [h] [prep js]
// Uses the Babylon build Babylon Native ships (BD=<folder with babylon.es5.js>) and an off-screen render, because the canvas of a headless page can read back black.
const http = require('http'), fs = require('fs'), path = require('path'), pw = require(process.env.PWMOD || '/opt/node-tools/node_modules/playwright');
const ROOT = path.resolve(__dirname, '../../..'), BD = process.env.BD || '/home/user/bn-build/linux/Apps/Playground/Scripts';
(async () => {
  const [hash, out, frames = '40', w = '960', h = '540', prep = ''] = process.argv.slice(2);
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html'); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': /html$/.test(f) ? 'text/html' : 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), p = await (await b.newContext({ viewport: { width: +w, height: +h } })).newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message.slice(0, 200)));
  await p.route('**/*', r => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1')) return r.continue(); const js = f => r.fulfill({ path: path.join(BD, f), contentType: 'application/javascript' }); if (u.includes('cdn.babylonjs.com/babylon.js')) return js('babylon.es5.js'); if (u.includes('babylonjs.loaders')) return js('babylonjs.loaders.es5.js'); if (u.includes('babylonjs.materials')) return js('babylonjs.materials.es5.js'); return r.abort(); });
  await p.addInitScript(() => { { let s = 12345; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; } try { localStorage.setItem('nv_lang_picked', '1'); } catch (e) { } });
  await p.goto('http://127.0.0.1:' + srv.address().port + '/index.html#' + hash);
  const res = await p.evaluate(async ([frames, w, h, prep]) => {
    const wait = ms => new Promise(r => setTimeout(r, ms)), t0 = performance.now(); let L;
    const title = !location.hash.includes('dev');
    while (performance.now() - t0 < 400000) { if (title ? (window.NV && NV.G.active) : (window.NV && NV.Level && NV.Level.active)) { if (title) { L = { scene: NV.G.active }; break; } L = NV.Level.debug(); if (L.started) break; const b = document.querySelector('#ui > .banner'); if (b) b.click(); } await wait(50); }
    const started = (performance.now() / 1000).toFixed(1); const sc = L.scene, e = NV.G.engine; NV.Quality.setAll(Object.assign({}, NV.Quality.raw(), { dynRes: 0, auto: 0, scale: 1 })); if (prep) new Function('L', prep)(L);
    let n = 0; await new Promise(r => { const o = sc.onAfterRenderObservable.add(() => { if (++n >= frames) { sc.onAfterRenderObservable.remove(o); r(); } }); });
    const si = new BABYLON.SceneInstrumentation(sc); ['captureActiveMeshesEvaluationTime','captureRenderTargetsRenderTime','captureParticlesRenderTime','captureCameraRenderTime','captureAnimationsTime','captureRenderTime','captureFrameTime'].forEach(k => { si[k] = true; });
    const draws = [], cpu = [], c = e._drawCalls, o = sc.render; sc.render = function (...a) { c.fetchNewFrame(); const t = performance.now(), r = o.apply(this, a); cpu.push(performance.now() - t); draws.push(c.current); return r; };
    while (draws.length < 20) await wait(20); sc.render = o; const med = a => a.sort((x, y) => x - y)[a.length >> 1];
    const png = await BABYLON.Tools.CreateScreenshotUsingRenderTargetAsync(e, sc.activeCamera, { width: w, height: h });
    return { png, info: 'started after ' + started + ' s, meshes ' + sc.meshes.length + ' active ' + sc.getActiveMeshes().length + ' materials ' + sc.materials.length + ' textures ' + sc.textures.length + ' draws/frame ' + med(draws) + ' JS ms in scene.render ' + med(cpu).toFixed(2) + ' babylon ' + BABYLON.Engine.Version + '\n[web] ms (last second / average): ' + ['activeMeshesEvaluationTimeCounter','renderTargetsRenderTimeCounter','particlesRenderTimeCounter','cameraRenderTimeCounter','animationsTimeCounter','renderTimeCounter','frameTimeCounter'].map(k => k.replace('Counter', '').replace('Time', '') + ' ' + si[k].lastSecAverage.toFixed(1) + '/' + si[k].average.toFixed(1)).join(', ') };
  }, [+frames, +w, +h, prep]);
  fs.writeFileSync(out, Buffer.from(res.png.split(',')[1], 'base64')); console.log('[web]', res.info, errs.length ? 'page errors: ' + errs.join(' | ') : ''); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
