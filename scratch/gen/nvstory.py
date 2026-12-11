"""The story interpreter and its UI (dialogue, choices, cards, endings)."""
from nvcore import *

# =============================================================== input helpers
def pressed(): return key_down('space') | key_down('enter') | mouse_down()
def pause(t):
    with If(autoplay.eq(0)): wait(t)

P_wait = st.proc('wait_input', [], warp=False)
with P_wait.define():
    with If(autoplay.eq(0)):
        wait(0.04)
        wait_until(pressed() | key_down('j') | key_down('i'))
        with If(key_down('j')): P_journal()
        with If(key_down('i')): P_stats()
        wait_until(~pressed())

# =============================================================== stats / toasts
toast_t0 = V('toast_t0')
P_toast = st.proc('toast', ['head', 'text', 'color'], warp=True)
P_stat = st.proc('stat_change', ['i', 'd'], warp=True)
with P_stat.define() as (si, sd):
    tmp1.set(sd * 0.45)
    tmp2.set(stats.item(si))
    with If(tmp1 > 0):
        tmp3.set(tmp2 + tmp1 * (1.25 - tmp2 / 100))
    with Else():
        tmp3.set(tmp2 + tmp1 * (0.25 + tmp2 / 100))
    tmp3.set(rround(tmp3 * 10) / 10)
    with If(tmp3 < 0): tmp3.set(0)
    with If(tmp3 > 100): tmp3.set(100)
    stats.replace(si, tmp3)
    with If(tmp3 > tmp2 + 0.49): P_toast(join(statName.item(si), ' \u25b2'), '', statCol.item(si))
    with If(tmp3 < tmp2 - 0.49): P_toast(join(statName.item(si), ' \u25bc'), '', statCol.item(si))

with P_toast.define() as (th, tt, tc):
    TOAST['txt'].set(join(th, '\n', tt)); TOAST['col'].set(tc); TOAST['on'].set(1); toast_t0.set(timer())
with when_flag(st):
    with Forever():
        with If(TOAST['on'].eq(1) & ((timer() - toast_t0) > 3.4)): TOAST['on'].set(0)
        wait(0.1)

# =============================================================== conditions (NV.Cond.test as a tiny interpreter)
P_split = st.proc('split_pipe', ['s'], warp=True)
with P_split.define() as ps:
    tmpSt.clear(); ck_.set('')
    ii.set(2)
    with Repeat(length(ps) - 1):
        with If(letter(ii, ps).eq('|')):
            with If(ck_.ne('')): tmpSt.add(ck_)
            ck_.set('')
        with Else():
            ck_.set(join(ck_, letter(ii, ps)))
        ii.change(1)

P_fscore = st.proc('fact_score', ['stems', 'lo'], warp=True)
with P_fscore.define() as (fs, flo):
    P_split(fs)
    fbest.set(0)
    jj.set(flo)
    with If(jj < 1): jj.set(1)
    with Until(jj > facts.length()):
        tmp1.set(0)
        ii.set(1)
        with Until(ii > tmpSt.length()):
            with If(contains(facts.item(jj), join('|', tmpSt.item(ii), '|'))): tmp1.change(1)
            ii.change(1)
        with If(tmp1 > fbest): fbest.set(tmp1)
        jj.change(1)

kk = V('kk')
P_eval = st.proc('eval_cond', ['start'], warp=True)
with P_eval.define() as estart:
    cpos.set(estart); cand.set(1); cres.set(0); kk.set(0)
    with Until(kk.eq(99)):
        kk.set(cK.item(cpos))
        with If(kk.eq(1)):
            with If(stats.item(cA.item(cpos)) < cB.item(cpos)): cand.set(0)
        with If(kk.eq(2)):
            with If(~(stats.item(cA.item(cpos)) < cB.item(cpos))): cand.set(0)
        with If(kk.eq(3)):
            with If(cB.item(cpos).eq(1)):
                with If(~sidesDone.has(cA.item(cpos))): cand.set(0)
            with Else():
                with If(sidesDone.has(cA.item(cpos))): cand.set(0)
        with If(kk.eq(10)):
            with If(cand.eq(1)): cres.set(1)
            cand.set(1)
        with If(kk.eq(11)):
            P_fscore(cA.item(cpos), facts.length() - 5)
            with If(fbest > 0): cres.set(1)
        with If(kk.eq(12)):
            P_fscore(cA.item(cpos), 1)
            with If(~(fbest < cB.item(cpos))): cres.set(1)
        with If(kk.eq(15)):
            P_fscore(cA.item(cpos), facts.length() - 3)
        cpos.change(1)

