// Ledges and knockdown: grabbing the stage's edge and getting back on, and what happens when a tumbling fighter
// meets the floor (a tech, or knockdown and a get-up). Clips (clips.js): ledge_grab/hang, ledge_getup/roll/jump_1/2/
// attack (each with a _slow version used from 100%), knockdown_bounce/lying/hit and getup/getup_roll/getup_attack
// (each _up lying on the back, _down on the front), tech_inplace/roll/wall/ceiling. The climbs, rolls and get-ups follow
// their clip's travel (the ledge clips start from the ledge top). A character without them gets the stand-ins.
import { S } from '../state.js';
import { wrap } from '../core/util.js';
import { sfxScuff } from '../core/audio.js';
import { voice } from './sounds.js';
import { BUF, IN, held, took } from '../core/input.js';
import { CUR, FT, friction, say, setState } from './state.js';
import { clipLen, clipStep } from './clips.js';
import { STAGE_R } from '../world/stage.js';
import { D2, Z2 } from '../world/stage2d.js';
import { CHARS } from './registry.js';
import { ACTIVE, FIGHTERS } from './context.js';
import { dustRing, startMove, startRoll } from './actions.js';
import { boxes, fromFD } from './framedata.js';
import { STAND } from './poses.js';

// ---------- Ledges: the main octagon's eight edges (its corners sit at 22.5 degrees off each edge's normal) ----------
const SEG = Math.PI / 4, APO3 = STAGE_R * Math.cos(Math.PI / 8), HALF3 = STAGE_R * Math.sin(Math.PI / 8);
// 2D: the stage's two ends (edges facing +-x, centred on the plane)
let APO = APO3, HALF = HALF3, CZ = 0;
const setEdges = () => { APO = S.d2 ? D2.edge : APO3; HALF = S.d2 ? 1.2 : HALF3; CZ = S.d2 ? Z2 : 0; };
const height = () => CHARS[S.charId].height || 1.72;
// The nearest edge: phi (its outward normal's angle), d (how far out along the normal), t (how far along the edge)
function edgeOf(x, z) {
  if (S.d2) return { phi: x < 0 ? -Math.PI / 2 : Math.PI / 2, d: Math.abs(x), t: 0 };
  const phi = Math.round(Math.atan2(x, z) / SEG) * SEG, nx = Math.sin(phi), nz = Math.cos(phi);
  return { phi, d: x * nx + z * nz, t: x * nz - z * nx };
}
const own = n => clipLen(n) > 0;   // the character has this clip
const slowly = () => FT.pct >= 100;   // over 100% the ledge options are the slow ones (Melee)
// Where the fighter is while hanging (u = 0) or climbing up (u = 1: standing just inside the edge). With a hanging
// clip, the model is drawn on the ledge top (fighter.js) while the fighter (its hurtbox) hangs below
function ledgePos(u) {
  const s = u * u * (3 - 2 * u), d = APO + (own('ledge_hang') ? 0.05 : 0.32) * (1 - s) - 0.55 * s, y = -height() * 0.82 * (1 - s);
  const nx = Math.sin(FT.ledgePhi), nz = Math.cos(FT.ledgePhi);
  FT.pos.set(nx * d + nz * FT.ledgeT, y, CZ + nz * d - nx * FT.ledgeT);
}
// Falling past an edge with the hands at about ledge height grabs it. Only one fighter per stretch of ledge; the
// intangibility on grabbing comes back once the fighter has landed or been hit (so it can't be stalled for ever).
export function tryLedge() {
  if (FT.grounded || FT.vel.y > 0 || FT.ledgeCD > 0) return false;
  setEdges();
  const e = edgeOf(FT.pos.x, FT.pos.z), h = height();
  if (Math.abs(e.t) > HALF - 0.3 || e.d < APO - 0.3 || e.d > APO + 0.9 + h * 0.15) return false;
  if (FT.pos.y > -0.15 || FT.pos.y < -h * 1.15) return false;
  for (const C of FIGHTERS) if (C !== ACTIVE && C.ft.state === 'ledge' && Math.abs(C.ft.ledgePhi - e.phi) < 0.01 && Math.abs(C.ft.ledgeT - e.t) < 1.5) return false;
  FT.ledgePhi = e.phi; FT.ledgeT = Math.max(-HALF + 0.5, Math.min(HALF - 0.5, e.t));
  voice('ledge', 0.5); setState('ledge'); FT.move = null; FT.vel.set(0, 0, 0); FT.kbN = 0; FT.yaw = e.phi + Math.PI;
  FT.jumps = S.FA.maxJumps; FT.sideUsed = false; FT.ff = false;
  FT.ledgeInv = FT.ledgeFresh === false ? 0 : 30; FT.ledgeFresh = false;
  ledgePos(0); sfxScuff(); say('Ledge');
  return true;
}
function drop() { setState('air'); FT.airAnim = 'fall'; FT.airF = 99; FT.ledgeCD = 30; FT.vel.set(0, 0, 0); }
function climb(kind) { FT.climb = kind; FT.climbClip = null; FT.climbN = kind === 'stand' ? 30 : kind === 'attack' ? 20 : 16; setState('ledgeClimb'); }
// On the character's own clip: from the ledge top (the clip starts hanging), following the clip up and in
function onLedgeTop(back = 0) {
  const nx = Math.sin(FT.ledgePhi), nz = Math.cos(FT.ledgePhi), d = APO - 0.05 - back;
  FT.pos.set(nx * d + nz * FT.ledgeT, 0, CZ + nz * d - nx * FT.ledgeT); FT.vel.set(0, 0, 0);
}
function clipClimb(kind, c) {
  if (!own(c)) return false;
  onLedgeTop(); FT.climb = kind; FT.climbClip = c; FT.climbN = clipLen(c); FT.slowLedge = slowly(); setState('ledgeClimb');
  return true;
}
function ledgeAttack() {
  const n = slowly() && own('ledge_attack_slow') ? 'ledgeAttackSlow' : 'ledgeAttack';
  if (!own(n === 'ledgeAttack' ? 'ledge_attack' : 'ledge_attack_slow')) return false;
  // a move clip's travel moves the fighter on the ground (rootMotion): start in by as far as the clip ever leans
  // back out, so it never steps off the edge
  const C = S.GLB.clips[n === 'ledgeAttack' ? 'ledge_attack' : 'ledge_attack_slow'], v = C.hip ? C.hip.v : [];
  let z = C.h0[2]; for (let i = 2; i < v.length; i += 3) z = Math.min(z, v[i]);
  onLedgeTop((C.h0[2] - z) * S.GLB.model.scale.x + 0.03); FT.grounded = true; FT.ledgeCD = 0; FT.ledgeFresh = true; startMove(n);
  return true;
}
// Hanging: after a moment, toward the stage (or up) climbs, attack climbs into an attack, shield rolls in, jump leaps
// up off it, away (or down / crouch) lets go. Left hanging for 5 seconds, the fighter drops.
export function ledgeTick(f) {
  setEdges();
  FT.vel.set(0, 0, 0); ledgePos(0);
  if (f < 8) return;
  const toward = S.d2 && (IN.y || 0) > 0.6 ? 1 : IN.mag > 0.5 ? Math.cos(wrap(IN.ang - (FT.ledgePhi + Math.PI))) : 0;
  const sl = slowly() ? '_slow' : '';
  if (took('jump')) {
    if (clipClimb('jump', 'ledge_jump' + sl + '_1')) return;
    ledgePos(0.35); setState('air'); FT.airAnim = 'jump'; FT.airF = 0; FT.jumps = S.FA.maxJumps - 1; FT.ledgeCD = 20;
    FT.vel.set(-Math.sin(FT.ledgePhi) * 0.06, S.FA.fullHop, -Math.cos(FT.ledgePhi) * 0.06); dustRing(6, 1.2);
  }
  else if (took('atk') || took('smash')) { if (!ledgeAttack()) climb('attack'); }
  else if (took('shield')) { if (!clipClimb('roll', 'ledge_roll' + sl)) climb('roll'); }
  else if (took('crouch') || took('down') || toward < -0.6) drop();
  else if (toward > 0.6 || took('up')) { if (!clipClimb('stand', 'ledge_getup' + sl)) climb('stand'); }
  else if (f > 300) drop();
}
export function climbTick(f) {
  if (FT.climbClip) {
    const d = clipStep(FT.climbClip, f); FT.vel.set(0, 0, 0); FT.pos.x += d[0]; FT.pos.z += d[1];
    if (f < FT.climbN) return;
    FT.grounded = true; FT.ledgeCD = 0; FT.ledgeFresh = true; FT.climbClip = null;
    if (FT.climb !== 'jump') { setState('idle'); return; }
    // the ledge jump: up and over the edge, the second half of the clip in the air
    setState('air'); FT.grounded = false; FT.airAnim = FT.slowLedge ? 'ledgejumpslow' : 'ledgejump'; FT.airF = 0;
    FT.jumps = S.FA.maxJumps - 1; FT.ledgeCD = 20;
    FT.vel.set(-Math.sin(FT.ledgePhi) * 0.06, S.FA.fullHop, -Math.cos(FT.ledgePhi) * 0.06); dustRing(6, 1.2);
    return;
  }
  FT.vel.set(0, 0, 0); ledgePos(Math.min(1, f / FT.climbN));
  if (f < FT.climbN) return;
  FT.pos.y = 0; FT.grounded = true; FT.ledgeCD = 0; FT.ledgeFresh = true;
  const inward = FT.ledgePhi + Math.PI;
  if (FT.climb === 'attack') startMove('ledgeAttack');
  else if (FT.climb === 'roll') { FT.yaw = inward; FT.rollDir = inward; FT.rollFlip = 1; FT.rollEnd = inward + Math.PI; FT.rollClip = null; setState('roll'); sfxScuff(); }
  else setState('idle');
}

