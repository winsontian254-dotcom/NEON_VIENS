# Native audio: WebAudio for Babylon Native

All sound in Neon Veins is synthesised with WebAudio (`NV.Audio` in `index.html`). Babylon Native has no WebAudio, so this
folder provides it: a DSP core in C++17 without JavaScript in it, a sound output for Android, and a Node-API binding that
defines `AudioContext` and `OfflineAudioContext`. The game's code runs unmodified.

Nobody has listened to this. Everything below is measured against Chromium, not judged by ear.

## Why an own implementation
| Candidate | Licence | Why not |
|---|---|---|
| LabSound | BSD | A fork of old WebKit audio: its curves and filters differ from today's Chromium; locks and allocates between threads; large |
| web-audio-api-rs | MIT / BSD | Rust tool chain for every Android ABI; binding to Babylon Native's Node-API layer would have to be written anyway |
| Chromium's Blink audio | BSD | Tied to Blink's garbage collector and threading; not separable |
| GPL / LGPL libraries | | Excluded by the project rules |

The game needs ten node types. They fit into a small core, written to reproduce Chromium, which is what the sounds were tuned with.
These judgements come from knowledge of the projects, not from a trial build of each.

## API coverage
Everything `NV.Audio` uses exists:

| Object | Members |
|---|---|
| `AudioContext` (`webkitAudioContext`) | `currentTime sampleRate state destination baseLatency outputLatency`, `resume() suspend() close()`, all `create...` calls below. The `latencyHint` option is ignored. Extra: `nvStatistics()` |
| `OfflineAudioContext` (`webkitOfflineAudioContext`) | the same `create...` calls, `length`, `startRendering()` (on its own thread, returns a promise). Extra: `nvRenderInfo()` |
| Nodes | Gain, Oscillator (sine, square, sawtooth, triangle), AudioBufferSource (loops, offset, duration, `playbackRate`, `detune`), BiquadFilter (all eight types), WaveShaper, StereoPanner, Delay, Convolver, DynamicsCompressor, Destination |
| Every node | `connect(node or param)`, `disconnect()`, `disconnect(node or param)`; loops through a delay |
| `AudioParam` | `value defaultValue minValue maxValue`, `setValueAtTime linearRampToValueAtTime exponentialRampToValueAtTime setTargetAtTime cancelScheduledValues`, audio-rate inputs |
| Sources | `start stop onended` |
| `AudioBuffer` | `getChannelData copyFromChannel copyToChannel sampleRate length duration numberOfChannels` |

**Not implemented:** more than two channels, `setValueCurveAtTime`, `cancelAndHoldAtTime`, `PeriodicWave`, WaveShaper oversampling
(throws), `channelCount` / `channelInterpretation`, analyser, splitter, merger, IIR, constant source, HRTF panner, worklets, media
elements, `decodeAudioData`, `new GainNode(ctx)` style constructors, `addEventListener` (only `onended`), listening devices.

**Character voices:** `NV.Voices` uses `speechSynthesis`, which this folder does not provide. `window.speechSynthesis` must be
*absent*, not `undefined`: the game tests `'speechSynthesis' in window` and then stays silent. According to MDN's compatibility
data Android's WebView has no speech synthesis either, so the current app should be equally silent there. Voices would need a bridge
to Android's `TextToSpeech`.

## Comparison with Chromium
`NV.Audio.render` and `renderMusic` were run in Chromium 158 and here, with the same random numbers: every name in
`sfxNames()` with its variants, the positional chain in all four spaces, stingers, every ambience, engine, tyres, siren, all eight
music moods, five of them again at 48 kHz, and a full mix. *Residual* is the RMS of the sample-by-sample difference relative
to the sound: -60 dB is a thousandth. *Band* is the largest difference of a third-octave level within 60 dB of the loudest.

| | Typical (median) residual | Worst residual | Worst peak / RMS / band difference |
|---|---|---|---|
| Sounds (114) | -115 dB | -61.6 dB (engine) | below 0.01 dB |
| Music (10) | -97 dB | -91.2 dB (title) | below 0.01 dB |

No sample is NaN or above full scale, and `NV.Audio.err` stayed empty. The table is from the Node addon on x86-64.
Babylon Native's JavaScript host gave the same worst case and level differences with JavaScriptCore (median residual -113 dB) and with
its Android V8 on arm64 under emulation (median -107 dB). The largest
residuals are gliding or modulated oscillators: Chromium adds up their phase in single precision and drifts by parts per million.

