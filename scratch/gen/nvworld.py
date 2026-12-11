"""The 3D world: plan data as Scratch lists, a mesh builder (walls, floors, ceilings, furniture) and the camera for story backdrops."""
from nvcore import *
import plans_data

PL = PLAN_LIST
# ----------------------------------------------------------------- data lists
cells, pW_, pH_, pOff_, pOut_, pWH_, pKind_ = [], [], [], [], [], [], []
pSX_, pSZ_, pXX_, pXZ_, pRX_, pRZ_, entStart_, entN_ = [], [], [], [], [], [], [], []
entT_, entX_, entZ_ = [], [], []
for p in PL:
    rows = p['rows']; Wd, Hd = len(rows[0]), len(rows)
    pW_.append(Wd); pH_.append(Hd); pOff_.append(len(cells)); pOut_.append(p['out']); pWH_.append(p['wh']); pKind_.append(p['kind'])
    sx = sz = xx = xz = rx = rz = None
    entStart_.append(len(entT_) + 1)
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            c = plans_data.code_of(ch); cells.append(c)
            if c == 2 and sx is None: sx, sz = x, y
            if c == 3 and xx is None: xx, xz = x, y
            if c == 11 and rx is None: rx, rz = x, y
            if c in (4, 5, 6, 7, 8): entT_.append(c); entX_.append(x); entZ_.append(y)
    entN_.append(len(entT_) + 1 - entStart_[-1])
    sx = Wd // 2 if sx is None else sx; sz = Hd // 2 if sz is None else sz
    pSX_.append(sx); pSZ_.append(sz); pXX_.append(sx if xx is None else xx); pXZ_.append(sz if xz is None else xz)
    pRX_.append(sx if rx is None else rx); pRZ_.append(sz if rz is None else rz)
pCells = Ls('pCells', cells); pW = Ls('pW', pW_); pH = Ls('pH', pH_); pOff = Ls('pOff', pOff_); pOut = Ls('pOut', pOut_); pWH = Ls('pWH', pWH_); pKind = Ls('pKind', pKind_)
pSX = Ls('pSX', pSX_); pSZ = Ls('pSZ', pSZ_); pXX = Ls('pXX', pXX_); pXZ = Ls('pXZ', pXZ_); pRX = Ls('pRX', pRX_); pRZ = Ls('pRZ', pRZ_)
pEntStart = Ls('pEntStart', entStart_); pEntN = Ls('pEntN', entN_); entT = Ls('entT', entT_); entX = Ls('entX', entX_); entZ = Ls('entZ', entZ_)
planName = Ls('planName', [p['name'] for p in PL])
palN = Ls('palN', [v for pal in STORY['pals'] for v in pal])

FUR = plans_data.FURN
fH = Ls('fH', [plans_data.FDEF[c][0] for c in FUR]); fL = Ls('fL', [plans_data.FDEF[c][1] for c in FUR]); fS = Ls('fS', [plans_data.FDEF[c][2] for c in FUR])
fR = Ls('fR', [plans_data.hex_rgb(plans_data.FDEF[c][3])[0] for c in FUR]); fG = Ls('fG', [plans_data.hex_rgb(plans_data.FDEF[c][3])[1] for c in FUR])
fB = Ls('fB', [plans_data.hex_rgb(plans_data.FDEF[c][3])[2] for c in FUR]); fAcc = Ls('fAcc', [plans_data.FDEF[c][4] for c in FUR])
# per cell code (index code + 1): collision half size (0 = walkable) and whether it blocks the line of sight
HS, OPQ = [0.0] * 60, [0] * 60
HS[1] = 2.0; OPQ[1] = 1; HS[9] = 1.3
for i, c in enumerate(FUR):
    h, l, s, _, _ = plans_data.FDEF[c]
    HS[30 + i] = round(min(2.0, max(1.0, max(l, s) / 2)), 2); OPQ[30 + i] = 1 if h > 1.7 else 0
cHS = Ls('cHS', HS); cOpq = Ls('cOpq', OPQ)

# ----------------------------------------------------------------- state
wx = Ls('wx'); wy = Ls('wy'); wz = Ls('wz'); wr = Ls('wr'); wg = Ls('wg'); wb = Ls('wb')
cplan = V('cplan'); Wc = V('Wc'); Hc = V('Hc'); offc = V('offc'); whc = V('whc'); outc = V('outc')
pal_i = V('pal_i'); aR = V('aR'); aG = V('aG'); aB = V('aB'); bR = V('bR'); bG = V('bG'); bB = V('bB'); fogR = V('fogR'); fogG = V('fogG'); fogB = V('fogB'); skyR = V('skyR'); skyG = V('skyG'); skyB = V('skyB')
cx = V('cx'); cz = V('cz'); code = V('code'); x0 = V('x0'); z0 = V('z0'); isw = V('isw'); cr = V('cr'); cg = V('cg'); cb = V('cb')
br_ = V('br_'); bg_ = V('bg_'); bb_ = V('bb_'); fi = V('fi'); sx_ = V('sx_'); sz_ = V('sz_'); bx1 = V('bx1'); bz1 = V('bz1'); fh = V('fh'); hsh = V('hsh'); wj = V('wj'); wk = V('wk')
world_ok = V('world_ok'); bd_on = V('bd_on'); bdX = V('bdX'); bdZ = V('bdZ'); bdY0 = V('bdY0'); bdSpin = V('bdSpin', 1)
tc = V('tc')

