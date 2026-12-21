// Jigglypuff (character index 7, skin7): ripped from the user's Melee files (PlPrNr.dat model, PlPrAJ.dat /
// GmRstMPr.dat motions; scratch scripts pr_export.py / pr_data.py, see HANDOFF.md). Her rig is Melee's own (50 joints,
// joint_NN = the JObj index, which is what the frame data's bone numbers mean), so her hitbox offsets are in the bones'
// own axes (CHARS.jigglypuff.meleeBones). Data: jigglypuff-frames.js / jigglypuff-attrs.js (tools/gen-data.py).
// Specials follow Melee's code (doldecomp ftPurin) and her special attributes in PlPr.dat:
//   Rollout: ported from ftpurinspecialn.c (see its section below).
//   Pound, Sing, Rest: ported from ftpurinspecials.c / specialhi.c / speciallw.c (see their section below).
import { S } from '../state.js';
import { IN, held, took } from '../core/input.js';
import { FT, friction, fwdX, fwdZ, turnToward, setState } from '../fighter/state.js';
import * as THREE from 'three';
import { tryLedge } from '../fighter/recovery.js';
import { charSfx } from '../fighter/sounds.js';
import { RIGS } from '../fighter/rig.js';
import { grabSet } from '../fighter/grabs.js';
import { airDrift, startMove } from '../fighter/actions.js';
import { MU } from '../fighter/melee.js';
import { cmdVar } from '../fighter/events.js';
import { wrap } from '../core/util.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { JIGGLYPUFF_FD as FD } from './jigglypuff-frames.js';

// Melee's joints: 01 TransN, 02 XRotN (the hips bone: carries the root motion), 03 YRotN, 04 HipN, 05 WaistN, 06 the
// body; 07-26 the curl, ears and face; left arm 27-30, right arm 31-35; left leg 36-41, right leg 42-47
// Melee's own rig (50 joints, joint_NN = the JObj index, as the frame data's bones), mapped from PlCo.dat's parts table (elbow / fist: the joints at the elbow and wrist)
RIGS.jigglypuff = { hips: 'joint_02', spine: ['joint_05'], torso: 'joint_05', head: 'joint_11', shL: 'joint_28', elL: 'joint_30', fistL: 'joint_31', shR: 'joint_32', elR: 'joint_34', fistR: 'joint_35', hipL: 'joint_37', knL: 'joint_38', footL: 'joint_40', toeL: 'joint_41', hipR: 'joint_43', knR: 'joint_44', footR: 'joint_46', toeR: 'joint_47' };

// Movement the attributes file doesn't set (Melee values from PlPr.dat, in metres): walk/run acceleration, jump drift,
// five mid-air jumps with their own heights (special attributes 0x14-0x24), sideways 0.5 x the stick on each
export const JIGGLYPUFF_FA = {
  walkAccel: 0.1 * MU, runAccel: 0.085 * MU, wdSpeed: 0.15, jumpH: 0.7 * MU, jumpHMax: 1.35 * MU, djumpH: 0.5 * MU,
  maxJumps: 6, djumps: [1.65, 1.59, 1.47, 1.36, 1.25].map(v => v * MU),
  airCtl: 1.35,   // rebalance (not Melee): more air control. Arena: drift speed and acceleration x this; platform: airAccel / airMax (index.js)
};

