"""Title screen, menus (chapter select, journal, stats) and the boot sequence."""
from nvcore import *
from nvworld import *
from nvstory import *
from nvmission import *

STREET = PLAN_LIST_NAMES = [p['name'] for p in PLAN_LIST]
street_idx = STREET.index('street') + 1
first_scene = next(r for r in STORY['rows'] if r['T'] == 3)
title_pal = first_scene['D']

# the NEON VEINS lettering: a cyan fringe under a yellow face (the game's own logo is an SVG; this is the Scratch cousin)
LOGO2 = tsprite('Logo2', -3, 109, 600, 210, '#19f0ff', 'center', 0)
LOGO = tsprite('Logo', 0, 112, 600, 210, '#ffd400', 'center', 5, '#2a1c00')
mnu = Ls('mnu'); mnuSel = V('mnuSel'); mnuN = V('mnuN'); mnuY = V('mnuY', 20)
devMenu = V('devMenu', 1); devChapter = V('devChapter', 1); devQuit = V('devQuit', 0)

# ----------------------------------------------------------------- a generic vertical menu: items in `mnu`, result in `chosen`
P_menu = st.proc('run_menu', ['top'], warp=False)
with P_menu.define() as mtop:
    mnuN.set(mnu.length())
    nopt.set(mnuN)
    sel.set(1); chosen.set(0)
    for k in range(1, 7):
        o = OPTS[k - 1]
        o['sz'].set(52); o['w'].set(560)
        o['y'].set(mtop - 30 * (k - 1)); o['x'].set(0)
        oyT.replace(k, mtop - 30 * (k - 1) + 14); oyB.replace(k, mtop - 30 * (k - 1) - 14)
    with Until(chosen > 0):
        P_mouse()
        for k in range(1, 7):
            o = OPTS[k - 1]
            with If(mnuN >= k):
                with If(sel.eq(k)): o['txt'].set(join('▸  ', mnu.item(k))); o['col'].set('#ffd400')
                with Else(): o['txt'].set(join('    ', mnu.item(k))); o['col'].set('#c9cfe6')
                o['on'].set(1)
            with Else(): o['on'].set(0)
        with If(key_down('up arrow') | key_down('w')):
            with If(sel > 1): sel.change(-1)
            wait(0.16)
        with If(key_down('down arrow') | key_down('s')):
            with If(sel < mnuN): sel.change(1)
            wait(0.16)
        for k in range(1, 7):
            with If((mnuN >= k) & (mouse_y() < oyT.item(k)) & (mouse_y() > oyB.item(k)) & (mouse_x() > -260) & (mouse_x() < 260)):
                with If(mmoved.eq(1) | mouse_down()): sel.set(k)
                with If(mouse_down()): chosen.set(k)
        with If(key_down('enter') | key_down('space')): chosen.set(sel)
        with If(autoplay.eq(1)): chosen.set(devMenu)
    for o in OPTS:
        o['on'].set(0); o['sz'].set(40); o['w'].set(600); o['x'].set(0)
    wait_until(~pressed())


# ----------------------------------------------------------------- state resets
P_newgame = st.proc('new_game', [], warp=True)
with P_newgame.define():
    for k in range(1, 6): stats.replace(k, 50)
    for l in (facts, sidesDone, sidesOpen, journal, evidence, mysteries, memories): l.clear()
    flagAuto.set(0); flagCtl.set(0); stars.set(0); actShown.set(0); ending.set(0)

# ----------------------------------------------------------------- stats and journal screens
P_bar = st.proc('bar_text', ['v'], warp=True)
barv = V('barv', '')
with P_bar.define() as bv:
    barv.set('')
    tmp1.set(0)
    with Repeat(20):
        with If(bv > tmp1 * 5 + 2.5): barv.set(join(barv, '▮'))
        with Else(): barv.set(join(barv, '▯'))
        tmp1.change(1)

with P_stats.define():
    dim_full.set(1)
    HEAD['txt'].set('RELATIONSHIPS  &  STANDING'); HEAD['col'].set('#ffd400'); HEAD['on'].set(1); HEAD['y'].set(150); HEAD['sz'].set(60)
    BODY['x'].set(0); BODY['y'].set(20); BODY['sz'].set(52); BODY['w'].set(520)
    BODY['txt'].set('')
    for k in range(1, 6):
        P_bar(stats.item(k))
        BODY['txt'].set(join(BODY['txt'], statName.item(k), '\n', barv, '   ', rround(stats.item(k)), '\n\n'))
    BODY['txt'].set(join(BODY['txt'], 'Side quests done: ', sidesDone.length(), '     Journal entries: ', journal.length(), '     Paper stars: ', stars, ' / 12'))
    BODY['col'].set('#ffffff'); BODY['on'].set(1)
    HINT['txt'].set('SPACE / click to close'); HINT['on'].set(1)
    wait(0.2)
    wait_until(pressed())
    wait_until(~pressed())
    BODY['on'].set(0); HINT['on'].set(0); HEAD['on'].set(0); HEAD['y'].set(40); HEAD['sz'].set(100); dim_full.set(0)
    BODY['y'].set(-130); BODY['sz'].set(44); BODY['w'].set(600)

