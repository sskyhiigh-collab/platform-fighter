# A Melee stage's animated backgrounds, for the arena maps: py mstagebg.py <Gr code> <out .glb> <GObj index> ...
#   (e.g. NBa models/arena/melee-battlefield-bg.glb 1 2 3 4)
# Unlike mstage.py (every model baked at rest), this keeps each GObj's joint tree: one node per JObj (g<GObj>_j<joint>,
# rest TRS, extras.hidden: hidden at rest), meshes under the joint they're bound to (d<k>: the joint's k-th DObj),
# in that joint's space. Each of the GObj's animation sets (map_gobjdesc +4 AnimJoint**, +8 MatAnimJoint**) becomes a
# glTF animation g<GObj>_a<set>:
#   joints: rotation (Melee's Euler XYZ -> quaternion), translation, scale. HSD_A_J_BRANCH (jobj.c: above 0.5 clears
#     JOBJ_HIDDEN on the joint and its whole subtree, else sets it; the flag hides only a joint's own meshes, and stays
#     until set again) goes in extras.vis = [[joint, [[frame, shown]]]], the frames where it changes: the player keeps the flags.
#   materials / textures (no glTF channel for them): extras.mat = [{ node, end, alpha: [[f, a]], color: [[f, r, g, b]],
#     uv: [[f, offU, offV, repU, repV]] }], the texture's UV transform as three.js offset / repeat. Melee's texture
#     matrix (tobj.c MakeTextureMtx): uv' = (repeat / scale) * (uv - translate), and V shifted one repeat when wrap T
#     mirrors; so repeat = r, offset = -r * translate (- 1 on V for mirror). Static textures carry the same in their
#     material's extras.uv. KONST / TEV colours: see tevdesc(). Texture image swaps (TIMG): timg = [[f, glTF texture index]]. A mesh with no UV-mapped texture but a reflection-mapped
#     one (TObj coord 1: GX's view-space-normal texgen) gets it with extras.matcap: three.js's matcap does the same.
# Texture TEV stages: see tevdesc() (static in a material's extras.tev, animated in extras.mat as konst / tev0 / tev1).
# extras on each animation: end (frames), loop (the GObj's anim_loops table, +0x28: whether grAnime loops that set). Units are Melee's; frames are 60 a second.
import sys, struct, io, os
import numpy as np
from PIL import Image
sys.path.insert(0, r'C:/Users/shaya/Documents/little mac wip/tools')
from hsd import Archive
import hsdinspect, xform
from figatree import decode_keys, sample_track
import mrip_tex as T
_s = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mrip.py'), encoding='utf-8').read()
exec(_s[_s.index('def eul2q_arr'):_s.index('# ---------- textures')])
exec(_s[_s.index('def reduce_keys'):_s.index('def clip(')])
F = r'C:/Users/shaya/Documents/Games/melee/melee ace filesystem/files/'
CODE, OUT = sys.argv[1], sys.argv[2]
# Menus: a code naming a .usd/.dat (e.g. MnMaAll.usd) takes StaticModelDesc names instead of GObj indices
# (py mstagebg.py MnMaAll.usd <out .glb> MenMainBack MenMainPanel ...): each <name>_Top_joint becomes g<i>, with its
# <name>_Top_animjoint / _matanim_joint as the one animation set g<i>_a0. The archive's ScMenMain camera (if any) goes
# in the scene's extras.camera: eye, interest (Melee units), fov (degrees, vertical), near, far.
MN = CODE.lower().endswith(('.usd', '.dat'))
GOBJS = list(range(len(sys.argv) - 3)) if MN else [int(x) for x in sys.argv[3:]]
MNAMES = sys.argv[3:]
# Effects: a code starting Ef (e.g. EfSs) reads Ef<xx>Data.dat's effect table instead (ef/types.h EffectDataTable: cmd and
# tex banks, then 0x14-byte EF_EffectDesc { lifetime, StaticModelDesc { joint, AnimJoint, MatAnimJoint, ShapeAnim } });
# the indices are the model effects (gfx_id % 1000), named g<index> as GObjs are, each with its one animation set a0.
EF = CODE.startswith('Ef') and not MN
a = Archive(open(F + (CODE if MN else ('%sData.dat' if EF else 'Gr%s.dat') % CODE), 'rb').read())
RT = dict(a.roots)
if MN: G0 = None
elif EF: G0 = list(a.root.values())[0] + 8
else: mh = dict(a.roots)['map_head']; G0 = a.ptr(mh + 8)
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
def refl_tex(t):   # no UV texture: a reflection-mapped one (coord 1, e.g. Battlefield's sky shells) -> drawn as a matcap
    while t is not None:
        if a.u32(t + 0x40) & 0xF == 1: return t
        t = a.ptr(t + 4)
    return None
