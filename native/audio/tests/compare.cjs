// Compares two sets of renderings: node compare.cjs <reference dir> <native dir> [--markdown]
// peak and RMS in dBFS; residual = RMS of (native - reference) relative to the reference; band = largest difference of a
// third-octave band level (all bands within 60 dB of the loudest one, 40 Hz to 16 kHz).
const fs = require('fs'), path = require('path'), [A, B] = [process.argv[2], process.argv[3]], md = process.argv.includes('--markdown');
const ia = JSON.parse(fs.readFileSync(path.join(A, 'index.json'))), ib = JSON.parse(fs.readFileSync(path.join(B, 'index.json')));
const load = (d, f) => { const b = fs.readFileSync(path.join(d, f)); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
const db = x => x > 0 ? 20 * Math.log10(x) : -Infinity;
function stats(x) { let p = 0, s = 0, bad = 0; for (const v of x) { if (!Number.isFinite(v)) bad++; p = Math.max(p, Math.abs(v)); s += v * v; } return { peak: p, rms: Math.sqrt(s / x.length), bad }; }
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1; for (let i = 0; i < n; i += len) { let r = 1, q = 0; for (let k = i; k < i + h; k++) { const xr = re[k + h] * r - im[k + h] * q, xi = re[k + h] * q + im[k + h] * r; re[k + h] = re[k] - xr; im[k + h] = im[k] - xi; re[k] += xr; im[k] += xi; const t = r * wr - q * wi; q = r * wi + q * wr; r = t; } } } }
function bands(x, rate) {   // Welch spectrum of both channels, summed into third octaves
  const N = 4096, half = x.length / 2, pw = new Float64Array(N / 2);
  for (let c = 0; c < 2; c++) for (let at = 0; at + N <= half; at += N / 2) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = x[c * half + at + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); fft(re, im); for (let k = 0; k < N / 2; k++) pw[k] += re[k] * re[k] + im[k] * im[k]; }
  const out = []; for (let f = 50; f <= 16000; f *= Math.pow(2, 1 / 3)) { let s = 0; const lo = f / Math.pow(2, 1 / 6), hi = f * Math.pow(2, 1 / 6); for (let k = 1; k < N / 2; k++) { const fr = k * rate / N; if (fr >= lo && fr < hi) s += pw[k]; } out.push([f, 10 * Math.log10(s + 1e-30)]); } return out;
}
const rows = [];
for (const a of ia.index) {
  const b = ib.index.find(e => e.name === a.name); if (!b) { console.log('missing: ' + a.name); continue; }
  const x = load(A, a.file), y = load(B, b.file), sx = stats(x), sy = stats(y); let d = 0; for (let i = 0; i < x.length; i++) d += (y[i] - x[i]) ** 2; d = Math.sqrt(d / x.length);
  const ba = bands(x, a.rate), bb = bands(y, b.rate), top = Math.max(...ba.map(q => q[1])); let worst = 0, at = 0; ba.forEach((q, i) => { if (q[1] > top - 60 && Math.abs(q[1] - bb[i][1]) > Math.abs(worst)) { worst = bb[i][1] - q[1]; at = q[0]; } });
  rows.push({ name: a.name, pa: db(sx.peak), pb: db(sy.peak), ra: db(sx.rms), rb: db(sy.rms), res: sx.rms ? db(d / sx.rms) : d ? 0 : -Infinity, band: worst, at, bad: sy.bad, err: [...a.err, ...b.err], len: x.length === y.length, clip: sy.peak > 1, ma: a.ms, mb: b.ms });
}
const f = (v, n = 1) => (v === -Infinity ? '-inf' : v.toFixed(n));
rows.sort((p, q) => q.res - p.res);
console.log(`reference: Chromium ${ia.engine}, ${rows.length} sounds\n`);
if (md) console.log('| Sound | Peak Chromium / native (dBFS) | RMS (dBFS) | Residual (dB) | Largest band difference (dB) |\n|---|---|---|---|---|');
for (const r of rows) console.log(md ? `| ${r.name} | ${f(r.pa, 2)} / ${f(r.pb, 2)} | ${f(r.ra, 2)} / ${f(r.rb, 2)} | ${f(r.res)} | ${f(r.band, 2)} at ${Math.round(r.at)} Hz |`
  : r.name.padEnd(34) + ` peak ${f(r.pa, 2).padStart(7)} ${f(r.pb, 2).padStart(7)}   rms ${f(r.ra, 2).padStart(7)} ${f(r.rb, 2).padStart(7)}   residual ${f(r.res).padStart(7)}   band ${f(r.band, 2).padStart(6)} @${Math.round(r.at)}` + (r.bad ? ` NOT FINITE ${r.bad}` : '') + (r.err.length ? ' ERR ' + r.err.join('; ') : '') + (r.len ? '' : ' LENGTH') + (r.clip ? ' CLIPS' : ''));
const med = k => { const v = rows.map(r => r[k]).sort((a, b) => a - b); return v[v.length >> 1]; }, mx = g => rows.reduce((p, r) => Math.max(p, g(r)), 0);
console.log(`\nresidual: median ${f(med('res'))} dB, worst ${f(rows[0].res)} dB (${rows[0].name})`);
console.log(`peak difference: worst ${f(mx(r => Math.abs(r.pa - r.pb)), 3)} dB; RMS difference: worst ${f(mx(r => Math.abs(r.ra - r.rb)), 3)} dB; band difference: worst ${f(mx(r => Math.abs(r.band)), 2)} dB`);
console.log(`not finite: ${rows.filter(r => r.bad).length}; above full scale: ${rows.filter(r => r.clip).length}; swallowed exceptions: ${rows.filter(r => r.err.length).length}`);
