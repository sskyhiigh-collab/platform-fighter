// Marth: sword, frame data, poses and look, rig bone map, moves, throws
import { v1 } from '../core/util.js';
import { spawnRing } from '../core/particles.js';
import { sfxHop, sfxZap } from '../core/audio.js';
import { FT, faceTarget, friction, say, setState } from '../fighter/state.js';
import { LOOKS, STAND } from '../fighter/poses.js';
import { chargeSparksAt } from './fox.js';
import { RIGS, jointWorld } from '../fighter/rig.js';
import { airCopy, finishMoves, liftOff } from '../fighter/moves.js';
import { GRAB_KEYS, grabSet } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { DM } from '../fighter/dummy.js';
import { held } from '../core/input.js';
import { charSfx } from '../fighter/sounds.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { MARTH_FD as FD } from './marth-frames.js';

// Melee's own rig (90 joints, joint_NN = the JObj index, as the frame data's bones), mapped from PlCo.dat's parts table (elbow / fist: the joints at the elbow and wrist)
RIGS.marth = { hips: 'joint_02', spine: ['joint_21'], torso: 'joint_21', head: 'joint_59', shL: 'joint_27', elL: 'joint_29', fistL: 'joint_31', shR: 'joint_69', elR: 'joint_71', fistR: 'joint_73', hipL: 'joint_06', knL: 'joint_07', footL: 'joint_09', toeL: 'joint_10', hipR: 'joint_13', knR: 'joint_14', footR: 'joint_16', toeR: 'joint_17' };
// Sword hitboxes: base and middle of the blade first (they win when both touch), the tip last: only a tip-only hit is a tipper
const SWORD = (f, o, g = 0, tip = {}) => [
  { ...o, f, g, s: ['fistR', 'tipR'], t: 0.6, snd: 'sword', quiet: true, fx: 0 },
  { ...o, f, g, s: ['fistR', 'tipR'], t: 0.22, r: o.r * 0.85, snd: 'sword', quiet: true, fx: 0 },
  { ...o, f, g, s: ['fistR', 'tipR'], t: 1.02, snd: 'sword', dmg: Math.round(o.dmg * 1.4), kb: o.kb * 1.15, kg: o.kg * 1.2, sweet: true, msg: 'Tipper!', ...tip }];

// Marth's look. Sword-arm angles (aRf) are written as if the torso were upright; bp() adds the lean back in
// (the arm hangs off the torso), so a blade aimed "forward" stays forward however far he pitches into a lunge.
const BR = o => ({ ...STAND, ...o });                   // raw (uncompensated) pose
const bp = o => { const q = BR(o); q.aRf += q.lean; return q; };
// en garde: side-on, weight low and back, the blade held out low in front, free hand tucked behind the hip
const B_STAND_R = BR({ y: -0.1, twist: 0.45, tY: -0.35, lean: 0.12, hP: -0.05, aRf: 0.75, aRo: 0.2, aRe: 0.45, aLf: -0.45, aLo: 0.35, aLe: 1.2,
  lLf: 0.6, lLo: 0.18, lLk: 0.75, lRf: -0.35, lRo: 0.3, lRk: 0.45 });
