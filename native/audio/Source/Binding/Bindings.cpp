#include "Bindings.h"

#include "../Core/Nodes.h"
#include "../Output/Player.h"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <ctime>
#include <functional>
#include <memory>
#include <string>
#include <thread>
#include <unordered_set>
#include <vector>

namespace nva
{
    namespace
    {
        // Roughly what one node costs outside the JavaScript heap. Told to the engine, so that the garbage collector
        // sees a reason to run: the wrappers alone look tiny.
        constexpr int64_t kNodeBytes = 1500;

        double threadSeconds()
        {
#if defined(CLOCK_THREAD_CPUTIME_ID)
            timespec t;
            clock_gettime(CLOCK_THREAD_CPUTIME_ID, &t);
            return static_cast<double>(t.tv_sec) + static_cast<double>(t.tv_nsec) * 1e-9;
#else
            return static_cast<double>(std::clock()) / CLOCKS_PER_SEC;
#endif
        }

        double number(const Napi::Value& v, double fallback)
        {
            return v.IsUndefined() || v.IsNull() ? fallback : v.ToNumber().DoubleValue();
        }

        [[noreturn]] void fail(Napi::Env env, const char* message) { throw Napi::Error::New(env, message); }
        [[noreturn]] void typeError(Napi::Env env, const char* message) { throw Napi::TypeError::New(env, message); }

        float finite(const Napi::CallbackInfo& info, size_t i, const char* what)
        {
            const double v = number(info[i], NAN);
            if (!std::isfinite(v))
            {
                typeError(info.Env(), what);
            }
            return static_cast<float>(v);
        }

        double seconds(const Napi::CallbackInfo& info, size_t i, const char* what)
        {
            const double v = number(info[i], NAN);
            if (!std::isfinite(v))
            {
                typeError(info.Env(), what);
            }
            if (v < 0)
            {
                throw Napi::RangeError::New(info.Env(), what);
            }
            return v;
        }

        // A context with everything that keeps it running. Shared by all wrappers that point into it.
        struct Session
        {
            std::unique_ptr<Player> player;       // real time ...
            std::unique_ptr<Context> offline;     // ... or not
            int channels{2}, length{0};
            bool closed{false};
            std::thread worker;
            std::atomic<bool> rendered{false};
            std::vector<float> result[kMaxChannels];
            double cpuSeconds{0}, worstQuantum{0}, activeNodes{0};   // measured while rendering offline
            int64_t unreported{0};

            Context& context() { return player ? player->context() : *offline; }
            ~Session()
            {
                if (worker.joinable())
                {
                    worker.join();
                }
                player.reset();   // stops the audio thread before the context goes
                offline.reset();
            }
        };
        using SessionPtr = std::shared_ptr<Session>;

        // Keeps a node alive while the wrapper of the node or of one of its parameters exists.
        struct NodeHandle
        {
            SessionPtr session;
            Node* node;
            ~NodeHandle() { session->context().release(node); }
        };

        class AudioObject;

        struct Classes
        {
            Napi::FunctionReference audioBuffer, param, nodes[16], offline;
            std::unordered_set<const void*> objects;   // live AudioObjects, to recognise arguments
        };

        // One per JavaScript environment, reachable from every constructor through its data pointer.
        struct ClassData
        {
            std::shared_ptr<Classes> classes;
            int kind;
        };

        // ------------------------------------------------------------ AudioBuffer

        class JsSampleBuffer final : public SampleBuffer
        {
        public:
            std::vector<Napi::Reference<Napi::Float32Array>> arrays;
        };

        enum Kind
        {
            kDestination,
            kGain,
            kOscillator,
            kBufferSource,
            kBiquad,
            kWaveShaper,
            kStereoPanner,
            kDelay,
            kConvolver,
            kCompressor,
            kNodeKinds,
            kParam,
            kBuffer
        };

        const char* const kWaveNames[] = {"sine", "square", "sawtooth", "triangle"};
        const char* const kFilterNames[] = {"lowpass", "highpass", "bandpass", "lowshelf", "highshelf", "peaking", "notch", "allpass"};

        // Nodes, parameters and buffers share one C++ class, so that connect() can tell what it was given.
        class AudioObject final : public Napi::ObjectWrap<AudioObject>
        {
        public:
            explicit AudioObject(const Napi::CallbackInfo& info)
                : Napi::ObjectWrap<AudioObject>{info}
                , m_classes{static_cast<ClassData*>(info.Data())->classes}
                , m_kind{static_cast<Kind>(static_cast<ClassData*>(info.Data())->kind)}
            {
                if (m_kind == kBuffer)
                {
                    constructBuffer(info);
                }
                else if (!info[0].IsExternal())
                {
                    typeError(info.Env(), "Illegal constructor");
                }
                else if (m_kind == kParam)
                {
                    m_param = info[0].As<Napi::External<Param>>().Data();
                    m_handle = *info[1].As<Napi::External<std::shared_ptr<NodeHandle>>>().Data();
                }
                else
                {
                    m_node = info[0].As<Napi::External<Node>>().Data();
                    m_session = *info[1].As<Napi::External<SessionPtr>>().Data();
                    if (m_kind != kDestination)
                    {
                        m_node->user = this;
                        m_handle = std::shared_ptr<NodeHandle>{new NodeHandle{m_session, m_node}};
                    }
                }
                m_classes->objects.insert(this);
            }

