// Portions adapted from Chromium (Blink). Copyright The Chromium Authors and Google Inc.
// BSD-style licences: LICENSE.chromium.txt in this folder; what was taken: THIRD_PARTY.md.
// Node processing. Where the WebAudio specification leaves room, or where Chromium deviates from it, this follows
// Chromium (Blink's handlers, BSD-3-Clause, see THIRD_PARTY.md), because that is what the game was tuned with.
#include "Nodes.h"
#include "FastMath.h"

#include <algorithm>
#include <cfloat>
#include <cmath>

namespace nva
{
    namespace
    {
        constexpr float kDetuneLimit = 153600.0f;   // 1200 * log2(FLT_MAX)
        constexpr size_t kQuantumBytes = sizeof(float) * kQuantum;

        float clampTo(float v, float lo, float hi) { return std::min(std::max(v, lo), hi); }
    }

    // ================================================================ destination, gain

    void DestinationNode::process()
    {
        Bus scratch;
        const Input in = mixInputs(scratch);
        if (in.silent)
        {
            setSilent();
            return;
        }
        std::memcpy(out(0), in.ch[0], kQuantumBytes);
        std::memcpy(out(1), in.ch[1], kQuantumBytes);
        setOutput(2);
    }

    GainNode::GainNode(Context& ctx)
        : Node{ctx}
        , gain{ctx, *this, 1.0f, -FLT_MAX, FLT_MAX}
    {
    }

    void GainNode::process()
    {
        Bus scratch;
        const Input in = mixInputs(scratch);
        if (in.silent)
        {
            gain.advance();
            setSilent();
            return;
        }
        if (gain.varies())
        {
            alignas(64) float g[kQuantum];
            gain.compute(g);
            for (int c = 0; c < in.channels; c++)
            {
                const float* __restrict x = in.ch[c];
                float* __restrict y = out(c);
                for (int i = 0; i < kQuantum; i++)
                {
                    y[i] = x[i] * g[i];
                }
            }
        }
        else
        {
            const float g = gain.computeOnce();
            if (g == 0)
            {
                setSilent();
                return;
            }
            for (int c = 0; c < in.channels; c++)
            {
                const float* __restrict x = in.ch[c];
                float* __restrict y = out(c);
                for (int i = 0; i < kQuantum; i++)
                {
                    y[i] = x[i] * g;
                }
            }
        }
        setOutput(in.channels);
    }

    // ================================================================ oscillator

    namespace
    {
        constexpr float kLinearFrom = 0.3f, kThreePointFrom = 0.16f;   // table steps per sample
        constexpr double kFix = 4294967296.0;                          // 32.32 fixed-point table positions

        // Slow oscillators read the same pair of table entries many times over, so they get a better interpolator.
        float lagrange(const float* t, int mask, double position, float increment)
        {
            const int i = static_cast<int>(position);
            const double f = position - i;
            if (increment >= kThreePointFrom)
            {
                return static_cast<float>(0.5 * f * (f - 1) * t[(i - 1) & mask] + (1 - f * f) * t[i & mask] + 0.5 * f * (f + 1) * t[(i + 1) & mask]);
            }
            const double f2 = f * f;
            return static_cast<float>(f * (f2 - 1) * (f - 2) / 24 * t[(i - 2) & mask] - f * (f - 1) * (f2 - 4) / 6 * t[(i - 1) & mask]
                + (f2 - 1) * (f2 - 4) / 4 * t[i & mask] - f * (f + 1) * (f2 - 4) / 6 * t[(i + 1) & mask] + f * (f2 - 1) * (f + 2) / 24 * t[(i + 2) & mask]);
        }
    }

    OscillatorNode::OscillatorNode(Context& ctx)
        : SourceNode{ctx}
        , frequency{ctx, *this, 440.0f, -ctx.sampleRate() / 2, ctx.sampleRate() / 2}
        , detune{ctx, *this, 0.0f, -kDetuneLimit, kDetuneLimit}
        , m_wave{PeriodicWave::get(ctx.sampleRate(), WaveType::Sine)}
    {
    }

    void OscillatorNode::setType(WaveType type)
    {
        auto* c = new Command{Command::Op::SetWave};
        c->node = this;
        c->data = const_cast<PeriodicWave*>(PeriodicWave::get(m_ctx.sampleRate(), type));
        m_ctx.post(c);
    }

    void OscillatorNode::configure(Command& c)
    {
        if (c.op == Command::Op::SetWave)
        {
            m_wave = static_cast<const PeriodicWave*>(c.data);
        }
    }

    void OscillatorNode::renderConstant(float* y, int n, float hz)
    {
        const PeriodicWave& w = *m_wave;
        const int mask = w.mask(), top = w.ranges() - 1;
        const float increment = hz * w.rateScale();
        const float ratio = std::fabs(hz) > 0 ? std::fabs(hz) / w.lowestFrequency() : 0.5f;
        const float pitch = clampTo(1.0f + std::log2(ratio) * 3.0f, 0.0f, static_cast<float>(top));
        const int range = static_cast<int>(pitch);
        const float mix = pitch - static_cast<float>(range);
        const float *more = w.table(range), *fewer = w.table(std::min(range + 1, top));
        const bool one = w.isSine() && range + 1 <= top - 2;   // every table that still has a partial is the same sine

        if (std::fabs(increment) < kLinearFrom)
        {
            const double size = w.size();
            double p = m_phase;
            for (int i = 0; i < n; i++)
            {
                const float a = lagrange(more, mask, p, std::fabs(increment)), b = one ? a : lagrange(fewer, mask, p, std::fabs(increment));
                y[i] = a + mix * (b - a);
                p += increment;
                p -= std::floor(p / size) * size;
            }
            m_phase = p;
            return;
        }

        const uint64_t step = static_cast<uint64_t>(static_cast<int64_t>(std::llround(static_cast<double>(increment) * kFix)));
        uint64_t p = static_cast<uint64_t>(m_phase * kFix);
        constexpr float kUnit = static_cast<float>(1.0 / kFix);
        if (one)
        {
            for (int i = 0; i < n; i++)
            {
                const int k = static_cast<int>(p >> 32) & mask;
                const float f = static_cast<float>(static_cast<uint32_t>(p)) * kUnit;
                y[i] = more[k] + f * (more[k + 1] - more[k]);
                p += step;
            }
        }
        else
        {
            for (int i = 0; i < n; i++)
            {
                const int k = static_cast<int>(p >> 32) & mask;
                const float f = static_cast<float>(static_cast<uint32_t>(p)) * kUnit;
                const float a = more[k] + f * (more[k + 1] - more[k]), b = fewer[k] + f * (fewer[k + 1] - fewer[k]);
                y[i] = a + mix * (b - a);
                p += step;
            }
        }
        p &= (static_cast<uint64_t>(mask) << 32) | 0xffffffffull;
        m_phase = static_cast<double>(p) / kFix;
    }

