# Write src/arena/holds.js from posed holds read back by read_hold.py:
#   py tools/gun-poses/gen_holds.py <dir with <id>-pose.json> falcon:joint_18 dk:joint_25 ...   (id:chest joint)
# Entries not named keep what holds.js has now (Marth's finger-only entry).
import json, struct, sys, os
import numpy as np
G = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
D = sys.argv[1]; todo = [a.split(':') for a in sys.argv[2:]]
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
hp = os.path.join(G, 'src', 'arena', 'holds.js'); hs = open(hp).read()
head = hs[:hs.index('export const HOLDS')]; out = json.loads(hs[hs.index('= ') + 2:hs.rindex(';')])
for id, torso in todo:
    d = open(os.path.join(G, 'models', id + '.glb'), 'rb').read(); n = struct.unpack_from('<I', d, 12)[0]; N = json.loads(d[20:20 + n])['nodes']
    idx = {nd.get('name'): i for i, nd in enumerate(N)}; par = {c: i for i, nd in enumerate(N) for c in nd.get('children', [])}
    P = json.load(open(os.path.join(D, id + '-pose.json'))); B = P['bones']
    def rot(i):
        nm = N[i].get('name'); q = B[nm]['q'] if nm in B else N[i].get('rotation', [0, 0, 0, 1])
        return (rot(par[i]) if i in par else np.eye(3)) @ q2m(q)
    def under(nm):
        i = idx[nm]
        while i in par:
            i = par[i]
            if N[i].get('name') == torso: return True
        return False
    rest = {nd['name']: nd.get('translation', [0, 0, 0]) for nd in N if nd.get('name', '').startswith('joint_')}
    out[id] = {'chest': [round(float(v), 6) for v in m2q(rot(idx[torso]))],
               'upper': {nm: v['q'] for nm, v in B.items() if under(nm)},
               'pos': {nm: v['p'] for nm, v in B.items() if under(nm) and np.abs(np.subtract(v['p'], rest[nm])).max() > 1e-3},
               'scale': {nm: v['s'] for nm, v in B.items() if under(nm) and np.abs(np.subtract(v['s'], 1)).max() > 1e-3},
               'hand': P['hand'], 'gun': P['gun']}
    print(id, len(out[id]['upper']), 'joints under the chest')
open(hp, 'w').write(head + 'export const HOLDS = ' + json.dumps(out, separators=(',', ':')) + ';\n')
