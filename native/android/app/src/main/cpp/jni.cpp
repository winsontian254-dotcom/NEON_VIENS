// JNI layer of the app: com.neonveins.nativetest.Native (Java calls C++) and Host.call / Host.log (C++ calls Java).
//
// Threads: `start attach resize frame detach waitForJs pause resume` belong to the render thread (Babylon Native checks this),
// `emit pointer pad sync` may come from any thread and never wait, JavaScript runs on a thread of its own.
// JavaScript waits for the render thread when it reads a canvas back, so the render thread only waits for JavaScript in
// waitForJs, which goes on drawing.
#include "EngineSetup.h"
#include "FrameStats.h"
#include "HostServices.h"

#include <AndroidExtensions/Globals.h>
#include <Babylon/Embedding/Runtime.h>
#include <Babylon/Embedding/View.h>

#if NV_WITH_AUDIO
#include <Babylon/Polyfills/WebAudio.h>
#endif

#include <GLES3/gl3.h>
#include <android/asset_manager.h>
#include <android/log.h>
#include <android/native_window.h>
#include <android/native_window_jni.h>
#include <jni.h>

#include <algorithm>
#include <fstream>
#include <memory>
#include <mutex>

namespace
{
    constexpr const char* Tag = "NeonVeins";
    constexpr const char* JavaPackage = "com/neonveins/nativetest/";

    jclass g_hostClass{};
    jmethodID g_hostCall{}, g_hostLog{};

    JNIEnv* Env() { return android::global::GetEnvForCurrentThread(); }

    // Java strings are UTF-16, like JavaScript's: no detour through JNI's "modified UTF-8".
    std::u16string ToU16(JNIEnv* env, jstring text)
    {
        if (text == nullptr)
        {
            return {};
        }
        std::u16string out(static_cast<size_t>(env->GetStringLength(text)), u'\0');
        env->GetStringRegion(text, 0, static_cast<jsize>(out.size()), reinterpret_cast<jchar*>(out.data()));
        return out;
    }

    jstring ToJava(JNIEnv* env, const std::u16string& text)
    {
        return env->NewString(reinterpret_cast<const jchar*>(text.data()), static_cast<jsize>(text.size()));
    }

    std::string ToUtf8(JNIEnv* env, jstring text) // paths only: plain ASCII
    {
        const char* chars = env->GetStringUTFChars(text, nullptr);
        std::string out{chars != nullptr ? chars : ""};
        env->ReleaseStringUTFChars(text, chars);
        return out;
    }

    jbyteArray ToJava(JNIEnv* env, const void* data, size_t size)
    {
        jbyteArray out = env->NewByteArray(static_cast<jsize>(size));
        if (out != nullptr && size > 0)
        {
            env->SetByteArrayRegion(out, 0, static_cast<jsize>(size), static_cast<const jbyte*>(data));
        }
        return out;
    }

    // Local references are only freed on return to Java, which never happens on the JavaScript thread.
    struct LocalFrame
    {
        explicit LocalFrame(JNIEnv* e) : env{e} { env->PushLocalFrame(16); }
        ~LocalFrame() { env->PopLocalFrame(nullptr); }
        JNIEnv* env;
    };

    void ClearException(JNIEnv* env)
    {
        if (env->ExceptionCheck())
        {
            env->ExceptionDescribe(); // to logcat
            env->ExceptionClear();
        }
    }

    class AndroidPlatform final : public nv::Platform
    {
    public:
        std::u16string Call(const std::u16string& name, const std::u16string& json, const std::vector<std::byte>& body) override
        {
            JNIEnv* env = Env();
            LocalFrame frame{env};
            auto result = static_cast<jstring>(env->CallStaticObjectMethod(g_hostClass, g_hostCall, ToJava(env, name), ToJava(env, json),
                body.empty() ? nullptr : ToJava(env, body.data(), body.size())));
            if (env->ExceptionCheck())
            {
                ClearException(env);
                return {};
            }
            return ToU16(env, result);
        }