# ----------------------------------------------------------------- vertex / quad emitters
P_col = st.proc('col', ['r', 'g', 'b', 'k'], warp=True)
with P_col.define() as (r_, g_, b_, k_):
    for var, src in ((cr, r_), (cg, g_), (cb, b_)):
        var.set(rround(src * k_))
        with If(var > 255): var.set(255)
        with If(var < 0): var.set(0)

P_vtx = st.proc('vtx', ['x', 'y', 'z'], warp=True)
with P_vtx.define() as (vx, vy, vz):
    wx.add(vx); wy.add(vy); wz.add(vz); wr.add(cr); wg.add(cg); wb.add(cb)

P_quadH = st.proc('quadH', ['x1', 'z1', 'x2', 'z2', 'y'], warp=True)
with P_quadH.define() as (x1, z1, x2, z2, y):
    P_vtx(x1, y, z1); P_vtx(x2, y, z1); P_vtx(x2, y, z2); P_vtx(x1, y, z1); P_vtx(x2, y, z2); P_vtx(x1, y, z2)
P_quadX = st.proc('quadX', ['x', 'z1', 'z2', 'y1', 'y2'], warp=True)
with P_quadX.define() as (x, z1, z2, y1, y2):
    P_vtx(x, y1, z1); P_vtx(x, y1, z2); P_vtx(x, y2, z2); P_vtx(x, y1, z1); P_vtx(x, y2, z2); P_vtx(x, y2, z1)
P_quadZ = st.proc('quadZ', ['z', 'x1', 'x2', 'y1', 'y2'], warp=True)
with P_quadZ.define() as (z, x1, x2, y1, y2):
    P_vtx(x1, y1, z); P_vtx(x2, y1, z); P_vtx(x2, y2, z); P_vtx(x1, y1, z); P_vtx(x2, y2, z); P_vtx(x1, y2, z)

P_box = st.proc('box', ['x1', 'z1', 'x2', 'z2', 'y1', 'y2'], warp=True)          # uses br_ bg_ bb_
with P_box.define() as (x1, z1, x2, z2, y1, y2):
    P_col(br_, bg_, bb_, 1.18); P_quadH(x1, z1, x2, z2, y2)
    P_col(br_, bg_, bb_, 0.86); P_quadZ(z1, x1, x2, y1, y2); P_col(br_, bg_, bb_, 0.7); P_quadZ(z2, x1, x2, y1, y2)
    P_col(br_, bg_, bb_, 0.62); P_quadX(x1, z1, z2, y1, y2); P_col(br_, bg_, bb_, 0.78); P_quadX(x2, z1, z2, y1, y2)

P_isw = st.proc('is_wall', ['x', 'y'], warp=True)
with P_isw.define() as (ix, iy):
    isw.set(1)
    with If((ix > -1) & (iy > -1) & (ix < Wc) & (iy < Hc)):
        isw.set(0)
        with If(pCells.item(offc + iy * Wc + ix + 1).eq(1)): isw.set(1)

# lit windows on tall outdoor walls: a few small quads per face
P_winZ = st.proc('windows_z', ['z', 'x1', 'dir'], warp=True)
with P_winZ.define() as (wz_, wx1, wdir):
    wk.set(0)
    with Repeat(4):
        wj.set(0)
        with Repeat(floor((whc - 3) / 3.2)):
            hsh.set((cx * 7 + cz * 13 + wk * 5 + wj * 11) % 9)
            with If(hsh < 3):
                with If(hsh.eq(0)): P_col(aR, aG, aB, 1)
                with If(hsh.eq(1)): P_col(255, 214, 120, 1)
                with If(hsh.eq(2)): P_col(bR, bG, bB, 1)
                P_quadZ(wz_ + wdir * 0.05, wx1 + wk + 0.2, wx1 + wk + 0.8, 2.6 + wj * 3.2, 3.6 + wj * 3.2)
            wj.change(1)
        wk.change(1)