# =============================================================== cards, scenes
P_card = st.proc('card', ['head', 'sub', 'col', 'secs'], warp=False)
with P_card.define() as (ch_, cs_, cc_, csecs):
    HEAD['txt'].set(ch_); HEAD['col'].set(cc_); SUB['txt'].set(cs_); HEAD['on'].set(1); SUB['on'].set(1)
    tmp1.set(timer())
    with If(autoplay.eq(0)):
        wait_until(((timer() - tmp1) > csecs) | key_down('space') | key_down('enter'))
    HEAD['on'].set(0); SUB['on'].set(0)
    pause(0.03)

P_scene = st.proc('enter_scene', ['plan', 'head', 'rest'], warp=False)
with P_scene.define() as (sp_, sh_, sr_):
    dim_story.set(0) if False else None
    dim_story_on = dim_story
    WHO['on'].set(0); BODY['on'].set(0); CONT['on'].set(0)
    dim_story.set(0)
    P_card(sh_, sr_, '#ffd400', 2.2)

# =============================================================== choices
oyT = Ls('oyT', [0] * 6); oyB = Ls('oyB', [0] * 6)
sel = V('sel'); chosen = V('chosen'); nopt = V('nopt'); optrow = V('optrow'); ytop = V('ytop'); hh_ = V('hh_'); lines_ = V('lines_')
CPL = 96          # characters per line at the option size (calibrated against the renderer)
LINE_H = 16.1
P_optshow = st.proc('show_options', ['sel'], warp=True)
with P_optshow.define() as ssel:
    for k in range(1, 7):
        o = OPTS[k - 1]
        with If(nopt >= k):
            optrow.set(pc + k)
            o['txt'].set(join(ssel.eq(k) if False else '', ''))
            with If(ssel.eq(k)):
                o['txt'].set(join('► ', k, '. ', sA.item(optrow), sB.item(optrow) if False else ''))
                o['col'].set('#19f0ff')
            with Else():
                o['txt'].set(join('   ', k, '. ', sA.item(optrow)))
                o['col'].set('#ffffff')
            with If(sB.item(optrow).ne('')):
                o['txt'].set(join(o['txt'], '  —  ', sB.item(optrow)))
            o['on'].set(1)
        with Else():
            o['on'].set(0)

P_layout = st.proc('layout_options', [], warp=True)
with P_layout.define():
    ytop.set(PROMPT['y'] - 20)
    with If(PROMPT['txt'].eq('')): ytop.set(120)
    for k in range(1, 7):
        o = OPTS[k - 1]
        with If(nopt >= k):
            optrow.set(pc + k)
            lines_.set(ceil((length(sA.item(optrow)) + length(sB.item(optrow)) + 8) / CPL))
            with If(lines_ < 1): lines_.set(1)
            hh_.set(lines_ * LINE_H + 12)
            o['y'].set(ytop - hh_ / 2)
            oyT.replace(k, ytop); oyB.replace(k, ytop - hh_)
            ytop.set(ytop - hh_ - 4)

P_choice = st.proc('run_choice', [], warp=False)
with P_choice.define():
    nopt.set(sC.item(pc))
    PROMPT['txt'].set(sB.item(pc)); PROMPT['on'].set(1)
    with If(sB.item(pc).eq('')): PROMPT['on'].set(0)
    WHO['on'].set(0); BODY['on'].set(0); CONT['on'].set(0)
    dim_full.set(1)
    P_layout()
    sel.set(1); chosen.set(0)
    P_optshow(sel)
    HINT['txt'].set('↑↓ / W S to move   •   ENTER / SPACE / CLICK to choose   •   or press the number'); HINT['on'].set(1)
    pause(0.15)
    with Until(chosen > 0):
        P_mouse()
        with If(autoplay.eq(1)):
            with If(autochoice.eq(1)): chosen.set(1)
            with If(autochoice.eq(2)): chosen.set(nopt)
            with If(autochoice.eq(3)): chosen.set(rnd(1, nopt))
        with Else():
            with If((key_down('up arrow') | key_down('w')) & (sel > 1)):
                sel.change(-1); P_optshow(sel); wait(0.16)
            with If((key_down('down arrow') | key_down('s')) & (sel < nopt)):
                sel.change(1); P_optshow(sel); wait(0.16)
            for k in range(1, 7):
                with If(key_down(str(k)) & (nopt >= k)): chosen.set(k)
            for k in range(1, 7):                                          # the mouse: hover selects, click chooses
                with If((nopt >= k) & (mouse_y() < oyT.item(k)) & (mouse_y() > oyB.item(k)) & (mouse_x() > -310) & (mouse_x() < 310)):
                    with If(sel.ne(k) & (mmoved.eq(1) | mouse_down())): sel.set(k); P_optshow(sel)
                    with If(mouse_down()): chosen.set(k)
            with If(key_down('enter') | key_down('space')): chosen.set(sel)
    for o in OPTS: o['on'].set(0)
    PROMPT['on'].set(0); HINT['on'].set(0); dim_full.set(0)
    optrow.set(pc + chosen)
    facts.add(sE.item(optrow))
    with If(facts.length() > 450): facts.delete(1)
    pc.set(sD.item(optrow))
    pause(0.12)