    void OscillatorNode::renderVarying(float* y, int n, const float* hz)
    {
        const PeriodicWave& w = *m_wave;
        const int mask = w.mask(), top = w.ranges() - 1;
        const float scale = w.rateScale(), lowest = 1.0f / w.lowestFrequency();
        const double size = w.size();
        alignas(64) float pitch[kQuantum];
        float fastest = 0, slowest = FLT_MAX;
        for (int i = 0; i < n; i++)
        {
            const float a = std::fabs(hz[i]);
            fastest = std::max(fastest, a);
            slowest = std::min(slowest, a);
        }
        const float sineLimit = w.lowestFrequency() * std::exp2(static_cast<float>(top - 4) / 3.0f);
        const bool one = w.isSine() && fastest < sineLimit, fast = slowest * scale >= kLinearFrom;
        uint64_t p = static_cast<uint64_t>(m_phase * kFix);
        constexpr float kUnit = static_cast<float>(1.0 / kFix);
        const double fixed = static_cast<double>(scale) * kFix;

        if (one && fast)
        {
            const float* t = w.table(0);
            for (int i = 0; i < n; i++)
            {
                const int k = static_cast<int>(p >> 32) & mask;
                const float f = static_cast<float>(static_cast<uint32_t>(p)) * kUnit;
                y[i] = t[k] + f * (t[k + 1] - t[k]);
                p += static_cast<uint64_t>(static_cast<int64_t>(hz[i] * fixed));
            }
        }
        else
        {
            for (int i = 0; i < n; i++)
            {
                const float a = std::fabs(hz[i]) * lowest;
                pitch[i] = std::min(std::max(1.0f + 3.0f * fastLog2(a > 0 ? std::max(a, 1e-20f) : 0.5f), 0.0f), static_cast<float>(top));
            }
            for (int i = 0; i < n; i++)
            {
                const int range = static_cast<int>(pitch[i]);
                const float mix = pitch[i] - static_cast<float>(range);
                const float *more = w.table(range), *fewer = w.table(std::min(range + 1, top));
                const float increment = std::fabs(hz[i]) * scale;
                float a, b;
                if (increment >= kLinearFrom)
                {
                    const int k = static_cast<int>(p >> 32) & mask;
                    const float f = static_cast<float>(static_cast<uint32_t>(p)) * kUnit;
                    a = more[k] + f * (more[k + 1] - more[k]);
                    b = fewer[k] + f * (fewer[k + 1] - fewer[k]);
                }
                else
                {
                    const double at = std::fmod(static_cast<double>(p) / kFix, size);
                    a = lagrange(more, mask, at, increment);
                    b = lagrange(fewer, mask, at, increment);
                }
                y[i] = a + mix * (b - a);
                p += static_cast<uint64_t>(static_cast<int64_t>(hz[i] * fixed));
                p &= (static_cast<uint64_t>(mask) << 32) | 0xffffffffull;
            }
        }
        p &= (static_cast<uint64_t>(mask) << 32) | 0xffffffffull;
        m_phase = static_cast<double>(p) / kFix;
    }

    void OscillatorNode::process()
    {
        int offset;
        double startOffset;
        int n = schedule(offset, startOffset);
        if (n <= 0)
        {
            setSilent();
            return;
        }
        float* y = out(0);
        std::memset(y, 0, sizeof(float) * static_cast<size_t>(offset));
        std::memset(y + offset + n, 0, sizeof(float) * static_cast<size_t>(kQuantum - offset - n));
        const float nyquist = m_ctx.sampleRate() / 2;
        const bool varyF = frequency.varies(), varyD = detune.varies();
        if (!varyF && !varyD)
        {
            const float hz = clampTo(frequency.computeOnce() * std::exp2(detune.computeOnce() / 1200.0f), -nyquist, nyquist);
            const double size = m_wave->size(), step = static_cast<double>(hz) * m_wave->rateScale();
            if (startOffset > 0)
            {
                y[offset++] = 0;
                n--;
                m_phase += (1 - startOffset) * step;
            }
            else if (startOffset < 0)
            {
                m_phase = -startOffset * step;   // the source should have started that much earlier
            }
            m_phase -= std::floor(m_phase / size) * size;
            renderConstant(y + offset, n, hz);
        }
        else
        {
            alignas(64) float hz[kQuantum], cents[kQuantum];
            if (varyF)
            {
                frequency.compute(hz);
            }
            else
            {
                std::fill(hz, hz + kQuantum, frequency.computeOnce());
            }
            if (varyD)
            {
                detune.compute(cents);
                for (int i = 0; i < kQuantum; i++)
                {
                    hz[i] *= fastExp2(clampTo(cents[i] * (1.0f / 1200.0f), -126.0f, 126.0f));
                }
            }
            else
            {
                const float k = std::exp2(detune.computeOnce() / 1200.0f);
                for (int i = 0; i < kQuantum; i++)
                {
                    hz[i] *= k;
                }
            }
            for (int i = 0; i < kQuantum; i++)
            {
                hz[i] = clampTo(hz[i], -nyquist, nyquist);
            }
            if (startOffset > 0)
            {
                y[offset++] = 0;
                n--;
            }
            // As in Chromium, a source that starts inside a quantum reads the frequency curve from the beginning of
            // that quantum, not from its own start. It shifts the phase of a gliding tone by a fraction of a cycle.
            renderVarying(y + offset, n, hz);
        }
        setOutput(1);
    }

    // ================================================================ buffer source

    BufferSourceNode::BufferSourceNode(Context& ctx)
        : SourceNode{ctx}
        , playbackRate{ctx, *this, 1.0f, -FLT_MAX, FLT_MAX, false}
        , detune{ctx, *this, 0.0f, -kDetuneLimit, kDetuneLimit, false}
    {
    }

    BufferSourceNode::~BufferSourceNode()
    {
        if (m_buffer)
        {
            m_buffer->unref();
        }
    }

    void BufferSourceNode::setBuffer(SampleBuffer* buffer)
    {
        auto* c = new Command{Command::Op::SetBuffer};
        c->node = this;
        if (buffer)
        {
            buffer->ref();
            c->data = static_cast<RefCounted*>(buffer);
        }
        m_ctx.post(c);
    }

