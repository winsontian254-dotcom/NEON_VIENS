// Vectorisable replacements for the few transcendental functions that run once per sample.
#pragma once

#include <cmath>
#include <cstdint>
#include <cstring>

namespace nva
{
    constexpr double kPi = 3.14159265358979323846;
    constexpr double kHalfPi = 1.57079632679489661923;

    // sin and cos of x in [0, pi/2], error below 1e-13 (Taylor series; no branches, so loops over it vectorise).
    inline double sinQuarter(double x)
    {
        const double z = x * x;
        double r = -1.0 / 121645100408832000.0;                 // 1/19!
        r = r * z + 1.0 / 355687428096000.0;
        r = r * z - 1.0 / 1307674368000.0;
        r = r * z + 1.0 / 6227020800.0;
        r = r * z - 1.0 / 39916800.0;
        r = r * z + 1.0 / 362880.0;
        r = r * z - 1.0 / 5040.0;
        r = r * z + 1.0 / 120.0;
        r = r * z - 1.0 / 6.0;
        return x + x * z * r;
    }

    inline double cosQuarter(double x)
    {
        const double z = x * x;
        double r = 1.0 / 2432902008176640000.0;                 // 1/20!
        r = r * z - 1.0 / 6402373705728000.0;
        r = r * z + 1.0 / 20922789888000.0;
        r = r * z - 1.0 / 87178291200.0;
        r = r * z + 1.0 / 479001600.0;
        r = r * z - 1.0 / 3628800.0;
        r = r * z + 1.0 / 40320.0;
        r = r * z - 1.0 / 720.0;
        r = r * z + 1.0 / 24.0;
        r = r * z - 0.5;
        return 1.0 + z * r;
    }

    // log2 of a positive, normal float; absolute error below 2e-6.
    inline float fastLog2(float x)
    {
        int32_t i;
        std::memcpy(&i, &x, 4);
        const int32_t e = (i - 0x3f3504f3) >> 23;               // mantissa in [sqrt(1/2), sqrt(2))
        i -= e * (1 << 23);
        float m;
        std::memcpy(&m, &i, 4);
        const float t = (m - 1.0f) / (m + 1.0f), z = t * t;     // log2(m) = 2/ln2 * atanh(t)
        const float p = 2.8853900817779268f + z * (0.9617966939259756f + z * (0.5770780163555854f + z * 0.4121985831111324f));
        return static_cast<float>(e) + t * p;
    }

    // 2^x for |x| < 126; relative error below 3e-7.
    inline float fastExp2(float x)
    {
        const float fl = std::floor(x + 0.5f), f = x - fl;      // f in [-1/2, 1/2]
        float p = 1.5252733804059841e-5f;
        p = p * f + 1.5403530393381606e-4f;
        p = p * f + 1.3333558146428443e-3f;
        p = p * f + 9.6181291076284772e-3f;
        p = p * f + 5.5504108664821580e-2f;
        p = p * f + 2.4022650695910071e-1f;
        p = p * f + 6.9314718055994531e-1f;
        p = p * f + 1.0f;
        const int32_t bits = (static_cast<int32_t>(fl) + 127) << 23;
        float s;
        std::memcpy(&s, &bits, 4);
        return p * s;
    }
}
