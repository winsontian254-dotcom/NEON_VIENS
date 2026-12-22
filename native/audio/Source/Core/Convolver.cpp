// Portions adapted from Chromium (Blink). Copyright The Chromium Authors and Google Inc.
// BSD-style licences: LICENSE.chromium.txt in this folder; what was taken: THIRD_PARTY.md.
#include "Convolver.h"

#include <algorithm>
#include <cmath>

namespace nva
{
    namespace
    {
        // sum += x[i] * h[i], up to four partitions at once (the accumulator is loaded and stored less often).
        void accumulate(float* __restrict sr, float* __restrict si, const float* const* xr, const float* const* xi, const float* const* hr, const float* const* hi, int count, int bins)
        {
            const int n = (bins + 7) & ~7;
            if (count == 4)
            {
                const float *__restrict a0 = xr[0], *__restrict b0 = xi[0], *__restrict c0 = hr[0], *__restrict d0 = hi[0];
                const float *__restrict a1 = xr[1], *__restrict b1 = xi[1], *__restrict c1 = hr[1], *__restrict d1 = hi[1];
                const float *__restrict a2 = xr[2], *__restrict b2 = xi[2], *__restrict c2 = hr[2], *__restrict d2 = hi[2];
                const float *__restrict a3 = xr[3], *__restrict b3 = xi[3], *__restrict c3 = hr[3], *__restrict d3 = hi[3];
                NVA_VECTORIZE
                for (int k = 0; k < n; k++)
                {
                    sr[k] += a0[k] * c0[k] - b0[k] * d0[k] + (a1[k] * c1[k] - b1[k] * d1[k]) + (a2[k] * c2[k] - b2[k] * d2[k]) + (a3[k] * c3[k] - b3[k] * d3[k]);
                    si[k] += a0[k] * d0[k] + b0[k] * c0[k] + (a1[k] * d1[k] + b1[k] * c1[k]) + (a2[k] * d2[k] + b2[k] * c2[k]) + (a3[k] * d3[k] + b3[k] * c3[k]);
                }
                return;
            }
            for (int p = 0; p < count; p++)
            {
                const float *__restrict a = xr[p], *__restrict b = xi[p], *__restrict c = hr[p], *__restrict d = hi[p];
                NVA_VECTORIZE
                for (int k = 0; k < n; k++)
                {
                    sr[k] += a[k] * c[k] - b[k] * d[k];
                    si[k] += a[k] * d[k] + b[k] * c[k];
                }
            }
        }

        void add(float* __restrict to, const float* __restrict from)
        {
            for (int i = 0; i < kQuantum; i++)
            {
                to[i] += from[i];
            }
        }
    }

    float ConvolverEngine::normalizationScale(const float* const* response, int channels, int length, float responseRate)
    {
        constexpr double kMinPower = 0.000125, kCalibration = -58.0, kCalibrationRate = 44100.0;
        double power = 0;
        for (int c = 0; c < channels; c++)
        {
            for (int i = 0; i < length; i++)
            {
                power += static_cast<double>(response[c][i]) * response[c][i];
            }
        }
        power = std::sqrt(power / (static_cast<double>(channels) * length));
        if (!std::isfinite(power) || power < kMinPower)
        {
            power = kMinPower;
        }
        double scale = 1.0 / power * std::pow(10.0, kCalibration * 0.05);
        if (responseRate > 0)
        {
            scale *= kCalibrationRate / responseRate;
        }
        return static_cast<float>(scale);
    }

    ConvolverEngine::ConvolverEngine(const float* const* response, int channels, int length, float responseRate, bool normalize, int phase)
        : m_responseChannels{std::min(channels, 2)}
    {
        const float scale = normalize ? normalizationScale(response, channels, length, responseRate) : 1.0f;
        struct Plan
        {
            int blockQuanta, from, to;
        };
        const Plan plans[] = {{1, 0, 2048}, {8, 2048, 16384}, {64, 16384, 1 << 30}};
        int maxFft = 0;
        for (const Plan& p : plans)
        {
            if (length > p.from)
            {
                const int block = p.blockQuanta * kQuantum, end = std::min(length, p.to);
                addStage(response, m_responseChannels, length, p.from, (end - p.from + block - 1) / block, p.blockQuanta, scale, phase);
                maxFft = block * 2;
            }
        }
        m_work.allocate(maxFft ? RealFft::get(maxFft).workSize() : 64);
        // Everything has left the engine once the input was silent for the length of the response plus the block delay.
        m_tailQuanta = (length + kQuantum - 1) / kQuantum + 1;
        m_silentQuanta = m_tailQuanta;
    }

