// Portions adapted from Chromium (Blink). Copyright The Chromium Authors.
// BSD-style licences: LICENSE.chromium.txt in this folder; what was taken: THIRD_PARTY.md.
// AudioParam timelines. The evaluation rules (which event is current, how the edges of an event fall between samples,
// when a target counts as reached) follow Chromium's AudioParamHandler (BSD-3-Clause, see THIRD_PARTY.md), so that an
// envelope has the same value on the same sample as in the browser.
#include "Graph.h"
#include "FastMath.h"

#include <algorithm>
#include <cmath>
#include <limits>

namespace nva
{
    namespace
    {
        using Type = ParamEvent::Type;

        constexpr double kTimeConstantsToConverge = 10.0;
        constexpr float kConverged = 4.539992976248485e-05f;   // exp(-10)

        bool converged(float value, float target, double now, double start, double timeConstant)
        {
            if (now > start + kTimeConstantsToConverge * timeConstant)
            {
                return true;
            }
            if (target == 0)
            {
                return std::fabs(value) < kConverged;
            }
            return std::fabs(target - value) < kConverged * std::fabs(value);
        }

        bool isRamp(const ParamEvent* e)
        {
            return e && (e->type == Type::LinearRamp || e->type == Type::ExponentialRamp);
        }

        void fill(float* v, int from, int to, float x)
        {
            for (int i = from; i < to; i++)
            {
                v[i] = x;
            }
        }

        // values[from..to) = base + scale * m^k, k = 0, 1, ...
        void geometric(float* values, int from, int to, double base, double scale, double m)
        {
            float* v = values + from;
            const int n = to - from;
            const double m2 = m * m, m4 = m2 * m2;
            double a0 = scale, a1 = scale * m, a2 = scale * m2, a3 = a1 * m2;
            int i = 0;
            for (; i + 4 <= n; i += 4)
            {
                v[i] = static_cast<float>(base + a0);
                v[i + 1] = static_cast<float>(base + a1);
                v[i + 2] = static_cast<float>(base + a2);
                v[i + 3] = static_cast<float>(base + a3);
                a0 *= m4;
                a1 *= m4;
                a2 *= m4;
                a3 *= m4;
            }
            for (; i < n; i++)
            {
                v[i] = static_cast<float>(base + a0);
                a0 *= m;
            }
        }

        // values[from..to) of a ramp from v1 at t1 to v2 at t2, the first one belonging to `frame`. Returns the last value.
        float ramp(Type type, float* values, int from, int to, int64_t frame, double sr, float v1, double t1, float v2, double t2, float value)
        {
            const double dt = t2 - t1, t = std::min(std::max(static_cast<double>(frame) / sr, t1), t2);
            if (type == Type::LinearRamp)
            {
                const float k = dt <= static_cast<double>(std::numeric_limits<float>::min()) ? 0.0f : static_cast<float>(1.0 / dt), dv = v2 - v1;
                const float base = v1 + static_cast<float>(t - t1) * (k * dv), inc = static_cast<float>(1.0 / sr) * (k * dv);
                float* v = values + from;
                const int count = to - from;
                for (int i = 0; i < count; i++)
                {
                    v[i] = base + static_cast<float>(i) * inc;
                }
            }
            else if (std::signbit(v1) != std::signbit(v2) || v1 == 0.0f)
            {
                fill(values, from, to, v1);
                return v1;
            }
            else if (dt <= 0)
            {
                fill(values, from, to, v2);
                return v2;
            }
            else
            {
                const double ratio = v2 / static_cast<double>(v1);
                const float first = t >= t2 ? v2 : t <= t1 ? v1 : static_cast<float>(v1 * std::pow(ratio, (t - t1) / dt));
                geometric(values, from, to, 0.0, first, std::pow(ratio, 1.0 / (dt * sr)));
                if (static_cast<double>(frame + to - from) > t2 * sr - 0.5)
                {
                    return v2;   // arrived: no rounding error is carried on
                }
            }
            return to > from ? values[to - 1] : value;
        }
    }

