# native/ui: the game's HTML interface without a browser

Gives the game a `window` and a `document`, lays its HTML out with its own CSS, paints it over the 3D view and turns touches,
mouse and keys into DOM events. Why it is built this way, with the measurements: `DECISION.md`.

| Path | What it is |
|---|---|
| `src/` -> `dist/nvui.js` | the UI core in plain JavaScript, joined by `node build.cjs` (no dependencies). Never edit `dist/` |
| `host-babylon.js` | connects it to Babylon Native: canvases, images, fonts, and the overlay drawn after the game's scene |
| `cpp/`, `patches/` | the native player of the display list (`UiPlay`), fast distance fields for glyphs (`FastSdf.h`), and the lines that hook them into Babylon Native's Canvas polyfill |
| `fonts/` | the game's three fonts, Chinese and symbols as TTF, with their licences; `fonts.json` is the list to load |
| `tools/` | tests, see below |
| `shots/` | comparison pictures: Chromium on top, native/ui below |

## Using it in the app
```js
// before Babylon.js                                          (dist/nvui.js and host-babylon.js are loaded)
NVUIHost.install({ width, height, dpr, coarse: true, userAgent, language, hash, host: { keyboard(show, info), openURL(url), reload(), vibrate(ms), clipboard(text) } });
// width / height in CSS pixels, dpr = device pixels per CSS pixel. Fonts: every entry of fonts/fonts.json with data = its file as an ArrayBuffer (keep `fallback`
// and `lang`: they pick the Simplified or the Traditional shapes), plus the phone's own sans and monospace fonts as { generic: 'sans' | 'sans-bold' | 'mono' }
NVUIHost.fonts(list);
NVUI.load(cssText, bodyHtml);                                 // the <style> text and the <body> markup of index.html
// ... Babylon.js, native/engine/shim.js, the script blocks of index.html ...
NVUI.loaded();                                                // DOMContentLoaded and load
NVUIHost.attach(NV.G.engine);                                 // as soon as the game has made its engine: draws the UI in every frame
// input, CSS pixels
NVUI.pointer('down' | 'move' | 'up' | 'cancel', x, y, id, 'touch' | 'mouse'); NVUI.wheel(x, y, dx, dy);
NVUI.key(true, 'KeyW', 'w', { shiftKey: false }); NVUI.insertText('from the soft keyboard'); NVUI.resize(w, h, dpr); NVUI.visibility(false);
```
The Canvas polyfill needs `patches/0001-canvas-display-list.patch` (it contains the files of `cpp/`), on top of `native/engine/patches`.
Check again after that patch changes; regenerate with `tools/make-patch.sh`. Without them `native/ui` still draws, through the ordinary Canvas 2D calls, but far too slowly for a game.

## Tests
`node tools/snap.cjs [name-size ...] [--side]` lays out Chromium's DOM snapshots and compares every element's rectangle and the pixels ·
`node tools/ref.cjs <screen,...|all> <phone|desk>` makes those snapshots from the real game (Playwright) ·
`node tools/live.cjs <screen,...>` runs the game's own scripts on native/ui (3D replaced by Babylon's NullEngine) ·
`node tools/first-start.cjs` a true first start with empty storage, and insertion and repainting on an otherwise quiet page ·
`node tools/events.cjs` touch, drag scrolling, fling, mouse, wheel, keys, text input, joystick ·
`node tools/repaint.cjs` proves that repainting only the changed parts gives the same picture as painting everything ·
`node tools/perf.cjs` cost of a HUD frame (`NULLCANVAS=1`: our JavaScript only) ·
`tools/build-native-test.sh`, `tools/native-snap.sh`, `tools/native-game.sh` the same inside a Linux build of Babylon Native ·
`tools/screens.cjs` is the list of screens. Node tests need `@napi-rs/canvas` (MIT, not vendored; `UIMOD` names its folder).

