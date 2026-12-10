# Rename a pose .blend's joints for Blender's symmetric posing (Pose > X-Axis Mirror, Copy / Paste Pose Flipped): each
# left / right pair (found by mirrored rest positions) gets one name with .L / .R, the joints on the middle a plain name.
# Named rig joints (RIGS in src/characters/<id>.js) get readable names (upper_arm.L, hand.R, thigh.L...); the rest are
# j<NN>.L / .R after the left joint's number. Each bone keeps its game joint in a custom property, "joint", which
# read_hold.py and read_clip.py use, so renamed files read back as before. Vertex groups and IK targets follow the rename.
#   blender -b <pose.blend> -P sym_names.py -- <names json: {"joint_NN": "label"}>
import bpy, sys, json
a = sys.argv[sys.argv.index('--') + 1:]
LAB = json.load(open(a[0])) if a else {}
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
B = [b for b in arm.data.bones if b.name.startswith('joint_')]
H = {b.name: b.head_local.copy() for b in B}
scale = max(abs(v.z) for v in H.values()) or 1; eps = 0.004 * scale
def depth(b):
    d = 0
    while b.parent: b = b.parent; d += 1
    return d
mid, pairs, used = [], {}, set()
for b in sorted(B, key=lambda b: b.name):
    if b.name in used: continue
    h = H[b.name]
    if abs(h.x) < eps: mid.append(b.name); continue
    m = [c for c in B if c.name not in used and c is not b and depth(c) == depth(b) and (H[c.name] - type(h)((-h.x, h.y, h.z))).length < 4 * eps]
    if not m: mid.append(b.name); continue
    c = min(m, key=lambda c: (H[c.name] - type(h)((-h.x, h.y, h.z))).length)
    L, R = (b.name, c.name) if h.x > 0 else (c.name, b.name)   # (the model faces -Y: its left is +X)
    pairs[L] = R; used |= {b.name, c.name}
names = {}
def label(n, other=None):
    return LAB.get(n) or (LAB.get(other) if other else None)
for n in mid: names[n] = label(n) or n
for L, R in pairs.items():
    base = label(L, R) or ('j' + L.split('_')[1])
    names[L], names[R] = base + '.L', base + '.R'
taken = set()
for b in B:
    nm = names[b.name]
    if nm in taken: nm = nm.replace('.L', '_' + b.name[6:] + '.L').replace('.R', '_' + b.name[6:] + '.R') if nm[-2:] in ('.L', '.R') else nm + '_' + b.name[6:]
    taken.add(nm); b['joint'] = b.name; b.name = nm
print('sym names:', len(pairs), 'pairs,', len(mid), 'middle')
bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath)
