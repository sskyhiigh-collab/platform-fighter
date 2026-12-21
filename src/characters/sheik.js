// Sheik (character index 10, skin10): ripped from the user's Melee files (PlSkNr.dat and costumes, PlSkAJ.dat /
// GmRstMSk.dat motions; tools/melee-rip mrip.py and fd_data.py, see HANDOFF.md). Her rig is Melee's own (joint_NN = the
// JObj index, as the frame data's bones). Data: sheik-frames.js / sheik-attrs.js (tools/gen-data.py).
// Specials follow Melee's code (decomp ft/kinds/ftSeak) and PlSk.dat:
//   Needle Storm: charging stores a needle every loop (17 frames), up to 6. Special throws them, shield keeps them. In the
//     air she throws what she has (or one), angled 45 degrees down. Needles are PlSk.dat article 0 (projectiles.js kind 7):
//     3 each, slashing, 4 units a frame.
//   Chain: the whip goes out on frame 22 of the start with the script's 4 hits (5, angle 80) along the chain, dangles while
//     special is held, and whips back as it ends. Approximation: Melee's chain is a 20-segment physics chain whose hits
//     ride its links; here it is a straight chain (the tether's look) with the hits spread along it.
//   Vanish: ported from ftseakspecialhi.c (see its section below).
//   Transform: Zelda isn't in the game, so it plays her transform motion and she stays Sheik.
import { worldFx } from '../fighter/efspawn.js';
import { S } from '../state.js';
import { IN, held, took } from '../core/input.js';
import { FT, friction, fwdX, fwdZ, setState } from '../fighter/state.js';
import { RIGS, jointWorld } from '../fighter/rig.js';
import * as THREE from 'three';
import { grabSet } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { MU } from '../fighter/melee.js';
import { arenaAimDir } from '../arena/arena.js';
import { addHits, fromFD as buildMove, hit, nameMoves, pummelFD } from '../fighter/framedata.js';
import { fireItemShot } from '../fighter/projectiles.js';
import { cmdVar } from '../fighter/events.js';
import { charSfx } from '../fighter/sounds.js';
import { SHEIK_FD as FD } from './sheik-frames.js';

// PlCo.dat's parts table for kind 7: HipN 4, BustN 17, HeadN 35; arms 20 / 22 / 23 and 40 / 42 / 43; legs 6-10, 12-16
RIGS.sheik = { hips: 'joint_02', spine: ['joint_17'], torso: 'joint_17', head: 'joint_35', shL: 'joint_20', elL: 'joint_22', fistL: 'joint_23', shR: 'joint_40', elR: 'joint_42', fistR: 'joint_43', hipL: 'joint_06', knL: 'joint_07', footL: 'joint_09', toeL: 'joint_10', hipR: 'joint_12', knR: 'joint_13', footR: 'joint_15', toeR: 'joint_16' };
// PlSk.dat common attributes: walk accel +0x4, jump h +0x3C, max +0x48, air jump h multiplier +0x54
export const SHEIK_FA = { walkAccel: 0.1 * MU, runAccel: 0.06 * MU, wdSpeed: 0.215, jumpH: 0.8 * MU, jumpHMax: 1.4 * MU, djumpH: 1.0 * MU, maxJumps: 2 };

const U = v => v * MU;
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 10 };
export const SHEIK_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 3, 18] }), jab2: fromFD('jab2', { rapid: 9 }),
  rapidA: fromFD('rapidjabs_start', { loop: 'rapidLoop', loopEnd: 'rapidEnd' }),
  rapidLoop: fromFD('rapidjabs_loop', { loop: 'rapidLoop', loopEnd: 'rapidEnd' }), rapidEnd: fromFD('rapidjabs_end'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m'), utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash' }), usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Needle Storm
  nspecial: fromFD('nspecial_start', sp), nspecialLoop: fromFD('nspecial_loop', sp), nspecialCancel: fromFD('nspecial_cancel', sp), nspecialEnd: fromFD('nspecial_end', sp),
  nspecialAir: fromFD('nspecial_start_air', asp), nspecialLoopAir: fromFD('nspecial_loop_air', asp), nspecialCancelAir: fromFD('nspecial_cancel_air', asp), nspecialEndAir: fromFD('nspecial_end_air', asp),
  // Chain
  sspecial: fromFD('sspecial_start', sp), sspecialHold: fromFD('sspecial', sp), sspecialEnd: fromFD('sspecial_end', sp),
  sspecialAir: fromFD('sspecial_start_air', asp), sspecialHoldAir: fromFD('sspecial_air', asp), sspecialEndAir: fromFD('sspecial_end_air', asp),
  // Vanish
  uspecial: fromFD('uspecial_start', sp), uspecialAir: fromFD('uspecial_start_air', asp),
  uspecialGo: fromFD('uspecial', { ...sp, clip: 'uspecial' }), uspecialGoAir: fromFD('uspecial_air', { ...asp, helpless: true, landLag: 30 }),
  // Transform (no Zelda: the motion only)
  dspecial: fromFD('dspecial', sp), dspecialAir: fromFD('dspecial_air', asp),
};
const M = SHEIK_MOVES;
const keep = n => () => { const f = FT.f; startMove(n); FT.f = f; };