The app's V8 has no ICU: no `\p{...}` in regular expressions and no internationalisation object. Node and JavaScriptCore accept both, so
`build.cjs` refuses them instead of a test. `tools/subset-cjk.py` cuts the Chinese fonts again after new translations: **a character that is
not in the font shows as an empty box** (unless the phone's font is added as one more fallback, which also covers what players type).

## How close it is
Truth is the real game in Chromium. 31 screens, two steps of the character creator, and title, Settings and
a dialogue in both kinds of Chinese (`_zh` Simplified, `_tw` Traditional), at 915 x 412 (pixel ratio 2) and 1280 x 720. "Boxes right" = elements within half
a CSS pixel in position and size: 11,387 of 11,661 in all. The other numbers are the mean difference per pixel, 0 to 255, worst first; *Node* = our code
with a desktop canvas library, *Babylon Native* = the same page painted by Babylon Native's own NanoVG canvas (Linux, JavaScriptCore, software OpenGL).

| Screen | Boxes right, phone | Node | **Babylon Native** | Boxes right, desktop | Node | **Babylon Native** |
|---|---|---|---|---|---|---|
| create2 | 158/171 | 14.96 | 18.96 | 170/183 | 10.17 | 14.32 |
| create | 83/83 | 1.77 | 11.98 | 95/95 | 2.09 | 9.03 |
| graphics | 143/144 | 2.22 | 3.02 | 42/148 | 3.51 | 3.87 |
| settings | 119/119 | 1.94 | 2.72 | 139/139 | 1.77 | 3.73 |
| dossier | 766/767 | 2.19 | 2.44 | 781/887 | 2.78 | 3.69 |
| title_zh | 35/35 | 2.17 | 2.52 | 39/39 | 1.68 | 3.60 |
| auth | 54/54 | 2.16 | 3.56 | 58/58 | 2.05 | 2.83 |
| confirm | 41/41 | 3.05 | 3.43 | 45/45 | 2.23 | 2.69 |
| chapters | 46/46 | 2.82 | 3.26 | 51/51 | 2.29 | 2.79 |
| title_tw | 35/35 | 3.07 | 2.68 | 39/39 | 1.76 | 3.10 |
| title | 35/35 | 1.98 | 2.44 | 39/39 | 1.64 | 3.03 |
| controls | 116/116 | 1.16 | 1.94 | 141/141 | 1.54 | 2.99 |
| dialogue_tw | 26/30 | 2.51 | 2.97 | 26/30 | 1.87 | 2.07 |
| settings_tw | 119/119 | 2.34 | 2.96 | 138/139 | 1.83 | 2.14 |
| challenges | 74/82 | 2.06 | 2.90 | 86/86 | 2.21 | 2.48 |
| dialogue_zh | 26/30 | 2.43 | 2.87 | 26/30 | 1.76 | 1.96 |
| benchmark | 48/48 | 2.00 | 2.71 | 52/52 | 2.18 | 2.70 |
| settings_zh | 119/119 | 2.06 | 2.67 | 138/139 | 1.76 | 2.09 |
| splash | 9/9 | 2.33 | 2.60 | 9/9 | 1.25 | 1.87 |
| market | 816/818 | 1.51 | 2.47 | 825/827 | 2.39 | 2.58 |
| card | 9/9 | 1.08 | 2.56 | 10/10 | 1.12 | 2.33 |
| cursor | 80/80 | 1.82 | 2.52 | 84/84 | 1.88 | 2.37 |
| pause | 202/202 | 1.77 | 2.38 | 211/211 | 2.07 | 2.50 |
| journal | 88/88 | 0.84 | 2.37 | 93/93 | 1.68 | 2.49 |
| access | 72/72 | 1.65 | 2.37 | 76/76 | 1.95 | 2.37 |
| language | 16/16 | 2.29 | 2.31 | 16/16 | 1.19 | 1.78 |
| achievements | 597/597 | 1.17 | 2.06 | 602/602 | 1.62 | 2.30 |
| slots | 74/74 | 0.76 | 2.12 | 79/79 | 1.83 | 2.30 |
| breach | 244/244 | 1.11 | 1.86 | 256/256 | 0.96 | 2.26 |
| achstats | 162/162 | 1.12 | 1.83 | 167/167 | 1.88 | 2.18 |
| rewards | 131/131 | 1.20 | 1.87 | 136/136 | 1.83 | 2.17 |
| term | 213/213 | 1.01 | 2.10 | 222/222 | 0.86 | 1.96 |
| order | 237/237 | 0.86 | 1.67 | 250/250 | 0.78 | 1.99 |
| pick | 208/208 | 0.86 | 1.92 | 219/219 | 0.78 | 1.92 |
| hud | 186/186 | 0.83 | 1.57 | 195/195 | 0.70 | 1.59 |
| results | 43/43 | 0.96 | 1.57 | 40/40 | 1.21 | 1.52 |
| nuallink | 67/67 | 0.81 | 0.96 | 73/73 | 1.13 | 1.20 |
| credits | 81/83 | 0.54 | 1.19 | 81/83 | 0.34 | 1.06 |
| dialogue | 30/30 | 0.61 | 1.01 | 30/30 | 0.60 | 1.00 |

- `create`, `create2`: these are snapshots, which carry no canvases in Babylon Native, so the portraits, the card art and the 3D figure are absent
  from the picture. `shots/game-create2-phone.jpg` is the real thing with all of them.
- `graphics`, desktop: one row is 1 px lower because `≈` comes from another fallback font. `dossier`, desktop: one paragraph wraps to one more line.
- What is left elsewhere is mostly the missing blur behind windows, and slightly different glow and letter edges.
- While Chromium emulates a phone it rounds edges to CSS pixels; a phone rounds to device pixels, and so does the app. The tests switch to Chromium's way
  (`NVUI.snapCss`), otherwise every edge counts as a difference of one device pixel.

`shots/`: Chromium on top, ours below.
`bn-*` = painted **inside Babylon Native** from a snapshot (the minimap is empty for the reason above; no 3D behind) ·
`game-*` = **the whole game inside Babylon Native**, its own scripts, 3D and interface together, no Chromium half ·
`node-*` = painted in **Node**, not in Babylon Native.

## What it costs
Inside Babylon Native on this PC (JavaScriptCore, software OpenGL, 1830 x 824), milliseconds, median / 95th percentile. No phone was measured.

| | Animations | Style and layout | Recording | Playing and submitting | Sum of medians |
|---|---|---|---|---|---|
| HUD changing every frame | .44 / 1.1 | 1.9 / 5.8 | 2.7 / 9.0 | .8 / 2.4 | 5.9 |
| Black market open over it | .33 / .8 | 1.4 / 2.1 | 4.1 / 8.3 | .9 / 1.9 | 6.7 |
| Everything repainted, HUD | .37 / .5 | 1.5 / 5.1 | 3.5 / 7.1 | 1.0 / 3.0 | 6.3 |
| Everything repainted, market | .33 / .6 | 1.1 / 8.4 | 4.6 / 12 | 1.8 / 36 | 7.8 |
| **The frame the market opens** | .3 | 94 | 19 | 22 | **135, once** |

Opening the market used to cost 474 ms for glyphs alone; `FastSdf.h` made that 14 to 22 ms. What remains is the first layout of 800 elements.
The timings vary by about a third from run to run, because this machine is shared.

## What works
All screens above, produced by the game's own code; the title, Settings, creator with its 3D figure, dialogue, HUD, market and command prompt also with
the live game behind them. Touch, drag scrolling and fling, mouse, wheel, keys, focus, text input, joystick and two-finger look (`tools/events.cjs`).
Simplified and Traditional Chinese, switched while running. Repainting only what changed.

## What does not
- `backdrop-filter`: windows are not blurred behind. `hue-rotate`, `brightness`, `saturate`: ignored in Babylon Native. `drop-shadow` is drawn as a
  soft shadow of the element's boxes; none for text and pictures. SVG turbulence and displacement (the torn edge of the logo) are left out.
- A clip shape cuts boxes exactly, but text and pictures only to its bounding rectangle; shapes with an inward corner likewise.
- An element with `opacity` fades each of its parts, not the finished group, so overlapping parts show through each other.
- `element.animate()` does nothing. No text selection, no scroll bars. A `<select>` steps through its options unless the host supplies `pickOption`.
- Chinese bold is the regular weight, thickened. No text shaping: fine for the game's languages, wrong for Arabic or Hindi.
- The game lowers the resolution of the whole back buffer when it is slow, and the interface blurs with it. It needs its own full-size target, or that
  feature off in the app.
- The Android app has not been tried on a real phone, and V8 with OpenGL ES has not been measured.
- Multiplayer, accounts, the benchmark run and most levels were not played here.

## Licences
| What | Licence | Shipped |
|---|---|---|
| `src/`, `cpp/`, `host-babylon.js`, `tools/` | written for this game, nothing third-party in it | yes, except `tools/` |
| Orbitron, Rajdhani, Share Tech Mono (163 KB) | SIL OFL 1.1, `fonts/OFL-*.txt` | yes |
| Noto Sans SC, TC (671 + 786 KB; 447 + 510 KB compressed), cut to the 2392 and 2456 characters the game uses | SIL OFL 1.1, `fonts/OFL-noto-sans-sc-tc.txt` | yes |
| Noto Sans, Math, Symbols, Symbols 2, 20 signs merged into one 5 KB file | SIL OFL 1.1, `fonts/OFL-noto-sans-symbols.txt` | yes |
| NanoVG, fontstash (zlib), stb_truetype (MIT or public domain): already in Babylon Native, changed by the patch | as named | as part of Babylon Native |
| `@napi-rs/canvas` (MIT), Playwright (Apache-2.0), fontTools (MIT) | tests and tools only | no |
