# Build a .blend for posing a fighter's arena gun hold: the fighter (models/<id>.glb) in the pose captured from the game,
# the gun where the game puts it, and IK controls (gun_ctrl carries both hand targets and the gun; elbow poles).
#   blender -b -P blend_hold.py -- <capture.json> <model.glb> <game dir> <out.blend> shL elL fistL shR elR fistR
import bpy, json, sys, struct, base64, os, math
from mathutils import Matrix, Quaternion, Vector

a = sys.argv[sys.argv.index('--') + 1:]
cap_p, model_p, game, out_p = a[:4]
shL, elL, fistL, shR, elR, fistR = a[4:10]
cap = json.load(open(cap_p))
bpy.ops.wm.read_factory_settings(use_empty=True)

def glb_json(p):
    d = open(p, 'rb').read(); n = struct.unpack_from('<I', d, 12)[0]; return json.loads(d[20:20 + n])
def trs(t, r, s):   # glTF TRS (r: x y z w) -> Matrix
    return Matrix.Translation(Vector(t)) @ Quaternion((r[3], r[0], r[1], r[2])).to_matrix().to_4x4() @ Matrix.Diagonal(Vector((*s, 1)))
C = Matrix.Rotation(math.radians(90), 4, 'X')   # glTF (y up) -> Blender (z up)

# ---- the fighter
bpy.ops.import_scene.gltf(filepath=model_p)
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
# the arm bones' tails onto the next joint (Blender's IK runs along head -> tail); the shoulder's coincident twist joint
# stays out of the chain
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
ARMS = {}
for side, sh, fi in (('L', shL, fistL), ('R', shR, fistR)):
    E = arm.data.edit_bones; b = E[fi]; ch = []
    while b.name != sh and b.parent:
        p = b.parent
        if (p.head - b.head).length < 1e-3: break
        p.use_connect = False; p.tail = b.head.copy(); ch.append(p.name); b = p
    ARMS[side] = ch          # forearm first
bpy.ops.object.mode_set(mode='OBJECT')
J = glb_json(model_p); N = J['nodes']; par = {}
for i, n in enumerate(N):
    for c in n.get('children', []): par[c] = i
def world(i, pose):   # glTF-space matrix of node i, rest or captured pose
    n = N[i]; nm = n.get('name', ''); c = pose.get(nm) if pose else None
    L = trs(c['p'], c['q'], c['s']) if c else trs(n.get('translation', [0, 0, 0]), n.get('rotation', [0, 0, 0, 1]), n.get('scale', [1, 1, 1]))
    return (world(par[i], pose) if i in par else Matrix()) @ L
idx = {n.get('name'): i for i, n in enumerate(N)}
AWI = arm.matrix_world.inverted()
P = {}   # armature-space posed matrix of each bone
for b in arm.data.bones:
    i = idx[b.name]
    X = (AWI @ C @ world(i, None)).inverted() @ b.matrix_local          # the importer's bone-axis correction
    P[b.name] = AWI @ C @ world(i, cap['bones']) @ X
for pb in arm.pose.bones:
    b = pb.bone; pb.rotation_mode = 'QUATERNION'
    rest = b.parent.matrix_local.inverted() @ b.matrix_local if b.parent else b.matrix_local
    pose = P[b.parent.name].inverted() @ P[b.name] if b.parent else P[b.name]
    pb.matrix_basis = rest.inverted() @ pose
bpy.context.view_layer.update()
print('POSE check', max((arm.pose.bones[n].matrix.translation - P[n].translation).length for n in P), 'IKT', [ (arm.pose.bones[n].head - P[n].translation).length for n in (fistL, fistR)])

# ---- the gun
before = set(bpy.data.objects)
if 'gunFile' in cap: gp = os.path.join(game, cap['gunFile'])
else:
    gp = os.path.join(os.path.dirname(out_p), '_gun_tmp.glb'); open(gp, 'wb').write(base64.b64decode(cap['gunGlb']))
