// Little Mac, ported straight from Smash Ultimate (tools/ultimate-rip: the model, motions, game scripts, params and
// sounds of the user's own dump). Frame data: littlemac-ult-frames.js (u_acmd.py + gen-data.py); his five aerials keep
// the user's own build's strength and timing (uspec.json "custom"). Specials follow his Ultimate status scripts
// (OpenSmash's decompile, fighters/littlemac/status) with the values of his vl.prc (param_special_*), in Ultimate units
// (an Ultimate unit at his size is ~0.114 m, Melee's MU: U() converts both):
//   Straight Lunge: the old port's script (the user's exception: it was hand-fixed for this game), on Ultimate's clips,
//     hitboxes, sounds and armor (8 % heavy armor while charging, 14 % on the max lunge): see its section.
//   K.O. Uppercut: in place of the neutral special when the K.O. meter is full; super armor frames 8-9; the motion
//     carries him, no gravity until frame 39; ends in a normal fall.
//   Jolt Haymaker: the leap (1.7 / air 1.6 forward, 1.4 / 1.5 up, brake 0.015); B or A from frame 7 throws the swing
//     early. Landing in the leap past its 15th frame: special landing 30; in the swing: its own landing (at least 20).
//     Ends in a normal fall; side special is locked until he lands.
//   Rising Uppercut: the common super jump punch: the motion carries him to frame 28, then gravity 0.08; special fall
//     (drift x0.6, landing 30). The stick turns him at the start.
//   Slip Counter: frames 5-27; the counter punch does 1.5x the hit (its own 10 when that's under 10, at most 50).
// K.O. meter: 1.0 per % taken, 0.3 per % dealt, to 100. Lost when he's KO'd, or sent tumbling after holding it 240 frames.
import { S } from '../state.js';
import { IN, held, took } from '../core/input.js';
import { FT, fwdX, fwdZ, setState, say, WD_SLIDE_T } from '../fighter/state.js';
import { charSfx } from '../fighter/sounds.js';
import { sfxStop } from '../core/audio.js';
import { RIGS } from '../fighter/rig.js';
import { grabSet } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { MU } from '../fighter/melee.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { FIGHTERS, ACTIVE } from '../fighter/context.js';
import { DM } from '../fighter/dummy.js';
import { LITTLEMAC_ULT_FD as FD } from './littlemac-ult-frames.js';

// Ultimate's skeleton (its own bone names: rig.js indexes them in the skin's order). hips: Rot, not Hip: the clips'
// travel is in Rot (Trans folded into it, u_anims.py), and clips.js takes root motion from the hips bone; Hip sits at
// zero offset under it, so the two share a place at rest, and Hip's own sway still plays
RIGS['littlemac-ult'] = { hips: 'Rot', spine: ['Bust'], torso: 'Bust', head: 'Head', shL: 'ShoulderL', elL: 'ArmL', fistL: 'HandL', shR: 'ShoulderR', elR: 'ArmR', fistR: 'HandR', hipL: 'LegL', knL: 'KneeL', footL: 'FootL', toeL: 'ToeL', hipR: 'LegR', knR: 'KneeR', footR: 'FootR', toeR: 'ToeR' };
export const LITTLEMAC_ULT_FA = { walkAccel: 0.1 * MU, runAccel: 0.1 * MU, wdSpeed: 0.2, jumpH: 1.0 * MU, jumpHMax: 1.0 * MU, djumpH: 0.9 * MU, maxJumps: 2 };

const U = v => v * MU;
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true };
// vl.prc param_special_n / _s / _hi / _lw (the ones the status scripts read)
const N = { xSpeed: 1.9, xBrake: 0.1, airXSpeed: 1.5, airXBrake: 0.04, speedMul: 2.3, maxSpeed: 3.4, maxBrake: 0.018, airMaxSpeed: 3.0, airMaxBrake: 0.06,
  chargeMax: 120, activeStart: 30, checkDash: 23, cancel: 40, contMul: 0.85, airContMul: 0.3, chargeArmor: 8, maxArmor: 14, landKeep: 4,
  koTaken: 1.0, koDealt: 0.3, koMax: 100, koKeep: 240, koGravity: 39 };
