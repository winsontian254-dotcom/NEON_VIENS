"""Missions: first-person levels built from the authored plans. Movement, hitscan weapons, enemies with line of sight, terminals, pickups and the
objective of each operation mode (infiltrate, hack, explore, retrieve, defend, arena, boss)."""
from nvcore import *
from nvworld import *
from nvstory import *

# ----------------------------------------------------------------- the unit cube (every dynamic object is a tinted, scaled cube)
_cu = {k: [] for k in 'xyzrgb'}
def _face(pts, shade):
    for i in (0, 1, 2, 0, 2, 3):
        x, y, z = pts[i]
        _cu['x'].append(x); _cu['y'].append(y); _cu['z'].append(z)
        v = int(255 * shade); _cu['r'].append(v); _cu['g'].append(v); _cu['b'].append(v)
h = 0.5
_face([(-h, h, -h), (h, h, -h), (h, h, h), (-h, h, h)], 1.0)
_face([(-h, -h, -h), (h, -h, -h), (h, h, -h), (-h, h, -h)], 0.86)
_face([(-h, -h, h), (h, -h, h), (h, h, h), (-h, h, h)], 0.7)
_face([(-h, -h, -h), (-h, -h, h), (-h, h, h), (-h, h, -h)], 0.62)
_face([(h, -h, -h), (h, -h, h), (h, h, h), (h, h, -h)], 0.78)
_face([(-h, -h, -h), (h, -h, -h), (h, -h, h), (-h, -h, h)], 0.5)
cuX = Ls('cuX', _cu['x']); cuY = Ls('cuY', _cu['y']); cuZ = Ls('cuZ', _cu['z']); cuR = Ls('cuR', _cu['r']); cuG = Ls('cuG', _cu['g']); cuB = Ls('cuB', _cu['b'])

# ----------------------------------------------------------------- weapons (unlocked by how far into the story you are)
WEAPONS = [('PISTOL', 26, 0.30, 12, 96, 0.010, 1), ('SMG', 14, 0.09, 30, 180, 0.030, 1), ('SHOTGUN', 11, 0.85, 6, 36, 0.090, 8), ('RIFLE', 34, 0.16, 24, 120, 0.012, 1), ('SNIPER', 130, 1.15, 5, 25, 0.002, 1)]
wName = Ls('wName', [w[0] for w in WEAPONS]); wDmg = Ls('wDmg', [w[1] for w in WEAPONS]); wCd = Ls('wCd', [w[2] for w in WEAPONS]); wMag = Ls('wMag', [w[3] for w in WEAPONS])
wRes0 = Ls('wRes0', [w[4] for w in WEAPONS]); wSpr = Ls('wSpr', [w[5] for w in WEAPONS]); wPel = Ls('wPel', [w[6] for w in WEAPONS])
aMag = Ls('aMag', [0] * 5); aRes = Ls('aRes', [0] * 5)

# ----------------------------------------------------------------- state
NE, NT, NK, NM, NV_ = 24, 12, 12, 10, 8
eX = Ls('eX', [0] * NE); eZ = Ls('eZ', [0] * NE); eHP = Ls('eHP', [0] * NE); eSt = Ls('eSt', [3] * NE); eCD = Ls('eCD', [0] * NE); eK = Ls('eK', [0] * NE)
eFl = Ls('eFl', [-9] * NE); eYaw = Ls('eYaw', [0] * NE); eDT = Ls('eDT', [0] * NE)
tX = Ls('tX', [0] * NT); tZ = Ls('tZ', [0] * NT); tP = Ls('tP', [0] * NT)
kX = Ls('kX', [0] * NK); kZ = Ls('kZ', [0] * NK); kOn = Ls('kOn', [0] * NK)
mX = Ls('mX', [0] * NM); mZ = Ls('mZ', [0] * NM); mOn = Ls('mOn', [0] * NM)
vX = Ls('vX', [0] * NV_); vZ = Ls('vZ', [0] * NV_); vOn = Ls('vOn', [0] * NV_)
poX = Ls('poX'); poZ = Ls('poZ')
mis_on = V('mis_on'); mis_state = V('mis_state'); mcode = V('mcode'); px = V('px'); pz = V('pz'); pyaw = V('pyaw'); php = V('php', 100)
wsel = V('wsel', 1); wavail = V('wavail', 1); fcd = V('fcd'); rl = V('rl'); lastHit = V('lastHit', -9); lastFire = V('lastFire', -9); mt0 = V('mt0'); mis_t = V('mis_t')
kills = V('kills'); hacked = V('hacked'); nterm = V('nterm'); npick = V('npick'); gotp = V('gotp'); nmed = V('nmed'); nciv = V('nciv'); saved = V('saved'); ecount = V('ecount'); npo = V('npo')
exitopen = V('exitopen'); dt = V('dt'); tlast = V('tlast'); blk = V('blk'); losv = V('losv'); ang = V('ang'); dmgMul = V('dmgMul', 1); hpMul = V('hpMul', 1); wave = V('wave'); nwave = V('nwave')
msgT = V('msgT', -9); recoil = V('recoil'); retries = V('retries'); misdone = V('misdone'); skipT = V('skipT'); hack_i = V('hack_i'); ppitch = V('ppitch')
ex = V('ex'); ez = V('ez'); ey = V('ey'); ed = V('ed'); ei = V('ei'); evx = V('evx'); evz = V('evz'); ek = V('ek'); mvx = V('mvx'); mvz = V('mvz'); spd = V('spd'); nx_ = V('nx_'); nz_ = V('nz_')
qx = V('qx'); qz = V('qz'); qr = V('qr'); li = V('li'); ln = V('ln'); bestd = V('bestd'); besti = V('besti'); along = V('along'); perp = V('perp'); rdx = V('rdx'); rdz = V('rdz')
sx1 = V('sx1'); sz1 = V('sz1'); sx2 = V('sx2'); sz2 = V('sz2'); shotn = V('shotn'); shoty = V('shoty'); tkind = V('tkind'); hpm = V('hpm'); bossi = V('bossi')
Xx = V('Xx'); Xz = V('Xz'); tgtd = V('tgtd'); spawnT = V('spawnT'); regenT = V('regenT')

