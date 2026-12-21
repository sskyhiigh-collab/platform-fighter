# Brawl's common items (item/ItmCommonBrres.pac: an ARC of ARCs, one per item, each holding BRRES with the models and
# textures) to one .glb: a root node per model, named after it (e.g. ItmBox01), its meshes in model space as bound
# (geometry()). Textures: the first layer of each material (Env / glow layers dropped); palettes (CI4 / CI8). A translucent
# material whose texture has no alpha gets its brightness as alpha.
# Usage: py tools/brawl-rip/item2glb.py <dump dir> <out.glb> <entry>:<model> [<entry>:<model> ...]
#   e.g. ... models/items/brawl-powerups.glb 7:ItmBox01 49:ItmSmashBall 0:ItmAssist
# (entries: 0 ItmAssist, 7 ItmBox00-02 / ItmCarrierBox00-02, 49 ItmSmashBall; run with no models to list them all)
import sys, os, io
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from brawlarc import entries
from brres import parse_brres
from mdl0 import MDL0
import tex0
from prim2glb import GLB, geometry

def pack(dump, i):
    # every BRRES in item entry i: (models {name: (data, offset)}, textures, palettes)
    E = entries(open(os.path.join(dump, 'item/ItmCommonBrres.pac'), 'rb').read())
    mods, texs, pals = {}, {}, {}
    for f in entries(E[i][3]):
        b = f[3]
        try: p = parse_brres(b)
        except Exception: continue
        for n, o in p.get('3DModels(NW4R)', {}).items(): mods[n] = (b, o)
        for n, o in p.get('Palettes(NW4R)', {}).items(): pals[n] = tex0.palette(b, o)
        for n, o in p.get('Textures(NW4R)', {}).items(): texs[n] = (b, o)
    return mods, {n: tex0.decode(b, o, pals.get(n)) for n, (b, o) in texs.items()}

def main(dump, out, *want):
    g = GLB(); J = g.j
    J['images'], J['textures'], J['materials'], J['meshes'] = [], [], [], []
    J['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]
    nodes, roots, timg = [], [], {}
    for w in want:
        i, name = w.split(':'); mods, texs = pack(dump, int(i))
        md, mo = mods[name]; m = MDL0(md, mo)
        GLW = {0: 33071, 1: 10497, 2: 33648}   # GX wrap -> glTF (clamp, repeat, mirrored repeat)
        def texture(n, lum=False, wrap=(1, 1)):
            key = (i, n, lum, tuple(wrap))
            if key not in timg:
                px = texs[n]
                if lum:   # (a translucent material on a texture with no alpha, e.g. the Assist Trophy's silhouette: its brightness is the alpha, black clear)
                    px = px.copy(); px[..., 3] = px[..., :3].max(-1)
                buf = io.BytesIO(); Image.fromarray(px, 'RGBA').save(buf, 'PNG')
                J['images'].append({'name': n, 'mimeType': 'image/png', 'bufferView': g.view(buf.getvalue())})
                J['samplers'].append({'magFilter': 9729, 'minFilter': 9987, 'wrapS': GLW.get(wrap[0], 10497), 'wrapT': GLW.get(wrap[1], 10497)})
                J['textures'].append({'source': len(J['images']) - 1, 'sampler': len(J['samplers']) - 1}); timg[key] = len(J['textures']) - 1
            return timg[key]
        mats = {}
        for k, v in m.mats.items():
            mt = {'name': '%s_%d' % (name, k), 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 1}, 'doubleSided': v['cull'] == 0}
            tx = [t for t in v['textures'] if t in texs]
            if tx: mt['pbrMetallicRoughness']['baseColorTexture'] = {'index': texture(tx[0], v['xlu'] and texs[tx[0]][..., 3].min() == 255, v['wrap'])}
            if v['xlu']: mt['alphaMode'] = 'BLEND'; mt['extras'] = {'glow': True}
            elif v['cull'] == 0: mt['alphaMode'] = 'MASK'
            J['materials'].append(mt); mats[k] = len(J['materials']) - 1
        kids = []
        for dr in m.draw:
            ob = next(o for o in m.objs if o['index'] == dr['obj'])
            P, N, U, W, T = geometry(m, ob)
            T = T[:, [0, 2, 1]]   # (GX winds front faces clockwise)
            sx, sy, rot, tx_, ty_ = m.mats[dr['mat']]['srt']   # the material's texture SRT, baked into the UVs (e.g. the Super Mushroom's cap: u x2, mirrored)
            if (sx, sy, tx_, ty_) != (1, 1, 0, 0): U = (U * np.float32([sx, sy]) + np.float32([tx_, ty_])).astype(np.float32)
            if rot: print('  (texture rotation not baked:', m.mats[dr['mat']]['name'], rot, ')')
            at = {'POSITION': g.acc(P.astype(np.float32), 'VEC3', target=34962, minmax=True), 'NORMAL': g.acc(N.astype(np.float32), 'VEC3', target=34962), 'TEXCOORD_0': g.acc(U, 'VEC2', target=34962)}
            J['meshes'].append({'name': '%s_%d' % (name, dr['mat']), 'primitives': [{'attributes': at, 'indices': g.acc(T.reshape(-1), 'SCALAR', 5125, 34963), 'material': mats[dr['mat']]}]})
            nodes.append({'name': J['meshes'][-1]['name'], 'mesh': len(J['meshes']) - 1}); kids.append(len(nodes) - 1)
        nodes.append({'name': name, 'children': kids}); roots.append(len(nodes) - 1)
        P0 = np.concatenate([geometry(m, o)[0] for o in m.objs])
        print(name, len(kids), 'meshes', list(texs), 'size', np.round(P0.max(0) - P0.min(0), 2), 'min', np.round(P0.min(0), 2))
    J['nodes'] = nodes; J['scenes'] = [{'nodes': roots}]; J['scene'] = 0
    g.save(out)

if __name__ == '__main__': main(*sys.argv[1:])