            ~AudioObject() override
            {
                m_classes->objects.erase(this);
                if (m_kind < kNodeKinds && m_node && m_kind != kDestination)
                {
                    m_node->user = nullptr;
                }
                if (m_buffer)
                {
                    m_buffer->unref();
                }
            }

            static AudioObject* from(const std::shared_ptr<Classes>& classes, const Napi::Value& v)
            {
                if (!v.IsObject())
                {
                    return nullptr;
                }
                void* p = nullptr;
                if (napi_unwrap(v.Env(), v, &p) != napi_ok || !p)
                {
                    return nullptr;
                }
                auto* o = static_cast<AudioObject*>(p);
                return classes->objects.count(o) ? o : nullptr;
            }

            // ---- classes
            using Property = Napi::ClassPropertyDescriptor<AudioObject>;

            template<int Index>
            static Property param(const char* name) { return InstanceAccessor<&AudioObject::getParam<Index>>(name); }

            static Napi::Function define(Napi::Env env, const std::shared_ptr<Classes>& classes, Kind kind)
            {
                std::vector<Property> p;
                const char* name = "";
                if (kind < kNodeKinds)
                {
                    p = {
                        InstanceMethod<&AudioObject::connect>("connect"),
                        InstanceMethod<&AudioObject::disconnect>("disconnect"),
                        InstanceValue("numberOfInputs", Napi::Number::New(env, kind == kOscillator || kind == kBufferSource ? 0 : 1)),
                        InstanceValue("numberOfOutputs", Napi::Number::New(env, kind == kDestination ? 0 : 1)),
                    };
                }
                auto add = [&p](std::initializer_list<Property> more) { p.insert(p.end(), more); };
                switch (kind)
                {
                    case kDestination:
                        name = "AudioDestinationNode";
                        add({InstanceValue("maxChannelCount", Napi::Number::New(env, 2))});
                        break;
                    case kGain:
                        name = "GainNode";
                        add({param<0>("gain")});
                        break;
                    case kOscillator:
                        name = "OscillatorNode";
                        add({param<0>("frequency"), param<1>("detune"), InstanceAccessor<&AudioObject::getType, &AudioObject::setType>("type")});
                        break;
                    case kBufferSource:
                        name = "AudioBufferSourceNode";
                        add({param<0>("playbackRate"), param<1>("detune"), InstanceAccessor<&AudioObject::getBuffer, &AudioObject::setBuffer>("buffer"),
                            InstanceAccessor<&AudioObject::getLoop, &AudioObject::setLoop>("loop"), InstanceAccessor<&AudioObject::getLoopStart, &AudioObject::setLoopStart>("loopStart"),
                            InstanceAccessor<&AudioObject::getLoopEnd, &AudioObject::setLoopEnd>("loopEnd")});
                        break;
                    case kBiquad:
                        name = "BiquadFilterNode";
                        add({param<0>("frequency"), param<1>("detune"), param<2>("Q"), param<3>("gain"), InstanceAccessor<&AudioObject::getType, &AudioObject::setType>("type")});
                        break;
                    case kWaveShaper:
                        name = "WaveShaperNode";
                        add({InstanceAccessor<&AudioObject::getCurve, &AudioObject::setCurve>("curve"), InstanceAccessor<&AudioObject::getOversample, &AudioObject::setOversample>("oversample")});
                        break;
                    case kStereoPanner:
                        name = "StereoPannerNode";
                        add({param<0>("pan")});
                        break;
                    case kDelay:
                        name = "DelayNode";
                        add({param<0>("delayTime")});
                        break;
                    case kConvolver:
                        name = "ConvolverNode";
                        add({InstanceAccessor<&AudioObject::getBuffer, &AudioObject::setBuffer>("buffer"), InstanceAccessor<&AudioObject::getNormalize, &AudioObject::setNormalize>("normalize")});
                        break;
                    case kCompressor:
                        name = "DynamicsCompressorNode";
                        add({param<0>("threshold"), param<1>("knee"), param<2>("ratio"), param<3>("attack"), param<4>("release"), InstanceAccessor<&AudioObject::getReduction>("reduction")});
                        break;
                    case kParam:
                        name = "AudioParam";
                        add({InstanceAccessor<&AudioObject::getValue, &AudioObject::setValue>("value"), InstanceAccessor<&AudioObject::getDefaultValue>("defaultValue"),
                            InstanceAccessor<&AudioObject::getMinValue>("minValue"), InstanceAccessor<&AudioObject::getMaxValue>("maxValue"), InstanceAccessor<&AudioObject::getRate>("automationRate"),
                            InstanceMethod<&AudioObject::setValueAtTime>("setValueAtTime"), InstanceMethod<&AudioObject::linearRamp>("linearRampToValueAtTime"),
                            InstanceMethod<&AudioObject::exponentialRamp>("exponentialRampToValueAtTime"), InstanceMethod<&AudioObject::setTarget>("setTargetAtTime"),
                            InstanceMethod<&AudioObject::cancel>("cancelScheduledValues")});
                        break;
                    case kBuffer:
                        name = "AudioBuffer";
                        add({InstanceAccessor<&AudioObject::getSampleRate>("sampleRate"), InstanceAccessor<&AudioObject::getLength>("length"), InstanceAccessor<&AudioObject::getDuration>("duration"),
                            InstanceAccessor<&AudioObject::getChannels>("numberOfChannels"), InstanceMethod<&AudioObject::getChannelData>("getChannelData"),
                            InstanceMethod<&AudioObject::copyFrom>("copyFromChannel"), InstanceMethod<&AudioObject::copyTo>("copyToChannel")});
                        break;
                    default:
                        break;
                }
                if (kind == kOscillator || kind == kBufferSource)
                {
                    add({InstanceMethod<&AudioObject::start>("start"), InstanceMethod<&AudioObject::stop>("stop"), InstanceAccessor<&AudioObject::getOnEnded, &AudioObject::setOnEnded>("onended")});
                }
                // Lives as long as the class, that is, as long as the environment.
                auto* data = new ClassData{classes, kind};
                Napi::Function f = DefineClass(env, name, p, data);
                return f;
            }

