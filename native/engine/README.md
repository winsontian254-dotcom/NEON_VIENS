# native/engine: the game's 3D on Babylon Native

The unmodified script blocks of `index.html` run on `BABYLON.NativeEngine` (Babylon.js 9.38.1, Babylon Native commit
`b1b7255`). Three parts:

| File | What it is |
|---|---|
| `patches/0001-neon-veins.patch` | `git diff` of the Babylon Native checkout (Canvas 2D gaps, one rendering bug, test hooks in the Linux Playground) |
| `shim.js` | runs after Babylon.js and its loaders, before the game: `new BABYLON.Engine(canvas, ...)` builds a `NativeEngine` |
| `test/` | the test harness for Linux. `dom_stub.js` is a throw-away DOM; `native/ui` and `native/audio` are the real thing |

Everything below was run on Linux with JavaScriptCore and Mesa's software GPU. That build uses the same bgfx backend and the
same shader path as Android (OpenGL ES 3.0 through EGL, GLSL ES 300), but **nothing here has run on a phone, on a hardware
GPU, or on V8**.

## Order of the patches
1. `native/engine/patches/0001-neon-veins.patch`
2. `native/ui/patches/0001-canvas-display-list.patch` (since 21:19 on 22 December it contains `UiPlay.*` and `FastSdf.h` itself)

Both change `Polyfills/Canvas`, in different places. They apply cleanly to commit `b1b7255` in either order; use this one,
because the UI patch is written on top of the engine patch. Built together, the canvas sheet, the creator's figure and the city
came out as with the engine patch alone. `native/android/build.sh` applies them in this order.

## Rebuild and run (Linux)
```
git -C <babylonnative> checkout b1b7255 && git -C <babylonnative> apply <repo>/native/engine/patches/0001-neon-veins.patch
cmake --build /home/user/bn-build/linux --target Playground -j 2        # BN_BUILD=<dir> for another build folder
native/engine/test/run.sh game office "dev&allowgl&q=low&op=infiltrate&scene=HELIX%20OFFICE&layout=office" "frames: 60"
native/engine/test/run.sh cycle cyc "dev&allowgl&q=medium&op=infiltrate&scene=HELIX%20OFFICE&layout=office" 8
native/engine/test/run.sh canvas | dyntex | preview | bench
node native/engine/test/web_ref.cjs "<hash>" out.png 40 960 540 "<js run once with L>"   # the same level in Chromium / WebGL
python3 native/engine/test/pair.py native.png webgl.png pair.jpg        # side by side, with the mean difference (needs Pillow)
python3 native/engine/test/blank_frames.py log ./Playground ...         # counts black frames on the screen (with scale_test.js)
```
Pictures are written to `<build>/Apps/Playground/<name>.png`. The Playground got two environment variables for this:
`PLAYGROUND_SIZE=960x540` and `PLAYGROUND_NO_BOOTSTRAP=1` (the command line brings its own Babylon.js, so that the start-up
order of `native/README.md` is the one tested).

## What the patch does
**Rendering** (`Core/Graphics/Source/DeviceImpl.cpp`)
- A new hardware scaling level or a resize made Babylon Native throw away the whole recorded frame. Everything drawn off
  screen in that frame was lost with it: all canvas textures painted in the same JavaScript task stayed black for good (the
  game sets its resolution right before it builds a level). The recorded commands now run first, without being presented, and
  the previous picture stays up for that one frame.

**Canvas 2D** (`Polyfills/Canvas`, all of it used by the game unless marked *)
- new: `ellipse`, `bezierCurveTo`, `arcTo`*, `resetTransform`*, `textAlign`, `textBaseline`, `globalCompositeOperation`,
  `lineDashOffset`*, the `maxWidth` argument of `fillText`
- were accepted but not drawn: `shadowBlur` / `shadowColor` / `shadowOffset*` (the neon glow of every sign) and `setLineDash`
- were wrong: `quadraticCurveTo` (the curve bulged too far), gradients outside their first and last stop (they repeated
  instead of clamping), a path that starts with `lineTo`, glyphs that came out black when a string filled the glyph atlas,
  `getContext('webgl')` (returned a 2D context; now `null`), the default `fillStyle` (white; now black)
- fonts: the whole CSS family list and the weight are used. Register faces as `_native.Canvas.loadTTF('Orbitron:700', data)`;
  names that start with `fallback:` supply missing glyphs (Chinese, Japanese, `₂`), and `.ttc` collections load
- `drawImage(canvas)` samples the other canvas on the GPU instead of reading it back; it also takes a DOM layer's own element
  that keeps the native object in `_native` or `_img`
