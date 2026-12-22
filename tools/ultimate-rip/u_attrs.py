# Ultimate fighter parameters -> the attributes JSON gen-data.py reads (attributes_skinN.json's keys: faFromAttr in
# fighter/framedata.js), plus Ultimate-only values under "ult" for the character file.
#   py tools/ultimate-rip/u_attrs.py <fighter> <out.json>
# Sources (u_extract.py): fighter/common/param/fighter_param.prc (the fighter's row), fighter_param_motion.prc (dodges),
# vl.prc (the fighter's own specials' params, dumped whole under ult.vl with labels).
# Units are Ultimate's, which are Melee's kind (units / frame, 60 a second): Mac's run 2.464 against Falcon's 2.3. The
# engine converts with MU as for Melee. Mapping (Ultimate -> Melee name):
#   weight; air_accel_y -> gravity; air_speed_y_stable -> fallSpeed; dive_speed_y -> fastFallSpeed;
#   walk_speed_max -> walkSpeed; run_speed_max -> runSpeed; dash_speed -> initialDash / initialDashSpeed;
#   ground_brake -> traction; air_brake_x -> airFriction; air_speed_x_stable -> airSpeed;
#   air_accel_x_add / _mul -> airAccelerationBase / Additional (the engine adds them: 0.04, Ultimate Frame Data's
#   "total air acceleration"); jump_squat_frame -> jumpSquat; jump_y / mini_jump_y / jump_aerial_y -> jump heights;
#   landing_frame -> emptyLandingLag; wall_jump_type -> canWallJump; jump_count_max -> maxJumps.
#   dashFrames: the dash motion's length (Ultimate has no per-fighter dash-length param).
# Dodges (ult.dodges): intangible from <x>_hit_xlu_frame for <x>_hit_normal_frame frames; first actionable frame
# <x>_cancel_frame (air dodge: escape_air_stiff_frame + 1, its last frame; plus its landing lag). Checked on Little Mac against Ultimate
# Frame Data: spot dodge 3-14 / 23 frames, rolls 4-12 / 26 and 4-14 / 32, air dodge 2-26 / 49, directional 2-18.
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import u_names                                   # noqa: E402
sys.path.insert(0, os.path.join(u_names.OS, 'ssbu-recomp', 'fighter_sdk', 'tools', 'brawl'))
import ssbh, prc                                 # noqa: E402

fighter, out_path = sys.argv[1], sys.argv[2]
ROOT = os.path.join(HERE, '..', '..', 'work folder (temp files)', 'ultimate', fighter)
PARAM = os.path.join(ROOT, 'fighter', 'common', 'param')
LAB = prc.labels(os.path.join(u_names.OS, 'deps', 'reference', 'param-labels', 'ParamLabels.csv'))

def val(v):
    if v[0] == 'struct': return {LAB.get(k, hex(k)): val(x) for k, x in v[1]}
    if v[0] == 'list': return [val(x) for x in v[1]]
    if v[0] == 'hash': return LAB.get(v[1], hex(v[1]))
    return round(v[1], 6) if isinstance(v[1], float) else v[1]
def row_of(path):
    for r in prc.load(path).root[1][0][1][1]:
        d = val(r)
        if d.get('fighter_kind') == 'fighter_kind_' + fighter: return d
    raise SystemExit('no %s row in %s' % (fighter, path))

P = row_of(os.path.join(PARAM, 'fighter_param.prc'))
PM = row_of(os.path.join(PARAM, 'fighter_param_motion.prc'))
MOTION = u_names.load(fighter)[0]
dash = ssbh.load(os.path.join(ROOT, 'fighter', fighter, 'motion', 'body', 'c00', MOTION['dash']))[2]['final_frame_index']

A = dict(weight=P['weight'], gravity=P['air_accel_y'], fallSpeed=P['air_speed_y_stable'], fastFallSpeed=P['dive_speed_y'],
         walkSpeed=P['walk_speed_max'], runSpeed=P['run_speed_max'], initialDash=P['dash_speed'], initialDashSpeed=P['dash_speed'],
         dashFrames=int(round(dash)), traction=P['ground_brake'], airFriction=P['air_brake_x'], airSpeed=P['air_speed_x_stable'],
         airAccelerationBase=P['air_accel_x_add'], airAccelerationAdditional=P['air_accel_x_mul'], jumpSquat=P['jump_squat_frame'],
         jumpHeight=P['jump_y'], shortHopHeight=P['mini_jump_y'], doubleJumpHeight=P['jump_aerial_y'],
         emptyLandingLag=int(P['landing_frame']), canWallJump=P['wall_jump_type'] != 0, maxJumps=P['jump_count_max'])

def dodge(x, total_key, last=False):
    s, n = int(PM['escape_%s_hit_xlu_frame' % x]), int(PM['escape_%s_hit_normal_frame' % x])
    return dict(intangible=[s, s + n - 1], iasa=int(PM[total_key]) + (1 if last else 0))   # (last: the key is the last frame)
dodges = dict(spotdodge=dodge('n', 'escape_n_cancel_frame'), roll_forward=dodge('f', 'escape_f_cancel_frame'),
              roll_back=dodge('b', 'escape_b_cancel_frame'), airdodge=dodge('air', 'escape_air_stiff_frame', True),
              airdodge_directional=dodge('air_slide', 'escape_air_slide_stiff_frame', True))
dodges['airdodge_directional']['iasaByDirection'] = {d: int(PM['escape_air_slide_%sstiff_frame' % k]) + 1 for d, k in
                                                     (('up', 'u_'), ('side', ''), ('down', 'd_'))}
COMMON = {LAB.get(k, hex(k)): x[1] for k, x in prc.load(os.path.join(PARAM, 'common.prc')).root[1] if x[0] not in ('list', 'struct')}
dodges['airdodge']['landingLag'] = int(COMMON['landing_frame_escape_air'])   # (shared by every fighter: 10)
dodges['airdodge_directional']['landingLag'] = [int(PM['landing_frame_escape_air_slide']), int(PM['landing_frame_escape_air_slide_max'])]
dodges['airdodge_directional']['slide'] = dict(speed=PM['escape_air_slide_speed'], distance=PM['escape_air_slide_distance'],
                                               endSpeed=PM['escape_air_slide_end_speed'])
KEEP = ('scale', 'height', 'jump_initial_y', 'jump_speed_x', 'jump_speed_x_mul', 'jump_speed_x_max', 'jump_aerial_speed_x_mul',
        'walk_accel_add', 'walk_accel_mul', 'run_accel_add', 'run_accel_mul', 'air_brake_y', 'shield_radius', 'cliff_jump_y',
        'cliff_jump_x_speed', 'landing_frame_light', 'landing_heavy_frame', 'escape_air_landing_frame', 'attack_s4_hold_frame',
        'attack_hi4_hold_frame', 'attack_lw4_hold_frame', 'attack_s4_hold_keep_frame', 'attack_s4_smash_hold_attack_up',
        'attack_combo_max', 'attack_100_enable_cnt', 'passive_wall_jump_x_speed', 'passive_wall_jump_y_speed', 'wind_resistance')
A['ult'] = dict({k: P[k] for k in KEEP if k in P}, dodges=dodges,
                vl=val(prc.load(os.path.join(ROOT, 'fighter', fighter, 'param', 'vl.prc')).root))
json.dump(A, open(out_path, 'w'), indent=1)
print(json.dumps({k: v for k, v in A.items() if k != 'ult'}))
print('dodges', json.dumps(dodges))
print('vl.prc:', ', '.join(A['ult']['vl'])[:600])
