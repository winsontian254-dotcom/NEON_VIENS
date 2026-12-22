#include <Babylon/Polyfills/WebAudio.h>

#include "../Output/Player.h"
#include "Bindings.h"

namespace Babylon::Polyfills::WebAudio
{
    void BABYLON_API Initialize(Napi::Env env)
    {
        Napi::HandleScope scope{env};
        Napi::Object global = env.Global();
        nva::defineWebAudio(env, global);
        const Napi::Value window = global.Get("window");
        if (window.IsObject() && !window.StrictEquals(global))
        {
            Napi::Object w = window.As<Napi::Object>();
            for (const char* name : {"AudioContext", "webkitAudioContext", "OfflineAudioContext", "webkitOfflineAudioContext", "AudioBuffer", "AudioParam"})
            {
                if (w.Get(name).IsUndefined())
                {
                    w.Set(name, global.Get(name));
                }
            }
        }
    }

    void BABYLON_API SetPaused(bool paused)
    {
        nva::Player::setAllPaused(paused);
    }
}