const SS = { xSpeed: 1.7, ySpeed: 1.4, airXSpeed: 1.6, airYSpeed: 1.5, brake: 0.015, gravMul: 1.0, endLanding: 30, blowLanding: 20, noLand: 15, shiftMin: 7 };
const HI = { lrStick: 0.25, fallMul: 0.6, airAccelY: 0.08, landing: 30, airStartXMul: 0.66, trans: 28 };
const LW = { mul: 1.5, max: 50, limit: 10, startMulX: 0.5, startAirBrake: 0.0025, accelY: 0.04, maxY: 1.2, feint: 1.5, airFeint: 1.0,
  counterSpeed: 4.5, counterBrake: 0.07, airCounterSpeed: 3.9, airCounterBrake: 0.007, endMul: 0.2, airEndMul: 0.3, afterBrake: 0.035, afterAccelY: 0.055, afterMaxY: 1.4 };

// ---------- helpers ----------
const dmgSet = { chargeMax: 1, chargeMul: 1 };   // a hit's damage set through the move's charge scaling: FT.charge = dmg / base - 1
const setDmg = (m, dmg) => { const b = m.hb.length ? m.hb[0].dmg : dmg; FT.charge = b > 0 ? dmg / b - 1 : 0; };
const fwd = () => FT.vel.x * fwdX() + FT.vel.z * fwdZ();
const setFwd = v => { FT.vel.x = fwdX() * v; FT.vel.z = fwdZ() * v; };
const brake = b => { const v = fwd(); setFwd(Math.sign(v) * Math.max(0, Math.abs(v) - U(b))); };   // the STOP energy's brake
const grav = (a, max) => { FT.vel.y = Math.max(FT.vel.y - (a == null ? S.FA.gravity : U(a)), -(max == null ? S.FA.terminal : U(max))); };
const fall = () => { setState('air'); FT.airAnim = 'fall'; FT.airF = 99; };
const keep = n => () => { const f = FT.f, c = FT.charge; startMove(n); FT.f = f; FT.charge = c; };
const takeOff = () => { if (FT.grounded) { FT.grounded = false; FT.pos.y += 0.02; } };
// armor windows from the script's no-reaction commands (u_acmd 'armor' events: 'always' on, 'normal' off)
const armorEv = n => { const w = []; let on = null; for (const e of FD[n].ev || []) if (e[1] === 'armor') { if (e[2] !== 'normal') on = e[0]; else if (on != null) { w.push([on, e[0] - 1]); on = null; } } return f => w.some(([a, b]) => f >= a && f <= b) ? Infinity : 0; };

export const LITTLEMAC_ULT_MOVES = {
  // ENABLE_COMBO from frame 4 / 5 to the jab's first actionable frame
  jab1: fromFD('jab1', { next: ['jab2', 4, 17] }), jab2: fromFD('jab2', { next: ['jab3', 5, 31] }), jab3: fromFD('jab3'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_m', 'ftilt_l'] }), ftilt_h: fromFD('ftilt_h'), ftilt_m: fromFD('ftilt_m'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash', angled: ['fsmash_h', 'fsmash_m', 'fsmash_l'] }),
  fsmash_h: fromFD('fsmash_h', { chargeKey: 'smash' }), fsmash_m: fromFD('fsmash_m', { chargeKey: 'smash' }), fsmash_l: fromFD('fsmash_l', { chargeKey: 'smash' }),
  usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Straight Lunge (the old port's script): the charge, the lunge, the max lunge and its end
  nspecial: fromFD('nspecial_start', sp), nspecialAir: fromFD('nspecial_start_air', asp),
  nspecialLunge: fromFD('nspecial', { ...sp, ...dmgSet }), nspecialLungeAir: fromFD('nspecial_air', { ...asp, ...dmgSet, landLag: 20 }),
  nspecialMax: fromFD('nspecial_max', sp), nspecialMaxAir: fromFD('nspecial_max_air', { ...asp, landLag: 20 }),
  nspecialMaxEnd: fromFD('nspecial_max_end', sp), nspecialMaxEndAir: fromFD('nspecial_max_end_air', { ...asp, landLag: 20 }),
  // K.O. Uppercut
  nspecialKo: fromFD('nspecial_ko', sp), nspecialKoAir: fromFD('nspecial_ko_air', asp),
  // Jolt Haymaker: the leap, the swing, the swing's landing
  sspecial: fromFD('sspecial_start', asp), sspecialAir: fromFD('sspecial_start_air', asp),
  sspecialBlow: fromFD('sspecial', asp), sspecialEnd: fromFD('sspecial_end', sp),
  // Rising Uppercut: the wind-up, the rise
  uspecial: fromFD('uspecial_start', sp), uspecialAir: fromFD('uspecial_start_air', asp),
  uspecialRise: fromFD('uspecial', { ...asp, helpless: true, helpLag: HI.landing }),
  // Slip Counter and its counter punch
  dspecial: fromFD('dspecial', sp), dspecialAir: fromFD('dspecial_air', asp),
  dspecialHit: fromFD('dspecial_hit', { ...sp, ...dmgSet }), dspecialHitAir: fromFD('dspecial_hit_air', { ...asp, ...dmgSet }),
};
const M = LITTLEMAC_ULT_MOVES;
const swap = (g, a) => { M[g].offEdge = keep(a); M[a].onLand = () => { keep(g)(); FT.vel.y = 0; }; };

