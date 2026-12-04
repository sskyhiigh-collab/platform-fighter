# Samus's visor glass (DObj 73): Melee draws it translucent (XLU render mode, material alpha 0.9), its texture modulating
# the material's colour (TObj colormap MODULATE, alphamap BLEND). mrip.py exported it untinted with a hard alpha cutoff,
# so its rim drew solid grey over the green. This patches each costume's .glb: the costume's own diffuse colour and
# alpha as the base colour factor, and alpha blending.
# py fix_samus_visor.py  (from tools/melee-rip)
import json, struct, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('MC', 'Ss')
from mlib import F
from hsd import Archive
import hsdinspect as hi

MODELS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'models')
COSTUMES = {'samus.glb': 'Nr', 'samus-Aq.glb': 'Aq', 'samus-Bk.glb': 'Bk', 'samus-Gr.glb': 'Gr', 'samus-La.glb': 'La', 'samus-Pi.glb': 'Pi', 'samus-Wh.glb': 'Wh'}
DOBJ = 73

def visor(code):
    p = F + 'PlSs%s.dat' % code
    if not os.path.exists(p): return None
    a = Archive(open(p, 'rb').read()); L = []
    for j in hi.jobj_walk(a, a.roots[0][1], out=[]):
        d = j.get('dobj')
        while d is not None: L.append(d); d = a.ptr(d + 4)
    m = a.ptr(L[DOBJ] + 8); mat = a.ptr(m + 0xC)
    dif = [c / 255 for c in a.data[mat + 4:mat + 7]]
    return dif + [struct.unpack_from('>f', a.data, mat + 0xC)[0]]

def patch(path, col):
    f = bytearray(open(path, 'rb').read())
    jl = struct.unpack_from('<I', f, 12)[0]; J = json.loads(f[20:20 + jl]); rest = f[20 + jl:]
    n = 0
    for m in J['materials']:
        if m.get('name') != 'dobj_%d' % DOBJ: continue
        m['pbrMetallicRoughness']['baseColorFactor'] = [round(c, 4) for c in col]
        m['alphaMode'] = 'BLEND'; m.pop('alphaCutoff', None); n += 1
    js = json.dumps(J, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    out = f[:12] + struct.pack('<I', len(js)) + b'JSON' + js + rest
    struct.pack_into('<I', out, 8, len(out))
    open(path, 'wb').write(out)
    return n

for name, code in COSTUMES.items():
    p = os.path.join(MODELS, name)
    if not os.path.exists(p): continue
    col = visor(code)
    if col is None: print(name, 'no PlSs%s.dat: the plain costume colour' % code); col = visor('Nr')
    print(name, code, [round(c, 3) for c in col], patch(p, col))
