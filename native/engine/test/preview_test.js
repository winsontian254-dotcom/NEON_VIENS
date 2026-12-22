/* The character creator's live figure (NV.Human.preview: a second BABYLON.Engine on its own canvas) while the title scene runs. Writes that canvas and the main picture. */
(() => {
  let pv = null, n = 0, done = false; const cv = document.createElement('canvas'); cv.width = 520; cv.height = 620; document.body.appendChild(cv);
  const iv = setInterval(() => {
    if (done || !NV.G.engine || !NV.G.active) return;
    if (!pv) { pv = 1; NV.Quality.setAll(Object.assign({}, NV.Quality.raw(), { dynRes: 0, auto: 0, scale: 1 })); NV.Human.preview(cv, NV.LOOK.norm({}), { still: 1, yaw: .5 }).then(p => { console.log('[preview] ' + (p ? 'started' : 'refused')); pv = p || 2; }, e => { console.log('[preview] FAIL ' + e + e.stack); }); return; }
    if (typeof pv !== 'object' || ++n < 60) return; done = true; clearInterval(iv);
    const dir = TestUtils.getOutputDirectory(), g = document.createElement('canvas'); g.width = 520; g.height = 620; const q = g.getContext('2d'); q.fillStyle = '#26304a'; q.fillRect(0, 0, 520, 620); q.drawImage(cv, 0, 0);
    TestUtils.writePNG(new Uint8Array(q.getImageData(0, 0, 520, 620).data.buffer), 520, 620, dir + '/preview.png');
    pv.set(NV.LOOK.PRESETS[1]); setTimeout(() => { pv.dispose(); const e = NV.G.engine; setTimeout(() => TestUtils.getFrameBufferData(d => { TestUtils.writePNG(d, e.getRenderWidth(), e.getRenderHeight(), dir + '/preview_main.png'); console.log('[preview] wrote, errors ' + (NV.G.errs || 0) + ' scenes ' + e.scenes.length); TestUtils.exit(0); }), 500); }, 500);
  }, 30);
})();
