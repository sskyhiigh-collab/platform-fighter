# Build a .blend for posing a fighter's arena gun hold: the fighter (models/<id>.glb) in the pose captured from the game,
# the gun where the game puts it, and IK controls (gun_ctrl carries both hand targets and the gun; elbow poles).
#   blender -b -P blend_hold.py -- <capture.json> <model.glb> <game dir> <out.blend> shL elL fistL shR elR fistR
# Optional, after the arm joints: legs=hipL,knL,footL,hipR,knR,footR (leg IK: IK_foot.L/R targets, pole_knee.L/R) and
# body=waist,chest (the bones under the waist and the chest don't inherit their rotation: turn the chest without turning
# the head or shoulders, or the waist without the chest; Bone > Relations > Inherit Rotation turns it back on per bone).
# A capture with no gun (no gunM: just { bones }, e.g. a clip frame from clip_pose.py) builds the arms' IK alone, gun_ctrl
# between the hands (Marth's shield: add_shield.py puts it on his forearm afterwards).
# gunbone=<joint>: the gun on that hand bone instead of gun_ctrl (Ike's axe: joint_60); hidej=<joint,...>: the fighter's own
# weapon skinned to those joints hidden (Ike's sword: joint_63). Both in gun_on_bone.py, which also fixes an existing file.
import bpy, json, sys, struct, base64, os, math
from mathutils import Matrix, Quaternion, Vector

a = sys.argv[sys.argv.index('--') + 1:]
cap_p, model_p, game, out_p = a[:4]
shL, elL, fistL, shR, elR, fistR = a[4:10]
OPT = dict(x.split('=', 1) for x in a[10:] if '=' in x)
LEGS = OPT['legs'].split(',') if 'legs' in OPT else None   # hipL knL footL hipR knR footR
BODY = OPT['body'].split(',') if 'body' in OPT else []     # waist chest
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
def limb(sh, fi):   # the chain above `fi` up to `sh`, its bones' tails onto the next joint (first: the one above fi)
    E = arm.data.edit_bones; b = E[fi]; ch = []
    while b.parent and (b.parent.head - b.head).length < 1e-3: b = b.parent   # (a foot joint on its ankle: start at the ankle)
    while b.name != sh and b.parent:
        p = b.parent
        if (p.head - b.head).length < 1e-3: break
        p.use_connect = False; p.tail = b.head.copy(); ch.append(p.name); b = p
    return ch
ARMS = {side: limb(sh, fi) for side, sh, fi in (('L', shL, fistL), ('R', shR, fistR))}   # forearm first
LEG = {side: limb(LEGS[i], LEGS[i + 2]) for side, i in (('L', 0), ('R', 3))} if LEGS else {}   # shin first
if OPT.get('sym'):   # sym=1: mirror-exact rest frames, for Blender's X-Axis Mirror / Paste Pose Flipped (sym_names.py names them)
    # Melee's joints aren't mirrored (a right arm's local axes differ from the left's), so a mirrored rotation put the
    # other hand far off. Each right joint takes its left partner's head, tail and roll, mirrored across X; a joint on
    # the middle is put on X = 0 and rolled so its x axis runs along the body's side axis.
    E = arm.data.edit_bones; JB = [b for b in E if b.name.startswith('joint_')]
    for b in JB: b.use_connect = False
    eps = 0.004 * max(abs(b.head.z) for b in JB)
    def dep(b): return 0 if not b.parent else 1 + dep(b.parent)
    mir = lambda v: Vector((-v.x, v.y, v.z))
    used = set()
    for b in sorted(JB, key=lambda b: b.name):
        if b.name in used: continue
        if abs(b.head.x) < eps:
            b.head.x = 0; b.tail.x = 0
            if (b.tail - b.head).length < 1e-4: b.tail = b.head + Vector((0, 0, 0.5))
            b.align_roll(Vector((1, 0, 0)).cross((b.tail - b.head).normalized())); used.add(b.name); continue
        m = [c for c in JB if c.name not in used and c is not b and dep(c) == dep(b) and (c.head - mir(b.head)).length < 4 * eps]
        if not m: continue
        c = min(m, key=lambda c: (c.head - mir(b.head)).length)
        l, r = (b, c) if b.head.x > 0 else (c, b)
        r.head = mir(l.head); r.tail = mir(l.tail); r.roll = -l.roll; used |= {b.name, c.name}
FREE = []   # the bones under the waist and the chest: they keep their own rotation
for nm in BODY:
    for c in arm.data.edit_bones[nm].children: c.use_inherit_rotation = False; FREE.append(c.name)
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
def depth(b): return 0 if not b.parent else 1 + depth(b.parent)
for pb in sorted(arm.pose.bones, key=lambda pb: depth(pb.bone)):   # parents first; armature space, so no-inherit bones come out right
    b = pb.bone; pb.rotation_mode = 'QUATERNION'
    rest = b.parent.matrix_local.inverted() @ b.matrix_local if b.parent else b.matrix_local
    pose = P[b.parent.name].inverted() @ P[b.name] if b.parent else P[b.name]
    pb.matrix_basis = rest.inverted() @ pose
for nm in FREE:   # (no inherited rotation: set in armature space, against the parent as it's now posed)
    bpy.context.view_layer.update(); arm.pose.bones[nm].matrix = P[nm]
bpy.context.view_layer.update()
print('POSE check', max((arm.pose.bones[n].matrix.translation - P[n].translation).length for n in P), 'IKT', [ (arm.pose.bones[n].head - P[n].translation).length for n in (fistL, fistR)])

