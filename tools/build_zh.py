#!/usr/bin/env python3
"""Compile the Chinese translations in i18n/zh/ into index.html (window.NV_ZH).

  python3 tools/build_zh.py            # rebuild the NV_ZH block
  python3 tools/build_zh.py --src DIR  # also write DIR/src.json + batches.json (untranslated story keys)

Sources (UTF-8, one entry per line, TAB-separated, Simplified Chinese):
  i18n/zh/bNN.tsv   story lines:  <index>\t<translation>   (index into storyKeys(), see NV.I18n in index.html)
  i18n/zh/uiN.tsv   interface:    <English text>\t<translation>
Traditional Chinese is generated from Simplified with OpenCC (s2twp): pip install opencc-python-reimplemented
"""
import glob, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HTML = os.path.join(ROOT, 'index.html')
DIR = os.path.join(ROOT, 'i18n', 'zh')

# regex patterns for composed labels (English regex, flags, Simplified replacement)
PATTERNS = [
    (r'^CHAPTER (\w+) COMPLETE$', 'i', r'第$1章完成'),
    (r'^CHAPTER (\w+)$', 'i', r'第$1章'),
    (r'^ACT I$', '', '第一幕'), (r'^ACT II$', '', '第二幕'), (r'^ACT III$', '', '第三幕'), (r'^ACT IV$', '', '第四幕'), (r'^ACT V$', '', '第五幕'),
    (r'^ENDING (\w+) ACHIEVED$', 'i', r'达成结局 $1'),
    (r'^ENDING (\w+)$', 'i', r'结局 $1'),
    (r'^MISSION (\d+)$', 'i', r'任务 $1'),
    (r'^ROUND (\d+)$', '', r'第 $1 轮'),
    (r'^DAY (\d+)$', '', r'第 $1 天'), (r'^CLAIM DAY (\d+)$', '', r'领取第 $1 天'), (r'^NEXT REWARD IN (\d\d:\d\d:\d\d)$', '', r'距下次奖励 $1'),
    (r'^Daily reward ready · Day (\d+)$', '', r'每日奖励可领取 · 第 $1 天'), (r'^Next daily reward in (\d+)h (\d+)m · promo codes$', '', r'下次每日奖励还有 $1 小时 $2 分 · 可兑换促销码'),
    (r'^\+(\d+) ¢ credits$', '', r'+$1 ¢ 信用点'), (r'^\+(\d+) ¢ credits  ·  clean work$', '', r'+$1 ¢ 信用点 · 干净利落'), (r'^\+(\d+) ¢ credits  ·  damaged goods$', '', r'+$1 ¢ 信用点 · 货物受损'),
    (r'^Gold beam: the next story chapter\. Cyan beams: jobs for credits\. \[(.+?)\] journal · \[(.+?)\] Nuallink · \[Esc\] menu\.$', '', r'金色光柱：下一章剧情。青色光柱：换信用点的零工。[$1] 日志 · [$2] 脑联 · [Esc] 菜单。'),
    (r'^Use a medkit from your quick bar: \[(.+?)\] uses the selected item, \[(.+?)\] switches to the next\.$', '', r'从快捷栏使用医疗包：[$1] 使用所选物品，[$2] 切换到下一个。'),
    (r'^You have (\d+) perk points to spend at a Black Market stall\.$', '', r'你有 $1 点天赋点可以在黑市摊位花掉。'),
    (r'^You have cleared (\d+) of 6 Training Zone levels\. Level (\d+) is waiting\.$', '', r'你已通过训练区 6 个关卡中的 $1 个。第 $2 关在等你。'),
    (r'^You have cleared (\d+) of 6 Training Zone levels\. Level (\d+) is waiting, or start a New Game\.$', '', r'你已通过训练区 6 个关卡中的 $1 个。第 $2 关在等你，或者开始新游戏。'),
    (r'^You are carrying (\d+) ¢\. Black market stalls hide in the alleys: look for pink pointers on the minimap\.$', '', r'你带着 $1 ¢。黑市摊位藏在小巷里：留意小地图上的粉色标记。'),
    (r'^SLOT (\d+)$', '', r'存档位 $1'), (r'^NG\+(\d+)$', '', r'二周目 +$1'), (r'^(\d+) changed$', '', r'已更改 $1 项'),
    (r'^(\d+) pts · \+(\d+) ¢$', '', r'$1 分 · +$2 ¢'), (r'^(\d+) pts$', '', r'$1 分'),
    (r'^(\d+) CHAPTERS$', 'i', r'$1 章'),
    (r'^Implant level (\d+)$', '', r'植入体等级 $1'),
    (r'^Paper stars (\S+)$', '', r'纸星星 $1'),
    (r'^Operations (\d+)$', '', r'行动 $1'),
    (r'^Next: Chapter (\w+)$', '', r'下一章：第$1章'),
    (r'^(\d+) objective\(s\) left$', '', r'剩余 $1 个目标'),
    (r'^Find (.+) and talk to them \[E\]\. Follow the yellow beam\.$', '', r'找到$1并与其交谈 [E]。跟随黄色光柱。'),
    (r'^Head to the red beam to start: (.+)\.$', '', r'前往红色光柱开始：$1。'),
    (r'^(\d+) Parts$', '', r'$1 零件'), (r'^\+(\d+) Parts$', '', r'+$1 零件'), (r'^(\d+) Military$', '', r'$1 军用部件'), (r'^(\d+) Quantum$', '', r'$1 量子碎片'), (r'^(\d+) Cipher$', '', r'$1 密码线'),
    (r'^BUY (\d+) ¢$', '', r'购买 $1 ¢'), (r'^EQUIP → (\d+)$', '', r'装备 → $1'), (r'^IN SLOT (\d+)$', '', r'在槽位 $1'),
    (r'^Out cold for (\d+) s\.$', '', r'昏迷 $1 秒。'),
    (r'^Cameras are down for (\d+) s, and the guards can barely see\.$', '', r'摄像头关闭 $1 秒，守卫几乎什么也看不见。'), (r'^Needs (\d+) energy\.$', '', r'需要 $1 点能量。'), (r'^Every guard is marked for (\d+) s\.$', '', r'每名守卫被标记 $1 秒。'), (r'^Devices, caches and lamps are marked through the walls for (\d+) s\.$', '', r'设备、储物箱和灯具会被隔墙标记 $1 秒。'), (r'^(\d+) stunned for 6 s\.$', '', r'$1 人眩晕 6 秒。'), (r'^\+(\d+) XP$', '', r'+$1 经验'), (r'^\+(\d+) Military$', '', r'+$1 军用部件'),
]
# the automatic quality step-down toasts name the preset they drop to (NV.Quality.NAMES)
for _en, _zh in (('Ultra', '极致'), ('Very High', '很高'), ('High', '高'), ('Medium High', '中高'), ('Medium', '中'), ('Medium Low', '中低'), ('Low', '低'),
                 ('Very Low', '很低'), ('Potato', '土豆'), ('How the hell is your PC running WebGPU', '你的电脑到底是怎么跑起 WebGPU 的')):
    PATTERNS.append((r'^Lowered to ' + _en + r' for a steadier frame rate\.$', '', '已降为“' + _zh + '”画质，让帧率更稳定。'))
    PATTERNS.append((r'^Lowered to ' + _en + r' after the graphics driver reset twice\.$', '', '显卡驱动连续重置两次，已降为“' + _zh + '”画质。'))


