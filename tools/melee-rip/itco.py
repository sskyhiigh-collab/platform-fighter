# Dump a common item's data (ItCo.dat itPublicData x4[<kind>], decomp it/forward.h ItemKind): py itco.py <kind>
#   common attrs, special attributes as floats / ints, and each item state's script (Create Hitbox and the rest)
import sys, struct
import mlib, ftcmd
from hsd import Archive
IC = Archive(open(mlib.F + 'ItCo.dat', 'rb').read()); pub = IC.root['itPublicData']
k = int(sys.argv[1]); art = IC.ptr(IC.ptr(pub + 4) + 4 * k)
f = lambda p, o: struct.unpack_from('>f', IC.data, p + o)[0]
ca = IC.ptr(art)
if ca is not None:
    print('common:'); [print('  +0x%02X  %-12.6g' % (o, f(ca, o))) for o in range(0, min(IC.size_of(ca) or 0x80, 0x80), 4)]
sa = IC.ptr(art + 4)
if sa is not None:
    print('special:')
    for o in range(0, IC.size_of(sa), 4): print('  +0x%02X  %-12.6g %d' % (o, f(sa, o), struct.unpack_from('>i', IC.data, sa + o)[0]))
st = IC.ptr(art + 0xC)
if st is not None:
    n = (IC.size_of(st) or 0x10) // 0x10
    for i in range(n):
        sc = IC.ptr(st + 0x10 * i + 0xC)
        if sc is None: continue
        print('state', i)
        for p, code, name, prm in ftcmd.decode_script(IC.data, sc, IC):
            if name == 'Create Hitbox': print('   hit dmg %d a %d kbg %d wdsk %d bkb %d size %.1f el %d' % (prm['Damage'], prm['Angle'], prm['Knockback Growth'], prm['Weight Set Knockback'], prm['Base Knockback'], prm['Size'], prm['Element']))
            elif name not in ('End',): print('  ', name, {a: b for a, b in prm.items() if not isinstance(b, (list, dict))} if len(prm) < 6 else '')
