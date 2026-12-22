/* ---- style engine: rule index, matching, computed styles, restyling ---- */
const UA = `html,body,div,p,h1,h2,h3,h4,h5,h6,ul,ol,section,nav,header,footer,article,main,form,pre,blockquote,details,summary,hr,fieldset,dl,dt,dd,figure{display:block}
head,script,style,title,meta,link,template,option,noscript{display:none}
h1{font-size:2em}h2{font-size:1.5em}h3{font-size:1.17em}h4{font-size:1em}h5{font-size:.83em}h6{font-size:.67em}h1,h2,h3,h4,h5,h6,b,strong,th{font-weight:bold}
h1{margin:.67em 0}h2{margin:.83em 0}h3,p,ul,ol,pre{margin:1em 0}h4{margin:1.33em 0}ul,ol{padding-left:40px}li{display:list-item}
i,em,cite,var,dfn{font-style:italic}u,ins{text-decoration:underline}s,strike,del{text-decoration:line-through}small{font-size:smaller}sub{vertical-align:sub;font-size:smaller}sup{vertical-align:super;font-size:smaller}
code,kbd,samp,tt,pre{font-family:monospace;font-size:.8125em}pre,textarea{white-space:pre-wrap}pre{white-space:pre}mark{background:#ff0;color:#000}center{text-align:center}
table{display:table;border-spacing:2px;border-collapse:separate}thead,tbody,tfoot{display:table-row-group;vertical-align:middle}tr{display:table-row}td,th{display:table-cell;padding:1px;vertical-align:middle}th{text-align:center}
a[href]{color:#0000ee;text-decoration:underline;cursor:pointer}hr{border:1px inset gray;margin:.5em auto}
button,input,select,textarea{display:inline-block;font:13.3333px Arial;letter-spacing:normal;word-spacing:normal;text-transform:none;text-indent:0;text-align:start;color:#000;line-height:normal;text-shadow:none;box-sizing:border-box}
button{text-align:center;padding:1px 6px;border:2px outset #000;background:#efefef;cursor:default}input,textarea,select{background:#fff;border:2px inset #767676;padding:1px 2px;cursor:text}textarea{padding:2px;border-width:1px;border-style:solid}select{padding:0;border:1px solid #767676;cursor:default}
input[type=checkbox],input[type=radio]{padding:0;border:0;background:none;cursor:default;margin:3px 3px 3px 4px}input[type=range]{background:none;border:0;padding:0;margin:2px}
canvas,svg,img{display:inline}svg{overflow:hidden}[hidden]{display:none}summary{cursor:pointer}`;
const INIT = {}, INHERITED = [], LAYOUTP = [], INHK = new Set(); for (const p of PN) { INIT[p.k] = p.d; if (p.i) { INHERITED.push(p.k); INHK.add(p.k); } if (p.l) LAYOUTP.push(p.k); }
Object.assign(INIT, { _z: 1, vars: null, _font: null, _anon: null, _uid: 0, _kf: null, _rl: null, _cx: null, _imp: null, _base: null, _tn: 0 });
let styleUid = 1;
function newStyle(par) { const s = { ...INIT }; if (par) { for (const k of INHERITED) s[k] = par[k]; s.vars = par.vars; s._z = par._z; } s._uid = styleUid++; return s; }

