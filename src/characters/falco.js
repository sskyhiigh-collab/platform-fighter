// Falco (character index 9, skin9): ripped from the user's Melee files (PlFcNr.dat and costumes, PlFcAJ.dat /
// GmRstMFc.dat motions; tools/melee-rip mrip.py and fd_data.py, see HANDOFF.md). In Melee his specials are Fox's code
// (ftFox, with his own attributes), so this is fox.js adapted: Blaster, Falco Phantasm, Fire Bird, Reflector.
import { S } from '../state.js';
import { rnd, v1, v2 } from '../core/util.js';
import { emit, matSpark, spawnRing } from '../core/particles.js';
import { sfxCharge, sfxHop, sfxZap } from '../core/audio.js';
import { IN, held, took } from '../core/input.js';
import { matCyan } from '../core/materials.js';
import { FT, friction, fwdX, fwdZ, setState } from '../fighter/state.js';
import { RIGS } from '../fighter/rig.js';
import { ARM, LEG } from '../fighter/moves.js';
import { fireBolt } from '../fighter/projectiles.js';
import { grabSet } from '../fighter/grabs.js';
import { doubleJump, startMove } from '../fighter/actions.js';
import { spacieSpecials, FALCO_SP } from './spacies.js';
import { addHits, fromFD as buildMove, hit, nameMoves, pummelFD } from '../fighter/framedata.js';
import { FALCO_FD as FD } from './falco-frames.js';
import { MU } from '../fighter/melee.js';

// Melee's own rig (joint_NN = the JObj index, as the frame data's bones), from PlCo.dat's parts table for kind 22:
// HipN 4, BustN 18, HeadN 38, arms 22 / 24 / 26 and 48 / 50 / 52 (shoulder, hand, first knuckle as Fox's), legs 6-10 and 12-16
RIGS.falco = { legTail: ['joint_17'], hips: 'joint_02', spine: ['joint_18'], torso: 'joint_18', head: 'joint_38', shL: 'joint_22', elL: 'joint_24', fistL: 'joint_26', shR: 'joint_48', elR: 'joint_50', fistR: 'joint_52', hipL: 'joint_06', knL: 'joint_07', footL: 'joint_09', toeL: 'joint_10', hipR: 'joint_12', knR: 'joint_13', footR: 'joint_15', toeR: 'joint_16' };

