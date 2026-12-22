/* ---- painting onto a 2D context (the host's canvas). Only damaged rectangles are repainted ---- */
const mulM = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const RAD = Math.PI / 180, tf = st => st.transform || st.translate || st.rotate || st.scale;
function matrixOf(b) {   // in global (untransformed) coordinates
  const st = b.st; if (!tf(st) || b.kind === INLINE) return null; const o = st.transformOrigin, ox = b.ax + (o ? rl(o[0], b.w) : b.w / 2), oy = b.ay + (o ? rl(o[1], b.h) : b.h / 2); let m = [1, 0, 0, 1, ox, oy], persp = 0;
  const ap = f => { switch (f[0]) { case 't': m = mulM(m, [1, 0, 0, 1, rl(f[1], b.w), rl(f[2], b.h)]); break; case 's': m = mulM(m, [f[1], 0, 0, f[2], 0, 0]); break; case 'r': { const c = Math.cos(f[1] * RAD), s = Math.sin(f[1] * RAD); m = mulM(m, [c, s, -s, c, 0, 0]); break; } case 'k': m = mulM(m, [1, Math.tan(f[2] * RAD), Math.tan(f[1] * RAD), 1, 0, 0]); break; case 'm': m = mulM(m, f.slice(1)); break; case 'rx': m = mulM(m, [1, 0, 0, Math.cos(f[1] * RAD), 0, 0]); break; case 'ry': m = mulM(m, [Math.cos(f[1] * RAD), 0, 0, 1, 0, 0]); break; case 'p': persp = f[1]; break; } };
  if (st.translate) ap(st.translate); if (st.rotate) ap(st.rotate); if (st.scale) ap(st.scale); if (st.transform) for (const f of st.transform) ap(f); void persp; return mulM(m, [1, 0, 0, 1, -ox, -oy]);
}
const mapRect = (m, r) => { const xs = [], ys = []; for (const [x, y] of [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]]) { xs.push(m[0] * x + m[2] * y + m[4]); ys.push(m[1] * x + m[3] * y + m[5]); } return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const inv = m => { const d = m[0] * m[3] - m[1] * m[2]; if (Math.abs(d) < 1e-9) return null; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };

/* the area a box (with its descendants) can touch, before its own transform */
function visual(b) {
  if (b.vok) return b.vr; const st = b.st; let x = b.ax, y = b.ay, r = x + b.w, q = y + b.h, e = 0;
  if (b.kind === INLINE && b.frags) for (const f of b.frags) { const ox = b.org ? b.org.ax : 0, oy = b.org ? b.org.ay : 0; x = Math.min(x, ox + f.x); r = Math.max(r, ox + f.x + f.w); q = Math.max(q, oy + f.y + f.h); }
  let l = 0, t = 0, R = 0, B = 0; if (st.boxShadow) for (const s of st.boxShadow) if (!s.inset) { const k = s.b * 1.5 + s.sp + 1; l = Math.max(l, k - s.x); R = Math.max(R, k + s.x); t = Math.max(t, k - s.y); B = Math.max(B, k + s.y); } if (st.outlineStyle !== 'none' && st.outlineWidth) e = st.outlineWidth + Math.max(0, st.outlineOffset); let out = [x - Math.max(l, e), y - Math.max(t, e), r + Math.max(R, e), q + Math.max(B, e)];
  const inn = b.scr ? [b.ax + b.bl, b.ay + b.bt, b.ax + b.w - b.br, b.ay + b.h - b.bb] : null; let k = null; const un = v => { k = k ? [Math.min(k[0], v[0]), Math.min(k[1], v[1]), Math.max(k[2], v[2]), Math.max(k[3], v[3])] : v.slice(); };
  if (b.lines) { let sh = 0, big = 0; for (const ln of b.lines) for (const p of ln.p) if (p.k === 't' && p.s) { let g = p.st.fontSize * .35; if (p.st.textShadow) for (const s of p.st.textShadow) g = Math.max(g, s.b * 1.5 + Math.max(Math.abs(s.x), Math.abs(s.y)) + p.st.fontSize * .2); un([b.ax + p.x - g, b.ay + ln.y - g - Math.max(0, big), b.ax + p.x + p.w + g, b.ay + ln.y + ln.h + g]); } void sh; }
  if (b.items) { for (const it of b.items) if (it.k === 'o' && it.b.frags) un(visualT(it.b)); }
  for (const c of b.ch) if (c.kind !== TEXT && c.kind !== BRK && !isAbs(c.st)) un(visualT(c)); else if (c.kind !== TEXT && c.kind !== BRK) { const v = visualT(c); if (inn && c.cb !== b && !within(b, c.cb)) { out = [Math.min(out[0], v[0]), Math.min(out[1], v[1]), Math.max(out[2], v[2]), Math.max(out[3], v[3])]; } else un(v); }
  if (k) { if (inn) k = [Math.max(k[0], inn[0]), Math.max(k[1], inn[1]), Math.min(k[2], inn[2]), Math.min(k[3], inn[3])]; if (k[2] > k[0] && k[3] > k[1]) out = [Math.min(out[0], k[0]), Math.min(out[1], k[1]), Math.max(out[2], k[2]), Math.max(out[3], k[3])]; }
  if (st.filter) { let g = 0; for (const f of st.filter) if (f[0] === 'blur') g += f[1] * 3; else if (f[0] === 'drop-shadow') g += f[3] * 1.5 + Math.max(Math.abs(f[1]), Math.abs(f[2])); out = [out[0] - g, out[1] - g, out[2] + g, out[3] + g]; }
  if (st.clipPath && b.kind !== INLINE) { const c = clipBounds(b); out = [Math.max(out[0], c[0]), Math.max(out[1], c[1]), Math.min(out[2], c[2]), Math.min(out[3], c[3])]; if (out[2] < out[0]) out[2] = out[0]; if (out[3] < out[1]) out[3] = out[1]; }
  b.vr = out; b.vok = true; return out;
}
/* the cached area of b and of everything round it is out of date */
function invVis(b) { b.vok = false; for (let p = b.par; p && p.vok; p = p.par) p.vok = false; }
const visualT = b => { const v = visual(b), m = matrixOf(b); return m ? mapRect(m, v) : v; };
function screenRect(b) { let v = visual(b); for (let p = b; p; p = p.par) { const m = p.anon ? null : matrixOf(p); if (m) v = mapRect(m, v); } return v; }
function clipBounds(b) { const c = b.st.clipPath; if (c.k === 'inset') return [b.ax + rl(c.e[3], b.w), b.ay + rl(c.e[0], b.h), b.ax + b.w - rl(c.e[1], b.w), b.ay + b.h - rl(c.e[2], b.h)]; if (c.k === 'poly') { const xs = c.pts.map(p => b.ax + rl(p[0], b.w)), ys = c.pts.map(p => b.ay + rl(p[1], b.h)); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; } return [b.ax, b.ay, b.ax + b.w, b.ay + b.h]; }

function damageRect(r) {
  if (!(r[2] > r[0] && r[3] > r[1])) return; let x = Math.max(0, Math.floor(r[0]) - 1), y = Math.max(0, Math.floor(r[1]) - 1), a = Math.min(doc._vw, Math.ceil(r[2]) + 1), b = Math.min(doc._vh, Math.ceil(r[3]) + 1); if (a <= x || b <= y) return; const D = doc._damage;
  for (let i = 0; i < D.length; i++) { const d = D[i]; if (x >= d[0] && y >= d[1] && a <= d[2] && b <= d[3]) return; const ux = Math.min(x, d[0]), uy = Math.min(y, d[1]), ua = Math.max(a, d[2]), ub = Math.max(b, d[3]), area = (ua - ux) * (ub - uy), sum = (a - x) * (b - y) + (d[2] - d[0]) * (d[3] - d[1]); if (area <= sum * 1.4 + 12000 || D.length >= 6) { D.splice(i, 1); x = ux; y = uy; a = ua; b = ub; i = -1; } }
  D.push([x, y, a, b]); wake();
}
const hiddenBox = b => { for (let p = b; p; p = p.par) if (p.st.opacity === 0) return true; return b.st.visibility === 'hidden' && !b.ch.length; };
/* not laid out yet = no origin box, unless it is positioned against the page itself (absk: laid out as a positioned box) */
function damageBox(b) { if (!b || !b.org && b.par && !b.absk || hiddenBox(b)) return; if (b.w === undefined) return; damageRect(screenRect(b)); }
const damageEl = el => { if (el._box) damageBox(el._box); wake(); };