    void BufferSourceNode::setLoop(bool loop, double start, double end)
    {
        auto* c = new Command{Command::Op::SetLoop};
        c->node = this;
        c->i = loop;
        c->a = start;
        c->b = end;
        m_ctx.post(c);
    }

    void BufferSourceNode::configure(Command& c)
    {
        if (c.op == Command::Op::SetBuffer)
        {
            SampleBuffer* old = m_buffer;
            m_buffer = static_cast<SampleBuffer*>(static_cast<RefCounted*>(c.data));
            c.data = old ? static_cast<RefCounted*>(old) : nullptr;
            m_position = m_played = 0;
            locate();
        }
        else if (c.op == Command::Op::SetLoop)
        {
            m_loop = c.i != 0;
            m_loopStart = c.a;
            m_loopEnd = c.b;
            locate();
        }
    }

    // Loop points in frames.
    void BufferSourceNode::locate()
    {
        m_from = m_to = 0;
        if (!m_buffer)
        {
            return;
        }
        const double rate = m_buffer->sampleRate, length = m_buffer->length, seconds = length / rate;
        m_to = length;
        if (m_loop)
        {
            const double a = std::min(std::max(m_loopStart, 0.0), seconds), b = m_loopEnd == 0 ? seconds : std::min(std::max(m_loopEnd, 0.0), seconds);
            if (a < b)
            {
                m_from = a > 0 ? a * rate : 0;
                m_to = b < seconds ? b * rate : length;
            }
        }
        if (m_state != State::Idle && m_state != State::Playing)
        {
            onStart(m_grainOffset, m_grainDuration);
        }
    }

    void BufferSourceNode::onStart(double offset, double duration)
    {
        m_grainOffset = std::max(offset, 0.0);
        m_grainDuration = duration;
        if (!m_buffer)
        {
            return;
        }
        const double at = std::min(m_grainOffset, static_cast<double>(m_buffer->length) / m_buffer->sampleRate);
        // At the original speed the start snaps to a sample, so that the data is played back untouched.
        const bool plain = playbackRate.value() == 1.0f && detune.value() == 0.0f;
        m_position = plain ? static_cast<double>(timeToFrameNearest(at, m_buffer->sampleRate)) : at * m_buffer->sampleRate;
    }

    void BufferSourceNode::process()
    {
        if (!m_buffer)
        {
            finish();
            setSilent();
            return;
        }
        int offset;
        double startOffset;
        int n = schedule(offset, startOffset);
        const double span = m_to - m_from;
        if (n > 0 && (m_buffer->length == 0 || span <= 0))
        {
            finish();
            n = 0;
        }
        if (n <= 0)
        {
            setSilent();
            return;
        }
        double rate = static_cast<double>(m_buffer->sampleRate) / m_ctx.sampleRate() * playbackRate.computeOnce();
        const float cents = detune.computeOnce();
        if (cents != 0)
        {
            rate *= std::exp2(cents / 1200.0);
        }
        rate = std::isfinite(rate) ? std::min(std::max(rate, -1024.0), 1024.0) : 1.0;
        const int channels = std::min(m_buffer->channels, kMaxChannels), length = m_buffer->length;
        for (int c = 0; c < channels; c++)
        {
            std::memset(out(c), 0, kQuantumBytes);
        }
        if (std::fabs(rate) > span)
        {
            setSilent();
            return;
        }

        if (m_loop && (rate >= 0 ? m_position >= m_to : m_position < m_from))
        {
            m_position = std::min(m_from, static_cast<double>(length - 1));
        }
        if (startOffset < 0 && rate != 0)
        {
            m_position += -startOffset * rate;   // started between two samples
            m_played += -startOffset * std::fabs(rate);
        }
        bool ends = false;
        if (m_grainDuration >= 0)
        {
            const double left = m_grainDuration * m_buffer->sampleRate - m_played;
            if (left <= 0)
            {
                n = 0;
                ends = true;
            }
            else if (rate != 0 && std::ceil(left / std::fabs(rate)) < n)
            {
                n = static_cast<int>(std::ceil(left / std::fabs(rate)));
                ends = true;
            }
        }
        if (!m_loop && (rate >= 0 ? m_position >= length : m_position < 0))
        {
            n = 0;
            ends = true;
        }

        int w = offset;
        const int to = offset + n;
        if (rate == 1 && m_position == std::floor(m_position) && m_to == std::floor(m_to) && m_from == std::floor(m_from))
        {
            int64_t at = static_cast<int64_t>(m_position);
            const int64_t endFrame = static_cast<int64_t>(m_to);
            while (w < to)
            {
                const int count = static_cast<int>(std::min<int64_t>(std::max<int64_t>(endFrame - at, 0), to - w));
                for (int c = 0; c < channels; c++)
                {
                    std::memcpy(out(c) + w, m_buffer->data[c] + at, sizeof(float) * static_cast<size_t>(count));
                }
                w += count;
                at += count;
                if (at >= endFrame)
                {
                    if (!m_loop)
                    {
                        ends = true;
                        break;
                    }
                    at = static_cast<int64_t>(m_from);
                }
            }
            m_position = static_cast<double>(at);
        }
        else
        {
            const int maxIndex = length - 1;
            for (; w < to; w++)
            {
                const int i = static_cast<int>(std::max(m_position, 0.0));
                const double f = m_position - i;
                int j = i + 1;
                if (m_loop && i < m_to && j >= m_to)
                {
                    j = static_cast<int>(std::max(span >= 1 ? m_position + 1 - span : m_from, 0.0));
                }
                const int a = std::min(i, maxIndex), b = std::min(j, maxIndex);
                for (int c = 0; c < channels; c++)
                {
                    const float* d = m_buffer->data[c];
                    // Past the last sample the line through the last two is continued.
                    out(c)[w] = (a == b && a >= 1) ? static_cast<float>(d[a] + (static_cast<double>(d[a]) - d[a - 1]) * f) : static_cast<float>((1 - f) * d[a] + f * d[b]);
                }
                m_position += rate;
                if (rate >= 0 ? m_position >= m_to : m_position < m_from)
                {
                    if (!m_loop)
                    {
                        w++;
                        ends = true;
                        break;
                    }
                    m_position = rate >= 0 ? m_to - span + std::fmod(m_position - m_to, span) : m_from + span - std::fmod(m_from - m_position, span);
                }
            }
        }
        m_played += (w - offset) * std::fabs(rate);
        if (ends)
        {
            finish();
        }
        setOutput(channels);
    }

