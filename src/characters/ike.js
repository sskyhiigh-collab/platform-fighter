// Ike (character index 18, skin18): the user's own m-ex Ike mod (a Smash REX port), ripped from their modded Melee dump:
// PlIk.dat (fighter data, scripts, ext_attr), PlIkAJ.dat (motions), PlIk{Nr,Bu,Re,Gr,Bk,Ye}.dat (costumes). Frame data
// and attributes come from PlIk.dat's scripts (tools/melee-rip/fd_game.py), then gen-data.py and mevents.py.
// Rig: the mod's own skeleton (joint_NN = JObj index); its common-bone table is m-ex's (data/fighters/068.json).
// Specials run as the mod does: its data-driven state table (ike/src/gen.h SPD, played by common/generic.h) and ike.c:
//   Eruption (charge to 120 frames; let go after 8 for the swing, x(1 + 1.6 x charge) damage; full: the max swing),
//   Quick Draw (charge up to 60 while held, shield cancels; the dash runs 3.6 a frame for 3 + 13 x charge frames and
//   strikes on a hit or at its end, x(1 + 0.5 x charge); in the air it ends in special fall, landing 22), Aether (the
//   throw-up, the motion-driven rise, the fall at 5 a frame, its landing), Counter (frames 6-28, 1.2x, at least 10, at most 50).
import { S } from '../state.js';
import { held, took } from '../core/input.js';
import { FT, fwdX, fwdZ, setState } from '../fighter/state.js';
import { colEnd } from '../fighter/colanim.js';
import { RIGS } from '../fighter/rig.js';
import { grabSet } from '../fighter/grabs.js';
import { startMove, airDrift } from '../fighter/actions.js';
import { tryLedge } from '../fighter/recovery.js';
import { MU } from '../fighter/melee.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { IKE_FD as FD } from './ike-frames.js';

// m-ex's bone table for Ike (068.json): hip 4, waist 17, bust 18 (the counter's bubble), head 45, arms 29 / 30 / 31 and
// 58 / 59 / 60, legs 5-7 and 11-13 with their toes 8 / 14; SwordN 62
RIGS.ike = { hips: 'joint_02', spine: ['joint_18'], torso: 'joint_18', head: 'joint_45', shL: 'joint_29', elL: 'joint_30', fistL: 'joint_31', shR: 'joint_58', elR: 'joint_59', fistR: 'joint_60', hipL: 'joint_05', knL: 'joint_06', footL: 'joint_07', toeL: 'joint_08', hipR: 'joint_11', knR: 'joint_12', footR: 'joint_13', toeR: 'joint_14' };
export const IKE_FA = { walkAccel: 0.1 * MU, runAccel: 0.1 * MU, wdSpeed: 0.2, jumpH: 1.0 * MU, jumpHMax: 1.0 * MU, djumpH: 0.9 * MU, maxJumps: 2 };

const U = v => v * MU;
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 4 };
const specHeld = () => held('spec') || held('specDown') || held('specUp');
// gen.h: GEN_CHARGE_MAX, Quick Draw's full charge (ike.c QD_FULL), the counter (XAttr ctr_min, SPD ctr_mult, its 50 cap)
const IK = { chargeMax: 120, qdFull: 60, qdVx: 3.6, qdJc: 4, ctrMult: 1.2, ctrMin: 10, ctrMax: 50 };
// Gen_ScaleHits: damage x (1 + dmg_charge x charge / 120), the engine's charge scaling with FT.charge = the charge
const scaled = k => ({ chargeMax: IK.chargeMax, chargeMul: k });
const CTR = { chargeMax: 1, chargeMul: 1 };   // (the counter's swing: FT.charge = dmg / base - 1)
// a ground / air swap (Gen_Swap) keeps the frame, the state's own counter and the charge
const keep = n => () => { const f = FT.f, c = FT.charge, t = FT.ikT; startMove(n); FT.f = f; FT.charge = c; FT.ikT = t; };
const end = () => { if (FT.grounded) setState('idle'); else { setState('air'); FT.airAnim = 'fall'; FT.airF = 99; } };
// Gen_Phys in the air: gravity x grav (its fall speed capped at that share of his, at least 0.2), drift capped at drift
// x his air speed (none: x0.97 a frame)
function airPhys(g, d) {
  const term = g < 1 ? S.FA.terminal * Math.max(g, 0.2) : S.FA.terminal;
  FT.vel.y = Math.max(FT.vel.y - S.FA.gravity * g, -term);
  if (d > 0) airDrift(d); else { FT.vel.x *= 0.97; FT.vel.z *= 0.97; }
  return true;
}
const stall = () => { if (FT.vel.y < 0) FT.vel.y = 0; FT.vel.x *= 0.6; FT.vel.z *= 0.6; };   // E_STALL: an air special stops his fall

