# Arena copies of side-on Melee clips that face ahead: for each named clip, adds (or remakes) "<clip>_front", whose
# joint (Jigglypuff: joint_04, HipN, the joint Melee turns toward the camera) is turned about the world's up axis, each
# frame, until the body heads the same way as in the reference clip (idle_front, mrip.py's idle facing ahead). Turning
# about world up keeps the clip's own lean and roll (zeroing the joint's Euler Y, as idle_front does, skews a clip that
# leans, like the run). Run on the fighter's anims .glb after mrip.py; the game plays the _front copy in Arena (clips.js).
#   py glb_front.py <anims.glb> <joint node name> <reference clip> <clip,clip,...>
import json, struct, sys
import numpy as np

path, joint, ref, clips = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4].split(',')
b = open(path, 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + jl])
bl = struct.unpack('<I', b[20 + jl:24 + jl])[0]; bin_ = bytearray(b[28 + jl:28 + jl + bl])

def acc(i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; n = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
    return np.frombuffer(bytes(bin_), '<f4', a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n).copy()

def add_acc(arr):
    while len(bin_) % 4: bin_.append(0)
    off = len(bin_); bin_.extend(arr.astype('<f4').tobytes())
    J['bufferViews'].append({'buffer': 0, 'byteOffset': off, 'byteLength': arr.nbytes})
    J['accessors'].append({'bufferView': len(J['bufferViews']) - 1, 'componentType': 5126, 'count': len(arr), 'type': 'VEC4'})
    return len(J['accessors']) - 1

def qmul(a, b):   # (x, y, z, w), broadcasting
    ax, ay, az, aw = np.moveaxis(a, -1, 0); bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)
def qinv(q): return q * np.array([-1, -1, -1, 1.0])
def rot(q, v):   # rotate vectors v by q
    p = np.concatenate([v, np.zeros(v.shape[:-1] + (1,))], -1)
    return qmul(qmul(q, p), qinv(q))[..., :3]
def yawq(t): return np.stack([np.zeros_like(t), np.sin(t / 2), np.zeros_like(t), np.cos(t / 2)], -1)

N = J['nodes']; parent = {c: i for i, n in enumerate(N) for c in n.get('children', [])}
node = next(i for i, n in enumerate(N) if n.get('name') == joint)
chain = []; p = parent.get(node)
while p is not None: chain.insert(0, p); p = parent.get(p)
anims = {a['name']: a for a in J['animations']}

def track(a):   # this joint's rotation keys, and its parent's world rotation (the clip's first key on each joint above it)
    rots = {a['channels'][k]['target']['node']: a['samplers'][ch['sampler']] for k, ch in enumerate(a['channels']) if ch['target']['path'] == 'rotation'}
    P = np.array([0, 0, 0, 1.0])
    for c in chain: P = qmul(P, acc(rots[c]['output'])[0] if c in rots else np.array(N[c].get('rotation', [0, 0, 0, 1.0])))
    return rots.get(node), P

def heading(W, ax): v = rot(W, np.broadcast_to(ax, W.shape[:-1] + (3,))); return np.arctan2(v[..., 0], v[..., 2])

s0, P0 = track(anims[ref]); W0 = qmul(P0, acc(s0['output'])[0])
AX = min(np.eye(3), key=lambda e: abs(rot(W0, e)[1]))   # the joint's own axis that lies flattest in the reference: its heading is the body's
h0 = heading(W0, AX)
have = {a['name'] for a in J['animations']}
for name in clips:
    src = anims.get(name)
    if not src: print('no clip', name); continue
    a = json.loads(json.dumps(src)); a['name'] = name + '_front'
    s, P = track(a)
    if s is None: print('no', joint, 'track in', name); continue
    q = acc(s['output']); W = qmul(P, q)
    d = (h0 - heading(W, AX) + np.pi) % (2 * np.pi) - np.pi
    q2 = qmul(qinv(P), qmul(yawq(d), W))   # turned about world up by d, back in the parent's space
    a['samplers'][[ch['sampler'] for ch in a['channels'] if ch['target']['node'] == node and ch['target']['path'] == 'rotation'][0]]['output'] = add_acc(q2)
    if a['name'] in have: J['animations'] = [x for x in J['animations'] if x['name'] != a['name']]
    J['animations'].append(a); print(('remade ' if a['name'] in have else 'added ') + a['name'], 'turn %d..%d deg' % (np.degrees(d.min()), np.degrees(d.max())))

J['buffers'][0]['byteLength'] = len(bin_)
js = json.dumps(J, separators=(',', ':')).encode()
js += b' ' * (-len(js) % 4)
while len(bin_) % 4: bin_.append(0)
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bin_), 0x004E4942) + bytes(bin_)
open(path, 'wb').write(out)