const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 20 };
const PR_XD8 = 30;   // PlPr.dat +0xD8: Rollout's landing lag (helpless, and after a hit)
export const JIGGLYPUFF_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 5, 16] }), jab2: fromFD('jab2'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_m', 'ftilt_l'] }), ftilt_h: fromFD('ftilt_h'), ftilt_m: fromFD('ftilt_m'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash' }), usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Rollout (ftpurinspecialn.c: see its section below). From the charge on, the motion holds its first frame.
  nspecial: fromFD('nspecial_start', sp), nspecialAir: fromFD('nspecial_start_air', asp),
  nspecialCharge: fromFD('nspecial_roll', { ...sp, clip: 'nspecial_charge', clipHold: 0, hb: [], ev: undefined }), nspecialChargeAir: fromFD('nspecial_roll_air', { ...asp, clip: 'nspecial_charge_air', clipHold: 0, hb: [], ev: undefined }),
  nspecialRoll: fromFD('nspecial_roll', { ...sp, clipHold: 0 }), nspecialRollAir: fromFD('nspecial_roll_air', { ...asp, clipHold: 0 }),
  nspecialHit: fromFD('nspecial_roll_air', { ...asp, clip: 'nspecial_charge_air', clipHold: 0, hb: [], ev: undefined, landLag: PR_XD8 }),
  nspecialEnd: fromFD('nspecial_end', sp), nspecialEndAir: fromFD('nspecial_end_air', { ...asp, helpless: true, helpLag: PR_XD8 }),
  // Pound, Sing, Rest
  sspecial: fromFD('sspecial', sp), sspecialAir: fromFD('sspecial_air', asp),
  uspecial: fromFD('uspecial', sp), uspecialAir: fromFD('uspecial_air', asp),
  dspecial: fromFD('dspecial', sp), dspecialAir: fromFD('dspecial_air', { ...asp, landLag: 4 }),
};
const M = JIGGLYPUFF_MOVES;
// Ground and air versions swap as she lands or leaves the floor, carrying on from the same frame (Melee)
const keep = n => () => { const f = FT.f; startMove(n); FT.f = f; };
for (const [g, a] of [['sspecial', 'sspecialAir'], ['uspecial', 'uspecialAir'], ['dspecial', 'dspecialAir']]) {
  M[g].offEdge = keep(a); M[a].onLand = keep(g);
}

// ---------- Rollout: ported from the decomp's ftpurinspecialn.c ----------
// Every number is PlPr.dat's special attributes (ftData+4, dumped with tools/melee-rip/mattr.py), named by offset.
// Melee's states map onto these moves: Start / AirStart -> nspecial(Air); Loop + Full -> nspecialCharge(Air);
// Release + Turn -> nspecialRoll (FT.prPh 0 / 1); AirRelease + AirStartTurn -> nspecialRollAir; Hit -> nspecialHit;
// End / AirEnd -> nspecialEnd(Air). The motion's animation is frozen on frame 0 (rate 0) from the charge on: the roll
// you see is the C code turning YRotN (joint_03) about X (FT.prAng) and squashing the model on a bounce (FT.prSq).
// Melee's facing (x34.x = +-1) is the roll direction; here that is FT.yaw, and FT.prSpd is the speed along it.
// 3D only (Melee has no depth): the stick steers the roll slowly; pulled back past 0.5 it turns round, as in Melee.
// Not yet: the floor slope's pull (xC8), the colour animations and the dust / impact effects (particle system).
const PR = { x34: 90, x38: 20, x3C: 0.07, x40: 1.3, x4C: 6, x50: 16, x58: 0.1, x5C: 0.5, x68: 0.5, x6C: 4, x78: 0.4, x7C: 0.8,
  x80: 2, x84: 3, velX: -0.13, velY: 1.6, x90: 0.6, x94: 0.8, x98: 1.2, x9C: 32, xA0: 50, xA4: 180, xA8: 3, xAC: 0.21, xB4: 0,
  xB8: 40, xBC: 1.3, xC0: 0.03, xC4: 0.9, xCC: 2, xD0: 0.25, xD4: 0.75, xD8: PR_XD8 };
