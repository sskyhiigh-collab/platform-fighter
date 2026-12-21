// Peach (character index 15, skin15): ripped from the user's Melee files (PlPeNr.dat and costumes, PlPeAJ.dat /
// GmRstMPe.dat motions; tools/melee-rip mrip.py). Frame data and attributes come straight from PlPe.dat's subaction
// scripts and attributes (tools/melee-rip/fd_game.py), then tools/gen-data.py and mevents.py. His / her rig is Melee's
// own (joint_NN = the JObj index, as the frame data's bones).
// Every normal, aerial, grab and throw is Melee's. Her specials follow Melee's code (peach-specials.js, items in
// peach-items.js; see HANDOFF "Ness and Peach"). Melee's SpecialN / SpecialLw motions play swapped figatrees, so Toad
// uses the dspecial* clips and the turnip pull the nspecial clip. Her float is peach-specials.js peachFloat.
import { FT } from '../fighter/state.js';
import { RIGS } from '../fighter/rig.js';
import { grabSet } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { MU } from '../fighter/melee.js';
import { srnd } from '../core/util.js';
import { fromFD as buildMove, nameMoves, pummelFD, hit, addHits } from '../fighter/framedata.js';
import { PEACH_FD as FD } from './peach-frames.js';
import { peachSpecials } from './peach-specials.js';

// PlCo.dat's parts table for kind 9
RIGS.peach = { hips: 'joint_02', spine: ['joint_66'], torso: 'joint_66', head: 'joint_86', shL: 'joint_70', elL: 'joint_71', fistL: 'joint_72', shR: 'joint_96', elR: 'joint_97', fistR: 'joint_98', hipL: 'joint_06', knL: 'joint_07', footL: 'joint_09', toeL: 'joint_10', hipR: 'joint_12', knR: 'joint_13', footR: 'joint_15', toeR: 'joint_16' };
// PlPe.dat common attributes: walk accel +0x4, run accel +0x20, jump h +0x3C, max +0x48, air jump h multiplier +0x54
export const PEACH_FA = { walkAccel: 0.1 * MU, runAccel: 0.1 * MU, wdSpeed: 0.2, jumpH: 0.7 * MU, jumpHMax: 1.1 * MU, djumpH: 0.9 * MU, maxJumps: 2 };

