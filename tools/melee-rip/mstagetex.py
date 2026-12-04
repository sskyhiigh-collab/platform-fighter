# A Melee stage's textures, by name, for the arena maps' blockouts: py mstagetex.py <Gr code> <out .glb>
#   (e.g. NBa models/arena/melee-battlefield-materials.glb)
# One quad per texture (every TObj on every model in map_head), the mesh named after the texture's image in the file
# (GrdBattleGround_CMPR_image -> GrdBattleGround), as Red Mesa's mesa-materials.glb: the map hands each map to the
# materials that name it and maps it in world space.
import sys, struct, io
import numpy as np
from PIL import Image
sys.path.insert(0, r'C:/Users/shaya/Documents/little mac wip/tools')
from hsd import Archive
import hsdinspect
import mrip_tex as T
F = r'C:/Users/shaya/Documents/Games/melee/melee ace filesystem/files/'
CODE, OUT = sys.argv[1], sys.argv[2]
a = Archive(open(F + 'Gr%s.dat' % CODE, 'rb').read())
NAME = {o: n for n, o in a.roots}
mh = dict(a.roots)['map_head']; NG = struct.unpack_from('>I', a.data, mh + 0xC)[0]; G0 = a.ptr(mh + 8)
tex = {}   # name -> rgba
for gi in range(NG):
    root = a.ptr(G0 + 0x34 * gi)
    if root is None: continue
    for j in hsdinspect.jobj_walk(a, root, out=[]):
        for d in hsdinspect.dobjs(a, j['dobj']):
            m = a.ptr(d + 8); t = a.ptr(m + 8) if m is not None else None
            while t is not None:
                img = a.ptr(t + 0x4C); data = a.ptr(img) if img is not None else None
                nm = NAME.get(data, 'tex_%x' % (data or 0))
                nm = nm.split('_')[0] if nm.startswith('Grd') or nm.startswith('Stg') else nm
                if nm not in tex:
                    try: tex[nm] = T.decode_tex(a, t)
                    except Exception as e: print('skip', nm, e)
                t = a.ptr(t + 4)
g = T.GLB(); g.j.update(images=[], textures=[], samplers=[{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}], materials=[], meshes=[])
quad = np.array([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], np.float32); uv = np.array([[0, 1], [1, 1], [1, 0], [0, 0]], np.float32)
nodes = []
for nm, im in sorted(tex.items()):
    b = io.BytesIO(); Image.fromarray(im).save(b, 'PNG')
    g.j['images'].append({'mimeType': 'image/png', 'bufferView': g.view(b.getvalue())}); g.j['textures'].append({'sampler': 0, 'source': len(g.j['images']) - 1})
    mt = {'name': nm, 'pbrMetallicRoughness': {'baseColorTexture': {'index': len(g.j['textures']) - 1}, 'metallicFactor': 0, 'roughnessFactor': 1}}
    if (im[..., 3] < 250).any(): mt['alphaMode'] = 'MASK'
    g.j['materials'].append(mt)
    g.j['meshes'].append({'name': nm, 'primitives': [{'attributes': {'POSITION': g.acc(quad, 'VEC3', target=34962, minmax=True), 'TEXCOORD_0': g.acc(uv, 'VEC2', target=34962)},
                                                      'indices': g.acc(np.array([0, 1, 2, 0, 2, 3], np.uint32), 'SCALAR', 5125, 34963), 'material': len(g.j['materials']) - 1}]})
    nodes.append({'name': nm, 'mesh': len(g.j['meshes']) - 1})
    print(nm, im.shape[1], 'x', im.shape[0], 'mean', im[..., :3].reshape(-1, 3).mean(0).astype(int).tolist())
g.j['nodes'] = nodes; g.j['scenes'] = [{'nodes': list(range(len(nodes)))}]; g.j['scene'] = 0
g.save(OUT)