/* rule index */
function loadSheets() {
  const env = media(), R = doc._rules = { id: new Map(), cls: new Map(), tag: new Map(), any: [] }, inv = doc._inv = new Map(); doc._kf = new Map(); let order = 0; const feat = (k, bit) => inv.set(k, (inv.get(k) || 0) | bit);
  const addSheet = (sh, origin) => {
    sh.kf.forEach((v, k) => doc._kf.set(k, v));
    for (const r of sh.rules) {
      if (r.media && !r.media.every(q => mediaOk(q, env))) { order++; continue; } let sels; try { sels = r.sels || (r.sels = parseList(r.s)); } catch (e) { continue; }
      for (const s of sels) {
        const o = { id: ++order, s, r, key: origin * 1e12 + s.spec * 256, ord: order }, c = s.c[0]; let list = c.id ? (R.id.get(c.id) || R.id.set(c.id, []).get(c.id)) : c.cls.length ? (R.cls.get(c.cls[0]) || R.cls.set(c.cls[0], []).get(c.cls[0])) : c.tag ? (R.tag.get(c.tag) || R.tag.set(c.tag, []).get(c.tag)) : R.any; list.push(o);
        let sib = false; const reg = (x, bit) => { if (x.id) feat('#' + x.id, bit); for (const k of x.cls) feat('.' + k, bit); for (const a of x.attr) feat('[' + a.n, bit); for (const p of x.ps) { feat(':' + p.n, bit); if (p.l) for (const q of p.l) for (const y of q.c) reg(y, bit); } };
        s.c.forEach((x, i) => { if (i > 0 && (s.c[i - 1].rel === '+' || s.c[i - 1].rel === '~')) sib = true; reg(x, i === 0 ? DEP.SELF : sib ? DEP.SIB | DEP.DESC : DEP.DESC); });
      }
    }
  };
  addSheet(uaSheet || (uaSheet = parseSheet(UA)), 0);
  for (const st of allStyles(doc, [])) { const t = st.textContent; if (st._pt !== t) { st._ps = parseSheet(t); st._pt = t; } addSheet(st._ps, 1); }
  doc._sheets = true; styleCache = new WeakMap();
}
const allStyles = (n, out) => { for (const c of n._c) if (c.nodeType === 1) { if (c._t === 'style') out.push(c); else allStyles(c, out); } return out; };
let uaSheet = null, styleCache = new WeakMap();
const media = () => ({ w: win.innerWidth, h: win.innerHeight, coarse: NVUI.coarse, reduce: NVUI.reducedMotion });
function ruleDecls(r) { if (r.d) return r.d; const out = []; for (const d of parseDecls(r.b)) { if (d.x) out.push(d); else if (d.vr) out.push(d); else for (const [p, v] of expand(d.n, d.v)) out.push({ p, v, w: d.w }); } return r.d = out; }