# =============================================================== endings
endOk = Ls('endOk', [1, 0, 0, 0, 0, 0])
reqText = Ls('reqText', ['Always available.', 'Requires high AI Sympathy (60+).', 'Needs AI Sympathy 55+ and AI autonomy supported in 3+ major decisions.',
                         'Needs Corporate Leverage 58+ or an alliance with Elena.', 'Needs SQ45 and SQ50 done, Civilian Hope 60+ and no Dominion alliance.',
                         'Needs SQ60 done, Raven Trust 55+, Voss Integrity 55+ and no absolute control.'])
P_hasfact = st.proc('has_fact2', ['a', 'b'], warp=True)
hasf = V('hasf')
with P_hasfact.define() as (fa, fb):
    hasf.set(0); jj.set(1)
    with Until(jj > facts.length()):
        with If(contains(facts.item(jj), join('|', fa, '|')) & contains(facts.item(jj), join('|', fb, '|'))): hasf.set(1)
        jj.change(1)

P_final = st.proc('run_final', [], warp=False)
with P_final.define():
    TOAST['on'].set(0)
    endOk.replace(1, 1)
    endOk.replace(2, stats.item(5) > 59.9999)
    P_hasfact('elena', 'allia'); tmp3.set(hasf)
    endOk.replace(3, (stats.item(5) > 54.9999) & (flagAuto > 2.5))
    endOk.replace(4, (stats.item(4) > 57.9999) | tmp3.eq(1))
    P_hasfact('domin', 'allia')
    endOk.replace(5, sidesDone.has('SQ45') & sidesDone.has('SQ50') & (stats.item(3) > 59.9999) & hasf.eq(0))
    endOk.replace(6, sidesDone.has('SQ60') & (stats.item(1) > 54.9999) & (stats.item(2) > 54.9999) & (flagCtl < 3.5))
    WHO['on'].set(0); BODY['on'].set(0); CONT['on'].set(0)
    dim_full.set(1)
    PROMPT['txt'].set('THE LAST DOOR  —  choose how New Avalon ends'); PROMPT['on'].set(1); PROMPT['y'].set(150)
    sel.set(1); chosen.set(0)
    for k in range(1, 7):
        o = OPTS[k - 1]
        o['y'].set(115 - 30 * (k - 1)); oyT.replace(k, 130 - 30 * (k - 1)); oyB.replace(k, 100 - 30 * (k - 1))
        o['on'].set(1)
    nopt.set(6)
    pause(0.15)
    with Until(chosen > 0):
        P_mouse()
        for k in range(1, 7):
            o = OPTS[k - 1]
            with If(sel.eq(k)): o['txt'].set(join('► ', endLetter.item(k), ' — ', endTitle.item(k), ' ', ''))
            with Else(): o['txt'].set(join('   ', endLetter.item(k), ' — ', endTitle.item(k)))
            with If(endOk.item(k).eq(1)):
                with If(sel.eq(k)): o['col'].set('#19f0ff')
                with Else(): o['col'].set('#ffffff')
            with Else():
                o['col'].set('#5b6280'); o['txt'].set(join(o['txt'], '   (locked)'))
        with If(endOk.item(sel).eq(1)): BODY['col'].set('#ffffff')
        with Else(): BODY['col'].set('#ff6b8a')
        with If(endOk.item(sel).eq(1)): BODY['txt'].set(endDesc.item(sel))
        with Else(): BODY['txt'].set(join(reqText.item(sel), ' Right now: Raven ', stats.item(1), ', Voss ', stats.item(2), ', Hope ', stats.item(3), ', Leverage ', stats.item(4), ', AI ', stats.item(5), '.'))
        BODY['on'].set(1); BODY['y'].set(-120)
        with If(autoplay.eq(1)):
            with If(autochoice.eq(1)): chosen.set(1)
            with If(autochoice.eq(2)):
                chosen.set(1)
                for k in range(2, 7):
                    with If(endOk.item(k).eq(1)): chosen.set(k)
            with If(autochoice.eq(3)):
                chosen.set(1)
                for k in range(2, 7):
                    with If(endOk.item(k).eq(1) & rnd(1, 3).eq(1)): chosen.set(k)
        with Else():
            with If(key_down('up arrow') | key_down('w')):
                with If(sel > 1): sel.change(-1)
                wait(0.16)
            with If(key_down('down arrow') | key_down('s')):
                with If(sel < 6): sel.change(1)
                wait(0.16)
            for k in range(1, 7):
                with If((mouse_y() < oyT.item(k)) & (mouse_y() > oyB.item(k)) & (mouse_x() > -310) & (mouse_x() < 310)):
                    with If(mmoved.eq(1) | mouse_down()): sel.set(k)
                    with If(mouse_down() & endOk.item(k).eq(1)): chosen.set(k)
            with If(key_down('enter') | key_down('space')):
                with If(endOk.item(sel).eq(1)): chosen.set(sel)
                wait(0.16)
        wait(0.02)
    for o in OPTS: o['on'].set(0)
    PROMPT['on'].set(0); BODY['on'].set(0); BODY['y'].set(-133); PROMPT['y'].set(100); dim_full.set(0)
    ending.set(chosen)
    curCh.set(chId.index(join('70', endLetter.item(chosen))))
    pc.set(chStart.item(curCh))
    pause(0.2)