            // The audio thread has finished with this source. Returns true if ended() has to be called.
            bool markEnded()
            {
                m_endedSeen = true;
                return m_held;
            }
            void ended()
            {
                Napi::Env env = Env();
                Napi::HandleScope scope{env};
                Napi::Object self = Value();
                Napi::Value callback = m_onEnded.IsEmpty() ? env.Undefined() : m_onEnded.Value();
                m_onEnded.Reset();   // it cannot run again, and it may refer to this object
                m_held = false;
                Unref();
                if (callback.IsFunction())
                {
                    Napi::Object event = Napi::Object::New(env);
                    event.Set("type", Napi::String::New(env, "ended"));
                    event.Set("target", self);
                    callback.As<Napi::Function>().Call(self, {event});
                }
            }

            const SampleBuffer* samples() const { return m_buffer; }

        private:
            template<typename T>
            T& node() { return *static_cast<T*>(m_node); }
            SourceNode& source() { return *static_cast<SourceNode*>(m_node); }
            Context& context() { return m_session->context(); }

            // ---- AudioNode
            Napi::Value connect(const Napi::CallbackInfo& info)
            {
                AudioObject* to = from(m_classes, info[0]);
                if (to && to->m_kind < kNodeKinds)
                {
                    if (to->m_session != m_session)
                    {
                        fail(info.Env(), "cannot connect to a node of a different context");
                    }
                    context().connect(*m_node, *to->m_node);
                    return info[0];
                }
                if (to && to->m_kind == kParam)
                {
                    if (to->m_handle->session != m_session)
                    {
                        fail(info.Env(), "cannot connect to a parameter of a different context");
                    }
                    context().connect(*m_node, *to->m_param);
                    return info.Env().Undefined();
                }
                typeError(info.Env(), "connect: the destination is neither an AudioNode nor an AudioParam");
            }

            void disconnect(const Napi::CallbackInfo& info)
            {
                if (info.Length() == 0 || info[0].IsUndefined() || info[0].IsNumber())
                {
                    context().disconnect(*m_node);
                    return;
                }
                AudioObject* to = from(m_classes, info[0]);
                if (to && to->m_kind < kNodeKinds)
                {
                    context().disconnect(*m_node, *to->m_node);
                }
                else if (to && to->m_kind == kParam)
                {
                    context().disconnect(*m_node, *to->m_param);
                }
                else
                {
                    typeError(info.Env(), "disconnect: not an AudioNode or AudioParam");
                }
            }

            Param* paramAt(int i)
            {
                switch (m_kind)
                {
                    case kGain: return &node<GainNode>().gain;
                    case kOscillator: return i == 0 ? &node<OscillatorNode>().frequency : &node<OscillatorNode>().detune;
                    case kBufferSource: return i == 0 ? &node<BufferSourceNode>().playbackRate : &node<BufferSourceNode>().detune;
                    case kBiquad:
                    {
                        auto& b = node<BiquadFilterNode>();
                        return i == 0 ? &b.frequency : i == 1 ? &b.detune : i == 2 ? &b.Q : &b.gain;
                    }
                    case kStereoPanner: return &node<StereoPannerNode>().pan;
                    case kDelay: return &node<DelayNode>().delayTime;
                    case kCompressor:
                    {
                        auto& c = node<DynamicsCompressorNode>();
                        return i == 0 ? &c.threshold : i == 1 ? &c.knee : i == 2 ? &c.ratio : i == 3 ? &c.attack : &c.release;
                    }
                    default: return nullptr;
                }
            }

            template<int Index>
            Napi::Value getParam(const Napi::CallbackInfo& info)
            {
                // Made on first use. The parameter object holds the native node, not this wrapper: no cycle.
                if (m_params[Index].IsEmpty())
                {
                    Napi::Env env = info.Env();
                    Param* p = paramAt(Index);
                    m_params[Index] = Napi::Persistent(m_classes->param.New({Napi::External<Param>::New(env, p), Napi::External<std::shared_ptr<NodeHandle>>::New(env, &m_handle)}));
                }
                return m_params[Index].Value();
            }