- render targets of a burst of canvases are bounded: past 96 MB created in one frame the recorded work is flushed
- `drawNativeTexture(texture, bottomUp, x, y, w, h)`: draws a render target texture (used by `shim.js`)
- faster: translucent solid fills are batched into one draw call, `rgba()` strings are parsed without a regular expression,
  blurs only touch the area around the shape (the city's sign atlases took over a minute on the software GPU before)

Not done: text filled with a gradient takes the wrong colours; `source-in`, `source-out`, `destination-in`,
`destination-atop` and `copy` do not erase outside the shape; a shadow at the edge of a clip is a little weaker than in a
browser. The game does none of these in a texture (its one `destination-in` covers the whole canvas).

## What `shim.js` does
- `BABYLON.Engine` becomes a function that returns the `NativeEngine`; statics and `instanceof` keep working.
- **A second engine on another canvas** (`NV.Human.preview`, the character creator) is the first one behind a Proxy: its scene
  renders into a texture at the start of each frame, and the texture is drawn into that canvas.
- **Canvas memory**: a `DynamicTexture`'s canvas is a GPU render target here, several times the size of the texture. It is given
  back right after `update()` (12 frames later when that happens inside a frame); painting again gets a new, empty canvas. One tiny
  canvas always stays, because canvases share their shaders and uniforms only while one of them is alive.
- Fills in or replaces `URLSearchParams` (the runtime's neither decodes `%20` nor knows a key without `=`), `btoa`,
  `queueMicrotask`, `structuredClone`, `requestAnimationFrame`.
- Set `globalThis.NV_GPU_NAME` (the renderer string of the graphics driver) before it: the game picks its automatic graphics
  preset from that name.

## For the Android side
- Without a shader cache every start compiles about 56 shader programs for the city. Babylon Native has one
  (`Plugins/ShaderCache`, loaded and saved by its Embedding runtime); point it at a file in the app's cache folder.
- `XMLHttpRequest` in this runtime has only `addEventListener('loadend' | 'error' | 'readystatechange')`, no `onload`.
- `getImageData`, and a burst of canvases, make the JavaScript thread wait until the render thread reaches the end of its frame
  (`ForceMidFrameFlush`). The thread that calls `RenderFrame` must therefore never wait for JavaScript.

## Results (Linux, software GPU: not a measure of a phone)
Looked at next to WebGL, same level, same camera (`shots/`). Mean difference is per pixel, 0-255; what is left is the gun's
idle sway and animated parts.

| Picture | Preset | Mean difference |
|---|---|---|
| `city-same-pose.jpg`: chapter 2, x 590, z 670, yaw 0.6, 22:00, clear | low | 2.3 (see anisotropy below) |
| `training-low.jpg`: Training Zone with JUNO | low | 2.4 |
| `boss-high.jpg`: Warden-3 with its shield up | high | 4.4 (the rings turn) |
| `office-low.jpg`, `arena-ultra.jpg` (enemies, shadows, bloom, grain, MSAA) | low, ultra | by eye only: the enemies move |
| `canvas-2d.jpg`: every Canvas 2D feature | - | shapes 0.1-3.7 (dash phase), text 1-22 (glyph edges); text filled with a gradient is wrong |

Also looked at, without a WebGL twin: the title, the apartment, a clinic with an NPC, the seawall with bubbles, a noodle bar and
a club interior, shooting a guard, the character creator's figure (`creator-second-engine.jpg`). No errors were logged in any of them.

| | draw calls per frame, native / WebGL | JavaScript ms in `scene.render`, native (JavaScriptCore) / Chromium (V8) |
|---|---|---|
| office, low | 116 / 121 | 27 / 16 |
| Training Zone, low | 135 / 135 | 20 / 9 |
| boss, high | 90 / 89 | 20 / 6 |
| city, low | 210 / 210 | 30 / 17 |

- **City loading**: 14-15 s to the first playable frame on an idle machine, 20-28 s when it was busy; the next city level in the same
  session 7-12 s. Painting the 66 textures of the city is 5 s of that on JavaScriptCore, nearly all of it the cost of calls
  from JavaScript into native code (3 us and up each).
- **Memory, city**: about 0.4 GB of live native allocations in the running level, 0.8 GB at the peak of the first load
  and 0.95 GB while a second city replaces the first (1.0-1.2 GB before the canvases were given back early and in portions). The software
  GPU frees textures late, so the peak on a phone may be lower; it has not been measured. Resident size 1.5-1.9 GB, including the software GPU's own textures
  and compiler; Chromium's processes add up to about 2.2 GB for the same level.
- **No leak found**: the office level started 10 times in a row stays at 170-200 MB live and the resident size levels off after the fifth;
  the city 4 times in a row returns to 400-430 MB each time (measured just before the 96 MB limit went in; two city levels after it end at 407 MB). Errors 0, scenes 2, effects constant.
- **Resolution changes**: 60 changes in a running level, 5600 samples of the screen, none dark.

## Known differences and open points
- **Anisotropic filtering is all or nothing**: bgfx uses the driver's maximum (16x) for any level above 1, where the game asks for 2x at Low.
  Facades look sharper than in WebGL. The picture above was compared with WebGL set to 16x; at the game's own 2x the mean
  difference was 7.7, all of it facades. What it costs on a phone is unknown; `very low` and below turn it off.
- Cardboard VR (split screen, lens distortion) was not run. Neither were WebXR, multiplayer avatars, driving, or a whole mission.
- Losing the graphics device (not just the window) was not tested. Canvas textures cannot be repainted after that, except by restarting the level.
- Fonts: the test uses `native/ui/fonts` and a CJK font of the test machine. The app has to register its own.
