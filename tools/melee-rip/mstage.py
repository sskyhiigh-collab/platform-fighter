# Rip a Melee stage's models for the arena maps: py mstage.py <Gr code> <out .glb>   (e.g. NBa models/arena/melee-battlefield.glb)
# Every model in map_head's GObj list is baked at its rest pose (stage animation is left out), one glTF node per joint
# that carries meshes, named g<GObj>_j<joint>, so a map can pick pieces out. Units stay Melee's (the map scales them).
# Textures keep their wrap modes and their UV repeat (TObj repeat / scale); vertex colours come through as COLOR_0.
import sys, struct, io, json
import numpy as np
from PIL import Image
sys.path.insert(0, r'C:/Users/shaya/Documents/little mac wip/tools')
from hsd import Archive
import hsdinspect, xform
import mrip_tex as T
F = r'C:/Users/shaya/Documents/Games/melee/melee ace filesystem/files/'
CODE, OUT = sys.argv[1], sys.argv[2]
a = Archive(open(F + 'Gr%s.dat' % CODE, 'rb').read())
mh = dict(a.roots)['map_head']; NG = struct.unpack_from('>I', a.data, mh + 0xC)[0]; G0 = a.ptr(mh + 8)

def srt(S, R, Tr):
    M = np.eye(4); M[:3, :3] = xform.rot(*R) @ np.diag(S); M[:3, 3] = Tr; return M
WRAP = {0: 33071, 1: 10497, 2: 33648}
CT = {0: ('B', 1), 1: ('b', 1), 2: ('H', 2), 3: ('h', 2), 4: ('f', 4)}
CSZ = {0: 2, 1: 3, 2: 4, 3: 2, 4: 3, 5: 4}
def color(raw, ct):
    if ct == 0: v = int.from_bytes(raw, 'big'); return [((v >> 11) & 31) / 31, ((v >> 5) & 63) / 63, (v & 31) / 31, 1]
    if ct in (1, 2): return [raw[0] / 255, raw[1] / 255, raw[2] / 255, 1]
    if ct == 3: v = int.from_bytes(raw, 'big'); return [((v >> 12) & 15) / 15, ((v >> 8) & 15) / 15, ((v >> 4) & 15) / 15, (v & 15) / 15]
    if ct == 4: v = int.from_bytes(raw, 'big'); return [((v >> 18) & 63) / 63, ((v >> 12) & 63) / 63, ((v >> 6) & 63) / 63, (v & 63) / 63]
    return [raw[0] / 255, raw[1] / 255, raw[2] / 255, raw[3] / 255]
def pick_tex(t):
    best = None
    while t is not None:
        fl = a.u32(t + 0x40)
        if fl & 0xF == 0 and (fl & 0x10): return t
        if fl & 0xF == 0 and best is None: best = t
        t = a.ptr(t + 4)
    return best