# HUD
HUDL = tsprite('HudL', -200, -163, 220, 62, '#3dffa8', 'left', 3)
HUDR = tsprite('HudR', 190, -163, 240, 52, '#ffffff', 'right', 3)
HUDOBJ = tsprite('HudObj', -100, 166, 420, 44, '#ffd400', 'left', 3)
HUDTIME = tsprite('HudTime', 262, 166, 96, 52, '#b9c0d8', 'right', 3)
HUDMSG = tsprite('HudMsg', 0, -70, 400, 70, '#ffffff', 'center', 3)
flash_hit = panel('FlashHit', 0, 0, 640, 360, '#ff1030', .30)
cross = P.sprite('Cross', x=0, y=0, size=100)
cross.costume('c', '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><g stroke="#ffffff" stroke-width="2" fill="none" opacity="0.9"><path d="M14 2v8M14 18v8M2 14h8M18 14h8"/><circle cx="14" cy="14" r="1.2" fill="#ffffff"/></g></svg>', 14, 14)
cross_on = V('cross_on', 0)
with when_flag(cross):
    with Forever():
        with If(cross_on.eq(1)): show()
        with Else(): hide()

# ----------------------------------------------------------------- geometry helpers
P_blocked = st.proc('blocked', ['x', 'z', 'r'], warp=True)           # blk = 1 when a circle of radius r at (x, z) overlaps a wall or furniture
with P_blocked.define() as (bx_, bz_, br):
    blk.set(0)
    qx.set(floor(bx_ / 4)); qz.set(floor(bz_ / 4))
    for ddx in (-1, 0, 1):
        for ddz in (-1, 0, 1):
            tmp1.set(qx + ddx); tmp2.set(qz + ddz)
            with If((tmp1 < 0) | (tmp2 < 0) | (tmp1 > Wc - 1) | (tmp2 > Hc - 1)):
                tmp3.set(1)
            with Else():
                tmp3.set(pCells.item(offc + tmp2 * Wc + tmp1 + 1))
            with If(tmp3.eq(1) & ((tmp1 < 0) | (tmp2 < 0) | (tmp1 > Wc - 1) | (tmp2 > Hc - 1))):
                tmp4.set(2.0)
            with Else():
                tmp4.set(cHS.item(tmp3 + 1))
            with If(tmp4 > 0):
                with If((absx(bx_ - (tmp1 * 4 + 2)) < tmp4 + br) & (absx(bz_ - (tmp2 * 4 + 2)) < tmp4 + br)): blk.set(1)

P_los = st.proc('line_of_sight', ['x1', 'z1', 'x2', 'z2'], warp=True)         # losv = 1 when nothing opaque is between the points
with P_los.define() as (lx1, lz1, lx2, lz2):
    losv.set(1)
    ln.set(ceil(sqrt((lx2 - lx1) * (lx2 - lx1) + (lz2 - lz1) * (lz2 - lz1)) / 0.7))
    li.set(1)
    with Until((li > ln - 1) | losv.eq(0)):
        qx.set(floor((lx1 + (lx2 - lx1) * li / ln) / 4)); qz.set(floor((lz1 + (lz2 - lz1) * li / ln) / 4))
        with If((qx < 0) | (qz < 0) | (qx > Wc - 1) | (qz > Hc - 1)):
            losv.set(0)
        with Else():
            with If(cOpq.item(pCells.item(offc + qz * Wc + qx + 1) + 1).eq(1)): losv.set(0)
        li.change(1)

P_angle = st.proc('heading', ['dx', 'dz'], warp=True)       # ang = heading of a direction in degrees (0 = north / -z, 90 = east / +x)
with P_angle.define() as (adx, adz):
    with If(adz.eq(0)):
        with If(adx < 0): ang.set(-90)
        with Else(): ang.set(90)
    with Else():
        ang.set(atan(adx / (0 - adz)))
        with If(adz > 0): ang.set(ang + 180)

P_msg = st.proc('say_hud', ['text'], warp=True)
with P_msg.define() as mtx:
    HUDMSG['txt'].set(mtx); HUDMSG['on'].set(1); msgT.set(timer())

# ----------------------------------------------------------------- enemies
P_spawn = st.proc('spawn_enemy', ['x', 'z', 'kind'], warp=True)
with P_spawn.define() as (sxp, szp, skind):
    besti.set(0); ei.set(1)
    with Until((ei > NE) | besti > 0):
        with If(eSt.item(ei).eq(3)): besti.set(ei)
        ei.change(1)
    with If(besti > 0):
        eX.replace(besti, sxp); eZ.replace(besti, szp); eSt.replace(besti, 0); eK.replace(besti, skind); eCD.replace(besti, rnd(5, 20) / 10); eFl.replace(besti, -9); eYaw.replace(besti, rnd(0, 359))
        with If(skind.eq(1)): eHP.replace(besti, 60 * hpMul)
        with If(skind.eq(2)): eHP.replace(besti, 150 * hpMul)
        with If(skind.eq(3)): eHP.replace(besti, 45 * hpMul)
        with If(skind.eq(4)): eHP.replace(besti, 700 * hpMul)
        with If(skind.eq(5)): eHP.replace(besti, 999999)          # civilians are not shot at, they are only drawn
        with If(ecount < besti): ecount.set(besti)

