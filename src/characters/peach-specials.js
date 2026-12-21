// Peach's specials, ported from Melee's code (decomp ft/kinds/ftPeach) with her special attributes (PlPe.dat ftData+4,
// units a frame: x MU for metres). Her items are in peach-items.js. Melee's names for her motions don't match the
// figatrees they play: SpecialN (Toad) plays the "SpecialLw" figatrees (here the dspecial* clips) and SpecialLw (the
// turnip pull) plays "SpecialN" (the nspecial clip).
//   Toad (ftpeachspecialn.c): a counter from frame 10 to 30 (its script's flag 1; Melee's absorb box +0xAC: bone 3, 6
//     units). Struck, she goes to SpecialNHit from frame 9 and each flag 3 lets out a spore. In the air: her x speed
//     halved; from flag 0 the first Toad of an airtime gives 0.7 up, later ones none; then 0.025 gravity, 0.7 terminal,
//     0.0025 x slowdown.
//   Peach Bomber (ftpeachspecials.c): on the ground the start runs from 0.1 up to 0.7 (0.025 a frame); in the air it
//     starts at 1.25 up. Then the dive: 3 forward (a smash: 3.5), 0.5 up, 0.08 gravity to 1.5, slowing 0.34 a frame
//     from flag 1. Its detect box touching someone blows up (it_802BD158 at her hips) and she rebounds: her speed halved,
//     then -1 x facing, 1.4 up (SpecialAirSEnd_1). Flag 3 or the motion's end: SpecialAirSEnd (speed halved). Landing:
//     SpecialSEnd. Not helpless.
//   Peach Parasol (ftpeachspecialhi.c, ftCo_ItemParasol*.c): the rise is her TransN (x0.95 in the air from flag 0;
//     before it the air one falls at 0.5 to her terminal speed, her x speed x0.6666 at the start). Then the open
//     parasol's fall: 0.3 x her gravity and terminal speed, 1.2 x her drift (PlCo.dat +0x590 / +0x58C). Down closes it
//     (FallSpecial), up reopens it (stick +-0.5, +0x594 / +0x598). Landing lag 30 (+0x74).
//   Vegetable (ftpeachspeciallw.c): ground only; pulls a turnip on the script's frame 1 into her hand (joint 109), its face
//     by the odds in peach-items.js. While she holds one, attacks and specials throw it (actions.js tryItemThrow):
//     Melee's item throws (PlCo.dat ftLoadCommonData +4: speed and angle by direction, smash or not).
// Not ported: the rare pulls (Bob-omb, Mr. Saturn, Beam Sword: 1 in 128), a turnip left on the floor to pick up, her float.
import * as THREE from 'three';
import { S } from '../state.js';
import { held, took, IN, BUF } from '../core/input.js';
import { FT, fwdX, fwdZ, setState } from '../fighter/state.js';
import { startMove, airDrift, gravity, airActions } from '../fighter/actions.js';
import { arenaAirMove, arenaAirCancel } from '../arena/arena.js';
import { cmdVar } from '../fighter/events.js';
import { MU } from '../fighter/melee.js';
import { srnd, wrap } from '../core/util.js';
import { spawnExplosion } from '../core/particles.js';
import { FACES, throwTurnip, throwPull, peachCatch, bomberBlast, toadSpore } from './peach-items.js';

const U = v => v * MU;
const _p = new THREE.Vector3(), _d = new THREE.Vector3();
const boneW = (n, out) => { const o = S.GLB.model && S.GLB.model.getObjectByName(n); return o ? o.getWorldPosition(out) : out.set(FT.pos.x, FT.pos.y + 1, FT.pos.z); };
const fall = (g, t) => { FT.vel.y = Math.max(FT.vel.y - U(g), -U(t)); };
const slowH = d => { const h = Math.hypot(FT.vel.x, FT.vel.z); if (h > 0) { const k = Math.max(0, h - U(d)) / h; FT.vel.x *= k; FT.vel.z *= k; } };
const drift = k => { if (S.arena) arenaAirMove(k); else airDrift(k); };

// ---------- Item throws (PlCo.dat: [speed, angle] by direction; smash: the "4" throws) ----------
const THROW = { F: [2.6, 0.2967], Hi: [3.1, Math.PI / 2], Lw: [3.3, -Math.PI / 2] };
const THROW4 = { F: [3.64, 0.192], Hi: [4.34, Math.PI / 2], Lw: [4.62, -Math.PI / 2] };
const THROW4_AIR = { F: [2.6, 0.2269], Hi: [3.1, Math.PI / 2], Lw: [3.3, -Math.PI / 2] };

