// Regression test: a true first start (empty storage) and insertion of elements while nothing else on the page is dirty.   node first-start.cjs
const L = require('./live.cjs'), SC = require('./screens.cjs'), H = require('./node-host.cjs'); let bad = 0; const check = (n, v, x) => { if (!v) bad++; console.log((v ? 'ok   ' : 'FAIL ') + n + (x !== undefined ? '  (' + x + ')' : '')); };
const quiet = () => {   // the bare page: only the insertion itself may dirty it
  const { UI } = H.boot({ width: 400, height: 300, dpr: 1 }), d = (UI.load('body{margin:0} .on{width:50px;height:20px} .hid{display:none}', '<div id="a"><div id="b"></div></div><div id="h" class="hid"></div>'), UI.document); UI.freeze = true;
  const $ = s => d.getElementById(s), w = e => e.getBoundingClientRect().width, mk = () => { const e = d.createElement('div'); e.className = 'on'; return e; }, hit = () => { const e = UI.hitTest(10, 10); return e && (e.id || e.className); }; UI.flush();
  let e = mk(); $('b').appendChild(e); UI.flush(); check('a new element gets a box', w(e) === 50, w(e)); check('and can be hit', hit() === 'on', hit()); e.remove(); UI.flush();
  const p = d.createElement('div'); e = mk(); p.appendChild(e); $('b').appendChild(p); UI.flush(); check('a new subtree gets boxes', w(e) === 50, w(e)); p.remove(); UI.flush();
  $('b').innerHTML = '<p class="on"></p>'; UI.flush(); check('innerHTML gets boxes', w($('b').firstChild) === 50, w($('b').firstChild)); $('b').innerHTML = ''; UI.flush();
  e = mk(); $('h').appendChild(e); UI.flush(); e.style.height = '30px'; UI.flush(); $('b').appendChild(e); UI.flush(); check('moved out of a hidden parent', w(e) === 50 && e.getBoundingClientRect().height === 30, w(e)); e.remove(); UI.flush();
  e = mk(); $('b').appendChild(e); UI.flush(); e.remove(); UI.flush(); e.className = ''; e.className = 'on'; UI.flush(); $('b').insertBefore(e, null); UI.flush(); check('changed while detached, then put back', w(e) === 50, w(e)); e.remove(); UI.flush();
  const f = d.createDocumentFragment(), g = [mk(), mk()]; g.forEach(x => f.appendChild(x)); $('b').appendChild(f); UI.flush(); check('a fragment', g.every(x => w(x) === 50), g.map(w));
  // a change of paint only, on boxes positioned against the page itself (like the game's glitch overlay), must be repainted
  for (const pos of ['absolute', 'fixed']) { const q = d.createElement('div'); q.setAttribute('style', 'position:' + pos + ';left:100px;top:50px;width:20px;height:20px;background:#112233'); d.body.appendChild(q); const cv = H.canvas.createCanvas(400, 300), k = cv.getContext('2d'); UI.damageAll(); UI.frame(1000, k); q.style.background = '#445566'; UI.frame(1016, k); const c = [...k.getImageData(110, 60, 1, 1).data].slice(0, 3); check(pos + ' box on the page repaints a new colour', c.join() === '68,85,102', c); q.remove(); UI.flush(); }
};
(async () => {
  quiet();
  const g = await L.start('', SC.sizes.phone, { empty: true }); await g.pump(30000, () => window.NV && NV.UI && !document.getElementById('loading')); await g.pump(700);
  const find = t => { g.ctx.__t = t; return JSON.parse(g.eval(() => { const e = [...document.querySelectorAll('#ui *')].reverse().find(x => x.textContent.trim().toUpperCase().startsWith(__t) && x.getBoundingClientRect().width > 0 && x.getBoundingClientRect().height < 100); if (!e) return 'null'; const r = e.getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })); };
  const tap = async (x, y) => { g.UI.pointer('down', x, y, 7, 'touch'); await g.pump(40); g.UI.pointer('up', x, y, 7, 'touch'); await g.pump(900); };
  const p = find('ENGLISH'); check('empty storage opens the language picker', !!p, p && p.map(Math.round)); if (p) await tap(...p);
  check('the choice is stored', g.eval(() => localStorage.getItem('nv_lang_picked')) === '1');
  check('the splash is there and has a box', g.eval(() => { const s = document.querySelector('#splash'); return !!s && s.getBoundingClientRect().width > 0; }));
  await tap(450, 200); check('a tap on the splash opens the title', g.eval(() => !!document.querySelector('#title .menu')));
  check('the title has a box', g.eval(() => { const s = document.querySelector('#title .menu'); return !!s && s.getBoundingClientRect().width > 0; })); check('no errors', !g.errs.length, g.errs[0]);
  console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
})();