P_pickkind = st.proc('pick_kind', [], warp=True)               # tkind = enemy kind by the act the story is in
with P_pickkind.define():
    tmp1.set(rnd(1, 100)); tkind.set(1)
    with If(chAct.item(curCh) < 3):
        with If(tmp1 > 86): tkind.set(3)
    with If(chAct.item(curCh).eq(3)):
        with If(tmp1 > 60): tkind.set(2)
        with If(tmp1 > 85): tkind.set(3)
    with If(chAct.item(curCh) > 3):
        with If(tmp1 > 45): tkind.set(2)
        with If(tmp1 > 80): tkind.set(3)

P_wave = st.proc('spawn_wave', ['n'], warp=True)               # n enemies at random posts, the farther from the player the better
with P_wave.define() as wn:
    with Repeat(wn):
        li.set(rnd(1, npo))
        with If(sqrt((poX.item(li) - px) * (poX.item(li) - px) + (poZ.item(li) - pz) * (poZ.item(li) - pz)) < 10):
            li.set(rnd(1, npo))
        P_pickkind()
        P_spawn(poX.item(li) + rnd(-10, 10) / 10, poZ.item(li) + rnd(-10, 10) / 10, tkind)
        eSt.replace(besti, 1)                                   # waves arrive already hunting you

P_hurt = st.proc('hurt_player', ['n'], warp=True)
with P_hurt.define() as hn:
    php.change(0 - hn); lastHit.set(timer()); flash_hit.set(1)
    with If(php < 1): mis_state.set(2)

P_enemies = st.proc('update_enemies', [], warp=True)
with P_enemies.define():
    ei.set(1)
    with Until(ei > ecount):
        with If((eSt.item(ei) < 2)):
            ex.set(eX.item(ei)); ez.set(eZ.item(ei)); ek.set(eK.item(ei))
            evx.set(px - ex); evz.set(pz - ez)
            ed.set(sqrt(evx * evx + evz * evz))
            P_los(ex, ez, px, pz)
            P_angle(evx, evz)
            with If(eSt.item(ei).eq(0)):
                # idle: notice you when close, in view or when you just fired
                with If(losv.eq(1) & ((ed < 22) & ((ed < 7) | ((timer() - lastFire) < 1.0)))):
                    eSt.replace(ei, 1)
                eYaw.replace(ei, eYaw.item(ei) + 0.0)
            with If(eSt.item(ei).eq(1)):
                eYaw.replace(ei, ang)
                eCD.replace(ei, eCD.item(ei) - dt)
                # move toward you unless it can already shoot you from a good distance
                with If(ek.eq(1)): spd.set(2.8)
                with If(ek.eq(2)): spd.set(2.0)
                with If(ek.eq(3)): spd.set(5.2)
                with If(ek.eq(4)): spd.set(2.4)
                with If((ed > 9) | losv.eq(0) | ek.eq(3)):
                    with If(ed > 1.4):
                        mvx.set(evx / ed * spd * dt); mvz.set(evz / ed * spd * dt)
                        P_blocked(ex + mvx, ez, 0.5)
                        with If(blk.eq(0)): eX.replace(ei, ex + mvx)
                        P_blocked(eX.item(ei), ez + mvz, 0.5)
                        with If(blk.eq(0)): eZ.replace(ei, ez + mvz)
                with If(eCD.item(ei) < 0):
                    with If(ek.eq(3)):                                     # rusher: melee
                        with If(ed < 1.9):
                            P_hurt(12 * dmgMul); eCD.replace(ei, 0.8)
                    with Else():
                        with If(losv.eq(1) & (ed < 26)):
                            eFl.replace(ei, timer())
                            with If(rnd(1, 100) < (78 - ed * 2.6)):
                                with If(ek.eq(1)): P_hurt(5 * dmgMul)
                                with If(ek.eq(2)): P_hurt(8 * dmgMul)
                                with If(ek.eq(4)): P_hurt(10 * dmgMul)
                            with If(ek.eq(1)): eCD.replace(ei, 0.55 + rnd(0, 6) / 10)
                            with If(ek.eq(2)): eCD.replace(ei, 0.38 + rnd(0, 4) / 10)
                            with If(ek.eq(4)): eCD.replace(ei, 0.22 + rnd(0, 3) / 10)
        with If(eSt.item(ei).eq(2)):
            with If((timer() - eDT.item(ei)) > 9): eSt.replace(ei, 3)
        ei.change(1)

# ----------------------------------------------------------------- the player's weapon
P_reload = st.proc('reload', [], warp=True)
with P_reload.define():
    with If(rl.eq(0) & (aMag.item(wsel) < wMag.item(wsel)) & (aRes.item(wsel) > 0)):
        rl.set(timer() + 1.3); P_msg('RELOADING')

