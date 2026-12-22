// Android output: AAudio (Android 8.0 and later), looked up at run time so that the library also loads on Android 7,
// where OpenSL ES takes over.
#if defined(__ANDROID__)

#include "Output.h"

#include <SLES/OpenSLES.h>
#include <SLES/OpenSLES_Android.h>
#include <android/log.h>
#include <dlfcn.h>

#include <algorithm>
#include <atomic>
#include <cstdint>
#include <vector>

#define NVA_LOG(...) __android_log_print(ANDROID_LOG_INFO, "NeonAudio", __VA_ARGS__)

namespace nva
{
    namespace
    {
        // ------------------------------------------------------------ AAudio
        // Declared here instead of including <aaudio/AAudio.h>, whose functions are marked unavailable below API 26.
        // The values are part of Android's stable ABI.
        struct AAudioStream;
        struct AAudioStreamBuilder;
        using Result = int32_t;
        using DataCallback = int32_t (*)(AAudioStream*, void*, void*, int32_t);
        using ErrorCallback = void (*)(AAudioStream*, void*, Result);

        constexpr Result kOk = 0;
        constexpr int32_t kDirectionOutput = 0, kFormatFloat = 2, kSharingShared = 1, kPerformanceLowLatency = 12, kUsageGame = 14, kContentMusic = 2;
        constexpr int32_t kCallbackContinue = 0, kStateStopping = 9;

        struct Api
        {
            Result (*createStreamBuilder)(AAudioStreamBuilder**){};
            void (*setDirection)(AAudioStreamBuilder*, int32_t){};
            void (*setFormat)(AAudioStreamBuilder*, int32_t){};
            void (*setChannelCount)(AAudioStreamBuilder*, int32_t){};
            void (*setSampleRate)(AAudioStreamBuilder*, int32_t){};
            void (*setSharingMode)(AAudioStreamBuilder*, int32_t){};
            void (*setPerformanceMode)(AAudioStreamBuilder*, int32_t){};
            void (*setUsage)(AAudioStreamBuilder*, int32_t){};         // API 28
            void (*setContentType)(AAudioStreamBuilder*, int32_t){};   // API 28
            void (*setDataCallback)(AAudioStreamBuilder*, DataCallback, void*){};
            void (*setErrorCallback)(AAudioStreamBuilder*, ErrorCallback, void*){};
            Result (*openStream)(AAudioStreamBuilder*, AAudioStream**){};
            Result (*deleteBuilder)(AAudioStreamBuilder*){};
            Result (*requestStart)(AAudioStream*){};
            Result (*requestStop)(AAudioStream*){};
            Result (*close)(AAudioStream*){};
            Result (*waitForStateChange)(AAudioStream*, int32_t, int32_t*, int64_t){};
            int32_t (*getSampleRate)(AAudioStream*){};
            int32_t (*getChannelCount)(AAudioStream*){};
            int32_t (*getFormat)(AAudioStream*){};
            int32_t (*getFramesPerBurst)(AAudioStream*){};
            int32_t (*getBufferSizeInFrames)(AAudioStream*){};
            int32_t (*getBufferCapacityInFrames)(AAudioStream*){};
            Result (*setBufferSizeInFrames)(AAudioStream*, int32_t){};
            int32_t (*getXRunCount)(AAudioStream*){};
            bool usable{false};