            // ---- sources
            void hold()
            {
                // Like a browser, keep a playing source alive for its onended even if the page dropped it.
                if (!m_held && source().started() && !m_onEnded.IsEmpty() && !m_endedSeen)
                {
                    m_held = true;
                    Ref();
                }
            }
            void start(const Napi::CallbackInfo& info)
            {
                if (source().started())
                {
                    fail(info.Env(), "InvalidStateError: cannot call start more than once");
                }
                const double when = info[0].IsUndefined() ? 0 : seconds(info, 0, "start: the time must be a finite non-negative number");
                double offset = 0, duration = -1;
                if (m_kind == kBufferSource)
                {
                    offset = info[1].IsUndefined() ? 0 : seconds(info, 1, "start: the offset must be a finite non-negative number");
                    duration = info[2].IsUndefined() ? -1 : seconds(info, 2, "start: the duration must be a finite non-negative number");
                }
                source().start(when, offset, duration);
                hold();
            }
            void stop(const Napi::CallbackInfo& info)
            {
                if (!source().started())
                {
                    fail(info.Env(), "InvalidStateError: cannot call stop without calling start first");
                }
                source().stop(info[0].IsUndefined() ? 0 : seconds(info, 0, "stop: the time must be a finite non-negative number"));
            }
            Napi::Value getOnEnded(const Napi::CallbackInfo& info) { return m_onEnded.IsEmpty() ? info.Env().Null() : Napi::Value{m_onEnded.Value()}; }
            void setOnEnded(const Napi::CallbackInfo&, const Napi::Value& v)
            {
                if (v.IsFunction())
                {
                    if (!m_endedSeen)
                    {
                        m_onEnded = Napi::Persistent(v.As<Napi::Function>());
                        hold();
                    }
                }
                else
                {
                    m_onEnded.Reset();
                }
            }
            Napi::Value getType(const Napi::CallbackInfo& info) { return Napi::String::New(info.Env(), m_kind == kOscillator ? kWaveNames[m_type] : kFilterNames[m_type]); }
            void setType(const Napi::CallbackInfo&, const Napi::Value& v)
            {
                const std::string name = v.ToString().Utf8Value();
                const char* const* names = m_kind == kOscillator ? kWaveNames : kFilterNames;
                const int count = m_kind == kOscillator ? 4 : 8;
                for (int i = 0; i < count; i++)
                {
                    if (name == names[i])
                    {
                        if (i != m_type)
                        {
                            m_type = i;
                            if (m_kind == kOscillator)
                            {
                                node<OscillatorNode>().setType(static_cast<WaveType>(i));
                            }
                            else
                            {
                                node<BiquadFilterNode>().setType(static_cast<FilterType>(i));
                            }
                        }
                        return;
                    }
                }
                // Unknown names are ignored, as enumerations are in a browser.
            }

