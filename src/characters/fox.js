// Fox: frame data, poses and look, rig bone map, moves and specials, throws, sounds
import { S } from '../state.js';
import { rnd, v1, v2 } from '../core/util.js';
import { emit, matSpark, spawnRing } from '../core/particles.js';
import { sfxCharge, sfxHop, sfxZap } from '../core/audio.js';
import { IN, held, took } from '../core/input.js';
import { matCyan } from '../core/materials.js';
import { FT, friction, fwdX, fwdZ, setState } from '../fighter/state.js';
import { fieldMesh } from '../fighter/body.js';
import { CROUCH, LOOKS, STAND, pose } from '../fighter/poses.js';
import { RIGS } from '../fighter/rig.js';
import { ARM, LEG } from '../fighter/moves.js';
import { fireBolt } from '../fighter/projectiles.js';
import { grabSet } from '../fighter/grabs.js';
import { doubleJump, startMove } from '../fighter/actions.js';
import { spacieSpecials, FOX_SP } from './spacies.js';
import { addHits, fromFD as buildMove, hit, nameMoves, pummelFD } from '../fighter/framedata.js';
import { FOX_FD as FD } from './fox-frames.js';

// Fox's look: light on the toes, springy and low, with a forward-pitched dash where the arms trail straight back
const S_STAND = pose({ y: -0.1, twist: 0.26, tY: -0.22, lean: 0.24, hP: -0.18, aLf: 0.75, aLo: 0.28, aLe: 1.45, aRf: 0.15, aRo: 0.42, aRe: 1.15, lLf: 0.55, lLo: 0.2, lLk: 0.6, lRf: -0.25, lRo: 0.22, lRk: 0.3 });
const S_CROUCH = pose({ y: -0.3, lean: 0.75, hP: -0.65, twist: 0.15, aLf: 0.9, aLo: 0.35, aLe: 1.2, aRf: 0.5, aRo: 0.45, aRe: 1.0, lLf: 1.3, lLk: 2.2, lRf: 0.8, lRk: 2.25, lLo: 0.35, lRo: 0.3 });
const S_SQUAT = pose({ y: -0.28, lean: 0.7, hP: -0.55, aLf: -0.9, aRf: -0.9, aLe: 0.3, aRe: 0.3, aLo: 0.3, aRo: 0.3, lLf: 1.25, lLk: 2.1, lRf: 1.15, lRk: 2.0, lLo: 0.2, lRo: 0.2 });
const S_RISE = pose({ y: 0.04, lean: 0.12, hP: -0.1, aLf: -1.2, aLo: 0.55, aLe: 0.35, aRf: -1.0, aRo: 0.6, aRe: 0.4, lLf: 1.7, lLk: 2.3, lRf: 0.35, lRk: 1.3, roll: 0.08 });
const S_FALL = pose({ lean: 0.15, hP: 0.05, aLf: 0.2, aLo: 1.35, aLe: 0.45, aRf: -0.3, aRo: 1.25, aRe: 0.35, lLf: 0.65, lLk: 1.15, lRf: -0.2, lRk: 0.75 });
const S_LAND = pose({ y: -0.32, lean: 0.62, hP: -0.5, aLf: -0.9, aLo: 0.9, aLe: 0.4, aRf: -0.7, aRo: 1.0, aRe: 0.4, lLf: 1.3, lLk: 2.2, lRf: 1.0, lRk: 2.1, lLo: 0.35, lRo: 0.35 });
const S_SKID = pose({ y: -0.22, lean: -0.6, hP: 0.3, flip: -0.12, aLf: -0.6, aLo: 1.15, aLe: 0.3, aRf: 0.9, aRo: 0.8, aRe: 0.5, lLf: 1.25, lLk: 0.15, lRf: -0.1, lRk: 1.6 });
const S_DASH = pose({ y: -0.1, lean: 0.95, flip: 0.22, hP: -0.9, aLf: -0.6, aLe: 0.25, aLo: 0.3, aRf: -0.6, aRe: 0.25, aRo: 0.3, lLf: 1.6, lLk: 1.9, lRf: -1.0, lRk: 0.4 });
// arm angles are relative to the torso, so with it pitched ~60 degrees forward a small backward swing already trails the arms out behind
const S_RUN = pose({ y: -0.07, lean: 0.88, flip: 0.2, hP: -0.9, aLf: -0.5, aRf: -0.5, aLe: 0.2, aRe: 0.2, aLo: 0.22, aRo: 0.22 });
// Fox's sprint: pitched far forward, arms swept straight back, legs wheel through quick, wide strides
function foxRun(out, ph, amp) {
  Object.assign(out, S_RUN);
  const s = Math.sin(ph), c = Math.cos(ph), kick = x => Math.pow(Math.max(0, x), 1.1);
  out.lLf = 0.45 + 1.25 * amp * s; out.lRf = 0.45 - 1.25 * amp * s;
  out.lLk = 0.3 + 2.3 * amp * kick(Math.cos(ph + 0.9)); out.lRk = 0.3 + 2.3 * amp * kick(-Math.cos(ph + 0.9));
  out.aLf += 0.12 * s; out.aRf -= 0.12 * s;           // arms only flutter: they stay trailing behind
  out.tY = 0.14 * amp * s; out.twist = -0.06 * amp * s; out.roll = 0.03 * s;
  out.y += -0.06 * Math.abs(c) * amp;
}
function foxWalk(out, ph) {   // quick, light tiptoe steps
  Object.assign(out, pose({ y: -0.06, lean: 0.3, hP: -0.25, aLf: -0.5, aRf: -0.5, aLe: 0.7, aRe: 0.7, aLo: 0.3, aRo: 0.3 }));
  const s = Math.sin(ph), c = Math.cos(ph);
  out.lLf += 0.6 * s; out.lRf -= 0.6 * s;
  out.lLk += 0.35 + 1.1 * Math.max(0, Math.cos(ph + 0.8)); out.lRk += 0.35 + 1.1 * Math.max(0, -Math.cos(ph + 0.8));
  out.aLf -= 0.35 * s; out.aRf += 0.35 * s;
  out.tY = 0.2 * s; out.roll = 0.05 * s;
  out.y -= 0.04 * Math.abs(c);
}
LOOKS.fox = { b: 0.55, ab: 0.9, pk: 1.2, stand: S_STAND, crouch: S_CROUCH, squat: S_SQUAT, rise: S_RISE, fall: S_FALL, land: S_LAND, skid: S_SKID,
    dash: (o, f) => f < 4 ? Object.assign(o, S_DASH) : foxRun(o, FT.phase * 1.2, 0.95),
    run: o => foxRun(o, FT.phase * 1.2, 1), walk: o => foxWalk(o, FT.phase * 1.2),
    idle: o => {   // springs on the balls of the feet, quicker than Captain Falcon, tail end of the body always moving
      Object.assign(o, S_STAND);
      const t = FT.t * 0.2, b = Math.abs(Math.sin(t)), s2 = Math.sin(t * 0.37);
      o.y += 0.03 * b - 0.015; o.lLk += 0.14 * b; o.lRk += 0.14 * b; o.lean += 0.05 * b;
      o.aLf += 0.1 * Math.sin(t + 0.5); o.aRf += 0.08 * Math.sin(t + 1.4); o.aLe -= 0.1 * b;
      o.tY += 0.1 * s2; o.twist += 0.06 * s2; o.hP += 0.05 * Math.sin(t * 0.5 + 0.3);
    } };
