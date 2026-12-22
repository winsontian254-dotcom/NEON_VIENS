/* NVHost.connectUI against the real native/ui (dist/nvui.js): input that arrives in the app must reach the page's elements. Run by host_test.cpp. */
(() => {
  let n = 0;
  const eq = (name, a, b) => { n++; if (a !== b) console.error('FAIL ui: ' + name + ': ' + JSON.stringify(a) + ' instead of ' + JSON.stringify(b)); };
  const event = (type, o) => NVNative.onevent(type, JSON.stringify(o), new ArrayBuffer(0));
  const nothing = { width: 1, height: 1, getContext: () => null };
  const wasNavigator = navigator;
  NVUI.install({ width: 800, height: 400, dpr: 2, userAgent: navigator.userAgent, language: navigator.language, coarse: true, ownRaf: false, host: NVHost.uiHost({ createCanvas: () => nothing, loadImage: () => new Promise(() => { }) }) });
  NVHost.connectUI(NVUI);
  NVUI.fonts([{ family: 'Rajdhani', weight: 500, name: 'rajdhani-500', data: new Uint8Array(NVHost.readBytes('ui/fonts/rajdhani-500.ttf')), generic: 'sans' }]);
  event('surface', { width: 1600, height: 800, ratio: 2, angle: 90, insets: {}, lost: false });
  NVUI.load('body{margin:0} button{position:absolute;left:100px;top:50px;width:200px;height:100px} input{position:absolute;left:400px;width:200px;height:40px} #a{top:50px} #b{top:120px}', '<button id="go">GO</button><input id="a" maxlength="5"><input id="b" type="password" value="old">');
  NVUI.loaded();
  const id = k => document.getElementById(k), log = [], pick = (o, ...k) => k.map(x => o[x]).join(' ');
  const tap = (el, pointer) => { const r = el.getBoundingClientRect(), x = (r.left + r.width / 2) * 2, y = (r.top + r.height / 2) * 2; NVNative.onpointer(0, pointer, x, y, .5, 0, 0, 1, true, 1); NVNative.onpointer(2, pointer, x, y, 0, 0, 0, 0, true, 2); };

  eq('the user agent stays', /Android/.test(navigator.userAgent), true); eq('memory survives install()', navigator.deviceMemory, wasNavigator.deviceMemory); eq('controllers too', navigator.getGamepads().length, 4); eq('angle', screen.orientation.angle, 90); eq('size', innerWidth + ' x ' + innerHeight + ' @' + devicePixelRatio, '800 x 400 @2');

  id('go').addEventListener('click', e => log.push('click ' + e.target.id)); id('go').addEventListener('pointerdown', e => log.push('down ' + pick(e, 'pointerType', 'pointerId', 'clientX', 'clientY')));
  tap(id('go'), 2); eq('a tap clicks the button', log.join(', '), 'down touch 2 200 100, click go');

  addEventListener('keydown', e => log.push('key ' + pick(e, 'code', 'key', 'shiftKey', 'repeat'))); event('key', { type: 'keydown', code: 'KeyW', key: 'W', shiftKey: true, repeat: true }); eq('a key', log.pop(), 'key KeyW W true true');
  let wheel = 0; addEventListener('wheel', e => { wheel += e.deltaY; }); event('wheel', { clientX: 10, clientY: 10, deltaX: 0, deltaY: 100 }); eq('the wheel', wheel, 100);

  let inputs = 0; id('a').addEventListener('input', () => { inputs++; if (id('a').value === 'bad') id('a').value = 'ok'; });
  tap(id('a'), 3); eq('a tap focuses the field', document.activeElement.id, 'a');
  event('text', { value: 'Gh', start: 2, end: 2, done: false, enter: false }); eq('typed', id('a').value + inputs, 'Gh1');
  event('text', { value: 'bad', start: 3, end: 3, done: false, enter: false }); eq('the page may change it', id('a').value, 'ok');
  tap(id('b'), 4); eq('straight to the next field', document.activeElement.id, 'b');
  event('text', { value: 'secret', start: 6, end: 6, done: true, enter: true }); eq('typed in the second', id('b').value, 'secret'); eq('the first is left alone', id('a').value, 'ok'); eq('Done is Enter', log.pop(), 'key Enter Enter false false'); eq('and leaves the field', document.activeElement === id('b'), false);

  const life = []; document.addEventListener('visibilitychange', () => life.push(document.hidden ? 'hidden' : 'visible')); addEventListener('pagehide', () => life.push('pagehide'));
  event('lifecycle', { state: 'pause' }); event('lifecycle', { state: 'resume' }); eq('pause and resume', life.join(' '), 'hidden pagehide visible');

  const turned = e => log.push('turn ' + pick(e, 'alpha', 'beta', 'gamma')); addEventListener('deviceorientation', turned); event('orientation', { alpha: 1, beta: 2, gamma: 3 }); eq('the gyroscope', log.pop(), 'turn 1 2 3'); removeEventListener('deviceorientation', turned);
  let resized = 0; addEventListener('resize', () => resized++); event('surface', { width: 1000, height: 600, ratio: 2, angle: 270, lost: false }); eq('a new size', innerWidth + ' ' + innerHeight + ' ' + (resized > 0), '500 300 true'); event('surface', { lost: true }); eq('a lost surface changes nothing', innerWidth, 500);
  location.reload(); open('https://example.org/');
  console.log('UI DONE ' + n);
})();
