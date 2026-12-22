#!/usr/bin/env bash
# Prepares the folder for tests/run-arm64.sh: the system libraries of Google's arm64 Android 8.0 emulator image and QEMU's
# user-mode emulator (from the Ubuntu / Debian package, unpacked, not installed). About 330 MB to download, 400 MB on disk.
# The image is under the Android SDK License Agreement, like the rest of the SDK. Needs root (device nodes), debugfs, dpkg-deb.
#   tests/get-arm64-runtime.sh <folder>
set -euo pipefail
dir="$1"; root="$dir/root"
if [[ -f "$root/ready" ]]; then exit 0; fi
mkdir -p "$dir/work" "$root"/{data/t,data/dalvik-cache/arm64,dev,proc,system}
cd "$dir/work"
ls qemu-user-static*.deb >/dev/null 2>&1 || apt-get download qemu-user-static
dpkg-deb -x qemu-user-static*.deb qemu
cp qemu/usr/bin/qemu-aarch64-static "$root/"
curl -fsSL --retry 4 -o image.zip https://dl.google.com/android/repository/sys-img/android/arm64-v8a-26_r02.zip
python3 - <<'P'
import struct, zipfile
with zipfile.ZipFile('image.zip') as z, z.open('arm64-v8a/system.img') as f, open('system.ext4', 'wb') as out:
    head = f.read(1024 + 512)                                # partition table: the first entry is the system partition
    first, last = struct.unpack('<QQ', head[1024 + 32:1024 + 48])
    f.read(first * 512 - len(head))
    left = (last - first + 1) * 512
    while left > 0:
        block = f.read(min(1 << 20, left))
        if not block:
            break
        out.write(block)
        left -= len(block)
P
for d in bin lib64 framework etc usr; do PATH="$PATH:/sbin:/usr/sbin" debugfs -R "rdump /$d $root/system" system.ext4 2>/dev/null; done
for node in null:3 zero:5 random:8 urandom:9; do
  [[ -e "$root/dev/${node%:*}" ]] || mknod -m 666 "$root/dev/${node%:*}" c 1 "${node#*:}"
done
[[ -x "$root/system/bin/linker64" ]] || { echo "the image could not be unpacked" >&2; exit 1; }
rm -f image.zip system.ext4
touch "$root/ready"
