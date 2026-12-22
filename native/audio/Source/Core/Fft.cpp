#include "Fft.h"

#include <cmath>
#include <map>
#include <memory>
#include <mutex>

#define NVA_RESTRICT __restrict

namespace nva
{
    RealFft::RealFft(int size)
        : m_n{size}
        , m_m{size / 2}
    {
        size_t total = 0;
        for (int n = m_m; n >= 4; n /= 4)
        {
            total += static_cast<size_t>(((n / 4 + 15) & ~15)) * 6;
        }
        m_twiddles.allocate(total + 16);
        float* w = m_twiddles.data();
        int s = 1;
        for (int n = m_m; n >= 4; n /= 4, s *= 4)
        {
            const int q = n / 4, stride = (q + 15) & ~15;
            for (int p = 0; p < q; p++)
            {
                for (int k = 1; k <= 3; k++)
                {
                    const double a = -2.0 * 3.14159265358979323846 * k * p / n;
                    w[(2 * (k - 1)) * stride + p] = static_cast<float>(std::cos(a));
                    w[(2 * (k - 1) + 1) * stride + p] = static_cast<float>(std::sin(a));
                }
            }
            m_passes.push_back({n, s, w});
            w += static_cast<size_t>(stride) * 6;
        }
        m_rc.allocate(static_cast<size_t>(m_m) + 1);
        m_rs.allocate(static_cast<size_t>(m_m) + 1);
        for (int k = 0; k <= m_m; k++)
        {
            m_rc[k] = static_cast<float>(std::cos(2.0 * 3.14159265358979323846 * k / m_n));
            m_rs[k] = static_cast<float>(std::sin(2.0 * 3.14159265358979323846 * k / m_n));
        }
    }

    const RealFft& RealFft::get(int size)
    {
        static std::mutex mutex;
        static std::map<int, std::unique_ptr<RealFft>> cache;
        std::lock_guard<std::mutex> lock{mutex};
        auto& f = cache[size];
        if (!f)
        {
            f = std::make_unique<RealFft>(size);
        }
        return *f;
    }

    namespace
    {
        // First pass (s == 1): the butterflies of neighbouring p are independent.
        void passFirst(int q, int stride, const float* w, const float* NVA_RESTRICT xr, const float* NVA_RESTRICT xi, float* NVA_RESTRICT yr, float* NVA_RESTRICT yi)
        {
            const float *w1r = w, *w1i = w + stride, *w2r = w + 2 * stride, *w2i = w + 3 * stride, *w3r = w + 4 * stride, *w3i = w + 5 * stride;
            NVA_VECTORIZE
            for (int p = 0; p < q; p++)
            {
                const float ar = xr[p], ai = xi[p], br = xr[p + q], bi = xi[p + q], cr = xr[p + 2 * q], ci = xi[p + 2 * q], dr = xr[p + 3 * q], di = xi[p + 3 * q];
                const float apcr = ar + cr, apci = ai + ci, amcr = ar - cr, amci = ai - ci;
                const float bpdr = br + dr, bpdi = bi + di, jbr = -(bi - di), jbi = br - dr;   // j * (b - d)
                const float t1r = amcr - jbr, t1i = amci - jbi, t2r = apcr - bpdr, t2i = apci - bpdi, t3r = amcr + jbr, t3i = amci + jbi;
                yr[4 * p] = apcr + bpdr;
                yi[4 * p] = apci + bpdi;
                yr[4 * p + 1] = w1r[p] * t1r - w1i[p] * t1i;
                yi[4 * p + 1] = w1r[p] * t1i + w1i[p] * t1r;
                yr[4 * p + 2] = w2r[p] * t2r - w2i[p] * t2i;
                yi[4 * p + 2] = w2r[p] * t2i + w2i[p] * t2r;
                yr[4 * p + 3] = w3r[p] * t3r - w3i[p] * t3i;
                yi[4 * p + 3] = w3r[p] * t3i + w3i[p] * t3r;
            }
        }

        // Later passes (s is a multiple of 4): vectorised over the s independent transforms.
        void passRest(int q, int s, int stride, const float* w, const float* NVA_RESTRICT xr, const float* NVA_RESTRICT xi, float* NVA_RESTRICT yr, float* NVA_RESTRICT yi)
        {
            for (int p = 0; p < q; p++)
            {
                const float w1r = w[p], w1i = w[stride + p], w2r = w[2 * stride + p], w2i = w[3 * stride + p], w3r = w[4 * stride + p], w3i = w[5 * stride + p];
                const float *NVA_RESTRICT ar = xr + s * p, *NVA_RESTRICT ai = xi + s * p;
                float *NVA_RESTRICT or_ = yr + 4 * s * p, *NVA_RESTRICT oi = yi + 4 * s * p;
                const int o1 = s * q, o2 = 2 * o1, o3 = 3 * o1;
                NVA_VECTORIZE
                for (int k = 0; k < s; k++)
                {
                    const float br = ar[k + o1], bi = ai[k + o1], cr = ar[k + o2], ci = ai[k + o2], dr = ar[k + o3], di = ai[k + o3];
                    const float apcr = ar[k] + cr, apci = ai[k] + ci, amcr = ar[k] - cr, amci = ai[k] - ci;
                    const float bpdr = br + dr, bpdi = bi + di, jbr = -(bi - di), jbi = br - dr;
                    const float t1r = amcr - jbr, t1i = amci - jbi, t2r = apcr - bpdr, t2i = apci - bpdi, t3r = amcr + jbr, t3i = amci + jbi;
                    or_[k] = apcr + bpdr;
                    oi[k] = apci + bpdi;
                    or_[k + s] = w1r * t1r - w1i * t1i;
                    oi[k + s] = w1r * t1i + w1i * t1r;
                    or_[k + 2 * s] = w2r * t2r - w2i * t2i;
                    oi[k + 2 * s] = w2r * t2i + w2i * t2r;
                    or_[k + 3 * s] = w3r * t3r - w3i * t3i;
                    oi[k + 3 * s] = w3r * t3i + w3i * t3r;
                }
            }
        }