// ---------- K.O. meter (CHARS heldTick, each frame) ----------
export function macUltTick() {
  if (FT.dead) { FT.lmKO = 0; FT.lmFull = 0; FT.lmSelf = 0; return; }
  const was = (FT.lmKO || 0) >= N.koMax;
  let m = FT.lmKO || 0;
  if (FT.lmSelf != null && FT.pct > FT.lmSelf) m += (FT.pct - FT.lmSelf) * N.koTaken;
  FT.lmSelf = FT.pct;
  const last = FT.lmOth || (FT.lmOth = {});
  for (const C of FIGHTERS) {
    if (C === ACTIVE || !C.ft) continue;
    const p = C.ft.pct || 0, k = 's' + C.slot;
    if (last[k] != null && p > last[k] && (!S.arena || C.ft.lastBy === ACTIVE.slot)) m += (p - last[k]) * N.koDealt;
    last[k] = p;
  }
  if (!S.arena) { if (last.dm != null && DM.pct > last.dm) m += (DM.pct - last.dm) * N.koDealt; last.dm = DM.pct; }
  FT.lmKO = Math.min(N.koMax, m);
  if (FT.lmKO >= N.koMax) {
    FT.lmFull = (FT.lmFull || 0) + 1;
    if (!was) say('K.O. Punch ready!');
    if (FT.lmFull > N.koKeep && FT.state === 'hitstun' && FT.tumble) { FT.lmKO = 0; FT.lmFull = 0; say('K.O. Punch lost'); }   // held past 4 s, then sent tumbling
  } else FT.lmFull = 0;
}

