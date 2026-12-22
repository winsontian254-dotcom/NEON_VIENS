#!/usr/bin/env python3
"""Looks for copyleft code in what the app ships; the rule of native/README.md is permissive licences only.
  - every source and header file that was compiled into libneonveins.so (from ninja's dependency records): a copyleft licence text is reported.
    Parsers written by GNU Bison are fine: their licence text has an exception for exactly this use.
  - libv8android.so: the sine table of glibc (LGPL 2.1), which V8 builds in unless it is built with v8_use_libm_trig_functions=false.
Usage: check_licences.py <cmake build folder> <libv8android.so> [--strict]   (--strict: exit with 1 when something is found)"""
import os
import pathlib
import re
import struct
import subprocess
import sys

build, v8 = map(pathlib.Path, sys.argv[1:3])
COPYLEFT = re.compile(rb'(Lesser|Library|Affero|GNU)\s+General\s+Public|\bL?GPLv?\d|Mozilla\s+Public\s+License|Eclipse\s+Public|Common\s+Development\s+and\s+Distribution', re.I)
BISON = re.compile(rb'As a special exception, you may create a larger work that contains\s+part or all of the Bison parser skeleton')
files = set()
for line in subprocess.run(['ninja', '-C', str(build), '-t', 'deps'], capture_output=True, text=True).stdout.splitlines():
    if line.startswith('    '):
        files.add(os.path.normpath(build / line.strip()))
files = {f for f in files if '/ndk/' not in f and '/sysroot/' not in f}
found = []
for f in sorted(files):
    try:
        data = pathlib.Path(f).read_bytes()
    except OSError:
        continue
    m = COPYLEFT.search(data)
    if m and not BISON.search(data):
        found.append(f'{f}: "{m.group(0).decode()}"')
# eight entries from the middle of glibc's __sincostab, as 32-bit little-endian words
WORDS = [0xC8103A31, 0x3FEFF3C0, 0xBDDC0E66, 0x3C74856D]
if struct.pack('<4I', *WORDS) in v8.read_bytes():
    found.append(f'{v8.name}: the sine table of glibc (LGPL 2.1 or later)')
print(f'check_licences: {len(files)} source files and {v8.name}: ' + ('no copyleft code' if not found else f'{len(found)} finding(s)'))
for f in found:
    print('  COPYLEFT  ' + f)
sys.exit(1 if found and '--strict' in sys.argv else 0)
