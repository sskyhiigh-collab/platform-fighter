# Retargets an arena gun hold pose (arena/holds.js HOLDS entry: chest, upper, hand, gun) from one fighter model to
# another of the same shape (the old Little Mac port is a decimated copy of the Ultimate model, 1.27x its size), and
# writes it as a module.
#   py tools/ultimate-rip/u_hold.py <hold .json> <old model .glb> <new model .glb> <new hand bone> <out .js> <CONST> [pins]
# pins: new=old bone pairs (Bust=joint_14,ShoulderR=joint_30,...) that override the nearest match: the rig table's
# limb joints, where a helper joint shares a place with the real one
# How: both skeletons at rest (glTF node TRS, model space); the old one posed as posedHold does (the chest's turn
# relative to the model, every joint under it at its HOLDS local rotation). Each joint's turn away from rest, in model
# space (D = W_pose x W_rest^-1), goes to the new bones nearest it at rest (positions scaled by the height ratio): their
# own local axes don't matter, only the shared rest shape. Bones under the chest with no old joint within reach keep
# their rest. gun: the ball's matrix in the old hand's space, moved into the new hand's space, scaled by the size
# ratio (the hand's world scale grows with the model's game scale, which is 1 / ratio of the old one's).
import json, struct, sys
import numpy as np
hold_p, old_p, new_p, hand, out_p, CONST = sys.argv[1:7]
PIN = dict(x.split('=') for x in sys.argv[7].split(',')) if len(sys.argv) > 7 else {}
H = json.load(open(hold_p))