// Fox's rig adds finger, thumb and tail bones; "fist" is the middle of the glove
// Melee's own rig (73 joints, joint_NN = the JObj index, as the frame data's bones), mapped from PlCo.dat's parts table (elbow / fist: the joints at the elbow and wrist)
RIGS.fox = { legTail: ['joint_17'], hips: 'joint_02', spine: ['joint_21'], torso: 'joint_21', head: 'joint_40', shL: 'joint_24', elL: 'joint_26', fistL: 'joint_27', shR: 'joint_54', elR: 'joint_56', fistR: 'joint_57', hipL: 'joint_06', knL: 'joint_07', footL: 'joint_09', toeL: 'joint_10', hipR: 'joint_12', knR: 'joint_13', footR: 'joint_15', toeR: 'joint_16' };

// ======================= Fox: a light, very fast, fast-falling fighter =======================
// Rapid combo normals, multi-hit aerials, an energy-bolt projectile that chips damage without knockback,
// a frame-1 Static Field that can be jump-cancelled, a lunging Streak and a charged, aimable Ignition Burst.
export const FOX_FA = {
  walkMax: 0.08, walkAccel: 0.015, dashInit: 0.2, dashMax: 0.23, dashFrames: 11, runMax: 0.24, runAccel: 0.02,
  wdSpeed: 0.215, friction: 0.01, jumpSquat: 3, fullHop: 0.4, shortHop: 0.24, jumpH: 0.06, jumpHMax: 0.2, djump: 0.36, djumpH: 0.1,
  gravity: 0.028, terminal: 0.38, fastFall: 0.56, airAccel: 0.007, airMax: 0.1, airFriction: 0.004, maxJumps: 2, landLag: 4,
};
// ---------- Moves from the frame data (fox-frames.js; see fighter/framedata.js) ----------
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true };
const ground = n => FT.grounded ? n : n + 'Air';
const specHeld = () => held('spec') || held('specDown') || held('specUp');
export const FOX_MOVES = {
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
  // Neutral: Pulse Shot. A bolt each loop while special is held, then the end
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
const M = FOX_MOVES;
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
    const h = Math.cos(th), s = 0.42;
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
for (const m of [M.dspecial, M.dspecialAir]) for (const h of m.hb) h.size *= 2;   // the shine's frame-1 hit: twice Melee's size (8.03 -> 16.06 units), the user's call
for (const [n, h] of [['dspecialLoop', 'dspecialHit'], ['dspecialLoopAir', 'dspecialHitAir']]) Object.assign(M[n], { counter: [1, 99], reflect: true, onCounter: () => { sfxZap(); startMove(h); } });
export function chargeSparksAt(x, y, z, n) {
  for (let i = 0; i < n; i++) {
    v2.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    v1.set(x + v2.x * 0.7, y + v2.y * 0.7, z + v2.z * 0.7);
    emit(v1, v2.multiplyScalar(-4), rnd() > 0.5 ? matCyan : matSpark, 0.16, 0.5, 0);
  }
}
// Throws: released on the frame the throwing hand whips through; the back, up and down throws then shoot at them
Object.assign(FOX_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
// Release frames: each throw script's release command (PlFx.dat; ftcmd's "Reverse Direction", index 0: ftAction_800718A4
// sets the throw flag and the throw code lets go). grabs.js lets go before a move's last frame, so at most total - 1
for (const [n, f] of Object.entries({ fthrow: 11, bthrow: 9, uthrow: 8, dthrow: 33 })) M[n].throw.f = Math.min(f, M[n].total - 1);
for (const n of ['bthrow', 'uthrow', 'dthrow']) M[n].fire = () => fireBolt(FT.thrownT);
// The frame data has no hitboxes on the Streak dash or the Ignition launch: these are added here (model units, hips)
// the afterimage (the data's projectile: state 0 on the ground, 1 in the air), trailing back along the ~26 units it covers each frame
for (const [n, st] of [['sspecialDash', 0], ['sspecialDashAir', 1]]) {
  const b = (M[n].shotHb || []).find(b => b.st === st);
  addHits(M[n], [{ start: 1, end: 3, hitboxes: [0, -9, -18, -27].map(z => b ? hit(1, 0, 0, z, b.size, b.dmg, b.a, b.bkb, b.kbg, b.el, 33) : hit(1, 0, 0, z, 7, 7, 40, 30, 60, 'normal', 33)) }]);
}
spacieSpecials(M, FOX_SP, fromFD);   // the specials' Melee code (spacies.js)
nameMoves(FOX_MOVES);

export const FOX_SOUNDS = { dir: 'fox', step: 'step light',
  grunt: [1, 2, 3, 4, 5].map(i => 'voice/new voice/fox ' + i), damage: ['voice/new voice/fox damage', 'voice/new voice/fox damage 2', 'voice/new voice/fox damage 3'],
  die: ['voice/new voice/fox die'], dodge: ['voice/new voice/fox dodge'], djump: ['voice/new voice/fox double jump'],
  moveVoice: { usmash: ['voice/new voice/fox 3'], uspecialLaunch: ['voice/new voice/up special release voice'] },
  moves: { sspecial: [[2, 'side special charge', 1]], sspecialDash: [[1, 'side special release']], uspecial: [[10, 'up special charge', 1]], uspecialLaunch: [[1, 'up special release']], dspecial: [[1, 'down special', 1]] },
  hold: { dspecial: 'down special hold' }, rapid: 'rapid jab', bolt: 'neutral special laser' };
