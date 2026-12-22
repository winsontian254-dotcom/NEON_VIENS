// Renders a Chromium DOM snapshot (from ref.cjs) with native/ui and compares: element rectangles and pixels.
// node snap.cjs <name-size> ... [--side]     --side writes a side by side picture (left Chromium, right native/ui)
const fs = require('fs'), path = require('path'), H = require('./node-host.cjs'), cv = H.canvas, TMP = process.env.UITMP || '/tmp/claude-0/s/137799033243/scratchpad/native/ui', REF = path.join(TMP, 'ref'), OUT = path.join(TMP, 'out'); fs.mkdirSync(OUT, { recursive: true });
const args = process.argv.slice(2), side = args.includes('--side'), lim = +(args.find(a => /^--n=/.test(a)) || '--n=12').slice(4), names = args.filter(a => a[0] !== '-');
exports.render = async name => {
  const s = JSON.parse(fs.readFileSync(path.join(REF, name + '.json'), 'utf8')), pg = H.page(), { UI, canvas, ctx } = H.boot({ width: s.w, height: s.h, dpr: s.dpr, coarse: s.mobile }); UI.freeze = true; UI.noTransitions = true; UI.snapCss = !process.env.DEVSNAP; const errs = []; UI.onError = e => errs.push(e);
  UI.load(pg.css, undefined); const d = UI.document; for (const [k, v] of s.htmlAttrs) d.documentElement.setAttribute(k, v); d.body.className = s.bodyClass; if (s.bodyStyle) d.body.setAttribute('style', s.bodyStyle);
  d.head.appendChild(Object.assign(d.createElement('style'), { textContent: '#rc{visibility:hidden!important}#fade,#fps{display:none!important}' })); d.body.innerHTML = s.html;
  for (const e of d.querySelectorAll('[data-snapcv]')) { const u = s.canv[e.getAttribute('data-snapcv')]; const w = +e.getAttribute('width') || 300, h = +e.getAttribute('height') || 150; if (u) { e.width = w; e.height = h; e.getContext('2d').drawImage(await cv.loadImage(Buffer.from(u.slice(u.indexOf(',') + 1), 'base64')), 0, 0); } }
  for (const e of d.querySelectorAll('[data-snapval]')) if (e.tagName !== 'SELECT') e.value = e.getAttribute('data-snapval');
  if (/^auth/.test(name)) d.querySelector('.modal input').focus();   // a snapshot does not carry the focus
  const t0 = performance.now(); UI.flush(); const t1 = performance.now(); UI.frame(1000, null); for (const e of d.querySelectorAll('[data-snapscroll]')) e.scrollTop = +e.getAttribute('data-snapscroll'); const c = canvas.getContext('2d'); UI.damageAll(); UI.frame(2000, c); const st = Object.assign({}, UI.stats); UI.damageAll(); UI.frame(3000, c);
  return { s, UI, d, canvas, errs, first: t1 - t0, stats: UI.stats, st0: st, ctx };
};
const pathOf = (e, body) => { const o = []; while (e && e !== body) { o.unshift((e.id ? '#' + e.id : e.localName + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : '')) + ':' + e.parentNode.children.indexOf(e)); e = e.parentNode; } return o.join('>'); };
exports.compare = async (name, r) => {
  const { s, d, canvas } = r, els = [...d.body.querySelectorAll('*')], bad = []; let n = 0, ok = 0, sum = 0, near = 0;
  els.forEach((e, i) => { const q = s.rects[i]; if (!q) return; if (e.localName === 'br') return; if (e.namespaceURI !== 'http://www.w3.org/1999/xhtml' && e.localName !== 'svg') return; if (q[3] === 0 && q[4] === 0) { const b = e.getBoundingClientRect(); if (b.width === 0 && b.height === 0) return; } n++; const b = e.getBoundingClientRect(), dd = Math.max(Math.abs(b.left - q[1]), Math.abs(b.top - q[2]), Math.abs(b.width - q[3]), Math.abs(b.height - q[4])); if (dd <= .55) ok++; if (dd <= 2) near++; else bad.push([dd, q[0], q.slice(1), [b.left, b.top, b.width, b.height].map(v => +v.toFixed(2))]); sum += dd; });
  const img = await cv.loadImage(path.join(REF, name + '.png')), W = canvas.width, Hh = canvas.height, a = cv.createCanvas(W, Hh), ac = a.getContext('2d'); ac.drawImage(img, 0, 0); const A = ac.getImageData(0, 0, W, Hh).data, B = canvas.getContext('2d').getImageData(0, 0, W, Hh).data; let diff = 0, big = 0; for (let i = 0; i < A.length; i += 4) { const k = B[i + 3] / 255, m = Math.max(Math.abs(A[i] - B[i] * k), Math.abs(A[i + 1] - B[i + 1] * k), Math.abs(A[i + 2] - B[i + 2] * k)); diff += m; if (m > 40) big++; }
  return { n, ok, near, bad, mad: diff / (A.length / 4), big: 100 * big / (A.length / 4), a };
};
if (require.main === module) (async () => {
  for (const name of names.length ? names : fs.readdirSync(REF).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5))) {
    let r; try { r = await exports.render(name); } catch (e) { console.log(name, 'FAILED', e.stack.split('\n').slice(0, 4).join('\n')); continue; } const c = await exports.compare(name, r);
    console.log(`${name.padEnd(18)} rects ${c.ok}/${c.n} within .5px, ${c.near} within 2px | pixels: mean diff ${c.mad.toFixed(2)}/255, ${c.big.toFixed(2)}% differ by >40 | first layout ${r.first.toFixed(0)}ms, full paint ${r.stats.paint.toFixed(1)}ms, ${r.stats.ops} ops` + (r.errs.length ? ' ERR ' + r.errs[0].stack : ''));
    if (!args.includes('--first')) c.bad.sort((x, y) => y[0] - x[0]); for (const b of c.bad.slice(0, lim)) console.log('   ', b[0].toFixed(1), b[1], JSON.stringify(b[2]), JSON.stringify(b[3]));
    fs.writeFileSync(path.join(OUT, name + '.png'), r.canvas.toBuffer('image/png')); if (side) { const W = r.canvas.width, Hh = r.canvas.height, o = cv.createCanvas(W, Hh * 2 + 8), k = o.getContext('2d'); k.fillStyle = '#fff'; k.fillRect(0, 0, W, Hh * 2 + 8); k.drawImage(c.a, 0, 0); k.fillStyle = '#05030b'; k.fillRect(0, Hh + 8, W, Hh); k.drawImage(r.canvas, 0, Hh + 8); fs.writeFileSync(path.join(OUT, name + '-side.png'), o.toBuffer('image/png')); }
  }
  process.exit(0);
})();
