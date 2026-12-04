// Samus (character index 8, skin8): ripped from the user's Melee files (PlSsNr.dat and costumes, PlSsAJ.dat /
// GmRstMSs.dat motions; tools/melee-rip mrip.py and ss_data.py, see HANDOFF.md). Her rig is Melee's own (60 joints,
// joint_NN = the JObj index, as the frame data's bones). Data: samus-frames.js / samus-attrs.js (tools/gen-data.py).
// Specials follow Melee's code (decomp ft/kinds/ftSamus, it/kinds/itsamus*.c) and her special attributes in PlSs.dat:
//   Charge Shot: charging gains a level every 17 frames, up to 7 (then she stops and keeps it). Special fires it, shield
//     keeps the charge for later. In the air it fires what she has stored. The shot and its hits are in projectiles.js.
//     Firing pushes her back 0.1 units a frame per level.
//   Missile: fired on frame 22 (in the air: 24, a Super Missile 15). Special alone: a homing missile; with smash held: a Super Missile (in Melee, a smash
//     input). In the air her fall stops as it starts.
//   Screw Attack: 2.5 units a frame up (on frame 4 from the ground, at once in the air), sideways speed capped at 0.57;
//     helpless after, 24 frames of landing lag.
//   Bomb: drops a bomb on frame 10 (in the air she hops 0.9 units a frame). Her own blast under her is a Bomb Jump:
//     1.7 units a frame up, tilted up to 45 degrees by the stick.
import { S } from '../state.js';
import { IN, held, took } from '../core/input.js';
import { FT, friction, fwdX, fwdZ } from '../fighter/state.js';
import { RIGS, jointWorld } from '../fighter/rig.js';
import { fRoot } from '../fighter/body.js';
import { fxLoad, spawnFx } from '../fighter/meleefx.js';
import * as THREE from 'three';
import { grabSet } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { MU } from '../fighter/melee.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { fireChargeShot, fireMissile, dropSamusBomb, gearModel } from '../fighter/projectiles.js';
import { CH_SND, charSfx } from '../fighter/sounds.js';
import { sfxStop } from '../core/audio.js';
import { SAMUS_FD as FD } from './samus-frames.js';

// Melee's joints (PlCo.dat's parts table for kind 13): 02 the hips, 19 the chest, 41 the head; left arm 25-27, right arm
// (the cannon) 47-49; left leg 06-10, right leg 13-17
RIGS.samus = { hips: 'joint_02', spine: ['joint_19'], torso: 'joint_19', head: 'joint_41', shL: 'joint_25', elL: 'joint_26', fistL: 'joint_27', shR: 'joint_47', elR: 'joint_48', fistR: 'joint_49', hipL: 'joint_06', knL: 'joint_07', footL: 'joint_09', toeL: 'joint_10', hipR: 'joint_13', knR: 'joint_14', footR: 'joint_16', toeR: 'joint_17' };

// Movement the attributes file doesn't set (Melee values from PlSs.dat, in metres)
export const SAMUS_FA = { walkAccel: 0.1 * MU, runAccel: 0.06 * MU, wdSpeed: 0.17, jumpH: 1.0 * MU, jumpHMax: 1.3 * MU, djumpH: 0.9 * MU };   // djumpH: PlSs.dat air_jump_h_multiplier (+0x54)

