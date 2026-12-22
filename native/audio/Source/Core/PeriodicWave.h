// Band-limited wave tables for the four basic oscillator shapes.
// Algorithm after Chromium's PeriodicWaveHandler (BSD-3-Clause, see THIRD_PARTY.md): three tables per octave, each with
// the partials removed that would alias, normalised by the peak of the fullest table.
#pragma once

#include "Common.h"

#include <vector>

namespace nva
{
    enum class WaveType : int
    {
        Sine = 0,
        Square = 1,
        Sawtooth = 2,
        Triangle = 3
    };

    class PeriodicWave
    {
    public:
        PeriodicWave(float sampleRate, WaveType type);

        int size() const { return m_size; }
        int mask() const { return m_size - 1; }
        int ranges() const { return m_ranges; }
        float rateScale() const { return m_rateScale; }              // table steps per sample for 1 Hz
        float lowestFrequency() const { return m_lowest; }
        bool isSine() const { return m_type == WaveType::Sine; }
        const float* table(int range) const { return m_data.data() + static_cast<size_t>(range) * m_stride; }

        // Shared, immutable, never freed. Control thread only.
        static const PeriodicWave* get(float sampleRate, WaveType type);

    private:
        WaveType m_type;
        int m_size, m_ranges;
        size_t m_stride;
        float m_lowest, m_rateScale;
        AlignedArray<float> m_data;   // every table has one guard sample at the end
    };
}
