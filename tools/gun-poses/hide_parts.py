# Hide a pose .blend's model parts the game hides: the faces whose material is a given Melee DObj (material name
# "<anything>_<dobj>", as rig.js setPartGroups reads it) move into their own object, hidden in the viewport and render
# (unhide it from the outliner to see it). For parts the posed move never shows, like Ganondorf's sword (DObjs 82-85)
# during his float, and the low-poly set (86-89) the game keeps off.
#   blender -b <pose.blend> -P hide_parts.py -- <label> <dobj,dobj,...>
import bpy, sys, bmesh
a = sys.argv[sys.argv.index('--') + 1:]
label, D = a[0], {int(x) for x in a[1].split(',')}
ob = next(o for o in bpy.data.objects if o.type == 'MESH' and o.find_armature())
def dobj(m):
    try: return int((m.name if m else '').split('_')[1].split('.')[0])
    except (IndexError, ValueError): return None
slots = {i for i, s in enumerate(ob.material_slots) if dobj(s.material) in D}
print('hide_parts:', label, [ob.material_slots[i].material.name for i in slots])
if slots:
    for o in bpy.context.selected_objects: o.select_set(False)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bm = bmesh.from_edit_mesh(ob.data)
    for f in bm.faces: f.select = f.material_index in slots
    bmesh.update_edit_mesh(ob.data); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
    new = next(o for o in bpy.context.selected_objects if o.type == 'MESH' and o is not ob)
    new.name = label; new.hide_set(True); new.hide_render = True
    bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath)
