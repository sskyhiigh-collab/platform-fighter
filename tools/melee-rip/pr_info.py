import sys, struct
sys.path.insert(0, r'C:/Users/shaya/Documents/little mac wip/tools')
from hsd import Archive
import hsdinspect
F = r'C:/Users/shaya/Documents/Games/melee/melee ace filesystem/files/'
a = Archive(open(F + 'PlPr.dat', 'rb').read()); ft = a.root['ftDataPurin']
I = lambda o: struct.unpack_from('>i', a.data, o)[0]
ml = a.ptr(ft + 8)
nvis = I(ml); vis = a.ptr(ml + 4)
print('model groups', nvis, 'lowpoly?', I(ml + 8), a.ptr(ml + 0xC), list(a.data[ml + 0x10:ml + 0x16]))
for c in range(nvis):
    e = vis + 0x10 * c
    for k, nm in enumerate(['hi', 'lo', 'metal', 'metalmain']):
        t = a.ptr(e + 4 * k)
        if t is None: print(c, nm, None); continue
        n, lp = I(t), a.ptr(t + 4)
        items = []
        for r in range(n):
            cc, bp = I(lp + 8 * r), a.ptr(lp + 8 * r + 4)
            items.append(list(a.data[bp:bp + cc]) if bp else [])
        print(c, nm, items)
# bone table, demo (result) anims
print('demo table')
d = a.ptr(ft + 0x14); n = a.size_of(d) // 0x18
for k in range(n):
    o = d + 0x18 * k; p = a.ptr(o); off, sz = struct.unpack_from('>II', a.data, o + 4)
    print(k, a.data[p:a.data.index(b'\0', p)].decode() if p is not None else '-', off, sz)
m = Archive(open(F + 'PlPrNr.dat', 'rb').read())
js = hsdinspect.jobj_walk(m, m.roots[0][1], out=[])
print(len(js), 'joints')
nd = 0
for i, j in enumerate(js):
    c = 0; d = j['dobj']
    while d is not None: c += 1; d = m.ptr(d + 4)
    print(i, j['depth'], hex(j['flags']), 'dobjs %d-%d' % (nd, nd + c - 1) if c else '', [round(x, 3) for x in j['T']], [round(x, 3) for x in j['R']], [round(x, 3) for x in j['S']])
    nd += c
print('total dobjs', nd)