    void ConvolverEngine::addStage(const float* const* response, int channels, int length, int offset, int parts, int blockQuanta, float scale, int phase)
    {
        m_stages.emplace_back();
        Stage& s = m_stages.back();
        s.blockQuanta = blockQuanta;
        s.block = blockQuanta * kQuantum;
        s.parts = parts;
        s.fft = &RealFft::get(s.block * 2);
        s.bins = s.fft->bins();
        s.stride = s.fft->stride();
        s.step = phase % blockQuanta;
        s.slotSilent.assign(static_cast<size_t>(parts), 1);
        s.slotStereo.assign(static_cast<size_t>(parts), 0);

        const size_t spectra = static_cast<size_t>(parts) * static_cast<size_t>(channels + 2) + 2;
        s.store.allocate(spectra * 2 * static_cast<size_t>(s.stride));
        float* at = s.store.data();
        auto take = [&] {
            Spectrum sp{at, at + s.stride};
            at += 2 * static_cast<size_t>(s.stride);
            return sp;
        };
        AlignedArray<float> a(static_cast<size_t>(s.block)), zero(static_cast<size_t>(s.block)), work(s.fft->workSize());
        for (int c = 0; c < channels; c++)
        {
            for (int p = 0; p < parts; p++)
            {
                const int from = offset + p * s.block, count = std::min(s.block, length - from);
                for (int i = 0; i < s.block; i++)
                {
                    a[i] = i < count ? response[c][from + i] * scale : 0.0f;
                }
                Spectrum sp = take();
                s.fft->forward(a.data(), zero.data(), sp.re, sp.im, work.data());
                s.h[c].push_back(sp);
            }
        }
        for (int c = 0; c < 2; c++)
        {
            for (int p = 0; p < parts; p++)
            {
                s.x[c].push_back(take());
            }
            s.sum[c] = take();
            s.input[c].allocate(static_cast<size_t>(s.block) * 3);
            s.output[c].allocate(static_cast<size_t>(s.block) * 2);
            s.pending[c].allocate(static_cast<size_t>(s.block) * 2);
        }
    }

    void ConvolverEngine::reset()
    {
        // Flags are enough: silent slots and blocks are never read.
        for (Stage& s : m_stages)
        {
            std::fill(s.slotSilent.begin(), s.slotSilent.end(), uint8_t{1});
            std::fill(s.slotStereo.begin(), s.slotStereo.end(), uint8_t{0});
            for (int i = 0; i < 3; i++)
            {
                s.inputSilent[i] = true;
                s.inputStereo[i] = false;
            }
            s.outputSilent = true;
            s.working = false;
            s.done = 0;
        }
        m_silentQuanta = m_tailQuanta;
    }

    bool ConvolverEngine::anySlotSounds(const Stage& s) const
    {
        for (uint8_t q : s.slotSilent)
        {
            if (!q)
            {
                return true;
            }
        }
        return false;
    }

    // Copies one quantum of input into the block that is being filled.
    void ConvolverEngine::feed(Stage& s, const float* const* in, bool stereo, int quantum)
    {
        const int base = s.fill * s.block;
        if (quantum == 0)
        {
            s.inputSilent[s.fill] = true;
            s.inputStereo[s.fill] = false;
        }
        float *l = s.input[0].data() + base, *r = s.input[1].data() + base;
        const size_t at = static_cast<size_t>(quantum) * kQuantum, bytes = sizeof(float) * kQuantum;
        if (!in[0])
        {
            if (!s.inputSilent[s.fill])
            {
                std::memset(l + at, 0, bytes);
                std::memset(r + at, 0, bytes);
            }
            return;
        }
        if (s.inputSilent[s.fill])
        {
            // First sound in this block: what came before it was not written.
            std::memset(l, 0, at * sizeof(float));
            std::memset(r, 0, at * sizeof(float));
            s.inputSilent[s.fill] = false;
        }
        std::memcpy(l + at, in[0], bytes);
        std::memcpy(r + at, stereo ? in[1] : in[0], bytes);
        s.inputStereo[s.fill] = s.inputStereo[s.fill] || stereo;
    }

    // Spectrum of the two newest complete blocks into the next slot. Channel 0 decides about the slot's flags.
    void ConvolverEngine::transformInput(Stage& s, int channel)
    {
        const int newest = (s.fill + 2) % 3, older = (s.fill + 1) % 3;
        if (channel == 0)
        {
            s.head = (s.head + s.parts - 1) % s.parts;
            s.slotSilent[s.head] = s.inputSilent[newest] && s.inputSilent[older];
            s.slotStereo[s.head] = s.inputStereo[newest] || s.inputStereo[older];
        }
        if (s.slotSilent[s.head] || (channel == 1 && !s.slotStereo[s.head]))
        {
            return;
        }
        for (int b : {newest, older})
        {
            if (s.inputSilent[b])
            {
                std::memset(s.input[channel].data() + static_cast<size_t>(b) * s.block, 0, sizeof(float) * s.block);
            }
        }
        const Spectrum& x = s.x[channel][static_cast<size_t>(s.head)];
        s.fft->forward(s.input[channel].data() + static_cast<size_t>(older) * s.block, s.input[channel].data() + static_cast<size_t>(newest) * s.block, x.re, x.im, m_work.data());
    }