    Param::Param(Context& ctx, Node& owner, float defaultValue, float minValue, float maxValue, bool audioRate)
        : m_ctx{ctx}
        , m_owner{owner}
        , m_default{defaultValue}
        , m_min{minValue}
        , m_max{maxValue}
        , m_audioRate{audioRate}
        , m_published{defaultValue}
        , m_value{defaultValue}
    {
    }

    Param::~Param()
    {
        while (m_first)
        {
            ParamEvent* n = m_first->next;
            delete m_first;
            m_first = n;
        }
    }

    // ---------------------------------------------------------------- control thread

    void Param::post(ParamEvent* e)
    {
        e->param = this;
        e->node = &m_owner;
        e->callTime = m_ctx.currentTime();
        e->time = std::max(e->time, e->callTime);
        m_ctx.post(e);
    }

    void Param::setValue(float v)
    {
        v = limit(v);
        m_published.store(v, std::memory_order_relaxed);
        setValueAtTime(v, 0);
    }

    void Param::setValueAtTime(float v, double t)
    {
        auto* e = new ParamEvent;
        e->type = Type::SetValue;
        e->value = v;
        e->time = t;
        post(e);
    }

    void Param::linearRampToValueAtTime(float v, double t)
    {
        auto* e = new ParamEvent;
        e->type = Type::LinearRamp;
        e->value = v;
        e->time = t;
        post(e);
    }

    void Param::exponentialRampToValueAtTime(float v, double t)
    {
        auto* e = new ParamEvent;
        e->type = Type::ExponentialRamp;
        e->value = v;
        e->time = t;
        post(e);
    }

    void Param::setTargetAtTime(float v, double t, double timeConstant)
    {
        auto* e = new ParamEvent;
        e->type = timeConstant > 0 ? Type::SetTarget : Type::SetValue;
        e->value = v;
        e->time = t;
        e->timeConstant = timeConstant;
        post(e);
    }

    void Param::cancelScheduledValues(double t)
    {
        auto* c = new Command{Command::Op::ParamCancel};
        c->param = this;
        c->node = &m_owner;
        c->a = std::max(t, m_ctx.currentTime());
        m_ctx.post(c);
    }

    // ---------------------------------------------------------------- audio thread

    void Param::dropFirst()
    {
        ParamEvent* e = m_first;
        m_first = e->next;
        if (!m_first)
        {
            m_last = nullptr;
        }
        m_ctx.reclaim(e);
    }

    void Param::insert(ParamEvent* e)
    {
        const double now = m_ctx.timeOf(m_ctx.frame());
        e->time = std::max(e->time, now);
        if (!m_first)
        {
            if (e->type == Type::SetValue && e->time <= now)
            {
                // A plain ".value = x": nothing to automate.
                m_value = limit(e->value);
                m_valueFrame = m_ctx.frame() - 1;
                m_ctx.reclaim(e);
                return;
            }
            if (isRamp(e))
            {
                // A ramp needs a starting point: the value and time of the call.
                m_valueFrame = m_ctx.frame() - 1;
                e->initialValue = m_value;
                e->callTime = std::max(e->callTime, now);
            }
            m_first = m_last = e;
            return;
        }
        if (m_last->time <= e->time)
        {
            m_last->next = e;
            m_last = e;
            return;
        }
        ParamEvent* prev = nullptr;
        for (ParamEvent* p = m_first; p && p->time <= e->time; p = p->next)
        {
            prev = p;
        }
        if (prev)
        {
            e->next = prev->next;
            prev->next = e;
        }
        else
        {
            e->next = m_first;
            m_first = e;
        }
    }

    void Param::cancel(double t)
    {
        ParamEvent* prev = nullptr;
        ParamEvent* p = m_first;
        while (p && p->time < t)
        {
            prev = p;
            p = p->next;
        }
        if (prev)
        {
            prev->next = nullptr;
        }
        else
        {
            m_first = nullptr;
        }
        m_last = prev;
        while (p)
        {
            ParamEvent* n = p->next;
            m_ctx.reclaim(p);
            p = n;
        }
    }