// ---------- Needle Storm ---------- (decomp ft/kinds/ftSeak/ftseakspecialn.c; FT.skN = fp->u.sk.x0, needles stored 0-6)
// Start: a stored count of 0 becomes 1; when the motion ends, Loop. Loop: sound 270134 as each cycle starts (not once
// full); each wrap stores one more, capped at 6 (colour anim 86 then). Letting go of B: End, which throws one needle on
// its frames 3, 6, ... 18 while any are stored; shield: Cancel, keeping them. Each needle (item NeedleThrow) leaves from
// the body: on the ground 0x0 = 8 units ahead, 0x4 = 8 up + a random step of -1..1 (by 0.25); in the air 0x8 = 7 ahead,
// 0xC = 6 up + twice that step. Ground physics: friction; air: gravity and air friction, no drift. Landing from the air
// End or Cancel is a normal landing (the air End also drops the needles); off an edge both fall. Hurt: the needles drop.
const NEEDLES = 6, _o = new THREE.Vector3(), _d = new THREE.Vector3();
const airPhys = () => { FT.vel.y = Math.max(FT.vel.y - S.FA.gravity, -S.FA.terminal); friction(S.FA.airFriction); return true; };
function shootNeedle() {
  if (!(FT.skN > 0)) return;
  const r = (Math.floor(Math.random() * 9) - 4) * 0.25, g = FT.grounded, fx = U(g ? 8 : 7), fy = U(g ? 8 + r : 6 + 2 * r);
  _o.set(FT.pos.x + fwdX() * fx, FT.pos.y + fy, FT.pos.z + fwdZ() * fx);
  if (!(S.arena && arenaAimDir(_o, _d))) { const dn = g ? 0 : -0.7071, h = Math.sqrt(1 - dn * dn); _d.set(fwdX() * h, dn, fwdZ() * h); }
  fireItemShot(7, _o, _d.normalize(), 0);
  worldFx(0x503, _o);   // shootNeedles: 1283 where the needle starts
  FT.skN--; charSfx('270140');
}
for (const s of ['', 'Air']) {
  const st = M['nspecial' + s], lp = M['nspecialLoop' + s], en = M['nspecialEnd' + s], ca = M['nspecialCancel' + s];
  for (const m of [st, lp, en, ca]) m.onHurt = () => { FT.skN = 0; };
  st.tick = f => { if (f === 1) { if (!FT.skN) FT.skN = 1; FT.skFull = 0; FT.skW = 0; } return s ? airPhys() : false; };
  st.then = () => 'nspecialLoop' + s;
  lp.tick = f => {   // (the move restarts each 17-frame cycle: FT.skW marks the cycles after the first)
    if (f === 1 && FT.skW) { FT.skN = (FT.skN || 0) + 1; if (FT.skN > NEEDLES) { FT.skN = NEEDLES; FT.lcFlash = 8; FT.skFull = 1; } }   // (the flash stands in for colour anim 86)
    if (f === 1) { FT.skW = 1; if (!FT.skFull) charSfx('270134'); else FT.skFull = 0; }   // a full wrap skips the sound once
    if (!held('spec')) { startMove('nspecialEnd' + s); return true; }
    if (took('shield')) { startMove('nspecialCancel' + s); return true; }   // keeps the needles
    return s ? airPhys() : false;
  };
  lp.then = () => 'nspecialLoop' + s;
  en.tick = f => { if (f % 3 === 0 && f <= 18) shootNeedle(); return s ? airPhys() : false; };
  ca.tick = () => s ? airPhys() : false;
  if (s) { en.acFrom = ca.acFrom = 1; en.onLand = () => { FT.skN = 0; return false; }; }   // (false: then the normal landing; it used to leave her in the air End on the ground, falling forever)
}
M.nspecial.offEdge = keep('nspecialAir'); M.nspecialAir.onLand = keep('nspecial');
M.nspecialLoop.offEdge = keep('nspecialLoopAir'); M.nspecialLoopAir.onLand = keep('nspecialLoop');
M.nspecialEnd.offEdge = () => { FT.skN = 0; setState('air'); };

