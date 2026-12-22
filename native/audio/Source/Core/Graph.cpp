// Portions adapted from Chromium (Blink). Copyright The Chromium Authors and Google Inc.
// BSD-style licences: LICENSE.chromium.txt in this folder; what was taken: THIRD_PARTY.md.
#include "Graph.h"
#include "Nodes.h"

#include <cmath>
#include <limits>

namespace nva
{
    static constexpr int kLookAheadQuanta = 32;

    // Seconds to frames through a 1024 times finer grid, so that (k / sampleRate) comes back as exactly k.
    static double fineFrame(double time, double sampleRate) { return std::round(time * sampleRate * 1024.0) / 1024.0; }

    int64_t timeToFrameRoundUp(double time, double sampleRate)
    {
        const double f = std::ceil(fineFrame(time, sampleRate));
        return f >= 9.0e18 ? std::numeric_limits<int64_t>::max() : static_cast<int64_t>(f);
    }

    int64_t timeToFrameNearest(double time, double sampleRate)
    {
        const double f = std::round(fineFrame(time, sampleRate));
        return f >= 9.0e18 ? std::numeric_limits<int64_t>::max() : static_cast<int64_t>(f);
    }

    // ================================================================ Node

    Node::Node(Context& ctx)
        : m_ctx{ctx}
    {
    }

    Node::~Node()
    {
        // Normally the audio thread has taken the edges away already; this is the end of the whole context.
        while (m_out)
        {
            Edge* n = m_out->outNext;
            delete m_out;
            m_out = n;
        }
        m_ctx.forget(*this);
    }

    void Node::pull()
    {
        const int64_t now = m_ctx.frame();
        if (m_lastFrame == now)
        {
            return;   // done in this quantum already, or part of a loop: the previous output is what the loop hears
        }
        m_lastFrame = now;
        if (!m_bus && !m_ctx.takeBus(*this))
        {
            m_silent = true;
            return;
        }
        process();
        if (m_liveCount == 0 && !asSource() && tailDone())
        {
            m_ctx.queueIdle(*this);
        }
    }

    Node::Input Node::mixInputs(Bus& scratch)
    {
        for (Edge* e = m_liveIn; e; e = e->inNext)
        {
            e->src->pull();
        }
        const Node* only = nullptr;
        int sounding = 0, channels = 1;
        for (Edge* e = m_liveIn; e; e = e->inNext)
        {
            if (!e->src->isSilent())
            {
                only = e->src;
                sounding++;
                channels = channels > only->m_channels ? channels : only->m_channels;
            }
        }
        if (!sounding)
        {
            return {{nullptr, nullptr}, 1, true};
        }
        if (sounding == 1)
        {
            return {{only->channel(0), only->channel(1)}, channels, false};
        }
        bool first = true;
        for (Edge* e = m_liveIn; e; e = e->inNext)
        {
            const Node& s = *e->src;
            if (s.isSilent())
            {
                continue;
            }
            for (int c = 0; c < channels; c++)
            {
                const float* __restrict in = s.channel(c);
                float* __restrict sum = scratch.ch[c];
                if (first)
                {
                    std::memcpy(sum, in, sizeof(float) * kQuantum);
                }
                else
                {
                    for (int i = 0; i < kQuantum; i++)
                    {
                        sum[i] += in[i];
                    }
                }
            }
            first = false;
        }
        return {{scratch.ch[0], scratch.ch[channels - 1]}, channels, false};
    }

    // ================================================================ SourceNode

    void SourceNode::start(double when, double offset, double duration)
    {
        m_startedCtl = true;
        auto* c = new Command{Command::Op::Start};
        c->node = this;
        c->a = when > m_ctx.currentTime() ? when : m_ctx.currentTime();
        c->b = offset;
        c->c = duration;
        m_ctx.post(c);
    }

    void SourceNode::stop(double when)
    {
        auto* c = new Command{Command::Op::Stop};
        c->node = this;
        c->a = when > 0 ? when : 0;
        m_ctx.post(c);
    }