// ---------- Straight Lunge: the old port's script (littlemac.js, hand-fixed for this game; the user's call) ----------
// The mod's MacAttr: hold B to charge (at 90 frames it lets go by itself), let go after 4 to punch; shield cancels it;
// a hard tap back (the last one wins) turns him round as it comes out. The lunge: full speed from its 2nd frame for 12
// (1.6 -> 3.0 by the charge, air 1.0 -> 2.2 and no fall), then x0.85; full charge: 3.75 (air 2.2), eased in over 3
// frames. Arena (the user's tweaks): x1.5 (full x1.6), the ground punch glides (x0.96) into the wavedash slide, and
// off an edge it's a plain fall that keeps its speed. On top: Ultimate's clips, hitboxes (each window's POWER_MIN ..
// POWER_MAX by the charge), sounds and charge armor (8 %, 14 % on the max lunge)
const MA = { nChargeMax: 90, nVelMin: 1.6, nVelMax: 3.0, nFullVel: 3.75, nAirVelMin: 1.0, nAirVelMax: 2.2, nLungeFrames: 12, nAirLanding: 20, nFullArenaK: 1.6, nArenaK: 1.5 };
const lerp = (a, b, t) => a + (b - a) * t;
const specHeld = () => held('spec') || held('specDown') || held('specUp');
const ko = () => (FT.lmKO || 0) >= N.koMax;
const koGo = n => { FT.lmKO = 0; FT.lmFull = 0; return n; };   // (special_n2's end: the meter empties)
// the charge's sounds (Ultimate's charge-up on channel 1, its voice on 2) stop when the punch comes out or he cancels
const stopCharge = (voice) => { const sl = FT.sndSlot; if (sl) { sfxStop(sl[1]); if (voice) sfxStop(sl[2]); } };
M.nspecial.pick = () => { if (ko()) return koGo('nspecialKo'); FT.lmC = 0; FT.lmRev = 0; return 'nspecial'; };
M.nspecialAir.pick = () => { if (ko()) return koGo('nspecialKoAir'); FT.lmC = 0; FT.lmRev = 0; FT.vel.y *= 0.5; return 'nspecialAir'; };
for (const n of ['nspecial', 'nspecialAir']) {
  const isAir = n === 'nspecialAir';
  M[n].armor = () => N.chargeArmor;
  M[n].tick = () => {
    FT.lmC = (FT.lmC || 0) + 1;
    const sx = IN.mag > 0.05 ? IN.x * fwdX() + IN.z * fwdZ() : 0;
    if (sx < -0.6) FT.lmRev = 1; else if (sx > 0.6) FT.lmRev = 0;
    if (held('shield') || held('block')) { stopCharge(true); if (FT.grounded) { setState('shield'); FT.shieldStick = false; } else fall(); return true; }
    if (!specHeld() && FT.lmC > 4 || FT.lmC >= MA.nChargeMax) {
      stopCharge(false);
      if (FT.lmRev) FT.yaw += Math.PI;
      const c = Math.min(1, FT.lmC / MA.nChargeMax), full = c >= 1;
      FT.lmCh = c;
      startMove((full ? 'nspecialMax' : 'nspecialLunge') + (FT.grounded ? '' : 'Air'));
      if (!full) charSfx('se_littlemac_special_N02_' + (c < 0.5 ? 's' : 'm'));   // (Ultimate's whoosh: light or heavy by the charge)
      return true;
    }
    if (!isAir) return false;
    FT.vel.y = Math.max(FT.vel.y - S.FA.gravity * 0.5, -S.FA.terminal * 0.5); FT.vel.x *= 0.95; FT.vel.z *= 0.95;   // hovers while charging
    return true;
  };
  M[n].then = () => n;   // (the charge motion loops until he lets go)
}
M.nspecial.offEdge = () => { const c = FT.lmC, r = FT.lmRev; keep('nspecialAir')(); FT.lmC = c; FT.lmRev = r; };
M.nspecialAir.onLand = () => { const c = FT.lmC, r = FT.lmRev; keep('nspecial')(); FT.lmC = c; FT.lmRev = r; FT.vel.y = 0; };
// damage: each hit window's POWER_MIN .. POWER_MAX (the script's set_float pairs), by the charge
const powers = n => (FD[n].ev || []).filter(e => e[1] === 'uset' && /POWER_M(IN|AX)$/.test(e[2])).reduce((a, e) => { const w = a[a.length - 1]; if (/MIN$/.test(e[2])) a.push({ f: e[0], min: e[3] }); else if (w) w.max = e[3]; return a; }, []);
const power = (P, f) => { const w = P.filter(p => p.f <= f).pop(); if (w) FT.charge = (w.max - w.min) * (FT.lmCh || 0) / w.min; };
const PG = powers('nspecial'), PA = powers('nspecial_air');
M.nspecialLunge.tick = f => {   // N_Phys
  power(PG, f);
  const g = f - 1, v = U(lerp(MA.nVelMin, MA.nVelMax, FT.lmCh || 0)) * (S.arena ? MA.nArenaK : 1);
  if (g >= 2 && g < 2 + MA.nLungeFrames) setFwd(v); else glide(g);
  return true;
};
M.nspecialMax.tick = f => fullLunge(f, MA.nFullVel, false);
M.nspecialLungeAir.tick = f => {   // NAir_Phys: no fall while it lunges
  power(PA, f);
  const g = f - 1;
  if (g >= 2 && g < 2 + MA.nLungeFrames) { setFwd(U(lerp(MA.nAirVelMin, MA.nAirVelMax, FT.lmCh || 0))); FT.vel.y = 0; return true; }
  FT.vel.x *= 0.92; FT.vel.z *= 0.92; return false;
};
M.nspecialMaxAir.tick = f => fullLunge(f, MA.nAirVelMax, true);
// the full-charge punch, smoothed (the user's request, like Fox's / Falcon's side specials): eases up to speed over 3
// frames, holds the mod's 12, then glides out; the air one holds its height while it travels, then falls
const ss = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
function fullLunge(f, vel, isAir) {
  const g = f - 1, v = U(vel) * (S.arena ? MA.nFullArenaK : 1), end = 4 + MA.nLungeFrames;
  if (g < 2) return isAir ? false : true;
  if (g < end) { const k = g < 4 ? ss((g - 1) / 3) : 1; setFwd(v * k); if (isAir) FT.vel.y = 0; return true; }
  if (isAir) { FT.vel.x *= 0.92; FT.vel.z *= 0.92; return false; }
  glide(g); return true;
}
// Arena: after the push the ground punch glides (x0.96 a frame, not the mod's x0.85 stop) and hands what's left to the
// wavedash slide once the move ends (FT.slideT), so he skids on with the punch's energy
function glide(g) {
  if (!S.arena) { FT.vel.x *= 0.85; FT.vel.z *= 0.85; return; }
  FT.vel.x *= 0.96; FT.vel.z *= 0.96;
  if (g >= 2) { FT.slideT = WD_SLIDE_T; FT.slideHold = IN.mag > 0.25; }
}
// Ultimate's max lunge has its own end motion: the glide goes on through it
M.nspecialMax.then = () => 'nspecialMaxEnd'; M.nspecialMaxAir.then = () => 'nspecialMaxEndAir';
M.nspecialMaxEnd.tick = f => { glide(f + 20); return true; };
M.nspecialMaxEndAir.tick = () => { FT.vel.x *= 0.92; FT.vel.z *= 0.92; return false; };
M.nspecialMaxEndAir.onLand = () => { keep('nspecialMaxEnd')(); FT.vel.y = 0; };
// off an edge the ground lunge becomes a plain fall that keeps all its speed (arena; elsewhere the mod's N_Coll: it goes
// on in the air lunge)
const slideOff = () => { if (S.arena) fall(); else keep(FT.moveName + 'Air')(); };
M.nspecialLunge.offEdge = slideOff; M.nspecialMax.offEdge = slideOff; M.nspecialMaxEnd.offEdge = fall;
// (the lunges move by their code alone: the clips' own travel would overwrite the speed every frame)
for (const n of ['nspecialLunge', 'nspecialMax', 'nspecialLungeAir', 'nspecialMaxAir', 'nspecialMaxEnd', 'nspecialMaxEndAir']) M[n].noRoot = true;
M.nspecialKo.offEdge = keep('nspecialKoAir');
M.nspecialKoAir.onLand = () => { const f = FT.f, v = fwd(); startMove('nspecialKo'); FT.f = f; FT.vel.y = 0; setFwd(v); };
// K.O. Uppercut: super armor from the script (frames 8-9); the motion carries him (rootV); in the air no gravity until 39
for (const n of ['nspecialKo', 'nspecialKoAir']) {
  M[n].armor = armorEv(n === 'nspecialKo' ? 'nspecial_ko' : 'nspecial_ko_air');
  M[n].tick = (f, rm) => { if (!FT.grounded) { if (f >= N.koGravity) grav(); else if (!(rm & 2)) FT.vel.y = 0; } return true; };
}

