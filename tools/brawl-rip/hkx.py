# Havok packfile reader (Brawl: Havok 4.0.0-r1, big-endian, 4-byte pointers), driven by the file's own class
# reflection (__types__: hkClass / hkClassMember / hkClassEnum), so any object in __data__ decodes to a dict.
#   py hkx.py <file.hkx | FitXxxMotionEtc.pac> [class filter]    prints the objects
# Layout: 0x40 header, then per section 0x30: tag[20], absoluteDataStart, then six offsets (relative to the section's
# data): localFixups (src, dst pairs), globalFixups (src, section, dst), virtualFixups (src, classnames section, name
# offset: the object at src is of that class), exports, imports, end.
import struct, sys

class Sec:
    def __init__(s, h, i):
        o = 0x40 + i * 0x30
        s.tag = h[o:o + 20].split(b'\0')[0].decode()
        s.start, lf, gf, vf, ex, im, end = struct.unpack_from('>7I', h, o + 20)
        s.data = h[s.start:s.start + end]
        s.lf, s.gf, s.vf, s.end = (lf, gf), (gf, vf), (vf, ex), end

class HKX:
    def __init__(s, h):
        assert h[:8] == bytes.fromhex('57e0e05710c0c010'), 'not a packfile'
        s.h = h; n = struct.unpack_from('>I', h, 0x14)[0]
        s.secs = [Sec(h, i) for i in range(n)]
        s.ptr = {}     # (section, offset) -> (section, offset)
        s.cls = {}     # (section, offset) -> class name
        for si, S in enumerate(s.secs):
            a, b = S.lf
            for o in range(a, b - 7, 8):
                src, dst = struct.unpack_from('>ii', S.data, o)
                if src >= 0: s.ptr[(si, src)] = (si, dst)
            a, b = S.gf
            for o in range(a, b - 11, 12):
                src, ds, dst = struct.unpack_from('>iii', S.data, o)
                if src >= 0: s.ptr[(si, src)] = (ds, dst)
            a, b = S.vf
            for o in range(a, b - 11, 12):
                src, ns, no = struct.unpack_from('>iii', S.data, o)
                if src >= 0: s.cls[(si, src)] = s.cstr((ns, no))
        s.si = {S.tag: i for i, S in enumerate(s.secs)}
        s.load_types()

    def cstr(s, at):
        d = s.secs[at[0]].data; e = d.index(b'\0', at[1]); return d[at[1]:e].decode('latin-1')
    def p(s, at): return s.ptr.get(at)
    def u32(s, at): return struct.unpack_from('>I', s.secs[at[0]].data, at[1])[0]
    def i32(s, at): return struct.unpack_from('>i', s.secs[at[0]].data, at[1])[0]

    # hkClass (4.0): name*, parent*, objectSize, numInterfaces, enums*, numEnums, members*, numMembers, defaults*
    # hkClassMember: name*, class*, enum*, type u8, subtype u8, cArraySize i16, flags u16, offset u16 (0x14)
    # hkClassEnum: name*, items*, numItems; item: value, name*
    def load_types(s):
        s.classes = {}
        for at, cn in s.cls.items():
            if cn != 'hkClass': continue
            name = s.cstr(s.p(at))
            par = s.p((at[0], at[1] + 4))
            size = s.i32((at[0], at[1] + 8))
            mem = s.p((at[0], at[1] + 0x18)); nm = s.i32((at[0], at[1] + 0x1C))
            members = []
            for k in range(nm):
                m = (mem[0], mem[1] + k * 0x14)
                mc = s.p((m[0], m[1] + 4)); me = s.p((m[0], m[1] + 8))
                d = s.secs[m[0]].data
                ty, sub, carr, fl, off = struct.unpack_from('>BBhHH', d, m[1] + 12)
                members.append(dict(name=s.cstr(s.p(m)), cls=mc, enum=me, type=ty, sub=sub, carr=carr, off=off))
            s.classes[name] = dict(at=at, parent=par, size=size, members=members)
        s.cls_at = {v['at']: k for k, v in s.classes.items()}

    def all_members(s, cname):
        c = s.classes[cname]; out = []
        if c['parent']: out += s.all_members(s.cls_at[c['parent']])
        return out + c['members']

    # hkClassMember::Type (4.0): 0 void, 1 bool, 2 char, 3 int8, 4 uint8, 5 int16, 6 uint16, 7 int32, 8 uint32, 9 int64,
    # 10 uint64, 11 real, 12 vector4, 13 quaternion, 14 matrix3, 15 rotation, 16 qstransform, 17 matrix4, 18 transform,
    # 19 zero, 20 pointer, 21 functionpointer, 22 array, 23 inplacearray, 24 enum, 25 struct, 26 simplearray,
    # 27 homogeneousarray, 28 variant, 29 cstring, 30 ulong, 31 flags
    SIZES = {1: 1, 2: 1, 3: 1, 4: 1, 5: 2, 6: 2, 7: 4, 8: 4, 9: 8, 10: 8, 11: 4, 12: 16, 13: 16, 14: 48, 15: 48, 16: 48,
             17: 64, 18: 64, 20: 4, 21: 4, 29: 4, 30: 4}
    def scalar(s, at, ty, sub=0, enum=None):
        d = s.secs[at[0]].data; o = at[1]
        if ty == 1: return bool(d[o])
        if ty in (2, 3): return struct.unpack_from('>b', d, o)[0]
        if ty == 4: return d[o]
        if ty == 5: return struct.unpack_from('>h', d, o)[0]
        if ty == 6: return struct.unpack_from('>H', d, o)[0]
        if ty == 7: return struct.unpack_from('>i', d, o)[0]
        if ty in (8, 30): return struct.unpack_from('>I', d, o)[0]
        if ty in (9, 10): return struct.unpack_from('>q', d, o)[0]
        if ty == 11: return round(struct.unpack_from('>f', d, o)[0], 6)
        if ty in (12, 13): return [round(v, 6) for v in struct.unpack_from('>4f', d, o)]
        if ty in (14, 15, 16): return [[round(v, 6) for v in struct.unpack_from('>4f', d, o + 16 * r)] for r in range(3)]
        if ty in (17, 18): return [[round(v, 6) for v in struct.unpack_from('>4f', d, o + 16 * r)] for r in range(4)]
        if ty == 29: q = s.p(at); return s.cstr(q) if q else None
        if ty == 20:
            q = s.p(at)
            if not q: return None
            return ('ref', q)
        if ty == 24:
            n = {3: 1, 4: 1, 5: 2, 6: 2, 7: 4, 8: 4}.get(sub, 1)
            return int.from_bytes(d[o:o + n], 'big', signed=False)
        return '?%d' % ty

    def obj(s, at, cname=None, depth=0):
        cname = cname or s.cls.get(at)
        out = {'_class': cname, '_at': at}
        for m in s.all_members(cname):
            a = (at[0], at[1] + m['off']); ty = m['type']
            if ty in (22, 26):   # array: data*, size (, capacity)
                q = s.p(a); n = s.i32((a[0], a[1] + 4)); sub = m['sub']
                if not q or n <= 0: out[m['name']] = []; continue
                if sub == 25:
                    cn = s.cls_at.get(m['cls']); sz = s.classes[cn]['size']
                    out[m['name']] = [s.obj((q[0], q[1] + k * sz), cn, depth + 1) for k in range(n)]
                elif sub == 20:
                    out[m['name']] = [s.scalar((q[0], q[1] + 4 * k), 20) for k in range(n)]
                else:
                    sz = s.SIZES.get(sub, 4)
                    out[m['name']] = [s.scalar((q[0], q[1] + sz * k), sub) for k in range(n)]
            elif ty == 25:
                cn = s.cls_at.get(m['cls'])
                if m['carr'] > 0:
                    sz = s.classes[cn]['size']; out[m['name']] = [s.obj((a[0], a[1] + k * sz), cn, depth + 1) for k in range(m['carr'])]
                else: out[m['name']] = s.obj(a, cn, depth + 1)
            elif m['carr'] > 0 and ty in s.SIZES:
                out[m['name']] = [s.scalar((a[0], a[1] + s.SIZES[ty] * k), ty, m['sub']) for k in range(m['carr'])]
            else:
                out[m['name']] = s.scalar(a, ty, m['sub'])
        return out

    def objects(s, cname=None):
        di = s.si['__data__']
        return [s.obj(at) for at, cn in sorted(s.cls.items()) if at[0] == di and (cname is None or cn == cname) and cn in s.classes]

def from_pac(path):
    sys.path.insert(0, __import__('os').path.dirname(__file__))
    from brawlarc import entries
    d = open(path, 'rb').read()
    if d[:4] != b'ARC\0': return [d]
    out = []
    def walk(b):
        if b[:4] == b'ARC\0':
            for t, ix, g, x in entries(b): walk(x)
        elif b[:8] == bytes.fromhex('57e0e05710c0c010'): out.append(b)
    walk(d); return out

if __name__ == '__main__':
    for h in from_pac(sys.argv[1]):
        X = HKX(h)
        for o in X.objects(sys.argv[2] if len(sys.argv) > 2 else None):
            print({k: v for k, v in o.items() if k != '_at'})
