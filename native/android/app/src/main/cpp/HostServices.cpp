#include "HostServices.h"

#include <Babylon/JsRuntime.h>
#include <napi/utilities.h>

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <future>
#include <utility>

namespace nv
{
    namespace
    {
        std::u16string Text(const Napi::CallbackInfo& info, size_t index)
        {
            return index < info.Length() ? info[index].ToString().Utf16Value() : std::u16string{};
        }

        std::vector<std::byte> Bytes(const Napi::Value& value)
        {
            const uint8_t* data = nullptr;
            size_t size = 0;
            if (value.IsArrayBuffer())
            {
                auto buffer = value.As<Napi::ArrayBuffer>();
                data = static_cast<const uint8_t*>(buffer.Data());
                size = buffer.ByteLength();
            }
            else if (value.IsTypedArray())
            {
                auto array = value.As<Napi::TypedArray>();
                data = static_cast<const uint8_t*>(array.ArrayBuffer().Data()) + array.ByteOffset();
                size = array.ByteLength();
            }
            std::vector<std::byte> out(size);
            if (size > 0)
            {
                std::memcpy(out.data(), data, size);
            }
            return out;
        }

        Napi::ArrayBuffer ToArrayBuffer(Napi::Env env, const void* data, size_t size)
        {
            auto buffer = Napi::ArrayBuffer::New(env, size);
            if (size > 0)
            {
                std::memcpy(buffer.Data(), data, size);
            }
            return buffer;
        }

        void ThrowIfFailed(Napi::Env env, Storage::Result result)
        {
            if (result == Storage::Result::Ok)
            {
                return;
            }
            auto error = Napi::Error::New(env, result == Storage::Result::QuotaExceeded
                    ? "The localStorage quota has been exceeded."
                    : "localStorage could not be written (is the device out of space?)");
            error.Set("name", Napi::String::New(env, "QuotaExceededError")); // what a page expects from either
            throw error;
        }
    }

    HostServices::HostServices(std::unique_ptr<Platform> platform, std::filesystem::path storageFile)
        : m_platform{std::move(platform)}
        , m_storage{std::move(storageFile)}
    {
        const auto stats = m_storage.GetStats();
        if (stats.droppedBytes > 0)
        {
            m_platform->Log(LogLevel::Warn, "localStorage: dropped " + std::to_string(stats.droppedBytes) + " damaged bytes, kept " + std::to_string(stats.records) + " records");
        }
    }

    HostServices::~HostServices() = default;