P_fire = st.proc('fire', [], warp=True)
with P_fire.define():
    with If(aMag.item(wsel) < 1):
        P_reload()
    with Else():
        aMag.replace(wsel, aMag.item(wsel) - 1)
        fcd.set(timer() + wCd.item(wsel)); lastFire.set(timer()); recoil.set(1)
        shotn.set(0)
        with Repeat(wPel.item(wsel)):
            shoty.set(pyaw + rnd(-100, 100) / 100 * wSpr.item(wsel) * 57)
            rdx.set(sin(shoty)); rdz.set(0 - cos(shoty))
            besti.set(0); bestd.set(60)
            ei.set(1)
            with Until(ei > ecount):
                with If((eSt.item(ei) < 2) & (eK.item(ei) < 5)):
                    evx.set(eX.item(ei) - px); evz.set(eZ.item(ei) - pz)
                    along.set(evx * rdx + evz * rdz)
                    perp.set(absx(evx * rdz - evz * rdx))
                    tmp1.set(0.5)
                    with If(eK.item(ei).eq(2)): tmp1.set(0.62)
                    with If(eK.item(ei).eq(4)): tmp1.set(1.0)
                    with If((along > 0.4) & (perp < tmp1) & (along < bestd)):
                        P_los(px, pz, eX.item(ei), eZ.item(ei))
                        with If(losv.eq(1)): besti.set(ei); bestd.set(along)
                ei.change(1)
            with If(besti > 0):
                eHP.replace(besti, eHP.item(besti) - wDmg.item(wsel))
                eSt.replace(besti, 1)
                with If(eHP.item(besti) < 1):
                    eSt.replace(besti, 2); eDT.replace(besti, timer()); kills.change(1)
                    with If(besti.eq(bossi)): mis_state.set(1)
        with If(aMag.item(wsel) < 1): P_reload()

# ----------------------------------------------------------------- player update
P_player = st.proc('update_player', [], warp=True)
with P_player.define():
    # turning: arrows / Q E, and the mouse to either side of the middle of the screen
    with If(key_down('left arrow') | key_down('q')): pyaw.change(0 - 120 * dt)
    with If(key_down('right arrow') | key_down('e')): pyaw.change(120 * dt)
    with If(mouse_x() > 90): pyaw.change((mouse_x() - 90) * 0.012 * dt * 60 * 0.3)
    with If(mouse_x() < -90): pyaw.change((mouse_x() + 90) * 0.012 * dt * 60 * 0.3)
    mvx.set(0); mvz.set(0)
    with If(key_down('w')): mvx.change(sin(pyaw)); mvz.change(0 - cos(pyaw))
    with If(key_down('s')): mvx.change(0 - sin(pyaw)); mvz.change(cos(pyaw))
    with If(key_down('d')): mvx.change(cos(pyaw)); mvz.change(sin(pyaw))
    with If(key_down('a')): mvx.change(0 - cos(pyaw)); mvz.change(0 - sin(pyaw))
    with If(mvx * mvx + mvz * mvz > 1.2): mvx.set(mvx * 0.7071); mvz.set(mvz * 0.7071)
    spd.set(5.2)
    with If(key_down('shift')): spd.set(8.2)
    nx_.set(px + mvx * spd * dt); nz_.set(pz + mvz * spd * dt)
    P_blocked(nx_, pz, 0.45)
    with If(blk.eq(0)): px.set(nx_)
    P_blocked(px, nz_, 0.45)
    with If(blk.eq(0)): pz.set(nz_)
    # weapons
    for k in range(1, 6):
        with If(key_down(str(k)) & (wavail >= k) & wsel.ne(k)):
            wsel.set(k); rl.set(0); fcd.set(timer() + 0.35); P_msg(join(wName.item(k)))
    with If(key_down('r')): P_reload()
    with If(rl > 0):
        with If(timer() > rl):
            tmp1.set(wMag.item(wsel) - aMag.item(wsel))
            with If(tmp1 > aRes.item(wsel)): tmp1.set(aRes.item(wsel))
            aMag.replace(wsel, aMag.item(wsel) + tmp1); aRes.replace(wsel, aRes.item(wsel) - tmp1); rl.set(0)
    with If((key_down('space') | mouse_down()) & (rl.eq(0)) & (timer() > fcd)):
        P_fire()
    with If(recoil > 0): recoil.change(0 - dt * 6)
    with If(recoil < 0): recoil.set(0)
    # slow regeneration when nobody has hit you for a while
    with If(((timer() - lastHit) > 7) & (php < 60)): php.change(dt * 4)