export const IKE_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 3, 21] }), jab2: fromFD('jab2', { next: ['jab3', 3, 24] }), jab3: fromFD('jab3'),
  dashattack: fromFD('dashattack'),
  // (his five forward tilt scripts are one and the same)
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_m', 'ftilt_l'] }), ftilt_h: fromFD('ftilt_h'), ftilt_m: fromFD('ftilt_m'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash', angled: ['fsmash_h', 'fsmash_m', 'fsmash_l'] }),
  fsmash_h: fromFD('fsmash_h', { chargeKey: 'smash' }), fsmash_m: fromFD('fsmash_m', { chargeKey: 'smash' }), fsmash_l: fromFD('fsmash_l', { chargeKey: 'smash' }),
  usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Eruption: NStart, NLoop, NEnd (the swing), NEndMax
  nspecial: fromFD('nspecial_start', sp), nspecialAir: fromFD('nspecial_start_air', asp),
  nspecialLoop: fromFD('nspecial_loop', sp), nspecialLoopAir: fromFD('nspecial_loop_air', asp),
  nspecialEnd: fromFD('nspecial_end', { ...sp, ...scaled(1.6) }), nspecialEndAir: fromFD('nspecial_end_air', { ...asp, ...scaled(1.6) }),
  nspecialMax: fromFD('nspecial_max', sp), nspecialMaxAir: fromFD('nspecial_max_air', asp),
  // Quick Draw: SStart, SHold, SDash, SAttack
  sspecial: fromFD('sspecial_start', sp), sspecialAir: fromFD('sspecial_start_air', asp),
  sspecialHold: fromFD('sspecial_hold', sp), sspecialHoldAir: fromFD('sspecial_hold_air', asp),
  sspecialDash: fromFD('sspecial_dash', sp), sspecialDashAir: fromFD('sspecial_dash_air', asp),
  sspecialAtk: fromFD('sspecial', { ...sp, ...scaled(0.5) }), sspecialAtkAir: fromFD('sspecial_air', { ...asp, ...scaled(0.5), landLag: 22, helpless: true, helpLag: 22 }),
  // Aether: Hi1 (the sword thrown up), Hi2 (the climb, its motion), Hi3Air (the dive), Hi4 (the landing)
  uspecial: fromFD('uspecial1', sp), uspecialAir: fromFD('uspecial1_air', asp),
  uspecial2: fromFD('uspecial2', sp), uspecial2Air: fromFD('uspecial2_air', asp),
  uspecial3: fromFD('uspecial3_air', asp), uspecial4: fromFD('uspecial4', sp),
  // Counter
  dspecial: fromFD('dspecial', sp), dspecialAir: fromFD('dspecial_air', asp),
  dspecialHit: fromFD('dspecial_hit', { ...sp, ...CTR }), dspecialHitAir: fromFD('dspecial_hit_air', { ...asp, ...CTR }),
};
const M = IKE_MOVES;
const swap = (g, a) => { M[g].offEdge = keep(a); M[a].onLand = () => { keep(g)(); FT.vel.y = 0; }; };
const charge = () => { FT.ikC = Math.min(IK.chargeMax, (FT.ikC || 0) + 1); };   // F_CHARGE
const go = (n, c) => { startMove(n + (FT.grounded ? '' : 'Air')); if (c != null) FT.charge = c; return true; };