Two things follow Chromium rather than the specification, on purpose: a gliding oscillator that starts inside a quantum reads its
frequency curve from the start of that quantum, and a feedback loop through a delay is one quantum (128 frames) longer than the
delay time.

### Music moods
| Sound | Peak Chromium / native (dBFS) | RMS (dBFS) | Residual (dB) | Largest band difference (dB) |
|---|---|---|---|---|
| music title | -14.67 / -14.67 | -31.29 / -31.29 | -91.2 | -0.00 at 2540 Hz |
| music title, 48 kHz | -14.36 / -14.36 | -31.35 / -31.35 | -91.4 | -0.00 at 3200 Hz |
| music ending | -21.10 / -21.10 | -34.04 / -34.04 | -92.5 | -0.00 at 4032 Hz |
| music boss | -10.41 / -10.41 | -28.63 / -28.63 | -94.8 | -0.00 at 2540 Hz |
| music combat, 48 kHz | -12.12 / -12.12 | -29.63 / -29.63 | -97.2 | -0.00 at 3200 Hz |
| music combat | -13.06 / -13.06 | -29.60 / -29.60 | -97.2 | -0.00 at 3200 Hz |
| music explore | -11.81 / -11.81 | -35.01 / -35.01 | -98.4 | -0.00 at 4032 Hz |
| music tense | -11.25 / -11.25 | -30.53 / -30.53 | -101.9 | -0.00 at 1600 Hz |
| music story | -19.90 / -19.90 | -34.37 / -34.37 | -104.6 | -0.00 at 5080 Hz |
| music stealth | -15.89 / -15.89 | -31.54 / -31.54 | -108.3 | 0.00 at 1008 Hz |

### Sounds, worst first
<details><summary>All 114 rows</summary>

