// An X11 window for the tests that draw, and a look at what is in it.
#pragma once
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#undef None
#undef Status
#undef Bool
#undef Success

#include <filesystem>
#include <fstream>
#include <string>

namespace
{
    Display* g_display;

    Window OpenWindow(int width, int height)
    {
        const Window window = XCreateSimpleWindow(g_display, DefaultRootWindow(g_display), 0, 0, static_cast<unsigned>(width), static_cast<unsigned>(height), 0, 0, 0);
        XMapWindow(g_display, window);
        XSync(g_display, False);
        return window;
    }

    struct Picture
    {
        int width{}, height{};
        std::string rgb;
        // How many pixels are close to a colour, within a rectangle
        int Count(int r, int g, int b, int x0, int y0, int x1, int y1) const
        {
            int n = 0;
            for (int y = std::max(0, y0); y < std::min(height, y1); ++y)
            {
                for (int x = std::max(0, x0); x < std::min(width, x1); ++x)
                {
                    const auto* p = reinterpret_cast<const unsigned char*>(rgb.data()) + 3 * (y * width + x);
                    n += std::abs(p[0] - r) < 40 && std::abs(p[1] - g) < 40 && std::abs(p[2] - b) < 40;
                }
            }
            return n;
        }
        int Lit() const
        {
            int n = 0;
            for (size_t i = 0; i + 2 < rgb.size(); i += 3)
            {
                n += static_cast<unsigned char>(rgb[i]) > 90;
            }
            return n;
        }
    };

    Picture Grab(Window window, const std::filesystem::path& file)
    {
        XWindowAttributes a{};
        XGetWindowAttributes(g_display, window, &a);
        XImage* image = XGetImage(g_display, window, 0, 0, static_cast<unsigned>(a.width), static_cast<unsigned>(a.height), AllPlanes, ZPixmap);
        Picture out{a.width, a.height, {}};
        for (int y = 0; y < a.height; ++y)
        {
            for (int x = 0; x < a.width; ++x)
            {
                const unsigned long p = XGetPixel(image, x, y);
                out.rgb.push_back(static_cast<char>((p >> 16) & 0xff));
                out.rgb.push_back(static_cast<char>((p >> 8) & 0xff));
                out.rgb.push_back(static_cast<char>(p & 0xff));
            }
        }
        XDestroyImage(image);
        std::ofstream{file, std::ios::binary} << "P6 " << out.width << " " << out.height << " 255\n" << out.rgb;
        return out;
    }
}