jtab = V('jtab'); jtxt = V('jtxt', ''); jn = V('jn')
jname = Ls('jname', ['ENTRIES', 'EVIDENCE', 'MYSTERIES', 'MEMORIES', 'SIDE QUESTS DONE'])
P_jfill = st.proc('journal_fill', ['k'], warp=True)
with P_jfill.define() as jk:
    jtxt.set(''); 
    for idx, lst in enumerate((journal, evidence, mysteries, memories, sidesDone), start=1):
        with If(jk.eq(idx)):
            jn.set(lst.length())
            ii.set(maxe(1, jn - 7))
            with Until(ii > jn):
                jtxt.set(join(jtxt, '• ', lst.item(ii), '\n\n'))
                ii.change(1)
    with If(jtxt.eq('')): jtxt.set('Nothing here yet.')

with P_journal.define():
    dim_full.set(1); jtab.set(1)
    HEAD['y'].set(150); HEAD['sz'].set(60); HEAD['col'].set('#19f0ff'); HEAD['on'].set(1)
    BODY['y'].set(-10); BODY['sz'].set(40); BODY['w'].set(560); BODY['col'].set('#e6e9f7'); BODY['on'].set(1)
    HINT['txt'].set('← → change tab   •   SPACE / click to close   (shows the latest entries)'); HINT['on'].set(1)
    wait(0.2)
    with Until(pressed()):
        HEAD['txt'].set(join('JOURNAL  —  ', jname.item(jtab), '  (', jtab, '/5)'))
        P_jfill(jtab)
        BODY['txt'].set(jtxt)
        with If(key_down('right arrow') | key_down('d')):
            with If(jtab < 5): jtab.change(1)
            wait(0.2)
        with If(key_down('left arrow') | key_down('a')):
            with If(jtab > 1): jtab.change(-1)
            wait(0.2)
    wait_until(~pressed())
    BODY['on'].set(0); HINT['on'].set(0); HEAD['on'].set(0); HEAD['y'].set(40); HEAD['sz'].set(100); dim_full.set(0)
    BODY['y'].set(-130); BODY['sz'].set(44); BODY['w'].set(600)

# ----------------------------------------------------------------- chapter select
cpage = V('cpage')
chapLine = V('chapLine', '')
P_chapters = st.proc('chapter_select', [], warp=False)
with P_chapters.define():
    dim_full.set(1); cpage.set(0); chosen.set(0)
    HEAD['y'].set(152); HEAD['sz'].set(60); HEAD['col'].set('#ffd400'); HEAD['on'].set(1)
    HEAD['txt'].set('CHAPTER SELECT')
    HINT['txt'].set('↑↓ choose   •   ← → page   •   ENTER / click to start   •   ESC (B) to go back   •   a chapter started from here begins with neutral standing'); HINT['on'].set(1)
    sel.set(1)
    wait(0.25)
    with Until(chosen.ne(0)):
        P_mouse()
        for k in range(1, 7):
            o = OPTS[k - 1]
            tmp1.set(cpage * 6 + k)
            with If(tmp1 > chId.length()):
                o['on'].set(0)
            with Else():
                with If(sel.eq(k)):
                    o['txt'].set(join('▸  ', chId.item(tmp1), '  —  ', chTitle.item(tmp1)))
                    o['col'].set('#ffd400')
                with Else():
                    o['txt'].set(join('    ', chId.item(tmp1), '  —  ', chTitle.item(tmp1)))
                    o['col'].set('#c9cfe6')
                o['y'].set(95 - 30 * (k - 1)); o['sz'].set(48); o['w'].set(560)
                oyT.replace(k, 95 - 30 * (k - 1) + 14); oyB.replace(k, 95 - 30 * (k - 1) - 14)
                o['on'].set(1)
        with If(key_down('up arrow') | key_down('w')):
            with If(sel > 1): sel.change(-1)
            wait(0.14)
        with If(key_down('down arrow') | key_down('s')):
            with If(sel < 6): sel.change(1)
            wait(0.14)
        with If(key_down('right arrow') | key_down('d')):
            with If((cpage + 1) * 6 < chId.length()): cpage.change(1)
            wait(0.2)
        with If(key_down('left arrow') | key_down('a')):
            with If(cpage > 0): cpage.change(-1)
            wait(0.2)
        for k in range(1, 7):
            with If((mouse_y() < oyT.item(k)) & (mouse_y() > oyB.item(k)) & (mouse_x() > -280) & (mouse_x() < 280) & ((cpage * 6 + k) < chId.length() + 1)):
                with If(mmoved.eq(1) | mouse_down()): sel.set(k)
                with If(mouse_down()): chosen.set(cpage * 6 + k)
        with If(key_down('enter') | key_down('space')):
            with If(cpage * 6 + sel < chId.length() + 1): chosen.set(cpage * 6 + sel)
        with If(key_down('escape') | key_down('b')): chosen.set(-1)
        with If(autoplay.eq(1)): chosen.set(devChapter)
    for o in OPTS:
        o['on'].set(0); o['sz'].set(40); o['w'].set(600)
    HEAD['on'].set(0); HEAD['y'].set(40); HEAD['sz'].set(100); HINT['on'].set(0); dim_full.set(0)
    wait_until(~pressed())

