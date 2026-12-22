/* The real game, part 1: runs after host.js, native/ui (nvui.js, host-babylon.js) and before Babylon.js. Gives the page its size, fonts, style sheet and markup. */
(() => {
  'use strict';
  const H = NVHost, I = H.info;
  NVUIHost.install({ width: Math.floor(I.width / I.ratio), height: Math.floor(I.height / I.ratio), dpr: I.ratio, coarse: true, userAgent: navigator.userAgent, language: navigator.language, hash: I.hash || '', host: H.uiHost() });
  H.connectUI(NVUI);
  NVUI.onError = e => console.error('interface: ' + (e && e.stack || e));

  // native/ui/fonts has every character the game uses, Chinese included. The interface knows a face by its name; the textures the game paints
  // look for "Family:weight", and in "fallback:..." (in alphabetical order) for characters that face lacks: the player's kind of Chinese first.
  const load = (name, data) => _native.Canvas.loadTTF(name, data), faces = [];
  let traditional = /^zh-(TW|HK|MO|Hant)/i.test(navigator.language); try { const set = JSON.parse(localStorage.getItem('nv_settings_v1')); if (set && set.lang) traditional = set.lang === 2; } catch (e) { }
  for (const f of JSON.parse(H.readText('ui/fonts/fonts.json'))) {
    const data = H.readBytes('ui/fonts/' + f.file); if (!data) { console.error('font missing: ' + f.file); continue; }
    faces.push(Object.assign({}, f, { data })); load(f.fallback ? 'fallback:' + (f.lang === (traditional ? 'zh-Hant' : 'zh-Hans') ? 'a-' : 'b-') + f.name : f.family + ':' + f.weight, data);
  }
  // sans-serif and monospace are the phone's own; Rajdhani and Share Tech Mono if it has none of these files
  const generic = (kind, files, other, name) => {
    for (const f of files) { const data = H.readBytes('/system/fonts/' + f); if (data) { faces.push({ name: 'sys-' + kind, generic: kind, data }); load(name, data); return; } }
    const face = faces.find(x => x.name === other); if (face) { faces.push({ name: 'sys-' + kind, generic: kind, data: face.data }); load(name, face.data); }
  };
  generic('sans', ['Roboto-Regular.ttf', 'RobotoStatic-Regular.ttf', 'DroidSans.ttf'], 'rajdhani-500', 'sans-serif:400');
  generic('sans-bold', ['Roboto-Bold.ttf', 'Roboto-Medium.ttf', 'DroidSans-Bold.ttf'], 'rajdhani-700', 'sans-serif:700');
  generic('mono', ['DroidSansMono.ttf', 'RobotoMono-Regular.ttf', 'CutiveMono.ttf'], 'sharetechmono-400', 'monospace:400');
  NVUIHost.fonts(faces);

  NVUI.load(H.readText('game/style.css'), H.readText('game/body.html'));
})();
