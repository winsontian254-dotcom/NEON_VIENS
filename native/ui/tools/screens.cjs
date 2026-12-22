// The screens both worlds (Chromium and native/ui) are taken to. Every function runs inside the page with the game's own globals: nothing here builds HTML.
exports.sizes = {
  phone: { w: 915, h: 412, dpr: 2, mobile: true, ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' },
  desk: { w: 1280, h: 720, dpr: 1, ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' },
};
exports.pageInit = o => {
  try { localStorage.setItem('nv_lang_picked', '1'); if (o.lang) localStorage.setItem('nv_settings_v1', JSON.stringify({ lang: o.lang })); } catch (e) { }
  let s = 7; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };   // the title's hex noise must be the same on both sides
};
const press = () => { const d = document.querySelector('#splash'); if (d) d.click(); };
const toTitle = [press];
const op = 'dev&allowgl&q=low&op=infiltrate&twist=none&comp=none&scene=HELIX%20OFFICE&layout=office';
// the operation banner waits for a click
const inLevel = () => { if (!window.NV || !NV.Level || !NV.Level.debug || !NV.Level.debug()) return false; const b = [...document.querySelectorAll('#ui > *')].find(e => e.onclick && e.querySelector('.k')); if (b) b.click(); return !!(NV.Level.debug().started && document.getElementById('hud')); };
exports.screens = {
  splash: { wait: () => document.querySelector('#splash') },
  title: { wait: () => document.querySelector('#splash'), run: toTitle },
  title_zh: { lang: 1, wait: () => document.querySelector('#splash'), run: toTitle },
  settings: { wait: () => document.querySelector('#splash'), run: [press, () => { NV.UI.settings(); }] },
  settings_zh: { lang: 1, wait: () => document.querySelector('#splash'), run: [press, () => { NV.UI.settings(); }] },
  hud: { hash: op, wait: inLevel },
  term: { hash: op.replace('op=infiltrate', 'op=hack'), wait: inLevel, run: [() => { const L = NV.Level.debug(), t = L.terms[0]; t.hk = 'term'; L.p.x = t.x; L.p.z = t.z; NV.Level.devApi().startHack(t); }] },
  order: { hash: op.replace('op=infiltrate', 'op=hack'), wait: inLevel, run: [() => { const L = NV.Level.debug(), t = L.terms[0]; t.hk = 'order'; L.p.x = t.x; L.p.z = t.z; NV.Level.devApi().startHack(t); }] },
  market: { hash: op, wait: inLevel, run: [() => { NV.State.get().credits = 5400; NV.UI.blackMarket(); }] },
  dossier: { wait: () => document.querySelector('#splash'), run: [press, () => { NV.UI.dossier(); }] },
  pause: { hash: op, wait: inLevel, run: [() => { NV.UI.levelPause(); }] },
  dialogue: { wait: () => document.querySelector('#splash'), run: [press, () => { document.querySelector('#title') && document.querySelector('#title').remove(); NV.UI.storyOpen(); NV.UI.say('Raven', 'You shouldn’t be reading this, Ghost. Helix burned the relay an hour ago, and somebody is still answering on it.'); },
    () => { NV.UI.choose('', [{ label: 'Trust her', text: 'Send me the key. I will take the relay.' }, { label: 'Push back', text: 'Who else has this channel?' }, { label: 'Walk away', text: 'Burn the line. We never spoke.' }]); }] },
};
const newSave = () => { NV.State.newGame({ name: 'Kit', look: NV.LOOK.norm(), voice: 1, difficulty: 'normal', tags: ['street'], attr: NV.BG.floor('street'), v: 3 }); const S = NV.State.get(); S.credits = 1840; S.done = ['1', '2', '3']; S.ci = 3; NV.State.save(); };
const ui = (f, o) => Object.assign({ wait: () => document.querySelector('#splash'), run: [press, f] }, o || {});
Object.assign(exports.screens, {
  create: { live: 1, wait: () => document.querySelector("#splash"), run: [press, () => { NV.UI.create(null); }, () => { const b = document.querySelector('.cpboot'); if (b) b.click(); }, () => { }] }, create2: { wait: () => document.querySelector('#splash'), run: [press, () => { NV.UI.create(null); }, () => { const b = document.querySelector('.cpboot'); if (b) b.click(); }, () => { }, () => { document.querySelector('.go').click(); }, () => { }] }, slots: ui(() => { NV.UI.slots('menu'); }), rewards: ui(() => { NV.UI.rewards(); }), achievements: ui(() => { NV.UI.achievements(); }), achstats: ui(() => { NV.UI.achievements(1); }), challenges: ui(() => { NV.UI.challenges(); }),
  controls: ui(() => { NV.UI.controls(); }), access: ui(() => { NV.UI.access(); }), cursor: ui(() => { NV.UI.cursorMenu(); }), graphics: ui(() => { NV.UI.graphics(); }), auth: ui(() => { NV.UI.auth(); }), benchmark: ui(() => { NV.UI.benchmark(null, 'low'); }), language: ui(() => { document.querySelector('#title').remove(); NV.UI.language(); }),
  card: ui(() => { document.querySelector('#title').remove(); NV.UI.card('CHAPTER 3', 'The Hive Below', 'The elevator opens on a floor that is not on the plans. Raven is already there.', { color: '#3dffa8' }); }), confirm: ui(() => { NV.UI.confirm('Erase this save slot?'); }), credits: ui(() => { document.querySelector('#title').remove(); NV.UI.credits('A'); }), journal: ui(() => { NV.UI.journal(); }), nuallink: ui(() => { NV.UI.nuallink(); }), chapters: ui(() => { NV.UI.chapterSelect(); }),
  pick: { hash: op, wait: inLevel, run: [() => { const L = NV.Level.debug(); NV.Level.devApi().startPick({ x: L.p.x, z: L.p.z }, () => { }); }] },
  breach: { hash: op.replace('op=infiltrate', 'op=hack'), wait: inLevel, run: [() => { const L = NV.Level.debug(), t = L.terms[0]; t.hk = 'breach'; L.p.x = t.x; L.p.z = t.z; NV.Level.devApi().startHack(t); }] },
  results: { hash: op, wait: inLevel, run: [() => { NV.Level.devApi().finish(true); }, () => { }, () => { }] },
});
// Chinese: Simplified (lang 1) and Traditional (lang 2); the dialogue is a real line and a real choice of the script, translated by the game's own table
const talk = [press, () => { document.querySelector('#title') && document.querySelector('#title').remove(); NV.UI.storyOpen(); let l = null; for (const c of window.NV_DATA.chapters) for (const n of c.n) if (!l && n.t === 'l' && n.v.length > 90) l = n; NV.UI.say(l.s, l.v); },
  () => { let q = null; const walk = ns => { for (const n of ns) if (!q && n.t === 'choice' && n.o.length === 3 && n.o.every(o => o.label && o.text)) q = n; }; for (const c of window.NV_DATA.chapters) walk(c.n); NV.UI.choose('', q.o); }];
for (const [k, lang] of [['zh', 1], ['tw', 2]]) { exports.screens['title_' + k] = Object.assign({}, exports.screens.title_zh, { lang }); exports.screens['settings_' + k] = Object.assign({}, exports.screens.settings_zh, { lang }); exports.screens['dialogue_' + k] = { lang, wait: () => document.querySelector('#splash'), run: talk }; }
exports.saved = newSave;
exports.freezeAndSnap = () => {
  try { NV.G.engine.stopRenderLoop(); } catch (e) { }
  document.getAnimations().forEach(a => { try { const t = a.effect.getComputedTiming(); if (t.endTime === Infinity) { a.pause(); a.currentTime = 0; } else a.finish(); } catch (e) { } });
  const st = document.createElement('style'); st.id = 'refstyle'; st.textContent = '#rc{visibility:hidden!important}#fade,#fps{display:none!important}'; document.head.appendChild(st);
  const els = [...document.body.querySelectorAll('*')].filter(e => !/^(SCRIPT|STYLE)$/.test(e.tagName));
  const canv = {}; let n = 0;
  els.forEach(e => { if (e.tagName === 'CANVAS' && e.id !== 'rc') { try { canv[n] = e.toDataURL(); e.setAttribute('data-snapcv', n++); } catch (x) { } } if (e.scrollTop) e.setAttribute('data-snapscroll', e.scrollTop); if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName)) { e.setAttribute('data-snapval', e.value); if (e.checked) e.setAttribute('checked', ''); } });
  const path = e => { const o = []; while (e && e !== document.body) { o.unshift((e.id ? '#' + e.id : e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : '')) + ':' + [...e.parentNode.children].indexOf(e)); e = e.parentNode; } return o.join('>'); };
  const rects = els.map(e => { const r = e.getBoundingClientRect(); return [path(e), +r.left.toFixed(2), +r.top.toFixed(2), +r.width.toFixed(2), +r.height.toFixed(2)]; });
  const c = document.body.cloneNode(true); c.querySelectorAll('script,style').forEach(e => e.remove());
  return { html: c.innerHTML, bodyClass: document.body.className, bodyStyle: document.body.getAttribute('style') || '', htmlStyle: document.documentElement.getAttribute('style') || '', htmlAttrs: [...document.documentElement.attributes].map(a => [a.name, a.value]), rects, canv };
};
