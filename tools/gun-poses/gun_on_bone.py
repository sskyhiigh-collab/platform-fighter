# Pose-file fix-ups, used by blend_hold.py (options gunbone= / hidej=) and on their own for an existing file:
#   blender -b <pose.blend> -P tools/gun-poses/gun_on_bone.py -- [gunbone=joint_60] [hidej=joint_63,...] save
# gunbone: the `gun` empty parented to that bone (it keeps its place; it then follows the hand, not gun_ctrl). Ike's axe
#   on joint_60. read_hold.py reads world matrices, so either parent reads back the same.
# hidej: the faces whose vertices are mostly weighted to those joints (a fighter's own weapon the game hides while the
#   secondary is out, as arena.js heldParts) move into their own object, hidden (Ike's sword: joint_63, under his right hand).
import bpy, bmesh, sys

def gun_on_bone(bone):
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); gun = bpy.data.objects['gun']
    bpy.context.view_layer.update(); mw = gun.matrix_world.copy()
    gun.parent = arm; gun.parent_type = 'BONE'; gun.parent_bone = bone
    bpy.context.view_layer.update(); gun.matrix_world = mw
    print('gun_on_bone:', bone)

def hide_weighted(joints, label='hidden'):
    for ob in [o for o in bpy.data.objects if o.type == 'MESH' and o.find_armature()]:
        gi = {g.index: g.name for g in ob.vertex_groups}
        on = set()
        for v in ob.data.vertices:
            w = sum(g.weight for g in v.groups if gi.get(g.group) in joints)
            if w > 0.5: on.add(v.index)
        if not on: continue
        if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
        for o in bpy.context.selected_objects: o.select_set(False)
        bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bm = bmesh.from_edit_mesh(ob.data); bm.verts.ensure_lookup_table()
        for f in bm.faces: f.select = all(v.index in on for v in f.verts)
        n = sum(f.select for f in bm.faces); bmesh.update_edit_mesh(ob.data)
        if n: bpy.ops.mesh.separate(type='SELECTED')
        bpy.ops.object.mode_set(mode='OBJECT')
        for o in bpy.context.selected_objects:
            if o is not ob: o.name = label; o.hide_set(True); o.hide_render = True
        print('hide_weighted:', ob.name, joints, n, 'faces')

def apply(opts):
    if 'gunbone' in opts: gun_on_bone(opts['gunbone'])
    if 'hidej' in opts: hide_weighted(opts['hidej'].split(','))

if __name__ == '__main__' and '--' in sys.argv:
    a = sys.argv[sys.argv.index('--') + 1:]
    apply(dict(x.split('=', 1) for x in a if '=' in x))
    if 'save' in a: bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath)
