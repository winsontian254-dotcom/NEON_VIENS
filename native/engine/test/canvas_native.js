// Babylon Native side of the canvas comparison. Usage: ./Playground app:///Scripts/nv/native_fonts.js app:///Scripts/nv/canvas_draw.js app:///Scripts/nv/canvas_native.js
(async () => {
  const engine = new BABYLON.NativeEngine(), scene = new BABYLON.Scene(engine); new BABYLON.FreeCamera('c', BABYLON.Vector3.Zero(), scene);
  await NV_LOAD_FONTS();
  const mk = (w, h) => { const c = engine.createCanvas(w, h); return c; };
  let n = 0;
  engine.runRenderLoop(() => {
    scene.render();
    if (++n !== 3) return;
    try {
      const c = mk(960, 640), g = c.getContext('2d'), t0 = performance.now();
      drawCanvasSheet(g, 960, 640, mk); const t1 = performance.now();
      const im = g.getImageData(0, 0, 960, 640), t2 = performance.now(), out = TestUtils.getOutputDirectory() + '/canvas_native.png';
      TestUtils.writePNG(new Uint8Array(im.data.buffer), 960, 640, out);
      console.log('[canvas] webgl context: ' + c.getContext('webgl') + ', default fillStyle: ' + mk(4, 4).getContext('2d').fillStyle);
      console.log('[canvas] record ' + (t1 - t0).toFixed(1) + ' ms, flush + read back ' + (t2 - t1).toFixed(1) + ' ms, wrote ' + out); TestUtils.exit(0);
    } catch (e) { console.log('[canvas] FAIL ' + e + '\n' + e.stack); TestUtils.exit(1); }
  });
})().catch(e => { console.log('[canvas] FAIL ' + e + '\n' + e.stack); TestUtils.exit(1); });