/* paint order: stacking contexts hold their layers sorted by z-index */
const makesSC = b => { const s = b.st; return s.opacity < 1 || tf(s) || s.filter || s.clipPath || s.maskLayers || s.mixBlendMode !== 'normal' || s.position === 'fixed' || s.position === 'sticky' || s.isolation === 'isolate' || (s.zIndex !== 'auto' && (s.position !== 'static' || (b.par && (b.par.kind === FLEX || b.par.kind === GRID)))) || (s.willChange !== 'auto' && /transform|opacity/.test(s.willChange)); };
function order() { doc._order = false; const go = (b, sc) => { for (const c of b.ch) { if (c.kind === TEXT || c.kind === BRK) continue; const S = c.anon ? false : makesSC(c), lay = S || (!c.anon && c.st.position !== 'static'); c.layer = lay; c.sc = null; if (lay) { const z = c.st.zIndex === 'auto' || (c.st.position === 'static' && !(b.kind === FLEX || b.kind === GRID)) ? 0 : c.st.zIndex; sc.l.push({ b: c, z }); } if (S) { const n = c.sc = { b: c, l: [] }; go(c, n); fin(n); } else go(c, sc); } }, fin = n => { n.l.forEach((e, i) => { e.i = i; }); n.l.sort((a, b) => a.z - b.z || a.i - b.i); }; const r = doc._rootBox, n = r.sc = { b: r, l: [] }; go(r, n); fin(n); }

let PS = 1, SN = 1; const sn = v => Math.round(v * SN) / SN;   // snap to device pixels (NVUI.snapCss: to CSS pixels, as Chromium does while it only emulates a phone's pixel ratio)
let g = null, cull = null, alpha = 1, curM = [1, 0, 0, 1, 0, 0];
const pushM = m => { const o = curM; curM = mulM(curM, m); return o; }, popM = o => { curM = o; }, curScale = () => Math.sqrt(Math.abs(curM[0] * curM[3] - curM[1] * curM[2])) || 1;
const caps = { shadow: true, filter: true, spacing: true };
const vis = r => r[2] > cull[0] && r[0] < cull[2] && r[3] > cull[1] && r[1] < cull[3];
const pool = [], used = []; const round64 = v => Math.ceil(Math.max(1, v) / 64) * 64;
function layerCanvas(w, h) { let k = pool.findIndex(c => c.width >= w && c.height >= h && c.width * c.height <= (w * h + 65536) * 4), c; if (k >= 0) c = pool.splice(k, 1)[0]; else if (g && g.nv) { const n = host.createCanvas(round64(w), round64(h)), r = new Rec(n); c = { width: n.width, height: n.height, _c: n, getContext: () => r }; } else c = host.createCanvas(round64(w), round64(h)); return c; }
const freeCanvas = c => { if (c._c) used.push(c); else pool.push(c); };
/* a convex clip-path is cut out of the shapes themselves instead of using a clip mask (cheap on every canvas) */
let poly = null, rshape = null;
const convex = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(z) < 1e-6) continue; if (s && Math.sign(z) !== s) return 0; s = Math.sign(z); } return s; };
function cut(P1, Q) { let out = Q; for (let i = 0; i < P1.length && out.length; i++) { const a = P1[i], b = P1[(i + 1) % P1.length], ex = b[0] - a[0], ey = b[1] - a[1], sd = q => ex * (q[1] - a[1]) - ey * (q[0] - a[0]), src = out; out = []; for (let k = 0; k < src.length; k++) { const p = src[k], q = src[(k + 1) % src.length], u = sd(p), v = sd(q); if (u >= -1e-6) out.push(p); if ((u > 1e-6 && v < -1e-6) || (u < -1e-6 && v > 1e-6)) { const t = u / (u - v); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } } return out; }
const polyHas = (x, y, w, h) => { for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1]; if (ex * (y - a[1]) - ey * (x - a[0]) < -1e-3 || ex * (y - a[1]) - ey * (x + w - a[0]) < -1e-3 || ex * (y + h - a[1]) - ey * (x - a[0]) < -1e-3 || ex * (y + h - a[1]) - ey * (x + w - a[0]) < -1e-3) return false; } return true; };
const trace = q => { q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); };
function rectFill(x, y, w, h) { if (rshape) { g.beginPath(); rrect(...rshape); g.fill(); return; } if (!poly || polyHas(x, y, w, h)) { g.fillRect(x, y, w, h); return; } const q = cut(poly, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]); if (q.length > 2) { g.beginPath(); trace(q); g.fill(); } }
function pathRect(x, y, w, h) { if (!poly || polyHas(x, y, w, h)) { g.rect(x, y, w, h); return; } const q = cut(poly, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]); if (q.length > 2) trace(q); }
function paintFrame(ctx) {   // -> number of repainted pixels
  if (doc._order) order(); const D = doc._damage; doc._damage = []; if (!D.length || !doc._rootBox) return 0; let px = 0; doc._ops = 0;
  const S = PS = NVUI.dpr / NVUI.lz; SN = NVUI.snapCss ? 1 : PS; for (const r of D) { const x = Math.floor(r[0] * S), y = Math.floor(r[1] * S), w = Math.ceil(r[2] * S) - x, h = Math.ceil(r[3] * S) - y; px += w * h; g = ctx; alpha = 1; curM = [S, 0, 0, S, 0, 0]; cull = [x / S, y / S, (x + w) / S, (y + h) / S]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.clearRect(x, y, w, h); if (S !== 1) g.scale(S, S); poly = null; paintSC(doc._rootBox); g.restore(); } if (ctx.nv) { ctx.end(); while (used.length) pool.push(used.pop()); } return px;
}
function paintSC(b) {   // a stacking context: effects, then background, negative layers, flow, layers
  const st = b.st; if (st.opacity === 0) return; const m = matrixOf(b); let C = cull, Z = null; const P0 = poly; if (m) { const v = visualT(b); if (!vis(v)) return; const i = inv(m); if (!i) return; g.save(); g.transform(m[0], m[1], m[2], m[3], m[4], m[5]); Z = pushM(m); cull = mapRect(i, cull); if (poly) { poly = poly.map(p => [i[0] * p[0] + i[2] * p[1] + i[4], i[1] * p[0] + i[3] * p[1] + i[5]]); if (convex(poly) < 0) poly.reverse(); } } else if (!vis(visual(b))) return;
  let cp = st.clipPath, bx = null; if (cp && cp.k === 'poly') { let q = cp.pts.map(p => [b.ax + rl(p[0], b.w), b.ay + rl(p[1], b.h)]); const s = convex(q); if (s) { if (s < 0) q.reverse(); poly = poly ? cut(poly, q) : q; cp = null; if (poly.length < 3) { poly = P0; if (m) { popM(Z); g.restore(); } cull = C; return; } bx = clipBounds(b); } } if (cp) { g.save(); clipShape(b, cp); } else if (bx) { g.save(); g.beginPath(); g.rect(bx[0], bx[1], bx[2] - bx[0], bx[3] - bx[1]); g.clip(); }   /* boxes are cut to the polygon, text only to its bounds */
  const eff = (st.filter && (!g.nv || st.filter.some(f => f[0] === 'blur'))) || st.maskLayers || st.mixBlendMode !== 'normal', A = alpha; if (eff || (st.opacity < 1 && !flat(b))) group(b, () => inner(b)); else { alpha *= st.opacity; if (g.nv && st.filter) boxGlow(b, st.filter); inner(b); alpha = A; }
  if (cp || bx) g.restore(); if (m) { popM(Z); g.restore(); } cull = C; poly = P0;
}
function inner(b) { const L = b.sc ? b.sc.l : EMPTY; let i = 0; decorate(b); for (; i < L.length && L[i].z < 0; i++) layerAt(L[i].b, b); flow(b); for (; i < L.length; i++) layerAt(L[i].b, b); }
function layerAt(c, scb) {   // a layer painted from its stacking context: apply the clips between the two
  const chain = []; for (let k = c.clip; k && k !== scb.clip; k = k.p) chain.push(k.b); const n = chain.length; const C = cull; if (n) { g.save(); for (let i = n - 1; i >= 0; i--) clipBox(chain[i]); }
  if (c.sc) paintSC(c); else { decorate(c); flow(c); } if (n) g.restore(); cull = C;
}
function flat(b) {   // may the opacity simply be multiplied into the parts? yes when nothing in the subtree overlaps
  if (NVUI.flattenOpacity) return true; let paints = 0; const go = c => { if (c.kind === TEXT || c.kind === BRK) return; const s = c.st; if (s.backgroundColor.a > 0 || s.backgroundLayers || s.boxShadow || (c.bt + c.br + c.bb + c.bl > 0) || c.kind === REPL) paints += 1; if (c.lines && c.lines.some(l => l.p.some(p => p.k === 't' && p.s))) paints += paints ? 1 : .5; for (const k of c.ch) if (paints < 2) go(k); }; go(b); return paints < 2;
}
function clipBox(b) { const x = b.ax + b.bl, y = b.ay + b.bt, w = b.w - b.bl - b.br, h = b.h - b.bt - b.bb; g.beginPath(); const r = g.nv ? null : radii(b, true); if (r) rrect(x, y, w, h, r); else { const X = sn(x), Y = sn(y); g.rect(X, Y, sn(x + w) - X, sn(y + h) - Y); } g.clip(); cull = [Math.max(cull[0], x), Math.max(cull[1], y), Math.min(cull[2], x + w), Math.min(cull[3], y + h)]; }
function flow(b) {   // everything in normal flow inside b that is not a layer
  const C = cull; if (b.scr) { if (!(b.st.overflowX === 'visible')) { g.save(); clipBox(b); } }
  if (b.kind === REPL) { if (b.st.visibility === 'visible') replaced(b); if (b.scr) g.restore(); cull = C; return; }
  if (b.lines) inlineContent(b); else for (const c of b.ch) if (c.kind !== TEXT && c.kind !== BRK && !c.layer && vis(visual(c))) { decorate(c); flow(c); }
  if (b.scr) g.restore(); cull = C; if (b.st.display === 'list-item' && b.st.listStyleType !== 'none' && b.lines && b.lines[0]) marker(b);
}
function inlineContent(b) {
  for (const l of b.lines) for (const p of l.p) if (p.k === 'o' && !p.b.layer) { const c = p.b; if (c.frags) for (const f of c.frags) if (!f.done) decoFrag(c, f, b); }
  for (const l of b.lines) { const y = b.ay + l.y; if (y + l.h * 1.5 < cull[1] - 40 || y - l.h * .5 > cull[3] + 40) continue; for (const p of l.p) { if (p.k === 't') { if (p.s && !(p.c.par !== b && layered(p.c.par, b))) text(p, b, l); } else if (p.k === 'a' && !p.b.layer) { decorate(p.b); flow(p.b); } } }
  if (b.items) for (const it of b.items) if (it.k === 'b' && !it.b.layer) { decorate(it.b); flow(it.b); }
}
const layered = (c, b) => { for (; c && c !== b; c = c.par) if (c.layer) return true; return false; };
function inlineLayer(c) { let b = c.org; if (!b) return; if (c.frags) for (const f of c.frags) decoFrag(c, f, b); if (b.lines) for (const l of b.lines) for (const p of l.p) { if (p.k === 't' && p.s) { let q = p.c.par, on = false; for (; q && q !== b; q = q.par) if (q === c) { on = true; break; } else if (q.layer) break; if (on) text(p, b, l); } else if (p.k === 'a' && !p.b.layer && within(c, p.b.par)) { decorate(p.b); flow(p.b); } } }

