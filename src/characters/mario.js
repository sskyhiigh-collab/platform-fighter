// Mario (character index 12, skin12): ripped from the user's Melee files (PlMrNr.dat and costumes, PlMrAJ.dat /
// GmRstMMr.dat motions; tools/melee-rip mrip.py). Frame data and attributes come straight from PlMr.dat's subaction
// scripts and attributes (tools/melee-rip/fd_game.py: no website data), then tools/gen-data.py and mevents.py.
// His rig is Melee's own (61 joints, joint_NN = the JObj index, as the frame data's bones).
// Specials follow Melee's code (decomp ft/kinds/ftMario) and PlMr.dat (special attributes ftMario_DatAttrs, below):
//   Fireball (ftmariospecialn.c + it/kinds/itmariofireball.c), Cape (ftmariospecials.c), Super Jump Punch
//   (ftmariospecialhi.c), Mario Tornado (ftmariospeciallw.c). Nothing is borrowed from Luigi's hand-written specials.
import { handFx } from '../fighter/efspawn.js';
import { S } from '../state.js';
import { IN, took } from '../core/input.js';
import { FT, fwdX, fwdZ } from '../fighter/state.js';
import { RIGS, jointWorld } from '../fighter/rig.js';
import * as THREE from 'three';
import { grabSet } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { MU } from '../fighter/melee.js';
import { arenaAimDir } from '../arena/arena.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { fireItemShot } from '../fighter/projectiles.js';
import { cmdVar } from '../fighter/events.js';
import { MARIO_FD as FD } from './mario-frames.js';

// PlCo.dat's parts table for kind 0 (no BustN: WaistN, joint 5, carries the head and arms): HeadN 22; arms 7 / 8 / 9 and
// 30 / 31 / 32; legs 48-52 and 54-58. In the arena rig the elbow and fist are joints 9 / 10 and 32 / 33 (10 and 33 carry
// the fingers): 8 / 31 sit on the shoulder, so the parts table's 9 / 32 put the glowing hands and grips at the elbow. L1stNb (the fireball's hand) and RThumbNb (the cape's) are looked up by name below.
RIGS.mario = { hips: 'joint_02', spine: ['joint_05'], torso: 'joint_05', head: 'joint_22', shL: 'joint_07', elL: 'joint_09', fistL: 'joint_10', shR: 'joint_30', elR: 'joint_32', fistR: 'joint_33', hipL: 'joint_48', knL: 'joint_49', footL: 'joint_51', toeL: 'joint_52', hipR: 'joint_54', knR: 'joint_55', footR: 'joint_57', toeR: 'joint_58' };
// PlMr.dat common attributes: walk accel +0x4, run accel +0x20, jump h +0x3C, max +0x48, air jump h multiplier +0x54
export const MARIO_FA = { walkAccel: 0.1 * MU, runAccel: 0.06 * MU, wdSpeed: 0.2, jumpH: 1.0 * MU, jumpHMax: 1.5 * MU, djumpH: 0.9 * MU, maxJumps: 2 };

