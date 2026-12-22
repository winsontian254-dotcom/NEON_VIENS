# Neon Veins Native: the Android app

The app that carries Babylon Native: activity, surface, input, storage, network, and the APK build. No WebView.
Application id `com.neonveins.nativetest`, label "Neon Veins Native (test)": it installs next to the current app and shares nothing with it.

**Nothing here has run on a phone yet.** See "Tested and not tested" for what that leaves open.

## Status
- The APK holds the real game, with the interface, the sound and the 3D layer of the other three areas, and a self-test. The start screen offers SELF TEST, GAME · NORMAL and GAME · CARDBOARD.
- On Linux, with the same scripts, the same Babylon Native and an empty store, the game starts cleanly: language, splash, title, Training Zone, walking by touch, Home and back, no game errors. In Chinese too.
- `build.sh --clean` goes from the repo's files (Babylon Native and its dependencies cloned and patched) to a signed APK that passes all checks, in about 8 minutes with two jobs.
- Found by the tests and fixed, so worth keeping the tests for: an HTTP answer that was cut off counted as complete; a 401 to a request with a body lost the server's error text; wrongly sized controller arrays aborted the
  process in JNI; saving a large value was 100 times slower than it had to be; pausing could hang the app (see "Pause").

## Build
```
native/android/build.sh                                      # -> <folder of the repo>/bn-build/android/NeonVeinsNative-test.apk
native/android/build.sh --accept-android-sdk-license         # the first time, if the Android SDK is not installed
native/android/build.sh --no-game                            # only the self-test: NeonVeinsNative-selftest.apk
native/android/tests/run-tests.sh [--arm64] [--game]         # every test that needs no phone
```
Needs Linux x86_64, JDK 17+, CMake 3.22+, Ninja, Node with npm, Python 3.9+, git, curl. No Gradle and no Android Studio. `build.sh --help` lists the
environment variables (where the SDK, Babylon Native and its dependencies are, parallel jobs). Everything the build writes goes outside the repo.

- The game comes from the repo's `index.html` on every build: its script blocks become separate, unchanged files (`game/03-L936.js` = the fourth block,
  which starts at line 936, so "03-L936.js line 10" is line 945 of index.html). No copy is in git.
- The signing key is made in `<build folder>/keys/` on the first build and is not in git. Keep that folder: Android refuses an update signed with another key.
- The other areas are taken as they are in the repo: `native/engine/patches` and `shim.js`, `native/ui` (`dist/nvui.js`, `host-babylon.js`, `patches`, `cpp`, `fonts`) and `native/audio`. Rebuild `native/ui/dist/nvui.js` with that
  area's own `build.cjs` first if its sources changed. A change in the patches or in `native/ui/cpp` makes `build.sh` start from a fresh Babylon Native tree.
- For an update that installs over an older one, raise `versionCode` in `version.json`.

## Versions, sizes
All pinned in `versions.env`: Babylon Native `b1b7255`, Babylon.js 9.38.1, NDK 29.0.14206865, platform 35, build-tools 35.0.1; Android 8.0 (API 26) or newer, target API 34, arm64 only.

| In the APK (33.6 MB) | Size | Licence |
|---|---|---|
| `libv8android.so`, V8 11.0.226.16 (npm `@babylonjs/v8-android-jit-nointl-nosnapshot` 11.110.1) | 18.6 MB | BSD-3, **with a part under LGPL 2.1**, see below |
| `libneonveins.so`: this app's C++, Babylon Native, bgfx, glslang, SPIRV-Cross | 7.4 MB | MIT, BSD-2, BSD-3, Apache 2.0 |
| `libc++_shared.so` (NDK) | 1.4 MB | Apache 2.0 with LLVM exception |
| Babylon.js, loaders, materials | 16 MB, 2.8 MB packed | Apache 2.0 |
| the game's scripts and styles | 5.3 MB, 1.9 MB packed | - |
| the interface (`native/ui`) with its fonts: Orbitron, Rajdhani, Share Tech Mono, Noto Sans SC / TC and symbols | 2 MB, 1.1 MB packed | fonts: OFL 1.1 |

Libraries are stored unpacked, as Android recommends: the APK is bigger than one with packed libraries but takes less room once installed.

