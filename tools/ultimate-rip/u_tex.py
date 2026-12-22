# Ultimate's .nutexb textures -> PIL images (mip 0, first array layer).
#   py tools/ultimate-rip/u_tex.py <file.nutexb | folder> [out folder]     writes PNGs (a check / for eyeballing)
# Layout: image data in the Tegra X1's block-linear layout, then a 0xB0-byte footer (OpenSmash's
# fighter_sdk/tools/brawl/nutexb.py read_footer). Compressed formats are swizzled in 4x4 blocks: the block row is
# the "pixel", its bytes (8 or 16) the "bpp". The decompression is Pillow's BCn decoder.
import os, struct, sys
import numpy as np
from PIL import Image

FOOTER = 0xB0
# format byte -> (bytes per block or pixel, block size, Pillow mode, BCn number or None, sRGB)
FORMATS = {
    0x00: (4, 1, 'RGBA', None, False), 0x05: (4, 1, 'RGBA', None, True),
    0x50: (4, 1, 'BGRA', None, False), 0x55: (4, 1, 'BGRA', None, True),
    0x80: (8, 4, 'RGBA', 1, False), 0x85: (8, 4, 'RGBA', 1, True),
    0x90: (16, 4, 'RGBA', 2, False), 0x95: (16, 4, 'RGBA', 2, True),
    0xA0: (16, 4, 'RGBA', 3, False), 0xA5: (16, 4, 'RGBA', 3, True),
    0xB0: (8, 4, 'L', 4, False), 0xB5: (8, 4, 'L', 4, False),
    0xC0: (16, 4, 'RGB', 5, False), 0xC5: (16, 4, 'RGB', 5, False),
    0xD7: (16, 4, 'RGB', 6, False),
    0xE0: (16, 4, 'RGBA', 7, False), 0xE5: (16, 4, 'RGBA', 7, True),
}


def footer(buf):
    f = buf[-FOOTER:]
    if f[0x40:0x44] != b' XNT' or f[0xA8:0xAC] != b' XET':
        raise ValueError('not a .nutexb')
    name = f[0x44:0x84].split(b'\0')[0].decode('ascii', 'replace')
    w, h, d, fmt, _u, _p, _u2, mips, align, arrays, size = struct.unpack_from('<IIIBBHIIIII', f, 0x84)
    return dict(name=name, width=w, height=h, depth=d, format=fmt, mips=mips, arrays=arrays, size=size,
                mip_sizes=struct.unpack_from('<16I', f, 0)[:mips])


def block_height(h):
    # the GOB block height the Switch picks for a surface h rows (of blocks) tall
    for bh in (16, 8, 4, 2):
        if h + h // 2 >= bh * 8:
            return bh
    return 1


def deswizzle(data, wb, h):
    """wb: bytes per row (of blocks), h: rows (of blocks) -> linear bytes, top row first."""
    bh = block_height(h)
    gobs = (wb + 63) // 64
    x = np.arange(0, wb, 16)                       # 16-byte chunks: the swizzle moves them whole
    y = np.arange(h)[:, None]
    a = ((y // (8 * bh)) * 512 * bh * gobs + (x // 64) * 512 * bh + ((y % (8 * bh)) // 8) * 512
         + ((x % 64) // 32) * 256 + ((y % 8) // 2) * 64 + ((x % 32) // 16) * 32 + (y % 2) * 16)
    src = np.frombuffer(data, np.uint8)
    need = int(a.max()) + 16
    if len(src) < need:
        src = np.concatenate([src, np.zeros(need - len(src), np.uint8)])
    idx = (a[..., None] + np.arange(16)).reshape(h, -1)[:, :wb]
    return src[idx].tobytes()


def load(path):
    """-> (PIL image, info). BC5 normal maps come back as RGB with B = 0 (X in R, Y in G)."""
    buf = open(path, 'rb').read()
    info = footer(buf)
    if info['format'] not in FORMATS:
        raise ValueError('%s: texture format 0x%02X not handled' % (path, info['format']))
    bpb, bs, mode, bc, srgb = FORMATS[info['format']]
    w, h = info['width'], info['height']
    bw, bhh = (w + bs - 1) // bs, (h + bs - 1) // bs
    lin = deswizzle(buf[:info['mip_sizes'][0] if info['mip_sizes'] else len(buf) - FOOTER], bw * bpb, bhh)
    if bc is None:
        img = Image.frombytes('RGBA', (w, h), lin, 'raw', mode)
    else:
        img = Image.frombytes(mode, (bw * 4, bhh * 4), lin, 'bcn', bc).crop((0, 0, w, h))
    info['srgb'] = srgb
    return img, info


if __name__ == '__main__':
    src = sys.argv[1]
    files = [os.path.join(src, f) for f in sorted(os.listdir(src)) if f.endswith('.nutexb')] if os.path.isdir(src) else [src]
    out = sys.argv[2] if len(sys.argv) > 2 else None
    if out:
        os.makedirs(out, exist_ok=True)
    for p in files:
        try:
            img, info = load(p)
        except Exception as e:
            print('FAIL %s: %s' % (os.path.basename(p), e))
            continue
        print('%-40s %4dx%-4d fmt 0x%02X mips %d arrays %d' % (info['name'], info['width'], info['height'],
                                                               info['format'], info['mips'], info['arrays']))
        if out:
            img.save(os.path.join(out, os.path.basename(p)[:-7] + '.png'))