const B_STAND = bp(B_STAND_R);
const B_AIR_R = BR({ lean: 0.1, hP: 0.05, aRf: 0.6, aRo: 0.6, aRe: 0.2, aLf: 0.4, aLo: 1.0, aLe: 0.5, lLf: 0.9, lLk: 1.4, lRf: 0.1, lRk: 0.9 });
const B_CROUCH_R = () => BR({ y: -0.32, twist: 0.3, tY: -0.25, lean: 0.55, hP: -0.45, aRf: 0.5, aRo: 0.3, aRe: 0.3, aLf: 0.3, aLo: 0.4, aLe: 1.3, lLf: 1.25, lLo: 0.25, lLk: 2.0, lRf: 0.5, lRo: 0.4, lRk: 2.1 });
const B_CROUCH = bp({ y: -0.32, twist: 0.3, tY: -0.25, lean: 0.55, hP: -0.45, aRf: 0.5, aRo: 0.3, aRe: 0.3, aLf: 0.3, aLo: 0.4, aLe: 1.3, lLf: 1.25, lLo: 0.25, lLk: 2.0, lRf: 0.5, lRo: 0.4, lRk: 2.1 });
const B_SQUAT = bp({ y: -0.28, lean: 0.65, hP: -0.5, aRf: -0.6, aRo: 0.4, aRe: 0.2, aLf: -0.7, aLo: 0.4, aLe: 0.4, lLf: 1.2, lLk: 2.0, lRf: 1.0, lRk: 1.9, lLo: 0.18, lRo: 0.18 });
// jumping: the blade trails behind and up in one long line, the body arched
const B_RISE = bp({ y: 0.03, lean: -0.15, hP: 0.15, aRf: -0.7, aRo: 0.7, aRe: 0.1, aLf: 1.4, aLo: 0.6, aLe: 0.5, lLf: 1.5, lLk: 2.1, lRf: -0.4, lRk: 0.6, roll: 0.06 });
const B_FALL = bp({ lean: 0.1, hP: 0.1, aRf: 0.4, aRo: 1.1, aRe: 0.2, aLf: 0.5, aLo: 1.2, aLe: 0.5, lLf: 0.9, lLk: 1.3, lRf: -0.2, lRk: 0.7 });
const B_LAND = bp({ y: -0.32, twist: 0.3, lean: 0.7, hP: -0.55, aRf: 0.2, aRo: 0.9, aRe: 0.2, aLf: 0.4, aLo: 0.9, aLe: 0.6, lLf: 1.35, lLo: 0.3, lLk: 2.1, lRf: 0.6, lRo: 0.35, lRk: 2.0 });
const B_SKID = bp({ y: -0.22, lean: -0.45, hP: 0.3, flip: -0.12, aRf: 0.6, aRo: 1.3, aRe: 0.1, aLf: 1.2, aLo: 0.9, aLe: 0.3, lLf: 1.3, lLk: 0.2, lRf: -0.15, lRk: 1.6 });
// The run is built from a reference frame posed on his model (left knee driven high in front, right leg stretched out
// behind, chest almost level, head up, sword trailing): these are his pose controls fitted to that frame. The cycle
// swings between it and its mirror. Values here already include the lean (no bp()).
// dash: one huge lunge, chest almost to the floor, the lead knee deep, sword swept back behind him
const B_DASH = { ...bp({ y: -0.33, flip: 0.5, lean: 1.4, hP: -1.3, aRf: -1.3, aRo: 0.45, aRe: 0.05, aLf: 0.55, aLo: 0.25, aLe: 0.55, lLf: 1.9, lLk: 1.2, lRf: 0.1, lRk: 2.2 }), hL: 1 };
const B_RUN = BR({ y: -0.31, flip: 0.5, lean: 1.4, hP: -1.3, aRf: -1.15, aRo: 0.45, aRe: 0.05, aLf: 0.55, aLo: 0.25, aLe: 0.55 });
// the sprint: pitched far forward and low, long gliding strides, the blade streaming out behind, head kept level
function marthRun(out, ph, amp) {
  Object.assign(out, B_RUN);
  const sn = Math.sin(ph), c = Math.cos(ph), kick = x => Math.pow(Math.max(0, x), 1.1);
  out.lLf = 1.0 + 0.9 * amp * sn; out.lRf = 1.0 - 0.9 * amp * sn;
  out.lLk = 1.2 + 1.3 * amp * kick(Math.cos(ph + 0.9)); out.lRk = 1.2 + 1.3 * amp * kick(-Math.cos(ph + 0.9));
  out.aLf += 0.25 * sn; out.aRf -= 0.08 * sn; out.aRo += 0.06 * c;
  out.tY = 0.12 * amp * sn; out.twist = -0.05 * amp * sn; out.roll = 0.03 * sn;
  out.y += 0.27 * Math.abs(c) * amp;
  out.aRf += out.lean; out.hL = 1;
}
function marthWalk(out, ph) {   // a measured, upright officer's stride, sword held low and steady
  Object.assign(out, BR({ y: -0.04, lean: 0.06, hP: 0.02, aRf: 0.45, aRo: 0.25, aRe: 0.3, aLf: -0.35, aLo: 0.3, aLe: 1.1 }));
  const sn = Math.sin(ph), c = Math.cos(ph);
  out.lLf += 0.55 * sn; out.lRf -= 0.55 * sn;
  out.lLk += 0.9 * Math.max(0, Math.cos(ph + 0.8)); out.lRk += 0.9 * Math.max(0, -Math.cos(ph + 0.8));
  out.aRf -= 0.1 * sn; out.tY = 0.12 * sn; out.roll = 0.03 * sn;
  out.y -= 0.03 * Math.abs(c);
  out.aRf += out.lean;
}
LOOKS.marth = { b: 0.4, ab: 0.75, pk: 0.9, stand: B_STAND, crouch: B_CROUCH, squat: B_SQUAT, rise: B_RISE, fall: B_FALL, land: B_LAND, skid: B_SKID,
  dash: (o, f) => f < 5 ? Object.assign(o, B_DASH) : marthRun(o, FT.phase * 0.9, 0.95),
  run: o => marthRun(o, FT.phase * 0.9, 1), walk: o => marthWalk(o, FT.phase * 0.9),
  idle: o => {   // still and composed: slow breathing, the sword tip drifting in small circles
    Object.assign(o, B_STAND);
    const t = FT.t * 0.05, sn = Math.sin(t);
    o.y += 0.012 * sn; o.lLk += 0.05 * sn; o.lRk += 0.05 * sn; o.lean += 0.02 * sn;
    o.aRf += 0.06 * Math.sin(t * 1.3); o.aRo += 0.06 * Math.cos(t * 1.3); o.aLe += 0.05 * sn; o.hP += 0.02 * Math.sin(t * 0.7);
  } };