const U = v => v * MU;
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 10 };
// ftMario_DatAttrs (PlMr.dat ftData+4): SpecialS 0x00-0x14, SpecialHi 0x18-0x34, SpecialLw 0x38-0x5C
const MR = {
  sVxDecay: 2, sVx: 0.0025, sVy: 0.7, sGrav: 0.025, sTerm: 0.7,
  hMobility: 0.6, hLand: 30, hVx: 0.6666, hVmul: 0.95,
  lVy: 0.5, lMom: 1.0, lAirMom: 0.5, lMomMul: 0.2, lAirMomMul: 0.08, lFricEnd: 0.66, lTapUp: 1.2, lTapMax: 1.4, lLand: 0,
};
export const MARIO_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 3, 16] }), jab2: fromFD('jab2', { next: ['jab3', 3, 18] }), jab3: fromFD('jab3'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_m', 'ftilt_l'] }), ftilt_h: fromFD('ftilt_h'), ftilt_m: fromFD('ftilt_m'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash', angled: ['fsmash_h', 'fsmash_m', 'fsmash_l'] }),
  fsmash_h: fromFD('fsmash_h', { chargeKey: 'smash' }), fsmash_m: fromFD('fsmash_m', { chargeKey: 'smash' }), fsmash_l: fromFD('fsmash_l', { chargeKey: 'smash' }),
  usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  nspecial: fromFD('nspecial', sp), nspecialAir: fromFD('nspecial_air', asp),
  sspecial: fromFD('sspecial', sp), sspecialAir: fromFD('sspecial_air', asp),
  uspecial: fromFD('uspecial', { ...sp, helpless: true, landLag: MR.hLand }), uspecialAir: fromFD('uspecial_air', { ...asp, helpless: true, landLag: MR.hLand }),
  dspecial: fromFD('dspecial', sp), dspecialAir: fromFD('dspecial_air', { ...asp, landLag: MR.lLand || undefined }),
};
const M = MARIO_MOVES;
const keep = n => () => { const f = FT.f; startMove(n); FT.f = f; };
const _o = new THREE.Vector3(), _d = new THREE.Vector3();

// ---------- Fireball: ftmariospecialn.c ----------
// The script's Projectile Flag (frame 14) spawns It_Kind_Mario_Fire at L1stNb (the left hand; joint_11 on his rig) on
// his facing. Flag 0 (when the script sets it) lets him act early (Wait / Fall IASA). Ground: friction; air: the
// normal fall and drift. The fireball itself is projectiles.js item kind 11 (PlMr.dat article 0).
function fireball() {
  if (!FT.evThrow) return; FT.evThrow = 0;
  const L1 = S.GLB.ready && S.GLB.model && S.GLB.model.getObjectByName('joint_11');   // (not one of the rig's named joints: jointWorld would throw)
  if (L1) L1.getWorldPosition(_o); else jointWorld('fistL', _o);
  if (!(S.arena && arenaAimDir(_o, _d))) _d.set(fwdX(), 0, fwdZ());
  _d.y = 0; if (_d.lengthSq() < 1e-6) _d.set(fwdX(), 0, fwdZ());
  fireItemShot(11, _o, _d.normalize());
  handFx(0x47A, 11);   // ftMr_SpecialN_ItemFireSpawn: 1146 on L1stNb
}
M.nspecial.tick = () => { fireball(); return false; };
M.nspecialAir.tick = () => { fireball(); return false; };
M.nspecial.offEdge = keep('nspecialAir'); M.nspecialAir.onLand = () => { keep('nspecial')(); FT.vel.y = 0; };