| Sound | Peak Chromium / native (dBFS) | RMS (dBFS) | Residual (dB) | Largest band difference (dB) |
|---|---|---|---|---|
| engine | -20.21 / -20.21 | -27.05 / -27.05 | -61.6 | 0.00 at 2540 Hz |
| whistle | -18.05 / -18.05 | -29.98 / -29.98 | -62.0 | -0.00 at 1270 Hz |
| whistle at 11 m, room | -24.70 / -24.70 | -40.28 / -40.28 | -62.2 | -0.00 at 1600 Hz |
| full mix | -3.88 / -3.88 | -24.06 / -24.06 | -65.7 | -0.00 at 5080 Hz |
| stinger win | -24.85 / -24.85 | -42.01 / -42.01 | -91.1 | -0.00 at 2540 Hz |
| sparkle | -28.51 / -28.51 | -50.08 / -50.08 | -91.7 | 0.00 at 50 Hz |
| tires | -29.16 / -29.16 | -42.19 / -42.19 | -93.5 | -0.00 at 2016 Hz |
| headshot | -21.93 / -21.93 | -48.58 / -48.58 | -94.1 | 0.00 at 4032 Hz |
| boss | -6.18 / -6.18 | -26.20 / -26.20 | -95.0 | 0.00 at 8063 Hz |
| rl casing | -37.92 / -37.92 | -62.52 / -62.52 | -97.1 | -0.00 at 1270 Hz |
| step metal, 48 kHz | -25.68 / -25.68 | -56.67 / -56.67 | -97.2 | -0.00 at 400 Hz |
| ambience club | -23.85 / -23.85 | -36.59 / -36.59 | -98.3 | 0.00 at 50 Hz |
| vent | -26.46 / -26.46 | -50.65 / -50.65 | -99.0 | 0.00 at 63 Hz |
| shoot smg | -14.66 / -14.66 | -47.03 / -47.03 | -100.3 | -0.00 at 3200 Hz |
| eshoot smg | -22.69 / -22.69 | -53.64 / -53.64 | -100.7 | -0.00 at 3200 Hz |
| shoot pistol | -13.66 / -13.66 | -41.95 / -41.95 | -101.1 | -0.00 at 4032 Hz |
| ambience vault | -23.12 / -23.12 | -35.85 / -35.85 | -101.1 | 0.00 at 159 Hz |
| ambience clinic | -24.05 / -24.05 | -36.15 / -36.15 | -101.4 | -0.00 at 1600 Hz |
| shoot shotgun, 48 kHz | -7.75 / -7.75 | -31.24 / -31.24 | -101.8 | -0.00 at 4032 Hz |
| ambience hall | -23.07 / -23.07 | -35.36 / -35.36 | -101.8 | 0.00 at 200 Hz |
| ambience room | -23.09 / -23.09 | -36.03 / -36.03 | -101.8 | 0.00 at 2016 Hz |
| eshoot heavy | -19.69 / -19.69 | -49.08 / -49.08 | -101.9 | -0.00 at 4032 Hz |
| ambience apartment | -28.10 / -28.10 | -40.75 / -40.75 | -102.8 | -0.00 at 100 Hz |
| shoot rotary | -11.70 / -11.70 | -42.28 / -42.28 | -102.8 | -0.00 at 3200 Hz |
| ambience office | -22.27 / -22.27 | -35.62 / -35.62 | -102.9 | 0.00 at 252 Hz |
| shoot pistol, suppressed | -21.07 / -21.07 | -50.27 / -50.27 | -103.0 | -0.00 at 4032 Hz |
| lock | -26.92 / -26.92 | -64.18 / -64.18 | -103.1 | 0.00 at 3200 Hz |
| ambience noodle | -22.36 / -22.36 | -36.14 / -36.14 | -103.3 | -0.00 at 126 Hz |
| shoot rifle | -9.85 / -9.85 | -37.48 / -37.48 | -103.6 | -0.00 at 3200 Hz |
| unlock | -19.42 / -19.42 | -39.18 / -39.18 | -103.8 | -0.00 at 126 Hz |
| eshoot rifle | -17.79 / -17.79 | -44.29 / -44.29 | -103.9 | -0.00 at 3200 Hz |
| choice | -25.96 / -25.96 | -49.08 / -49.08 | -104.1 | -0.00 at 4032 Hz |
| ambience facility | -22.34 / -22.34 | -34.80 / -34.80 | -104.5 | 0.00 at 200 Hz |
| shoot at 11 m, street | -10.84 / -10.84 | -42.83 / -42.83 | -104.6 | -0.00 at 2540 Hz |
| ambience title | -20.61 / -20.61 | -35.67 / -35.67 | -105.1 | 0.00 at 400 Hz |
| shoot shotgun | -7.32 / -7.32 | -31.20 / -31.20 | -105.7 | -0.00 at 3200 Hz |
| lockok | -25.72 / -25.72 | -47.57 / -47.57 | -106.2 | -0.00 at 800 Hz |
| alarm | -24.60 / -24.60 | -37.54 / -37.54 | -106.4 | -0.00 at 10159 Hz |
| eshoot shotgun | -14.08 / -14.08 | -37.79 / -37.79 | -106.4 | -0.00 at 3200 Hz |
| boom, 48 kHz | -6.89 / -6.89 | -25.51 / -25.51 | -107.4 | -0.00 at 12800 Hz |
| shoot sniper | -5.96 / -5.96 | -29.54 / -29.54 | -107.6 | -0.00 at 4032 Hz |
| stinger chapter | -30.24 / -30.24 | -46.43 / -46.43 | -107.7 | -0.00 at 50 Hz |
| shoot rail | -9.00 / -9.00 | -28.33 / -28.33 | -107.7 | -0.00 at 3200 Hz |
| ambience city | -20.70 / -20.70 | -34.57 / -34.57 | -107.8 | -0.00 at 252 Hz |
| eshoot sniper | -14.02 / -14.02 | -35.56 / -35.56 | -107.8 | -0.00 at 3200 Hz |
| ambience rooftop | -21.59 / -21.59 | -35.29 / -35.29 | -108.3 | 0.00 at 50 Hz |
| ambience server | -21.60 / -21.60 | -35.18 / -35.18 | -108.5 | 0.00 at 126 Hz |
| hackok | -20.23 / -20.23 | -42.32 / -42.32 | -109.3 | 0.00 at 63 Hz |
| pickup | -21.41 / -21.41 | -43.95 / -43.95 | -109.4 | -0.00 at 1270 Hz |
| ambience factory | -22.14 / -22.14 | -34.19 / -34.19 | -110.5 | 0.00 at 400 Hz |
| ricochet at 11 m, hall | -27.12 / -27.12 | -55.68 / -55.68 | -112.1 | 0.00 at 200 Hz |
| clatter | -21.87 / -21.87 | -46.21 / -46.21 | -113.4 | 0.00 at 1270 Hz |
| hit armor | -17.42 / -17.42 | -43.91 / -43.91 | -113.4 | -0.00 at 800 Hz |
| radio | -32.04 / -32.04 | -59.97 / -59.97 | -114.1 | -0.00 at 159 Hz |
| ricochet | -26.55 / -26.55 | -48.83 / -48.83 | -114.1 | 0.00 at 8063 Hz |
| beep | -29.98 / -29.98 | -56.87 / -56.87 | -114.7 | -0.00 at 1008 Hz |
| shoot laser | -17.90 / -17.90 | -41.44 / -41.44 | -115.0 | 0.00 at 5080 Hz |
| hack | -29.76 / -29.76 | -60.07 / -60.07 | -115.1 | 0.00 at 504 Hz |
| select | -23.89 / -23.89 | -47.23 / -47.23 | -115.2 | 0.00 at 63 Hz |
| boom | -5.58 / -5.58 | -25.60 / -25.60 | -115.5 | -0.00 at 2016 Hz |
| shield | -22.02 / -22.02 | -43.93 / -43.93 | -115.5 | 0.00 at 252 Hz |
| glitch | -26.41 / -26.41 | -56.55 / -56.55 | -115.6 | 0.00 at 50 Hz |
| clatter at 11 m, street | -28.18 / -28.18 | -56.04 / -56.04 | -115.8 | -0.00 at 12800 Hz |
| alert at 11 m, tunnel | -19.01 / -19.01 | -46.32 / -46.32 | -116.0 | 0.00 at 200 Hz |
| kill | -25.98 / -25.98 | -51.32 / -51.32 | -116.2 | -0.00 at 1270 Hz |
| emp | -9.59 / -9.59 | -27.24 / -27.24 | -116.5 | -0.00 at 100 Hz |
| aimIn | -29.98 / -29.98 | -59.79 / -59.79 | -116.6 | -0.00 at 159 Hz |
| step at 11 m, hall | -32.49 / -32.49 | -63.04 / -63.04 | -116.7 | -0.00 at 12800 Hz |
| hackfail | -20.21 / -20.21 | -41.88 / -41.88 | -116.7 | 0.00 at 79 Hz |
| rl magin | -26.50 / -26.50 | -58.60 / -58.60 | -116.8 | 0.00 at 63 Hz |
| hit head | -19.22 / -19.22 | -47.67 / -47.67 | -116.9 | -0.00 at 50 Hz |
| hit | -19.84 / -19.84 | -47.44 / -47.44 | -117.1 | 0.00 at 3200 Hz |
| back | -28.03 / -28.03 | -54.04 / -54.04 | -117.2 | -0.00 at 126 Hz |
| zip | -26.37 / -26.37 | -56.31 / -56.31 | -117.2 | 0.00 at 100 Hz |
| dash | -24.06 / -24.06 | -46.63 / -46.63 | -117.3 | 0.00 at 100 Hz |
| down | -16.47 / -16.47 | -36.26 / -36.26 | -117.3 | -0.00 at 159 Hz |
| zap | -19.14 / -19.14 | -46.17 / -46.17 | -117.4 | -0.00 at 50 Hz |
| swing | -26.55 / -26.55 | -55.17 / -55.17 | -117.4 | -0.00 at 79 Hz |
| reload | -19.78 / -19.78 | -53.53 / -53.53 | -117.4 | 0.00 at 1600 Hz |
| step carpet | -35.90 / -35.90 | -64.51 / -64.51 | -117.5 | 0.00 at 2016 Hz |
| jump | -34.11 / -34.11 | -60.46 / -60.46 | -117.5 | 0.00 at 63 Hz |
| rl magout | -26.22 / -26.22 | -60.78 / -60.78 | -117.6 | -0.00 at 50 Hz |
| stab | -19.80 / -19.80 | -48.26 / -48.26 | -117.8 | 0.00 at 50 Hz |
| alert | -18.12 / -18.12 | -38.84 / -38.84 | -117.9 | -0.00 at 159 Hz |
| step concrete | -27.32 / -27.32 | -56.37 / -56.37 | -117.9 | -0.00 at 50 Hz |
| horn | -19.90 / -19.90 | -39.43 / -39.43 | -118.0 | 0.00 at 252 Hz |
| step wet | -29.93 / -29.93 | -57.78 / -57.78 | -118.1 | 0.00 at 50 Hz |
| rl ready | -32.87 / -32.87 | -70.56 / -70.56 | -118.1 | -0.00 at 126 Hz |
| stinger fail | -19.08 / -19.08 | -40.49 / -40.49 | -118.3 | -0.00 at 400 Hz |
| rl shell | -30.69 / -30.69 | -64.05 / -64.05 | -118.3 | 0.00 at 126 Hz |
| crash | -13.21 / -13.21 | -34.96 / -34.96 | -118.3 | -0.00 at 159 Hz |
| shift | -29.56 / -29.56 | -62.78 / -62.78 | -118.4 | -0.00 at 50 Hz |
| step metal | -25.24 / -25.24 | -56.65 / -56.65 | -118.4 | -0.00 at 400 Hz |
| ui | -28.44 / -28.44 | -58.62 / -58.62 | -118.5 | 0.00 at 1008 Hz |
| aimOut | -33.39 / -33.39 | -71.20 / -71.20 | -118.5 | 0.00 at 63 Hz |
| type | -38.60 / -38.60 | -71.14 / -71.14 | -118.5 | 0.00 at 63 Hz |
| step tile | -29.91 / -29.91 | -64.12 / -64.12 | -118.5 | 0.00 at 50 Hz |
| impact | -27.49 / -27.49 | -60.17 / -60.17 | -118.5 | 0.00 at 50 Hz |
| dry | -28.04 / -28.04 | -65.45 / -65.45 | -118.8 | -0.00 at 635 Hz |
| rl pump | -23.98 / -23.98 | -53.52 / -53.52 | -118.9 | -0.00 at 1008 Hz |
| cam | -30.02 / -30.02 | -56.83 / -56.83 | -118.9 | -0.00 at 6400 Hz |
| boom at 11 m, room | -8.42 / -8.42 | -31.81 / -31.81 | -119.1 | -0.00 at 100 Hz |
| rl equip | -9.08 / -9.08 | -59.14 / -59.14 | -119.1 | -0.00 at 252 Hz |
| land | -13.32 / -13.32 | -33.66 / -33.66 | -119.5 | 0.00 at 10159 Hz |
| hurt | -13.05 / -13.05 | -37.02 / -37.02 | -119.7 | -0.00 at 252 Hz |
| sus | -24.20 / -24.20 | -49.35 / -49.35 | -120.0 | -0.00 at 400 Hz |
| reloadEnd | -16.46 / -16.46 | -45.86 / -45.86 | -120.7 | -0.00 at 635 Hz |
| rl rack | -23.95 / -23.95 | -54.09 / -54.09 | -120.9 | -0.00 at 50 Hz |
| thunder | -4.89 / -4.89 | -24.99 / -24.99 | -121.0 | -0.00 at 12800 Hz |
| shoot launcher | -7.29 / -7.29 | -26.37 / -26.37 | -121.9 | -0.00 at 126 Hz |
| exit | -17.79 / -17.79 | -35.05 / -35.05 | -122.8 | 0.00 at 12800 Hz |
| scan | -21.86 / -21.86 | -40.72 / -40.72 | -123.3 | -0.00 at 126 Hz |
| door at 11 m, tunnel | -25.12 / -25.12 | -52.47 / -52.47 | -126.4 | -0.00 at 2016 Hz |
| door | -15.88 / -15.88 | -41.56 / -41.56 | -127.2 | -0.00 at 1008 Hz |
</details>