// Marth: a stern English commander and fencer with long reach, quick aerials and a long wavedash
export const MARTH_FA = {
  walkMax: 0.1, walkAccel: 0.016, dashInit: 0.2, dashMax: 0.22, dashFrames: 12, runMax: 0.2, runAccel: 0.02, wdSpeed: 0.245,
  friction: 0.012, jumpSquat: 4, fullHop: 0.38, shortHop: 0.22, jumpH: 0.06, jumpHMax: 0.2, djump: 0.34, djumpH: 0.1,
  gravity: 0.022, terminal: 0.33, fastFall: 0.46, airAccel: 0.007, airMax: 0.1, airFriction: 0.004, maxJumps: 2, landLag: 4,
};
// ---------- Moves from the frame data (marth-frames.js; see fighter/framedata.js) ----------
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 10 };
const A = n => FT.grounded ? n : n + 'Air';
export const MARTH_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 3, 27] }), jab2: fromFD('jab2'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m'), utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash' }), usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Neutral: Guard Breaker. Draw back and charge while special is held: let go early for the quick thrust, hold
  // through the whole charge for the full one
  nspecial: fromFD('nspecial_start', { ...sp, then: () => 'nspecialLoop' }), nspecialLoop: fromFD('nspecial_loop', { ...sp, then: () => 'nspecialEndFull' }),
  nspecialEnd: fromFD('nspecial_end', sp), nspecialEndFull: fromFD('nspecial_end_full', sp),
  nspecialAir: fromFD('nspecial_start_air', { ...asp, then: () => 'nspecialLoopAir' }), nspecialLoopAir: fromFD('nspecial_loop_air', { ...asp, then: () => 'nspecialEndFullAir' }),
  nspecialEndAir: fromFD('nspecial_end_air', asp), nspecialEndFullAir: fromFD('nspecial_end_full_air', asp),
  // Side: Flourish. Press special again to chain up to four slashes; the 2nd to 4th go up (hold up), down (hold
  // down / C) or straight
  sspecial: fromFD('sspecial_1', sp), sspecialAir: fromFD('sspecial_1_air', asp),
  // Up: Rising Cut, a leaping slash (its clip carries him up); helpless after
  uspecial: fromFD('uspecial', { ...sp, helpless: true, landLag: 20 }), uspecialAir: fromFD('uspecial_air', { ...asp, helpless: true, landLag: 20 }),
  // Down: Riposte, a parry stance; anything that comes at him in the window gets a counter slash
  dspecial: fromFD('dspecial', sp), dspecialHit: fromFD('dspecial_hit', sp),
  dspecialAir: fromFD('dspecial_air', asp), dspecialHitAir: fromFD('dspecial_hit_air', asp),
};
const M = MARTH_MOVES;
// Guard Breaker: charging sparks at the sword; letting go of special before the charge is full gives the quick thrust
M.nspecialLoop.tick = M.nspecialLoopAir.tick = f => {
  if (f % 3 === 0) { jointWorld('fistR', v1); chargeSparksAt(v1.x, v1.y, v1.z, 2); }
  if (f >= 2 && !held('spec')) { startMove(A('nspecialEnd')); return true; }
  if (!FT.grounded) { FT.vel.y = Math.max(FT.vel.y - 0.005, -0.06); FT.vel.x *= 0.95; FT.vel.z *= 0.95; return true; }
  return false;
};
M.nspecialAir.tick = () => { FT.vel.y = Math.max(FT.vel.y * 0.8, -0.03); return false; };
M.nspecialEndFull.onHit = M.nspecialEndFullAir.onHit = () => { jointWorld('fistR', v1); spawnRing(v1, 1.3); };
// Flourish chain: each slash opens a window to press special for the next; the next one's direction is read as it starts
const dir = () => held('upMod') || held('up') ? 'U' : held('downMod') || held('crouch') ? 'D' : 'NS';
const hitStart = m => m.hb.length ? m.hb[0].f[0] : 6;
for (const s of ['', '_air']) {
  const sfx = s ? 'Air' : '';
  const s2 = { [`sspecial2${sfx}`]: { pick: () => `sspecial_2_${dir() === 'U' ? 'U' : 'NSD'}${s}` } };
  const s3 = { [`sspecial3${sfx}`]: { pick: () => `sspecial_3_${dir()}${s}` } };
  const s4 = { [`sspecial4${sfx}`]: { pick: () => `sspecial_4_${dir()}${s}` } };
  Object.assign(M, s2, s3, s4);
  const o = s ? asp : sp;
  for (const v of ['2_U', '2_NSD', '3_U', '3_NS', '3_D', '4_U', '4_NS', '4_D']) M[`sspecial_${v}${s}`] = fromFD(`sspecial_${v}${s}`, o);
  const chain = (m, next) => { m.nextSpec = [next, hitStart(m), m.total - 2]; };
  chain(M[s ? 'sspecialAir' : 'sspecial'], `sspecial2${sfx}`);
  for (const v of ['2_U', '2_NSD']) chain(M[`sspecial_${v}${s}`], `sspecial3${sfx}`);
  for (const v of ['3_U', '3_NS', '3_D']) chain(M[`sspecial_${v}${s}`], `sspecial4${sfx}`);
}
M.sspecialAir.tick = f => { if (f === 1) FT.vel.y = Math.max(FT.vel.y, 0.09); return false; };   // a little lift on the first air slash
// Riposte: offline the stance watches the dummy; against fighters the hit that lands on him in the window triggers it
function riposte() { say('Riposte!'); spawnRing(v1.copy(FT.pos).setY(FT.pos.y + 0.9), 1.0); sfxZap(); startMove(A('dspecialHit')); }
function riposteTick(f) {
  if (FT.grounded) friction(0.03); else { FT.vel.y = Math.max(FT.vel.y - 0.006, -0.05); FT.vel.x *= 0.9; FT.vel.z *= 0.9; }
  if (f >= 5 && f <= 28 && !DM.held) {
    const dx = DM.pos.x - FT.pos.x, dz = DM.pos.z - FT.pos.z, d = Math.hypot(dx, dz), toward = -(DM.vel.x * dx + DM.vel.z * dz) / Math.max(d, 0.01);
    if (d < 1.7 && Math.abs(DM.pos.y - FT.pos.y) < 1.6 && toward > 0.04) { faceTarget(); riposte(); return true; }
  }
  return true;
}
M.dspecial.tick = M.dspecialAir.tick = riposteTick;
for (const m of [M.dspecial, M.dspecialAir]) { m.counter = [5, 28]; m.onCounter = riposte; }
// Throws (grabbed with his free left hand): released on the frame the hand whips through
Object.assign(MARTH_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistL' }), bthrow: fromFD('bthrow', { grip: 'fistL' }),
  uthrow: fromFD('uthrow', { grip: 'fistL' }), dthrow: fromFD('dthrow', { grip: 'fistL', slam: true }),
}));
// Release frames: each throw script's release command (PlMs.dat; ftcmd's "Reverse Direction", index 0: ftAction_800718A4
// sets the throw flag and the throw code lets go). grabs.js lets go before a move's last frame, so at most total - 1
for (const [n, f] of Object.entries({ fthrow: 14, bthrow: 7, uthrow: 12, dthrow: 14 })) M[n].throw.f = Math.min(f, M[n].total - 1);
// ---------- Arena: the Shield's parry (left click with his Shield out; arena.js actions) ----------
// On his Counter motion: 3 frames of startup (a white flash, his Counter sound as the window opens), then it catches
// anything for 28 frames (frames 4-31, as long as Mario's Cape's reflect window, 6-33): projectiles and bullets go back
// at the shooter (arenaReflect), melee hits do nothing (takeHit.js: m.parry). He runs at full speed through it (arenaMob,
// mobK 1). A catch puts his sword back in hand and he can cancel straight into anything (arenaIasa turns to 1); left
// alone it ends PARRY.free frames later. A whiff: the rest of the Counter motion (frames 32-58) plays slowed over
// PARRY.lag frames while he crawls (mobK PARRY.crawl), with no attacking, dodging or shielding out of any of it
// (arenaIasa 999). 4 s cooldown.
export const PARRY = { cd: 240, win: 31, lag: 61, free: 20, crawl: 0.12 };
const keepF = n => () => { const f = FT.f; startMove(n); FT.f = f; };
M.parry = fromFD('dspecial', sp); M.parryAir = fromFD('dspecial_air', asp);
M.parryLag = fromFD('dspecial', sp); M.parryLagAir = fromFD('dspecial_air', asp);
for (const m of [M.parry, M.parryAir]) m.total = PARRY.win;   // (past the window: the lag move takes over)
for (const m of [M.parryLag, M.parryLagAir]) {
  const end = FD.dspecial.totalFrames - 1;   // (58; the air motion is as long)
  m.total = PARRY.lag; m.ev = []; m.arenaIasa = 999; m.arenaMob = true; m.mobK = PARRY.crawl;
  m.tick = f => { if (f === 1) { FT.vel.x *= PARRY.crawl; FT.vel.z *= PARRY.crawl; } return false; };   // (the slow-down is at once)
  Object.defineProperty(m, 'clipHold', { get: () => PARRY.win + (end - PARRY.win) * Math.min(1, (FT.f - 1) / PARRY.lag) });   // the motion's end, slowed
}
function parryHit() {
  FT.parried = FT.f; FT.wpn = 0; FT.autoG = false;   // the sword, in hand
  say('Parry!'); spawnRing(v1.copy(FT.pos).setY(FT.pos.y + 0.9), 1.2); sfxZap();
}
const parryEnd = () => { if (FT.grounded) setState('idle'); else { setState('air'); FT.airAnim = 'fall'; FT.airF = 99; } };
for (const m of [M.parry, M.parryAir]) {
  m.counter = [4, PARRY.win]; m.reflect = true; m.parry = true; m.onCounter = parryHit; m.cd = PARRY.cd;
  m.arenaMob = true; m.mobK = 1;
  Object.defineProperty(m, 'arenaIasa', { get: () => FT.parried ? 1 : 999 });
  m.tick = f => {
    if (f === 1) FT.lcFlash = 3;            // the start-up flash (frames 1-3)
    if (f === 4) charSfx('190097', 0.6);    // his Counter sound (Melee plays it as the stance's window opens)
    if (FT.parried && f > FT.parried + PARRY.free) { parryEnd(); return true; }
    return false;                           // (arena: he runs on, mobK 1; in the air, normal drift and fall)
  };
}
M.parry.then = () => FT.parried ? null : 'parryLag';
M.parryAir.then = () => FT.parried ? null : FT.grounded ? 'parryLag' : 'parryLagAir';
M.parry.offEdge = keepF('parryAir'); M.parryAir.onLand = keepF('parry');
M.parryLag.offEdge = keepF('parryLagAir'); M.parryLagAir.onLand = keepF('parryLag');
nameMoves(MARTH_MOVES);
export const MARTH_ROOTV = { uspecial: 'apply', uspecial_air: 'apply' };

