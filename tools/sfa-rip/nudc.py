# Star Fox Assault (Namco, GameCube) model blocks: NUDC. Layout as far as worked out (offsets relative to the NUDC magic):
#   0x00 'NUDC', 0x04 size, 0x08 u16 version 0x0403, 0x0A u16 submesh count, 0x10 bounding sphere (x, y, z, r) of the whole
#   then one 0x80-byte record per submesh from 0x20 (its own sphere first); the offsets below are those of submesh 0, and
#   submesh k's fields sit 0x80 * k further on. Every offset stored in a record is relative to the NUDC magic.
#   0x30 u32 (bit 0x04000000: lit, its vertex colours at half scale), 0x34 material flags, 0x3B u8 uv layer count, 0x3C u32 uv-layer table offset, 0x40 u32 material table offset
#   0x48 diffuse rgb (f32 x3), 0x60 rgba (f32 x4)
#   0x70 u32 display-list start? (0x14), 0x78 u32 display-list offset, 0x7C u32 display-list size
#   0x80 positions: u32 offset, u16 count, u8 GX comp type, u8 comp count; 0x88 normals (same); 0x90 colours (same)
#   uv-layer table: per layer u32 offset, u16 count, u8 type, u8 comps
#   material table: one 0x20-byte entry per texture layer (see parse)
# Display list: GX draw commands (0x98 triangle strip, 0x90 triangles, 0xA0 fan; 0x00 nop), u16 vertex count, then per
# vertex one u16 index per attribute present (position, normal, colour, uv layers).
import struct

def f32(d, o): return struct.unpack_from('>f', d, o)[0]
def u32(d, o): return struct.unpack_from('>I', d, o)[0]
def u16(d, o): return struct.unpack_from('>H', d, o)[0]

COMP = {0: ('B', 1), 1: ('b', 1), 2: ('H', 2), 3: ('h', 2), 4: ('f', 4)}

def attr(d, base, o):
    off, n, ty, nc = u32(d, o), u16(d, o + 4), d[o + 6], d[o + 7]
    return {'off': off, 'n': n, 'ty': ty, 'nc': nc}

def read_arr(d, base, a, frac=0):
    if not a['n']: return []
    if a['ty'] == 5 or a['ty'] > 4:   # colour RGBA8 (GX type 5) and the like: 4 bytes
        return [tuple(d[base + a['off'] + 4 * i: base + a['off'] + 4 * i + 4]) for i in range(a['n'])]
    fmt, sz = COMP[a['ty']]; nc = a['nc']; out = []
    for i in range(a['n']):
        v = struct.unpack_from('>' + fmt * nc, d, base + a['off'] + i * sz * nc)
        if a['ty'] != 4 and frac: v = tuple(x / (1 << frac) for x in v)
        out.append(v)
    return out

def count(d, base): return max(1, u16(d, base + 0x0A))

