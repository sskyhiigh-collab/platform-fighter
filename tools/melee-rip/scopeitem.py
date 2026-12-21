# Export Melee's Super Scope (ItCo.dat itPublicData x4[21]) as a .glb and print its joints:  MC=Ca py scopeitem.py out.glb
import sys, os, re, struct
import mlib, hsdinspect
from hsd import Archive
out = sys.argv[1]
IC = Archive(open(mlib.F + 'ItCo.dat', 'rb').read()); pub = IC.root['itPublicData']
KI = int(os.environ.get("KI", 21)); art = IC.ptr(IC.ptr(pub + 4) + 4 * KI); md = IC.ptr(art + 0x10); rj = IC.ptr(md)
nb, attach = struct.unpack_from('>Ii', IC.data, md + 4)
mlib.NR = IC; mlib.JS = hsdinspect.jobj_walk(IC, rj, out=[]); mlib.NJ = len(mlib.JS)
mlib.OFF2I = {j['off']: i for i, j in enumerate(mlib.JS)}; mlib.PARENT = [-1] * mlib.NJ
for i, j in enumerate(mlib.JS):
    c = IC.ptr(j['off'] + 8)
    while c is not None: mlib.PARENT[mlib.OFF2I[c]] = i; c = IC.ptr(c + 0xC)
print('bones', nb, 'attach', attach)
for i, j in enumerate(mlib.JS): print(i, mlib.PARENT[i], [round(x, 3) for x in j['T']], [round(x, 3) for x in j['R']], [round(x, 3) for x in j['S']], 'dobj' if j['dobj'] else '')
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mrip.py'), encoding='utf-8').read()
src = src[:src.index('# ---------- animations')]
src = re.sub(r"_mn, _vr = vis\(\)\n.*?\nfor g in SWAP: HIDE \|= set\(g\)\n", "HIDE = set()\n", src, flags=re.S)
sys.argv = [sys.argv[0], os.path.dirname(out) or '.', 'item', 'model']
g = {'USE_INV': True, '__name__': 'mitem_run', '__file__': os.path.abspath(__file__)}
exec(compile(src, 'mrip-mesh', 'exec'), g)
g['model'](out)
