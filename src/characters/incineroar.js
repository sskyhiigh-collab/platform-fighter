// Incineroar, ported straight from Smash Ultimate (tools/ultimate-rip: the model, motions, game scripts, params and
// sounds of the user's own dump; Ultimate name gaogaen). Frame data: incineroar-frames.js (u_acmd.py + gen-data.py), raw
// Ultimate values. Specials follow his Ultimate status scripts (OpenSmash's decompile, fighters/gaogaen/status) with the
// values of his vl.prc (param_special_*), in Ultimate units (U(): an Ultimate unit is ~Melee's MU, as for Little Mac):
//   Darkest Lariat: the spin carries him with the stick (0.075 a frame to 0.5; brake 0.01); in the air it starts with
//     0.4 up and falls at 0.06 to 1.1. Body intangible on frames 5-6 (the script).
//   Alolan Whip: the run-in (the motion's travel x1.3), the catch on 20-37. Caught, he swings them out at frame 60
//     (THROW_ROPE): the arena has no ropes, so they fly out at 1.6 a frame for 30 frames (Ultimate's no-rope speed and
//     cancel frame) and rebound at 2.8 (the rope's return speed), as off an unseen rope. Coming back: inside 24 units with
//     A or B held -> the Lariat (20 %); a press before they got there -> the Shoulder (12 %); no press until they reach 6
//     units -> the failure (4 %). All three carry his heavy armor (hits under 12 %). The swing ends at frame 180.
//   Cross Chop: the rise is the motion's (rootV), heavy armor on 4-15; the turn (brake 0.12, fall 0.01 to 0.3); the dive
//     at 302 degrees, 4.7 a frame (from the air 307, 5.3). Landing: the bound (its landing hits), 35 frames' lag. A hit in
//     the dive pops him up (1.46) into a special fall.
//   Revenge: the stance on frames 29-47 (STANCE_START / _END) counters any hit (it takes x0.4 of it outside the arena)
//     into the counter strike, intangible 1-14. Countering powers his next hit: x(1.5 + 0.075 per % countered), at most
//     x3 (rate_max); lost after 60 s, on taking 36 % or on the next hit landing. The rate formula is from vl.prc's
//     names, as the buff itself lives in the game's main program (FighterSpecializer_Gaogaen), not in the decompile.
// Follow-throughs: jab 3, dash attack and the smashes switch to their _hit motion at IS_FOLLOW_THROUGH when they landed.
import { S } from '../state.js';
import { IN, held, took } from '../core/input.js';
import { FT, fwdX, fwdZ, setState, say } from '../fighter/state.js';
import { RIGS } from '../fighter/rig.js';
import { grabSet, seize, freeHeld, GRIP } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { MU } from '../fighter/melee.js';
import { fromFD as buildMove, nameMoves, pummelFD, ultGroups } from '../fighter/framedata.js';
import { DM } from '../fighter/dummy.js';
import { INCINEROAR_FD as FD } from './incineroar-frames.js';

// Ultimate's skeleton, as Little Mac's (hips: Rot, where the clips' travel is)
RIGS.incineroar = { hips: 'Rot', spine: ['Bust'], torso: 'Bust', head: 'Head', shL: 'ShoulderL', elL: 'ArmL', fistL: 'HandL', shR: 'ShoulderR', elR: 'ArmR', fistR: 'HandR', hipL: 'LegL', knL: 'KneeL', footL: 'FootL', toeL: 'ToeL', hipR: 'LegR', knR: 'KneeR', footR: 'FootR', toeR: 'ToeR' };
export const INCINEROAR_FA = { walkAccel: 0.1 * MU, runAccel: 0.1 * MU, wdSpeed: 0.18, jumpH: 1.0 * MU, jumpHMax: 1.0 * MU, djumpH: 0.9 * MU, maxJumps: 2 };

const U = v => v * MU;
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true };
// vl.prc param_special_n / _s / _hi / _lw
const N = { stickAccel: 0.075, maxX: 0.5, brake: 0.01, airY: 0.4, airAccelY: 0.06, airMaxY: 1.1, airMaxX: 0.5 };
const SS = { outSpeed: 1.6, outFrames: 30, backSpeed: 2.8, lariatFar: 24, lariatNear: 10, failNear: 6, armor: 12, endF: 180, ropeF: 60, startMul: 1.3 };
const HI = { turnBrake: 0.12, turnAccel: 0.01, turnMaxY: 0.3, fallDeg: 302, fallSp: 4.7, airFallDeg: 307, airFallSp: 5.3, landing: 35, endY: 1.46, armor: 12 };
const LW = { dmgMul: 0.4, base: 1.5, perPct: 0.075, max: 3.0, time: 3600, cancelPct: 36 };