def parse(d, base, k=0):
    assert d[base:base + 4] == b'NUDC'
    size = u32(d, base + 4); r = base + 0x80 * k   # (the submesh record's fields, at submesh 0's offsets)
    h = {'size': size, 'sphere': struct.unpack_from('>4f', d, base + 0x10), 'subsphere': struct.unpack_from('>4f', d, r + 0x20),
         'lit': bool(u32(d, r + 0x30) & 0x04000000),   # (+0x30: 0x04000004 lit, 0x00000004 unlit: the sky)
         'flags': u32(d, r + 0x34), 'uvtab': u32(d, r + 0x3C), 'mattab': u32(d, r + 0x40),
         'diffuse': struct.unpack_from('>3f', d, r + 0x48), 'dl': u32(d, r + 0x78), 'dlsize': u32(d, r + 0x7C)}
    h['pos'] = attr(d, base, r + 0x80); h['nrm'] = attr(d, base, r + 0x88); h['col'] = attr(d, base, r + 0x90)
    uvs = []
    if h['uvtab']:
        o = base + h['uvtab']
        for _ in range(d[r + 0x3B]):   # (header +0x3B: how many uv layers; +0x3A the same, or texture layers)
            a = attr(d, base, o); o += 8
            if a['ty'] > 4 or a['off'] < 0x80 or a['off'] >= size: break   # (the count can run past the real layers)
            uvs.append(a)
    h['uvs'] = uvs
    # material table: one 0x20-byte entry per texture layer (+0x3A: how many): u32 flags (0x80000083 / 87 / 82 a surface
    # texture; bits 0x300 (0x80000181, 0x80000281, 0x00000500) a reflection map, sphere-mapped from the normals: the
    # "chrome ball" under glass walls), u32 texture id, u32 sampler bits, ..., +0x18 4 blend bytes. Layers after the
    # first draw over it (sfa2glb.py: a primitive each). h['tex'] / h['bm'] are the first non-reflection layer's.
    layers = []
    if h['mattab']:
        m = base + h['mattab']
        for j in range(max(1, d[r + 0x3A])):
            e = m + 0x20 * j; ao = u32(d, e + 0x14)   # +0x14: a texture animation's record (offset from the NUDC), or 0
            scroll = None
            if ao and base + ao + 12 <= len(d) and u32(d, base + ao) == 1: scroll = [f32(d, base + ao + 4), f32(d, base + ao + 8)]   # kind 1: UV scroll, u and v speeds (texture repeats a second)
            # +0x19: the uv set the layer draws with (main.dol 0x8016B108: lbz +0x19, texgen source GX_TG_TEX0 + it); kept out of bm
            bm = bytearray(d[e + 0x18: e + 0x1C]); uv = bm[1]; bm[1] = 0
            layers.append({'flags': u32(d, e), 'tex': u32(d, e + 4), 'bm': bm.hex(), 'uv': uv, 'scroll': scroll})
    h['layers'] = layers
    base_l = next((l for l in layers if l['flags'] & 0xFFFF != 0x0500), layers[0] if layers else None)
    h['tex'] = base_l['tex'] if base_l else None
    h['bm'] = (base_l['bm'] if base_l is layers[0] else '00000f0f') if base_l else ''   # (01000f08 glass and signs; 01000008 the cloud-shadow / sky overlays, their blend not decoded yet)
    h['blend'] = int(h['bm'][:2], 16) if h['bm'] else 0   # 1: blended, 0: opaque / cut-out
    h['overenv'] = bool(base_l) and base_l is not layers[0]
    return h

def mesh(d, base, k=0):
    h = parse(d, base, k)
    P = read_arr(d, base, h['pos']); N = read_arr(d, base, h['nrm']); C = read_arr(d, base, h['col']); T = [read_arr(d, base, a) for a in h['uvs']]
    na = 1 + (1 if h['pos'] and h['nrm']['n'] else 0) + (1 if h['col']['n'] else 0) + len(h['uvs'])
    o, end, tris = base + h['dl'], base + h['dl'] + h['dlsize'], []
    while o < end:
        op = d[o]
        if op == 0: o += 1; continue
        n = u16(d, o + 1); o += 3
        vs = [struct.unpack_from('>' + 'H' * na, d, o + i * 2 * na) for i in range(n)]; o += 2 * na * n
        prim = op & 0xF8
        if prim == 0x98:
            for i in range(n - 2): tris.append((vs[i], vs[i + 1], vs[i + 2]) if i % 2 == 0 else (vs[i + 1], vs[i], vs[i + 2]))
        elif prim == 0x90:
            for i in range(0, n - 2, 3): tris.append((vs[i], vs[i + 1], vs[i + 2]))
        elif prim == 0xA0:
            for i in range(1, n - 1): tris.append((vs[0], vs[i], vs[i + 1]))
        else: raise ValueError('GX op %02x at %x' % (op, o - 3 - base))
    return h, P, N, C, T, tris, na

def find_all(d, magic=b'NUDC'):
    i, out = d.find(magic), []
    while i >= 0: out.append(i); i = d.find(magic, i + 4)
    return out