// ---------- Eruption ----------
M.nspecial.pick = () => { FT.ikC = 0; return 'nspecial'; };
M.nspecialAir.pick = () => { FT.ikC = 0; stall(); return 'nspecialAir'; };
for (const [n, isAir, min] of [['nspecial', 0, 8], ['nspecialAir', 1, 8], ['nspecialLoop', 0, 1], ['nspecialLoopAir', 1, 1]]) {
  const loop = /Loop/.test(n);
  M[n].tick = f => {
    charge();
    if (f >= min && !specHeld()) return go('nspecialEnd', FT.ikC);   // let go: the swing, scaled by the charge
    if (loop && FT.ikC >= IK.chargeMax) return go('nspecialMax');   // full: the max swing
    return isAir ? airPhys(0.35, 0.6) : false;
  };
  M[n].then = () => 'nspecialLoop' + (isAir ? 'Air' : '');
}
// the charge's flash (colour anim 2, 'until the script ends') stops when the swing starts
for (const n of ['nspecialEnd', 'nspecialMax', 'nspecialEndAir', 'nspecialMaxAir']) { const air = /Air$/.test(n); M[n].tick = f => { if (f === 1) colEnd(2); return air ? airPhys(0.35, 0.6) : false; }; }
for (const [g, a] of [['nspecial', 'nspecialAir'], ['nspecialLoop', 'nspecialLoopAir'], ['nspecialEnd', 'nspecialEndAir'], ['nspecialMax', 'nspecialMaxAir']]) swap(g, a);

// ---------- Quick Draw ----------
// FT.ikT: frames in the hold (its motion loops)
M.sspecial.pick = () => { FT.ikC = 0; return 'sspecial'; };
M.sspecialAir.pick = () => { FT.ikC = 0; stall(); return 'sspecialAir'; };
const shieldCancel = f => f > 2 && (took('shield') || took('block'));
for (const [n, isAir] of [['sspecial', 0], ['sspecialAir', 1]]) {
  M[n].tick = f => { charge(); if (shieldCancel(f)) { FT.ikC = 0; end(); return true; } return isAir ? airPhys(0.25, 0.4) : false; };
  M[n].then = () => { FT.ikT = 0; return 'sspecialHold' + (isAir ? 'Air' : ''); };
}
for (const [n, isAir] of [['sspecialHold', 0], ['sspecialHoldAir', 1]]) {
  M[n].tick = () => {
    FT.ikT = (FT.ikT || 0) + 1; charge();
    if (shieldCancel(FT.ikT)) { FT.ikC = 0; end(); return true; }
    if (!specHeld() || FT.ikT >= 60) { FT.ikT = 0; return go('sspecialDash'); }   // let go, or 60 frames held: the dash
    return isAir ? airPhys(0.25, 0.4) : false;
  };
  M[n].then = () => n;
}
// the dash: 3.6 a frame on its facing, 3 + 13 x (charge / 60) frames (ike.c Char_State), then (or on a hit) the strike.
// In the air it neither falls (grav 0) nor catches ledges
const qdLen = () => 3 + Math.floor(Math.min(1, (FT.ikC || 0) / IK.qdFull) * 13);
for (const [n, isAir] of [['sspecialDash', 0], ['sspecialDashAir', 1]]) {
  M[n].tick = f => {
    FT.ikT = (FT.ikT || 0) + 1;
    if (FT.ikT >= qdLen()) return go('sspecialAtk', FT.ikC);
    FT.vel.x = fwdX() * U(IK.qdVx); FT.vel.z = fwdZ() * U(IK.qdVx);
    return true;
  };
  M[n].onHit = () => go('sspecialAtk', FT.ikC);
  M[n].then = () => { FT.ikPend = FT.ikC; return 'sspecialAtk' + (isAir ? 'Air' : ''); };   // (its charge is set on the strike's first frame)
}
for (const n of ['sspecialAtk', 'sspecialAtkAir']) M[n].tick = f => {
  if (f === 1 && FT.ikPend != null) { FT.charge = FT.ikPend; FT.ikPend = null; }
  if (n === 'sspecialAtk' && f >= IK.qdJc && FT.grounded && took('jump')) { setState('jumpsquat'); return true; }   // jump cancel, after the strike's hit (frames 2-3)
  return n === 'sspecialAtkAir' ? airPhys(1, 1) : false;
};
for (const [g, a] of [['sspecial', 'sspecialAir'], ['sspecialHold', 'sspecialHoldAir'], ['sspecialDash', 'sspecialDashAir']]) swap(g, a);
M.sspecialAtk.offEdge = keep('sspecialAtkAir');

