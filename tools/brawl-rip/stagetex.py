# A Brawl stage's textures, by name, for the arena maps' blockouts (as tools/melee-rip/mstagetex.py does for Melee):
#   py tools/brawl-rip/stagetex.py <dump>/stage/adventure <out .glb> <pac> [<pac> ...]
#   (e.g. ... models/arena/brawl-research-materials.glb 140001.pac 140005.pac 280101.pac)
# Every TEX0 in every BRRES of the given Subspace Emissary pacs (enemies', weapons', fighters' and effects' left out),
# one quad per texture, the mesh named after the texture; loadTextures (melee-maps.js) hands each one to the materials
# that name it. Textures over MAXS pixels a side are scaled down (the pack stays small; the maps tile them anyway).
import sys, os, io, re, json
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import brawlarc as A
from brres import parse_brres
import tex0
from prim2glb import GLB

MAXS = 256
SKIP = re.compile(r'^(Enm|Wpn|Fit|Samus|eff|Itm|Adv(Rebirth|Gdt(Item|Yaji)))')
D, OUT, PACS = sys.argv[1], sys.argv[2], sys.argv[3:]

def walk(d):
    if d[:4] != b'ARC\0': return [d]
    o = []
    for ty, idx, g, b in A.entries(d): o += walk(b)
    return o

tex = {}
for f in PACS:
    d = open(os.path.join(D, f), 'rb').read()
    if d[:4] != b'ARC\0': d = A.lz(d)
    for b in walk(d):
        if b[:4] != b'bres': continue
        try: T = parse_brres(b).get('Textures(NW4R)', {})
        except Exception: continue
        for n, o in T.items():
            if n in tex or SKIP.match(n): continue
            try: img = tex0.decode(b, o)
            except Exception as e: print('skip', n, e); continue
            im = Image.fromarray(img, 'RGBA')
            if max(im.size) > MAXS: k = MAXS / max(im.size); im = im.resize((max(1, round(im.size[0] * k)), max(1, round(im.size[1] * k))), Image.LANCZOS)
            tex[n] = im
print(len(tex), 'textures')

g = GLB(); J = g.j
J.update({'images': [], 'textures': [], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}], 'materials': [], 'meshes': [], 'nodes': [], 'scenes': [{'nodes': []}], 'scene': 0})
P = g.acc(np.array([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], np.float32), 'VEC3', target=34962, minmax=True)
U = g.acc(np.array([[0, 1], [1, 1], [1, 0], [0, 0]], np.float32), 'VEC2', target=34962)
I = g.acc(np.array([0, 1, 2, 0, 2, 3], np.uint16), 'SCALAR', 5123, 34963)
for i, (n, im) in enumerate(sorted(tex.items())):
    buf = io.BytesIO(); im.save(buf, 'PNG')
    J['images'].append({'name': n, 'mimeType': 'image/png', 'bufferView': g.view(buf.getvalue())})
    J['textures'].append({'source': i, 'sampler': 0})
    J['materials'].append({'name': n, 'pbrMetallicRoughness': {'baseColorTexture': {'index': i}, 'metallicFactor': 0, 'roughnessFactor': 1}})
    J['meshes'].append({'name': n, 'primitives': [{'attributes': {'POSITION': P, 'TEXCOORD_0': U}, 'indices': I, 'material': i}]})
    J['nodes'].append({'name': n, 'mesh': i, 'translation': [i * 1.1, 0, 0]}); J['scenes'][0]['nodes'].append(i)
g.save(OUT)
if '-list' in os.environ.get('STAGETEX', ''): print(' '.join(sorted(tex)))