    // ================================================================ biquad filter

    BiquadCoefficients biquadCoefficients(FilterType type, double f, double q, double db)
    {
        f = std::min(std::max(f, 0.0), 1.0);
        const double w = kPi * f, s = std::sin(w), c = std::cos(w), A = std::pow(10.0, db / 40);
        auto make = [](double b0, double b1, double b2, double a0, double a1, double a2) {
            const double k = 1 / a0;
            return BiquadCoefficients{b0 * k, b1 * k, b2 * k, a1 * k, a2 * k};
        };
        const BiquadCoefficients through{1, 0, 0, 0, 0}, nothing{0, 0, 0, 0, 0};
        const bool inside = f > 0 && f < 1;
        switch (type)
        {
            case FilterType::Lowpass:
            case FilterType::Highpass:
            {
                const bool low = type == FilterType::Lowpass;
                if (!inside)
                {
                    return (f >= 1) == low ? through : nothing;
                }
                const double alpha = s / (2 * std::pow(10.0, q / 20)), beta = low ? (1 - c) / 2 : (1 + c) / 2;
                return make(beta, low ? 2 * beta : -2 * beta, beta, 1 + alpha, -2 * c, 1 - alpha);
            }
            case FilterType::Bandpass:
            {
                q = std::max(q, 0.0);
                if (!inside)
                {
                    return nothing;
                }
                if (q <= 0)
                {
                    return through;
                }
                const double alpha = s / (2 * q);
                return make(alpha, 0, -alpha, 1 + alpha, -2 * c, 1 - alpha);
            }
            case FilterType::Notch:
            case FilterType::Allpass:
            {
                q = std::max(q, 0.0);
                if (!inside)
                {
                    return through;
                }
                const bool notch = type == FilterType::Notch;
                if (q <= 0)
                {
                    return notch ? nothing : BiquadCoefficients{-1, 0, 0, 0, 0};
                }
                const double alpha = s / (2 * q);
                return notch ? make(1, -2 * c, 1, 1 + alpha, -2 * c, 1 - alpha) : make(1 - alpha, -2 * c, 1 + alpha, 1 + alpha, -2 * c, 1 - alpha);
            }
            case FilterType::Peaking:
            {
                q = std::max(q, 0.0);
                if (!inside)
                {
                    return through;
                }
                if (q <= 0)
                {
                    return {A * A, 0, 0, 0, 0};
                }
                const double alpha = s / (2 * q);
                return make(1 + alpha * A, -2 * c, 1 - alpha * A, 1 + alpha / A, -2 * c, 1 - alpha / A);
            }
            case FilterType::Lowshelf:
            case FilterType::Highshelf:
            {
                const bool low = type == FilterType::Lowshelf;
                if (!inside)
                {
                    return (f >= 1) == low ? BiquadCoefficients{A * A, 0, 0, 0, 0} : through;
                }
                const double alpha = 0.5 * s * std::sqrt(2.0), k2 = 2 * std::sqrt(A) * alpha, p = A + 1, m = A - 1;
                return low ? make(A * (p - m * c + k2), 2 * A * (m - p * c), A * (p - m * c - k2), p + m * c + k2, -2 * (m + p * c), p + m * c - k2)
                           : make(A * (p + m * c + k2), -2 * A * (m + p * c), A * (p + m * c - k2), p - m * c + k2, 2 * (m - p * c), p - m * c - k2);
            }
        }
        return through;
    }

    BiquadFilterNode::BiquadFilterNode(Context& ctx)
        : Node{ctx}
        , frequency{ctx, *this, 350.0f, 0.0f, ctx.sampleRate() / 2}
        , detune{ctx, *this, 0.0f, -kDetuneLimit, kDetuneLimit}
        , Q{ctx, *this, 1.0f, -FLT_MAX, FLT_MAX}
        , gain{ctx, *this, 0.0f, -FLT_MAX, 1541.0f}
    {
    }

    void BiquadFilterNode::setType(FilterType type)
    {
        auto* c = new Command{Command::Op::SetFilterType};
        c->node = this;
        c->i = static_cast<int>(type);
        m_ctx.post(c);
    }

    void BiquadFilterNode::configure(Command& c)
    {
        if (c.op == Command::Op::SetFilterType)
        {
            m_type = static_cast<FilterType>(c.i);
            m_dirty = true;
        }
    }

    void BiquadFilterNode::onDormant()
    {
        m_state[0] = m_state[1] = State{};
        m_stateChannels = 1;
        m_quiet = true;
    }

    namespace
    {
        struct SweptCoefficients
        {
            alignas(64) double b0[kQuantum], b1[kQuantum], b2[kQuantum], a1[kQuantum], a2[kQuantum];
        };

        // One set of coefficients per sample for a filter whose frequency moves while Q stays: no library calls, so
        // the compiler vectorises the loops. Returns false if this case is not covered.
        bool sweep(FilterType type, const float* hz, double nyquist, double q, SweptCoefficients& o)
        {
            float lo = FLT_MAX, hi = 0;
            for (int i = 0; i < kQuantum; i++)
            {
                lo = std::min(lo, hz[i]);
                hi = std::max(hi, hz[i]);
            }
            if (lo <= 0 || hi >= nyquist || (type != FilterType::Lowpass && type != FilterType::Highpass && type != FilterType::Bandpass))
            {
                return false;
            }
            if (type == FilterType::Bandpass && q <= 0)
            {
                return false;
            }
            const double g = type == FilterType::Bandpass ? 0.5 / q : 0.5 / std::pow(10.0, q / 20), k = kHalfPi / nyquist;
            alignas(64) double s2[kQuantum], al[kQuantum];
            for (int i = 0; i < kQuantum; i++)
            {
                const double x = static_cast<double>(hz[i]) * k, s = sinQuarter(x), c = cosQuarter(x);   // half the angle
                s2[i] = s * s;                                                                            // (1 - cos w) / 2
                al[i] = 2 * s * c * g;
            }
            for (int i = 0; i < kQuantum; i++)
            {
                const double inv = 1 / (1 + al[i]);
                o.a1[i] = (4 * s2[i] - 2) * inv;
                o.a2[i] = (1 - al[i]) * inv;
                o.b0[i] = inv;
            }
            if (type == FilterType::Bandpass)
            {
                for (int i = 0; i < kQuantum; i++)
                {
                    o.b0[i] *= al[i];
                    o.b1[i] = 0;
                    o.b2[i] = -o.b0[i];
                }
            }
            else
            {
                const bool low = type == FilterType::Lowpass;
                for (int i = 0; i < kQuantum; i++)
                {
                    const double b = (low ? s2[i] : 1 - s2[i]) * o.b0[i];
                    o.b0[i] = o.b2[i] = b;
                    o.b1[i] = low ? 2 * b : -2 * b;
                }
            }
            return true;
        }
    }

