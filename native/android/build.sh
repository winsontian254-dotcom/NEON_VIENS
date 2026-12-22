#!/usr/bin/env bash
# Builds the native test app from the command line: from a clean checkout to a signed APK. No Gradle, no Android Studio.
#
#   native/android/build.sh [--no-game] [--accept-android-sdk-license] [--debuggable] [--clean]
#
#   --no-game   only the built-in self-test, without the interface, the sound and the start list of the real game
#               (writes NeonVeinsNative-selftest.apk)
#
# Needs: Linux x86_64, JDK 17+, CMake 3.22+, Ninja, Node with npm, Python 3.9+, git, curl.
# Environment (all optional):
#   NV_BUILD_DIR         everything the build writes, outside the repo   (default: <folder of the repo>/bn-build/android)
#   ANDROID_HOME         Android SDK                                     (default: <folder of the repo>/android-sdk)
#   BABYLON_NATIVE_DIR   a Babylon Native checkout that is ready to use  (default: cloned into the build folder at the pinned
#                        commit, then native/engine/patches, native/ui/patches and native/ui/cpp are applied, in that order)
#   NV_DEPS_DIR          folder with checkouts of arcana base-n bgfx bimg bx glslang SPIRV-Cross (default: cloned by CMake)
#   JOBS                 parallel compile jobs                           (default: 2)
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
source "$here/versions.env"

accept=0 debuggable=0 clean=0 game=1
for arg in "$@"; do
  case "$arg" in
    --accept-android-sdk-license) accept=1 ;;
    --debuggable) debuggable=1 ;;
    --clean) clean=1 ;;
    --no-game) game=0 ;;
    -h|--help) awk 'NR > 1 && !/^#/ { exit } NR > 1 { sub(/^# ?/, ""); print }' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) echo "Unknown option $arg (try --help)" >&2; exit 2 ;;
  esac
done

build="${NV_BUILD_DIR:-$(dirname "$repo")/bn-build/android}"
sdk="${ANDROID_HOME:-$(dirname "$repo")/android-sdk}"
jobs="${JOBS:-2}"
if [[ $game == 1 ]]; then apk="$build/NeonVeinsNative-test.apk"; else apk="$build/NeonVeinsNative-selftest.apk"; fi
say() { printf '\n== %s\n' "$*"; }
die() { echo "build.sh: $*" >&2; exit 1; }

