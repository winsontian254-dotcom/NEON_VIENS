// The audio graph: contexts, nodes, connections and parameter timelines.
//
// Two threads. The control thread (JavaScript) allocates every object and describes every change as a Command; the
// audio thread applies commands at the start of a quantum, owns the topology while rendering, and hands finished
// objects back for deletion. Neither side ever waits for the other, and the audio thread never allocates.
#pragma once

#include "Common.h"

#include <functional>
#include <vector>

namespace nva
{
    class Context;
    class Node;
    class Param;
    class SourceNode;

    // One change to the graph, posted by the control thread.
    struct Command : Reclaimable
    {
        enum class Op : uint8_t
        {
            Connect,
            DisconnectAll,
            DisconnectNode,
            DisconnectParam,
            ParamEvent,
            ParamCancel,
            Start,
            Stop,
            SetWave,
            SetFilterType,
            SetBuffer,
            SetLoop,
            SetCurve,
            SetConvolver,
            Release,
            AddBuses
        };
        explicit Command(Op o) : op{o} {}
        // SetBuffer, SetCurve and SetConvolver own one reference in `data`; the audio thread swaps the old resource in.
        ~Command() override
        {
            if (data && (op == Op::SetBuffer || op == Op::SetCurve || op == Op::SetConvolver))
            {
                static_cast<RefCounted*>(data)->unref();
            }
        }
        Op op;
        Node* node{nullptr};
        Node* node2{nullptr};
        Param* param{nullptr};
        void* data{nullptr};
        double a{0}, b{0}, c{0};
        int i{0};
    };

    // One automation event of an AudioParam. The audio thread keeps them in a list sorted by time.
    struct ParamEvent final : Command
    {
        enum class Type : uint8_t
        {
            SetValue,
            LinearRamp,
            ExponentialRamp,
            SetTarget
        };
        ParamEvent() : Command{Op::ParamEvent} {}
        Type type{Type::SetValue};
        float value{0};
        float initialValue{0};   // where a ramp starts when no other event precedes it ...
        double callTime{0};      // ... and when
        double time{0};
        double timeConstant{0};
        ParamEvent* next{nullptr};
    };

    struct Edge final : Command
    {
        Edge() : Command{Op::Connect} {}
        Node* src{nullptr};
        Node* dst{nullptr};       // the owner when the edge ends at a parameter
        Param* dstParam{nullptr};
        Edge *inPrev{nullptr}, *inNext{nullptr};   // live inputs of dst / dstParam
        Edge *outPrev{nullptr}, *outNext{nullptr}; // all outputs of src
        bool live{false};
    };

    struct BusChunk final
    {
        AlignedArray<Bus> buses;
        BusChunk* next{nullptr};
    };

    class Param
    {
    public:
        Param(Context& ctx, Node& owner, float defaultValue, float minValue, float maxValue, bool audioRate = true);
        ~Param();
        Param(const Param&) = delete;
        Param& operator=(const Param&) = delete;

        // ---- control thread
        float defaultValue() const { return m_default; }
        float minValue() const { return m_min; }
        float maxValue() const { return m_max; }
        float value() const { return m_published.load(std::memory_order_relaxed); }
        void setValue(float v);
        void setValueAtTime(float v, double t);
        void linearRampToValueAtTime(float v, double t);
        void exponentialRampToValueAtTime(float v, double t);
        void setTargetAtTime(float v, double t, double timeConstant);
        void cancelScheduledValues(double t);
        Node& owner() { return m_owner; }
        bool audioRate() const { return m_audioRate; }

        // ---- audio thread
        // True when the value may change within the quantum that is being rendered.
        bool varies() const;
        // kQuantum values (timeline plus connected signals).
        void compute(float* out);
        // One value for the quantum.
        float computeOnce();
        // Keeps the timeline moving while the node has nothing to do.
        void advance();
        void insert(ParamEvent* e);
        void cancel(double t);

    private:
        friend class Context;
        friend class Node;
        void post(ParamEvent* e);
        // Into the allowed range; NaN becomes the default value.
        float limit(float v) const
        {
            v = v == v ? v : m_default;
            v = v < m_min ? m_min : v;
            return v > m_max ? m_max : v;
        }
        void timeline(int64_t startFrame, int n, float* values);
        bool isCurrent(const ParamEvent& e, int64_t frame) const;
        void catchUp(int64_t frame);
        void dropFirst();

        Context& m_ctx;
        Node& m_owner;
        const float m_default, m_min, m_max;
        const bool m_audioRate;
        std::atomic<float> m_published;
        // audio thread
        float m_value;
        int64_t m_valueFrame{-1};         // the frame m_value belongs to
        ParamEvent *m_first{nullptr}, *m_last{nullptr};
        Edge* m_liveIn{nullptr};
    };

    class Node : public Reclaimable
    {
    public:
        explicit Node(Context& ctx);
        ~Node() override;

        Context& context() { return m_ctx; }
        void* user{nullptr};              // the JavaScript wrapper; control thread only

        // ---- audio thread
        struct Input
        {
            const float* ch[kMaxChannels];
            int channels;
            bool silent;
        };
        void pull();
        bool isSilent() const { return m_silent || !m_bus; }
        int channels() const { return m_channels; }
        const float* channel(int c) const { return m_bus->ch[c < m_channels ? c : 0]; }

    protected:
        friend class Context;
        friend class Param;
        virtual void process() = 0;
        virtual bool tailDone() const { return true; }   // nothing left to say after the inputs went away
        virtual void onDormant() {}
        virtual void configure(Command& /*c*/) {}        // type, buffer, curve ... changes, applied between quanta
        virtual SourceNode* asSource() { return nullptr; }

