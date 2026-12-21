# Jigglypuff: Melee PlPrNr.dat (model) + PlPrAJ.dat / GmRstMPr.dat (animations) -> jigglypuff.glb / jigglypuff-anims.glb
# Joints keep Melee's JObj order as joint_NN (the frame data's bone numbers). TransN's (joint_01) translation is folded
# into joint_02 so the hips bone carries the root motion; locomotion clips lose their x/z travel (Melee moves those by physics).
import sys, struct, json, io, os
import numpy as np
from PIL import Image
from mlib import *
from vis import vis, lo_all

OUT = sys.argv[1]; ID = sys.argv[2]; MODE = sys.argv[3] if len(sys.argv) > 3 else 'all'   # all | model | anims
_mn, _vr = vis()
# a fighter can have more than one model set: Pikachu's second is for the costumes with hats (their extra DObjs shift the
# low-poly indices). Use the last set whose DObjs all exist in this costume
# low-poly indices). Set 0 is written for the plain costume (Nr): its indices are turned into (joint, nth DObj on it) by
# Nr's layout and back into this costume's indices, so a hat of any size keeps its DObjs and the right parts hide
def _layout(arc):
    import hsdinspect as _hi
    L = []
    for ji, j in enumerate(_hi.jobj_walk(arc, arc.roots[0][1], out=[])):
        d, k = j.get('dobj'), 0
        while d is not None: L.append((ji, k)); d = arc.ptr(d + 4); k += 1
    return L
_here = _layout(NR)
if COST != 'Nr':
    from hsd import Archive as _Ar
    _nr = _layout(_Ar(open(F + 'Pl%sNr.dat' % CODE, 'rb').read())); _at = {jk: i for i, jk in enumerate(_here)}
    _map = lambda i: _at.get(_nr[i], -1) if i < len(_nr) else i