// ---------- helpers ----------
const fwd = () => FT.vel.x * fwdX() + FT.vel.z * fwdZ();
const setFwd = v => { FT.vel.x = fwdX() * v; FT.vel.z = fwdZ() * v; };
const grav = (a, max) => { FT.vel.y = Math.max(FT.vel.y - (a == null ? S.FA.gravity : U(a)), -(max == null ? S.FA.terminal : U(max))); };
const fall = () => { setState('air'); FT.airAnim = 'fall'; FT.airF = 99; };
const keep = n => () => { const f = FT.f, c = FT.charge; startMove(n); FT.f = f; FT.charge = c; };
const takeOff = () => { if (FT.grounded) { FT.grounded = false; FT.pos.y += 0.02; } };
const btn = () => held('spec') || held('attack') || held('ab2') || held('specDown') || held('specUp');
// armor windows from the script's no-reaction commands (u_acmd 'armor' events: [f, 'armor', mode, value]; 'normal' ends it)
const armorEv = (n, pct) => { const w = []; let on = null; for (const e of FD[n].ev || []) if (e[1] === 'armor') { if (e[2] !== 'normal') on = e[0]; else if (on != null) { w.push([on, e[0] - 1]); on = null; } } if (on != null) w.push([on, 999]); return f => w.some(([a, b]) => f >= a && f <= b) ? pct : 0; };
const flagAt = (n, s) => ((FD[n].ev || []).find(e => e[1] === 'uflag' && e[2].endsWith(s)) || [null])[0];

export const INCINEROAR_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 7, 24] }), jab2: fromFD('jab2', { next: ['jab3', 7, 30] }), jab3: fromFD('jab3'), jab3Hit: fromFD('jab3_hit'),
  dashattack: fromFD('dashattack'), dashattackHit: fromFD('dashattack_hit'),
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_m', 'ftilt_l'] }), ftilt_h: fromFD('ftilt_h'), ftilt_m: fromFD('ftilt_m'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash', angled: ['fsmash_h', 'fsmash_m', 'fsmash_l'] }),
  fsmash_h: fromFD('fsmash_h', { chargeKey: 'smash' }), fsmash_m: fromFD('fsmash_m', { chargeKey: 'smash' }), fsmash_l: fromFD('fsmash_l', { chargeKey: 'smash' }), fsmashHit: fromFD('fsmash_hit'),
  usmash: fromFD('usmash', { chargeKey: 'usmash' }), usmashHit: fromFD('usmash_hit'), dsmash: fromFD('dsmash', { chargeKey: 'smash' }), dsmashHit: fromFD('dsmash_hit'),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Darkest Lariat
  nspecial: fromFD('nspecial', sp), nspecialAir: fromFD('nspecial_air', asp),
  // Alolan Whip: the run-in, the swing, its three endings, the miss
  sspecial: fromFD('sspecial', sp), sspecialAir: fromFD('sspecial_air', asp),
  sspecialThrow: fromFD('sspecial_throw', { ...sp, grip: 'fistR' }), sspecialThrowAir: fromFD('sspecial_throw_air', { ...asp, grip: 'fistR' }),
  sspecialLariat: fromFD('sspecial_lariat', { ...sp, grip: 'fistR' }), sspecialLariatAir: fromFD('sspecial_lariat_air', { ...asp, grip: 'fistR' }),
  sspecialShoulder: fromFD('sspecial_shoulder', { ...sp, grip: 'fistR' }), sspecialShoulderAir: fromFD('sspecial_shoulder_air', { ...asp, grip: 'fistR' }),
  sspecialFailure: fromFD('sspecial_failure', { ...sp, grip: 'fistR' }), sspecialFailureAir: fromFD('sspecial_failure_air', { ...asp, grip: 'fistR' }),
  sspecialEnd: fromFD('sspecial_end', sp), sspecialEndAir: fromFD('sspecial_end_air', asp),
  // Cross Chop: the rise, the turn, the dive, the landing (bound), the pop-up after a hit
  uspecial: fromFD('uspecial', sp), uspecialAir: fromFD('uspecial_air', asp),
  uspecialTurn: fromFD('uspecial_turn', asp), uspecialFall: fromFD('uspecial_fall', asp),
  uspecialBound: fromFD('uspecial_bound', sp), uspecialEnd: fromFD('uspecial_end', { ...asp, helpless: true, helpLag: HI.landing }),
  // Revenge: the stance and the counter strike (and their turned versions)
  dspecial: fromFD('dspecial_start', sp), dspecialAir: fromFD('dspecial_start_air', asp),
  dspecialHit: fromFD('dspecial', sp), dspecialHitAir: fromFD('dspecial_air', asp),
};
const M = INCINEROAR_MOVES;
const swap = (g, a) => { M[g].offEdge = keep(a); M[a].onLand = () => { keep(g)(); FT.vel.y = 0; }; };