// ---------- Peach's float (ftpeachfloat.c, ftpeachfloatattack.c, ftpeachfloatfall.c; PlPe.dat attrs +0x08 5, +0x0C 150) ----------
// Once between landings (u.pe.has_float: set on the ground and on respawn, FT.peFlN = the landing count it was spent in).
// Started as Ganondorf's float is (the user's call, arena/float.js): jump held while she's coming down, past her
// air's first 2 frames. Melee's other ways in (down + jump at once, ftPe_8011BA54; up held, ftPe_8011BAD8) are left
// out: they took her float ahead of her double jump. A fresh jump press with a jump left double-jumps, even mid-float. Float: no fall, drift only, for 150 frames (FT.peFlT); a
// special or an aerial comes out of it (an aerial started there is a float aerial, FT.peFA: it keeps her up while
// held, and goes back to the float when it ends; let go, it falls as usual, 2). Let go or time up: FloatFall, the last
// 5 frames of her double jump (by the stick: F or B; its TransN as the fall), then an ordinary fall.
const FLOAT_T = 150, FLOAT_OFF = 5, DJ_LEN = 60;
const floatHeld = () => held('jump');
const AERIALS = ['nair', 'fair', 'bair', 'uair', 'dair'];
function startFloat(fresh) {
  FT.peFlN = FT.landN || 0; if (fresh) FT.peFlT = FLOAT_T;
  startMove('float'); FT.vel.y = 0; FT.ff = false;
}
function floatFall() {
  const back = IN.mag > 0.3 && Math.abs(wrap(IN.ang - FT.yaw)) > 1.95;   // (Melee: stick x * facing <= -x78)
  startMove(back ? 'floatFallB' : 'floatFallF'); FT.f = DJ_LEN - FLOAT_OFF; FT.peFA = 0;
}
// CHARS.peach.onAir: the air state's float check (before its jumps, air dodges and aerials)
export function peachAir() {
  if (FT.peFlN === (FT.landN || 0) || FT.airAnim === 'tumble') return false;
  if (BUF.jump > 0 && FT.jumps > 0) return false;   // (a fresh press: her double jump comes first)
  if (FT.vel.y <= 0 && floatHeld() && (FT.airF || 0) > 2) { BUF.jump = 0; startFloat(true); return true; }
  return false;
}
function peachFloat(M) {
  const fl = { air: true, special: true, landLag: 4, iasa: 9999, noRoot: true };
  M.float = Object.assign(M.float, fl);
  M.float.then = () => 'float';                 // (the motion loops)
  M.float.tick = () => {
    if (FT.peFlT > 0) FT.peFlT--;
    if (FT.peFlT <= 0) { floatFall(); return true; }
    if (BUF.jump > 0 && FT.jumps > 0) { setState('air'); FT.airAnim = 'fall'; FT.airF = 99; return true; }   // a fresh jump: out, and the air state double-jumps
    BUF.jump = 0; BUF.shield = 0; BUF.dodge = 0;   // (no jump or air dodge out of it: a special or an aerial only)
    const was = FT.move;
    if (S.arena ? arenaAirCancel() : airActions()) {
      if (FT.move !== was && AERIALS.includes(FT.moveName)) FT.peFA = 1;
      return true;
    }
    if (!floatHeld()) { floatFall(); return true; }
    FT.vel.y = 0; drift(1); return true;
  };
  for (const d of ['F', 'B']) {
    const m = M['floatFall' + d]; Object.assign(m, { air: true, special: true, landLag: 4, iasa: 9999, total: DJ_LEN });
  }
  for (const n of AERIALS) {
    const m = M[n], tick = m.tick, then = m.then;
    m.pick = () => { FT.peFA = 0; if (!(FT.veg > 0)) { const v = peachCatch(); if (v) { FT.veg = v; return 'itemGetAir'; } } return n; };   // (an item in reach: caught)
    m.tick = (f, rm) => {
      if (FT.peFA) {
        if (FT.peFlT > 0) FT.peFlT--;
        if (FT.peFA === 1 && !floatHeld()) FT.peFA = 2;
        if (FT.peFA === 1) { FT.vel.y = 0; drift(1); return true; }
      }
      return tick ? tick(f, rm) : false;
    };
    m.then = () => { const a = FT.peFA; FT.peFA = 0; if (a === 1) { FT.vel.y = 0; return 'float'; } return then ? then() : null; };   // (ftPe_8011BB6C(gobj, false): back to the float, its timer kept)
  }
}

