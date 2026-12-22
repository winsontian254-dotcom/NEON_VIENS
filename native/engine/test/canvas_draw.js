// Draws one 960 x 640 sheet with every Canvas 2D feature the game uses that Babylon Native lacked. The same function
// runs in Babylon Native (canvas_native.js) and in Chromium (canvas_chromium.cjs), so the two pictures can be compared.
function drawCanvasSheet(g, w, h, mk) {
  const cell = (i, label) => { const x = (i % 4) * 240, y = Math.floor(i / 4) * 160; g.save(); g.fillStyle = '#e9e6ff'; g.font = '14px "Share Tech Mono", monospace'; g.fillText(label, x + 8, y + 152); g.restore(); return [x, y]; };
  g.fillStyle = '#0a0618'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#2a2050'; g.lineWidth = 1; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 240, 0); g.lineTo(i * 240, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 160); g.lineTo(w, i * 160); g.stroke(); }
  let x, y;
  [x, y] = cell(0, 'ellipse');
  g.fillStyle = '#ff2bd6'; g.beginPath(); g.ellipse(x + 60, y + 60, 40, 20, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#19f0ff'; g.lineWidth = 3; g.beginPath(); g.ellipse(x + 160, y + 60, 50, 22, Math.PI / 5, 0, Math.PI * 1.5); g.stroke();
  g.fillStyle = '#ffb238'; g.beginPath(); g.ellipse(x + 60, y + 115, 40, 16, 0, Math.PI, 7); g.fill();
  g.beginPath(); g.moveTo(x + 120, y + 115); g.ellipse(x + 170, y + 115, 30, 14, 0, Math.PI, 0, true); g.stroke();
  [x, y] = cell(1, 'bezierCurveTo (heart)');
  g.fillStyle = '#ff2bd6'; g.beginPath(); g.moveTo(x + 120, y + 130); g.bezierCurveTo(x + 40, y + 60, x + 80, y + 20, x + 120, y + 70); g.bezierCurveTo(x + 160, y + 20, x + 200, y + 60, x + 120, y + 130); g.fill();
  [x, y] = cell(2, 'textAlign');
  g.strokeStyle = '#ffb238'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 120, y + 10); g.lineTo(x + 120, y + 135); g.stroke();
  g.fillStyle = '#ffffff'; g.font = 'bold 22px Orbitron, sans-serif'; ['left', 'center', 'right', 'start', 'end'].forEach((a, i) => { g.textAlign = a; g.fillText(a, x + 120, y + 30 + i * 24); }); g.textAlign = 'left';
  [x, y] = cell(3, 'textBaseline');
  g.strokeStyle = '#ffb238'; g.beginPath(); g.moveTo(x + 4, y + 70); g.lineTo(x + 236, y + 70); g.stroke(); g.font = '700 22px Rajdhani, sans-serif';
  ['top', 'middle', 'alphabetic', 'bottom'].forEach((b, i) => { g.textBaseline = b; g.fillText(b.slice(0, 4) + 'g', x + 8 + i * 57, y + 70); }); g.textBaseline = 'alphabetic';
  [x, y] = cell(4, 'shadowBlur: text');
  g.shadowColor = '#ff2bd6'; g.shadowBlur = 24; g.fillStyle = '#ff6ae0'; g.font = 'bold 40px Orbitron, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('NEON', x + 120, y + 70); g.shadowBlur = 0;
  [x, y] = cell(5, 'shadowBlur: strokeRect, fill');
  g.strokeStyle = '#19f0ff'; g.shadowColor = '#19f0ff'; g.shadowBlur = 14; g.lineWidth = 4; g.strokeRect(x + 24, y + 24, 80, 96); g.fillStyle = '#3dffa8'; g.shadowColor = '#3dffa8'; g.beginPath(); g.arc(x + 170, y + 70, 24, 0, 7); g.fill(); g.shadowBlur = 0;
  [x, y] = cell(6, 'shadowOffset, clip + shadow');
  g.shadowColor = '#ff3355'; g.shadowOffsetX = 10; g.shadowOffsetY = 8; g.fillStyle = '#e9e6ff'; g.fillRect(x + 20, y + 30, 60, 60); g.shadowOffsetX = g.shadowOffsetY = 0;
  g.save(); g.beginPath(); g.rect(x + 120, y + 20, 100, 60); g.clip(); g.shadowBlur = 16; g.beginPath(); g.arc(x + 170, y + 80, 30, 0, 7); g.fill(); g.restore(); g.shadowBlur = 0; g.shadowColor = 'rgba(0,0,0,0)';
  [x, y] = cell(7, 'setLineDash');
  g.strokeStyle = '#19f0ff'; g.lineWidth = 3; g.setLineDash([10, 6]); g.strokeRect(x + 16, y + 16, 90, 60); g.setLineDash([2, 5]); g.beginPath(); g.moveTo(x + 16, y + 100); g.lineTo(x + 220, y + 120); g.stroke(); g.setLineDash([8, 8]); g.beginPath(); g.arc(x + 170, y + 50, 34, 0, 7); g.stroke(); g.setLineDash([]);
  [x, y] = cell(8, 'lighter');
  g.save(); g.globalCompositeOperation = 'lighter'; [['#c02020', 90, 50], ['#20c020', 130, 50], ['#2020c0', 110, 84]].forEach(([c, a, b]) => { g.fillStyle = c; g.beginPath(); g.arc(x + a, y + b, 34, 0, 7); g.fill(); }); g.restore();
  [x, y] = cell(9, 'destination-in fade');
  { const c = mk(200, 120), q = c.getContext('2d'); q.fillStyle = '#ffb238'; for (let i = 0; i < 10; i++) q.fillRect(i * 20, 0, 12, 120); q.globalCompositeOperation = 'destination-in'; const f = q.createLinearGradient(0, 20, 0, 120); f.addColorStop(0, 'rgba(0,0,0,1)'); f.addColorStop(1, 'rgba(0,0,0,.1)'); q.fillStyle = f; q.fillRect(0, 0, 200, 120); g.drawImage(c, x + 20, y + 14); }
  [x, y] = cell(10, 'gradients');
  { const l = g.createLinearGradient(x, y, x + 240, y); l.addColorStop(0, '#19f0ff'); l.addColorStop(.5, '#ff2a6d'); l.addColorStop(1, '#ffb238'); g.fillStyle = l; g.fillRect(x + 10, y + 10, 220, 30); g.font = '900 30px Orbitron, sans-serif'; g.textAlign = 'center'; g.fillText('GRADIENT', x + 120, y + 62); const r = g.createRadialGradient(x + 120, y + 108, 2, x + 120, y + 108, 34); r.addColorStop(0, '#fff'); r.addColorStop(1, 'rgba(255,43,214,0)'); g.fillStyle = r; g.fillRect(x + 80, y + 78, 80, 60); }
  [x, y] = cell(11, 'fillText maxWidth');
  g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = 'bold 40px Orbitron, sans-serif'; g.fillText('MEMORY INSURANCE', x + 10, y + 50, 220); g.strokeStyle = '#ffb238'; g.lineWidth = 1; g.strokeRect(x + 10, y + 20, 220, 60); g.font = '600 20px Rajdhani, sans-serif'; g.fillText('O₂+  ·  BREATHE PREMIUM', x + 10, y + 104);
  [x, y] = cell(12, 'CJK fallback');
  g.font = 'bold 34px Orbitron, sans-serif'; g.fillStyle = '#ff2bd6'; g.fillText('ネオン 酸素', x + 10, y + 50); g.fillText('霓虹血脉', x + 10, y + 100);
  [x, y] = cell(13, 'translucent rects, rgba()');
  { let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; g.fillStyle = '#33343d'; g.fillRect(x + 10, y + 10, 220, 125); for (let i = 0; i < 6000; i++) { g.fillStyle = r() < .5 ? 'rgba(0,0,0,' + (.08 + r() * .14) + ')' : 'rgba(255,235,225,' + (.03 + r() * .06) + ')'; g.fillRect(x + 10 + r() * 216, y + 10 + r() * 121, 4, 4); } }
  [x, y] = cell(14, 'get / putImageData');
  { const c = mk(100, 100), q = c.getContext('2d'); q.fillStyle = '#19f0ff'; q.fillRect(0, 0, 100, 100); q.fillStyle = '#ff2bd6'; q.fillRect(25, 25, 50, 50); const im = q.getImageData(0, 0, 100, 100); for (let i = 0; i < im.data.length; i += 4) { const p = i / 4; if (((p % 100) + (p / 100 | 0)) % 10 < 3) { im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; } } q.putImageData(im, 0, 0); g.drawImage(c, x + 20, y + 20); g.drawImage(c, 25, 25, 50, 50, x + 140, y + 30, 80, 80); }
  [x, y] = cell(15, 'transforms, quadratic, joins');
  g.save(); g.translate(x + 60, y + 70); g.rotate(.5); g.scale(1.4, .8); g.strokeStyle = '#3dffa8'; g.lineWidth = 6; g.lineJoin = 'round'; g.strokeRect(-26, -26, 52, 52); g.restore();
  g.strokeStyle = '#ffb238'; g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + 130, y + 110); g.quadraticCurveTo(x + 170, y + 0, x + 220, y + 110); g.stroke(); g.lineCap = 'butt'; g.lineJoin = 'miter';
}
if (typeof module !== 'undefined') module.exports = drawCanvasSheet;
