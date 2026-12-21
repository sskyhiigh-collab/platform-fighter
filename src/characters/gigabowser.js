// Giga Bowser (Melee kind 31): the Primid Horde's fake-out boss (arena/horde-boss.js, phase 2), never in character select or
// the bot rotation (index.js registers him outside CHAR_IDS). Ripped from the user's Melee files: the ACE filesystem's Giga
// Bowser is PlGkp.dat / PlGkpAJ.dat / GmRstMGkp.dat with the model PlGkNr_001.dat (its PlGk* slot holds a Goku mod).
//   MDYN=1 MC=Gkp MCF=<files>/PlGkNr_001.dat py tools/melee-rip/mrip.py models gigabowser model   (and ... anims; MDYN: physics hair at rest; no -lo.glb; bump on TEXCOORD_1)
//   MC=Gkp MCF=... py tools/melee-rip/fd_game.py <work> 31 gigabowser; py tools/gen-data.py 31 gigabowser GIGABOWSER <work>
//   MC=Gkp MCF=... py tools/melee-rip/mevents.py gigabowser; then mrip.py ... gigabowser anims; msnd.py gigabowser
// His bones are Bowser's (PlCo parts row 5: ACE's row 31 is its Goku slot's). Melee runs his specials through Bowser's code
// (decomp ftGigaKoopa/ftgkoopa.c's motion table points at ftKoopa/ftkoopaspecial*.c); Bowser Bomb is ported from
// ftkoopaspeciallw.c with PlGkp.dat's own special attributes (GK below). Fire Breath and Koopa Klaw play as motions only
// (the boss's CPU never picks specials: noBotSpec).
import { S } from '../state.js';
import { FT } from '../fighter/state.js';
import { RIGS } from '../fighter/rig.js';
import { CHARS } from '../fighter/registry.js';
import { MU } from '../fighter/melee.js';
import { grabSet } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { GIGABOWSER_FD as FD } from './gigabowser-frames.js';
import { HURT } from './hurtboxes.js';

// PlCo.dat's parts table for kind 5 (Bowser's, which Giga Bowser's 76 joints follow)
RIGS.gigabowser = { hips: 'joint_02', spine: ['joint_29'], torso: 'joint_29', head: 'joint_47', shL: 'joint_32', elL: 'joint_33', fistL: 'joint_34', shR: 'joint_59', elR: 'joint_60', fistR: 'joint_61', hipL: 'joint_06', knL: 'joint_07', footL: 'joint_09', toeL: 'joint_10', hipR: 'joint_15', knR: 'joint_16', footR: 'joint_18', toeR: 'joint_19' };
// PlGkp.dat common attributes: walk accel +0x4, run accel +0x20, jump h +0x3C, max +0x48, air jump h multiplier +0x54
export const GIGABOWSER_FA = { walkAccel: 0.05 * MU, runAccel: 0.04 * MU, wdSpeed: 0.12, jumpH: 1.0 * MU, jumpHMax: 1.0 * MU, djumpH: 0.9 * MU, maxJumps: 2 };
// a boss can't be grabbed (Melee's own hurtboxes, grabbable flag off: arena/horde-boss.js boss rules)
if (HURT.gigabowser) for (const h of HURT.gigabowser) h[2] = 0;

const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 30 };
export const GIGABOWSER_MOVES = {
  jab1: fromFD('jab1'), jab2: fromFD('jab2'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_m', 'ftilt_l'] }), ftilt_h: fromFD('ftilt_h'), ftilt_m: fromFD('ftilt_m'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash' }), usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Fire Breath and Koopa Klaw: motions only (start, then end)
  nspecial: fromFD('nspecial_start', sp), nspecialEnd: fromFD('nspecial_end', sp),
  nspecialAir: fromFD('nspecial_start_air', asp), nspecialEndAir: fromFD('nspecial_end_air', asp),
  sspecial: fromFD('sspecial_start', sp), sspecialAir: fromFD('sspecial_start_air', asp),
  // Whirling Fortress
  uspecial: fromFD('uspecial', { ...sp, helpless: true, landLag: 30 }), uspecialAir: fromFD('uspecial_air', { ...asp, helpless: true }),
  // Bowser Bomb: the rise (ground), the drop, the landing
  dspecial: fromFD('dspecial', sp), dspecialAir: fromFD('dspecial_air', asp), dspecialLanding: fromFD('dspecial_landing', sp),
};
const M = GIGABOWSER_MOVES;
M.nspecial.then = () => 'nspecialEnd'; M.nspecialAir.then = () => 'nspecialEndAir';
const U = v => v * MU;
// ftKoopaAttributes from PlGkp.dat (ftData+4): Bowser Bomb's +0x80 / +0x84 (air entry: x, y speed kept), +0x88 (drift
// slowdown), +0x8C / +0x90 (gravity, top fall speed), +0x94 (the drop's speed)
export const GK = { lwVx: 1.0, lwVy: 0.5, lwDecel: 0.02, lwGrav: 0.03, lwMax: 0.4, lwDrop: -9.0 };