/* ---- shapes ---- */
function radii(b, inner) { const s = b.st, a = s.borderTopLeftRadius, c = s.borderTopRightRadius, d = s.borderBottomRightRadius, e = s.borderBottomLeftRadius; if (!a && !c && !d && !e) return null; const R = v => Array.isArray(v) ? [rl(v[0], b.w), rl(v[1], b.h)] : [rl(v, b.w), rl(v, b.h)]; const r = [R(a), R(c), R(d), R(e)]; let k = 1; k = Math.min(k, b.w / Math.max(1e-6, r[0][0] + r[1][0]), b.w / Math.max(1e-6, r[3][0] + r[2][0]), b.h / Math.max(1e-6, r[0][1] + r[3][1]), b.h / Math.max(1e-6, r[1][1] + r[2][1])); const i = inner ? [[b.bl, b.bt], [b.br, b.bt], [b.br, b.bb], [b.bl, b.bb]] : [[0, 0], [0, 0], [0, 0], [0, 0]]; return r.map((v, n) => [Math.max(0, v[0] * k - i[n][0]), Math.max(0, v[1] * k - i[n][1])]); }
const KP = .5522847498;
function rrect(x, y, w, h, r) { const [a, b, c, d] = r; g.moveTo(x + a[0], y); g.lineTo(x + w - b[0], y); if (b[0]) g.bezierCurveTo(x + w - b[0] * (1 - KP), y, x + w, y + b[1] * (1 - KP), x + w, y + b[1]); g.lineTo(x + w, y + h - c[1]); if (c[0]) g.bezierCurveTo(x + w, y + h - c[1] * (1 - KP), x + w - c[0] * (1 - KP), y + h, x + w - c[0], y + h); g.lineTo(x + d[0], y + h); if (d[0]) g.bezierCurveTo(x + d[0] * (1 - KP), y + h, x, y + h - d[1] * (1 - KP), x, y + h - d[1]); g.lineTo(x, y + a[1]); if (a[0]) g.bezierCurveTo(x, y + a[1] * (1 - KP), x + a[0] * (1 - KP), y, x + a[0], y); g.closePath(); }
function clipShape(b, c) { g.beginPath(); if (c.k === 'poly') c.pts.forEach((p, i) => { const x = b.ax + rl(p[0], b.w), y = b.ay + rl(p[1], b.h); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); else if (c.k === 'inset') { const q = clipBounds(b); g.rect(q[0], q[1], Math.max(0, q[2] - q[0]), Math.max(0, q[3] - q[1])); } else { const r = rl(c.r, Math.min(b.w, b.h)); g.arc(b.ax + rl(c.at[0], b.w), b.ay + rl(c.at[1], b.h), r, 0, 6.283185); } g.closePath(); g.clip(); }
const setA = c => { const a = c.a * alpha; return a; };
function fill(c) { g.globalAlpha = alpha; g.fillStyle = c.s; doc._ops++; }

function decorate(b) {
  if (b.kind === INLINE) { if (b.layer) inlineLayer(b); return; } if (NVUI.overlay && b.el && !b.ps && (b.el._t === 'html' || b.el._t === 'body')) return; /* the 3D view is behind */ if (b.st.visibility !== 'visible' || b.w <= 0 && !b.st.boxShadow && !b.bt) return; const r = visual(b); if (!vis([r[0], r[1], r[2], r[3]])) return; deco(b, b.ax, b.ay, b.w, b.h, b.st, true, true);
}
function decoFrag(b, f, blk) { if (b.st.visibility !== 'visible') return; const x = blk.ax + f.x, y = blk.ay + f.y; if (!vis([x - 60, y - 60, x + f.w + 60, y + f.h + 60])) return; const w0 = b.w, h0 = b.h; b.w = f.w; b.h = f.h; deco(b, x, y, f.w, f.h, b.st, f.first, f.last); b.w = w0; b.h = h0; }
function deco(b, ax, ay, w, h, st, first, last) {
  const x = sn(ax), y = sn(ay), W = sn(ax + w) - x, H = sn(ay + h) - y, bt = b.bt, bb = b.bb, bl = first ? b.bl : 0, br = last ? b.br : 0; const r = radii(b);
  const path = () => { g.beginPath(); if (r) rrect(x, y, W, H, r); else g.rect(x, y, W, H); };
  if (st.boxShadow && !(st.clipPath && st.clipPath.k === 'poly')) for (let i = st.boxShadow.length - 1; i >= 0; i--) if (!st.boxShadow[i].inset) outerShadow(st.boxShadow[i], x, y, W, H, r);
  if (st.backgroundColor.a > 0 && W > 0 && H > 0) { fill(st.backgroundColor); if (r) { path(); g.fill(); } else rectFill(x, y, W, H); }
  if (st.backgroundLayers && W > 0 && H > 0) { const nv = g.nv && r, need = r && !nv; if (need) { g.save(); path(); g.clip(); } for (let i = st.backgroundLayers.length - 1; i >= 0; i--) { if (nv && st.backgroundLayers[i].size === 'auto' && !st.backgroundLayers[i].img.rep) rshape = [x, y, W, H, r]; bgPaint(st.backgroundLayers[i], b, x, y, W, H, [bt, br, bb, bl], st); rshape = null; } if (need) g.restore(); }
  if (st.boxShadow) for (let i = st.boxShadow.length - 1; i >= 0; i--) if (st.boxShadow[i].inset) insetShadow(st.boxShadow[i], x + bl, y + bt, W - bl - br, H - bt - bb, r && radii(b, true));
  if (bt || br || bb || bl) borders(st, x, y, W, H, bt, br, bb, bl, r, r && radii(b, true));
  if (st.outlineStyle !== 'none' && st.outlineWidth > 0) { const o = st.outlineOffset, k = st.outlineWidth, c = st.outlineColor || st.color; if (c.a > 0) { fill(c); frame(x - o - k, y - o - k, W + 2 * (o + k), H + 2 * (o + k), k, k, k, k); } }
}
function frame(x, y, w, h, t, r, b, l) { if (t) rectFill(x, y, w, t); if (b) rectFill(x, y + h - b, w, b); if (l) rectFill(x, y + t, l, h - t - b); if (r) rectFill(x + w - r, y + t, r, h - t - b); }
function borders(st, x, y, w, h, t, r, b, l, rad, irad) {
  const ct = st.borderTopColor || st.color, cr = st.borderRightColor || st.color, cb = st.borderBottomColor || st.color, cl = st.borderLeftColor || st.color, S = [st.borderTopStyle, st.borderRightStyle, st.borderBottomStyle, st.borderLeftStyle], all = (!t || !r || ct.s === cr.s) && (!r || !b || cr.s === cb.s) && (!b || !l || cb.s === cl.s) && (!l || !t || cl.s === ct.s), one = t ? ct : r ? cr : b ? cb : cl, plain = S.every((k, i) => ![t, r, b, l][i] || k === 'solid' || k === 'inset' || k === 'outset');
  if (rad) { if (all && one.a > 0 && t + r + b + l > 0) { fill(one); g.beginPath(); rrect(x, y, w, h, rad); rrect(x + l, y + t, Math.max(0, w - l - r), Math.max(0, h - t - b), irad); if (t && r && b && l || !t || !r || !b || !l) g.fill('evenodd'); } else { const side = (c, k, pts) => { if (!k || c.a <= 0) return; g.save(); g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.clip(); fill(c); g.beginPath(); rrect(x, y, w, h, rad); rrect(x + l, y + t, Math.max(0, w - l - r), Math.max(0, h - t - b), irad); g.fill('evenodd'); g.restore(); }; const mx = x + w / 2, my = y + h / 2; side(ct, t, [[x, y], [x + w, y], [mx, my]]); side(cr, r, [[x + w, y], [x + w, y + h], [mx, my]]); side(cb, b, [[x, y + h], [x + w, y + h], [mx, my]]); side(cl, l, [[x, y], [x, y + h], [mx, my]]); } return; }
  if (all && plain) { if (one.a > 0) { fill(one); frame(x, y, w, h, t, r, b, l); } return; }
  const side = (c, k, st1, X, Y, W, H, horiz, trap) => { if (!k || c.a <= 0) return; fill(c); if (st1 === 'dashed' || st1 === 'dotted') { const d = st1 === 'dotted' ? k : Math.max(k * 2, 3 * NVUI.lz), len2 = horiz ? W : H, n = Math.max(1, Math.round((len2 / d - 1) / 2)), gap = (len2 - d * (n + 1)) / Math.max(1, n); for (let i = 0; i <= n; i++) { const o = i * (d + gap); if (horiz) g.fillRect(X + o, Y, d, H); else g.fillRect(X, Y + o, W, d); } } else if (trap) { g.beginPath(); trap.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); } else g.fillRect(X, Y, W, H); };
  const mit = (a, k) => a && k; side(ct, t, S[0], x, y, w, t, true, mit(t, l || r) ? [[x, y], [x + w, y], [x + w - r, y + t], [x + l, y + t]] : null); side(cb, b, S[2], x, y + h - b, w, b, true, mit(b, l || r) ? [[x, y + h], [x + w, y + h], [x + w - r, y + h - b], [x + l, y + h - b]] : null); side(cl, l, S[3], x, y, l, h, false, mit(l, t || b) ? [[x, y], [x + l, y + t], [x + l, y + h - b], [x, y + h]] : null); side(cr, r, S[1], x + w - r, y, r, h, false, mit(r, t || b) ? [[x + w, y], [x + w - r, y + t], [x + w - r, y + h - b], [x + w, y + h]] : null);
}
const FAR = 20000;
function outerShadow(s, x, y, w, h, r) {
  const X = x + s.x - s.sp, Y = y + s.y - s.sp, W = w + 2 * s.sp, H = h + 2 * s.sp; if (W <= 0 || H <= 0 || !vis([X - s.b * 1.5 - 1, Y - s.b * 1.5 - 1, X + W + s.b * 1.5 + 1, Y + H + s.b * 1.5 + 1])) return; doc._ops++; if (g.nv) { g.globalAlpha = alpha; g.shadow(X, Y, W, H, r ? r[0][0] + s.sp : 0, Math.max(.5, s.b * 1.55), s.c, x, y, w, h, r ? r[0][0] : 0); return; }
  g.save(); if (w > 0 && h > 0) { g.beginPath(); g.rect(X - s.b * 2 - 10, Y - s.b * 2 - 10, W + s.b * 4 + 20 + Math.abs(s.x), H + s.b * 4 + 20 + Math.abs(s.y)); if (r) rrect(x, y, w, h, r); else g.rect(x, y, w, h); g.clip('evenodd'); } const rr = r && r.map(v => [Math.max(0, v[0] ? v[0] + s.sp : 0), Math.max(0, v[1] ? v[1] + s.sp : 0)]);
  if (s.b > 0 && !caps.shadow) { blurRect(s.c, X, Y, W, H, rr ? rr[0][0] : 0, s.b, false); g.restore(); return; }
  g.globalAlpha = alpha; let dx = 0, dy = 0; if (s.b > 0) { [dx, dy] = caster(s.c, s.b); } else g.fillStyle = s.c.s; g.beginPath(); if (rr) rrect(X - dx, Y - dy, W, H, rr); else g.rect(X - dx, Y - dy, W, H); g.fill(); g.restore();
}
/* canvas shadows ignore the transform: the caster is parked FAR device pixels to the left, which is (dx, dy) in local units */
function caster(c, blur) { g.shadowColor = c.s; g.shadowBlur = blur * curScale(); g.shadowOffsetX = FAR; g.shadowOffsetY = 0; g.fillStyle = '#000'; const d = curM[0] * curM[3] - curM[1] * curM[2] || 1; return [curM[3] / d * FAR, -curM[1] / d * FAR]; }
function insetShadow(s, x, y, w, h, r) {
  if (w <= 0 || h <= 0 || !vis([x, y, x + w, y + h])) return; doc._ops++; if (g.nv) { g.globalAlpha = alpha; g.inset(x, y, w, h, r ? r[0][0] : 0, x + s.x + s.sp, y + s.y + s.sp, w - 2 * s.sp, h - 2 * s.sp, Math.max(.5, s.b * 1.55), s.c); return; } g.save(); g.beginPath(); if (r) rrect(x, y, w, h, r); else g.rect(x, y, w, h); g.clip(); const X = x + s.x + s.sp, Y = y + s.y + s.sp, W = Math.max(0, w - 2 * s.sp), H = Math.max(0, h - 2 * s.sp), M = s.b * 2 + 50 + Math.abs(s.x) + Math.abs(s.y);
  if (s.b > 0 && !caps.shadow) { blurRect(s.c, X, Y, W, H, r ? r[0][0] : 0, s.b, true, [x, y, w, h]); g.restore(); return; }
  g.globalAlpha = alpha; let dx = 0, dy = 0; if (s.b > 0) { [dx, dy] = caster(s.c, s.b); } else g.fillStyle = s.c.s; g.beginPath(); g.rect(x - M - dx, y - M - dy, w + 2 * M, h + 2 * M); if (W > 0 && H > 0) { if (r) rrect(X - dx, Y - dy, W, H, r.map(v => [Math.max(0, v[0] - s.sp), Math.max(0, v[1] - s.sp)])); else g.rect(X - dx, Y - dy, W, H); } g.fill('evenodd'); g.restore();
}

