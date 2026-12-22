# Shared by u_anims.py and u_acmd.py: a fighter's motion list (motion kind -> animation file, ACMD script hash, cancel
# frame) and the engine's clip names -> Ultimate motion kinds (LOCO: locomotion, x/z travel stripped; MOVES: the rest).
import json, os, struct, sys
HERE = os.path.dirname(os.path.abspath(__file__))
OS = os.path.join(HERE, '..', '..', '..', 'OpenSmash')
sys.path.insert(0, os.path.join(OS, 'ssbu-recomp', 'fighter_sdk', 'tools', 'brawl'))
from motion_list import MotionList, hash40  # noqa: E402

def load(fighter):
    """-> (MOTION {kind: anim file}, ROWS {kind: Row}, LOCO, MOVES, SPEC)"""
    MDIR = os.path.join(HERE, '..', '..', 'work folder (temp files)', 'ultimate', fighter, 'fighter', fighter, 'motion', 'body', 'c00')
    # ---------- motion kind -> animation file ----------
    LABELS = {}
    for ln in open(os.path.join(OS, 'deps', 'reference', 'param-labels', 'motion_list', 'Labels.txt'), encoding='utf-8'):
        s = ln.strip().split(',')[-1]
        if s: LABELS[hash40(s)] = s
    MOTION, ROWS = {}, {}
    for r in MotionList(open(os.path.join(MDIR, 'motion_list.bin'), 'rb').read()).rows:
        a = [LABELS.get(x) for x in r.anims if x]
        if r.key in LABELS:
            ROWS[LABELS[r.key]] = r
            if a and a[0]: MOTION[LABELS[r.key]] = a[0]

    # ---------- engine clip -> motion kind ----------
    LOCO = dict(idle='wait', walk_slow='walk_slow', walk_middle='walk_middle', walk_fast='walk_fast', dash='dash', run='run',
      skid=['run_brake_r', 'run_brake'], turn='turn', turn_run='turn_run', jumpsquat='jump_squat', rise_forward='jump_f', rise_back='jump_b',
      fall='fall', fall_forward='fall_f', fall_back='fall_b', double_jump_forward='jump_aerial_f', double_jump_back='jump_aerial_b',
      double_jump_fall='fall_aerial', double_jump_fall_forward='fall_aerial_f', double_jump_fall_back='fall_aerial_b', land='landing_heavy',
      crouch_start='squat', crouch='squat_wait', crouch_end='squat_rv', shield_start='guard_on', shield='guard', shield_end='guard_off',
      shield_stun='guard_damage', airdodge='escape_air', helpless_fall='fall_special', helpless_fall_forward='fall_special_f',
      helpless_fall_back='fall_special_b', tumble_up='damage_fly_hi', tumble_mid='damage_fly_n', tumble_down='damage_fly_lw',
      tumble_top='damage_fly_top', tumble_spin='damage_fly_roll', tumble_fall=['damage_fall', 'fall_damage'],
      grabbed_high_pulled='capture_pulled_hi', grabbed_high='capture_wait_hi', grabbed_high_hit='capture_damage_hi',
      grabbed_low_pulled='capture_pulled_lw', grabbed_low='capture_wait_lw', grabbed_low_hit='capture_damage_lw',
      grabbed_release='capture_cut', grabbed_escape_jump='capture_jump', grab_hold='catch_wait', grab_release='catch_cut',
      ledge_grab='cliff_catch', ledge_hang='cliff_wait', ledge_hang_2='cliff_wait', knockdown_spot_down=['down_spot_d', 'down_spot_u'],
      knockdown_lying_up='down_wait_u', knockdown_lying_down='down_wait_d', sleep_start='fura_sleep_start', sleep='fura_sleep_loop',
      sleep_end='fura_sleep_end', taunt='appeal_s_r', taunt_up='appeal_hi_r', taunt_down='appeal_lw_r')
    for p, e in (('hi', 'high'), ('n', 'mid'), ('lw', 'low'), ('air', 'air')):
        for i in (1, 2, 3): LOCO['hitstun_%s%d' % (e, i)] = 'damage_%s_%d' % (p, i)
    MOVES = dict(roll_forward='escape_f', roll_back='escape_b', spotdodge='escape',
      jab1='attack_11', jab2='attack_12', jab3='attack_13', rapidjabs_start='attack_100_start', rapidjabs_loop='attack_100',
      rapidjabs_end='attack_100_end', dashattack='attack_dash',
      ftilt_h=['attack_s3_hi', 'attack_s3_s'], ftilt_mh=['attack_s3_hi', 'attack_s3_s'], ftilt_m='attack_s3_s',
      ftilt_ml=['attack_s3_lw', 'attack_s3_s'], ftilt_l=['attack_s3_lw', 'attack_s3_s'], utilt='attack_hi3', dtilt='attack_lw3',
      fsmash_h=['attack_s4_hi', 'attack_s4_s'], fsmash_m='attack_s4_s', fsmash_l=['attack_s4_lw', 'attack_s4_s'],
      usmash='attack_hi4', dsmash='attack_lw4',
      fsmash_h_charge='attack_s4_hold', fsmash_m_charge='attack_s4_hold', fsmash_l_charge='attack_s4_hold',
      usmash_charge='attack_hi4_hold', dsmash_charge='attack_lw4_hold',
      nair='attack_air_n', fair='attack_air_f', bair='attack_air_b', uair='attack_air_hi', dair='attack_air_lw',
      nair_landing='landing_air_n', fair_landing='landing_air_f', bair_landing='landing_air_b', uair_landing='landing_air_hi',
      dair_landing='landing_air_lw', grab='catch', dashgrab='catch_dash', pivotgrab='catch_turn', pummel='catch_attack',
      fthrow='throw_f', bthrow='throw_b', uthrow='throw_hi', dthrow='throw_lw',
      ledge_getup='cliff_climb_quick', ledge_getup_slow=['cliff_climb_slow', 'cliff_climb_quick'],
      ledge_attack='cliff_attack_quick', ledge_attack_slow=['cliff_attack_slow', 'cliff_attack_quick'],
      ledge_roll='cliff_escape_quick', ledge_roll_slow=['cliff_escape_slow', 'cliff_escape_quick'],
      ledge_jump_1='cliff_jump_quick1', ledge_jump_2='cliff_jump_quick2',
      ledge_jump_slow_1=['cliff_jump_slow1', 'cliff_jump_quick1'], ledge_jump_slow_2=['cliff_jump_slow2', 'cliff_jump_quick2'],
      knockdown_bounce_up='down_bound_u', knockdown_bounce_down='down_bound_d', knockdown_hit_up='down_damage_u',
      knockdown_hit_down='down_damage_d', knockdown_spot_up=['down_spot_u', 'down_spot_d'],
      getup_up='down_stand_u', getup_down='down_stand_d', getup_attack_up='down_attack_u', getup_attack_down='down_attack_d',
      getup_roll_forward_up='down_forward_u', getup_roll_forward_down='down_forward_d', getup_roll_back_up='down_back_u',
      getup_roll_back_down='down_back_d', tech_inplace='passive', tech_roll_forward='passive_stand_f', tech_roll_back='passive_stand_b',
      tech_wall='passive_wall', tech_walljump='passive_wall_jump', tech_ceiling='passive_ceil')
    VICTORY = {'victory%d' % i: 'win_%d' % i for i in (1, 2, 3)}
    VICTORY.update({'victory%d_loop' % i: 'win_%d_wait' % i for i in (1, 2, 3)})
    MOVES.update(VICTORY)
    SPEC = json.load(open(os.path.join(HERE, 'uspec.json'))).get(fighter, {})
    MOVES.update(SPEC.get('clips', {}))
    for k in SPEC.get('drop', []): LOCO.pop(k, None); MOVES.pop(k, None)
    return MOTION, ROWS, LOCO, MOVES, SPEC