            static const Api& get()
            {
                static const Api api = [] {
                    Api a;
                    void* lib = dlopen("libaaudio.so", RTLD_NOW);
                    if (!lib)
                    {
                        return a;
                    }
                    bool all = true;
                    auto load = [&](auto& f, const char* name, bool required = true) {
                        f = reinterpret_cast<std::remove_reference_t<decltype(f)>>(dlsym(lib, name));
                        all = all && (f || !required);
                    };
                    load(a.createStreamBuilder, "AAudio_createStreamBuilder");
                    load(a.setDirection, "AAudioStreamBuilder_setDirection");
                    load(a.setFormat, "AAudioStreamBuilder_setFormat");
                    load(a.setChannelCount, "AAudioStreamBuilder_setChannelCount");
                    load(a.setSampleRate, "AAudioStreamBuilder_setSampleRate");
                    load(a.setSharingMode, "AAudioStreamBuilder_setSharingMode");
                    load(a.setPerformanceMode, "AAudioStreamBuilder_setPerformanceMode");
                    load(a.setUsage, "AAudioStreamBuilder_setUsage", false);
                    load(a.setContentType, "AAudioStreamBuilder_setContentType", false);
                    load(a.setDataCallback, "AAudioStreamBuilder_setDataCallback");
                    load(a.setErrorCallback, "AAudioStreamBuilder_setErrorCallback");
                    load(a.openStream, "AAudioStreamBuilder_openStream");
                    load(a.deleteBuilder, "AAudioStreamBuilder_delete");
                    load(a.requestStart, "AAudioStream_requestStart");
                    load(a.requestStop, "AAudioStream_requestStop");
                    load(a.close, "AAudioStream_close");
                    load(a.waitForStateChange, "AAudioStream_waitForStateChange");
                    load(a.getSampleRate, "AAudioStream_getSampleRate");
                    load(a.getChannelCount, "AAudioStream_getChannelCount");
                    load(a.getFormat, "AAudioStream_getFormat");
                    load(a.getFramesPerBurst, "AAudioStream_getFramesPerBurst");
                    load(a.getBufferSizeInFrames, "AAudioStream_getBufferSizeInFrames");
                    load(a.getBufferCapacityInFrames, "AAudioStream_getBufferCapacityInFrames");
                    load(a.setBufferSizeInFrames, "AAudioStream_setBufferSizeInFrames");
                    load(a.getXRunCount, "AAudioStream_getXRunCount");
                    a.usable = all;
                    return a;
                }();
                return api;
            }
        };

        class AAudioOutput final : public Output
        {
        public:
            ~AAudioOutput() override
            {
                if (m_stream)
                {
                    stop();
                    m_api.close(m_stream);
                }
            }

            bool open(float sampleRate)
            {
                if (!m_api.usable)
                {
                    return false;
                }
                AAudioStreamBuilder* b = nullptr;
                if (m_api.createStreamBuilder(&b) != kOk)
                {
                    return false;
                }
                m_api.setDirection(b, kDirectionOutput);
                m_api.setFormat(b, kFormatFloat);
                m_api.setChannelCount(b, 2);
                m_api.setSharingMode(b, kSharingShared);
                m_api.setPerformanceMode(b, kPerformanceLowLatency);
                if (sampleRate > 0)
                {
                    m_api.setSampleRate(b, static_cast<int32_t>(sampleRate));
                }
                if (m_api.setUsage && m_api.setContentType)
                {
                    m_api.setUsage(b, kUsageGame);
                    m_api.setContentType(b, kContentMusic);
                }
                m_api.setDataCallback(b, [](AAudioStream* s, void* self, void* data, int32_t frames) { return static_cast<AAudioOutput*>(self)->render(s, static_cast<float*>(data), frames); }, this);
                m_api.setErrorCallback(b, [](AAudioStream*, void* self, Result) { static_cast<AAudioOutput*>(self)->m_lost = true; }, this);
                const Result r = m_api.openStream(b, &m_stream);
                m_api.deleteBuilder(b);
                if (r != kOk || !m_stream)
                {
                    m_stream = nullptr;
                    NVA_LOG("AAudio: openStream failed (%d)", r);
                    return false;
                }
                if (m_api.getChannelCount(m_stream) != 2 || m_api.getFormat(m_stream) != kFormatFloat)
                {
                    NVA_LOG("AAudio: the device refused stereo float");
                    m_api.close(m_stream);
                    m_stream = nullptr;
                    return false;
                }
                m_rate = static_cast<float>(m_api.getSampleRate(m_stream));
                m_burst = std::max(1, m_api.getFramesPerBurst(m_stream));
                // A 3D game shares the CPU with us: begin with about 20 ms, and grow when the device reports gaps.
                const int wanted = std::max(m_burst * 2, static_cast<int>(m_rate * 0.02f) / m_burst * m_burst);
                m_api.setBufferSizeInFrames(m_stream, wanted);
                NVA_LOG("AAudio: %d Hz, burst %d, buffer %d of %d frames", static_cast<int>(m_rate), m_burst, m_api.getBufferSizeInFrames(m_stream), m_api.getBufferCapacityInFrames(m_stream));
                return true;
            }

