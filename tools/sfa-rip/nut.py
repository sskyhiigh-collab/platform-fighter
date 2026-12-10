# Star Fox Assault texture packs: NUTC (tex_pack_XX.nut, and NUT blocks inside .fpc archives).
# Header 'NUTC', u16 0x8002, u16 count; entries from 0x20. Each entry:
#   u32 total size, u32 palette size, u32 data size, u16 header size, u16 palette entries, u16 mip count,
#   u8 palette format, u8 format, u16 width, u16 height; 'eXt' / 'GIDX' in the header, the texture id at GIDX + 8
#   (what a NUDC material names). Image data at entry + header size, palette after it.
# Formats (GameCube tiles): 3 RGBA8, 4 CMPR, 5 C4, 6 C8, 10 I8, 11 RGB5A3. Palettes: 1 RGB565, 2 RGB5A3, 3 IA8, 11 RGB5A3.
import struct
import numpy as np

def entries(d, base=0):
    assert d[base:base + 4] == b'NUTC', d[base:base + 4]
    o, out = base + 0x20, []
    while o + 0x18 <= len(d):
        tot, pal, ds, hs, npal, mips, pf, fmt, w, h = struct.unpack_from('>IIIHHHBBHH', d, o)
        if tot == 0 or w * h == 0: break
        g = d.find(b'GIDX', o, o + hs)
        gid = struct.unpack_from('>I', d, g + 8)[0] if g >= 0 else None
        out.append({'off': o, 'pal': pal, 'ds': ds, 'hs': hs, 'npal': npal, 'mips': mips, 'pf': pf, 'fmt': fmt, 'w': w, 'h': h, 'gid': gid})
        o += tot
    return out

def _rgb565(v):
    v = v.astype(np.uint32)
    r = (v >> 11) & 31; g = (v >> 5) & 63; b = v & 31
    return np.stack([r * 255 // 31, g * 255 // 63, b * 255 // 31, np.full_like(v, 255)], -1).astype(np.uint8)
def _rgb5a3(v):
    v = v.astype(np.uint32); op = (v & 0x8000) != 0
    r = np.where(op, ((v >> 10) & 31) * 255 // 31, ((v >> 8) & 15) * 17)
    g = np.where(op, ((v >> 5) & 31) * 255 // 31, ((v >> 4) & 15) * 17)
    b = np.where(op, (v & 31) * 255 // 31, (v & 15) * 17)
    a = np.where(op, 255, ((v >> 12) & 7) * 255 // 7)
    return np.stack([r, g, b, a], -1).astype(np.uint8)
def _ia8(v):
    v = v.astype(np.uint32); i = v & 255; a = v >> 8
    return np.stack([i, i, i, a], -1).astype(np.uint8)
PAL = {1: _rgb565, 2: _rgb5a3, 3: _ia8, 11: _rgb5a3}

def _untile(blocks, w, h, bw, bh):
    # blocks: (nblocks, bh, bw, ...) in tile order -> image (h, w, ...)
    tw, th = (w + bw - 1) // bw, (h + bh - 1) // bh
    b = blocks[:tw * th].reshape(th, tw, bh, bw, *blocks.shape[3:])
    img = b.transpose(0, 2, 1, 3, *range(4, b.ndim)).reshape(th * bh, tw * bw, *blocks.shape[3:])
    return img[:h, :w]

def _cmpr(d, w, h):
    tw, th = (w + 7) // 8, (h + 7) // 8
    a = np.frombuffer(d, dtype='>u2', count=tw * th * 4 * 4).reshape(tw * th, 4, 4)   # per 8x8 tile, 4 sub-blocks of 8 bytes
    raw = np.frombuffer(d, dtype=np.uint8, count=tw * th * 32).reshape(tw * th, 4, 8)
    c0, c1 = a[..., 0].astype(np.int32), a[..., 1].astype(np.int32)
    p0, p1 = _rgb565(c0).astype(np.int32), _rgb565(c1).astype(np.int32)
    four = (c0 > c1)[..., None]
    p2 = np.where(four, (2 * p0 + p1) // 3, (p0 + p1) // 2); p3 = np.where(four, (p0 + 2 * p1) // 3, 0)
    p3[..., 3] = np.where(four[..., 0], 255, 0)
    pal = np.stack([p0, p1, p2, p3], 2)   # (n, 4 sub, 4 colours, 4)
    bits = raw[..., 4:8]                  # 4 rows of 4 2-bit indices
    idx = np.stack([(bits >> s) & 3 for s in (6, 4, 2, 0)], -1)   # (n, 4 sub, 4 rows, 4 cols)
    px = np.take_along_axis(pal[:, :, None, None, :, :].repeat(4, 2).repeat(4, 3), idx[..., None, None].repeat(4, -1), 4)[..., 0, :]
    # sub-blocks 2x2 in the tile
    tile = px.reshape(tw * th, 2, 2, 4, 4, 4).transpose(0, 1, 3, 2, 4, 5).reshape(tw * th, 8, 8, 4)
    return _untile(tile, w, h, 8, 8).astype(np.uint8)

def decode(d, e):
    o = e['off'] + e['hs']; w, h, f = e['w'], e['h'], e['fmt']; data = d[o:o + e['ds']]
    if f == 4: return _cmpr(data, w, h)
    if f == 3:   # RGBA8: 4x4 tiles, AR then GB halves
        n = ((w + 3) // 4) * ((h + 3) // 4)
        t = np.frombuffer(data, np.uint8, n * 64).reshape(n, 2, 16, 2)
        img = np.stack([t[:, 0, :, 1], t[:, 1, :, 0], t[:, 1, :, 1], t[:, 0, :, 0]], -1).reshape(n, 4, 4, 4)
        return _untile(img, w, h, 4, 4)
    if f in (5, 6):
        pal = np.frombuffer(d, '>u2', e['npal'], o + e['ds']); P = PAL.get(e['pf'], _rgb5a3)(pal)
        if f == 5:
            n = ((w + 7) // 8) * ((h + 7) // 8); b = np.frombuffer(data, np.uint8, n * 32)
            ix = np.stack([b >> 4, b & 15], -1).reshape(n, 8, 8); return _untile(P[ix], w, h, 8, 8)
        n = ((w + 7) // 8) * ((h + 3) // 4); ix = np.frombuffer(data, np.uint8, n * 32).reshape(n, 4, 8); return _untile(P[ix], w, h, 8, 4)
    if f == 10:
        n = ((w + 7) // 8) * ((h + 3) // 4); i = np.frombuffer(data, np.uint8, n * 32).reshape(n, 4, 8)
        return _untile(np.stack([i, i, i, np.full_like(i, 255)], -1), w, h, 8, 4)
    if f == 11:
        n = ((w + 3) // 4) * ((h + 3) // 4); v = np.frombuffer(data, '>u2', n * 16).reshape(n, 4, 4)
        return _untile(_rgb5a3(v), w, h, 4, 4)
    raise ValueError('format %d' % f)