    bool Param::varies() const
    {
        if (m_liveIn)
        {
            return true;
        }
        if (!m_first)
        {
            return false;
        }
        const double sr = m_ctx.sampleRate(), end = static_cast<double>(m_ctx.frame() + kQuantum) / sr;
        if (m_first->time > end && !isRamp(m_first))
        {
            return false;
        }
        if (m_first->next || isRamp(m_first))
        {
            return true;
        }
        if (m_first->type == Type::SetTarget)
        {
            return m_first->time <= end;
        }
        return !(m_first->time < static_cast<double>(m_ctx.frame()) / sr);
    }

    bool Param::isCurrent(const ParamEvent& e, int64_t frame) const
    {
        if (!e.next)
        {
            return true;
        }
        const double sr = m_ctx.sampleRate(), f = static_cast<double>(frame);
        if (e.next->time * sr >= f)
        {
            return true;
        }
        const double ef = e.time * sr;   // a value that is set between two samples still lasts for one sample
        return e.type == Type::SetValue && ef <= f && f < ef + 1;
    }

    // The node slept for a while: bring the running value up to the frame before `frame`.
    void Param::catchUp(int64_t frame)
    {
        const double sr = m_ctx.sampleRate(), until = static_cast<double>(frame - 1) / sr;
        double from = static_cast<double>(m_valueFrame) / sr;
        for (ParamEvent* e = m_first; e && e->time <= until; e = e->next)
        {
            if (e->type == Type::SetTarget)
            {
                const double a = std::max(from, e->time), b = e->next ? std::min(e->next->time, until) : until;
                if (b > a)
                {
                    m_value = static_cast<float>(e->value + (static_cast<double>(m_value) - e->value) * std::exp(-(b - a) / e->timeConstant));
                }
            }
            else
            {
                m_value = e->value;
            }
        }
        m_value = limit(m_value);
        m_valueFrame = frame - 1;
    }

    void Param::timeline(int64_t start, int n, float* values)
    {
        const double sr = m_ctx.sampleRate();
        const int64_t end = start + n;
        if (!m_first || static_cast<double>(end) / sr <= m_first->time)
        {
            if (!isRamp(m_first))
            {
                fill(values, 0, n, m_value);
                m_valueFrame = end - 1;
                return;
            }
        }
        const double now = static_cast<double>(start) / sr;
        if (m_valueFrame + kQuantum < start)
        {
            catchUp(start);
        }

        if (m_last->time + 1.5 * kQuantum / sr < now)
        {
            bool done = true;
            if (m_last->type == Type::SetTarget)
            {
                done = converged(m_value, m_last->value, now, m_last->time, m_last->timeConstant);
            }
            if (done)
            {
                m_value = limit(m_last->value);
                fill(values, 0, n, m_value);
                m_valueFrame = end - 1;
                while (m_first)
                {
                    dropFirst();
                }
                return;
            }
        }

        int w = 0;
        int64_t frame = start;
        float value = m_value;
        ParamEvent* e = m_first;

        if (isRamp(e))
        {
            // Nothing before the ramp: it starts from the value the parameter had when it was called.
            const double end2 = e->time * sr;
            const int64_t last = static_cast<double>(end) > end2 ? static_cast<int64_t>(std::ceil(end2)) : end;
            const int to = static_cast<int>(std::max<int64_t>(last - start, 0));
            if (to > 0)
            {
                value = ramp(e->type, values, 0, to, start, sr, e->initialValue, e->callTime, e->value, e->time, value);
            }
            w = to;
            frame = start + w;
        }
        else if (e->time > now)
        {
            const double first = std::ceil(e->time * sr);
            const int to = static_cast<int>((static_cast<double>(end) > first ? static_cast<int64_t>(first) : end) - start);
            fill(values, 0, to, value);
            w = to;
            frame += to;
        }

        for (; e && w < n; e = e->next)
        {
            ParamEvent* next = e->next;
            if (!isCurrent(*e, frame))
            {
                continue;
            }
            const int64_t last = w > 0 ? frame - 1 : m_valueFrame;   // the frame `value` belongs to
            const double t1 = e->time;
            if (e->type == Type::SetTarget && isRamp(next))
            {
                // The ramp starts from wherever the approach has got to.
                const double at = std::min(std::max(static_cast<double>(frame) / sr, t1), next->time);
                if (std::fabs(2 * sr * t1 - 2 * static_cast<double>(frame) + 1) <= 1)
                {
                    if (at > t1)
                    {
                        value = static_cast<float>(e->value + (static_cast<double>(value) - e->value) * std::exp(-(at - t1) / e->timeConstant));
                    }
                }
                else
                {
                    value = static_cast<float>(e->value + (static_cast<double>(value) - e->value) * std::exp(-static_cast<double>(frame - last) / (sr * e->timeConstant)));
                }
                e->type = Type::SetValue;
                e->value = value;
                e->time = at;
            }

            const float v1 = e->value;
            const double time1 = e->time, time2 = next ? next->time : static_cast<double>(end) / sr + 1;
            const int64_t fillEnd = static_cast<double>(end) > time2 * sr ? static_cast<int64_t>(std::ceil(time2 * sr)) : end;
            const int to = std::max(w, static_cast<int>(std::min<int64_t>(fillEnd - start, n)));

            if (isRamp(next))
            {
                value = ramp(next->type, values, w, to, frame, sr, v1, time1, next->value, time2, value);
            }
            else if (e->type == Type::SetTarget)
            {
                const double startFrame = time1 * sr, f = static_cast<double>(frame), tau = e->timeConstant;
                if (startFrame <= f && f < startFrame + 1)
                {
                    const double elapsed = f / sr - time1;
                    if (elapsed > 0)
                    {
                        value = static_cast<float>(v1 + (static_cast<double>(value) - v1) * std::exp(-elapsed / tau));
                    }
                }
                else
                {
                    value = static_cast<float>(v1 + (static_cast<double>(value) - v1) * std::exp(-static_cast<double>(frame - last) / (sr * tau)));
                }
                if (converged(value, v1, f / sr, time1, tau))
                {
                    fill(values, w, to, v1);
                }
                else
                {
                    geometric(values, w, to, v1, static_cast<double>(value) - v1, std::exp(-1.0 / (sr * tau)));
                    if (to > w)
                    {
                        value = values[to - 1];
                    }
                }
            }
            else
            {
                value = v1;
                fill(values, w, to, v1);
            }
            w = to;
            frame = start + w;
        }

        fill(values, w, n, value);
        for (int i = 0; i < n; i++)
        {
            values[i] = limit(values[i]);
        }
        m_value = values[n - 1];
        m_valueFrame = end - 1;

        // Forget what lies in the past.
        while (m_first && m_first->next && !isCurrent(*m_first, frame))
        {
            dropFirst();
        }
    }