const U = v => v * MU;   // Melee units a frame -> metres a frame
const TAU = Math.PI * 2, D2R = Math.PI / 180;
const SQ_Y = [0.65, 0.7, 0.8, 1], SQ_Z = [1.1, 1.35, 1.3, 1.2];   // ftPr_Init_803D05C8 / 803D05D8: the squash on a bounce
const normA = () => { FT.prAng = ((FT.prAng % TAU) + TAU) % TAU; };   // ftPr_NormalizeAndSetRollAngle
const fall = () => { FT.vel.y = Math.max(FT.vel.y - U(PR.x3C), -U(PR.x40)); };   // ftCommon_Fall(x3C, x40)
const setV = s => { FT.vel.x = fwdX() * U(s); FT.vel.z = fwdZ() * U(s); };
const turnRound = () => { FT.yaw = wrap(FT.yaw + Math.PI); FT.prSpd = -FT.prSpd; };
// the stick along the roll (Melee's lstick.x x facing); in 3D the stick's angle also steers
const stickAlong = () => S.d2 ? IN.x * fwdX() : IN.mag * Math.cos(wrap(Math.atan2(IN.x, IN.z) - FT.yaw));
const steer = () => { if (!S.d2 && IN.mag > 0.5 && stickAlong() >= -PR.x68) turnToward(Math.atan2(IN.x, IN.z), 0.05); };
// 8013DD54: a roll sound each time round (the angle wraps), 250064 on the ground, 250067 in the air
function rollSfx(rev) {
  normA(); const a = FT.prAng, p = FT.prPrev;
  if (p == null || (rev ? a > p : a < p)) charSfx(FT.grounded ? '250064' : '250067');
  FT.prPrev = a;
}
const squash = () => { FT.prSqI = FT.prSq >= 0 && FT.prSq < 4 ? FT.prSq++ : -1; };   // scaleAnimStep
// 8013D8E4: the hit only exists at xCC (2) units a frame or faster, for x84 x (x80 + speed) damage. x9C: every 32
// frames it may hit the same fighter again (the capsule's hit list is reset)
function rollHit() {
  const m = FT.move, sp = Math.abs(FT.prSpd);
  if (++FT.prRe >= PR.x9C && !m.hb[0].off) { FT.hit.clear(); FT.prRe = 0; }
  m.hb[0].off = sp < PR.xCC;
  m.hb[0].dmg = Math.max(1, Math.trunc(PR.x84 * (PR.x80 + sp)));
}
// 8013DA24: the roll ends; on the ground 0.6 of the speed is kept, in the air 0.6 across and 0.8 up/down
function rollEnd(air) {
  const sq = FT.prSq;
  if (air) { startMove('nspecialEndAir'); FT.vel.x *= PR.x90; FT.vel.z *= PR.x90; FT.vel.y *= PR.x94; }
  else { startMove('nspecialEnd'); FT.vel.x *= PR.x90; FT.vel.z *= PR.x90; FT.vel.y = 0; }
  FT.prSq = sq;
}
// The spin and the timer (x0 = x34, 90 frames): once it has run out, the roll ends as the angle passes pi
function rollSpin(delta, air) {
  const old = FT.prAng; FT.prAng += delta; normA();
  if (--FT.prX0 > 0) return false;
  const a = FT.prAng;
  if (a > Math.PI / 2 && a < Math.PI * 1.5 && (delta > 0 ? a > Math.PI && old < Math.PI : a < Math.PI && old > Math.PI)) { FT.prX0 = 0; rollEnd(air); return true; }
  return false;
}
// The Coll callbacks' wall bounce: the charge, the speed and the stored speed all x0.75, and the roll turns back
// (in 3D: reflected off the wall). Effect 0x406 and the camera quake wait for the particle system.
function wallBounce() {
  if (FT.wallHitT == null || FT.wallHitT < FT.t - 1 || FT.prWall === FT.wallHitT) return;
  const d = fwdX() * FT.wallHx + fwdZ() * FT.wallHz;
  if (d * Math.sign(FT.prSpd || 1) > -0.3) return;
  FT.prWall = FT.wallHitT;
  FT.prChg = Math.max(0, FT.prChg * PR.xD4); FT.prX18 *= PR.xD4; FT.prSpd *= PR.xD4;
  const fx = fwdX() - 2 * d * FT.wallHx, fz = fwdZ() - 2 * d * FT.wallHz; FT.yaw = Math.atan2(fx, fz);
  FT.prSpd = Math.abs(FT.prSpd); setV(FT.prSpd);
  charSfx('250070');
}
// Start (8013DC64 and the Enter functions): x0 = 90, the charge at xA0 (50)
function rollStart() {
  FT.prX0 = PR.x34; FT.prSq = -1; FT.prSqI = -1; FT.prRe = 0; FT.prAng = 0; FT.prPrev = null; FT.prChg = PR.xA0;
  FT.prFull = 0; FT.prPh = 0; FT.prSpd = 0; FT.prX18 = 0; FT.prTv = 0; FT.prTa = 0; FT.prWall = null;
}
const keepF = n => { const f = FT.f, sq = FT.prSq; startMove(n); FT.f = f; FT.prSq = sq; };   // ground <-> air on the same frame
M.nspecial.tick = f => { if (f === 1) rollStart(); FT.vel.set(0, 0, 0); return true; };   // SpecialNStart_Phys: still
M.nspecialAir.tick = f => { if (f === 1) rollStart(); fall(); return true; };            // SpecialAirNStart_Phys: falls, keeps its drift
M.nspecial.then = () => 'nspecialCharge'; M.nspecialAir.then = () => 'nspecialChargeAir';
M.nspecial.offEdge = () => keepF('nspecialAir'); M.nspecialAir.onLand = () => keepF('nspecial');
// Loop / Full: the charge rises 3 a frame to 180 (then the flash, colour animation 5); the spin goes x2C x 0.21 degrees
// a frame; letting go of special rolls (SpecialNLoop_IASA)
for (const s of ['', 'Air']) {
  M['nspecialCharge' + s].tick = f => {
    if (f === 1) { FT.vel.x = 0; FT.vel.z = 0; }   // (entering the loop: self_vel.x = facing x 0.0001)
    rollSfx(false);
    FT.prChg += PR.xA8;
    if (FT.prChg >= PR.xA4) { FT.prChg = PR.xA4; if (!FT.prFull) FT.lcFlash = 8; FT.prFull = 1; }   // (the flash stands in for colour anim 5)
    FT.prAng += FT.prChg * PR.xAC * D2R; normA();
    if (FT.grounded) FT.vel.set(0, 0, 0); else fall();
    if (!held('spec')) { startMove(FT.grounded ? 'nspecialRoll' : 'nspecialRollAir'); FT.prPh = 0; charSfx('250073'); }
    return true;
  };
}
M.nspecialCharge.offEdge = () => keepF('nspecialChargeAir'); M.nspecialChargeAir.onLand = () => keepF('nspecialCharge');
// Rebalance (not Melee): from a quarter of the roll on (x34 / 4 = frame 23), any action cancels it (the state machine's
// IASA: jump, attack, special, shield / dodge, grab; the stick alone keeps steering). A jump out of a fully charged roll
// keeps all its speed (the ground jump goes straight up, skipping the jump squat's friction; the air jump keeps it).
const RO_CANCEL = Math.round(PR.x34 * 0.25);
function rollJump() {
  if (!FT.prFull || FT.f < RO_CANCEL || !took('jump')) return false;
  const vx = FT.vel.x, vz = FT.vel.z;
  FT.vel.y = S.FA.fullHop; FT.vel.x = vx; FT.vel.z = vz; FT.grounded = false; FT.jumps = S.FA.maxJumps - 1; FT.ff = false;
  setState('air'); FT.airAnim = 'jump'; FT.airF = 0;
  return true;
}
// Release (ground): Anim, IASA, Phys and Coll in Melee's order
M.nspecialRoll.tick = () => {
  if (rollJump()) return true;
  if (FT.prPh === 1) return turnTick(false);
  rollSfx(false); squash(); rollHit();
  if (rollSpin(FT.prChg * D2R * 0.2 * PR.x98, false)) return true;
  if (stickAlong() < -PR.x68) {   // SpecialNRelease_IASA: pulled back, the turn (it clears the hitboxes)
    FT.prPh = 1; FT.prTv = FT.prSpd; FT.prTa = -0.05 * FT.prSpd; FT.prX24 = 0; charSfx('250073');
    return turnTick(true);
  }
  steer();
  // SpecialNRelease_Phys: 0.03 x (charge - 40) a frame, at most x4C / x50; the charge drains xB4 (0) a frame
  FT.prSpd = Math.min(PR.x4C, PR.x50, PR.xC0 * (FT.prChg - PR.xB8)); FT.prX18 = Math.abs(FT.prSpd);
  setV(FT.prSpd); FT.vel.y = 0;
  FT.prChg -= PR.xB4;
  if (FT.prChg < PR.xB8) { rollEnd(false); return true; }
  wallBounce();
  return true;
};
// Turn (ground): spins backwards 0.8 rad a frame and brakes by 0.05 x its speed x 0.9 a frame; once it rolls back at
// 0.25 of the speed it had, it's a Release again the other way. The timer still runs (then it ends turned round).
function turnTick(first) {
  if (!first) {
    rollSfx(true); squash();
    FT.prAng += 0.2 * PR.x6C * -1; normA();
    if (--FT.prX0 <= 0) { FT.prX0 = 0; turnRound(); rollEnd(false); return true; }
  }
  FT.prX24++;
  FT.prSpd += PR.xC4 * FT.prTa;   // (x the floor's friction, mpLib_800569EC: 1 on ordinary floors)
  setV(FT.prSpd); FT.vel.y = 0;
  FT.move.hb[0].off = true;
  if (FT.prTv > 0 ? FT.prSpd < 0 : FT.prSpd > 0) if (Math.abs(FT.prSpd) >= Math.abs(FT.prTv * PR.xD0)) {
    turnRound(); FT.prPh = 0; FT.prRe = 0; FT.hit.clear();   // back to Release (its script makes the hitbox again)
  }
  return true;
}
// AirRelease: 0.03 x (charge - 40) less 0.1, at least 0.5 a frame; falls at 0.07 to 1.3
M.nspecialRollAir.tick = () => {
  if (FT.prPh === 1) return airTurnTick();
  rollSfx(false); squash(); rollHit();
  if (rollSpin(PR.xBC * FT.prChg * D2R * 0.2 * PR.x98, true)) return true;
  steer();
  let v = PR.xC0 * (FT.prChg - PR.xB8); v -= v > 0 ? PR.x58 : -PR.x58;
  if (Math.abs(v) < PR.x5C) v = v < 0 ? -PR.x5C : PR.x5C;
  FT.prSpd = v; FT.prX18 = Math.abs(v); setV(v); fall();
  FT.prChg -= PR.xB4;
  if (FT.prChg < PR.xB8) { rollEnd(true); return true; }
  wallBounce();
  if (FT.vel.y <= 0 && tryLedge()) return true;   // ftCliffCommon_80081298: it can catch the ledge
  return true;
};
// AirStartTurn: a turn begun on the ground that left it: brakes 0.1 a frame to no less than 0.5, never turns back
function airTurnTick() {
  rollSfx(true); squash();
  FT.prAng += PR.xBC * 0.2 * PR.x6C * -1; normA();
  if (--FT.prX0 <= 0) {   // Melee calls the ground end here, whose Coll then makes it the air end (x0.6 twice, no fall speed)
    FT.prX0 = 0; turnRound(); rollEnd(true); FT.vel.x *= PR.x90; FT.vel.z *= PR.x90; FT.vel.y = 0; return true;
  }
  let v = FT.prSpd; v -= v > 0 ? PR.x58 : -PR.x58;
  if (Math.abs(v) < PR.x5C) v = v < 0 ? -PR.x5C : PR.x5C;
  FT.prSpd = v; setV(v); fall();
  FT.move.hb[0].off = true;
  return true;
}
// SpecialNRelease_Coll / SpecialNTurn_Coll: off the edge, the air version. SpecialAirNChargeRelease_Coll: landing,
// 0.4 of the fall comes back as a bounce; under 0.8 it rolls on along the ground at the speed it had, and a bounce
// can be pointed either way with the stick. SpecialAirNStartTurn_Coll: landing mid-turn, the ground turn.
M.nspecialRoll.offEdge = () => keepF('nspecialRollAir');
M.nspecialRollAir.onLand = vy => {
  if (FT.prPh === 1) { keepF('nspecialRoll'); setV(FT.prSpd); return; }
  const b = Math.abs(vy / MU * PR.x78);
  if (b < PR.x7C) { keepF('nspecialRoll'); FT.prSpd = FT.prX18; setV(FT.prSpd); }
  else {
    FT.grounded = false; FT.vel.y = U(b);
    if (stickAlong() < -PR.x68) FT.yaw = wrap(FT.yaw + Math.PI);
    else if (!S.d2 && IN.mag > PR.x68) FT.yaw = Math.atan2(IN.x, IN.z);
    FT.prSpd = FT.prX18; setV(FT.prSpd);
  }
  FT.prSq = 0;
};
// deal_dmg_cb (8013D764): a hit bounces her back x -0.13 and up 1.6, and takes 20 off the timer
for (const n of ['nspecialRoll', 'nspecialRollAir']) M[n].onHit = () => {
  if (FT.prPh === 1) return;
  FT.prX0 -= PR.x38;
  const v = FT.prSpd * PR.velX;
  FT.grounded = false; startMove('nspecialHit'); setV(v); FT.vel.y = U(PR.velY);
  charSfx('250070');
};
// Hit: spins back and falls (drifting only at full fall speed); it lasts until she lands, then 30 frames of landing lag
M.nspecialHit.tick = () => {
  squash(); FT.prAng += PR.xBC * 0.2 * PR.x6C * -1; normA();
  if (FT.vel.y <= -U(PR.x40)) airDrift(1);
  fall(); return true;
};
// End: ground friction, then Wait. AirEnd: falls, then helpless (FallSpecial) with xD8 (30) frames of landing lag.
// Landing / leaving the ground mid-end switches version with 8013DA24 (x0.6 across again)
M.nspecialEnd.tick = () => { squash(); friction(S.FA.friction); return true; };
M.nspecialEndAir.tick = () => { squash(); fall(); return true; };
M.nspecialEnd.offEdge = () => { keepF('nspecialEndAir'); FT.vel.x *= PR.x90; FT.vel.z *= PR.x90; FT.vel.y *= PR.x94; };
M.nspecialEndAir.onLand = () => { keepF('nspecialEnd'); FT.vel.x *= PR.x90; FT.vel.z *= PR.x90; FT.vel.y = 0; };
// The model: YRotN turned about X by the roll angle, and the root squashed for 4 frames after a bounce
const _e = new THREE.Euler();
function rollPose(G, spin) {
  const yr = G._prY || (G._prY = G.model.getObjectByName('joint_03')), top = G._prT || (G._prT = G.model.getObjectByName('joint_00'));
  if (!yr || !top) return;
  if (!G._prS) G._prS = top.scale.clone();
  if (spin) { _e.setFromQuaternion(yr.quaternion, 'ZYX'); _e.x = FT.prAng; yr.quaternion.setFromEuler(_e); }
  const i = FT.prSqI; top.scale.set(G._prS.x, G._prS.y * (i >= 0 ? SQ_Y[i] : 1), G._prS.z * (i >= 0 ? SQ_Z[i] : 1));
  G.posed = () => top.scale.copy(G._prS);
}
for (const n of ['nspecialCharge', 'nspecialChargeAir', 'nspecialRoll', 'nspecialRollAir', 'nspecialHit']) M[n].pose = G => rollPose(G, true);
for (const n of ['nspecialEnd', 'nspecialEndAir']) M[n].pose = G => rollPose(G, false);
// The roll states never end on their own (their code ends them). Only hitbox 0 hits fighters (the script sets 1 and 2
// to clank only, Set Hitbox Interaction), and it lasts the whole roll.
for (const n of ['nspecialCharge', 'nspecialChargeAir', 'nspecialRoll', 'nspecialRollAir', 'nspecialHit']) M[n].total = M[n].iasa = 1e9;
for (const n of ['nspecialRoll', 'nspecialRollAir']) { M[n].iasa = RO_CANCEL; M[n].keepStick = true; }   // the rebalance's cancel (above)
for (const n of ['nspecialRoll', 'nspecialRollAir']) M[n].hb.forEach((h, i) => { h.f = [1, 1e9]; if (i) h.off = true; });

