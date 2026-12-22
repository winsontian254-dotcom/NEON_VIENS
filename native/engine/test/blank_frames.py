#!/usr/bin/env python3
"""blank_frames.py <log> <command...>: runs the command under Xvfb with a file-backed frame buffer and samples the screen until it ends.
Counts samples whose window area is (nearly) black between the '[scale] start' and '[scale] end' lines of the log."""
import mmap, os, struct, subprocess, sys, tempfile, time
log, cmd = sys.argv[1], sys.argv[2:]; d = tempfile.mkdtemp(); disp = ':' + str(90 + os.getpid() % 900)
x = subprocess.Popen(['Xvfb', disp, '-screen', '0', '1280x720x24', '-fbdir', d], stderr=subprocess.DEVNULL); time.sleep(1.5)
p = subprocess.Popen(cmd, stdout=open(log, 'w'), stderr=subprocess.STDOUT, env=dict(os.environ, DISPLAY=disp))
f = open(d + '/Xvfb_screen0', 'rb'); m = mmap.mmap(f.fileno(), 0, prot=mmap.PROT_READ); h = struct.unpack('>25I', m[:100]); off, stride, ncol = h[0] + h[19] * 12, h[12], h[19]
means = []
while p.poll() is None:
    t = open(log).read()
    if '[scale] start' in t and '[scale] end' not in t:
        s = b''.join(m[off + y * stride:off + y * stride + 960 * 4] for y in range(5, 535, 15)); means.append(sum(s) / len(s))
    time.sleep(.004)
x.terminate(); means = [round(v, 1) for v in means]; med = sorted(means)[len(means) // 2] if means else 0
print('samples', len(means), 'median brightness', med, 'min', min(means or [0]), 'max', max(means or [0]), 'darker than half the median:', sum(v < med * .5 for v in means))
