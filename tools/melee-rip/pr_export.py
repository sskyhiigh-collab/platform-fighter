# Jigglypuff: Melee PlPrNr.dat (model) + PlPrAJ.dat / GmRstMPr.dat (animations) -> jigglypuff.glb / jigglypuff-anims.glb
# Joints keep Melee's JObj order as joint_NN (the frame data's bone numbers). TransN's (joint_01) translation is folded
# into joint_02 so the hips bone carries the root motion; locomotion clips lose their x/z travel (Melee moves those by physics).
import sys, struct, json, io, os
import numpy as np
from PIL import Image
from pr_lib import *

OUT = sys.argv[1]
HIDE = {7, 8, 9, 10}   # the low-poly DObjs (ftData model lookup 'lo')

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
def decode_tex(a, t):
    img = a.ptr(t + 0x4C); data = a.ptr(img); w, h, fmt = struct.unpack_from('>HHI', a.data, img + 4)
    if fmt == 14: return cmpr(a.data[data:], w, h)
    if fmt == 9: return ci8(a.data[data:], w, h, palette(a, a.ptr(t + 0x50)))
    raise Exception('tex fmt %d' % fmt)

# ---------- joints at rest ----------
def srt(S, R, T):
    M = np.eye(4); M[:3, :3] = xform.rot(*R) @ np.diag(S); M[:3, 3] = T; return M
W = [None] * NJ
for i, j in enumerate(JS):
    L = srt(j['S'], j['R'], j['T']); W[i] = W[PARENT[i]] @ L if PARENT[i] >= 0 else L
def read_inv(o):
    M = np.eye(4); M[:3] = np.array(struct.unpack_from('>12f', NR.data, o)).reshape(3, 4); return M

# ---------- meshes (envelope skinning, like the game) ----------
a = NR
prims = []; texcache = {}
d = JS[0]['dobj']; di = 0
while d is not None:
    if di in HIDE: d = a.ptr(d + 4); di += 1; continue
    m = a.ptr(d + 8); t = a.ptr(m + 8); mat = a.ptr(m + 0xC)
    dif = np.array(list(a.data[mat + 4:mat + 8])) / 255.0
    tex = None
    if t is not None:
        if t not in texcache: texcache[t] = decode_tex(a, t)
        tex = t
    P = []; N = []; U = []; J4 = []; W4 = []; T = []
    p = a.ptr(d + 0xC)
    while p is not None:
        flags, nd = struct.unpack_from('>HH', a.data, p + 0xC)
        attrs = []; q = a.ptr(p + 8)
        while True:
            at = struct.unpack_from('>IIIIBBH', a.data, q)
            if at[0] == 0xFF: break
            attrs.append((at, a.ptr(q + 0x14))); q += 0x18
        envs = []
        el = a.ptr(p + 0x14)
        if flags & 0x2000 and el is not None:
            k = 0
            while a.ptr(el + 4 * k) is not None:
                e = a.ptr(el + 4 * k); ws = []; r = 0
                while a.ptr(e + 8 * r) is not None:
                    jo = a.ptr(e + 8 * r); w = struct.unpack_from('>f', a.data, e + 8 * r + 4)[0]
                    ws.append((OFF2I[jo], w)); r += 1
                envs.append(ws); k += 1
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
                        if name in (11, 12) or name > 13: continue
                        ncomp = {9: 3 if cnt else 2, 10: 3, 13: 2 if cnt else 1}.get(name, 0)
                        fmt, sz = CT[ctype]
                        vals = struct.unpack_from('>%d%s' % (ncomp, fmt), a.data, buf + idx * stride)
                        v[name] = np.array(vals, float) / (1 << frac if ctype != 4 else 1)
                if envs:
                    ws = envs[v.get(0, 0) // 3]
                    if len(ws) == 1:   # one joint: the vertex is in that joint's space
                        M = W[ws[0][0]]
                    else: M = np.eye(4)   # several: already in the bind pose
                else:
                    ws = [(0, 1.0)]; M = W[0]
                pp = (M @ np.append(v[9], 1))[:3]; nn = M[:3, :3] @ v.get(10, np.array([0, 1, 0.]))
                ws = sorted(ws, key=lambda x: -x[1])[:4]; tot = sum(w for _, w in ws)
                jj = [x[0] for x in ws] + [0] * (4 - len(ws)); ww = [x[1] / tot for x in ws] + [0] * (4 - len(ws))
                vs.append((pp, nn, v.get(13, np.zeros(2)), jj, ww))
            base = len(P)
            for pp, nn, uu, jj, ww in vs: P.append(pp); N.append(nn); U.append(uu); J4.append(jj); W4.append(ww)
            if prim == 0x90: T += [(base + k, base + k + 1, base + k + 2) for k in range(0, n - 2, 3)]
            elif prim == 0x80:
                for k in range(0, n - 3, 4): T += [(base + k, base + k + 1, base + k + 2), (base + k, base + k + 2, base + k + 3)]
            elif prim == 0x98: T += [((base + k, base + k + 1, base + k + 2) if k % 2 == 0 else (base + k + 1, base + k, base + k + 2)) for k in range(n - 2)]
        p = a.ptr(p + 4)
    if P:
        N = np.array(N); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
        prims.append(dict(pos=np.array(P, np.float32), nrm=N.astype(np.float32), uv=np.array(U, np.float32), j=np.array(J4, np.uint8), w=np.array(W4, np.float32),
                          tris=np.array(T, np.uint32)[:, ::-1].copy(), tex=tex, dif=dif, dobj=di))   # GX winding is clockwise: flip for glTF
    d = a.ptr(d + 4); di += 1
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
        g.j['textures'].append({'sampler': 0, 'source': len(g.j['images']) - 1}); imgs[t] = len(g.j['textures']) - 1
    ps = []
    for q in prims:
        alpha = q['tex'] is not None and (texcache[q['tex']][..., 3] < 250).any()
        mt = {'name': 'dobj_%d' % q['dobj'], 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 1, 'baseColorFactor': [1, 1, 1, 1]}}
        if q['tex'] is not None: mt['pbrMetallicRoughness']['baseColorTexture'] = {'index': imgs[q['tex']]}
        if alpha: mt['alphaMode'] = 'MASK'; mt['alphaCutoff'] = 0.5
        g.j['materials'].append(mt)
        attrs = {'POSITION': g.acc(q['pos'], 'VEC3', target=34962, minmax=True), 'NORMAL': g.acc(q['nrm'], 'VEC3', target=34962),
                 'TEXCOORD_0': g.acc(q['uv'], 'VEC2', target=34962), 'JOINTS_0': g.acc(q['j'], 'VEC4', 5121, 34962), 'WEIGHTS_0': g.acc(q['w'], 'VEC4', target=34962)}
        ps.append({'attributes': attrs, 'indices': g.acc(q['tris'].reshape(-1), 'SCALAR', 5125, 34963), 'material': len(g.j['materials']) - 1})
    g.j['meshes'] = [{'name': 'mesh_00', 'primitives': ps}]
    ibm = np.array([np.linalg.inv(W[i]).T.reshape(-1) for i in range(NJ)], np.float32)
    g.j['skins'] = [{'joints': list(range(NJ)), 'inverseBindMatrices': g.acc(ibm, 'MAT4'), 'skeleton': 0}]
    nodes.append({'name': 'mesh_00', 'mesh': 0, 'skin': 0})
    nodes.append({'name': 'armature', 'children': [0, NJ]})
    g.j['scenes'] = [{'nodes': [NJ + 1]}]; g.j['scene'] = 0
    g.save(path)