    int SourceNode::schedule(int& offset, double& startOffset)
    {
        const int64_t now = m_ctx.frame(), end = now + kQuantum;
        offset = 0;
        startOffset = 0;
        if (m_endFrame >= 0 && m_endFrame <= now)
        {
            finish();
        }
        if (m_state == State::Idle || m_state == State::Finished || m_startFrame >= end)
        {
            return 0;
        }
        if (m_state == State::Scheduled)
        {
            m_state = State::Playing;
            startOffset = m_startTime * m_ctx.sampleRate() - static_cast<double>(m_startFrame);
        }
        offset = m_startFrame > now ? static_cast<int>(m_startFrame - now) : 0;
        int frames = kQuantum - offset;
        if (m_endFrame >= 0 && m_endFrame <= end)
        {
            const int silent = static_cast<int>(end - m_endFrame);
            frames = silent > frames ? 0 : frames - silent;
            finish();
        }
        return frames;
    }

    void SourceNode::finish()
    {
        if (m_state == State::Finished)
        {
            return;
        }
        m_state = State::Finished;
        m_ctx.queueIdle(*this);
    }

    // ================================================================ Context: control thread

    Context::Context(float sampleRate)
        : m_sampleRate{sampleRate}
    {
        m_destination = create<DestinationNode>();
        // The destination is always awake.
        m_destination->m_active = true;
        m_destination->m_everActive = true;
        m_settledNodes.store(1, std::memory_order_relaxed);
        m_activeCount.store(1, std::memory_order_relaxed);
    }

    Context::~Context()
    {
        // Commands that were never applied.
        Reclaimable* c = m_commands.takeAll();
        while (c)
        {
            Reclaimable* n = c->rnext;
            delete c;
            c = n;
        }
        drain({});
        while (m_all)
        {
            delete m_all;   // takes itself off the list
        }
        while (m_chunks)
        {
            BusChunk* n = m_chunks->next;
            delete m_chunks;
            m_chunks = n;
        }
    }

    Node& Context::destination() { return *m_destination; }

    void Context::adopt(Node* n)
    {
        n->m_allNext = m_all;
        if (m_all)
        {
            m_all->m_allPrev = n;
        }
        m_all = n;
        m_nodeCount++;
        m_created++;
        ensureBuses();
    }

    void Context::forget(Node& n)
    {
        if (n.m_allPrev)
        {
            n.m_allPrev->m_allNext = n.m_allNext;
        }
        else
        {
            m_all = n.m_allNext;
        }
        if (n.m_allNext)
        {
            n.m_allNext->m_allPrev = n.m_allPrev;
        }
        m_nodeCount--;
    }

    void Context::ensureBuses()
    {
        // Every node that has not been active yet may ask for a bus at any moment, and a sleeping one may wake up.
        // Read in the order opposite to the audio thread's writes, so that a race can only make the stock look smaller.
        int64_t free = m_busesFree.load(std::memory_order_acquire);
        free += m_busesSent - m_busesReceived.load(std::memory_order_acquire);
        const int64_t wanted = m_created - m_settledNodes.load(std::memory_order_acquire) + 128;
        if (free >= wanted)
        {
            return;
        }
        constexpr int kChunk = 128;
        auto* chunk = new BusChunk;
        chunk->buses.allocate(kChunk);
        for (int i = 0; i + 1 < kChunk; i++)
        {
            chunk->buses[i].next = &chunk->buses[i + 1];
        }
        chunk->next = m_chunks;
        m_chunks = chunk;
        m_busesSent += kChunk;
        auto* c = new Command{Command::Op::AddBuses};
        c->data = chunk->buses.data();
        c->i = kChunk;
        post(c);
    }

    void Context::connect(Node& src, Node& dst)
    {
        auto* e = new Edge;
        e->src = &src;
        e->dst = &dst;
        post(e);
    }

    void Context::connect(Node& src, Param& dst)
    {
        auto* e = new Edge;
        e->src = &src;
        e->dst = &dst.owner();
        e->dstParam = &dst;
        post(e);
    }

    void Context::disconnect(Node& src)
    {
        auto* c = new Command{Command::Op::DisconnectAll};
        c->node = &src;
        post(c);
    }

    void Context::disconnect(Node& src, Node& dst)
    {
        auto* c = new Command{Command::Op::DisconnectNode};
        c->node = &src;
        c->node2 = &dst;
        post(c);
    }