// ---------- Chain ---------- (decomp ft/kinds/ftSeak/ftseakspecials.c, PlSk.dat 0x14-0x28)
// Start counts its frames: on 0x1C = 22 the chain (item SeakChain) leaves her left hand and its hitboxes stay live for
// 0x18 = 16 frames; past 0x20 = 32 it becomes Loop (the 24-frame start motion holds its last frame). In the air the start
// keeps vy = 0 until her script's flag 0, then falls (air friction, no drift). Loop: once B is let go and its count passes
// 0x14 = 10, End. End: the chain draws back on 0x24 = 18 and is gone on 0x28 = 28; then Wait / Fall (not helpless).
// (Being hurt ends the move, and the chain with it.) (Not ported: the chain item's own link physics, which swing it with the stick and set the
// loop motion's frame from its angle; the chain here is the drawn whip and the 4 script hitboxes spread along it.)
const SKC = { loopMin: 10, live: 16, spawn: 22, start: 32, back: 18, gone: 28 };
const CHAIN = { chain: 0x8d939c, claw: 0x5a5f68, r: 0.016 };
const chainLen = 40 * MU;   // its reach (about Melee's: 20 links, hanging as a whip)
const chainHits = [0.25, 0.5, 0.75, 1].map(k => hit(1, 0, 9, k * 40, 3, 5, 80, 35, 30, 'normal', 30));
for (const s of ['', 'Air']) {
  const st = M['sspecial' + s], lp = M['sspecialHold' + s], en = M['sspecialEnd' + s], o = s ? '' : 'Air';
  st.hb = []; lp.hb = []; en.hb = [];
  st.total = st.iasa = SKC.start + 1; lp.total = lp.iasa = 1e9; en.total = en.iasa = 39;
  st.hook = { from: SKC.spawn - 4, out: SKC.spawn, hold: 1e9, back: 1e9 + 1, max: chainLen, look: CHAIN, noGrab: true };
  lp.hook = { from: 0, out: 0, hold: 1e9, back: 1e9 + 1, max: chainLen * 0.6, look: CHAIN, noGrab: true };
  en.hook = { from: 0, out: 0, hold: SKC.back, back: SKC.gone, max: chainLen * 0.6, look: CHAIN, noGrab: true };
  addHits(st, [{ start: SKC.spawn, end: SKC.start, hitboxes: chainHits }]);   // the 16 live frames: 22-32 here,
  addHits(lp, [{ start: 1, end: SKC.spawn + SKC.live - SKC.start - 2, hitboxes: chainHits }]);   // and 1-4 of the loop
  lp.clipHold = 4;   // (Melee sets the loop's frame from the chain's angle: 0.0556 * angle + 4)
  st.tick = s ? () => { if (!cmdVar(0)) { FT.vel.y = 0; friction(S.FA.airFriction); return true; } FT.vel.y = Math.max(FT.vel.y - S.FA.gravity, -S.FA.terminal); friction(S.FA.airFriction); return true; } : () => false;
  st.then = () => 'sspecialHold' + s;
  lp.tick = f => {
    if (f === 1) FT.skRel = 0;
    if (!held('spec') && !held('specSide')) FT.skRel = 1;
    if (f > SKC.loopMin && FT.skRel) { startMove('sspecialEnd' + s); return true; }
    if (!s) return false;
    FT.vel.y = Math.max(FT.vel.y - S.FA.gravity, -S.FA.terminal); friction(S.FA.airFriction); return true;
  };
  en.tick = () => {
    if (!s) return false;
    FT.vel.y = Math.max(FT.vel.y - S.FA.gravity, -S.FA.terminal); friction(S.FA.airFriction); return true;
  };
  for (const m of [st, lp, en]) { const t = m === st ? 'sspecial' : m === lp ? 'sspecialHold' : 'sspecialEnd';
    if (s) m.onLand = keep(t); else m.offEdge = keep(t + 'Air'); }
}

