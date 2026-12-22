// Dynamic textures made at different moments and in different ways; every quad must show its label on a coloured ground.
(async () => {
  const engine = new BABYLON.NativeEngine(), scene = new BABYLON.Scene(engine); const cam = new BABYLON.FreeCamera('c', new BABYLON.Vector3(0, 0, -10), scene); scene.clearColor = new BABYLON.Color4(.1, .1, .12, 1);
  await NV_LOAD_FONTS(); let n = 0; engine.runRenderLoop(() => { scene.render(); n++; });
  const quad = (i, label, mip, size, late, opt) => {
    const t = new BABYLON.DynamicTexture('dt' + i, { width: size, height: size }, scene, mip, mip ? BABYLON.Texture.TRILINEAR_SAMPLINGMODE : BABYLON.Texture.BILINEAR_SAMPLINGMODE), g = t.getContext();
    const paint = () => { g.fillStyle = ['#a02040', '#2060a0', '#208050', '#806020'][i % 4]; g.fillRect(0, 0, size, size); g.fillStyle = '#fff'; g.font = 'bold ' + size / 7 + 'px Orbitron'; g.textAlign = 'center'; g.fillText(label, size / 2, size / 2, size * .9); if (opt && opt.shadow) { g.shadowColor = '#fff'; g.shadowBlur = size / 10; g.fillText('glow', size / 2, size * .8); g.shadowBlur = 0; } t.update(); };
    late ? setTimeout(paint, 300) : paint();
    const p = BABYLON.MeshBuilder.CreatePlane('p' + i, { size: 1.7 }, scene), m = new BABYLON.StandardMaterial('m' + i, scene); p.position.set((i % 4) * 2 - 3, 2 - Math.floor(i / 4) * 2, 0);
    if (opt && opt.diffuse) { m.diffuseTexture = t; m.emissiveColor = new BABYLON.Color3(1, 1, 1); } else { m.emissiveTexture = t; m.disableLighting = true; } if (opt && opt.freeze) setTimeout(() => m.freeze(), 100); p.material = m; return t;
  };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  quad(0, 'first task', true, 256); quad(1, 'no mips', false, 256); quad(2, 'late paint', true, 256, true); quad(3, '1024', true, 1024);
  await wait(400);
  quad(4, 'later task', true, 256); quad(5, 'later, no mips', false, 256); quad(6, 'later 1024', true, 1024); quad(7, 'later, glow', true, 512, false, { shadow: 1 });
  for (let i = 0; i < 40; i++) { const t = new BABYLON.DynamicTexture('x' + i, { width: 512, height: 512 }, scene, true); t.getContext().fillRect(0, 0, 512, 512); t.update(); }
  quad(8, 'after 40 more', true, 256); quad(9, 'diffuse', true, 256, false, { diffuse: 1 }); quad(10, 'frozen', true, 256, false, { freeze: 1 }); quad(11, 'non-square ok', true, 128);
  await wait(1500);
  TestUtils.getFrameBufferData(d => { const f = TestUtils.getOutputDirectory() + '/dyntex.png'; TestUtils.writePNG(d, engine.getRenderWidth(), engine.getRenderHeight(), f); console.log('[dyntex] frames ' + n + ' wrote ' + f); TestUtils.exit(0); });
})().catch(e => { console.log('[dyntex] FAIL ' + e + '\n' + e.stack); TestUtils.exit(1); });