# =============================================================== the story interpreter
actShown = V('actShown', 0)
stopRow = V('stopRow', 0)
P_sys = st.proc('do_sys', [], warp=False)
with P_sys.define():
    kind = sD.item(pc)
    with If(kind.eq(1)): P_toast('MISSION COMPLETE', sB.item(pc), '#ffb238')
    with If(kind.eq(2)): P_toast(sA.item(pc), sB.item(pc), '#19f0ff')
    with If(kind.eq(3)):
        with If(~sidesOpen.has(sE.item(pc))): sidesOpen.add(sE.item(pc))
        P_toast('NEW SIDE QUEST', sB.item(pc), '#ff2bd6')
    with If(kind.eq(4)):
        with If(~sidesDone.has(sE.item(pc))): sidesDone.add(sE.item(pc))
        P_toast('SIDE QUEST COMPLETE', sB.item(pc), '#3dffa8')
    with If(kind.eq(5)):
        with If(~journal.has(sB.item(pc))): journal.add(sB.item(pc))
        P_toast('JOURNAL', sB.item(pc), '#19f0ff')
    with If(kind.eq(6)):
        with If(sA.item(pc).ne('Operation')): P_toast('OBJECTIVE', sB.item(pc), '#ffb238')
    with If(kind.eq(7)):
        stars.change(1); P_toast(join('PAPER STAR ', sB.item(pc)), 'Max integrity +5', '#ffffff')
    with If(kind.eq(8)):
        with If(~memories.has(sB.item(pc))): memories.add(sB.item(pc))
        WHO['on'].set(0); BODY['on'].set(0); CONT['on'].set(0)
        P_card('MEMORY FRAGMENT', sB.item(pc), '#ffffff', 4)
    with If(kind.eq(9)):
        with If(~mysteries.has(sB.item(pc))): mysteries.add(sB.item(pc))
        P_toast('MYSTERY', sB.item(pc), '#ff2bd6')
    with If(kind.eq(10)):
        evidence.add(sB.item(pc)); facts.add(sE.item(pc))
        with If(facts.length() > 450): facts.delete(1)
        P_toast('EVIDENCE ACQUIRED', sB.item(pc), '#f4e6b0')
    with If(kind.eq(11)): P_toast('AREA', sB.item(pc), '#19f0ff')
    with If(kind.eq(12)): P_toast('CONSEQUENCE', sB.item(pc), '#8a84b3')
    with If(kind.eq(13)):
        WHO['on'].set(0); BODY['on'].set(0); CONT['on'].set(0)
        P_card(sB.item(pc), 'INTERLUDE', '#ff2bd6', 2.4)
    with If(kind.eq(14)):
        WHO['on'].set(0); BODY['on'].set(0); CONT['on'].set(0)
        P_card('', sB.item(pc), '#ffffff', 3.6)
    with If(kind.eq(16)): P_toast('', sB.item(pc), '#8a84b3')
    with If(kind.eq(17)):
        WHO['on'].set(0); BODY['on'].set(0); CONT['on'].set(0)
        P_card('', sB.item(pc), '#ffb238', 3)