// ---------- Cape: ftmariospecials.c ----------
// Ground: friction; the script's flag 1 (frames 6-33) is the reflect window (ReflectDesc at +0x60), the hit (element
// 'cape') turns the victim round. Air: horizontal speed / 2 (+0x0) on entry; at flag 0 (frame 11) the first cape per
// air trip lifts him at 0.7 (+0x8, x2238_isCapeBoost), later ones stop his fall; from then he falls at 0.025 to 0.7
// (+0xC / +0x10), and his drift brakes by 0.0025 (+0x4). Landing clears the boost (FT.mrBoost holds the landing count, FT.landN, it was used in).
function capeWindow(m) {   // the reflect window from the script's flag 1
  const on = (m.ev || []).find(e => e[1] === 'flag' && e[2] === 1 && e[3] === 1), off = (m.ev || []).find(e => e[1] === 'flag' && e[2] === 1 && e[3] === 0);
  if (on) Object.assign(m, { counter: [on[0], off ? off[0] - 1 : m.total], reflect: true, onCounter: () => {} });
}
capeWindow(M.sspecial); capeWindow(M.sspecialAir);
M.sspecialAir.tick = f => {
  if (f === 1) { FT.vel.x /= MR.sVxDecay; FT.vel.z /= MR.sVxDecay; }
  if (FT.cmd0 === 1) { FT.cmd0 = 2; if (FT.mrBoost !== (FT.landN || 0)) { FT.mrBoost = FT.landN || 0; FT.vel.y = U(MR.sVy); } else FT.vel.y = 0; }
  if (FT.cmd0) FT.vel.y = Math.max(FT.vel.y - U(MR.sGrav), -U(MR.sTerm));
  else FT.vel.y = Math.max(FT.vel.y - S.FA.gravity, -S.FA.terminal);
  const h = Math.hypot(FT.vel.x, FT.vel.z), k = h > U(MR.sVx) ? (h - U(MR.sVx)) / h : 0; FT.vel.x *= k; FT.vel.z *= k;   // ftCommon_CalcSelfAccel_Deaccel
  return true;
};
M.sspecial.offEdge = keep('sspecialAir'); M.sspecialAir.onLand = () => { keep('sspecial')(); FT.vel.y = 0; };
// Arena: a whiffed Cape (no reflect, its hitbox hit no one) costs more. Past its hitbox (frame 14) with nothing caught,
// the rest of the motion (to its last frame, 34) plays slowed so the move runs CAPE.extra frames longer, with no
// cancelling until it ends, then a CAPE.cd cooldown (1.5 s, arena.js cd_sspecial). A reflect or a hit any time puts
// the motion back on its normal clock (it catches up at double speed), so success ends on the usual frame: no extra
// lag, no cooldown. FT.capeT: the motion's frame; FT.capeOK: a reflect landed (the hit: FT.hit).
export const CAPE = { cd: 90, extra: 24, from: 14, end: 34 };
const capeOK = () => FT.capeOK || FT.hit.size > 0;
const capeLong = () => S.arena && !capeOK() && FT.f > CAPE.from;
const CAPE_R = (CAPE.end - CAPE.from) / (CAPE.end - CAPE.from + CAPE.extra);
for (const m of [M.sspecial, M.sspecialAir]) {
  const base = m.total, own = m.tick;
  m.onCounter = () => { FT.capeOK = 1; };
  for (const k of ['total', 'iasa']) Object.defineProperty(m, k, { get: () => capeLong() ? base + CAPE.extra : base });
  Object.defineProperty(m, 'clipHold', { get: () => S.arena ? FT.capeT : undefined });
  m.tick = (f, rm) => {
    if (f === 1) { FT.capeT = 0; FT.capeOK = 0; }   // (a ground / air swap keeps its frame: never 1 again)
    else if (capeOK()) FT.capeT = Math.min(f - 1, FT.capeT + (FT.capeT < f - 1 ? 2 : 1));
    else FT.capeT = Math.min(CAPE.end, FT.capeT + (f > CAPE.from + 1 ? CAPE_R : 1));
    return own ? own(f, rm) : false;
  };
  m.then = () => { if (S.arena && !capeOK()) FT.cd_sspecial = CAPE.cd; return null; };
}

// ---------- Super Jump Punch: ftmariospecialhi.c ----------
// The motion carries him (its root motion, rootV 'apply'); intangible frames 3-6 from the script. Air: no fall speed,
// horizontal speed x0.6666 (+0x2C) on entry. Before flag 0 (frame 7) the stick, past 0.25 (+0x20), may turn him round.
// Ends helpless, landing lag 30 (+0x1C). (Melee's freefall drift x0.6, +0x18, isn't applied: the engine's helpless fall has one drift for all.)
M.uspecialAir.tick = f => { if (f === 1) { FT.vel.y = 0; FT.vel.x *= MR.hVx; FT.vel.z *= MR.hVx; } return false; };

