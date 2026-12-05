// Ganondorf (character index 13, skin13): ripped from the user's Melee files (PlGnNr.dat and costumes, PlGnAJ.dat /
// GmRstMGn.dat motions; tools/melee-rip mrip.py). Frame data and attributes come straight from PlGn.dat's subaction
// scripts and attributes (tools/melee-rip/fd_game.py), then tools/gen-data.py and mevents.py. His / her rig is Melee's
// own (joint_NN = the JObj index, as the frame data's bones).
// Specials: Melee runs Ganondorf's specials through Captain Falcon's code (decomp ftGanon/ftganon.c's motion table
// points at ftCaptain/ftcaptainspecial*.c) with PlGn.dat's own special attributes (GN below); ported from that C here.
import { S } from '../state.js';
import { IN } from '../core/input.js';
import { FT, fwdX, fwdZ, setState } from '../fighter/state.js';
import { RIGS } from '../fighter/rig.js';
import { grabSet, seize } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { MU } from '../fighter/melee.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { GANONDORF_FD as FD } from './ganondorf-frames.js';

// PlCo.dat's parts table for kind 25
RIGS.ganondorf = { hips: 'joint_02', spine: ['joint_17'], torso: 'joint_17', head: 'joint_19', shL: 'joint_21', elL: 'joint_22', fistL: 'joint_23', shR: 'joint_65', elR: 'joint_66', fistR: 'joint_67', hipL: 'joint_06', knL: 'joint_07', footL: 'joint_09', toeL: 'joint_10', hipR: 'joint_12', knR: 'joint_13', footR: 'joint_15', toeR: 'joint_16' };
// PlGn.dat common attributes: walk accel +0x4, run accel +0x20, jump h +0x3C, max +0x48, air jump h multiplier +0x54
export const GANONDORF_FA = { walkAccel: 0.08 * MU,   // (his +0x4 walk accel is 0 in Melee: he walks on +0x0's 0.08 initial speed; the engine needs an accel)
  runAccel: 0.08 * MU, wdSpeed: 0.2, jumpH: 0.9 * MU, jumpHMax: 1.8 * MU, djumpH: 1.0 * MU, maxJumps: 2 };

const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 10 };
export const GANONDORF_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 3, 20] }),
  jab2: fromFD('jab2'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_m', 'ftilt_l'] }), ftilt_h: fromFD('ftilt_h'), ftilt_m: fromFD('ftilt_m'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash' }), usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Warlock Punch
  nspecial: fromFD('nspecial', sp), nspecialAir: fromFD('nspecial_air', air),
  // Gerudo Dragon: the reach (start), then the strike when its detect boxes find someone
  sspecial: fromFD('sspecial_start', sp), sspecialHit: fromFD('sspecial', sp),
  sspecialAir: fromFD('sspecial_start_air', { ...air, special: true, helpless: true, helpLag: 20 }), sspecialAirHit: fromFD('sspecial_air', { ...air, special: true, helpless: true, helpLag: 40 }),
  // Dark Dive: the rise (grab boxes), the catch, the throw
  uspecial: fromFD('uspecial', { ...sp, helpless: true, helpLag: 30 }), uspecialAir: fromFD('uspecial_air', { ...air, special: true, helpless: true, helpLag: 30 }),
  uspecialCatch: fromFD('uspecial_catch', { ...air, special: true, grip: 'fistL' }),
  uspecialThrow: fromFD('uspecial_throw', { ...air, special: true, grip: 'fistL' }),
  // Wizard's Foot: the kick, then its end on the ground or in the air
  dspecial: fromFD('dspecial', sp), dspecialOff: fromFD('dspecial', { ...air, special: true }), dspecialEnd: fromFD('dspecial_end', sp), dspecialEndAir: fromFD('dspecial_end_air', air),
  dspecialAir: fromFD('dspecial_air', { ...air, special: true }), dspecialAirEnd: fromFD('dspecial_air_end', sp), dspecialAirEndAir: fromFD('dspecial_air_end_air', air),
};
const M = GANONDORF_MOVES;
const U = v => v * MU;
const keep = n => () => { const f = FT.f, c = [FT.cmd0, FT.cmd1, FT.cmd2, FT.cmd3]; startMove(n); FT.f = f; [FT.cmd0, FT.cmd1, FT.cmd2, FT.cmd3] = c; };   // Melee's ground / air swap keeps the frame and the script's flags
const fallSpecial = lag => { setState('fallspecial'); FT.helpClip = null; FT.helpLag = lag; FT.airAnim = 'fall'; FT.airF = 99; };
const fall = () => { FT.vel.y = Math.max(FT.vel.y - S.FA.gravity, -S.FA.terminal); };
// ftCaptain_DatAttrs from PlGn.dat (ftData+4)
const GN = {
  nStickNeg: 0.125, nStickPos: 0.7, nAngle: 45, nVel: 0.8, nVelMul: 0.92,
  sGrVel: 1.0, sGrav: 0.05, sTerm: 3.18, sMissLag: 20, sHitLag: 40,
  hAirFric: 1.1, hHorz: 0.85, hFreefall: 0.72, hLand: 30, hInput: 0.225, hCatchGrav: 0.33,
  lHitSpd: 0.7, lHitMax: 0, lGroundLag: 0.8, lLandLag: 0.8, lGroundTraction: 1.6, lAirLandTraction: 3.0,
};