## Licences: one open problem
**`libv8android.so` breaks the project's rule (permissive licences only).** V8 since the end of 2022 contains the sine and cosine functions of glibc, LGPL 2.1 or later (`third_party/glibc`: three C files, their table is
3.5 KB). V8 builds them in by default with clang (`v8_use_libm_trig_functions = is_clang` in `gni/v8.gni`), the scripts the npm package was made with do not switch that off, and the table is in the binary: `tools/check_licences.py`
finds it, and `build.sh` prints the finding on every build. The npm package calls itself BSD-2 and Babylon Native's notice does not mention glibc.
The sentence about the "Lesser General Public License" in Babylon Native's `NOTICE.md` is something else: Microsoft's standard preamble, attached to no component.

What to do about it:
| | |
|---|---|
| **Build V8 11.0.226.16 with `v8_use_libm_trig_functions=false`** (recommended) | V8 then uses its older fdlibm functions (permissive), nothing else changes. Uses BabylonJS/v8-android-buildscripts with one more GN argument; the Google servers its source comes from answer from here. Several hours of computing, not done |
| QuickJS (MIT), supported by Babylon Native | Permissive and small, but it only interprets: too slow is the worry, not measured |
| Hermes (MIT), supported by Babylon Native as experimental | Same worry about speed; not tried |
| An older V8 (`v8-android-jit-nointl` 10.100.1, V8 10.0.139) | No glibc code (checked), but only 4 KB segments: cannot load on phones with 16 KB memory pages |
| JavaScriptCore (`jsc-android`) | Not a way out: JavaScriptCore itself is under the LGPL, and it has 4 KB segments |

Until then the app carries what the LGPL asks for, as far as an engineer can tell: its licence text, the origin of the source and the build scripts are in the app's licence list (`licenses/glibc-in-v8.md`), and the library is a separate, replaceable file. Whether that is
acceptable for a test app is the owner's decision.

`libneonveins.so`: no copyleft in the 1048 source and header files compiled into it (checked file by file by the same script). glslang's generated parser carries GNU Bison's text with the exception that allows use under any terms.
The licence texts of everything are in the app ("Open-source licences" on the start screen). ARCore is not used, although Babylon Native's build mentions it.
The Android SDK and NDK are build tools under Google's *Android Software Development Kit License Agreement* (`android-sdk-license`); `build.sh` only installs them when told that the licence is accepted. The arm64 tests also download Google's
Android 8.0 emulator image (same licence) and QEMU (GPL); JavaScriptCore of this machine (LGPL) runs the tests. None of these is in the app.

## JavaScript engine: V8
Compared: V8 and JavaScriptCore (`jsc-android` 250231, the version Babylon Native pins).
- **16 KB pages decide it.** The only `libjsc.so` published for arm64 has 4 KB segments, so phones with 16 KB memory pages cannot load it. V8's library is built for 16 KB.
- **Age**: that JavaScriptCore is from 2019, V8 11 from 2023. The game's syntax is conservative and would run on both, but Babylon.js moves on.
- **A large script**: V8 only scans functions at first and compiles each one when it is called. All 13 blocks (4.3 M characters) and Babylon.js (13.8 M) compile in the arm64 V8; the time it takes on a phone is
  shown by the self-test. If start-up turns out slow, V8's code cache (keep the compiled code of the last start) is the next step.
- **What V8's package lacks**: `Intl`. `host.js` fills in `toLocaleString` for numbers and dates; the game uses nothing else of it. A regular expression with `\p{...}` would be a syntax error.
- **Licence**: see above; JavaScriptCore would be worse.
- Size is V8's drawback: 18.6 MB against 5.8 MB.

## OpenGL ES or Vulkan
OpenGL ES 3.0 (bgfx): every phone in question has it, and it is what Babylon Native's own Android sample uses by default. Vulkan compiles and links for arm64 with `-DGRAPHICS_API=Vulkan` (tried; it has
never run). It would take: the flag in `build.sh`; the GPU name from Vulkan instead of `glGetString` (the game picks its quality preset from it); a second library or a fallback for phones with poor Vulkan drivers; and a comparison on
real phones. Worth trying if the self-test or the game is held up by the OpenGL driver.

