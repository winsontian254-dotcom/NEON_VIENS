#!/usr/bin/env bash
# Runs a program built for arm64 Android on this x86 Linux machine: the real Android 8.0 linker and C library under QEMU's
# user mode. There is no Android framework, screen or GPU, so this covers the native code and the JavaScript engine only.
#
#   tests/run-arm64.sh <folder> [NAME=value ...] <program> [arguments]
#
# <folder> comes from tests/get-arm64-runtime.sh. It becomes the root directory, so paths are as seen from inside it;
# put programs and data in <folder>/data/t. Needs root (chroot, and a mount namespace for /proc that ends with the program).
set -euo pipefail
root="$(cd "$1" && pwd)"; shift
env=(-E LD_LIBRARY_PATH=/data/t:/system/lib64 -E TMPDIR=/data/t -E ANDROID_ROOT=/system -E ANDROID_DATA=/data)
while [[ $# -gt 0 && "$1" == *=* ]]; do env+=(-E "$1"); shift; done
exec unshare --mount --pid --fork bash -c '
  set -e; root="$1"; shift
  mount -t proc proc "$root/proc"
  exec chroot "$root" /qemu-aarch64-static "$@"' _ "$root" "${env[@]}" "$@"