    void BiquadFilterNode::process()
    {
        Bus scratch;
        const Input in = mixInputs(scratch);
        if (in.silent && m_quiet)
        {
            frequency.advance();
            detune.advance();
            Q.advance();
            gain.advance();
            setSilent();
            return;
        }
        int channels = in.silent ? m_stateChannels : in.channels;
        if (channels > m_stateChannels)
        {
            m_state[1] = m_state[0];
            m_stateChannels = channels;
        }
        channels = m_stateChannels;

        SweptCoefficients swept;
        bool perSample = false;
        const double nyquist = 0.5 * m_ctx.sampleRate();
        const bool vf = frequency.varies(), vd = detune.varies(), vq = Q.varies(), vg = gain.varies();
        if (vf || vd || vq || vg)
        {
            alignas(64) float f[kQuantum], d[kQuantum], q[kQuantum], g[kQuantum];
            auto get = [](Param& p, bool varies, float* v) {
                if (varies)
                {
                    p.compute(v);
                }
                else
                {
                    std::fill(v, v + kQuantum, p.computeOnce());
                }
            };
            get(frequency, vf, f);
            get(detune, vd, d);
            get(Q, vq, q);
            get(gain, vg, g);
            float moves = 0;
            for (int i = 0; i < kQuantum; i++)
            {
                moves += std::fabs(f[i] - f[0]) + std::fabs(d[i] - d[0]) + std::fabs(q[i] - q[0]) + std::fabs(g[i] - g[0]);
            }
            perSample = moves != 0;
            if (vd || d[0] != 0)
            {
                for (int i = 0; i < kQuantum; i++)
                {
                    f[i] *= fastExp2(clampTo(d[i] * (1.0f / 1200.0f), -126.0f, 126.0f));
                }
            }
            if (!perSample)
            {
                m_c = biquadCoefficients(m_type, f[0] / nyquist, q[0], g[0]);
            }
            else if (vq || !sweep(m_type, f, nyquist, q[0], swept))
            {
                for (int i = 0; i < kQuantum; i++)
                {
                    const BiquadCoefficients c = biquadCoefficients(m_type, f[i] / nyquist, q[i], g[i]);
                    swept.b0[i] = c.b0;
                    swept.b1[i] = c.b1;
                    swept.b2[i] = c.b2;
                    swept.a1[i] = c.a1;
                    swept.a2[i] = c.a2;
                }
            }
            m_dirty = true;
        }
        else
        {
            const float now[4] = {frequency.computeOnce(), detune.computeOnce(), Q.computeOnce(), gain.computeOnce()};
            if (m_dirty || std::memcmp(now, m_last, sizeof now) != 0)
            {
                std::memcpy(m_last, now, sizeof now);
                m_c = biquadCoefficients(m_type, now[0] / nyquist * (now[1] != 0 ? std::exp2(now[1] / 1200.0) : 1.0), now[2], now[3]);
                m_dirty = false;
            }
        }

        static const float kSilence[kQuantum] = {};
        double loudest = 0;
        for (int c = 0; c < channels; c++)
        {
            const float* x = in.silent ? kSilence : in.ch[c];
            float* y = out(c);
            State s = m_state[c];
            if (perSample)
            {
                for (int i = 0; i < kQuantum; i++)
                {
                    const double x0 = x[i], y0 = (swept.b0[i] * x0 + swept.b1[i] * s.x1 + swept.b2[i] * s.x2 - swept.a2[i] * s.y2) - swept.a1[i] * s.y1;
                    y[i] = static_cast<float>(y0);
                    s.x2 = s.x1;
                    s.x1 = x0;
                    s.y2 = s.y1;
                    s.y1 = y0;
                }
            }
            else
            {
                const double b0 = m_c.b0, b1 = m_c.b1, b2 = m_c.b2, a1 = m_c.a1, a2 = m_c.a2;
                for (int i = 0; i < kQuantum; i++)
                {
                    const double x0 = x[i], y0 = (b0 * x0 + b1 * s.x1 + b2 * s.x2 - a2 * s.y2) - a1 * s.y1;
                    y[i] = static_cast<float>(y0);
                    s.x2 = s.x1;
                    s.x1 = x0;
                    s.y2 = s.y1;
                    s.y1 = y0;
                }
            }
            if (!std::isfinite(s.y1) || !std::isfinite(s.y2))
            {
                s = State{};   // a filter that blew up must not stay silent (or noisy) for ever
                std::memset(y, 0, kQuantumBytes);
            }
            m_state[c] = s;
            loudest = std::max({loudest, std::fabs(s.x1), std::fabs(s.x2), std::fabs(s.y1), std::fabs(s.y2)});
        }
        m_quiet = false;
        if (in.silent && loudest < 1e-9)
        {
            onDormant();
        }
        setOutput(channels);
    }

    // ================================================================ wave shaper

    namespace
    {
        float shape(const float* curve, int size, float x)
        {
            const float at = 0.5f * (x + 1.0f) * static_cast<float>(size - 1);
            if (!(at > 0))
            {
                return curve[0];
            }
            if (at >= static_cast<float>(size - 1))
            {
                return curve[size - 1];
            }
            const int i = static_cast<int>(at);
            return curve[i] + (at - static_cast<float>(i)) * (curve[i + 1] - curve[i]);
        }
    }

    WaveShaperNode::~WaveShaperNode()
    {
        if (m_curve)
        {
            m_curve->unref();
        }
    }

    void WaveShaperNode::setCurve(const float* values, int count)
    {
        auto* c = new Command{Command::Op::SetCurve};
        c->node = this;
        c->data = count > 0 ? static_cast<RefCounted*>(new CurveData{values, count}) : nullptr;
        m_ctx.post(c);
    }

    void WaveShaperNode::configure(Command& c)
    {
        if (c.op == Command::Op::SetCurve)
        {
            CurveData* old = m_curve;
            m_curve = static_cast<CurveData*>(static_cast<RefCounted*>(c.data));
            c.data = old ? static_cast<RefCounted*>(old) : nullptr;
            m_zero = m_curve ? shape(m_curve->values.data(), m_curve->size, 0.0f) : 0.0f;
        }
    }