// The rare pulls (PlPe.dat +0x10 count 3, +0x14 1 in 128, +0x18 [odds, ItemKind]): Bob-omb (6), Mr. Saturn (7), Beam
// Sword (12), as FT.veg 9, 10, 11 (1-8: a turnip's face + 1)
const RARE_ONE_IN = 128, RARE = [[2, 9], [3, 10], [1, 11]];
// Holding the Beam Sword (FT.veg 11), Peach's ground attacks are its swings (Melee: jab Swing1, every tilt Swing3,
// every smash Swing4, the dash attack SwingDash; aerials as ever). With nothing in hand, an attack near one of her
// items picks it up instead (LightGet; in the air, a catch).
const SWORD_OF = { jab1: 'swordJab', ftilt: 'swordTilt', utilt: 'swordTilt', dtilt: 'swordTilt', dashattack: 'swordDash', fsmash: 'swordSmash', usmash: 'swordSmash', dsmash: 'swordSmash' };
function peachItems(M) {
  for (const n in SWORD_OF) {
    const m = M[n], pk = m.pick;
    m.pick = () => {
      if (FT.veg === 11) return SWORD_OF[n];
      if (!(FT.veg > 0)) { const v = peachCatch(); if (v) { FT.veg = v; return 'itemGet'; } }
      return pk ? pk() : n;
    };
  }
}