/* ---- backgrounds ---- */
function bgPaint(l, b, x, y, w, h, bd, st) {
  let px = x + bd[3], py = y + bd[0], pw = w - bd[1] - bd[3], ph = h - bd[0] - bd[2]; if (l.origin === 'border-box') { px = x; py = y; pw = w; ph = h; } const cur = st.color; let cx = x, cy = y, cw = w, ch = h; if (l.clip === 'padding-box') { cx = x + bd[3]; cy = y + bd[0]; cw = w - bd[1] - bd[3]; ch = h - bd[0] - bd[2]; }
  let tw = pw, th = ph; const im = l.img; let src = null; if (im.k === 'url') { src = bgImage(im.url); if (!src) return; tw = src.width * b.z; th = src.height * b.z; }
  if (l.size === 'cover' || l.size === 'contain') { const k = src ? (l.size === 'cover' ? Math.max : Math.min)(pw / tw, ph / th) : 1; if (src) { tw *= k; th *= k; } } else if (l.size !== 'auto') { const rw = tw, rh = th; tw = l.size[0] === 'auto' ? NaN : rl(l.size[0], pw); th = l.size[1] === 'auto' ? NaN : rl(l.size[1], ph); if (tw !== tw) tw = src && th === th ? rw * th / rh : rw; if (th !== th) th = src ? rh * tw / rw : rh; }
  if (tw <= 0 || th <= 0) return; let ox = px, oy = py; if (l.pos) { ox = px + rl(l.pos[0], pw - tw) - (isPct(l.pos[0]) ? 0 : 0); oy = py + rl(l.pos[1], ph - th); }
  const rx = l.rep[0] !== 'no-repeat', ry = l.rep[1] !== 'no-repeat'; void cur;
  const X0 = Math.max(cx, cull[0]), Y0 = Math.max(cy, cull[1]), X1 = Math.min(cx + cw, cull[2]), Y1 = Math.min(cy + ch, cull[3]); if (X1 <= X0 || Y1 <= Y0) return;
  let i0 = 0, i1 = 0, j0 = 0, j1 = 0; if (rx) { i0 = Math.floor((X0 - ox) / tw); i1 = Math.ceil((X1 - ox) / tw) - 1; } if (ry) { j0 = Math.floor((Y0 - oy) / th); j1 = Math.ceil((Y1 - oy) / th) - 1; } if ((i1 - i0 + 1) * (j1 - j0 + 1) > 4000) return;
  const single = ox <= cx + .01 && oy <= cy + .01 && ox + tw >= cx + cw - .01 && oy + th >= cy + ch - .01; const R0 = rshape, round1 = !single && !src && R0 && i0 <= 0 && i1 >= 0 && j0 <= 0 && j1 >= 0 && tw > cw * .8 && th > ch * .8; if (single || round1) { i0 = i1 = j0 = j1 = 0; } else if (R0 && i1 - i0 + j1 - j0 > 0) rshape = null;   /* a rounded box is filled as one shape: one tile (only the border shows its repeats), or square tiles */
  if (im.k === 'linear' && !src && !single && im.stops.every(s => s.c && s.c.s === im.stops[0].c.s)) { fill(im.stops[0].c); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = Math.max(cx, ox + i * tw), q = Math.max(cy, oy + j * th); rectFill(a, q, Math.min(cx + cw, ox + (i + 1) * tw) - a, Math.min(cy + ch, oy + (j + 1) * th) - q); } rshape = R0; return; }
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const tx = ox + i * tw, ty = oy + j * th, a = Math.max(cx, tx), c = Math.max(cy, ty), e = Math.min(cx + cw, tx + tw), f = Math.min(cy + ch, ty + th); if (e <= a || f <= c) continue; if (src) { g.globalAlpha = alpha; g.drawImage(src, (a - tx) / tw * src.width, (c - ty) / th * src.height, (e - a) / tw * src.width, (f - c) / th * src.height, a, c, e - a, f - c); } else gradFill(im, tx, ty, tw, th, a, c, e - a, f - c, b.z); }
  rshape = R0;
}
const bgImgs = new Map(); function bgImage(u) { const e = bgImgs.get(u); if (e) return e.im; const o = { im: null }; bgImgs.set(u, o); host.loadImage(u).then(im => { o.im = im; doc._damage.push([0, 0, doc._vw, doc._vh]); wake(); }, () => { }); return null; }
function resolveStops(im, len1) {   // -> [[position 0..1 along len1, colour]], monotonous
  const s = im.stops.filter(q => q.c), n = s.length, p = s.map(q => q.p === null ? NaN : rl(q.p, len1) / (len1 || 1)); if (!n) return []; if (p[0] !== p[0]) p[0] = 0; if (p[n - 1] !== p[n - 1]) p[n - 1] = 1; let m = p[0]; for (let i = 1; i < n; i++) if (p[i] === p[i]) { p[i] = Math.max(p[i], m); m = p[i]; } for (let i = 1; i < n; i++) if (p[i] !== p[i]) { let j = i; while (p[j] !== p[j]) j++; for (let k = i; k < j; k++) p[k] = p[i - 1] + (p[j] - p[i - 1]) * (k - i + 1) / (j - i + 1); } return s.map((q, i) => [p[i], q.c]);
}
function premul(s) {   // CSS interpolates premultiplied colours, canvas gradients do not: add stops where it matters
  const out = []; for (let i = 0; i < s.length; i++) { const a = s[i], b = s[i + 1]; if (a[1].a === 0) { const p = s[i - 1], q = s[i + 1]; if (p && p[1].a > 0) out.push([a[0], mkC(p[1].r, p[1].g, p[1].b, 0)]); if (q && q[1].a > 0) out.push([a[0], mkC(q[1].r, q[1].g, q[1].b, 0)]); if ((!p || !p[1].a) && (!q || !q[1].a)) out.push(a); } else out.push(a); if (b && a[1].a > 0 && b[1].a > 0 && Math.abs(a[1].a - b[1].a) > .05 && (a[1].r !== b[1].r || a[1].g !== b[1].g || a[1].b !== b[1].b) && b[0] > a[0]) for (const t of [.25, .5, .75]) out.push([a[0] + (b[0] - a[0]) * t, lerpC(a[1], b[1], t)]); } return out;
}
const addStops = (gr, s) => { let last = 0; if (gr.nv) { for (const [p, c] of s) { last = Math.max(last, Math.min(1, p)); gr.s.push([last, c]); } return; } for (const [p, c] of premul(s)) { const q = Math.max(last, Math.min(1, p)); gr.addColorStop(q, c.s); last = q; } };
function clampStops(s) {   // stops outside 0..1 cannot be given to a canvas gradient
  if (s.length < 2 || (s[0][0] >= 0 && s[s.length - 1][0] <= 1)) return s; const at = t => { if (t <= s[0][0]) return s[0][1]; for (let i = 1; i < s.length; i++) if (t <= s[i][0]) { const w = s[i][0] - s[i - 1][0]; return w > 0 ? lerpC(s[i - 1][1], s[i][1], (t - s[i - 1][0]) / w) : s[i][1]; } return s[s.length - 1][1]; }; return [[0, at(0)], ...s.filter(x => x[0] > 0 && x[0] < 1), [1, at(1)]];
}
/* a striped background over a large area (the scan lines) is drawn once into a bitmap and copied from then on */
function stripes(im, tx, ty, tw, th, x, y, w, h) {
  if (g.nv || !im.rep || im.k !== 'linear' || tw * th < 90000 || Math.abs(curM[1]) + Math.abs(curM[2]) > 1e-6 || curM[0] !== PS) return false; const W = Math.ceil(tw * PS), H = Math.ceil(th * PS); if (W * H > 6e6) return false; let c = im._bmp;
  if (!c || c.width !== W || c.height !== H) { c = im._bmp = host.createCanvas(W, H); const G = g, A = alpha, C = cull, M = curM, k = c.getContext('2d'); g = k; alpha = 1; curM = [PS, 0, 0, PS, 0, 0]; k.save(); k.scale(PS, PS); im._raw = true; gradFill(im, 0, 0, tw, th, 0, 0, tw, th); im._raw = false; k.restore(); g = G; alpha = A; cull = C; curM = M; }
  const a = Math.max(x, cull[0]), b = Math.max(y, cull[1]), r = Math.min(x + w, cull[2]), q = Math.min(y + h, cull[3]); if (r <= a || q <= b) return true; g.globalAlpha = alpha; doc._ops++; g.drawImage(c, (a - tx) * PS, (b - ty) * PS, (r - a) * PS, (q - b) * PS, a, b, r - a, q - b); return true;
}
function gradFill(im, tx, ty, tw, th, x, y, w, h) {   // the gradient image of box t, drawn inside x y w h
  if (!im._raw && stripes(im, tx, ty, tw, th, x, y, w, h)) return;
  g.globalAlpha = alpha; doc._ops++;
  if (im.k === 'linear') {
    let ang = im.ang; if (im.corner) { ang = Math.atan2(im.to[1] < 0 ? 1 : -1, im.to[0] > 0 ? 1 : -1); const a = Math.atan2(th, tw); ang = im.to[0] > 0 ? (im.to[1] < 0 ? a : 180 * RAD - a) : (im.to[1] < 0 ? -a : 180 * RAD + a); ang = im.to[0] > 0 ? (im.to[1] < 0 ? Math.atan(th / tw) : Math.PI - Math.atan(th / tw)) : (im.to[1] < 0 ? -Math.atan(th / tw) : Math.PI + Math.atan(th / tw)); } else ang *= RAD;
    const sx = Math.sin(ang), sy = -Math.cos(ang), ln = Math.abs(tw * sx) + Math.abs(th * sy), mx = tx + tw / 2, my = ty + th / 2, s = resolveStops(im, ln); if (!s.length) return; if (s.length === 1) { g.fillStyle = s[0][1].s; rectFill(x, y, w, h); return; }
    if (im.rep) { repLinear(s, ln, sx, sy, mx, my, x, y, w, h); return; }
    const q = clampStops(s); if (hard(q) && (Math.abs(sx) < 1e-6 || Math.abs(sy) < 1e-6)) { for (let i = 0; i < q.length - 1; i++) { if (q[i + 1][0] <= q[i][0]) continue; band(q[i][1], q[i][0] * ln, q[i + 1][0] * ln, ln, sx, sy, mx, my, x, y, w, h); } const a = q[0], z = q[q.length - 1]; if (a[0] > 0) band(a[1], 0, a[0] * ln, ln, sx, sy, mx, my, x, y, w, h); if (z[0] < 1) band(z[1], z[0] * ln, ln, ln, sx, sy, mx, my, x, y, w, h); return; }
    const gr = g.createLinearGradient(mx - sx * ln / 2, my - sy * ln / 2, mx + sx * ln / 2, my + sy * ln / 2); addStops(gr, q); g.fillStyle = gr; rectFill(x, y, w, h);
  } else if (im.k === 'radial') {
    const cx = rl(im.at[0], tw), cy = rl(im.at[1], th); let rx, ry; const dx = [cx, tw - cx], dy = [cy, th - cy], far = /farthest/.test(im.size), F = far ? Math.max : Math.min;
    if (Array.isArray(im.size)) { rx = rl(im.size[0], tw); ry = im.size[1] !== undefined ? rl(im.size[1], th) : rx; } else if (im.shape === 'circle') { if (/side/.test(im.size)) rx = ry = F(...dx, ...dy); else { const d = []; for (const a of dx) for (const c of dy) d.push(Math.hypot(a, c)); rx = ry = F(...d); } } else { rx = F(...dx); ry = F(...dy); if (/corner/.test(im.size)) { rx *= Math.SQRT2; ry *= Math.SQRT2; } }
    let s = resolveStops(im, rx); if (rx <= 0 || ry <= 0) { g.fillStyle = s[s.length - 1][1].s; g.fillRect(x, y, w, h); return; } if (im.rep) { const span = s[s.length - 1][0] - s[0][0], o = [], mxr = 1; if (span > 0) for (let k = Math.floor(-s[0][0] / span); k * span < mxr; k++) for (const q of s) o.push([q[0] + k * span, q[1]]); s = o; } let R = 1; if (s.length && s[s.length - 1][0] > 1) { R = s[s.length - 1][0]; s = s.map(q => [q[0] / R, q[1]]); } const X = tx + cx, Y = ty + cy;
    g.save(); g.translate(X, Y); g.scale(1, ry / rx); const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx * R); addStops(gr, clampStops(s)); g.fillStyle = gr; const P0 = poly, R0 = rshape, k = rx / ry; if (poly) poly = poly.map(p => [p[0] - X, (p[1] - Y) * k]); if (R0 && Math.abs(k - 1) < .01) rshape = [R0[0] - X, R0[1] - Y, R0[2], R0[3], R0[4]]; else rshape = null; rectFill(x - X, (y - Y) * k, w, h * k); poly = P0; rshape = R0; g.restore();
  } else conic(im, tx, ty, tw, th, x, y, w, h);
}
const hard = s => { for (let i = 1; i < s.length; i++) if (s[i][0] > s[i - 1][0] + 1e-9 && s[i][1].s !== s[i - 1][1].s) return false; return true; };
function band(c, a, b, ln, sx, sy, mx, my, x, y, w, h) { if (c.a <= 0) return; fill(c); if (Math.abs(sx) < 1e-6) { const p = my - sy * ln / 2 + sy * a, q = my - sy * ln / 2 + sy * b, t = Math.max(y, Math.min(p, q)), e = Math.min(y + h, Math.max(p, q)); if (e > t) rectFill(x, t, w, e - t); } else { const p = mx - sx * ln / 2 + sx * a, q = mx - sx * ln / 2 + sx * b, t = Math.max(x, Math.min(p, q)), e = Math.min(x + w, Math.max(p, q)); if (e > t) rectFill(t, y, e - t, h); } }
function repLinear(s, ln, sx, sy, mx, my, x, y, w, h) {
  const a0 = s[0][0] * ln, per = (s[s.length - 1][0] - s[0][0]) * ln; if (per <= 0) return; const px = mx - sx * ln / 2, py = my - sy * ln / 2; let lo = Infinity, hi = -Infinity; for (const [X, Y] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { const d = (X - px) * sx + (Y - py) * sy; lo = Math.min(lo, d); hi = Math.max(hi, d); } const k0 = Math.floor((lo - a0) / per), k1 = Math.ceil((hi - a0) / per); if (k1 - k0 > 3000) return; const axis = Math.abs(sx) < 1e-6 || Math.abs(sy) < 1e-6;
  if (hard(s)) {   // stripes: one path per colour
    const by = new Map(); for (let i = 0; i < s.length - 1; i++) if (s[i + 1][0] > s[i][0] && s[i][1].a > 0) { const l = by.get(s[i][1].s) || by.set(s[i][1].s, [s[i][1], []]).get(s[i][1].s); l[1].push([s[i][0] * ln, s[i + 1][0] * ln]); }
    by.forEach(([c, bands]) => { fill(c); g.beginPath(); const nx = -sy, ny = sx, D = w + h + 10; if (!axis) { g.save(); g.rect(x, y, w, h); g.clip(); g.beginPath(); } for (let k = k0; k < k1; k++) for (const [p, q] of bands) { const a = p + k * per, e = q + k * per; if (e < lo || a > hi) continue; if (Math.abs(sx) < 1e-6) { const A = py + sy * a, E = py + sy * e, t = Math.max(y, Math.min(A, E)), z = Math.min(y + h, Math.max(A, E)); if (z > t) pathRect(x, t, w, z - t); } else if (axis) { const A = px + sx * a, E = px + sx * e, t = Math.max(x, Math.min(A, E)), z = Math.min(x + w, Math.max(A, E)); if (z > t) pathRect(t, y, z - t, h); } else { const mid = (x + w / 2 - px) * nx + (y + h / 2 - py) * ny; const P = (d, n) => [px + sx * d + nx * n, py + sy * d + ny * n], A = P(a, mid - D), B = P(a, mid + D), C = P(e, mid + D), E = P(e, mid - D); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.lineTo(C[0], C[1]); g.lineTo(E[0], E[1]); g.closePath(); } } g.fill(); if (!axis) g.restore(); }); return;
  }
  const a = a0 + k0 * per, n = Math.min(120, k1 - k0), L2 = n * per, gr = g.createLinearGradient(px + sx * a, py + sy * a, px + sx * (a + L2), py + sy * (a + L2)); const o = []; for (let k = 0; k < n; k++) for (const q of s) o.push([(k + (q[0] - s[0][0]) * ln / per) / n, q[1]]); addStops(gr, o); g.fillStyle = gr; rectFill(x, y, w, h);
}
function conic(im, tx, ty, tw, th, x, y, w, h) { const cx = tx + rl(im.at[0], tw), cy = ty + rl(im.at[1], th), s = resolveStops(im, 1), R = Math.hypot(tw, th), at = t => { if (t <= s[0][0]) return s[0][1]; for (let i = 1; i < s.length; i++) if (t <= s[i][0]) { const d = s[i][0] - s[i - 1][0]; return d > 0 ? lerpC(s[i - 1][1], s[i][1], (t - s[i - 1][0]) / d) : s[i][1]; } return s[s.length - 1][1]; }; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); const N = hard(s) ? 0 : 96, cut = []; if (N) for (let i = 0; i <= N; i++) cut.push(i / N); for (const q of s) cut.push(Math.min(1, Math.max(0, q[0]))); cut.push(0, 1); cut.sort((a, b) => a - b); for (let i = 1; i < cut.length; i++) { if (cut[i] - cut[i - 1] < 1e-6) continue; const c = at((cut[i] + cut[i - 1]) / 2); if (c.a <= 0) continue; const A = (im.from + cut[i - 1] * 360 - 90) * RAD, B = (im.from + cut[i] * 360 - 90) * RAD + (N ? .004 : 0); fill(c); g.beginPath(); g.moveTo(cx, cy); const st = Math.max(1, Math.ceil((B - A) / .4)); for (let k = 0; k <= st; k++) { const t = A + (B - A) * k / st; g.lineTo(cx + Math.cos(t) * R, cy + Math.sin(t) * R); } g.closePath(); g.fill(); } g.restore(); }

