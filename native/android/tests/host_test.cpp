// Runs host.js and host.test.js in Babylon Native's JavaScript runtime with the app's own HostServices.
// Usage: host_test <folder with host/ (the built assets)> <host.test.js> [<ui.test.js>]
#include "EngineSetup.h"
#include "FakePlatform.h"
#include "check.h"

#include <Babylon/AppRuntime.h>
#include <Babylon/Polyfills/AbortController.h>
#include <Babylon/Polyfills/Blob.h>
#include <Babylon/Polyfills/Console.h>
#include <Babylon/Polyfills/File.h>
#include <Babylon/Polyfills/Performance.h>
#include <Babylon/Polyfills/Scheduling.h>
#include <Babylon/Polyfills/TextDecoder.h>
#include <Babylon/Polyfills/TextEncoder.h>

#include <thread>
#include <unistd.h>

using namespace std::chrono_literals; // the limits below are long because the test also runs in an emulated phone processor

int main(int argc, char** argv)
{
    if (argc < 3)
    {
        return 2;
    }
    const auto store = std::filesystem::temp_directory_path() / ("nv_host_test_" + std::to_string(::getpid()));
    for (int start = 1; start <= 2; ++start) // the second start must find what the first one stored
    {
        auto owned = std::make_unique<FakePlatform>(argv[1]);
        FakePlatform& platform = *owned;
        platform.quiet = true;
        {
            std::ifstream in{argv[2]};
            platform.files["test.js"] = {std::istreambuf_iterator<char>{in}, {}};
            platform.files["bad.js"] = "globalThis.beforeError = 1;\nnull.boom;\nglobalThis.afterError = 1;";
            platform.files["start.js"] = "globalThis.START = " + std::to_string(start) + ";";
        }
        auto host = std::make_shared<nv::HostServices>(std::move(owned), store / "localStorage.nv");
        platform.host = host;

        // Posted before JavaScript exists: must arrive later, in this order
        host->RunScripts({"host/host.js", "start.js", "bad.js", "not-there.js", "test.js"});
        CHECK(host->WaitForJs(1ms)); // nothing to wait for yet

        nv::PrepareEngine();
        Babylon::AppRuntime::Options options{};
        options.UnhandledExceptionHandler = [&](const Napi::Error& error) { platform.Log(nv::LogLevel::Error, "uncaught: " + Napi::GetErrorString(error)); };
        Babylon::AppRuntime runtime{options};
        runtime.Dispatch([&](Napi::Env env) {
            Babylon::Polyfills::Console::Initialize(env, [&](const char* message, Babylon::Polyfills::Console::LogLevel level) {
                platform.Log(level == Babylon::Polyfills::Console::LogLevel::Error ? nv::LogLevel::Error : nv::LogLevel::Info, message);
            });
            Babylon::Polyfills::Scheduling::Initialize(env);
            Babylon::Polyfills::TextDecoder::Initialize(env);
            Babylon::Polyfills::TextEncoder::Initialize(env);
            Babylon::Polyfills::AbortController::Initialize(env);
            Babylon::Polyfills::Blob::Initialize(env);
            Babylon::Polyfills::File::Initialize(env);
            Babylon::Polyfills::Performance::Initialize(env);
            nv::ReportUnhandledRejections(env, [&](const std::string& text) { platform.Log(nv::LogLevel::Error, text); });
            host->Initialize(env);
        });
        for (int i = 0; i < 9000 && platform.LogText().find("TESTS READY") == std::string::npos; ++i)
        {
            std::this_thread::sleep_for(20ms);
        }
        CHECK(platform.LogText().find("TESTS READY") != std::string::npos);
        CHECK(platform.Errors().find("[bad.js]") != std::string::npos);       // reported ...
        CHECK(platform.Errors().find("Script not found: not-there.js") != std::string::npos); // ... and test.js still ran

        // Events from other threads, as on the phone
        std::thread input{[&] {
            using nv::PointerAction;
            host->Pointer({PointerAction::Down, 2, 262.5f, 525.f, .5f, 0, 0, 1, true, 10});
            host->Pointer({PointerAction::Down, 3, 1050.f, 105.f, .5f, 0, 0, 1, false, 11});
            for (int i = 1; i <= 100; ++i) // many moves in one go are merged, but the last position counts
            {
                host->Pointer({PointerAction::Move, 2, 262.5f + static_cast<float>(i), 525.f, .5f, 0, -1, 1, true, 12});
                host->Pointer({PointerAction::Move, 3, 1050.f, 105.f + static_cast<float>(i), .5f, 0, -1, 1, false, 12});
            }
            host->Pointer({PointerAction::Up, 2, 362.5f, 525.f, 0, 0, 0, 0, true, 13});
            host->Pointer({PointerAction::Cancel, 3, 1050.f, 205.f, 0, 0, 0, 0, false, 14});
        }};
        input.join();
        nv::PadState pad;
        pad.device = 9;
        pad.connected = true;
        pad.name = u"Xbox Wireless Controller";
        pad.buttons[0] = 1;
        pad.buttons[7] = .25f;
        pad.axes = {-.5f, .25f, 1, -1};
        host->Pad(pad);
        host->Emit(u"key", uR"({"type":"keydown","code":"KeyW","key":"w","repeat":false,"shiftKey":false,"ctrlKey":false,"altKey":false,"metaKey":false})");
        host->Emit(u"surface", uR"({"width":2000,"height":1000,"ratio":2,"angle":270,"insets":{"left":0,"top":0,"right":80,"bottom":0},"lost":false})");
        host->Emit(u"orientation", uR"({"alpha":10,"beta":20,"gamma":30})");
        host->Emit(u"back", u"{}");
        host->Emit(u"back", u"{}");
        host->Emit(u"nonsense", u"{}");
        host->Emit(u"lifecycle", uR"({"state":"pause"})");
        CHECK(host->WaitForJs(60s)); // everything above has been handled when this returns
        CHECK(platform.LogText().find("PAUSED") != std::string::npos);
        CHECK(platform.Calls("exit").size() == 1 && platform.Calls("backHandled").size() == 1);
        std::this_thread::sleep_for(100ms); // the test polls the controller with a timer
        pad.connected = false;
        host->Pad(pad);
        host->Emit(u"text", uR"({"value":"finish","start":0,"end":0,"done":true})");
        for (int i = 0; i < 3000 && platform.LogText().find("TESTS DONE") == std::string::npos; ++i)
        {
            std::this_thread::sleep_for(20ms);
        }
        const auto log = platform.LogText();
        const auto done = log.find("TESTS DONE ");
        CHECK(done != std::string::npos);
        const int jsChecks = done == std::string::npos ? 0 : std::atoi(log.c_str() + done + 11);
        std::printf("  start %d: %d checks in JavaScript\n", start, jsChecks);
        CHECK(jsChecks > 90);
        CHECK(platform.Errors().find("FAIL") == std::string::npos);
        CHECK(platform.Errors().find("uncaught") == std::string::npos);

        const bool v8 = log.find("ENGINE V8") != std::string::npos;
        CHECK((platform.Errors().find("Unhandled promise rejection: Error: expected: nobody handles this") != std::string::npos) == v8); // only V8 reports them
        CHECK(platform.Errors().find("handled later") == std::string::npos);
        for (size_t at = log.find("COMPILED"); at != std::string::npos; at = log.find("COMPILED", at + 1))
        {
            std::printf("  %s\n", log.substr(at, log.find('\n', at) - at).c_str());
        }

        const auto share = platform.Calls("share");
        CHECK(share.size() == 1 && share[0].json == R"({"name":"a.txt","text":"line \"1\"\n??"})");
        CHECK(platform.Calls("vibrate").size() == 3);
        CHECK(platform.Calls("rumble").size() == 1 && platform.Calls("rumble")[0].json == R"({"device":9,"strong":1,"weak":0.5,"ms":80})");
        CHECK(platform.Calls("httpAbort").size() == 1);
        const auto http = platform.Calls("http");
        CHECK(!http.empty() && http[0].json == R"({"id":1,"url":"https://test/status/404","method":"PUT","headers":["content-type","application/json","authorization","Bearer x"],"hasBody":true})" && http[0].body == R"({"score":5})");

        // With native/ui in the assets: the adapter between the two, against the real thing
        if (argc > 3 && start == 1 && platform.ReadAsset("ui/dist/nvui.js"))
        {
            std::ifstream in{argv[3]};
            platform.files["ui.test.js"] = {std::istreambuf_iterator<char>{in}, {}};
            const auto count = [&](const char* name) { return platform.Calls(name).size(); };
            const auto restarts = count("restart"), links = count("openUrl"), gyros = count("gyro"), opened = count("textOpen"), closed = count("textClose"), sets = count("textSet");
            host->RunScripts({"ui/dist/nvui.js", "ui.test.js"});
            CHECK(host->WaitForJs(60s));
            const auto text = platform.LogText();
            const auto ui = text.find("UI DONE ");
            CHECK(ui != std::string::npos);
            std::printf("  native/ui: %s checks\n", ui == std::string::npos ? "0" : text.substr(ui + 8, text.find('\n', ui) - ui - 8).c_str());
            CHECK(count("restart") == restarts + 1 && count("openUrl") == links + 1);
            CHECK(count("gyro") == gyros + 2); // on, then off
            CHECK(count("textOpen") == opened + 2 && count("textClose") > closed && count("textSet") == sets + 1);
            const auto open = platform.Calls("textOpen");
            CHECK(!open.empty() && open.back().json.find(R"("value":"old","type":"password")") != std::string::npos);
            CHECK(open.size() > 1 && open[open.size() - 2].json.find(R"("max":5)") != std::string::npos);
            CHECK(platform.Errors().find("FAIL") == std::string::npos);
        }

        // JavaScript that is stuck must not block the app for ever
        platform.files["loop.js"] = "{ const t = Date.now(); while (Date.now() - t < 700); }";
        host->RunScripts({"loop.js"});
        const auto t = std::chrono::steady_clock::now();
        CHECK(!host->WaitForJs(100ms));
        CHECK(std::chrono::steady_clock::now() - t < 400ms);
        CHECK(host->WaitForJs(60s));
    }
    std::filesystem::remove_all(store);
    return Finish("host_test");
}