P_winX = st.proc('windows_x', ['x', 'z1', 'dir'], warp=True)
with P_winX.define() as (wx_, wz1, wdir):
    wk.set(0)
    with Repeat(4):
        wj.set(0)
        with Repeat(floor((whc - 3) / 3.2)):
            hsh.set((cx * 5 + cz * 11 + wk * 7 + wj * 13) % 9)
            with If(hsh < 3):
                with If(hsh.eq(0)): P_col(aR, aG, aB, 1)
                with If(hsh.eq(1)): P_col(255, 214, 120, 1)
                with If(hsh.eq(2)): P_col(bR, bG, bB, 1)
                P_quadX(wx_ + wdir * 0.05, wz1 + wk + 0.2, wz1 + wk + 0.8, 2.6 + wj * 3.2, 3.6 + wj * 3.2)
            wj.change(1)
        wk.change(1)

# one wall face: base shade + neon trim; side 0 N, 1 S, 2 W, 3 E
P_face = st.proc('wall_face', ['side'], warp=True)
with P_face.define() as sd_:
    for side, shade, trimshade in ((0, 0.9, 1), (1, 0.72, 1), (2, 0.62, 1), (3, 0.8, 1)):
        with If(sd_.eq(side)):
            P_col(34 + bR * 0.18, 36 + bG * 0.16, 52 + bB * 0.2, shade)
            if side == 0: P_quadZ(z0, x0, x0 + 4, 0, whc)
            if side == 1: P_quadZ(z0 + 4, x0, x0 + 4, 0, whc)
            if side == 2: P_quadX(x0, z0, z0 + 4, 0, whc)
            if side == 3: P_quadX(x0 + 4, z0, z0 + 4, 0, whc)
            P_col(aR, aG, aB, 1)                                                   # neon trim
            if side == 0: P_quadZ(z0 - 0.04, x0, x0 + 4, 2.5, 2.66)
            if side == 1: P_quadZ(z0 + 4.04, x0, x0 + 4, 2.5, 2.66)
            if side == 2: P_quadX(x0 - 0.04, z0, z0 + 4, 2.5, 2.66)
            if side == 3: P_quadX(x0 + 4.04, z0, z0 + 4, 2.5, 2.66)
            P_col(bR, bG, bB, 0.8)                                                 # low trim
            if side == 0: P_quadZ(z0 - 0.04, x0, x0 + 4, 0.1, 0.2)
            if side == 1: P_quadZ(z0 + 4.04, x0, x0 + 4, 0.1, 0.2)
            if side == 2: P_quadX(x0 - 0.04, z0, z0 + 4, 0.1, 0.2)
            if side == 3: P_quadX(x0 + 4.04, z0, z0 + 4, 0.1, 0.2)
            with If(outc.eq(1)):
                if side == 0: P_winZ(z0 - 0.04, x0, -1)
                if side == 1: P_winZ(z0 + 4.04, x0, 1)
                if side == 2: P_winX(x0 - 0.04, z0, -1)
                if side == 3: P_winX(x0 + 4.04, z0, 1)

