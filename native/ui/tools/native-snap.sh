#!/bin/sh
# native-snap.sh <phone|desk> name name ...   paints Chromium snapshots inside a Linux build of Babylon Native ($BNUI: a folder with Playground and Scripts)
BNUI=${BNUI:-/home/user/bn-build/ui}; UITMP=${UITMP:-/tmp/claude-0/s/137799033243/scratchpad/native/ui}; HERE=$(cd "$(dirname "$0")/.." && pwd); SZ=$1; shift
node "$HERE/build.cjs" > /dev/null && cp "$HERE/dist/nvui.js" "$HERE/host-babylon.js" "$HERE/tools/native-snap.js" "$BNUI/Scripts/nv/"; cp "$HERE"/fonts/*.ttf "$BNUI/Scripts/nv/"
HERE_="$HERE" node -e '
const fs=require("fs"),[T,B,SZ,...n]=process.argv.slice(1),h=fs.readFileSync(process.env.HERE_+"/../../index.html","utf8");const css=h.slice(h.indexOf("<style>")+7,h.indexOf("</style>"));const l=n.map(x=>{const s=JSON.parse(fs.readFileSync(T+"/ref/"+x+"-"+SZ+".json"));delete s.canv;delete s.rects;s.name=x+"-"+SZ;return s});
fs.writeFileSync(B+"/Scripts/nv/snapdata.js","globalThis.SNAP="+JSON.stringify({w:l[0].w,h:l[0].h,dpr:l[0].dpr,mobile:l[0].mobile,css,list:l,fonts:require(process.env.HERE_+"/tools/faces.cjs"),caps:JSON.parse(process.env.CAPS||"{}"),flatten:!!process.env.FLATTEN})+";");' "$UITMP" "$BNUI" "$SZ" "$@"
cd "$BNUI" && PLAYGROUND_NO_BOOTSTRAP=1 timeout ${LIMIT:-240} xvfb-run -a -s "-screen 0 1920x1080x24" ./Playground app:///Scripts/nv/snapdata.js app:///Scripts/nv/nvui.js app:///Scripts/nv/host-babylon.js app:///Scripts/native_env.js app:///Scripts/babylon.es5.js app:///Scripts/nv/native-snap.js 2>&1