// ---------- Aether ----------
// Hi1: ground stops him dead (F_STOPVEL); air keeps his rise, no fall (grav 0, drift 0: x0.97). Hi2: the motion carries
// him (F_ANIMPOS; the ground one takes off on its first frame); ledges on both sides from its 30th frame. Hi3Air: straight
// down at 5 a frame until the floor (Hi4) or a ledge
M.uspecial.pick = () => { FT.vel.set(0, 0, 0); return 'uspecial'; };
M.uspecialAir.pick = () => { stall(); if (FT.vel.y < 0) FT.vel.y = 0; return 'uspecialAir'; };
M.uspecialAir.tick = () => airPhys(0, 0);
M.uspecial.then = () => 'uspecial2'; M.uspecialAir.then = () => 'uspecial2Air';
M.uspecial2.tick = f => { if (f >= 1) { FT.grounded = false; FT.pos.y += 0.02; keep('uspecial2Air')(); return true; } return false; };
M.uspecial2Air.tick = f => f >= 30 && FT.vel.y <= 0 && tryLedge();
M.uspecial2Air.then = () => 'uspecial3';
M.uspecial2Air.onLand = () => { startMove('uspecial4'); FT.vel.y = 0; };
M.uspecial3.tick = () => { if (FT.vel.y <= 0 && tryLedge()) return true; FT.vel.set(0, -U(5), 0); return true; };
M.uspecial3.then = () => 'uspecial3';
M.uspecial3.onLand = () => { startMove('uspecial4'); FT.vel.y = 0; };

// ---------- Counter ----------
// Window frames 6-28 (radius 11 on his bust): the hit becomes his counter swing at 1.2x (10 to 50)
M.dspecialAir.pick = () => { stall(); return 'dspecialAir'; };
const counterHit = hit => {
  const dmg = Math.min(IK.ctrMax, Math.max(IK.ctrMin, Math.floor((hit && hit.dmg || 0) * IK.ctrMult)));
  startMove(FT.grounded ? 'dspecialHit' : 'dspecialHitAir');
  const b = FT.move.hb.length ? FT.move.hb[0].dmg : dmg; FT.charge = b > 0 ? dmg / b - 1 : 0;
};
// (the mod's counter is a shield-hit bubble, caught before the hurtbox: the clip's intangible frames 6-12 would make the
// engine miss the hit instead, so they're left out; the window covers them anyway)
for (const n of ['dspecial', 'dspecialAir']) Object.assign(M[n], { counter: [6, 28], onCounter: counterHit, ev: (M[n].ev || []).filter(e => e[1] !== 'body') });
M.dspecialAir.tick = () => airPhys(0.3, 0.5);
M.dspecialHitAir.tick = () => airPhys(0.5, 1);
swap('dspecial', 'dspecialAir'); swap('dspecialHit', 'dspecialHitAir');

Object.assign(IKE_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistL' }), bthrow: fromFD('bthrow', { grip: 'fistL' }),
  uthrow: fromFD('uthrow', { grip: 'fistL' }), dthrow: fromFD('dthrow', { grip: 'fistL', slam: true }),
}));
// Release frames: each throw script's release command (0x14, ftAction_800718A4's throw flag)
for (const n of ['fthrow', 'bthrow', 'uthrow', 'dthrow']) M[n].throw.f = Math.min(FD[n].throwRelease || M[n].total, M[n].total - 1);   // (grabs.js lets go on the move's last frame without a throw: a release on or past it comes one frame sooner)
nameMoves(IKE_MOVES);
// TransN drives Aether's climb (F_ANIMPOS)
// ---------- Cloth ----------
// His cape, bandana, belt flaps and shin plates are Brawl Ike's Havok ragdoll (FitIkeMotionEtc.pac), simulated by
// fighter/brawlcloth.js from fighter/brawl-cloth-data.js (the mod's PlIk.dat has no Melee dynamics table)

export const IKE_ROOTV = { uspecial2: 'apply', uspecial2_air: 'apply' };
