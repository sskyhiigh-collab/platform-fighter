// Luigi: frame data, rig bone map, moves, throws
import { handFx } from '../fighter/efspawn.js';
import { S } from '../state.js';
import { rnd, srnd, v1, v2 } from '../core/util.js';
import { emit, matDust, matSpark, spawnRing } from '../core/particles.js';
import { sfxHop, sfxZap } from '../core/audio.js';
import { IN, held, took } from '../core/input.js';
import { FT, friction, fwdX, fwdZ, hsp, say } from '../fighter/state.js';
import { CROUCH, STAND } from '../fighter/poses.js';
import { chargeSparksAt } from './fox.js';
import { RIGS } from '../fighter/rig.js';
import { both } from './dk.js';
import { ARM, LEG, airCopy, finishMoves, liftOff } from '../fighter/moves.js';
import { fireOrb } from '../fighter/projectiles.js';
import { grabSet } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { targets } from '../fighter/targets.js';
import { CHARS } from '../fighter/registry.js';
import { addHits, fromFD as buildMove, hit, nameMoves, pummelFD } from '../fighter/framedata.js';
import { LUIGI_FD as FD } from './luigi-frames.js';

// Melee's own rig (61 joints, joint_NN = the JObj index, as the frame data's bones), mapped from PlCo.dat's parts table (elbow / fist: the joints at the elbow and wrist)
RIGS.luigi = { hips: 'joint_02', spine: ['joint_05'], torso: 'joint_05', head: 'joint_22', shL: 'joint_07', elL: 'joint_09', fistL: 'joint_10', shR: 'joint_30', elR: 'joint_32', fistR: 'joint_33', hipL: 'joint_48', knL: 'joint_49', footL: 'joint_51', toeL: 'joint_52', hipR: 'joint_54', knR: 'joint_55', footR: 'joint_57', toeR: 'joint_58' };

