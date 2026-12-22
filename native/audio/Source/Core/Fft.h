// Real FFT of power-of-two size in split (re[], im[]) form. Radix-4 Stockham passes written so that the compiler
// vectorises them; no intrinsics, no third-party code.
#pragma once

#include "Common.h"

#include <vector>

namespace nva
{
    class RealFft
    {
    public:
        explicit RealFft(int size);   // power of two, 32 or more

        int size() const { return m_n; }
        int bins() const { return m_n / 2 + 1; }
        // Arrays that hold a spectrum need this many floats (bins rounded up, so kernels can run in whole vectors).
        int stride() const { return m_n / 2 + 16; }
        size_t workSize() const { return static_cast<size_t>(m_n) * 2 + 64; }

        // The input is given as two halves, because the convolver keeps its blocks in a ring.
        void forward(const float* firstHalf, const float* secondHalf, float* re, float* im, float* work) const;
        // Scaled: inverse(forward(x)) == x.
        void inverse(const float* re, const float* im, float* out, float* work) const;

        // One shared instance per size; call on the control thread. They live until the process ends.
        static const RealFft& get(int size);

    private:
        struct Pass
        {
            int n, s;
            const float* w;   // 6 arrays of n/4: w1r w1i w2r w2i w3r w3i
        };
        // Complex transform of size m_m. Data starts in (xr, xi), scratch is (yr, yi); returns true if the result is in y.
        bool complexForward(float* xr, float* xi, float* yr, float* yi) const;

        int m_n, m_m;
        std::vector<Pass> m_passes;
        AlignedArray<float> m_twiddles;
        AlignedArray<float> m_rc, m_rs;   // cos / sin of 2 pi k / n
    };
}
