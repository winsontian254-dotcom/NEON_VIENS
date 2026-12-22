/* Checks of host.js, run by host_test.cpp. NVHost events come from C++ on another thread after "TESTS READY". */
(() => {
  let n = 0;
  const show = v => typeof v === 'string' ? JSON.stringify(v) : String(v);
  const eq = (name, a, b) => { n++; if (a !== b) console.error('FAIL ' + name + ': ' + show(a) + ' instead of ' + show(b)); };
  const json = (name, a, b) => eq(name, JSON.stringify(a), JSON.stringify(b));
  const throws = (name, f, error) => { n++; try { f(); } catch (e) { if (e.name === error) return; console.error('FAIL ' + name + ': threw ' + e.name); return; } console.error('FAIL ' + name + ': did not throw'); };
  const rejects = (name, p, error) => p.then(() => { n++; console.error('FAIL ' + name + ': did not reject'); }, e => eq(name, e.name, error));

  eq('a script that throws stops there', globalThis.beforeError, 1); eq('... and only there', globalThis.afterError, undefined);

  /* ---- localStorage ---- */
  const L = localStorage;
  if (START === 1) { eq('empty at first', L.length, 0); L.setItem('from-first-start', 'kept 漢'); } else eq('kept from the first start', L.getItem('from-first-start'), 'kept 漢');
  const base = START === 1 ? 1 : 1;
  eq('missing key', L.getItem('nope'), null);
  L.setItem('a', 5); eq('values become strings', L.getItem('a'), '5'); eq('typeof', typeof L.getItem('a'), 'string');
  L.setItem('o', { x: 1 }); eq('objects too', L.getItem('o'), '[object Object]');
  L.setItem('e', ''); eq('empty string', L.getItem('e'), '');
  const odd = 'a\0b\ud800漢😀"\\\n'; L.setItem('odd', odd); eq('odd characters', L.getItem('odd'), odd);
  L.setItem(null, 'n'); eq('null as a key', L.getItem('null'), 'n'); L.removeItem('null');
  eq('length', L.length, base + 4);
  eq('property', L.a, '5'); eq('unknown property', L.zzz, undefined); L.prop = 7; eq('property set', L.getItem('prop'), '7'); eq('in', 'prop' in L, true); eq('not in', 'zzz' in L, false);
  json('Object.keys', Object.keys(L).sort(), ['a', 'e', 'from-first-start', 'o', 'odd', 'prop']);
  delete L.prop; eq('property deleted', L.getItem('prop'), null);
  L.setItem('getItem', 'x'); eq('a key called getItem does not break the method', L.getItem('getItem'), 'x'); L.removeItem('getItem');
  const all = []; for (let i = 0; i < L.length; i++) all.push(L.key(i)); json('key(i)', all.sort(), ['a', 'e', 'from-first-start', 'o', 'odd']); eq('key past the end', L.key(99), null); eq('key(-1)', L.key(-1), null);
  throws('getItem needs an argument', () => L.getItem(), 'TypeError'); throws('setItem needs two', () => L.setItem('a'), 'TypeError');
  throws('quota', () => L.setItem('big', 'x'.repeat(70e6)), 'QuotaExceededError'); eq('nothing stored over the quota', L.getItem('big'), null);
  eq('instanceof', L instanceof Storage, true);
  ['a', 'o', 'e', 'odd'].forEach(k => L.removeItem(k)); eq('removed', L.length, base);
  sessionStorage.setItem('s', 1); eq('sessionStorage', sessionStorage.getItem('s'), '1'); eq('is separate', L.getItem('s'), null); sessionStorage.clear(); eq('cleared', sessionStorage.length, 0);

  /* ---- NVAndroid ---- */
  eq('mode', NVAndroid.getMode(), 'normal'); NVAndroid.setMode('cardboard'); eq('mode set', NVAndroid.getMode(), 'cardboard'); NVAndroid.setMode('other'); eq('anything else is normal', NVAndroid.getMode(), 'normal');
  eq('version', NVAndroid.version(), '0.1'); eq('version is text', typeof NVAndroid.version(), 'string');
  json('the same methods as the WebView app', Object.keys(NVAndroid).sort(), ['exitToLauncher', 'getMode', 'setMode', 'share', 'version']);
  NVAndroid.share('a.txt', 'line "1"\n漢字');

  /* ---- navigator, screen ---- */
  eq('mobile user agent', /Android/i.test(navigator.userAgent) && /Mobile/.test(navigator.userAgent), true); eq('language', navigator.language, 'zh-TW'); eq('memory', navigator.deviceMemory, 8); eq('frame times: six numbers', NVNative.frames().map(Number.isFinite).join(), 'true,true,true,true,true,true'); eq('cores', navigator.hardwareConcurrency, 8); eq('online', navigator.onLine, true);
  eq('screen width', Math.round(screen.width), 914); eq('screen angle', screen.orientation.angle, 90);
  eq('vibrate', navigator.vibrate(20), true); navigator.vibrate([10, 20, 30]); navigator.vibrate(0);
  json('no controller', navigator.getGamepads(), [null, null, null, null]);

  /* ---- numbers without Intl (JavaScriptCore has Intl: hide it and load that part again) ---- */
  if (typeof Intl !== 'undefined') {
    const src = NVHost.readText('host/host.js'), at = src.indexOf("if (typeof Intl === 'undefined') {"), end = src.lastIndexOf('})();');
    n++; if (at < 0) console.error('FAIL the Intl part of host.js was not found'); else new Function('Intl', src.slice(at, end))(undefined);
  }
  eq('thousands', (1234567).toLocaleString(), '1,234,567'); eq('small', (999).toLocaleString(), '999'); eq('negative', (-1234.5).toLocaleString(), '-1,234.5'); eq('rounding', (1.23456).toLocaleString(), '1.235'); eq('zero', (0).toLocaleString(), '0'); eq('minus nothing', (-0.0001).toLocaleString(), '0'); eq('digits', (5).toLocaleString('en', { minimumFractionDigits: 2 }), '5.00'); eq('carry', (999999.9999).toLocaleString(), '1,000,000');
  eq('date', new Date(2098, 0, 2, 3, 4, 5).toLocaleString(), '2098-01-02 03:04:05'); eq('no date', new Date(NaN).toLocaleString(), 'Invalid Date');

  /* ---- files of the app ---- */
  eq('missing asset', NVHost.readText('nope.txt'), null); eq('asset', NVHost.readText('start.js'), 'globalThis.START = ' + START + ';'); eq('as bytes', NVHost.readBytes('start.js').byteLength, 21);

  /* ---- events ---- */
  const seen = [], order = [];
  const off = NVHost.on('pointer', e => { seen.push(e); });
  let thrown = false; NVHost.on('pointer', () => { if (!thrown) { thrown = true; throw new Error('expected: a handler that throws'); } }); // must not stop the others
  NVHost.on('key', e => order.push('key ' + e.type + ' ' + e.code));
  NVHost.on('orientation', e => order.push('orientation ' + e.alpha + ' ' + e.beta + ' ' + e.gamma));
  NVHost.on('lifecycle', e => { order.push(e.state); if (e.state === 'pause') { L.setItem('saved-on-pause', '1'); L.removeItem('saved-on-pause'); console.log('PAUSED'); } });
  let backs = 0; window.NVAndroidBack = () => ++backs === 1 ? 'handled' : 'exit';
  let finish; const finished = new Promise(r => { finish = r; }); NVHost.on('text', e => { if (e.value === 'finish') finish(); });

  /* ---- running out of stack must be an error, not a crash: Android gives threads much less stack than a PC ---- */
  let depth = 0; const deep = f => { depth = 0; try { f(); } catch (e) { return e.name; } return 'no error'; };
  const plain = () => { depth++; plain(); return 1; }; eq('endless recursion', deep(plain), 'RangeError'); console.log('COMPILED recursion depth ' + depth);
  const sorting = () => { depth++; [2, 1].sort(() => { sorting(); return 0; }); }; eq('through sort()', deep(sorting), 'RangeError');
  const native = () => { depth++; NVNative.storageGet('x'); JSON.parse('[1]', () => native()); }; eq('through native calls', deep(native), 'RangeError');
  const wide = (...a) => { depth++; const o = {}; for (let i = 0; i < 60; i++) o['k' + i] = a[i]; return wide(...Object.values(o)) + 1; }; eq('with large frames', deep(wide), 'RangeError');
  eq('works again afterwards', JSON.stringify([1].map(x => x + 1)), '[2]');

  /* ---- promises ---- */
  const v8 = typeof Error.captureStackTrace === 'function' && /^Error\n    at /.test(new Error().stack); console.log(v8 ? 'ENGINE V8' : 'ENGINE other');
  Promise.reject(new Error('expected: nobody handles this')); const late = Promise.reject(new Error('handled later')); Promise.resolve().then(() => late.catch(() => { }));

  /* ---- this engine can read the game and Babylon.js (compiled, not run) ---- */
  const list = (NVHost.readText('game/scripts.txt') || '').split('\n').filter(Boolean); eq('the game is in the assets', list.length > 5, true);
  const areas = ['ui/dist/nvui.js', 'ui/host-babylon.js', 'engine/shim.js', 'host/game-boot.js', 'host/game-view.js', 'host/game-start.js'].filter(f => NVHost.readText(f) !== null);
  for (const f of [...list, ...areas, 'vendor/babylon.es5.js', 'vendor/babylonjs.loaders.es5.js', 'vendor/babylonjs.materials.es5.js', 'host/selftest.js']) {
    const src = NVHost.readText(f), t = performance.now(); n++;
    try { new Function(src); if (src.length > 5e5) console.log('COMPILED ' + f + ' (' + (src.length / 1e6).toFixed(1) + ' M characters) in ' + Math.round(performance.now() - t) + ' ms'); } catch (e) { console.error('FAIL ' + f + ' does not compile: ' + e.message); }
  }

  (async () => {
    /* ---- fetch ---- */
    let r = await fetch('https://test/status/404', { method: 'put', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer x' }, body: JSON.stringify({ score: 5 }) });
    eq('status', r.status, 404); eq('ok', r.ok, false); eq('final address', r.url, 'https://test/final'); eq('header', r.headers.get('content-type'), 'application/json'); eq('repeated header', r.headers.get('X-A'), '1, 2');
    const c = r.clone(); json('body of an error answer', await r.json(), { error: 'no such player 漢' }); eq('the clone has it too', (await c.text()).length, 28); await rejects('a body can be read once', r.text(), 'TypeError');
    r = await fetch('https://test/status/204', { method: 'DELETE' }); eq('204 is ok', r.ok, true);
    r = await fetch('https://test/echo', { method: 'POST', body: new Uint8Array([0, 255, 10, 200]).subarray(1) }); json('bytes there and back', [...new Uint8Array(await r.arrayBuffer())], [255, 10, 200]);
    r = await fetch('https://test/echo', { method: 'POST', body: '漢字 😀' }); eq('text there and back', await r.text(), '漢字 😀');
    await rejects('no network', fetch('https://test/down'), 'TypeError');
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 20); await rejects('abort', fetch('https://test/never', { signal: ctl.signal }), 'AbortError'); await rejects('already aborted', fetch('https://test/never', { signal: ctl.signal }), 'AbortError');
    await rejects('GET with a body', fetch('https://test/echo', { body: 'x' }), 'TypeError');
    r = await fetch('app:///start.js'); eq('a file of the app', await r.text(), 'globalThis.START = ' + START + ';'); r = await fetch('nope.json?t=1'); eq('a file that is not there', r.status, 404);

    /* ---- the events C++ sent meanwhile ---- */
    console.log('TESTS READY');
    await finished;
    const down = seen.filter(e => e.type === 'pointerdown'), last = seen.filter(e => e.type === 'pointermove' && e.pointerId === 2).pop();
    eq('two fingers', down.length, 2); eq('CSS pixels x', down[0].clientX, 100); eq('CSS pixels y', down[0].clientY, 200); eq('type', down[0].pointerType, 'touch'); eq('primary', down[0].isPrimary && !down[1].isPrimary, true);
    eq('the last move counts', last && Math.round(last.clientX * 2.625 * 10) / 10, 362.5); eq('moves are merged', seen.length < 200, true);
    eq('up, then cancel', seen.slice(-2).map(e => e.type + e.pointerId).join(), 'pointerup2,pointercancel3');
    json('order of events', order, ['key keydown KeyW', 'orientation 10 20 30', 'pause']);
    eq('hidden', NVHost.isHidden(), true); eq('back asked twice', backs, 2);
    eq('new size', screen.width, 1000); eq('new angle', screen.orientation.angle, 270); eq('insets', NVHost.info.insets.right, 80);
    off(); json('controller gone', navigator.getGamepads(), [null, null, null, null]);
    json('controller', pad.map(p => p && [p.id, p.index, p.mapping, p.connected, p.buttons.length, p.buttons[0].pressed, p.buttons[7].value, p.buttons[7].pressed, p.axes]), [['Xbox Wireless Controller', 0, 'standard', true, 17, true, .25, false, [-.5, .25, 1, -1]], null, null, null]);
    console.log('TESTS DONE ' + n);
  })().catch(e => console.error('FAIL ' + (e.stack || e)));
  let pad = []; const look = setInterval(() => { const p = navigator.getGamepads(); if (p[0]) { pad = p; p[0].vibrationActuator.playEffect('dual-rumble', { duration: 80, strongMagnitude: 1, weakMagnitude: .5 }); clearInterval(look); } }, 1);
})();