# ---- the gun
HAS_GUN = 'gunM' in cap
before = set(bpy.data.objects)
if not HAS_GUN: gun = None
elif 'gunFile' in cap: gp = os.path.join(game, cap['gunFile'])
else:
    gp = os.path.join(os.path.dirname(out_p), '_gun_tmp.glb'); open(gp, 'wb').write(base64.b64decode(cap['gunGlb']))
if HAS_GUN:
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
g = E.new('gun_ctrl'); gh = AWI @ gun.matrix_world.translation if gun else (P[fistL].translation + P[fistR].translation) / 2
g.head = gh; g.tail = gh + Vector((0, 0, 3)); g.use_deform = False
for side, sh, el, fi in (('L', shL, elL, fistL), ('R', shR, elR, fistR)):
    t = E.new('IK_hand.' + side); t.head = (0, 0, 0); t.tail = (0, max(1.5, E[fi].length), 0)
    t.matrix = P[fi]; t.parent = g; t.use_deform = False
    s, e, w = P[sh].translation, P[el].translation, P[fi].translation
    out = (e - (s + w) / 2); out = out.normalized() if out.length > 1e-4 else Vector((0, -1, 0))
    p = E.new('pole_elbow.' + side); p.head = e + out * 6; p.tail = p.head + Vector((0, 0, 1)); p.use_deform = False
FOOT = {}
if LEGS:
    for side, i in (('L', 0), ('R', 3)):
        hp, kn, ft = LEGS[i:i + 3]; FOOT[side] = ft
        t = E.new('IK_foot.' + side); t.head = (0, 0, 0); t.tail = (0, max(1.5, E[ft].length), 0); t.matrix = P[ft]; t.use_deform = False
        s_, k_, f_ = P[hp].translation, P[kn].translation, P[ft].translation
        out = (k_ - (s_ + f_) / 2); out = out.normalized() if out.length > 1e-4 else Vector((0, -1, 0))
        p = E.new('pole_knee.' + side); p.head = k_ + out * 8; p.tail = p.head + Vector((0, 0, 1)); p.use_deform = False
CTRL = ['gun_ctrl', 'IK_hand.L', 'IK_hand.R', 'pole_elbow.L', 'pole_elbow.R'] + (['IK_foot.L', 'IK_foot.R', 'pole_knee.L', 'pole_knee.R'] if LEGS else [])
bpy.ops.object.mode_set(mode='POSE')
for nm in CTRL:
    bn = arm.data.bones[nm]; bn.color.palette = 'THEME01' if nm.startswith('IK_hand') else 'THEME09' if nm.startswith('IK_foot') else 'THEME04' if nm == 'gun_ctrl' else 'THEME03'
    arm.pose.bones[nm].rotation_mode = 'QUATERNION'
if gun:
    mw = gun.matrix_world.copy(); gun.parent = arm; gun.parent_type = 'BONE'; gun.parent_bone = 'gun_ctrl'
    bpy.context.view_layer.update(); gun.matrix_world = mw

def elbow_err(side, el):
    bpy.context.view_layer.update(); return (arm.pose.bones[el].head - P[el].translation).length
LIMBS = [(side, ARMS[side], fi, 'IK_hand.' + side, 'pole_elbow.' + side) for side, fi in (('L', fistL), ('R', fistR))]
LIMBS += [(side, LEG[side], FOOT[side], 'IK_foot.' + side, 'pole_knee.' + side) for side in FOOT]
WEIGHTED = set()   # bones that deform some vertex
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    gi = {g.index: g.name for g in o.vertex_groups}
    for v in o.data.vertices:
        for ge in v.groups:
            if ge.weight > 1e-3 and ge.group in gi: WEIGHTED.add(gi[ge.group])
for side, CH, fi, tgt, pole in LIMBS:
    fa = CH[0]; el = CH[0]
    c = arm.pose.bones[fa].constraints.new('IK')
    c.target = arm; c.subtarget = tgt
    c.chain_count = len(CH); c.pole_target = arm; c.pole_subtarget = pole
    # a link in the chain that carries no mesh stays rigid (Ganondorf's joint_24: the forearm is skinned to joint_23, a
    # stub past the elbow, and the hand hangs off joint_24 after it): bending there swung the hand away from the sleeve,
    # so it floated off the wrist
    for b in CH[:-1]:
        if b not in WEIGHTED: pb = arm.pose.bones[b]; pb.lock_ik_x = pb.lock_ik_y = pb.lock_ik_z = True
    cr =arm.pose.bones[fi].constraints.new('COPY_ROTATION'); cr.target = arm; cr.subtarget = tgt
    best = None   # the pole angle that leaves the elbow where the pose has it
    for deg in range(-180, 180, 5):
        c.pole_angle = math.radians(deg); e_ = elbow_err(side, el)
        if best is None or e_ < best[0]: best = (e_, deg)
    for deg in [best[1] + d * 0.25 for d in range(-20, 21)]:
        c.pole_angle = math.radians(deg); e_ = elbow_err(side, el)
        if e_ < best[0]: best = (e_, deg)
    c.pole_angle = math.radians(best[1])
    bpy.context.view_layer.update()
    print('IK', tgt, CH, 'chain', c.chain_count, 'pole', best[1], 'elbow off', round(best[0], 3), 'wrist off', round((arm.pose.bones[fi].head - P[fi].translation).length, 3))

# (no action: the pose stays on the bones, so edits save as they are)
bpy.ops.object.mode_set(mode='OBJECT')
import os as _os; sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); from gun_on_bone import apply as _fix; _fix(OPT)   # gunbone= / hidej= (gun_on_bone.py)
import os as _os; sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); from wire_bones import wire_bones; wire_bones()   # joints see-through (wire_bones.py)
bpy.ops.wm.save_as_mainfile(filepath=out_p)
print('saved', out_p)
