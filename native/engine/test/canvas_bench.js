/* Cost of recording Canvas 2D calls (no GPU work until flush). */
(() => { const c = new _native.Canvas(); c.width = c.height = 512; const g = c.getContext('2d'), T = (n, k, f) => { const t = performance.now(); for (let i = 0; i < k; i++) f(i); console.log('[bench] ' + n + ': ' + ((performance.now() - t) / k * 1000).toFixed(2) + ' us each'); };
g.fillStyle = '#102030'; T('empty getter', 20000, () => g.globalAlpha); T('fillRect', 20000, i => g.fillRect(i % 500, i % 400, 2, 2)); T('fillStyle #hex', 20000, i => { g.fillStyle = '#a0b0c0'; }); T('fillStyle rgba()', 20000, i => { g.fillStyle = 'rgba(10,20,30,.25)'; });
let t = performance.now(); g.getImageData(0, 0, 1, 1); console.log('[bench] flush + read back after 20000 rects ' + (performance.now() - t).toFixed(1) + ' ms');
T('arc + fill', 5000, i => { g.beginPath(); g.arc(i % 500, 100, 3, 0, 7); g.fill(); }); T('line + stroke', 5000, i => { g.beginPath(); g.moveTo(i % 500, 0); g.lineTo(200, 300); g.stroke(); });
t = performance.now(); g.getImageData(0, 0, 1, 1); console.log('[bench] flush + read back after 5000 arcs and 5000 strokes ' + (performance.now() - t).toFixed(1) + ' ms'); TestUtils.exit(0); })();