const matched = [];
function collect(el, pe) {
  const R = doc._rules; matched.length = 0; const run = l => { if (l) for (const o of l) if (o.s.pe === pe && matchCompound(el, o.s.c[0]) && matchFrom(el, o.s.c, 0)) matched.push(o); };
  trackDeps = true; if (el._id) run(R.id.get(el._id)); el._cls.forEach(c => run(R.cls.get(c))); run(R.tag.get(el._tu)); run(R.any); trackDeps = false;
  if (matched.length > 1) matched.sort((a, b) => a.key - b.key || a.ord - b.ord); return matched;
}
const wv = [], wg = []; let gen = 0;
function cascade(list, inl, par, el, pres) {
  gen++; const ids = []; let own = null; const put = (p, v) => { if (wg[p.id] !== gen) { wg[p.id] = gen; ids.push(p.id); } wv[p.id] = v; };
  const each = (f) => { if (pres) for (const d of pres) f(d); for (const o of list) for (const d of ruleDecls(o.r)) if (!d.w) f(d); if (inl) for (const d of inl) if (!d.w) f(d); for (const o of list) for (const d of ruleDecls(o.r)) if (d.w) f(d); if (inl) for (const d of inl) if (d.w) f(d); };
  each(d => { if (d.x) (own || (own = {}))[d.n] = d.v; }); let vars = par ? par.vars : {};
  if (own) { const pv = vars; vars = Object.create(pv); for (const k in own) vars[k] = own[k]; for (const k in own) { const raw = own[k]; if (raw === 'inherit') { delete vars[k]; continue; } if (raw === 'initial') { vars[k] = null; continue; } if (raw.indexOf('var(') >= 0) { if (new RegExp('var\\(\\s*' + k + '\\s*[,)]').test(raw)) vars[k] = pv[k] === undefined ? null : pv[k]; const r = subst(raw, vars, 0); vars[k] = r; } } }
  each(d => { if (d.x) return; if (d.vr) { const v = subst(d.v, vars, 0); if (v === null) return; for (const [p, t] of expand(d.n, v.trim())) put(p, t); } else put(d.p, d.v); });
  const s = newStyle(par); s.vars = vars; const pfs = par ? par.fontSize : 16 * NVUI.lz, has = p => wg[p.id] === gen;
  const kwd = (p, v) => v === 'inherit' || ((v === 'unset' || v === 'revert') && p.i) ? (par ? par[p.k] : p.d) : v === 'initial' || v === 'unset' || v === 'revert' || v === '@' ? p.d : undefined;
  const set = (p, cx) => { const v = wv[p.id]; let r = kwd(p, v); if (r === undefined) { try { r = p.c(v, cx); } catch (e) { r = undefined; } if (r === undefined || (r === null && p.d !== null && p !== P.fill)) r = p.i && par ? par[p.k] : p.d; if (typeof r === 'number' && r !== r) r = p.d; } s[p.k] = r; };
  let z = par ? par._z : NVUI.lz; if (has(P.zoom)) { set(P.zoom, NOCX); if (s.zoom && s.zoom !== 1) { z *= s.zoom; const k = s.zoom; if (par) { s.fontSize *= k; s.letterSpacing *= k; if (typeof s.lineHeight === 'number') s.lineHeight *= k; if (typeof s.textIndent === 'number') s.textIndent *= k; } } } s._z = z;
  const root = doc._rootStyle, cx = { z, fs: s.fontSize, rfs: root ? root.fontSize : 16 * NVUI.lz, vw: win.innerWidth / 100, vh: win.innerHeight / 100, color: s.color, pcolor: par ? par.color : BLACK, pfs: s.zoom !== 1 ? pfs * s.zoom : pfs, pfw: par ? par.fontWeight : 400 };
  if (!par) s.fontSize = cx.fs = 16 * z; if (has(P['font-size'])) set(P['font-size'], cx); cx.fs = s.fontSize; if (has(P.color)) set(P.color, cx); cx.color = s.color;
  for (const id of ids) { const p = PN[id]; if (p !== P.zoom && p !== P['font-size'] && p !== P.color) set(p, cx); } s._font = null; s._cx = cx; for (const o of list) if (o.r.hasImp === undefined ? (o.r.hasImp = ruleDecls(o.r).some(d => d.w)) : o.r.hasImp) for (const d of ruleDecls(o.r)) if (d.w) (s._imp || (s._imp = new Set())).add(d.p ? d.p.k : d.n);
  fixup(s); return s;
}
function fixup(s) {   // the parts of longhands that override what a shorthand layer carried, and overflow's mixed values
  if (s.backgroundLayers && (s.backgroundPosition || s.backgroundSize || s.backgroundRepeat || s.backgroundClip)) s.backgroundLayers = over(s.backgroundLayers, s.backgroundPosition, s.backgroundSize, s.backgroundRepeat, s.backgroundClip); if (s.maskLayers && (s.maskPosition || s.maskSize || s.maskRepeat)) s.maskLayers = over(s.maskLayers, s.maskPosition, s.maskSize, s.maskRepeat, null);
  if (s.overflowX !== 'visible' && s.overflowY === 'visible') s.overflowY = 'auto'; else if (s.overflowY !== 'visible' && s.overflowX === 'visible') s.overflowX = 'auto';
}
const over = (l, p, z, r, c) => l.map((o, i) => Object.assign({}, o, p ? { pos: p[i % p.length] } : null, z ? { size: z[i % z.length] } : null, r ? { rep: r[i % r.length] } : null, c ? { clip: c } : null));
function computeStyle(el, par, pe) {
  const list = collect(el, pe); if (pe && !list.length) return null; const inl = pe ? null : el._st && el._st._m.size ? (el._inl || (el._inl = inlineDecls(el._st))) : null;
  const pres = !pe && el._ns ? svgPres(el) : null; if (inl || pres) return cascade(list, inl, par, el, pres);
  let M = styleCache.get(par || doc); if (!M) styleCache.set(par || doc, M = new Map()); let key = pe || ''; for (const o of list) key += '.' + o.id; let s = M.get(key); if (!s) M.set(key, s = cascade(list, null, par, el)); return s;
}
function inlineDecls(st) { const out = []; st._m.forEach((v, n) => { if (n.startsWith('--')) out.push({ n, v: v[0], w: v[1], x: 1 }); else if (v[0].indexOf('var(') >= 0) out.push({ n, v: v[0], w: v[1], vr: 1 }); else for (const [p, t] of expand(n, v[0])) out.push({ p, v: t, w: v[1] }); }); return out; }

