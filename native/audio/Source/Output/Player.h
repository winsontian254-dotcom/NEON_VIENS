// Runs a context on the sound device.
#pragma once

#include "../Core/Graph.h"
#include "Output.h"

#include <memory>
#include <mutex>

namespace nva
{
    class Player final : private OutputCallback
    {
    public:
        // Opens the device (or the silent stand-in) and creates the context at its sample rate.
        Player();
        ~Player() override;

        Context& context() { return *m_context; }
        bool running() const { return m_running.load(std::memory_order_acquire); }
        void resume();
        void suspend();
        void close();
        // The app is in the background: silence whatever the game asked for. Any thread.
        void setHostPaused(bool paused);
        // Reopens the device after it was lost, now and then. Call regularly on the control thread.
        void maintain();
        double latency();
        const char* outputName();

        static void setAllPaused(bool paused);

    private:
        void onRender(float* interleaved, int frames) override;
        void update();   // m_mutex held

        std::mutex m_mutex;   // control side only; the audio thread never takes it
        std::unique_ptr<Output> m_output;
        std::unique_ptr<Context> m_context;
        bool m_wanted{true}, m_hostPaused{false}, m_closed{false}, m_started{false}, m_standIn{false};
        int m_untilRetry{0};
        std::atomic<bool> m_running{false};
        // audio thread
        alignas(64) float m_left[kQuantum], m_right[kQuantum];
        int m_used{kQuantum};
    };
}