// ---------- Warlock Punch: ftcaptainspecialn.c ----------
// Ground: the motion and friction. Air: at the script's flag 0 (frame 65) he lunges at 0.8 (+0xC) along his facing,
// angled by the stick up to 45 degrees (+0x8; the stick counts from 0.125 to 0.7, +0x0 / +0x4: 2D only, where the
// stick has an up and down); flag 1 then picks his physics: 1 (frames 65-72) the lunge slows by x0.92 (+0x10) a frame,
// 2 (from 73) he falls with no drift; before it, normal air physics. Ground and air swap mid-move, frame kept.
function lungeAngle() {
  if (!S.d2) return 0;
  const y = IN.y || 0, a = Math.max(0, Math.min(Math.abs(y), GN.nStickPos) - GN.nStickNeg);
  return Math.sign(y) * a * GN.nAngle / (GN.nStickPos - GN.nStickNeg) * Math.PI / 180;
}
M.nspecialAir.tick = () => {
  if (FT.cmd0) { FT.cmd0 = 0; const a = lungeAngle(), v = U(GN.nVel); FT.vel.set(fwdX() * v * Math.cos(a), v * Math.sin(a), fwdZ() * v * Math.cos(a)); }
  if (FT.cmd1 === 1) { FT.vel.multiplyScalar(GN.nVelMul); return true; }
  if (FT.cmd1 === 2) { fall(); return true; }
  return false;
};
M.nspecial.offEdge = keep('nspecialAir'); M.nspecialAir.onLand = () => { keep('nspecial')(); FT.vel.y = 0; };

// ---------- Gerudo Dragon: ftcaptainspecials.c ----------
// The start motion carries him (its root motion). While the script's flag 0 is up (ground frames 15-35, air 18-35)
// its detect boxes look for a fighter: one found switches to the strike (ground: speed x1.0, +0x14; air: no vertical
// speed). Ground: past flag 2 (frames 15-35) sliding off the ledge is a helpless fall, landing lag 20 (+0x38); before
// it he stops at the edge. Air: no fall until flag 1 (frame 30), then 0.05 a frame (+0x18) down to 3.18 (+0x1C); the
// strike keeps falling that way. The air version ends helpless: landing lag 20 missed (+0x38), 40 after a strike (+0x3C).
M.sspecial.onDetect = () => { FT.vel.y = 0; FT.vel.x *= GN.sGrVel; FT.vel.z *= GN.sGrVel; startMove('sspecialHit'); };
M.sspecialAir.onDetect = () => { const v = FT.vel.clone(); startMove('sspecialAirHit'); FT.vel.copy(v); };
M.sspecial.tick = () => false;
M.sspecial.edgeStop = () => !FT.cmd2; M.sspecial.offEdge = () => fallSpecial(GN.sMissLag);
M.sspecialHit.offEdge = () => fallSpecial(GN.sHitLag);
M.sspecialAir.tick = f => { if (f === 1) FT.gnG = 0; if (FT.cmd1 === 1) { FT.gnG = Math.max(FT.gnG - U(GN.sGrav), -U(GN.sTerm)); } FT.vel.y = FT.gnG; return true; };
M.sspecialAirHit.tick = () => { FT.gnG = Math.max((FT.gnG || 0) - U(GN.sGrav), -U(GN.sTerm)); FT.vel.y = FT.gnG; return true; };
M.sspecialAir.onLand = () => { setState('land'); FT.lag = GN.sMissLag; FT.landClip = 'land'; FT.landFit = false; };
M.sspecialAirHit.onLand = () => { setState('land'); FT.lag = GN.sHitLag; FT.landClip = 'land'; FT.landFit = false; };