# ---------- animations ----------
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
LOCO = dict(idle='Wait', walk_slow='WalkSlow', walk_middle='WalkMiddle', walk_fast='WalkFast', dash='Dash', run='Run', skid='RunBrake', turn='Turn', turn_run='TurnRun',
  jumpsquat=15, rise_forward='JumpF', rise_back='JumpB', fall='Fall', fall_forward='FallF', fall_back='FallB',
  double_jump_forward=295, double_jump_back=295, double_jump_forward_2=296, double_jump_forward_3=297, double_jump_forward_4=298, double_jump_forward_5=299,
  double_jump_fall='FallAerial', double_jump_fall_forward='FallAerialF', double_jump_fall_back='FallAerialB', land=35,
  crouch_start='Squat', crouch='SquatWait1', crouch_end='SquatRv', shield_start='GuardOn', shield='Guard', shield_end='GuardOff', shield_stun='GuardDamage',
  airdodge='EscapeAir', helpless_fall='FallSpecial', helpless_fall_forward='FallSpecialF', helpless_fall_back='FallSpecialB',
  tumble_up='DamageFlyHi', tumble_mid='DamageFlyN', tumble_down='DamageFlyLw', tumble_top='DamageFlyTop', tumble_spin='DamageFlyRoll', tumble_fall=1,
  grabbed_high_pulled='CapturePulledHi', grabbed_high='CaptureWaitHi', grabbed_high_hit='CaptureDamageHi', grabbed_low_pulled='CapturePulledLw', grabbed_low='CaptureWaitLw',
  grabbed_low_hit='CaptureDamageLw', grabbed_release='CaptureCut', grabbed_escape_jump='CaptureJump', grab_hold='CatchWait', grab_release='CatchCut',
  ledge_grab='CliffCatch', ledge_hang='CliffWait', knockdown_lying_up='DownWaitU', knockdown_lying_down='DownWaitD', sleep_start='FuraSleepStart', sleep='FuraSleepLoop', sleep_end='FuraSleepEnd', taunt='AppealR')
