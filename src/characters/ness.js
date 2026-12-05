// Ness (character index 14, skin14): ripped from the user's Melee files (PlNsNr.dat and costumes, PlNsAJ.dat /
// GmRstMNs.dat motions; tools/melee-rip mrip.py). Frame data and attributes come straight from PlNs.dat's subaction
// scripts and attributes (tools/melee-rip/fd_game.py), then tools/gen-data.py and mevents.py. His / her rig is Melee's
// own (joint_NN = the JObj index, as the frame data's bones).
// FIRST PASS: every normal, aerial, grab and throw is Melee's. The specials play Melee's motions with their scripts'
// hitboxes and events, but their C code (decomp ft/kinds/ftNess) isn't ported yet:
//   PK Flash (ftnessspecialn.c and itnesspkflash*.c: the steered flash and its blast), PK Fire (specials.c,
//   itnesspkfire / pkfirepillar.c), PK Thunder (specialhi.c and itnesspkthunderball / trail.c: the steered ball and
//   PK Thunder 2), PSI Magnet (speciallw.c: absorbing energy shots). The yo-yo smashes' charge holds aren't used.
import { FT } from '../fighter/state.js';
import { RIGS } from '../fighter/rig.js';
import { grabSet } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { MU } from '../fighter/melee.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { NESS_FD as FD } from './ness-frames.js';

// PlCo.dat's parts table for kind 8
RIGS.ness = { hips: 'joint_02', spine: ['joint_05'], torso: 'joint_05', head: 'joint_23', shL: 'joint_08', elL: 'joint_09', fistL: 'joint_10', shR: 'joint_30', elR: 'joint_31', fistR: 'joint_32', hipL: 'joint_48', knL: 'joint_49', footL: 'joint_51', toeL: 'joint_52', hipR: 'joint_55', knR: 'joint_56', footR: 'joint_58', toeR: 'joint_59' };
// PlNs.dat common attributes: walk accel +0x4, run accel +0x20, jump h +0x3C, max +0x48, air jump h multiplier +0x54
export const NESS_FA = { walkAccel: 0.1 * MU, runAccel: 0.04 * MU, wdSpeed: 0.2, jumpH: 1.0 * MU, jumpHMax: 1.3 * MU, djumpH: 0.8 * MU, maxJumps: 2 };

const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 10 };
export const NESS_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 3, 16] }),
  jab2: fromFD('jab2', { next: ['jab3', 3, 18] }), jab3: fromFD('jab3'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_m', 'ftilt_l'] }), ftilt_h: fromFD('ftilt_h'), ftilt_m: fromFD('ftilt_m'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash' }), usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // PK Flash: start, hold while special is held, end
  nspecial: fromFD('nspecial_start', { ...sp, then: () => 'nspecialHold' }), nspecialHold: fromFD('nspecial_hold', { ...sp, loop: 'nspecialHold', loopKey: 'spec', loopEnd: 'nspecialEnd' }), nspecialEnd: fromFD('nspecial_end', sp),
  nspecialAir: fromFD('nspecial_start_air', { ...asp, then: () => 'nspecialEndAir' }), nspecialEndAir: fromFD('nspecial_end_air', asp),
  // PK Fire
  sspecial: fromFD('sspecial', sp), sspecialAir: fromFD('sspecial_air', asp),
  // PK Thunder: start, then the end (the ball and PK Thunder 2 aren't ported)
  uspecial: fromFD('uspecial_start', { ...sp, then: () => 'uspecialEnd' }), uspecialEnd: fromFD('uspecial_end', sp),
  uspecialAir: fromFD('uspecial_start_air', { ...asp, then: () => 'uspecialEndAir' }), uspecialEndAir: fromFD('uspecial_end_air', asp),
  // PSI Magnet: start, hold while special is held, end
  dspecial: fromFD('dspecial_start', { ...sp, then: () => 'dspecialHold' }), dspecialHold: fromFD('dspecial_hold', { ...sp, loop: 'dspecialHold', loopKey: 'spec', loopEnd: 'dspecialEnd' }), dspecialEnd: fromFD('dspecial_end', sp),
  dspecialAir: fromFD('dspecial_start_air', { ...asp, then: () => 'dspecialEndAir' }), dspecialEndAir: fromFD('dspecial_end_air', asp),
};
const M = NESS_MOVES;
const keep = n => () => { const f = FT.f; startMove(n); FT.f = f; };
for (const [g, a] of [['sspecial', 'sspecialAir']]) if (M[g] && M[a]) { M[g].offEdge = keep(a); M[a].onLand = keep(g); }
Object.assign(NESS_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
nameMoves(NESS_MOVES);
export const NESS_ROOTV = {};
