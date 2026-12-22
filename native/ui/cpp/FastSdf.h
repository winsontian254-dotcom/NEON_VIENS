#pragma once
// Signed distance field of one glyph from its anti-aliased bitmap: Felzenszwalb and Huttenlocher's exact distance transform with the
// partly covered pixels as sub-pixel hints. stbtt_GetGlyphSDF measures every pixel against every outline segment, about 1.5 ms a glyph;
// this takes about 0.1 ms, which is the difference between a stutter and none when a menu shows glyphs for the first time.
#include <algorithm>
#include <cmath>
#include <vector>

namespace neonveins
{
    inline void Edt1d(const float* f, int n, int stride, float* out, int* v, float* z)
    {
        constexpr float Far = 1e20f;
        int k = 0;
        v[0] = 0; z[0] = -Far; z[1] = Far;
        for (int q = 1; q < n; ++q)
        {
            float s;
            do
            {
                const int r = v[k];
                s = ((f[q] + float(q) * float(q)) - (f[r] + float(r) * float(r))) / float(2 * (q - r));
            } while (s <= z[k] && --k > -1);
            ++k;
            v[k] = q; z[k] = s; z[k + 1] = Far;
        }
        k = 0;
        for (int q = 0; q < n; ++q)
        {
            while (z[k + 1] < float(q)) ++k;
            const float d = float(q - v[k]);
            out[q * stride] = d * d + f[v[k]];
        }
    }

    inline void Edt2d(std::vector<float>& grid, int w, int h, std::vector<float>& line, std::vector<int>& v, std::vector<float>& z)
    {
        for (int x = 0; x < w; ++x)
        {
            for (int y = 0; y < h; ++y) line[y] = grid[size_t(y) * w + x];
            Edt1d(line.data(), h, w, grid.data() + x, v.data(), z.data());
        }
        for (int y = 0; y < h; ++y)
        {
            std::copy_n(grid.data() + size_t(y) * w, w, line.data());
            Edt1d(line.data(), w, 1, grid.data() + size_t(y) * w, v.data(), z.data());
        }
    }

    // out (w x h, with a border of `padding` round the glyph's bitmap box) = edge - distance * perPixel; positive distances are outside
    inline void GlyphSdf(const stbtt_fontinfo* font, float scale, int glyph, int padding, int edge, float perPixel, unsigned char* out, int w, int h, int stride)
    {
        const int gw = w - 2 * padding, gh = h - 2 * padding;
        if (gw <= 0 || gh <= 0) return;
        thread_local std::vector<unsigned char> bitmap;
        thread_local std::vector<float> outer, inner, line, z;
        thread_local std::vector<int> v;
        bitmap.assign(size_t(gw) * gh, 0);
        stbtt_MakeGlyphBitmap(font, bitmap.data(), gw, gh, gw, scale, scale, glyph);
        constexpr float Inf = 1e10f;
        outer.assign(size_t(w) * h, Inf);
        inner.assign(size_t(w) * h, 0.f);
        for (int y = 0; y < gh; ++y) for (int x = 0; x < gw; ++x)
        {
            const float a = bitmap[size_t(y) * gw + x] / 255.f;
            if (a <= 0.f) continue;
            const size_t i = size_t(y + padding) * w + x + padding;
            const float d = 0.5f - a;
            outer[i] = a >= 1.f ? 0.f : d > 0.f ? d * d : 0.f;
            inner[i] = a >= 1.f ? Inf : d < 0.f ? d * d : 0.f;
        }
        const int n = std::max(w, h);
        line.resize(n); z.resize(n + 1); v.resize(n);
        Edt2d(outer, w, h, line, v, z);
        Edt2d(inner, w, h, line, v, z);
        for (int y = 0; y < h; ++y) for (int x = 0; x < w; ++x)
        {
            const size_t i = size_t(y) * w + x;
            const float d = std::sqrt(outer[i]) - std::sqrt(inner[i]);
            out[size_t(y) * stride + x] = static_cast<unsigned char>(std::clamp(float(edge) - d * perPixel + 0.5f, 0.f, 255.f));
        }
    }
}