# ----------------------------------------------------------------- objectives, pickups, terminals
P_world = st.proc('update_world', [], warp=True)
with P_world.define():
    mis_t.set(timer() - mt0)
    # medkits and pickups by walking over them
    li.set(1)
    with Until(li > nmed):
        with If(mOn.item(li).eq(1) & (php < 100)):
            with If(sqrt((mX.item(li) - px) * (mX.item(li) - px) + (mZ.item(li) - pz) * (mZ.item(li) - pz)) < 1.4):
                mOn.replace(li, 0); php.change(40)
                with If(php > 100): php.set(100)
                P_msg('MEDKIT  +40')
        li.change(1)
    li.set(1)
    with Until(li > npick):
        with If(kOn.item(li).eq(1)):
            with If(sqrt((kX.item(li) - px) * (kX.item(li) - px) + (kZ.item(li) - pz) * (kZ.item(li) - pz)) < 1.5):
                kOn.replace(li, 0); gotp.change(1)
                aRes.replace(wsel, aRes.item(wsel) + wMag.item(wsel))
                P_msg('PICKED UP  (ammo +)')
        li.change(1)
    li.set(1)
    with Until(li > nciv):
        with If(vOn.item(li).eq(1)):
            with If(sqrt((vX.item(li) - px) * (vX.item(li) - px) + (vZ.item(li) - pz) * (vZ.item(li) - pz)) < 1.6):
                vOn.replace(li, 0); saved.change(1); P_msg('CIVILIAN SAFE')
        li.change(1)
    # terminals: hold E next to one
    hack_i.set(0); li.set(1)
    with Until(li > nterm):
        with If(tP.item(li) < 1):
            with If(sqrt((tX.item(li) - px) * (tX.item(li) - px) + (tZ.item(li) - pz) * (tZ.item(li) - pz)) < 2.6): hack_i.set(li)
        li.change(1)
    with If(hack_i > 0):
        with If(key_down('e')):
            tP.replace(hack_i, tP.item(hack_i) + dt / 2.4)
            P_msg(join('HACKING  ', rround(tP.item(hack_i) * 100), '%'))
            with If(tP.item(hack_i) > 0.999):
                tP.replace(hack_i, 1); hacked.change(1); P_msg('TERMINAL BREACHED')
        with Else(): P_msg('HOLD E TO HACK')
    # mode logic
    with If(mcode.eq(2) & (hacked > nterm - 1)): exitopen.set(1)
    with If(mcode.eq(3) & (gotp > npick - 1)): exitopen.set(1)
    with If(mcode.eq(4) & (gotp > 0)): exitopen.set(1)
    with If(mcode.eq(1)): exitopen.set(1)
    with If(mcode.eq(5)):
        with If(mis_t > 75): mis_state.set(1)
        with If((mis_t > spawnT)):
            spawnT.change(20); wave.change(1); P_wave(3 + wave)
    with If(mcode.eq(6)):
        # next wave when the field is clear
        tmp1.set(0); ei.set(1)
        with Until(ei > ecount):
            with If(eSt.item(ei) < 2): tmp1.change(1)
            ei.change(1)
        with If(tmp1.eq(0)):
            with If(wave > nwave - 1): mis_state.set(1)
            with Else():
                wave.change(1); P_wave(3 + wave * 2); P_msg(join('WAVE ', wave, ' / ', nwave))
    with If(mcode.eq(7)):
        with If(eSt.item(bossi) > 1): mis_state.set(1)
    # extraction
    with If((exitopen.eq(1)) & (mcode < 5)):
        with If(sqrt((Xx - px) * (Xx - px) + (Xz - pz) * (Xz - pz)) < 2.2): mis_state.set(1)
    with If((timer() - msgT) > 2.2): HUDMSG['on'].set(0)

ntx = V('ntx'); ntz = V('ntz'); nrel = V('nrel'); navc = V('navc', '\u25b2'); objtxt = V('objtxt', '')
P_hud = st.proc('update_hud', [], warp=True)
with P_hud.define():
    HUDL['txt'].set(join('HEALTH ', rround(php)))
    with If(php < 35): HUDL['col'].set('#ff3b6b')
    with Else(): HUDL['col'].set('#3dffa8')
    HUDR['txt'].set(join(wName.item(wsel), '   ', aMag.item(wsel), ' / ', aRes.item(wsel)))
    HUDTIME['txt'].set(join(floor(mis_t / 60), ':', letter(1, floor((mis_t % 60) / 10)), floor(mis_t % 10)))
    # what to walk toward: the exit, the nearest unfinished terminal / pickup, or the nearest hostile
    ntx.set(Xx); ntz.set(Xz)
    with If((mcode.eq(2) & exitopen.eq(0)) | (mcode.eq(3) & exitopen.eq(0)) | (mcode.eq(4) & exitopen.eq(0)) | (mcode > 4)):
        bestd.set(99999)
        with If(mcode.eq(2)):
            li.set(1)
            with Until(li > nterm):
                with If(tP.item(li) < 1):
                    with If(sqrt((tX.item(li) - px) * (tX.item(li) - px) + (tZ.item(li) - pz) * (tZ.item(li) - pz)) < bestd):
                        bestd.set(sqrt((tX.item(li) - px) * (tX.item(li) - px) + (tZ.item(li) - pz) * (tZ.item(li) - pz))); ntx.set(tX.item(li)); ntz.set(tZ.item(li))
                li.change(1)
        with If(mcode.eq(3) | mcode.eq(4)):
            li.set(1)
            with Until(li > npick):
                with If(kOn.item(li).eq(1)):
                    with If(sqrt((kX.item(li) - px) * (kX.item(li) - px) + (kZ.item(li) - pz) * (kZ.item(li) - pz)) < bestd):
                        bestd.set(sqrt((kX.item(li) - px) * (kX.item(li) - px) + (kZ.item(li) - pz) * (kZ.item(li) - pz))); ntx.set(kX.item(li)); ntz.set(kZ.item(li))
                li.change(1)
        with If(mcode > 4):
            li.set(1)
            with Until(li > ecount):
                with If((eSt.item(li) < 2) & (eK.item(li) < 5)):
                    with If(sqrt((eX.item(li) - px) * (eX.item(li) - px) + (eZ.item(li) - pz) * (eZ.item(li) - pz)) < bestd):
                        bestd.set(sqrt((eX.item(li) - px) * (eX.item(li) - px) + (eZ.item(li) - pz) * (eZ.item(li) - pz))); ntx.set(eX.item(li)); ntz.set(eZ.item(li))
                li.change(1)
        with If(bestd.eq(99999)): ntx.set(Xx); ntz.set(Xz)
    tgtd.set(rround(sqrt((ntx - px) * (ntx - px) + (ntz - pz) * (ntz - pz))))
    P_angle(ntx - px, ntz - pz)
    nrel.set(((ang - pyaw + 540) % 360) - 180)
    navc.set('\u25b2')
    with If(nrel > 35): navc.set('\u25b6')
    with If(nrel < -35): navc.set('\u25c0')
    with If(absx(nrel) > 145): navc.set('\u25bc')
    with If(mcode.eq(1)): objtxt.set('INFILTRATE  \u2014  reach the extraction point')
    with If(mcode.eq(2)):
        with If(exitopen.eq(1)): objtxt.set('HACK  \u2014  all breached, extract')
        with Else(): objtxt.set(join('HACK  \u2014  breach the terminals  ', hacked, ' / ', nterm))
    with If(mcode.eq(3)):
        with If(exitopen.eq(1)): objtxt.set('EXPLORE  \u2014  all found, extract')
        with Else(): objtxt.set(join('EXPLORE  \u2014  find the intel  ', gotp, ' / ', npick))
    with If(mcode.eq(4)):
        with If(exitopen.eq(1)): objtxt.set('RETRIEVE  \u2014  package secured, extract')
        with Else(): objtxt.set('RETRIEVE  \u2014  find the package (glowing cube)')
    with If(mcode.eq(5)): objtxt.set(join('DEFEND  \u2014  hold out for ', maxe(0, 75 - floor(mis_t)), ' s'))
    with If(mcode.eq(6)): objtxt.set(join('ARENA  \u2014  survive all waves  ', wave, ' / ', nwave))
    with If(mcode.eq(7)): objtxt.set('BOSS  \u2014  take it down')
    HUDOBJ['txt'].set(join(objtxt, '   ', navc, ' ', tgtd, ' m'))
    with If((timer() - lastHit) > 0.18): flash_hit.set(0)