            // ---- AudioBufferSourceNode, ConvolverNode
            Napi::Value getBuffer(const Napi::CallbackInfo& info) { return m_bufferObject.IsEmpty() ? info.Env().Null() : Napi::Value{m_bufferObject.Value()}; }
            void setBuffer(const Napi::CallbackInfo& info, const Napi::Value& v)
            {
                AudioObject* b = from(m_classes, v);
                if (!v.IsNull() && !(b && b->m_kind == kBuffer))
                {
                    typeError(info.Env(), "buffer: not an AudioBuffer");
                }
                if (m_kind == kBufferSource)
                {
                    if (b && !m_bufferObject.IsEmpty())
                    {
                        fail(info.Env(), "InvalidStateError: the buffer can only be set once");
                    }
                    node<BufferSourceNode>().setBuffer(b ? b->m_buffer : nullptr);
                }
                else
                {
                    node<ConvolverNode>().setResponse(b ? b->m_buffer : nullptr, m_normalize);
                }
                if (b)
                {
                    m_bufferObject = Napi::Persistent(v.As<Napi::Object>());
                }
                else
                {
                    m_bufferObject.Reset();
                }
            }
            void sendLoop() { node<BufferSourceNode>().setLoop(m_loop, m_loopStart, m_loopEnd); }
            Napi::Value getLoop(const Napi::CallbackInfo& info) { return Napi::Boolean::New(info.Env(), m_loop); }
            void setLoop(const Napi::CallbackInfo&, const Napi::Value& v)
            {
                m_loop = v.ToBoolean().Value();
                sendLoop();
            }
            Napi::Value getLoopStart(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), m_loopStart); }
            void setLoopStart(const Napi::CallbackInfo&, const Napi::Value& v)
            {
                m_loopStart = number(v, 0);
                sendLoop();
            }
            Napi::Value getLoopEnd(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), m_loopEnd); }
            void setLoopEnd(const Napi::CallbackInfo&, const Napi::Value& v)
            {
                m_loopEnd = number(v, 0);
                sendLoop();
            }
            Napi::Value getNormalize(const Napi::CallbackInfo& info) { return Napi::Boolean::New(info.Env(), m_normalize); }
            void setNormalize(const Napi::CallbackInfo&, const Napi::Value& v) { m_normalize = v.ToBoolean().Value(); }

            // ---- WaveShaperNode, DynamicsCompressorNode
            Napi::Value getCurve(const Napi::CallbackInfo& info) { return m_curve.IsEmpty() ? info.Env().Null() : Napi::Value{m_curve.Value()}; }
            void setCurve(const Napi::CallbackInfo& info, const Napi::Value& v)
            {
                if (v.IsNull() || v.IsUndefined())
                {
                    m_curve.Reset();
                    node<WaveShaperNode>().setCurve(nullptr, 0);
                    return;
                }
                if (!v.IsTypedArray() || v.As<Napi::TypedArray>().TypedArrayType() != napi_float32_array || v.As<Napi::TypedArray>().ElementLength() < 2)
                {
                    typeError(info.Env(), "curve: a Float32Array with two or more values is needed");
                }
                auto a = v.As<Napi::Float32Array>();
                node<WaveShaperNode>().setCurve(a.Data(), static_cast<int>(a.ElementLength()));
                m_curve = Napi::Persistent(v.As<Napi::Object>());
            }
            Napi::Value getOversample(const Napi::CallbackInfo& info) { return Napi::String::New(info.Env(), "none"); }
            void setOversample(const Napi::CallbackInfo& info, const Napi::Value& v)
            {
                if (v.ToString().Utf8Value() != "none")
                {
                    fail(info.Env(), "NotSupportedError: oversample is not implemented");
                }
            }
            Napi::Value getReduction(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), node<DynamicsCompressorNode>().reduction()); }

            // ---- AudioParam
            Napi::Value getValue(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), m_param->value()); }
            void setValue(const Napi::CallbackInfo& info, const Napi::Value& v)
            {
                const double x = number(v, NAN);
                if (!std::isfinite(x))
                {
                    typeError(info.Env(), "AudioParam.value: the provided value is non-finite");
                }
                m_param->setValue(static_cast<float>(x));
            }
            Napi::Value getDefaultValue(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), m_param->defaultValue()); }
            Napi::Value getMinValue(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), m_param->minValue()); }
            Napi::Value getMaxValue(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), m_param->maxValue()); }
            Napi::Value getRate(const Napi::CallbackInfo& info) { return Napi::String::New(info.Env(), m_param->audioRate() ? "a-rate" : "k-rate"); }
            Napi::Value setValueAtTime(const Napi::CallbackInfo& info)
            {
                const float v = finite(info, 0, "setValueAtTime: the value is non-finite");
                m_param->setValueAtTime(v, seconds(info, 1, "setValueAtTime: the time must be a finite non-negative number"));
                return info.This();
            }
            Napi::Value linearRamp(const Napi::CallbackInfo& info)
            {
                const float v = finite(info, 0, "linearRampToValueAtTime: the value is non-finite");
                m_param->linearRampToValueAtTime(v, seconds(info, 1, "linearRampToValueAtTime: the time must be a finite non-negative number"));
                return info.This();
            }
            Napi::Value exponentialRamp(const Napi::CallbackInfo& info)
            {
                const float v = finite(info, 0, "exponentialRampToValueAtTime: the value is non-finite");
                if (v == 0)
                {
                    throw Napi::RangeError::New(info.Env(), "exponentialRampToValueAtTime: the value must not be 0");
                }
                m_param->exponentialRampToValueAtTime(v, seconds(info, 1, "exponentialRampToValueAtTime: the time must be a finite non-negative number"));
                return info.This();
            }
            Napi::Value setTarget(const Napi::CallbackInfo& info)
            {
                const float v = finite(info, 0, "setTargetAtTime: the value is non-finite");
                const double t = seconds(info, 1, "setTargetAtTime: the time must be a finite non-negative number");
                m_param->setTargetAtTime(v, t, seconds(info, 2, "setTargetAtTime: the time constant must be a finite non-negative number"));
                return info.This();
            }
            Napi::Value cancel(const Napi::CallbackInfo& info)
            {
                m_param->cancelScheduledValues(seconds(info, 0, "cancelScheduledValues: the time must be a finite non-negative number"));
                return info.This();
            }

            // ---- AudioBuffer
            void constructBuffer(const Napi::CallbackInfo& info)
            {
                Napi::Env env = info.Env();
                double channels, length, rate;
                if (info[0].IsObject())
                {
                    auto o = info[0].As<Napi::Object>();
                    channels = number(o.Get("numberOfChannels"), 1);
                    length = number(o.Get("length"), NAN);
                    rate = number(o.Get("sampleRate"), NAN);
                }
                else
                {
                    channels = number(info[0], NAN);
                    length = number(info[1], NAN);
                    rate = number(info[2], NAN);
                }
                if (!(channels >= 1) || !(length >= 1) || !(length < 2147483647.0))
                {
                    fail(env, "NotSupportedError: AudioBuffer needs at least one channel and one frame");
                }
                if (channels > kMaxChannels)
                {
                    fail(env, "NotSupportedError: AudioBuffer supports one or two channels");
                }
                if (!(rate >= 3000 && rate <= 768000))
                {
                    fail(env, "NotSupportedError: AudioBuffer sample rate out of range");
                }
                m_buffer = new JsSampleBuffer;
                m_buffer->channels = static_cast<int>(channels);
                m_buffer->length = static_cast<int>(length);
                m_buffer->sampleRate = static_cast<float>(rate);
                for (int c = 0; c < m_buffer->channels; c++)
                {
                    // The audio thread reads this memory directly. It stays put as long as the reference exists.
                    Napi::Float32Array a = Napi::Float32Array::New(env, static_cast<size_t>(m_buffer->length));
                    m_buffer->data[c] = a.Data();
                    m_buffer->arrays.push_back(Napi::Reference<Napi::Float32Array>::New(a, 1));
                }
            }
            Napi::Value getSampleRate(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), m_buffer->sampleRate); }
            Napi::Value getLength(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), m_buffer->length); }
            Napi::Value getDuration(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), m_buffer->length / static_cast<double>(m_buffer->sampleRate)); }
            Napi::Value getChannels(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), m_buffer->channels); }
            size_t channelAt(const Napi::CallbackInfo& info, size_t i)
            {
                const double c = number(info[i], NAN);
                if (!(c >= 0 && c < m_buffer->channels))
                {
                    fail(info.Env(), "IndexSizeError: channel index out of range");
                }
                return static_cast<size_t>(c);
            }
            Napi::Value getChannelData(const Napi::CallbackInfo& info) { return m_buffer->arrays[channelAt(info, 0)].Value(); }
            void copyFrom(const Napi::CallbackInfo& info) { copy(info, false); }
            void copyTo(const Napi::CallbackInfo& info) { copy(info, true); }
            void copy(const Napi::CallbackInfo& info, bool in)
            {
                if (!info[0].IsTypedArray() || info[0].As<Napi::TypedArray>().TypedArrayType() != napi_float32_array)
                {
                    typeError(info.Env(), "a Float32Array is needed");
                }
                auto a = info[0].As<Napi::Float32Array>();
                const size_t c = channelAt(info, 1), start = static_cast<size_t>(std::max(0.0, number(info[2], 0))), length = static_cast<size_t>(m_buffer->length);
                if (start < length)
                {
                    float* mine = const_cast<float*>(m_buffer->data[c]) + start;
                    const size_t n = std::min(a.ElementLength(), length - start) * sizeof(float);
                    std::memcpy(in ? mine : a.Data(), in ? a.Data() : mine, n);
                }
            }

            std::shared_ptr<Classes> m_classes;
            const Kind m_kind;
            // nodes
            SessionPtr m_session;
            Node* m_node{nullptr};
            std::shared_ptr<NodeHandle> m_handle;
            Napi::ObjectReference m_params[5];
            Napi::FunctionReference m_onEnded;
            Napi::ObjectReference m_bufferObject, m_curve;
            int m_type{0};
            bool m_held{false}, m_endedSeen{false}, m_loop{false}, m_normalize{true};
            double m_loopStart{0}, m_loopEnd{0};
            // parameters
            Param* m_param{nullptr};
            // buffers
            JsSampleBuffer* m_buffer{nullptr};
        };

        // ------------------------------------------------------------ contexts

        // Takes back what the audio thread is done with and runs onended handlers.
        void service(Napi::Env env, Session& s)
        {
            std::vector<AudioObject*> ended;
            s.context().drain([&ended](SourceNode& n) {
                auto* o = static_cast<AudioObject*>(n.user);
                if (o && o->markEnded())
                {
                    ended.push_back(o);   // it holds a reference to itself, so no callback can make it go away
                }
            });
            std::unique_ptr<Napi::Error> error;
            for (AudioObject* o : ended)
            {
                try
                {
                    o->ended();
                }
                catch (const Napi::Error& e)
                {
                    error = std::make_unique<Napi::Error>(e);
                }
            }
            if (s.player)
            {
                s.player->maintain();
            }
            if (error)
            {
                throw Napi::Error{*error};
            }
            static_cast<void>(env);
        }

        // Runs `tick` every `ms` milliseconds until it returns false.
        void every(Napi::Env env, int ms, std::function<bool(Napi::Env)> tick)
        {
            auto id = std::make_shared<Napi::Reference<Napi::Value>>();
            Napi::Object global = env.Global();
            if (!global.Get("setInterval").IsFunction())
            {
                fail(env, "AudioContext needs setInterval");
            }
            auto f = Napi::Function::New(env, [id, tick](const Napi::CallbackInfo& info) {
                if (!tick(info.Env()))
                {
                    info.Env().Global().Get("clearInterval").As<Napi::Function>().Call({id->Value().As<Napi::Object>().Get("id")});
                }
            });
            Napi::Value timer = global.Get("setInterval").As<Napi::Function>().Call({f, Napi::Number::New(env, ms)});
            if (timer.IsObject() && timer.As<Napi::Object>().Get("unref").IsFunction() && ms > 5)
            {
                timer.As<Napi::Object>().Get("unref").As<Napi::Function>().Call(timer, {});   // Node: do not keep the process alive
            }
            Napi::Object box = Napi::Object::New(env);
            box.Set("id", timer);
            *id = Napi::Reference<Napi::Value>::New(box, 1);
        }

        class ContextObject final : public Napi::ObjectWrap<ContextObject>
        {
        public:
            explicit ContextObject(const Napi::CallbackInfo& info)
                : Napi::ObjectWrap<ContextObject>{info}
                , m_classes{static_cast<ClassData*>(info.Data())->classes}
                , m_session{std::make_shared<Session>()}
            {
                Napi::Env env = info.Env();
                if (static_cast<ClassData*>(info.Data())->kind)
                {
                    double channels = number(info[0], NAN), length = number(info[1], NAN), rate = number(info[2], NAN);
                    if (info[0].IsObject())
                    {
                        auto o = info[0].As<Napi::Object>();
                        channels = number(o.Get("numberOfChannels"), 1);
                        length = number(o.Get("length"), NAN);
                        rate = number(o.Get("sampleRate"), NAN);
                    }
                    if (!(channels >= 1 && channels <= kMaxChannels) || !(length >= 1 && length < 2147483647.0) || !(rate >= 3000 && rate <= 768000))
                    {
                        fail(env, "NotSupportedError: OfflineAudioContext supports one or two channels, at least one frame, 3 to 768 kHz");
                    }
                    m_session->channels = static_cast<int>(channels);
                    m_session->length = static_cast<int>(length);
                    m_session->offline = std::make_unique<Context>(static_cast<float>(rate));
                }
                else
                {
                    m_session->player = std::make_unique<Player>();
                    std::weak_ptr<Session> weak = m_session;
                    every(env, 40, [weak](Napi::Env e) {
                        SessionPtr s = weak.lock();
                        if (!s || s->closed)
                        {
                            return false;
                        }
                        service(e, *s);
                        return true;
                    });
                }
            }

            static Napi::Function define(Napi::Env env, const std::shared_ptr<Classes>& classes, bool offline)
            {
                std::vector<Napi::ClassPropertyDescriptor<ContextObject>> p = {
                    InstanceAccessor<&ContextObject::getCurrentTime>("currentTime"),
                    InstanceAccessor<&ContextObject::getSampleRate>("sampleRate"),
                    InstanceAccessor<&ContextObject::getState>("state"),
                    InstanceAccessor<&ContextObject::getDestination>("destination"),
                    InstanceMethod<&ContextObject::createBuffer>("createBuffer"),
                    InstanceMethod<&ContextObject::createDelay>("createDelay"),
                    InstanceMethod<&ContextObject::create<GainNode, kGain>>("createGain"),
                    InstanceMethod<&ContextObject::create<OscillatorNode, kOscillator>>("createOscillator"),
                    InstanceMethod<&ContextObject::create<BufferSourceNode, kBufferSource>>("createBufferSource"),
                    InstanceMethod<&ContextObject::create<BiquadFilterNode, kBiquad>>("createBiquadFilter"),
                    InstanceMethod<&ContextObject::create<WaveShaperNode, kWaveShaper>>("createWaveShaper"),
                    InstanceMethod<&ContextObject::create<StereoPannerNode, kStereoPanner>>("createStereoPanner"),
                    InstanceMethod<&ContextObject::create<ConvolverNode, kConvolver>>("createConvolver"),
                    InstanceMethod<&ContextObject::create<DynamicsCompressorNode, kCompressor>>("createDynamicsCompressor"),
                };
                if (offline)
                {
                    p.push_back(InstanceAccessor<&ContextObject::getLength>("length"));
                    p.push_back(InstanceMethod<&ContextObject::startRendering>("startRendering"));
                    p.push_back(InstanceMethod<&ContextObject::renderInfo>("nvRenderInfo"));
                }
                else
                {
                    p.push_back(InstanceMethod<&ContextObject::resume>("resume"));
                    p.push_back(InstanceMethod<&ContextObject::suspend>("suspend"));
                    p.push_back(InstanceMethod<&ContextObject::close>("close"));
                    p.push_back(InstanceAccessor<&ContextObject::getLatency>("baseLatency"));
                    p.push_back(InstanceAccessor<&ContextObject::getLatency>("outputLatency"));
                    p.push_back(InstanceMethod<&ContextObject::statistics>("nvStatistics"));
                }
                return DefineClass(env, offline ? "OfflineAudioContext" : "AudioContext", p, new ClassData{classes, offline ? 1 : 0});
            }

        private:
            Context& context() { return m_session->context(); }

            Napi::Value wrap(Napi::Env env, Kind kind, Node* n)
            {
                m_session->unreported += kNodeBytes;
                if (m_session->unreported > 256 * kNodeBytes)
                {
                    // Tell the engine about the nodes that exist now, not about every node ever made.
                    const int64_t now = context().liveNodes() * kNodeBytes;
                    int64_t total;
                    napi_adjust_external_memory(env, now - m_reported, &total);
                    m_reported = now;
                    m_session->unreported = 0;
                }
                return m_classes->nodes[kind].New({Napi::External<Node>::New(env, n), Napi::External<SessionPtr>::New(env, &m_session)});
            }

            template<typename T, Kind kind>
            Napi::Value create(const Napi::CallbackInfo& info)
            {
                return wrap(info.Env(), kind, context().template create<T>());
            }

            Napi::Value createDelay(const Napi::CallbackInfo& info)
            {
                const double max = number(info[0], 1.0);
                if (!(max > 0 && max < 180))
                {
                    fail(info.Env(), "NotSupportedError: the maximum delay must be between 0 and 180 seconds");
                }
                return wrap(info.Env(), kDelay, context().create<DelayNode>(max));
            }

            Napi::Value createBuffer(const Napi::CallbackInfo& info) { return m_classes->audioBuffer.New({info[0], info[1], info[2]}); }
            Napi::Value getCurrentTime(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), context().currentTime()); }
            Napi::Value getSampleRate(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), context().sampleRate()); }
            Napi::Value getLength(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), m_session->length); }
            Napi::Value getLatency(const Napi::CallbackInfo& info) { return Napi::Number::New(info.Env(), m_session->player->latency()); }
            Napi::Value getState(const Napi::CallbackInfo& info)
            {
                const Session& s = *m_session;
                return Napi::String::New(info.Env(), s.closed ? "closed" : s.player ? (s.player->running() ? "running" : "suspended") : (m_rendering && !s.rendered) ? "running" : s.rendered ? "closed" : "suspended");
            }
            Napi::Value getDestination(const Napi::CallbackInfo& info)
            {
                if (m_destination.IsEmpty())
                {
                    Napi::Env env = info.Env();
                    m_destination = Napi::Persistent(m_classes->nodes[kDestination].New({Napi::External<Node>::New(env, &context().destination()), Napi::External<SessionPtr>::New(env, &m_session)}));
                }
                return m_destination.Value();
            }

            Napi::Value settled(Napi::Env env)
            {
                auto d = Napi::Promise::Deferred::New(env);
                d.Resolve(env.Undefined());
                return d.Promise();
            }
            Napi::Value resume(const Napi::CallbackInfo& info)
            {
                if (!m_session->closed)
                {
                    m_session->player->resume();
                }
                return settled(info.Env());
            }
            Napi::Value suspend(const Napi::CallbackInfo& info)
            {
                if (!m_session->closed)
                {
                    m_session->player->suspend();
                }
                return settled(info.Env());
            }
            Napi::Value close(const Napi::CallbackInfo& info)
            {
                if (!m_session->closed)
                {
                    m_session->player->close();
                    m_session->closed = true;
                }
                return settled(info.Env());
            }
            // Not part of WebAudio: numbers for a debug overlay.
            Napi::Value statistics(const Napi::CallbackInfo& info)
            {
                Napi::Object o = Napi::Object::New(info.Env());
                o.Set("nodes", Napi::Number::New(info.Env(), context().liveNodes()));
                o.Set("activeNodes", Napi::Number::New(info.Env(), context().activeNodes()));
                o.Set("output", Napi::String::New(info.Env(), m_session->player->outputName()));
                return o;
            }

            Napi::Value renderInfo(const Napi::CallbackInfo& info)
            {
                Napi::Env env = info.Env();
                Napi::Object o = Napi::Object::New(env);
                const Session& s = *m_session;
                const double audio = s.length / static_cast<double>(s.offline->sampleRate());
                o.Set("cpuMsPerSecond", Napi::Number::New(env, s.rendered ? s.cpuSeconds * 1000 / audio : 0));
                o.Set("worstQuantumUs", Napi::Number::New(env, s.rendered ? s.worstQuantum * 1e6 : 0));
                o.Set("activeNodes", Napi::Number::New(env, s.rendered ? s.activeNodes : 0));
                return o;
            }

            Napi::Value startRendering(const Napi::CallbackInfo& info)
            {
                Napi::Env env = info.Env();
                if (m_rendering)
                {
                    fail(env, "InvalidStateError: cannot call startRendering more than once");
                }
                m_rendering = true;
                auto deferred = std::make_shared<Napi::Promise::Deferred>(Napi::Promise::Deferred::New(env));
                Session* s = m_session.get();
                for (int c = 0; c < s->channels; c++)
                {
                    s->result[c].resize(static_cast<size_t>(s->length));
                }
                s->worker = std::thread{[s] {
                    alignas(64) float l[kQuantum], r[kQuantum];
                    const double begin = threadSeconds();
                    double before = begin;
                    int64_t nodes = 0, quanta = 0;
                    for (int at = 0; at < s->length; at += kQuantum)
                    {
                        s->offline->render(l, r);
                        const double now = threadSeconds();
                        // The first quantum takes in everything that was scheduled beforehand: not what happens live.
                        s->worstQuantum = quanta ? std::max(s->worstQuantum, now - before) : 0;
                        before = now;
                        nodes += s->offline->activeNodes();
                        quanta++;
                        const size_t n = static_cast<size_t>(std::min(kQuantum, s->length - at));
                        if (s->channels == 2)
                        {
                            std::memcpy(s->result[0].data() + at, l, n * sizeof(float));
                            std::memcpy(s->result[1].data() + at, r, n * sizeof(float));
                        }
                        else
                        {
                            for (size_t i = 0; i < n; i++)
                            {
                                s->result[0][static_cast<size_t>(at) + i] = 0.5f * (l[i] + r[i]);
                            }
                        }
                    }
                    s->cpuSeconds = before - begin;
                    s->activeNodes = static_cast<double>(nodes) / static_cast<double>(quanta);
                    s->rendered = true;
                }};
                SessionPtr session = m_session;
                std::shared_ptr<Classes> classes = m_classes;
                every(env, 5, [session, classes, deferred](Napi::Env e) {
                    if (!session->rendered)
                    {
                        return true;
                    }
                    session->worker.join();
                    service(e, *session);
                    Napi::Object buffer = classes->audioBuffer.New({Napi::Number::New(e, session->channels), Napi::Number::New(e, session->length), Napi::Number::New(e, session->offline->sampleRate())});
                    const SampleBuffer* to = AudioObject::from(classes, buffer)->samples();
                    for (int c = 0; c < session->channels; c++)
                    {
                        std::memcpy(const_cast<float*>(to->data[c]), session->result[c].data(), static_cast<size_t>(session->length) * sizeof(float));
                        session->result[c] = {};
                    }
                    deferred->Resolve(buffer);
                    return false;
                });
                return deferred->Promise();
            }

            std::shared_ptr<Classes> m_classes;
            SessionPtr m_session;
            Napi::ObjectReference m_destination;
            bool m_rendering{false};
            int64_t m_reported{0};
        };
    }

    void defineWebAudio(Napi::Env env, Napi::Object target)
    {
        Napi::HandleScope scope{env};
        auto classes = std::make_shared<Classes>();
        for (int k = 0; k < kNodeKinds; k++)
        {
            Napi::Function f = AudioObject::define(env, classes, static_cast<Kind>(k));
            classes->nodes[k] = Napi::Persistent(f);
        }
        Napi::Function param = AudioObject::define(env, classes, kParam), buffer = AudioObject::define(env, classes, kBuffer);
        classes->param = Napi::Persistent(param);
        classes->audioBuffer = Napi::Persistent(buffer);
        // The classes must outlive the environment's last finalizer; nothing calls their references after that.
        classes->param.SuppressDestruct();
        classes->audioBuffer.SuppressDestruct();
        for (auto& n : classes->nodes)
        {
            n.SuppressDestruct();
        }

        auto put = [&target](const char* name, const Napi::Value& v) {
            if (target.Get(name).IsUndefined())
            {
                target.Set(name, v);
            }
        };
        const Napi::Function context = ContextObject::define(env, classes, false), offline = ContextObject::define(env, classes, true);
        put("AudioContext", context);
        put("webkitAudioContext", context);
        put("OfflineAudioContext", offline);
        put("webkitOfflineAudioContext", offline);
        put("AudioBuffer", buffer);
        put("AudioParam", param);
    }
}
