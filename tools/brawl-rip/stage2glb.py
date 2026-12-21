# A Brawl stage model (MDL0) from a Subspace Emissary pac to a static .glb: every draw call one mesh in world space
# (rigid vertices posed on their bones' bind pose), with its vertex colours (Brawl's baked lighting: COLOR_0), the
# first texture layer of its material (textures from every BRRES in the pac; CI4 / CI8 palettes), the mesh named
# "<bone>|<material>|<object>" so the game can pick parts out.
#   py tools/brawl-rip/stage2glb.py <pac> <model name> <out.glb> [regex: only meshes whose name matches]
import sys, os, io, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import brawlarc as A
from brres import parse_brres
from mdl0 import MDL0
import tex0
from prim2glb import GLB, geometry

def walk(d):
    if d[:4] != b'ARC\0': return [d]
    o = []
    for ty, idx, g, b in A.entries(d): o += walk(b)
    return o

def main(pac, model, out, only=None):
    d = open(pac, 'rb').read()
    if d[:4] != b'ARC\0': d = A.lz(d)
    texs, m = {}, None
    for b in walk(d):
        if b[:4] != b'bres': continue
        try: p = parse_brres(b)
        except Exception: continue
        pals = {n: tex0.palette(b, o) for n, o in p.get('Palettes(NW4R)', {}).items()}
        for n, o in p.get('Textures(NW4R)', {}).items():
            if n not in texs:
                try: texs[n] = tex0.decode(b, o, pals.get(n))
                except Exception as e: print('tex', n, e)
        if model in p.get('3DModels(NW4R)', {}): m = MDL0(b, p['3DModels(NW4R)'][model])
    assert m, model
    rx = re.compile(only) if only else None
    g = GLB(); J = g.j
    J['images'], J['textures'], J['materials'], J['meshes'] = [], [], [], []
    J['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]
    timg, mats, nodes = {}, {}, []
    def texture(n):
        if n not in timg:
            if n not in texs: return None
            buf = io.BytesIO(); Image.fromarray(texs[n], 'RGBA').save(buf, 'PNG')
            J['images'].append({'name': n, 'mimeType': 'image/png', 'bufferView': g.view(buf.getvalue())})
            J['textures'].append({'source': len(J['images']) - 1, 'sampler': 0}); timg[n] = len(J['textures']) - 1
        return timg[n]
    def material(k):
        if k not in mats:
            v = m.mats[k]; base = [n for n in v['textures'] if not re.search(r'(Spc|Spe|Ref|Env|rifrect)', n)] or v['textures']   # (the colour layer: not a specular / reflection one)
            t = texture(base[0]) if base else None
            mt = {'name': v['name'], 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 1}, 'doubleSided': v['cull'] == 0,
                  'extras': {'tex': v['textures']}}
            if t is not None: mt['pbrMetallicRoughness']['baseColorTexture'] = {'index': t}
            if v['xlu']: mt['alphaMode'] = 'BLEND'
            elif v['cull'] == 0: mt['alphaMode'] = 'MASK'
            J['materials'].append(mt); mats[k] = len(J['materials']) - 1
        return mats[k]
    for dr in m.draw:
        bone = m.bones[dr['bone']]['name']
        ob = next(o for o in m.objs if o['index'] == dr['obj'])
        if rx and not rx.search('%s|%s|%s' % (bone, m.mats[dr['mat']]['name'], ob['name'])): continue
        P, N, U, W, T = geometry(m, ob)
        if not len(T): continue
        T = T[:, [0, 2, 1]]   # (GX winds front faces clockwise)
        at = {'POSITION': g.acc(P, 'VEC3', target=34962, minmax=True), 'NORMAL': g.acc(N, 'VEC3', target=34962), 'TEXCOORD_0': g.acc(U, 'VEC2', target=34962)}
        ci = ob['ids'][2]
        if ci >= 0 and m.arr['colors'].get(ci) and m.arr['colors'][ci][1] is not None:
            C = m.arr['colors'][ci][1]; verts, _ = m.decode_obj(ob)
            at['COLOR_0'] = g.acc(np.array([C[v['c0']] if 'c0' in v else (1, 1, 1, 1) for v in verts], np.float32), 'VEC4', target=34962)
        name = '%s|%s|%s' % (bone, m.mats[dr['mat']]['name'], ob['name'])
        J['meshes'].append({'name': name, 'primitives': [{'attributes': at, 'indices': g.acc(T.reshape(-1), 'SCALAR', 5125, 34963), 'material': material(dr['mat'])}]})
        nodes.append({'name': name, 'mesh': len(J['meshes']) - 1})
        print(name, np.round(P.min(0)).astype(int).tolist(), np.round(P.max(0)).astype(int).tolist(), m.mats[dr['mat']]['textures'])
    J['nodes'] = nodes; J['scenes'] = [{'nodes': list(range(len(nodes)))}]; J['scene'] = 0
    g.save(out)

if __name__ == '__main__': main(*sys.argv[1:])
