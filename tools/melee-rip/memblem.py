# Melee's series emblems (the ones behind each player's damage % in the HUD): IfAll.usd's Eblm_matanim_joint, a texture
# animation of 21 I4 images (80x64). Writes the ones this game's fighters use to textures/emblem-<series>.png.
# py memblem.py  (from tools/melee-rip)
import sys, os, struct
sys.path.insert(0, r'C:/Users/shaya/Documents/little mac wip/tools')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hsd import Archive
import mrip_tex as T
from PIL import Image
F = r'C:/Users/shaya/Documents/Games/melee/melee ace filesystem/files/'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'textures')
# image index in the texture animation -> series (0 F-Zero, 1 DK, 2 Star Fox, 6 Mario, 7 Fire Emblem, 9 Pokemon, 10 Metroid, 13 Zelda)
SERIES = {0: 'fzero', 1: 'dk', 2: 'starfox', 6: 'mario', 7: 'fireemblem', 8: 'mother', 9: 'pokemon', 10: 'metroid', 13: 'zelda'}
a = Archive(open(F + 'IfAll.usd', 'rb').read())
ma = a.ptr(dict(a.roots)['Eblm_matanim_joint'] + 8)   # MatAnimJoint -> MatAnim
ta = a.ptr(ma + 8)                                     # MatAnim -> TexAnim
it = a.ptr(ta + 0xC); n = struct.unpack_from('>H', a.data, ta + 0x14)[0]
class Shim:   # decode_tex(a, t) reads the image at t+0x4C: a stand-in TObj at -1
    def __init__(s, img): s.data = a.data; s.img = img
    def ptr(s, o): return s.img if o == -1 + 0x4C else a.ptr(o)
    def u32(s, o): return a.u32(o)
for i, name in SERIES.items():
    assert i < n
    im = T.decode_tex(Shim(a.ptr(it + 4 * i)), -1)   # I4: white, its intensity as alpha
    Image.fromarray(im).save(os.path.join(OUT, 'emblem-%s.png' % name)); print(name, im.shape)
