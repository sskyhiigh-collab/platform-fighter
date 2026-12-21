import struct, sys, os
def lz(d):
    t = d[0]; n = d[1] | d[2]<<8 | d[3]<<16; p = 4
    if n == 0: n = struct.unpack_from('<I', d, 4)[0]; p = 8
    o = bytearray()
    while len(o) < n:
        f = d[p]; p += 1
        for b in range(8):
            if len(o) >= n: break
            if f & (0x80 >> b):
                if t == 0x10:
                    a, c = d[p], d[p+1]; p += 2
                    L = (a >> 4) + 3; D = ((a & 15) << 8 | c) + 1
                else:
                    a = d[p]; hi = a >> 4
                    if hi == 0:
                        L = ((a & 15) << 4 | d[p+1] >> 4) + 0x11; D = ((d[p+1] & 15) << 8 | d[p+2]) + 1; p += 3
                    elif hi == 1:
                        L = ((a & 15) << 12 | d[p+1] << 4 | d[p+2] >> 4) + 0x111; D = ((d[p+2] & 15) << 8 | d[p+3]) + 1; p += 4
                    else:
                        L = hi + 1; D = ((a & 15) << 8 | d[p+1]) + 1; p += 2
                for i in range(L): o.append(o[-D])
            else:
                o.append(d[p]); p += 1
    return bytes(o)
def entries(d):
    assert d[:4] == b'ARC\0'
    cnt = struct.unpack_from('>H', d, 6)[0]; p = 0x40; out = []
    for i in range(cnt):
        ty, idx, sz = struct.unpack_from('>HHI', d, p)
        grp = d[p+8]
        body = d[p+0x20:p+0x20+sz]
        if body[:1] in (b'\x10', b'\x11') and len(body) > 4:
            try: body = lz(body)
            except Exception: pass
        out.append((ty, idx, grp, body))
        p += 0x20 + sz
        p = (p + 0x1f) & ~0x1f
    return out
if __name__ == '__main__':
    d = open(sys.argv[1], 'rb').read()
    for i, (ty, idx, g, b) in enumerate(entries(d)):
        print(i, hex(ty), idx, g, len(b), b[:4])