texcache = {}; parts = []   # parts: (name, [prim dicts])
for gi in range(NG):
    root = a.ptr(G0 + 0x34 * gi)
    if root is None: continue
    JS = hsdinspect.jobj_walk(a, root, out=[]); OFF = {j['off']: i for i, j in enumerate(JS)}
    PAR = [-1] * len(JS)
    for i, j in enumerate(JS):
        c = a.ptr(j['off'] + 8)
        while c is not None: PAR[OFF[c]] = i; c = a.ptr(c + 0xC)
    W = []
    for i, j in enumerate(JS):
        L = srt(j['S'], j['R'], j['T']); W.append(W[PAR[i]] @ L if PAR[i] >= 0 else L)
    hidden = [False] * len(JS)
    for i, j in enumerate(JS): hidden[i] = bool(j['flags'] & 0x10) or (PAR[i] >= 0 and hidden[PAR[i]])
    for ji, jn in enumerate(JS):
        if hidden[ji]: continue
        prims = []
        for d in hsdinspect.dobjs(a, jn['dobj']):
            m = a.ptr(d + 8)
            if m is None: continue
            t = pick_tex(a.ptr(m + 8)); mat = a.ptr(m + 0xC)
            dif = (np.array(list(a.data[mat + 4:mat + 8])) / 255.0).tolist() if mat else [1, 1, 1, 1]
            if mat: dif[3] = struct.unpack_from('>f', a.data, mat + 0xC)[0]
            rep = (1.0, 1.0)
            if t is not None:
                if t not in texcache: texcache[t] = T.decode_tex(a, t)
                sx, sy = struct.unpack_from('>2f', a.data, t + 0x1C)[:2]; rs, rt = a.data[t + 0x3C], a.data[t + 0x3D]
                rep = (rs / sx if abs(sx) > 1e-6 else rs, rt / sy if abs(sy) > 1e-6 else rt)
            P = []; N = []; U = []; C = []; Tri = []
            p = a.ptr(d + 0xC)
            while p is not None:
                flags, nd = struct.unpack_from('>HH', a.data, p + 0xC)
                attrs = []; q = a.ptr(p + 8)
                while True:
                    at = struct.unpack_from('>IIIIBBH', a.data, q)
                    if at[0] == 0xFF: break
                    attrs.append((at, a.ptr(q + 0x14))); q += 0x18
                el = a.ptr(p + 0x14); rig = ji
                if not flags & 0x3000 and el is not None and el in OFF: rig = OFF[el]
                envs = []
                if flags & 0x2000 and el is not None:
                    k = 0
                    while a.ptr(el + 4 * k) is not None:
                        e = a.ptr(el + 4 * k); ws = []; r = 0
                        while a.ptr(e + 8 * r) is not None:
                            ws.append(OFF.get(a.ptr(e + 8 * r), ji)); r += 1
                        envs.append(ws); k += 1
                dl = a.ptr(p + 0x10); pos = dl; end = dl + nd * 32
                while pos < end:
                    c = a.data[pos]
                    if c == 0: pos += 1; continue
                    prim = c & 0xF8; n = struct.unpack_from('>H', a.data, pos + 1)[0]; pos += 3
                    vs = []
                    for _ in range(n):
                        v = {}
                        for (name, typ, cnt, ctype, frac, _, stride), buf in attrs:
                            if typ == 1:
                                if name in (11, 12): v[name] = color(a.data[pos:pos + CSZ[ctype]], ctype); pos += CSZ[ctype]
                                else: v[name] = a.data[pos]; pos += 1
                            else:
                                idx = a.data[pos] if typ == 2 else struct.unpack_from('>H', a.data, pos)[0]
                                pos += 1 if typ == 2 else 2
                                if name in (11, 12): v[name] = color(a.data[buf + idx * stride:buf + idx * stride + CSZ[ctype]], ctype); continue
                                if name > 13: continue
                                ncomp = {9: 3 if cnt else 2, 10: 3, 13: 2 if cnt else 1}.get(name, 0)
                                fmt, sz = CT[ctype]
                                v[name] = np.array(struct.unpack_from('>%d%s' % (ncomp, fmt), a.data, buf + idx * stride), float) / (1 << frac if ctype != 4 else 1)
                        if envs:
                            ws = envs[v.get(0, 0) // 3]; M = W[ws[0]] if len(ws) == 1 else np.eye(4)
                        else: M = W[rig]
                        pp = (M @ np.append(v[9], 1))[:3]; nn = M[:3, :3] @ v.get(10, np.array([0, 1, 0.]))
                        uv = v.get(13, np.zeros(2)) * rep
                        vs.append((pp, nn, uv, v.get(11, [1, 1, 1, 1])))
                    base = len(P)
                    for pp, nn, uu, cc in vs: P.append(pp); N.append(nn); U.append(uu); C.append(cc)
                    if prim == 0x90: Tri += [(base + k, base + k + 1, base + k + 2) for k in range(0, n - 2, 3)]
                    elif prim == 0x80:
                        for k in range(0, n - 3, 4): Tri += [(base + k, base + k + 1, base + k + 2), (base + k, base + k + 2, base + k + 3)]
                    elif prim == 0x98: Tri += [((base + k, base + k + 1, base + k + 2) if k % 2 == 0 else (base + k + 1, base + k, base + k + 2)) for k in range(n - 2)]
                    elif prim == 0xA0: Tri += [(base, base + k, base + k + 1) for k in range(1, n - 1)]
                p = a.ptr(p + 4)
            if P and Tri:
                N = np.array(N); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
                prims.append(dict(pos=np.array(P, np.float32), nrm=N.astype(np.float32), uv=np.array(U, np.float32), col=np.array(C, np.float32),
                                  tris=np.array(Tri, np.uint32)[:, ::-1].copy(), tex=t, dif=dif,
                                  wrap=(WRAP.get(a.u32(t + 0x34), 10497), WRAP.get(a.u32(t + 0x38), 10497)) if t is not None else None,
                                  cull=a.u32(m + 4)))
        if prims: parts.append(('g%d_j%d' % (gi, ji), prims))

# ---------- glTF ----------
g = T.GLB(); g.j['images'] = []; g.j['textures'] = []; g.j['samplers'] = []; g.j['materials'] = []; g.j['meshes'] = []; nodes = []
imgs = {}; samp = {}
def texidx(t, wrap):
    if t not in imgs:
        b = io.BytesIO(); Image.fromarray(texcache[t]).save(b, 'PNG')
        g.j['images'].append({'mimeType': 'image/png', 'bufferView': g.view(b.getvalue())}); imgs[t] = len(g.j['images']) - 1
    key = (t, wrap)
    if key not in samp:
        if wrap not in [tuple(x) for x in []]: pass
        g.j['samplers'].append({'magFilter': 9729, 'minFilter': 9987, 'wrapS': wrap[0], 'wrapT': wrap[1]})
        g.j['textures'].append({'sampler': len(g.j['samplers']) - 1, 'source': imgs[t]}); samp[key] = len(g.j['textures']) - 1
    return samp[key]
for name, prims in parts:
    ps = []
    for q in prims:
        mt = {'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 1, 'baseColorFactor': [1, 1, 1, 1]}, 'doubleSided': True}
        if q['tex'] is not None:
            mt['pbrMetallicRoughness']['baseColorTexture'] = {'index': texidx(q['tex'], q['wrap'])}
            al = texcache[q['tex']][..., 3]
            if (al < 250).any(): mt['alphaMode'] = 'BLEND' if ((al > 8) & (al < 247)).mean() > 0.05 else 'MASK'
        else:
            mt['pbrMetallicRoughness']['baseColorFactor'] = [float(min(1, max(0, x))) for x in q['dif']]
            if q['dif'][3] < 0.99: mt['alphaMode'] = 'BLEND'
        g.j['materials'].append(mt)
        at = {'POSITION': g.acc(q['pos'], 'VEC3', target=34962, minmax=True), 'NORMAL': g.acc(q['nrm'], 'VEC3', target=34962), 'TEXCOORD_0': g.acc(q['uv'], 'VEC2', target=34962)}
        if (q['col'] < 0.999).any(): at['COLOR_0'] = g.acc(q['col'], 'VEC4', target=34962)
        ps.append({'attributes': at, 'indices': g.acc(q['tris'].reshape(-1), 'SCALAR', 5125, 34963), 'material': len(g.j['materials']) - 1})
    g.j['meshes'].append({'name': name, 'primitives': ps}); nodes.append({'name': name, 'mesh': len(g.j['meshes']) - 1})
    allp = np.concatenate([q['pos'] for q in prims])
    print(name, len(prims), 'prims', sum(len(q['tris']) for q in prims), 'tris', allp.min(0).round(1).tolist(), allp.max(0).round(1).tolist())
nodes.append({'name': 'stage', 'children': list(range(len(nodes)))})
g.j['nodes'] = nodes; g.j['scenes'] = [{'nodes': [len(nodes) - 1]}]; g.j['scene'] = 0
g.save(OUT)