/* the frequent case: only non-inherited inline properties changed (style.transform = ..., style.width = ...) -> patch a copy of the last style; null = do it properly */
let fastD = 0;
function inlineFast(el, old, names) {
  const m = el._st._m, cx = old._cx; if (!cx || old.display === 'none') return null; let d = 0; const l = []; for (const n of names) { const v = m.get(n), p = P[n]; if (!v || !p || p.i || v[1] || n === 'display' || n === 'position' || n === 'zoom' || (old._imp && (old._imp.has(p.k) || old._imp.has(n)))) return null; if (v[0].indexOf('var(') >= 0 || /^(inherit|initial|unset|revert)$/.test(v[0])) return null; let c; try { c = p.c(v[0], cx); } catch (e) { return null; } if (c === null && p.d !== null || c === undefined || c !== c) return null; l.push(p.k, c); if (p.l && !eq(old[p.k], c)) d = Math.max(d, POSP.has(p.k) && (old[p.k] === 'auto') === (c === 'auto') ? 1 : 2); } fastD = d;
  let same = true; for (let i = 0; i < l.length; i += 2) if (!eq(old[l[i]], l[i + 1])) { same = false; break; } if (same) return old; const s = { ...old }; s._uid = styleUid++; s._anon = null; s._kf = null; for (let i = 0; i < l.length; i += 2) s[l[i]] = l[i + 1]; if (l.indexOf('overflowX') >= 0 || l.indexOf('overflowY') >= 0 || l.indexOf('backgroundPosition') >= 0) return null; return s;
}

/* deep equality of computed values */
function eq(a, b) { if (a === b) return true; if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return a !== a && b !== b; if (Array.isArray(a)) { if (!Array.isArray(b) || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!eq(a[i], b[i])) return false; return true; } if (a instanceof L) return b instanceof L && a.x === b.x && a.p === b.p && !a.f && !b.f; if (a.s !== undefined && a.r !== undefined) return a.s === b.s; for (const k in a) if (!eq(a[k], b[k])) return false; for (const k in b) if (!(k in a)) return false; return true; }
const inhEq = (a, b) => { if (a.vars !== b.vars || a._z !== b._z) return false; for (const k of INHERITED) if (a[k] !== b[k] && !eq(a[k], b[k])) return false; return true; };
const POSP = new Set(['left', 'top', 'right', 'bottom']);
function layoutDiff(a, b) { let r = 0; if (a._z !== b._z) return 2; for (const k of LAYOUTP) { const x = a[k], y = b[k]; if (x === y || eq(x, y)) continue; if (POSP.has(k)) { r = 1; if ((x === 'auto') !== (y === 'auto')) return 2; } else return 2; } return r; }

