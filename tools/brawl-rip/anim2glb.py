# A Brawl model with its own animations to one .glb, for the game to play as Brawl does (src/arena/brawl-bg.js).
# Made for Final Destination's space backdrop (STGFINAL.PAC: StgFinal00space), which the old static rip
# (stage2glb.py) drew with every one of its scenes shown at once, at rest: overlapping shells, holes, no motion.
#   py tools/brawl-rip/anim2glb.py <pac> <model name> <out.glb>
# What goes in:
#   - the skeleton (one node per bone, rest SRT; extras: vis = the bone's own "visible" flag 0x100, bb = its billboard
#     mode, MDL0 bone +0x18) and every draw as a skinned mesh (rigid vertices: one joint each), named
#     "<draw bone>|<material>|<object>"; extras: bone = the draw's visibility bone. COLOR_0 (Brawl's vertex colours,
#     alpha too), TEXCOORD_0 / _1.
#   - materials: layer 0's texture with its wrap modes (a sampler each), cull mode (0 none: double-sided, 1 front:
#     extras.cull 1), translucency; extras: srt (each layer's static texture SRT), layers (each layer's texture index,
#     wrap, uv set) so the player can draw a second layer.
#   - the animations of the same name in the same BRRES, as scene extras "anim" (Brawl's own keyframes, not sampled):
#       frames, loop
#       chr: bone -> {T, R, S: [x, y, z]}: each a number (fixed), {h: [f, v, tangent, ...]} (Hermite, CHR0 formats
#            1-3) or {l: [f, v, ...]} (a baked track, formats 4-6, cut to linear keys); R in degrees (XYZ, Rz Ry Rx)
#       vis: bone -> [f, on, f, on, ...] (VIS0: where it changes)
#       clr: material -> [{t: target (0-1 mat colour 0/1, 2-3 ambient 0/1, 4-6 TEV C0-C2, 7-10 konst K0-K3), mask:
#            the bits kept from the material's own value, c: [r, g, b, a] tracks (0-1)}] (CLR0)
#       scn: the scene file's (AnmScn of the given name, or the BRRES's only one): lightSets [{amb, lights}], amb
#            {name: [r, g, b, a] tracks}, lights {name: {type 0 point / 1 directional / 2 spot, start, end, c}}, fogs
#            [{type (GX), start, end, color}], camera {pos}
#   - each material's GX setup (extras.gx): its TEV stages (tref, colour / alpha combiners, konst selections), swap
#     tables, TEV colour and konst registers, light channels (material / ambient colours, control words), texgens,
#     alpha compare, blend mode, light set and fog set; NORMAL on the meshes for its lit channels.
#       srt: material -> [layer: {su, sv, r, tu, tv}] (SRT0, I12 keys, each as chr's)
import sys, os, io, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import brawlarc as A
from brres import parse_brres, u16, u32, i32, group, name_at
from mdl0 import MDL0
import tex0
from xform import rot
from prim2glb import GLB, quat

def f32(d, o): return struct.unpack_from('>f', d, o)[0]
def walk(d):
    if d[:4] != b'ARC\0': return [d]
    o = []
    for ty, idx, g, b in A.entries(d): o += walk(b)
    return o
R5 = lambda x: round(float(x), 5)

# ---- keyframes ----
def lin_keys(a, tol):   # a baked per-frame track -> {l: [f, v, ...]}: linear keys within tol (or a number)
    a = np.asarray(a, float); n = len(a)
    if n == 0: return 0
    if np.ptp(a) <= tol: return R5(a[0])
    def ok(i, j):
        lin = a[i] + (a[j] - a[i]) * np.arange(j - i + 1) / (j - i)
        return np.max(np.abs(a[i:j + 1] - lin)) <= tol
    keys, i = [0], 0
    while i < n - 1:
        step = 1
        while i + step * 2 < n and ok(i, i + step * 2): step *= 2
        lo, hi = i + step, min(n - 1, i + step * 2)
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if ok(i, mid): lo = mid
            else: hi = mid - 1
        keys.append(lo); i = lo
    out = []
    for k in keys: out += [k, R5(a[k])]
    return {'l': out}

def herm(keys):
    out = []
    for f, v, t in keys: out += [R5(f), R5(v), R5(t)]
    return {'h': out}

