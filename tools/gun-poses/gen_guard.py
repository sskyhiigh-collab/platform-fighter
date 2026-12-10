# Marth's raised guard (the user's marth_shield_pose.blend, read back by read_hold.py with joint_29 as the hand) into
# src/arena/holds.js as HOLDS.marthGuard: chest (joint_21's turn relative to the model), upper (the local rotation of every
# joint under it), pos (the ones it also moves), shield (the shield's matrix relative to the left forearm, joint_29;
# column-major, glTF model space). add_shield.py placed the model upside down and back to front, so the read-back
# matrix is turned 180 degrees about the model's x axis, through its centre.
#   py tools/gun-poses/gen_guard.py <read json>
import json, struct, sys, os
import numpy as np
G = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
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
def glb(p):
    d = open(p, 'rb').read(); n = struct.unpack_from('<I', d, 12)[0]; return json.loads(d[20:20 + n])
P = json.load(open(sys.argv[1])); B = P['bones']; TORSO = 'joint_21'
N = glb(os.path.join(G, 'models', 'marth.glb'))['nodes']
idx = {nd.get('name'): i for i, nd in enumerate(N)}; par = {c: i for i, nd in enumerate(N) for c in nd.get('children', [])}
def rot(i):
    nm = N[i].get('name'); q = B[nm]['q'] if nm in B else N[i].get('rotation', [0, 0, 0, 1])
    return (rot(par[i]) if i in par else np.eye(3)) @ q2m(q)
def under(nm):
    i = idx[nm]
    while i in par:
        i = par[i]
        if N[i].get('name') == TORSO: return True
    return False
rest = {nd['name']: nd.get('translation', [0, 0, 0]) for nd in N if nd.get('name', '').startswith('joint_')}
# the shield's flip: about model x through the centre of its bounds
acc = [a for a in glb(os.path.join(G, 'models', 'marth-shield.glb'))['accessors'] if 'min' in a and a['type'] == 'VEC3'][0]
c = (np.array(acc['min']) + np.array(acc['max'])) / 2
F = np.eye(4); F[:3, :3] = np.diag([1, -1, -1]); Tc = np.eye(4); Tc[:3, 3] = c; Ti = np.eye(4); Ti[:3, 3] = -c
M = np.array(P['gun']).reshape(4, 4).T @ Tc @ F @ Ti
guard = {'chest': [round(float(v), 6) for v in m2q(rot(idx[TORSO]))],
         'upper': {nm: v['q'] for nm, v in B.items() if under(nm)},
         'pos': {nm: v['p'] for nm, v in B.items() if under(nm) and np.abs(np.subtract(v['p'], rest[nm])).max() > 1e-3},
         'arm': P['hand'], 'shield': [round(float(x), 6) for x in M.T.reshape(-1)]}
hp = os.path.join(G, 'src', 'arena', 'holds.js'); hs = open(hp).read()
head = hs[:hs.index('export const HOLDS')]; out = json.loads(hs[hs.index('= ') + 2:hs.rindex(';')])
out['marthGuard'] = guard
open(hp, 'w').write(head + 'export const HOLDS = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print('marthGuard:', len(guard['upper']), 'joints under the chest,', len(guard['pos']), 'moved:', list(guard['pos']))
