// The node types the game uses.
#pragma once

#include "Convolver.h"
#include "Graph.h"
#include "PeriodicWave.h"

namespace nva
{
    // Sample data of an AudioBuffer. The memory belongs to a subclass (in the binding: JavaScript ArrayBuffers).
    class SampleBuffer : public RefCounted
    {
    public:
        int channels{0};
        int length{0};
        float sampleRate{0};
        const float* data[kMaxChannels]{};
    };

    class CurveData final : public RefCounted
    {
    public:
        CurveData(const float* v, int n) : values(static_cast<size_t>(n)), size{n}
        {
            std::memcpy(values.data(), v, sizeof(float) * static_cast<size_t>(n));
        }
        AlignedArray<float> values;
        int size;
    };

    class DestinationNode final : public Node
    {
    public:
        explicit DestinationNode(Context& ctx) : Node{ctx} {}

    protected:
        void process() override;
        bool tailDone() const override { return false; }
    };

    class GainNode final : public Node
    {
    public:
        explicit GainNode(Context& ctx);
        Param gain;

    protected:
        void process() override;
    };

    class OscillatorNode final : public SourceNode
    {
    public:
        explicit OscillatorNode(Context& ctx);
        void setType(WaveType type);
        Param frequency, detune;

    protected:
        void process() override;
        void configure(Command& c) override;

    private:
        void renderConstant(float* out, int n, float hz);
        void renderVarying(float* out, int n, const float* hz);
        const PeriodicWave* m_wave;
        double m_phase{0};   // position in the table
    };

    class BufferSourceNode final : public SourceNode
    {
    public:
        explicit BufferSourceNode(Context& ctx);
        ~BufferSourceNode() override;
        void setBuffer(SampleBuffer* buffer);             // takes its own reference
        void setLoop(bool loop, double start, double end);
        Param playbackRate, detune;

    protected:
        void process() override;
        void configure(Command& c) override;
        void onStart(double offset, double duration) override;

    private:
        void locate();
        SampleBuffer* m_buffer{nullptr};
        bool m_loop{false};
        double m_loopStart{0}, m_loopEnd{0};              // seconds
        double m_grainOffset{0}, m_grainDuration{-1};
        double m_from{0}, m_to{0};                        // frames
        double m_position{0}, m_played{0};
    };

    enum class FilterType : int
    {
        Lowpass,
        Highpass,
        Bandpass,
        Lowshelf,
        Highshelf,
        Peaking,
        Notch,
        Allpass
    };

    struct BiquadCoefficients
    {
        double b0, b1, b2, a1, a2;
    };
    // `frequency` is relative to the Nyquist frequency.
    BiquadCoefficients biquadCoefficients(FilterType type, double frequency, double q, double gainDb);

    class BiquadFilterNode final : public Node
    {
    public:
        explicit BiquadFilterNode(Context& ctx);
        void setType(FilterType type);
        Param frequency, detune, Q, gain;

    protected:
        void process() override;
        bool tailDone() const override { return m_quiet; }
        void onDormant() override;
        void configure(Command& c) override;

    private:
        struct State
        {
            double x1{0}, x2{0}, y1{0}, y2{0};
        };
        FilterType m_type{FilterType::Lowpass};
        State m_state[kMaxChannels];
        int m_stateChannels{1};
        bool m_quiet{true};
        bool m_dirty{true};
        float m_last[4]{};
        BiquadCoefficients m_c{};
    };

    class WaveShaperNode final : public Node
    {
    public:
        explicit WaveShaperNode(Context& ctx) : Node{ctx} {}
        ~WaveShaperNode() override;
        void setCurve(const float* values, int count);

    protected:
        void process() override;
        bool tailDone() const override { return m_zero == 0.0f; }
        void configure(Command& c) override;

    private:
        CurveData* m_curve{nullptr};
        float m_zero{0};   // what silence turns into
    };

    class StereoPannerNode final : public Node
    {
    public:
        explicit StereoPannerNode(Context& ctx);
        Param pan;

    protected:
        void process() override;

    private:
        float m_lastPan{2}, m_left{0}, m_right{0};
        int m_lastChannels{0};
    };

    class DelayNode final : public Node
    {
    public:
        DelayNode(Context& ctx, double maxDelay);
        Param delayTime;

    protected:
        void process() override;
        bool tailDone() const override { return m_silentFrames >= static_cast<int64_t>(m_length); }

    private:
        const double m_maxDelay;
        const int m_length;
        AlignedArray<float> m_ring[kMaxChannels];
        int m_write{0};
        int64_t m_silentFrames;
        bool m_stereo{false};
    };

    class ConvolverNode final : public Node
    {
    public:
        explicit ConvolverNode(Context& ctx) : Node{ctx} {}
        ~ConvolverNode() override;
        // Builds the partitioned response right away (control thread). Null removes it.
        void setResponse(const SampleBuffer* buffer, bool normalize);

    protected:
        void process() override;
        bool tailDone() const override { return !m_engine || m_engine->idle(); }
        void onDormant() override;
        void configure(Command& c) override;

    private:
        ConvolverEngine* m_engine{nullptr};
    };

    class DynamicsCompressorNode final : public Node
    {
    public:
        explicit DynamicsCompressorNode(Context& ctx);
        Param threshold, knee, ratio, attack, release;
        float reduction() const { return m_reduction.load(std::memory_order_relaxed); }

    protected:
        void process() override;
        bool tailDone() const override { return m_silentFrames > m_tailFrames; }

    private:
        static constexpr int kDelaySize = 1024;
        float kneeCurve(float x, float k) const;
        float saturate(float x, float k) const;
        float kAtSlope(float slope) const;
        void updateCurve(float db, float knee, float ratio);
        void settle(int64_t frames, float attackFrames, const float* releaseCurve, float quietRate);
        float gainRate(float desired, float attackFrames, const float* releaseCurve);

        AlignedArray<float> m_delay[kMaxChannels];
        int m_read{0}, m_write{0};
        float m_detector{0}, m_gain{1}, m_metering{1}, m_maxAttackDiff{-1};
        float m_meterK;
        float m_dbThreshold{-1}, m_dbKnee{-1}, m_ratio{-1}, m_slope{-1}, m_linThreshold{-1}, m_kneeEnd{-1}, m_dbKneeEnd{-1}, m_dbYKneeEnd{-1}, m_k{-1}, m_makeUp{1};
        int64_t m_silentFrames{0};
        const int64_t m_tailFrames, m_born;
        bool m_started{false};
        std::atomic<float> m_reduction{0};
    };
}
