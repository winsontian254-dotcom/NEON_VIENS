// The times bgfx measured for the frame that was just drawn, for the speed report. Render thread, right after View::RenderFrame.
#pragma once
#include "HostServices.h"

#include <bgfx/bgfx.h>

namespace nv
{
    inline void AddFrameStats(HostServices& host)
    {
        if (bgfx::getInternalData()->caps == nullptr) // bgfx starts with the first frame that is really drawn
        {
            return;
        }
        const bgfx::Stats& s = *bgfx::getStats();
        const auto ms = [](int64_t from, int64_t to, int64_t perSecond) { return perSecond > 0 && to > from ? 1000.0 * static_cast<double>(to - from) / static_cast<double>(perSecond) : 0; };
        const double gpu = ms(s.gpuTimeBegin, s.gpuTimeEnd, s.gpuTimerFreq); // 0 when the driver has no timer; some report nonsense now and then
        host.AddFrame(ms(s.cpuTimeBegin, s.cpuTimeEnd, s.cpuTimerFreq), gpu < 5000 ? gpu : 0, s.numDraw);
    }
}