// ---------- Jolt Haymaker ----------
M.sspecial.pick = () => { FT.sideUsed = true; FT.lmSS = 0; FT.lmShift = false; takeOff(); setFwd(U(SS.xSpeed)); FT.vel.y = U(SS.ySpeed); return 'sspecial'; };
M.sspecialAir.pick = () => { FT.sideUsed = true; FT.lmSS = 0; FT.lmShift = false; setFwd(U(SS.airXSpeed)); FT.vel.y = U(SS.airYSpeed); return 'sspecialAir'; };
const ssPhys = () => { FT.lmSS = (FT.lmSS || 0) + 1; brake(SS.brake); grav(S.FA.gravity / MU * SS.gravMul); return true; };
for (const n of ['sspecial', 'sspecialAir']) {
  M[n].tick = f => {
    if (took('spec') || took('ab2') || took('attack')) FT.lmShift = true;   // IS_BLOW_SHIFT
    if (FT.lmShift && f - 1 >= SS.shiftMin) { startMove('sspecialBlow'); return true; }
    return ssPhys();
  };
  M[n].then = () => 'sspecialBlow';
  M[n].onLand = () => { if (FT.lmSS > SS.noLand) { setState('land'); FT.lag = SS.endLanding; FT.landClip = 'land'; FT.landFit = false; } else FT.vel.y = Math.max(FT.vel.y, 0); };
}
M.sspecialBlow.tick = () => ssPhys();
M.sspecialBlow.onLand = () => { if (FT.lmSS <= SS.noLand) { FT.vel.y = Math.max(FT.vel.y, 0); return; } const f = FT.f; startMove('sspecialEnd'); FT.f = Math.max(0, f - 10); FT.lmLand = 0; FT.vel.y = 0; };
M.sspecialEnd.tick = () => { FT.lmLand = (FT.lmLand || 0) + 1; return false; };   // (ground friction)
M.sspecialEnd.offEdge = fall;
// (the swing's motion ending in the air: a normal fall; FT.sideUsed keeps the side special locked until he lands)