    void HostServices::Initialize(Napi::Env env)
    {
        Napi::HandleScope scope{env};
        auto native = Napi::Object::New(env);
        // The functions live as long as the environment, which the app tears down before this object.
        const auto add = [&](const char* name, auto callback) { native.Set(name, Napi::Function::New(env, callback, name)); };

        add("storageGet", [this](const Napi::CallbackInfo& info) -> Napi::Value {
            const auto value = m_storage.Get(Text(info, 0));
            return value ? Napi::Value{Napi::String::New(info.Env(), *value)} : info.Env().Null();
        });
        add("storageSet", [this](const Napi::CallbackInfo& info) { ThrowIfFailed(info.Env(), m_storage.Set(Text(info, 0), Text(info, 1))); });
        add("storageRemove", [this](const Napi::CallbackInfo& info) { ThrowIfFailed(info.Env(), m_storage.Remove(Text(info, 0))); });
        add("storageClear", [this](const Napi::CallbackInfo& info) { ThrowIfFailed(info.Env(), m_storage.Clear()); });
        add("storageLength", [this](const Napi::CallbackInfo& info) -> Napi::Value { return Napi::Number::New(info.Env(), static_cast<double>(m_storage.Length())); });
        add("storageKey", [this](const Napi::CallbackInfo& info) -> Napi::Value {
            const double index = info.Length() > 0 ? info[0].ToNumber().DoubleValue() : 0;
            const auto key = index >= 0 ? m_storage.Key(static_cast<size_t>(index)) : std::nullopt;
            return key ? Napi::Value{Napi::String::New(info.Env(), *key)} : info.Env().Null();
        });
        add("call", [this](const Napi::CallbackInfo& info) -> Napi::Value {
            const auto body = info.Length() > 2 ? Bytes(info[2]) : std::vector<std::byte>{};
            return Napi::String::New(info.Env(), m_platform->Call(Text(info, 0), Text(info, 1), body));
        });
        add("readText", [this](const Napi::CallbackInfo& info) -> Napi::Value {
            const auto data = m_platform->ReadAsset(info[0].ToString().Utf8Value());
            return data ? Napi::Value{Napi::String::New(info.Env(), *data)} : info.Env().Null();
        });
        add("readBytes", [this](const Napi::CallbackInfo& info) -> Napi::Value {
            const auto data = m_platform->ReadAsset(info[0].ToString().Utf8Value());
            return data ? Napi::Value{ToArrayBuffer(info.Env(), data->data(), data->size())} : info.Env().Null();
        });
        add("runScripts", [this](const Napi::CallbackInfo& info) {
            std::vector<std::string> assets;
            const auto list = info[0].As<Napi::Array>();
            for (uint32_t i = 0; i < list.Length(); ++i)
            {
                assets.push_back(list.Get(i).ToString().Utf8Value());
            }
            RunScripts(std::move(assets));
        });
        // One flat array per connected pad: device, time, 17 buttons, 4 axes, name.
        add("pads", [this](const Napi::CallbackInfo& info) -> Napi::Value {
            std::vector<PadState> pads;
            {
                std::scoped_lock lock{m_mutex};
                pads = m_pads;
            }
            auto out = Napi::Array::New(info.Env());
            for (const auto& pad : pads)
            {
                auto one = Napi::Array::New(info.Env());
                uint32_t at = 0;
                one.Set(at++, Napi::Number::New(info.Env(), pad.device));
                one.Set(at++, Napi::Number::New(info.Env(), pad.time));
                for (float v : pad.buttons)
                {
                    one.Set(at++, Napi::Number::New(info.Env(), v));
                }
                for (float v : pad.axes)
                {
                    one.Set(at++, Napi::Number::New(info.Env(), v));
                }
                one.Set(at++, Napi::String::New(info.Env(), pad.name));
                out.Set(out.Length(), one);
            }
            return out;
        });

        // Since the last call: frames, sum of driver ms, sum of GPU ms, sum of draw calls, longest driver ms, longest GPU ms
        add("frames", [this](const Napi::CallbackInfo& info) -> Napi::Value {
            decltype(m_frames) f;
            {
                std::scoped_lock lock{m_mutex};
                f = std::exchange(m_frames, {});
            }
            auto out = Napi::Array::New(info.Env());
            for (const double v : {static_cast<double>(f.count), f.driver, f.gpu, f.draws, f.driverTop, f.gpuTop})
            {
                out.Set(out.Length(), Napi::Number::New(info.Env(), v));
            }
            return out;
        });

        m_native = Napi::Persistent(native);
        m_native.SuppressDestruct(); // it goes away with the environment
        env.Global().Set("NVNative", native);

        auto& runtime = Babylon::JsRuntime::GetFromJavaScript(env);
        std::vector<Task> early;
        {
            std::scoped_lock lock{m_mutex};
            m_dispatch = [&runtime](Task task) { runtime.Dispatch(std::move(task)); };
            early.swap(m_early);
        }
        for (auto& task : early)
        {
            runtime.Dispatch(std::move(task));
        }
    }

    void HostServices::AddFrame(double driverMs, double gpuMs, uint32_t draws)
    {
        std::scoped_lock lock{m_mutex};
        ++m_frames.count;
        m_frames.driver += driverMs;
        m_frames.gpu += gpuMs;
        m_frames.draws += draws;
        m_frames.driverTop = std::max(m_frames.driverTop, driverMs);
        m_frames.gpuTop = std::max(m_frames.gpuTop, gpuMs);
    }

    void HostServices::Dispatch(Task task)
    {
        std::function<void(Task)> dispatch;
        {
            std::scoped_lock lock{m_mutex};
            if (!m_dispatch)
            {
                m_early.push_back(std::move(task));
                return;
            }
            dispatch = m_dispatch;
        }
        dispatch(std::move(task));
    }

    void HostServices::RunScripts(std::vector<std::string> assets)
    {
        for (auto& asset : assets)
        {
            Dispatch([self = shared_from_this(), asset = std::move(asset)](Napi::Env env) { self->RunScript(env, asset); });
        }
    }

    void HostServices::RunScript(Napi::Env env, const std::string& asset)
    {
        Napi::HandleScope scope{env};
        const auto start = std::chrono::steady_clock::now();
        const auto source = m_platform->ReadAsset(asset);
        if (!source)
        {
            m_platform->Log(LogLevel::Error, "Script not found: " + asset);
            return;
        }
        const auto read = std::chrono::steady_clock::now();
        try
        {
            if (source->find('\0') != std::string::npos)
            {
                throw Napi::TypeError::New(env, "The script contains a NUL character");
            }
            Napi::Eval(env, source->c_str(), ("app:///" + asset).c_str());
        }
        catch (const Napi::Error& error)
        {
            ReportError(asset, error);
        }
        const auto done = std::chrono::steady_clock::now();
        const auto ms = [](auto from, auto to) { return static_cast<int>(std::chrono::duration_cast<std::chrono::milliseconds>(to - from).count()); };
        char line[256];
        std::snprintf(line, sizeof(line), "script %s: %zu KB, read %d ms, run %d ms", asset.c_str(), source->size() / 1024, ms(start, read), ms(read, done));
        m_platform->Log(LogLevel::Info, line);
    }