## How it works
```
UI thread        GameActivity: touch, mouse, keys, controllers, gyroscope, text field, log
   |  Native.pointer / emit / pad (any thread, queued)
render thread    RenderThread: owns Babylon Native's Runtime and View, one frame per display refresh
   |  Babylon Native
JavaScript       HostServices.cpp (NVNative) -> host.js (localStorage, NVAndroid, navigator, fetch, NVHost) -> scripts of boot/<list>.txt
```
- The frame loop is not on the UI thread: a frame waits for the JavaScript that draws it, and building a level takes seconds; the UI thread would be reported as "not responding".
- The game runs in a process of its own (`:game`). Leaving it ends the process, `location.reload()` starts a new one through the start screen.
- Pause: the game gets `visibilitychange` and `pagehide` and up to 0.8 s to save, then the store is written to flash and JavaScript stops. **The render thread never just waits for JavaScript**: reading a canvas back makes JavaScript wait for the
  next frame, so both would stand still. During those 0.8 s it goes on drawing; touches, keys, Back and surface changes are only queued. A lost surface is given back and the picture goes on; the graphics context and everything loaded stay.
- Memory and times are in the log (Watch.java): a line with every mark of the game ("level ...: ready after ..."), whenever memory has grown by 64 MB, and once a minute. The log is a file, so the last lines are there even when Android has ended
  the app for using too much.
- **The interface stays sharp when the game lowers its resolution** (`game-view.js`). On a phone the game renders at about 45% of the screen's width and height (preset "low"), and less when a level runs slowly. In a browser only the 3D gets softer; here
  the interface is drawn into the same back buffer, so it got softer too, and not only through dynamic resolution. Now the back buffer keeps every pixel of the screen, the 3D goes into a texture of the size the game asked for, and the interface's scene
  draws that texture first. Turning dynamic resolution off (`dynRes: 0`) would not have done it: the game ignores that setting while its preset is automatic, and the preset's own scale stays. The game's dynamic resolution goes on working and
  no longer rebuilds the swap chain. Cost on a 2400 x 1080 screen: about 4.7 million more simple pixels per frame (one full-screen copy, and the interface blended at full size) and about 40 MB of graphics memory (calculated). With the software GPU here that is 52 instead of
  36 ms a frame at 1744 x 784; on a phone's GPU it should be a few milliseconds at most, which is an estimate. `NVView.sharp = false` goes back to the plain way, which Cardboard uses anyway.

### The speed report
"REPORT OF THE LAST RUN" on the start screen shows device, graphics driver, load time of every level, memory, errors and, every 15 seconds, a line like this one (from the software GPU here); COPY copies it, SHARE adds the whole log:
```
frames · level infiltrate · training: 12 a second, 95% within 96 ms, longest 98 ms · average (longest) in ms: game 1.3 (2), 3D 12.2 (18), HUD scripts 0.3 (0), HUD layout 0.0 (0), HUD drawing 2.5 (8),
driver 59.0 (70), GPU 58.3 (70) · 842 draws · 3D 319x144 on a screen of 1744x784, preset low
```
- On the JavaScript thread, one after the other: **game** (its logic, including what it writes into the HUD, and layout it forces by asking for sizes), **3D** (Babylon.js preparing the draw calls), **HUD scripts** (animations and frame callbacks of
  the interface), **HUD layout**, **HUD drawing** (recording, painting, uploading and the final copy). On the render thread: **driver** (bgfx giving the frame to OpenGL). **GPU** comes from the driver's timer, "unknown" where it has none.
- Reading it: the frame rate follows the longer of the JavaScript sum and the driver or GPU time. A high GPU time asks for a lighter preset; a high JavaScript sum does not get better with one that only lowers the resolution.
- `localStorage` (Storage.cpp) is a journal with a checksum per record: each change is in the file before `setItem` returns, a record cut short by a crash is dropped at the next start and all before it is kept.
- `fetch` is this app's own (Http.java): Babylon Native's only does GET and POST, and the game's accounts use PUT and DELETE and read the text of error answers.
- V8 may use 800 KB of stack instead of its 984 KB (`EngineSetup.cpp`): a thread on Android has 1 MB, and native code and Java still have to run at the deepest point of a recursion. Promises that fail without a handler are logged there too.
- An error in one script does not stop the next ones, as in a page. Errors show as a red bar over the picture and are in the log.

### The real game
`host.js` documents `NVHost` (events, on-screen keyboard, gyroscope, files, links) at its top.
1. Babylon Native is patched in this order: `native/engine/patches/*.patch`, `native/ui/patches/*.patch`, then `native/ui/cpp/*` is copied to `Polyfills/Canvas/Source`. A checkout given with
   `BABYLON_NATIVE_DIR` is used as it is.