/* the tree walk */
function updateStyles() {
  if (!doc._sheets) { loadSheets(); const e = doc.documentElement; if (e) e._rs = 2; doc._dirtyS = true; }
  if (!doc._dirtyS) return; doc._dirtyS = false; const e = doc.documentElement; if (e && (e._rs || e._rsd)) restyle(e, null, 0);
}
function restyle(el, par, force) {
  const lvl = Math.max(force, el._rs); let deep = force === 2 || el._rs === 2 ? 2 : 0; el._rs = 0; const ic = el._rf ? null : el._ic; el._ic = null; el._rf = false;
  if (lvl || !el._cs) {
    const old = el._cs, fst = ic && lvl === 1 && !force && old && !el._ns ? inlineFast(el, old, ic) : null, st = fst || computeStyle(el, par, null); doc._ns++; if (el === doc.documentElement) doc._rootStyle = st; if (st !== old) { if (!old || deep === 2 || (!fst && !inhEq(old, st))) deep = 2; el._cs = st; }
    if (st.display === 'none') { if (el._anim) stopAnims(el); el._as = null; if (old && old.display !== 'none') styleChanged(el, old, st); el._rsd = false; el._shut = true; return; }
    if (el._shut) { deep = 2; el._shut = false; }
    el._csb = st.display === 'none' ? null : withPseudo(el, st, 'before', el._csb); el._csa = withPseudo(el, st, 'after', el._csa);
    if (st !== old) { animTriggers(el, '', old, st); const prev = el._as || old; el._as = null; if (el._anim) animate(el, '', true); styleChanged(el, prev, el._as || st, fst && !el._as && prev === old ? fastD : undefined); }
  }
  if (el._shut) { el._rsd = false; return; } const st = el._as && !inhEq(el._cs, el._as) ? el._as : el._cs;
  if (deep || el._rsd) { el._rsd = false; for (const c of el._c) if (c.nodeType === 1 && (deep || c._rs || c._rsd || !c._cs)) restyle(c, st, deep); }
}
function withPseudo(el, st, pe, old) {
  const s = computeStyle(el, st, pe), key = pe === 'before' ? '_asb' : '_asa'; if (s === old) return s; animTriggers(el, pe, old, s); const prev = el[key] || old; el[key] = null; if (s && el._anim) animate(el, pe, true); const now = el[key] || s; const b = el[pe === 'before' ? '_bb' : '_ba'];
  if (b && now && prev && prev.content === now.content && prev.display === now.display && prev.position === now.position && !layoutDiff(prev, now)) { damageBox(b); restBox(b, now); invVis(b); if (prev.zIndex !== now.zIndex || scBits(prev) !== scBits(now)) doc._order = true; damageBox(b); } else if (now || prev) { if (b) damageBox(b); markTree(el); } return s;
}
function restBox(b, st) { b.st = st; for (const c of b.ch) if (c.kind === TEXT || c.kind === BRK) c.st = st; else if (c.anon) { restBox(c, anonStyle(st)); } if (b.items) for (const it of b.items) if (it.k === 't' && it.c.par === b) it.st = st; if (b.lines) for (const l of b.lines) for (const p of l.p) if (p.k === 't') p.st = p.c.st; else void 0; let q = b; while (q && q.kind === INLINE) q = q.par; if (q && q !== b && q.lines) for (const l of q.lines) for (const p of l.p) if (p.k === 't') p.st = p.c.st; }
const scBits = s => (s.opacity < 1 ? 1 : 0) | (tf(s) ? 2 : 0) | (s.filter ? 4 : 0) | (s.clipPath ? 8 : 0) | (s.maskLayers ? 16 : 0) | (s.mixBlendMode !== 'normal' ? 32 : 0) | (s.isolation !== 'auto' ? 64 : 0) | (s.willChange !== 'auto' ? 128 : 0);
function styleChanged(el, old, st, known) {   // old -> st is what is shown now
  if (el._ns && el._t !== 'svg') { let r = el; while (r && r._t !== 'svg') r = r.parentNode; if (r && r._box) damageBox(r._box); return; }
  const b = el._box; if (st.display === 'none') { if (b) { dropBoxes(el); } const p = el.parentNode; if (p && p.nodeType === 1) markTree(p); return; }
  const p = el.parentNode; if (!old || !b || old.display !== st.display || old.position !== st.position || old.float !== st.float) { if (b) damageBox(b); if (b) b.stale = true; if (p && p.nodeType === 1) markTree(p); else markTree(el); if (b) markTree(el); return; }
  const d = known !== undefined ? known : layoutDiff(old, st); damageBox(b);
  if (d === 2) { b.stale = true; b.st = st; markTree(el); if (p && p.nodeType === 1) dirtyLayout(b); else dirtyLayout(b); } else { restBox(b, st); if (d === 1) { if (isAbs(st) && b.absk) { b.absk = null; doc._roots.add(b); } else dirtyLayout(b); } if (old.zIndex !== st.zIndex || scBits(old) !== scBits(st)) doc._order = true; invVis(b); if (d === 0) damageBox(b); }
}

/* boxes for everything whose children or display changed */
function updateBoxes() {
  const l = doc._dirtyT; if (!l.length) { if (!doc._rootBox) { const e = doc.documentElement; if (e) { doc._rootBox = boxFor(e, -1); if (doc._rootBox) doc._roots.add(doc._rootBox); doc._order = true; } } return; } doc._dirtyT = [];
  if (!doc._rootBox) { const e = doc.documentElement; for (const el of l) el._bd = false; if (e && e._cs) { doc._rootBox = boxFor(e, -1); doc._roots.add(doc._rootBox); doc._order = true; } return; }
  for (const el of l) {
    if (!el._bd && !(el._box && el._box.stale)) continue; el._bd = false; const st = el._as || el._cs; if (!el.isConnected || !st || st.display === 'none') { continue; } if (st.display === 'contents') { if (el.parentNode) { el.parentNode._bd = true; markTree(el.parentNode); } continue; }
    let b = el._box; if (!b) { continue; } const parBox = b.par, pk = b.pk, wasBlk = b.blk; damageBox(b); b.chg = true; b.st = st; setupBox(b, pk); invVis(b); b.stale = false; if (b.kind !== REPL || b.ch.length) { fillBox(b); } else { fresh(b); } b.par = parBox; dirtyLayout(b);
    if (wasBlk !== b.blk && el.parentNode && el.parentNode.nodeType === 1) { const p = el.parentNode; if (p._box) { p._bd = false; fillBox(p._box); dirtyLayout(p._box); } }
  }
  if (doc._dirtyT.length) updateBoxes();
}
