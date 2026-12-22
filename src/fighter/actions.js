// Fighter actions: dash, jump, shield, roll, spot dodge, attacks, aerials, wavedash, air dodge, drift, gravity
import { resetEvents } from './events.js';
import { S } from '../state.js';
import { CHARS } from './registry.js';
import { rnd, v1, v2, wrap } from '../core/util.js';
import { emit, matDust, matSpark } from '../core/particles.js';
import { SOUNDS_COMMON, sfx, sfxHop, sfxScuff } from '../core/audio.js';
import { BUF, IN, held, took } from '../core/input.js';
import { WD_SLIDE_T, CUR, FT, faceTarget, friction, fwdX, fwdZ, hsp, rotateVel, say, setState, targetAng, turnFace } from './state.js';
import { GRIP, tryGrab } from './grabs.js';
import { DM } from './dummy.js';
import { lockTarget, targets } from './targets.js';
import { moveSoundStart, voice } from './sounds.js';
import { AIM } from '../core/controllers.js';
import { fallWithLaunch, launchVY } from './melee.js';

export function dustRing(n, s) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.4;
    v1.set(FT.pos.x + Math.cos(a) * 0.25, FT.pos.y + 0.05, FT.pos.z + Math.sin(a) * 0.25);
    v2.set(Math.cos(a) * s * (0.6 + rnd() * 0.6), 0.6 + rnd() * 1.2, Math.sin(a) * s * (0.6 + rnd() * 0.6));
    emit(v1, v2, matDust, 0.35 + rnd() * 0.3, 0.5 + rnd() * 0.5, 0.5);
  }
}
export function kickDust(n, s) {
  const fx = fwdX(), fz = fwdZ();
  for (let i = 0; i < n; i++) {
    v1.set(FT.pos.x - fx * 0.2 + (rnd() - 0.5) * 0.3, FT.pos.y + 0.05, FT.pos.z - fz * 0.2 + (rnd() - 0.5) * 0.3);
    v2.set(-fx * s * (0.5 + rnd()) + (rnd() - 0.5), 0.5 + rnd() * 1.2, -fz * s * (0.5 + rnd()) + (rnd() - 0.5));
    emit(v1, v2, matDust, 0.3 + rnd() * 0.3, 0.5 + rnd() * 0.4, 0.5);
  }
}