2. `native/audio` is built as the target `WebAudio`; `AudioContext` exists before the first script, and pause / resume call `SetPaused`.
3. The start list `boot/game.txt`: `host.js`, `nvui.js`, `host-babylon.js`, **`game-boot.js`**, Babylon.js with loaders and materials, `shim.js`, the 13 script blocks, **`game-view.js`**, **`game-start.js`**. The three in bold are the glue and live here: the first installs the
   interface (size, the fonts of `native/ui/fonts/fonts.json` including Chinese, the phone's own Roboto for plain text, `style.css`, `body.html`, input through `NVHost.connectUI`), the last declares the page loaded, attaches the interface to the game's engine
   and measures how long levels take to load.
4. `game-view.js` sits between the engine and the screen: the sharp interface and the times per frame, see above.
5. `NV_GPU_NAME` (the phone's `glGetString`) is set before `shim.js`, because the game picks its quality from it. `window.speechSynthesis` does not exist, and the game copes with that.
6. Choosing another language makes the game call `location.reload()`: the app starts a new process through the start screen, which takes about two seconds.
7. Which files an area contributes is the table `AREAS` in `tools/make_assets.py`.

## The self-test
"SELF TEST" on the start screen: a lit, turning, textured knot, a coloured ring under each finger, and a text (a native label, readable even if drawing fails) with frame rate, touches, keys, controller sticks and triggers,
gyroscope angles, storage (the start counter must go up each time), pause and surface counts, an HTTPS request with its error case, and the time to compile the game's scripts. Three fingers open the on-screen keyboard, Back twice leaves,
LOG shows and shares the log. After a crash, "REPORT OF THE LAST RUN" on the start screen has the reason.

**What to try on a phone**: does the knot turn and at what frame rate; are the rings exactly under the fingers; go home and come back (the knot goes on, "surface lost" counts); force-stop and start again (the start counter); a controller; turn the
phone round by 180 degrees; then send the log.

## Tested and not tested
Tested here (`tests/run-tests.sh --arm64 --game`, all pass):
- APK: signature v2 + v3, manifest, arm64 only, 16 KB alignment of zip and segments, every needed library and symbol exists on Android 8.0, no WebView class.
- **On arm64, with the real Android 8.0 system libraries under QEMU, without graphics**: the app's library loads and registers its methods in Android's own Java runtime; V8 starts; storage, `host.js`, stack overflow; the interface and all of the game's
  scripts and Babylon.js run or compile in the V8 that is shipped, which has no `Intl`.
- **On Linux, with Babylon Native (the same bgfx OpenGL ES 3.0 renderer, Mesa) and JavaScriptCore**: the real game from an empty store, driven by taps that go in where the app's taps go in: language, splash, title, Training Zone, walking, a lower resolution, Cardboard's two cameras and back, then Home
  in the middle of the level (pause, surface destroyed, new surface, resume), and the same in Traditional Chinese across the restart. Sound runs without a speaker.
- There too: the self-test scene with touches, pause, a surface that is destroyed and replaced, a new size and reading back during a pause; `host.js` against the real `native/ui`; storage with every possible cut, flipped bits, a full disk and 25 kills
  during writing, with the address and thread sanitizers.
- Java logic on the JVM: controller layouts, key codes, gyroscope angles, HTTP with a local server, the log, memory and report lines.

Written, but only a phone can test it:
- everything that needs Android's framework: activities and life cycle, SurfaceView, touch and mouse events, real controllers and their rumble, vibration, sensors, the on-screen keyboard, share sheet, clipboard, links, Back, immersive mode and
  cut-outs, sound through the phone's speaker, the restart after a change of language;
- the phone's graphics driver, frame rate, start-up time, heat; HTTPS with Android's certificates;
- memory: the city took 0.8 to 0.95 GB at its peak on Linux (measured by the 3D area), which may be too much for phones with 3 or 4 GB. The log shows it.

Never started here inside this app: story missions, the open city, multiplayer, accounts, and Cardboard as a player sees it.

**Cardboard is broken.** The test switches its cameras on and off and checks only sizes, so it passes, but its picture (`game-6`) shows one wide view instead of two eyes, with
leftover pieces of the HUD in the wrong places. Do not count that step as proof. The start screen says that it does not work yet. The tests go as far as the Training Zone.