# ----------------------------------------------------------------- drawing
P_box3 = st.proc('draw_cube', ['x', 'y', 'z', 'sx', 'sy', 'sz', 'yaw'], warp=True)
with P_box3.define() as (cx_, cy_, cz_, csx, csy, csz, cyaw):
    mat_select('modelToWorld'); mat_identity(); mat_move(cx_, cy_, cz_); mat_rotate('Y', 0 - cyaw); mat_scale(csx, csy, csz)
    draw_mesh('cube')

P_person = st.proc('draw_person', ['x', 'z', 'yaw', 'kind', 'dead'], warp=True)
with P_person.define() as (hx, hz, hyaw, hk, hdead):
    tmp1.set(1)                                                       # scale
    with If(hk.eq(2)): tmp1.set(1.18)
    with If(hk.eq(4)): tmp1.set(1.9)
    with If(hdead.eq(1)):
        gcolor(0.35, 0.12, 0.14); P_box3(hx, 0.18, hz, 1.1 * tmp1, 0.3, 0.55 * tmp1, hyaw)
    with Else():
        gcolor(0.13, 0.13, 0.18); P_box3(hx, 0.45 * tmp1, hz, 0.52 * tmp1, 0.9 * tmp1, 0.3 * tmp1, hyaw)
        with If(hk.eq(1)): gcolor(0.85, 0.16, 0.28)
        with If(hk.eq(2)): gcolor(0.36, 0.38, 0.5)
        with If(hk.eq(3)): gcolor(0.95, 0.78, 0.15)
        with If(hk.eq(4)): gcolor(1.0, 0.16, 0.8)
        with If(hk.eq(5)): gcolor(0.25, 0.55, 1.0)
        P_box3(hx, 1.22 * tmp1, hz, 0.62 * tmp1, 0.72 * tmp1, 0.36 * tmp1, hyaw)
        gcolor(0.9, 0.7, 0.58); P_box3(hx, 1.78 * tmp1, hz, 0.32 * tmp1, 0.32 * tmp1, 0.32 * tmp1, hyaw)
        with If(hk.eq(2) | hk.eq(4)): gcolor(0.15, 0.15, 0.2); P_box3(hx, 1.92 * tmp1, hz, 0.38 * tmp1, 0.14 * tmp1, 0.38 * tmp1, hyaw)
        with If(hk < 5):
            gcolor(0.08, 0.08, 0.1)
            P_box3(hx + sin(hyaw) * 0.45 * tmp1 + cos(hyaw) * 0.22 * tmp1, 1.2 * tmp1, hz - cos(hyaw) * 0.45 * tmp1 + sin(hyaw) * 0.22 * tmp1, 0.1, 0.12, 0.7 * tmp1, hyaw)

