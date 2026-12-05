// Peach (character index 15, skin15): ripped from the user's Melee files (PlPeNr.dat and costumes, PlPeAJ.dat /
// GmRstMPe.dat motions; tools/melee-rip mrip.py). Frame data and attributes come straight from PlPe.dat's subaction
// scripts and attributes (tools/melee-rip/fd_game.py), then tools/gen-data.py and mevents.py. His / her rig is Melee's
// own (joint_NN = the JObj index, as the frame data's bones).
// FIRST PASS: every normal, aerial, grab and throw is Melee's. The specials play Melee's motions with their scripts'
// hitboxes and events, but their C code (decomp ft/kinds/ftPeach) isn't ported yet:
//   Toad (ftpeachspecialn.c: the counter and its spores, itpeachtoad / toadspore.c), Peach Bomber (specials.c: the
//   dive and its explosion, itpeachexplode.c), Peach Parasol (specialhi.c, itpeachparasol.c: the rise and the
//   parasol's float), Vegetable (speciallw.c, itpeachturnip.c: pulling and throwing turnips). Her float (Fuwafuwa) isn't in yet.
import { FT } from '../fighter/state.js';
import { RIGS } from '../fighter/rig.js';
import { grabSet } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { MU } from '../fighter/melee.js';
import { srnd } from '../core/util.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { PEACH_FD as FD } from './peach-frames.js';

// PlCo.dat's parts table for kind 9
RIGS.peach = { hips: 'joint_02', spine: ['joint_66'], torso: 'joint_66', head: 'joint_86', shL: 'joint_70', elL: 'joint_71', fistL: 'joint_72', shR: 'joint_96', elR: 'joint_97', fistR: 'joint_98', hipL: 'joint_06', knL: 'joint_07', footL: 'joint_09', toeL: 'joint_10', hipR: 'joint_12', knR: 'joint_13', footR: 'joint_15', toeR: 'joint_16' };
// PlPe.dat common attributes: walk accel +0x4, run accel +0x20, jump h +0x3C, max +0x48, air jump h multiplier +0x54
export const PEACH_FA = { walkAccel: 0.1 * MU, runAccel: 0.1 * MU, wdSpeed: 0.2, jumpH: 0.7 * MU, jumpHMax: 1.1 * MU, djumpH: 0.9 * MU, maxJumps: 2 };

const fromFD = (n, o) => buildMove(FD, n, o);
const S4 = ['fsmashClub', 'fsmashPan', 'fsmashRacket'];
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 10 };
export const PEACH_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 3, 16] }),
  jab2: fromFD('jab2'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m'),   // (Peach's forward tilt has no angled versions)
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  // Forward smash: golf club, frying pan or tennis racket, picked at random and never the same twice running
  // (ftpeachattacks4.c ftPe_AttackS4_Enter); each one's script shows its prop (model set 3, PEACH_PARTS)
  fsmash: fromFD('fsmash_club', { chargeKey: 'smash', pick: () => { let i; do i = Math.floor(srnd() * 3); while (i === (FT.peS4 || 0) - 1); FT.peS4 = i + 1; return S4[i]; } }),
  fsmashClub: fromFD('fsmash_club', { chargeKey: 'smash' }), fsmashPan: fromFD('fsmash_pan', { chargeKey: 'smash' }), fsmashRacket: fromFD('fsmash_racket', { chargeKey: 'smash' }), usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Toad
  nspecial: fromFD('nspecial', sp), nspecialAir: fromFD('nspecial', asp),
  // Peach Bomber: start, then the end
  sspecial: fromFD('sspecial_start', { ...sp, then: () => 'sspecialEnd' }), sspecialEnd: fromFD('sspecial_end', sp),
  sspecialAir: fromFD('sspecial_start_air', { ...asp, then: () => 'sspecialEndAir' }), sspecialEndAir: fromFD('sspecial_end_air', asp),
  // Peach Parasol: start, then the end (the parasol float isn't ported)
  uspecial: fromFD('uspecial_start', { ...sp, then: () => 'uspecialEndAir' }), uspecialAir: fromFD('uspecial_start_air', { ...asp, then: () => 'uspecialEndAir' }),
  uspecialEndAir: fromFD('uspecial_end_air', { ...asp, helpless: true, landLag: 20 }),
  // Vegetable (the turnip isn't ported)
  dspecial: fromFD('dspecial', sp), dspecialAir: fromFD('dspecial_air', asp),
};
const M = PEACH_MOVES;
const keep = n => () => { const f = FT.f; startMove(n); FT.f = f; };
for (const [g, a] of [['dspecial', 'dspecialAir']]) if (M[g] && M[a]) { M[g].offEdge = keep(a); M[a].onLand = keep(g); }
Object.assign(PEACH_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
nameMoves(PEACH_MOVES);
export const PEACH_ROOTV = { uspecial_start: 'apply', uspecial_start_air: 'apply' };
// Melee's model sets (PlPe.dat FtPartsDesc, by costume; rig.js setPartGroups) and their states at spawn
// (ftpeach.c ftPe_Init_OnDeath): 2 crown? / 3 the fsmash props (club, racket, pan: hidden) / 4 the hands' open / closed
// pair; the Ye (Daisy-coloured) costume has its own DObj numbers and an extra set (5).
export const PEACH_PARTS = {
  def: { lo: -1, 2: 0, 3: -1, 4: 0, 5: 0 },
  rows: {
    // lo: the sets' low-poly copies (the table's second detail level), never drawn up close: the rip only dropped set 0's
    _: { lo: [[44, 45, 62, 63, 64, 65, 68, 69, 70, 71, 72, 73, 29, 30, 66, 67]], 2: [[50, 51]], 3: [[55, 56, 57, 58], [74, 75, 76], [77, 78, 79, 80]], 4: [[4, 5, 6], [59, 60, 61]] },
    Ye: { lo: [[40, 41, 64, 65, 66, 67, 70, 71, 72, 73, 74, 75, 25, 26, 68, 69]], 2: [[43, 44]], 3: [[57, 58, 59, 60], [76, 77, 78], [79, 80, 81, 82]], 4: [[3, 4, 5], [61, 62, 63]], 5: [[45, 46, 47, 48, 49, 50, 51]] },
  },
};
