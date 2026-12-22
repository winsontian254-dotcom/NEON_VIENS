// The same binding as a Node addon, for tests against Chromium without Babylon Native.
#include "../../Source/Binding/Bindings.h"

static Napi::Object Init(Napi::Env env, Napi::Object exports)
{
    nva::defineWebAudio(env, exports);
    return exports;
}

NODE_API_MODULE(neon_audio, Init)