P_build = st.proc('build_world', ['plan', 'pal'], warp=True)
with P_build.define() as (bplan, bpal):
    world_ok.set(0)
    cplan.set(bplan)
    Wc.set(pW.item(bplan)); Hc.set(pH.item(bplan)); offc.set(pOff.item(bplan)); whc.set(pWH.item(bplan)); outc.set(pOut.item(bplan))
    pal_i.set((bpal - 1) * 12)
    for var, k in ((aR, 1), (aG, 2), (aB, 3), (bR, 4), (bG, 5), (bB, 6), (fogR, 7), (fogG, 8), (fogB, 9), (skyR, 10), (skyG, 11), (skyB, 12)):
        var.set(palN.item(pal_i + k))
    for l in (wx, wy, wz, wr, wg, wb): l.clear()
    cz.set(0)
    with Until(cz > Hc - 1):
        cx.set(0)
        with Until(cx > Wc - 1):
            code.set(pCells.item(offc + cz * Wc + cx + 1))
            x0.set(cx * 4); z0.set(cz * 4)
            with If(code.eq(1)):
                P_isw(cx, cz - 1)
                with If(isw.eq(0)): P_face(0)
                P_isw(cx, cz + 1)
                with If(isw.eq(0)): P_face(1)
                P_isw(cx - 1, cz)
                with If(isw.eq(0)): P_face(2)
                P_isw(cx + 1, cz)
                with If(isw.eq(0)): P_face(3)
            with Else():
                # floor tile (a checker so that movement reads), special cells glow
                tc.set((cx + cz) % 2)
                P_col(30 + aR * 0.05 + tc * 7, 32 + aG * 0.05 + tc * 7, 46 + aB * 0.07 + tc * 8, 1)
                with If(code.eq(3)): P_col(40, 255, 150, 0.9)
                with If(code.eq(2)): P_col(aR, aG, aB, 0.35)
                with If(code.eq(20)): P_col(20, 22, 30, 1)
                P_quadH(x0, z0, x0 + 4, z0 + 4, 0)
                with If(outc.eq(0)):                                        # ceiling and a strip light every other cell
                    P_col(20 + bR * 0.04, 22 + bG * 0.04, 34 + bB * 0.06, 1)
                    P_quadH(x0, z0, x0 + 4, z0 + 4, whc)
                    with If((cx % 2).eq(0) & (cz % 2).eq(0)):
                        P_col(aR, aG, aB, 0.95); P_quadH(x0 + 1.4, z0 + 0.4, x0 + 2.6, z0 + 3.6, whc - 0.03)
                # crates
                with If(code.eq(9)):
                    P_isw(cx, cz)                                           # (keeps the call pattern; result unused)
                    br_.set(96); bg_.set(74); bb_.set(48)
                    P_box(x0 + 0.7, z0 + 0.7, x0 + 3.3, z0 + 3.3, 0, 1.25)
                    P_col(aR, aG, aB, 0.8); P_quadH(x0 + 1.2, z0 + 1.2, x0 + 2.8, z0 + 2.8, 1.26)
                # furniture
                with If(code > 29):
                    fi.set(code - 29)
                    fh.set(fH.item(fi))
                    P_isw(cx, cz - 1); tc.set(isw)
                    P_isw(cx, cz + 1)
                    with If((tc.eq(1)) | isw.eq(1)):
                        sx_.set(fL.item(fi)); sz_.set(fS.item(fi))
                    with Else():
                        sx_.set(fS.item(fi)); sz_.set(fL.item(fi))
                    br_.set(fR.item(fi)); bg_.set(fG.item(fi)); bb_.set(fB.item(fi))
                    P_box(x0 + 2 - sx_ / 2, z0 + 2 - sz_ / 2, x0 + 2 + sx_ / 2, z0 + 2 + sz_ / 2, 0, fh)
                    with If(fAcc.item(fi) > 0):
                        with If(fAcc.item(fi).eq(1)): P_col(aR, aG, aB, 0.9)
                        with Else(): P_col(bR, bG, bB, 0.9)
                        P_quadH(x0 + 2 - sx_ / 2 + 0.25, z0 + 2 - sz_ / 2 + 0.25, x0 + 2 + sx_ / 2 - 0.25, z0 + 2 + sz_ / 2 - 0.25, fh + 0.02)
            cx.change(1)
        cz.change(1)
    mesh_xyz('world', wx, wy, wz); mesh_rgb('world', wr, wg, wb)
    world_ok.set(1)

# ----------------------------------------------------------------- the camera / render pass shared by backdrops and missions
camX = V('camX'); camY = V('camY', 1.65); camZ = V('camZ'); camYaw = V('camYaw'); camPitch = V('camPitch'); camFov = V('camFov', 78); fogN = V('fogN', 8); fogF = V('fogF', 70)
P_view = st.proc('begin_view', [], warp=True)
with P_view.define():
    clear_color(skyR / 255, skyG / 255, skyB / 255, 1)
    clear(); depth('closer', 'true')
    fog('true'); fog_color(fogR / 255, fogG / 255, fogB / 255); fog_dist(fogN, fogF)
    mat_select('viewToProjected'); mat_perspective(camFov, 0.1, 160)
    mat_select('worldToView'); mat_identity(); mat_rotate('X', camPitch); mat_rotate('Y', camYaw); mat_move(-camX, -camY, -camZ)
    mat_select('modelToWorld'); mat_identity()

# ----------------------------------------------------------------- story backdrops
P_backdrop.define  # (declared in nvcore)
with P_backdrop.define() as (bplan_, bpal_):
    bd_on.set(0)
    P_build(bplan_, bpal_)
    bdX.set(pRX.item(bplan_) * 4 + 2); bdZ.set(pRZ.item(bplan_) * 4 + 2)
    camX.set(bdX); camZ.set(bdZ); camY.set(1.65 + outc * 0.0)
    with If(outc.eq(1)): camY.set(2.4)
    bdY0.set(rnd(0, 359))
    fogN.set(6); fogF.set(60)
    with If(outc.eq(1)): fogF.set(90)
    bd_on.set(1)

P_bd_render = st.proc('render_backdrop', [], warp=True)
with P_bd_render.define():
    with If(world_ok.eq(1)):
        camYaw.set(bdY0 + timer() * 4 * bdSpin); camPitch.set(0)
        P_view()
        draw_mesh('world')

# ----------------------------------------------------------------- start-up: create the meshes, then the render loop
with when_flag(st):
    reset_everything()
    create_mesh('world'); mesh_cull('world', 'nothing')
    layer_visible('true')
    world_ok.set(0); bd_on.set(0)