// ---------- Dark Dive: ftcaptainspecialhi.c ----------
// The motion carries him up (root motion); on top of it the stick drifts him: toward stick x 0.85 of his air speed
// (+0x44) at his air acceleration x1.1 (+0x40). At the script's flag 0 (frame 13) the stick past 0.225 (+0x58) may turn
// him round. Its grab boxes (frames 13-33) catch a fighter: the catch (its electric hits), then the throw, released on
// its first frame (15%, 361 degrees). After the throw's flag 0 (frame 45) he falls at 0.33 (+0x60); it ends in a normal
// fall, but landing during it is still landing lag 30 (+0x4C). Missed: helpless (drift x0.72, +0x48), landing lag 30.
function diveDrift() {
  const max = S.FA.airMax * GN.hHorz, a = S.FA.airAccel * GN.hAirFric;
  const tx = IN.mag > 0.05 ? IN.x * max : 0, tz = IN.mag > 0.05 ? IN.z * max : 0;
  FT.gnDx = (FT.gnDx || 0) + Math.max(-a, Math.min(a, tx - (FT.gnDx || 0))); FT.gnDz = (FT.gnDz || 0) + Math.max(-a, Math.min(a, tz - (FT.gnDz || 0)));
  FT.vel.x += FT.gnDx; FT.vel.z += FT.gnDz;
}
for (const n of ['uspecial', 'uspecialAir']) {
  M[n].tick = f => { if (f === 1) FT.gnDx = FT.gnDz = 0; if (f > 1) diveDrift(); return true; };
  M[n].onGrab = T => { seize(T); FT.grounded = false; FT.vel.set(0, 0, 0); startMove('uspecialCatch'); };
}
M.uspecial.offEdge = keep('uspecialAir');
M.uspecialCatch.tick = () => { FT.vel.set(0, 0, 0); return true; };
M.uspecialCatch.then = () => 'uspecialThrow';
M.uspecialThrow.throw.f = 1;
M.uspecialThrow.tick = () => { if (FT.cmd0) FT.vel.y = Math.max(FT.vel.y - U(GN.hCatchGrav), -S.FA.terminal); else FT.vel.set(0, 0, 0); return true; };
M.uspecialThrow.onLand = () => { setState('land'); FT.lag = GN.hLand; FT.landClip = 'land'; FT.landFit = false; };
M.uspecialThrow.then = () => null;

// ---------- Wizard's Foot: ftcaptainspeciallw.c ----------
// The kick travels by its motion, ground or air (sliding off or landing swaps freely). Its first hit cuts the slide
// to x0.7 (+0x74, once: +0x78 is 0). It ends in dspecial_end (on the ground: 0.8 speed, +0x7C, flag 2 then brakes at
// traction x1.6, +0x84) or dspecial_end_air. The air kick lands into dspecial_air_end (traction x3.0, +0x88, while
// flag 2 is up), or ends in the air with dspecial_air_end_air.
M.dspecial.tick = M.dspecialOff.tick = f => { if (f === 1) FT.gnLw = 1; FT.vel.x *= FT.gnLw; FT.vel.z *= FT.gnLw; return true; };
M.dspecial.onHit = M.dspecialOff.onHit = () => { if (FT.gnLw === 1) FT.gnLw = GN.lHitSpd; };
M.dspecial.offEdge = keep('dspecialOff'); M.dspecialOff.onLand = () => { keep('dspecial')(); FT.vel.y = 0; };   // (dspecialOff: the ground kick carried off the ledge)
M.dspecial.then = () => 'dspecialEnd'; M.dspecialOff.then = () => 'dspecialEndAir';
M.dspecialEnd.tick = () => { if (FT.cmd2) { const k = Math.max(0, 1 - S.FA.friction * GN.lGroundTraction / Math.max(1e-6, Math.hypot(FT.vel.x, FT.vel.z))); FT.vel.x *= k; FT.vel.z *= k; return true; } return false; };
M.dspecialAir.onLand = () => { startMove('dspecialAirEnd'); FT.vel.y = 0; };
M.dspecialAir.then = () => 'dspecialAirEndAir';
M.dspecialAirEnd.tick = () => { if (FT.cmd2) { const k = Math.max(0, 1 - S.FA.friction * GN.lAirLandTraction / Math.max(1e-6, Math.hypot(FT.vel.x, FT.vel.z))); FT.vel.x *= k; FT.vel.z *= k; return true; } return false; };
Object.assign(GANONDORF_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
nameMoves(GANONDORF_MOVES);
export const GANONDORF_ROOTV = { uspecial: 'apply', uspecial_air: 'apply', dspecial: 'apply', dspecial_air: 'apply' };   // (Gerudo Dragon's travel is horizontal root motion only: its vertical speed is the code's)
// Melee's model sets (PlGn.dat FtPartsDesc; rig.js setPartGroups): set 1 is his sword, hidden at spawn (ftganon.c
// OnDeath: ftParts_80074A4C(gobj, 1, -1)); lo: its low-poly copy, never drawn up close. Same numbering in every costume.
export const GANONDORF_PARTS = { def: { lo: -1, 1: -1 }, rows: { _: { lo: [[86, 87, 88, 89]], 1: [[82, 83, 84, 85]] } } };