    void Context::disconnect(Node& src, Param& dst)
    {
        auto* c = new Command{Command::Op::DisconnectParam};
        c->node = &src;
        c->param = &dst;
        post(c);
    }

    void Context::release(Node* node)
    {
        auto* c = new Command{Command::Op::Release};
        c->node = node;
        post(c);
    }

    void Context::drain(const std::function<void(SourceNode&)>& onEnded)
    {
        // The order matters: a node reaches the garbage only after its "ended" note was filed.
        Reclaimable* garbage = m_garbage.takeAll();
        SourceNode* ended = m_ended.takeAllInOrder();
        while (ended)
        {
            SourceNode* n = ended->endedNext;
            ended->endedNext = nullptr;
            if (onEnded)
            {
                onEnded(*ended);
            }
            ended = n;
        }
        while (garbage)
        {
            Reclaimable* n = garbage->rnext;
            delete garbage;
            garbage = n;
        }
    }

    // ================================================================ Context: audio thread

    void Context::linkLive(Edge* e)
    {
        Edge*& head = e->dstParam ? e->dstParam->m_liveIn : e->dst->m_liveIn;
        e->inPrev = nullptr;
        e->inNext = head;
        if (head)
        {
            head->inPrev = e;
        }
        head = e;
        e->live = true;
    }

    void Context::unlinkLive(Edge* e)
    {
        Edge*& head = e->dstParam ? e->dstParam->m_liveIn : e->dst->m_liveIn;
        if (e->inPrev)
        {
            e->inPrev->inNext = e->inNext;
        }
        else
        {
            head = e->inNext;
        }
        if (e->inNext)
        {
            e->inNext->inPrev = e->inPrev;
        }
        e->inPrev = e->inNext = nullptr;
        e->live = false;
    }

    bool Context::takeBus(Node& n)
    {
        if (!m_freeBuses)
        {
            return false;
        }
        n.m_bus = m_freeBuses;
        m_freeBuses = m_freeBuses->next;
        m_busesFree.fetch_sub(1, std::memory_order_release);
        return true;
    }

    void Context::returnBus(Node& n)
    {
        if (n.m_bus)
        {
            n.m_bus->next = m_freeBuses;
            m_freeBuses = n.m_bus;
            n.m_bus = nullptr;
            m_busesFree.fetch_add(1, std::memory_order_release);
        }
    }

    void Context::activate(Node& n)
    {
        if (n.m_active)
        {
            return;
        }
        n.m_active = true;
        n.m_silent = true;
        m_activeCount.fetch_add(1, std::memory_order_relaxed);
        takeBus(n);
        if (!n.m_everActive)
        {
            n.m_everActive = true;
            m_settledNodes.fetch_add(1, std::memory_order_release);
        }
        for (Edge* e = n.m_out; e; e = e->outNext)
        {
            linkLive(e);
            if (!e->dstParam)
            {
                e->dst->m_liveCount++;
                activate(*e->dst);
            }
        }
    }

    void Context::deactivate(Node& n)
    {
        n.m_active = false;
        n.m_silent = true;
        m_activeCount.fetch_sub(1, std::memory_order_relaxed);
        n.onDormant();
        returnBus(n);
        for (Edge* e = n.m_out; e; e = e->outNext)
        {
            if (e->live)
            {
                unlinkLive(e);
                if (!e->dstParam && --e->dst->m_liveCount == 0)
                {
                    queueIdle(*e->dst);
                }
            }
        }
    }

    void Context::queueIdle(Node& n)
    {
        if (!n.m_idleQueued && !n.m_dead)   // a node on its way to the garbage must not be looked at again
        {
            n.m_idleQueued = true;
            n.m_idleNext = m_idle;
            m_idle = &n;
        }
    }

