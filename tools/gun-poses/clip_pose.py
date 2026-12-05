# One frame of a fighter's clip as a pose file (the same {bones: {name: {p, q, s}}} as a capture), for blend_clip.py:
#   py clip_pose.py <anims.glb> <clip> <frame> <out.json>
# frame: the game's clip frame (FT.upT; 60 fps). Linear keys, as the game's clip player samples them.
import json, struct, sys, math
anims_p, clip, frame, out_p = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4]
d = open(anims_p, 'rb').read(); n = struct.unpack_from('<I', d, 12)[0]; g = json.loads(d[20:20 + n]); B = 20 + n + 8
C = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}
def acc(i):
    a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]; c = C[a['type']]
    o = B + bv.get('byteOffset', 0) + a.get('byteOffset', 0); st = bv.get('byteStride', 4 * c)
    return [struct.unpack_from('<%df' % c, d, o + k * st) for k in range(a['count'])]
A = next(a for a in g['animations'] if a['name'] == clip)
t = frame / 60
bones = {}
for nd in g['nodes']:
    bones[nd['name']] = {'p': nd.get('translation', [0, 0, 0]), 'q': nd.get('rotation', [0, 0, 0, 1]), 's': nd.get('scale', [1, 1, 1])}
for ch in A['channels']:
    s = A['samplers'][ch['sampler']]; T = [x[0] for x in acc(s['input'])]; V = acc(s['output'])
    k = 0
    while k < len(T) - 2 and T[k + 1] <= t: k += 1
    if len(T) == 1 or t <= T[0]: v = list(V[0])
    elif t >= T[-1]: v = list(V[-1])
    else:
        u = (t - T[k]) / (T[k + 1] - T[k]); a, b = V[k], V[k + 1]
        if ch['target']['path'] == 'rotation' and sum(x * y for x, y in zip(a, b)) < 0: b = [-x for x in b]
        v = [x + (y - x) * u for x, y in zip(a, b)]
        if ch['target']['path'] == 'rotation': m = math.sqrt(sum(x * x for x in v)); v = [x / m for x in v]
    bones[g['nodes'][ch['target']['node']]['name']][{'translation': 'p', 'rotation': 'q', 'scale': 's'}[ch['target']['path']]] = v
json.dump({'clip': clip, 'frame': frame, 'bones': bones}, open(out_p, 'w'))
print('wrote', out_p, len(bones), 'bones')
