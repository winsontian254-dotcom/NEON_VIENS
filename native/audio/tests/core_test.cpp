// Tests of the DSP core without JavaScript: transforms, convolution against the direct sum, parameter curves against
// their formulas, node lifetime, and the promise that the audio thread neither allocates nor locks.
#include "Core/FastMath.h"
#include "Core/Nodes.h"
#include "Output/Player.h"

#include <dlfcn.h>
#include <pthread.h>

#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <random>
#include <thread>
#include <vector>

using namespace nva;

// ---------------------------------------------------------------- watching the audio thread

static thread_local bool t_audio = false;
static std::atomic<int> g_allocations{0}, g_locks{0};

#if defined(__SANITIZE_THREAD__) || defined(__SANITIZE_ADDRESS__) || !defined(__GLIBC__)
#define NVA_WATCH 0
#elif defined(__has_feature)
#if __has_feature(thread_sanitizer) || __has_feature(address_sanitizer)
#define NVA_WATCH 0
#endif
#endif
#ifndef NVA_WATCH
#define NVA_WATCH 1
#endif

#if NVA_WATCH
extern "C" void* __libc_malloc(size_t);
extern "C" void __libc_free(void*);
extern "C" void* malloc(size_t n)
{
    if (t_audio)
    {
        g_allocations++;
    }
    return __libc_malloc(n);
}
extern "C" void free(void* p)
{
    if (t_audio && p)
    {
        g_allocations++;
    }
    __libc_free(p);
}
extern "C" int pthread_mutex_lock(pthread_mutex_t* m)
{
    static auto real = reinterpret_cast<int (*)(pthread_mutex_t*)>(dlsym(RTLD_NEXT, "pthread_mutex_lock"));
    if (t_audio)
    {
        g_locks++;
    }
    return real(m);
}
#endif

static int g_failed = 0;
#define CHECK(cond, ...)                                  \
    do                                                    \
    {                                                     \
        if (!(cond))                                      \
        {                                                 \
            g_failed++;                                   \
            std::printf("FAILED %s:%d  ", __FILE__, __LINE__); \
            std::printf(__VA_ARGS__);                     \
            std::printf("\n");                            \
        }                                                 \
    } while (0)

static void render(Context& c, float* l, float* r)
{
    t_audio = true;
    c.render(l, r);
    t_audio = false;
}

static std::vector<float> run(Context& c, int quanta)
{
    std::vector<float> out(static_cast<size_t>(quanta) * kQuantum);
    std::vector<float> right(out.size());
    for (int q = 0; q < quanta; q++)
    {
        render(c, out.data() + q * kQuantum, right.data() + q * kQuantum);
    }
    return out;
}

struct Samples final : SampleBuffer
{
    std::vector<float> store[2];
    Samples(int ch, int n, float rate)
    {
        channels = ch;
        length = n;
        sampleRate = rate;
        for (int c = 0; c < ch; c++)
        {
            store[c].resize(static_cast<size_t>(n));
            data[c] = store[c].data();
        }
    }
};

static std::mt19937 rng{1};
static float noise() { return std::uniform_real_distribution<float>{-1, 1}(rng); }

// ---------------------------------------------------------------- tests

static void testMath()
{
    double worst = 0;
    for (int i = 0; i <= 10000; i++)
    {
        const double x = kHalfPi * i / 10000;
        worst = std::max({worst, std::fabs(sinQuarter(x) - std::sin(x)), std::fabs(cosQuarter(x) - std::cos(x))});
    }
    CHECK(worst < 1e-12, "sin/cos error %g", worst);
    double wl = 0, we = 0;
    for (int i = 1; i < 20000; i++)
    {
        const float x = 0.01f * static_cast<float>(i);
        wl = std::max(wl, std::fabs(static_cast<double>(fastLog2(x)) - std::log2(static_cast<double>(x))));
        const float y = -20 + 0.002f * static_cast<float>(i);
        we = std::max(we, std::fabs(fastExp2(y) / std::exp2(static_cast<double>(y)) - 1));
    }
    CHECK(wl < 3e-6, "log2 error %g", wl);
    CHECK(we < 1e-6, "exp2 error %g", we);
}

