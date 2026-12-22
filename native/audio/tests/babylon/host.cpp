// audio_host <script.js> ...: evaluates the scripts in order and runs until one of them calls hostExit(code).
#include <Babylon/AppRuntime.h>
#include <Babylon/Polyfills/Console.h>
#include <Babylon/Polyfills/Performance.h>
#include <Babylon/Polyfills/Scheduling.h>
#include <Babylon/Polyfills/WebAudio.h>

#include <cstdio>
#include <fstream>
#include <future>
#include <iostream>
#include <sstream>

int main(int argc, char** argv)
{
    std::promise<int> done;
    Babylon::AppRuntime::Options options;
    options.UnhandledExceptionHandler = [&done](const Napi::Error& e) {
        std::cout << "uncaught: " << e.Message() << std::endl;
        try { done.set_value(2); } catch (const std::future_error&) {}
    };
    int code;
    {
        Babylon::AppRuntime runtime{options};
        runtime.Dispatch([&done](Napi::Env env) {
            Babylon::Polyfills::Console::Initialize(env, [](const char* message, Babylon::Polyfills::Console::LogLevel) { std::cout << message << std::endl; });
            Babylon::Polyfills::Performance::Initialize(env);
            Babylon::Polyfills::Scheduling::Initialize(env);
            env.Global().Set("window", env.Global());
            Babylon::Polyfills::WebAudio::Initialize(env);
            env.Global().Set("hostExit", Napi::Function::New(env, [&done](const Napi::CallbackInfo& info) {
                try { done.set_value(info[0].ToNumber().Int32Value()); } catch (const std::future_error&) {}
            }));
            env.Global().Set("hostWrite", Napi::Function::New(env, [](const Napi::CallbackInfo& info) {
                std::ofstream f{info[0].ToString().Utf8Value(), std::ios::binary};
                for (size_t i = 1; i < info.Length(); i++)
                {
                    if (info[i].IsTypedArray())
                    {
                        auto a = info[i].As<Napi::Float32Array>();
                        f.write(reinterpret_cast<const char*>(a.Data()), static_cast<std::streamsize>(a.ByteLength()));
                    }
                    else
                    {
                        f << info[i].ToString().Utf8Value();
                    }
                }
            }));
            env.Global().Set("hostPause", Napi::Function::New(env, [](const Napi::CallbackInfo& info) { Babylon::Polyfills::WebAudio::SetPaused(info[0].ToBoolean().Value()); }));
        });
        for (int i = 1; i < argc; i++)
        {
            std::ifstream f{argv[i]};
            std::stringstream s;
            s << f.rdbuf();
            runtime.Dispatch([source = s.str(), name = std::string{argv[i]}](Napi::Env env) { Napi::Eval(env, source.c_str(), name.c_str()); });
        }
        code = done.get_future().get();
    }
    return code;
}
