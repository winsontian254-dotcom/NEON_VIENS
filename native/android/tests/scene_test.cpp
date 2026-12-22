// Draws the built-in self-test with Babylon Native in an X11 window and walks through what a phone does to the app: touches,
// a controller, pause and resume, the surface taken away and given back, a new size. Same calls, same order and same
// threads as jni.cpp and RenderThread.java. Usage: scene_test <assets folder> <folder for the pictures>   (under Xvfb)
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#undef None
#undef Status
#undef Bool
#undef Success

#include "FakePlatform.h"
#include "check.h"

#include <Babylon/Embedding/Runtime.h>
#include <Babylon/Embedding/View.h>

#include <future>
#include <thread>
#include <unistd.h>

using namespace std::chrono_literals;

namespace
{
    Display* g_display;

    Window OpenWindow(int width, int height)
    {
        const Window window = XCreateSimpleWindow(g_display, DefaultRootWindow(g_display), 0, 0, static_cast<unsigned>(width), static_cast<unsigned>(height), 0, 0, 0);
        XMapWindow(g_display, window);
        XSync(g_display, False);
        return window;
    }

    struct Picture
    {
        int width{}, height{};
        std::string rgb;
        // How many pixels are close to a colour, within a rectangle
        int Count(int r, int g, int b, int x0, int y0, int x1, int y1) const
        {
            int n = 0;
            for (int y = std::max(0, y0); y < std::min(height, y1); ++y)
            {
                for (int x = std::max(0, x0); x < std::min(width, x1); ++x)
                {
                    const auto* p = reinterpret_cast<const unsigned char*>(rgb.data()) + 3 * (y * width + x);
                    n += std::abs(p[0] - r) < 40 && std::abs(p[1] - g) < 40 && std::abs(p[2] - b) < 40;
                }
            }
            return n;
        }
        int Lit() const
        {
            int n = 0;
            for (size_t i = 0; i + 2 < rgb.size(); i += 3)
            {
                n += static_cast<unsigned char>(rgb[i]) > 90;
            }
            return n;
        }
    };

    Picture Grab(Window window, const std::filesystem::path& file)
    {
        XWindowAttributes a{};
        XGetWindowAttributes(g_display, window, &a);
        XImage* image = XGetImage(g_display, window, 0, 0, static_cast<unsigned>(a.width), static_cast<unsigned>(a.height), AllPlanes, ZPixmap);
        Picture out{a.width, a.height, {}};
        for (int y = 0; y < a.height; ++y)
        {
            for (int x = 0; x < a.width; ++x)
            {
                const unsigned long p = XGetPixel(image, x, y);
                out.rgb.push_back(static_cast<char>((p >> 16) & 0xff));
                out.rgb.push_back(static_cast<char>((p >> 8) & 0xff));
                out.rgb.push_back(static_cast<char>(p & 0xff));
            }
        }
        XDestroyImage(image);
        std::ofstream{file, std::ios::binary} << "P6 " << out.width << " " << out.height << " 255\n" << out.rgb;
        return out;
    }
}

