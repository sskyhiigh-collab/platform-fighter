import struct, os, sys
class VPK:
    def __init__(s, dirpath):
        s.dir = dirpath; s.base = dirpath[:-8]  # strip _dir.vpk
        f = open(dirpath, 'rb'); d = f.read(); f.close()
        sig, ver, tree = struct.unpack_from('<III', d, 0)
        hs = 12 if ver == 1 else 28
        s.data = d; s.hs = hs; s.tree = tree; s.files = {}
        p = hs
        def rs():
            nonlocal p
            e = d.index(b'\0', p); r = d[p:e].decode('latin1'); p = e + 1; return r
        while True:
            ext = rs()
            if not ext: break
            while True:
                path = rs()
                if not path: break
                while True:
                    name = rs()
                    if not name: break
                    crc, pre, ai, off, ln, term = struct.unpack_from('<IHHIIH', d, p); p += 18
                    predata = d[p:p+pre]; p += pre
                    full = (path + '/' if path != ' ' else '') + name + '.' + ext
                    s.files[full.lower()] = (ai, off, ln, predata)
    def read(s, name):
        ai, off, ln, pre = s.files[name.lower()]
        if ai == 0x7fff:
            body = s.data[s.hs + s.tree + off: s.hs + s.tree + off + ln]
        elif ln:
            with open('%s_%03d.vpk' % (s.base, ai), 'rb') as f: f.seek(off); body = f.read(ln)
        else: body = b''
        return pre + body
ROOT = 'J:/Steam/steamapps/common/GarrysMod/sourceengine/'
def all_vpks():
    return [VPK(ROOT + n) for n in sorted(os.listdir(ROOT)) if n.endswith('_dir.vpk')]
def find(vpks, name):
    for v in vpks:
        if name.lower() in v.files: return v.read(name)
    return None
if __name__ == '__main__':
    vs = all_vpks()
    pat = sys.argv[1].lower()
    for v in vs:
        for k in v.files:
            if pat in k: print(os.path.basename(v.dir), k, v.files[k][2] + len(v.files[k][3]))