// ---------- Knockdown and teching ----------
// Shield within 20 frames before meeting a surface while tumbling or reeling is a tech: on the floor, in place or
// rolling the way the stick points; on a wall or ceiling the fighter stops against it. Missing it, a tumbling or
// hard-hitting fighter goes into knockdown.
const TECH = 20;
const TECH_IN_INV = 16;   // arena: a tech in place is intangible this long (it's over after 8 frames, clips.js TECH_IN_T)
const teched = () => FT.t - (FT.techAt ?? -999) <= TECH;
// A get-up or tech roll on the character's own clip (base + forward/back + suf): turns so the clip's forward or
// backward roll heads where the stick points (back: straight backward), then follows the clip (stateMachine.js)
function clipRoll(base, suf = '', back = false) {
  const ang = back ? FT.yaw + Math.PI : IN.ang, fwd = !back && Math.cos(wrap(ang - FT.yaw)) >= 0;
  const c = base + (fwd ? 'forward' : 'back') + suf; if (!own(c)) return false;
  const yaw = fwd ? ang : ang + Math.PI; CUR.spin += wrap(FT.yaw - yaw); FT.yaw = yaw;
  FT.rollClip = c; FT.rollDir = ang; FT.rollFlip = fwd ? 1 : -1; FT.rollEnd = yaw; setState('roll'); sfxScuff();
  return true;
}
// The fighter (in hitstun, or tumbling) hit the floor at vy. Returns true when it handled the landing.
export function hitGround(vy) {
  FT.kbN = 0; FT.jumps = S.FA.maxJumps; FT.ledgeFresh = true;
  const q = FT.techQ; FT.techQ = false;
  if (!FT.hDown && (teched() || S.arena && (held('dodge') || q))) {   // (downed in Primid Horde: no tech) (arena: holding dodge as you land is a tech too, or a dodge pressed in the hitlag, FT.techQ)
    FT.grounded = true; FT.vel.set(0, 0, 0); FT.techAt = -999; say('Tech!');
    voice('tech', 0.5);
    if (S.arena) {   // arena: only four tech rolls, in / out / left / right of the camera; no dodge lock after; in place: intangible
      BUF.dodge = 0; FT.atkLock = 0; FT.stun = 0; FT.techD = 0;
      if (IN.mag > 0.5) {
        const a0 = IN.ang, q = Math.PI / 2; FT.yaw = IN.ay; IN.ang = IN.ay + Math.round(wrap(IN.ang - IN.ay) / q) * q;
        if (!clipRoll('tech_roll_')) startRoll();
        IN.ang = a0;
      } else { setState('tech'); FT.inv = Math.max(FT.inv || 0, TECH_IN_INV); }
      return true;
    }
    if (IN.mag > 0.5) { if (!clipRoll('tech_roll_')) startRoll(); } else setState('tech');
    return true;
  }
  if (FT.tumble || -vy > 0.12) {
    FT.downU = FT.vel.x * Math.sin(FT.yaw) + FT.vel.z * Math.cos(FT.yaw) <= 0;   // knocked backwards: lands on the back
    FT.grounded = true; FT.vel.set(FT.vel.x * 0.3, 0, FT.vel.z * 0.3); FT.downStick = IN.mag < 0.3;
    setState('down'); dustRing(12, 2.2);
    return true;
  }
  return false;
}
export function wallTech(ceiling) {
  if (FT.state !== 'hitstun' && !(FT.state === 'air' && FT.airAnim === 'tumble') || !teched()) return false;
  FT.vel.set(0, ceiling ? -0.02 : 0, 0); FT.kbN = 0; FT.techAt = -999; FT.inv = Math.max(FT.inv, TECH);
  setState('air'); FT.airAnim = ceiling ? 'techceil' : 'techwall'; FT.airF = 0; say(ceiling ? 'Ceiling tech!' : 'Wall tech!');
  return true;
}
// Lying down: after the bounce, attack gets up attacking, shield or a stick push rolls (shield alone rolls back),
// jump or up stands; left alone, the fighter stands up after two seconds
export function downTick(f) {
  friction(S.FA.friction * 2);
  if (FT.hDown) return;   // (Primid Horde, downed: stays lying until revived; horde.js)
  if (IN.mag < 0.3) FT.downStick = true;
  if (f < 26) return;
  const u = FT.downU ? '_up' : '_down';
  if (took('atk') || took('smash')) startMove(FT.downU ? 'getupAttackUp' : 'getupAttackDown');
  else if (took('shield') || FT.downStick && IN.mag > 0.6) {
    if (IN.mag > 0.6) { if (!clipRoll('getup_roll_', u)) startRoll(); }
    else if (!clipRoll('getup_roll_', u, true)) { FT.rollDir = FT.yaw + Math.PI; FT.rollFlip = -1; FT.rollEnd = FT.yaw; FT.rollClip = null; setState('roll'); sfxScuff(); }
  }
  else if (took('jump') || took('up') || f > 26 + 120) { FT.resetUp = false; setState('getup'); }
}
// Intangible spells: hanging (first 30 frames of a fresh grab), climbing, a tech, a get-up, and any move's `intang`
export function recoveryIntangible() {
  const s = FT.state, f = FT.f, m = FT.move;
  return s === 'ledge' && f <= (FT.ledgeInv || 0) || s === 'ledgeClimb' || s === 'tech' && f <= TECH || s === 'getup' && f <= 22 && !FT.resetUp
    || (s === 'attack' || s === 'aerial') && m && m.intang && f >= m.intang[0] && f <= m.intang[1];
}
// The get-up attacks and ledge attacks: the character's frame data (intangible until the first hit), else a stand-in,
// the same for everyone (frame-data shape, model units)
const H = (x, dmg) => ({ bone: 0, x, y: 6, z: 0, size: 6, damage: dmg, angle: 361, baseKb: 80, kbGrowth: 50, weightDepKb: 0, element: 'normal', shieldDamage: 0, sfx: 33, hitGrounded: true, hitAirborne: true, hitboxInteraction: 3 });
const mk = (clip, clipAlt, total, hitFrames, intang) => ({ clip, clipAlt, total, iasa: total, hb: boxes({ hitFrames }).hb, keys: [[0, { ...STAND }]], intang, lagSet: true });
function fdOr(FD, n, alt) {
  const d = FD && FD[n]; if (!d || !d.hitFrames || !d.hitFrames.length) return alt;
  const m = fromFD(FD, n), h0 = m.hb.reduce((a, h) => Math.min(a, h.f[0]), 99); m.intang = [1, h0 - 1];
  return m;
}
const getupHits = [{ start: 16, end: 18, hitboxes: [H(8, 6)] }, { start: 22, end: 24, hitboxes: [H(-8, 6)] }];
export const recoveryMoves = FD => ({
  getupAttackUp: fdOr(FD, 'getup_attack_up', mk('getup_attack_up', 'dsmash', 50, getupHits, [1, 22])),
  getupAttackDown: fdOr(FD, 'getup_attack_down', mk('getup_attack_down', 'dsmash', 50, getupHits, [1, 22])),
  ledgeAttack: fdOr(FD, 'ledge_attack', mk('ledge_attack', 'ftilt_m', 40, [{ start: 10, end: 14, hitboxes: [H(9, 8)] }], [1, 12])),
  ledgeAttackSlow: fdOr(FD, 'ledge_attack_slow', mk('ledge_attack_slow', 'ftilt_m', 40, [{ start: 10, end: 14, hitboxes: [H(9, 8)] }], [1, 12])),
});