// ---------- Rising Uppercut ----------
const hiStart = () => { if (IN.mag > 0.05 && (IN.x * fwdX() + IN.z * fwdZ()) < -HI.lrStick) FT.yaw += Math.PI; };   // the stick past 0.25 back turns him
M.uspecial.pick = () => { hiStart(); FT.vel.set(0, 0, 0); return 'uspecial'; };
M.uspecialAir.pick = () => { hiStart(); FT.vel.x *= HI.airStartXMul; FT.vel.z *= HI.airStartXMul; FT.vel.y = 0; return 'uspecialAir'; };
M.uspecial.then = M.uspecialAir.then = () => { takeOff(); FT.vel.y = Math.max(FT.vel.y, 0.001); return 'uspecialRise'; };
M.uspecialAir.tick = () => { FT.vel.y = 0; return true; };
M.uspecialRise.tick = (f, rm) => {
  if (f <= HI.trans) { if (!(rm & 1)) { FT.vel.x *= 0.9; FT.vel.z *= 0.9; } if (f < 6) FT.vel.y = Math.max(FT.vel.y, 0.001); return true; }   // MOVE_TRANS: the motion carries him
  grav(HI.airAccelY); return true;
};
M.uspecialRise.mobK = HI.fallMul;
M.uspecialRise.onLand = () => { if (FT.f <= HI.trans) return; setState('land'); FT.lag = HI.landing; FT.landClip = 'land'; FT.landFit = false; };

