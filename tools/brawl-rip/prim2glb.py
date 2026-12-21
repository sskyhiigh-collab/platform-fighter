# Brawl's Primid (Subspace Emissary enemy) to one .glb: the skinned model EnmPrim with its textures, the face mask
# (WpnPrimFace<NN>) on Attach01N, and every EnmPrim* CHR0 animation as a glTF clip (named without the EnmPrim prefix).
# Source: the user's Brawl dump, stage/adventure/adventure_common.arc (LZ77), ARC entry 22 (the Primid pack), the
# masks in entries 35-54. Readers (brres / mdl0 / chr0 / tex0 / xform) come from the user's Little Mac tools.
# Usage: py tools/brawl-rip/prim2glb.py <dump dir> <out.glb> [face number, default 1]
import sys, os, io, json, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from brawlarc import entries, lz
from brres import parse_brres
from mdl0 import MDL0
from chr0 import CHR0
import tex0
from xform import rot

class GLB:
    def __init__(s): s.bin = bytearray(); s.j = {'asset': {'version': '2.0', 'generator': 'prim2glb'}, 'buffers': [{}], 'bufferViews': [], 'accessors': []}
    def view(s, b, target=None):
        while len(s.bin) % 4: s.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(s.bin), 'byteLength': len(b)}
        if target: v['target'] = target
        s.bin += b; s.j['bufferViews'].append(v); return len(s.j['bufferViews']) - 1
    def acc(s, arr, typ, ctype=5126, target=None, minmax=False):
        arr = np.ascontiguousarray(arr)
        a = {'bufferView': s.view(arr.tobytes(), target), 'componentType': ctype, 'count': int(arr.shape[0]), 'type': typ}
        if minmax: a['min'] = arr.reshape(arr.shape[0], -1).min(0).tolist(); a['max'] = arr.reshape(arr.shape[0], -1).max(0).tolist()
        s.j['accessors'].append(a); return len(s.j['accessors']) - 1
    def save(s, path):
        while len(s.bin) % 4: s.bin.append(0)
        s.j['buffers'][0]['byteLength'] = len(s.bin)
        js = json.dumps(s.j, separators=(',', ':')).encode()
        while len(js) % 4: js += b' '
        out = struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(s.bin)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(s.bin), 0x004E4942) + bytes(s.bin)
        open(path, 'wb').write(out); print('wrote', path, len(out))