# A TObj's own TEV stage (tobj.c MakeColorGenTExp, HSD_TObjTevDesc at TObj +0x58): when its active flags have
# COLOR_TEV (bit 30) / ALPHA_TEV (bit 31), the texture's colour / alpha is GX's d + lerp(a, b, c) (op 1: d - lerp)
# over its inputs: GX_CC / GX_CA codes, or 0x80+ the TObj's konst / tev0 / tev1 registers. Menus colour their grey
# textures this way (the plate's black-to-gold). extras.tev: { c: [a, b, c, d], a: [a, b, c, d], cop, aop, konst, tev0,
# tev1 (RGBA 0-1), on: [colour, alpha] }; the player (melee-bg.js) builds the same sum in its shader.
def tevdesc(t):
    if t is None: return None
    v = a.ptr(t + 0x58)
    if v is None: return None
    act = a.u32(v + 0x1C); on = [bool(act >> 30 & 1), bool(act >> 31 & 1)]
    if not any(on): return None
    rgba = lambda o: [round(x / 255, 4) for x in a.data[v + o:v + o + 4]]
    return {'c': list(a.data[v + 8:v + 12]), 'a': list(a.data[v + 12:v + 16]), 'cop': a.data[v], 'aop': a.data[v + 1],
            'konst': rgba(0x10), 'tev0': rgba(0x14), 'tev1': rgba(0x18), 'on': on}
def srt(S, R, Tr):
    M = np.eye(4); M[:3, :3] = xform.rot(*R) @ np.diag(S); M[:3, 3] = Tr; return M
def arr(p):
    out = []
    if p is None: return out
    while a.ptr(p + 4 * len(out)) is not None: out.append(a.ptr(p + 4 * len(out)))
    return out
def tree(p, out):   # an AnimJoint / MatAnimJoint tree in the JObj walk's order (child, then next)
    while p is not None:
        out.append(p); tree(a.ptr(p), out); p = a.ptr(p + 4)
    return out
def tracks(ao):     # AObjDesc -> (end, loop, {type: per-frame values})
    if ao is None: return None
    flags, end = a.u32(ao), struct.unpack_from('>f', a.data, ao + 4)[0]; out = {}
    f = a.ptr(ao + 8)
    while f is not None:
        ln = a.u32(f + 4); start = struct.unpack_from('>f', a.data, f + 8)[0]; typ, fv, fs = a.data[f + 0xC], a.data[f + 0xD], a.data[f + 0xE]
        d = a.ptr(f + 0x10)
        if d is not None and ln and typ != 40:   # 40: particle keys (raw words, read below), not values
            v = sample_track(decode_keys(a.data[d:d + ln], fv, fs), max(end, 1))
            if start > 0: k = int(round(start)); v = np.concatenate([np.full(k, v[0]), v])[:len(v)]
            elif start < 0:   # fobj.c: time starts at startframe and nothing applies until it reaches 0: the track waits -start frames
                k = int(round(-start)); v = np.concatenate([np.full(k, v[0]), v]); out[('wait', typ)] = k
            out[typ] = v
        f = a.ptr(f)
    return end, bool(flags & 0x20000000), out

