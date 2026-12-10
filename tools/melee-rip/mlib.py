# Jigglypuff (PlPr) rip helpers: actions table, figatree sampling
import sys, struct
import numpy as np
sys.path.insert(0, r'C:/Users/shaya/Documents/little mac wip/tools')
from hsd import Archive
import figatree, hsdinspect, xform

import os, re
F = r'C:/Users/shaya/Documents/Games/melee/melee ace filesystem/files/'
CODE = os.environ.get('MC', 'Pr'); COST = os.environ.get('MCOST', 'Nr')
MPL = os.environ.get('MPL', F)   # (MPL: a folder with a mod's Pl<code>.dat / Pl<code>AJ.dat, read in place of the filesystem's; model and costume stay the filesystem's)
PL = Archive(open(MPL + 'Pl%s.dat' % CODE, 'rb').read()); FT = PL.root[[k for k in PL.root if k.startswith('ftData') and not k.endswith(('Share', 'Copy'))][0]]
AJ = open(MPL + 'Pl%sAJ.dat' % CODE, 'rb').read()
RSTC = CODE   # (GmRstM<code>.dat for every fighter ripped so far)
RST = open(F + 'GmRstM%s.dat' % RSTC, 'rb').read()[0x20:]   # the result-screen motions sit back to back in the archive's data
MCF = os.environ.get('MCF')   # (MCF: a mod costume's own .dat, read in place of Pl<code><MCOST>.dat; MCOST still names the costume whose layout it follows)
NR = Archive(open(MCF or F + 'Pl%s%s.dat' % (CODE, COST), 'rb').read())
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

def short(nm): return re.sub(r'^Ply\w+?5K_Share_ACTION_', '', nm).replace('_figatree', '')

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
            vals = _sample_track(keys, ft['frames'], start)
            m = min(len(vals), n + 1)
            D[k][:m, ji, c] = vals[:m]
            if m < n + 1: D[k][m:, ji, c] = vals[m - 1]
    return n, R, T, S

# Track sampling, ported from HSD's FObj (melee decomp sysdolphin/baselib/fobj.c), which figatree.sample_track got wrong:
# - a segment runs from one key to the next over the first key's wait, interpolated by the op loaded before the second
#   key (so a SLP op makes the segment a spline);
# - SPL: d0 = the previous d1, d1 = its slope. SLP: d0 = d1, d1 = its slope (no wait). CON / LIN after a SLP keep d0 / d1
#   (the slope becomes the incoming tangent); otherwise they set d0 = d1, d1 = 0. SPL0: d0 = d1, d1 = 0;
# - the track starts `start` frames in (fobj->time = startframe + frame)
def _sample_track(keys, frames, start=0):
    out = np.zeros(int(np.ceil(frames)) + 1)
    segs = []; p0 = p1 = d0 = d1 = 0.0; op = None; t0 = 0.0; wait = 0; first = True
    for o, v, t, w in keys:
        opi = op; op = o
        if o == 5: d0 = d1; d1 = t; continue
        if o in (1, 2, 6):
            p0 = p1; p1 = v
            if opi != 5: d0 = d1; d1 = 0.0
        elif o == 3: p0 = p1; d0 = d1; p1 = v; d1 = 0.0
        elif o == 4: p0 = p1; p1 = v; d0 = d1; d1 = t
        if first: first = False; p0 = p1
        else: segs.append((t0, wait, opi, p0, p1, d0, d1)); t0 += wait
        wait = w
    last = p1
    def at(tm):
        for s0, ft, oi, a, b, da, db in segs:
            if tm < s0 + ft:
                u = tm - s0
                if oi in (1, 6) or ft <= 0: return a
                if oi == 2: return a + (b - a) * u / ft
                f = 1.0 / ft; u2 = u * u; u3 = u2 * u   # splGetHelmite(1/fterm, time, p0, p1, d0, d1)
                return a * (2 * u3 * f ** 3 - 3 * u2 * f * f + 1) + b * (-2 * u3 * f ** 3 + 3 * u2 * f * f) + da * (u3 * f * f - 2 * u2 * f + u) + db * (u3 * f * f - u2 * f)
        return last
    if not segs: out[:] = last; return out
    for fr in range(len(out)): out[fr] = at(max(0.0, fr + start)) if fr + start >= 0 else segs[0][3]
    return out
figatree.sample_track = _sample_track