    void WaveShaperNode::process()
    {
        Bus scratch;
        const Input in = mixInputs(scratch);
        if (in.silent)
        {
            if (m_zero == 0.0f)
            {
                setSilent();
                return;
            }
            std::fill(out(0), out(0) + kQuantum, m_zero);
            setOutput(1);
            return;
        }
        for (int c = 0; c < in.channels; c++)
        {
            const float* x = in.ch[c];
            float* y = out(c);
            if (!m_curve)
            {
                std::memcpy(y, x, kQuantumBytes);
                continue;
            }
            const float* curve = m_curve->values.data();
            const int size = m_curve->size;
            for (int i = 0; i < kQuantum; i++)
            {
                y[i] = shape(curve, size, x[i]);
            }
        }
        setOutput(in.channels);
    }

    // ================================================================ stereo panner (equal power)

    StereoPannerNode::StereoPannerNode(Context& ctx)
        : Node{ctx}
        , pan{ctx, *this, 0.0f, -1.0f, 1.0f}
    {
    }

    void StereoPannerNode::process()
    {
        Bus scratch;
        const Input in = mixInputs(scratch);
        if (in.silent)
        {
            pan.advance();
            setSilent();
            return;
        }
        const float *__restrict l = in.ch[0], *__restrict r = in.ch[1];
        float *__restrict yl = out(0), *__restrict yr = out(1);
        if (!pan.varies())
        {
            const float p = pan.computeOnce();
            if (p != m_lastPan || in.channels != m_lastChannels)
            {
                const double angle = (in.channels == 1 ? p * 0.5 + 0.5 : p <= 0 ? p + 1.0 : static_cast<double>(p)) * kHalfPi;
                m_left = static_cast<float>(std::cos(angle));
                m_right = static_cast<float>(std::sin(angle));
                m_lastPan = p;
                m_lastChannels = in.channels;
            }
            const float gl = m_left, gr = m_right;
            if (in.channels == 1)
            {
                for (int i = 0; i < kQuantum; i++)
                {
                    yl[i] = l[i] * gl;
                    yr[i] = l[i] * gr;
                }
            }
            else if (p <= 0)
            {
                for (int i = 0; i < kQuantum; i++)
                {
                    yl[i] = l[i] + r[i] * gl;
                    yr[i] = r[i] * gr;
                }
            }
            else
            {
                for (int i = 0; i < kQuantum; i++)
                {
                    yl[i] = l[i] * gl;
                    yr[i] = r[i] + l[i] * gr;
                }
            }
        }
        else
        {
            alignas(64) float p[kQuantum];
            pan.compute(p);
            for (int i = 0; i < kQuantum; i++)
            {
                if (in.channels == 1)
                {
                    const double angle = (p[i] * 0.5 + 0.5) * kHalfPi;
                    yl[i] = static_cast<float>(l[i] * cosQuarter(angle));
                    yr[i] = static_cast<float>(l[i] * sinQuarter(angle));
                }
                else
                {
                    const double angle = (p[i] <= 0 ? p[i] + 1.0 : static_cast<double>(p[i])) * kHalfPi, gl = cosQuarter(angle), gr = sinQuarter(angle);
                    yl[i] = static_cast<float>(p[i] <= 0 ? l[i] + r[i] * gl : l[i] * gl);
                    yr[i] = static_cast<float>(p[i] <= 0 ? r[i] * gr : r[i] + l[i] * gr);
                }
            }
        }
        setOutput(2);
    }

    // ================================================================ delay

    DelayNode::DelayNode(Context& ctx, double maxDelay)
        : Node{ctx}
        , delayTime{ctx, *this, 0.0f, 0.0f, static_cast<float>(maxDelay)}
        , m_maxDelay{maxDelay}
        , m_length{kQuantum + static_cast<int>(timeToFrameRoundUp(maxDelay, ctx.sampleRate()))}
        , m_silentFrames{m_length}
    {
        m_ring[0].allocate(static_cast<size_t>(m_length));
        m_ring[1].allocate(static_cast<size_t>(m_length));
    }

    void DelayNode::process()
    {
        Bus scratch;
        const Input in = mixInputs(scratch);
        if (in.silent)
        {
            if (m_silentFrames >= m_length)
            {
                delayTime.advance();
                m_stereo = false;
                setSilent();
                return;
            }
            m_silentFrames += kQuantum;
        }
        else
        {
            m_silentFrames = 0;
            if (in.channels == 2 && !m_stereo)
            {
                std::memcpy(m_ring[1].data(), m_ring[0].data(), sizeof(float) * static_cast<size_t>(m_length));
                m_stereo = true;
            }
        }

        const int channels = m_stereo ? 2 : 1;
        const int firstPart = std::min(kQuantum, m_length - m_write);
        for (int c = 0; c < channels; c++)
        {
            float* ring = m_ring[c].data();
            if (in.silent)
            {
                std::memset(ring + m_write, 0, sizeof(float) * static_cast<size_t>(firstPart));
                std::memset(ring, 0, sizeof(float) * static_cast<size_t>(kQuantum - firstPart));
            }
            else
            {
                std::memcpy(ring + m_write, in.ch[c], sizeof(float) * static_cast<size_t>(firstPart));
                std::memcpy(ring, in.ch[c] + firstPart, sizeof(float) * static_cast<size_t>(kQuantum - firstPart));
            }
        }

        const double sr = m_ctx.sampleRate();
        if (delayTime.varies())
        {
            alignas(64) float t[kQuantum];
            delayTime.compute(t);
            for (int i = 0; i < kQuantum; i++)
            {
                double at = (m_write + i) % m_length + m_length - std::max(static_cast<double>(t[i]), 0.0) * sr;
                if (at >= m_length)
                {
                    at -= m_length;
                }
                const int a = static_cast<int>(at), b = a + 1 >= m_length ? 0 : a + 1;
                const float f = static_cast<float>(at - a);
                for (int c = 0; c < channels; c++)
                {
                    const float* ring = m_ring[c].data();
                    out(c)[i] = ring[a] + f * (ring[b] - ring[a]);
                }
            }
        }
        else
        {
            const double seconds = std::min(std::max(static_cast<double>(delayTime.computeOnce()), 0.0), m_maxDelay);
            double at = m_write + m_length - seconds * sr;
            if (at >= m_length)
            {
                at -= m_length;
            }
            const int a = static_cast<int>(at);
            const float f = static_cast<float>(at - a);
            for (int c = 0; c < channels; c++)
            {
                const float* ring = m_ring[c].data();
                float* y = out(c);
                if (a + kQuantum < m_length)
                {
                    for (int i = 0; i < kQuantum; i++)
                    {
                        y[i] = ring[a + i] + f * (ring[a + i + 1] - ring[a + i]);
                    }
                }
                else
                {
                    for (int i = 0; i < kQuantum; i++)
                    {
                        const int k = a + i >= m_length ? a + i - m_length : a + i, k1 = k + 1 >= m_length ? 0 : k + 1;
                        y[i] = ring[k] + f * (ring[k1] - ring[k]);
                    }
                }
            }
        }
        m_write = (m_write + kQuantum) % m_length;
        setOutput(channels);
    }