        std::optional<std::string> ReadAsset(const std::string& path) override
        {
            // The phone's own fonts, for the characters the game's fonts lack (Chinese): NVHost.readBytes('/system/fonts/...')
            if (path.starts_with("/system/fonts/") && path.find("..") == std::string::npos)
            {
                std::ifstream in{path, std::ios::binary};
                return in ? std::optional{std::string{std::istreambuf_iterator<char>{in}, {}}} : std::nullopt;
            }
            AAsset* asset = AAssetManager_open(android::global::GetAssetManager(), path.c_str(), AASSET_MODE_STREAMING);
            if (asset == nullptr)
            {
                return std::nullopt;
            }
            std::string data(static_cast<size_t>(AAsset_getLength64(asset)), '\0');
            size_t at = 0;
            while (at < data.size())
            {
                const int n = AAsset_read(asset, data.data() + at, data.size() - at);
                if (n <= 0)
                {
                    break;
                }
                at += static_cast<size_t>(n);
            }
            AAsset_close(asset);
            if (at != data.size())
            {
                Log(nv::LogLevel::Error, "Asset cut short: " + path);
                return std::nullopt;
            }
            return data;
        }

        void Log(nv::LogLevel level, const std::string& text) override
        {
            constexpr int priority[] = {ANDROID_LOG_DEBUG, ANDROID_LOG_INFO, ANDROID_LOG_WARN, ANDROID_LOG_ERROR};
            __android_log_write(priority[static_cast<int>(level)], Tag, text.c_str());
            if (level == nv::LogLevel::Debug)
            {
                return;
            }
            JNIEnv* env = Env();
            LocalFrame frame{env};
            env->CallStaticVoidMethod(g_hostClass, g_hostLog, static_cast<jint>(level), ToJava(env, text.data(), text.size()));
            ClearException(env);
        }
    };

    struct WindowRelease
    {
        void operator()(ANativeWindow* window) const { ANativeWindow_release(window); }
    };

    struct App
    {
        std::shared_ptr<nv::HostServices> host;
        std::unique_ptr<Babylon::Embedding::Runtime> runtime;
        std::unique_ptr<ANativeWindow, WindowRelease> window; // outlives the view
        std::unique_ptr<Babylon::Embedding::View> view;
        std::vector<std::string> scripts; // to run once there is a picture
    } g_app; // render thread

    std::mutex g_hostMutex;
    std::shared_ptr<nv::HostServices> g_host; // the same object for the other threads

    std::shared_ptr<nv::HostServices> Host()
    {
        std::scoped_lock lock{g_hostMutex};
        return g_host;
    }

    // C++ exceptions must not leave a JNI function.
    template<typename F>
    bool Guard(const char* what, F&& function)
    {
        try
        {
            function();
            return true;
        }
        catch (const std::exception& e)
        {
            if (const auto host = Host())
            {
                host->GetPlatform().Log(nv::LogLevel::Error, std::string{what} + ": " + e.what());
            }
            else
            {
                __android_log_print(ANDROID_LOG_ERROR, Tag, "%s: %s", what, e.what());
            }
            return false;
        }
    }

    // ---- any thread, once per process ----
    void Init(JNIEnv* env, jclass, jobject context, jstring storageFile)
    {
        JavaVM* vm{};
        env->GetJavaVM(&vm);
        android::global::Initialize(vm, context);
        Guard("init", [&] {
            auto host = std::make_shared<nv::HostServices>(std::make_unique<AndroidPlatform>(), ToUtf8(env, storageFile));
            std::scoped_lock lock{g_hostMutex};
            g_host = std::move(host);
        });
    }

    // ---- render thread ----
    jboolean Start(JNIEnv* env, jclass, jstring shaderCache, jint msaa, jobjectArray scripts)
    {
        return Guard("start", [&] {
            g_app.host = Host();
            if (!g_app.host)
            {
                throw std::runtime_error{"init() has not run"};
            }
            Babylon::Embedding::RuntimeOptions options{};
            options.msaaSamples = static_cast<uint8_t>(msaa);
#if BABYLON_NATIVE_PLUGIN_SHADERCACHE
            options.shaderCachePath = ToUtf8(env, shaderCache);
#else
            (void)shaderCache;
#endif
            options.log = [host = g_app.host](Babylon::Embedding::LogLevel level, std::string_view message) {
                using From = Babylon::Embedding::LogLevel;
                const auto to = level == From::Verbose ? nv::LogLevel::Debug : level == From::Log ? nv::LogLevel::Info : level == From::Warn ? nv::LogLevel::Warn : nv::LogLevel::Error;
                host->GetPlatform().Log(to, std::string{message});
            };
            nv::PrepareEngine();
            g_app.runtime = std::make_unique<Babylon::Embedding::Runtime>(std::move(options));

            const jsize count = env->GetArrayLength(scripts);
            for (jsize i = 0; i < count; ++i)
            {
                auto script = static_cast<jstring>(env->GetObjectArrayElement(scripts, i));
                g_app.scripts.push_back(ToUtf8(env, script));
                env->DeleteLocalRef(script);
            }
        }) ? JNI_TRUE : JNI_FALSE;
    }

