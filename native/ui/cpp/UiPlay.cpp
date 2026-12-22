// Plays the display list recorded by native/ui (src/62-record.js) into a canvas in one call:
//   _native.nvuiPlay(canvas, ops: Float32Array, count, strings: string[], objects: any[])
// One JavaScript -> C++ call a frame instead of several hundred, and three things the Canvas 2D API cannot say:
// box shadows and text glows that cost one draw (NanoVG's box gradient and signed distance fonts instead of blur passes),
// and other canvases drawn from their GPU texture instead of being read back.
// Belongs into Polyfills/Canvas/Source of Babylon Native (see ../patches).
#include "Canvas.h"
#include "Context.h"
#include "Gradient.h"
#include "Image.h"
#include "UiPlay.h"
#include <Babylon/JsRuntime.h>
#include <bgfx/bgfx.h>
#include <cmath>
#include <unordered_map>
#include <vector>

#ifdef __GNUC__
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wpedantic"
#endif
#include "nanovg/nanovg.h"
#include "nanovg/nanovg_babylon.h"
#include "nanovg/nanovg_filterstack.h"
#ifdef __GNUC__
#pragma GCC diagnostic pop
#endif

float nvg__text(NVGcontext* ctx, NVGpaint* paint, float scale, float x, float y, const char* string, const char* end);

namespace Babylon::Polyfills::Internal
{
    namespace
    {
        // Must match OP in src/62-record.js.
        enum Op : int
        {
            Save = 1, Restore, Transform, SetTransform, ClearRect, Scissor, BeginPath, MoveTo, LineTo, Bezier, Quad, Close, Rect, RoundRect, Hole,
            Fill, Stroke, FillColor, FillLinear, FillRadial, FillObject, StrokeColor, FillRect, Text, Glow, Image, Alpha, Composite, Shadow, InsetShadow, AntiAlias, Blur, NoBlur, FillRectSharp
        };

        struct PerContext
        {
            std::unordered_map<std::string, int> fonts;
            std::vector<int> images; // wrappers of other canvases' textures, valid until their draws have been submitted
            std::unordered_map<const NativeCanvasImage*, int> pictures;
        };
        std::unordered_map<NVGcontext*, PerContext> g_contexts;

        constexpr float SdfPadding = 24.f, SdfEdge = 128.f; // FONS_SDF_PADDING and FONS_SDF_EDGE

        // The same choice of glyph size as nanovg.cpp makes for its signed distance atlas.
        float SdfFontSize(float devicePixels)
        {
            int size = static_cast<int>(devicePixels) * 2 / 32, sdf = 32;
            while (size /= 4) sdf *= 4;
            return static_cast<float>(sdf);
        }

        NVGcolor Color(const float* p) { return nvgRGBAf(p[0], p[1], p[2], p[3]); }

        // edge / ramp: where the glyph's outline is taken and how soft it is, in device pixels (0 / 1 = a normal, anti-aliased glyph)
        void DrawText(NVGcontext* vg, int font, float size, float x, float y, float spacing, NVGcolor color, float grow, float soft, const std::string& text)
        {
            float t[6];
            nvgCurrentTransform(vg, t);
            const float sx = std::sqrt(t[0] * t[0] + t[2] * t[2]), sy = std::sqrt(t[1] * t[1] + t[3] * t[3]);
            const float scale = std::min(std::floor((sx + sy) * 0.5f / 0.01f + 0.5f) * 0.01f, 4.f);
            if (scale <= 0.f || size <= 0.f) return;
            nvgFontFaceId(vg, font);
            nvgFontSize(vg, size);
            nvgFontBlur(vg, 0.f);
            nvgTextAlign(vg, NVG_ALIGN_LEFT | NVG_ALIGN_BASELINE);
            nvgTextLetterSpacing(vg, spacing); // nanovg.cpp turns this into atlas units
            const float pixel = SdfEdge / SdfPadding * SdfFontSize(size * scale) / (size * scale) / 255.f;
            if (grow > 0.f && grow + soft * 0.5f > 0.49f / pixel) { const float k = 0.49f / pixel / (grow + soft * 0.5f); grow *= k; soft *= k; } // a glow wider than the field's border would end in a square
            NVGpaint paint = nvgLinearGradient(vg, 0.f, 0.f, 1.f, 0.f, color, color);
            paint.sdfMin = std::max(0.02f, 0.5f - grow * pixel);
            paint.sdfMax = 2.f;
            paint.sdfBlur = std::max(1.f, soft) * pixel;
            nvg__text(vg, &paint, scale, x, y, text.c_str(), nullptr);
        }

