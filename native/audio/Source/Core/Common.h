// Neon Veins native audio: shared constants and small helpers of the DSP core.
// The core knows nothing about JavaScript. Everything the audio thread touches is allocated on the control thread.
#pragma once

#include <atomic>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <new>

#if defined(__SSE2__) || defined(_M_X64)
#include <pmmintrin.h>
#include <xmmintrin.h>
#endif

// Tells the compiler that the iterations of the next loop do not depend on each other.
#if defined(__clang__)
#define NVA_VECTORIZE _Pragma("clang loop vectorize(assume_safety) interleave(enable)")
#elif defined(__GNUC__)
#define NVA_VECTORIZE _Pragma("GCC ivdep")
#else
#define NVA_VECTORIZE
#endif

namespace nva
{
    constexpr int kQuantum = 128;     // render quantum, as in the WebAudio specification
    constexpr int kMaxChannels = 2;   // mono and stereo only: the game never uses more

    // One quantum of audio. Buses come from a pool, so a node that is finished holds none.
    struct alignas(64) Bus
    {
        float ch[kMaxChannels][kQuantum];
        Bus* next;
    };

    // Anything that is created on the control thread, used on the audio thread and freed on the control thread again.
    struct Reclaimable
    {
        Reclaimable* rnext{nullptr};
        virtual ~Reclaimable() = default;
    };

    // Multi-producer push, single-consumer "take everything". The producer never waits for the consumer.
    template<typename T, T* T::*Next>
    class LockFreeStack
    {
    public:
        void push(T* item)
        {
            T* head = m_head.load(std::memory_order_relaxed);
            do
            {
                item->*Next = head;
            } while (!m_head.compare_exchange_weak(head, item, std::memory_order_release, std::memory_order_relaxed));
        }

        bool empty() const { return m_head.load(std::memory_order_relaxed) == nullptr; }

        // Newest first.
        T* takeAll() { return m_head.exchange(nullptr, std::memory_order_acquire); }

        // Oldest first.
        T* takeAllInOrder()
        {
            T* list = takeAll();
            T* out = nullptr;
            while (list)
            {
                T* n = list->*Next;
                list->*Next = out;
                out = list;
                list = n;
            }
            return out;
        }

    private:
        std::atomic<T*> m_head{nullptr};
    };

    // Shared, immutable-while-referenced data (sample data, curves). Counted by hand because the audio thread hands its
    // reference back to the control thread instead of dropping it.
    class RefCounted
    {
    public:
        virtual ~RefCounted() = default;
        void ref() { m_refs.fetch_add(1, std::memory_order_relaxed); }
        void unref()
        {
            if (m_refs.fetch_sub(1, std::memory_order_acq_rel) == 1)
            {
                delete this;
            }
        }

    private:
        std::atomic<int> m_refs{1};
    };

    // Flush denormals to zero while rendering: decaying filters would otherwise become many times slower.
    class DenormalGuard
    {
    public:
        DenormalGuard()
        {
#if defined(__SSE2__) || defined(_M_X64)
            m_saved = _mm_getcsr();
            _mm_setcsr(static_cast<unsigned>(m_saved) | 0x8040u);
#elif defined(__aarch64__)
            uint64_t v;
            __asm__ volatile("mrs %0, fpcr" : "=r"(v));
            m_saved = v;
            __asm__ volatile("msr fpcr, %0" : : "r"(v | (1ull << 24)));
#elif defined(__arm__) && defined(__VFP_FP__)
            uint32_t v;
            __asm__ volatile("vmrs %0, fpscr" : "=r"(v));
            m_saved = v;
            __asm__ volatile("vmsr fpscr, %0" : : "r"(v | (1u << 24)));
#endif
        }
        ~DenormalGuard()
        {
#if defined(__SSE2__) || defined(_M_X64)
            _mm_setcsr(static_cast<unsigned>(m_saved));
#elif defined(__aarch64__)
            __asm__ volatile("msr fpcr, %0" : : "r"(m_saved));
#elif defined(__arm__) && defined(__VFP_FP__)
            __asm__ volatile("vmsr fpscr, %0" : : "r"(static_cast<uint32_t>(m_saved)));
#endif
        }
        DenormalGuard(const DenormalGuard&) = delete;
        DenormalGuard& operator=(const DenormalGuard&) = delete;

    private:
        uint64_t m_saved{0};
    };

    // Aligned heap array for SIMD work.
    template<typename T>
    class AlignedArray
    {
    public:
        AlignedArray() = default;
        explicit AlignedArray(size_t n) { allocate(n); }
        ~AlignedArray() { release(); }
        AlignedArray(const AlignedArray&) = delete;
        AlignedArray& operator=(const AlignedArray&) = delete;
        AlignedArray(AlignedArray&& o) noexcept : m_data{o.m_data}, m_size{o.m_size} { o.m_data = nullptr; o.m_size = 0; }
        AlignedArray& operator=(AlignedArray&& o) noexcept
        {
            if (this != &o)
            {
                release();
                m_data = o.m_data;
                m_size = o.m_size;
                o.m_data = nullptr;
                o.m_size = 0;
            }
            return *this;
        }
        void allocate(size_t n)
        {
            release();
            m_data = static_cast<T*>(::operator new(n * sizeof(T), std::align_val_t{64}));
            m_size = n;
            std::memset(static_cast<void*>(m_data), 0, n * sizeof(T));
        }
        T* data() { return m_data; }
        const T* data() const { return m_data; }
        size_t size() const { return m_size; }
        T& operator[](size_t i) { return m_data[i]; }
        const T& operator[](size_t i) const { return m_data[i]; }

    private:
        void release()
        {
            if (m_data)
            {
                ::operator delete(m_data, std::align_val_t{64});
            }
            m_data = nullptr;
            m_size = 0;
        }
        T* m_data{nullptr};
        size_t m_size{0};
    };
}
