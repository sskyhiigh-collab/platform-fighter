# Ultimate fighter animations (u_extract.py's output: motion/body/c00) -> <id>-anims.glb, clips under the engine's
# names (the Melee rip's set, mrip.py's LOCO / MOVES), plus clip-lengths.json.
#   py tools/ultimate-rip/u_anims.py <fighter> <out.glb>
# - motion_list.bin maps each motion kind (snake case: "attack_11") to its .nuanmb; CLIPS below maps the engine's clip
#   names to motion kinds (a list = first one the fighter has). uspec.json: per fighter, "clips" adds / overrides
#   (specials), "drop" removes.
# - Transform tracks (group type 1): constant (0x201) or packed (0x401), layout in OpenSmash's nuanmb.py; decoded
#   here with numpy. Bones without a track keep the skeleton's rest pose. 60 frames a second, like Melee.
# - Root motion, as mrip.py does it with Melee's TransN: Ultimate's Trans (the same bone, the N dropped) is folded into
#   its child Rot, so Trans stays at rest; locomotion clips (LOCO) lose their x/z travel (the engine moves those by
#   physics), moves keep it.
# - Smash charges: Ultimate's own hold motions (attack_s4_hold and so on), looped by the engine.
import json, os, struct, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OS = os.path.join(HERE, '..', '..', '..', 'OpenSmash')
sys.path.insert(0, os.path.join(OS, 'ssbu-recomp', 'fighter_sdk', 'tools', 'brawl'))
import ssbh                               # noqa: E402

fighter, out_path = sys.argv[1], sys.argv[2]
ROOT = os.path.join(HERE, '..', '..', 'work folder (temp files)', 'ultimate', fighter, 'fighter', fighter)
MDIR = os.path.join(ROOT, 'motion', 'body', 'c00')
SK = ssbh.load(os.path.join(ROOT, 'model', 'body', 'c00', 'model.nusktb'))[2]

import u_names                         # noqa: E402
MOTION, _ROWS, LOCO, MOVES, SPEC = u_names.load(fighter)


# ---------- skeleton ----------
bones = SK['bone_entries']; NB = len(bones); BI = {b['name']: i for i, b in enumerate(bones)}
LOCAL = [np.array(ssbh.mat4_rows(m), np.float64).T for m in SK['local']]

def m2trs(M):
    t = M[:3, 3].copy(); s = np.linalg.norm(M[:3, :3], axis=0); R = M[:3, :3] / s
    w = np.sqrt(max(0, 1 + R[0, 0] + R[1, 1] + R[2, 2])) / 2
    if w > 1e-4:
        q = np.array([(R[2, 1] - R[1, 2]) / (4 * w), (R[0, 2] - R[2, 0]) / (4 * w), (R[1, 0] - R[0, 1]) / (4 * w), w])
    else:
        i = int(np.argmax([R[0, 0], R[1, 1], R[2, 2]])); j, k = (i + 1) % 3, (i + 2) % 3
        r = np.sqrt(max(0, 1 + R[i, i] - R[j, j] - R[k, k])); q = np.zeros(4); q[i] = r / 2
        q[j] = (R[j, i] + R[i, j]) / (2 * r); q[k] = (R[k, i] + R[i, k]) / (2 * r); q[3] = (R[k, j] - R[j, k]) / (2 * r)
    return t, q / np.linalg.norm(q), s
REST = [m2trs(M) for M in LOCAL]

def q2m(q):
    x, y, z, w = q.T
    return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
                     2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
                     2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(-1, 3, 3)
def m2q(R):
    return np.array([m2trs(np.vstack([np.hstack([r, [[0], [0], [0]]]), [0, 0, 0, 1]]))[1] for r in R])

