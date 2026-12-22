#!/usr/bin/env python3
"""Adds classes.dex and the native libraries to the APK that aapt2 made. Libraries are stored uncompressed: Android maps them
straight from the APK (extractNativeLibs=false), and zipalign then puts them on 16 KB boundaries."""
import pathlib, sys, zipfile

base, dex, libs, abi, out = sys.argv[1:6]
DATE = (2026, 1, 1, 0, 0, 0)  # the same input gives the same file
with zipfile.ZipFile(base) as src, zipfile.ZipFile(out, 'w') as z:
    def add(name, data, method):
        info = zipfile.ZipInfo(name, DATE)
        info.compress_type = method
        info.external_attr = 0o644 << 16
        z.writestr(info, data, compresslevel=9)
    for item in src.infolist():
        add(item.filename, src.read(item), item.compress_type)
    add('classes.dex', pathlib.Path(dex).read_bytes(), zipfile.ZIP_DEFLATED)
    for so in sorted(pathlib.Path(libs).glob('*.so')):
        add(f'lib/{abi}/{so.name}', so.read_bytes(), zipfile.ZIP_STORED)
