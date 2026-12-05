# Dump a fighter's article (item) data: MC=<code> py art.py <article index>
#   common attrs (fall speed +0x10, max +0x14), the special attributes as floats / ints, and each item state's script
#   (Create Hitbox and the rest, via ftcmd.decode_script). Articles are ftData +0x48 (decomp it/types.h struct Article).
import sys, struct
from mlib import PL, FT
import ftcmd
k = int(sys.argv[1]); x48 = PL.ptr(FT + 0x48); art = PL.ptr(x48 + 4 * k)
f = lambda p, o: struct.unpack_from('>f', PL.data, p + o)[0]
ca = PL.ptr(art)
if ca is not None: print('common: fall %.4f max %.4f' % (f(ca, 0x10), f(ca, 0x14)))
sa = PL.ptr(art + 4)
if sa is not None:
    for o in range(0, PL.size_of(sa), 4): print('  +0x%02X  %-12.6g %d' % (o, f(sa, o), struct.unpack_from('>i', PL.data, sa + o)[0]))
st = PL.ptr(art + 0xC)
if st is not None:
    arr = st; n = (PL.size_of(arr) or 0x10) // 0x10   # the ItemStateDesc array itself
    for i in range(n):
        sc = PL.ptr(arr + 0x10 * i + 0xC)
        if sc is None: continue
        print('state', i)
        for p, code, name, prm in ftcmd.decode_script(PL.data, sc, PL):
            if name == 'Create Hitbox': print('   hit dmg %d a %d kbg %d wdsk %d bkb %d size %.1f el %d' % (prm['Damage'], prm['Angle'], prm['Knockback Growth'], prm['Weight Set Knockback'], prm['Base Knockback'], prm['Size'], prm['Element']))
            elif name not in ('End',): print('  ', name, {a: b for a, b in prm.items() if not isinstance(b, (list, dict))} if len(prm) < 6 else '')
