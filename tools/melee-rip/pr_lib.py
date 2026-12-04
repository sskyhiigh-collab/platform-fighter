# Jigglypuff (PlPr) rip helpers: actions table, figatree sampling
import sys, struct
import numpy as np
sys.path.insert(0, r'C:/Users/shaya/Documents/little mac wip/tools')
from hsd import Archive
import figatree, hsdinspect, xform

F = r'C:/Users/shaya/Documents/Games/melee/melee ace filesystem/files/'
PL = Archive(open(F + 'PlPr.dat', 'rb').read()); FT = PL.root['ftDataPurin']
AJ = open(F + 'PlPrAJ.dat', 'rb').read()
RST = open(F + 'GmRstMPr.dat', 'rb').read()[0x20:]   # the result-screen motions sit back to back in the archive's data
NR = Archive(open(F + 'PlPrNr.dat', 'rb').read())
JS = hsdinspect.jobj_walk(NR, NR.roots[0][1], out=[])
NJ = len(JS)
# parent index per joint
OFF2I = {j['off']: i for i, j in enumerate(JS)}
PARENT = [-1] * NJ
for i, j in enumerate(JS):
    c = NR.ptr(j['off'] + 8)
    while c is not None:
        PARENT[OFF2I[c]] = i; c = NR.ptr(c + 0xC)

def table(off):
    t = PL.ptr(FT + off); n = PL.size_of(t) // 0x18; out = []
    for k in range(n):
        o = t + 0x18 * k; p = PL.ptr(o); a, s = struct.unpack_from('>II', PL.data, o + 4)
        nm = PL.data[p:PL.data.index(b'\0', p)].decode() if p is not None else ''
        out.append((k, nm, a, s))
    return out
ACTIONS = table(0xC); DEMO = table(0x14)

def short(nm): return nm.replace('PlyPurin5K_Share_ACTION_', '').replace('_figatree', '')

def figa(blob, off, size):
    a = Archive(blob[off:off + size])
    return figatree.read_figatree(a, a.roots[0][1])

TRK = {1: ('R', 0), 2: ('R', 1), 3: ('R', 2), 5: ('T', 0), 6: ('T', 1), 7: ('T', 2), 8: ('S', 0), 9: ('S', 1), 10: ('S', 2)}
def sample(ft):
    """-> frames (int), R/T/S arrays [frames+1, NJ, 3] (rest values where a joint has no track)"""
    n = int(np.ceil(ft['frames']))
    R = np.array([[j['R'] for j in JS]] * (n + 1), float); T = np.array([[j['T'] for j in JS]] * (n + 1), float); S = np.array([[j['S'] for j in JS]] * (n + 1), float)
    D = {'R': R, 'T': T, 'S': S}
    for ji, tracks in enumerate(ft['nodes']):
        if ji >= NJ: break
        for typ, keys, fv, ftn, start in tracks:
            if typ not in TRK: continue
            k, c = TRK[typ]
            vals = figatree.sample_track(keys, ft['frames'])
            m = min(len(vals), n + 1)
            D[k][:m, ji, c] = vals[:m]
            if m < n + 1: D[k][m:, ji, c] = vals[m - 1]
    return n, R, T, S
