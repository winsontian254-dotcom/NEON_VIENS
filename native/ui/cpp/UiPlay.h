#pragma once
#include <napi/napi.h>
struct NVGcontext;
namespace Babylon::Polyfills::Internal
{
    void InitializeUiPlay(Napi::Env env);
    // A NanoVG context is about to be deleted: drop the font and image numbers remembered for it.
    void ForgetUiPlay(NVGcontext* vg);
}
