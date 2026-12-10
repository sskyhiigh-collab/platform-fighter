# Read a pose .blend made by blend_clip.py back as each joint's local glTF TRS ({bones: {name: {p, q, s}}}):
#   blender -b <file.blend> -P read_clip.py -- <model.glb> <out.json>
import bpy, json, sys, struct, math
from mathutils import Matrix, Quaternion, Vector
a = sys.argv[sys.argv.index('--') + 1:]
model_p, out_p = a[:2]
C = Matrix.Rotation(math.radians(90), 4, 'X'); CI = C.inverted()
d = open(model_p, 'rb').read(); n = struct.unpack_from('<I', d, 12)[0]; N = json.loads(d[20:20 + n])['nodes']
par = {c: i for i, nd in enumerate(N) for c in nd.get('children', [])}; idx = {nd.get('name'): i for i, nd in enumerate(N)}
def trs(nd): return Matrix.Translation(Vector(nd.get('translation', [0, 0, 0]))) @ Quaternion((lambda r: (r[3], r[0], r[1], r[2]))(nd.get('rotation', [0, 0, 0, 1]))).to_matrix().to_4x4() @ Matrix.Diagonal(Vector((*nd.get('scale', [1, 1, 1]), 1)))
def rest(i): return (rest(par[i]) if i in par else Matrix()) @ trs(N[i])
bpy.context.view_layer.update()
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); AW = arm.matrix_world
W = {}
JN = {b.name: b.get('joint', b.name) for b in arm.data.bones}   # (sym_names.py: a renamed bone keeps its game joint)
for b in arm.data.bones:
    if JN[b.name] not in idx: continue
    X = (AW.inverted() @ C @ rest(idx[JN[b.name]])).inverted() @ b.matrix_local
    W[JN[b.name]] = CI @ AW @ arm.pose.bones[b.name].matrix @ X.inverted()   # glTF-space world matrix of the joint
out = {}
for b in arm.data.bones:
    if JN[b.name] not in idx: continue
    i = idx[JN[b.name]]; pw = W[N[par[i]]['name']] if i in par and N[par[i]]['name'] in W else (rest(par[i]) if i in par else Matrix())
    L = pw.inverted() @ W[JN[b.name]]; t, q, s = L.decompose()
    out[JN[b.name]] = {'p': list(t), 'q': [q.x, q.y, q.z, q.w], 's': list(s)}
json.dump({'bones': out}, open(out_p, 'w'))
print('wrote', out_p, len(out))