P_draw = st.proc('draw_mission', [], warp=True)
with P_draw.define():
    camX.set(px); camZ.set(pz); camY.set(1.65); camYaw.set(pyaw); camPitch.set(0)
    camFov.set(78); fogN.set(8); fogF.set(75)
    P_view()
    draw_mesh('world')
    # terminals
    li.set(1)
    with Until(li > nterm):
        gcolor(0.12, 0.13, 0.2); P_box3(tX.item(li), 0.6, tZ.item(li), 0.8, 1.2, 0.8, 0)
        with If(tP.item(li) < 1):
            gcolor(aR / 255 * 1.2, aG / 255 * 1.2, aB / 255 * 1.2)
        with Else(): gcolor(0.2, 1, 0.5)
        P_box3(tX.item(li), 1.4, tZ.item(li), 0.6, 0.45, 0.6, 0)
        li.change(1)
    # pickups, medkits, civilians
    li.set(1)
    with Until(li > npick):
        with If(kOn.item(li).eq(1)):
            gcolor(1, 0.86, 0.2); P_box3(kX.item(li), 1.0 + sin(timer() * 180) * 0.12, kZ.item(li), 0.45, 0.45, 0.45, timer() * 90)
        li.change(1)
    li.set(1)
    with Until(li > nmed):
        with If(mOn.item(li).eq(1)):
            gcolor(0.95, 0.95, 1); P_box3(mX.item(li), 0.3, mZ.item(li), 0.6, 0.5, 0.45, 0)
            gcolor(1, 0.15, 0.2); P_box3(mX.item(li), 0.58, mZ.item(li), 0.4, 0.1, 0.14, 0)
        li.change(1)
    li.set(1)
    with Until(li > nciv):
        with If(vOn.item(li).eq(1)): P_person(vX.item(li), vZ.item(li), timer() * 20, 5, 0)
        li.change(1)
    # the way out
    with If(mcode < 5):
        with If(exitopen.eq(1)): gcolor(0.2, 1, 0.55)
        with Else(): gcolor(1, 0.25, 0.3)
        P_box3(Xx, 2.5, Xz, 0.9, 5, 0.9, timer() * 40)
    # enemies
    ei.set(1)
    with Until(ei > ecount):
        with If(eSt.item(ei) < 3):
            with If(eSt.item(ei).eq(2)): P_person(eX.item(ei), eZ.item(ei), eYaw.item(ei), eK.item(ei), 1)
            with Else():
                P_person(eX.item(ei), eZ.item(ei), eYaw.item(ei), eK.item(ei), 0)
                with If((timer() - eFl.item(ei)) < 0.09):
                    gcolor(1, 0.9, 0.4); P_box3(eX.item(ei) + sin(eYaw.item(ei)) * 1.0, 1.25, eZ.item(ei) - cos(eYaw.item(ei)) * 1.0, 0.3, 0.3, 0.3, 0)
        ei.change(1)
    gcolor(1, 1, 1)
    # first-person weapon, drawn over everything
    clear('depth')
    mat_select('worldToView'); mat_identity()
    mat_select('modelToWorld'); mat_identity(); mat_move(0.2, -0.2 + recoil * 0.02, -0.5 + recoil * 0.07); mat_scale(0.055, 0.085, 0.4)
    gcolor(0.55, 0.6, 0.78); draw_mesh('cube')
    mat_select('modelToWorld'); mat_identity(); mat_move(0.2, -0.29, -0.36); mat_scale(0.06, 0.16, 0.1)
    gcolor(0.3, 0.32, 0.42); draw_mesh('cube')
    with If((timer() - lastFire) < 0.06):
        mat_select('modelToWorld'); mat_identity(); mat_move(0.2, -0.19, -0.78); mat_scale(0.12, 0.12, 0.12)
        gcolor(1, 0.9, 0.45); draw_mesh('cube')
    gcolor(1, 1, 1)

# ----------------------------------------------------------------- setting a mission up and running it
P_setup = st.proc('setup_mission', [], warp=True)
with P_setup.define():
    P_build(opplan, opdiff)
    # player
    px.set(pSX.item(opplan) * 4 + 2); pz.set(pSZ.item(opplan) * 4 + 2)
    Xx.set(pXX.item(opplan) * 4 + 2); Xz.set(pXZ.item(opplan) * 4 + 2)
    pyaw.set(0)
    with If(~pCells.item(offc + (pSZ.item(opplan) - 1) * Wc + pSX.item(opplan) + 1).eq(1) & (pSZ.item(opplan) > 0)): pyaw.set(0)
    # face the way with the most room: toward the exit
    P_angle(Xx - px, Xz - pz); pyaw.set(ang)
    php.set(100); wsel.set(1); rl.set(0); fcd.set(0); recoil.set(0); lastHit.set(-9); lastFire.set(-9); kills.set(0); hacked.set(0); gotp.set(0); saved.set(0); wave.set(0); exitopen.set(0)
    spawnT.set(6); mis_state.set(0); bossi.set(0)
    wavail.set(1 + (curCh > 8) + (curCh > 16) + (curCh > 28) + (curCh > 44))
    for k in range(1, 6):
        aMag.replace(k, wMag.item(k)); aRes.replace(k, wRes0.item(k))
    for l, n in ((eSt, NE), ):
        for k in range(1, n + 1): l.replace(k, 3)
    ecount.set(0); nterm.set(0); npick.set(0); nmed.set(0); nciv.set(0); npo.set(0)
    poX.clear(); poZ.clear()
    # tutorial / difficulty (the play row's F column: 100+ = tutorial)
    tmp3.set(sF.item(pc))
    dmgMul.set(1 + (tmp3 % 100) * 0.1); hpMul.set(1 + (tmp3 % 100) * 0.12)
    with If(tmp3 > 99): dmgMul.set(0.55); hpMul.set(0.7)
    with If(retries > 0): dmgMul.set(dmgMul * (1 - mine(retries, 3) * 0.12))
    # entities from the plan
    li.set(pEntStart.item(opplan))
    with Repeat(pEntN.item(opplan)):
        tmp1.set(entT.item(li)); qx.set(entX.item(li) * 4 + 2); qz.set(entZ.item(li) * 4 + 2)
        with If(tmp1.eq(4) & (nterm < NT)): nterm.change(1); tX.replace(nterm, qx); tZ.replace(nterm, qz); tP.replace(nterm, 0)
        with If(tmp1.eq(5) & (npick < NK)): npick.change(1); kX.replace(npick, qx); kZ.replace(npick, qz); kOn.replace(npick, 1)
        with If(tmp1.eq(7) & (nmed < NM)): nmed.change(1); mX.replace(nmed, qx); mZ.replace(nmed, qz); mOn.replace(nmed, 1)
        with If(tmp1.eq(8) & (nciv < NV_)): nciv.change(1); vX.replace(nciv, qx); vZ.replace(nciv, qz); vOn.replace(nciv, 1)
        with If(tmp1.eq(6)): npo.change(1); poX.add(qx); poZ.add(qz)
        li.change(1)
    # who is waiting
    with If((mcode < 5) | mcode.eq(7)):
        ei.set(1)
        with Until(ei > npo):
            with If((ei % 2).eq(1) | (npo < 14)):
                P_pickkind(); P_spawn(poX.item(ei), poZ.item(ei), tkind)
            ei.change(1)
    with If(mcode.eq(7)):                                      # the boss waits at the far end
        P_spawn(Xx, Xz, 4); bossi.set(besti)
        with If(npo.eq(0)): wave.set(0)
    with If(mcode.eq(6)):
        nwave.set(3); wave.set(1)
        P_wave(4)
    with If((mcode.eq(5)) & (npo.eq(0))): poX.add(Xx); poZ.add(Xz); npo.set(1)
    with If((mcode.eq(6)) & (npo.eq(0))): poX.add(Xx); poZ.add(Xz); npo.set(1)
    mt0.set(timer()); tlast.set(timer()); misdone.set(0); skipT.set(0)