export function dashStart() {
  setState('dash');
  FT.vel.x = fwdX() * S.FA.dashInit; FT.vel.z = fwdZ() * S.FA.dashInit;
  kickDust(5, 1.6); if (!sfx(SOUNDS_COMMON.dashStart, 0.35)) sfxScuff();
}
// Angled moves (angled: names from highest to lowest): aim at the locked-on target's height, else straight ahead
function pickAngle(list) {
  let e = 0;
  if (S.d2) e = (IN.y || 0) * 0.6;   // 2D: tilt the stick up / down to angle it, as in Melee
  else if (FT.lock) { const T = lockTarget().pos; e = Math.atan2(T.y - FT.pos.y, Math.hypot(T.x - FT.pos.x, T.z - FT.pos.z)); }
  const k = list.length, step = k > 3 ? [0.45, 0.15] : [0.25, 0.25];
  const i = e > step[0] ? 0 : e > step[1] ? 1 : e < -step[0] ? k - 1 : e < -step[1] ? k - 2 : (k - 1) / 2;
  return list[Math.round(i)];
}
export function startMove(n) {
  let m = S.MOVES[n];
  if (m.angled) { n = pickAngle(m.angled); m = S.MOVES[n]; }
  if (m.pick) { n = m.pick(); m = S.MOVES[n]; }   // a move that picks its variant as it starts (a held direction, a charge level)
  resetEvents();
  FT.move = m; FT.moveName = n; FT.fxPend = n; FT.hf = false; FT.ubRev = false; FT.hit.clear(); FT.charge = 0; FT.swish = false; FT.rmF = -1;
  if (m.throw) { const T = GRIP.P || (DM.held ? DM : null); if (T) for (let g = 0; g < 16; g++) FT.hit.add(g + (T.k || 0) * 100); }   // a throw's hitboxes are for bystanders
  if (m.storable && FT.stored > 0) { FT.charge = FT.stored; FT.stored = 0; }
  moveSoundStart(n, m);
  // started while a wavedash still slides: the move carries the slide (FT.wdVx/z, set aside from its own movement in stateMachine.js)
  if (!m.air && FT.grounded && FT.slideT > 0 && hsp() > 0.02 && !(FT.state === 'attack' && (FT.wdVx || FT.wdVz))) { FT.wdVx = FT.vel.x; FT.wdVz = FT.vel.z; }
  setState(m.air ? 'aerial' : 'attack');
  if (m.storable && FT.charge > 0) FT.f = m.charge;   // a stored charge picks up where it left off
  if (m.boost) {
    const along = Math.max(FT.vel.x * fwdX() + FT.vel.z * fwdZ(), m.boost);
    FT.vel.x = fwdX() * along; FT.vel.z = fwdZ() * along;
  }
}
// Auto-facing (not locked on): an attack, special or grab started with someone close by (within AUTO_R, centre to
// centre: about two feet between the bodies) and roughly in front (or, for a back air, behind) turns to face them
const AUTO_R = 1.7;
function autoFace(back) {
  if (FT.lock || S.d2) return;   // 2D: you face where you point, as in Smash
  let best = null, bd = AUTO_R * AUTO_R;
  for (const T of targets()) {
    const dx = T.pos.x - FT.pos.x, dz = T.pos.z - FT.pos.z, d = dx * dx + dz * dz;
    if (d < bd && d > 0.01 && Math.abs(T.pos.y - FT.pos.y) < 1.6) { bd = d; best = T; }
  }
  if (!best) return;
  const a = Math.atan2(best.pos.x - FT.pos.x, best.pos.z - FT.pos.z) + (back ? Math.PI : 0);
  if (Math.abs(wrap(a - FT.yaw)) < 1.6) turnFace(a);
}
// Up special reversal: in its first 12 frames (before most launches), pushing the stick away from the facing turns the
// up special round, momentum included, once (2D: back toward the stage; 3D: any direction well off the facing)
export function upbReverse() {
  if (FT.ubRev || FT.f > 12 || FT.lock || !/^uspecial/.test(FT.moveName) || IN.mag < 0.5) return;
  const d = wrap(IN.ang - FT.yaw);
  if (Math.abs(d) < (S.d2 ? 1.95 : 0.6)) return;
  FT.ubRev = true; rotateVel(d); turnFace(IN.ang);
}
export function tryJump() { if (took('jump')) { setState('jumpsquat'); return true; } return false; }
// Shift alone shields; a fresh Shift press with a direction rolls, with C spot dodges. Holding Shift after a wavedash doesn't shield.
// 2D: shielding out of a dash or run stops on the spot (shield stop) instead of rolling or sliding
function shieldStop() {
  if (!S.d2 || (FT.state !== 'dash' && FT.state !== 'run')) return false;
  FT.vel.x *= 0.15; FT.vel.z = 0; setState('shield'); FT.shieldStick = true; return true;
}
export function tryShield() {
  if (took('shield')) {
    if (held('crouch')) { setState('spotdodge'); sfxScuff(); return true; }
    if (shieldStop()) return true;
    if (IN.mag > 0.5) { if (FT.lock) FT.yaw = targetAng(); startRoll(); return true; }
    setState('shield'); FT.shieldStick = IN.mag > 0.5; return true;
  }
  if (held('shield') && !(FT.slideT > 0)) {
    if (shieldStop()) return true;
    setState('shield'); FT.shieldStick = IN.mag > 0.5; return true; }
  return false;
}
function trySpecial(ground) {
  let n = null;
  if (took('specUp')) n = 'uspecial';
  else if (took('specDown')) n = 'dspecial';
  else if (took('spec')) n = held('upMod') ? 'uspecial' : held('downMod') ? 'dspecial' : (IN.mag > 0.3 || AIM.t > 0) && (ground || !FT.sideUsed) ? 'sspecial' : 'nspecial';
  if (!n) return false;
  if (!ground && !S.MOVES[n + 'Air'] && S.MOVES[n] && S.MOVES[n].groundOnly) return false;   // a ground-only special (Peach's turnip pull)
  if (n === 'sspecial') { if (!ground && S.charId !== 'jigglypuff') FT.sideUsed = true; if (FT.lock) faceTarget(); else FT.yaw = AIM.t > 0 ? AIM.ang : IN.ang; }
  else if (FT.lock) faceTarget();
  if (n !== 'uspecial') autoFace(false);
  AIM.t = 0;
  startMove(!ground && S.MOVES[n + 'Air'] ? n + 'Air' : n);
  return true;
}
export function startRoll() {
  const d = Math.abs(wrap(IN.ang - FT.yaw)), back = d > 1.95;
  FT.rollDir = IN.ang; FT.rollFlip = back ? -1 : 1; FT.rollClip = null;
  FT.rollEnd = d < 1.2 ? IN.ang + Math.PI : FT.yaw;      // a forward roll ends facing back where you came from
  const face = back ? FT.yaw : IN.ang;
  CUR.spin += wrap(FT.yaw - face); FT.yaw = face;        // turn the body smoothly into the roll
  setState('roll'); sfxScuff();
}
// Holding an item (Link's bomb, FT.bomb > 0; Peach's turnip, FT.veg > 0): any attack, special or grab throws it instead, toward the stick,
// the lock-on target or straight ahead; up (E) throws it up, down (C) throws it down (on the ground: sets it at his feet)
const THROW_KEYS = ['atk', 'smash', 'spec', 'specUp', 'specDown', 'grab', 'up', 'down', 'usmash', 'dsmash'];
function tryItemThrow(ground) {
  if (!(FT.bomb > 0 || FT.veg > 0) || !S.MOVES.itemThrow) return false;   // (FT.veg: Peach's turnip, peach.js)
  const k = FT.veg === 11 ? (took('grab') ? 'grab' : null) : THROW_KEYS.find(k => took(k)); if (!k) return false;   // (Peach's Beam Sword, FT.veg 11: its attacks are swings; Z throws it)
  FT.throwDir = held('upMod') || k === 'up' || k === 'usmash' || k === 'specUp' ? 'up' : held('downMod') || k === 'down' || k === 'dsmash' || k === 'specDown' ? 'down' : 'fwd';
  FT.throwHard = k === 'smash' || k === 'usmash' || k === 'dsmash';
  if (FT.lock) faceTarget(); else if (AIM.t > 0) FT.yaw = AIM.ang; else if (IN.mag > 0.3) FT.yaw = IN.ang;
  AIM.t = 0;
  startMove(!ground && S.MOVES.itemThrowAir ? 'itemThrowAir' : 'itemThrow');
  return true;
}
export function tryGroundAttack(ctx) {
  if (tryItemThrow(true)) return true;
  if (trySpecial(true)) return true;
  if (tryGrab(ctx)) return true;
  let n = null;
  const aim = AIM.t > 0;
  if (took('usmash')) n = 'usmash';
  else if (took('dsmash')) n = 'dsmash';
  else if (took('smash')) n = held('upMod') ? 'usmash' : held('downMod') ? 'dsmash' : 'fsmash';
  else if (took('up')) n = 'utilt';
  else if (took('down')) n = 'dtilt';
  else if (took('atk')) n = held('upMod') ? 'utilt' : ctx === 'crouch' || held('downMod') ? 'dtilt' : ctx === 'dash' || ctx === 'run' ? 'dashattack' : IN.mag > 0.3 || aim ? 'ftilt' : 'jab1';
  if (!n) return false;
  if (ctx === 'run' && n !== 'dashattack') return false;   // a run can't be cancelled into a jab, tilt or smash (wavedash instead)
  if (FT.lock) {                                  // locked on: every attack turns to face the target
    faceTarget();
    if (n === 'dashattack') { const sp = hsp(); FT.vel.x = fwdX() * sp; FT.vel.z = fwdZ() * sp; }
  } else if (aim && n !== 'dashattack') FT.yaw = AIM.ang;
  else if (IN.mag > 0.3 && n !== 'dashattack') FT.yaw = IN.ang;   // free aim in 3D
  if (n !== 'dashattack') autoFace(false);
  AIM.t = 0;
  startMove(n); return true;
}
function tryAerial() {
  if (tryItemThrow(false)) return true;
  if (trySpecial(false)) return true;
  let n = null;
  const aim = AIM.t > 0, ang = aim ? AIM.ang : IN.ang, mag = aim ? 1 : IN.mag;
  if (took('up') || took('usmash')) n = 'uair';
  else if (took('down') || took('dsmash')) n = 'dair';
  else if (!S.d2 && took('smash')) n = 'fair';       // quick aerials: smash (Q) is always a forward air, grab (F) a back air
  else if (!S.d2 && took('grab')) n = 'bair';
  else if (took('atk') || S.d2 && (took('smash') || took('grab'))) {   // 2D: smash and grab (Z) in the air are aerials by the stick
    if (held('pad')) n = held('upMod') ? 'uair' : held('downMod') ? 'dair' : 'nair';   // a controller's A: neutral air, Z / L for up / down (forward / back are on the C-stick)
    else if (held('upMod')) n = 'uair';
    else if (held('downMod')) n = 'dair';
    else {   // locked on, "forward" means toward the target: push toward it for a forward air, away for a back air
      const d = Math.abs(wrap(ang - (FT.lock ? targetAng() : FT.yaw)));
      n = mag < 0.3 ? 'nair' : d < 1.2 ? 'fair' : d > 1.95 ? 'bair' : 'nair';
    }
  }
  if (!n) return false;
  if (FT.lock) turnFace(n === 'bair' ? targetAng() + Math.PI : targetAng());   // back air: turn your back to them
  else autoFace(n === 'bair');
  AIM.t = 0;
  startMove(n); return true;
}
export function doubleJump() {
  // multi-jumps (S.FA.djumps, Jigglypuff's five): each mid-air jump has its own take-off speed, in order (Melee)
  const J = S.FA.djumps, k = J ? Math.min(J.length, Math.max(1, S.FA.maxJumps - FT.jumps)) : 1;
  FT.vel.y = J ? J[k - 1] : S.FA.djump; FT.vel.x = IN.x * S.FA.djumpH; FT.vel.z = IN.z * S.FA.djumpH; FT.djN = k;
  FT.jumps--; FT.ff = false; setState('air'); FT.airAnim = 'djump'; FT.airF = 0;
  if (CHARS[S.charId].tnJump) FT.vel.y = 0;   // its clip's TransN does the rising (clips.js djRise)
  dustRing(10, 2); if (!sfx(SOUNDS_COMMON.jump, 0.4, 1.12)) sfxHop(1.35); voice('djump', 0.5);
}
// Wavedash: the fighter simply lands (normal landing lag, landing pose, then idle) while sliding in the held direction.
// WD_OVR: a fighter's own wavedash (the user's call, not Melee; its attributes untouched): speed x and landing lag x,
// also on an air dodge's landing (physics.js)
export const WD_OVR = { jigglypuff: { speed: 1.2, lag: 0.6 } };
export const wdLag = l => { const o = WD_OVR[S.charId]; return o ? Math.round(l * o.lag) : l; };
export function wavedash() {
  const sp = (S.FA.wdSpeed ?? 0.3) * ((WD_OVR[S.charId] || {}).speed || 1), m = Math.min(1, IN.mag / 0.8);
  if (IN.mag > 0.25) { FT.vel.x = IN.x / IN.mag * sp * m; FT.vel.z = IN.z / IN.mag * sp * m; } else { FT.vel.x *= 0.3; FT.vel.z *= 0.3; }
  BUF.shield = 0; BUF.jump = 0;
  setState('land'); FT.lag = wdLag(S.FA.landLag); FT.landClip = 'land'; FT.landFit = false; FT.slideT = WD_SLIDE_T; FT.slideHold = IN.mag > 0.25;
  dustRing(10, 1.8); kickDust(6, -1.5);
  if (!sfx(SOUNDS_COMMON.land, 0.3)) sfxScuff();
  if (IN.mag > 0.25) say('Wavedash'); else say('Waveland');
}
export function startAirdodge() {
  setState('airdodge');
  if (S.d2) {   // 2D: straight along the stick, up included (Melee's air dodge)
    const x = IN.x, y = IN.y || 0, m = Math.hypot(x, y);
    if (m > 0.25) FT.vel.set(x / m * 0.31, y / m * 0.31, 0); else FT.vel.set(0, 0, 0);
    FT.ff = false; return;
  }
  const dn = held('crouch');
  let hx = 0, hz = 0;
  if (IN.mag > 0.25) { hx = IN.x / IN.mag; hz = IN.z / IN.mag; }
  const h = dn && IN.mag > 0.25 ? 0.24 : 0.31;
  FT.vel.set(hx * h, dn ? (IN.mag > 0.25 ? -0.22 : -0.31) : (IN.mag > 0.25 ? -0.05 : 0), hz * h);
  FT.ff = false;
}
export function airActions() {
  if (took('jump') && FT.jumps > 0) { doubleJump(); return true; }
  if (took('shield')) { startAirdodge(); return true; }
  if (tryAerial()) return true;
  return false;
}
const ASSIST_R = 3, ASSIST_GAP = 0.9;
function driftAssist(mul) {
  if (S.d2 || IN.mag < 0.5 || FT.vel.y > 0.25) return;
  let best = null, bd = 64;
  for (const T of targets()) { const d = (T.pos.x - FT.pos.x) ** 2 + (T.pos.z - FT.pos.z) ** 2; if (d < bd) { bd = d; best = T; } }
  if (!best) return;
  const dx = best.pos.x - FT.pos.x, dz = best.pos.z - FT.pos.z, dist = Math.sqrt(bd);
  if (dist < ASSIST_GAP + 0.2 || Math.abs(wrap(IN.ang - Math.atan2(dx, dz))) > 0.8) return;   // only drifting in toward them
  // frames until it comes down to their height (fall at gravity, capped at its fall speed)
  const g = S.FA.gravity, dy = FT.pos.y - best.pos.y, vy = FT.vel.y;
  if (dy < -0.5) return;
  const disc = vy * vy + 2 * g * Math.max(0, dy); let t = (vy + Math.sqrt(disc)) / g;
  t = Math.max(4, Math.min(90, t));
  const lx = FT.pos.x + FT.vel.x * t, lz = FT.pos.z + FT.vel.z * t;
  if (Math.hypot(lx - best.pos.x, lz - best.pos.z) > ASSIST_R) return;   // not going to land near them
  const ux = dx / dist, uz = dz / dist, px = best.pos.x - ux * ASSIST_GAP, pz = best.pos.z - uz * ASSIST_GAP;
  const wx = (px - FT.pos.x) / t, wz = (pz - FT.pos.z) / t, k = 0.08 * mul;   // the velocity that lands on that spot; ease toward it
  let nx = FT.vel.x + (wx - FT.vel.x) * k, nz = FT.vel.z + (wz - FT.vel.z) * k;
  const cap = Math.max(hsp(), S.FA.airMax * mul), n = Math.hypot(nx, nz);
  if (n > cap) { nx *= cap / n; nz *= cap / n; }
  FT.vel.x = nx; FT.vel.z = nz;
}
export function airDrift(mul) {
  driftAssist(mul);
  const v0 = hsp();
  if (IN.mag > 0.25) {
    let nx = FT.vel.x + IN.x * S.FA.airAccel * mul, nz = FT.vel.z + IN.z * S.FA.airAccel * mul;
    const n = Math.hypot(nx, nz), cap = Math.max(v0, S.FA.airMax * mul);
    if (n > cap) { nx *= cap / n; nz *= cap / n; }
    FT.vel.x = nx; FT.vel.z = nz;
  } else friction(S.FA.airFriction);
  if (hsp() > S.FA.airMax) friction(S.FA.airFriction);
}
export function gravity() {
  if (BUF.crouch > 0 && !FT.grounded) FT.ffQ = FT.t;   // a crouch tap on the way up is remembered (up to 40 frames) and fast falls at the peak
  if (!FT.ff && FT.vel.y < 0 && (held('crouch') || FT.ffQ != null && FT.t - FT.ffQ < 40)) { FT.ffQ = null; FT.ff = true; if (FT.state === 'aerial') FT.hf = true; v1.copy(FT.pos).y += 1; v2.set(0, 3, 0); emit(v1, v2, matSpark, 0.25, 0.8, 0); }
  const ky = launchVY(FT.kbDir, FT.kbN);   // a launch still carrying them: the fall-speed cap leaves it alone
  FT.vel.y = FT.ff ? Math.min(ky, 0) - S.FA.fastFall : fallWithLaunch(FT.vel.y, ky, S.FA.gravity, S.FA.terminal);
}
