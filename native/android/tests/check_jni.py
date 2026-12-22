#!/usr/bin/env python3
"""The native methods Java declares and the table jni.cpp registers must be the same, or the app dies at start-up.
Usage: check_jni.py <classes folder> <jni.cpp>"""
import re, subprocess, sys

classes, jni = sys.argv[1:3]
out = subprocess.run(['javap', '-s', '-p', '-classpath', classes, 'com.neonveins.nativetest.Native', 'com.neonveins.nativetest.Host'], capture_output=True, text=True, check=True).stdout.splitlines()
native, other = {}, {}
for a, b in zip(out, out[1:]):
    m = re.search(r'(\w+)\([^)]*\)', a)
    if m and 'descriptor:' in b:
        (native if ' native ' in a else other)[m.group(1)] = b.split('descriptor:')[1].strip()
cpp = open(jni, encoding='utf-8').read()
table = dict(re.findall(r'\{"(\w+)", "(\([^"]*\)[^"]*)", reinterpret_cast', cpp))
called = {n: s for n, s in re.findall(r'GetStaticMethodID\(host, "(\w+)", "([^"]+)"\)', cpp)}
bad = [f'{k}: Java {native.get(k)}, C++ {table.get(k)}' for k in sorted(native.keys() | table.keys()) if native.get(k) != table.get(k)]
bad += [f'Host.{k}: Java {other.get(k)}, C++ {s}' for k, s in called.items() if other.get(k) != s]
# the C++ functions' own parameter lists, against the signatures
J = {'jint': 'I', 'jfloat': 'F', 'jdouble': 'D', 'jboolean': 'Z', 'jstring': 'Ljava/lang/String;', 'jbyteArray': '[B', 'jfloatArray': '[F', 'jobjectArray': '[Ljava/lang/String;'}
for name, sig in table.items():
    f = re.search(r'\n    (void|jboolean) ' + name[0].upper() + name[1:] + r'\(JNIEnv\*[^,]*, jclass([^)]*)\)', cpp)
    types = [p.strip().split()[0] for p in f.group(2).split(',') if p.strip()]
    want = re.findall(r'\[?(?:L[^;]+;|[A-Z])', sig[1:sig.index(')')])
    got = [J.get(t, 'object') for t in types]
    if len(got) != len(want) or any(g != w and not (g == 'object' and w.startswith('L')) for g, w in zip(got, want)) or {'void': 'V', 'jboolean': 'Z'}[f.group(1)] != sig[-1]:
        bad.append(f'{name}: C++ takes {types}, table says {sig}')
print(f'check_jni: {len(table)} native methods, {len(called)} callbacks' + ('' if bad else ', all match'))
for b in bad:
    print('  FAIL ' + b)
sys.exit(1 if bad or not table or len(called) != 2 else 0)