// ---------- Slip Counter ----------
M.dspecialAir.pick = () => { setFwd(fwd() * LW.startMulX); return 'dspecialAir'; };
const counterHit = hit => {
  let p = (hit && hit.dmg || 0) * LW.mul; if (p < LW.limit) p = 0;   // under 10: the punch's own damage
  const isAir = !FT.grounded; startMove(isAir ? 'dspecialHitAir' : 'dspecialHit');
  if (p > 0) setDmg(FT.move, Math.min(LW.max, p));
  setFwd(-U(isAir ? LW.airFeint : LW.feint)); FT.vel.y = 0;   // the slip: back first
};
const win = n => { const e = (FD[n].ev || []).filter(x => x[1] === 'uflag' && /LW_FLAG_SHIELD$/.test(x[2])); return [e[0][0], e[1][0] - 1]; };
M.dspecial.counter = win('dspecial'); M.dspecialAir.counter = win('dspecial_air');
for (const n of ['dspecial', 'dspecialAir']) M[n].onCounter = counterHit;
M.dspecialAir.tick = () => { brake(LW.startAirBrake); grav(LW.accelY, LW.maxY); return true; };
for (const n of ['dspecialHit', 'dspecialHitAir']) {
  const isAir = n === 'dspecialHitAir', ev = FD[isAir ? 'dspecial_hit_air' : 'dspecial_hit'].ev || [];
  const at = s => (ev.find(e => e[1] === 'uflag' && e[2].endsWith(s)) || [99])[0];
  const go = at('COUNTER_ATTACK_START'), stop = at('COUNTER_ATTACK_END');
  M[n].tick = f => {
    if (f === go) setFwd(U(isAir ? LW.airCounterSpeed : LW.counterSpeed));
    else if (f === stop) setFwd(fwd() * (isAir ? LW.airEndMul : LW.endMul));
    else if (f > go && f < stop) brake(isAir ? LW.airCounterBrake : LW.counterBrake);
    else if (f > stop && isAir) brake(LW.afterBrake);
    if (!FT.grounded) { if (f >= stop) grav(LW.afterAccelY, LW.afterMaxY); else FT.vel.y = 0; }
    return FT.grounded && f > stop ? false : true;
  };
}
swap('dspecial', 'dspecialAir'); swap('dspecialHit', 'dspecialHitAir');

Object.assign(LITTLEMAC_ULT_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
for (const n of ['fthrow', 'bthrow', 'uthrow', 'dthrow']) M[n].throw.f = Math.min(FD[n].throwRelease || M[n].total, M[n].total - 1);
nameMoves(LITTLEMAC_ULT_MOVES);
// the motion carries him (Ultimate's Trans, folded into Rot): K.O. Uppercut and Rising Uppercut's rise
export const LITTLEMAC_ULT_ROOTV = { nspecial_ko: 'apply', nspecial_ko_air: 'apply', uspecial: 'apply' };

// ---------- Sounds ----------
// u_sounds.py keys the table by clip (Ultimate's motion), but the specials' moves are named for what they do here
// (nspecial is the charge, its clip nspecial_start; the table's nspecial is the lunge's): each move takes its clip's
// sounds, and the clip keys go. The charge-up goes on channel 1 so the release can stop it; the lunge's whoosh (light
// or heavy) is picked by the charge in code.
const SND_CLIP = { nspecial: 'nspecial_start', nspecialAir: 'nspecial_start_air', nspecialLunge: 'nspecial', nspecialLungeAir: 'nspecial_air',
  nspecialMax: 'nspecial_max', nspecialMaxAir: 'nspecial_max_air', nspecialMaxEnd: 'nspecial_max_end', nspecialMaxEndAir: 'nspecial_max_end_air',
  nspecialKo: 'nspecial_ko', nspecialKoAir: 'nspecial_ko_air', sspecial: 'sspecial_start', sspecialAir: 'sspecial_start_air', sspecialBlow: 'sspecial',
  sspecialEnd: 'sspecial_end', uspecial: 'uspecial_start', uspecialAir: 'uspecial_start_air', uspecialRise: 'uspecial',
  dspecial: 'dspecial', dspecialAir: 'dspecial_air', dspecialHit: 'dspecial_hit', dspecialHitAir: 'dspecial_hit_air' };
export function macUltSounds(t) {
  const src = t.moves, out = {};
  for (const [k, v] of Object.entries(src)) if (!/special/.test(k)) out[k] = v;
  for (const [n, c] of Object.entries(SND_CLIP)) if (src[c]) out[n] = src[c].map(e => [...e]);
  for (const n of ['nspecial', 'nspecialAir']) for (const e of out[n] || []) if (e[1][0].startsWith('se_')) e[2] = 1;
  for (const n of ['nspecialLunge', 'nspecialLungeAir']) out[n] = (out[n] || []).filter(e => !/special_N02_[sm]$/.test(e[1][0]));
  return { ...t, moves: out };
}