## Threads
The JavaScript thread allocates every object and posts commands through a lock-free list; the audio thread applies them
at the start of a quantum (128 frames), owns the graph while rendering and hands finished objects back. The audio thread neither
allocates nor locks; `core_test` counts both. Sources join the graph in the quantum they begin in and leave it when they end, so
silent or finished voices cost nothing. A 40 ms JavaScript timer runs `onended` and frees memory.

## CPU
CPU time of the audio thread per second of sound at 48 kHz, one core of this machine (Xeon, 2.1 GHz, shared with other jobs), best of three:

| | ms per second | of one core | worst single quantum (limit 2667 us) |
|---|---|---|---|
| Silence | 0.1 | 0.01 % | 2 us |
| Ambience: city with rain | 4.3 | 0.4 % | 178 us |
| Music: combat / boss | 13.6 / 15.4 | 1.4 / 1.5 % | 126 / 168 us |
| 10 positional effects a second | 24.0 | 2.4 % | 354 us |
| Music, city, rain, engine, tyres, siren | 28.8 | 2.9 % | 235 us |
| 64 effect voices | 46.4 | 4.6 % | 435 us |
| **64 effect voices and combat music** | **67.9** | **6.8 %** | 424 us |
| 64 effect voices, boss music and all loops above | 86.1 | 8.6 % | 601 us |