const U = v => v * MU;   // Melee units a frame -> metres a frame
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 10 };
export const SAMUS_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 3, 20] }), jab2: fromFD('jab2'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_m', 'ftilt_l'] }), ftilt_h: fromFD('ftilt_h'), ftilt_m: fromFD('ftilt_m'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash', angled: ['fsmash_h', 'fsmash_m', 'fsmash_l'] }),
  fsmash_h: fromFD('fsmash_h', { chargeKey: 'smash' }), fsmash_m: fromFD('fsmash_m', { chargeKey: 'smash' }), fsmash_l: fromFD('fsmash_l', { chargeKey: 'smash' }),
  usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Charge Shot
  nspecial: fromFD('nspecial_start', sp), nspecialCharge: fromFD('nspecial_charge', sp), nspecialCancel: fromFD('nspecial_cancel', sp), nspecialShoot: fromFD('nspecial_shoot', sp),
  nspecialAir: fromFD('nspecial_start_air', asp), nspecialShootAir: fromFD('nspecial_shoot_air', asp),
  // Missile (pick: the Super Missile with smash held)
  sspecial: fromFD('sspecial', { ...sp, pick: () => held('smash') ? 'sspecialSmash' : 'sspecialHoming' }),
  sspecialHoming: fromFD('sspecial', sp), sspecialSmash: fromFD('sspecial_smash', sp),
  sspecialAir: fromFD('sspecial_air', { ...asp, pick: () => held('smash') ? 'sspecialSmashAir' : 'sspecialHomingAir' }),
  sspecialHomingAir: fromFD('sspecial_air', asp), sspecialSmashAir: fromFD('sspecial_smash_air', asp),
  // Screw Attack
  uspecial: fromFD('uspecial', sp), uspecialAir: fromFD('uspecial_air', { ...asp, helpless: true, landLag: 24 }),
  // Bomb, and the Bomb Jump off her own blast
  dspecial: fromFD('dspecial', sp), dspecialAir: fromFD('dspecial_air', asp),
  dspecialHit: fromFD('dspecial_hit_air', { ...asp, clip: 'dspecial_hit_air' }),
};
const M = SAMUS_MOVES;
const keep = n => () => { const f = FT.f; startMove(n); FT.f = f; };
for (const [g, a] of [['sspecialHoming', 'sspecialHomingAir'], ['sspecialSmash', 'sspecialSmashAir'], ['dspecial', 'dspecialAir']]) { M[g].offEdge = keep(a); M[a].onLand = keep(g); }

// ---------- Charge Shot ----------
// FT.ssC: the stored level (0-7); FT.ssT: frames toward the next level
const full = () => (FT.ssC || 0) >= 7;
// the charging hum: one of five by level (ftsamusspecialn.c), restarted as each level is reached
const hum = () => { const l = CH_SND().charge; sfxStop(FT.humH); FT.humH = l ? charSfx(l[Math.min(4, Math.floor(5 * (FT.ssC || 0) / 7))], 0.45) : null; };
const humOff = () => { sfxStop(FT.humH); FT.humH = null; };
M.nspecial.tick = () => { friction(S.FA.friction); return true; };
M.nspecial.then = () => full() ? 'nspecialShoot' : 'nspecialCharge';
// Melee's model effects (EfSsData.dat, efalt.c): 0 Screw Attack (1154, on YRotN, turned and scaled with her), 1 the
// Charge Shot's muzzle flash (1158, where the shot leaves, facing her way)
const FX = 'models/samus-effects.glb'; fxLoad(FX);
const mScale = () => S.GLB.model ? S.GLB.model.scale.x : 0.11;
// while charging, the shot sits on her cannon, growing by level (itsamuschargeshot.c: 0.5 -> 2.0 over the 7 levels)
const _bp = new THREE.Vector3();
function chargeBall(on) {
  let b = fRoot.userData.ssBall;
  if (on && !b && (b = gearModel('cshot'))) { fRoot.add(b); fRoot.userData.ssBall = b; }
  if (!b) return;
  b.visible = on; if (!on) return;
  fRoot.updateMatrixWorld(true); b.position.copy(fRoot.worldToLocal(jointWorld('fistR', _bp)));
  b.scale.setScalar(mScale() * (0.5 + 1.5 * (FT.ssC || 0) / 7) / fRoot.scale.x);
}
M.nspecialCharge.tick = () => {
  friction(S.FA.friction); chargeBall(true);
  if (!FT.humH) hum();
  if (took('spec')) { humOff(); chargeBall(false); startMove('nspecialShoot'); return true; }
  if (took('shield')) { humOff(); chargeBall(false); startMove('nspecialCancel'); return true; }   // keeps the charge
  if (++FT.ssT > 16) { FT.ssT = 0; FT.ssC = Math.min(7, (FT.ssC || 0) + 1); if (full()) { humOff(); chargeBall(false); startMove('nspecialCancel'); } else hum(); }
  return true;
};
M.nspecialCharge.then = () => 'nspecialCharge';
for (const s of ['', 'Air']) {
  M['nspecialShoot' + s].tick = f => {
    if (f === 1) { chargeBall(false); const c = FT.ssC || 0; if (fireChargeShot(c)) { FT.ssC = 0; FT.ssT = 0; FT.recoil = U(0.1 * c); spawnFx(FX, 1, { pos: jointWorld('fistR', _bp), yaw: FT.yaw, s: mScale() }); } }
    if (FT.recoil > 0) { FT.vel.x -= fwdX() * FT.recoil * 0.12; FT.vel.z -= fwdZ() * FT.recoil * 0.12; FT.recoil *= 0.88; }
    return false;
  };
}
M.nspecialAir.then = () => 'nspecialShootAir';

