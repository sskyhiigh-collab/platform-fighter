# Export one of a fighter's item models (ftData x48 articles) as a .glb:  MC=Lk py mitem.py <item index> <out.glb> [print]
import sys, os, re
import mlib, hsdinspect
k, out = int(sys.argv[1]), sys.argv[2]
PL = mlib.PL; x48 = PL.ptr(mlib.FT + 0x48); art = PL.ptr(x48 + 4 * k); md = PL.ptr(art + 0x10); rj = PL.ptr(md)   # article +0x10: the model desc, whose first word is the root joint
mlib.NR = PL; mlib.JS = hsdinspect.jobj_walk(PL, rj, out=[]); mlib.NJ = len(mlib.JS)
mlib.OFF2I = {j['off']: i for i, j in enumerate(mlib.JS)}; mlib.PARENT = [-1] * mlib.NJ
for i, j in enumerate(mlib.JS):
    c = PL.ptr(j['off'] + 8)
    while c is not None: mlib.PARENT[mlib.OFF2I[c]] = i; c = PL.ptr(c + 0xC)
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mrip.py'), encoding='utf-8').read()
src = src[:src.index('# ---------- animations')]
src = re.sub(r"_mn, _vr = vis\(\)\n.*?\nfor g in SWAP: HIDE \|= set\(g\)\n", "HIDE = set()\n", src, flags=re.S)
sys.argv = [sys.argv[0], os.path.dirname(out) or '.', 'item', 'model']
g = {'USE_INV': True, '__name__': 'mitem_run', '__file__': os.path.abspath(__file__)}
exec(compile(src, 'mrip-mesh', 'exec'), g)
g['model'](out)