# ---------- track decoding ----------
def decode(data, flags, frame_count):
    """-> (T [n,3], Q [n,4] xyzw, S [n,3]); flags as nuanmb.py documents."""
    if flags == 0x201:
        v = np.array(struct.unpack_from('<10f', data, 0))
        return v[None, 7:10], v[None, 3:7], v[None, 0:3]
    if flags != 0x401:
        raise ValueError('track storage %#x' % flags)
    _u, fl, def_off, bpe, bit_off, frames = struct.unpack_from('<HHHHII', data, 0)
    rng = [struct.unpack_from('<ffQ', data, 16 + i * 16) for i in range(9)]
    d = np.array(struct.unpack_from('<10f', data, def_off))
    sk, has_rot, has_t = fl & 3, (fl >> 2) & 1, (fl >> 3) & 1
    use = ([0, 1, 2] if sk == 1 else [0] if sk == 3 else []) + ([3, 4, 5] if has_rot else []) + ([6, 7, 8] if has_t else [])
    use = [i for i in use if rng[i][2] > 0]
    width = sum(rng[i][2] for i in use) + has_rot
    if width != bpe: raise ValueError('bit width %d != %d' % (width, bpe))
    bits = np.unpackbits(np.frombuffer(data, np.uint8, offset=bit_off), bitorder='little')[:frames * bpe].reshape(frames, bpe)
    vals = np.tile(np.array([d[0], d[1], d[2], d[3], d[4], d[5], d[7], d[8], d[9]]), (frames, 1))
    p = 0
    for i in use:
        mn, mx, n = rng[i]
        raw = bits[:, p:p + n].astype(np.float64) @ (2.0 ** np.arange(n)); p += n
        vals[:, i] = mn + (mx - mn) * raw / (2.0 ** n - 1)
    if sk == 3: vals[:, 1] = vals[:, 2] = vals[:, 0]
    w = np.full(frames, d[6])
    if has_rot:
        w = np.sqrt(np.clip(1 - (vals[:, 3:6] ** 2).sum(1), 0, 1)) * np.where(bits[:, p] == 1, -1, 1)
    return vals[:, 6:9], np.column_stack([vals[:, 3:6], w]), vals[:, 0:3]

def sample(path):
    a = ssbh.load(path)[2]
    n = int(round(a['final_frame_index'])) + 1
    T = np.array([np.tile(r[0], (n, 1)) for r in REST]).transpose(1, 0, 2)
    Q = np.array([np.tile(r[1], (n, 1)) for r in REST]).transpose(1, 0, 2)
    S = np.array([np.tile(r[2], (n, 1)) for r in REST]).transpose(1, 0, 2)
    buf = bytes(a['buffer'])
    for grp in a['groups']:
        if grp['type'] != 1: continue
        for node in grp['nodes']:
            bi = BI.get(node['name'])
            if bi is None: continue
            for tr in node['tracks']:
                t, q, s = decode(buf[tr['data_offset']:tr['data_offset'] + tr['data_size']], tr['flags'], tr['frame_count'])
                idx = np.minimum(np.arange(n), len(t) - 1)
                T[:, bi], Q[:, bi], S[:, bi] = t[idx], q[idx], s[idx]
    return n, T, Q, S

# ---------- glTF ----------
class GLB:
    def __init__(s):
        s.bin = bytearray(); s.j = {'asset': {'version': '2.0', 'generator': 'u_anims'}, 'buffers': [{}], 'bufferViews': [], 'accessors': []}
    def acc(s, arr, typ, minmax=False):
        arr = np.ascontiguousarray(arr, np.float32)
        while len(s.bin) % 4: s.bin.append(0)
        s.j['bufferViews'].append({'buffer': 0, 'byteOffset': len(s.bin), 'byteLength': arr.nbytes}); s.bin += arr.tobytes()
        a = {'bufferView': len(s.j['bufferViews']) - 1, 'componentType': 5126, 'count': int(arr.shape[0]), 'type': typ}
        if minmax: a['min'] = arr.reshape(arr.shape[0], -1).min(0).tolist(); a['max'] = arr.reshape(arr.shape[0], -1).max(0).tolist()
        s.j['accessors'].append(a); return len(s.j['accessors']) - 1
    def save(s, path):
        while len(s.bin) % 4: s.bin.append(0)
        s.j['buffers'][0]['byteLength'] = len(s.bin)
        js = json.dumps(s.j, separators=(',', ':')).encode()
        while len(js) % 4: js += b' '
        open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(s.bin)) + struct.pack('<II', len(js), 0x4E4F534A)
                               + js + struct.pack('<II', len(s.bin), 0x004E4942) + bytes(s.bin))