static void testFft()
{
    for (int n = 32; n <= 32768; n *= 2)
    {
        const RealFft& f = RealFft::get(n);
        AlignedArray<float> re(static_cast<size_t>(f.stride())), im(static_cast<size_t>(f.stride())), work(f.workSize()), x(static_cast<size_t>(n)), y(static_cast<size_t>(n));
        for (int i = 0; i < n; i++)
        {
            x[i] = noise();
        }
        f.forward(x.data(), x.data() + n / 2, re.data(), im.data(), work.data());
        double worst = 0;
        for (int k : {0, 1, 3, n / 4, n / 2 - 1, n / 2})
        {
            double a = 0, b = 0;
            for (int i = 0; i < n; i++)
            {
                const double w = 2 * kPi * ((static_cast<int64_t>(k) * i) % n) / n;
                a += x[i] * std::cos(w);
                b -= x[i] * std::sin(w);
            }
            worst = std::max({worst, std::fabs(a - re[k]), std::fabs(b - im[k])});
        }
        CHECK(worst < 1e-5 * n, "fft %d: error %g", n, worst);
        f.inverse(re.data(), im.data(), y.data(), work.data());
        double back = 0;
        for (int i = 0; i < n; i++)
        {
            back = std::max(back, static_cast<double>(std::fabs(x[i] - y[i])));
        }
        CHECK(back < 2e-6, "fft %d: round trip error %g", n, back);
    }
}

static void testConvolver(int irLength, int channels, int phase, bool gaps)
{
    std::vector<float> h[2], x[2];
    const int quanta = 400, n = quanta * kQuantum;
    for (int c = 0; c < 2; c++)
    {
        h[c].resize(static_cast<size_t>(irLength));
        x[c].assign(static_cast<size_t>(n), 0.0f);
        for (int i = 0; i < irLength; i++)
        {
            h[c][static_cast<size_t>(i)] = noise() * std::exp(-3.0f * static_cast<float>(i) / static_cast<float>(irLength));
        }
    }
    // Sparse input, so that the reference can be summed directly. Some of it is stereo.
    struct Hit
    {
        int at;
        float l, r;
    };
    std::vector<Hit> hits;
    std::vector<uint8_t> loud(static_cast<size_t>(quanta), 0), stereo(static_cast<size_t>(quanta), 0);
    for (int k = 0; k < 60; k++)
    {
        const int at = static_cast<int>((noise() * 0.5f + 0.5f) * static_cast<float>(gaps ? n / 4 : n - 1));
        const bool two = (at / kQuantum) % 3 == 0;
        const Hit hit{at, noise(), 0};
        hits.push_back({at, hit.l, two ? noise() : hit.l});
        loud[static_cast<size_t>(at / kQuantum)] = 1;
        stereo[static_cast<size_t>(at / kQuantum)] = two;
    }
    std::vector<double> want[2];
    want[0].assign(static_cast<size_t>(n), 0);
    want[1].assign(static_cast<size_t>(n), 0);
    for (const Hit& t : hits)
    {
        x[0][static_cast<size_t>(t.at)] += t.l;
        x[1][static_cast<size_t>(t.at)] += t.r;
        for (int i = 0; i < irLength && t.at + i < n; i++)
        {
            want[0][static_cast<size_t>(t.at + i)] += static_cast<double>(t.l) * h[0][static_cast<size_t>(i)];
            want[1][static_cast<size_t>(t.at + i)] += static_cast<double>(t.r) * h[channels == 2 ? 1 : 0][static_cast<size_t>(i)];
        }
    }
    const float* ir[2] = {h[0].data(), h[1].data()};
    ConvolverEngine e{ir, channels, irLength, 48000, false, phase};
    double worst = 0;
    alignas(64) float l[kQuantum], r[kQuantum];
    for (int q = 0; q < quanta; q++)
    {
        const size_t at = static_cast<size_t>(q) * kQuantum;
        const bool on = loud[static_cast<size_t>(q)];
        const float *il = on ? x[0].data() + at : nullptr, *ir2 = on ? (stereo[static_cast<size_t>(q)] ? x[1].data() + at : il) : nullptr;
        t_audio = true;
        const bool sounds = e.process(il, ir2, l, r);
        t_audio = false;
        for (size_t i = 0; i < kQuantum; i++)
        {
            worst = std::max({worst, std::fabs((sounds ? l[i] : 0) - want[0][at + i]), std::fabs((sounds ? r[i] : 0) - want[1][at + i])});
        }
    }
    CHECK(worst < 1e-5, "convolver: %d samples, %d channels, phase %d, gaps %d: error %g", irLength, channels, phase, gaps, worst);
}