    void HostServices::Post(Event event)
    {
        {
            std::scoped_lock lock{m_mutex};
            // A move replaces the previous one of the same finger if JavaScript has not seen it yet, so a slow frame does
            // not build up a queue. Anything else in between keeps the order intact.
            if (const auto* next = std::get_if<PointerEvent>(&event); next && next->action == PointerAction::Move)
            {
                for (auto it = m_events.rbegin(); it != m_events.rend(); ++it)
                {
                    auto* last = std::get_if<PointerEvent>(&*it);
                    if (!last || last->action != PointerAction::Move)
                    {
                        break;
                    }
                    if (last->id == next->id)
                    {
                        *last = *next;
                        return;
                    }
                }
            }
            m_events.push_back(std::move(event));
            if (m_drainScheduled)
            {
                return;
            }
            m_drainScheduled = true;
        }
        Dispatch([self = shared_from_this()](Napi::Env env) { self->Drain(env); });
    }

    void HostServices::Emit(std::u16string type, std::u16string json, std::vector<std::byte> body)
    {
        Post(NamedEvent{std::move(type), std::move(json), std::move(body)});
    }

    void HostServices::Pointer(const PointerEvent& event)
    {
        Post(event);
    }

    void HostServices::Pad(const PadState& state)
    {
        std::scoped_lock lock{m_mutex};
        const auto it = std::find_if(m_pads.begin(), m_pads.end(), [&](const PadState& pad) { return pad.device == state.device; });
        if (!state.connected)
        {
            if (it != m_pads.end())
            {
                m_pads.erase(it);
            }
        }
        else if (it != m_pads.end())
        {
            *it = state;
        }
        else
        {
            m_pads.push_back(state);
        }
    }

    void HostServices::Drain(Napi::Env env)
    {
        std::deque<Event> events;
        {
            std::scoped_lock lock{m_mutex};
            events.swap(m_events);
            m_drainScheduled = false;
        }
        for (const auto& event : events)
        {
            Napi::HandleScope scope{env};
            try
            {
                Deliver(env, event);
            }
            catch (const Napi::Error& error)
            {
                ReportError("event handler", error);
            }
        }
    }

    void HostServices::Deliver(Napi::Env env, const Event& event)
    {
        const auto native = m_native.Value();
        if (const auto* pointer = std::get_if<PointerEvent>(&event))
        {
            const auto handler = native.Get("onpointer");
            if (handler.IsFunction())
            {
                const auto number = [&](double v) { return Napi::Number::New(env, v); };
                handler.As<Napi::Function>().Call(native, {number(static_cast<int>(pointer->action)), number(pointer->id), number(pointer->x), number(pointer->y),
                    number(pointer->pressure), number(pointer->kind), number(pointer->button), number(pointer->buttons), Napi::Boolean::New(env, pointer->primary), number(pointer->time)});
            }
            return;
        }
        const auto& named = std::get<NamedEvent>(event);
        const auto handler = native.Get("onevent");
        if (handler.IsFunction())
        {
            handler.As<Napi::Function>().Call(native, {Napi::String::New(env, named.type), Napi::String::New(env, named.json), ToArrayBuffer(env, named.body.data(), named.body.size())});
        }
    }

    bool HostServices::WaitForJs(std::chrono::milliseconds limit, const std::function<void()>& meanwhile)
    {
        {
            std::scoped_lock lock{m_mutex};
            if (!m_dispatch)
            {
                return true; // no JavaScript yet
            }
        }
        auto done = std::make_shared<std::promise<void>>();
        auto future = done->get_future();
        Dispatch([done](Napi::Env) { done->set_value(); });
        if (!meanwhile)
        {
            return future.wait_for(limit) == std::future_status::ready;
        }
        const auto end = std::chrono::steady_clock::now() + limit;
        while (future.wait_for(std::chrono::milliseconds{4}) != std::future_status::ready)
        {
            if (std::chrono::steady_clock::now() >= end)
            {
                return false;
            }
            meanwhile();
        }
        return true;
    }

    void HostServices::ReportError(const std::string& where, const Napi::Error& error)
    {
        std::string text = Napi::GetErrorString(error); // the stack: V8 puts the message in it, JavaScriptCore does not
        if (text.find(error.Message()) == std::string::npos)
        {
            text = error.Message() + "\n" + text;
        }
        m_platform->Log(LogLevel::Error, "[" + where + "] " + text);
    }
}
