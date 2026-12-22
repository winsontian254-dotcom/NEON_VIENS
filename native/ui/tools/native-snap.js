// Runs inside Babylon Native (JavaScriptCore + nanovg): paints a Chromium DOM snapshot with native/ui into a canvas and writes it as a PNG.
(async () => {
  const S = globalThis.SNAP, log = (...a) => console.log('[ui] ' + a.join(' ')); try {
    const engine = new BABYLON.NativeEngine(), scene = new BABYLON.Scene(engine); new BABYLON.FreeCamera('c', BABYLON.Vector3.Zero(), scene);
    const get = url => new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer'; x.addEventListener('loadend', () => ok(x.response)); x.addEventListener('error', () => no(new Error('cannot load ' + url))); x.send(); });
    const U = NVUIHost.install({ width: S.w, height: S.h, dpr: S.dpr, coarse: S.mobile }); U.freeze = true; U.noTransitions = true; U.onError = e => log('ERR', e, e.stack); Object.assign(U.caps, S.caps || {}); if (S.flatten) U.flattenOpacity = true;
    const B = 'app:///Scripts/nv/', F = []; for (const [f, ws, k] of [['Orbitron', [500, 700, 900], 'orbitron'], ['Rajdhani', [400, 500, 600, 700], 'rajdhani'], ['Share Tech Mono', [400], 'sharetechmono']]) for (const w of ws) F.push({ family: f, weight: w, name: k + '-' + w, data: await get(B + k + '-' + w + '.ttf') });
    F.push({ name: 'sys-sans', generic: 'sans', data: await get(B + 'LiberationSans-Regular.ttf') }, { name: 'sys-sans-bold', generic: 'sans-bold', data: await get(B + 'LiberationSans-Bold.ttf') }, { name: 'sys-mono', generic: 'mono', data: await get(B + 'DejaVuSansMono.ttf') }, { name: 'sys-cjk', fallback: true, data: await get(B + 'wqy-zenhei.ttc') }, { name: 'sys-sym', fallback: true, data: await get(B + 'DejaVuSans.ttf') }); NVUIHost.fonts(F); log('fonts ready');
    let n = 0, busy = false; engine.runRenderLoop(async () => {
      scene.render(); if (++n < 3 || busy) return; busy = true;
      for (const s of S.list) { try {
        const t0 = performance.now(); U.load(n === 3 ? S.css : '', undefined); n++; const d = document; for (const [k, v] of s.htmlAttrs) d.documentElement.setAttribute(k, v); d.body.className = s.bodyClass; if (!H.st) { H.st = 1; d.head.appendChild(Object.assign(d.createElement('style'), { textContent: '#rc{visibility:hidden!important}#fade,#fps{display:none!important}' })); }
        d.body.innerHTML = s.html; for (const e of d.querySelectorAll('[data-snapval]')) if (e.tagName !== 'SELECT') e.value = e.getAttribute('data-snapval'); U.flush(); const t1 = performance.now(); const c = NVUIHost.canvas(); U.damageAll(); U.frame(1000, null); for (const e of d.querySelectorAll('[data-snapscroll]')) e.scrollTop = +e.getAttribute('data-snapscroll');
        U.damageAll(); U.frame(2000, c); const t2 = performance.now(), W = NVUIHost.cv.width, Hh = NVUIHost.cv.height, R = c.real || c, im = R.getImageData(0, 0, W, Hh), t3 = performance.now(); U.damageAll(); U.frame(3000, c); const p2 = U.stats.paint; const t4 = performance.now(); R.getImageData(0, 0, 1, 1); const t5 = performance.now();
        const px = new Uint8Array(im.data.buffer), o = new Uint8Array(W * Hh * 4); for (let i = 0; i < px.length; i += 4) { const a = px[i + 3] / 255; o[i] = px[i] * a + 5 * (1 - a); o[i + 1] = px[i + 1] * a + 3 * (1 - a); o[i + 2] = px[i + 2] * a + 11 * (1 - a); o[i + 3] = 255; }
        TestUtils.writePNG(o, W, Hh, TestUtils.getOutputDirectory() + '/' + s.name + '.png'); log(s.name, 'style+layout', (t1 - t0).toFixed(0), 'ms, first paint', (t2 - t1).toFixed(0), ', flush+readback', (t3 - t2).toFixed(0), ', second paint js', p2.toFixed(1), 'flush', (t5 - t4).toFixed(0), 'ops', U.stats.ops);
      } catch (e) { log('FAIL', s.name, e, e.stack); } }
      TestUtils.exit(0);
    });
  } catch (e) { log('FAIL ' + e + '\n' + e.stack); TestUtils.exit(1); }
  var H = {};
})();
