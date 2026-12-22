// The sounds that are compared. Runs unchanged in Chromium and in Node: needs NV.Audio and a seedable Math.random.
// Each entry: [name, seconds, function that schedules the sound (or null with a mood: NV.Audio.renderMusic), options].
(function (root) {
  let state = 1;
  const seed = n => { state = n >>> 0 || 1; };
  Math.random = () => { state = (state + 0x6D2B79F5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  function list(A) {
    const out = [], S = (name, secs, n, a, at, o) => out.push([name, secs, () => A.sfx(n, a, at), o || {}]);
    const args = {
      shoot: ['pistol', 'smg', 'rifle', 'shotgun', 'sniper', 'rotary', 'rail', 'laser', 'launcher'].map(m => ['shoot ' + m, { m }]).concat([['shoot pistol, suppressed', { m: 'pistol', s: 1 }]]),
      eshoot: ['smg', 'rifle', 'shotgun', 'sniper', 'heavy'].map(m => ['eshoot ' + m, { m }]),
      rl: ['magout', 'magin', 'rack', 'shell', 'pump', 'ready', 'casing', 'equip'].map(m => ['rl ' + m, m]),
      hit: [['hit', undefined], ['hit armor', 'armor'], ['hit head', 'head']],
      step: ['wet', 'concrete', 'metal', 'tile', 'carpet'].map(s => ['step ' + s, { s }]),
      land: [['land', 1]], beep: [['beep', {}]], pickup: [['pickup', { k: 2 }]],
    };
    A.sfxNames().forEach(n => (args[n] || [[n, undefined]]).forEach(([label, a]) => S(label, n === 'thunder' || n === 'boss' || n === 'boom' ? 4 : 2.5, n, a)));
    // the same through the positional chain, in every space
    const spaces = ['street', 'room', 'hall', 'tunnel'], at = { x: 9, y: 1.6, z: -6 };
    [['shoot', { m: 'rifle' }], ['boom', undefined], ['step', { s: 'wet' }], ['alert', undefined], ['clatter', undefined], ['whistle', undefined], ['ricochet', undefined], ['door', undefined]]
      .forEach(([n, a], i) => S(n + ' at 11 m, ' + spaces[i % 4], 3, n, a, at, { space: spaces[i % 4] }));
    ['win', 'fail', 'chapter'].forEach(k => out.push(['stinger ' + k, 5, () => A.stinger(k), {}]));
    ['city', 'rooftop', 'apartment', 'facility', 'factory', 'club', 'noodle', 'clinic', 'office', 'server', 'hall', 'vault', 'title', 'room'].forEach(k => out.push(['ambience ' + k, 5, () => A.ambience(k, { rain: 1 }), {}]));
    out.push(['alarm', 4, () => A.alarm(true), {}]);
    out.push(['engine', 3, () => { A.engine(.2, 0, .3); A.engine(.7, 1, 1); }, {}]);
    out.push(['tires', 3, () => A.tires(.8), {}]);
    ['title', 'story', 'tense', 'explore', 'stealth', 'combat', 'boss', 'ending'].forEach(m => out.push(['music ' + m, 12, null, { mood: m }]));
    ['music combat', 'music title', 'shoot shotgun', 'boom', 'step metal'].forEach(n => { const e = out.find(x => x[0] === n); out.push([n + ', 48 kHz', e[1], e[2], Object.assign({ rate: 48000 }, e[3])]); });
    // everything at once: music, ambience, engine and 60 effects
    out.push(['full mix', 8, () => { A.ambience('city', { rain: 1 }); A.engine(.6, 1, 1); A.tires(.5); const n = A.sfxNames().filter(x => x !== 'boss' && x !== 'thunder'); for (let i = 0; i < 60; i++) A.sfx(n[i % n.length], n[i % n.length] === 'rl' ? 'rack' : undefined, { x: (i * 7) % 23 - 11, y: 1.6, z: (i * 5) % 19 - 9 }); }, { mood: 'combat' }]);
    return out;
  }

  async function render(A, entry) {
    const [name, secs, fn, o] = entry;
    A.err = undefined; A.setSpace({ space: o.space || 'street', surface: 'wet' }); A.listen(0, 1.6, 0, .4);
    let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; seed(h);
    let buf;
    if (o.mood && !fn && !o.rate) buf = await A.renderMusic(o.mood, secs - 1.5);
    else if (o.mood) {
      // renderMusic with extra sounds or another sample rate: borrow its scheduling by rendering through A.render
      const real = A.render;
      try { A.render = (f, s) => real(c => { if (fn) fn(); f(c); }, s, o.rate); buf = await A.renderMusic(o.mood, secs - 1.5); } finally { A.render = real; }
    } else buf = await A.render(fn, secs, o.rate);
    return { name, rate: buf.sampleRate, err: A.err || [], channels: [buf.getChannelData(0), buf.getChannelData(1)] };
  }
  root.NVScenarios = { list, render, seed };
})(typeof window !== 'undefined' ? window : globalThis);