    // ================================================================ convolver

    ConvolverNode::~ConvolverNode()
    {
        if (m_engine)
        {
            m_engine->unref();
        }
    }

    void ConvolverNode::setResponse(const SampleBuffer* buffer, bool normalize)
    {
        static std::atomic<int> instances{0};
        auto* c = new Command{Command::Op::SetConvolver};
        c->node = this;
        if (buffer && buffer->length > 0)
        {
            const int phase = (instances.fetch_add(1, std::memory_order_relaxed) * 21) % 64;
            c->data = static_cast<RefCounted*>(new ConvolverEngine{buffer->data, buffer->channels, buffer->length, buffer->sampleRate, normalize, phase});
        }
        m_ctx.post(c);
    }

    void ConvolverNode::configure(Command& c)
    {
        if (c.op == Command::Op::SetConvolver)
        {
            ConvolverEngine* old = m_engine;
            m_engine = static_cast<ConvolverEngine*>(static_cast<RefCounted*>(c.data));
            c.data = old ? static_cast<RefCounted*>(old) : nullptr;
        }
    }

    void ConvolverNode::onDormant()
    {
        if (m_engine)
        {
            m_engine->reset();
        }
    }

    void ConvolverNode::process()
    {
        Bus scratch;
        const Input in = mixInputs(scratch);
        if (m_engine && m_engine->process(in.silent ? nullptr : in.ch[0], in.silent ? nullptr : in.channels == 2 ? in.ch[1] : in.ch[0], out(0), out(1)))
        {
            setOutput(2);
        }
        else
        {
            setSilent();
        }
    }

    // ================================================================ dynamics compressor
    // Blink's compressor: 6 ms of look-ahead, a soft knee, an adaptive release and automatic make-up gain.

    namespace
    {
        float toDb(float x) { return 20.0f * std::log10(x); }
        float fromDb(float db) { return std::pow(10.0f, 0.05f * db); }

        constexpr float kMeterRelease = 0.325f, kSatRelease = 0.0025f, kLookAhead = 0.006f;
        // Fourth-order polynomial of the release rate over the current compression, fitted to these four zones.
        constexpr float kZ1 = 0.09f, kZ2 = 0.16f, kZ3 = 0.42f, kZ4 = 0.98f;
        constexpr float kA = 0.9999999999999998f * kZ1 + 1.8432219684323923e-16f * kZ2 - 1.9373394351676423e-16f * kZ3 + 8.824516011816245e-18f * kZ4;
        constexpr float kB = -1.5788320352845888f * kZ1 + 2.3305837032074286f * kZ2 - 0.9141194204840429f * kZ3 + 0.1623677525612032f * kZ4;
        constexpr float kC = 0.5334142869106424f * kZ1 - 1.272736789213631f * kZ2 + 0.9258856042207512f * kZ3 - 0.18656310191776226f * kZ4;
        constexpr float kD = 0.08783463138207234f * kZ1 - 0.1694162967925622f * kZ2 + 0.08588057951595272f * kZ3 - 0.00429891410546283f * kZ4;
        constexpr float kE = -0.042416883008123074f * kZ1 + 0.1115693827987602f * kZ2 - 0.09764676325265872f * kZ3 + 0.028494263462021576f * kZ4;
    }

    DynamicsCompressorNode::DynamicsCompressorNode(Context& ctx)
        : Node{ctx}
        , threshold{ctx, *this, -24.0f, -100.0f, 0.0f, false}
        , knee{ctx, *this, 30.0f, 0.0f, 40.0f, false}
        , ratio{ctx, *this, 12.0f, 1.0f, 20.0f, false}
        , attack{ctx, *this, 0.003f, 0.0f, 1.0f, false}
        , release{ctx, *this, 0.25f, 0.0f, 1.0f, false}
        , m_meterK{static_cast<float>(1 - std::exp(-1.0 / (ctx.sampleRate() * kMeterRelease)))}
        , m_tailFrames{static_cast<int64_t>((5 * kMeterRelease + 2 * kLookAhead) * ctx.sampleRate())}
        , m_born{timeToFrameNearest(ctx.currentTime(), ctx.sampleRate())}
    {
        m_delay[0].allocate(kDelaySize);
        m_delay[1].allocate(kDelaySize);
        m_write = std::min(kDelaySize - 1, static_cast<int>(kLookAhead * ctx.sampleRate()));
    }

    float DynamicsCompressorNode::kneeCurve(float x, float k) const
    {
        return x < m_linThreshold ? x : m_linThreshold + (1 - static_cast<float>(std::exp(static_cast<double>(-k * (x - m_linThreshold))))) / k;
    }

    float DynamicsCompressorNode::saturate(float x, float k) const
    {
        return x < m_kneeEnd ? kneeCurve(x, k) : fromDb(m_dbYKneeEnd + m_slope * (toDb(x) - m_dbKneeEnd));
    }

    // The knee parameter whose curve ends in the wanted slope.
    float DynamicsCompressorNode::kAtSlope(float wanted) const
    {
        const float dbX = m_dbThreshold + m_dbKnee, x = fromDb(dbX);
        float x2 = 1, dbX2 = 0;
        const bool above = !(x < m_linThreshold);
        if (above)
        {
            x2 = static_cast<float>(x * 1.001);
            dbX2 = toDb(x2);
        }
        float lo = 0.1f, hi = 10000, k = 5, slope = 1;
        for (int i = 0; i < 15; i++)
        {
            if (above)
            {
                slope = (toDb(kneeCurve(x2, k)) - toDb(kneeCurve(x, k))) / (dbX2 - dbX);
            }
            (slope < wanted ? hi : lo) = k;
            k = std::sqrt(lo * hi);
        }
        return k;
    }

