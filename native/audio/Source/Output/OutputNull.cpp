#include "Output.h"

#include <atomic>
#include <chrono>
#include <thread>

namespace nva
{
    namespace
    {
        class NullOutput final : public Output
        {
        public:
            explicit NullOutput(float sampleRate) : m_sampleRate{sampleRate} {}
            ~NullOutput() override { stop(); }
            const char* name() const override { return "null"; }
            float sampleRate() const override { return m_sampleRate; }
            bool start(OutputCallback& callback) override
            {
                stop();
                m_run = true;
                m_thread = std::thread{[this, &callback] {
                    constexpr int kFrames = 480;
                    float buffer[kFrames * 2];
                    auto next = std::chrono::steady_clock::now();
                    const auto period = std::chrono::nanoseconds{static_cast<int64_t>(1e9 * kFrames / m_sampleRate)};
                    while (m_run)
                    {
                        callback.onRender(buffer, kFrames);
                        next += period;
                        std::this_thread::sleep_until(next);
                    }
                }};
                return true;
            }
            void stop() override
            {
                m_run = false;
                if (m_thread.joinable())
                {
                    m_thread.join();
                }
            }

        private:
            const float m_sampleRate;
            std::atomic<bool> m_run{false};
            std::thread m_thread;
        };
    }

    std::unique_ptr<Output> Output::openNull(float sampleRate)
    {
        return std::make_unique<NullOutput>(sampleRate > 0 ? sampleRate : 48000.0f);
    }

#if !defined(__ANDROID__)
    std::unique_ptr<Output> Output::openDevice(float) { return nullptr; }
#endif
}
