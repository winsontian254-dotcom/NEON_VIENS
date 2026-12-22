// Portions adapted from Chromium (Blink). Copyright The Chromium Authors.
// BSD-style licences: LICENSE.chromium.txt in this folder; what was taken: THIRD_PARTY.md.
#include "PeriodicWave.h"
#include "FastMath.h"
#include "Fft.h"

#include <cmath>
#include <map>
#include <memory>
#include <mutex>

namespace nva
{
    namespace
    {
        constexpr int kBandsPerOctave = 3;
        constexpr float kCentsPerRange = 1200.0f / kBandsPerOctave;

        int waveSize(float sampleRate)
        {
            return sampleRate <= 24000 ? 2048 : sampleRate <= 88200 ? 4096 : 16384;
        }

        float coefficient(WaveType type, int n)   // of sin(n x)
        {
            const float piFactor = 2.0f / (static_cast<float>(n) * static_cast<float>(kPi));
            switch (type)
            {
                case WaveType::Sine: return n == 1 ? 1.0f : 0.0f;
                case WaveType::Square: return (n & 1) ? 2.0f * piFactor : 0.0f;
                case WaveType::Sawtooth: return piFactor * ((n & 1) ? 1.0f : -1.0f);
                case WaveType::Triangle: return (n & 1) ? 2.0f * (piFactor * piFactor) * ((((n - 1) >> 1) & 1) ? -1.0f : 1.0f) : 0.0f;
            }
            return 0.0f;
        }
    }

    PeriodicWave::PeriodicWave(float sampleRate, WaveType type)
        : m_type{type}
        , m_size{waveSize(sampleRate)}
        , m_ranges{static_cast<int>(std::lround(kBandsPerOctave * std::log2(static_cast<double>(m_size))))}
        , m_stride{static_cast<size_t>(m_size) + 16}
        , m_lowest{sampleRate / static_cast<float>(m_size)}
        , m_rateScale{static_cast<float>(m_size) / sampleRate}
        , m_data{static_cast<size_t>(m_ranges) * m_stride}
    {
        const RealFft& fft = RealFft::get(m_size);
        const int half = m_size / 2;
        AlignedArray<float> re(static_cast<size_t>(fft.stride())), im(static_cast<size_t>(fft.stride())), work(fft.workSize());
        float normalise = 1.0f;
        for (int r = 0; r < m_ranges; r++)
        {
            const float cull = std::pow(2.0f, -static_cast<float>(r) * kCentsPerRange / 1200.0f);
            const int partials = static_cast<int>(cull * static_cast<float>(half));
            for (int n = 0; n <= half; n++)
            {
                re[n] = 0;
                im[n] = (n >= 1 && n < half && n <= partials) ? -coefficient(type, n) * static_cast<float>(half) : 0.0f;
            }
            float* t = m_data.data() + static_cast<size_t>(r) * m_stride;
            fft.inverse(re.data(), im.data(), t, work.data());
            if (r == 0)
            {
                float peak = 0;
                for (int i = 0; i < m_size; i++)
                {
                    peak = std::fmax(peak, std::fabs(t[i]));
                }
                normalise = peak > 0 ? 1.0f / peak : 1.0f;
            }
            for (int i = 0; i < m_size; i++)
            {
                t[i] *= normalise;
            }
            for (int i = 0; i < 16; i++)
            {
                t[m_size + i] = t[i];
            }
        }
    }

    const PeriodicWave* PeriodicWave::get(float sampleRate, WaveType type)
    {
        static std::mutex mutex;
        static std::map<std::pair<float, int>, std::unique_ptr<PeriodicWave>> cache;
        std::lock_guard<std::mutex> lock{mutex};
        auto& w = cache[{sampleRate, static_cast<int>(type)}];
        if (!w)
        {
            w = std::make_unique<PeriodicWave>(sampleRate, type);
        }
        return w.get();
    }
}
