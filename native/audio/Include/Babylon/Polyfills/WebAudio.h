#pragma once

#include <napi/env.h>
#include <Babylon/Api.h>

namespace Babylon::Polyfills::WebAudio
{
    // Defines AudioContext, webkitAudioContext, OfflineAudioContext, webkitOfflineAudioContext and AudioBuffer on the
    // global object (and on `window` if that is a different object). Needs setInterval / clearInterval (the Scheduling
    // polyfill) by the time a context is created. Existing implementations are left alone.
    void BABYLON_API Initialize(Napi::Env env);

    // Stops and restarts the sound device of every context, whatever the page asked for: call it when the app goes to
    // the background and comes back. Any thread. The contexts still report "running" and their clocks stand still.
    void BABYLON_API SetPaused(bool paused);
}