            const char* name() const override { return "AAudio"; }
            float sampleRate() const override { return m_rate; }
            double latency() const override { return m_stream ? m_api.getBufferSizeInFrames(m_stream) / static_cast<double>(m_rate) : 0; }
            bool lost() const override { return m_lost; }

            bool start(OutputCallback& callback) override
            {
                m_callback.store(&callback, std::memory_order_release);
                return m_api.requestStart(m_stream) == kOk;
            }

            void stop() override
            {
                m_api.requestStop(m_stream);
                int32_t state = kStateStopping;
                m_api.waitForStateChange(m_stream, kStateStopping, &state, 200 * 1000000ll);
                m_callback.store(nullptr, std::memory_order_release);
            }

        private:
            int32_t render(AAudioStream* s, float* data, int32_t frames)
            {
                if (OutputCallback* c = m_callback.load(std::memory_order_acquire))
                {
                    c->onRender(data, frames);
                }
                else
                {
                    std::fill(data, data + frames * 2, 0.0f);
                }
                const int32_t gaps = m_api.getXRunCount(s);
                if (gaps > m_gaps)
                {
                    m_gaps = gaps;
                    m_api.setBufferSizeInFrames(s, m_api.getBufferSizeInFrames(s) + m_burst);   // clamped to the capacity
                }
                return kCallbackContinue;
            }

            const Api& m_api{Api::get()};
            AAudioStream* m_stream{nullptr};
            std::atomic<OutputCallback*> m_callback{nullptr};
            std::atomic<bool> m_lost{false};
            float m_rate{48000};
            int m_burst{192};
            int32_t m_gaps{0};
        };

        // ------------------------------------------------------------ OpenSL ES (Android 7)
        class OpenSLOutput final : public Output
        {
        public:
            ~OpenSLOutput() override
            {
                stop();
                for (SLObjectItf* o : {&m_player, &m_mix, &m_engineObject})
                {
                    if (*o)
                    {
                        (**o)->Destroy(*o);
                        *o = nullptr;
                    }
                }
            }

            bool open(float sampleRate)
            {
                m_rate = sampleRate > 0 ? sampleRate : 48000.0f;
                SLEngineItf engine = nullptr;
                if (slCreateEngine(&m_engineObject, 0, nullptr, 0, nullptr, nullptr) != SL_RESULT_SUCCESS || (*m_engineObject)->Realize(m_engineObject, SL_BOOLEAN_FALSE) != SL_RESULT_SUCCESS || (*m_engineObject)->GetInterface(m_engineObject, SL_IID_ENGINE, &engine) != SL_RESULT_SUCCESS)
                {
                    return false;
                }
                if ((*engine)->CreateOutputMix(engine, &m_mix, 0, nullptr, nullptr) != SL_RESULT_SUCCESS || (*m_mix)->Realize(m_mix, SL_BOOLEAN_FALSE) != SL_RESULT_SUCCESS)
                {
                    return false;
                }
                SLDataLocator_AndroidSimpleBufferQueue queue{SL_DATALOCATOR_ANDROIDSIMPLEBUFFERQUEUE, kBuffers};
                SLDataFormat_PCM format{SL_DATAFORMAT_PCM, 2, static_cast<SLuint32>(m_rate * 1000), SL_PCMSAMPLEFORMAT_FIXED_16, SL_PCMSAMPLEFORMAT_FIXED_16, SL_SPEAKER_FRONT_LEFT | SL_SPEAKER_FRONT_RIGHT, SL_BYTEORDER_LITTLEENDIAN};
                SLDataSource source{&queue, &format};
                SLDataLocator_OutputMix out{SL_DATALOCATOR_OUTPUTMIX, m_mix};
                SLDataSink sink{&out, nullptr};
                const SLInterfaceID ids[] = {SL_IID_ANDROIDSIMPLEBUFFERQUEUE};
                const SLboolean needed[] = {SL_BOOLEAN_TRUE};
                if ((*engine)->CreateAudioPlayer(engine, &m_player, &source, &sink, 1, ids, needed) != SL_RESULT_SUCCESS || (*m_player)->Realize(m_player, SL_BOOLEAN_FALSE) != SL_RESULT_SUCCESS)
                {
                    return false;
                }
                if ((*m_player)->GetInterface(m_player, SL_IID_PLAY, &m_play) != SL_RESULT_SUCCESS || (*m_player)->GetInterface(m_player, SL_IID_ANDROIDSIMPLEBUFFERQUEUE, &m_queue) != SL_RESULT_SUCCESS)
                {
                    return false;
                }
                (*m_queue)->RegisterCallback(m_queue, [](SLAndroidSimpleBufferQueueItf, void* self) { static_cast<OpenSLOutput*>(self)->refill(); }, this);
                m_pcm.resize(static_cast<size_t>(kFrames) * 2 * kBuffers);
                m_float.resize(static_cast<size_t>(kFrames) * 2);
                NVA_LOG("OpenSL ES: %d Hz", static_cast<int>(m_rate));
                return true;
            }