    void Context::settle()
    {
        while (m_idle)
        {
            Node& n = *m_idle;
            m_idle = n.m_idleNext;
            n.m_idleNext = nullptr;
            n.m_idleQueued = false;
            if (SourceNode* s = n.asSource())
            {
                if (s->m_state == SourceNode::State::Finished)
                {
                    delist(*s);
                    if (n.m_active)
                    {
                        deactivate(n);
                    }
                    removeOutputs(n);   // a source plays once: nothing will ever come out of it again
                    if (!s->m_endedReported)
                    {
                        s->m_endedReported = true;
                        m_ended.push(s);
                    }
                }
            }
            else if (n.m_active && n.m_liveCount == 0 && (!n.m_out || n.tailDone()) && &n != static_cast<Node*>(m_destination))
            {
                deactivate(n);
            }
            maybeDestroy(n);
        }
    }

    void Context::maybeDestroy(Node& n)
    {
        if (n.m_dead || !n.m_released || n.m_edgeCount > 0 || n.m_active || n.m_idleQueued)
        {
            return;
        }
        if (SourceNode* s = n.asSource())
        {
            if (s->m_state == SourceNode::State::Scheduled || s->m_state == SourceNode::State::Playing)
            {
                return;
            }
        }
        n.m_dead = true;
        if (!n.m_everActive)
        {
            m_settledNodes.fetch_add(1, std::memory_order_release);
        }
        removeOutputs(n);
        returnBus(n);
        reclaim(&n);
    }

    void Context::connectEdge(Edge* e)
    {
        Node &src = *e->src, &dst = *e->dst;
        for (Edge* o = src.m_out; o; o = o->outNext)
        {
            if (o->dst == e->dst && o->dstParam == e->dstParam)
            {
                reclaim(e);   // connecting twice is the same as connecting once
                return;
            }
        }
        if (SourceNode* s = src.asSource())
        {
            if (s->m_state == SourceNode::State::Finished)
            {
                reclaim(e);
                return;
            }
        }
        e->outNext = src.m_out;
        if (src.m_out)
        {
            src.m_out->outPrev = e;
        }
        src.m_out = e;
        dst.m_edgeCount++;
        if (src.m_active)
        {
            linkLive(e);
            if (!e->dstParam)
            {
                dst.m_liveCount++;
                activate(dst);
            }
        }
    }

    void Context::removeEdge(Edge* e)
    {
        Node &src = *e->src, &dst = *e->dst;
        if (e->live)
        {
            unlinkLive(e);
            if (!e->dstParam && --dst.m_liveCount == 0)
            {
                queueIdle(dst);
            }
        }
        if (e->outPrev)
        {
            e->outPrev->outNext = e->outNext;
        }
        else
        {
            src.m_out = e->outNext;
        }
        if (e->outNext)
        {
            e->outNext->outPrev = e->outPrev;
        }
        reclaim(e);
        if (!src.m_out && src.m_liveCount == 0 && !src.asSource())
        {
            queueIdle(src);   // its tail, if any, has no listener left
        }
        if (--dst.m_edgeCount == 0)
        {
            queueIdle(dst);   // destroyed in settle() if nobody else wants it
        }
    }

    void Context::removeOutputs(Node& n)
    {
        while (n.m_out)
        {
            removeEdge(n.m_out);
        }
    }

    void Context::enlist(SourceNode& s, SourceNode*& list)
    {
        s.m_playPrev = nullptr;
        s.m_playNext = list;
        if (list)
        {
            list->m_playPrev = &s;
        }
        list = &s;
        s.m_list = &list;
    }

    void Context::delist(SourceNode& s)
    {
        if (!s.m_list)
        {
            return;
        }
        if (s.m_playPrev)
        {
            s.m_playPrev->m_playNext = s.m_playNext;
        }
        else
        {
            *s.m_list = s.m_playNext;
        }
        if (s.m_playNext)
        {
            s.m_playNext->m_playPrev = s.m_playPrev;
        }
        s.m_playPrev = s.m_playNext = nullptr;
        s.m_list = nullptr;
    }

    void Context::startSource(SourceNode& s, double when, double offset, double duration)
    {
        if (s.m_state != SourceNode::State::Idle)
        {
            return;
        }
        s.m_startTime = when;
        s.m_startFrame = timeToFrameRoundUp(when, m_sampleRate);
        s.m_state = SourceNode::State::Scheduled;
        s.onStart(offset, duration);
        enlist(s, s.m_startFrame < m_now + 2 * kLookAheadQuanta * kQuantum ? m_waiting : m_later);
    }

