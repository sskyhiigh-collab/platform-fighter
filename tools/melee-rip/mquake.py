# Melee's camera quakes (cm/camera.c Camera_RequestQuake, gr/grlib.c grLib_801C9CEC): a stage's quake_model_set
# (DynamicModelDesc: joint, anims) plays anim 0 (loop) / 1 small / 2 medium / 3 large on its root joint, and the root's
# X / Y translation each frame is the camera's quake offset. -> models/effects/quakes.json {stages, anims: [[x...], [y...]] x4}
# (every stage checked has the same four; run: py mquake.py NBa NFg NLa Ps St Iz Cs)
import sys, json, struct
import numpy as np
sys.path.insert(0, r'C:/Users/shaya/Documents/little mac wip/tools')
from hsd import Archive
from figatree import decode_keys, sample_track
F = r'C:/Users/shaya/Documents/Games/melee/melee ace filesystem/files/'
def tracks(a, ao):
    end = struct.unpack_from('>f', a.data, ao + 4)[0]; out = {}
    f = a.ptr(ao + 8)
    while f is not None:
        ln = a.u32(f + 4); typ, fv, fs = a.data[f + 0xC], a.data[f + 0xD], a.data[f + 0xE]; d = a.ptr(f + 0x10)
        if d is not None and ln: out[typ] = sample_track(decode_keys(a.data[d:d + ln], fv, fs), max(end, 1))
        f = a.ptr(f)
    return end, out
res = {}
for st in sys.argv[1:]:
    a = Archive(open(F + 'Gr%s.dat' % st, 'rb').read())
    q = a.root.get('quake_model_set')
    if q is None: print(st, 'no quake_model_set'); continue
    anims = a.ptr(q + 4); row = []
    for i in range(4):
        aj = a.ptr(anims + 4 * i); ao = aj is not None and a.ptr(aj + 8)
        if not ao: row.append(None); continue
        end, t = tracks(a, ao)
        row.append([[round(float(v), 4) for v in t.get(k, np.zeros(int(end) or 1))] for k in (5, 6)])
    res[st] = row
    print(st, [None if r is None else (len(r[0]), max(abs(v) for v in r[0] + r[1])) for r in row])
v = list(res.values())
assert all(x == v[0] for x in v), 'the stages\' quakes differ'
json.dump({'stages': sorted(res), 'anims': v[0]}, open(r'../../models/effects/quakes.json', 'w'), separators=(',', ':'))
print('wrote models/effects/quakes.json')