// ---------- follow-throughs (the _hit motions) ----------
for (const [n, h, clip] of [['jab3', 'jab3Hit', 'jab3'], ['dashattack', 'dashattackHit', 'dashattack'], ['fsmash_h', 'fsmashHit', 'fsmash_h'], ['fsmash_m', 'fsmashHit', 'fsmash_m'], ['fsmash_l', 'fsmashHit', 'fsmash_l'], ['usmash', 'usmashHit', 'usmash'], ['dsmash', 'dsmashHit', 'dsmash']]) {
  const at = flagAt(clip, 'IS_FOLLOW_THROUGH'); if (at == null) continue;
  const prev = M[n].tick;
  M[n].tick = (f, rm) => { if (f === at && FT.hit.size) { startMove(h); return true; } return prev ? prev(f, rm) : false; };
}
M.dashattackHit.offEdge = fall;

// ---------- Revenge's power-up (CHARS heldTick, each frame) ----------
export function incinTick() {
  if (FT.dead) { FT.icRev = 0; FT.dmgMul = 1; FT.icPct = null; return; }
  if (FT.icRev > 1) {
    FT.icRevT = (FT.icRevT || 0) - 1;
    if (FT.icPct != null && FT.pct - FT.icPct >= LW.cancelPct) FT.icRevT = 0;
    if (FT.icRevT <= 0) { FT.icRev = 0; say('Revenge lost'); }
  }
  const strike = FT.move === M.dspecialHit || FT.move === M.dspecialHitAir;   // (the counter strike itself isn't powered)
  FT.dmgMul = FT.icRev > 1 && !strike ? FT.icRev : 1;
  if (FT.icRev > 1 && !strike && FT.hit.size && (FT.state === 'attack' || FT.state === 'aerial')) { FT.icUsed = FT.move; }
  else if (FT.icUsed && FT.move !== FT.icUsed) { FT.icUsed = null; FT.icRev = 0; FT.dmgMul = 1; }   // spent once the powered move ends
}

// ---------- Darkest Lariat ----------
M.nspecialAir.pick = () => { FT.vel.y = U(N.airY); return 'nspecialAir'; };
for (const n of ['nspecial', 'nspecialAir']) {
  const isAir = n === 'nspecialAir';
  M[n].tick = () => {
    const ax = IN.mag > 0.2 ? IN.x : 0, az = IN.mag > 0.2 ? IN.z : 0, max = U(isAir ? N.airMaxX : N.maxX);
    FT.vel.x += ax * U(N.stickAccel); FT.vel.z += az * U(N.stickAccel);
    const h = Math.hypot(FT.vel.x, FT.vel.z);
    if (h > max) { FT.vel.x *= max / h; FT.vel.z *= max / h; }
    if (!ax && !az && h > 0) { const k = Math.max(0, h - U(N.brake)) / h; FT.vel.x *= k; FT.vel.z *= k; }
    if (!FT.grounded) grav(N.airAccelY, N.airMaxY);
    return true;
  };
  M[n].noRoot = true;
}
swap('nspecial', 'nspecialAir');

