# Melee's HUD textures (IfAll.usd) for the CSS arena HUD, into textures/hud/:
#   DmgNum_scene_models: the damage digits (dmg-0..9.png, 32x36), "%" (dmg-pct.png) and stamina mode's "HP" (dmg-hp.png),
#     from its texture animations (a digit slot's track holds the ten digits; the mark's holds % and HP)
#   ScInfTim_scene_models: the match timer's digits (tim-0..9.png, 24x24) and its colon (tim-colon.png, joint 1)
#   ScInfCnt_scene_models: the match calls: model 0 "Time!" (call-time.png), model 5 "Game!" (call-game.png); the start:
#     model 3 "Ready" (cnt-ready.png, joint 3) over its counter (joint 2's three texture animations: seconds from images
#     2, 1, 0 = cnt-s<digit>.png, 24x28, and two small digits from images 9..0 = cnt-d<digit>.png, 16x16; over its 85 frames
#     the counter runs 2.99 to 0.00), then model 4 "Go!" (cnt-go.png)
# White glyphs with a black edge: ifstatus.c tints them through the material's diffuse colour (the CSS multiplies).
import sys, os, struct
sys.path.insert(0, r'C:/Users/shaya/Documents/little mac wip/tools')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hsd import Archive
import hsdinspect
import mrip_tex as T
from PIL import Image

F = r'C:/Users/shaya/Documents/Games/melee/melee ace filesystem/files/'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'textures', 'hud')
os.makedirs(OUT, exist_ok=True)
a = Archive(open(F + 'IfAll.usd', 'rb').read()); R = dict(a.roots)
class Shim:   # decode_tex reads a TObj's image (+0x4C) and tlut (+0x50): a stand-in TObj at -1
    def __init__(s, img, tl): s.data = a.data; s.img = img; s.tl = tl
    def ptr(s, o): return s.img if o == -1 + 0x4C else s.tl if o == -1 + 0x50 else a.ptr(o)
    def u32(s, o): return a.u32(o)
def model(scn, k): return a.ptr(R[scn] + 4 * k)   # a ModelSet: joint, animjoints, matanim_joints
def texanims(ms):   # every texture animation's image list under the model's first matanim joint tree
    out = []; mj = a.ptr(ms + 8); st = [a.ptr(mj)] if mj else []
    while st:
        x = st.pop()
        if x is None: continue
        ma = a.ptr(x + 8)
        while ma is not None:
            ta = a.ptr(ma + 8)
            while ta is not None:
                it, tl, n = a.ptr(ta + 0xC), a.ptr(ta + 0x10), struct.unpack_from('>H', a.data, ta + 0x14)[0]
                out.append([T.decode_tex(Shim(a.ptr(it + 4 * q), a.ptr(tl + 4 * q) if tl else None), -1) for q in range(n)])
                ta = a.ptr(ta)
            ma = a.ptr(ma)
        st += [a.ptr(x + 4), a.ptr(x)]
    return out
def joint_tex(ms, ji):   # the first texture on joint ji of the model
    JS = hsdinspect.jobj_walk(a, a.ptr(ms), out=[])
    for d in hsdinspect.dobjs(a, JS[ji]['dobj']):
        m = a.ptr(d + 8)
        if m and a.ptr(m + 8): return T.decode_tex(a, a.ptr(m + 8))
def save(im, name): Image.fromarray(im).save(os.path.join(OUT, name)); print(name, im.shape[1], 'x', im.shape[0])

ta = texanims(model('DmgNum_scene_models', 0))
dig = next(l for l in ta if len(l) == 10); mark = next(l for l in ta if len(l) == 2)
for i, im in enumerate(dig): save(im, 'dmg-%d.png' % i)
save(mark[0], 'dmg-pct.png'); save(mark[1], 'dmg-hp.png')
ms = model('ScInfTim_scene_models', 0)
for i, im in enumerate(next(l for l in texanims(ms) if len(l) == 10)): save(im, 'tim-%d.png' % i)
save(joint_tex(ms, 1), 'tim-colon.png')
save(joint_tex(model('ScInfCnt_scene_models', 0), 1), 'call-time.png')
save(joint_tex(model('ScInfCnt_scene_models', 5), 1), 'call-game.png')
ms = model('ScInfCnt_scene_models', 3); ta = texanims(ms)
save(joint_tex(ms, 3), 'cnt-ready.png')
for i, im in enumerate(next(l for l in ta if len(l) == 3)): save(im, 'cnt-s%d.png' % (2 - i))
for i, im in enumerate(next(l for l in ta if len(l) == 10)): save(im, 'cnt-d%d.png' % (9 - i))
save(joint_tex(model('ScInfCnt_scene_models', 4), 1), 'cnt-go.png')