The 64 voices are kept up all the time (69 on average, counted as the game counts them; it stops adding above 64), so this is a
ceiling, not normal play. **A phone core will be slower**; by how much is unmeasured. Making the nodes costs the JavaScript thread
0.2-0.3 ms per frame at 120 effects a second with V8 here (1.5 ms with JavaScriptCore).

## Output on Android
**AAudio, with OpenSL ES as the fallback; no Oboe.** AAudio is in every system from Android 8.0 (the app's minimum, API 26). It is
looked up at run time, so the library also loads on older systems. OpenSL ES is used only if AAudio cannot open a stream. Oboe
(Apache 2.0) would wrap the same two APIs and add work-arounds for particular devices; if real phones show trouble, `Output` is the
interface to put it behind. The stream is stereo float at the device's own rate, low-latency, shared, starting with about 20 ms of
buffer and growing by one burst whenever the device reports a gap. If the device disappears (headphones), it is reopened at the same
rate. Without any device a silent stand-in keeps the clock running.

`Babylon::Polyfills::WebAudio::SetPaused(bool)` stops and restarts the device for the app's pause and resume, from any thread.

## Build and use
Inside a Babylon Native build:
```cmake
add_subdirectory(<repo>/native/audio WebAudio)      # after Babylon Native: it needs the targets napi and Foundation
target_link_libraries(<app> PRIVATE WebAudio)
```
```cpp
#include <Babylon/Polyfills/WebAudio.h>
Babylon::Polyfills::WebAudio::Initialize(env);      // after the Scheduling polyfill, before the game's scripts
```
On Android use `ANDROID_STL=c++_shared`: Babylon Native's V8 crashes at start with the static library (seen under emulation).

## Tests
```sh
B=/tmp/audio-build; cd native/audio
# core: transforms, convolution, curves, lifetime, threads, random graph changes; also with -fsanitize=thread / address,undefined
cmake -S . -B $B -G Ninja && ninja -C $B && $B/core_test
# the binding as a Node addon (npm i node-addon-api somewhere)
cmake -S . -B $B -DNVA_NODE_ADDON=ON -DNVA_NODE_INCLUDE=<node>/include/node -DNVA_NODE_ADDON_API=<node-addon-api> && ninja -C $B
cd tests
PLAYWRIGHT=<playwright module> node render_chromium.cjs $B/chromium       # the reference
node render_native.cjs $B/neon_audio.node $B/native && node compare.cjs $B/chromium $B/native [--markdown]
node bench.cjs $B/neon_audio.node                                         # CPU time
node --expose-gc live_node.cjs $B/neon_audio.node                         # init(), music and effects in real time
```
`tests/babylon` builds the same renderings and the live test as a program on Babylon Native's own JavaScript host
(`-DJSRUNTIMEHOST_DIR=<babylonnative>/Dependencies/JsRuntimeHost`, for Linux or with the NDK tool chain). The arm64 build ran with
`native/android/tests/run-arm64.sh`: all renderings, and the live test in its light form (`LIVE_LIGHT = 1`: few effects, no music),
because the emulator cannot render the full mix in real time. `NEON_AUDIO_NULL=1` skips the sound device.

**Not covered:** no real phone, no real sound device: the AAudio and OpenSL ES code compiles with the NDK and its constants were
checked against the NDK header, but no stream has ever been opened. Latency, gaps, unplugging headphones, pause and resume, and the
CPU load of a phone are unmeasured.

## Licences
See [THIRD_PARTY.md](THIRD_PARTY.md). There are no third-party libraries in the build.
