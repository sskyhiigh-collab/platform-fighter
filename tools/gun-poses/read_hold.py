# Read a posed gun-hold .blend (made by blend_hold.py) back into the game's terms:
#   blender -b <file.blend> -P read_hold.py -- <model.glb> <fistR> <out.json> [<gun out.glb>]
# bones: every joint's local glTF TRS in the pose; gun: the gun empty's matrix relative to the right hand (glTF space,
# column-major); with a gun path, the meshes under the gun empty are exported in the empty's own frame.
import bpy, json, sys, struct, math
from mathutils import Matrix, Quaternion, Vector
a = sys.argv[sys.argv.index('--') + 1:]
model_p, fistR, out_p = a[:3]; gun_out = a[3] if len(a) > 3 else None
C = Matrix.Rotation(math.radians(90), 4, 'X'); CI = C.inverted()
d = open(model_p, 'rb').read(); n = struct.unpack_from('<I', d, 12)[0]; N = json.loads(d[20:20 + n])['nodes']
par = {c: i for i, nd in enumerate(N) for c in nd.get('children', [])}; idx = {nd.get('name'): i for i, nd in enumerate(N)}
def trs(nd): return Matrix.Translation(Vector(nd.get('translation', [0, 0, 0]))) @ Quaternion((lambda r: (r[3], r[0], r[1], r[2]))(nd.get('rotation', [0, 0, 0, 1]))).to_matrix().to_4x4() @ Matrix.Diagonal(Vector((*nd.get('scale', [1, 1, 1]), 1)))
def rest(i): return (rest(par[i]) if i in par else Matrix()) @ trs(N[i])
bpy.context.view_layer.update()
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); AW = arm.matrix_world
W = {}
for b in arm.data.bones:
    jn = b.get('joint', b.name)   # (sym_names.py: a renamed bone keeps its game joint here)
    if jn not in idx: continue
    X = ((AW.inverted() @ C @ rest(idx[jn])).inverted() @ b.matrix_local)
    W[jn] = CI @ AW @ arm.pose.bones[b.name].matrix @ X.inverted()
def world(i):   # posed glTF-space matrix of node i (non-bone nodes keep their rest transform)
    nm = N[i].get('name'); return W[nm] if nm in W else (world(par[i]) if i in par else Matrix()) @ trs(N[i])
bones = {}
for nm in W:
    i = idx[nm]; L = (world(par[i]) if i in par else Matrix()).inverted() @ W[nm]
    t, q, s = L.decompose()
    bones[nm] = {'q': [round(v, 6) for v in (q.x, q.y, q.z, q.w)], 'p': [round(v, 5) for v in t], 's': [round(v, 5) for v in s]}
gun = bpy.data.objects.get('gun') or bpy.data.objects['shield']; G = CI @ gun.matrix_world @ C   # (Marth's shield pose: the shield, relative to the bone given as fistR, his forearm)
rel = W[fistR].inverted() @ G
out = {'bones': bones, 'hand': fistR, 'gun': [round(rel[r][c], 6) for c in range(4) for r in range(4)]}
json.dump(out, open(out_p, 'w'))
print('read', len(bones), 'bones; gun rel scale', [round(v, 3) for v in rel.to_scale()])
if gun_out:
    gun.matrix_world = Matrix(); bpy.context.view_layer.update()
    for o in bpy.data.objects: o.select_set(False)
    kids = [o for o in gun.children_recursive]
    for o in kids: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=gun_out, use_selection=True, export_yup=True, export_apply=True)
    print('gun', [o.name for o in kids])
