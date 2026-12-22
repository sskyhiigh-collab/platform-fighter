# Ultimate fighter model (one costume folder of u_extract.py's output) -> a skinned .glb the game's rig.js loads.
#   py tools/ultimate-rip/u_model.py <fighter> <costume, e.g. 0> <out.glb> [--all-meshes] [--part <article folder>]
# Reads with OpenSmash's pure-Python ssbh.py (fighter_sdk/tools/brawl): model.nusktb (skeleton), model.numshb (meshes,
# rigging), model.numdlb (mesh -> material), model.numatb (materials); textures through u_tex.py.
# - Bones keep Ultimate's names (Trans, Rot, Hip, ...), in the skeleton's order; RIGS.<id> maps them by name.
# - One glTF mesh per Ultimate mesh object, named "<mesh name>.<subindex>", its material named the same.
# - Default visibility: the meshes the fighter's idle (its visibility group, frame 0) shows. Upper-face meshes
#   with no track there show only as the neutral face (FaceN, Openblink) (the idle is <prefix>wait1.nuanmb, e.g. a00wait1). --all-meshes keeps every mesh (hidden ones carry extras.hidden).
# - Materials: plain, for parity with the Melee rips (see "materials and textures" below). Cut-out alpha only on
#   alpha cards (alp_* textures).
import io, json, os, struct, sys
import numpy as np
from PIL import Image

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OS = os.environ.get('OPENSMASH') or os.path.normpath(os.path.join(ROOT, '..', 'OpenSmash'))
sys.path[:0] = [os.path.join(OS, 'ssbu-recomp', 'fighter_sdk', 'tools', 'brawl'), os.path.dirname(os.path.abspath(__file__))]
import ssbh       # noqa: E402
import u_tex      # noqa: E402

fighter, costume, out_path = sys.argv[1], int(sys.argv[2]), sys.argv[3]
ALL = '--all-meshes' in sys.argv
BASE = os.path.join(ROOT, 'work folder (temp files)', 'ultimate', fighter, 'fighter', fighter)
PART = sys.argv[sys.argv.index('--part') + 1] if '--part' in sys.argv else 'body'   # an article's model (crashbomb, rope ...): --part <folder>
MDIR = os.path.join(BASE, 'model', PART, 'c%02d' % costume)
load = lambda n: ssbh.load(os.path.join(MDIR, n))[2]
SK, ME, MD, MT = load('model.nusktb'), load('model.numshb'), load('model.numdlb'), load('model.numatb')

# ---------- skeleton ----------
bones = SK['bone_entries']
NB = len(bones)
names = [b['name'] for b in bones]
bidx = {n: i for i, n in enumerate(names)}
col = lambda raw: np.array(ssbh.mat4_rows(raw), float).T      # row-major, translation in row 4 -> column matrix
LOCAL = [col(m) for m in SK['local']]
WORLD = [col(m) for m in SK['world']]