int main(int argc, char** argv)
{
    if (argc < 3)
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

    const auto store = std::filesystem::temp_directory_path() / ("nv_scene_test_" + std::to_string(::getpid()));
    auto owned = std::make_unique<FakePlatform>(argv[1]);
    FakePlatform& platform = *owned;
    platform.info = uR"({"model":"Linux","sdk":34,"release":"14","language":"en","languages":["en"],"cores":4,"memory":8,"refresh":60,"version":"0.1","code":1,"width":1280,"height":576,"ratio":1,"angle":90,"insets":{"left":0,"top":0,"right":0,"bottom":0}})";
    auto host = std::make_shared<nv::HostServices>(std::move(owned), store / "localStorage.nv");
    platform.host = host;

    Babylon::Embedding::RuntimeOptions options{};
    options.log = [&](Babylon::Embedding::LogLevel level, std::string_view text) {
        using From = Babylon::Embedding::LogLevel;
        platform.Log(level == From::Error || level == From::Fatal ? nv::LogLevel::Error : nv::LogLevel::Info, std::string{text});
    };
    auto runtime = std::make_unique<Babylon::Embedding::Runtime>(std::move(options));
    Window window = OpenWindow(1280, 576);
    auto view = std::make_unique<Babylon::Embedding::View>(*runtime, window);
    view->Resize(1280, 576, Babylon::Embedding::CoordinateUnits::Physical);
    runtime->RunOnJsThread([&](Napi::Env env) {
        host->Initialize(env);
        host->RunScripts({"host/host.js", "vendor/babylon.es5.js", "host/selftest.js"});
    });

    const auto frames = [&] {
        auto value = std::make_shared<std::promise<int>>();
        runtime->RunOnJsThread([value](Napi::Env env) {
            const auto test = env.Global().Get("NV_SELFTEST");
            value->set_value(test.IsObject() ? test.As<Napi::Object>().Get("frames").ToNumber().Int32Value() : 0);
        });
        return value->get_future().get();
    };
    const auto run = [&](int ms) {
        const auto end = std::chrono::steady_clock::now() + std::chrono::milliseconds{ms};
        while (std::chrono::steady_clock::now() < end)
        {
            view->RenderFrame();
            std::this_thread::sleep_for(4ms);
        }
    };
    const auto until = [&](int count, int limitMs) {
        for (int waited = 0; waited < limitMs && frames() < count; waited += 100)
        {
            run(100);
        }
        return frames() >= count;
    };

    CHECK(until(100, 60000)); // at frame 90 it compiles the game's scripts
    run(400);
    const auto first = Grab(window, shots / "1-start.ppm");
    CHECK(first.Lit() > 15000);
    CHECK(first.Count(255, 51, 102, 0, 0, 1280, 576) == 0);

    // Two fingers: a coloured ring appears around each
    using nv::PointerAction;
    host->Pointer({PointerAction::Down, 2, 200, 400, .5f, 0, 0, 1, true, 1});
    host->Pointer({PointerAction::Down, 3, 1000, 150, .5f, 0, 0, 1, false, 1});
    host->Pointer({PointerAction::Move, 3, 1100, 150, .5f, 0, -1, 1, false, 2});
    nv::PadState pad;
    pad.device = 1;
    pad.connected = true;
    pad.name = u"Test pad";
    pad.axes = {0, 0, .5f, -.5f};
    pad.buttons[6] = .75f;
    pad.buttons[1] = 1;
    host->Pad(pad);
    host->Emit(u"orientation", uR"({"alpha":10,"beta":20,"gamma":30})");
    run(500);
    const auto touched = Grab(window, shots / "2-touch.ppm");
    const int ring1 = touched.Count(255, 51, 102, 130, 330, 270, 470), ring2 = touched.Count(26, 242, 255, 1030, 80, 1170, 220);
    std::printf("  rings: %d and %d pixels\n", ring1, ring2);
    CHECK(ring1 > 300 && ring2 > 300);
    CHECK(touched.Count(255, 51, 102, 185, 385, 215, 415) == 0); // the finger is in the middle of its ring
    host->Pointer({PointerAction::Up, 2, 200, 400, 0, 0, 0, 0, true, 3});
    host->Pointer({PointerAction::Cancel, 3, 1100, 150, 0, 0, 0, 0, false, 3});
    run(300);
    CHECK(Grab(window, shots / "3-released.ppm").Count(255, 51, 102, 130, 330, 270, 470) == 0);
    const auto status = platform.Calls("status");
    CHECK(!status.empty());
    std::string text = status.empty() ? "" : status.back().json;
    for (size_t at; (at = text.find("\\n")) != std::string::npos;)
    {
        text.replace(at, 2, "\n    ");
    }
    std::printf("    %s\n", text.c_str());
    CHECK(text.find("2 at once, 2 in all") != std::string::npos && text.find("Test pad") != std::string::npos && text.find("LT 0.75") != std::string::npos && text.find("10 / 20 / 30") != std::string::npos && text.find("start 1") != std::string::npos);
    CHECK(text.find("compiled") != std::string::npos);

    // Home button: pause, the surface goes, some time passes, it comes back with a new surface, then resume
    host->Emit(u"lifecycle", uR"({"state":"pause"})");
    CHECK(host->WaitForJs(2s));
    host->GetStorage().Sync();
    CHECK(host->GetStorage().Get(u"selftest_paused").has_value());
    runtime->Suspend();
    host->Emit(u"surface", uR"({"lost":true})");
    view.reset();
    XDestroyWindow(g_display, window);
    XSync(g_display, False);
    std::this_thread::sleep_for(500ms);
    runtime->Resume();
    host->Emit(u"lifecycle", uR"({"state":"resume"})");
    window = OpenWindow(1000, 500);
    host->Emit(u"surface", uR"({"width":1000,"height":500,"ratio":1,"angle":270,"lost":false})");
    const int before = frames();
    view = std::make_unique<Babylon::Embedding::View>(*runtime, window);
    view->Resize(1000, 500, Babylon::Embedding::CoordinateUnits::Physical);
    CHECK(until(before + 20, 10000)); // it goes on where it was
    run(500);
    const auto back = Grab(window, shots / "4-new-surface.ppm");
    CHECK(back.width == 1000 && back.Lit() > 10000);

    // The same surface with another size
    XResizeWindow(g_display, window, 800, 600);
    XSync(g_display, False);
    view->Resize(800, 600, Babylon::Embedding::CoordinateUnits::Physical);
    run(800);
    CHECK(Grab(window, shots / "5-new-size.ppm").Lit() > 8000);
    CHECK(platform.Errors().empty());

    std::fflush(stdout);
    const int code = Finish("scene_test");
    std::filesystem::remove_all(store);
    std::fflush(stdout);
    ::_exit(code); // like the app: the process just ends
}