// Movement the attributes file doesn't set (PlFc.dat's common attributes, in metres: walk accel +0x4, jump h +0x3C,
// max +0x48, air jump h multiplier +0x54; wavedash slide scaled from Fox's by traction, which is the same)
export const FALCO_FA = { walkAccel: 0.1 * MU, runAccel: 0.06 * MU, wdSpeed: 0.215, jumpH: 0.7 * MU, jumpHMax: 1.7 * MU, djumpH: 0.94 * MU, maxJumps: 2 };
// Where Falco's special attributes (PlFc.dat, ftFox_DatAttrs: his specials run Fox's code) differ from Fox's:
//   blaster shot velocity 5 (Fox 7): his laser is slower, and it hits with the data's knockback (Fox's only damages);
//   Fire Bird 20 frames at 4.2 a frame (Fox 30 at 3.8), so the launch here keeps Fox's 0.42 m/frame scaled by 4.2 / 3.8
//   and ends with his own shorter frame data; Phantasm's end speed 2 (Fox 4).
const BIRD = 0.42 * 4.2 / 3.8;
// ---------- Moves from the frame data (fox-frames.js; see fighter/framedata.js) ----------
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true };
const ground = n => FT.grounded ? n : n + 'Air';
const specHeld = () => held('spec') || held('specDown') || held('specUp');
export const FALCO_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 3, 18] }),
  jab2: fromFD('jab2', { rapid: 9 }),
  rapidA: fromFD('rapidjabs_start', { loop: 'rapidLoop', loopEnd: 'rapidEnd' }),
  rapidLoop: fromFD('rapidjabs_loop', { loop: 'rapidLoop', loopEnd: 'rapidEnd' }),
  rapidEnd: fromFD('rapidjabs_end'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_mh', 'ftilt_m', 'ftilt_ml', 'ftilt_l'] }),
  ftilt_h: fromFD('ftilt_h'), ftilt_mh: fromFD('ftilt_mh'), ftilt_m: fromFD('ftilt_m'), ftilt_ml: fromFD('ftilt_ml'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash' }), usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Neutral: Blaster. A bolt each loop while special is held, then the end
  nspecial: fromFD('nspecial_start', { ...sp, then: () => 'nspecialLoop' }), nspecialLoop: fromFD('nspecial_loop', { ...sp, loop: 'nspecialLoop', loopKey: 'spec', loopEnd: 'nspecialEnd' }), nspecialEnd: fromFD('nspecial_end', sp),
  nspecialAir: fromFD('nspecial_start_air', { ...asp, landLag: 8, then: () => 'nspecialLoopAir' }), nspecialLoopAir: fromFD('nspecial_loop_air', { ...asp, landLag: 8 }), nspecialEndAir: fromFD('nspecial_end_air', { ...asp, landLag: 8 }),
  // Side: Streak. A wind-up, the dash itself (its clip carries him), then the stop; helpless after it in the air
  sspecial: fromFD('sspecial_start', { ...sp, then: () => ground('sspecialDash') }), sspecialDash: fromFD('sspecial', { ...sp, then: () => ground('sspecialEnd') }), sspecialEnd: fromFD('sspecial_end', sp),
  sspecialAir: fromFD('sspecial_start_air', { ...asp, landLag: 20, then: () => 'sspecialDashAir' }), sspecialDashAir: fromFD('sspecial_air', { ...asp, landLag: 20, then: () => 'sspecialEndAir' }),
  sspecialEndAir: fromFD('sspecial_end_air', { ...asp, helpless: true, landLag: 20 }),
  // Up: Ignition Burst. Charge in a ring of fire, then launch where you aim; helpless after
  uspecial: fromFD('uspecial_charge', { ...sp, then: () => 'uspecialLaunch' }), uspecialAir: fromFD('uspecial_charge_air', { ...asp, landLag: 20, then: () => 'uspecialLaunch' }),
  uspecialLaunch: fromFD('uspecial', { ...asp, helpless: true, helpClip: 'uspecial_fall', landLag: 19 }),
  uspecialLand: fromFD('uspecial_landing', sp), uspecialBounce: fromFD('uspecial_bounce', { ...asp, helpless: true, helpClip: 'uspecial_fall', landLag: 19 }),
  // Down: Static Field. Up on frame 1, held while special is held, jump-cancellable; it reflects bolts
  dspecial: fromFD('dspecial_start', { ...sp, then: () => 'dspecialLoop' }), dspecialLoop: fromFD('dspecial_loop', { ...sp, then: () => specHeld() ? 'dspecialLoop' : 'dspecialEnd' }),
  dspecialHit: fromFD('dspecial_hit', { ...sp, then: () => specHeld() ? 'dspecialLoop' : 'dspecialEnd' }), dspecialEnd: fromFD('dspecial_end', sp),
  dspecialAir: fromFD('dspecial_start_air', { ...asp, landLag: 6, then: () => 'dspecialLoopAir' }), dspecialLoopAir: fromFD('dspecial_loop_air', { ...asp, landLag: 6, then: () => specHeld() ? 'dspecialLoopAir' : 'dspecialEndAir' }),
  dspecialHitAir: fromFD('dspecial_hit_air', { ...asp, landLag: 6, then: () => specHeld() ? 'dspecialLoopAir' : 'dspecialEndAir' }), dspecialEndAir: fromFD('dspecial_end_air', { ...asp, landLag: 6 }),
};
const M = FALCO_MOVES;
// air moves that just end hand back to the air; a looping air move that runs out keeps looping through `then`
M.nspecialLoopAir.then = () => specHeld() ? 'nspecialLoopAir' : 'nspecialEndAir';
M.nspecialLoop.tick = M.nspecialLoopAir.tick = f => { if (f === 1) fireBolt(); if (!FT.grounded) { FT.vel.y = Math.max(FT.vel.y - 0.008, -0.08); FT.vel.x *= 0.96; FT.vel.z *= 0.96; return true; } return false; };
// Streak: the dash flies straight (no falling); sparks trail it
// The clip makes its whole jump on its last key, past the move's 3 frames, so the dash covers that distance evenly itself
const dashLen = () => { const C = S.GLB.clips && S.GLB.clips.sspecial; if (!C || !C.hip) return 5; const v = C.hip.v, n = v.length; return Math.min(5.5, Math.hypot(v[n - 3] - v[0], v[n - 1] - v[2]) * S.GLB.model.scale.x); };   // at most 5.5 m
M.sspecialDash.noRoot = M.sspecialDashAir.noRoot = true;
M.sspecialDash.tick = M.sspecialDashAir.tick = () => {
  const s = dashLen() / 3; FT.vel.x = fwdX() * s; FT.vel.z = fwdZ() * s;
  if (!FT.grounded) FT.vel.y = 0;
  for (let i = 0; i < 3; i++) { v1.copy(FT.pos).add(v2.set((rnd() - 0.5) * 0.4, 0.3 + rnd() * 1.1, (rnd() - 0.5) * 0.4)); emit(v1, v2.set(0, 0, 0), rnd() > 0.5 ? matCyan : matSpark, 0.3, 0.7, 0); }
  return !FT.grounded;
};
M.sspecialAir.tick = () => { FT.vel.multiplyScalar(0.5); FT.vel.y = 0; return true; };   // hangs while winding up
// the stop: the dash's speed is cut as it ends, then he skids out (or drifts down, slowed, in the air)
// the dash's speed is gone as it ends
M.sspecialEnd.tick = M.sspecialEndAir.tick = f => { if (f === 1) { FT.vel.x *= 0.04; FT.vel.z *= 0.04; FT.vel.y = Math.min(FT.vel.y, 0); } if (FT.grounded) { friction(0.03); return true; } return false; };
// Ignition Burst
M.uspecial.tick = M.uspecialAir.tick = f => {
  FT.vel.x *= 0.85; FT.vel.z *= 0.85;
  if (S.arena) FT.yaw = IN.ay;   // arena: turn with the camera while charging; the launch goes where it looks
  if (!FT.grounded) { FT.vel.y = Math.max(FT.vel.y * 0.8 - 0.003, -0.03); }
  if (f === 2) sfxCharge();
  if (f % 2 === 0) chargeSparksAt(FT.pos.x, FT.pos.y + 0.8, FT.pos.z, 2);
  return !FT.grounded;
};
M.uspecialLaunch.tick = f => {
  if (f === 1) {   // aim: held direction at 55 degrees up, straight up with no direction; holding C aims downward instead
    const dn = held('crouch'), aim = IN.mag > 0.3;
    let th = dn ? (aim ? -0.5 : -Math.PI / 2) : (aim ? 0.95 : Math.PI / 2);
    if (aim) FT.yaw = IN.ang;
    if (S.arena) { FT.yaw = IN.ay; th = Math.max(-0.6, Math.min(Math.PI / 2, (IN.ap || 0) + 0.45)); }   // arena: along the camera, tipped up a little
    const h = Math.cos(th), s = BIRD;
    FT.vel.set(fwdX() * h * s, Math.sin(th) * s, fwdZ() * h * s); FT.grounded = false;
    sfxHop(0.7); spawnRing(v1.copy(FT.pos).setY(FT.pos.y + 0.8), 1.2);
  }
  v1.copy(FT.pos).y += 0.8; v2.copy(FT.vel).multiplyScalar(-20); emit(v1, v2, rnd() > 0.4 ? matSpark : matCyan, 0.3, 0.9, 0);
  return true;
};
// hitting the floor mid-launch: a glancing blow bounces off, anything steeper lands
M.uspecialLaunch.onLand = () => {
  if (FT.vel.y > -0.2 && Math.hypot(FT.vel.x, FT.vel.z) > 0.2) { FT.grounded = false; FT.vel.y = 0.16; FT.vel.x *= 0.4; FT.vel.z *= 0.4; FT.pos.y += 0.05; startMove('uspecialBounce'); }
  else { FT.vel.set(FT.vel.x * 0.3, 0, FT.vel.z * 0.3); startMove('uspecialLand'); }
};
// Static Field
function fieldTick(f) {
  if (f >= 2 && took('jump')) {                         // jump-cancel
    if (FT.grounded) { setState('jumpsquat'); return true; }
    if (FT.jumps > 0) { doubleJump(); return true; }
  }
  if (FT.grounded) { friction(S.FA.friction * 2); return true; }
  if (FT.move === M.dspecialAir && f <= 1) FT.vel.set(FT.vel.x * 0.3, 0, FT.vel.z * 0.3);   // a brief stall in the air
  else { FT.vel.y = Math.max(FT.vel.y - 0.006, -0.12); FT.vel.x *= 0.95; FT.vel.z *= 0.95; }
  return true;
}
for (const n of ['dspecial', 'dspecialLoop', 'dspecialHit', 'dspecialEnd', 'dspecialAir', 'dspecialLoopAir', 'dspecialHitAir', 'dspecialEndAir']) M[n].tick = fieldTick;
// arena mode: the side special's end can be cut short (a third of the way in)
for (const n of ['sspecialEnd', 'sspecialEndAir']) M[n].arenaIasa = Math.max(1, Math.round(M[n].total / 3));
fieldTick.field = true;   // fighterRender shows the field mesh while a tick marked .field runs
M.dspecial.onHit = M.dspecialAir.onHit = () => sfxZap();
for (const m of [M.dspecial, M.dspecialAir]) for (const h of m.hb) h.size *= 2;   // the shine's frame-1 hit: twice Melee's size (6.02 -> 12.05 units), the user's call (as Fox's)
for (const [n, h] of [['dspecialLoop', 'dspecialHit'], ['dspecialLoopAir', 'dspecialHitAir']]) Object.assign(M[n], { counter: [1, 99], reflect: true, onCounter: () => { sfxZap(); startMove(h); } });
export function chargeSparksAt(x, y, z, n) {
  for (let i = 0; i < n; i++) {
    v2.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    v1.set(x + v2.x * 0.7, y + v2.y * 0.7, z + v2.z * 0.7);
    emit(v1, v2.multiplyScalar(-4), rnd() > 0.5 ? matCyan : matSpark, 0.16, 0.5, 0);
  }
}
// Throws: released on the frame the throwing hand whips through; the back, up and down throws then shoot at them
Object.assign(FALCO_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
// Release frames: each throw script's release command (PlFc.dat; ftcmd's "Reverse Direction", index 0: ftAction_800718A4
// sets the throw flag and the throw code lets go). grabs.js lets go before a move's last frame, so at most total - 1
for (const [n, f] of Object.entries({ fthrow: 11, bthrow: 9, uthrow: 7, dthrow: 33 })) M[n].throw.f = Math.min(f, M[n].total - 1);
for (const n of ['bthrow', 'uthrow', 'dthrow']) M[n].fire = () => fireBolt(FT.thrownT);
// The frame data has no hitboxes on the Streak dash or the Ignition launch: these are added here (model units, hips)
// the afterimage (the data's projectile: state 0 on the ground, 1 in the air), trailing back along the ~26 units it covers each frame
for (const [n, st] of [['sspecialDash', 0], ['sspecialDashAir', 1]]) {
  const b = (M[n].shotHb || []).find(b => b.st === st);
  addHits(M[n], [{ start: 1, end: 3, hitboxes: [0, -9, -18, -27].map(z => b ? hit(1, 0, 0, z, b.size, b.dmg, b.a, b.bkb, b.kbg, b.el, 33) : hit(1, 0, 0, z, 7, 7, 40, 30, 60, 'normal', 33)) }]);
}
// (Fire Bird's own hits are in his frame data, from his scripts: the charge's flames and the launch)
spacieSpecials(M, FALCO_SP, fromFD);   // the specials' Melee code (spacies.js)
nameMoves(FALCO_MOVES);