# ----------------------------------------------------------------- the end of a run, and the title
P_theend = st.proc('the_end', [], warp=False)
with P_theend.define():
    dim_full.set(1)
    HEAD['txt'].set('THE END'); HEAD['col'].set('#ffd400'); HEAD['on'].set(1)
    SUB['txt'].set(join('Ending ', endLetter.item(ending), ' — ', endTitle.item(ending), '\n\n', endDesc.item(ending))); SUB['col'].set('#e6e9f7'); SUB['sz'].set(44); SUB['w'].set(540); SUB['on'].set(1)
    with If(ending.eq(0)): SUB['txt'].set('Chapter finished.')
    HINT['txt'].set('SPACE / click to return to the title'); HINT['on'].set(1)
    wait(0.3)
    with If(autoplay.eq(0)):
        wait_until(pressed()); wait_until(~pressed())
    HEAD['on'].set(0); SUB['on'].set(0); SUB['sz'].set(50); SUB['w'].set(520); HINT['on'].set(0); dim_full.set(0)

P_howto = st.proc('how_to_play', [], warp=False)
with P_howto.define():
    dim_full.set(1)
    HEAD['txt'].set('HOW TO PLAY'); HEAD['col'].set('#ffd400'); HEAD['y'].set(150); HEAD['sz'].set(70); HEAD['on'].set(1)
    BODY['x'].set(0); BODY['y'].set(5); BODY['sz'].set(46); BODY['w'].set(540); BODY['col'].set('#e6e9f7')
    BODY['txt'].set('STORY\nSPACE / ENTER / click — next line        J — journal        I — relationships and standing\nUp / Down or W / S and ENTER, a number key, or the mouse — choose\n\nOPERATIONS  (first person)\nWASD move, SHIFT sprint, Left / Right arrows or Q / E or the mouse at the screen edges to turn\nSPACE or click — fire        R — reload        1 to 5 — weapons (they unlock as the story goes on)\nHold E at a terminal to hack it        Walk over pickups and medkits\nHold K for two seconds to skip an operation you are stuck on\n\nEvery chapter, line, choice and ending of the HTML game is in here; the game systems are smaller.')
    BODY['on'].set(1)
    HINT['txt'].set('SPACE / click to go back'); HINT['on'].set(1)
    wait(0.25); wait_until(pressed()); wait_until(~pressed())
    BODY['on'].set(0); HINT['on'].set(0); HEAD['on'].set(0); HEAD['y'].set(40); HEAD['sz'].set(100); dim_full.set(0)
    BODY['y'].set(-130); BODY['sz'].set(44); BODY['w'].set(600)

P_title = st.proc('title_screen', [], warp=False)
with P_title.define():
    for t in (WHO, BODY, CONT, HEAD, SUB, HINT, PROMPT): t['on'].set(0)
    dim_story.set(0); dim_full.set(0)
    P_backdrop(street_idx, title_pal)
    bdSpin.set(1)
    LOGO['txt'].set('NEON VEINS'); LOGO2['txt'].set('NEON VEINS'); LOGO['on'].set(1); LOGO2['on'].set(1)
    SUB['txt'].set('SCRATCH EDITION   •   TurboWarp + Simple 3D'); SUB['col'].set('#b9c0d8'); SUB['y'].set(52); SUB['sz'].set(40); SUB['on'].set(1)
    mnu.clear(); mnu.add('NEW GAME'); mnu.add('CHAPTER SELECT'); mnu.add('JOURNAL'); mnu.add('RELATIONSHIPS'); mnu.add('HOW TO PLAY')
    HINT['txt'].set('↑ ↓  ENTER   •   or use the mouse'); HINT['on'].set(1)
    P_menu(10)
    LOGO['on'].set(0); LOGO2['on'].set(0); SUB['on'].set(0); SUB['y'].set(-10); SUB['sz'].set(50); HINT['on'].set(0)

with when_flag(st):
    wait(0.3)
    with If(devPlan > 0):
        pc.set(devRow); P_mission()
    with Else():
        with Forever():
            P_title()
            with If(chosen.eq(1)):
                P_newgame(); curCh.set(1); pc.set(chStart.item(1)); P_run(); P_theend()
            with If(chosen.eq(2)):
                P_chapters()
                with If(chosen > 0):
                    tmp4.set(chosen)
                    P_newgame(); curCh.set(tmp4); pc.set(chStart.item(tmp4)); P_run(); P_theend()
            with If(chosen.eq(3)): P_journal()
            with If(chosen.eq(4)): P_stats()
            with If(chosen.eq(5)): P_howto()
            with If(autoplay.eq(1) & devQuit.eq(1)): stop_this()
with when_flag(st):
    with Forever():
        with If(bd_on.eq(1)): P_bd_render()
        wait(0.0)
