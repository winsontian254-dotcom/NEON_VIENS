// Zero-latency partitioned convolution for impulse responses of a few seconds.
//
// The response is cut into three stretches: the first 2048 samples in blocks of 128 (one transform per quantum, no
// latency), up to 16384 in blocks of 1024, the rest in blocks of 8192. A stretch with block size N starts 2 N samples
// into the response, so its results are needed one whole block after its input is complete; the work of that block is
// spread over the quanta in between. For a 2.6 s response this costs about 1/20 of a plain partitioned convolution.
#pragma once

#include "Common.h"
#include "Fft.h"

#include <vector>

namespace nva
{
    class ConvolverEngine final : public RefCounted
    {
    public:
        // `response` has 1 or 2 channels. With `normalize`, the level is scaled as the WebAudio specification says.
        // `phase` staggers the block boundaries of several engines so that their transforms do not coincide.
        ConvolverEngine(const float* const* response, int channels, int length, float responseRate, bool normalize, int phase);

        // One quantum; the output is always stereo. Null input means silence, right may equal left (mono). Returns false when the output is silent (and was not written).
        bool process(const float* left, const float* right, float* outLeft, float* outRight);

        // True when everything that went in has come out.
        bool idle() const { return m_silentQuanta >= m_tailQuanta; }
        void reset();

        static float normalizationScale(const float* const* response, int channels, int length, float responseRate);

    private:
        struct Spectrum
        {
            float *re, *im;
        };
        struct Stage
        {
            int blockQuanta{1};           // block size in quanta
            int block{kQuantum};          // block size in samples
            int parts{0};
            int bins{0}, stride{0};
            const RealFft* fft{nullptr};
            std::vector<Spectrum> h[2];   // response spectra per channel
            std::vector<Spectrum> x[2];   // input spectra, a ring
            std::vector<uint8_t> slotSilent, slotStereo;
            int head{0};                  // slot of the newest input block
            // the last blocks of input: two complete ones and the one being filled
            AlignedArray<float> input[2];
            bool inputSilent[3]{true, true, true}, inputStereo[3]{false, false, false};
            int fill{0};                  // which third is being filled
            int step{0};                  // quantum within the block
            int done{0};                  // partition products computed in this interval
            bool working{false};
            Spectrum sum[2]{};
            AlignedArray<float> output[2];     // what is being played
            AlignedArray<float> pending[2];    // what is being computed (2 blocks: overlap-save)
            bool outputSilent{true};
            AlignedArray<float> store;    // all spectra live here
        };

        void addStage(const float* const* response, int channels, int length, int offset, int parts, int blockQuanta, float scale, int phase);
        void runDirect(Stage& s, const float* const* in, bool stereo, float* const* out);
        void runSpread(Stage& s, const float* const* in, bool stereo, float* const* out);
        void feed(Stage& s, const float* const* in, bool stereo, int quantum);
        void transformInput(Stage& s, int channel);
        void multiply(Stage& s, int from, int to);
        void backToTime(Stage& s, int channel);
        bool anySlotSounds(const Stage& s) const;

        int m_responseChannels;
        std::vector<Stage> m_stages;
        AlignedArray<float> m_work;
        int m_silentQuanta, m_tailQuanta;
    };
}