mission_ticks = V('mission_ticks')
P_loop = st.proc('mission_loop', [], warp=False)
with P_loop.define():
    mis_on.set(1); bd_on.set(0); cross_on.set(1)
    for t in (HUDL, HUDR, HUDOBJ, HUDTIME): t['on'].set(1)
    with Until(mis_state > 0):
        dt.set(timer() - tlast); tlast.set(timer())
        with If(dt > 0.05): dt.set(0.05)
        P_player(); P_enemies(); P_world(); P_hud()
        # hold K for a couple of seconds to skip an operation you are stuck on
        with If(key_down('k')): skipT.change(dt)
        with Else(): skipT.set(0)
        with If(skipT > 1.5): mis_state.set(3)
        P_draw()
        mission_ticks.change(1)
    for t in (HUDL, HUDR, HUDOBJ, HUDTIME, HUDMSG): t['on'].set(0)
    cross_on.set(0); mis_on.set(0); flash_hit.set(0)

P_mrun = st.proc('mission_run', [], warp=False)
with P_mrun.define():
    opdesc.set(sB.item(pc)); opplan.set(sC.item(pc)); opdiff.set(sD.item(pc))
    mcode.set(1)
    for i, nm in enumerate(('infiltrate', 'hack', 'explore', 'retrieve', 'defend', 'arena', 'boss')):
        with If(sA.item(pc).eq(nm)): mcode.set(i + 1)
    with If(devPlan > 0): opplan.set(devPlan); mcode.set(devMode)
    WHO['on'].set(0); BODY['on'].set(0); CONT['on'].set(0); dim_story.set(0)
    bd_on.set(0)
    # briefing
    P_build(opplan, opdiff)
    bdX.set(pSX.item(opplan) * 4 + 2); bdZ.set(pSZ.item(opplan) * 4 + 2); camX.set(bdX); camZ.set(bdZ); camY.set(1.65); bdY0.set(0); fogN.set(6); fogF.set(60); bd_on.set(1)
    dim_full.set(1)
    HEAD['txt'].set(join('OPERATION  —  ', sA.item(pc))); HEAD['col'].set('#ff3b6b'); HEAD['on'].set(1)
    SUB['txt'].set(opdesc); SUB['col'].set('#e6e9f7'); SUB['on'].set(1)
    HINT['txt'].set('WASD move  •  ← → / Q E / mouse turn  •  SPACE or click fire  •  R reload  •  1–5 weapons  •  hold E to hack  •  hold K to skip'); HINT['on'].set(1)
    P_wait()
    HEAD['on'].set(0); SUB['on'].set(0); HINT['on'].set(0); dim_full.set(0)
    retries.set(0); misdone.set(0)
    with Until(misdone.eq(1)):
        P_setup()
        P_loop()
        with If(mis_state.eq(1)):
            misdone.set(1)
            dim_full.set(1)
            HEAD['txt'].set('OPERATION COMPLETE'); HEAD['col'].set('#3dffa8'); HEAD['on'].set(1)
            SUB['txt'].set(join('Time ', floor(mis_t / 60), ':', letter(1, floor((mis_t % 60) / 10)), floor(mis_t % 10), '     Hostiles down ', kills, '     Terminals ', hacked, '     Civilians safe ', saved)); SUB['col'].set('#e6e9f7'); SUB['on'].set(1)
            P_wait()
            HEAD['on'].set(0); SUB['on'].set(0); dim_full.set(0)
        with If(mis_state.eq(3)): misdone.set(1)
        with If(mis_state.eq(2)):
            retries.change(1)
            dim_full.set(1)
            HEAD['txt'].set('SIGNAL LOST'); HEAD['col'].set('#ff3b6b'); HEAD['on'].set(1)
            SUB['txt'].set('Press SPACE to try again.   (The enemies get a little less accurate each time.)'); SUB['col'].set('#e6e9f7'); SUB['on'].set(1)
            P_wait()
            HEAD['on'].set(0); SUB['on'].set(0); dim_full.set(0)
    bd_on.set(0); dim_full.set(0)

# ----------------------------------------------------------------- start-up for the cube mesh
with when_flag(st):
    create_mesh('cube'); mesh_cull('cube', 'nothing')
    mesh_xyz('cube', cuX, cuY, cuZ); mesh_rgb('cube', cuR, cuG, cuB)

with P_mission.define():
    with If(autoplay.eq(0) | (devPlan > 0)): P_mrun()
