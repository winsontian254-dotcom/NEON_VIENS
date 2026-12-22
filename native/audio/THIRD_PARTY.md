# Third-party code

No third-party library is compiled in. Part of the core is **closely adapted from Chromium's Blink** (BSD-style licences), so its
copyright notices and licence texts must stay with the source and go into the app's licence list:
[Source/Core/LICENSE.chromium.txt](Source/Core/LICENSE.chromium.txt). Commit `5cee71cd11ba43b9c115c9b65105c63252ea88cd`.

It was rewritten for this core's data structures, not pasted, but algorithm, constants and order of operations come from there:

| File here | What is adapted | From (`third_party/blink/renderer/`) |
|---|---|---|
| `Source/Core/Nodes.cpp` | dynamics compressor (closest to the original: all constants, knee, release curve) | `platform/audio/dynamics_compressor.cc` |
| | oscillator: interpolation, table choice, start between samples | `modules/webaudio/oscillator_handler.cc`, `periodic_wave_handler.cc` |
| | buffer source: loop, duration and interpolation rules | `modules/webaudio/audio_buffer_source_handler.cc` |
| | biquad coefficient formulas and edge cases | `platform/audio/biquad.cc` |
| | delay read position, stereo panner law, wave shaper lookup | `platform/audio/delay.cc`, `platform/audio/stereo_panner.cc`, `modules/webaudio/wave_shaper_handler.cc` |
| `Source/Core/Param.cpp` | evaluation rules of AudioParam timelines, when a target counts as reached | `modules/webaudio/audio_param_handler.cc` |
| `Source/Core/PeriodicWave.cpp` | Fourier coefficients, ranges, culling, normalisation of the wave tables | `modules/webaudio/periodic_wave_handler.cc` |
| `Source/Core/Graph.cpp` | when a source starts and stops within a quantum; seconds to frames | `modules/webaudio/audio_scheduled_source_handler.cc`, `platform/audio/audio_utilities.cc` |
| `Source/Core/Convolver.cpp` | only `normalizationScale` | `platform/audio/reverb.cc` |

Written for this project: the FFT, the partitioned convolution, the fast sine / log2 / exp2, the graph with its threads and memory
handling, the vectorised filter sweep, the outputs, the player, the JavaScript binding, all tests.

**pffft:** nothing was taken from it. It was downloaded and considered; its licence and file list were read, not its code. The FFT here
is a textbook radix-4 Stockham transform.

Test tools that are not part of the app and not in this folder: Playwright and Chromium, node-addon-api, Babylon Native's
JsRuntimeHost, QEMU, Android's NDK and Android 8.0 system libraries.