// ---------- Bowser Bomb: ftkoopaspeciallw.c ----------
// Ground (SpecialLw): his TransN carries the rise (rootV 'apply'; never downward: ftKp_SpecialLw_Phys); at the motion's
// end, the air version from its frame 30 (ftKp_SpecialLw_80134988). Air (SpecialAirLw): from the air, his speed x1.0 / x0.5;
// he falls at +0x8C / +0x90 with drift slowing by +0x88; under +0x94 or once its motion is done (cmd var 1) he drops at
// +0x94 straight down. Landing once the script's flag 0 is up (and falling): SpecialLwLanding.
M.dspecial.tick = (f, rm) => { if (FT.vel.y < 0) FT.vel.y = 0; if (!(rm & 1)) { FT.vel.x *= 0.9; FT.vel.z *= 0.9; } return true; };
M.dspecial.then = () => { FT.gkSkip = 29; return 'dspecialAir'; };
M.dspecialAir.pick = () => { if (!FT.gkSkip) { FT.vel.x *= GK.lwVx; FT.vel.z *= GK.lwVx; FT.vel.y *= GK.lwVy; } return 'dspecialAir'; };
const bombFall = () => {
  if (FT.cmd1) { FT.vel.set(0, U(GK.lwDrop), 0); return true; }
  FT.vel.y = Math.max(FT.vel.y - U(GK.lwGrav), -U(GK.lwMax));
  const h = Math.hypot(FT.vel.x, FT.vel.z), k = h > 1e-6 ? Math.max(0, h - U(GK.lwDecel)) / h : 0; FT.vel.x *= k; FT.vel.z *= k;
  if (FT.vel.y < U(GK.lwDrop)) FT.vel.y = U(GK.lwDrop);
  return true;
};
M.dspecialAir.tick = f => {
  if (FT.gkSkip) { FT.f += FT.gkSkip; FT.gkSkip = 0; }
  const n = FD.dspecial_air.totalFrames || 31;   // (its script's flag 0 on frame 30, its motion's end: ftKp_SpecialAirLw_Anim; set here too, as
  if (FT.f >= 30) FT.cmd0 = 1; if (FT.f >= n - 1) FT.cmd1 = 1;   // the skip from the ground version jumps past the event frame)
  return bombFall();
};
M.dspecialAir.total = M.dspecialAir.iasa = 9999;   // (it lasts until he lands: the drop holds the motion's last frame)
M.dspecialAir.clipT = f => Math.min(f, (FD.dspecial_air.totalFrames || 32) - 1);
M.dspecialAir.onLand = vy => { if (!(FT.cmd0 || FT.cmd1) || vy > 0) return false; startMove('dspecialLanding'); return true; };
// the boss fight's hook (CHARS.gigabowser.onStomp, set by arena/horde-boss.js): Bowser Bomb's or a leap's landing
const stomp = leap => { const f = CHARS.gigabowser && CHARS.gigabowser.onStomp; if (f) f(leap); };
M.dspecialLanding.tick = f => { if (f === 1) stomp(false); return false; };
// a boss's leap (horde-boss.js: back to the middle from off the edge, or down from the sky): the Bowser Bomb's drop motion
// on an arc FT.gkArc = [x0, y0, z0, x1, y1, z1, frames, apex], landing into SpecialLwLanding with the ground shaking
M.gkLeap = { ...buildMove(FD, 'dspecial_air', asp), total: 9999, iasa: 9999, clipT: f => Math.min(f, (FD.dspecial_air.totalFrames || 32) - 1) };
M.gkLeap.tick = f => {
  const A = FT.gkArc; if (!A) return bombFall();
  const n = A[6], t0 = Math.min(1, (f - 1) / n), t1 = Math.min(1, f / n);
  const y = t => A[1] + (A[4] - A[1]) * t + 4 * A[7] * t * (1 - t);
  if (t0 >= 1) { FT.vel.set(0, U(GK.lwDrop), 0); return true; }   // (past the arc: straight down onto the floor)
  FT.vel.set((A[3] - A[0]) / n, y(t1) - y(t0), (A[5] - A[2]) / n);
  if (f === 1 && Math.hypot(A[3] - A[0], A[5] - A[2]) > 0.5) FT.yaw = Math.atan2(A[3] - A[0], A[5] - A[2]);
  return true;
};
M.gkLeap.onLand = vy => { if (vy > 0) return false; FT.gkArc = null; startMove('gkLeapLand'); return true; };
// the drop's hitbox (script frame 30) stays out until he lands, as Melee's does (no script command ends it)
for (const m of [M.dspecialAir, M.gkLeap]) for (const h of m.hb) h.f = [h.f[0], 9999];
M.gkLeapLand = { ...M.dspecialLanding, tick: f => { if (f === 1) stomp(true); return false; } };

Object.assign(GIGABOWSER_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR' }),
}));
nameMoves(GIGABOWSER_MOVES);
// Melee's TransN-driven motions (action flag 0x80000000) that rise: Bowser Bomb's ground start. (Their floor travel, the
// fsmash's and dash attack's, comes from the hips as every fighter's: clips.js.)
export const GIGABOWSER_ROOTV = { dspecial: 'apply' };