def quat(R):
    t = np.trace(R)
    if t > 0:
        s = np.sqrt(t + 1) * 2; q = [(R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s, (R[1, 0] - R[0, 1]) / s, s / 4]
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = np.sqrt(1 + R[0, 0] - R[1, 1] - R[2, 2]) * 2; q = [s / 4, (R[0, 1] + R[1, 0]) / s, (R[0, 2] + R[2, 0]) / s, (R[2, 1] - R[1, 2]) / s]
    elif R[1, 1] > R[2, 2]:
        s = np.sqrt(1 + R[1, 1] - R[0, 0] - R[2, 2]) * 2; q = [(R[0, 1] + R[1, 0]) / s, s / 4, (R[1, 2] + R[2, 1]) / s, (R[0, 2] - R[2, 0]) / s]
    else:
        s = np.sqrt(1 + R[2, 2] - R[0, 0] - R[1, 1]) * 2; q = [(R[0, 2] + R[2, 0]) / s, (R[1, 2] + R[2, 1]) / s, s / 4, (R[1, 0] - R[0, 1]) / s]
    q = np.array(q); return (q / np.linalg.norm(q)).tolist()

def trs(M):
    S = np.linalg.norm(M[:3, :3], axis=0)
    return M[:3, 3].tolist(), quat(M[:3, :3] / S), S.tolist()

# ---------- default visibility from the idle's visibility tracks ----------
def idle_visibility():
    mdir = os.path.join(BASE, 'motion', 'body', 'c00')
    hits = sorted(f for f in os.listdir(mdir) if f.endswith('wait1.nuanmb') and len(f) == len('a00wait1.nuanmb')) if os.path.isdir(mdir) else []
    if not hits:   # (animation files carry a category prefix: a00wait1.nuanmb)
        return {}
    p = os.path.join(mdir, hits[0])
    an = ssbh.load(p)[2]
    buf = an['buffer']; vis = {}
    for g in an['groups']:
        if g['type'] != 2:
            continue
        for nd in g['nodes']:
            for t in nd['tracks']:
                # boolean track: frame 0 is the first byte's low bit (one byte per value, or bit-packed from bit 0)
                vis[nd['name']] = bool(buf[t['data_offset']] & 1) if t['data_size'] else True
    return vis
VIS = idle_visibility() if PART == 'body' else {}
# Track names are mesh-group names: "Littlemac_Eye" covers Littlemac_Eye_VIS_O_OBJShape, "Gamemodel" covers
# GamemodelShape. The upper-face pieces (FaceN, Openblink, Blink, Talk, Ouch ...) have no track: the game's
# expression system picks one. With no track the neutral face shows: <name>_FaceN and <name>_Openblink.
NEUTRAL = ('_FaceN', '_Openblink')
def shown_by_default(name):
    if PART != 'body': return True   # (an article: every piece; its own code picks among variants)
    base = name.split('_VIS')[0]
    if base in VIS:
        return VIS[base]
    for t, v in VIS.items():
        if base.startswith(t) and '_VIS' not in name:
            return v
    if '_VIS' not in name: return True   # (the body itself, GamemodelShape, untracked in some idles: Mega Man's)
    return base.endswith(NEUTRAL)

# ---------- meshes ----------
DT = {0: ('<f4', 3), 2: ('u1', 4), 4: ('<f4', 4), 5: ('<f2', 4), 7: ('<f4', 2), 8: ('<f2', 2)}
VB = [bytes(v['data']) for v in ME['vertex_buffers']]
IB = bytes(ME['index_buffer'])
RIG = {(r['mesh_name'], r['subindex']): r for r in ME['rigging']}
MATOF = {(e['mesh_name'], e['subindex']): e['material_label'] for e in MD['entries']}

def attr(o, a):
    dt, n = DT[a['data_type']]
    off = [o['vb0_offset'], o['vb1_offset'], o['vb2_offset'], o['vb3_offset']][a['buffer_index']]
    stride = [o['stride0'], o['stride1'], o['stride2'], o['stride3']][a['buffer_index']]
    raw = np.frombuffer(VB[a['buffer_index']], np.uint8, o['vertex_count'] * stride, off).reshape(-1, stride)
    width = np.dtype(dt).itemsize * n
    v = raw[:, a['buffer_offset']:a['buffer_offset'] + width].copy().view(dt).reshape(-1, n).astype(np.float32)
    return v / 255.0 if dt == 'u1' else v

prims = []
for o in ME['objects']:
    key = (o['name'], o['subindex'])
    shown = shown_by_default(o['name'])
    if not shown and not ALL:
        continue
    A = {}
    for a in o['attributes']:
        A.setdefault((a['usage'], a['name']), attr(o, a))
    P = A[(0, 'Position0')]
    N = next(v for (u, _), v in A.items() if u == 1)[:, :3]
    uvs = [v for (u, n), v in A.items() if u == 4]
    UV = uvs[0] if uvs else np.zeros((len(P), 2), np.float32)
    isz = 4 if o['draw_element_type'] == 1 else 2
    tri = np.frombuffer(IB, '<u4' if isz == 4 else '<u2', o['vertex_index_count'], o['index_buffer_offset']).astype(np.uint32)
    J = np.zeros((len(P), 4), np.uint16); W = np.zeros((len(P), 4), np.float32)
    r = RIG.get(key)
    infl = [[] for _ in range(len(P))]
    if r and r['buffers']:
        for b in r['buffers']:
            bi = bidx[b['bone_name']]
            d = bytes(b['data'])
            for k in range(len(d) // 6):
                vi, w = struct.unpack_from('<Hf', d, k * 6)
                if vi < len(infl):
                    infl[vi].append((w, bi))
    if any(infl):
        for vi, ws in enumerate(infl):
            ws = sorted(ws, reverse=True)[:4]; tot = sum(w for w, _ in ws) or 1
            for k, (w, bi) in enumerate(ws):
                J[vi, k] = bi; W[vi, k] = w / tot
    else:   # single bind: the parent bone, vertices in its space
        pb = bidx.get(o['parent_bone_name'], 0)
        M = WORLD[pb]
        P = (P @ M[:3, :3].T + M[:3, 3]).astype(np.float32)
        N = (N @ M[:3, :3].T).astype(np.float32)
        J[:, 0] = pb; W[:, 0] = 1
    N = N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9)
    uv2 = A.get((4, 'uvSet'))
    prims.append(dict(name='%s.%d' % key, pos=P, nrm=N.astype(np.float32), uv=UV.astype(np.float32), j=J, w=W,
                      tris=tri, mat=MATOF.get(key), hidden=not shown, uv2=None if uv2 is None else uv2.astype(np.float32)))

# ---------- materials and textures ----------
# Visual parity with the Melee roster (the user's call): plain materials, as mrip's: the base colour texture,
# metallic 0, roughness 1; no normal, PRM, subsurface or rim shading. What is baked into the base colour:
#   - Texture1 (param 93), the layer over Texture0 on the second UV set (uvSet, through CustomVector31 = param 326),
#     alpha-blended as SSBH Editor's GetAlbedoColor does: Ultimate's eye iris over the eye white.
#   - CustomVector13 (param 165), the colour multiplier.
def strings(e):
    return {a['param_id']: a['param'][1] for a in e['attributes'] if a['param'][0] == 0xB}
def vectors(e):
    return {a['param_id']: struct.unpack('<4f', a['param'][1][:16]) for a in e['attributes'] if a['param'][0] == 5}
MATS = {e['label']: strings(e) for e in MT['entries']}
VECS = {e['label']: vectors(e) for e in MT['entries']}
imgcache = {}
def image(name):
    if name not in imgcache:
        p = os.path.join(MDIR, name + '.nutexb')
        imgcache[name] = np.asarray(u_tex.load(p)[0].convert('RGBA')) if os.path.exists(p) else None
    return imgcache[name]

def bake_layer(base, layer, q, xf):
    """base colour with the layer drawn over it: each base texel covered by the mesh's triangles (in its first UV set)
    takes the layer at the same point's second UV set, alpha-blended."""
    H, W_ = base.shape[:2]; lh, lw = layer.shape[:2]
    out = base.astype(np.float32).copy()
    u1 = q['uv'] * [W_, H]
    sx, sy, tx, ty = xf
    u2 = np.stack([sx * (q['uv2'][:, 0] - tx), 1 - sy * (1 - q['uv2'][:, 1] - ty)], 1)   # SSBH Editor's TransformUv
    for a, b, c in q['tris'].reshape(-1, 3):
        p0, p1, p2 = u1[a], u1[b], u1[c]
        x0, y0 = np.floor(np.minimum(np.minimum(p0, p1), p2)).astype(int)
        x1, y1 = np.ceil(np.maximum(np.maximum(p0, p1), p2)).astype(int)
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        pt = np.stack([xs + 0.5, ys + 0.5], -1).reshape(-1, 2)
        d = (p1[1] - p2[1]) * (p0[0] - p2[0]) + (p2[0] - p1[0]) * (p0[1] - p2[1])
        if abs(d) < 1e-9:
            continue
        l0 = ((p1[1] - p2[1]) * (pt[:, 0] - p2[0]) + (p2[0] - p1[0]) * (pt[:, 1] - p2[1])) / d
        l1 = ((p2[1] - p0[1]) * (pt[:, 0] - p2[0]) + (p0[0] - p2[0]) * (pt[:, 1] - p2[1])) / d
        l2 = 1 - l0 - l1
        m = (l0 >= -1e-4) & (l1 >= -1e-4) & (l2 >= -1e-4)
        if not m.any():
            continue
        uv = l0[m, None] * u2[a] + l1[m, None] * u2[b] + l2[m, None] * u2[c]
        lx = np.clip((uv[:, 0] % 1) * lw, 0, lw - 1).astype(int); ly = np.clip((uv[:, 1] % 1) * lh, 0, lh - 1).astype(int)
        px = pt[m].astype(int); px[:, 0] %= W_; px[:, 1] %= H
        L = layer[ly, lx].astype(np.float32); al = L[:, 3:4] / 255.0
        out[px[:, 1], px[:, 0], :3] = out[px[:, 1], px[:, 0], :3] * (1 - al) + L[:, :3] * al
    return np.clip(out, 0, 255).astype(np.uint8)

# ---------- glTF ----------
class GLB:
    def __init__(s):
        s.bin = bytearray(); s.j = {'asset': {'version': '2.0', 'generator': 'u_model'}, 'buffers': [{}], 'bufferViews': [], 'accessors': []}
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
        open(path, 'wb').write(out); return len(out)

g = GLB()
nodes = []
for i, b in enumerate(bones):
    t, q, sc = trs(LOCAL[i])
    n = {'name': b['name'], 'translation': t, 'rotation': q, 'scale': sc}
    kids = [k for k in range(NB) if bones[k]['parent'] == i]
    if kids: n['children'] = kids
    nodes.append(n)
roots = [i for i in range(NB) if bones[i]['parent'] < 0]
g.j.update(images=[], textures=[], samplers=[{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}], materials=[], meshes=[])
texidx = {}
def tex(arr, key):
    if key not in texidx:
        b = io.BytesIO(); Image.fromarray(arr).save(b, 'PNG')
        g.j['images'].append({'mimeType': 'image/png', 'bufferView': g.view(b.getvalue())})
        g.j['textures'].append({'sampler': 0, 'source': len(g.j['images']) - 1}); texidx[key] = len(g.j['textures']) - 1
    return texidx[key]

mesh_nodes, missing_tex = [], set()
for q in prims:
    m, v = MATS.get(q['mat'], {}), VECS.get(q['mat'], {})
    mt = {'name': q['name'], 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 1}, 'extras': {'ultMaterial': q['mat']}}
    c, c2 = m.get(92), m.get(93)
    if c:
        a = image(c)
        if a is None: missing_tex.add(c)
        else:
            key = (c, c2, q['name'] if c2 else None)
            if c2 and image(c2) is not None and q['uv2'] is not None:   # the layer, baked per mesh (its own UVs)
                a = bake_layer(a, image(c2), q, v.get(326, (1, 1, 0, 0)))
            mul = v.get(165)
            if mul and any(abs(x - 1) > 1e-3 for x in mul[:3]):
                a = a.copy(); a[..., :3] = np.clip(a[..., :3] * np.array(mul[:3]), 0, 255).astype(np.uint8); key += (mul,)
            # The base colour's alpha is transparency only on alpha cards (alp_*: hair); on skin and cloth it holds
            # shading data: cutting it out removes the skin, and even on an opaque material three.js writes it to the
            # canvas's alpha, so the page shows through him (ghostly in game, see-through on the menu). Only alpha
            # cards keep the channel; everything else is saved RGB.
            card = c.startswith('alp_') and (a[..., 3] < 250).any()
            if not card: a = np.ascontiguousarray(a[..., :3]); key += ('rgb',)
            mt['pbrMetallicRoughness']['baseColorTexture'] = {'index': tex(a, key)}
            if card: mt['alphaMode'] = 'MASK'; mt['alphaCutoff'] = 0.5
    if q['hidden']: mt['extras']['hidden'] = True
    g.j['materials'].append(mt)
    attrs = {'POSITION': g.acc(q['pos'], 'VEC3', target=34962, minmax=True), 'NORMAL': g.acc(q['nrm'], 'VEC3', target=34962),
             'TEXCOORD_0': g.acc(q['uv'], 'VEC2', target=34962), 'JOINTS_0': g.acc(q['j'], 'VEC4', 5123, 34962),
             'WEIGHTS_0': g.acc(q['w'], 'VEC4', target=34962)}
    g.j['meshes'].append({'name': q['name'], 'primitives': [{'attributes': attrs, 'indices': g.acc(q['tris'], 'SCALAR', 5125, 34963), 'material': len(g.j['materials']) - 1}]})
    nodes.append({'name': q['name'], 'mesh': len(g.j['meshes']) - 1, 'skin': 0, **({'extras': {'hidden': True}} if q['hidden'] else {})})
    mesh_nodes.append(len(nodes) - 1)
ibm = np.array([ssbh.mat4_rows(m) for m in SK['inv_world']], np.float32).reshape(NB, 16)   # row-major rows = glTF column-major
g.j['skins'] = [{'joints': list(range(NB)), 'inverseBindMatrices': g.acc(ibm, 'MAT4'), 'skeleton': roots[0]}]
nodes.append({'name': 'armature', 'children': roots + mesh_nodes})
g.j['nodes'] = nodes
g.j['scenes'] = [{'nodes': [len(nodes) - 1]}]; g.j['scene'] = 0
size = g.save(out_path)
allp = np.concatenate([q['pos'] for q in prims if not q['hidden']])
print('%d bones, %d meshes (%d hidden left out), %d textures, %.1f MB -> %s' % (NB, len(prims),
      sum(1 for o in ME['objects'] if not shown_by_default(o['name'])) if not ALL else 0, len(g.j['images']), size / 1e6, out_path))
print('bounds', allp.min(0).round(2), allp.max(0).round(2), '| idle visibility tracks:', len(VIS))
if missing_tex: print('missing textures:', sorted(missing_tex))
