# A Brawl fighter's cloth (capes, bandanas, belt flaps): the Havok ragdoll in Fit<Name>MotionEtc.pac, for
# src/fighter/brawl-cloth-data.js (used by src/fighter/brawlcloth.js).
#   py hkcloth.py <id> <FitXxxMotionEtc.pac> <FitXxx00.pac> <joint offset> <out.js>
# The ragdoll's rigid bodies are named ragdoll_<bone> and sit in their bone's frame (x along the link). Keyframed /
# fixed bodies (motion type 7) follow the animation: the dynamic links' anchors, and their capsules (and the head's
# sphere) are what the links collide with. Each dynamic body hangs from its parent by a hkRagdollConstraintData:
# transformB (in the parent's frame) is the pivot and the rest axes; the child's x (its twist axis) stays within the cone
# (coneLimit.maxAngle) of the rest x, and its angle off the plane normal to the rest y is kept within planesLimit
# [min, max]; twist is locked (twistLimit 0..0). Havok stores rotations by column (rows of the printed matrix).
# Game joint = MDL0 bone index - <joint offset> (the port drops the face bones ahead of TransN: 8 for Ike).
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hkx import HKX, from_pac
from brawlarc import entries
from brres import parse_brres
from mdl0 import MDL0

ID, PAC, MODEL, OFF, OUT = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5]
E = entries(open(MODEL, 'rb').read()); b = E[0][3]; p = parse_brres(b)['3DModels(NW4R)']
M = MDL0(b, list(p.values())[0])
joint = {x['name']: x['index'] - OFF for x in M.bones}

X = HKX(from_pac(PAC)[0])
bodies = {o['name'][len('ragdoll_'):]: o for o in X.objects('hkRigidBody')}
def shape(o):
    s = X.obj(o['collidable']['shape'][1])
    if s['_class'] == 'hkConvexTranslateShape':
        c = X.obj(s['childShape']['childShape'][1])
        t = s['translation'][:3]; return dict(a=t, b=t, r=c['radius'])
    if s['_class'] == 'hkSphereShape': return dict(a=[0, 0, 0], b=[0, 0, 0], r=s['radius'])
    return dict(a=s['vertexA'][:3], b=s['vertexB'][:3], r=s['radius'])
r6 = lambda v: [round(x, 6) for x in v]
links, cols = [], []
for c in X.objects('hkConstraintInstance'):
    ch = X.obj(c['entities'][0][1])['name'][len('ragdoll_'):]; pa = X.obj(c['entities'][1][1])['name'][len('ragdoll_'):]
    a = X.obj(c['data'][1])['atoms']; tB = a['transforms']['transformB']
    o = bodies[ch]; sh = shape(o)
    links.append(dict(name=ch, bone=joint[ch], parent=joint[pa], pivot=r6(tB[3][:3]), axis=r6(tB[0][:3]), plane=r6(tB[1][:3]),
                      cone=round(a['coneLimit']['maxAngle'], 6), pmin=round(a['planesLimit']['minAngle'], 6), pmax=round(a['planesLimit']['maxAngle'], 6),
                      len=round(sh['b'][0] - sh['a'][0], 6), r=round(sh['r'], 6), invMass=o['motion']['inertiaAndMassInv'][3],
                      friction=a['angFriction']['maxFrictionTorque'], damp=o['motion']['motionState']['angularDamping']))
for n, o in bodies.items():
    if o['motion']['type'] != 7 or any(l['parent'] == joint[n] and n.endswith('01N') is False for l in []): continue
    sh = shape(o)
    if sh['r'] < 0.2: continue   # (the Mant01 anchors' thin capsules: the cape's own top edge)
    cols.append(dict(name=n, bone=joint[n], a=r6(sh['a']), b=r6(sh['b']), r=round(sh['r'], 6)))
data = {ID: {'links': links, 'colliders': cols}}
path = OUT
old = {}
if os.path.exists(path):
    t = open(path, encoding='utf-8').read(); old = json.loads(t[t.index('{'):t.rindex(';')])
old.update(data)
hdr = ("// Brawl fighters' cloth: the Havok ragdolls in Fit<Name>MotionEtc.pac (capes, bandanas, belt flaps), by\n"
       "// tools/brawl-rip/hkcloth.py; used by brawlcloth.js. Bones are the game's joint numbers.\n")
open(path, 'w', encoding='utf-8', newline='\n').write(hdr + 'export const BRAWL_CLOTH = ' + json.dumps(old, separators=(',', ':')) + ';\n')
print(ID, len(links), 'links', [l['name'] for l in links], len(cols), 'colliders', [c['name'] for c in cols])