def reduce_keys(vals, tol):
    """greedy (mrip.py's): keep frames so linear interpolation stays within tol on every component"""
    n = len(vals)
    if n <= 2: return list(range(n))
    if np.abs(vals - vals[0]).max() <= tol: return [0]
    keys = [0]; s = 0
    while s < n - 1:
        e = s + 1
        while e + 1 < n:
            c = e + 1; t = (np.arange(s, c + 1) - s) / (c - s)
            if np.abs(vals[s] + (vals[c] - vals[s]) * t[:, None] - vals[s:c + 1]).max() > tol: break
            e = c
        keys.append(e); s = e
    return keys

g = GLB()
nodes = []
for i, b in enumerate(bones):
    t, q, s = REST[i]
    n = {'name': b['name'], 'translation': t.tolist(), 'rotation': q.tolist(), 'scale': s.tolist()}
    kids = [k for k in range(NB) if bones[k]['parent'] == i]
    if kids: n['children'] = kids
    nodes.append(n)
g.j['nodes'] = nodes; g.j['scenes'] = [{'nodes': [i for i in range(NB) if bones[i]['parent'] < 0]}]; g.j['scene'] = 0
g.j['animations'] = []
TR, RO = BI['Trans'], BI['Rot']
assert bones[RO]['parent'] == TR

def clip(name, path, strip_xz):
    n, T, Q, S = sample(path)
    # Trans folded into Rot: Rot' = Trans * Rot, Trans at rest
    Rt, Rr = q2m(Q[:, TR]), q2m(Q[:, RO])
    T[:, RO] = T[:, TR] + np.einsum('nij,nj->ni', Rt, T[:, RO] * S[:, TR])
    Q[:, RO] = m2q(Rt @ Rr); S[:, RO] = S[:, RO] * S[:, TR]
    T[:, TR], Q[:, TR], S[:, TR] = REST[TR]
    if strip_xz: T[:, RO, 0] = T[0, RO, 0]; T[:, RO, 2] = T[0, RO, 2]
    for f in range(1, n):
        flip = (Q[f] * Q[f - 1]).sum(-1) < 0; Q[f][flip] *= -1
    times = np.arange(n, dtype=np.float32) / 60.0
    ch, sm = [], []
    for bi in range(NB):
        rt, rq, rs = REST[bi]
        for path_, vals, typ, tol, rest in (('rotation', Q[:, bi], 'VEC4', 0.0015, rq), ('translation', T[:, bi], 'VEC3', 0.01, rt),
                                            ('scale', S[:, bi], 'VEC3', 0.005, rs)):
            if bi != RO and min(np.abs(vals - rest).max(), np.abs(vals + rest).max() if path_ == 'rotation' else 9) < 1e-4: continue
            ks = reduce_keys(vals, tol)
            if len(ks) > 1 and ks[-1] != n - 1: ks.append(n - 1)
            sm.append({'input': g.acc(times[ks], 'SCALAR', True), 'output': g.acc(vals[ks], typ), 'interpolation': 'LINEAR'})
            ch.append({'sampler': len(sm) - 1, 'target': {'node': bi, 'path': path_}})
    g.j['animations'].append({'name': name, 'channels': ch, 'samplers': sm})
    return n - 1

lens, missing = {}, []
for tab, strip in ((LOCO, True), (MOVES, False)):
    for name, src in tab.items():
        kind = next((k for k in (src if isinstance(src, list) else [src]) if k in MOTION), None)
        if not kind: missing.append('%s (%s)' % (name, src)); continue
        lens[name] = clip(name, os.path.join(MDIR, MOTION[kind]), strip and name not in SPEC.get('keep_xz', []))
g.save(out_path)
json.dump(lens, open(os.path.join(os.path.dirname(out_path) or '.', fighter + '-clip-lengths.json'), 'w'), indent=0)
print('%d clips, %.1f MB -> %s' % (len(lens), os.path.getsize(out_path) / 1e6, out_path))
if missing: print('no motion for:', ', '.join(missing))
