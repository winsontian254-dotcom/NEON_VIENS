// Starts the real game exactly as the app does (assets/boot/game.txt, host.js, native/ui, native/audio, native/engine) and taps through it.
// Usage: game_test <assets built with --game> <folder for the pictures> <#hash of the game, "" = a normal start> <seconds> [<JavaScript run every second>]
// The last argument may tap with NVNative.onpointer and ends the test by setting globalThis.NV_DONE to a text; it is given in a file.
#include "window.h"

#include "FakePlatform.h"
#include "FrameStats.h"
#include "check.h"

#include <Babylon/Embedding/Runtime.h>
#include <Babylon/Embedding/View.h>
#include <Babylon/Polyfills/WebAudio.h>

#include <future>
#include <thread>
#include <unistd.h>

using namespace std::chrono_literals;

int main(int argc, char** argv)
{
    if (argc < 5)
    {
        return 2;
    }
    const std::filesystem::path shots = argv[2];
    std::filesystem::create_directories(shots);
    XInitThreads();
    g_display = XOpenDisplay(nullptr);
    if (g_display == nullptr)
    {
        std::puts("no display");
        return 2;
    }
    // A phone of 2400 x 1080 pixels at 2.75 pixels per dp has a page of 872 x 392. The same page with 2 pixels per dp, so that the software GPU copes.
    constexpr int width = 1744, height = 784;
    ::setenv("GDK_SCALE", "2", 1); // where Babylon Native looks for the pixel ratio on Linux
    // empty storage, a first start; NV_STORE names a folder that is kept, for a second start (location.reload() is one)
    const char* kept = std::getenv("NV_STORE");
    const auto store = kept != nullptr ? std::filesystem::path{kept} : std::filesystem::temp_directory_path() / ("nv_game_test_" + std::to_string(::getpid()));
    auto owned = std::make_unique<FakePlatform>(argv[1]);
    FakePlatform& platform = *owned;
    const std::string hash = argv[3];
    platform.info = uR"({"model":"Linux","sdk":34,"release":"14","language":"en-US","languages":["en-US"],"cores":4,"memory":4,"refresh":60,"version":"0.1","code":1,"width":1744,"height":784,"ratio":2,"angle":90,"insets":{"left":0,"top":0,"right":0,"bottom":0},"hash":")" + std::u16string{hash.begin(), hash.end()} + u"\",\"pick\":" + (std::getenv("NV_PICK") != nullptr ? u"2" : u"0") + u"}"; // pick: which language
    auto host = std::make_shared<nv::HostServices>(std::move(owned), store / "localStorage.nv");
    platform.host = host;

    Babylon::Embedding::RuntimeOptions options{};
    options.log = [&](Babylon::Embedding::LogLevel level, std::string_view text) {
        using From = Babylon::Embedding::LogLevel;
        platform.Log(level == From::Error || level == From::Fatal ? nv::LogLevel::Error : nv::LogLevel::Info, std::string{text});
    };
    auto runtime = std::make_unique<Babylon::Embedding::Runtime>(std::move(options));
    Window window = OpenWindow(width, height);
    auto view = std::make_unique<Babylon::Embedding::View>(*runtime, window);
    view->Resize(width, height, Babylon::Embedding::CoordinateUnits::Physical);

    const auto frame = [&] {
        view->RenderFrame();
        nv::AddFrameStats(*host);
    };

    std::vector<std::string> scripts;
    {
        std::istringstream list{platform.ReadAsset("boot/game.txt").value_or("")};
        for (std::string line; std::getline(list, line);)
        {
            scripts.push_back(line);
        }
    }
    CHECK(scripts.size() > 10);
    std::string every;
    if (argc > 5)
    {
        std::ifstream in{argv[5]};
        every.assign(std::istreambuf_iterator<char>{in}, {});
    }
    runtime->RunOnJsThread([&](Napi::Env env) {
        env.Global().Set("NV_GPU_NAME", Napi::String::New(env, "Adreno (TM) 640"));
        host->Initialize(env);
        Babylon::Polyfills::WebAudio::Initialize(env);
        host->RunScripts(scripts);
    });

    std::string done;
    int shot = 0;
    const auto start = std::chrono::steady_clock::now();
    const auto elapsed = [&] { return std::chrono::duration<double>(std::chrono::steady_clock::now() - start).count(); };
    double next = 1;
    while (elapsed() < std::atof(argv[4]) && done.empty())
    {
        frame();
        std::this_thread::sleep_for(4ms);
        if (elapsed() < next || every.empty())
        {
            continue;
        }
        next = elapsed() + 1;
        if (!platform.Calls("restart").empty())
        {
            done = "restart";
            break;
        }
        // the answer: "" go on, "shot" take a picture, anything else ends the test with that text
        auto answer = std::make_shared<std::promise<std::string>>();
        auto future = answer->get_future();
        runtime->RunOnJsThread([&every, answer](Napi::Env env) {
            std::string text;
            try
            {
                const auto value = Napi::Eval(env, every.c_str(), "app:///every.js");
                text = value.IsString() ? value.As<Napi::String>().Utf8Value() : "";
            }
            catch (const Napi::Error& error)
            {
                std::printf("  every: %s\n", error.Message().c_str());
            }
            answer->set_value(text);
        });
        while (future.wait_for(4ms) != std::future_status::ready)
        {
            frame();
        }
        const std::string text = future.get();
        if (text == "shot")
        {
            Grab(window, shots / ("game-" + std::to_string(++shot) + ".ppm"));
            std::printf("  %.0f s: picture %d\n", elapsed(), shot);
        }
        else if (!text.empty())
        {
            done = text;
        }
    }
    Grab(window, shots / "game-end.ppm");
    std::printf("  ended after %.0f s: %s\n", elapsed(), done.empty() ? "time is up" : done.c_str());
    const char* expected = std::getenv("NV_EXPECT"); // how it has to end: "ok", or "restart" for the first start in another language
    CHECK(done.starts_with(expected != nullptr ? expected : "ok") || every.empty());

    if (done.starts_with("ok")) // Home in the middle of the level, and back: the calls of RenderThread.java and jni.cpp
    {
        const auto ask = [&](const char* code) {
            auto answer = std::make_shared<std::promise<std::string>>();
            auto future = answer->get_future();
            runtime->RunOnJsThread([code, answer](Napi::Env env) {
                try { answer->set_value(Napi::Eval(env, code, "app:///ask.js").ToString().Utf8Value()); }
                catch (const Napi::Error& error) { answer->set_value("error: " + error.Message()); }
            });
            while (future.wait_for(4ms) != std::future_status::ready)
            {
                frame();
            }
            return future.get();
        };
        const auto saves = host->GetStorage().GetStats().fileBytes;
        host->Emit(u"lifecycle", uR"({"state":"pause"})");
        CHECK(host->WaitForJs(5s, [&] { frame(); }));
        host->GetStorage().Sync();
        Babylon::Polyfills::WebAudio::SetPaused(true);
        runtime->Suspend();
        host->Emit(u"surface", uR"({"lost":true})");
        view.reset();
        XDestroyWindow(g_display, window);
        XSync(g_display, False);
        std::this_thread::sleep_for(500ms);
        Babylon::Polyfills::WebAudio::SetPaused(false);
        runtime->Resume();
        host->Emit(u"lifecycle", uR"({"state":"resume"})");
        window = OpenWindow(width, height);
        view = std::make_unique<Babylon::Embedding::View>(*runtime, window);
        view->Resize(width, height, Babylon::Embedding::CoordinateUnits::Physical);
        const std::string before = ask("String(NV.G.active.getFrameId())");
        const auto until = std::chrono::steady_clock::now() + 8s;
        while (std::chrono::steady_clock::now() < until)
        {
            frame();
            std::this_thread::sleep_for(4ms);
        }
        const std::string state = ask("[NV.G.active.getFrameId(), NV.G.errs || 0, document.hidden, NV.Level.active, NV.Level.debug().paused].join(' ')");
        const auto picture = Grab(window, shots / "game-back.ppm");
        std::printf("  back from Home: frame %s, then frame / errors / hidden / level / paused: %s; %d lit pixels; the store grew by %d bytes\n", before.c_str(), state.c_str(), picture.Lit(),
            static_cast<int>(host->GetStorage().GetStats().fileBytes - saves));
        CHECK(std::atoi(state.c_str()) > std::atoi(before.c_str()) + 5);
        CHECK(state.find(" 0 false true true") != std::string::npos); // the game pauses itself, as in a browser
        CHECK(picture.Lit() > 5000);
    }
    bool reported = false; // the speed report of the level, as the owner will read it
    for (const auto& call : platform.Calls("mark"))
    {
        const std::string& text = call.json;
        if (text.find("frames") != std::string::npos)
        {
            std::printf("  %s\n", text.c_str());
            reported = reported || (text.find("level ") != std::string::npos && text.find("HUD layout") != std::string::npos);
        }
    }
    CHECK(reported || expected != nullptr || every.empty());
    CHECK(platform.Errors().empty());
    const int code = Finish("game_test");
    if (kept == nullptr)
    {
        std::filesystem::remove_all(store);
    }
    std::fflush(stdout);
    ::_exit(code);
}