        Input mixInputs(Bus& scratch);
        float* out(int c) { return m_bus->ch[c]; }
        void setSilent() { m_silent = true; }
        void setOutput(int channels) { m_channels = channels; m_silent = false; }

        Context& m_ctx;

    private:
        // control thread
        Node *m_allPrev{nullptr}, *m_allNext{nullptr};
        // audio thread
        Bus* m_bus{nullptr};
        Edge* m_liveIn{nullptr};
        Edge* m_out{nullptr};
        Node* m_idleNext{nullptr};
        int64_t m_lastFrame{-1};
        int m_channels{1};
        int m_liveCount{0};               // live edges into this node (not into its parameters)
        int m_edgeCount{0};               // all edges into this node or its parameters
        bool m_silent{true};
        bool m_active{false};
        bool m_everActive{false};
        bool m_idleQueued{false};
        bool m_released{false};           // JavaScript has let go of it
        bool m_dead{false};
    };

    class SourceNode : public Node
    {
    public:
        explicit SourceNode(Context& ctx) : Node{ctx} {}
        // ---- control thread
        bool started() const { return m_startedCtl; }
        void start(double when, double offset = 0, double duration = -1);
        void stop(double when);
        SourceNode* endedNext{nullptr};

    protected:
        friend class Context;
        SourceNode* asSource() override { return this; }
        virtual void onStart(double /*offset*/, double /*duration*/) {}
        // Returns the number of frames to render from `offset`; `startOffset` is the sub-sample start position
        // (negative: the source should already have been running for that part of a frame).
        int schedule(int& offset, double& startOffset);
        void finish();

        enum class State : uint8_t
        {
            Idle,
            Scheduled,
            Playing,
            Finished
        } m_state{State::Idle};
        double m_startTime{0};
        double m_endTime{-1};
        int64_t m_startFrame{0}, m_endFrame{-1};

    private:
        bool m_startedCtl{false};
        bool m_endedReported{false};
        SourceNode *m_playPrev{nullptr}, *m_playNext{nullptr};
        SourceNode** m_list{nullptr};     // which of the context's lists it is in
    };

    class DestinationNode;

    class Context
    {
    public:
        explicit Context(float sampleRate);
        ~Context();                       // the audio thread must have stopped
        Context(const Context&) = delete;
        Context& operator=(const Context&) = delete;

        float sampleRate() const { return m_sampleRate; }

        // ---- control thread
        double currentTime() const { return static_cast<double>(m_frame.load(std::memory_order_acquire)) / m_sampleRate; }
        Node& destination();
        template<typename T, typename... Args>
        T* create(Args&&... args)
        {
            T* n = new T(*this, std::forward<Args>(args)...);
            adopt(n);
            return n;
        }
        void connect(Node& src, Node& dst);
        void connect(Node& src, Param& dst);
        void disconnect(Node& src);
        void disconnect(Node& src, Node& dst);
        void disconnect(Node& src, Param& dst);
        void release(Node* node);         // the caller will not touch the node again
        void post(Command* c) { m_commands.push(c); }
        // Deletes what the audio thread has finished with and reports sources that ended. Call it regularly.
        void drain(const std::function<void(SourceNode&)>& onEnded);
        int liveNodes() const { return m_nodeCount; }

        // ---- audio thread
        // Renders one quantum into two planar channels.
        void render(float* left, float* right);
        int64_t frame() const { return m_now; }
        double timeOf(int64_t frame) const { return static_cast<double>(frame) / m_sampleRate; }
        void reclaim(Reclaimable* r) { m_garbage.push(r); }
        int activeNodes() const { return m_activeCount.load(std::memory_order_relaxed); }

    private:
        friend class Node;
        friend class SourceNode;
        friend class Param;

        void adopt(Node* n);
        void forget(Node& n);
        void ensureBuses();
        // audio thread
        void apply(Command* c);
        void connectEdge(Edge* e);
        void removeEdge(Edge* e);         // unlinks from both ends and reclaims it
        void removeOutputs(Node& n);
        void linkLive(Edge* e);
        void unlinkLive(Edge* e);
        void activate(Node& n);
        void deactivate(Node& n);
        void queueIdle(Node& n);
        void settle();                    // deactivates and destroys what went idle during the quantum
        void maybeDestroy(Node& n);
        bool takeBus(Node& n);
        void returnBus(Node& n);
        void wakeSources();
        void sweepSources();
        void enlist(SourceNode& s, SourceNode*& list);
        void delist(SourceNode& s);
        void startSource(SourceNode& s, double when, double offset, double duration);

        const float m_sampleRate;
        std::atomic<int64_t> m_frame{0};
        LockFreeStack<Reclaimable, &Reclaimable::rnext> m_commands;   // Command objects
        LockFreeStack<Reclaimable, &Reclaimable::rnext> m_garbage;
        LockFreeStack<SourceNode, &SourceNode::endedNext> m_ended;

        // control thread
        Node* m_all{nullptr};
        int m_nodeCount{0};
        int64_t m_created{0}, m_busesSent{0};
        BusChunk* m_chunks{nullptr};
        DestinationNode* m_destination{nullptr};

        // audio thread
        int64_t m_now{0};
        uint32_t m_quanta{0};
        Bus* m_freeBuses{nullptr};
        Node* m_idle{nullptr};
        SourceNode* m_waiting{nullptr};   // started, but the start time is still a little ahead
        SourceNode* m_later{nullptr};     // ... far ahead: looked at less often
        SourceNode* m_playing{nullptr};
        std::atomic<int64_t> m_busesReceived{0}, m_busesFree{0}, m_settledNodes{0};
        std::atomic<int> m_activeCount{0};
    };

    int64_t timeToFrameRoundUp(double time, double sampleRate);
    int64_t timeToFrameNearest(double time, double sampleRate);
}