def q2m(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def m2q(m):
    t = np.trace(m)
    if t > 0: s = 0.5 / np.sqrt(t + 1); return np.array([(m[2, 1] - m[1, 2]) * s, (m[0, 2] - m[2, 0]) * s, (m[1, 0] - m[0, 1]) * s, 0.25 / s])
    i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3
    s = 2 * np.sqrt(1 + m[i, i] - m[j, j] - m[k, k]); q = np.zeros(4)
    q[i] = 0.25 * s; q[j] = (m[j, i] + m[i, j]) / s; q[k] = (m[k, i] + m[i, k]) / s; q[3] = (m[k, j] - m[j, k]) / s
    return q
def trs(n):
    M = np.eye(4); M[:3, :3] = q2m(n.get('rotation', [0, 0, 0, 1])) @ np.diag(n.get('scale', [1, 1, 1])); M[:3, 3] = n.get('translation', [0, 0, 0]); return M

def load(p):
    b = open(p, 'rb').read(); j = json.loads(b[20:20 + struct.unpack_from('<I', b, 12)[0]])
    N = j['nodes']; par = {}
    for i, n in enumerate(N):
        for c in n.get('children', []): par[c] = i
    return N, par
def world(N, par, local):   # local: {i: 4x4} -> {i: 4x4} model space
    W = {}
    def w(i):
        if i not in W: W[i] = (w(par[i]) if i in par else np.eye(4)) @ local[i]
        return W[i]
    for i in range(len(N)): w(i)
    return W
def under(N, par, i, root):
    while i in par:
        i = par[i]
        if i == root: return True
    return False

ON, OP = load(old_p); NN, NP = load(new_p)
oname = {n.get('name'): i for i, n in enumerate(ON)}; nname = {n.get('name'): i for i, n in enumerate(NN)}
OL = {i: trs(n) for i, n in enumerate(ON)}; ORW = world(ON, OP, OL)
NL = {i: trs(n) for i, n in enumerate(NN)}; NRW = world(NN, NP, NL)
# the old torso: the joint whose parent the HOLDS upper set hangs from (the chest the pose turns)
ups = [oname[k] for k in H['upper'] if k in oname]
ot = next(i for i in range(len(ON)) if all(under(ON, OP, u, i) for u in ups) and not any(under(ON, OP, i, u) or i == u for u in ups) and ON[i].get('name', '').startswith('joint_'))
while True:   # the lowest such joint
    kids = [c for c in ON[ot].get('children', []) if all(under(ON, OP, u, c) or u == c for u in ups)]
    if len(kids) == 1 and kids[0] not in ups: ot = kids[0]
    else: break
nt = nname['Bust']
# pose the old skeleton as posedHold does
PL = dict(OL)
for k, q in H['upper'].items():
    if k in oname: i = oname[k]; M = PL[i].copy(); M[:3, :3] = q2m(q) @ np.diag(ON[i].get('scale', [1, 1, 1])); PL[i] = M
pw_par = world(ON, OP, OL)[OP[ot]]
M = PL[ot].copy(); M[:3, :3] = np.linalg.inv(pw_par[:3, :3]) @ q2m(H['chest']); PL[ot] = M   # chest: its world turn
OPW = world(ON, OP, PL)
D = {i: OPW[i][:3, :3] @ np.linalg.inv(ORW[i][:3, :3]) for i in [ot] + [u for u in range(len(ON)) if under(ON, OP, u, ot)]}
# the size ratio: torso heights at rest
k = ORW[ot][1, 3] / NRW[nt][1, 3]
olds = list(D)
opos = np.array([ORW[i][:3, 3] / k for i in olds])
news = [nt] + [i for i in range(len(NN)) if under(NN, NP, i, nt) and 'mesh' not in NN[i]]
NW = {}   # posed new world matrices, parents first
order = sorted(news, key=lambda i: sum(1 for _ in iter(lambda c=[i]: (c.__setitem__(0, NP.get(c[0])) or c[0]) if c[0] in NP else None, None)))
match = {}
for i in order:
    p = NRW[i][:3, 3]; d = np.linalg.norm(opos - p, axis=1); j = int(np.argmin(d))
    if NN[i]['name'] in PIN: j = olds.index(oname[PIN[NN[i]['name']]]); d = d.copy(); d[j] = min(d[j], 0)
    R = NRW[i][:3, :3]
    if NN[i]['name'].startswith('H_'): Rp = None   # (Ultimate's helper bones, driven by its constraints: they keep their rest under their parent)
    elif i == nt or d[j] < 1.5: Rp = D[olds[j]] @ R; match[NN[i]['name']] = (ON[olds[j]].get('name'), round(float(d[j]), 2))
    else: Rp = None
    pw = NW.get(NP[i]) if i != nt else None
    if i == nt: W = NRW[i].copy(); W[:3, :3] = Rp; NW[i] = W
    else:
        W = pw @ NL[i]
        if Rp is not None: W[:3, :3] = Rp @ np.diag(NN[i].get('scale', [1, 1, 1]))
        NW[i] = W
chest = m2q(NW[nt][:3, :3])
upper = {}
for i in news:
    if i == nt: continue
    Lm = np.linalg.inv(NW[NP[i]]) @ NW[i]; R = Lm[:3, :3] / np.linalg.norm(Lm[:3, :3], axis=0)
    upper[NN[i]['name']] = [round(float(x), 6) for x in m2q(R)]
# the ball: its world (old model space) -> new model space (/ k) -> the new hand's space
G = np.array(H['gun']).reshape(4, 4).T
ball = OPW[oname[H['hand']]] @ G
S = np.eye(4); S[:3, :3] /= k; S[:3, 3] = 0
ballN = S @ ball
gun = np.linalg.inv(NW[nname[hand]]) @ ballN
gun[:3, :3] /= np.linalg.norm(gun[:3, :3], axis=0)   # the ball keeps its own size: the engine undoes the hand's scale (xf), the matrix only places it
gun[:3, :3] *= np.linalg.norm(G[:3, :3], axis=0)
out = {'chest': [round(float(x), 6) for x in chest], 'upper': upper, 'pos': {}, 'scale': {}, 'hand': hand, 'gun': [round(float(x), 6) for x in gun.T.reshape(-1)]}
open(out_p, 'w', encoding='utf-8').write('// The arena hold pose, retargeted from the old port\'s HOLDS entry by tools/ultimate-rip/u_hold.py: don\'t edit by hand.\nexport const %s_HOLD = %s;\n' % (CONST, json.dumps(out, separators=(',', ':'))))
print('old torso', ON[ot].get('name'), 'ratio %.3f' % k, '->', out_p)
for n, (o, d) in match.items(): print('  %-12s <- %s (%.2f)' % (n, o, d))
if '--check' in sys.argv:
    for a, b in [('HandR', 'joint_32'), ('HandL', 'joint_18'), ('ArmR', 'joint_31'), ('Head', 'joint_26'), ('Bust', 'joint_14')]:
        print('%-6s new %s  old %s' % (a, np.round(NW[nname[a]][:3, 3], 2), np.round(OPW[oname[b]][:3, 3] / k, 2)))