bpy.ops.import_scene.gltf(filepath=gp)
if 'gunGlb' in cap: os.remove(gp)
M = Matrix([cap['gunM'][c::4] for c in range(4)])   # (three.js: column-major)
gun = bpy.data.objects.new('gun', None); bpy.context.scene.collection.objects.link(gun)
gun.matrix_world = C @ M @ C.inverted(); gun.empty_display_size = 0.5
for o in set(bpy.data.objects) - before - {gun}:
    if o.parent is None: mw = o.matrix_world.copy(); o.parent = gun; o.matrix_world = gun.matrix_world @ mw

# ---- IK controls
def chain(fist, sh):
    n, b = 1, arm.data.bones[fist]
    while b.name != sh: b = b.parent; n += 1
    return n
bpy.context.view_layer.objects.active = arm; arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
E = arm.data.edit_bones
g = E.new('gun_ctrl'); gh = AWI @ gun.matrix_world.translation
g.head = gh; g.tail = gh + Vector((0, 0, 3)); g.use_deform = False
for side, sh, el, fi in (('L', shL, elL, fistL), ('R', shR, elR, fistR)):
    t = E.new('IK_hand.' + side); t.head = (0, 0, 0); t.tail = (0, max(1.5, E[fi].length), 0)
    t.matrix = P[fi]; t.parent = g; t.use_deform = False
    s, e, w = P[sh].translation, P[el].translation, P[fi].translation
    out = (e - (s + w) / 2); out = out.normalized() if out.length > 1e-4 else Vector((0, -1, 0))
    p = E.new('pole_elbow.' + side); p.head = e + out * 6; p.tail = p.head + Vector((0, 0, 1)); p.use_deform = False
bpy.ops.object.mode_set(mode='POSE')
for nm in ('gun_ctrl', 'IK_hand.L', 'IK_hand.R', 'pole_elbow.L', 'pole_elbow.R'):
    bn = arm.data.bones[nm]; bn.color.palette = 'THEME01' if nm.startswith('IK') else 'THEME04' if nm == 'gun_ctrl' else 'THEME03'
    arm.pose.bones[nm].rotation_mode = 'QUATERNION'
mw = gun.matrix_world.copy(); gun.parent = arm; gun.parent_type = 'BONE'; gun.parent_bone = 'gun_ctrl'
bpy.context.view_layer.update(); gun.matrix_world = mw

def elbow_err(side, el):
    bpy.context.view_layer.update(); return (arm.pose.bones[el].head - P[el].translation).length
for side, sh, el, fi in (('L', shL, elL, fistL), ('R', shR, elR, fistR)):
    fa = ARMS[side][0]; el = ARMS[side][0]
    c = arm.pose.bones[fa].constraints.new('IK')
    c.target = arm; c.subtarget = 'IK_hand.' + side
    c.chain_count = len(ARMS[side]); c.pole_target = arm; c.pole_subtarget = 'pole_elbow.' + side
    cr = arm.pose.bones[fi].constraints.new('COPY_ROTATION'); cr.target = arm; cr.subtarget = 'IK_hand.' + side
    best = None   # the pole angle that leaves the elbow where the pose has it
    for deg in range(-180, 180, 5):
        c.pole_angle = math.radians(deg); e_ = elbow_err(side, el)
        if best is None or e_ < best[0]: best = (e_, deg)
    for deg in [best[1] + d * 0.25 for d in range(-20, 21)]:
        c.pole_angle = math.radians(deg); e_ = elbow_err(side, el)
        if e_ < best[0]: best = (e_, deg)
    c.pole_angle = math.radians(best[1])
    print('tgt', (arm.pose.bones['IK_hand.' + side].head - P[fi].translation).length)
    bpy.context.view_layer.update()
    print('IK', side, ARMS[side], 'chain', c.chain_count, 'pole', best[1], 'elbow off', round(best[0], 3), 'wrist off', round((arm.pose.bones[fi].head - P[fi].translation).length, 3))

# (no action: the pose stays on the bones, so edits save as they are)
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.wm.save_as_mainfile(filepath=out_p)
print('saved', out_p)