    void DynamicsCompressorNode::updateCurve(float db, float kneeDb, float r)
    {
        if (db == m_dbThreshold && kneeDb == m_dbKnee && r == m_ratio)
        {
            return;
        }
        m_dbThreshold = db;
        m_linThreshold = fromDb(db);
        m_dbKnee = kneeDb;
        m_ratio = r;
        m_slope = 1 / r;
        const float k = kAtSlope(1 / r);
        m_dbKneeEnd = db + kneeDb;
        m_kneeEnd = fromDb(m_dbKneeEnd);
        m_dbYKneeEnd = toDb(kneeCurve(m_kneeEnd, k));
        m_k = k;
        m_makeUp = std::pow(1 / saturate(1, k), 0.6f);
    }

    namespace
    {
        // The gain curve is warped by a sine; this undoes it.
        float desiredGain(float detector) { return std::asin(std::isfinite(detector) ? detector : 1.0f) / static_cast<float>(kHalfPi); }
    }

    // How fast the gain moves towards `desired` during the next 32 samples: below 1 a share of the distance (attack),
    // above 1 a factor per sample (release).
    float DynamicsCompressorNode::gainRate(float desired, float attackFrames, const float* c)
    {
        const bool releasing = desired > m_gain;
        float diff = desired == 0 ? (releasing ? -1.0f : 1.0f) : toDb(m_gain / desired);
        if (releasing)
        {
            m_maxAttackDiff = -1;
            diff = std::isfinite(diff) ? diff : -1.0f;
            const float x = 0.25f * (clampTo(diff, -12.0f, 0.0f) + 12), x2 = x * x;
            return fromDb(5.0f / (c[0] + c[1] * x + c[2] * x2 + c[3] * x2 * x + c[4] * x2 * x2));
        }
        diff = std::isfinite(diff) ? diff : 1.0f;
        if (m_maxAttackDiff == -1 || m_maxAttackDiff < diff)
        {
            m_maxAttackDiff = diff;
        }
        return 1 - std::pow(0.25f / std::max(0.5f, m_maxAttackDiff), 1 / attackFrames);
    }

    // A new compressor starts with its detector at zero, that is, fully closed, and opens within some tens of
    // milliseconds. In a browser that happens while the context is still silent. Here a silent graph sleeps, so the
    // silence since the node was made is caught up with in one go (closed form per 32 samples).
    void DynamicsCompressorNode::settle(int64_t frames, float attackFrames, const float* releaseCurve, float quietRate)
    {
        for (; frames >= 32; frames -= 32)
        {
            const float desired = desiredGain(m_detector), rate = gainRate(desired, attackFrames, releaseCurve);
            m_detector = 1 - (1 - m_detector) * std::pow(1 - quietRate, 32.0f);
            m_gain = rate < 1 ? desired + (m_gain - desired) * std::pow(1 - rate, 32.0f) : std::min(1.0f, m_gain * std::pow(rate, 32.0f));
        }
    }

    void DynamicsCompressorNode::process()
    {
        Bus scratch;
        const Input in = mixInputs(scratch);
        m_silentFrames = in.silent ? m_silentFrames + kQuantum : 0;
        if (m_silentFrames > m_tailFrames)
        {
            setSilent();
            return;
        }
        static const float kSilence[kQuantum] = {};
        const float *xl = in.silent ? kSilence : in.ch[0], *xr = in.silent ? kSilence : in.ch[1];
        float *yl = out(0), *yr = out(1);

        updateCurve(threshold.computeOnce(), knee.computeOnce(), ratio.computeOnce());
        const float sr = m_ctx.sampleRate(), k = m_k;
        const float attackFrames = std::max(0.001f, attack.computeOnce()) * sr, releaseFrames = sr * release.computeOnce();
        const float satFrames = kSatRelease * sr;
        const float releaseCurve[5] = {releaseFrames * kA, releaseFrames * kB, releaseFrames * kC, releaseFrames * kD, releaseFrames * kE};
        constexpr double kDbToExp = 0.11512925464970229;   // ln(10) / 20
        // 10^(db / 20) - 1 for small db
        auto rateOf = [](double db) {
            const double x = db * kDbToExp;
            return static_cast<float>(x * (1 + x / 2 * (1 + x / 3 * (1 + x / 4 * (1 + x / 5)))));
        };
        const float quietRate = rateOf(2.0 / satFrames);
        if (!m_started)
        {
            m_started = true;
            settle(std::min(m_ctx.frame() - m_born, m_tailFrames), attackFrames, releaseCurve, quietRate);
        }
        float *dl = m_delay[0].data(), *dr = m_delay[1].data();
        constexpr int kMask = kDelaySize - 1, kDivision = 32;

        for (int from = 0; from < kQuantum; from += kDivision)
        {
            const float desired = desiredGain(m_detector), rate = gainRate(desired, attackFrames, releaseCurve);
            float detector = m_detector, gain = m_gain;
            for (int i = from; i < from + kDivision; i++)
            {
                dl[m_write] = xl[i];
                dr[m_write] = xr[i];
                const float x = std::max(std::fabs(xl[i]), std::fabs(xr[i]));
                float attenuation = 1, satRate = quietRate;
                if (x > 0.0001f && x >= m_linThreshold)
                {
                    attenuation = saturate(x, k) / x;
                    satRate = rateOf(static_cast<double>(std::max(2.0f, -6.0205999132796239f * fastLog2(attenuation))) / satFrames);
                }
                detector += (attenuation - detector) * (attenuation > detector ? satRate : 1.0f);
                detector = std::min(1.0f, detector);
                if (rate < 1)
                {
                    gain += (desired - gain) * rate;
                }
                else
                {
                    gain = std::min(1.0f, gain * rate);
                }
                const float g = m_makeUp * static_cast<float>(sinQuarter(static_cast<double>(static_cast<float>(kHalfPi) * gain)));
                yl[i] = dl[m_read] * g;
                yr[i] = dr[m_read] * g;
                m_read = (m_read + 1) & kMask;
                m_write = (m_write + 1) & kMask;
            }
            m_detector = detector;
            m_gain = gain;
        }
        const float real = toDb(std::max(1e-6f, static_cast<float>(std::sin(kHalfPi * m_gain))));
        m_metering = real < m_metering ? real : m_metering + (real - m_metering) * m_meterK * kQuantum;
        m_reduction.store(m_metering, std::memory_order_relaxed);
        setOutput(2);
    }
}