    // Partition products [from, to) of 2 * parts (left first). The newest block comes last.
    void ConvolverEngine::multiply(Stage& s, int from, int to)
    {
        while (from < to)
        {
            const int c = from / s.parts, first = from % s.parts;
            const int count = std::min(std::min(4, to - from), s.parts - first);
            const float *xr[4], *xi[4], *hr[4], *hi[4];
            int n = 0;
            for (int i = 0; i < count; i++)
            {
                const int p = s.parts - 1 - (first + i), slot = (s.head + p) % s.parts;
                if (s.slotSilent[slot])
                {
                    continue;
                }
                const Spectrum& x = s.x[s.slotStereo[slot] ? c : 0][static_cast<size_t>(slot)];
                const Spectrum& h = s.h[m_responseChannels == 2 ? c : 0][static_cast<size_t>(p)];
                xr[n] = x.re;
                xi[n] = x.im;
                hr[n] = h.re;
                hi[n] = h.im;
                n++;
            }
            if (first == 0)
            {
                std::memset(s.sum[c].re, 0, sizeof(float) * s.stride);
                std::memset(s.sum[c].im, 0, sizeof(float) * s.stride);
            }
            if (n)
            {
                accumulate(s.sum[c].re, s.sum[c].im, xr, xi, hr, hi, n, s.bins);
            }
            from += count;
        }
    }

    void ConvolverEngine::backToTime(Stage& s, int channel)
    {
        s.fft->inverse(s.sum[channel].re, s.sum[channel].im, s.pending[channel].data(), m_work.data());
    }

    // Blocks of one quantum: input, products and output within the same quantum.
    void ConvolverEngine::runDirect(Stage& s, const float* const* in, bool stereo, float* const* out)
    {
        feed(s, in, stereo, 0);
        s.fill = (s.fill + 1) % 3;
        transformInput(s, 0);
        transformInput(s, 1);
        if (!anySlotSounds(s))
        {
            return;
        }
        for (int c = 0; c < 2; c++)
        {
            multiply(s, c * s.parts, (c + 1) * s.parts);
            backToTime(s, c);
            add(out[c], s.pending[c].data() + s.block);   // overlap-save: the second half is valid
        }
    }

    // Larger blocks: play the finished block, collect input, and do a share of the work for the next block.
    void ConvolverEngine::runSpread(Stage& s, const float* const* in, bool stereo, float* const* out)
    {
        if (!s.outputSilent)
        {
            for (int c = 0; c < 2; c++)
            {
                add(out[c], s.output[c].data() + s.block + static_cast<size_t>(s.step) * kQuantum);
            }
        }
        feed(s, in, stereo, s.step);

        const int last = s.blockQuanta - 1, total = s.parts * 2;
        if (s.step == 0)
        {
            transformInput(s, 0);
            s.working = anySlotSounds(s);
            s.done = 0;
        }
        else if (s.step == 1)
        {
            transformInput(s, 1);
        }
        if (s.working)
        {
            if (s.step >= 1 && s.step <= last - 2)
            {
                const int target = static_cast<int>(static_cast<int64_t>(total) * s.step / (last - 2));
                multiply(s, s.done, target);
                s.done = target;
            }
            else if (s.step == last - 1)
            {
                multiply(s, s.done, total);
                s.done = total;
                backToTime(s, 0);
            }
            else if (s.step == last)
            {
                backToTime(s, 1);
            }
        }
        if (++s.step == s.blockQuanta)
        {
            s.step = 0;
            s.fill = (s.fill + 1) % 3;
            std::swap(s.output[0], s.pending[0]);
            std::swap(s.output[1], s.pending[1]);
            s.outputSilent = !s.working;
            s.working = false;
        }
    }

    bool ConvolverEngine::process(const float* left, const float* right, float* outLeft, float* outRight)
    {
        if (left)
        {
            m_silentQuanta = 0;
        }
        else if (idle())
        {
            return false;
        }
        else
        {
            m_silentQuanta++;
        }
        const bool stereo = left && right && right != left;
        const float* in[2] = {left, right};
        float* out[2] = {outLeft, outRight};
        std::memset(outLeft, 0, sizeof(float) * kQuantum);
        std::memset(outRight, 0, sizeof(float) * kQuantum);
        for (Stage& s : m_stages)
        {
            if (s.blockQuanta == 1)
            {
                runDirect(s, in, stereo, out);
            }
            else
            {
                runSpread(s, in, stereo, out);
            }
        }
        if (!left && idle())
        {
            reset();   // nothing audible is left; what remains in the rings must not come back later
        }
        return true;
    }
}