g = T.GLB(); g.j.update(images=[], textures=[], samplers=[], materials=[], meshes=[], animations=[])
nodes = []; roots = []; imgs = {}; samp = {}; texcache = {}; SKIN = {}
def texidx(t, wrap):
    if t not in imgs:
        b = io.BytesIO(); Image.fromarray(texcache[t]).save(b, 'PNG')
        g.j['images'].append({'mimeType': 'image/png', 'bufferView': g.view(b.getvalue())}); imgs[t] = len(g.j['images']) - 1
    if (t, wrap) not in samp:
        g.j['samplers'].append({'magFilter': 9729, 'minFilter': 9987, 'wrapS': wrap[0], 'wrapT': wrap[1]})
        g.j['textures'].append({'sampler': len(g.j['samplers']) - 1, 'source': imgs[t]}); samp[(t, wrap)] = len(g.j['textures']) - 1
    return samp[(t, wrap)]
class _Img:   # decode_tex reads a TObj's image (+0x4C) and tlut (+0x50): a stand-in TObj at -1 for an animation's image
    def __init__(s, img, tl): s.data = a.data; s.img = img; s.tl = tl
    def ptr(s, o): return s.img if o == -1 + 0x4C else s.tl if o == -1 + 0x50 else a.ptr(o)
    def u32(s, o): return a.u32(o)
def imgtex(img, tl, wrap):
    k = ('img', img, tl)
    if k not in texcache: texcache[k] = T.decode_tex(_Img(img, tl), -1)
    return texidx(k, wrap)
def uvxf(t, tu, tv, su, sv):   # -> three.js offset U, V, repeat U, V (see the header)
    rs, rt = a.data[t + 0x3C], a.data[t + 0x3D]; mirror = a.u32(t + 0x38) == 2
    ru = rs / su if abs(su) > 1e-6 else 0; rv = rt / sv if abs(sv) > 1e-6 else 0
    return [-ru * tu, -rv * tv - (1 if mirror else 0), ru, rv]

