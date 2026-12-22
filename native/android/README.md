# Neon Veins Native: the Android app

The app that carries Babylon Native: activity, surface, input, storage, network, and the APK build. No WebView.
Application id `com.neonveins.nativetest`, label "Neon Veins Native (test)": it installs next to the current app and shares nothing with it.

**Nothing here has run on a phone yet.** See "Tested and not tested" for what that leaves open.

## Build
```
native/android/build.sh                                      # -> <folder of the repo>/bn-build/android/NeonVeinsNative-test.apk
native/android/build.sh --accept-android-sdk-license         # the first time, if the Android SDK is not installed
NV_AREAS="engine ui audio" native/android/build.sh           # with the other native areas
native/android/tests/run-tests.sh [--arm64]                  # every test that needs no phone
```
Needs Linux x86_64, JDK 17+, CMake 3.22+, Ninja, Node with npm, Python 3.9+, git, curl. No Gradle and no Android Studio. `build.sh --help` lists the
environment variables (where the SDK, Babylon Native and its dependencies are, parallel jobs). Everything the build writes goes outside the repo.

- The game comes from the repo's `index.html` on every build: its script blocks become separate, unchanged files (`game/03-L936.js` = the fourth block,
  which starts at line 936, so "03-L936.js line 10" is line 945 of index.html). No copy is in git.
- The signing key is made in `<build folder>/keys/` on the first build and is not in git. Keep that folder: Android refuses an update signed with another key.
- For an update that installs over an older one, raise `versionCode` in `version.json`.

## Versions, sizes, licences
All pinned in `versions.env`: Babylon Native `b1b7255`, Babylon.js 9.38.1, NDK 29.0.14206865, platform 35, build-tools 35.0.1; Android 8.0 (API 26) or newer, target API 34, arm64 only.

| In the APK (31 MB) | Size | Licence |
|---|---|---|
| `libv8android.so`, V8 11.0.226 (npm `@babylonjs/v8-android-jit-nointl-nosnapshot` 11.110.1) | 18.6 MB | BSD-3 (V8), BSD-2 (the package) |
| `libneonveins.so`: this app's C++, Babylon Native, bgfx, glslang, SPIRV-Cross | 7.4 MB | MIT, BSD-2, BSD-3, Apache 2.0 |
| `libc++_shared.so` (NDK) | 1.4 MB | Apache 2.0 with LLVM exception |
| Babylon.js, loaders, materials | 16 MB, 2.8 MB packed | Apache 2.0 |
| the game's scripts and styles | 5.3 MB, 1.8 MB packed | - |

Libraries are stored unpacked, as Android recommends, so the APK is bigger than a download with packed libraries but takes less room once installed. The licence texts are in the app ("Open-source licences" on the
start screen). ARCore is not used, although Babylon Native's build mentions it.

The Android SDK and NDK are build tools under Google's *Android Software Development Kit License Agreement* (`android-sdk-license`); the build script only installs them when it is
told that the licence is accepted. No preview packages and no other licence. The arm64 tests also download Google's Android 8.0 emulator image (same licence) and QEMU (GPL, only run, never shipped).

## JavaScript engine: V8
Compared: V8 and JavaScriptCore (`jsc-android` 250231, the version Babylon Native pins).
- **16 KB pages decide it.** The only `libjsc.so` published for arm64 has 4 KB segments, so phones with 16 KB memory pages cannot load it. V8's library is built for 16 KB.
- **Age**: that JavaScriptCore is from 2019, V8 11 from 2023. The game's syntax is conservative and would run on both, but Babylon.js moves on.
- **A large script**: V8 only scans functions at first and compiles each one when it is called. All 13 blocks (4.3 M characters) and Babylon.js (13.8 M) compile in the arm64 V8; the time it takes on a phone is
  shown by the self-test. If start-up turns out slow, V8's code cache (keep the compiled code of the last start) is the next step.