        int CanvasImage(NVGcontext* vg, PerContext& own, NativeCanvas& source)
        {
            if (!source.HasFrameBuffer()) return 0;
            const auto texture = bgfx::getTexture(source.GetFrameBuffer().Handle());
            if (!bgfx::isValid(texture)) return 0;
            const int id = nvgCreateImageFromHandle(vg, texture, static_cast<int>(source.GetWidth()), static_cast<int>(source.GetHeight()), NVG_IMAGE_PREMULTIPLIED);
            if (id != 0) own.images.push_back(id);
            return id;
        }

        void Play(const Napi::CallbackInfo& info)
        {
            const auto env = info.Env();
            NativeCanvas* const canvas = NativeCanvas::TryUnwrap(env, info[0]);
            Context* const context = canvas != nullptr ? canvas->GetBoundContext() : nullptr;
            NVGcontext* const vg = context != nullptr ? context->GetNVGContext() : nullptr;
            if (vg == nullptr || !info[1].IsTypedArray()) throw Napi::TypeError::New(env, "nvuiPlay(canvas, ops, count, strings, objects): the canvas has no 2D context.");
            const auto array = info[1].As<Napi::Float32Array>();
            const float* p = array.Data();
            const float* const end = p + std::min<size_t>(array.ElementLength(), info[2].As<Napi::Number>().Uint32Value());
            const auto strings = info[3].As<Napi::Array>(), objects = info[4].As<Napi::Array>();
            auto& own = g_contexts[vg];
            for (const int id : own.images) nvgDeleteImage(vg, id); // the previous list has been submitted by now
            own.images.clear();

            std::vector<std::string> text(strings.Length());
            for (uint32_t i = 0; i < strings.Length(); ++i) text[i] = strings.Get(i).ToString().Utf8Value();
            const auto font = [&](int index) {
                const auto& name = text[static_cast<size_t>(index)];
                const auto found = own.fonts.find(name);
                if (found != own.fonts.end()) return found->second;
                const int id = nvgFindFont(vg, name.c_str());
                if (id >= 0) own.fonts.emplace(name, id);
                return id;
            };

            NVGcolor fill = nvgRGBAf(0, 0, 0, 1);
            while (p < end)
            {
                const int op = static_cast<int>(*p++);
                switch (op)
                {
                    case Save: nvgSave(vg); break;
                    case Restore: nvgRestore(vg); break;
                    case Transform: nvgTransform(vg, p[0], p[1], p[2], p[3], p[4], p[5]); p += 6; break;
                    case SetTransform: nvgResetTransform(vg); nvgTransform(vg, p[0], p[1], p[2], p[3], p[4], p[5]); p += 6; break;
                    case ClearRect:
                        nvgSave(vg); nvgGlobalCompositeOperation(vg, NVG_DESTINATION_OUT); nvgGlobalAlpha(vg, 1.f); nvgShapeAntiAlias(vg, 0);
                        nvgBeginPath(vg); nvgRect(vg, p[0], p[1], p[2], p[3]); nvgFillColor(vg, nvgRGBAf(0, 0, 0, 1)); nvgFill(vg); nvgRestore(vg); p += 4; break;
                    case Scissor: nvgIntersectScissor(vg, p[0], p[1], p[2], p[3]); p += 4; break;
                    case BeginPath: nvgBeginPath(vg); break;
                    case MoveTo: nvgMoveTo(vg, p[0], p[1]); p += 2; break;
                    case LineTo: nvgLineTo(vg, p[0], p[1]); p += 2; break;
                    case Bezier: nvgBezierTo(vg, p[0], p[1], p[2], p[3], p[4], p[5]); p += 6; break;
                    case Quad: nvgQuadTo(vg, p[0], p[1], p[2], p[3]); p += 4; break;
                    case Close: nvgClosePath(vg); break;
                    case Rect: nvgRect(vg, p[0], p[1], p[2], p[3]); p += 4; break;
                    case RoundRect: nvgRoundedRect(vg, p[0], p[1], p[2], p[3], p[4]); p += 5; break;
                    case Hole: nvgPathWinding(vg, NVG_HOLE); break;
                    case Fill: nvgFill(vg); break;
                    case Stroke: nvgStrokeWidth(vg, p[0]); nvgLineCap(vg, static_cast<int>(p[1])); nvgLineJoin(vg, static_cast<int>(p[2])); nvgStroke(vg); p += 3; break;
                    case FillColor: fill = Color(p); nvgFillColor(vg, fill); p += 4; break;
                    case FillLinear: nvgFillPaint(vg, nvgLinearGradient(vg, p[0], p[1], p[2], p[3], Color(p + 4), Color(p + 8))); p += 12; break;
                    case FillRadial: nvgFillPaint(vg, nvgRadialGradient(vg, p[0], p[1], p[2], p[3], Color(p + 4), Color(p + 8))); p += 12; break;
                    case FillObject:
                    {
                        CanvasGradient* const gradient = CanvasGradient::TryUnwrap(env, objects.Get(static_cast<uint32_t>(*p++)));
                        if (gradient != nullptr) nvgFillPaint(vg, gradient->Paint());
                        break;
                    }
                    case StrokeColor: nvgStrokeColor(vg, Color(p)); p += 4; break;
                    case FillRect: nvgBeginPath(vg); nvgRect(vg, p[0], p[1], p[2], p[3]); nvgFill(vg); p += 4; break;
                    case FillRectSharp: nvgShapeAntiAlias(vg, 0); nvgBeginPath(vg); nvgRect(vg, p[0], p[1], p[2], p[3]); nvgFill(vg); nvgShapeAntiAlias(vg, 1); p += 4; break;
                    case Text: // string, font, size, x, y, spacing, r, g, b, a, grow
                    {
                        const int f = font(static_cast<int>(p[1]));
                        if (f >= 0) DrawText(vg, f, p[2], p[3], p[4], p[5], Color(p + 6), p[10], 1.f, text[static_cast<size_t>(p[0])]);
                        p += 11; break;
                    }
                    case Glow: // string, font, size, x, y, spacing, r, g, b, a, reach in device pixels
                    {
                        const int f = font(static_cast<int>(p[1]));
                        if (f >= 0) DrawText(vg, f, p[2], p[3], p[4], p[5], Color(p + 6), p[10] * 0.5f, p[10], text[static_cast<size_t>(p[0])]);
                        p += 11; break;
                    }
                    case Image: // object, sx, sy, sw, sh, dx, dy, dw, dh, alpha
                    {
                        const auto object = objects.Get(static_cast<uint32_t>(p[0]));
                        int id{}; float w{}, h{}; bool bottomUp{};
                        if (NativeCanvas* const source = NativeCanvas::TryUnwrap(env, object)) { id = CanvasImage(vg, own, *source); bottomUp = bgfx::getCaps()->originBottomLeft; w = static_cast<float>(source->GetWidth()); h = static_cast<float>(source->GetHeight()); }
                        else if (const NativeCanvasImage* const picture = NativeCanvasImage::TryUnwrap(env, object))
                        {
                            const auto known = own.pictures.find(picture);
                            if (known != own.pictures.end()) id = known->second; else own.pictures.emplace(picture, id = picture->CreateNVGImageForContext(vg));
                            w = static_cast<float>(picture->GetWidth()); h = static_cast<float>(picture->GetHeight());
                        }
                        if (id != 0 && p[3] > 0.f && p[4] > 0.f)
                        {
                            const float kx = p[7] / p[3], ky = p[8] / p[4];
                            nvgBeginPath(vg); nvgRect(vg, p[5], p[6], p[7], p[8]);
                            NVGpaint paint = nvgImagePattern(vg, p[5] - p[1] * kx, p[6] - p[2] * ky, w * kx, h * ky, 0.f, id, p[9]);
                            if (bottomUp) { paint.xform[3] = -paint.xform[3]; paint.xform[5] += h * ky; } // an OpenGL render target keeps its last row first
                            nvgFillPaint(vg, paint); nvgFill(vg);
                        }
                        p += 10; break;
                    }
                    case Alpha: nvgGlobalAlpha(vg, *p++); break;
                    case Composite: if (*p == 11.f) nvgGlobalCompositeBlendFunc(vg, NVG_ONE, NVG_ONE_MINUS_SRC_COLOR); else nvgGlobalCompositeOperation(vg, static_cast<int>(*p)); ++p; break; // 11 = screen
                    case Shadow: // caster x, y, w, h, radius, feather, r, g, b, a, hole x, y, w, h, radius
                    {
                        const float m = p[5] * 0.5f + 1.f;
                        nvgBeginPath(vg); nvgRect(vg, std::min(p[0] - m, p[10] - 1.f), std::min(p[1] - m, p[11] - 1.f), std::max(p[2] + 2.f * m, p[12] + 2.f) + std::abs(p[0] - p[10]), std::max(p[3] + 2.f * m, p[13] + 2.f) + std::abs(p[1] - p[11]));
                        if (p[12] > 0.f && p[13] > 0.f) { nvgRoundedRect(vg, p[10], p[11], p[12], p[13], p[14]); nvgPathWinding(vg, NVG_HOLE); }
                        NVGcolor out = Color(p + 6); out.a = 0.f;
                        nvgFillPaint(vg, nvgBoxGradient(vg, p[0], p[1], p[2], p[3], std::max(p[4], p[5] * 0.25f), p[5], Color(p + 6), out)); nvgFill(vg); p += 15; break;
                    }
                    case InsetShadow: // the area x, y, w, h, radius, then the lit rectangle x, y, w, h, feather, r, g, b, a
                    {
                        nvgBeginPath(vg); nvgRoundedRect(vg, p[0], p[1], p[2], p[3], p[4]);
                        NVGcolor in = Color(p + 10); in.a = 0.f;
                        nvgFillPaint(vg, nvgBoxGradient(vg, p[5], p[6], p[7], p[8], std::max(p[4], p[9] * 0.25f), p[9], in, Color(p + 10))); nvgFill(vg); p += 14; break;
                    }
                    case AntiAlias: nvgShapeAntiAlias(vg, *p++ != 0.f); break;
                    case Blur: { nanovg_filterstack stack; stack.ParseString("blur(" + std::to_string(*p++) + "px)"); nvgFilterStack(vg, stack); break; }
                    case NoBlur: { nanovg_filterstack stack; nvgFilterStack(vg, stack); break; }
                    default: throw Napi::Error::New(env, "nvuiPlay: unknown operation " + std::to_string(op) + " at " + std::to_string(p - 1 - array.Data()) + ".");
                }
            }
        }
    }

    void InitializeUiPlay(Napi::Env env)
    {
        JsRuntime::NativeObject::GetFromJavaScript(env).Set("nvuiPlay", Napi::Function::New(env, Play, "nvuiPlay"));
    }

    void ForgetUiPlay(NVGcontext* vg) { g_contexts.erase(vg); }
}