static void testParameters()
{
    const float sr = 48000;
    Context c{sr};
    auto* k = c.create<BufferSourceNode>();
    auto* ones = new Samples{1, 48000, sr};
    std::fill(ones->store[0].begin(), ones->store[0].end(), 1.0f);
    k->setBuffer(ones);
    k->setLoop(true, 0, 0);
    auto* g = c.create<GainNode>();
    c.connect(*k, *g);
    c.connect(*g, c.destination());
    k->start(0);
    g->gain.setValueAtTime(0.25f, 0.01);
    g->gain.linearRampToValueAtTime(1.0f, 0.02);
    g->gain.exponentialRampToValueAtTime(0.01f, 0.05);
    g->gain.setTargetAtTime(0.5f, 0.06, 0.01);
    g->gain.setValueAtTime(0.3f, 0.09);
    const auto y = run(c, 48000 / 10 / kQuantum);
    double worst = 0;
    int at = 0;
    for (size_t i = 0; i < y.size(); i++)
    {
        const double t = static_cast<double>(i) / sr;
        const double w = t < 0.01 ? 1 : t < 0.02 ? 0.25 + 0.75 * (t - 0.01) / 0.01 : t < 0.05 ? std::pow(0.01, (t - 0.02) / 0.03) : t < 0.06 ? 0.01 : t < 0.09 ? 0.5 + (0.01 - 0.5) * std::exp(-(t - 0.06) / 0.01) : 0.3;
        const double e = std::fabs(y[i] - w);
        if (e > worst)
        {
            worst = e;
            at = static_cast<int>(i);
        }
    }
    CHECK(worst < 2e-5, "parameter curve error %g at sample %d", worst, at);
    ones->unref();
}

static void testSleepingParameter()
{
    // A gain whose input falls silent must still reach the right value on time.
    const float sr = 48000;
    Context c{sr};
    auto* ones = new Samples{1, 480, sr};
    std::fill(ones->store[0].begin(), ones->store[0].end(), 1.0f);
    auto* g = c.create<GainNode>();
    c.connect(*g, c.destination());
    g->gain.setValue(1);
    g->gain.setTargetAtTime(0, 0.1, 0.05);
    for (double t : {0.0, 0.2})
    {
        auto* s = c.create<BufferSourceNode>();
        s->setBuffer(ones);
        c.connect(*s, *g);
        s->start(t);
        c.release(s);
    }
    const auto y = run(c, 80);
    const int i = 9600 + 100;
    const double want = std::exp(-(static_cast<double>(i) / sr - 0.1) / 0.05);
    CHECK(std::fabs(y[static_cast<size_t>(i)] - want) < 1e-4, "gain after sleep: %g, expected %g", y[static_cast<size_t>(i)], want);
    ones->unref();
}

static void testLifetime()
{
    Context c{48000};
    const int before = c.liveNodes();
    auto* bus = c.create<GainNode>();
    c.connect(*bus, c.destination());
    int ended = 0, started = 0;
    alignas(64) float l[kQuantum], r[kQuantum];
    int peak = 0;
    for (int q = 0; q < 4000; q++)
    {
        if (q < 3000 && q % 3 == 0)
        {
            auto* o = c.create<OscillatorNode>();
            auto* f = c.create<BiquadFilterNode>();
            auto* g = c.create<GainNode>();
            auto* d = c.create<DelayNode>(0.01);
            const double t = c.currentTime();
            o->setType(WaveType::Sawtooth);
            f->frequency.setValueAtTime(2000, t);
            f->frequency.exponentialRampToValueAtTime(200, t + 0.05);
            g->gain.setValueAtTime(0.0001f, t);
            g->gain.linearRampToValueAtTime(0.1f, t + 0.003);
            g->gain.exponentialRampToValueAtTime(0.0001f, t + 0.05);
            d->delayTime.setValue(0.005f);
            c.connect(*o, *f);
            c.connect(*f, *g);
            c.connect(*g, *bus);
            c.connect(*g, *d);
            c.connect(*d, *bus);
            o->start(t);
            o->stop(t + 0.06);
            started++;
            for (Node* n : std::initializer_list<Node*>{o, f, g, d})
            {
                c.release(n);
            }
        }
        render(c, l, r);
        for (float v : l)
        {
            CHECK(std::isfinite(v), "not finite");
        }
        c.drain([&ended](SourceNode&) { ended++; });
        peak = std::max(peak, c.activeNodes());
    }
    CHECK(ended == started, "%d of %d sources ended", ended, started);
    CHECK(c.activeNodes() == 1 || c.activeNodes() == 2, "%d nodes still active", c.activeNodes());
    std::printf("lifetime: %d voices, at most %d active nodes, %d left active\n", started, peak, c.activeNodes());
    CHECK(before == 1, "nodes at start: %d", before);
}