    void Detach(JNIEnv*, jclass)
    {
        Guard("detach", [] {
            g_app.view.reset();
            g_app.window.reset();
        });
    }

    // With the first surface: the graphics driver is only known now, and the game picks its quality preset from the name.
    void StartScripts()
    {
        const auto text = [](GLenum name) {
            const auto* value = reinterpret_cast<const char*>(glGetString(name));
            return std::string{value != nullptr ? value : ""};
        };
        const std::string gpu = text(GL_RENDERER);
        g_app.host->GetPlatform().Log(nv::LogLevel::Info, "Graphics: " + gpu + ", " + text(GL_VERSION));
        g_app.runtime->RunOnJsThread([host = g_app.host, gpu, list = std::move(g_app.scripts)](Napi::Env env) mutable {
            nv::ReportUnhandledRejections(env, [host](const std::string& message) { host->GetPlatform().Log(nv::LogLevel::Error, message); });
            env.Global().Set("NV_GPU_NAME", Napi::String::New(env, gpu)); // read by native/engine
            host->Initialize(env);
#if NV_WITH_AUDIO
            Babylon::Polyfills::WebAudio::Initialize(env);
#endif
            host->RunScripts(std::move(list));
        });
        g_app.scripts.clear();
    }

    jboolean Attach(JNIEnv* env, jclass, jobject surface, jint width, jint height)
    {
        return Guard("attach", [&] {
            Detach(env, nullptr);
            g_app.window.reset(surface != nullptr ? ANativeWindow_fromSurface(env, surface) : nullptr);
            if (!g_app.window || !g_app.runtime)
            {
                throw std::runtime_error{"no surface"};
            }
            g_app.view = std::make_unique<Babylon::Embedding::View>(*g_app.runtime, g_app.window.get());
            g_app.view->Resize(static_cast<uint32_t>(width), static_cast<uint32_t>(height), Babylon::Embedding::CoordinateUnits::Physical);
            if (!g_app.scripts.empty())
            {
                StartScripts();
            }
        }) ? JNI_TRUE : JNI_FALSE;
    }

    void Resize(JNIEnv*, jclass, jint width, jint height)
    {
        Guard("resize", [&] {
            if (g_app.view && width > 0 && height > 0)
            {
                g_app.view->Resize(static_cast<uint32_t>(width), static_cast<uint32_t>(height), Babylon::Embedding::CoordinateUnits::Physical);
            }
        });
    }

    jboolean Frame(JNIEnv*, jclass)
    {
        return Guard("frame", [] {
            if (g_app.view)
            {
                g_app.view->RenderFrame();
                nv::AddFrameStats(*g_app.host);
            }
        }) ? JNI_TRUE : JNI_FALSE;
    }

    // Keeps drawing while it waits: see HostServices::WaitForJs
    jboolean WaitForJs(JNIEnv* env, jclass, jint milliseconds)
    {
        const auto host = Host();
        return !host || host->WaitForJs(std::chrono::milliseconds{milliseconds}, [env] { Frame(env, nullptr); }) ? JNI_TRUE : JNI_FALSE;
    }

    void PauseAudio(bool paused)
    {
#if NV_WITH_AUDIO
        Babylon::Polyfills::WebAudio::SetPaused(paused);
#else
        (void)paused;
#endif
    }

    void Pause(JNIEnv*, jclass)
    {
        PauseAudio(true);
        Guard("pause", [] { if (g_app.runtime) { g_app.runtime->Suspend(); } });
    }

    void Resume(JNIEnv*, jclass)
    {
        PauseAudio(false);
        Guard("resume", [] { if (g_app.runtime) { g_app.runtime->Resume(); } });
    }

