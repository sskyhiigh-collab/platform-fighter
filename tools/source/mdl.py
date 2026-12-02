import struct
from vpk import all_vpks, find
def cstr(d, o):
    e = d.index(b'\0', o); return d[o:e].decode('latin1')
I = lambda d, o: struct.unpack_from('<i', d, o)[0]
class MDL:
    def __init__(s, d, ani=None):
        s.d = d; s.ani = ani
        s.version = I(d, 4)
        s.name = cstr(d, 12)
        nb, bi = I(d, 156), I(d, 160)
        s.bones = []
        for i in range(nb):
            o = bi + i * 216
            b = dict(name=cstr(d, o + I(d, o)), parent=I(d, o + 4))
            f = struct.unpack_from('<3f4f3f3f3f12f', d, o + 32)
            b['pos'] = f[0:3]; b['quat'] = f[3:7]; b['rot'] = f[7:10]; b['posscale'] = f[10:13]; b['rotscale'] = f[13:16]; b['p2b'] = f[16:28]
            s.bones.append(b)
        na, ai = I(d, 180), I(d, 184)
        s.anims = []
        for i in range(na):
            o = ai + i * 100
            fps, flags, nf = struct.unpack_from('<fii', d, o + 8)
            a = dict(o=o, name=cstr(d, o + I(d, o + 4)), fps=fps, flags=flags, nf=nf,
                     block=I(d, o + 52), index=I(d, o + 56), secidx=I(d, o + 80), secfr=I(d, o + 84))
            s.anims.append(a)
        s.nblocks, s.blockidx = I(d, 352), I(d, 356)
        nt, ti = I(d, 204), I(d, 208)
        s.textures = [cstr(d, ti + i * 64 + I(d, ti + i * 64)) for i in range(nt)]
        nc, ci = I(d, 212), I(d, 216)
        s.cdtex = [cstr(d, I(d, ci + i * 4)) for i in range(nc)]
        nsr, nsf, si = I(d, 220), I(d, 224), I(d, 228)
        s.skins = [list(struct.unpack_from('<%dh' % nsr, d, si + f * nsr * 2)) for f in range(nsf)]
        s.nbody, s.bodyidx = I(d, 232), I(d, 236)
if __name__ == '__main__':
    import sys
    vs = all_vpks()
    for n in sys.argv[1:]:
        m = MDL(find(vs, n))
        print(n, 'v', m.version, 'bones', len(m.bones), 'anims', len(m.anims), 'blocks', m.nblocks, 'tex', m.textures, m.cdtex, 'skins', m.skins[:2])
        print(' '.join('%s(%d,%s)' % (a['name'], a['nf'], 'D' if a['flags'] & 4 else '') for a in m.anims if a['nf'] > 1))