// A real-time player with the control thread working against it.
static void testThreads()
{
    Player p;
    Context& c = p.context();
    const auto until = std::chrono::steady_clock::now() + std::chrono::milliseconds{1500};
    int ended = 0, started = 0;
    while (std::chrono::steady_clock::now() < until)
    {
        for (int i = 0; i < 20; i++)
        {
            auto* o = c.create<OscillatorNode>();
            auto* g = c.create<GainNode>();
            c.connect(*o, *g);
            c.connect(*g, c.destination());
            const double t = c.currentTime();
            g->gain.setValueAtTime(0.01f, t);
            g->gain.exponentialRampToValueAtTime(0.0001f, t + 0.02);
            o->start(t);
            o->stop(t + 0.02);
            started++;
            c.release(o);
            c.release(g);
        }
        c.drain([&ended](SourceNode&) { ended++; });
        std::this_thread::sleep_for(std::chrono::milliseconds{3});
    }
    std::this_thread::sleep_for(std::chrono::milliseconds{200});
    c.drain([&ended](SourceNode&) { ended++; });
    CHECK(ended == started, "threads: %d of %d sources ended", ended, started);
    CHECK(c.currentTime() > 1.2, "threads: the clock stands at %g", c.currentTime());
    p.suspend();
    const double t = c.currentTime();
    std::this_thread::sleep_for(std::chrono::milliseconds{50});
    CHECK(c.currentTime() == t, "the clock runs while suspended");
    p.resume();
    std::this_thread::sleep_for(std::chrono::milliseconds{50});
    CHECK(c.currentTime() > t, "the clock stands after resume");
}