/* ---- offscreen groups: opacity, filter, mask, blend ---- */
/* without filters: a drop-shadow as the soft shadow of the element's own boxes (one draw each); text and pictures get none */
function boxGlow(b, fl) { for (const f of fl) if (f[0] === 'drop-shadow' && f[3] > 0) for (const c of [b, ...b.ch]) { const q = c.st; if (c.w > 0 && c.h > 0 && q && c.kind !== TEXT && ((q.backgroundColor && q.backgroundColor.a > .05) || q.backgroundImage)) { g.globalAlpha = alpha; g.shadow(c.ax + f[1], c.ay + f[2], c.w, c.h, 0, f[3] * 2.2, f[4], 0, 0, 0, 0, 0); doc._ops++; } } }
const cssFilter = (f, k) => f.map(x => x[0] === 'blur' ? 'blur(' + x[1] * k + 'px)' : x[0] === 'drop-shadow' ? 'drop-shadow(' + x[1] * k + 'px ' + x[2] * k + 'px ' + x[3] * k + 'px ' + x[4].s + ')' : x[0] === 'hue-rotate' ? 'hue-rotate(' + x[1] + 'deg)' : x[0] + '(' + x[1] + ')').join(' ');
function offscreen(box, pad, body, after) {   // draws body on its own canvas in device pixels (box: local bounds), lets `after` work on it, then puts it back
  const M = curM.slice(), dv = mapRect(M, box), x0 = Math.floor(dv[0] - pad), y0 = Math.floor(dv[1] - pad), w = Math.ceil(dv[2] + pad) - x0, h = Math.ceil(dv[3] + pad) - y0; if (!(w > 0 && h > 0) || w > 8000 || h > 8000) return;
  const sm = [M[0], M[1], M[2], M[3], M[4] - x0, M[5] - y0], I = inv(sm); if (!I) return; const G = g, A = alpha, C = cull, c = layerCanvas(w, h), k = c.getContext('2d'); const fresh = q => { q.save(); q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 1; q.clearRect(0, 0, w + 1, h + 1); q.setTransform(sm[0], sm[1], sm[2], sm[3], sm[4], sm[5]); };
  fresh(k); g = k; alpha = 1; curM = sm; cull = mapRect(I, [0, 0, w, h]); body(); k.restore();
  const mask = paint => { const mc = layerCanvas(w, h), q = mc.getContext('2d'); fresh(q); g = q; alpha = 1; paint(q); q.restore(); k.save(); k.setTransform(1, 0, 0, 1, 0, 0); k.globalAlpha = 1; k.globalCompositeOperation = 'destination-in'; k.beginPath(); k.rect(0, 0, w, h); k.clip(); if (mc._c) q.end(true); k.drawImage(mc, 0, 0, w, h, 0, 0, w, h); k.restore(); freeCanvas(mc); };
  const res = after(mask); if (c._c) k.end(true); g = G; alpha = A; cull = C; curM = M; g.save(); const J = inv(M); g.transform(J[0], J[1], J[2], J[3], J[4], J[5]); g.globalAlpha = A * res.a; if (res.blend) g.globalCompositeOperation = res.blend; if (res.filter && caps.filter) g.filter = res.filter; g.drawImage(c, 0, 0, w, h, x0, y0, w, h); g.restore(); gCtx = null; freeCanvas(c); doc._ops += 2;
}
function group(b, fn) {
  const st = b.st, v = visual(b), k = curScale(); let pad = 0; if (st.filter) for (const f of st.filter) if (f[0] === 'blur') pad += f[1] * 3 * k; else if (f[0] === 'drop-shadow') pad += (f[3] * 1.5 + Math.max(Math.abs(f[1]), Math.abs(f[2]))) * k;
  const m = pad / k, box = [Math.max(v[0], cull[0] - m), Math.max(v[1], cull[1] - m), Math.min(v[2], cull[2] + m), Math.min(v[3], cull[3] + m)]; if (box[2] <= box[0] || box[3] <= box[1]) return; const op = b.st.opacity;
  offscreen(box, 0, fn, mask => { if (st.maskLayers) mask(() => { for (const l of st.maskLayers) bgPaint(l, b, b.ax, b.ay, b.w, b.h, [0, 0, 0, 0], st); }); return { a: op, blend: st.mixBlendMode !== 'normal' ? st.mixBlendMode : null, filter: st.filter ? cssFilter(st.filter, k) : null }; });
}

