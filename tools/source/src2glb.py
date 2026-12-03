# Source engine model (MDL/VVD/VTX + VTF textures + ANI animations) -> GLB, for the HL2 citizens and gibs.
# Usage: py src2glb.py <out dir>
import struct, math, json, io, re, sys, os
import numpy as np
from PIL import Image
from vpk import all_vpks, find
from mdl import MDL, cstr, I

VS = all_vpks()
def rd(n):
    b = find(VS, n)
    if b is None: raise FileNotFoundError(n)
    return b

# ---------- VTF ----------
def dxt_color(c0, c1, bits, dxt1):
    def u(c): return np.stack([((c >> 11) & 31) * 255 // 31, ((c >> 5) & 63) * 255 // 63, (c & 31) * 255 // 31], -1).astype(np.int32)
    a, b = u(c0), u(c1)
    pal = np.zeros(c0.shape + (4, 4), np.int32); pal[..., 3] = 255
    pal[..., 0, :3] = a; pal[..., 1, :3] = b
    four = (c0 > c1) | (not dxt1)
    p2 = np.where(four[..., None], (2 * a + b) // 3, (a + b) // 2)
    p3 = np.where(four[..., None], (a + 2 * b) // 3, 0)
    pal[..., 2, :3] = p2; pal[..., 3, :3] = p3
    if dxt1: pal[..., 3, 3] = np.where(four, 255, 0)
    idx = np.stack([(bits >> (2 * i)) & 3 for i in range(16)], -1)
    return np.take_along_axis(pal, idx[..., None].repeat(4, -1), axis=-2)   # (...,16,4)
def decode_vtf(b):
    hs = struct.unpack_from('<I', b, 12)[0]
    w, h = struct.unpack_from('<HH', b, 16)
    fmt = struct.unpack_from('<i', b, 52)[0]
    bw, bh = max(1, (w + 3) // 4), max(1, (h + 3) // 4)
    size = {13: bw * bh * 8, 14: bw * bh * 16, 15: bw * bh * 16, 0: w * h * 4, 12: w * h * 4, 16: w * h * 4, 1: w * h * 4, 2: w * h * 3, 3: w * h * 3, 5: w * h}[fmt]
    data = np.frombuffer(b[len(b) - size:], np.uint8)
    if fmt in (13, 14, 15):
        n = bw * bh
        if fmt == 13: blk = data.reshape(n, 8); cb = blk
        else: blk = data.reshape(n, 16); cb = blk[:, 8:]
        c0 = cb[:, 0].astype(np.uint32) | (cb[:, 1].astype(np.uint32) << 8)
        c1 = cb[:, 2].astype(np.uint32) | (cb[:, 3].astype(np.uint32) << 8)
        bits = cb[:, 4].astype(np.uint64) | (cb[:, 5].astype(np.uint64) << 8) | (cb[:, 6].astype(np.uint64) << 16) | (cb[:, 7].astype(np.uint64) << 24)
        px = dxt_color(c0, c1, bits.astype(np.int64), fmt == 13)
        if fmt == 15:
            a0, a1 = blk[:, 0].astype(np.int32), blk[:, 1].astype(np.int32)
            ab = np.zeros(n, np.uint64)
            for i in range(6): ab |= blk[:, 2 + i].astype(np.uint64) << np.uint64(8 * i)
            ai = np.stack([((ab >> np.uint64(3 * i)) & np.uint64(7)).astype(np.int32) for i in range(16)], -1)
            ap = np.zeros((n, 8), np.int32); ap[:, 0] = a0; ap[:, 1] = a1
            big = a0 > a1
            for i in range(2, 8):
                ap[:, i] = np.where(big, ((8 - i) * a0 + (i - 1) * a1) // 7, 0)
            for i in range(2, 6):
                ap[:, i] = np.where(big, ap[:, i], ((6 - i) * a0 + (i - 1) * a1) // 5)
            ap[:, 6] = np.where(big, ap[:, 6], 0); ap[:, 7] = np.where(big, ap[:, 7], 255)
            px[..., 3] = np.take_along_axis(ap, ai, 1)
        elif fmt == 14:
            ab = blk[:, :8]
            al = np.stack([((ab[:, i // 2] >> (4 * (i & 1))) & 15) * 17 for i in range(16)], -1)
            px[..., 3] = al
        img = px.reshape(bh, bw, 4, 4, 4).transpose(0, 2, 1, 3, 4).reshape(bh * 4, bw * 4, 4)[:h, :w]
    elif fmt in (0, 12, 16, 1):
        img = data.reshape(h, w, 4).astype(np.int32)
        if fmt in (12, 16): img = img[..., [2, 1, 0, 3]]
        if fmt == 1: img = img[..., [3, 2, 1, 0]]
        if fmt == 16: img[..., 3] = 255
    elif fmt in (2, 3):
        img = data.reshape(h, w, 3).astype(np.int32)
        if fmt == 3: img = img[..., ::-1]
        img = np.concatenate([img, np.full((h, w, 1), 255)], -1)
    elif fmt == 5:
        g = data.reshape(h, w, 1).astype(np.int32); img = np.concatenate([g, g, g, np.full((h, w, 1), 255)], -1)
    return Image.fromarray(img.astype(np.uint8), 'RGBA')

def material_image(m, tex, maxsize=512):
    for cd in m.cdtex:
        p = 'materials/' + cd.replace('\\', '/') + tex + '.vmt'
        try: vmt = rd(p).decode('latin1')
        except FileNotFoundError: continue
        r = re.search(r'"?\$basetexture"?\s+"?([^"\s]+)"?', vmt, re.I)
        if not r: return None
        try: im = decode_vtf(rd('materials/' + r.group(1).replace('\\', '/') + '.vtf'))
        except FileNotFoundError: return None
        if max(im.size) > maxsize: im = im.resize((maxsize, maxsize * im.size[1] // im.size[0]), Image.LANCZOS)
        return im
    return None

# ---------- geometry ----------
def load_mesh(base):
    m = MDL(rd(base + '.mdl'))
    vvd = rd(base + '.vvd'); vtx = rd(base + '.dx90.vtx')
    nfix, fixs, vstart = I(vvd, 48), I(vvd, 52), I(vvd, 56)
    nv0 = I(vvd, 16)
    raw = np.frombuffer(vvd, np.uint8, offset=vstart)
    def vrec(i0, n): return vvd[vstart + i0 * 48: vstart + (i0 + n) * 48]
    if nfix:
        buf = b''
        for k in range(nfix):
            lod, src, num = struct.unpack_from('<iii', vvd, fixs + k * 12)
            if lod >= 0: buf += vrec(src, num)
    else: buf = vrec(0, nv0)
    nv = len(buf) // 48
    V = np.frombuffer(buf, np.dtype([('w', '<f4', 3), ('b', 'i1', 3), ('nb', 'u1'), ('p', '<f4', 3), ('n', '<f4', 3), ('uv', '<f4', 2)]), nv)
    prims = []   # (material index, vertex index array (triangles))
    d = m.d
    vnb, vbo = I(vtx, 28), I(vtx, 32)
    for bp in range(m.nbody):
        bo = m.bodyidx + bp * 16; nmod, modi = I(d, bo + 4), I(d, bo + 12)
        vb = vbo + bp * 8; vnm, vmo = I(vtx, vb), I(vtx, vb + 4)
        for mi in range(min(1, nmod)):   # the first model of each body part
            mo = bo + modi + mi * 148; nmesh, meshi, vindex = I(d, mo + 72), I(d, mo + 76), I(d, mo + 84)
            vm = vb + vmo + mi * 8; nlod, lodo = I(vtx, vm), I(vtx, vm + 4)
            lo = vm + lodo; nmsh, msho = I(vtx, lo), I(vtx, lo + 4)
            for k in range(nmesh):
                me = mo + meshi + k * 116; mat, vofs = I(d, me), I(d, me + 12)
                xm = lo + msho + k * 9; nsg, sgo = I(vtx, xm), I(vtx, xm + 4)
                tris = []
                for g in range(nsg):
                    sg = xm + sgo + g * 25
                    nvv, vo, ni, io_ = struct.unpack_from('<iiii', vtx, sg)
                    ids = np.frombuffer(vtx, '<u2', ni, sg + io_)
                    orig = np.array([struct.unpack_from('<H', vtx, sg + vo + j * 9 + 4)[0] for j in range(nvv)])
                    tris.append(orig[ids] + vindex // 48 + vofs)
                if tris: prims.append((mat, np.concatenate(tris)))
    return m, V, prims

# ---------- maths ----------
def q_mul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return (aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz)
def euler_q(x, y, z):
    sr, cr = math.sin(x / 2), math.cos(x / 2); sp, cp = math.sin(y / 2), math.cos(y / 2); sy, cy = math.sin(z / 2), math.cos(z / 2)
    return (sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy, cr * cp * cy + sr * sp * sy)
def half(h): return float(np.frombuffer(struct.pack('<H', h), np.float16)[0])

# ---------- animation ----------
def anim_value(b, o, frame, scale):
    k = frame
    while True:
        valid, total = b[o], b[o + 1]
        if total == 0: return 0.0
        if total > k: break
        k -= total; o += (valid + 1) * 2
    if valid > k: v = struct.unpack_from('<h', b, o + (k + 1) * 2)[0]
    else: v = struct.unpack_from('<h', b, o + valid * 2)[0]
    return v * scale
def decode_frame(m, a, frame, ani):
    d = m.d
    if a['secfr']:
        sec = frame // a['secfr']; frame -= sec * a['secfr']
        blk, idx = struct.unpack_from('<ii', d, a['o'] + a['secidx'] + sec * 8)
    else: blk, idx = a['block'], a['index']
    if blk == 0: buf, o = d, a['o'] + idx
    else: buf, o = ani, I(d, m.blockidx + blk * 8) + idx
    out = {}
    while True:
        bone, flags, nxt = struct.unpack_from('<BBh', buf, o)
        B = m.bones[bone]; p0 = o + 4
        if flags & 2:
            x, y, z = struct.unpack_from('<HHH', buf, p0)
            qx, qy, qz = (x - 32768) / 32768.0, (y - 32768) / 32768.0, ((z & 0x7fff) - 16384) / 16384.0
            qw = math.sqrt(max(0, 1 - qx * qx - qy * qy - qz * qz)); qw = -qw if z >> 15 else qw
            q = (qx, qy, qz, qw)
        elif flags & 0x20:
            v = struct.unpack_from('<Q', buf, p0)[0]
            qx, qy, qz = ((v & 0x1fffff) - 1048576) / 1048576.5, (((v >> 21) & 0x1fffff) - 1048576) / 1048576.5, (((v >> 42) & 0x1fffff) - 1048576) / 1048576.5
            qw = math.sqrt(max(0, 1 - qx * qx - qy * qy - qz * qz)); qw = -qw if v >> 63 else qw
            q = (qx, qy, qz, qw)
        elif flags & 8:
            offs = struct.unpack_from('<hhh', buf, p0)
            e = [anim_value(buf, p0 + offs[j], frame, B['rotscale'][j]) if offs[j] > 0 else 0.0 for j in range(3)]
            if not flags & 0x10: e = [e[j] + B['rot'][j] for j in range(3)]
            q = euler_q(*e)
        else: q = (0, 0, 0, 1) if flags & 0x10 else B['quat']
        if flags & 1:
            pp = p0 + (6 if flags & 2 else 0) + (8 if flags & 0x20 else 0)
            p = tuple(half(h) for h in struct.unpack_from('<HHH', buf, pp))
        elif flags & 4:
            pp = p0 + (6 if flags & 8 else 0)
            offs = struct.unpack_from('<hhh', buf, pp)
            p = [anim_value(buf, pp + offs[j], frame, B['posscale'][j]) if offs[j] > 0 else 0.0 for j in range(3)]
            if not flags & 0x10: p = [p[j] + B['pos'][j] for j in range(3)]
        else: p = (0, 0, 0) if flags & 0x10 else B['pos']
        out[bone] = (tuple(p), q)
        if nxt == 0: break
        o += nxt
    return out
def movement_speed(m, a):
    nm, mi = I(m.d, a['o'] + 20), I(m.d, a['o'] + 24)
    if not nm: return 0.0
    o = a['o'] + mi + (nm - 1) * 44
    endf = I(m.d, o); pos = struct.unpack_from('<3f', m.d, o + 32)
    return math.hypot(pos[0], pos[1]) / max(1, a['nf'] - 1) * a['fps'] * 0.0254

# ---------- glTF writer ----------
class GLTF:
    def __init__(s):
        s.j = {'asset': {'version': '2.0', 'generator': 'src2glb'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [], 'buffers': [{}], 'bufferViews': [], 'accessors': []}
        s.bin = bytearray()
    def view(s, data, target=None):
        while len(s.bin) % 4: s.bin += b'\0'
        bv = {'buffer': 0, 'byteOffset': len(s.bin), 'byteLength': len(data)}
        if target: bv['target'] = target
        s.bin += data; s.j['bufferViews'].append(bv); return len(s.j['bufferViews']) - 1
    def acc(s, arr, typ, ctype=5126, target=None, minmax=False, norm=False):
        arr = np.ascontiguousarray(arr)
        a = {'bufferView': s.view(arr.tobytes(), target), 'componentType': ctype, 'count': int(arr.shape[0]), 'type': typ}
        if norm: a['normalized'] = True
        if minmax: a['min'] = [float(x) for x in np.atleast_1d(arr.min(0))]; a['max'] = [float(x) for x in np.atleast_1d(arr.max(0))]
        s.j['accessors'].append(a); return len(s.j['accessors']) - 1
    def image(s, im, png=False):
        b = io.BytesIO()
        if png or im.mode == 'RGBA' and np.asarray(im)[..., 3].min() < 250: im.save(b, 'PNG'); mime = 'image/png'
        else: im.convert('RGB').save(b, 'JPEG', quality=88); mime = 'image/jpeg'
        s.j.setdefault('images', []).append({'bufferView': s.view(b.getvalue()), 'mimeType': mime})
        s.j.setdefault('samplers', [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}])
        s.j.setdefault('textures', []).append({'source': len(s.j['images']) - 1, 'sampler': 0})
        return len(s.j['textures']) - 1
    def save(s, path):
        while len(s.bin) % 4: s.bin += b'\0'
        s.j['buffers'][0]['byteLength'] = len(s.bin)
        js = json.dumps(s.j, separators=(',', ':')).encode()
        while len(js) % 4: js += b' '
        out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(s.bin)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(s.bin), 0x004E4942) + bytes(s.bin)
        open(path, 'wb').write(out); print(path, len(out))

# Source: x forward, y left, z up, inches. glTF here: +z forward, +x left, +y up, metres.
ROOT_Q = (-0.5, 0.5, 0.5, 0.5)   # Source (x fwd, y left, z up) -> (+z fwd, -x left, +y up)
def check_root():
    x, y, z, w = ROOT_Q
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    assert np.allclose(R @ [1, 0, 0], [0, 0, 1]) and np.allclose(R @ [0, 0, 1], [0, 1, 0]), R


def bone_nodes(G, bones, first):
    """Adds the bone nodes (bind pose TRS) under node 0; returns node indices."""
    ids = []
    for i, b in enumerate(bones):
        n = {'name': b['name'], 'translation': list(b['pos']), 'rotation': list(b['quat'])}
        G.j['nodes'].append(n); ids.append(first + i)
    for i, b in enumerate(bones):
        par = G.j['nodes'][b['parent'] + first] if b['parent'] >= 0 else G.j['nodes'][0]
        par.setdefault('children', []).append(first + i)
    return ids

def export_model(base, out, static=False):
    m, V, prims = load_mesh(base)
    G = GLTF()
    G.j['nodes'].append({'name': os.path.basename(base), 'rotation': list(ROOT_Q), 'scale': [0.0254] * 3})
    mats = []
    texs = {}
    for ti, t in enumerate(m.textures):
        im = material_image(m, t, 512 if 'sheet' in t else 256)
        mat = {'name': t, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 0.9}}
        if im is not None:
            mat['pbrMetallicRoughness']['baseColorTexture'] = {'index': G.image(im)}
            if G.j['images'][-1]['mimeType'] == 'image/png': mat['alphaMode'] = 'MASK'; mat['alphaCutoff'] = 0.5; mat['doubleSided'] = True   # leaves, fences
        elif 'eyeball' in t: mat['pbrMetallicRoughness']['baseColorFactor'] = [0.92, 0.9, 0.86, 1]
        elif 'pupil' in t or 'glint' in t: mat['pbrMetallicRoughness']['baseColorFactor'] = [0.1, 0.12, 0.1, 1]
        else: mat['pbrMetallicRoughness']['baseColorFactor'] = [0.45, 0.2, 0.2, 1]
        mats.append(mat)
    G.j['materials'] = mats
    skin = m.skins[0]
    pos = V['p'].astype('<f4'); nrm = V['n'].astype('<f4'); uv = V['uv'].astype('<f4')
    used = np.unique(np.concatenate([p[1] for p in prims]))
    remap = np.full(len(V), -1, np.int64); remap[used] = np.arange(len(used))
    A = {'POSITION': G.acc(pos[used], 'VEC3', target=34962, minmax=True), 'NORMAL': G.acc(nrm[used], 'VEC3', target=34962), 'TEXCOORD_0': G.acc(uv[used], 'VEC2', target=34962)}
    rigged = not static and len(m.bones) > 1
    if rigged:
        jb = np.maximum(V['b'][used].astype(np.int32), 0)
        w = V['w'][used].copy()
        for k in range(3): w[np.arange(len(used)), k] *= (np.arange(3)[k] < V['nb'][used])
        w = w / np.maximum(w.sum(1, keepdims=True), 1e-6)
        A['JOINTS_0'] = G.acc(np.concatenate([jb, np.zeros((len(used), 1), np.int32)], 1).astype('<u2'), 'VEC4', 5123, target=34962)
        A['WEIGHTS_0'] = G.acc(np.concatenate([w, np.zeros((len(used), 1))], 1).astype('<f4'), 'VEC4', target=34962)
    P = []
    for mat, idx in prims:
        P.append({'attributes': A, 'indices': G.acc(remap[np.asarray(idx).reshape(-1, 3)[:, ::-1].ravel()].astype('<u4'), 'SCALAR', 5125, target=34963), 'material': skin[mat] if mat < len(skin) else 0})
    G.j['meshes'] = [{'primitives': P}]
    mesh_node = {'name': 'mesh', 'mesh': 0}
    if rigged:
        first = 1
        ids = bone_nodes(G, m.bones, first)
        ibm = []
        for b in m.bones:
            M = np.eye(4); M[:3, :4] = np.array(b['p2b']).reshape(3, 4); ibm.append(M.T.reshape(-1))
        G.j['skins'] = [{'joints': ids, 'inverseBindMatrices': G.acc(np.array(ibm, '<f4'), 'MAT4'), 'skeleton': first}]
        mesh_node['skin'] = 0
    G.j['nodes'].append(mesh_node); G.j['nodes'][0].setdefault('children', []).append(len(G.j['nodes']) - 1)
    G.save(out)
    return m

def export_anims(base, ani_path, names, out):
    m = MDL(rd(base + '.mdl')); ani = rd(ani_path)
    G = GLTF()
    G.j['nodes'].append({'name': 'citizen_anims', 'rotation': list(ROOT_Q), 'scale': [0.0254] * 3})
    ids = bone_nodes(G, m.bones, 1)
    anims, speeds = [], {}
    for key, nm in names.items():
        a = next(x for x in m.anims if x['name'].lower() == nm.lower())
        nf = a['nf']; T = np.arange(nf, dtype='<f4') / a['fps']
        frames = [decode_frame(m, a, f, ani) for f in range(nf)]
        ch, sm = [], []
        ta = G.acc(T, 'SCALAR', minmax=True)
        for bi, b in enumerate(m.bones):
            ps = np.array([fr.get(bi, (b['pos'], b['quat']))[0] for fr in frames], '<f4')
            qs = np.array([fr.get(bi, (b['pos'], b['quat']))[1] for fr in frames], '<f4')
            for k in range(1, nf):   # keep quaternions continuous
                if np.dot(qs[k], qs[k - 1]) < 0: qs[k] = -qs[k]
            sm.append({'input': ta, 'output': G.acc(qs, 'VEC4'), 'interpolation': 'LINEAR'}); ch.append({'sampler': len(sm) - 1, 'target': {'node': ids[bi], 'path': 'rotation'}})
            sm.append({'input': ta, 'output': G.acc(ps, 'VEC3'), 'interpolation': 'LINEAR'}); ch.append({'sampler': len(sm) - 1, 'target': {'node': ids[bi], 'path': 'translation'}})
        anims.append({'name': key, 'channels': ch, 'samplers': sm})
        speeds[key] = round(movement_speed(m, a), 3)
    G.j['animations'] = anims
    G.j['nodes'][0]['extras'] = {'speeds': speeds}
    G.save(out); print('speeds (m/s)', speeds)

if __name__ == '__main__':
    od = sys.argv[1]
    os.makedirs(od, exist_ok=True)
    for n in ['male_01', 'male_03', 'male_04', 'male_07', 'male_09']:
        export_model('models/humans/group01/' + n, os.path.join(od, 'citizen-' + n.replace('_', '') + '.glb'))
    export_anims('models/humans/male_shared', 'models/humans/male_shared.ani',
                 {'idle': '@idle_subtle', 'walk': 'a_WalkN', 'run': 'a_RunN', 'panic': 'a_run_panicked',
                  'fear': '@Fear_Reaction', 'cower': '@cower', 'wave': '@Wave'}, os.path.join(od, 'citizen-anims.glb'))
    for g in ['hgibs', 'hgibs_rib', 'hgibs_scapula', 'hgibs_spine']:
        export_model('models/gibs/' + g, os.path.join(od, 'gib-' + g.replace('hgibs_', '').replace('hgibs', 'skull') + '.glb'), static=True)