    void Param::compute(float* v)
    {
        timeline(m_ctx.frame(), kQuantum, v);
        m_published.store(m_value, std::memory_order_relaxed);
        if (!m_liveIn)
        {
            return;
        }
        for (Edge* e = m_liveIn; e; e = e->inNext)
        {
            e->src->pull();
        }
        for (Edge* e = m_liveIn; e; e = e->inNext)
        {
            const Node& s = *e->src;
            if (s.isSilent())
            {
                continue;
            }
            const float* l = s.channel(0);
            if (s.channels() == 1)
            {
                for (int i = 0; i < kQuantum; i++)
                {
                    v[i] += l[i];
                }
            }
            else
            {
                const float* r = s.channel(1);
                for (int i = 0; i < kQuantum; i++)
                {
                    v[i] += 0.5f * (l[i] + r[i]);
                }
            }
        }
        for (int i = 0; i < kQuantum; i++)
        {
            v[i] = limit(v[i]);
        }
    }

    float Param::computeOnce()
    {
        if (m_first && (isRamp(m_first) || m_ctx.timeOf(m_ctx.frame()) >= m_first->time))
        {
            float v;
            timeline(m_ctx.frame(), 1, &v);
        }
        m_published.store(m_value, std::memory_order_relaxed);
        if (!m_liveIn)
        {
            return m_value;
        }
        float sum = m_value;
        for (Edge* e = m_liveIn; e; e = e->inNext)
        {
            e->src->pull();
            if (!e->src->isSilent())
            {
                sum += e->src->channels() == 1 ? e->src->channel(0)[0] : 0.5f * (e->src->channel(0)[0] + e->src->channel(1)[0]);
            }
        }
        return limit(sum);
    }

    void Param::advance()
    {
        if (m_first)
        {
            computeOnce();
        }
    }
}
