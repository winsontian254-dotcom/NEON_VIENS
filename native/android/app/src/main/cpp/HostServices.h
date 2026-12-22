// Platform services for the game's JavaScript: installs the global `NVNative`, which host.js turns into localStorage,
// NVAndroid, gamepads, fetch, vibration and so on, and carries input and other events from the app to JavaScript.
#pragma once

#include "Platform.h"
#include "Storage.h"

#include <napi/napi.h>

#include <array>
#include <atomic>
#include <chrono>
#include <deque>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <variant>
#include <vector>

namespace nv
{
    enum class PointerAction { Down, Move, Up, Cancel };

    struct PointerEvent
    {
        PointerAction action{};
        int id{};
        float x{}, y{};        // surface pixels
        float pressure{};
        int kind{};            // 0 touch, 1 mouse, 2 pen
        int button{-1};        // DOM button of a press or release: 0 left, 1 middle, 2 right
        int buttons{};         // DOM button mask after the event
        bool primary{};
        double time{};         // milliseconds
    };

    struct PadState
    {
        static constexpr size_t Buttons = 17, Axes = 4; // the browser's "standard" layout
        int device{};
        bool connected{};
        std::u16string name;
        std::array<float, Buttons> buttons{};
        std::array<float, Axes> axes{};
        double time{};
    };

    class HostServices : public std::enable_shared_from_this<HostServices>
    {
    public:
        HostServices(std::unique_ptr<Platform> platform, std::filesystem::path storageFile);
        ~HostServices();

        // JavaScript thread, before any script runs. Events posted earlier are delivered once this has run.
        void Initialize(Napi::Env env);

        // Everything below may be called from any thread.

        // Runs scripts from the app's assets in order, each as its own task. Like <script> tags in a page, a script that
        // throws does not stop the ones after it.
        void RunScripts(std::vector<std::string> assets);

        void Emit(std::u16string type, std::u16string json, std::vector<std::byte> body = {});
        void Pointer(const PointerEvent& event);
        void Pad(const PadState& state);

        // Waits until JavaScript has handled everything posted before this call. False when it took longer than the limit.
        // JavaScript itself waits for the render thread when it reads a canvas back or paints a burst of them, so the render
        // thread must pass `meanwhile`, which draws a frame; otherwise the two wait for each other until the limit.
        bool WaitForJs(std::chrono::milliseconds limit, const std::function<void()>& meanwhile = {});

        // Render thread, after a frame: what the graphics driver (on the processor) and the GPU needed. JavaScript takes the sums with NVNative.frames().
        void AddFrame(double driverMs, double gpuMs, uint32_t draws);

        Storage& GetStorage() { return m_storage; }
        Platform& GetPlatform() { return *m_platform; }

    private:
        struct NamedEvent
        {
            std::u16string type, json;
            std::vector<std::byte> body;
        };
        using Event = std::variant<PointerEvent, NamedEvent>;
        using Task = std::function<void(Napi::Env)>;

        void Dispatch(Task task);
        void Post(Event event);
        void Drain(Napi::Env env);
        void Deliver(Napi::Env env, const Event& event);
        void ReportError(const std::string& where, const Napi::Error& error);
        void RunScript(Napi::Env env, const std::string& asset);

        std::unique_ptr<Platform> m_platform;
        Storage m_storage;

        std::mutex m_mutex;
        std::function<void(Task)> m_dispatch; // empty until Initialize
        std::vector<Task> m_early;            // tasks from before that
        std::deque<Event> m_events;
        bool m_drainScheduled{};
        std::vector<PadState> m_pads;
        struct { uint32_t count{}; double driver{}, gpu{}, draws{}, driverTop{}, gpuTop{}; } m_frames;

        Napi::ObjectReference m_native; // JavaScript thread only
    };
}