export function peachSpecials(M) {
  peachFloat(M);
  peachItems(M);
  // ---------- Vegetable ----------
  M.dspecial.tick = () => {
    if (FT.evThrow && !(FT.veg > 0)) {   // frame 1: the turnip, its face by the odds
      FT.evThrow = 0;
      if (srnd() * RARE_ONE_IN < 1) {             // getVeg: HSD_Randi(+0x14 128) == 0, then pickVeg's table
        let r = srnd() * RARE.reduce((s, x) => s + x[0], 0), i = 0;
        while (i < RARE.length - 1 && (r -= RARE[i][0]) >= 0) i++;
        FT.veg = RARE[i][1];
      } else {
        let r = srnd() * FACES.reduce((s, f) => s + f[0], 0), i = 0;
        while (i < FACES.length - 1 && (r -= FACES[i][0]) >= 0) i++;
        FT.veg = i + 1;
      }
    }
    return false;
  };
  for (const d of ['F', 'B', 'Hi', 'Lw']) for (const air of [false, true]) {
    const m = M[(air ? 'itemThrowAir' : 'itemThrow') + d];
    m.tick = f => {
      if (f !== m.rel || !(FT.veg > 0)) return false;
      const veg = FT.veg; FT.veg = 0;
      const k = d === 'B' ? 'F' : d, [sp, ang] = (FT.throwHard ? air ? THROW4_AIR : THROW4 : THROW)[k];
      const back = d === 'B' ? -1 : 1, c = Math.cos(ang) * back;
      _d.set(fwdX() * c, Math.sin(ang), fwdZ() * c);
      if (veg >= 9) throwPull(boneW('joint_109', _p), _d, sp, veg); else throwTurnip(boneW('joint_109', _p), _d, sp, veg - 1);
      return false;
    };
  }
  // ---------- Toad ----------
  const toadHit = () => { startMove(FT.grounded ? 'nspecialHit' : 'nspecialHitAir'); FT.f = 9; };
  M.nspecial.onCounter = M.nspecialAir.onCounter = toadHit;
  M.nspecialAir.pick = () => { FT.toadPh = 0; FT.vel.x /= 2; FT.vel.z /= 2; return 'nspecialAir'; };
  M.nspecialAir.tick = () => {
    if (cmdVar(0)) {
      if (FT.toadPh !== 2) { FT.toadPh = 2; FT.vel.y = FT.toadAir !== FT.landN ? U(0.7) : 0; FT.toadAir = FT.landN; }
      fall(0.025, 0.7);
    } else gravity();
    slowH(0.0025);
    return true;
  };
  const spores = () => { if (cmdVar(3)) { FT.cmd3 = 0; const p = boneW('joint_109', _p); p.y += U(2.5); toadSpore(p); } };
  M.nspecialHit.tick = () => { spores(); return false; };
  M.nspecialHitAir.tick = () => { spores(); fall(0.025, 0.7); slowH(0.0025); return true; };
  // ---------- Peach Bomber ----------
  const smash = () => held('smash') ? 1 : 0;
  M.sspecial.pick = () => { FT.peSm = smash(); FT.peGr = U(0.1); return 'sspecial'; };
  M.sspecial.tick = () => { FT.peGr = Math.min(U(0.7), (FT.peGr || 0) + U(0.025)); FT.vel.x = fwdX() * FT.peGr; FT.vel.z = fwdZ() * FT.peGr; return true; };
  // (ftPe_SpecialSStart_Anim: off the ground she's moved 4 units back and 3.5 up, where the dive's motion starts)
  M.sspecial.then = () => { FT.grounded = false; FT.pos.x -= fwdX() * U(4); FT.pos.z -= fwdZ() * U(4); FT.pos.y += U(3.5); return 'sspecialJump'; };
  M.sspecial.offEdge = () => { const f = FT.f; FT.vel.x = FT.vel.z = 0; startMove('sspecialAir'); FT.f = f; };
  M.sspecialAir.pick = () => { FT.peSm = smash(); FT.vel.y = U(1.25); return 'sspecialAir'; };
  M.sspecialAir.tick = () => { gravity(); return true; };
  M.sspecialAir.then = () => 'sspecialJump';
  M.sspecialJump.pick = () => { const v = U(FT.peSm ? 3.5 : 3); FT.vel.set(fwdX() * v, U(0.5), fwdZ() * v); return 'sspecialJump'; };
  M.sspecialJump.tick = () => {
    if (cmdVar(3)) { endAir('sspecialEndAir'); return true; }
    if (cmdVar(1)) slowH(S.arena ? 0.34 * 0.4 : 0.34);   // (arena, the user's call: Melee's dive, ~25 units, was too short on its maps; slowing at 0.4 of the rate it goes ~45, about 5 m)
    fall(0.08, 1.5);
    return true;
  };
  M.sspecialJump.then = () => { halve(); return 'sspecialEndAir'; };
  M.sspecialJump.onLand = () => { startMove('sspecialEnd'); };
  M.sspecialJump.onDetect = () => {   // touched someone: the blast at her hips, and the rebound
    halve(); boneW('joint_02', _p); bomberBlast(_p, FT.peSm); spawnExplosion(_p, 0.9);
    startMove('sspecialEndAir2'); FT.vel.set(-fwdX() * U(1), U(1.4), -fwdZ() * U(1));
  };
  const halve = () => { FT.vel.x /= 2; FT.vel.z /= 2; FT.vel.y /= 2; };
  const endAir = n => { halve(); startMove(n); };
  // ---------- Peach Parasol ----------
  M.uspecial.pick = () => { FT.paraN = -1; return 'uspecial'; };
  M.uspecialAir.pick = () => { FT.paraN = -1; FT.vel.y = 0; FT.vel.x *= 0.6666; FT.vel.z *= 0.6666; return 'uspecialAir'; };
  M.uspecialAir.tick = (f, rm) => {
    if (!cmdVar(0)) { FT.vel.y = Math.max(FT.vel.y - U(0.5), -S.FA.terminal); return false; }   // (drift and her own gravity skipped below: rm)
    if (rm & 2) FT.vel.multiplyScalar(0.95);
    return true;
  };
  M.uspecial.then = M.uspecialAir.then = () => { FT.grounded = false; return 'uspecialOpen'; };
  const paraFall = () => { FT.vel.y = Math.max(FT.vel.y - S.FA.gravity * 0.3, -S.FA.terminal * 0.3); drift(1.2); return true; };
  M.uspecialOpen.tick = paraFall;
  M.uspecialOpen.then = () => 'uspecialFloat';
  M.uspecialFloat.tick = () => {
    if (held('crouch')) { setState('fallspecial'); FT.helpClip = null; FT.helpLag = 30; FT.paraN = FT.landN; return true; }   // closes it
    return paraFall();
  };
  M.uspecialFloat.then = () => 'uspecialFloat';
}
// CHARS.peach.onFallSpecial: helpless with the parasol closed, up (jump or the up key) reopens it on the way down
export function peachFallSpecial() {
  if (FT.paraN !== FT.landN || FT.vel.y > 0 || !(took('jump') || held('upMod'))) return false;
  startMove('uspecialOpen'); return true;
}
// the parasol prop's item motion (PlPe.dat article 2): state 0 opens it (15 frames), 1 folds it (16)
export function parasolAt(F) {
  const n = F.moveName || '';
  if (F.state === 'fallspecial') return [1, 15];
  if (/^uspecial(Air)?$/.test(n)) return [0, Math.max(0, Math.min(14, (F.f | 0) - 6))];
  return [0, 14];
}
export const parasolShown = F => (F.state === 'attack' || F.state === 'aerial') && /^uspecial/.test(F.moveName || '') || F.state === 'fallspecial' && F.paraN === F.landN;
export const toadShown = F => (F.state === 'attack' || F.state === 'aerial') && /^nspecial/.test(F.moveName || '');
export const toadAt = F => [/Hit/.test(F.moveName || '') ? 1 : 0, Math.max(0, (F.f | 0) - 1)];
