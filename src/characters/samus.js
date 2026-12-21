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
import { missilePuff, efItem, grandchild } from '../fighter/efspawn.js';
import * as THREE from 'three';
import { grabSet } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { MU } from '../fighter/melee.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { spawnExplosion } from '../core/particles.js';
import { fireChargeShot, fireMissile, dropSamusBomb, gearModel, gearPreload, cshotPose } from '../fighter/projectiles.js';
import { CH_SND, charSfx } from '../fighter/sounds.js';
import { sfx, sfxStop } from '../core/audio.js';
import { SAMUS_FD as FD } from './samus-frames.js';
import { wrap } from '../core/util.js';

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
// The arena cannon's charge (arena.js placeWeapon, every frame, the fighter bound): the same five hums by its charge k
// (0-1), heard from where she stands, each restarted as its level comes; off (cut short) the moment the charge ends
export function cannonHum(on, k = 0) {
  if (!on) { if (FT.cHumH) sfxStop(FT.cHumH); FT.cHumH = null; FT.cHumL = -1; return; }
  const t = CH_SND(), i = Math.min(4, Math.floor(5 * k));
  if (FT.cHumH && FT.cHumL === i) return;
  sfxStop(FT.cHumH); FT.cHumL = i; FT.cHumH = t.charge ? sfx([t.dir + '/' + t.charge[i]], 0.45, 1, FT.pos) : null;
}
M.nspecial.tick = () => { friction(S.FA.friction); return true; };
M.nspecial.then = () => full() ? 'nspecialShoot' : 'nspecialCharge';
// Melee's model effects (EfSsData.dat, efalt.c): 0 Screw Attack (1154, on YRotN, turned and scaled with her), 1 the
// Charge Shot's muzzle flash (1158, where the shot leaves, facing her way)
const FX = 'models/samus-effects.glb'; fxLoad(FX);
const mScale = () => S.GLB.model ? S.GLB.model.scale.x : 0.11;
// while charging, the shot sits on her cannon, growing by level (itsamuschargeshot.c: 0.5 -> 2.0 over the 7 levels)
// (k: the charge, 0-1; the arena's cannon passes its own)
const _bp = new THREE.Vector3();
// at: where the ball sits (world; the arena passes the cannon's muzzle), else her right hand
export function chargeBall(on, k = (FT.ssC || 0) / 7, at, flash = on) {
  if (flash && !FT.chFlash) FT.chT = FT.t;   // (the blink starts lit, on the frame the charge does)
  FT.chFlash = !!flash;   // while charging she flashes like a charging smash (fighter.js); flash: from the click (arena), before the ball
  let b = fRoot.userData.ssBall;
  if (on && !b && (b = gearModel('cshot'))) { fRoot.add(b); fRoot.userData.ssBall = b; }
  if (!b) return;
  b.visible = on; if (!on) { b.userData.efFull = false; return; }
  // Melee's effects on the shot (itsamuschargeshot.c): 0x47F while it charges, 0x480 / 0x481 once it's full
  if (!b.userData.efLive) efItem(0x47F, b, grandchild(b));
  if (k >= 1 && !b.userData.efFull) { b.userData.efFull = true; efItem(0x480, b); efItem(0x481, b); }
  // (at: the arena cannon's muzzle; else her cannon's tip, joint_51: her rig's fistR is the elbow)
  fRoot.updateMatrixWorld(true); const tip = !at && S.GLB.model && S.GLB.model.getObjectByName('joint_51');
  b.position.copy(fRoot.worldToLocal(at ? _bp.copy(at) : tip ? tip.getWorldPosition(_bp) : jointWorld('fistR', _bp)));
  b.scale.setScalar(mScale() * (0.5 + 1.5 * k) / fRoot.scale.x);   // itsamuschargeshot.c: 0.5 -> 2.0 over the levels
  cshotPose(b, FT.t);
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

// ---------- Forward air: its script's graphic effect 1041 on the cannon (bone 49) on frames 6, 13, 20, 27 and 32, the
// little fiery bursts along the arc. Drawn as small explosions just past the cannon's tip (joint_51), no sound of
// their own (the move has its sound). Stand-ins for Melee's particle effect.
const _fa = new THREE.Vector3(), _fb = new THREE.Vector3();
M.fair.onGfx = e => {
  if (e[2] !== 1041 || !S.GLB.model) return;
  const tip = S.GLB.model.getObjectByName('joint_51'), arm = S.GLB.model.getObjectByName('joint_49'); if (!tip) return;
  tip.getWorldPosition(_fa); if (arm) _fa.addScaledVector(_fb.subVectors(_fa, arm.getWorldPosition(_fb)).normalize(), 0.25);
  spawnExplosion(_fa, 0.28, false);
};

// ---------- Missile ----------
for (const n of ['sspecialHoming', 'sspecialSmash', 'sspecialHomingAir', 'sspecialSmashAir']) {
  const sup = /Smash/.test(n), inAir = /Air$/.test(n), at = !inAir ? 22 : sup ? 15 : 24;
  M[n].arenaMob = true;   // arena: fired on the run, and in the air without the stall
  M[n].tick = f => {
    if (f === at) { fireMissile(sup); missilePuff(); }
    if (S.arena) return false;
    if (f === 1 && inAir) { FT.vel.y = 0; FT.vel.x *= 0.5; FT.vel.z *= 0.5; }
    if (inAir && f < at) { FT.vel.y = Math.max(FT.vel.y - U(0.0025), -U(0.6)); return true; }   // the stall
    return false;
  };
}

// ---------- Screw Attack ----------
const screwUp = () => {
  FT.grounded = false; FT.vel.y = U(2.5);
  const h = Math.hypot(FT.vel.x, FT.vel.z), mx = U(0.57); if (h > mx) { FT.vel.x *= mx / h; FT.vel.z *= mx / h; }
};
M.uspecial.tick = f => { if (f === 4) { screwUp(); keep('uspecialAir')(); } else friction(S.FA.friction); return true; };
M.uspecialAir.tick = f => { if (f === 1) screwUp(); return false; };   // (Screw Attack's effect: efspawn.js stateFx)   // (from the ground it carries on at frame 4)

// ---------- Bomb ----------
// The morph ball: her SpecialLw scripts (all four, and the Bomb Jump's) switch model part group 0 by subroutine:
// frame 3 state 1 (DObj 19), 10 state 2 (DObj 39), 43 state 1, 49 state 0 (her body). PlSs.dat model lookup, ftData x8.
// The states come from the scripts' Change Model State events (fighter/events.js, FT.evMs).
export const SAMUS_PARTS = { 1: [19], 2: [39] };
M.dspecial.tick = f => { if (f === 10) dropSamusBomb(); if (S.arena) return false; friction(S.FA.friction); return true; };
M.dspecial.arenaMob = M.dspecialAir.arenaMob = true;   // arena: she rolls around while laying it (the stick drives her, stateMachine.js arenaMobile)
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
// Release frames: each throw script's release command (PlSs.dat; ftcmd's "Reverse Direction", index 0: ftAction_800718A4
// sets the throw flag and the throw code lets go). grabs.js lets go before a move's last frame, so at most total - 1
for (const [n, f] of Object.entries({ fthrow: 15, bthrow: 11, uthrow: 31, dthrow: 21 })) M[n].throw.f = Math.min(f, M[n].total - 1);
// Arena: the only grab she can move in. She keeps running (arenaMob, at GRAB_MOB of her speed; the beam and its grab box
// are placed from her position and facing every frame, so they go with her) and the beam turns toward the crosshair
// by at most GRAB_TURN a frame while it's out. Its end lag is cut (arenaIasa): she can act GRAB_LAG frames after the
// beam is back in (grab 62 of 93, dash grab 58 of 73), still long enough to punish a miss.
const GRAB_MOB = 0.6, GRAB_TURN = 0.025, GRAB_LAG = { grab: 7, dashgrab: 11 };
for (const [n, g] of [['grab', M.grab], ['dashgrab', M.dashgrab]]) {
  Object.assign(g, { arenaMob: true, mobK: GRAB_MOB, arenaIasa: g.hook.back + GRAB_LAG[n] });
  g.tick = f => { if (S.arena && f <= g.hook.hold) FT.yaw += Math.max(-GRAB_TURN, Math.min(GRAB_TURN, wrap(IN.ay - FT.yaw))); return false; };
}
nameMoves(SAMUS_MOVES);
export const SAMUS_ROOTV = {};
export const samusBombJump = bombJump;

setTimeout(() => gearPreload('samus'), 0);   // her Charge Shot, Missile and Bomb models (CHARS.samus.gear), ready before the first shot