    // Sources stay out of the graph until the quantum in which they begin, so sounds scheduled ahead cost nothing.
    void Context::wakeSources()
    {
        if (m_quanta % kLookAheadQuanta == 0)
        {
            for (SourceNode* s = m_later; s;)
            {
                SourceNode* n = s->m_playNext;
                if (s->m_startFrame < m_now + 2 * kLookAheadQuanta * kQuantum || (s->m_endFrame >= 0 && s->m_endFrame <= m_now))
                {
                    delist(*s);
                    enlist(*s, m_waiting);
                }
                s = n;
            }
        }
        const int64_t end = m_now + kQuantum;
        for (SourceNode* s = m_waiting; s;)
        {
            SourceNode* n = s->m_playNext;
            if (s->m_startFrame < end)
            {
                delist(*s);
                enlist(*s, m_playing);
                activate(*s);
            }
            else if (s->m_endFrame >= 0 && s->m_endFrame <= m_now)
            {
                s->finish();
            }
            s = n;
        }
    }

    // A source that nobody listens to is never pulled, but it still has to end on time.
    void Context::sweepSources()
    {
        for (SourceNode* s = m_playing; s; s = s->m_playNext)
        {
            if (s->m_lastFrame < m_now - kQuantum && s->m_endFrame >= 0 && s->m_endFrame <= m_now)
            {
                s->finish();
            }
        }
    }

    void Context::apply(Command* c)
    {
        switch (c->op)
        {
            case Command::Op::Connect:
                connectEdge(static_cast<Edge*>(c));
                return;   // the edge lives on
            case Command::Op::ParamEvent:
                c->param->insert(static_cast<ParamEvent*>(c));
                return;   // so does the event
            case Command::Op::ParamCancel:
                c->param->cancel(c->a);
                break;
            case Command::Op::DisconnectAll:
                removeOutputs(*c->node);
                break;
            case Command::Op::DisconnectNode:
            case Command::Op::DisconnectParam:
                for (Edge* e = c->node->m_out; e;)
                {
                    Edge* n = e->outNext;
                    if (c->op == Command::Op::DisconnectNode ? (e->dst == c->node2 && !e->dstParam) : e->dstParam == c->param)
                    {
                        removeEdge(e);
                    }
                    e = n;
                }
                break;
            case Command::Op::Start:
                startSource(*c->node->asSource(), c->a, c->b, c->c);
                break;
            case Command::Op::Stop:
            {
                SourceNode& s = *c->node->asSource();
                s.m_endTime = c->a;
                s.m_endFrame = timeToFrameRoundUp(c->a, m_sampleRate);
                break;
            }
            case Command::Op::Release:
                c->node->m_released = true;
                queueIdle(*c->node);
                break;
            case Command::Op::AddBuses:
            {
                Bus* first = static_cast<Bus*>(c->data);
                first[c->i - 1].next = m_freeBuses;
                m_freeBuses = first;
                m_busesFree.fetch_add(c->i, std::memory_order_release);
                m_busesReceived.fetch_add(c->i, std::memory_order_release);
                break;
            }
            default:
                c->node->configure(*c);
                break;
        }
        reclaim(c);
    }

    void Context::render(float* left, float* right)
    {
        DenormalGuard guard;
        m_now = m_frame.load(std::memory_order_relaxed);
        for (Reclaimable* r = m_commands.empty() ? nullptr : m_commands.takeAllInOrder(); r;)
        {
            Reclaimable* n = r->rnext;
            r->rnext = nullptr;
            apply(static_cast<Command*>(r));
            r = n;
        }
        wakeSources();
        m_destination->pull();
        if (m_destination->isSilent())
        {
            std::memset(left, 0, sizeof(float) * kQuantum);
            std::memset(right, 0, sizeof(float) * kQuantum);
        }
        else
        {
            std::memcpy(left, m_destination->channel(0), sizeof(float) * kQuantum);
            std::memcpy(right, m_destination->channel(1), sizeof(float) * kQuantum);
        }
        if ((++m_quanta & 31) == 0)
        {
            sweepSources();
        }
        settle();
        m_frame.store(m_now + kQuantum, std::memory_order_release);
    }
}
