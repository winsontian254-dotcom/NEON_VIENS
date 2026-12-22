#!/bin/sh
# Writes patches/0001-canvas-display-list.patch (hooks + cpp/UiPlay.*) for `git apply` on top of native/engine/patches.
# $1 = a Babylon Native tree with the engine patches applied (read only)
set -e; BN=${1:-/home/user/babylonjs/babylonnative}; HERE=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); mkdir -p "$T/a/Polyfills" "$T/b/Polyfills"; cp -r "$BN/Polyfills/Canvas" "$T/a/Polyfills/"; cp -r "$BN/Polyfills/Canvas" "$T/b/Polyfills/"
cp "$HERE"/cpp/UiPlay.* "$HERE"/cpp/FastSdf.h "$T/b/Polyfills/Canvas/Source/"
python3 - "$T/b/Polyfills/Canvas/" <<'PY'
import sys
B=sys.argv[1]
def sub(p, a, b, after=0):
    s=open(B+p).read(); i=s.find(a, after if isinstance(after,int) else s.index(after))
    if i<0: sys.exit('not found in '+p+': '+a)
    open(B+p,'w').write(s[:i]+b+s[i+len(a):])
sub('CMakeLists.txt','    "Source/Font.h"\n','    "Source/Font.h"\n    "Source/FastSdf.h"\n')
sub('CMakeLists.txt','    "Source/StbTrueType.cpp"\n','    "Source/StbTrueType.cpp"\n    "Source/UiPlay.cpp"\n    "Source/UiPlay.h"\n')
sub('Source/Canvas.cpp','#include "Canvas.h"','#include "Canvas.h"\n#include "UiPlay.h"')
sub('Source/Canvas.cpp','        JsRuntime::NativeObject::GetFromJavaScript(env).Set(JS_CONSTRUCTOR_NAME, func);\n','        JsRuntime::NativeObject::GetFromJavaScript(env).Set(JS_CONSTRUCTOR_NAME, func);\n        InitializeUiPlay(env);\n')
sub('Source/Context.cpp','#include "Context.h"','#include "Context.h"\n#include "UiPlay.h"')
sub('Source/Context.cpp','            nvgDelete(*m_nvg);','            ForgetUiPlay(*m_nvg);\n            nvgDelete(*m_nvg);')
sub('Source/nanovg/nanovg.cpp','fonsSetSpacing(ctx->fs, state->letterSpacing*scale);','// The iterator walks in atlas units (sdfFontSize), which vtxscale turns into user units.\n\tfonsSetSpacing(ctx->fs, state->letterSpacing/vtxscale);','float nvg__text(NVGcontext* ctx, NVGpaint* paint')
# two thirds of the atlas area per glyph (a Chinese screen needs hundreds) and a distance field that does not stall the first frame of a menu
sub('Source/nanovg/nanovg.cpp','#define FONS_SDF_PADDING 32','#define FONS_SDF_PADDING 24')
sub('Source/nanovg/fontstash.h','	int y;\n	FONS_NOTUSED(scaleY);\n\n	unsigned char *sdf','	FONS_NOTUSED(scaleY);\n	neonveins::GlyphSdf(&font->font, scaleX, glyph, FONS_SDF_PADDING, FONS_SDF_EDGE, pixelDist, output, outWidth, outHeight, outStride);\n#if 0\n	int y;\n	unsigned char *sdf')
sub('Source/nanovg/fontstash.h','	stbtt_FreeSDF(sdf, font->font.userdata);\n#else','	stbtt_FreeSDF(sdf, font->font.userdata);\n#endif\n#else')
sub('Source/nanovg/fontstash.h','int fons__tt_buildGlyphBitmap(FONSttFontImpl *font, int glyph, float size, float scale,','#ifdef FONS_SDF_PADDING\n#include "../FastSdf.h"\n#endif\n\nint fons__tt_buildGlyphBitmap(FONSttFontImpl *font, int glyph, float size, float scale,','int fons__tt_getGlyphIndex(FONSttFontImpl *font, int codepoint)\n{\n	return stbtt')
PY
cd "$T"; diff -ruN a b > "$HERE/patches/0001-canvas-display-list.patch" || true; rm -rf "$T"; grep -c '^+++' "$HERE/patches/0001-canvas-display-list.patch"
