// Sound output of the device. The core renders in quanta of 128 frames; a device asks for any number of frames.
#pragma once

#include <memory>

namespace nva
{
    // Implemented by the player; called on the device's audio thread. Must not allocate, lock or block.
    class OutputCallback
    {
    public:
        virtual ~OutputCallback() = default;
        virtual void onRender(float* interleavedStereo, int frames) = 0;
    };

    class Output
    {
    public:
        virtual ~Output() = default;
        virtual const char* name() const = 0;
        virtual float sampleRate() const = 0;
        virtual double latency() const { return 0; }      // seconds, an estimate
        virtual bool start(OutputCallback& callback) = 0;  // also after stop()
        virtual void stop() = 0;                           // returns when the callback is no longer running
        virtual bool lost() const { return false; }        // the device went away (headphones unplugged ...)

        // The device's output at its own sample rate, or at `sampleRate` if that is not 0. Null if there is none.
        static std::unique_ptr<Output> openDevice(float sampleRate);
        // Renders in real time and throws the result away. Keeps the game's clock running without a sound device.
        static std::unique_ptr<Output> openNull(float sampleRate);
    };
}