    // ---- any thread ----
    void Emit(JNIEnv* env, jclass, jstring type, jstring json, jbyteArray body)
    {
        const auto host = Host();
        if (!host)
        {
            return;
        }
        std::vector<std::byte> bytes;
        if (body != nullptr)
        {
            bytes.resize(static_cast<size_t>(env->GetArrayLength(body)));
            env->GetByteArrayRegion(body, 0, static_cast<jsize>(bytes.size()), reinterpret_cast<jbyte*>(bytes.data()));
        }
        host->Emit(ToU16(env, type), ToU16(env, json), std::move(bytes));
    }

    void Pointer(JNIEnv*, jclass, jint action, jint id, jfloat x, jfloat y, jfloat pressure, jint kind, jint button, jint buttons, jboolean primary, jdouble time)
    {
        if (const auto host = Host())
        {
            host->Pointer({static_cast<nv::PointerAction>(action), id, x, y, pressure, kind, button, buttons, primary == JNI_TRUE, time});
        }
    }

    void Pad(JNIEnv* env, jclass, jint device, jboolean connected, jstring name, jfloatArray buttons, jfloatArray axes, jdouble time)
    {
        const auto host = Host();
        if (!host)
        {
            return;
        }
        nv::PadState pad;
        pad.device = device;
        pad.connected = connected == JNI_TRUE;
        pad.time = time;
        if (pad.connected)
        {
            pad.name = ToU16(env, name);
            const auto copy = [env](jfloatArray from, auto& to) {
                env->GetFloatArrayRegion(from, 0, std::min(env->GetArrayLength(from), static_cast<jsize>(to.size())), to.data());
            };
            copy(buttons, pad.buttons);
            copy(axes, pad.axes);
        }
        host->Pad(pad);
    }

    void Sync(JNIEnv*, jclass)
    {
        if (const auto host = Host())
        {
            host->GetStorage().Sync();
        }
    }
}

extern "C" JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*)
{
    JNIEnv* env{};
    if (vm->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6) != JNI_OK)
    {
        return JNI_ERR;
    }
    const auto find = [&](const char* name) { return env->FindClass((std::string{JavaPackage} + name).c_str()); };

    const jclass host = find("Host");
    if (host == nullptr)
    {
        return JNI_ERR;
    }
    g_hostClass = static_cast<jclass>(env->NewGlobalRef(host));
    g_hostCall = env->GetStaticMethodID(host, "call", "(Ljava/lang/String;Ljava/lang/String;[B)Ljava/lang/String;");
    g_hostLog = env->GetStaticMethodID(host, "log", "(I[B)V");

    const JNINativeMethod methods[] = {
        {"init", "(Landroid/content/Context;Ljava/lang/String;)V", reinterpret_cast<void*>(Init)},
        {"start", "(Ljava/lang/String;I[Ljava/lang/String;)Z", reinterpret_cast<void*>(Start)},
        {"attach", "(Landroid/view/Surface;II)Z", reinterpret_cast<void*>(Attach)},
        {"resize", "(II)V", reinterpret_cast<void*>(Resize)},
        {"frame", "()Z", reinterpret_cast<void*>(Frame)},
        {"detach", "()V", reinterpret_cast<void*>(Detach)},
        {"pause", "()V", reinterpret_cast<void*>(Pause)},
        {"resume", "()V", reinterpret_cast<void*>(Resume)},
        {"emit", "(Ljava/lang/String;Ljava/lang/String;[B)V", reinterpret_cast<void*>(Emit)},
        {"pointer", "(IIFFFIIIZD)V", reinterpret_cast<void*>(Pointer)},
        {"pad", "(IZLjava/lang/String;[F[FD)V", reinterpret_cast<void*>(Pad)},
        {"waitForJs", "(I)Z", reinterpret_cast<void*>(WaitForJs)},
        {"sync", "()V", reinterpret_cast<void*>(Sync)},
    };
    const jclass native = find("Native");
    if (g_hostCall == nullptr || g_hostLog == nullptr || native == nullptr || env->RegisterNatives(native, methods, static_cast<jint>(std::size(methods))) != JNI_OK)
    {
        return JNI_ERR;
    }
    return JNI_VERSION_1_6;
}
