# Export the texture images an article's item-state material animation swaps through (HSD TexAnim image tables), in
# table order, as PNGs:  MC=<code> py mtexanim.py <article index> <item state> <out prefix>
# (Peach's turnip: MC=Pe 1 0 -> its eight faces; itpeachturnip.c sets state 0's frame to the face index, it_80273670)
import sys, struct, os
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mlib import PL, FT
import mrip_tex as T
k, st, pre = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
a = PL; x48 = a.ptr(FT + 0x48); art = a.ptr(x48 + 4 * k)
sd = a.ptr(art + 0xC) + 0x10 * st          # article +0xC: ItemStateArray, ItemStateDesc[8] inline {anim joint, matanim joint, params, ...}
mj = a.ptr(sd + 4)
class _Img:
    def __init__(s, img, tl): s.data = a.data; s.img = img; s.tl = tl
    def ptr(s, o): return s.img if o == -1 + 0x4C else s.tl if o == -1 + 0x50 else a.ptr(o)
    def u32(s, o): return a.u32(o)
n = 0
def walk(j):
    global n
    while j is not None:
        ma = a.ptr(j + 8)
        while ma is not None:                          # HSD_MatAnim: next, aobjdesc, texanim, renderanim
            ta = a.ptr(ma + 8)
            while ta is not None:                      # HSD_TexAnim: next, id, aobjdesc, imagetbl, tluttbl, n_imagetbl
                it, tl, cnt = a.ptr(ta + 0xC), a.ptr(ta + 0x10), struct.unpack_from('>H', a.data, ta + 0x14)[0]
                for i in range(cnt):
                    im = T.decode_tex(_Img(a.ptr(it + 4 * i), a.ptr(tl + 4 * i) if tl is not None else None), -1)
                    Image.fromarray(np.asarray(im)).save('%s%d.png' % (pre, i)); n += 1
                ta = a.ptr(ta)
            ma = a.ptr(ma)
        walk(a.ptr(j)); j = a.ptr(j + 4)              # HSD_MatAnimJoint: child, next, matanim
walk(mj)
print(n, 'images')
