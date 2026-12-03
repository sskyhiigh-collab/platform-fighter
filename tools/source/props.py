# Red Mesa's HL2 props and its texture library -> models/arena/ (static GLBs).
# Usage: py props.py   (reads the GMod-mounted HL2 VPKs; see vpk.py ROOT)
import os, sys, numpy as np
from src2glb import export_model, decode_vtf, rd, GLTF
from PIL import Image
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'models', 'arena')
PROPS = {   # out name: HL2 model
    'oildrum': 'props_c17/oildrum001', 'oildrum-explosive': 'props_c17/oildrum001_explosive', 'crate': 'props_junk/wood_crate001a',
    'barrier': 'props_c17/concrete_barrier001a', 'gaspump': 'props_wasteland/gaspump001a', 'container': 'props_wasteland/cargo_container01',
    'dumpster': 'props_junk/trashdumpster01a', 'fence': 'props_wasteland/wood_fence01a',
    'rock-a': 'props_foliage/rock_coast02a', 'rock-c': 'props_foliage/rock_coast02c', 'rock-e': 'props_foliage/rock_coast02e',
    'tree-dead1': 'props_foliage/tree_dead01', 'tree-dead3': 'props_foliage/tree_dead03',
}
TEX = ['nature/sandfloor009a', 'nature/rockwall015a', 'nature/dirtfloor003a', 'concrete/concretewall001a', 'concrete/concretewall008a',
       'plaster/plasterwall005a', 'wood/woodwall009a', 'metal/metalroof005a', 'metal/metalwall021a']
def texlib(path):
    """One small quad per texture, each with its own material named after the texture (mesa.js takes the maps)."""
    G = GLTF(); G.j['nodes'].append({'name': 'mesa_materials', 'children': []})
    pos = G.acc(np.array([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], '<f4'), 'VEC3', target=34962, minmax=True)
    uv = G.acc(np.array([[0, 1], [1, 1], [1, 0], [0, 0]], '<f4'), 'VEC2', target=34962)
    idx = G.acc(np.array([0, 1, 2, 0, 2, 3], '<u2'), 'SCALAR', 5123, target=34963)
    G.j['materials'], G.j['meshes'] = [], []
    for i, t in enumerate(TEX):
        im = decode_vtf(rd('materials/' + t + '.vtf')).convert('RGB')
        if max(im.size) > 512: im = im.resize((512, 512 * im.size[1] // im.size[0]), Image.LANCZOS)
        G.j['materials'].append({'name': t.split('/')[1], 'pbrMetallicRoughness': {'baseColorTexture': {'index': G.image(im)}, 'metallicFactor': 0, 'roughnessFactor': 1}})
        G.j['meshes'].append({'name': t.split('/')[1], 'primitives': [{'attributes': {'POSITION': pos, 'TEXCOORD_0': uv}, 'indices': idx, 'material': i}]})
        G.j['nodes'].append({'name': t.split('/')[1], 'mesh': i}); G.j['nodes'][0]['children'].append(len(G.j['nodes']) - 1)
    G.save(path)
BLOOD = ['decals/blood%d' % i for i in range(1, 7)] + ['decals/flesh/blood%d' % i for i in range(1, 6)]
def blood(path):
    """HL2's red blood decals (DecalModulate: the ground times 2x the texture), alpha baked in as fading to neutral grey.
    Named blood1..6 (the big splats, $decalscale 0.25) and flesh-blood1..5 (hits, $decalscale 0.1)."""
    G = GLTF(); G.j['nodes'].append({'name': 'blood_decals', 'children': []})
    pos = G.acc(np.array([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], '<f4'), 'VEC3', target=34962, minmax=True)
    uv = G.acc(np.array([[0, 1], [1, 1], [1, 0], [0, 0]], '<f4'), 'VEC2', target=34962)
    idx = G.acc(np.array([0, 1, 2, 0, 2, 3], '<u2'), 'SCALAR', 5123, target=34963)
    G.j['materials'], G.j['meshes'] = [], []
    for i, t in enumerate(BLOOD):
        a = np.asarray(decode_vtf(rd('materials/' + t + '.vtf')).convert('RGBA')).astype(np.float32)
        rgb = 127.5 + (a[..., :3] - 127.5) * (a[..., 3:] / 255)
        name = t.split('/', 1)[1].replace('/', '-')
        G.j['materials'].append({'name': name, 'pbrMetallicRoughness': {'baseColorTexture': {'index': G.image(Image.fromarray(rgb.round().astype(np.uint8)), png=True)}}})
        G.j['meshes'].append({'name': name, 'primitives': [{'attributes': {'POSITION': pos, 'TEXCOORD_0': uv}, 'indices': idx, 'material': i}]})
        G.j['nodes'].append({'name': name, 'mesh': i}); G.j['nodes'][0]['children'].append(len(G.j['nodes']) - 1)
    G.save(path)
if __name__ == '__main__':
    only = sys.argv[1:]
    for k, m in PROPS.items():
        if not only or k in only: export_model('models/' + m, os.path.join(OUT, k + '.glb'), static=True)
    if not only or 'tex' in only: texlib(os.path.join(OUT, 'mesa-materials.glb'))
    if not only or 'blood' in only: blood(os.path.join(OUT, 'blood-decals.glb'))