// ---------- Missile ----------
for (const n of ['sspecialHoming', 'sspecialSmash', 'sspecialHomingAir', 'sspecialSmashAir']) {
  const sup = /Smash/.test(n), inAir = /Air$/.test(n), at = !inAir ? 22 : sup ? 15 : 24;
  M[n].tick = f => {
    if (f === 1 && inAir) { FT.vel.y = 0; FT.vel.x *= 0.5; FT.vel.z *= 0.5; }
    if (f === at) fireMissile(sup);
    if (inAir && f < at) { FT.vel.y = Math.max(FT.vel.y - U(0.0025), -U(0.6)); return true; }   // the stall
    return false;
  };
}

// ---------- Screw Attack ----------
const screwUp = () => {
  FT.grounded = false; FT.vel.y = U(2.5);
  const h = Math.hypot(FT.vel.x, FT.vel.z), mx = U(0.57); if (h > mx) { FT.vel.x *= mx / h; FT.vel.z *= mx / h; }
};
const screwFx = () => spawnFx(FX, 0, { parent: fRoot, s: mScale() / fRoot.scale.x });
M.uspecial.tick = f => { if (f === 1) screwFx(); if (f === 4) { screwUp(); keep('uspecialAir')(); } else friction(S.FA.friction); return true; };
M.uspecialAir.tick = f => { if (f === 1) { screwFx(); screwUp(); } return false; };   // (from the ground it carries on at frame 4)

// ---------- Bomb ----------
// The morph ball: her SpecialLw scripts (all four, and the Bomb Jump's) switch model part group 0 by subroutine:
// frame 3 state 1 (DObj 19), 10 state 2 (DObj 39), 43 state 1, 49 state 0 (her body). PlSs.dat model lookup, ftData x8.
// The states come from the scripts' Change Model State events (fighter/events.js, FT.evMs).
export const SAMUS_PARTS = { 1: [19], 2: [39] };
M.dspecial.tick = f => { if (f === 10) dropSamusBomb(); friction(S.FA.friction); return true; };
M.dspecialAir.tick = f => { if (f === 1) FT.vel.y = U(0.9); if (f === 10) dropSamusBomb(); return false; };
// Bomb Jump: her own blast pops her up, the stick tilting it up to 45 degrees (special attributes 0x4, 0x8)
function bombJump() {
  if (FT.state === 'hitstun' || FT.state === 'grabbed' || FT.dead) return;
  const a = Math.PI / 2 - 0.7854 * Math.max(-1, Math.min(1, IN.mag > 0.3 ? IN.mag : 0)), v = U(1.7);
  FT.grounded = false; FT.vel.set(fwdX() * Math.cos(a) * v, Math.sin(a) * v, fwdZ() * Math.cos(a) * v);
  startMove('dspecialHit');
}

const BEAM = { chain: 0x8dff5a, claw: 0xe8ff9a, r: 0.018, glow: true };
// the data's boxes from frame 20 sit on the beam item's bone 11, not hers: the hook stands in for them
const beamGb = m => { if (m.gb) m.gb = m.gb.filter(g => g.f[0] < 20); return m; };
// Throws: released where her scripts finish the throw (fthrow 16, bthrow 12, uthrow 32, dthrow 22)
Object.assign(SAMUS_MOVES, grabSet({
  // the Grapple Beam (itsamusgrapple.c, PlSs.dat article 3): 30 links of 1 unit (3.45 m), shot out at 2.6 units a frame and
  // reeled back at 3.0; the data's beam boxes run 17-43 (dash grab 17-35). Drawn as a glowing beam (hook.look).
  grab: beamGb(fromFD('grab', { hook: { from: 17, out: 29, hold: 43, back: 55, max: 30 * MU, look: BEAM } })),
  dashgrab: beamGb(fromFD('dashgrab', { fric: 0.45, hook: { from: 17, out: 29, hold: 35, back: 47, max: 30 * MU, look: BEAM } })),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
M.fthrow.throw.f = 16; M.bthrow.throw.f = 12; M.uthrow.throw.f = 32; M.dthrow.throw.f = 22;
nameMoves(SAMUS_MOVES);
export const SAMUS_ROOTV = {};
export const samusBombJump = bombJump;