case "$build/" in "$repo"/*) die "NV_BUILD_DIR must be outside the repo" ;; esac
for tool in java javac keytool cmake ninja node npm python3 git curl; do command -v "$tool" >/dev/null || die "$tool is not installed"; done
mkdir -p "$build"

# ---------------------------------------------------------------- Android SDK
tools="$sdk/build-tools/$NV_BUILD_TOOLS"; ndk="$sdk/ndk/$NV_NDK"; jar="$sdk/platforms/$NV_PLATFORM/android.jar"
if [[ ! -x "$tools/aapt2" || ! -d "$ndk" || ! -f "$jar" ]]; then
  if [[ $accept != 1 ]]; then
    die "the Android SDK in $sdk lacks platform $NV_PLATFORM, build-tools $NV_BUILD_TOOLS or NDK $NV_NDK.
Installing them means accepting Google's Android Software Development Kit License Agreement
(https://developer.android.com/studio/terms). If you agree, run: $0 --accept-android-sdk-license"
  fi
  say "Installing the Android SDK packages into $sdk"
  if [[ ! -x "$sdk/cmdline-tools/latest/bin/sdkmanager" ]]; then
    zip="$build/commandlinetools.zip"
    curl -fsSL --retry 4 -o "$zip" "https://dl.google.com/android/repository/commandlinetools-linux-${NV_CMDLINE_TOOLS}_latest.zip"
    echo "$NV_CMDLINE_TOOLS_SHA1  $zip" | sha1sum -c -
    mkdir -p "$sdk/cmdline-tools"
    python3 -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' "$zip" "$sdk/cmdline-tools/unpack"
    mv "$sdk/cmdline-tools/unpack/cmdline-tools" "$sdk/cmdline-tools/latest"
    rmdir "$sdk/cmdline-tools/unpack"; rm -f "$zip"
    chmod +x "$sdk"/cmdline-tools/latest/bin/*
  fi
  # only stable packages: all three are under android-sdk-license, the one that was accepted above
  printf 'y\ny\ny\n' | ANDROID_HOME="$sdk" "$sdk/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$sdk" "platforms;$NV_PLATFORM" "build-tools;$NV_BUILD_TOOLS" "ndk;$NV_NDK" >"$build/sdkmanager.log" 2>&1 || { tail -20 "$build/sdkmanager.log" >&2; die "sdkmanager failed"; }
fi
[[ -x "$tools/aapt2" && -d "$ndk" && -f "$jar" ]] || die "the Android SDK is still incomplete, see $build/sdkmanager.log"

# ---------------------------------------------------------------- Babylon Native and Babylon.js
bn="${BABYLON_NATIVE_DIR:-}"
if [[ -z "$bn" ]]; then
  bn="$build/src/babylonnative"
  # The order matters: both sets change the Canvas polyfill, and the one of native/ui was made on top of the one of native/engine.
  patches=("$repo"/native/engine/patches/*.patch "$repo"/native/ui/patches/*.patch); extra=("$repo"/native/ui/cpp/*)
  # a change of commit or patches starts from a fresh tree
  want="$NV_BABYLON_NATIVE_COMMIT $(cat "${patches[@]}" "${extra[@]}" | sha1sum | cut -d' ' -f1)"
  if [[ "$(cat "$build/src/babylonnative.stamp" 2>/dev/null)" != "$want" ]]; then
    say "Babylon Native $NV_BABYLON_NATIVE_COMMIT"
    mkdir -p "$build/src"; rm -f "$build/src/babylonnative.stamp"
    [[ -d "$bn/.git" ]] || git clone --quiet --filter=blob:none --no-checkout "$NV_BABYLON_NATIVE_REPO" "$bn"
    git -C "$bn" reset --hard --quiet "$NV_BABYLON_NATIVE_COMMIT"
    git -C "$bn" clean -fdq
    for patch in "${patches[@]}"; do
      echo "patch: ${patch#"$repo/"}"
      git -C "$bn" apply "$patch" || die "${patch#"$repo/"} does not apply"
    done
    cp "${extra[@]}" "$bn/Polyfills/Canvas/Source/"
    echo "$want" > "$build/src/babylonnative.stamp"
  fi
fi
[[ -f "$bn/CMakeLists.txt" ]] || die "no Babylon Native in $bn"

js="$build/npm"
if [[ "$(node -p "try{require('$js/node_modules/babylonjs/package.json').version}catch(e){''}")" != "$NV_BABYLON_JS" ]]; then
  say "Fetching Babylon.js $NV_BABYLON_JS from npm"
  mkdir -p "$js"; echo '{"private":true}' > "$js/package.json"
  (cd "$js" && npm install --no-audit --no-fund --ignore-scripts --legacy-peer-deps --save-exact "babylonjs@$NV_BABYLON_JS" "babylonjs-loaders@$NV_BABYLON_JS" "babylonjs-materials@$NV_BABYLON_JS" >/dev/null)
fi

# ---------------------------------------------------------------- C++
say "C++ ($NV_ABI, OpenGL ES, V8)"
out="$build/cmake-$NV_ABI-V8"
[[ $clean == 1 ]] && rm -rf "${out:?}"
mkdir -p "$out" "$build/empty"
deps=()
if [[ -n "${NV_DEPS_DIR:-}" ]]; then
  for d in ARCANA.CPP=arcana BASE-N=base-n BGFX=bgfx BIMG=bimg BX=bx GLSLANG=glslang SPIRV-CROSS=SPIRV-Cross; do
    [[ -d "$NV_DEPS_DIR/${d#*=}" ]] && deps+=("-DFETCHCONTENT_SOURCE_DIR_${d%%=*}=$NV_DEPS_DIR/${d#*=}")
  done
fi
# ARCore belongs to Babylon Native's XR plugin, which is off: an empty folder stands in for it and nothing of it is used.
cmake -G Ninja -S "$here" -B "$out" -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_TOOLCHAIN_FILE="$ndk/build/cmake/android.toolchain.cmake" -DANDROID_ABI="$NV_ABI" -DANDROID_PLATFORM="android-$NV_MIN_SDK" -DANDROID_STL=c++_shared \
  -DBABYLON_NATIVE_DIR="$bn" -DGRAPHICS_API=OpenGL -DNAPI_JAVASCRIPT_ENGINE=V8 -DNV_GAME="$game" \
  -DFETCHCONTENT_SOURCE_DIR_ARCORE-ANDROID-SDK="$build/empty" "${deps[@]}" >"$out/configure.log" 2>&1 || { tail -40 "$out/configure.log" >&2; die "CMake failed"; }
nice ninja -C "$out" -j "$jobs" neonveins >"$out/build.log" 2>&1 || { grep -E 'error:|FAILED|undefined' "$out/build.log" | head -30 >&2; die "compiling failed, see $out/build.log"; }

llvm="$ndk/toolchains/llvm/prebuilt/linux-x86_64"
libs="$build/pack/lib"
rm -rf "${build:?}/pack"; mkdir -p "$libs" "$build/pack"/{gen,classes,res}
"$llvm/bin/llvm-strip" --strip-unneeded -o "$libs/libneonveins.so" "$out/app/src/main/cpp/libneonveins.so" # the one in $out keeps its symbols, for ndk-stack
cp "$(find "$out/BabylonNative/Dependencies/JsRuntimeHost/Core/Node-API" -path "*/jni/$NV_ABI/libv8android.so" | head -1)" "$libs/"
"$llvm/bin/llvm-strip" --strip-unneeded -o "$libs/libc++_shared.so" "$llvm/sysroot/usr/lib/aarch64-linux-android/libc++_shared.so"