// ---------- Alolan Whip ----------
// the caught one, thrown out and back: FT.icW = { t: frames since the swing, d: their distance ahead (units), back }
const ahead = (d, y = 0.0) => { const g = { x: FT.pos.x + fwdX() * U(d), y: FT.pos.y + y, z: FT.pos.z + fwdZ() * U(d) }; return g; };
for (const n of ['sspecial', 'sspecialAir']) {
  M[n].onGrab = T => { seize(T); FT.icW = { t: 0, d: 8, back: false, early: false }; startMove(FT.grounded ? 'sspecialThrow' : 'sspecialThrowAir'); };
  M[n].tick = (f, rm) => { if (!FT.grounded) grav(0.06, 1.5); return !!(rm & 1); };
}
M.sspecial.offEdge = keep('sspecialAir');
const whip = () => FT.icW || (FT.icW = { t: 0, d: 8, back: false, early: false });
// the swing: held at the hand until the rope frame, then out and back on its own path
function swingAt(gp) {
  const W = whip();
  if (FT.f < SS.ropeF) return false;
  gp.set(FT.pos.x + fwdX() * U(W.d), FT.pos.y, FT.pos.z + fwdZ() * U(W.d));
  return true;
}
for (const n of ['sspecialThrow', 'sspecialThrowAir']) {
  M[n].armor = () => SS.armor;
  M[n].gpAt = gp => { if (!swingAt(gp)) { const v = ahead(6, 0.2); gp.set(v.x, v.y, v.z); } };
  M[n].tick = f => {
    const W = whip(); FT.vel.x *= 0.8; FT.vel.z *= 0.8; if (!FT.grounded) grav(0.01, 0.05);
    if (f < SS.ropeF) return true;
    W.t++;
    if (!W.back) { W.d += SS.outSpeed; if (W.t >= SS.outFrames) W.back = true; return true; }
    W.d -= SS.backSpeed;
    const T = GRIP.P || (DM.held ? DM : null);
    if (!T) { startMove(FT.grounded ? 'sspecialEnd' : 'sspecialEndAir'); return true; }
    if (W.d <= SS.lariatFar && W.d > SS.failNear && !W.early && btn() && W.d >= SS.lariatNear - 4) { startMove(FT.grounded ? 'sspecialLariat' : 'sspecialLariatAir'); return true; }
    if (W.d > SS.lariatFar && btn()) W.early = true;   // pressed before they were close: the Shoulder
    if (W.d <= SS.lariatFar && W.early) { startMove(FT.grounded ? 'sspecialShoulder' : 'sspecialShoulderAir'); return true; }
    if (W.d <= SS.failNear) { startMove(FT.grounded ? 'sspecialFailure' : 'sspecialFailureAir'); return true; }
    if (W.t + SS.ropeF >= SS.endF) { freeHeld(fwdX(), fwdZ()); startMove(FT.grounded ? 'sspecialEnd' : 'sspecialEndAir'); }
    return true;
  };
  M[n].then = () => { freeHeld(fwdX(), fwdZ()); return FT.grounded ? 'sspecialEnd' : 'sspecialEndAir'; };
}
// the endings: the caught one keeps coming in and is let go on the hit's first frame, so the hit lands as a hit
for (const [n, clip] of [['sspecialLariat', 'sspecial_lariat'], ['sspecialLariatAir', 'sspecial_lariat_air'], ['sspecialShoulder', 'sspecial_shoulder'], ['sspecialShoulderAir', 'sspecial_shoulder_air'], ['sspecialFailure', 'sspecial_failure'], ['sspecialFailureAir', 'sspecial_failure_air']]) {
  const hit0 = (FD[clip].hitFrames[0] || { start: 1 }).start;
  M[n].armor = armorEv(clip, SS.armor);
  M[n].gpAt = gp => { const W = whip(); W.d = Math.max(4, W.d - SS.backSpeed); gp.set(FT.pos.x + fwdX() * U(W.d), FT.pos.y, FT.pos.z + fwdZ() * U(W.d)); };
  M[n].tick = f => {
    if (f >= hit0 - 1 && (GRIP.P || DM.held)) { FT.hit.clear(); freeHeld(fwdX(), fwdZ()); }
    FT.vel.x *= 0.85; FT.vel.z *= 0.85; if (!FT.grounded) grav(0.01, 0.05);
    return true;
  };
  M[n].onHurt = () => { if (GRIP.P || DM.held) freeHeld(fwdX(), fwdZ()); };
}
for (const n of ['sspecialThrow', 'sspecialThrowAir']) M[n].onHurt = () => { if (GRIP.P || DM.held) freeHeld(fwdX(), fwdZ()); };
M.sspecialEnd.offEdge = fall;