def chr_track(d, p, fmt, n, tol):   # CHR0's formats (as chr0.read_track), kept as keys
    if fmt == 1:
        k_, step, base, keys = u16(d, p), f32(d, p + 8), f32(d, p + 12), []
        for k in range(k_):
            v = u32(d, p + 16 + 4 * k); tan = v & 0xFFF
            if tan & 0x800: tan -= 0x1000
            keys.append((v >> 24, base + step * (v >> 12 & 0xFFF), tan / 32.0))
        return herm(keys)
    if fmt == 2:
        k_, step, base, keys = u16(d, p), f32(d, p + 8), f32(d, p + 12), []
        for k in range(k_):
            fr, val, tan = struct.unpack_from('>HHh', d, p + 16 + 6 * k); keys.append((fr / 32.0, base + step * val, tan / 256.0))
        return herm(keys)
    if fmt == 3: return herm([struct.unpack_from('>3f', d, p + 8 + 12 * k) for k in range(u16(d, p))])
    if fmt == 4: step, base = f32(d, p), f32(d, p + 4); return lin_keys([base + step * d[p + 8 + k] for k in range(n)], tol)
    if fmt == 5: step, base = f32(d, p), f32(d, p + 4); return lin_keys([base + step * u16(d, p + 8 + 2 * k) for k in range(n)], tol)
    if fmt == 6: return lin_keys(struct.unpack_from('>%df' % n, d, p), tol)
    raise Exception('chr track format %d' % fmt)

def read_chr(d, o):
    n, loop, out = u16(d, o + 0x1C), u32(d, o + 0x20), {}
    for bn, e in group(d, o + i32(d, o + 0x10)):
        code, p, tr = u32(d, e + 4), e + 8, {}
        for kind, has, fmtsh, fixsh, iso, tol in (('S', 22, 25, 13, 4, 1e-4), ('R', 23, 27, 16, 5, 0.02), ('T', 24, 30, 19, 6, 0.05)):
            if not code >> has & 1: continue
            fmt = code >> fmtsh & (7 if kind == 'R' else 3)
            comps = []
            for c in range(1 if code >> iso & 1 else 3):
                comps.append(R5(f32(d, p)) if code >> (fixsh + c) & 1 else chr_track(d, e + u32(d, p), fmt, n, tol)); p += 4
            tr[kind] = comps * 3 if len(comps) == 1 else comps
        if tr: out[bn] = tr
    return n, loop, out