def quat(M):   # 3x3 rotation -> [x, y, z, w]
    m = M / np.linalg.norm(M, axis=0)
    t = np.trace(m)
    if t > 0: s = 0.5 / np.sqrt(t + 1); q = [(m[2, 1] - m[1, 2]) * s, (m[0, 2] - m[2, 0]) * s, (m[1, 0] - m[0, 1]) * s, 0.25 / s]
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]: s = 2 * np.sqrt(1 + m[0, 0] - m[1, 1] - m[2, 2]); q = [0.25 * s, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s, (m[2, 1] - m[1, 2]) / s]
    elif m[1, 1] > m[2, 2]: s = 2 * np.sqrt(1 + m[1, 1] - m[0, 0] - m[2, 2]); q = [(m[0, 1] + m[1, 0]) / s, 0.25 * s, (m[1, 2] + m[2, 1]) / s, (m[0, 2] - m[2, 0]) / s]
    else: s = 2 * np.sqrt(1 + m[2, 2] - m[0, 0] - m[1, 1]); q = [(m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, 0.25 * s, (m[1, 0] - m[0, 1]) / s]
    q = np.array(q); return q / np.linalg.norm(q)

def geometry(m, ob):   # as the Little Mac tools' lmmodel.geometry: rigid vertices moved to their bone's bind pose
    verts, tris = m.decode_obj(ob)
    P = m.arr['verts'][ob['ids'][0]][1]; N = m.arr['norms'][ob['ids'][1]][1] if ob['ids'][1] >= 0 else None
    U = m.arr['uvs'][ob['ids'][4]][1] if ob['ids'][4] >= 0 else None
    pos, nrm, uv, wts = [], [], [], []   # (an XY-only position array: z 0)
    for v in verts:
        node = v['node'] if v['node'] is not None and v['node'] >= 0 else ob['node']
        w = m.node_weights(node)
        p = np.append(P[v['pos']], [0.0] * (3 - len(P[v['pos']])) + [1.0]); n = N[v['nrm']] if N is not None and 'nrm' in v else np.array([0, 1., 0])
        if node not in m.mix: W = m.bones[w[0][0]]['world']; p = W @ p; n = W[:3, :3] @ n
        pos.append(p[:3]); nrm.append(n / (np.linalg.norm(n) or 1)); uv.append(U[v['uv0']] if U is not None and 'uv0' in v else (0., 0.)); wts.append(w)
    return np.array(pos, np.float32), np.array(nrm, np.float32), np.array(uv, np.float32), wts, np.array(tris, np.uint32)

def main(dump, out, face=1):
    c = lz(open(os.path.join(dump, 'stage/adventure/adventure_common.arc'), 'rb').read())
    top = entries(c); E = entries(top[22][3])
    md = E[2][3]; m = MDL0(md, parse_brres(md)['3DModels(NW4R)']['EnmPrim'])
    td = E[3][3]; texs = {n: tex0.decode(td, o) for n, o in parse_brres(td)['Textures(NW4R)'].items()}
    fe = entries(top[34 + face][3]); fmd, ftd = fe[0][3], fe[1][3]
    fname = 'WpnPrimFace%02d' % face
    fm = MDL0(fmd, parse_brres(fmd)['3DModels(NW4R)'][fname])
    texs.update({n: tex0.decode(ftd, o) for n, o in parse_brres(ftd)['Textures(NW4R)'].items()})
    g = GLB(); J = g.j
    # bones: nodes with their rest SRT
    nodes = []
    for b in m.bones:
        q = quat(rot(*np.radians(b['R'])))
        nodes.append({'name': b['name'], 'translation': list(map(float, b['T'])), 'rotation': q.tolist(), 'scale': list(map(float, b['S']))})
    for b in m.bones:
        if b['parent'] >= 0: nodes[b['parent']].setdefault('children', []).append(b['index'])
    world = [None] * len(m.bones)
    for b in m.bones:
        L = np.eye(4); L[:3, :3] = rot(*np.radians(b['R'])) @ np.diag(b['S']); L[:3, 3] = b['T']
        world[b['index']] = world[b['parent']] @ L if b['parent'] >= 0 else L
    ibm = np.array([np.linalg.inv(W).T.reshape(16) for W in world], np.float32)
    J['skins'] = [{'joints': list(range(len(m.bones))), 'inverseBindMatrices': g.acc(ibm, 'MAT4'), 'skeleton': 0}]
    # textures and materials (the first texture of each material is its colour; Env / Indirect layers are dropped)
    J['images'], J['textures'], J['materials'], J['samplers'] = [], [], [], [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]
    timg = {}
    def texture(n):
        if n not in timg:
            buf = io.BytesIO(); Image.fromarray(texs[n], 'RGBA').save(buf, 'PNG')
            J['images'].append({'name': n, 'mimeType': 'image/png', 'bufferView': g.view(buf.getvalue())})
            J['textures'].append({'source': len(J['images']) - 1, 'sampler': 0}); timg[n] = len(J['textures']) - 1
        return timg[n]
    def material(md_, xlu):
        mt = {'name': md_['name'], 'pbrMetallicRoughness': {'baseColorTexture': {'index': texture(md_['textures'][0])}, 'metallicFactor': 0, 'roughnessFactor': 1}, 'doubleSided': md_['cull'] == 0}
        if xlu: mt['alphaMode'] = 'BLEND'
        elif md_['cull'] == 0 or 'Kage' in md_['textures'][0]: mt['alphaMode'] = 'MASK'
        if 'EnmPrimEnv' in md_['textures']: mt['extras'] = {'env': True}
        if md_['textures'][0] == 'EnmPrimMune': mt['pbrMetallicRoughness']['baseColorFactor'] = [0.85, 0.07, 0.07, 1]   # (an intensity emblem; Brawl's TEV colours it red)
        J['materials'].append(mt); return len(J['materials']) - 1
    mats = {k: material(v, v['xlu']) for k, v in m.mats.items()}
    J['meshes'] = []
    def mesh(mod, obj, mat, skin_map, name, xf=None):
        P, N, U, W, T = geometry(mod, obj)
        T = T[:, [0, 2, 1]]   # (GX's front faces wind clockwise; glTF's counter-clockwise)
        if xf is not None: P = (np.c_[P, np.ones(len(P))] @ xf.T)[:, :3].astype(np.float32); N = (N @ xf[:3, :3].T).astype(np.float32)
        jw = np.zeros((len(P), 4), np.uint16); ww = np.zeros((len(P), 4), np.float32)
        for i, w in enumerate(W):
            w = sorted(w, key=lambda e: -e[1])[:4]; s = sum(e[1] for e in w) or 1
            if skin_map:
                for k, (bi, x) in enumerate(w): jw[i, k] = skin_map(bi); ww[i, k] = x / s
        at = {'POSITION': g.acc(P, 'VEC3', target=34962, minmax=True), 'NORMAL': g.acc(N, 'VEC3', target=34962), 'TEXCOORD_0': g.acc(U, 'VEC2', target=34962)}
        if skin_map: at['JOINTS_0'] = g.acc(jw, 'VEC4', 5123, 34962); at['WEIGHTS_0'] = g.acc(ww, 'VEC4', target=34962)
        J['meshes'].append({'name': name, 'primitives': [{'attributes': at, 'indices': g.acc(T.reshape(-1), 'SCALAR', 5125, 34963), 'material': mat}]})
        return len(J['meshes']) - 1
    roots = [0]
    for dr in m.draw:
        ob = next(o for o in m.objs if o['index'] == dr['obj'])
        mi = mesh(m, ob, mats[dr['mat']], lambda b: b, '%s_%s' % (m.bones[dr['bone']]['name'], m.mats[dr['mat']]['name']))
        n = {'name': J['meshes'][mi]['name'], 'mesh': mi, 'skin': 0}
        if 'Kagemushi' in m.mats[dr['mat']]['name']: n['extras'] = {'shadowbug': True}   # the shadow-bug body (spawn / death), hidden otherwise
        nodes.append(n); roots.append(len(nodes) - 1)
    # the face mask: rigid on Attach01N (its own bind pose, in the head's space)
    fmats = {k: material(v, v['xlu']) for k, v in fm.mats.items()}
    att = next(b['index'] for b in m.bones if b['name'] == 'Attach01N')
    for dr in fm.draw:
        ob = next(o for o in fm.objs if o['index'] == dr['obj'])
        mi = mesh(fm, ob, fmats[dr['mat']], None, fname, np.linalg.inv(world[att]))   # (its vertices are posed on the head already: into Attach01N's space)
        nodes.append({'name': fname, 'mesh': mi}); nodes[att].setdefault('children', []).append(len(nodes) - 1)
    J['nodes'] = nodes; J['scenes'] = [{'nodes': roots}]; J['scene'] = 0
    # animations: every CHR0 in the pack
    J['animations'] = []
    rest = {b['name']: b for b in m.bones}; idx = {b['name']: b['index'] for b in m.bones}
    for ty, ix, gr, body in E:
        if body[:4] != b'bres': continue
        r = parse_brres(body)
        for an, o in r.get('AnmChr(NW4R)', {}).items():
            if not an.startswith('EnmPrim'): continue
            A = CHR0(body, o); n = A.frames
            t = g.acc(np.arange(n, dtype=np.float32) / 60, 'SCALAR', minmax=True)
            ch, sm = [], []
            for bn, tr in A.bones.items():
                if bn not in idx: continue
                b = rest[bn]
                def comp(k, d):
                    v = tr.get(k)
                    return np.stack([np.asarray(x, float) for x in v], 1) if v else np.tile(np.array(d, float), (n, 1))
                Tv, Rv, Sv = comp('T', b['T']), comp('R', b['R']), comp('S', b['S'])
                Q = np.array([quat(rot(*np.radians(r_))) for r_ in Rv], np.float32)
                for i in range(1, n):   # keep the quaternions on one hemisphere
                    if np.dot(Q[i], Q[i - 1]) < 0: Q[i] = -Q[i]
                for path, arr, typ in (('translation', Tv, 'VEC3'), ('rotation', Q, 'VEC4'), ('scale', Sv, 'VEC3')):
                    if path != 'rotation' and tr.get(path[0].upper()) is None: continue
                    sm.append({'input': t, 'output': g.acc(np.asarray(arr, np.float32), typ), 'interpolation': 'LINEAR'})
                    ch.append({'sampler': len(sm) - 1, 'target': {'node': idx[bn], 'path': path}})
            J['animations'].append({'name': an[len('EnmPrim'):], 'channels': ch, 'samplers': sm, 'extras': {'loop': bool(A.loop), 'frames': n}})
    g.save(out)
    print(len(J['animations']), 'clips:', ' '.join(a['name'] for a in J['animations']))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 1)