/* ---- text ---- */
let gFont = '', gCtx = null, gLs = 0; const fam = f => '"' + f.name + '"';
function setFont(F, i) { const f = F.faces[i], s = F.size + 'px ' + fam(f.f); if (g !== gCtx || gFont !== s) { g.font = s; gFont = s; gCtx = g; } }
function runsAt(F, s, x, ls, fn) { const sh = F.shape(s); for (const r of sh.runs) { fn(r, x); x += r.w + r.n * ls; } }
const cjkBold = (F, i) => F.faces[i].b;
function glyphs(s, x, y, F, ls, st) {   // one string at a baseline; fillStyle and alpha are set by the caller
  if (g.nv) { const c = g.fillStyle; if (F.it) { g.save(); g.transform(1, 0, -.2126, 1, .2126 * y, 0); } runsAt(F, s, x, ls, (r, X) => g.text(r.s, F.faces[r.i].f.name, F.size, X, y, ls, c, F.faces[r.i].b ? F.size * curScale() / 56 : 0)); if (F.it) g.restore(); return; }
  runsAt(F, s, x, ls, (r, X) => { setFont(F, r.i); g.letterSpacing = ls + 'px'; const it = F.it; if (it) { g.save(); g.transform(1, 0, -.2126, 1, .2126 * y, 0); } g.fillText(r.s, X, y); if (cjkBold(F, r.i)) { g.lineWidth = F.size / (F.size < 13 ? 24 : F.size > 36 ? 32 : 28); g.strokeStyle = g.fillStyle; g.lineJoin = 'round'; g.strokeText(r.s, X, y); } if (it) g.restore(); });
}
function text(p, b, l) {
  const st = p.st; if (st.visibility !== 'visible') return; const F = fontOf(st), x = b.ax + p.x; let y = b.ay + l.y + l.base + (p.v || 0); const m = F.size; if (x > cull[2] + m || x + p.w < cull[0] - m) { if (!st.textShadow) return; } y = sn(y); g.save(); gCtx = null; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.globalAlpha = alpha; doc._ops++; const ls = st.letterSpacing;
  if (st.textShadow) for (let i = st.textShadow.length - 1; i >= 0; i--) textShadow(st.textShadow[i], p.s, x, y, F, ls, st, p.w);
  g.fillStyle = st.color.s; if (st.color.a > 0) glyphs(p.s, x, y, F, ls, st);
  const d = decoOf(p.c); if (d) for (const [k, c, z] of d) { fill(c || z.color); g.globalAlpha = alpha; const f0 = F.faces[0].f, t = Math.max(1, Math.round(f0.ult ? f0.ult * z.fontSize : z.fontSize / 16)); let yy; if (k === 'underline') yy = y + Math.round(z.textUnderlineOffset !== 'auto' ? rl(z.textUnderlineOffset, z.fontSize) : Math.max(1, -(f0.ulp || -.1) * z.fontSize - t / 2)); else yy = Math.round(y - F.size * .33); g.fillRect(x, yy, p.w, t); }
  g.restore();
}
function decoOf(t) { let out = null; for (let b = t.par; b; b = b.par) { const s = b.st; if (s.textDecorationLine !== 'none' && !b.anon) for (const k of s.textDecorationLine.split(' ')) (out || (out = [])).push([k, s.textDecorationColor, s]); if (b.kind !== INLINE && !b.anon && (isAbs(s) || (b.par && (b.kind !== BLOCK || s.display === 'inline-block')))) break; } return out; }
function textShadow(s, str, x, y, F, ls, st, w) {
  if (g.nv && s.b > 0) { const k = curScale(), sg = s.b / 2 * k, sw = F.size * k * (F.faces[0].b ? .16 : .12), a = Math.min(1, .5 * sw / (sw + sg)) * s.c.a; runsAt(F, str, x + s.x, ls, (r, X) => g.glow(r.s, F.faces[r.i].f.name, F.size, X, y + s.y, ls, s.c, a, s.b * k * 1.1)); return; }
  if (s.b > 0 && !caps.shadow) { blurText(s, str, x, y, F, ls, st, w); return; } if (s.b <= 0) { g.fillStyle = s.c.s; glyphs(str, x + s.x, y + s.y, F, ls, st); return; }
  g.save(); gCtx = null; const [dx, dy] = caster(s.c, s.b); glyphs(str, x + s.x - dx, y + s.y - dy, F, ls, st); g.restore(); gCtx = null;
}
function marker(b) { const l = b.lines[0], F = fontOf(b.st), r = F.size * .18; fill(b.st.color); g.beginPath(); g.arc(b.ax - F.size * .75, b.ay + l.y + l.base - F.size * .33, r, 0, 6.2832); g.fill(); }

