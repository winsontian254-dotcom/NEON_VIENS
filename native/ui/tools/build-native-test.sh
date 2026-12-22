#!/bin/sh
# Rebuilds only the Canvas polyfill with cpp/UiPlay.* added and links a test Playground in $BNUI, using an existing Linux build of Babylon Native
# ($BNBUILD, read only) and its sources ($BNSRC, read only).
set -e
BNSRC=${BNSRC:-/home/user/babylonjs/babylonnative}; BNBUILD=${BNBUILD:-/home/user/bn-build/linux}; BNUI=${BNUI:-/home/user/bn-build/ui}; HERE=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$BNUI/obj"; [ "$1" = keep ] || { rm -rf "$BNUI/canvas"; cp -r "$BNSRC/Polyfills/Canvas" "$BNUI/canvas"; (cd "$BNUI/canvas" && patch -s -p3 < "$HERE/patches/0001-canvas-display-list.patch"); }
for f in UiPlay.cpp UiPlay.h FastSdf.h; do cmp -s "$HERE/cpp/$f" "$BNUI/canvas/Source/$f" || cp "$HERE/cpp/$f" "$BNUI/canvas/Source/"; done
cd "$BNBUILD"; ninja -t commands Playground > "$BNUI/obj/commands.txt"
grep -- '-c .*Polyfills/Canvas/Source/' "$BNUI/obj/commands.txt" | sed -e "s#$BNSRC/Polyfills/Canvas#$BNUI/canvas#g" -e "s#-o Polyfills/Canvas/CMakeFiles/Canvas.dir/Source/\([A-Za-z0-9_/]*\)\.cpp\.o#-o $BNUI/obj/\1.o#" -e "s#-MF [^ ]*#-MF $BNUI/obj/dep.d#" -e "s#-MT [^ ]*##" > "$BNUI/obj/compile.txt"
grep -- 'Source/Context.cpp$' "$BNUI/obj/compile.txt" | sed -e 's#Source/Context.cpp#Source/UiPlay.cpp#' -e 's#obj/Context.o#obj/UiPlay.o#' >> "$BNUI/obj/compile.txt"
mkdir -p "$BNUI/obj/nanovg"; while read -r line; do src=${line##* }; obj=$(echo "$line" | grep -o -- '-o [^ ]*' | cut -c4-); if [ ! -f "$obj" ] || [ "$src" -nt "$obj" ] || [ -n "$(find "$BNUI/canvas/Source" -name '*.h' -newer "$obj" 2>/dev/null)" ]; then echo "$line"; fi; done < "$BNUI/obj/compile.txt" | nice xargs -P 2 -I{} sh -c '{}'
rm -f "$BNUI/libCanvas.a"; ar rcs "$BNUI/libCanvas.a" "$BNUI"/obj/*.o "$BNUI"/obj/nanovg/*.o
tail -1 "$BNUI/obj/commands.txt" | sed -e 's#^: && ##' -e 's# && :$##' -e "s#Polyfills/Canvas/libCanvas.a#$BNUI/libCanvas.a#g" -e "s#-o Apps/Playground/Playground#-o $BNUI/Playground#" > "$BNUI/obj/link.sh"; sh "$BNUI/obj/link.sh"; echo linked "$BNUI/Playground"
