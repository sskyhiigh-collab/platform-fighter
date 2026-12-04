# Dump a fighter's special attributes (PlXx.dat ftData+4) as floats and ints: MC=<code> py mattr.py
import struct
from mlib import PL, FT
p = PL.ptr(FT + 4); n = PL.size_of(p)
for o in range(0, n, 4):
    f, = struct.unpack_from('>f', PL.data, p + o); i, = struct.unpack_from('>i', PL.data, p + o)
    print('0x%02X  %-12.6g %d' % (o, f, i))
