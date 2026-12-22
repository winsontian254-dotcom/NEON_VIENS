#include "EngineSetup.h"

#if NV_ENGINE_V8

#include <Babylon/JsRuntime.h>

#include <v8.h>

#include <algorithm>
#include <memory>
#include <vector>

namespace nv
{
    namespace
    {
        struct Rejected
        {
            v8::Global<v8::Promise> promise;
            v8::Global<v8::Value> reason;
        };

        // V8 calls back without user data; the app has one JavaScript environment per process.
        struct Tracker
        {
            std::function<void(const std::string&)> report;
            Babylon::JsRuntime* runtime{};
            std::vector<Rejected> rejected;
            bool scheduled{};
        } g_tracker;

        std::string Describe(v8::Isolate* isolate, v8::Local<v8::Value> reason)
        {
            const auto context = isolate->GetCurrentContext();
            v8::TryCatch ignore{isolate};
            v8::Local<v8::Value> text = reason;
            if (reason->IsObject())
            {
                v8::Local<v8::Value> stack;
                if (reason.As<v8::Object>()->Get(context, v8::String::NewFromUtf8Literal(isolate, "stack")).ToLocal(&stack) && stack->IsString())
                {
                    text = stack;
                }
            }
            const v8::String::Utf8Value utf8{isolate, text};
            return *utf8 != nullptr ? std::string{*utf8, static_cast<size_t>(utf8.length())} : "(no description)";
        }

        void Check(Napi::Env)
        {
            v8::Isolate* isolate = v8::Isolate::GetCurrent();
            v8::HandleScope scope{isolate};
            g_tracker.scheduled = false;
            auto rejected = std::move(g_tracker.rejected);
            g_tracker.rejected.clear();
            for (const auto& entry : rejected)
            {
                g_tracker.report("Unhandled promise rejection: " + Describe(isolate, entry.reason.Get(isolate)));
            }
        }

        void OnReject(v8::PromiseRejectMessage message)
        {
            v8::Isolate* isolate = v8::Isolate::GetCurrent();
            v8::HandleScope scope{isolate};
            if (message.GetEvent() == v8::kPromiseRejectWithNoHandler)
            {
                auto reason = message.GetValue();
                g_tracker.rejected.push_back({{isolate, message.GetPromise()}, {isolate, reason.IsEmpty() ? v8::Undefined(isolate).As<v8::Value>() : reason}});
                if (!g_tracker.scheduled)
                {
                    g_tracker.scheduled = true;
                    g_tracker.runtime->Dispatch(Check); // after the current task, which may still add a handler
                }
            }
            else if (message.GetEvent() == v8::kPromiseHandlerAddedAfterReject)
            {
                const auto promise = message.GetPromise();
                auto& list = g_tracker.rejected;
                list.erase(std::remove_if(list.begin(), list.end(), [&](const Rejected& entry) { return entry.promise == promise; }), list.end());
            }
        }
    }

    void PrepareEngine()
    {
        v8::V8::SetFlagsFromString("--stack-size=800"); // KB
    }

    void ReportUnhandledRejections(Napi::Env env, std::function<void(const std::string&)> report)
    {
        g_tracker.report = std::move(report);
        g_tracker.runtime = &Babylon::JsRuntime::GetFromJavaScript(env);
        v8::Isolate::GetCurrent()->SetPromiseRejectCallback(OnReject);
    }
}

#else

namespace nv
{
    void PrepareEngine()
    {
    }

    void ReportUnhandledRejections(Napi::Env, std::function<void(const std::string&)>)
    {
    }
}

#endif
