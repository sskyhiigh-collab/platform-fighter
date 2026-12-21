# A Star Fox Assault pilot as a skinned glTF: the select-screen model with its own skinning, skeleton and motions, all
# from the disc (USA), nothing guessed. Opens in Blender or three.js; the arena's viewer shows it beside the fighters
# (src/sfa-ref.js).
#   Skinning (NUDC submesh record +0x44: offset of a skin block): block +0x00 the palette, 8 joint numbers (0xFF unused);
#     +0x210 weights (attr: u32 offset, u16 count, type 4 f32, 4 comps) and +0x218 palette slots (type 2 u16, 4 comps),
#     one entry per position. Submeshes with no block (the face parts) are rigid on the head.
#   Skeleton: the parent table in main.dol (mot.skeletons); bind pose = the pack's motion 2, a static T-pose that matches
#     the mesh (joint rotation R = Rz Ry Rx, s16 angles, 0x8000 = 180 degrees; units metres x 32768).
#   Animations: idle (motion 0) and each weapon's standing hold (motion 53 + SFA weapon type; main.dol 0x80085394), every
#     stored sample at the motion's step (game frames per sample).
# Usage: py pilot2glb.py <dump dir> <out.glb> [pilot]
import sys, os, struct, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import mot, nudc, sfa2glb

PILOTS = {'fox': dict(pack=0, tab=0, nud='nud_pack_24.pac', tex='tex_pack_24.nut', nudc=[1, 3], head=7)}
ANIMS = {'idle': 0, 'bind': 2, 'sfaBlaster': 53, 'sfaHoming': 54, 'sfaSniper': 57, 'sfaMachineGun': 59, 'sfaGatling': 67}
ANIMS.update({'m%02d' % i: i for i in range(33, 95)})   # (every weapon motion, to look through: 33 + type moving hold, 53 + type standing, 71 / 89 + type fire)
K = 1 / 32768

def quat(R):
    m = R; t = m[0][0] + m[1][1] + m[2][2]
    if t > 0:
        s = math.sqrt(t + 1) * 2; return [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4]
    i = max(range(3), key=lambda k: m[k][k]); j, k = (i + 1) % 3, (i + 2) % 3
    s = math.sqrt(1 + m[i][i] - m[j][j] - m[k][k]) * 2
    q = [0, 0, 0, 0]; q[i] = s / 4; q[j] = (m[j][i] + m[i][j]) / s; q[k] = (m[k][i] + m[i][k]) / s; q[3] = (m[k][j] - m[j][k]) / s
    return q

def local_trs(row):
    tx, ty, tz, rx, ry, rz = row
    return [tx * K, ty * K, tz * K], quat(mot._rot(rx * mot.A, ry * mot.A, rz * mot.A))

def main(dump, out, pilot='fox'):
    C = PILOTS[pilot]
    T = mot.skeletons(open(dump + '/sys/main.dol', 'rb').read())[C['tab']]
    ms = mot.parse(open('%s/files/mot_pack_%02d_2.mot' % (dump, C['pack']), 'rb').read())
    nj = len(T)

    def skin(bi, sk, d, b, src):
        blk = struct.unpack_from('>I', d, b + 0x80 * sk + 0x44)[0]
        if not blk: return [[C['head'], 0, 0, 0]] * len(src), [[1, 0, 0, 0]] * len(src)
        wo, wn, wt, wc, io, inn, it, ic = struct.unpack_from('>IHBBIHBB', d, b + blk + 0x210)
        assert (wt, wc, it, ic) == (4, 4, 2, 4) and wn == inn, (wt, wc, it, ic, wn, inn)
        pal = d[b + blk:b + blk + 8]; J, W = [], []
        for v in src:
            ix = struct.unpack_from('>4H', d, b + io + 8 * v); w = struct.unpack_from('>4f', d, b + wo + 16 * v)
            J.append([pal[i] if w[n] > 0 else 0 for n, i in enumerate(ix)]); s = sum(w) or 1; W.append([x / s for x in w])
            assert all(pal[i] < nj for n, i in enumerate(ix) if w[n] > 0)
        return J, W

    g, bins, fails = sfa2glb.build(dump + '/files/' + C['nud'], [dump + '/files/' + C['tex']], 1.0, set(C['nudc']), skin=skin)
    bins = bytearray(bins)
    def view(b):
        while len(bins) % 4: bins.append(0)
        g['bufferViews'].append({'buffer': 0, 'byteOffset': len(bins), 'byteLength': len(b)}); bins.extend(b); return len(g['bufferViews']) - 1
    def acc(arr, typ, mm=False):
        a = {'bufferView': view(arr.astype(np.float32).tobytes()), 'componentType': 5126, 'count': len(arr), 'type': typ}
        if mm: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        g['accessors'].append(a); return len(g['accessors']) - 1

    # joints: bind pose locals; inverse bind matrices from its world matrices
    bind = ms[ANIMS['bind']]['base']; j0 = len(g['nodes'])
    for j in range(nj):
        t, q = local_trs(bind[j])
        g['nodes'].append({'name': 'j%02d' % j, 'translation': t, 'rotation': q, 'children': [j0 + c for c in range(nj) if T[c] == j]})
    for n in g['nodes'][j0:]:
        if not n['children']: del n['children']
    P, R = mot.world(bind, T); ibm = []
    for j in range(nj):
        M = np.eye(4); M[:3, :3] = np.array(R[j]); M[:3, 3] = np.array(P[j]) * K
        ibm.append(np.linalg.inv(M).T.ravel())   # (column-major)
    g['skins'] = [{'joints': list(range(j0, j0 + nj)), 'inverseBindMatrices': acc(np.array(ibm), 'MAT4'), 'skeleton': j0 + [j for j in range(nj) if T[j] < 0][0]}]
    for n in g['nodes'][:j0]: n['skin'] = 0
    g['scenes'][0]['nodes'] = list(range(j0)) + [j0 + j for j in range(nj) if T[j] < 0]

    # animations: every sample of each motion (the base pose where a joint has no track)
    g['animations'] = []
    for name, i in ANIMS.items():
        m = ms[i]; n = max(1, len(m['frames'])); step = max(1, m['step'])
        tm = acc(np.arange(n, dtype=np.float32).reshape(-1, 1) * step / 60, 'SCALAR', True)
        tr = [[None] * n for _ in range(nj)]; ro = [[None] * n for _ in range(nj)]
        for k in range(n):
            L = mot.pose(m, k if m['frames'] else None)
            for j in range(nj): tr[j][k], ro[j][k] = local_trs(L[j])
        samplers, channels = [], []
        for j in range(nj):
            for path, vals, typ in (('translation', tr[j], 'VEC3'), ('rotation', ro[j], 'VEC4')):
                samplers.append({'input': tm, 'output': acc(np.array(vals), typ), 'interpolation': 'LINEAR'})
                channels.append({'sampler': len(samplers) - 1, 'target': {'node': j0 + j, 'path': path}})
        g['animations'].append({'name': name, 'samplers': samplers, 'channels': channels, 'extras': {'motion': i}})
    g['buffers'][0]['byteLength'] = len(bins)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    print('wrote', out, sfa2glb.write_glb(out, g, bytes(bins)), 'bytes; joints', nj, 'anims', len(g['animations']), 'fails', fails[:3])

if __name__ == '__main__':
    main(*sys.argv[1:])