// ---------- Vanish ---------- (decomp ft/kinds/ftSeak/ftseakspecialhi.c, PlSk.dat special attributes 0x30-0x5C)
// Start (uspecial_start): the Deku-nut blast at her hips (article 1) on frame 18, where her script also makes her
// intangible; in the air she falls slowly (0x30 gravity, 0x34 terminal). When it ends she vanishes (fp->invisible,
// intangible, the start motion held) and travels 0x38 = 20 frames at (0x44 * stick + 0x48) units a frame in the stick's
// direction (straight up with the stick inside 0x40), or along the ground if it points into the floor. Then she
// reappears (uspecial / uspecial_air: their scripts flicker her in) carrying 0x54 = 0.3 of that speed; in the air the
// speed bleeds off (vy -= vy / 10) until her script sets flag 0, then she falls and drifts (0x4C * air speed), helpless
// after, landing lag 0x5C = 30. Her air jumps are used up.
const VAN = { g: 0.19, term: 0.25, frames: 20, dead: 0.5, mul: 1.0, add: 1.0, drift: 0.6, keep: 0.3, lag: 30 };
for (const n of ['uspecial', 'uspecialAir']) addHits(M[n], [{ start: 18, end: 19, hitboxes: [hit(1, 0, 6, 0, 10.2, 12, 90, 80, 60, 'fire', 34)] }]);
for (const s of ['', 'Air']) {
  M['uspecial' + s].tick = () => {
    if (FT.grounded) { friction(S.FA.friction); return true; }
    FT.vel.y = Math.max(FT.vel.y - U(VAN.g), -U(VAN.term)); return true;
  };
  M['uspecial' + s].then = () => 'uspecialTravel';
}
M.uspecialTravel = { ...fromFD('uspecial_start', { ...asp }), clip: 'uspecial_start', total: VAN.frames, iasa: VAN.frames, hb: [], ev: null,
  hide: () => true, then: () => FT.grounded ? 'uspecialGo' : 'uspecialGoAir' };
M.uspecialTravel.tick = f => {
  if (f === 1) {
    let mag = Math.min(1, IN.mag || 0), up = 0, th;
    if (S.arena) { FT.yaw = IN.ay; mag = 1; th = Math.max(-0.3, Math.min(Math.PI / 2, (IN.ap || 0) + 0.5)); up = 1; }
    else if (mag >= VAN.dead) { FT.yaw = IN.ang; th = Math.atan2(IN.y || 0, mag); up = 1; }
    if (!up) { mag = 1; th = Math.PI / 2; }
    const sp = U(VAN.mul * mag + VAN.add), ground = FT.grounded && th <= 0;
    if (!ground) FT.grounded = false;
    FT.sk = { x: fwdX() * Math.cos(th) * sp, y: ground ? 0 : Math.sin(th) * sp, z: fwdZ() * Math.cos(th) * sp };
    FT.jumps = 0;
  }
  FT.inv = Math.max(FT.inv || 0, 1);   // (intangible while she travels: ftColl_8007B62C(gobj, 2))
  const v = FT.sk || { x: 0, y: U(2), z: 0 }; FT.vel.set(v.x, v.y, v.z);
  return true;
};
M.uspecialTravel.onLand = () => { if (FT.sk) FT.sk.y = 0; };   // (landing mid-travel: she carries on along the ground, ftSk_SpecialHi_801137C8)
const reappear = () => { const v = FT.sk || { x: 0, y: 0, z: 0 }; FT.vel.set(v.x * VAN.keep, v.y * VAN.keep, v.z * VAN.keep); };
M.uspecialGoAir.tick = f => {
  if (f === 1) reappear();
  if (!cmdVar(0)) { FT.vel.y -= FT.vel.y / 10; FT.vel.x *= 0.95; FT.vel.z *= 0.95; return true; }
  const max = S.FA.airMax ? S.FA.airMax * VAN.drift : Infinity, h = Math.hypot(FT.vel.x, FT.vel.z);
  if (h > max) { FT.vel.x *= max / h; FT.vel.z *= max / h; }
  return false;
};
M.uspecialGoAir.landLag = VAN.lag;
M.uspecialGo.tick = f => { if (f === 1) { reappear(); FT.vel.y = 0; } friction(S.FA.friction); return true; };

// ---------- Transform ----------
M.dspecial.tick = () => { friction(S.FA.friction); return true; };

Object.assign(SHEIK_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
// Release frames: each throw script's release command (PlSk.dat; ftcmd's "Reverse Direction", index 0: ftAction_800718A4
// sets the throw flag and the throw code lets go). grabs.js lets go before a move's last frame, so at most total - 1
for (const [n, f] of Object.entries({ fthrow: 24, bthrow: 20, uthrow: 23, dthrow: 36 })) M[n].throw.f = Math.min(f, M[n].total - 1);
nameMoves(SHEIK_MOVES);
export const SHEIK_ROOTV = {};
