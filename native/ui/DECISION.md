# How the game's HTML interface is drawn natively

**Choice: our own small browser core in plain JavaScript (DOM, CSS cascade, layout, painting) that records a display
list, and one C++ function that plays that list through the NanoVG copy already inside Babylon Native.**
Everything the game shows is produced by the game's own code; no screen is copied by hand and `index.html` is untouched.

## What the game needs (measured)
Counted in `index.html` with css-tree and grep, checked against the running game in Chromium.

| Area | Numbers |
|---|---|
| CSS | 145 KB, 1434 rules, 1631 selectors, 5609 declarations (5437 outside `@keyframes`), 114 properties |
| Values | `var()` 905, `clamp()` 90, `calc()` 96, `min()` 45, `env()` 12, `color-mix()` 2; units px 2394, % 572, em 245, vw 146, vh 81, fr 41 |
| Layout | flex 164, block 74, grid 41 (`repeat`, `minmax`, `fr`), inline-block 10, absolute 145, fixed 13, sticky 2, tables 2, line clamp 2, `zoom` 6 |
| Selectors | descendant 1675, child 21, `+` 4, `~` 1; `:hover` 33, `:empty` 10, `:not()` 7, `:nth-*` 8, `::before` 33, `::after` 24 |
| Painting | linear gradients 73 (13 repeating), radial 13, conic 1, box-shadow 91, text-shadow 64, clip-path 52, transform 136, opacity 116, filter 35, masks 7, `mix-blend-mode` 2 |
| Motion | 47 `@keyframes`, 74 `animation`, 49 `transition` |
| DOM use | `innerHTML` 104, `textContent` 102, `querySelector` 249 + `All` 79, `classList` 182, `dataset` 93, `appendChild` 44, `remove` 116, `closest` 12, `MutationObserver` 2, `getComputedStyle` 2, geometry calls 28, 95 `addEventListener` with 34 event types, 79 `.onclick =` |
| Elements | mostly `div span b button p i small`; 22 `input`, 1 `select`, 2 tables, 6 `canvas`, 10 inline `svg` (one with masks, gradients, filters) |

## Options
| | RmlUi (MIT, C++) | litehtml (BSD-3, C++) | JS DOM + Yoga or Taffy (MIT) | **Own core in JS** |
|---|---|---|---|---|
| Declarations whose property and value it knows | 90.5% | 89.6% | layout only | all but those listed in README.md |
| What the missing part is | `text-shadow`, all 41 grids, `calc` / `clamp` / `min`, `clip-path`, `::before` / `::after` (57 rules); its own dialect (`border: 1px red`, `decorator`) | 47 keyframe animations, `transition`, `letter-spacing` (237), `clip-path`, `filter`, `zoom`, `pointer-events` | Yoga has no grid and no text flow; Taffy has no text flow; neither has CSS, painting or events | - |
| Changing the page each frame | good | made for documents: replace a subtree and lay out again | good | good, only the changed boxes |
| Glue still to write | rewriting 145 KB of CSS into RCSS (a fork of the game), a JS DOM | a JS DOM over C++ objects, events, animations, all missing CSS inside a 50,000-line C++ code base | DOM, cascade, inline text, painting, animation (most of the work) | all of it, once |
| Runs in Node for tests | no | no | needs WebAssembly, which is not certain in the phone's JS engine | yes, the same file |
| Size | about 1 MB | about 2 MB | 0.2-1 MB of wasm | 292 KB, 92 KB compressed |

Also considered and dropped: Blitz / Servo parts (Stylo is MPL-2.0, not permissive), Ultralight and Sciter (closed source),
linkedom (fine DOM, but it has no hook to know *what* changed, which is what makes a HUD cheap).

The first two look close at 90%, but the missing tenth is on every screen: without `clamp`, grid, letter spacing, clip paths
and generated content no screen of this game is recognisable. Both would have meant forking the CSS or a large C++ engine.

## Why the picture is drawn through a display list
The first version painted through Babylon Native's Canvas 2D API. The picture was right, the cost was not: one title screen took
**788 ms of JavaScript and 4.5 s of drawing** in the Linux test build, because every shadow and text glow was a chain of blur
passes, every clip-path was a mask made on the CPU, and drawing one canvas into another read the pixels back.
With the display list (`cpp/UiPlay.cpp`, 200 lines) the same screen takes **3 to 20 ms of JavaScript**
(all timings are in README.md):
- box shadows are NanoVG's box gradient and text glows use the distance-field font atlas: one draw each;
- convex clip paths are cut out of the shapes by geometry, in JavaScript;
- another canvas (the minimap) is sampled from its texture;
- distance fields of new glyphs are made by a linear-time transform instead of NanoVG's, which took 474 ms the first time the market opened;
- one JavaScript-to-C++ call per frame instead of several hundred.

## Text and Chinese
Latin text needs kerning only; Chinese needs no shaping at all, just the right glyph and the line-breaking rules (break between
characters, never before `，。）` or after `（`). So there is no HarfBuzz: advances and pair kerning are read from the font files in
JavaScript, and glyphs are drawn by NanoVG. Measured against Chromium, text is placed within half a pixel.

Chinese font: the app carries its own, **Noto Sans SC and TC (SIL OFL 1.1)**, cut to the characters the game uses: 671 KB and 786 KB (about 0.96 MB
together in the APK). The phone's own `/system/fonts/NotoSansCJK-Regular.ttc` was the first plan and was dropped: it has to be read whole into memory
(tens of megabytes; not measured here), it differs between phones and Android versions, NanoVG opens only the first of the typefaces inside such a file, and
a font format it cannot read would leave the game without Chinese. It is still useful as a last fallback for names and chat that players type.
The same character has different shapes in Simplified and Traditional, so the page's `lang` decides which font is asked first.

A script that needs shaping (Arabic, Hindi) would need HarfBuzz.

## Risks
- The core supports what this game uses, not all of CSS. New CSS in `index.html` can need new code here; `tools/snap.cjs` shows it as a
  rectangle that is off.
- Style and layout run in JavaScript on the game's thread. If a phone is too slow, `51-layout.js` is the part to move to C++; the
  display list boundary stays.
