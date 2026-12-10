# A fighter article's item-state animations (its AnimJoints), sampled per frame, plus each joint's bind TRS:
#   MC=<code> py itemanim.py <article index> <out.json>
# (Link's bow: MC=Lk 4, src/characters/pluto-bow-anim.js; Mario's cape: MC=Mr 2, src/characters/mario-cape-anim.js)
# out: { bind: [{t, r, s}] per joint (JObj walk order), states: { n: { end, joints: [{ type: [per frame] }] } } },
# HSD track types 1-3 rotation x/y/z, 5-7 translation, 8-10 scale.
import sys, struct, json, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mlib import PL, FT
import hsdinspect
from figatree import decode_keys, sample_track
k, out_p = int(sys.argv[1]), sys.argv[2]
a = PL
x48 = a.ptr(FT + 0x48); art = a.ptr(x48 + 4 * k); md = a.ptr(art + 0x10); root = a.ptr(md)
JS = hsdinspect.jobj_walk(a, root, out=[])
def tree(p, out):
    while p is not None:
        out.append(p); tree(a.ptr(p), out); p = a.ptr(p + 4)
    return out
def tracks(ao):
    if ao is None: return None, {}
    end = struct.unpack_from('>f', a.data, ao + 4)[0]; out = {}
    f = a.ptr(ao + 8)
    while f is not None:
        ln = struct.unpack_from('>I', a.data, f + 4)[0]; typ, fv, fs = a.data[f + 0xC], a.data[f + 0xD], a.data[f + 0xE]
        d = a.ptr(f + 0x10)
        if d is not None and ln: out[typ] = list(sample_track(decode_keys(a.data[d:d + ln], fv, fs), max(int(end), 1)))
        f = a.ptr(f)
    return end, out
st = a.ptr(art + 0xC); n = a.size_of(st) // 0x10
res = {}
for s in range(n):
    aj = a.ptr(st + 0x10 * s)
    if aj is None: res[s] = None; continue
    per, end = [], 0
    for nd in tree(aj, []):
        e, tr = tracks(a.ptr(nd + 8))
        if e: end = max(end, e)
        per.append({str(t): v for t, v in tr.items()})
    res[s] = {'end': end, 'joints': per}
bind = []
for j in JS:   # JObj: rot +0x14, scale +0x20, trans +0x2C
    o = j['off']; f3 = lambda p: list(struct.unpack_from('>3f', a.data, o + p))
    bind.append({'r': f3(0x14), 's': f3(0x20), 't': f3(0x2C)})
json.dump({'bind': bind, 'states': res}, open(out_p, 'w'))
for s, v in res.items(): print(s, None if v is None else (v['end'], [sorted(j.keys()) for j in v['joints']]))
