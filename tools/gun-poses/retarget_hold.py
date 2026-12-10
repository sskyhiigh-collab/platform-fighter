# Copy one fighter's posed hold (holds.js) onto another rig: each joint under the source's chest is matched to the
# target's joint at the nearest rest position (both models scaled to the same height, same side), and takes the same
# turn from its rest that the source joint has in the hold (world space); the target's chest the same. The gun keeps its
# place relative to the hand, scaled with the models (Ganondorf, Falcon's clone in Melee, shoulders Falcon's gun).
#   py tools/gun-poses/retarget_hold.py <from id> <to id>
import json, struct, sys, os
import numpy as np
G = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
src, dst = sys.argv[1], sys.argv[2]
def q2m(q):
    x, y, z, w = q
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
def m2q(m):
    t = np.trace(m)
    if t > 0: s = np.sqrt(t + 1) * 2; return np.array([(m[2,1]-m[1,2])/s, (m[0,2]-m[2,0])/s, (m[1,0]-m[0,1])/s, s/4])
    i = int(np.argmax([m[0,0], m[1,1], m[2,2]]))
    if i == 0: s = np.sqrt(1+m[0,0]-m[1,1]-m[2,2])*2; return np.array([s/4, (m[0,1]+m[1,0])/s, (m[0,2]+m[2,0])/s, (m[2,1]-m[1,2])/s])
    if i == 1: s = np.sqrt(1+m[1,1]-m[0,0]-m[2,2])*2; return np.array([(m[0,1]+m[1,0])/s, s/4, (m[1,2]+m[2,1])/s, (m[0,2]-m[2,0])/s])
    s = np.sqrt(1+m[2,2]-m[0,0]-m[1,1])*2; return np.array([(m[0,2]+m[2,0])/s, (m[1,2]+m[2,1])/s, s/4, (m[1,0]-m[0,1])/s])
class Rig:
    def __init__(s, id):
        d = open(os.path.join(G, 'models', id + '.glb'), 'rb').read(); n = struct.unpack_from('<I', d, 12)[0]; s.N = json.loads(d[20:20 + n])['nodes']
        s.idx = {nd.get('name'): i for i, nd in enumerate(s.N)}; s.par = {c: i for i, nd in enumerate(s.N) for c in nd.get('children', [])}
        s.W = {}
        for i in range(len(s.N)): s.world(i)
        P = np.array([s.W[i][:3, 3] for i in range(len(s.N)) if s.N[i].get('name', '').startswith('joint_')]); s.h = P[:, 1].max() - P[:, 1].min()
    def local(s, i):
        nd = s.N[i]; M = np.eye(4); M[:3, :3] = q2m(nd.get('rotation', [0, 0, 0, 1])) @ np.diag(nd.get('scale', [1, 1, 1])); M[:3, 3] = nd.get('translation', [0, 0, 0]); return M
    def world(s, i):
        if i not in s.W: s.W[i] = (s.world(s.par[i]) if i in s.par else np.eye(4)) @ s.local(i)
        return s.W[i]
    def under(s, i, t):
        while i in s.par:
            i = s.par[i]
            if i == t: return True
        return False
    def rot(s, M): U, _, Vt = np.linalg.svd(M[:3, :3]); R = U @ Vt; return R   # rotation part (scale stripped)
def rigmap(id):
    for f in os.listdir(os.path.join(G, 'src', 'characters')):
        t = open(os.path.join(G, 'src', 'characters', f), encoding='utf-8').read(); k = 'RIGS.%s = ' % id
        if k in t: line = t[t.index(k) + len(k):].split('\n')[0]; return json.loads(line[:line.rindex('}') + 1].replace("'", '"').replace(' ', '').replace('{', '{"').replace(':', '":').replace(',', ',"').replace('"[', '[').replace(',"\'', ",'"))
hp = os.path.join(G, 'src', 'arena', 'holds.js'); hs = open(hp).read()
head = hs[:hs.index('export const HOLDS')]; out = json.loads(hs[hs.index('= ') + 2:hs.rindex(';')]); H = out[src]
A, B = Rig(src), Rig(dst); ra, rb = rigmap(src), rigmap(dst)
ta, tb = A.idx[ra['torso']], B.idx[rb['torso']]
# the source's posed world rotations (model space) under its chest
PW = {ta: q2m(H['chest'])}
def pw(i):
    if i not in PW:
        nm = A.N[i].get('name'); PW[i] = pw(A.par[i]) @ (q2m(H['upper'][nm]) if nm in H['upper'] else A.rot(A.local(i)))
    return PW[i]
D = {i: pw(i) @ A.rot(A.W[i]).T for i in range(len(A.N)) if i == ta or A.under(i, ta)}   # each joint's turn from rest
# match: the named rig joints by name; the rest by nearest rest position (scaled to height, same side of the body)
M = {}
for k in ra:
    if k in rb and isinstance(ra[k], str) and A.idx.get(ra[k]) in D and B.idx.get(rb[k]) is not None: M[B.idx[rb[k]]] = A.idx[ra[k]]
pa = {i: (A.W[i][:3, 3] - A.W[ta][:3, 3]) / A.h for i in D}
for j in range(len(B.N)):
    if j in M or not B.N[j].get('name', '').startswith('joint_') or not B.under(j, tb): continue
    p = (B.W[j][:3, 3] - B.W[tb][:3, 3]) / B.h
    c = [i for i in D if np.sign(pa[i][0]) == np.sign(p[0]) or abs(p[0]) < 0.02 or abs(pa[i][0]) < 0.02]
    i = min(c, key=lambda i: np.linalg.norm(pa[i] - p)); 
    if np.linalg.norm(pa[i] - p) < 0.06: M[j] = i
# the target's posed world rotations, top-down; matched joints take their source's turn, the rest keep their rest local
QW = {tb: D[ta] @ B.rot(B.W[tb])}
def qw(j):
    if j not in QW: QW[j] = D[M[j]] @ B.rot(B.W[j]) if j in M else qw(B.par[j]) @ B.rot(B.local(j))
    return QW[j]
upper = {}
for j in range(len(B.N)):
    nm = B.N[j].get('name', '')
    if nm.startswith('joint_') and B.under(j, tb): upper[nm] = [round(float(v), 6) for v in m2q(qw(B.par[j]).T @ qw(j))]
# the gun, relative to the target's hand: the same place relative to the hand as the source's, scaled with the models
hfA, hfB = A.idx[H['hand']], B.idx[rb['fistR']]
def posedR(R, i, Q):   # the posed hand frame, rotation with the joint's own world scale
    S = np.linalg.norm(R.W[i][:3, :3], axis=0); F = np.eye(4); F[:3, :3] = Q[i] @ np.diag(S); return F
Ha, Hb = posedR(A, hfA, PW if hfA in PW else {hfA: pw(hfA)}), posedR(B, hfB, {hfB: qw(hfB)})
K = np.diag([B.h / A.h] * 3 + [1])
rel = np.linalg.inv(Hb) @ K @ Ha @ np.array(H['gun']).reshape(4, 4).T
out[dst] = {'chest': [round(float(v), 6) for v in m2q(QW[tb])], 'upper': upper, 'pos': {}, 'scale': {}, 'hand': rb['fistR'], 'gun': [round(float(x), 6) for x in rel.T.reshape(-1)]}
open(hp, 'w').write(head + 'export const HOLDS = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print(dst, len(upper), 'joints,', sum(1 for j in M), 'matched; height', round(A.h, 2), '->', round(B.h, 2))
