# Build a .blend of a fighter in one clip frame (from clip_pose.py), to adjust by hand:
#   blender -b -P blend_clip.py -- <pose.json> <model.glb> <out.blend> [<prop.glb> <bone> <prop pose.json>]
# The prop (Link's bow) rides <bone> as the game holds an article: its joint_00 / joint_01 sit on the bone, and the
# prop pose file sets its joints ({bones: {name: {p, q, s}}}, glTF local TRS). AIM: an arrow along the game's forward.
import bpy, json, sys, math
from mathutils import Matrix, Quaternion, Vector
a = sys.argv[sys.argv.index('--') + 1:]
pose_p, model_p, out_p = a[:3]; prop = a[3:6] if len(a) >= 6 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
C = Matrix.Rotation(math.radians(90), 4, 'X')   # glTF (y up) -> Blender (z up)
def glb_json(p):
    import struct
    d = open(p, 'rb').read(); n = struct.unpack_from('<I', d, 12)[0]; return json.loads(d[20:20 + n])
def trs(t, r, s): return Matrix.Translation(Vector(t)) @ Quaternion((r[3], r[0], r[1], r[2])).to_matrix().to_4x4() @ Matrix.Diagonal(Vector((*s, 1)))

def load(path, pose):   # import a glb and pose its armature from glTF local TRS; returns (armature, glTF world fn)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    arm = next(o for o in set(bpy.data.objects) - before if o.type == 'ARMATURE')
    N = glb_json(path)['nodes']; par = {c: i for i, n in enumerate(N) for c in n.get('children', [])}
    idx = {n.get('name'): i for i, n in enumerate(N)}
    def world(i, P):
        n = N[i]; c = P.get(n.get('name')) if P else None
        L = trs(c['p'], c['q'], c['s']) if c else trs(n.get('translation', [0, 0, 0]), n.get('rotation', [0, 0, 0, 1]), n.get('scale', [1, 1, 1]))
        return (world(par[i], P) if i in par else Matrix()) @ L
    AWI = arm.matrix_world.inverted(); M = {}
    for b in arm.data.bones:
        i = idx[b.name]; X = (AWI @ C @ world(i, None)).inverted() @ b.matrix_local
        M[b.name] = AWI @ C @ world(i, pose) @ X
    for pb in arm.pose.bones:
        b = pb.bone; pb.rotation_mode = 'QUATERNION'
        rest = b.parent.matrix_local.inverted() @ b.matrix_local if b.parent else b.matrix_local
        pb.matrix_basis = rest.inverted() @ (M[b.parent.name].inverted() @ M[b.name] if b.parent else M[b.name])
    bpy.context.view_layer.update()
    return arm, (lambda name, P=pose: world(idx[name], P))

cap = json.load(open(pose_p))
arm, wf = load(model_p, cap['bones']); arm.name = 'fighter'
if prop:
    pp, bone, ppose = prop
    P = json.load(open(ppose))['bones']
    for k in ('joint_00', 'joint_01'): P[k] = {'p': [0, 0, 0], 'q': [0, 0, 0, 1], 's': P.get(k, {}).get('s', [1, 1, 1])}
    parm, _ = load(pp, P); parm.name = 'prop'
    target = C @ wf(bone) @ C.inverted() @ parm.matrix_world
    parm.parent = arm; parm.parent_type = 'BONE'; parm.parent_bone = bone
    bpy.context.view_layer.update(); parm.matrix_world = target
aim = bpy.data.objects.new('AIM (game forward)', None); bpy.context.scene.collection.objects.link(aim)
aim.empty_display_type = 'SINGLE_ARROW'; aim.empty_display_size = 1.0
chest = (C @ wf('joint_17')).translation if 'joint_17' in arm.data.bones else Vector((0, 0, 1.2))
aim.matrix_world = Matrix.Translation(chest) @ Matrix.Rotation(math.radians(90), 4, 'X')   # its +Z onto glTF +z (Blender -Y)
bpy.context.scene['clip'] = cap.get('clip', ''); bpy.context.scene['frame'] = cap.get('frame', 0)
import os as _os; sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); from wire_bones import wire_bones; wire_bones()   # joints see-through (wire_bones.py)
bpy.ops.wm.save_as_mainfile(filepath=out_p)
print('saved', out_p)