// Random changes to a running graph: loops, modulation, half-built and half-dropped voices, contexts that end in the
// middle of it. Finds nothing by itself; it is there for the sanitizers and for checks on the output.
static void testFuzz(int seed, bool threaded)
{
    std::mt19937 r{static_cast<unsigned>(seed)};
    auto pick = [&r](int n) { return static_cast<int>(r() % static_cast<unsigned>(n)); };
    std::unique_ptr<Player> player;
    std::unique_ptr<Context> own;
    if (threaded)
    {
        player = std::make_unique<Player>();
    }
    else
    {
        own = std::make_unique<Context>(48000.0f);
    }
    Context& c = threaded ? player->context() : *own;
    auto* noiseBuffer = new Samples{2, 9000, 44100};
    for (auto& ch : noiseBuffer->store)
    {
        for (float& v : ch)
        {
            v = noise() * 0.1f;
        }
    }
    struct Item
    {
        Node* node;
        SourceNode* source;
        std::vector<Param*> params;
    };
    std::vector<Item> items;
    alignas(64) float l[kQuantum], rr[kQuantum];
    int bad = 0;
    for (int step = 0; step < 6000; step++)
    {
        const int what = pick(20);
        if (what < 5 || items.size() < 4)
        {
            Item it{nullptr, nullptr, {}};
            switch (pick(10))
            {
                case 0: { auto* n = c.create<GainNode>(); it = {n, nullptr, {&n->gain}}; break; }
                case 1:
                case 2: { auto* n = c.create<OscillatorNode>(); n->setType(static_cast<WaveType>(pick(4))); it = {n, n, {&n->frequency, &n->detune}}; break; }
                case 3: { auto* n = c.create<BufferSourceNode>(); n->setBuffer(noiseBuffer); n->setLoop(pick(2) == 0, 0.01, 0.1); it = {n, n, {&n->playbackRate}}; break; }
                case 4: { auto* n = c.create<BiquadFilterNode>(); n->setType(static_cast<FilterType>(pick(8))); it = {n, nullptr, {&n->frequency, &n->Q, &n->gain, &n->detune}}; break; }
                case 5: { auto* n = c.create<DelayNode>(0.3); it = {n, nullptr, {&n->delayTime}}; break; }
                case 6: { auto* n = c.create<StereoPannerNode>(); it = {n, nullptr, {&n->pan}}; break; }
                case 7: { auto* n = c.create<WaveShaperNode>(); const float k[3] = {-1, pick(2) * 0.1f, 1}; n->setCurve(k, 3); it = {n, nullptr, {}}; break; }
                case 8: { auto* n = c.create<DynamicsCompressorNode>(); it = {n, nullptr, {&n->threshold, &n->ratio}}; break; }
                default: { auto* n = c.create<ConvolverNode>(); n->setResponse(noiseBuffer, pick(2) == 0); it = {n, nullptr, {}}; break; }
            }
            items.push_back(std::move(it));
        }
        else
        {
            Item& a = items[static_cast<size_t>(pick(static_cast<int>(items.size())))];
            Item& b = items[static_cast<size_t>(pick(static_cast<int>(items.size())))];
            const double t = c.currentTime() + 0.001 * pick(40);
            if (what < 9)
            {
                if (pick(3) == 0) c.connect(*a.node, c.destination());
                else if (!b.source) c.connect(*a.node, *b.node);
                else if (!b.params.empty()) c.connect(*a.node, *b.params[0]);
            }
            else if (what < 11 && a.source)
            {
                if (!a.source->started()) a.source->start(t, 0.001 * pick(50), pick(2) ? 0.05 : -1);
                else a.source->stop(t);
            }
            else if (what < 14 && !a.params.empty())
            {
                Param& p = *a.params[static_cast<size_t>(pick(static_cast<int>(a.params.size())))];
                switch (pick(6))
                {
                    case 0: p.setValue(noise() * 2000); break;
                    case 1: p.setValueAtTime(noise() * 900, t); break;
                    case 2: p.linearRampToValueAtTime(noise() * 900, t); break;
                    case 3: p.exponentialRampToValueAtTime(noise() * 900 + 1, t); break;
                    case 4: p.setTargetAtTime(noise(), t, 0.001 * pick(20)); break;
                    default: p.cancelScheduledValues(t); break;
                }
            }
            else if (what == 14) c.disconnect(*a.node);
            else if (what == 15) c.disconnect(*a.node, *b.node);
            else if (what >= 17)
            {
                c.release(a.node);
                std::swap(a, items.back());
                items.pop_back();
            }
        }
        if (!threaded && pick(4) == 0)
        {
            render(c, l, rr);
            for (float v : l)
            {
                bad += std::isnan(v);
            }
        }
        else if (threaded && pick(50) == 0)
        {
            std::this_thread::sleep_for(std::chrono::microseconds{500});
        }
        if (pick(30) == 0)
        {
            c.drain({});
        }
    }
    CHECK(bad == 0, "fuzz %d: %d NaN samples", seed, bad);
    if (player)
    {
        player->close();
    }
    player.reset();
    own.reset();
    noiseBuffer->unref();
}

int main()
{
#if NVA_WATCH
    t_audio = true;
    free(malloc(16));
    t_audio = false;
    CHECK(g_allocations == 2, "the allocation counter does not work");
    g_allocations = 0;
#endif
    testMath();
    testFft();
    for (int length : {1, 100, 128, 2048, 2049, 5000, 16384, 16385, 40000})
    {
        for (int phase : {0, 21, 42})
        {
            testConvolver(length, 1 + (length & 1), phase, false);
            testConvolver(length, 2, phase, true);
        }
    }
    testParameters();
    testSleepingParameter();
    testLifetime();
    for (int seed = 0; seed < 12; seed++)
    {
        testFuzz(seed, false);
    }
    CHECK(g_allocations == 0, "%d allocations on the audio thread", g_allocations.load());
    CHECK(g_locks == 0, "%d locks on the audio thread", g_locks.load());
    testThreads();
    for (int seed = 100; seed < 106; seed++)
    {
        testFuzz(seed, true);
    }
    std::printf(g_failed ? "%d checks FAILED\n" : "all checks passed\n", g_failed);
    return g_failed != 0;
}
