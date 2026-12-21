# Joints drawn see-through: the glTF importer gives every bone a solid Icosphere shape, which hides the model while posing.
# The armature's Display As (Octahedral) doesn't reach custom shapes: each bone's own Wireframe flag (Bone.show_wire) draws its
# shape as an outline (still clickable), in front of the mesh. Used by blend_clip.py,
# blend_hold.py and add_shield.py before they save; on its own it fixes an existing file:
#   blender -b <pose.blend> -P tools/gun-poses/wire_bones.py -- save
import bpy, sys
def wire_bones():
    for a in bpy.data.objects:
        if a.type != 'ARMATURE': continue
        a.data.display_type = 'OCTAHEDRAL'; a.show_in_front = True   # (Display As: Octahedral, the user's pick)
        for b in a.data.bones: b.show_wire = True
    ico = bpy.data.objects.get('Icosphere')   # the shapes' source mesh: never shown itself
    if ico: ico.hide_set(True) if ico.name in bpy.context.view_layer.objects else None; ico.hide_render = True
if __name__ == '__main__' and '--' in sys.argv and 'save' in sys.argv[sys.argv.index('--') + 1:]:
    wire_bones(); bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath)