            const char* name() const override { return "OpenSL ES"; }
            float sampleRate() const override { return m_rate; }
            double latency() const override { return kFrames * kBuffers / static_cast<double>(m_rate); }

            bool start(OutputCallback& callback) override
            {
                m_callback.store(&callback, std::memory_order_release);
                (*m_queue)->Clear(m_queue);
                for (int i = 0; i < kBuffers; i++)
                {
                    refill();
                }
                return (*m_play)->SetPlayState(m_play, SL_PLAYSTATE_PLAYING) == SL_RESULT_SUCCESS;
            }

            void stop() override
            {
                if (m_play)
                {
                    (*m_play)->SetPlayState(m_play, SL_PLAYSTATE_STOPPED);
                }
                if (m_queue)
                {
                    (*m_queue)->Clear(m_queue);
                }
                m_callback.store(nullptr, std::memory_order_release);
                while (m_busy.load(std::memory_order_acquire))
                {
                }
            }

        private:
            static constexpr int kBuffers = 4, kFrames = 480;

            void refill()
            {
                m_busy.store(true, std::memory_order_release);
                if (OutputCallback* c = m_callback.load(std::memory_order_acquire))
                {
                    c->onRender(m_float.data(), kFrames);
                    int16_t* pcm = m_pcm.data() + static_cast<size_t>(m_next) * kFrames * 2;
                    for (int i = 0; i < kFrames * 2; i++)
                    {
                        pcm[i] = static_cast<int16_t>(std::min(std::max(m_float[static_cast<size_t>(i)], -1.0f), 1.0f) * 32767.0f);
                    }
                    (*m_queue)->Enqueue(m_queue, pcm, kFrames * 2 * sizeof(int16_t));
                    m_next = (m_next + 1) % kBuffers;
                }
                m_busy.store(false, std::memory_order_release);
            }

            SLObjectItf m_engineObject{nullptr}, m_mix{nullptr}, m_player{nullptr};
            SLPlayItf m_play{nullptr};
            SLAndroidSimpleBufferQueueItf m_queue{nullptr};
            std::vector<int16_t> m_pcm;
            std::vector<float> m_float;
            int m_next{0};
            float m_rate{48000};
            std::atomic<OutputCallback*> m_callback{nullptr};
            std::atomic<bool> m_busy{false};
        };
    }

    std::unique_ptr<Output> Output::openDevice(float sampleRate)
    {
        auto a = std::make_unique<AAudioOutput>();
        if (a->open(sampleRate))
        {
            return a;
        }
        auto s = std::make_unique<OpenSLOutput>();
        if (s->open(sampleRate))
        {
            return s;
        }
        return nullptr;
    }
}
#endif
