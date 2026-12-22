/* The built-in test of the native app: proves on a real phone that Babylon Native renders and that input, storage, network and
 * the app's life cycle reach JavaScript. Runs after host.js and babylon.js, without the game. The text goes to a native label
 * (NVHost.status), so it is readable even when rendering fails. */
(() => {
  'use strict';
  const H = NVHost, info = H.info, R = { errors: [] };
  globalThis.NV_SELFTEST = R; // the host tests read the results
  const get = k => { try { return JSON.parse(localStorage.getItem('selftest_' + k)); } catch (e) { return null; } }, put = (k, v) => localStorage.setItem('selftest_' + k, JSON.stringify(v));

  /* ---- storage: a counter that must grow with every start, and the time of the last pause ---- */
  R.starts = (get('starts') || 0) + 1; put('starts', R.starts);
  const lastPause = get('paused'), probe = 'é漢😀\ud800"\\\n'; put('probe', probe);
  R.storage = get('probe') === probe ? 'start ' + R.starts + (lastPause ? ', last pause saved ' + new Date(lastPause).toLocaleString() : '') : 'WRONG: a value came back changed';

  /* ---- picture: a lit, turning object ---- */
  const engine = new BABYLON.NativeEngine({ adaptToDeviceRatio: true });
  const scene = new BABYLON.Scene(engine);
  scene.clearColor = new BABYLON.Color4(.02, .012, .05, 1);
  const cam = new BABYLON.FreeCamera('cam', new BABYLON.Vector3(0, .6, -6), scene); cam.setTarget(BABYLON.Vector3.Zero()); cam.minZ = .1;
  const sky = new BABYLON.HemisphericLight('sky', new BABYLON.Vector3(0, 1, 0), scene); sky.intensity = .35; sky.groundColor = new BABYLON.Color3(.2, .05, .3);
  const lamp = new BABYLON.PointLight('lamp', new BABYLON.Vector3(3, 3, -4), scene); lamp.diffuse = new BABYLON.Color3(1, .85, .5);
  const rim = new BABYLON.PointLight('rim', new BABYLON.Vector3(-4, -1, 2), scene); rim.diffuse = new BABYLON.Color3(.1, .8, 1);
  const knot = BABYLON.MeshBuilder.CreateTorusKnot('knot', { radius: 1, tube: .32, radialSegments: 160, tubularSegments: 24 }, scene);
  const mat = knot.material = new BABYLON.StandardMaterial('mat', scene); mat.diffuseColor = new BABYLON.Color3(1, .75, .15); mat.specularPower = 48;
  // a picture drawn in code: proves texture uploads
  const T = 64, pixels = new Uint8Array(T * T * 4); for (let i = 0; i < T * T; i++) { const v = ((i % T >> 3) + (i / T >> 3)) & 1 ? 255 : 150; pixels.set([v, v, v, 255], i * 4); }
  const tex = BABYLON.RawTexture.CreateRGBATexture(pixels, T, T, scene, true, false, BABYLON.Texture.TRILINEAR_SAMPLINGMODE); tex.uScale = 12; tex.vScale = 2; mat.diffuseTexture = tex;

  /* ---- touch: one coloured disc per finger, exactly under it ---- */
  const COLORS = [[1, .2, .4], [.1, .95, 1], [.25, 1, .65], [1, .85, .2], [.8, .3, 1], [1, .55, .1], [.5, .7, 1], [.8, 1, .3], [1, .6, .8], [1, 1, 1]];
  const fingers = new Map(), discs = COLORS.map((c, i) => {
    const d = BABYLON.MeshBuilder.CreateTorus('finger' + i, { diameter: .55, thickness: .09, tessellation: 40 }, scene), m = d.material = new BABYLON.StandardMaterial('fm' + i, scene);
    m.emissiveColor = new BABYLON.Color3(...c); m.disableLighting = true; d.rotation.x = Math.PI / 2; d.renderingGroupId = 1; d.setEnabled(false); return d;
  });
  let touches = 0, most = 0, lastKey = '', wheel = 0, resumes = 0, lost = 0, gyro = null, gyroCount = 0, typed = '', backAt = 0;
  const place = (disc, x, y) => { // CSS pixels to the plane 4 m in front of the camera
    const w = info.width / info.ratio, h = info.height / info.ratio, t = Math.tan(cam.fov / 2) * 4;
    disc.position = BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3((2 * x / w - 1) * t * w / h, (1 - 2 * y / h) * t, 4), cam.getWorldMatrix());
  };
  H.on('pointer', e => {
    if (e.type === 'pointerdown' && !fingers.has(e.pointerId)) {
      const free = discs.find(d => !d.isEnabled()); if (free) { free.setEnabled(true); fingers.set(e.pointerId, free); }
      touches++; most = Math.max(most, fingers.size); navigator.vibrate(15);
      if (fingers.size === 3) H.text.open({ value: typed, max: 40 });
    }
    const d = fingers.get(e.pointerId); if (!d) return;
    if (e.type === 'pointerup' || e.type === 'pointercancel') { if (!e.buttons) { d.setEnabled(false); fingers.delete(e.pointerId); } } else place(d, e.clientX, e.clientY);
  });
  H.on('wheel', e => { wheel += e.deltaY; });
  H.on('key', e => { lastKey = e.type + ' ' + e.code + ' "' + e.key + '"'; });
  H.on('text', e => { typed = e.value; });
  H.on('lifecycle', e => { if (e.state === 'pause') put('paused', Date.now()); else resumes++; });
  H.on('surface', e => { if (e.lost) lost++; });
  H.on('orientation', e => { gyro = e; gyroCount++; });
  H.gyro(true);
  window.NVAndroidBack = () => { const now = Date.now(), leave = now - backAt < 2500; backAt = now; return leave ? 'exit' : 'handled'; }; // the same function the game defines

  /* ---- network: the file the game's update check reads, and an address that does not exist ---- */
  R.net = 'waiting';
  (async () => {
    const base = 'https://winsontian254-dotcom.github.io/NEON_VIENS/', t = performance.now();
    const r = await fetch(base + 'version.json?t=' + Date.now(), { cache: 'no-store' }), j = await r.json(), bad = await fetch(base + 'does-not-exist');
    R.net = 'HTTPS ' + r.status + ', newest game build ' + j.build + ', wrong address ' + bad.status + ', ' + Math.round(performance.now() - t) + ' ms';
  })().catch(e => { R.net = 'FAILED: ' + e.message + (e.cause ? ' (' + e.cause + ')' : ''); });

  /* ---- the game's scripts: how long this engine needs to read and compile them (they are not run) ---- */
  R.scripts = 'waiting';
  const compile = () => {
    const list = (H.readText('game/scripts.txt') || '').split('\n').filter(Boolean); if (!list.length) { R.scripts = 'the game is not in this build'; return; }
    let bytes = 0, read = 0, comp = 0;
    try {
      for (const f of list) { let t = performance.now(); const src = H.readText(f); read += performance.now() - t; bytes += src.length; t = performance.now(); new Function(src); comp += performance.now() - t; }
      R.scripts = list.length + ' scripts, ' + (bytes / 1e6).toFixed(1) + ' M characters: read ' + Math.round(read) + ' ms, compiled ' + Math.round(comp) + ' ms';
    } catch (e) { R.scripts = 'FAILED: ' + e.message; }
    console.log('Self-test: ' + R.scripts);
  };

  /* ---- text ---- */
  const f2 = v => (v >= 0 ? '+' : '') + v.toFixed(2);
  const report = () => {
    const p = navigator.getGamepads().find(Boolean), D = window.devicePixelRatio;
    H.status([
      'SELF TEST · ' + info.model + ' · Android ' + info.release,
      'Picture   ' + engine.getFps().toFixed(0) + ' fps of ' + Math.round(info.refresh) + ' · ' + engine.getRenderWidth() + ' x ' + engine.getRenderHeight() + ' · ratio ' + (D || 1).toFixed(3),
      'Touch     ' + fingers.size + ' now, ' + most + ' at once, ' + touches + ' in all · wheel ' + wheel + ' · 3 fingers open the keyboard' + (typed ? ': "' + typed + '"' : ''),
      'Key       ' + (lastKey || '-') + (Date.now() - backAt < 2500 ? ' · BACK works, press again to leave' : ''),
      'Pad       ' + (p ? p.id.slice(0, 24) + ' · L ' + f2(p.axes[0]) + ' ' + f2(p.axes[1]) + ' · R ' + f2(p.axes[2]) + ' ' + f2(p.axes[3]) + ' · LT ' + p.buttons[6].value.toFixed(2) + ' RT ' + p.buttons[7].value.toFixed(2) + ' · buttons ' + (p.buttons.map((b, i) => b.pressed ? i : -1).filter(i => i >= 0).join(' ') || '-') : 'none (press a button on a controller)'),
      'Gyro      ' + (gyro ? Math.round(gyro.alpha) + ' / ' + Math.round(gyro.beta) + ' / ' + Math.round(gyro.gamma) + ' (' + gyroCount + ' readings)' : 'no reading'),
      'Storage   ' + R.storage,
      'Life      resumed ' + resumes + ' times, surface lost ' + lost + ' times',
      'Memory    ' + H.memory(),
      'Network   ' + R.net,
      'Scripts   ' + R.scripts,
    ].concat(R.errors).join('\n'));
  };
  let next = 0, padHeld = false;
  R.frames = 0;
  engine.runRenderLoop(() => {
    const now = performance.now(), p = navigator.getGamepads().find(Boolean);
    knot.rotation.y += .7 * engine.getDeltaTime() / 1000; knot.rotation.x = Math.sin(now / 2300) * .5;
    if (p) { knot.position.x = p.axes[0] * 1.5; knot.position.y = -p.axes[1]; const down = p.buttons[0].pressed; if (down && !padHeld) p.vibrationActuator.playEffect('dual-rumble', { duration: 200, strongMagnitude: 1, weakMagnitude: .5 }); padHeld = down; }
    scene.render(); R.frames++;
    if (R.frames === 1) H.mark('self-test: first picture'); if (R.frames === 90) compile();
    if (now > next) { next = now + 250; try { report(); } catch (e) { console.error(e.stack || e); } }
  });
  console.log('Self-test: running');
})();
