#!/usr/bin/env bash
# All tests that need no phone. Run build.sh first: they check the files it made.
#
#   tests/run-tests.sh            Java logic, JNI table, storage, host.js, the self-test scene (needs xvfb-run and Mesa)
#   tests/run-tests.sh --arm64    also the arm64 code on real Android 8.0 libraries under QEMU (about 5 minutes, needs root)
#   tests/run-tests.sh --game     also starts the real game with native/engine, native/ui and native/audio and taps through its first minutes
#
# Environment: the same as build.sh.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; app="$(dirname "$here")"; repo="$(cd "$app/../.." && pwd)"
source "$app/versions.env"
build="${NV_BUILD_DIR:-$(dirname "$repo")/bn-build/android}"; sdk="${ANDROID_HOME:-$(dirname "$repo")/android-sdk}"; bn="${BABYLON_NATIVE_DIR:-$build/src/babylonnative}"
jar="$sdk/platforms/$NV_PLATFORM/android.jar"; java="$app/app/src/main/java/com/neonveins/nativetest"; out="$build/tests"
jobs="${JOBS:-2}"
[[ -d "$build/pack/assets" ]] || { echo "Run build.sh first" >&2; exit 1; }
mkdir -p "$out/java" "$out/shots" "$out/runtime"
work="$(mktemp -d "$out/work.XXXXXX")"; export TMPDIR="$work"
trap 'rm -rf "${work:?}"' EXIT
arm64=0 game=0
for arg in "$@"; do case "$arg" in --arm64) arm64=1 ;; --game) game=1 ;; *) echo "Unknown option $arg" >&2; exit 2 ;; esac; done
quiet() { grep -v '^Picked up' || true; }
failed=()
t() { echo "== $1"; local name="$1"; shift; "$@" || failed+=("$name"); }

javac -encoding UTF-8 -cp "$jar" -d "$out/java" "$java"/{Orientation,KeyCodes,Gamepad,Http,Watch,LogStore}.java "$here/java/PlatformTest.java" 2>&1 | quiet
t "Java logic" java -Dhttp.nonProxyHosts='*' -cp "$out/java" com.neonveins.nativetest.PlatformTest 2> >(quiet >&2)
t "JNI table" python3 -B "$here/check_jni.py" "$build/pack/classes" "$app/app/src/main/cpp/jni.cpp"
t "Asset tool" python3 -B "$here/test_make_assets.py" "$repo" "$build/pack/assets"

sources=(-I "$app/app/src/main/cpp" "$here/storage_test.cpp" "$app/app/src/main/cpp/Storage.cpp" -std=c++20 -Wall -Wextra -Werror -pthread)
g++ -O1 -g -fsanitize=address,undefined "${sources[@]}" -o "$out/storage_asan"
t "Storage, address and undefined behaviour sanitizers" "$out/storage_asan"
g++ -O1 -g -fsanitize=thread "${sources[@]}" -o "$out/storage_tsan"
t "Storage, thread sanitizer" setarch -R "$out/storage_tsan"

echo "== Building Babylon Native for this machine (the first time takes a while)"
deps=()
if [[ -n "${NV_DEPS_DIR:-}" ]]; then
  for d in ARCANA.CPP=arcana BASE-N=base-n BGFX=bgfx BIMG=bimg BX=bx GLSLANG=glslang SPIRV-CROSS=SPIRV-Cross LLHTTP=llhttp; do
    if [[ -d "$NV_DEPS_DIR/${d#*=}" ]]; then deps+=("-DFETCHCONTENT_SOURCE_DIR_${d%%=*}=$NV_DEPS_DIR/${d#*=}"); fi
  done
fi
mkdir -p "$build/host"
cmake -G Ninja -S "$app" -B "$build/host" -DCMAKE_BUILD_TYPE=Release -DNV_HOST_TESTS=ON -DNV_GAME=ON -DBABYLON_NATIVE_DIR="$bn" -DGRAPHICS_API=OpenGL "${deps[@]}" >"$build/host/configure.log" 2>&1 || { tail -20 "$build/host/configure.log"; exit 1; }
nice ninja -C "$build/host" -j "$jobs" host_test scene_test game_test >"$build/host/build.log" 2>&1 || { grep -E 'error|undefined' "$build/host/build.log" | head; exit 1; }
assets="$work/assets" # with the game and the other areas, whatever the APK was built with: the adapter in host.js is tested against the real native/ui
python3 -B "$app/tools/make_assets.py" --repo "$repo" --babylon "$build/npm/node_modules" --out "$assets" --game
t "host.js in JavaScriptCore" "$build/host/tests/host_test" "$assets" "$here/host.test.js" "$here/ui.test.js"
t "Self-test scene (pictures in $out/shots)" xvfb-run -a -s '-screen 0 1280x800x24' "$build/host/tests/scene_test" "$build/pack/assets" "$out/shots"