P_run = st.proc('run_story', [], warp=False)
with P_run.define():
    story_on.set(1)
    with Until(story_on.eq(0)):
        with If(pc.eq(stopRow)):
            autoplay.set(0); stopRow.set(0)
        typ.set(sT.item(pc))
        with If(typ.eq(1)):                                              # spoken line
            WHO['txt'].set(sA.item(pc)); WHO['col'].set(spkCol.item(sD.item(pc))); WHO['on'].set(1)
            BODY['txt'].set(sB.item(pc)); BODY['col'].set('#ffffff'); BODY['on'].set(1)
            CONT['txt'].set('▼'); CONT['on'].set(1); dim_story.set(1)
            P_wait()
            pc.change(1)
        with If(typ.eq(2)):                                              # narration
            WHO['on'].set(0)
            BODY['txt'].set(sB.item(pc)); BODY['col'].set('#c3c9e4'); BODY['on'].set(1)
            CONT['txt'].set('▼'); CONT['on'].set(1); dim_story.set(1)
            P_wait()
            pc.change(1)
        with If(typ.eq(15)):
            P_stat(sA.item(pc), sC.item(pc)); pc.change(1)
        with If(typ.eq(7)): pc.set(sC.item(pc))
        with If(typ.eq(8)):
            P_eval(sD.item(pc))
            with If(cres.eq(1)): pc.change(1)
            with Else(): pc.set(sC.item(pc))
        with If(typ.eq(16)):
            with If(sA.item(pc).eq(1)): flagAuto.change(1)
            with Else(): flagCtl.change(1)
            pc.change(1)
        with If(typ.eq(4)):
            P_sys(); pc.change(1)
        with If(typ.eq(3)):
            P_backdrop(sC.item(pc), sD.item(pc))
            P_scene(sC.item(pc), sA.item(pc), sE.item(pc))
            pc.change(1)
        with If(typ.eq(5)): P_choice()
        with If(typ.eq(13)):
            bsel.set(1); bbest.set(0); ii.set(1)
            with Until(ii > sC.item(pc)):
                P_eval(sD.item(pc + ii))
                with If(fbest > bbest): bbest.set(fbest); bsel.set(ii)
                ii.change(1)
            pc.set(sC.item(pc + bsel))
        with If(typ.eq(9)):
            WHO['on'].set(0); BODY['on'].set(0); CONT['on'].set(0)
            P_mission()
            pc.change(1)
        with If(typ.eq(10)): P_final()
        with If(typ.eq(11)):                                              # chapter start
            curCh.set(chId.index(sA.item(pc)))
            with If(sD.item(pc).eq(0)):
                with If(sC.item(pc).ne(actShown)):
                    actShown.set(sC.item(pc))
                    P_card(join('ACT ', sC.item(pc)), actName.item(sC.item(pc) + 1), '#ff2bd6', 2.4)
                P_card(join('CHAPTER ', sA.item(pc)), sB.item(pc), '#ffd400', 2.2)
            with Else():
                P_card(join('ENDING ', letter(3, sA.item(pc))), sB.item(pc), '#ffffff', 3)
            pc.change(1)
        with If(typ.eq(12)):                                              # chapter ends
            WHO['on'].set(0); BODY['on'].set(0); CONT['on'].set(0)
            with If(chEnd.item(curCh).eq(1)):
                story_on.set(0)
            with Else():
                curCh.change(1)
                with If(curCh > chId.length()): story_on.set(0)
                with Else(): pc.set(chStart.item(curCh))
        with If(typ.eq(6) | typ.eq(14)): pc.change(1)
    WHO['on'].set(0); BODY['on'].set(0); CONT['on'].set(0); dim_story.set(0)

# ----------------------------------------------------------------- test hook: evaluate many condition programs in one go (see scratch/gen/check_conds.cjs)
devStarts = Ls('devStarts'); devOutR = Ls('devOutR'); devOutF = Ls('devOutF'); devDone = V('devDone', 0); dj = V('dj')
with when_msg(st, 'dev_eval'):
    devOutR.clear(); devOutF.clear(); dj.set(1)
    with Until(dj > devStarts.length()):
        P_eval(devStarts.item(dj)); devOutR.add(cres); devOutF.add(fbest)
        dj.change(1)
    devDone.set(1)
