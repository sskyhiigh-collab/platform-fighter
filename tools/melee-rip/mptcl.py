# Melee's particle banks, for src/fighter/ptcl.js: py mptcl.py <Ef code> ... (e.g. Co Ca Fx), or `all` for every bank the
# game's fighters use. Writes models/effects/ptcl-<code>.json and ptcl-<code>.png (the bank's textures in one atlas).
#
# An Ef<xx>Data.dat's root (ef/types.h EffectDataTable) points at the particle command bank and the texture bank; their
# inner pointers are offsets from each bank's start (particle.c psInitDataBankLocate adds the base at load).
#   cmd bank (version 0x40-0x43): u16 version, s32 first id (+4), s32 count (+8), then count offsets to HSD_PSCmdList
#     (psstructs.h, 0x3C bytes then the particle command bytes): ids first .. first + count - 1, so a gfx id is the index.
#   tex bank: s32 group count, then offsets to HSD_PSTexGroup { num, fmt, tlutfmt, width, height, u16 palnum, u16 palflag,
#     num image offsets, then the palettes' offsets (C4 / C8 only: one if palflag & 1, else palnum, else num) }.
# JSON: { bank, first, gens: [null | [type, texGroup, genLife, life, kind, grav, fric, vx, vy, vz, radius, angle, random,
#   size, param1, param2, param3, base64 command bytes]], tex: [null | { w, h, fmt, n, palflag, rects: [[x, y, w, h] per pose],
#   pals: [[rect per pose] per palette] (CI groups with more than one palette: the image under palette p) }], aw, ah }.
# A CI pose's default palette is as psdisp.c picks it: palette 0 for a common-TLUT group (palflag -> kind ComTLUT), else
# the pose's own. The bank index is the Ef file's place in efAsync_DatEntries (efasync.c).
import sys, os, struct, json, base64
import numpy as np
from PIL import Image
sys.path.insert(0, r'C:/Users/shaya/Documents/little mac wip/tools')
from hsd import Archive
import mrip_tex as T

F = r'C:/Users/shaya/Documents/Games/melee/melee ace filesystem/files/'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'models', 'effects')
BANKS = ['Co', 'Mr', 'Ss', 'Fx', 'Ca', 'Kb', 'Lk', 'Pk', 'Dk', 'Ys', 'Ns', 'Pr', 'Kp', 'Mt', 'Ic', 'Pe', 'Ms', 'Zd', 'Lg', 'Gn']
FIGHTERS = ['Co', 'Mr', 'Ss', 'Fx', 'Ca', 'Pk', 'Dk', 'Ns', 'Pr', 'Pe', 'Ms', 'Zd', 'Lg', 'Gn', 'Lk']