const fromFD = (n, o) => buildMove(FD, n, o);
// an item throw: its LightThrow motion (23 frames), the item let go on its script's Reverse Direction / effect frame
const throwMove = (clip, rel, inAir) => fromFD('nspecial', { ...(inAir ? asp : sp), clip, total: 23, iasa: 23, landLag: 4, rel, noRoot: true, ev: null });
const TDIR = () => FT.throwDir === 'up' ? 'Hi' : FT.throwDir === 'down' ? 'Lw' : 'F';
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
  // Toad (Melee's SpecialN: its motions are the ones named "SpecialLw" in PlPeAJ.dat, so here they're the dspecial* clips)
  nspecial: fromFD('dspecial', { ...sp, counter: [10, 30] }), nspecialAir: fromFD('dspecial_air', { ...asp, counter: [10, 30] }),
  nspecialHit: fromFD('dspecial_hit', sp), nspecialHitAir: fromFD('dspecial_hit_air', asp),
  // Peach Bomber: start, the dive (sspecialJump), then its end on the ground or in the air (End2: the rebound off a hit)
  sspecial: fromFD('sspecial_start', { ...sp, noRoot: true }), sspecialAir: fromFD('sspecial_start_air', { ...asp, noRoot: true }),
  sspecialJump: fromFD('sspecial_jump', { ...asp, noRoot: true }),
  sspecialEnd: fromFD('sspecial_end', { ...sp, noRoot: true }), sspecialEndAir: fromFD('sspecial_end_air', { ...asp, noRoot: true }), sspecialEndAir2: fromFD('sspecial_end_air2', { ...asp, noRoot: true }),
  // Peach Parasol: the rise, then the open parasol's slow fall (Melee's ItemParasolOpen / ItemParasolFall motions)
  uspecial: fromFD('uspecial_start', sp), uspecialAir: fromFD('uspecial_start_air', asp),
  float: fromFD('float', air), floatFallF: fromFD('float', { ...air, clip: 'double_jump_forward' }), floatFallB: fromFD('float', { ...air, clip: 'double_jump_back' }),   // (peach-specials.js peachFloat)
  uspecialOpen: fromFD('parasol_open', { ...asp, helpless: true, landLag: 30 }), uspecialFloat: fromFD('parasol_fall', { ...asp, helpless: true, landLag: 30 }),
  // Vegetable (Melee's SpecialLw, the motion named "SpecialN"): pulls a turnip, ground only
  dspecial: fromFD('nspecial', { ...sp, groundOnly: true }),
  // throwing what she holds (the turnip): Melee's LightThrow motions (item_throw*, PlPeAJ.dat), by direction
  itemThrow: { ...fromFD('nspecial', sp), pick: () => 'itemThrow' + TDIR() }, itemThrowAir: { ...fromFD('nspecial', asp), pick: () => 'itemThrowAir' + TDIR() },
  itemThrowF: throwMove('item_throw', 10, false), itemThrowAirF: throwMove('item_throw_air', 10, true),
  itemThrowB: throwMove('item_throw_b', 9, false), itemThrowAirB: throwMove('item_throw_air_b', 9, true),
  itemThrowHi: throwMove('item_throw_hi', 11, false), itemThrowAirHi: throwMove('item_throw_air_hi', 11, true),
  itemThrowLw: throwMove('item_throw_lw', 9, false), itemThrowAirLw: throwMove('item_throw_air_lw', 10, true),
};
// The Beam Sword (a rare pull, FT.veg 11; peach-specials.js peachItems): Melee's sword swings, PlPe.dat actions 108-111
// (Swing1, Swing3, Swing4, SwingDash; mspec.json sword_*). Their scripts: Swing1 7 % bkb 10 on frames 9-11, Swing3
// 11 % bkb 15 on 14-17, Swing4 15 % bkb 28 on 17-20 (its smash charge from 11), SwingDash 10 % bkb 8 on 2-4 and 14-16;
// all 361 degrees, growth 100, slash. Each puts four boxes out: three up the blade from her item joint (RThumbNb,
// joint_109; 13.3 and 6.7 units along it size 5, and at the hand 3.3) and one on joint_69, size 3.1.
const blade = (dmg, bkb) => [[109, 3408, 1278], [109, 1704, 1278], [109, 0, 852], [69, 0, 800]].map(([b, y, sz]) => hit(b, 0, y / 256, 0, sz / 256, dmg, 361, bkb, 100, 'slash'));
const swing = (clip, total, wins, dmg, bkb, o = {}) => addHits(fromFD('jab1', { clip, total, iasa: total, hb: [], next: null, ev: null, ...o }), wins.map(([start, end]) => ({ start, end, hitboxes: blade(dmg, bkb) })));
Object.assign(PEACH_MOVES, {
  swordJab: swing('sword_jab', 24, [[9, 11]], 7, 10),
  swordTilt: swing('sword_ftilt', 42, [[14, 17]], 11, 15),
  swordSmash: swing('sword_fsmash', 60, [[17, 20]], 15, 28, { charge: 11, chargeKey: 'smash' }),
  swordDash: swing('sword_dash', 46, [[2, 4], [14, 16]], 10, 8),
  // picking an item up (LightGet, 8 frames); in the air, a catch (the same motion over her fall)
  itemGet: fromFD('jab1', { clip: 'item_get', total: 8, iasa: 8, hb: [], next: null, ev: null }),
  itemGetAir: fromFD('nair', { clip: 'item_get', total: 8, iasa: 8, hb: [], ev: null, air: true, special: true, landLag: 4 }),
});
const M = PEACH_MOVES;
const keep = n => () => { const f = FT.f; startMove(n); FT.f = f; };
for (const [g, a] of [['nspecial', 'nspecialAir'], ['nspecialHit', 'nspecialHitAir'], ['sspecialEnd', 'sspecialEndAir']]) { M[g].offEdge = keep(a); M[a].onLand = keep(g); }
M.sspecialEndAir2.onLand = keep('sspecialEnd');
peachSpecials(M);
Object.assign(PEACH_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
// Release frames: each throw script's release command (PlPe.dat; ftcmd's "Reverse Direction", index 0: ftAction_800718A4
// sets the throw flag and the throw code lets go). grabs.js lets go before a move's last frame, so at most total - 1
for (const [n, f] of Object.entries({ fthrow: 15, bthrow: 21, uthrow: 25, dthrow: 43 })) M[n].throw.f = Math.min(f, M[n].total - 1);
nameMoves(PEACH_MOVES);
// TransN drives her (Melee's action flag 0x80000000): the Parasol's rise and her double jump (djRise, clips.js)
export const PEACH_ROOTV = { uspecial_start: 'apply', uspecial_start_air: 'apply', double_jump_forward: 'apply', double_jump_back: 'apply' };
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