// Luigi: a lanky, floaty high-jumper with almost no traction (huge wavedash), slow air speed and odd, powerful specials
export const LUIGI_FA = {
  walkMax: 0.12, walkAccel: 0.016, dashInit: 0.15, dashMax: 0.16, dashFrames: 13, runMax: 0.155, runAccel: 0.012, wdSpeed: 0.19,
  friction: 0.0055, jumpSquat: 4, fullHop: 0.46, shortHop: 0.27, jumpH: 0.05, jumpHMax: 0.16, djump: 0.43, djumpH: 0.07,
  gravity: 0.017, terminal: 0.27, fastFall: 0.38, airAccel: 0.005, airMax: 0.075, airFriction: 0.003, maxJumps: 2, landLag: 4,
};
// ---------- Moves from the frame data (luigi-frames.js; see fighter/framedata.js) ----------
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 12 };
export const LUIGI_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 3, 16] }), jab2: fromFD('jab2', { next: ['jab3', 3, 18] }), jab3: fromFD('jab3'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_m', 'ftilt_l'] }), ftilt_h: fromFD('ftilt_h'), ftilt_m: fromFD('ftilt_m'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash', angled: ['fsmash_h', 'fsmash_m', 'fsmash_l'] }),
  fsmash_h: fromFD('fsmash_h', { chargeKey: 'smash' }), fsmash_m: fromFD('fsmash_m', { chargeKey: 'smash' }), fsmash_l: fromFD('fsmash_l', { chargeKey: 'smash' }),
  usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Neutral: a slow green fireball (fired on the frame the data gives)
  nspecial: fromFD('nspecial', sp), nspecialAir: fromFD('nspecial_air', asp),
  // Side: Rocket. Hold special to charge; let go to launch head-first, farther the longer it charged (sometimes it misfires)
  sspecial: fromFD('sspecial_start', { ...sp, then: () => 'sspecialCharge' }), sspecialCharge: fromFD('sspecial_charge', sp),
  sspecial1: fromFD('sspecial_1', sp), sspecial2: fromFD('sspecial_2', sp), sspecial3: fromFD('sspecial_3', sp), sspecialEnd: fromFD('sspecial_end', sp),
  sspecialAir: fromFD('sspecial_start_air', { ...asp, then: () => 'sspecialChargeAir' }), sspecialChargeAir: fromFD('sspecial_charge_air', asp),
  sspecial1Air: fromFD('sspecial_1_air', asp), sspecial2Air: fromFD('sspecial_2_air', asp), sspecialEndAir: fromFD('sspecial_end_air', asp),
  // Up: Leap Punch, a rising uppercut (its clip carries him up); a clean hit on the first frame; helpless after
  uspecial: fromFD('uspecial', { ...sp, helpless: true, landLag: 20 }), uspecialAir: fromFD('uspecial_air', { ...asp, helpless: true, landLag: 20 }),
  // Down: Twister, an arms-out spin; mash special in the air to rise
  dspecial: fromFD('dspecial', { ...sp, landLag: 16 }), dspecialAir: fromFD('dspecial_air', { ...asp, landLag: 16 }),
};
const M = LUIGI_MOVES;
M.nspecial.fire = M.nspecialAir.fire = () => { fireOrb(); handFx(0x507, 11); };   // ftluigispecialn.c: 1287 on L1stNb
// Rocket: wind-up, then charge while special is held (up to 50 frames), then the launch
M.sspecial.tick = M.sspecialAir.tick = f => { if (f === 1) { FT.rk = 0; FT.rkT = RK_T0 + srnd() * (RK_T1 - RK_T0); FT.rkW = RK_W; } friction(0.03); if (!FT.grounded) { FT.vel.multiplyScalar(0.7); FT.vel.y = 0; } return true; };
for (const s of ['', 'Air']) {
  M['sspecialCharge' + s].tick = () => {
    FT.rk++;
    if (FT.t % 3 === 0) chargeSparksAt(FT.pos.x, FT.pos.y + 0.8, FT.pos.z, 2);
    if (!FT.grounded) FT.vel.y = Math.max(FT.vel.y - 0.003, -0.03); else friction(0.03);
    if (!held('spec') || FT.rk >= 50) { startMove('sspecialFly' + s); return true; }
    return !FT.grounded;
  };
  M['sspecialCharge' + s].then = () => 'sspecialCharge' + s;   // keeps charging
}
// The launch. A tap (let go before the meter shows: FT.rk <= RK_TAP) misfires 1 time in 6 on the ground. Held, the
// meter's arrow slides left to right over the 50 charge frames (FT.rk / 50); let go while it's on the trigger (FT.rkT,
// a random spot each time, RK_W either side; ground only, as Melee has no aerial misfire) and it misfires; anywhere
// else it launches with that much charge, and a full meter launches by itself. (arena.js draws the meter: #rocketX)
const flight = s => () => {
  const tap = FT.rk <= RK_TAP, mis = !s && FT.grounded !== false && (tap ? srnd() < 1 / 6 : Math.abs(FT.rk / 50 - FT.rkT) <= RK_W);
  if (mis) { say('Misfire!'); spawnRing(v1.copy(FT.pos).setY(FT.pos.y + 0.8), 1.6); sfxZap(); return 'sspecial3'; }
  return 'sspecial' + (FT.rk >= 25 ? 2 : 1) + s;
};
M.sspecialFly = { pick: flight('') }; M.sspecialFlyAir = { pick: flight('Air') };
// A misfire homes in: the nearest fighter ahead (within 14 m and about 70 degrees of its path) pulls its flight round,
// up to 5 degrees a frame, and its height toward the target's chest, so it can land in 3D
const RK_TAP = 3, RK_T0 = 0.3, RK_T1 = 0.85, RK_W = 0.06;
function homeIn() {
  const h = Math.hypot(FT.vel.x, FT.vel.z); if (h < 1e-4) return;
  let best = null, bd = 14 * 14;
  for (const T of targets()) {
    const dx = T.pos.x - FT.pos.x, dz = T.pos.z - FT.pos.z, d = dx * dx + dz * dz;
    if (d < bd && (dx * FT.vel.x + dz * FT.vel.z) / (Math.sqrt(d) * h + 1e-6) > 0.34) { bd = d; best = T; }
  }
  if (!best) return;
  const cur = Math.atan2(FT.vel.x, FT.vel.z), want = Math.atan2(best.pos.x - FT.pos.x, best.pos.z - FT.pos.z);
  let d = want - cur; d = Math.atan2(Math.sin(d), Math.cos(d));
  const a = cur + Math.max(-0.087, Math.min(0.087, d));
  FT.vel.x = Math.sin(a) * h; FT.vel.z = Math.cos(a) * h; FT.yaw = a;
  const k = best.charId && CHARS[best.charId] ? (CHARS[best.charId].height || 1.72) / 1.72 : 1;
  FT.vel.y += Math.max(-0.006, Math.min(0.006, (best.pos.y + 0.9 * k - FT.pos.y - 0.8) * 0.01));
}
function rocketTick(f) {
  if (f === 1) {
    const mis = FT.move === M.sspecial3, sp = mis ? 0.75 : 0.24 + 0.24 * Math.min(50, FT.rk) / 50;
    FT.misfire = mis; liftOff(0.04, sp); FT.sideUsed = true;
  }
  if (FT.misfire && f <= 24) homeIn();
  if (f <= 24) {
    FT.vel.y -= FT.misfire ? 0.002 : 0.005;
    v1.copy(FT.pos).y += 0.8; v2.set(-fwdX() * 4, rnd(), -fwdZ() * 4); emit(v1, v2, FT.misfire ? matSpark : matDust, 0.3, 0.6, 0);
    return true;
  }
  return false;
}
for (const n of ['sspecial1', 'sspecial2', 'sspecial3', 'sspecial1Air', 'sspecial2Air']) {
  Object.assign(M[n], { air: true, tick: rocketTick, then: () => 'sspecialEndAir', onLand: () => startMove('sspecialEnd') });
}
// Twister: steer while spinning; mash special in the air to rise
function twisterTick(f) {
  const cap = 0.08;
  FT.vel.x += IN.x * 0.006; FT.vel.z += IN.z * 0.006;
  const h = hsp(); if (h > cap) { FT.vel.x *= cap / h; FT.vel.z *= cap / h; }
  if (FT.grounded) { if (IN.mag < 0.25) friction(0.006); return true; }
  FT.vel.y = Math.max(FT.vel.y - 0.008, -0.08);
  if (f < 52 && took('spec')) FT.vel.y = Math.min(FT.vel.y + 0.1, 0.12);
  return true;
}
M.dspecial.tick = M.dspecialAir.tick = twisterTick;
// Throws: released on the frame the throwing hand whips through
Object.assign(LUIGI_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
// Release frames: each throw script's release command (PlLg.dat; ftcmd's "Reverse Direction", index 0: ftAction_800718A4
// sets the throw flag and the throw code lets go). grabs.js lets go before a move's last frame, so at most total - 1
for (const [n, f] of Object.entries({ fthrow: 12, bthrow: 44, uthrow: 18, dthrow: 18 })) M[n].throw.f = Math.min(f, M[n].total - 1);
// The frame data has no hitboxes on the rocket flights (only sspecial_1_air has one): added here, head first plus the hips
const flightHit = (dmg, bkb, kbg, el = 'normal') => [{ start: 1, end: 24, hitboxes: [hit(4, 0, 0, 0, 5, dmg, 40, bkb, kbg, el, 65), hit(1, 0, 0, 0, 5, dmg, 40, bkb, kbg, el, 65)] }];
addHits(M.sspecial1, flightHit(8, 30, 60));
for (const n of ['sspecial2', 'sspecial2Air']) addHits(M[n], flightHit(12, 40, 70));
addHits(M.sspecial3, flightHit(25, 50, 85, 'fire'));   // the misfire
nameMoves(LUIGI_MOVES);
export const LUIGI_ROOTV = { uspecial: 'apply', uspecial_air: 'apply' };

