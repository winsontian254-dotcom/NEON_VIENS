// Runs dist/nvui.js under Node with @napi-rs/canvas as the 2D canvas (development and tests only; the app gives it Babylon Native's canvas).
const fs = require('fs'), path = require('path'), vm = require('vm');
const MOD = process.env.UIMOD || '/tmp/claude-0/s/137799033243/scratchpad/native/ui/npm/node_modules';
const cv = require(path.join(MOD, '@napi-rs/canvas')), F = path.join(__dirname, '../fonts');
const FACES = [['Orbitron', [500, 700, 900], 'orbitron'], ['Rajdhani', [400, 500, 600, 700], 'rajdhani'], ['Share Tech Mono', [400], 'sharetechmono']];
let regd = false;
exports.canvas = cv;
exports.fonts = () => {
  const l = []; for (const [f, ws, k] of FACES) for (const w of ws) { const name = k + '-' + w, data = fs.readFileSync(path.join(F, name + '.ttf')); if (!regd) cv.GlobalFonts.register(data, name); l.push({ family: f, weight: w, name, data }); }
  // stand-ins on this machine for the phone's own fonts
  const sys = (file, name, o) => { if (!fs.existsSync(file)) return; if (!regd) cv.GlobalFonts.registerFromPath(file, name); l.push(Object.assign({ name, data: fs.readFileSync(file) }, o)); };
  sys('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf', 'sys-sans', { generic: 'sans' }); sys('/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf', 'sys-sans-bold', { generic: 'sans-bold' });
  sys('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 'sys-mono', { generic: 'mono' });
  for (const [f, n] of (process.env.FALLBACK || '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc=sys-cjk,/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf=sys-sym').split(',').map(x => x.split('='))) sys(f, n, { fallback: true });
  regd = true; return l;
};
/* a 2D context that only counts calls: what is left is the cost of our own JavaScript */
const nullCanvas = (w, h) => { const n = exports.calls, c = { width: w, height: h, toDataURL: () => 'data:,' }, noop = k => () => { n[k] = (n[k] || 0) + 1; }, x = { canvas: c }; for (const k of ['save', 'restore', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'ellipse', 'rect', 'fill', 'stroke', 'clip', 'fillRect', 'strokeRect', 'clearRect', 'fillText', 'strokeText', 'drawImage', 'translate', 'scale', 'rotate', 'transform', 'setTransform', 'setLineDash', 'putImageData', 'arcTo', 'roundRect']) x[k] = noop(k); x.measureText = () => ({ width: 10 }); x.createLinearGradient = x.createRadialGradient = x.createConicGradient = () => ({ addColorStop() { } }); x.createPattern = () => ({}); x.getImageData = (a, b, w2, h2) => ({ width: w2, height: h2, data: new Uint8ClampedArray(w2 * h2 * 4) }); x.createImageData = x.getImageData.bind(null, 0, 0); c.getContext = () => x; return c; };
exports.calls = {};
exports.host = () => process.env.NULLCANVAS ? { createCanvas: nullCanvas, loadImage: () => Promise.resolve({ width: 1, height: 1 }), measure: () => .6 } : ({ createCanvas: (w, h) => cv.createCanvas(Math.max(1, w), Math.max(1, h)), loadImage: s => cv.loadImage(/^data:/.test(s) ? Buffer.from(s.slice(s.indexOf(',') + 1), /;base64,/.test(s) ? 'base64' : 'utf8') : s), measure: (name, ch) => { const c = cv.createCanvas(4, 4).getContext('2d'); c.font = '100px "' + name + '"'; return c.measureText(ch).width / 100; } });
/* a fresh global context with NVUI installed */
exports.boot = o => {
  const noop = () => { }, G = { console: o.console || console, setTimeout, clearTimeout, setInterval, clearInterval, performance, URL, Blob, URLSearchParams, TextEncoder, TextDecoder, structuredClone, queueMicrotask, atob, btoa, crypto: globalThis.crypto, fetch: () => Promise.reject(new Error('offline')) }; void noop;
  const ls = new Map(); G.localStorage = { getItem: k => ls.has(k) ? ls.get(k) : null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k), clear: () => ls.clear(), key: i => [...ls.keys()][i] || null, get length() { return ls.size; } };
  if (o.storage) for (const k in o.storage) ls.set(k, o.storage[k]); const ctx = vm.createContext(G); vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist/nvui.js'), 'utf8'), ctx, { filename: 'nvui.js' });
  const UI = ctx.NVUI; UI.install(Object.assign({ host: exports.host() }, o)); UI.fonts(exports.fonts()); return { ctx, UI, canvas: (process.env.NULLCANVAS ? nullCanvas : cv.createCanvas)(Math.round(o.width * (o.dpr || 1)), Math.round(o.height * (o.dpr || 1))) };
};
/* the pieces of index.html: the style sheet, the body markup and the script blocks */
exports.page = () => { const t = fs.readFileSync(path.join(__dirname, '../../../index.html'), 'utf8'), a = t.indexOf('<style>') + 7, b = t.indexOf('</style>'), c = t.indexOf('<body>') + 6, rest = t.slice(c), sc = [], re = /<script>([\s\S]*?)<\/script>/g; let m; while ((m = re.exec(rest))) sc.push(m[1]); return { css: t.slice(a, b), body: rest.slice(0, rest.indexOf('<script>')), scripts: sc }; };