else: _map = lambda i: i
HIDE = set(_map(i) for g in _vr[0][1] for i in g)            # the low-poly DObjs (ftData model lookup, 'lo')
HIDE |= set(_map(i) for i in lo_all())                        # (and every other model set's: Peach's fsmash props, Ganondorf's sword)
SWAP = [[_map(i) for i in g] for g in _vr[0][0][1:]]          # switchable part groups (hidden by default)
for g in SWAP: HIDE |= set(g)
import json as _jh   # per-fighter DObjs Melee keeps hidden in battle (sheathed sword / back shield copies): mspec.json 'hide'
HIDE |= set(_jh.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mspec.json'))).get(ID, {}).get('hide', []))
# mspec 'show': switchable-part DObjs to export anyway (the game toggles them by Melee's Change Model State: Samus's morph ball)
HIDE -= set(_jh.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mspec.json'))).get(ID, {}).get('show', []))
# MLOD=1: Melee's low-poly model (the game draws it for distant fighters): the main set's lo DObjs instead of its hi ones
# (the arena uses it for far fighters and for every fighter's shadow; rig.js loads <model>-lo.glb). Same skeleton.
if os.environ.get('MLOD') == '1':
    HIDE |= set(_map(i) for g in _vr[0][0][:1] for i in g)
    HIDE -= set(_map(i) for g in _vr[0][1][:1] for i in g)

def eul2q(r):
    # Melee: R = Rz @ Ry @ Rx -> quaternion (x, y, z, w)
    rx, ry, rz = r
    cx, sx = np.cos(rx / 2), np.sin(rx / 2); cy, sy = np.cos(ry / 2), np.sin(ry / 2); cz, sz = np.cos(rz / 2), np.sin(rz / 2)
    w = cz * cy * cx + sz * sy * sx
    x = cz * cy * sx - sz * sy * cx
    y = cz * sy * cx + sz * cy * sx
    z = sz * cy * cx - cz * sy * sx
    return np.array([x, y, z, w])
def eul2q_arr(R):   # R [..., 3]
    rx, ry, rz = R[..., 0], R[..., 1], R[..., 2]
    cx, sx = np.cos(rx / 2), np.sin(rx / 2); cy, sy = np.cos(ry / 2), np.sin(ry / 2); cz, sz = np.cos(rz / 2), np.sin(rz / 2)
    return np.stack([cz * cy * sx - sz * sy * cx, cz * sy * cx + sz * cy * sx, sz * cy * cx - cz * sy * sx, cz * cy * cx + sz * sy * sx], -1)

# ---------- textures ----------
def _565(v):
    v = np.asarray(v, np.int32); r = (v >> 11) & 31; g = (v >> 5) & 63; b = v & 31
    return np.stack([(r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2)], -1)
def cmpr(data, w, h):
    W = (w + 7) // 8 * 8; H = (h + 7) // 8 * 8
    out = np.zeros((H, W, 4), np.uint8); p = 0
    for ty in range(0, H, 8):
        for tx in range(0, W, 8):
            for sy, sx in ((0, 0), (0, 4), (4, 0), (4, 4)):
                c0 = int.from_bytes(data[p:p + 2], 'big'); c1 = int.from_bytes(data[p + 2:p + 4], 'big'); bits = int.from_bytes(data[p + 4:p + 8], 'big'); p += 8
                e0 = _565(c0).astype(float); e1 = _565(c1).astype(float)
                pal = [(e0, 255), (e1, 255), ((2 * e0 + e1) / 3, 255), ((e0 + 2 * e1) / 3, 255)] if c0 > c1 else [(e0, 255), (e1, 255), ((e0 + e1) / 2, 255), (np.zeros(3), 0)]
                for i in range(16):
                    c, al = pal[(bits >> (30 - 2 * i)) & 3]
                    out[ty + sy + i // 4, tx + sx + i % 4, :3] = c; out[ty + sy + i // 4, tx + sx + i % 4, 3] = al
    return out[:h, :w]
def palette(a, tl):
    data = a.ptr(tl); fmt = a.u32(tl + 4); n = struct.unpack_from('>H', a.data, tl + 0xC)[0]
    raw = struct.unpack_from('>%dH' % n, a.data, data); out = np.zeros((n, 4), np.uint8)
    for i, v in enumerate(raw):
        if fmt == 1: out[i, :3] = _565(v); out[i, 3] = 255
        elif fmt == 0: out[i] = (v & 0xFF, v & 0xFF, v & 0xFF, v >> 8)
        else:   # RGB5A3
            if v & 0x8000: out[i] = (((v >> 10) & 31) * 255 // 31, ((v >> 5) & 31) * 255 // 31, (v & 31) * 255 // 31, 255)
            else: out[i] = (((v >> 8) & 15) * 17, ((v >> 4) & 15) * 17, (v & 15) * 17, ((v >> 12) & 7) * 255 // 7)
    return out
def ci8(data, w, h, pal):
    W = (w + 7) // 8 * 8; H = (h + 3) // 4 * 4
    idx = np.zeros((H, W), np.int32); p = 0
    for ty in range(0, H, 4):
        for tx in range(0, W, 8):
            blk = np.frombuffer(data[p:p + 32], np.uint8).reshape(4, 8); p += 32
            idx[ty:ty + 4, tx:tx + 8] = blk
    return pal[np.clip(idx, 0, len(pal) - 1)][:h, :w]
def tiles(data, w, h, bw, bh, bpp):
    W = (w + bw - 1) // bw * bw; H = (h + bh - 1) // bh * bh; n = W * H * bpp // 8
    raw = np.frombuffer(bytes(data[:n]), np.uint8)
    return raw, W, H
def untile(vals, W, H, bw, bh):
    return vals.reshape(H // bh, W // bw, bh, bw).transpose(0, 2, 1, 3).reshape(H, W)
def decode_tex(a, t):
    img = a.ptr(t + 0x4C); data = a.data[a.ptr(img):]; w, h, fmt = struct.unpack_from('>HHI', a.data, img + 4)
    if fmt == 14: return cmpr(data, w, h)
    if fmt in (8, 9):
        pal = palette(a, a.ptr(t + 0x50))
        if fmt == 9: return ci8(data, w, h, pal)
        raw, W, H = tiles(data, w, h, 8, 8, 4); v = np.stack([raw >> 4, raw & 15], 1).reshape(-1)
        return pal[np.clip(untile(v, W, H, 8, 8), 0, len(pal) - 1)][:h, :w]
    if fmt == 0:   # I4
        raw, W, H = tiles(data, w, h, 8, 8, 4); v = np.stack([raw >> 4, raw & 15], 1).reshape(-1) * 17
        i = untile(v, W, H, 8, 8)[:h, :w].astype(np.uint8); return np.stack([i, i, i, i], -1)
    if fmt == 1:   # I8
        raw, W, H = tiles(data, w, h, 8, 4, 8); i = untile(raw, W, H, 8, 4)[:h, :w]; return np.stack([i, i, i, i], -1)
    if fmt == 2:   # IA4
        raw, W, H = tiles(data, w, h, 8, 4, 8); v = untile(raw, W, H, 8, 4)[:h, :w]; i = (v & 15) * 17; al = (v >> 4) * 17
        return np.stack([i, i, i, al], -1).astype(np.uint8)
    if fmt == 3:   # IA8
        raw, W, H = tiles(data, w, h, 4, 4, 16); v = raw.reshape(-1, 2); al = untile(v[:, 0], W, H, 4, 4)[:h, :w]; i = untile(v[:, 1], W, H, 4, 4)[:h, :w]
        return np.stack([i, i, i, al], -1)
    if fmt in (4, 5):   # RGB565 / RGB5A3
        raw, W, H = tiles(data, w, h, 4, 4, 16); v = untile(raw.view('>u2').astype(np.int32), W, H, 4, 4)[:h, :w]
        if fmt == 4: rgb = _565(v); return np.concatenate([rgb, np.full(v.shape + (1,), 255)], -1).astype(np.uint8)
        o = np.zeros(v.shape + (4,), np.int32); hi = (v & 0x8000) != 0
        o[..., 0] = np.where(hi, ((v >> 10) & 31) * 255 // 31, ((v >> 8) & 15) * 17); o[..., 1] = np.where(hi, ((v >> 5) & 31) * 255 // 31, ((v >> 4) & 15) * 17)
        o[..., 2] = np.where(hi, (v & 31) * 255 // 31, (v & 15) * 17); o[..., 3] = np.where(hi, 255, ((v >> 12) & 7) * 255 // 7); return o.astype(np.uint8)
    if fmt == 6:   # RGBA8: 4x4 tiles, AR then GB planes
        W = (w + 3) // 4 * 4; H = (h + 3) // 4 * 4; raw = np.frombuffer(bytes(data[:W * H * 4]), np.uint8).reshape(H // 4, W // 4, 2, 16, 2)
        ar = raw[:, :, 0]; gb = raw[:, :, 1]
        o = np.zeros((H // 4, W // 4, 16, 4), np.uint8); o[..., 3] = ar[..., 0]; o[..., 0] = ar[..., 1]; o[..., 1] = gb[..., 0]; o[..., 2] = gb[..., 1]
        return o.reshape(H // 4, W // 4, 4, 4, 4).transpose(0, 2, 1, 3, 4).reshape(H, W, 4)[:h, :w]
    raise Exception('tex fmt %d' % fmt)

# ---------- joints at rest ----------
def srt(S, R, T):
    M = np.eye(4); M[:3, :3] = xform.rot(*R) @ np.diag(S); M[:3, 3] = T; return M
W = [None] * NJ
for i, j in enumerate(JS):
    L = srt(j['S'], j['R'], j['T']); W[i] = W[PARENT[i]] @ L if PARENT[i] >= 0 else L
def read_inv(o):
    M = np.eye(4); M[:3] = np.array(struct.unpack_from('>12f', NR.data, o)).reshape(3, 4); return M
# the bind pose skinning is relative to: the rest pose, or (USE_INV, set by mitem.py, or env MINV=1: Giga Bowser, whose hair joint 49 rests flipped but is bound and animated unflipped) each joint's stored inverse bind
# matrix (JObj +0x38) where it has one. Mario's cape rests at scale 0.04 but is bound open at scale 1: against the rest
# pose its envelope vertices blew up when the animation scaled it open
BIND = [np.linalg.inv(read_inv(j['inv'])) if (globals().get('USE_INV') or os.environ.get('MINV') == '1') and j.get('inv') else W[i] for i, j in enumerate(JS)]

# ---------- meshes (envelope skinning, like the game) ----------
a = NR
prims = []; texcache = {}
_HS = _jh.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mspec.json'))).get(ID, {})
# mspec 'hat_tint' [costumes]: a hat's untextured parts (only reflection layers, which the glb can't draw) take the colour of
# its own texture (the Green bandana's tails and their shell over the band were plain grey)
SPEC_ON = os.environ.get('MSPEC') == '1'   # export specular materials' shininess (extras.spec); off by default (fighters ripped before stay as they are)
BUMP_K = float(os.environ.get('MBUMP', '1.0'))   # bump strength (normal-map slope scale)
SPEC_TINT = COST in _HS.get('hat_tint', []); HATCOL = []
HAT = {}   # a costume hat's joints: offset -> (its matrix, its inverse bind matrix's offset)
def dobjs():
    di = 0
    for ji, jn in enumerate(JS):
        d = jn.get('dobj')
        while d is not None:
            yield di, ji, d; d = a.ptr(d + 4); di += 1
    # Jigglypuff's costume hats: their own root in the costume file, drawn at fp->parts[FtPart_LLegJA]'s matrix (decomp
    # ftPurin). fp->parts is indexed by joint (other code goes through ftParts_GetBoneIndex), so that is joint 6, her body
    # at the centre, not the LLegJA part (joint 36, the leg, which turned the hats onto her back)
    for name, off in NR.roots:
        if not name.endswith('Hat_TopN_joint'): continue
        att = 6
        # the hat's root takes that matrix as it is (JOBJ_USER_DEF_MTX: its own SRT is skipped); its children chain on from it
        stack = []; HJ = hsdinspect.jobj_walk(NR, off, out=[])
        for hj in HJ:   # every joint's matrix first: a mesh can be skinned to a joint further down the hat (the Green bandana's band)
            del stack[hj['depth']:]
            M = W[att] if not stack else stack[-1] @ srt(hj['S'], hj['R'], hj['T']); stack.append(M); HAT[hj['off']] = (M, hj['inv'])
        for hj in HJ:
            M = HAT[hj['off']][0]; d = hj.get('dobj')
            while d is not None:
                yield di, (att, M, 'hat'), d; d = a.ptr(d + 4); di += 1
def pick_tex(t):   # the colour texture: the first UV-mapped one that lights diffuse (skips toon / reflection layers)
    best = None
    while t is not None:
        fl = a.u32(t + 0x40)
        if fl & 0xF == 0 and (fl & 0x10): return t
        if fl & 0xF == 0 and best is None: best = t
        t = a.ptr(t + 4)
    return best
for di, owner, d in dobjs():
    if di in HIDE: continue
    m = a.ptr(d + 8); t = pick_tex(a.ptr(m + 8)); mat = a.ptr(m + 0xC); refl = False
    if t is None:   # only a reflection-mapped texture (TObj coord 1, GX's view-space-normal texgen: Samus's visor): a matcap
        r = a.ptr(m + 8)
        while r is not None and a.u32(r + 0x40) & 0xF != 1: r = a.ptr(r + 4)
        t, refl = r, r is not None
    dif = np.array(list(a.data[mat + 4:mat + 8])) / 255.0; dif[3] = struct.unpack_from('>f', a.data, mat + 0xC)[0]
    tex = None
    if t is not None:
        if t not in texcache: texcache[t] = decode_tex(a, t)
        tex = t
    bump = None   # a bump layer (TObj flag BUMP, 1<<24: Giga Bowser's scales and hide): baked into a normal map (model)
    if t is not None and not refl:
        r = a.ptr(m + 8)
        while r is not None and not a.u32(r + 0x40) & 0x01000000: r = a.ptr(r + 4)
        if r is not None:
            if r not in texcache: texcache[r] = decode_tex(a, r)
            bump = r
    if SPEC_TINT and not isinstance(owner, int):
        if tex is not None and not HATCOL: HATCOL.append(texcache[t][..., :3].reshape(-1, 3).mean(0) / 255.0)
        elif tex is None and HATCOL: dif[:3] = HATCOL[0]
    P = []; N = []; U = []; J4 = []; W4 = []; T = []; two = False
    p = a.ptr(d + 0xC)
    while p is not None:
        flags, nd = struct.unpack_from('>HH', a.data, p + 0xC)
        # a hat face GX draws from both sides (no POBJ_CULLBACK): the Green bandana's flat tails
        two = two or (not isinstance(owner, int) and not flags & 0x8000)
        attrs = []; q = a.ptr(p + 8)
        while True:
            at = struct.unpack_from('>IIIIBBH', a.data, q)
            if at[0] == 0xFF: break
            attrs.append((at, a.ptr(q + 0x14))); q += 0x18
        envs = []
        el = a.ptr(p + 0x14); rig, RM = (owner, None) if isinstance(owner, int) else owner[:2]
        if not flags & 0x3000 and el is not None and el in OFF2I: rig = OFF2I[el]   # a rigid mesh bound to one joint
        if flags & 0x2000 and el is not None and RM is None:
            k = 0
            while a.ptr(el + 4 * k) is not None:
                e = a.ptr(el + 4 * k); ws = []; r = 0
                while a.ptr(e + 8 * r) is not None:
                    jo = a.ptr(e + 8 * r); w = struct.unpack_from('>f', a.data, e + 8 * r + 4)[0]
                    ws.append((OFF2I[jo], w)); r += 1
                envs.append(ws); k += 1
        HENV = []   # a hat mesh skinned to the hat's own joints (the Green bandana's long tails): one joint, the vertices are in its space
        if flags & 0x2000 and el is not None and RM is not None:
            k = 0
            while a.ptr(el + 4 * k) is not None:
                e = a.ptr(el + 4 * k); r = 0
                while a.ptr(e + 8 * r) is not None: r += 1
                HENV.append(HAT[a.ptr(e)][0] if r == 1 else RM); k += 1
        dl = a.ptr(p + 0x10); pos = dl; end = dl + nd * 32
        CT = {0: ('B', 1), 1: ('b', 1), 2: ('H', 2), 3: ('h', 2), 4: ('f', 4)}
        while pos < end:
            c = a.data[pos]
            if c == 0: pos += 1; continue
            prim = c & 0xF8; n = struct.unpack_from('>H', a.data, pos + 1)[0]; pos += 3
            vs = []
            for _ in range(n):
                v = {}
                for (name, typ, cnt, ctype, frac, _, stride), buf in attrs:
                    if typ == 1:
                        if name in (11, 12): pos += {0: 2, 1: 3, 2: 4, 3: 2, 4: 3, 5: 4}[ctype]
                        else: v[name] = a.data[pos]; pos += 1
                    else:
                        idx = a.data[pos] if typ == 2 else struct.unpack_from('>H', a.data, pos)[0]
                        pos += 1 if typ == 2 else 2
                        if name in (11, 12) or name > 14 and name != 25: continue
                        # (14: GX_VA_TEX1, a second UV set; 25: GX_VA_NBT, normal + binormal + tangent: Giga Bowser's bump-mapped meshes)
                        ncomp = {9: 3 if cnt else 2, 10: 3, 13: 2 if cnt else 1, 14: 2 if cnt else 1, 25: 9}.get(name, 0)
                        fmt, sz = CT[ctype]
                        vals = struct.unpack_from('>%d%s' % (ncomp, fmt), a.data, buf + idx * stride)
                        v[name] = np.array(vals, float) / (1 << frac if ctype != 4 else 1)
                if HENV:
                    ws = [(rig, 1.0)]; M = HENV[v.get(0, 0) // 3]
                elif envs:
                    ws = envs[v.get(0, 0) // 3]
                    if len(ws) == 1:   # one joint: the vertex is in that joint's space
                        M = BIND[ws[0][0]]
                    else: M = np.eye(4)   # several: already in the bind pose
                else:
                    ws = [(rig, 1.0)]; M = BIND[rig] if RM is None else RM
                pp = (M @ np.append(v[9], 1))[:3]; nn = M[:3, :3] @ (v[10] if 10 in v else v[25][:3] if 25 in v else np.array([0, 1, 0.]))
                ws = sorted(ws, key=lambda x: -x[1])[:4]; tot = sum(w for _, w in ws)
                jj = [x[0] for x in ws] + [0] * (4 - len(ws)); ww = [x[1] / tot for x in ws] + [0] * (4 - len(ws))
                vs.append((pp, nn, (v.get(13, np.zeros(2)), v.get(14, v.get(13, np.zeros(2)))), jj, ww))
            base = len(P)
            for pp, nn, uu, jj, ww in vs: P.append(pp); N.append(nn); U.append(uu); J4.append(jj); W4.append(ww)
            if prim == 0x90: T += [(base + k, base + k + 1, base + k + 2) for k in range(0, n - 2, 3)]
            elif prim == 0x80:
                for k in range(0, n - 3, 4): T += [(base + k, base + k + 1, base + k + 2), (base + k, base + k + 2, base + k + 3)]
            elif prim == 0x98: T += [((base + k, base + k + 1, base + k + 2) if k % 2 == 0 else (base + k + 1, base + k, base + k + 2)) for k in range(n - 2)]
        p = a.ptr(p + 4)
    if P:
        N = np.array(N); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
        # the texture transform, as HSD tobj.c MakeTextureMtx: uv' = (uv - T) * repeat / scale, T.y gaining scale / repeat
        # when wrap_t is mirror. Repeat tiles (Dedede's belly stripe, 16 times, mirrored); scale and translate stretch part of
        # the mesh's UVs over the whole image (Giga Bowser's body: scale 0.3-0.8). Each layer reads its own UV set (TObj +0xC).
        def texmtx(o):
            sx, sy = struct.unpack_from('>2f', a.data, o + 0x1C)[:2]; rs, rt = a.data[o + 0x3C], a.data[o + 0x3D]
            tx, ty = struct.unpack_from('>2f', a.data, o + 0x28)
            if a.u32(o + 0x38) == 2 and rt: ty += sy / rt
            return (rs / sx if abs(sx) > 1e-7 else 0.0, rt / sy if abs(sy) > 1e-7 else 0.0), (tx, ty), 0.0
        def apply(uv, M):
            (sx, sy), (tx, ty), _ = M
            return np.stack([(uv[:, 0] - tx) * sx, (uv[:, 1] - ty) * sy], 1).astype(np.float32)
        UVS = (np.array([u[0] for u in U], np.float32), np.array([u[1] for u in U], np.float32))
        uvset = lambda o: UVS[1] if a.u32(o + 0xC) == 5 else UVS[0]   # (TObj +0xC, its GXTexGenSrc: GX_TG_TEX0 4 / TEX1 5)
        RAW = uvset(t) if tex is not None and not refl else UVS[0]
        UV = RAW.copy(); wrap = (33071, 33071)
        if tex is not None and not refl:
            UV = apply(RAW, texmtx(t))
            wrap = tuple({0: 33071, 1: 10497, 2: 33648}.get(a.u32(t + o), 33071) for o in (0x34, 0x38))
        UV2 = None; bwrap = None
        if bump is not None and tex is not None and not refl:   # the bump layer: its own UV set and transform (TEXCOORD_1)
            UV2 = apply(uvset(bump), texmtx(bump))
            bwrap = tuple({0: 33071, 1: 10497, 2: 33648}.get(a.u32(bump + o), 33071) for o in (0x34, 0x38))
        prims.append(dict(pos=np.array(P, np.float32), nrm=N.astype(np.float32), uv=UV, wrap=wrap, j=np.array(J4, np.uint8), w=np.array(W4, np.float32),
                          tris=np.array(T, np.uint32)[:, ::-1].copy(), tex=tex, dif=dif, dobj=di, two=two, refl=refl, bump=bump, uv2=UV2, bwrap=bwrap,
                          spec=struct.unpack_from('>f', a.data, mat + 0x10)[0] if SPEC_ON and a.u32(m + 4) & 0x8 else None))   # GX winding is clockwise: flip for glTF
allp = np.concatenate([q['pos'] for q in prims]); print('mesh bounds', allp.min(0).round(2), allp.max(0).round(2), sum(len(q['tris']) for q in prims), 'tris')

# ---------- glTF writer ----------
class GLB:
    def __init__(s): s.bin = bytearray(); s.j = {'asset': {'version': '2.0', 'generator': 'pr_export'}, 'buffers': [{}], 'bufferViews': [], 'accessors': []}
    def view(s, b, target=None):
        while len(s.bin) % 4: s.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(s.bin), 'byteLength': len(b)}
        if target: v['target'] = target
        s.bin += b; s.j['bufferViews'].append(v); return len(s.j['bufferViews']) - 1
    def acc(s, arr, typ, ctype=5126, target=None, minmax=False, norm=False):
        arr = np.ascontiguousarray(arr)
        a = {'bufferView': s.view(arr.tobytes(), target), 'componentType': ctype, 'count': int(arr.shape[0]), 'type': typ}
        if norm: a['normalized'] = True
        if minmax: a['min'] = arr.reshape(arr.shape[0], -1).min(0).tolist(); a['max'] = arr.reshape(arr.shape[0], -1).max(0).tolist()
        s.j['accessors'].append(a); return len(s.j['accessors']) - 1
    def save(s, path):
        while len(s.bin) % 4: s.bin.append(0)
        s.j['buffers'][0]['byteLength'] = len(s.bin)
        js = json.dumps(s.j, separators=(',', ':')).encode()
        while len(js) % 4: js += b' '
        out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(s.bin)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(s.bin), 0x004E4942) + bytes(s.bin)
        open(path, 'wb').write(out); print('wrote', path, len(out))

REST_T = [np.array(j['T'], float) for j in JS]
REST_Q = [eul2q(j['R']) for j in JS]
def skeleton(g):
    nodes = []
    for i, jn in enumerate(JS):
        n = {'name': 'joint_%02d' % i, 'translation': REST_T[i].tolist(), 'rotation': REST_Q[i].tolist(), 'scale': list(jn['S'])}
        kids = [k for k in range(NJ) if PARENT[k] == i]
        if kids: n['children'] = kids
        nodes.append(n)
    g.j['nodes'] = nodes
    return nodes

def model(path):
    g = GLB(); nodes = skeleton(g)
    imgs = {}; g.j['images'] = []; g.j['textures'] = []; g.j['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}]; g.j['materials'] = []
    for t, im in texcache.items():
        b = io.BytesIO(); Image.fromarray(im).save(b, 'PNG')
        g.j['images'].append({'mimeType': 'image/png', 'bufferView': g.view(b.getvalue())})
        imgs[t] = len(g.j['images']) - 1
    texs = {}
    nimg = {}
    def bumpimg(q):   # the bump layer as a tangent-space normal map (GX's bump: its height's slope), on its own UVs
        key = q['bump']
        if key not in nimg:
            hb = texcache[key][..., :3].astype(float).mean(-1) / 255.0; bh, bw = hb.shape
            sx = (np.roll(hb, -1, 1) - np.roll(hb, 1, 1)) * 0.5 * bw / 64.0; sy = (np.roll(hb, -1, 0) - np.roll(hb, 1, 0)) * 0.5 * bh / 64.0
            N = np.stack([-sx * BUMP_K, sy * BUMP_K, np.ones_like(sx)], -1); N /= np.linalg.norm(N, axis=-1, keepdims=True)
            im = ((N * 0.5 + 0.5) * 255).round().astype(np.uint8)
            b = io.BytesIO(); Image.fromarray(im).save(b, 'PNG')
            g.j['images'].append({'mimeType': 'image/png', 'bufferView': g.view(b.getvalue())}); nimg[key] = len(g.j['images']) - 1
        return nimg[key]
    def texidx(t, wrap):   # one glTF texture per (image, wrap modes)
        if (t, wrap) not in texs:
            if wrap == (33071, 33071): smp = 0
            else: g.j['samplers'].append({'magFilter': 9729, 'minFilter': 9987, 'wrapS': wrap[0], 'wrapT': wrap[1]}); smp = len(g.j['samplers']) - 1
            g.j['textures'].append({'sampler': smp, 'source': imgs[t]}); texs[(t, wrap)] = len(g.j['textures']) - 1
        return texs[(t, wrap)]
    ps = []
    for q in prims:
        alpha = q['tex'] is not None and (texcache[q['tex']][..., 3] < 250).any()
        mt = {'name': 'dobj_%d' % q['dobj'], 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 1, 'baseColorFactor': [1, 1, 1, 1]}}
        if q['tex'] is not None: mt['pbrMetallicRoughness']['baseColorTexture'] = {'index': texidx(q['tex'], q.get('wrap', (33071, 33071)))}
        if q['tex'] is not None and q.get('uv2') is not None:
            img = bumpimg(q); wr = q.get('bwrap') or (33071, 33071); texs.setdefault(('n', img, wr), None)
            if texs[('n', img, wr)] is None:
                smp = 0 if wr == (33071, 33071) else len(g.j['samplers'])
                if smp: g.j['samplers'].append({'magFilter': 9729, 'minFilter': 9987, 'wrapS': wr[0], 'wrapT': wr[1]})
                g.j['textures'].append({'sampler': smp, 'source': img}); texs[('n', img, wr)] = len(g.j['textures']) - 1
            mt['normalTexture'] = {'index': texs[('n', img, wr)], 'texCoord': 1}
        else: mt['pbrMetallicRoughness']['baseColorFactor'] = [float(x) for x in q['dif'][:3]] + [float(min(1, max(0, q['dif'][3])))]
        if q['tex'] is None and q['dif'][3] < 0.99: mt['alphaMode'] = 'BLEND'
        if alpha: mt['alphaMode'] = 'MASK'; mt['alphaCutoff'] = 0.5
        if q.get('two'): mt['doubleSided'] = True
        if q.get('spec'): mt['extras'] = {'spec': float(q['spec'])}   # MSPEC=1: Melee's specular render mode (MObj RENDER_SPECULAR), its shininess: rig.js draws it Phong
        if q.get('uv2') is not None: mt.setdefault('extras', {})['bumpUv'] = 1   # rig.js points the normal map at TEXCOORD_1
        if q.get('refl'): mt['extras'] = {'matcap': True}   # rig.js draws it with a skinned MeshMatcapMaterial
        g.j['materials'].append(mt)
        attrs = {'POSITION': g.acc(q['pos'], 'VEC3', target=34962, minmax=True), 'NORMAL': g.acc(q['nrm'], 'VEC3', target=34962),
                 'TEXCOORD_0': g.acc(q['uv'], 'VEC2', target=34962), **({'TEXCOORD_1': g.acc(q['uv2'], 'VEC2', target=34962)} if q.get('uv2') is not None else {}), 'JOINTS_0': g.acc(q['j'], 'VEC4', 5121, 34962), 'WEIGHTS_0': g.acc(q['w'], 'VEC4', target=34962)}
        ps.append({'attributes': attrs, 'indices': g.acc(q['tris'].reshape(-1), 'SCALAR', 5125, 34963), 'material': len(g.j['materials']) - 1})
    g.j['meshes'] = [{'name': 'mesh_00', 'primitives': ps}]
    ibm = np.array([np.linalg.inv(BIND[i]).T.reshape(-1) for i in range(NJ)], np.float32)
    g.j['skins'] = [{'joints': list(range(NJ)), 'inverseBindMatrices': g.acc(ibm, 'MAT4'), 'skeleton': 0}]
    nodes.append({'name': 'mesh_00', 'mesh': 0, 'skin': 0})
    nodes.append({'name': 'armature', 'children': [0, NJ]})
    g.j['scenes'] = [{'nodes': [NJ + 1]}]; g.j['scene'] = 0
    g.save(path)

# ---------- animations ----------
# MDYN=1: Melee's dynamics bones (ftData +0x2C: {count, [bone_id, {params, chain count, pos}] x 0x18}; decomp ftdynamics.c)
# are driven by physics in game, which overrides their animation tracks: Giga Bowser's hair (joint 49, chain of 2) is keyed
# flipped up over his face in every clip. Those chains keep their rest pose here instead
DYN = set()
if os.environ.get('MDYN') == '1':
    _dy = PL.ptr(FT + 0x2C)
    if _dy is not None:
        _arr = PL.ptr(_dy + 4)
        for _i in range(PL.u32(_dy)):
            _b, _c = PL.u32(_arr + 0x18 * _i), PL.u32(_arr + 0x18 * _i + 8); _j = _b
            for _k in range(_c):   # the chain: the bone, then its first child down
                DYN.add(_j); _kids = [k for k in range(NJ) if PARENT[k] == _j]
                if not _kids: break
                _j = _kids[0]
    print('dynamics bones (rest pose)', sorted(DYN))
def reduce_keys(vals, tol):
    """greedy: keep frames so linear interpolation stays within tol on every component"""
    n = len(vals)
    if n <= 2: return list(range(n))
    if np.abs(vals - vals[0]).max() <= tol: return [0]
    keys = [0]; s = 0
    while s < n - 1:
        e = s + 1
        while e + 1 < n:
            c = e + 1; t = (np.arange(s, c + 1) - s) / (c - s)
            lin = vals[s] + (vals[c] - vals[s]) * t[:, None]
            if np.abs(lin - vals[s:c + 1]).max() > tol: break
            e = c
        keys.append(e); s = e
    return keys
def clip(g, name, ft, strip_xz, mod=None):
    n, R, T, S = sample(ft)
    if mod: n, R, T, S = mod(n, R, T, S)
    for ji in DYN: R[:, ji] = JS[ji]['R']; T[:, ji] = JS[ji]['T']   # (MDYN: physics bones keep their rest pose)
    T = T.copy()
    T[:, 2] += T[:, 1]; T[:, 1] = 0          # TransN's translation folded into XRotN (the hips bone)
    if strip_xz: T[:, 2, 0] = T[0, 2, 0]; T[:, 2, 2] = T[0, 2, 2]
    Q = eul2q_arr(R)
    for f in range(1, n + 1):                 # keep quaternions in one hemisphere
        flip = (Q[f] * Q[f - 1]).sum(-1) < 0; Q[f][flip] *= -1
    times = np.arange(n + 1, dtype=np.float32) / 60.0
    ch = []; sm = []
    for ji in range(1, NJ):
        for path, vals, typ, tol in (('rotation', Q[:, ji], 'VEC4', 0.0015), ('translation', T[:, ji], 'VEC3', 0.01)):
            if path == 'translation' and np.abs(vals - REST_T[ji]).max() < 1e-4 and ji != 2: continue
            if path == 'rotation' and np.abs(vals - REST_Q[ji]).max() < 1e-5 and np.abs(vals + REST_Q[ji]).max() > 1e-5 and ji != 2: continue
            ks = reduce_keys(vals, tol)
            if len(ks) == 1 and ji != 2: ks = [0]
            if ks[-1] != n and len(ks) > 1: ks.append(n)
            inp = g.acc(times[ks], 'SCALAR', minmax=True); outp = g.acc(vals[ks].astype(np.float32), typ)
            sm.append({'input': inp, 'output': outp, 'interpolation': 'LINEAR'})
            ch.append({'sampler': len(sm) - 1, 'target': {'node': ji, 'path': path}})
        if np.abs(S[:, ji] - 1).max() > 1e-3:
            ks = reduce_keys(S[:, ji], 0.005); ks = ks if ks[-1] == n or len(ks) == 1 else ks + [n]
            sm.append({'input': g.acc(times[ks], 'SCALAR', minmax=True), 'output': g.acc(S[ks, ji].astype(np.float32), 'VEC3'), 'interpolation': 'LINEAR'})
            ch.append({'sampler': len(sm) - 1, 'target': {'node': ji, 'path': 'scale'}})
    g.j.setdefault('animations', []).append({'name': name, 'channels': ch, 'samplers': sm})
    return n

ACT = {short(nm): (a_, s_) for k, nm, a_, s_ in ACTIONS if nm}
BYI = {k: (a_, s_) for k, nm, a_, s_ in ACTIONS if nm}
DEM = {short(nm): (a_, s_) for k, nm, a_, s_ in DEMO if nm}
# engine clip name -> Melee action (name, or index for the duplicates), and whether its x/z travel is stripped
LOCO = dict(idle=['Wait1', 'Wait'], walk_slow='WalkSlow', walk_middle='WalkMiddle', walk_fast='WalkFast', dash='Dash', run='Run', skid='RunBrake', turn='Turn', turn_run='TurnRun',
  jumpsquat=15, rise_forward='JumpF', rise_back='JumpB', fall='Fall', fall_forward='FallF', fall_back='FallB',
  double_jump_forward='JumpAerialF', double_jump_back='JumpAerialB',
  double_jump_fall='FallAerial', double_jump_fall_forward='FallAerialF', double_jump_fall_back='FallAerialB', land=35,
  crouch_start='Squat', crouch=['SquatWait1', 'SquatWait'], crouch_end='SquatRv', shield_start='GuardOn', shield='Guard', shield_end='GuardOff', shield_stun='GuardDamage',
  airdodge='EscapeAir', helpless_fall='FallSpecial', helpless_fall_forward='FallSpecialF', helpless_fall_back='FallSpecialB',
  tumble_up='DamageFlyHi', tumble_mid='DamageFlyN', tumble_down='DamageFlyLw', tumble_top='DamageFlyTop', tumble_spin='DamageFlyRoll', tumble_fall=1,
  grabbed_high_pulled='CapturePulledHi', grabbed_high='CaptureWaitHi', grabbed_high_hit='CaptureDamageHi', grabbed_low_pulled='CapturePulledLw', grabbed_low='CaptureWaitLw',
  grabbed_low_hit='CaptureDamageLw', grabbed_release='CaptureCut', grabbed_escape_jump='CaptureJump', grab_hold='CatchWait', grab_release='CatchCut',
  ledge_grab='CliffCatch', ledge_hang=['CliffWait', 'CliffWait1'], ledge_hang_2=['CliffWait2', 'CliffWait'], knockdown_spot_down=['DownSpotD', 'DownSpotU'], knockdown_lying_up='DownWaitU', knockdown_lying_down='DownWaitD', sleep_start='FuraSleepStart', sleep='FuraSleepLoop', sleep_end='FuraSleepEnd', taunt=['AppealR', 'Appeal'])
for p in ('Hi', 'N', 'Lw', 'Air'):
    for i in (1, 2, 3): LOCO['hitstun_%s%d' % ({'Hi': 'high', 'N': 'mid', 'Lw': 'low', 'Air': 'air'}[p], i)] = 'Damage%s%d' % (p, i)
MOVES = dict(roll_forward='EscapeF', roll_back='EscapeB', spotdodge='EscapeN',
  jab1='Attack11', jab2='Attack12', jab3='Attack13', rapidjabs_start='Attack100Start', rapidjabs_loop='Attack100Loop', rapidjabs_end='Attack100End', dashattack='AttackDash', ftilt_h='AttackS3Hi', ftilt_mh='AttackS3HiS', ftilt_m=['AttackS3S', 'AttackS3', 'AttackS31'], ftilt_ml='AttackS3LwS', ftilt_l='AttackS3Lw', utilt='AttackHi3', dtilt='AttackLw3',
  fsmash_h='AttackS4Hi', fsmash_m=['AttackS4S', 'AttackS4', 'AttackS41'], fsmash_l='AttackS4Lw', usmash='AttackHi4', dsmash='AttackLw4', nair='AttackAirN', fair='AttackAirF', bair='AttackAirB', uair='AttackAirHi', dair='AttackAirLw',
  nair_landing='LandingAirN', fair_landing='LandingAirF', bair_landing='LandingAirB', uair_landing='LandingAirHi', dair_landing='LandingAirLw',
  grab='Catch', dashgrab='CatchDash', pummel='CatchAttack', fthrow='ThrowF', bthrow='ThrowB', uthrow='ThrowHi', dthrow='ThrowLw',
  ledge_getup='CliffClimbQuick', ledge_getup_slow='CliffClimbSlow', ledge_attack='CliffAttackQuick', ledge_attack_slow='CliffAttackSlow', ledge_roll='CliffEscapeQuick',
  ledge_roll_slow='CliffEscapeSlow', ledge_jump_1='CliffJumpQuick1', ledge_jump_2='CliffJumpQuick2', ledge_jump_slow_1='CliffJumpSlow1', ledge_jump_slow_2='CliffJumpSlow2',
  knockdown_bounce_up='DownBoundU', knockdown_bounce_down='DownBoundD', knockdown_hit_up='DownDamageU', knockdown_hit_down='DownDamageD', knockdown_spot_up=['DownSpotU', 'DownSpotD'],
  getup_up='DownStandU', getup_down='DownStandD', getup_attack_up='DownAttackU', getup_attack_down='DownAttackD', getup_roll_forward_up='DownFowardU', getup_roll_forward_down='DownFowardD',
  getup_roll_back_up='DownBackU', getup_roll_back_down='DownBackD', tech_inplace='Passive', tech_roll_forward='PassiveStandF', tech_roll_back='PassiveStandB',
  tech_wall='PassiveWall', tech_walljump='PassiveWallJump', tech_ceiling='PassiveCeil')
def src_of(src):
    for s in (src if isinstance(src, list) else [src]):
        if isinstance(s, int): return BYI.get(s)
        if s in ACT: return ACT[s]
    return None
def anims(path):
    g = GLB(); skeleton(g); g.j['scenes'] = [{'nodes': [0]}]; g.j['scene'] = 0
    lens = {}
    for tab, strip in ((LOCO, True), (MOVES, False)):
        for name, src in tab.items():
            r = src_of(src)
            if not r: print('  no action for', name, src); continue
            lens[name] = clip(g, name, figa(AJ, *r), strip and name not in SPEC.get('keep_xz', []))
    # smash charge holds: one frame of the attack, at the frame its charge holds on (frame data chargeFrame)
    _fdt = open(r'C:/Users/shaya/Documents/apollo/feebling game/src/characters/%s-frames.js' % ID, encoding='utf-8').read()
    _fd = json.loads(_fdt[_fdt.index('= {') + 2:_fdt.rindex('}') + 1])
    CH = {k + '_charge': (k, v['chargeFrame']) for k, v in _fd.items() if v and v.get('chargeFrame') and k in MOVES}
    CH.update({k: tuple(v) for k, v in SPEC.get('charge', {}).items()})
    for name, (base, f) in CH.items():
        r = src_of(MOVES.get(base)) if base in MOVES else None
        if not r: continue
        def one(n, R, T, S, f=f): k = min(n, max(0, f - 1)); return 1, R[[k, k]], T[[k, k]], S[[k, k]]
        lens[name] = clip(g, name, figa(AJ, *r), False, one)
    # Arena's idle facing ahead (SPEC idle_front: [frames, joint]): Melee's Wait turns that joint toward the camera
    if 'idle_front' in SPEC:
        end, jn = SPEC['idle_front']
        def front(n, R, T, S):
            R, T, S = R[:end + 1].copy(), T[:end + 1], S[:end + 1]; R[:, jn, 1] = 0; R[end] = R[0]
            return end, R, T, S
        lens['idle_front'] = clip(g, 'idle_front', figa(AJ, *src_of(LOCO['idle'])), True, front)
    # SPEC overlay: { name: [source, base, [joints]] }: the source clip with those joints held at the base clip's first
    # frame (Ganondorf's sword_jab_air: the beam sword's Swing1 over his fall's legs)
    for name, (src, base, js) in SPEC.get('overlay', {}).items():
        _, Rb, Tb, Sb = sample(figa(AJ, *src_of(base)))
        def over(n, R, T, S, Rb=Rb, Tb=Tb, Sb=Sb, js=js):
            R, T, S = R.copy(), T.copy(), S.copy()
            for ji in js: R[:, ji] = Rb[0, ji]; T[:, ji] = Tb[0, ji]; S[:, ji] = Sb[0, ji]
            return n, R, T, S
        lens[name] = clip(g, name, figa(AJ, *src_of(src)), False, over)
    VIC = {'victory%d' % i: 'Win%d' % i for i in (1, 2, 3)}; VIC.update({'victory%d_loop' % i: ['Win%dWait' % i, 'Win%dWait1' % i] for i in (1, 2, 3)})
    VIC.update(SPEC.get('victory', {}))
    for name, src in VIC.items():
        s = next((x for x in (src if isinstance(src, list) else [src]) if x in DEM), None)
        if s: lens[name] = clip(g, name, figa(RST, *DEM[s]), True)
    g.save(path)
    return lens

import json as _j
SPEC = _j.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mspec.json')))[ID]
for k, v in SPEC.get('clips', {}).items(): MOVES[k] = v
for k in SPEC.get('drop', []): LOCO.pop(k, None); MOVES.pop(k, None)
if MODE in ('all', 'model'):
    model(os.path.join(OUT, sys.argv[4] if len(sys.argv) > 4 else ID + '.glb'))
    scale = struct.unpack_from('>f', PL.data, PL.ptr(FT) + 0x8C)[0]
    ys = np.concatenate([q['pos'][:, 1] for q in prims]); print('height', round(float((ys.max() - ys.min()) * scale), 3), 'scale', scale)
if MODE in ('all', 'anims'):
    lens = anims(os.path.join(OUT, ID + '-anims.glb'))
    json.dump(lens, open(os.path.join(OUT, 'clip-lengths.json'), 'w'), indent=0)
    print(len(lens), 'clips')
