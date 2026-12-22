#!/bin/bash
# Runs the game (or a test) in the Linux build of Babylon Native. See ../README.md.
#   run.sh game <name> "<hash>" ["extra NV_TEST fields"]   e.g. run.sh game office "dev&allowgl&q=low&op=infiltrate&scene=HELIX%20OFFICE&layout=office" "frames: 60"
#   run.sh cycle <name> "<hash>" <times>                   restarts the level again and again, prints the process memory
#   run.sh preview                                         the character creator's figure (second engine)
#   run.sh canvas | dyntex | bench                         Canvas 2D sheet, dynamic textures, cost of canvas calls
# Pictures land in the Playground folder ($BN_BUILD/Apps/Playground/<name>.png), logs in $OUT.
set -e
here="$(cd "$(dirname "$0")" && pwd)"; repo="$(cd "$here/../../.." && pwd)"
BN_BUILD="${BN_BUILD:-/home/user/bn-build/linux}"; app="$BN_BUILD/Apps/Playground"; nv="$app/Scripts/nv"; OUT="${OUT:-$app/logs}"; LIMIT="${LIMIT:-110}"
mkdir -p "$nv/fonts" "$OUT"
cp "$here"/*.js "$here/../shim.js" "$nv/"; echo "NV_LOAD_FONTS().catch(e => console.log('[fonts] ' + e));" > "$nv/fonts_go.js"
[ "$nv/game/game_00.js" -nt "$repo/index.html" ] || python3 "$here/extract.py" "$repo/index.html" "$nv/game"
if [ ! -f "$nv/fonts/index.json" ]; then   # native/ui/fonts plus a CJK font of this machine
  python3 - "$repo/native/ui/fonts" "$nv/fonts" <<'PY'
import json, pathlib, re, shutil, sys
src, dst = map(pathlib.Path, sys.argv[1:3]); idx = {}; F = {'orbitron': 'Orbitron', 'rajdhani': 'Rajdhani', 'sharetechmono': 'Share Tech Mono'}
for f in sorted(src.glob('*.ttf')):
    m = re.match(r'(orbitron|rajdhani|sharetechmono)-(\d+)\.ttf', f.name)
    if m: shutil.copy(f, dst); idx[f'{F[m[1]]}:{m[2]}'] = f.name
if 'Share Tech Mono:400' in idx: idx['monospace'] = idx['Share Tech Mono:400']
idx['sans-serif:400'] = idx['fallback:sans'] = '../../DroidSans.ttf'
cjk = pathlib.Path('/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc')
if cjk.exists(): shutil.copy(cjk, dst / 'cjk.ttc'); idx['fallback:cjk'] = 'cjk.ttc'
(dst / 'index.json').write_text(json.dumps(idx))
PY
fi
play() { local log="$OUT/$1.log"; shift; local a=(); for s in "$@"; do a+=("app:///Scripts/$s"); done
  (cd "$app" && PLAYGROUND_SIZE="${SIZE:-960x540}" timeout "$LIMIT" xvfb-run -a -s "-screen 0 1920x1080x24" ./Playground "${a[@]}") > "$log" 2>&1 || echo "exit code $?"; grep -v "^libEGL" "$log" | cut -c1-700 | tail -"${TAILN:-20}"; }
cfg() { python3 - "$nv" "$1" "$2" "$3" <<'PY'
import json, pathlib, sys
nv, name, h, extra = sys.argv[1:5]; body = (pathlib.Path(nv) / 'game/game_body.html').read_text()
(pathlib.Path(nv) / f'cfg_{name}.js').write_text(f"globalThis.NV_TEST = {{ hash: {json.dumps(h)}, body: {json.dumps(body)}, shot: {json.dumps(name)}, w: 960, h: 540, {extra} }};\n")
PY
}
# the start-up order of native/README.md: window / document (a stub here), Babylon.js, the shim, the game
page() { local name="$1" last="$2"; export PLAYGROUND_NO_BOOTSTRAP=1; play "$name" nv/native_fonts.js "nv/cfg_$name.js" nv/dom_stub.js native_env.js babylon.es5.js babylonjs.loaders.es5.js babylonjs.materials.es5.js nv/shim.js nv/fonts_go.js $(cd "$nv" && ls game/game_*.js | sed 's#^#nv/#') "$last"; }
case "$1" in
  game) cfg "$2" "$3" "$4"; page "$2" nv/run_game.js ;;
  preview) cfg preview "" ""; page preview nv/preview_test.js ;;
  cycle) cfg "$2" "$3" "cycles: ${4:-6}, stay: ${STAY:-25}"; page "$2" nv/cycle_test.js & while kill -0 $! 2>/dev/null; do sleep 4; p=$(pgrep -f "Playground app:///Scripts/nv/native_fonts.js app:///Scripts/nv/cfg_$2" | tail -1); [ -n "$p" ] && awk '/VmRSS/{printf "%d MB  ", $2 / 1024}' "/proc/$p/status" 2>/dev/null; done; echo; wait ;;
  canvas) SIZE=600x400 play canvas nv/native_fonts.js nv/canvas_draw.js nv/canvas_native.js ;;
  dyntex) SIZE=720x540 play dyntex nv/native_fonts.js nv/dyntex_test.js ;;
  bench) play bench nv/canvas_bench.js ;;
  *) sed -n '2,8p' "$0" ;;
esac