// ---------- Pound, Sing, Rest: ported from ftpurinspecials.c, ftpurinspecialhi.c, ftpurinspeciallw.c ----------
// On the ground all three only slide to a stop (ground friction) and end in Wait. In the air they fall with her own
// gravity and air friction but no drift (ft_80084EEC) and end in an ordinary Fall (not helpless); landing or leaving
// the ground swaps version on the same frame (the keep() pairs above). Sing can catch the ledge.
// Everything else is in their scripts: Rest's intangibility (frames 1-26) and Sing's pulses are script events.
const airPhys = () => { FT.vel.y = Math.max(FT.vel.y - S.FA.gravity, -S.FA.terminal); friction(S.FA.airFriction); return true; };
// Pound in the air: flag 0 (frame 12) launches her at 2.2 units a frame (+0xF0), aimed up or down by the stick by up
// to 20 degrees (+0xE4; the stick's 0.1-0.5 range, +0xDC / +0xE0); flag 1 picks the physics: 0 the plain fall, 1
// x0.92 a frame (+0xF4) with no gravity, 2 (frame 40) the normal fall with drift and fast fall.
const stickY = () => S.d2 ? IN.y : held('up') ? 1 : held('down') ? -1 : 0;
M.sspecialAir.tick = () => {
  if (cmdVar(0)) {
    FT.cmd0 = 0;
    const y = stickY(), a = Math.max(0, Math.min(Math.abs(y), 0.5) - 0.1) * (y < 0 ? -1 : 1) * 20 / (0.5 - 0.1) * D2R;
    setV(2.2 * Math.cos(a)); FT.vel.y = U(2.2 * Math.sin(a));
  }
  switch (cmdVar(1)) {
    case 0: return airPhys();
    case 1: FT.vel.multiplyScalar(0.92); return true;
    default: return false;   // ft_80084DB0: the engine's own fall, fast fall and drift
  }
};
M.uspecialAir.tick = M.dspecialAir.tick = airPhys;
{ const t = M.uspecialAir.tick; M.uspecialAir.tick = () => { if (FT.vel.y <= 0 && tryLedge()) return true; return t(); }; }

// Throws: released where the scripts let go (fthrow 11, bthrow 25, uthrow 8, dthrow 24)
Object.assign(JIGGLYPUFF_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
// Release frames: each throw script's release command (PlPr.dat; ftcmd's "Reverse Direction", index 0: ftAction_800718A4
// sets the throw flag and the throw code lets go). grabs.js lets go before a move's last frame, so at most total - 1
for (const [n, f] of Object.entries({ fthrow: 10, bthrow: 25, uthrow: 8, dthrow: 63 })) M[n].throw.f = Math.min(f, M[n].total - 1);
nameMoves(JIGGLYPUFF_MOVES);
export const JIGGLYPUFF_ROOTV = {};