for gi in GOBJS:
    if MN: root = RT[MNAMES[gi] + '_Top_joint']
    else: desc = G0 + (0x14 * gi + 4 if EF else 0x34 * gi); root = a.ptr(desc)
    JS = hsdinspect.jobj_walk(a, root, out=[]); OFF = {j['off']: i for i, j in enumerate(JS)}
    PAR = [-1] * len(JS); KIDS = [[] for _ in JS]
    for i, j in enumerate(JS):
        c = a.ptr(j['off'] + 8)
        while c is not None: PAR[OFF[c]] = i; KIDS[i].append(OFF[c]); c = a.ptr(c + 0xC)
    W = []
    for i, j in enumerate(JS):
        L = srt(j['S'], j['R'], j['T']); W.append(W[PAR[i]] @ L if PAR[i] >= 0 else L)
    base = len(nodes); hidden = [bool(j['flags'] & 0x10) for j in JS]
    for i, j in enumerate(JS):
        nodes.append({'name': 'g%d_j%d' % (gi, i), 'translation': [float(x) for x in j['T']], 'rotation': eul2q_arr(np.array(j['R'])).tolist(), 'scale': [float(x) for x in j['S']],
                      'children': [base + k for k in KIDS[i]], 'extras': {'hidden': hidden[i]}})
        if j['flags'] & 0x20:   # JOBJ_PTCL: no DObjs but an HSD_SList of particle refs (bank | id << 6), spawned the first time
            sl = j['dobj']; L = []   # the joint is drawn (displayfunc.c HSD_JObjDisp -> sptcl callback: efLib_Cb_SPtcl)
            while sl is not None: v = a.u32(sl + 4); L.append([v & 0x3F, (v >> 6) & 0xFFFFFF]); sl = a.ptr(sl)
            nodes[-1]['extras']['ptcl'] = L
    if EF: nodes[base]['extras']['life'] = float(a.f32(desc - 4))   # EF_EffectDesc lifetime (efLib_Create: frames, +1; 0 = none)
    roots.append(base)
    MESH = {}   # (joint, dobj index) -> node index of its mesh, and its TObj
    for ji, jn in enumerate(JS):
        for k, d in enumerate(hsdinspect.dobjs(a, None if jn['flags'] & 0x4020 else jn['dobj'])):   # PTCL / SPLINE joints have no DObjs
            m = a.ptr(d + 8)
            if m is None: continue
            t = pick_tex(a.ptr(m + 8)); mat = a.ptr(m + 0xC); refl = False
            if t is None: t = refl_tex(a.ptr(m + 8)); refl = t is not None
            dif = (np.array(list(a.data[mat + 4:mat + 8])) / 255.0).tolist() if mat else [1, 1, 1, 1]
            if mat: dif[3] = struct.unpack_from('>f', a.data, mat + 0xC)[0]
            # TEX_COLORMAP_BLEND / TEX_ALPHAMAP_BLEND: the texture lerps over the material by tobj->blending (tobj.c); as a
            # factor on the texture that is about mat * (1 - b) + b
            BL = None
            if t is not None:
                tf, b = a.u32(t + 0x40), struct.unpack_from('>f', a.data, t + 0x44)[0]
                if (tf >> 20) & 0xF == 2: dif[3] = dif[3] * (1 - b) + b
                if (tf >> 16) & 0xF == 3: BL = [x * (1 - b) + b for x in dif[:3]]
                elif (tf >> 16) & 0xF == 4: BL = dif[:3]   # TEX_COLORMAP_MODULATE: texture x the material's colour (Battlefield's warp grid is black)
            pe = a.ptr(m + 0x14); ADD = pe is not None and a.data[pe + 4] == 1 and a.data[pe + 6] == 1   # PEDesc: GX_BM_BLEND, dst GX_BL_ONE: additive
            if t is not None and t not in texcache: texcache[t] = T.decode_tex(a, t)
            P = []; N = []; U = []; C = []; Tri = []; J4 = []; W4 = []; bind = ji; SK = False   # P, N in the GObj's space; SK: some of it skinned
            p = a.ptr(d + 0xC)
            while p is not None:
                flags, nd = struct.unpack_from('>HH', a.data, p + 0xC)
                attrs = []; q = a.ptr(p + 8)
                while True:
                    at = struct.unpack_from('>IIIIBBH', a.data, q)
                    if at[0] == 0xFF: break
                    attrs.append((at, a.ptr(q + 0x14))); q += 0x18
                el = a.ptr(p + 0x14); env = bool(flags & 0x2000 and el is not None)
                if not flags & 0x3000 and el is not None and el in OFF: bind = OFF[el]
                # envelope skinning (as mrip.py, like the game): each vertex's PNMTXIDX / 3 picks an envelope of (joint, weight);
                # one joint: the vertex is in that joint's space; several: already in the bind pose (the GObj's space)
                envs = []
                if env:
                    SK = True; k2 = 0
                    while a.ptr(el + 4 * k2) is not None:
                        e = a.ptr(el + 4 * k2); ws = []; r = 0
                        while a.ptr(e + 8 * r) is not None: ws.append((OFF[a.ptr(e + 8 * r)], struct.unpack_from('>f', a.data, e + 8 * r + 4)[0])); r += 1
                        envs.append(ws); k2 += 1
                dl = a.ptr(p + 0x10); pos = dl; end = dl + nd * 32
                while pos < end:
                    c = a.data[pos]
                    if c == 0: pos += 1; continue
                    prim = c & 0xF8; n = struct.unpack_from('>H', a.data, pos + 1)[0]; pos += 3; vs = []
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
                                nc = {9: 3 if cnt else 2, 10: 3, 13: 2 if cnt else 1}.get(name, 0); fmt, sz = CT[ctype]
                                v[name] = np.array(struct.unpack_from('>%d%s' % (nc, fmt), a.data, buf + idx * stride), float) / (1 << frac if ctype != 4 else 1)
                        pp = v[9] if len(v[9]) == 3 else np.append(v[9], 0); nn = v.get(10, np.array([0, 1, 0.]))
                        if envs:
                            ws = envs[v.get(0, 0) // 3]; M = W[ws[0][0]] if len(ws) == 1 else np.eye(4)
                        else: ws = [(bind, 1.0)]; M = W[bind]
                        pp = (M @ np.append(pp, 1))[:3]; nn = M[:3, :3] @ nn
                        ws = sorted(ws, key=lambda x: -x[1])[:4]; tot = sum(w for _, w in ws) or 1
                        jj = [x[0] for x in ws] + [0] * (4 - len(ws)); ww = [x[1] / tot for x in ws] + [0] * (4 - len(ws))
                        vs.append((pp, nn, v.get(13, np.zeros(2)), v.get(11, [1, 1, 1, 1]), jj, ww))
                    b0 = len(P)
                    for pp, nn, uu, cc, jj, ww in vs: P.append(pp); N.append(nn); U.append(uu); C.append(cc); J4.append(jj); W4.append(ww)
                    if prim == 0x90: Tri += [(b0 + i, b0 + i + 1, b0 + i + 2) for i in range(0, n - 2, 3)]
                    elif prim == 0x80:
                        for i in range(0, n - 3, 4): Tri += [(b0 + i, b0 + i + 1, b0 + i + 2), (b0 + i, b0 + i + 2, b0 + i + 3)]
                    elif prim == 0x98: Tri += [((b0 + i, b0 + i + 1, b0 + i + 2) if i % 2 == 0 else (b0 + i + 1, b0 + i, b0 + i + 2)) for i in range(n - 2)]
                    elif prim == 0xA0: Tri += [(b0, b0 + i, b0 + i + 1) for i in range(1, n - 1)]
                p = a.ptr(p + 4)
            if not (P and Tri): continue
            P = np.array(P); N = np.array(N)
            if not SK:   # rigid: back into its joint's space (its node goes under that joint)
                Mi = np.linalg.pinv(W[bind]); P = P @ Mi[:3, :3].T + Mi[:3, 3]; N = N @ Mi[:3, :3].T
            N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
            col = np.array(C, np.float32); tris = np.array(Tri, np.uint32)[:, ::-1].copy()
            mt = {'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 1, 'baseColorFactor': [1, 1, 1, 1]}, 'doubleSided': True, 'extras': {}}
            if t is not None:
                wrap = (WRAP.get(a.u32(t + 0x34), 10497), WRAP.get(a.u32(t + 0x38), 10497))
                mt['pbrMetallicRoughness']['baseColorTexture'] = {'index': texidx(t, wrap)}
                tr = struct.unpack_from('>3f', a.data, t + 0x28); sc = struct.unpack_from('>3f', a.data, t + 0x1C)
                if refl: mt['extras']['matcap'] = True
                else: mt['extras']['uv'] = uvxf(t, tr[0], tr[1], sc[0], sc[1])
                al = texcache[t][..., 3]
                if (al < 250).any(): mt['alphaMode'] = 'BLEND' if ((al > 8) & (al < 247)).mean() > 0.05 else 'MASK'
            else:
                mt['pbrMetallicRoughness']['baseColorFactor'] = [float(min(1, max(0, x))) for x in dif]
            if BL: mt['pbrMetallicRoughness']['baseColorFactor'][:3] = [float(x) for x in BL]
            TV = tevdesc(t)
            if TV: mt['extras']['tev'] = TV
            if dif[3] < 0.99: mt['alphaMode'] = 'BLEND'; mt['pbrMetallicRoughness']['baseColorFactor'][3] = float(max(0, dif[3]))
            if ADD: mt['alphaMode'] = 'BLEND'; mt['extras']['additive'] = True
            g.j['materials'].append(mt)
            at = {'POSITION': g.acc(np.array(P, np.float32), 'VEC3', target=34962, minmax=True), 'NORMAL': g.acc(N.astype(np.float32), 'VEC3', target=34962),
                  'TEXCOORD_0': g.acc(np.array(U, np.float32), 'VEC2', target=34962)}
            if (col < 0.999).any(): at['COLOR_0'] = g.acc(col, 'VEC4', target=34962)
            if SK: at['JOINTS_0'] = g.acc(np.array(J4, np.uint16), 'VEC4', 5123, 34962); at['WEIGHTS_0'] = g.acc(np.array(W4, np.float32), 'VEC4', target=34962)
            g.j['meshes'].append({'name': 'g%d_j%d_d%d' % (gi, ji, k), 'primitives': [{'attributes': at, 'indices': g.acc(tris.reshape(-1), 'SCALAR', 5125, 34963), 'material': len(g.j['materials']) - 1}]})
            nodes.append({'name': 'g%d_j%d_d%d' % (gi, ji, k), 'mesh': len(g.j['meshes']) - 1})
            if SK:   # skinned: a skin over the GObj's joints (inverse binds from their rest matrices); its node at the top
                if gi not in SKIN:
                    g.j.setdefault('skins', []).append({'joints': [base + i for i in range(len(JS))], 'inverseBindMatrices': g.acc(np.array([np.linalg.inv(m).T for m in W], np.float32).reshape(-1, 16), 'MAT4'), 'skeleton': base})
                    SKIN[gi] = len(g.j['skins']) - 1
                nodes[-1]['skin'] = SKIN[gi]; roots.append(len(nodes) - 1)
            else: nodes[base + bind]['children'].append(len(nodes) - 1)
            MESH[(ji, k)] = (len(nodes) - 1, t, dif)
    # ---------- animation sets ----------
    if MN: AJ, MJ, LT = [x for x in [RT.get(MNAMES[gi] + '_Top_animjoint')] if x is not None], [x for x in [RT.get(MNAMES[gi] + '_Top_matanim_joint')] if x is not None], None
    else: AJ, MJ, LT = arr(a.ptr(desc + 4)), arr(a.ptr(desc + 8)), a.ptr(desc + 0x28)
    if EF and not MN: AJ, MJ, LT = [x for x in [a.ptr(desc + 4)] if x is not None], [x for x in [a.ptr(desc + 8)] if x is not None], None   # anim_loops: a u8 per set (gr/types.h), what grAnime loops by
    for si in range(max(len(AJ), len(MJ))):
        ajs = tree(AJ[si], []) if si < len(AJ) else []; mjs = tree(MJ[si], []) if si < len(MJ) else []
        END = 0; LOOP = False; jt = {}; mats = []
        for i, aj in enumerate(ajs[:len(JS)]):
            r = tracks(a.ptr(aj + 8))
            if r: END = max(END, r[0]); LOOP |= r[1]; jt[i] = r[2]
        for i, mj in enumerate(mjs[:len(JS)]):
            ma = a.ptr(mj + 8); k = 0
            while ma is not None:
                info = MESH.get((i, k))
                if info:
                    node, t, dif = info; e = {'node': nodes[node]['name']}
                    r = tracks(a.ptr(ma + 4))
                    if r: END = max(END, r[0]); e['_m'] = r[2]
                    ta = a.ptr(ma + 8); tid = a.u32(t + 8) if t is not None else None
                    while ta is not None and t is not None:
                        if a.u32(ta + 4) == tid:
                            r = tracks(a.ptr(ta + 8))
                            if r: END = max(END, r[0]); e['_t'] = r[2]
                            e['_img'] = (a.ptr(ta + 0xC), struct.unpack_from('>H', a.data, ta + 0x14)[0], a.ptr(ta + 0x10))   # TexAnim: image table, count, tlut table
                        ta = a.ptr(ta)
                    e['_info'] = info; mats.append(e)
                ma = a.ptr(ma); k += 1
        PT = []   # HSD_A_J_PTCL (track 40) keys: jobj.c calls the dptcl callback (efLib_Cb_DPtcl) with bank | id << 6 as each key
        for i, aj in enumerate(ajs[:len(JS)]):   # is reached; the key values are raw little-endian words; [joint, effect frame, bank, id]
            ao = a.ptr(aj + 8); f = a.ptr(ao + 8) if ao is not None else None
            while f is not None:
                if a.data[f + 0xC] == 40:
                    ln = a.u32(f + 4); b = a.data[a.ptr(f + 0x10):][:ln]; q = 0
                    t = max(0, int(np.ceil(-struct.unpack_from('>f', a.data, f + 8)[0])) - 1)   # fobj.c: time = startframe, +1 an update, keys run once it is >= 0; update 1 is the spawn frame
                    while q < len(b):
                        d0 = b[q]; q += 1; op = d0 & 0xF; cnt = ((d0 >> 4) & 7) + 1; sh = 3
                        while d0 & 0x80: d0 = b[q]; q += 1; cnt += (d0 & 0x7F) << sh; sh += 7
                        for _ in range(cnt):
                            v = struct.unpack_from('<I', b, q)[0]; q += 4; w = 0; sh2 = 0
                            while True:
                                d1 = b[q]; q += 1; w |= (d1 & 0x7F) << sh2; sh2 += 7
                                if not d1 & 0x80: break
                            PT.append(['g%d_j%d' % (gi, i), t, v & 0x3F, (v >> 6) & 0xFFFFFF]); t += w
                f = a.ptr(f)
        n = int(np.ceil(max(END, 1))); times = np.arange(n + 1, dtype=np.float32) / 60.0
        ch = []; sm = []; vis = []
        def chan(node, path, vals, typ, tol):
            ks = reduce_keys(vals, tol)
            if ks[-1] != n and len(ks) > 1: ks.append(n)
            sm.append({'input': g.acc(times[ks], 'SCALAR', minmax=True), 'output': g.acc(vals[ks].astype(np.float32), typ), 'interpolation': 'LINEAR'})
            ch.append({'sampler': len(sm) - 1, 'target': {'node': node, 'path': path}})
        for i, j in enumerate(JS):
            tk = jt.get(i, {}); fit = lambda v: (v[:n + 1] if len(v) >= n + 1 else np.concatenate([v, np.full(n + 1 - len(v), v[-1])]))
            col = lambda typ, rest: fit(tk[typ]) if typ in tk else np.full(n + 1, rest)
            if any(x in tk for x in (1, 2, 3)):
                Q = eul2q_arr(np.stack([col(1, j['R'][0]), col(2, j['R'][1]), col(3, j['R'][2])], -1))
                for f in range(1, n + 1):
                    if (Q[f] * Q[f - 1]).sum() < 0: Q[f] *= -1
                chan(base + i, 'rotation', Q, 'VEC4', 0.001)
            if any(x in tk for x in (5, 6, 7)):
                chan(base + i, 'translation', np.stack([col(5, j['T'][0]), col(6, j['T'][1]), col(7, j['T'][2])], -1), 'VEC3', 0.01)
            if any(x in tk for x in (8, 9, 10)):
                chan(base + i, 'scale', np.maximum(np.stack([col(8, j['S'][0]), col(9, j['S'][1]), col(10, j['S'][2])], -1), 1e-3), 'VEC3', 0.002)
            if 12 in tk:   # BRANCH: shown above 0.5; the frames where it changes
                v = fit(tk[12]) > 0.5; w = tk.get(('wait', 12), 0)   # a delayed BRANCH changes nothing until it starts
                if w <= n: vis.append(['g%d_j%d' % (gi, i), [[w, int(v[w])]] + [[f, int(v[f])] for f in range(w + 1, n + 1) if v[f] != v[f - 1]]])
        out = []
        for e in mats:
            node, t, dif = e.pop('_info'); m = e.pop('_m', {}); tx = e.pop('_t', {})
            fit = lambda v: (v[:n + 1] if len(v) >= n + 1 else np.concatenate([v, np.full(n + 1 - len(v), v[-1])]))
            keys = lambda V, tol: [[int(f)] + [round(float(x), 4) for x in np.atleast_1d(V[f])] for f in reduce_keys(V, tol)]
            if 10 in m: e['alpha'] = keys(fit(m[10])[:, None], 0.01)
            if any(x in m for x in (4, 5, 6)):
                e['color'] = keys(np.stack([fit(m[x]) if x in m else np.full(n + 1, dif[x - 4]) for x in (4, 5, 6)], -1), 0.01)
            if t is not None and any(x in tx for x in (2, 3, 4, 5)):
                tr = struct.unpack_from('>3f', a.data, t + 0x28); sc = struct.unpack_from('>3f', a.data, t + 0x1C)
                V = np.array([uvxf(t, *(fit(tx[k])[f] if k in tx else d for k, d in ((2, tr[0]), (3, tr[1]), (4, sc[0]), (5, sc[1])))) for f in range(n + 1)])
                e['uv'] = keys(V, 0.002)
            im = e.pop('_img', None)
            if t is not None and im and im[0] is not None and 1 in tx:   # HSD_A_T_TIMG: the frame's image from the TexAnim's table -> extras timg [[f, glTF texture]]
                wrap = (WRAP.get(a.u32(t + 0x34), 10497), WRAP.get(a.u32(t + 0x38), 10497))
                ix = np.clip(np.round(fit(tx[1])).astype(int), 0, im[1] - 1)
                e['timg'] = [[int(f), imgtex(a.ptr(im[0] + 4 * ix[f]), a.ptr(im[2] + 4 * ix[f]) if im[2] is not None else None, wrap)] for f in range(n + 1) if f == 0 or ix[f] != ix[f - 1]]
            TV = tevdesc(t)   # KONST / TEV0 / TEV1 colour tracks (12-23): [f, r, g, b, a]
            if TV:
                for reg, k0 in (('konst', 12), ('tev0', 16), ('tev1', 20)):
                    if any(k0 + i in tx for i in range(4)):
                        e[reg] = keys(np.stack([np.clip(fit(tx[k0 + i]), 0, 1) if k0 + i in tx else np.full(n + 1, TV[reg][i]) for i in range(4)], -1), 0.004)
            if len(e) > 1: e['end'] = n; out.append(e)
        LOOP = bool(a.data[LT + si]) if LT is not None else False
        if ch or out or vis or PT:
            g.j['animations'].append({'name': 'g%d_a%d' % (gi, si), 'channels': ch, 'samplers': sm, 'extras': {'end': n, 'loop': LOOP, 'mat': out, 'vis': vis, 'ptcl': PT}})
            print('g%d_a%d' % (gi, si), 'end', n, 'loop', LOOP, len(ch), 'channels', len(out), 'material tracks')
    print('g%d' % gi, len(JS), 'joints', sum(1 for k in MESH), 'meshes', 'hidden at rest', sum(hidden))
if not g.j['animations']: del g.j['animations']
nodes.append({'name': 'stage', 'children': roots})
if MN:
    nodes[-1]['extras'] = {'names': MNAMES}
    cam = next((o for n, o in a.roots if n.endswith('_camera')), None)
    if cam is not None:   # CObjDesc (cobj.h): +0x18 eye WObjDesc*, +0x1C interest WObjDesc*, +0x20 roll, +0x28 near, +0x2C far, +0x30 fov; WObjDesc +4 position
        v3 = lambda o: list(struct.unpack_from('>3f', a.data, a.u32(cam + o) + 4))
        nf = struct.unpack_from('>3f', a.data, cam + 0x28)
        nodes[-1]['extras']['camera'] = {'eye': v3(0x18), 'interest': v3(0x1C), 'near': nf[0], 'far': nf[1], 'fov': nf[2]}
        print('camera', nodes[-1]['extras']['camera'])
g.j['nodes'] = nodes; g.j['scenes'] = [{'nodes': [len(nodes) - 1]}]; g.j['scene'] = 0
g.save(OUT)
