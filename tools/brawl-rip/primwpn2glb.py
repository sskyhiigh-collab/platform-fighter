# The Primids' weapons (Brawl, adventure_common.arc ARC entry 22, the Primid pack: WpnPrimBeamsword 97/98,
# WpnPrimBoomerang 99/100, WpnPrimSuperscope 103/104, the Super Scope's shots WpnPrimBeamS 105 / WpnPrimBeamL 107 with
# 106) to one .glb: a root node per weapon (named Beamsword, Boomerang, Superscope, BeamS, BeamL), its meshes rigid in
# its HaveN bone's space (the bone the game puts in the Primid's hand: RHaveN / LHaveN), so the code parents a weapon
# node to the hand bone as is. Textures: the first layer of each material (Env layers dropped); palettes (CI4 / CI8).
# Usage: py tools/brawl-rip/primwpn2glb.py <dump dir> <out.glb>
import sys, os, io
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from brawlarc import entries, lz
from brres import parse_brres
from mdl0 import MDL0
import tex0
from prim2glb import GLB, geometry

WPN = [('Beamsword', 97, 98, 'WpnPrimBeamsword'), ('Boomerang', 99, 100, 'WpnPrimBoomerang'), ('Superscope', 103, 104, 'WpnPrimSuperscope'),
       ('BeamS', 105, 106, 'WpnPrimBeamS'), ('BeamL', 107, 106, 'WpnPrimBeamL')]

def main(dump, out):
    c = lz(open(os.path.join(dump, 'stage/adventure/adventure_common.arc'), 'rb').read())
    E = entries(entries(c)[22][3])
    g = GLB(); J = g.j
    J['images'], J['textures'], J['materials'], J['meshes'] = [], [], [], []
    J['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]
    nodes, roots, timg = [], [], {}
    for name, mi, ti, mname in WPN:
        md, td = E[mi][3], E[ti][3]
        m = MDL0(md, parse_brres(md)['3DModels(NW4R)'][mname])
        tp = parse_brres(td); pals = {n: tex0.palette(td, o) for n, o in tp.get('Palettes(NW4R)', {}).items()}
        texs = {n: tex0.decode(td, o, pals.get(n)) for n, o in tp['Textures(NW4R)'].items()}
        have = next((b for b in m.bones if b['name'].endswith('_HaveN')), m.bones[0])   # (the shots: their TopN)
        inv = np.linalg.inv(have['world'])
        def texture(n):
            if n not in timg:
                buf = io.BytesIO(); Image.fromarray(texs[n], 'RGBA').save(buf, 'PNG')
                J['images'].append({'name': n, 'mimeType': 'image/png', 'bufferView': g.view(buf.getvalue())})
                J['textures'].append({'source': len(J['images']) - 1, 'sampler': 0}); timg[n] = len(J['textures']) - 1
            return timg[n]
        mats = {}
        for k, v in m.mats.items():
            mt = {'name': '%s_%d' % (name, k), 'pbrMetallicRoughness': {'baseColorTexture': {'index': texture(v['textures'][0])}, 'metallicFactor': 0, 'roughnessFactor': 1}, 'doubleSided': v['cull'] == 0}
            if v['xlu']: mt['alphaMode'] = 'BLEND'; mt['extras'] = {'glow': True}   # (the blade, the shots: additive light)
            elif v['cull'] == 0: mt['alphaMode'] = 'MASK'
            J['materials'].append(mt); mats[k] = len(J['materials']) - 1
        kids = []
        for dr in m.draw:
            ob = next(o for o in m.objs if o['index'] == dr['obj'])
            P, N, U, W, T = geometry(m, ob)
            T = T[:, [0, 2, 1]]   # (GX winds front faces clockwise)
            P = (np.c_[P, np.ones(len(P))] @ inv.T)[:, :3].astype(np.float32); N = (N @ inv[:3, :3].T).astype(np.float32)
            at = {'POSITION': g.acc(P, 'VEC3', target=34962, minmax=True), 'NORMAL': g.acc(N, 'VEC3', target=34962), 'TEXCOORD_0': g.acc(U, 'VEC2', target=34962)}
            J['meshes'].append({'name': '%s_%d' % (name, dr['mat']), 'primitives': [{'attributes': at, 'indices': g.acc(T.reshape(-1), 'SCALAR', 5125, 34963), 'material': mats[dr['mat']]}]})
            nodes.append({'name': J['meshes'][-1]['name'], 'mesh': len(J['meshes']) - 1}); kids.append(len(nodes) - 1)
        nodes.append({'name': name, 'children': kids}); roots.append(len(nodes) - 1)
        print(name, len(kids), 'meshes', list(texs))
    J['nodes'] = nodes; J['scenes'] = [{'nodes': roots}]; J['scene'] = 0
    g.save(out)

if __name__ == '__main__': main(*sys.argv[1:])