if [[ $game == 1 ]]; then
  NEON_AUDIO_NULL=1 t "The real game (pictures in $out/shots)" xvfb-run -a -s '-screen 0 1920x1080x24' "$build/host/tests/game_test" "$assets" "$out/shots" "" 400 "$here/drive-game.js"
  # Traditional Chinese: choosing another language reloads the page, which is a new process in the app
  store="$(mktemp -d "$work/store.XXXX")"
  for start in 1 2; do
    if [[ $start == 1 ]]; then expect=restart; else expect=ok; fi
    NV_PICK=2 NV_EXPECT=$expect NV_STORE="$store" NEON_AUDIO_NULL=1 t "The real game in Chinese, start $start" xvfb-run -a -s '-screen 0 1920x1080x24' "$build/host/tests/game_test" "$assets" "$out/shots/zh$start" "" 400 "$here/drive-game.js"
  done
fi

if [[ $arm64 == 1 ]]; then
  echo "== arm64: preparing Android's libraries and QEMU"
  arm="$build/arm-run"; root="$arm/root"; llvm="$sdk/ndk/$NV_NDK/toolchains/llvm/prebuilt/linux-x86_64/bin"
  "$here/get-arm64-runtime.sh" "$arm"
  target="$build/cmake-$NV_ABI-V8"
  cmake -DNV_HOST_TESTS=ON "$target" >"$target/configure.log" 2>&1
  nice ninja -C "$target" -j "$jobs" host_test storage_test >"$target/build-tests.log" 2>&1 || { grep -E 'error|undefined' "$target/build-tests.log" | head; exit 1; }
  data="$root/data/t"; mkdir -p "$data/dex" "$data/assets"
  cp "$target"/tests/{host_test,storage_test} "$build"/pack/lib/*.so "$here/host.test.js" "$here/ui.test.js" "$data/"
  cp -rT "$assets" "$data/assets"
  "$llvm/aarch64-linux-android$NV_MIN_SDK-clang" -Wall -Werror -o "$data/load_test" "$here/load_test.c" -ldl
  "$llvm/aarch64-linux-android$NV_MIN_SDK-clang" -Wall -Werror -shared -fPIC -o "$data/liblogstderr.so" "$here/log_to_stderr.c"
  javac -encoding UTF-8 -source 17 -target 17 -cp "$jar:$build/pack/classes" -d "$out/runtime" "$here/java/RuntimeTest.java" 2>&1 | grep -v '^Picked up\|warning' || true
  "$sdk/build-tools/$NV_BUILD_TOOLS/d8" --min-api "$NV_MIN_SDK" --lib "$jar" --classpath "$build/pack/classes" --output "$out/runtime" $(find "$out/runtime" -name '*.class') 2>&1 | quiet
  cp "$out/runtime/classes.dex" "$data/dex/test.dex"; cp "$build/pack/classes.dex" "$data/dex/app.dex"
  arm() { "$here/run-arm64.sh" "$root" "$@" 2>&1 | grep -v 'unused DT entry\|ashmem_create_region\|cutils-trace\|image space with image\|Attempted image\|for Dex2Oat'; }
  t "arm64: loading the app's library" arm /data/t/load_test /data/t/libneonveins.so
  t "arm64: the app's library in Android's Java runtime" arm LD_PRELOAD=/data/t/liblogstderr.so /system/bin/dalvikvm64 -Djava.library.path=/data/t:/system/lib64 -cp /data/t/dex/app.dex:/data/t/dex/test.dex com.neonveins.nativetest.RuntimeTest /data/t
  t "arm64: storage" arm /data/t/storage_test
  t "arm64: host.js, native/ui and the game's scripts in V8" arm /data/t/host_test /data/t/assets /data/t/host.test.js /data/t/ui.test.js
fi
if [[ ${#failed[@]} -gt 0 ]]; then printf 'FAILED: %s\n' "${failed[@]}"; exit 1; fi
echo "All tests passed"