# ---------------------------------------------------------------- assets, resources, Java
say "Assets, resources, Java"
python3 -B "$here/tools/make_assets.py" --repo "$repo" --babylon "$js/node_modules" --out "$build/pack/assets" --notice "$bn/NOTICE.md" $([[ $game == 1 ]] && echo --game)
main="$here/app/src/main"
code="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["versionCode"])' "$here/version.json")"
name="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["versionName"])' "$here/version.json")"
sed "s|<manifest |<manifest package=\"$NV_PACKAGE\" |" "$main/AndroidManifest.xml" > "$build/pack/AndroidManifest.xml"
"$tools/aapt2" compile --dir "$main/res" -o "$build/pack/res.zip"
"$tools/aapt2" link -o "$build/pack/base.apk" -I "$jar" --manifest "$build/pack/AndroidManifest.xml" -A "$build/pack/assets" --java "$build/pack/gen" \
  --min-sdk-version "$NV_MIN_SDK" --target-sdk-version "$NV_TARGET_SDK" --version-code "$code" --version-name "$name" \
  $([[ $debuggable == 1 ]] && echo --debug-mode) "$build/pack/res.zip"
mkdir -p "$build/pack/gen/com/neonveins/nativetest"
printf 'package com.neonveins.nativetest;\n\nfinal class BuildInfo {\n    static final int VERSION_CODE = %d;\n    static final String VERSION_NAME = "%s";\n}\n' "$code" "$name" > "$build/pack/gen/com/neonveins/nativetest/BuildInfo.java"
find "$main/java" "$build/pack/gen" -name '*.java' > "$build/pack/sources.txt"
javac -encoding UTF-8 -source 17 -target 17 -Xlint:all,-options,-serial,-deprecation -Werror -classpath "$jar" -d "$build/pack/classes" @"$build/pack/sources.txt" 2> >(grep -v '^Picked up' >&2)
"$tools/d8" --release --lib "$jar" --min-api "$NV_MIN_SDK" --output "$build/pack" $(find "$build/pack/classes" -name '*.class') 2> >(grep -v '^Picked up' >&2)

# ---------------------------------------------------------------- APK
say "APK"
key="$build/keys/test-key.p12" # made here, never in git. Keep it: Android only installs an update that has the same key.
if [[ ! -f "$key" ]]; then
  mkdir -p "$build/keys"
  keytool -genkeypair -keystore "$key" -storetype PKCS12 -storepass nativetest -alias test -keyalg RSA -keysize 3072 -validity 10950 -dname "CN=Neon Veins Native test" 2> >(grep -v '^Picked up' >&2)
fi
python3 -B "$here/tools/pack_apk.py" "$build/pack/base.apk" "$build/pack/classes.dex" "$libs" "$NV_ABI" "$build/pack/unaligned.apk"
"$tools/zipalign" -f -P 16 4 "$build/pack/unaligned.apk" "$build/pack/aligned.apk"
"$tools/apksigner" sign --ks "$key" --ks-pass pass:nativetest --ks-key-alias test --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true --out "$apk" "$build/pack/aligned.apk" 2> >(grep -v '^Picked up' >&2)
rm -f "$apk.idsig"
python3 -B "$here/tools/check_licences.py" "$out" "$libs/libv8android.so"
python3 -B "$here/tools/check_apk.py" --sdk "$sdk" --build-tools "$NV_BUILD_TOOLS" --ndk "$NV_NDK" --min-sdk "$NV_MIN_SDK" "$apk"
echo "$apk ($(du -h "$apk" | cut -f1))"