def read_vis(d, o):
    n, out = u16(d, o + 0x1C), {}
    for bn, e in group(d, o + i32(d, o + 0x10)):
        fl = u32(d, e + 4)
        if fl & 2: out[bn] = [0, fl & 1]; continue
        ch, last = [], None
        for f in range(n):
            on = u32(d, e + 8 + 4 * (f // 32)) >> (31 - f % 32) & 1
            if on != last: ch += [f, on]; last = on
        out[bn] = ch
    return out

def rgba_tracks(d, q, n):   # n RGBA8 values -> 4 tracks (0-1)
    a = np.frombuffer(d[q:q + 4 * n], np.uint8).reshape(n, 4) / 255.0
    return [lin_keys(a[:, c], 0.5 / 255) for c in range(4)]
def read_clr(d, o):
    n, out = u16(d, o + 0x1C), {}
    for mn, e in group(d, o + i32(d, o + 0x10)):
        fl, p, L = u32(d, e + 4), e + 8, []
        for t in range(11):
            if not fl >> (2 * t) & 1: continue
            const = fl >> (2 * t + 1) & 1; mask = u32(d, p); p += 4   # (the mask: bits kept from the material's own value)
            c = [R5(d[p + k] / 255) for k in range(4)] if const else rgba_tracks(d, p + i32(d, p), n)
            p += 4; L.append({'t': t, 'mask': mask, 'c': c})
        out[mn] = L
    return out

# ---- the scene file (SCN0): light sets, ambient lights, lights, fogs, the camera ----
def read_scn(d, o):
    n, out = u16(d, o + 0x30) + 1, {'lightSets': [], 'amb': {}, 'lights': {}, 'fogs': [], 'camera': None}
    def col(p, fixed):   # an RGBA8 value, or (animated) the offset from p to n of them
        return [R5(d[p + k] / 255) for k in range(4)] if fixed else rgba_tracks(d, p + i32(d, p), n)
    for fn, fo in group(d, o + i32(d, o + 0x10)):
        for nm, e in group(d, fo):
            if fn == 'LightSet(NW4R)':
                k = d[e + 0x1A]
                out['lightSets'].append({'name': nm, 'amb': name_at(d, e + i32(d, e + 0x14)) if i32(d, e + 0x14) else None,
                                         'lights': [name_at(d, e + 0x1C + i32(d, e + 0x1C + 4 * j)) for j in range(k)]})
            elif fn == 'AmbLights(NW4R)':
                fl = d[e + 0x14 + 3]; out['amb'][nm] = col(e + 0x18, fl & 0x80)
            elif fn == 'Lights(NW4R)':
                fx, us = u16(d, e + 0x1C), u16(d, e + 0x1E)
                v3 = lambda p, bits: [R5(f32(d, p + 4 * k)) if fx & bits[k] else None for k in range(3)]
                out['lights'][nm] = {'type': us & 3, 'start': v3(e + 0x24, (8, 0x10, 0x20)), 'end': v3(e + 0x34, (0x100, 0x200, 0x400)), 'c': col(e + 0x30, fx & 0x40)}
            elif fn == 'Fogs(NW4R)':
                out['fogs'].append({'name': nm, 'type': u32(d, e + 0x18), 'start': R5(f32(d, e + 0x1C)), 'end': R5(f32(d, e + 0x20)), 'color': [R5(d[e + 0x24 + k] / 255) for k in range(4)]})
            elif fn == 'Cameras(NW4R)' and out['camera'] is None:
                out['camera'] = {'pos': [R5(f32(d, e + 0x20 + 4 * k)) for k in range(3)]}
    for L in out['lights'].values():
        if None in L['start'] + L['end']: print('  (a light with an animated position, kept at 0:', L, ')')
        L['start'] = [x or 0 for x in L['start']]; L['end'] = [x or 0 for x in L['end']]
    return out

# ---- a material's GX setup: its display list's BP / XF writes and its shader's ----
def bp_regs(d, p, n):
    R, mask = {}, 0xFFFFFF
    end = p + n
    while p < end:
        c = d[p]
        if c == 0x61:
            reg, v = d[p + 1], int.from_bytes(d[p + 2:p + 5], 'big')
            if reg == 0xFE: mask = v
            else:
                prev = R[reg][-1] if R.get(reg) else 0; R.setdefault(reg, []).append(v if mask == 0xFFFFFF else (prev & ~mask) | (v & mask)); mask = 0xFFFFFF
            p += 5
        elif c == 0x10:
            k, a = u16(d, p + 1), u16(d, p + 3)
            for j in range(k + 1): R['xf%x' % (a + j)] = [u32(d, p + 5 + 4 * j)]
            p += 5 + 4 * (k + 1)
        else: p += 1
    return R
def s11(v): v &= 0x7FF; return (v - 0x800 if v & 0x400 else v) / 255.0
def gx_of(d, e):
    dl = bp_regs(d, e + u32(d, e + 0x38), 0x180)
    sh = e + i32(d, e + 0x28); S = bp_regs(d, sh + 0x20, 0x1E0)
    nst = d[e + 0x16]
    last = lambda R, k, dv=0: R[k][-1] if k in R else dv
    ksel = [last(S, 0xF6 + i) for i in range(8)]
    swap = [[ksel[2 * i] & 3, ksel[2 * i] >> 2 & 3, ksel[2 * i + 1] & 3, ksel[2 * i + 1] >> 2 & 3] for i in range(4)]
    stages = []
    for i in range(nst):
        tr = last(S, 0x28 + i // 2) >> (12 * (i % 2)) & 0xFFF
        cc, ac = last(S, 0xC0 + 2 * i), last(S, 0xC1 + 2 * i)
        ks = ksel[i // 2] >> (4 + 10 * (i % 2))
        stages.append({'map': tr & 7, 'coord': tr >> 3 & 7, 'tex': tr >> 6 & 1, 'chan': tr >> 7 & 7,
                       'c': [cc >> 12 & 15, cc >> 8 & 15, cc >> 4 & 15, cc & 15, cc >> 16 & 3, cc >> 18 & 1, cc >> 19 & 1, cc >> 20 & 3, cc >> 22 & 3],
                       'a': [ac >> 13 & 7, ac >> 10 & 7, ac >> 7 & 7, ac >> 4 & 7, ac >> 16 & 3, ac >> 18 & 1, ac >> 19 & 1, ac >> 20 & 3, ac >> 22 & 3, ac & 3, ac >> 2 & 3],
                       'kc': ks & 31, 'ka': ks >> 5 & 31})
    regs, kon = [[0, 0, 0, 0] for _ in range(4)], [[0, 0, 0, 0] for _ in range(4)]
    for r_ in range(4):
        for v in dl.get(0xE0 + 2 * r_, []):
            (kon if v >> 23 & 1 else regs)[r_][0] = (v & 0xFF) / 255 if v >> 23 & 1 else s11(v)
            (kon if v >> 23 & 1 else regs)[r_][3] = (v >> 12 & 0xFF) / 255 if v >> 23 & 1 else s11(v >> 12)
        for v in dl.get(0xE1 + 2 * r_, []):
            (kon if v >> 23 & 1 else regs)[r_][2] = (v & 0xFF) / 255 if v >> 23 & 1 else s11(v)
            (kon if v >> 23 & 1 else regs)[r_][1] = (v >> 12 & 0xFF) / 255 if v >> 23 & 1 else s11(v >> 12)
    # (the DL writes each register's colour form, then its konst form: E0-E7 with bit 23 set; the colour form is
    # written more than once on hardware, the values kept are the last of each)
    chans = []
    for c in range(d[e + 0x15]):
        q = e + 0x3EC + 0x14 * c
        chans.append({'mat': [d[q + 4 + k] / 255 for k in range(4)], 'amb': [d[q + 8 + k] / 255 for k in range(4)], 'cc': u32(d, q + 12), 'ac': u32(d, q + 16)})
    gens = [last(dl, 'xf%x' % (0x1040 + i), 0x5280) for i in range(d[e + 0x14])]
    gens = [{'src': g >> 7 & 31, 'proj': g >> 1 & 1, 'type': g >> 4 & 7} for g in gens]
    ac, bm = last(dl, 0xF3, 0x3F0000), last(dl, 0x41, 0)
    return {'stages': stages, 'swap': swap, 'regs': [[R5(x) for x in r_] for r_ in regs], 'kon': [[R5(x) for x in k] for k in kon], 'chans': chans, 'gens': gens,
            'acmp': [ac >> 16 & 7, ac & 0xFF, ac >> 19 & 7, ac >> 8 & 0xFF, ac >> 22 & 3],
            'blend': {'on': bm & 1, 'dst': bm >> 5 & 7, 'src': bm >> 8 & 7, 'sub': bm >> 11 & 1},
            'lset': d[e + 0x1D] if d[e + 0x1D] != 0xFF else -1, 'fog': d[e + 0x1E] if d[e + 0x1E] != 0xFF else -1}

def read_srt(d, o):
    out = {}
    for mn, e in group(d, o + i32(d, o + 0x10)):
        tf, p, layers = u32(d, e + 4), e + 0xC, []
        for L in range(8):
            if not tf >> L & 1: continue
            t = e + i32(d, p); p += 4
            code, q = u32(d, t), t + 4
            def val(fixbit):
                nonlocal q
                if code >> fixbit & 1: v = R5(f32(d, q))
                else: k0 = q + i32(d, q); v = herm([struct.unpack_from('>3f', d, k0 + 8 + 12 * k) for k in range(u16(d, k0))])
                q += 4; return v
            E = {'layer': L}
            if code >> 1 & 1: E['su'] = E['sv'] = 1
            else:
                E['su'] = val(5); E['sv'] = E['su'] if code >> 4 & 1 else val(6)
            E['r'] = 0 if code >> 2 & 1 else val(7)
            if code >> 3 & 1: E['tu'] = E['tv'] = 0
            else: E['tu'] = val(8); E['tv'] = val(9)
            layers.append(E)
        out[mn] = layers
    return out

# ---- the model ----
WRAP = {0: 33071, 1: 10497, 2: 33648}
def layers_of(d, m_off):
    ntex, toff, L = u32(d, m_off + 0x2C), i32(d, m_off + 0x30), []
    for t in range(ntex):
        tr = m_off + toff + 0x34 * t
        name = d[tr + i32(d, tr): d.index(b'\0', tr + i32(d, tr))].decode('latin1')
        srt = [R5(f32(d, m_off + 0x1AC + 0x14 * t + 4 * k)) for k in range(5)]
        L.append({'tex': name, 'wrap': [u32(d, tr + 0x18), u32(d, tr + 0x1C)], 'srt': srt})
    return L

def main(pac, model, out):
    d = open(pac, 'rb').read()
    if d[:4] != b'ARC\0': d = A.lz(d)
    texs, b = {}, None
    for x in walk(d):
        if x[:4] != b'bres': continue
        try: p = parse_brres(x)
        except Exception: continue
        pals = {n: tex0.palette(x, o) for n, o in p.get('Palettes(NW4R)', {}).items()}
        for n, o in p.get('Textures(NW4R)', {}).items():
            if n not in texs: texs[n] = tex0.decode(x, o, pals.get(n))
        if model in p.get('3DModels(NW4R)', {}): b, r = x, p
    assert b, model
    m = MDL0(b, r['3DModels(NW4R)'][model])
    g = GLB(); J = g.j; J['asset']['generator'] = 'anim2glb'
    # skeleton
    nodes, world = [], [None] * len(m.bones)
    for bn in m.bones:
        nodes.append({'name': bn['name'], 'translation': list(map(float, bn['T'])), 'rotation': quat(rot(*np.radians(bn['R']))).tolist(), 'scale': list(map(float, bn['S'])),
                      'extras': {'vis': bool(bn['flags'] & 0x100), 'bb': u32(b, bn['off'] + 0x18)}})
        L = np.eye(4); L[:3, :3] = rot(*np.radians(bn['R'])) @ np.diag(bn['S']); L[:3, 3] = bn['T']
        world[bn['index']] = world[bn['parent']] @ L if bn['parent'] >= 0 else L
    for bn in m.bones:
        if bn['parent'] >= 0: nodes[bn['parent']].setdefault('children', []).append(bn['index'])
    ibm = np.array([np.linalg.inv(W).T.reshape(16) for W in world], np.float32)
    J['skins'] = [{'joints': list(range(len(m.bones))), 'inverseBindMatrices': g.acc(ibm, 'MAT4'), 'skeleton': 0}]
    # textures, a sampler per wrap pair
    J['images'], J['textures'], J['samplers'], J['materials'], J['meshes'] = [], [], [], [], []
    img, smp, txi = {}, {}, {}
    def texture(n, w):
        k = (n, tuple(w))
        if k in txi: return txi[k]
        if n not in img:
            buf = io.BytesIO(); Image.fromarray(texs[n], 'RGBA').save(buf, 'PNG')
            J['images'].append({'name': n, 'mimeType': 'image/png', 'bufferView': g.view(buf.getvalue())}); img[n] = len(J['images']) - 1
        if tuple(w) not in smp:
            J['samplers'].append({'magFilter': 9729, 'minFilter': 9987, 'wrapS': WRAP.get(w[0], 10497), 'wrapT': WRAP.get(w[1], 10497)}); smp[tuple(w)] = len(J['samplers']) - 1
        J['textures'].append({'source': img[n], 'sampler': smp[tuple(w)]}); txi[k] = len(J['textures']) - 1
        return txi[k]
    mats = {}
    moffs = dict(group(b, m.sec['mats']))
    for k, v in m.mats.items():
        Ls = [l for l in layers_of(b, moffs[v['name']]) if l['tex'] in texs]
        mt = {'name': v['name'], 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 1}, 'doubleSided': v['cull'] == 0,
              'extras': {'cull': v['cull'], 'layers': [{'index': texture(l['tex'], l['wrap']), 'srt': l['srt'], 'tex': l['tex']} for l in Ls], 'gx': gx_of(b, moffs[v['name']])}}
        if Ls: mt['pbrMetallicRoughness']['baseColorTexture'] = {'index': mt['extras']['layers'][0]['index']}
        if v['xlu']: mt['alphaMode'] = 'BLEND'
        J['materials'].append(mt); mats[k] = len(J['materials']) - 1
    # meshes: model-space vertices, one joint each
    roots = [0]
    for dr in m.draw:
        ob = next(o for o in m.objs if o['index'] == dr['obj'])
        verts, tris = m.decode_obj(ob)
        P0 = m.arr['verts'][ob['ids'][0]][1]; N0 = m.arr['norms'][ob['ids'][1]][1] if ob['ids'][1] >= 0 else None
        C = m.arr['colors'][ob['ids'][2]][1] if ob['ids'][2] >= 0 else None
        Us = [m.arr['uvs'][ob['ids'][4 + t]][1] if ob['ids'][4 + t] >= 0 else None for t in range(2)]
        pos, col, uv0, uv1, jt, nrm = [], [], [], [], [], []
        for v in verts:
            node = v['node'] if v['node'] is not None and v['node'] >= 0 else ob['node']
            w = m.node_weights(node); bi = w[0][0]
            q = np.append(P0[v['pos']], [0.0] * (3 - len(P0[v['pos']])) + [1.0])
            if node not in m.mix: q = m.bones[bi]['world'] @ q
            pos.append(q[:3]); jt.append(bi)
            nv = np.asarray(N0[v['nrm']], float) if N0 is not None and 'nrm' in v else np.array([0, 0, 1.0])
            if node not in m.mix: nv = m.bones[bi]['world'][:3, :3] @ nv
            nrm.append(nv / (np.linalg.norm(nv) or 1))
            col.append(C[v['c0']] if C is not None and 'c0' in v else (1, 1, 1, 1))
            uv0.append(Us[0][v['uv0']] if Us[0] is not None and 'uv0' in v else (0, 0))
            uv1.append(Us[1][v['uv1']] if Us[1] is not None and 'uv1' in v else uv0[-1])
        T = np.array(tris, np.uint32)[:, [0, 2, 1]]   # (GX winds front faces clockwise)
        n = len(pos)
        at = {'POSITION': g.acc(np.array(pos, np.float32), 'VEC3', target=34962, minmax=True),
              'COLOR_0': g.acc(np.array(col, np.float32), 'VEC4', target=34962), 'NORMAL': g.acc(np.array(nrm, np.float32), 'VEC3', target=34962),
              'TEXCOORD_0': g.acc(np.array(uv0, np.float32), 'VEC2', target=34962), 'TEXCOORD_1': g.acc(np.array(uv1, np.float32), 'VEC2', target=34962),
              'JOINTS_0': g.acc(np.array([[j, 0, 0, 0] for j in jt], np.uint16), 'VEC4', 5123, 34962),
              'WEIGHTS_0': g.acc(np.tile(np.float32([1, 0, 0, 0]), (n, 1)), 'VEC4', target=34962)}
        nm = '%s|%s|%s' % (m.bones[dr['bone']]['name'], m.mats[dr['mat']]['name'], ob['name'])
        J['meshes'].append({'name': nm, 'primitives': [{'attributes': at, 'indices': g.acc(T.reshape(-1), 'SCALAR', 5125, 34963), 'material': mats[dr['mat']]}]})
        nodes.append({'name': nm, 'mesh': len(J['meshes']) - 1, 'skin': 0, 'extras': {'bone': m.bones[dr['bone']]['name'], 'order': len(roots)}}); roots.append(len(nodes) - 1)
    # animations
    an = {}
    if model in r.get('AnmChr(NW4R)', {}): an['frames'], an['loop'], an['chr'] = read_chr(b, r['AnmChr(NW4R)'][model])
    if model in r.get('AnmVis(NW4R)', {}): an['vis'] = read_vis(b, r['AnmVis(NW4R)'][model])
    if model in r.get('AnmClr(NW4R)', {}): an['clr'] = read_clr(b, r['AnmClr(NW4R)'][model])
    if model in r.get('AnmTexSrt(NW4R)', {}): an['srt'] = read_srt(b, r['AnmTexSrt(NW4R)'][model])
    for x in walk(d):   # the scene file: the given model's name without its last part (StgFinal00space -> StgFinal00), else any
        if x[:4] != b'bres': continue
        try: sc = parse_brres(x).get('AnmScn(NW4R)', {})
        except Exception: continue
        if sc: k = next((n for n in sc if model.startswith(n)), next(iter(sc))); an['scn'] = read_scn(x, sc[k]); break
    J['nodes'] = nodes; J['scenes'] = [{'nodes': roots, 'extras': {'anim': an}}]; J['scene'] = 0
    g.save(out)
    print('bones', len(m.bones), 'draws', len(m.draw), 'materials', len(mats), 'frames', an.get('frames'), {k: len(v) for k, v in an.items() if isinstance(v, dict)})

if __name__ == '__main__': main(*sys.argv[1:])
