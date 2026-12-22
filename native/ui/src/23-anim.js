/* ---- CSS animations and transitions ---- */
const lerpN = (a, b, t) => a + (b - a) * t;
const lerpL = (a, b, t) => typeof a === 'number' && typeof b === 'number' ? a + (b - a) * t : add(mul(a, 1 - t), b, t);
const lerpC = (a, b, t) => { const A = lerpN(a.a, b.a, t); if (A <= 0) return CLEAR; const m = k => (a[k] * a.a * (1 - t) + b[k] * b.a * t) / A; return mkC(m('r'), m('g'), m('b'), A); };
const IDT = { t: ['t', 0, 0], s: ['s', 1, 1], r: ['r', 0], k: ['k', 0, 0], rx: ['rx', 0], ry: ['ry', 0], p: ['p', 1e9] }, IDF = { blur: 0, brightness: 1, contrast: 1, saturate: 1, 'hue-rotate': 0, opacity: 1, grayscale: 0, sepia: 0, invert: 0 };
function lerpT(a, b, t) { a = a || []; b = b || []; const l = Math.max(a.length, b.length); const r = []; for (let i = 0; i < l; i++) { const x = a[i] || IDT[b[i][0]], y = b[i] || IDT[a[i][0]]; if (!x || !y || x[0] !== y[0]) return t < .5 ? a : b; r.push([x[0], ...x.slice(1).map((v, k) => lerpL(v, y[k + 1], t))]); } return r.length ? r : null; }
function lerpF(a, b, t) { a = a || []; b = b || []; const l = Math.max(a.length, b.length), r = []; for (let i = 0; i < l; i++) { const n = (a[i] || b[i])[0]; if (n === 'drop-shadow') { const x = a[i] || [n, 0, 0, 0, CLEAR], y = b[i] || [n, 0, 0, 0, CLEAR]; if (x[0] !== y[0]) return t < .5 ? a : b; r.push([n, lerpN(x[1], y[1], t), lerpN(x[2], y[2], t), lerpN(x[3], y[3], t), lerpC(x[4], y[4], t)]); continue; } const x = a[i] || [n, IDF[n]], y = b[i] || [n, IDF[n]]; if (x[0] !== y[0]) return t < .5 ? a : b; r.push([n, lerpN(x[1], y[1], t)]); } return r.length ? r : null; }
function lerpS(a, b, t) { a = a || []; b = b || []; const l = Math.max(a.length, b.length), r = []; for (let i = 0; i < l; i++) { const y = b[i], x = a[i] || { x: 0, y: 0, b: 0, sp: 0, c: CLEAR, inset: y.inset }, z = y || { x: 0, y: 0, b: 0, sp: 0, c: CLEAR, inset: x.inset }; r.push({ x: lerpN(x.x, z.x, t), y: lerpN(x.y, z.y, t), b: lerpN(x.b, z.b, t), sp: lerpN(x.sp, z.sp, t), c: lerpC(x.c, z.c, t), inset: x.inset }); } return r.length ? r : null; }
function interp(k, a, b, t) {
  if (t === 0) return a; if (t === 1) return b;
  switch (k) { case 'transform': return lerpT(a, b, t); case 'filter': case 'backdropFilter': return lerpF(a, b, t); case 'boxShadow': case 'textShadow': return lerpS(a, b, t); case 'visibility': return a === 'visible' || b === 'visible' ? 'visible' : a; case 'translate': return lerpT(a && [a], b && [b], t)[0]; case 'scale': return lerpT(a && [a], b && [b], t)[0]; case 'rotate': return lerpT(a && [a], b && [b], t)[0];
    case 'clipPath': if (a && b && a.k === b.k) { if (a.k === 'poly' && a.pts.length === b.pts.length) return { k: 'poly', pts: a.pts.map((p, i) => [lerpL(p[0], b.pts[i][0], t), lerpL(p[1], b.pts[i][1], t)]) }; if (a.k === 'inset') return { k: 'inset', e: a.e.map((v, i) => lerpL(v, b.e[i], t)) }; } return t < .5 ? a : b;
    case 'backgroundPosition': if (a && b && a.length === b.length) return a.map((p, i) => [lerpL(p[0], b[i][0], t), lerpL(p[1], b[i][1], t)]); return t < .5 ? a : b;
    case 'gridTemplateRows': case 'gridTemplateColumns': if (a && b && a.length === b.length && a.every((x, i) => x.max && b[i].max && x.max.fr !== undefined && b[i].max.fr !== undefined)) return a.map((x, i) => ({ min: b[i].min, max: { fr: lerpN(x.max.fr, b[i].max.fr, t) } })); return t < .5 ? a : b;
    case 'zIndex': return typeof a === 'number' && typeof b === 'number' ? Math.round(lerpN(a, b, t)) : t < .5 ? a : b; }
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t; if (a && b && a.s !== undefined && b.s !== undefined) return lerpC(a, b, t);
  if ((typeof a === 'number' || a instanceof L) && (typeof b === 'number' || b instanceof L)) return lerpL(a, b, t); return t < .5 ? a : b;
}
const TRANSALL = PN.filter(p => !/^(transition|animation|content|display|position|cursor|font-family|will-change|touch-action|user-select|pointer-events)/.test(p.n) && p.n.indexOf('-layers') < 0).map(p => p.k);
const longs = new Map();   // transition property name -> computed keys
const keysOf = n => { let r = longs.get(n); if (!r) { r = n === 'all' ? TRANSALL : P[n] ? [P[n].k] : SH[n] ? [...new Set(expand(n, n === 'background' ? 'none' : '0').map(x => x[0].k))] : ALIAS[n] ? keysOf(ALIAS[n]) : []; longs.set(n, r); } return r; };
const slotOf = pe => pe || 'el';
function animList(st) { if (!st) return null; let l = st.animation; if (!l) { if (!st.animationName || st.animationName[0] === 'none') return null; l = st.animationName.map(n => ({ name: n, dur: 0, delay: 0, ease: 'ease', n: 1, dir: 'normal', fill: 'none', play: 'running' })); } const o = (k, f) => { const v = st[k]; if (v) l = l.map((a, i) => Object.assign({}, a, { [f]: v[i % v.length] })); }; o('animationName', 'name'); o('animationDuration', 'dur'); o('animationDelay', 'delay'); o('animationTimingFunction', 'ease'); o('animationIterationCount', 'n'); o('animationFillMode', 'fill'); o('animationDirection', 'dir'); o('animationPlayState', 'play'); l = l.filter(a => a.name !== 'none' && doc._kf.has(a.name)); return l.length ? l : null; }
function animTriggers(el, pe, old, st) {
  const want = animList(st), A = el._anim, cur = A && A[slotOf(pe)]; if (!want && !cur && !(old && st && st.transition)) return; const now = doc._now; let s = cur || { a: [], t: new Map() };
  const was = s.a; s.a = (want || []).map(w => { const k = was.find(x => x.name === w.name && !x.used); if (k) { k.used = 1; return Object.assign(k, w); } return Object.assign({ t0: now, used: 1, done: false }, w); }); for (const x of s.a) x.used = 0;
  if (old && st && st.transition && old.display !== 'none' && !NVUI.noTransitions) {
    const shown = el[pe === 'before' ? '_asb' : pe === 'after' ? '_asa' : '_as'] || old; let tl = st.transition; if (st.transitionDuration) tl = tl.map((t, i) => Object.assign({}, t, { dur: st.transitionDuration[i % st.transitionDuration.length] }));
    for (const t of tl) { if (t.dur + t.delay <= 0) continue; for (const k of keysOf(t.p)) { if (eq(old[k], st[k])) continue; const run = s.t.get(k); if (run && eq(run.to, st[k])) continue; const from = run ? interp(k, run.from, run.to, run.v || 0) : shown[k]; if (eq(from, st[k])) { s.t.delete(k); continue; } if ((from === 'auto') !== (st[k] === 'auto')) continue; s.t.set(k, { from, to: st[k], t0: now, dur: t.dur, delay: t.delay, ease: t.ease, v: 0 }); } }
  }
  s.t.forEach((v, k) => { if (!st || !eq(v.to, st[k])) s.t.delete(k); });
  if (s.a.length || s.t.size) { (el._anim || (el._anim = {}))[slotOf(pe)] = s; doc._anims.add(el); wake(); } else if (cur) { delete A[slotOf(pe)]; if (!Object.keys(A).length) { el._anim = null; doc._anims.delete(el); } }
}
function stopAnims(el) { el._anim = null; el._as = el._asb = el._asa = null; doc._anims.delete(el); }
function frames(st, name) {   // computed keyframes for a style: Map(key -> [[offset, value, easing]])
  const M = st._kf || (st._kf = new Map()); let r = M.get(name); if (r) return r; r = new Map(); const cx = Object.assign({}, st._cx || NOCX, { color: st.color, fs: st.fontSize });
  for (const f of doc._kf.get(name)) { let ez = null; for (const d of f.d) if (d.n === 'animation-timing-function') ez = d.v; for (const d of f.d) { if (d.x || d.n === 'animation-timing-function') continue; const v = subst(d.v, st.vars || {}, 0); if (v === null) continue; for (const [p, t] of expand(d.n, v)) { if (t === '@') continue; let c; try { c = t === 'inherit' ? st[p.k] : p.c(t, cx); } catch (e) { continue; } if (c === undefined) continue; let l = r.get(p.k); if (!l) r.set(p.k, l = []); if (l.length && l[l.length - 1][0] === f.o) l.pop(); l.push([f.o, c, ez]); } } }
  M.set(name, r); return r;
}
const LAYK = new Set(LAYOUTP); const LAYSET = { has: k => LAYK.has(k) };
function animate(el, pe, quiet) {   // recompute the animated style of one element (or pseudo element); returns true while something still runs
  const s = el._anim && el._anim[slotOf(pe)], base = pe === 'before' ? el._csb : pe === 'after' ? el._csa : el._cs, slot = pe === 'before' ? '_asb' : pe === 'after' ? '_asa' : '_as'; if (!s || !base) { el[slot] = null; return false; }
  const now = doc._now, out = { ...base }; out._anon = null; out._font = null; out._kf = null; let run = false, any = false; s.lay = false; s.inh = false; const frz = NVUI.freeze;
  for (const a of s.a) {
    let t = now - a.t0 - a.delay; const total = a.dur * a.n; if (a.play === 'paused') t = -a.delay; if (frz) t = a.n === Infinity ? (NVUI.freezeAt || 0) - a.delay : 1e9; let p;
    if (t < 0) { if (!frz) run = true; if (a.fill !== 'backwards' && a.fill !== 'both') continue; p = 0; } else if (t >= total) { if (!a.done && !frz) { a.done = true; const nm = a.name; later(() => fire(el, Object.assign(new NVEvent('animationend', { bubbles: true }), { animationName: nm }))); } if (a.fill !== 'forwards' && a.fill !== 'both') continue; p = a.n === Infinity ? 0 : a.n; } else { if (!frz && a.play !== 'paused') run = true; p = a.dur ? t / a.dur : a.n; }
    let it = Math.floor(p), f = p - it; if (p >= a.n && p > 0) { it = Math.ceil(a.n) - 1; f = p - it; } if (a.dir === 'reverse' || (a.dir === 'alternate' && it % 2) || (a.dir === 'alternate-reverse' && !(it % 2))) f = 1 - f; const kf = frames(base, a.name); any = true;
    kf.forEach((l, k) => { let i = 0; while (i < l.length && l[i][0] <= f) i++; const lo = i > 0 ? l[i - 1] : [0, base[k], null], hi = i < l.length ? l[i] : l[l.length - 1][0] < 1 ? [1, base[k], null] : l[l.length - 1], w = hi[0] - lo[0], u = w > 0 ? (f - lo[0]) / w : 1; out[k] = interp(k, lo[1], hi[1], w > 0 ? easing(lo[2] || a.ease)(u) : 1); if (LAYSET.has(k)) s.lay = true; if (INHK.has(k)) s.inh = true; });
  }
  s.t.forEach((t, k) => { const u = (now - t.t0 - t.delay) / t.dur; if (u >= 1 || frz) { s.t.delete(k); return; } run = true; any = true; t.v = u <= 0 ? 0 : easing(t.ease)(u); out[k] = interp(k, t.from, t.to, t.v); if (LAYSET.has(k)) s.lay = true; if (INHK.has(k)) s.inh = true; });
  if (any && (out.overflowX !== base.overflowX || out.backgroundPosition !== base.backgroundPosition)) fixup(out); if (any) { const was = el[slot]; if (was && was._base === base) { let same = true; for (const a of s.a) frames(base, a.name).forEach((l, k) => { if (same && !eq(was[k], out[k])) same = false; }); if (same && (s.t.size || was._tn)) same = false; if (!same) el[slot] = out; } else el[slot] = out; out._base = base; out._tn = s.t.size; } else el[slot] = null; if (!run && !s.a.length && !s.t.size) { delete el._anim[slotOf(pe)]; if (!Object.keys(el._anim).length) el._anim = null; } void quiet; return run;
}
function stepAnims() {   // once per frame
  for (const el of [...doc._anims]) {
    if (!el._anim || !el._cs || !el.isConnected) { doc._anims.delete(el); continue; } let run = false;
    for (const pe of ['', 'before', 'after']) { const sl = slotOf(pe); if (!el._anim || !el._anim[sl]) continue; const slot = pe === 'before' ? '_asb' : pe === 'after' ? '_asa' : '_as', base = pe === 'before' ? el._csb : pe === 'after' ? el._csa : el._cs, prev = el[slot] || base, S = el._anim[sl], lay0 = S.lay, inh0 = S.inh; if (animate(el, pe)) run = true; const now = el[slot] || base; if (prev === now || !now) continue; const lay = lay0 || S.lay, inh = inh0 || S.inh;
      if (pe === '') { styleChanged(el, prev, now, lay ? undefined : 0); if (inh && !inhEq(prev, now)) for (const c of el._c) if (c.nodeType === 1) markStyle(c, 1); } else { const b = el[pe === 'before' ? '_bb' : '_ba']; if (!b) { markTree(el); continue; } damageBox(b); if (lay && layoutDiff(prev, now)) markTree(el); else { restBox(b, now); invVis(b); if (scBits(prev) !== scBits(now)) doc._order = true; } damageBox(b); } }
    if (!run) { doc._anims.delete(el); }
  }
}
function scriptAnim(el, frs, o) { const r = { finished: Promise.resolve(), cancel() { }, finish() { }, pause() { }, play() { }, onfinish: null }; void el; void frs; void o; later(() => { if (r.onfinish) r.onfinish(); }); return r; }   // element.animate is not used by the game