/* ---- replaced elements ---- */
function replaced(b) {
  const el = b.el, x = b.ax + b.bl + b.pl, y = b.ay + b.bt + b.pt, w = b.w - boxX(b), h = b.h - boxY(b), t = el._t; if (!vis([x - 2, y - 2, x + w + 2, y + h + 2])) return; doc._ops++;
  if (t === 'canvas' || t === 'img') { const im = t === 'canvas' ? el._hc : el._img; if (!im || !el.width || !el.height || w <= 0 || h <= 0) return; g.globalAlpha = alpha; const f = b.st.objectFit; const iw = t === 'canvas' ? el.width : im.width, ih = t === 'canvas' ? el.height : im.height; g.imageSmoothingEnabled = b.st.imageRendering !== 'pixelated'; if (f === 'cover' || f === 'contain') { const k = (f === 'cover' ? Math.max : Math.min)(w / iw, h / ih), W = iw * k, H = ih * k; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.drawImage(im, x + (w - W) / 2, y + (h - H) / 2, W, H); g.restore(); } else g.drawImage(im, x, y, w, h); g.imageSmoothingEnabled = true; return; }
  if (t === 'svg') { paintSvg(el, b, x, y, w, h); return; }
  control(el, b, x, y, w, h);
}
function control(el, b, x, y, w, h) {
  const st = b.st, F = fontOf(st), z = b.z, ty = el._t === 'input' ? el.type : el._t;
  if (ty === 'checkbox' || ty === 'radio') { const on = el.checked, ac = st.accentColor || mkC(0, 117, 255, 1), q = Math.min(w, h), X = Math.round(x + (w - q) / 2), Y = Math.round(y + (h - q) / 2), R = q * .15; g.globalAlpha = alpha; g.fillStyle = on ? ac.s : '#fff'; g.beginPath(); rrect(X, Y, q, q, [[R, R], [R, R], [R, R], [R, R]]); g.fill(); if (on) { const lum = ac.r * .3 + ac.g * .59 + ac.b * .11; g.strokeStyle = lum > 150 ? '#000' : '#fff'; g.lineWidth = q * .13; g.beginPath(); g.moveTo(X + q * .2, Y + q * .52); g.lineTo(X + q * .42, Y + q * .73); g.lineTo(X + q * .8, Y + q * .28); g.stroke(); } else { g.strokeStyle = '#767676'; g.lineWidth = z; g.stroke(); } return; }
  if (ty === 'range') { const mn = +(el.min || 0), mx = +(el.max || 100), k = (el.value - mn) / (mx - mn || 1), ac = st.accentColor || mkC(0, 117, 255, 1), r = 8 * z; g.globalAlpha = alpha; g.fillStyle = '#efefef'; g.fillRect(x, y + h / 2 - 3 * z, w, 6 * z); g.fillStyle = ac.s; g.fillRect(x, y + h / 2 - 3 * z, w * k, 6 * z); g.beginPath(); g.arc(x + r + (w - 2 * r) * k, y + h / 2, r, 0, 6.2832); g.fill(); return; }
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); gCtx = null; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; const lh = lineH(st), by = Math.round((ty === 'textarea' ? y : y + (h - lh) / 2) + Math.floor((lh - F.asc - F.desc) / 2) + F.asc); let s = ty === 'select' ? (el.options[el.selectedIndex] || { text: '' }).text : el.value, col = st.color; const foc = doc._focus === el;
  if (ty === 'password') s = '•'.repeat([...s].length); if (!s && ty !== 'select' && el.placeholder) { s = el.placeholder; const ps = computeStyle(el, st, 'placeholder'); col = ps ? ps.color : mkC(117, 117, 117, 1); if (ps && ps.opacity < 1) g.globalAlpha = alpha * ps.opacity; } s = transformText(s, st.textTransform); g.globalAlpha = alpha; g.fillStyle = col.s;
  if (ty === 'textarea') { let yy = by; for (const ln of wrapLines(s, st, w)) { glyphs(ln, x, yy, F, st.letterSpacing, st); yy += lh; } } else { const cw = textW(s.slice(0, el.selectionEnd), st), sc = ty === 'select' ? 0 : Math.max(0, cw - w + 2 * z), X = ty !== 'select' && st.textAlign === 'center' ? Math.max(x, x + (w - textW(s, st)) / 2) : x - sc; if (foc && el.value && el.selectionStart !== el.selectionEnd) { const a = textW(s.slice(0, el.selectionStart), st); g.fillStyle = 'rgba(80,140,255,.5)'; g.fillRect(X + a, by - F.asc, cw - a, F.asc + F.desc); g.fillStyle = col.s; } if (s) glyphs(s, X, by, F, st.letterSpacing, st); if (foc && ty !== 'select' && (doc._now * 2 | 0) % 2 === 0) { g.fillStyle = (st.caretColor || st.color).s; g.fillRect(Math.round(X + (el.value ? cw : 0)), by - F.asc, Math.max(1, Math.round(z)), F.asc + F.desc); } }
  if (ty === 'select') { g.strokeStyle = st.color.s; g.lineWidth = 1.5 * z; const ax = x + w - 10 * z, ay = y + h / 2; g.beginPath(); g.moveTo(ax - 4 * z, ay - 2 * z); g.lineTo(ax, ay + 2 * z); g.lineTo(ax + 4 * z, ay - 2 * z); g.stroke(); } g.restore(); gCtx = null;
}
function wrapLines(s, st, w) { const out = []; for (const para of s.split('\n')) { let cur = ''; for (const seg of segments(para, st, true)) { const t = seg.s + ' '.repeat(seg.ns); if (cur && textW(cur + seg.s, st) > w) { out.push(cur); cur = t; } else cur += t; } out.push(cur); } return out; }
