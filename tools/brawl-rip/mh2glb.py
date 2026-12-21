# Brawl's Master Hand (the boss, EnmMasterhand) to one .glb: the skinned model with its textures, every
# EnmMasterhand* CHR0 animation as a glTF clip (named without the prefix; the Tag* clips are Crazy Hand duets, left
# out), and his finger-gun bullet (WpnMasterhandBullet) as a separate root node named Bullet.
# Source: the user's Brawl dump, stage/adventure/900101.pac (Boss Battles' Master Hand stage), ARC 0 -> 1 (the
# enemy pack): 2 = model, 3 = textures, 4-43 = clips, 44 / 45 = the bullet's model / texture.
# Usage: py tools/brawl-rip/mh2glb.py <dump dir> <out.glb>
import sys, os, io
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from brawlarc import entries, lz
from brres import parse_brres
from mdl0 import MDL0
from chr0 import CHR0
import tex0
from xform import rot
from prim2glb import GLB, quat, geometry

def unz(b):
    if b[:4] in (b'ARC\x00', b'bres'): return b
    try: return lz(b)
    except Exception: return b

def main(dump, out):
    top = entries(unz(open(os.path.join(dump, 'stage/adventure/900101.pac'), 'rb').read()))
    E = [unz(e[3]) for e in entries(unz(entries(unz(top[0][3]))[1][3]))]
    m = MDL0(E[2], parse_brres(E[2])['3DModels(NW4R)']['EnmMasterhand'])
    texs = {}
    for k in (3, 45):
        p = parse_brres(E[k]); pals = {n: tex0.palette(E[k], o) for n, o in p.get('Palettes(NW4R)', {}).items()}
        texs.update({n: tex0.decode(E[k], o, pals.get(n)) for n, o in p['Textures(NW4R)'].items()})
    g = GLB(); J = g.j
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
    J['images'], J['textures'], J['materials'], J['samplers'] = [], [], [], [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]
    timg = {}
    def texture(n):
        if n not in timg:
            buf = io.BytesIO(); Image.fromarray(texs[n], 'RGBA').save(buf, 'PNG')
            J['images'].append({'name': n, 'mimeType': 'image/png', 'bufferView': g.view(buf.getvalue())})
            J['textures'].append({'source': len(J['images']) - 1, 'sampler': 0}); timg[n] = len(J['textures']) - 1
        return timg[n]
    def material(md_):
        tx = [t for t in md_['textures'] if t in texs]
        mt = {'name': md_['name'], 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 1}, 'doubleSided': md_['cull'] == 0}
        if tx: mt['pbrMetallicRoughness']['baseColorTexture'] = {'index': texture(tx[0])}
        if md_['xlu']: mt['alphaMode'] = 'BLEND'
        J['materials'].append(mt); return len(J['materials']) - 1
    mats = {k: material(v) for k, v in m.mats.items()}
    J['meshes'] = []
    def mesh(mod, obj, mat, skin, name):
        P, N, U, W, T = geometry(mod, obj)
        T = T[:, [0, 2, 1]]   # (GX's front faces wind clockwise; glTF's counter-clockwise)
        at = {'POSITION': g.acc(P, 'VEC3', target=34962, minmax=True), 'NORMAL': g.acc(N, 'VEC3', target=34962), 'TEXCOORD_0': g.acc(U, 'VEC2', target=34962)}
        if skin:
            jw = np.zeros((len(P), 4), np.uint16); ww = np.zeros((len(P), 4), np.float32)
            for i, w in enumerate(W):
                w = sorted(w, key=lambda e: -e[1])[:4]; s = sum(e[1] for e in w) or 1
                for k, (bi, x) in enumerate(w): jw[i, k] = bi; ww[i, k] = x / s
            at['JOINTS_0'] = g.acc(jw, 'VEC4', 5123, 34962); at['WEIGHTS_0'] = g.acc(ww, 'VEC4', target=34962)
        J['meshes'].append({'name': name, 'primitives': [{'attributes': at, 'indices': g.acc(T.reshape(-1), 'SCALAR', 5125, 34963), 'material': mat}]})
        return len(J['meshes']) - 1
    roots = [0]
    for dr in m.draw:
        ob = next(o for o in m.objs if o['index'] == dr['obj'])
        mi = mesh(m, ob, mats[dr['mat']], True, '%s_%s' % (m.bones[dr['bone']]['name'], m.mats[dr['mat']]['name']))
        nodes.append({'name': J['meshes'][mi]['name'], 'mesh': mi, 'skin': 0}); roots.append(len(nodes) - 1)
    # the bullet: rigid, in its model space, under its own root (Bullet)
    bm = MDL0(E[44], parse_brres(E[44])['3DModels(NW4R)']['WpnMasterhandBullet'])
    bmats = {k: material(v) for k, v in bm.mats.items()}
    kids = []
    for dr in bm.draw:
        ob = next(o for o in bm.objs if o['index'] == dr['obj'])
        mi = mesh(bm, ob, bmats[dr['mat']], False, 'Bullet_%d' % dr['mat'])
        nodes.append({'name': J['meshes'][mi]['name'], 'mesh': mi}); kids.append(len(nodes) - 1)
    nodes.append({'name': 'Bullet', 'children': kids}); roots.append(len(nodes) - 1)
    J['nodes'] = nodes; J['scenes'] = [{'nodes': roots}]; J['scene'] = 0
    # animations
    J['animations'] = []
    rest = {b['name']: b for b in m.bones}; idx = {b['name']: b['index'] for b in m.bones}
    for body in E:
        if body[:4] != b'bres': continue
        for an, o in parse_brres(body).get('AnmChr(NW4R)', {}).items():
            if not an.startswith('EnmMasterhand') or an.startswith('EnmMasterhandTag'): continue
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
                for i in range(1, n):
                    if np.dot(Q[i], Q[i - 1]) < 0: Q[i] = -Q[i]
                for path, arr, typ in (('translation', Tv, 'VEC3'), ('rotation', Q, 'VEC4'), ('scale', Sv, 'VEC3')):
                    if path != 'rotation' and tr.get(path[0].upper()) is None: continue
                    sm.append({'input': t, 'output': g.acc(np.asarray(arr, np.float32), typ), 'interpolation': 'LINEAR'})
                    ch.append({'sampler': len(sm) - 1, 'target': {'node': idx[bn], 'path': path}})
            J['animations'].append({'name': an[len('EnmMasterhand'):], 'channels': ch, 'samplers': sm, 'extras': {'loop': bool(A.loop), 'frames': n}})
    g.save(out)
    P0 = np.concatenate([geometry(m, o)[0] for o in m.objs])
    print('bones', [b['name'] for b in m.bones])
    print('size', np.round(P0.max(0) - P0.min(0), 1), 'min', np.round(P0.min(0), 1), 'textures', list(texs))
    print(len(J['animations']), 'clips:', ' '.join('%s(%d)' % (a['name'], a['extras']['frames']) for a in J['animations']))

if __name__ == '__main__': main(*sys.argv[1:])