for p in ('Hi', 'N', 'Lw', 'Air'):
    for i in (1, 2, 3): LOCO['hitstun_%s%d' % ({'Hi': 'high', 'N': 'mid', 'Lw': 'low', 'Air': 'air'}[p], i)] = 'Damage%s%d' % (p, i)
MOVES = dict(roll_forward='EscapeF', roll_back='EscapeB', spotdodge='EscapeN',
  jab1='Attack11', jab2='Attack12', dashattack='AttackDash', ftilt_h='AttackS3Hi', ftilt_m='AttackS3S', ftilt_l='AttackS3Lw', utilt='AttackHi3', dtilt='AttackLw3',
  fsmash_m='AttackS4', usmash='AttackHi4', dsmash='AttackLw4', nair='AttackAirN', fair='AttackAirF', bair='AttackAirB', uair='AttackAirHi', dair='AttackAirLw',
  nair_landing='LandingAirN', fair_landing='LandingAirF', bair_landing='LandingAirB', uair_landing='LandingAirHi', dair_landing='LandingAirLw',
  grab='Catch', dashgrab='CatchDash', pummel='CatchAttack', fthrow='ThrowF', bthrow='ThrowB', uthrow='ThrowHi', dthrow='ThrowLw',
  ledge_getup='CliffClimbQuick', ledge_getup_slow='CliffClimbSlow', ledge_attack='CliffAttackQuick', ledge_attack_slow='CliffAttackSlow', ledge_roll='CliffEscapeQuick',
  ledge_roll_slow='CliffEscapeSlow', ledge_jump_1='CliffJumpQuick1', ledge_jump_2='CliffJumpQuick2', ledge_jump_slow_1='CliffJumpSlow1', ledge_jump_slow_2='CliffJumpSlow2',
  knockdown_bounce_up='DownBoundU', knockdown_bounce_down='DownBoundD', knockdown_hit_up='DownDamageU', knockdown_hit_down='DownDamageD', knockdown_spot_up='DownSpotU',
  getup_up='DownStandU', getup_down='DownStandD', getup_attack_up='DownAttackU', getup_attack_down='DownAttackD', getup_roll_forward_up='DownFowardU', getup_roll_forward_down='DownFowardD',
  getup_roll_back_up='DownBackU', getup_roll_back_down='DownBackD', tech_inplace='Passive', tech_roll_forward='PassiveStandF', tech_roll_back='PassiveStandB',
  tech_wall='PassiveWall', tech_walljump='PassiveWallJump', tech_ceiling='PassiveCeil',
  nspecial_start=300, nspecial_charge=302, nspecial_roll=302, nspecial_end=306, nspecial_start_air=308, nspecial_charge_air=310, nspecial_roll_air=310, nspecial_end_air=314, nspecial_turn=316,
  sspecial=317, sspecial_air=318, uspecial=321, uspecial_air=322, dspecial=325, dspecial_air=326)
def anims(path):
    g = GLB(); skeleton(g); g.j['scenes'] = [{'nodes': [0]}]; g.j['scene'] = 0
    lens = {}
    for tab, strip in ((LOCO, True), (MOVES, False)):
        for name, src in tab.items():
            a_, s_ = BYI[src] if isinstance(src, int) else ACT[src]
            lens[name] = clip(g, name, figa(AJ, a_, s_), strip)
    # Arena's idle: Melee's Wait holds HipN (joint 4) turned 50 degrees toward the camera, and swings it to the other side
    # at frame ~212. Frames 0-116 (two bobs, before the swing; the pose at 116 meets frame 0) with that turn taken out,
    # so she faces straight ahead and bobs the same way
    def front(n, R, T, S, end=116):
        R, T, S = R[:end + 1].copy(), T[:end + 1], S[:end + 1]; R[:, 4, 1] = 0; R[end] = R[0]
        return end, R, T, S
    a_, s_ = ACT['Wait']; lens['idle_front'] = clip(g, 'idle_front', figa(AJ, a_, s_), True, front)
    for i in (1, 2, 3):
        for suf, src in (('', 'Win%d' % i), ('_loop', 'Win%dWait' % i)):
            a_, s_ = DEM[src]; lens['victory%d%s' % (i, suf)] = clip(g, 'victory%d%s' % (i, suf), figa(RST, a_, s_), True)
    g.save(path)
    return lens

model(os.path.join(OUT, 'jigglypuff.glb'))
lens = anims(os.path.join(OUT, 'jigglypuff-anims.glb'))
json.dump(lens, open(os.path.join(OUT, 'clip-lengths.json'), 'w'), indent=0)
print(len(lens), 'clips')