def pal16(a, off, n, fmt):   # n u16 palette entries (mrip.py palette(), from an offset)
    raw = struct.unpack_from('>%dH' % n, a.data, off); out = np.zeros((n, 4), np.uint8)
    for i, v in enumerate(raw):
        if fmt == 1: out[i, :3] = T._565(v); out[i, 3] = 255
        elif fmt == 0: out[i] = (v & 0xFF, v & 0xFF, v & 0xFF, v >> 8)
        else:
            if v & 0x8000: out[i] = (((v >> 10) & 31) * 255 // 31, ((v >> 5) & 31) * 255 // 31, (v & 31) * 255 // 31, 255)
            else: out[i] = (((v >> 8) & 15) * 17, ((v >> 4) & 15) * 17, (v & 15) * 17, ((v >> 12) & 7) * 255 // 7)
    return out

def decode(a, img, w, h, fmt, pal, pfmt):
    data = a.data[img:]
    if fmt == 14: return T.cmpr(data, w, h)
    if fmt in (8, 9):
        P = pal16(a, pal, 16 if fmt == 8 else 256, pfmt)
        if fmt == 9: return T.ci8(data, w, h, P)
        raw, W, H = T.tiles(data, w, h, 8, 8, 4); v = np.stack([raw >> 4, raw & 15], 1).reshape(-1)
        return P[np.clip(T.untile(v, W, H, 8, 8), 0, len(P) - 1)][:h, :w]
    # the other formats through decode_tex: a stand-in archive whose TObj (at t) points at an ImageDesc (at o) over the image
    class A: pass
    o = len(a.data); t = o + 0x100; s = A(); s.data = bytes(a.data) + struct.pack('>IHHI', img, w, h, fmt)
    s.ptr = lambda q: o if q == t + 0x4C else (img if q == o else None)
    return T.decode_tex(s, t)

def rip(code):
    bank = BANKS.index(code)
    a = Archive(open(F + 'Ef%sData.dat' % code, 'rb').read())
    t = a.roots[0][1]; cb, tb = a.ptr(t), a.ptr(t + 4)
    if cb is None: print(code, 'no particle banks'); return
    ver = struct.unpack_from('>H', a.data, cb)[0]
    if ver == 0: first, n, base = 0, a.u32(cb + 4), cb + 8
    else: first, n, base = a.u32(cb + 4), a.u32(cb + 8), cb + 12
    offs = [a.u32(base + 4 * i) for i in range(n)]
    starts = sorted(set(cb + o for o in offs if o)) + [tb if tb > cb else len(a.data)]
    gens = []
    for o in offs:
        if not o: gens.append(None); continue
        p = cb + o
        tp, tg, gl, life, kind = struct.unpack_from('>HHHHI', a.data, p)
        fl = struct.unpack_from('>12f', a.data, p + 12)
        end = next(x for x in starts if x > p)
        cmd = a.data[p + 0x3C:end]
        kind = (kind & 0xF1FFFFFF) | 0x08000000   # psInitDataBankLocate phase 2: every cmd list's kind gets sort bucket 4
        gens.append([tp, tg, gl, life, kind] + [round(x, 6) for x in fl] + [base64.b64encode(bytes(cmd)).decode()])
    ng = struct.unpack_from('>i', a.data, tb)[0]
    imgs = []; tex = []
    for k in range(ng):
        go = a.u32(tb + 4 + 4 * k)
        if not go: tex.append(None); continue
        g = tb + go
        num, fmt, tfmt, w, h = struct.unpack_from('>5I', a.data, g); pn, pf = struct.unpack_from('>HH', a.data, g + 0x14)
        tab = [a.u32(g + 0x18 + 4 * j) for j in range(num)]
        e = {'w': w, 'h': h, 'fmt': fmt, 'n': num, 'palflag': pf, 'rects': []}
        if fmt in (8, 9):
            np_ = 1 if pf & 1 else (pn if pn else num)
            pals = [a.u32(g + 0x18 + 4 * (num + j)) for j in range(np_)]
            defp = lambda j: 0 if pf else min(j, np_ - 1)
            e['rects'] = [len(imgs) + j for j in range(num)]
            for j in range(num): imgs.append(decode(a, tb + tab[j], w, h, fmt, tb + pals[defp(j)], tfmt & 0xFFFF) if tab[j] else np.zeros((h, w, 4), np.uint8))
            if np_ > 1 and num * np_ <= 256:
                e['pals'] = []
                for pj in range(np_):
                    e['pals'].append([len(imgs) + j for j in range(num)])
                    for j in range(num): imgs.append(decode(a, tb + tab[j], w, h, fmt, tb + pals[pj], tfmt & 0xFFFF) if tab[j] else np.zeros((h, w, 4), np.uint8))
        else:
            e['rects'] = [len(imgs) + j for j in range(num)]
            for j in range(num): imgs.append(decode(a, tb + tab[j], w, h, fmt, 0, 0) if tab[j] else np.zeros((h, w, 4), np.uint8))
        tex.append(e)
    # shelf-pack the images, 2 px apart with their edges repeated (clamped sampling stays inside each image)
    PAD = 2; AW = 2048
    order = sorted(range(len(imgs)), key=lambda i: -imgs[i].shape[0]); pos = [None] * len(imgs)
    x = y = sh = 0
    for i in order:
        h, w = imgs[i].shape[:2]
        if x + w + 2 * PAD > AW: x = 0; y += sh; sh = 0
        pos[i] = (x + PAD, y + PAD); x += w + 2 * PAD; sh = max(sh, h + 2 * PAD)
    AH = 1
    while AH < y + sh: AH *= 2
    atlas = np.zeros((AH, AW, 4), np.uint8)
    for i, im in enumerate(imgs):
        px, py = pos[i]; h, w = im.shape[:2]
        atlas[py - PAD:py + h + PAD, px - PAD:px + w + PAD] = np.pad(im, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')
    R = lambda i: [pos[i][0], pos[i][1], imgs[i].shape[1], imgs[i].shape[0]]
    for e in tex:
        if e is None: continue
        e['rects'] = [R(i) for i in e['rects']]
        if 'pals' in e: e['pals'] = [[R(i) for i in L] for L in e['pals']]
    os.makedirs(OUT, exist_ok=True)
    Image.fromarray(atlas).save(os.path.join(OUT, 'ptcl-%s.png' % code), optimize=True)
    json.dump({'bank': bank, 'first': first, 'gens': gens, 'tex': tex, 'aw': AW, 'ah': AH}, open(os.path.join(OUT, 'ptcl-%s.json' % code), 'w'), separators=(',', ':'))
    print(code, 'bank', bank, 'generators', first, '..', first + n - 1, '(%d defined)' % sum(1 for x in gens if x), 'texture groups', ng, 'images', len(imgs), 'atlas %dx%d' % (AW, AH))

for c in (FIGHTERS if sys.argv[1:] == ['all'] else sys.argv[1:]): rip(c)