        void passTwo(int s, const float* NVA_RESTRICT xr, const float* NVA_RESTRICT xi, float* NVA_RESTRICT yr, float* NVA_RESTRICT yi)
        {
            NVA_VECTORIZE
            for (int k = 0; k < s; k++)
            {
                const float ar = xr[k], ai = xi[k], br = xr[k + s], bi = xi[k + s];
                yr[k] = ar + br;
                yi[k] = ai + bi;
                yr[k + s] = ar - br;
                yi[k + s] = ai - bi;
            }
        }
    }

    bool RealFft::complexForward(float* xr, float* xi, float* yr, float* yi) const
    {
        bool inY = false;
        int rest = m_m, s = 1;
        for (const Pass& pass : m_passes)
        {
            const int q = pass.n / 4, stride = (q + 15) & ~15;
            if (pass.s == 1)
            {
                passFirst(q, stride, pass.w, xr, xi, yr, yi);
            }
            else
            {
                passRest(q, pass.s, stride, pass.w, xr, xi, yr, yi);
            }
            std::swap(xr, yr);
            std::swap(xi, yi);
            inY = !inY;
            rest /= 4;
            s *= 4;
        }
        if (rest == 2)
        {
            passTwo(s, xr, xi, yr, yi);
            inY = !inY;
        }
        return inY;
    }

    void RealFft::forward(const float* firstHalf, const float* secondHalf, float* re, float* im, float* work) const
    {
        const int m = m_m, h = m / 2, pad = m + 16;
        float *NVA_RESTRICT ar = work, *NVA_RESTRICT ai = work + pad;
        const float *NVA_RESTRICT a = firstHalf, *NVA_RESTRICT b = secondHalf;
        NVA_VECTORIZE
        for (int k = 0; k < h; k++)
        {
            ar[k] = a[2 * k];
            ai[k] = a[2 * k + 1];
        }
        NVA_VECTORIZE
        for (int k = 0; k < h; k++)
        {
            ar[k + h] = b[2 * k];
            ai[k + h] = b[2 * k + 1];
        }
        const bool swapped = complexForward(ar, ai, re, im);
        // The unpacking below reads one buffer and writes the other.
        if (swapped)
        {
            std::memcpy(ar, re, sizeof(float) * m);
            std::memcpy(ai, im, sizeof(float) * m);
        }
        const float *NVA_RESTRICT zr = ar, *NVA_RESTRICT zi = ai, *NVA_RESTRICT c = m_rc.data(), *NVA_RESTRICT s = m_rs.data();
        float *NVA_RESTRICT xr = re, *NVA_RESTRICT xi = im;
        xr[0] = zr[0] + zi[0];
        xi[0] = 0;
        xr[m] = zr[0] - zi[0];
        xi[m] = 0;
        NVA_VECTORIZE
        for (int k = 1; k < m; k++)
        {
            const float er = 0.5f * (zr[k] + zr[m - k]), ei = 0.5f * (zi[k] - zi[m - k]);
            const float or_ = 0.5f * (zi[k] + zi[m - k]), oi = -0.5f * (zr[k] - zr[m - k]);
            xr[k] = er + c[k] * or_ + s[k] * oi;
            xi[k] = ei + c[k] * oi - s[k] * or_;
        }
    }

    void RealFft::inverse(const float* re, const float* im, float* out, float* work) const
    {
        const int m = m_m, pad = m + 16;
        float *NVA_RESTRICT ar = work, *NVA_RESTRICT ai = work + pad;
        // The output array doubles as the second half of the scratch space.
        float *br = out, *bi = out + m;
        const float *NVA_RESTRICT xr = re, *NVA_RESTRICT xi = im, *NVA_RESTRICT c = m_rc.data(), *NVA_RESTRICT s = m_rs.data();
        const float scale = 1.0f / static_cast<float>(m_n);
        NVA_VECTORIZE
        for (int k = 0; k < m; k++)
        {
            const float er = xr[k] + xr[m - k], ei = xi[k] - xi[m - k];
            const float dr = xr[k] - xr[m - k], di = xi[k] + xi[m - k];
            const float or_ = dr * c[k] - di * s[k], oi = dr * s[k] + di * c[k];
            ar[k] = (er - oi) * scale;
            ai[k] = (ei + or_) * scale;
        }
        // An inverse transform is a forward one with the real and imaginary parts exchanged.
        const bool swapped = complexForward(ai, ar, bi, br);
        if (swapped)
        {
            std::memcpy(ar, br, sizeof(float) * m);
            std::memcpy(ai, bi, sizeof(float) * m);
        }
        const float *NVA_RESTRICT zr = ar, *NVA_RESTRICT zi = ai;
        float* NVA_RESTRICT o = out;
        NVA_VECTORIZE
        for (int k = 0; k < m; k++)
        {
            o[2 * k] = zr[k];
            o[2 * k + 1] = zi[k];
        }
    }
}
