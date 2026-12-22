// The JavaScript classes. Uses only the part of node-addon-api that Babylon Native's Node-API layer also has, so the
// same file builds as a Babylon Native polyfill and as a Node addon (tests/node).
#pragma once

#if __has_include(<napi/napi.h>)
#include <napi/napi.h>   // Babylon Native
#else
#include <napi.h>        // node-addon-api
#endif

namespace nva
{
    void defineWebAudio(Napi::Env env, Napi::Object target);
}
