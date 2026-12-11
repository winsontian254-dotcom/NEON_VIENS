"""Block helpers for the two TurboWarp extensions the port uses: Simple 3D (Xeltalliv) and Animated Text (Lily / Scratch Lab)."""
from sb3lib import ext, E, emit

S3D = 'xeltallivSimple3D'
S3D_URL = 'https://extensions.turbowarp.org/Xeltalliv/simple3D.js'
TXT = 'text'
TXT_URL = 'https://extensions.turbowarp.org/lab/text.js'

def _m(menu, v): return ('menu', '%s_menu_%s' % (S3D, menu), menu, v)
def _tm(menu, v): return ('menu', '%s_menu_%s' % (TXT, menu), menu, v)

def reset_everything(): ext(S3D, 'resetEverything')
def clear(layers='color and depth'): ext(S3D, 'clear', {'LAYERS': _m('clearLayers', layers)})
def clear_color(r, g, b, a=1): ext(S3D, 'clearColor', {'RED': r, 'GREEN': g, 'BLUE': b, 'ALPHA': a})
def depth(test='closer', write='true'): ext(S3D, 'depth', {'TEST': _m('depthTest', test), 'WRITE': _m('onOff', write)})
def create_mesh(n): ext(S3D, 'createMesh', {'NAME': n})
def delete_mesh(n): ext(S3D, 'deleteMesh', {'NAME': n})
def mesh_xyz(n, lx, ly, lz): ext(S3D, 'setMeshPositionsXYZ', {'NAME': n}, {'X': lx.name, 'Y': ly.name, 'Z': lz.name})
def mesh_rgb(n, lr, lg, lb): ext(S3D, 'setMeshColorsRGB', {'NAME': n}, {'R': lr.name, 'G': lg.name, 'B': lb.name})
def mesh_rgba(n, lr, lg, lb, la): ext(S3D, 'setMeshColorsRGBA', {'NAME': n}, {'R': lr.name, 'G': lg.name, 'B': lb.name, 'A': la.name})
def mesh_cull(n, c='back faces'): ext(S3D, 'setMeshCulling', {'NAME': n, 'CULLING': _m('culling', c)})
def mesh_blend(n, b='default'): ext(S3D, 'setMeshBlending', {'NAME': n, 'BLENDING': _m('blending', b)})
def mesh_billboard(n, on='true'): ext(S3D, 'setMeshBillboarding', {'NAME': n, 'BILLBOARDING': _m('onOff', on)})
def mesh_range(n, a, b): ext(S3D, 'setMeshDrawRange', {'NAME': n, 'START': a, 'END': b})
def draw_mesh(n): ext(S3D, 'drawMesh', {'NAME': n})
def mat_select(which): ext(S3D, 'matSelect', {}, {'TRANSFORM': which})      # viewToProjected | worldToView | modelToWorld
def mat_perspective(fov, near, far): ext(S3D, 'matStartWithPerspective', {'FOV': fov, 'NEAR': near, 'FAR': far})
def mat_identity(): ext(S3D, 'matStartWithIdentity')
def mat_move(x, y, z): ext(S3D, 'matMove', {'X': x, 'Y': y, 'Z': z})
def mat_rotate(axis, ang): ext(S3D, 'matRotate', {'ANGLE': ang}, {'AXIS': axis})
def mat_scale(x, y, z): ext(S3D, 'matScale', {'X': x, 'Y': y, 'Z': z})
def fog(on='true'): ext(S3D, 'setFogEnabled', {'STATE': _m('onOff', on)})
def fog_color(r, g, b): ext(S3D, 'setFogColor', {'RED': r, 'GREEN': g, 'BLUE': b})
def fog_dist(n, f): ext(S3D, 'setFogDistance', {'NEAR': n, 'FAR': f})
def layer_visible(v='true'): ext(S3D, 'setLayerVisibility', {'STATE': _m('visibility', v)})
def render_to_stage(): ext(S3D, 'renderToStage')
def mesh_exists(n): return ext(S3D, 'meshInfo', {'NAME': n}, {'PROP': 'exists'}, reporter=True)

def t_show(text): ext(TXT, 'setText', {'TEXT': text})
def t_clear(): ext(TXT, 'clearText')
def t_color(c): ext(TXT, 'setColor', {'COLOR': c if isinstance(c, E) else ('color', c)})
def t_width(w): ext(TXT, 'setWidthValue', {'WIDTH': w})
def t_align(a='left'): ext(TXT, 'setAlignment', {'ALIGN': _tm('twAlign', a)})
def t_font(f): ext(TXT, 'setFont', {'FONT': f})
def t_outline(w): ext(TXT, 'setOutlineWidth', {'WIDTH': w})
def t_outline_color(c): ext(TXT, 'setOutlineColor', {'COLOR': c if isinstance(c, E) else ('color', c)})
def t_active(): return ext(TXT, 'textActive', boolean=True)

def gcolor(r, g, b, a=1, op='multiplier'): ext(S3D, 'setGlobalColor', {'RED': r, 'GREEN': g, 'BLUE': b, 'ALPHA': a}, {'OPERATION': op})
def mesh_ortho(near, far): ext(S3D, 'matStartWithOrthographic', {'NEAR': near, 'FAR': far})
