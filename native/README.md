# Neon Veins native (Android, Babylon Native)

A second Android app that runs the game without a WebView: Babylon Native draws the 3D through the phone's
graphics driver, and the menus, HUD, mini-game screens and sound are native too. It is work in progress and lives
beside the current app. Nothing here changes `index.html`, `android/` or `android/NeonVeins.apk`.

## Rules
- **No WebView anywhere**, not even as an overlay for menus.
- **One copy of the game.** The native host loads the script blocks and the CSS of the repo's `index.html` unmodified.
  Differences are handled by code that runs before them (shims) or by patches to Babylon Native, never by a fork of the game.
- Installed copies of the current app download `index.html` from this branch, so it stays untouched.
- Third-party code must have a permissive licence (MIT, BSD, Apache 2.0, zlib, ISC). List it in the area's README.

## Areas and what each one provides
| Folder | Provides |
|---|---|
| `native/engine/` | Patches to Babylon Native, and the shim that makes the game's `BABYLON.Engine` start-up use `BABYLON.NativeEngine`. Canvas 2D for textures. |
| `native/ui/` | `window`, `document`, elements, events, CSS layout and painting for the game's HTML interface. |
| `native/audio/` | `AudioContext` and `OfflineAudioContext` with the nodes `NV.Audio` uses. |
| `native/android/` | The Android project: activity, surface, touch and gamepad input, `localStorage`, `window.NVAndroid`, networking, the APK build. |

## Start-up order in the JavaScript engine
1. host globals (`localStorage`, `NVAndroid`, console)
2. `native/ui` (`window`, `document`)
3. `native/audio`
4. Babylon.js and its loaders (same version as Babylon Native expects)
5. `native/engine` shim
6. the script blocks of `index.html`, in document order

## Status
The four areas are joined in one test app (`native/android/build.sh`, application id `com.neonveins.nativetest`, installed beside the
current app). On Linux the real game runs from the language screen into the Training Zone with 3D, interface and sound, without errors.
**Nothing here has run on a phone yet.**

Known problems:
- Cardboard draws a wrong picture and is marked as not working on the start screen.
- Colour-blind filters, background blur and the logo's torn edge are missing in the interface.
- V8 (`libv8android.so`) contains glibc's sine and cosine, LGPL 2.1 or later. That breaks the rule above and has to be solved
  (V8 rebuilt with `v8_use_libm_trig_functions=false`) or accepted before any public release; see `native/android/licenses`.
- Loading the city took 0.8 to 0.95 GB of memory on Linux, which may be too much for phones with little memory.
- Story missions, the open city, multiplayer and accounts have not been started inside the app.
