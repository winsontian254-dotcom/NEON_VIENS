// Two things about the JavaScript engine that Babylon Native leaves open. Both do nothing on engines other than V8.
#pragma once

#include <napi/napi.h>

#include <functional>
#include <string>

namespace nv
{
    // Before the runtime is created. V8 lets scripts use 984 KB of stack, but a thread on Android has only 1 MB, and at the
    // deepest point of a recursion a native function (or Java, through JNI) still has to run: leave it 200 KB instead of 40.
    void PrepareEngine();

    // JavaScript thread, once. Reports promises that fail without anybody handling it. The game is mostly async functions:
    // without this an error in one of them would vanish silently, because Babylon Native only reports exceptions of plain callbacks.
    void ReportUnhandledRejections(Napi::Env env, std::function<void(const std::string&)> report);
}