// ---------- Mario Tornado: ftmariospeciallw.c ----------
// Ground: the stick drives him at up to 1.0 (+0x3C) with 0.2 acceleration (+0x44); after flag 0 (frame 38) that cap
// drops by 0.66 a frame (+0x4C). Pressing special while flag 2 is set (frames 1-37) lifts him by 1.2 (+0x54) into the
// air version. Air: entry sets his fall speed to 0.5 - 1.2 (0.5 once the rise was spent, x2234), drift capped at 0.5
// (+0x40); each special press while flag 2 is up adds 1.2 up to 1.4 (+0x58, ftCommon_Ascend) until the rise is spent
// (flag 1, frame 38, x2234_tornadoCharge, cleared on landing); he falls normally, drifting at 0.08 (+0x48) toward 0.5.
// Landing lag +0x5C (0: none). The spent rise is kept as the landing count (FT.landN) it was spent in.
const stickTo = (acc, max) => {   // CalcGroundAccel_AccelToLStickX / DriftSimple_NoFriction, in 3D: toward stick x max
  const tx = IN.mag > 0.05 ? IN.x * max : 0, tz = IN.mag > 0.05 ? IN.z * max : 0, a = IN.mag * acc;
  const dx = tx - FT.vel.x, dz = tz - FT.vel.z, l = Math.hypot(dx, dz);
  if (l <= a || l < 1e-9) { FT.vel.x = tx; FT.vel.z = tz; } else { FT.vel.x += dx / l * a; FT.vel.z += dz / l * a; }
};
const lwCap = base => { if (!FT.cmd0) return base; FT.mrLw = (FT.mrLw || 0) - MR.lFricEnd; return Math.max(0, base + FT.mrLw); };
M.dspecial.tick = f => {
  if (f === 1) FT.mrLw = 0;
  stickTo(U(MR.lMomMul), U(lwCap(MR.lMom)));
  if (FT.cmd2 && took('spec')) { FT.vel.y = U(MR.lTapUp); FT.grounded = false; keep('dspecialAir')(); }
  return true;
};
M.dspecialAir.tick = f => {
  if (f === 1) { FT.mrLw = 0; FT.vel.y = U(MR.lVy - (FT.mrTorn === (FT.landN || 0) ? 0 : MR.lTapUp)); const h = Math.hypot(FT.vel.x, FT.vel.z), c = U(MR.lAirMom); if (h > c) { FT.vel.x *= c / h; FT.vel.z *= c / h; } }
  if (FT.cmd1) { FT.cmd1 = 0; FT.mrTorn = FT.landN || 0; }   // the rise is spent until he lands
  if (FT.mrTorn !== (FT.landN || 0) && FT.cmd2 && took('spec')) FT.vel.y = Math.min(FT.vel.y + U(MR.lTapUp), U(MR.lTapMax));
  FT.vel.y = Math.max(FT.vel.y - S.FA.gravity, -S.FA.terminal);
  stickTo(U(MR.lAirMomMul), U(lwCap(MR.lAirMom)));
  return true;
};
M.dspecial.offEdge = keep('dspecialAir');
M.dspecialAir.onLand = () => { keep('dspecial')(); FT.vel.y = 0; const h = Math.hypot(FT.vel.x, FT.vel.z), c = U(MR.lMom); if (h > c) { FT.vel.x *= c / h; FT.vel.z *= c / h; } };

Object.assign(MARIO_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
// Release frames: each throw script's release command (PlMr.dat; ftcmd's "Reverse Direction", index 0: ftAction_800718A4
// sets the throw flag and the throw code lets go). grabs.js lets go before a move's last frame, so at most total - 1
for (const [n, f] of Object.entries({ fthrow: 12, bthrow: 44, uthrow: 18, dthrow: 18 })) M[n].throw.f = Math.min(f, M[n].total - 1);
nameMoves(MARIO_MOVES);
export const MARIO_ROOTV = { uspecial: 'apply', uspecial_air: 'apply' };