- **What V8's package lacks**: `Intl`. `host.js` fills in `toLocaleString` for numbers and dates; the game uses nothing else of it. A regular expression with `\p{...}` would be a syntax error.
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
- Pause: the game gets `visibilitychange` and `pagehide` and up to 0.8 s to save, then the store is written to flash and JavaScript stops. A lost surface is given back and the picture goes on; the graphics context and everything loaded stay.
- `localStorage` (Storage.cpp) is a journal with a checksum per record: each change is in the file before `setItem` returns, a record cut short by a crash is dropped at the next start and all before it is kept.
- `fetch` is this app's own (Http.java): Babylon Native's only does GET and POST, and the game's accounts use PUT and DELETE and read the text of error answers.

### For the other areas
`host.js` documents `NVHost` (events, on-screen keyboard, gyroscope, files, links) at its top. It runs first; what each area adds:
- **ui**: `NVUI.install({ ..., host: NVHost.uiHost({ createCanvas, loadImage }) })`, then `NVHost.connectUI(NVUI)`: touch, mouse, wheel, keys, on-screen keyboard, sizes, pause, gyroscope and `navigator` are wired. `game/style.css` and
  `game/body.html` are the arguments for `NVUI.load`. The phone's own fonts are readable: `NVHost.readBytes('/system/fonts/NotoSansCJK-Regular.ttc')`. Not here: painting the interface over the 3D picture.
- **audio**: with `audio` in `NV_AREAS`, the `WebAudio` target is linked, `AudioContext` exists before the first script, and pause / resume call `SetPaused`.
- **engine**: `shim.js` runs after Babylon.js, `NV_GPU_NAME` is set before any script. The patches in `native/engine/patches` are applied when build.sh clones Babylon Native itself; a checkout given with `BABYLON_NATIVE_DIR` is used as it is.
- Which files an area contributes is the table `AREAS` in `tools/make_assets.py`. Without the areas, "GAME" on the start screen starts the scripts and fails, as it must: only the self-test works.

## The self-test
"SELF TEST" on the start screen: a lit, turning, textured knot, a coloured ring under each finger, and a text (a native label, readable even if drawing fails) with frame rate, touches, keys, controller sticks and triggers,
gyroscope angles, storage (the start counter must go up each time), pause and surface counts, an HTTPS request with its error case, and the time to compile the game's scripts. Three fingers open the on-screen keyboard, Back twice leaves,
LOG shows and shares the log. After a crash, "Share the log of the last run" on the start screen has the reason.

**What to try on a phone**: does the knot turn and at what frame rate; are the rings exactly under the fingers; go home and come back (the knot goes on, "surface lost" counts); force-stop and start again (the start counter); a controller; turn the
phone round by 180 degrees; then send the log.

## Tested and not tested
Tested here (`tests/run-tests.sh --arm64`, all pass):
- APK: signature v2 + v3, manifest, arm64 only, 16 KB alignment of zip and segments, every needed library and symbol exists on Android 8.0, no WebView class.
- **On arm64, with the real Android 8.0 system libraries under QEMU**: the app's library loads and registers its methods in Android's own Java runtime, V8 starts, storage, `host.js`, stack overflow, and compiling all of the game's scripts and Babylon.js.
- On Linux: the self-test scene with Babylon Native (same bgfx OpenGL ES 3.0 renderer, Mesa), including touches, pause, a surface that is destroyed and replaced, and a new size; `host.js` against the real `native/ui`; storage with every possible cut,
  flipped bits, a full disk and 25 kills during writing, with the address and thread sanitizers.
- Java logic on the JVM: controller layouts, key codes, gyroscope angles, HTTP with a local server.

Written, but only a phone can test it:
- everything that needs Android's framework: activities and life cycle, SurfaceView, touch and mouse events, real controllers and their rumble, vibration, sensors, the on-screen keyboard, share sheet, clipboard, links, Back, immersive mode and cut-outs;
- the phone's graphics driver, frame rate, start-up time, heat and memory use; HTTPS with Android's certificates.