def load_data():
    s = open(HTML, encoding='utf-8').read()
    a = s.index('window.NV_DATA=') + len('window.NV_DATA=')
    b = s.index('/*NV_DATA_END')
    return s, json.loads(s[a:b].strip().rstrip(';'))


def story_keys(d):  # must mirror NV.I18n.storyKeys() in index.html
    out, seen = [], set()

    def add(x):
        if isinstance(x, str) and x.strip() and x not in seen:
            seen.add(x); out.append(x)

    def walk(ns):
        for n in ns:
            t = n['t']
            if t in ('scene', 'n', 'l', 'sys'): add(n.get('v'))
            if t == 'l': add(n.get('s'))
            if t == 'choice':
                add(n.get('p'))
                for o in n['o']:
                    add(o.get('label')); add(o.get('text')); walk(o.get('b') or [])
            if t == 'cond':
                for b in n['b']: walk(b.get('n') or [])
            if t == 'play':
                add(n.get('d')); add(n.get('boss'))
    for c in d['chapters']:
        add(c['title']); walk(c['n'])
    for k in sorted(d['acts']): add(d['acts'][k])
    for p in d['premise']: add(p)
    for p in d.get('reef', []): add(p)
    for k in sorted(d['endings']):
        e = d['endings'][k]; add(e['title']); add(e['desc'])
        if e['desc'].startswith('Choice: '): add(e['desc'][8:])
    for k in sorted(d['missions']):
        m = d['missions'][k]; add(m['title']); add(m['syn']); add('. '.join(m['syn'].split('. ')[:2]) + '.')
    return out


def read_tsv(path):
    for line in open(path, encoding='utf-8'):
        line = line.rstrip('\n')
        if '\t' in line:
            k, v = line.split('\t', 1)
            if k and v.strip(): yield k, v.strip()


def main():
    import opencc
    cc = opencc.OpenCC('s2twp')
    html, d = load_data()
    keys = story_keys(d)
    hans = [''] * len(keys)
    for f in sorted(glob.glob(os.path.join(DIR, 'b*.tsv'))):
        for k, v in read_tsv(f):
            i = int(k)
            if 0 <= i < len(keys): hans[i] = v
    ui = {}
    for f in sorted(glob.glob(os.path.join(DIR, 'ui*.tsv'))):
        for k, v in read_tsv(f):
            ui[k] = [v, cc.convert(v)]
    hant = [cc.convert(x) if x else '' for x in hans]
    pat = [[p, f, r.replace('$1', '$1'), cc.convert(r)] for p, f, r in PATTERNS]
    blob = json.dumps({'story': [hans, hant], 'ui': ui, 'pat': pat}, ensure_ascii=False, separators=(',', ':'))
    block = '<script>/*NV_ZH_BEGIN*/window.NV_ZH=' + blob + ';/*NV_ZH_END*/</script>'
    if '/*NV_ZH_BEGIN*/' in html:
        a = html.index('<script>/*NV_ZH_BEGIN*/'); b = html.index('/*NV_ZH_END*/</script>') + len('/*NV_ZH_END*/</script>')
        html = html[:a] + block + html[b:]
    else:
        a = html.index('</script>', html.index('/*NV_DATA_END')) + len('</script>')
        html = html[:a] + '\n' + block + html[a:]
    open(HTML, 'w', encoding='utf-8').write(html)
    done = sum(1 for x in hans if x)
    print(f'[build_zh] story {done}/{len(keys)} lines · ui {len(ui)} strings · {len(blob) // 1024} KB')
    if '--src' in sys.argv:
        out = sys.argv[sys.argv.index('--src') + 1]
        json.dump(keys, open(os.path.join(out, 'src.json'), 'w', encoding='utf-8'), ensure_ascii=False)


if __name__ == '__main__':
    main()
