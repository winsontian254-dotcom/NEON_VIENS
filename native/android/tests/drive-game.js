/* Evaluated once a second by game_test.cpp: plays the first minutes the way a player on a phone does, with taps that go in where the app's taps go in.
   language -> splash -> title -> Training Zone -> walk with the left thumb. Returns "shot" for a picture, a text starting with "ok" when all is well. */
(() => {
  const S = globalThis.NV_DRIVE || (globalThis.NV_DRIVE = { step: 0, ticks: 0, log: [] }), $ = s => document.querySelector(s), now = performance.now();
  S.ticks++;
  const say = t => console.log('drive: ' + t), next = t => { say('step ' + S.step + ' done after ' + (now / 1000).toFixed(0) + ' s: ' + t); S.step++; S.ticks = 0; };
  const touch = (action, id, x, y) => NVNative.onpointer(action, id, x * NVHost.info.ratio, y * NVHost.info.ratio, .5, 0, action === 1 ? -1 : 0, action < 2 ? 1 : 0, id === 2, now);
  const tap = el => { const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; touch(0, 2, x, y); touch(2, 2, x, y); return Math.round(x) + ',' + Math.round(y); };
  const sizes = () => { const v = NVView.size(); return '3D ' + v.world.join('x') + ' on ' + v.screen.join('x'); };
  if (S.ticks > 150) return 'stuck in step ' + S.step + ': ' + document.body.className + ' | ' + [...document.querySelectorAll('#ui > *')].map(e => e.id || e.className).join(' ') + ' | ' + (($('#loadmsg') || {}).textContent || '');
  const L = globalThis.NV && NV.Level && NV.Level.active ? NV.Level.debug() : null;
  switch (S.step) {
    case 0: if ($('#splash') && NVUIHost.scene) { S.step = 2; return ''; } if ($('#langpick') && NVUIHost.scene) { next('language picker'); } return '';
    case 1: if (S.ticks === 3) return 'shot'; if (S.ticks > 3) next('tapped ' + tap(document.querySelectorAll('#langpick .btn')[NVHost.info.pick | 0])); return '';
    case 2: if ($('#splash')) { next('splash'); } return '';
    case 3: if (S.ticks === 3) return 'shot'; if (S.ticks > 3) next('tapped ' + tap($('#splash'))); return '';
    case 4: if ($('#title .menu')) next('title'); return '';
    case 5: if (S.ticks === 4) return 'shot'; if (S.ticks > 4) { const b = [...document.querySelectorAll('#title .menu .btn')].find(e => /training|训练|訓練/i.test(e.textContent)); if (!b) return 'no Training Zone in the menu'; b.scrollIntoView({ block: 'nearest' }); next('tapped ' + tap(b)); } return '';
    case 6: { if (L && L.started) { next('level running'); return ''; } const b = $('#ui > .banner'); if (L && b) tap(b); return ''; }
    case 7: if (S.ticks === 2) { S.at = [L.p.x, L.p.z]; touch(0, 5, innerWidth * .15, innerHeight * .7); touch(1, 5, innerWidth * .15, innerHeight * .45); } if (S.ticks === 9) { S.moved = Math.hypot(L.p.x - S.at[0], L.p.z - S.at[1]); return 'shot'; } if (S.ticks > 9) { touch(2, 5, innerWidth * .15, innerHeight * .45); next('walked ' + S.moved.toFixed(2) + ' m'); } return '';
    case 8: { // the game lowers its resolution when it runs slowly: only the 3D may get smaller
      const v = NVView.size(); if (S.ticks === 1) { S.sharp = v; NV.G.queueScale(NV.G.scale * 1.6); return ''; } if (S.ticks < 4) return ''; if (S.ticks === 4) return 'shot';
      S.sizes = v.screen[0] === innerWidth * devicePixelRatio && S.sharp.world[0] < v.screen[0] && v.world[0] < S.sharp.world[0] * .8 && String(v.screen) === String(S.sharp.screen) && NVUI.document && NVUIHost.cv.width === v.screen[0]; next(sizes() + ', before: ' + S.sharp.world.join('x')); NVView.report(); return ''; }
    case 9: { // Cardboard: a camera per eye, drawn the plain way, and back. Checks sizes only: the picture itself is still wrong, see README.md
      const v = NVView.size(); if (S.ticks === 1) { NV.CardboardVR.on = true; return ''; } if (S.ticks < 4) return ''; if (S.ticks === 4) { S.eyes = v.plain && String(v.world) === String(v.screen); return 'shot'; }
      if (S.ticks === 5) { NV.CardboardVR.on = false; NV.G.queueScale(S.sharp.level); return ''; } if (S.ticks < 8) return ''; S.eyes = S.eyes && !v.plain && String(v.screen) === String(S.sharp.screen) && v.world[0] < v.screen[0]; next('Cardboard and back, ' + sizes()); return ''; }
    default: return (S.moved > .5 && S.sizes && S.eyes && !NV.G.errs && NVAudioOk() && !('speechSynthesis' in window) ? 'ok' : 'problem') + ': moved ' + S.moved.toFixed(1) + ' m, game errors ' + (NV.G.errs || 0) + ', audio ' + NVAudioOk() + ', ' + sizes() + ', ' + NV.G.engine.getFps().toFixed(0) + ' fps, saved keys ' + Object.keys(localStorage).join(' ');
  }
  function NVAudioOk() { const e = NV.Audio.err; return typeof AudioContext !== 'undefined' && !(e && e.length) ? 'fine' : ''; }
})();
