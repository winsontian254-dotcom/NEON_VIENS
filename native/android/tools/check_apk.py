#!/usr/bin/env python3
"""Checks an APK without a device: signature, manifest, ABI, 16 KB alignment, that every library and symbol the native code
needs exists on the oldest supported Android, the start lists, and that no WebView is used. Exits with 1 when something is wrong."""
import argparse, pathlib, re, subprocess, sys, tempfile, zipfile

p = argparse.ArgumentParser(description=__doc__)
p.add_argument('apk', type=pathlib.Path)
p.add_argument('--sdk', type=pathlib.Path, required=True)
p.add_argument('--build-tools', required=True)
p.add_argument('--ndk', required=True)
p.add_argument('--min-sdk', type=int, required=True)
a = p.parse_args()
tools, llvm = a.sdk / 'build-tools' / a.build_tools, a.sdk / 'ndk' / a.ndk / 'toolchains/llvm/prebuilt/linux-x86_64'
failed = []


def run(*cmd):
    r = subprocess.run([str(c) for c in cmd], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    return r.returncode, '\n'.join(l for l in r.stdout.splitlines() if not l.startswith('Picked up'))


def check(ok, name, detail=''):
    print(('  ok    ' if ok else '  FAIL  ') + name + (f': {detail}' if detail else ''))
    if not ok:
        failed.append(name)


code, text = run(tools / 'apksigner', 'verify', '--verbose', '--print-certs', '--min-sdk-version', a.min_sdk, a.apk)
check(code == 0 and 'Verified using v2 scheme (APK Signature Scheme v2): true' in text and 'Verified using v3 scheme (APK Signature Scheme v3): true' in text, 'signature (v2, v3)', '' if code else re.search(r'certificate SHA-256 digest: (\w{16})', text).group(1) + '...')

code, text = run(tools / 'aapt2', 'dump', 'badging', a.apk)
pkg = re.search(r"package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'", text)
check(code == 0 and bool(pkg), 'badging', ' '.join(pkg.groups()) if pkg else text[:200])
check(bool(pkg) and pkg.group(1) != 'com.neonveins.game', 'application id differs from the WebView app')
check("launchable-activity: name=" in text, 'launchable activity')
check(re.search(r"native-code: 'arm64-v8a'\s*$", text, re.M) is not None, 'native code is arm64-v8a only')
check(f"dSdkVersion:'{a.min_sdk}'" in text.replace('minSdk', 'dSdk').replace('sdkVersion', 'dSdkVersion'), f'minimum API level {a.min_sdk}')
code, tree = run(tools / 'aapt2', 'dump', 'xmltree', '--file', 'AndroidManifest.xml', a.apk)
check(re.search(r'extractNativeLibs\S*=false', tree) is not None, 'libraries are used from inside the APK')

code, text = run(tools / 'zipalign', '-c', '-P', '16', '4', a.apk)
check(code == 0, 'zip alignment, libraries on 16 KB pages', text[-200:] if code else '')

with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(a.apk) as z:
    names = z.namelist()
    dex = b''.join(z.read(n) for n in names if n.endswith('.dex'))
    check(b'Landroid/webkit/' not in dex, 'no WebView class in the Java code')
    libs = {}
    for n in names:
        if n.startswith('lib/'):
            check(n.startswith('lib/arm64-v8a/'), 'ABI folder of ' + n) if not n.startswith('lib/arm64-v8a/') else None
            check(z.getinfo(n).compress_type == zipfile.ZIP_STORED, n + ' is stored uncompressed')
            z.extract(n, tmp)
            libs[pathlib.Path(n).name] = pathlib.Path(tmp) / n

    stubs = llvm / 'sysroot/usr/lib/aarch64-linux-android' / str(a.min_sdk)
    nm = lambda lib, flag: {l.split()[-1].split('@')[0] for l in run(llvm / 'bin/llvm-nm', '-D', flag, lib)[1].splitlines() if l.strip()}
    for name, path in libs.items():
        header = run(llvm / 'bin/llvm-readelf', '-h', path)[1]
        check('AArch64' in header, name + ' is an AArch64 library')
        loads = [int(l.split()[-1], 16) for l in run(llvm / 'bin/llvm-readelf', '-lW', path)[1].splitlines() if l.strip().startswith('LOAD')]
        check(bool(loads) and min(loads) >= 0x4000, name + ' segments fit 16 KB pages', ' '.join(hex(v) for v in loads))
        needed = re.findall(r'\(NEEDED\)\s+Shared library: \[([^\]]+)\]', run(llvm / 'bin/llvm-readelf', '-d', path)[1])
        missing = [n for n in needed if n not in libs and not (stubs / n).exists()]
        check(not missing, name + ' finds its libraries', 'missing ' + ' '.join(missing) if missing else ' '.join(needed))
        defined = set()
        for n in needed:
            if n in libs or (stubs / n).exists():
                defined |= nm(libs.get(n, stubs / n), '--defined-only')
        weak = {l.split()[-1].split('@')[0] for l in run(llvm / 'bin/llvm-nm', '-D', '--undefined-only', path)[1].splitlines() if l.split() and l.split()[-2] in 'wv'}
        undefined = nm(path, '--undefined-only') - defined - weak
        check(not undefined, f'{name} finds every symbol on API {a.min_sdk}', ' '.join(sorted(undefined)[:8]))

    texts = z.read('assets/licenses.txt') if 'assets/licenses.txt' in names else b''
    wanted = [b'the V8 project authors', b'==== glibc-in-v8.md'] + ([b'==== LICENSE.chromium.txt', b'==== OFL-orbitron.txt', b'==== OFL-noto-sans-sc-tc.txt'] if 'assets/boot/game.txt' in names else [])
    check(all(w in texts for w in wanted), 'licence texts are included')
    for boot in ('selftest', 'game'):
        if f'assets/boot/{boot}.txt' not in names:
            print(f'  note  the {boot} is not in this build')
            continue
        scripts = z.read(f'assets/boot/{boot}.txt').decode().split()
        absent = [s for s in scripts if 'assets/' + s not in names]
        check(bool(scripts) and not absent, f'start list {boot}', f'{len(scripts)} scripts' + (', absent: ' + ' '.join(absent) if absent else ''))

print('check_apk: ' + ('FAILED: ' + '; '.join(failed) if failed else 'all checks passed'))
sys.exit(1 if failed else 0)
