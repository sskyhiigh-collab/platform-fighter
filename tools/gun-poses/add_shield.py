# Adds Marth's shield (models/marth-shield.glb) to a pose .blend from blend_clip.py or blend_hold.py, parented to his left forearm bone
# (joint_29, elbow to wrist) where the game puts it: mid-forearm, its long side along the forearm, its face out from
# his body, 0.6 m tall for a 1.8 m fighter. Pose the arm (the shield follows) and move the shield as you like.
#   blender -b <pose.blend> -P add_shield.py -- <marth-shield.glb> [forearm bone]
import bpy, sys
from mathutils import Matrix, Vector
a = sys.argv[sys.argv.index('--') + 1:]; shield_p = a[0]; bone = a[1] if len(a) > 1 else 'joint_29'
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')   # ('fighter' from blend_clip.py, 'armature' from blend_hold.py)
pts = [o.matrix_world @ Vector(c) for o in bpy.data.objects if o.type == 'MESH' for c in o.bound_box]
H = max(p.z for p in pts) - min(p.z for p in pts)                    # the fighter's height, in the file's units
before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=shield_p)
sh = next(o for o in set(bpy.data.objects) - before if o.type == 'MESH'); sh.name = 'shield'
for o in set(bpy.data.objects) - before - {sh}: bpy.data.objects.remove(o)   # (any empty the importer added)
sh.parent = None
pb = arm.pose.bones[bone]; head = arm.matrix_world @ pb.head; tail = arm.matrix_world @ pb.tail
fa = (tail - head).normalized()                                       # along the forearm
chest = arm.matrix_world @ arm.pose.bones['joint_21'].head
n = (head - chest); n.z *= 0.3; n = (n - fa * n.dot(fa)).normalized()  # out from the body, square to the forearm
y, z = fa, n; x = y.cross(z).normalized()                             # the model: top glTF +z (Blender -Y: toward the elbow), face glTF +y (Blender +Z: out) (was upside down, back to front)
s = 0.6 / 1.8 * H / 5.2
M = Matrix((x, y, z)).transposed().to_4x4() @ Matrix.Diagonal((s, s, s, 1))
M.translation = head.lerp(tail, 0.55) + n * (0.06 / 1.8 * H)
sh.matrix_world = M
sh.parent = arm; sh.parent_type = 'BONE'; sh.parent_bone = bone
bpy.context.view_layer.update(); sh.matrix_world = M
import os as _os; sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); from wire_bones import wire_bones; wire_bones()   # joints see-through (wire_bones.py)
bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath)
print('shield added on', bone, 'height', round(H, 2))