// ---------- Cross Chop ----------
const hiArmor = armorEv('uspecial', HI.armor);
const hiStart = () => { if (IN.mag > 0.3 && (IN.x * fwdX() + IN.z * fwdZ()) < -0.3) FT.yaw += Math.PI; };   // special_hi_lr_stick_x
M.uspecial.pick = () => { hiStart(); FT.vel.x *= 0.3; FT.vel.z *= 0.3; FT.icAirStart = false; return 'uspecial'; };
M.uspecialAir.pick = () => { hiStart(); FT.vel.x *= 0.8; FT.vel.z *= 0.8; FT.vel.y *= 0.3; FT.icAirStart = true; return 'uspecialAir'; };
for (const n of ['uspecial', 'uspecialAir']) {
  M[n].armor = hiArmor;
  M[n].tick = (f, rm) => { if (f >= 9 && FT.vel.y > 0) takeOff(); if (!(rm & 2) && !FT.grounded) FT.vel.y = Math.max(FT.vel.y, 0); return true; };
  M[n].then = () => { takeOff(); return 'uspecialTurn'; };
  M[n].onLand = () => {};
}
M.uspecialTurn.tick = () => { const v = fwd(); setFwd(Math.sign(v) * Math.max(0, Math.abs(v) - U(HI.turnBrake))); FT.vel.y = Math.max(Math.min(FT.vel.y, U(HI.turnMaxY)) - U(HI.turnAccel), -U(HI.turnMaxY)); return true; };
M.uspecialTurn.then = () => 'uspecialFall';
M.uspecialTurn.onLand = () => { setState('land'); FT.lag = HI.landing; FT.landClip = 'uspecial_end'; FT.landFit = false; };
M.uspecialFall.tick = () => {
  const deg = FT.icAirStart ? HI.airFallDeg : HI.fallDeg, sp = U(FT.icAirStart ? HI.airFallSp : HI.fallSp), a = deg * Math.PI / 180;
  setFwd(Math.cos(a) * sp * 0.35); FT.vel.y = Math.sin(a) * sp;   // (the dive's sideways reach held to a third: a 3D arena gives no edge to aim it at)
  return true;
};
M.uspecialFall.then = () => 'uspecialFall';
M.uspecialFall.onHit = () => { FT.icHit = true; };
M.uspecialFall.onLand = () => { FT.vel.set(0, 0, 0); startMove('uspecialBound'); };   // (the bound's 39 frames stand in for the 35 frames' landing)
M.uspecialFall.mobK = 0.3;
// a hit in the dive: Ultimate pops him up (special_air_hi_end, target speed 1.46) into a special fall
const fallTick = M.uspecialFall.tick;
M.uspecialFall.tick = f => { if (FT.icHit) { FT.icHit = false; startMove('uspecialEnd'); FT.vel.y = U(HI.endY); setFwd(fwd() * 0.3); return true; } return fallTick(f); };
M.uspecialEnd.tick = () => { grav(); return true; };
M.uspecialBound.tick = () => { FT.vel.x *= 0.8; FT.vel.z *= 0.8; return false; };
M.uspecialBound.offEdge = fall;

// ---------- Revenge ----------
const stance = n => { const s = flagAt(n, 'STANCE_START'), e = flagAt(n, 'STANCE_END'); return [s ?? 6, (e ?? 28) - 1]; };
M.dspecial.counter = stance('dspecial_start'); M.dspecialAir.counter = stance('dspecial_start_air');
M.dspecialAir.pick = () => { FT.vel.y *= 0.7; FT.vel.x *= 0.6; FT.vel.z *= 0.6; return 'dspecialAir'; };
const counter = hit => {
  const dmg = hit && hit.dmg || 0;
  if (!S.arena) FT.pct += dmg * LW.dmgMul;   // the stance takes the hit at x0.4, without flinching
  const r = Math.min(LW.max, Math.max(FT.icRev || 0, LW.base + LW.perPct * dmg));
  FT.icRev = r; FT.icRevT = LW.time; FT.icPct = FT.pct; FT.icUsed = null;
  say('Revenge x' + r.toFixed(2));
  startMove(FT.grounded ? 'dspecialHit' : 'dspecialHitAir');
};
for (const n of ['dspecial', 'dspecialAir']) M[n].onCounter = counter;
M.dspecialAir.tick = () => { grav(0.02, 1.0); return true; };
M.dspecialHitAir.tick = () => { grav(0.02, 1.0); return true; };
swap('dspecial', 'dspecialAir'); swap('dspecialHit', 'dspecialHitAir');

Object.assign(INCINEROAR_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
for (const n of ['fthrow', 'bthrow', 'uthrow', 'dthrow']) if (M[n].throw) M[n].throw.f = Math.min(FD[n].throwRelease || M[n].total, M[n].total - 1);
nameMoves(INCINEROAR_MOVES);
ultGroups(INCINEROAR_MOVES);   // (Ultimate's hit records: framedata.js)
// the motion carries him (Ultimate's Trans, folded into Rot): Alolan Whip's run-in, Cross Chop's rise
export const INCINEROAR_ROOTV = { sspecial: 'apply', sspecial_air: 'apply', uspecial: 'apply', uspecial_air: 'apply' };

// ---------- Sounds ----------
// u_sounds.py keys the table by clip; each move takes its clip's sounds (moves here are named for what they do)
export function ultMoveSounds(t, moves) {
  const src = t.moves, out = { ...src };
  for (const [n, m] of Object.entries(moves)) if (m && m.clip && src[m.clip] && n !== m.clip) out[n] = src[m.clip].map(e => [...e]);
  return { ...t, moves: out };
}
