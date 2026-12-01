// Ledges and knockdown: grabbing the stage's edge and getting back on, and what happens when a tumbling fighter
// meets the floor (a tech, or knockdown and a get-up). Clips: each state plays its own clip when the character has
// one (ledge_hang, ledge_getup, ledge_attack, down_bounce, down_wait, getup, getup_attack, tech), else a stand-in.
import { S } from '../state.js';
import { wrap } from '../core/util.js';
import { sfxScuff } from '../core/audio.js';
import { IN, took } from '../core/input.js';
import { FT, friction, say, setState } from './state.js';
import { STAGE_R } from '../world/stage.js';
import { CHARS } from './registry.js';
import { ACTIVE, FIGHTERS } from './context.js';
import { dustRing, startMove, startRoll } from './actions.js';
import { boxes } from './framedata.js';
import { STAND } from './poses.js';

// ---------- Ledges: the main octagon's eight edges (its corners sit at 22.5 degrees off each edge's normal) ----------
const SEG = Math.PI / 4, APO = STAGE_R * Math.cos(Math.PI / 8), HALF = STAGE_R * Math.sin(Math.PI / 8);
const height = () => CHARS[S.charId].height || 1.72;
// The nearest edge: phi (its outward normal's angle), d (how far out along the normal), t (how far along the edge)
function edgeOf(x, z) {
  const phi = Math.round(Math.atan2(x, z) / SEG) * SEG, nx = Math.sin(phi), nz = Math.cos(phi);
  return { phi, d: x * nx + z * nz, t: x * nz - z * nx };
}
// Where the fighter is while hanging (u = 0) or climbing up (u = 1: standing just inside the edge)
function ledgePos(u) {
  const s = u * u * (3 - 2 * u), d = APO + 0.32 * (1 - s) - 0.55 * s, y = -height() * 0.82 * (1 - s);
  const nx = Math.sin(FT.ledgePhi), nz = Math.cos(FT.ledgePhi);
  FT.pos.set(nx * d + nz * FT.ledgeT, y, nz * d - nx * FT.ledgeT);
}
// Falling past an edge with the hands at about ledge height grabs it. Only one fighter per stretch of ledge; the
// intangibility on grabbing comes back once the fighter has landed or been hit (so it can't be stalled for ever).
export function tryLedge() {
  if (FT.grounded || FT.vel.y > 0 || FT.ledgeCD > 0) return false;
  const e = edgeOf(FT.pos.x, FT.pos.z), h = height();
  if (Math.abs(e.t) > HALF - 0.3 || e.d < APO - 0.3 || e.d > APO + 0.9 + h * 0.15) return false;
  if (FT.pos.y > -0.15 || FT.pos.y < -h * 1.15) return false;
  for (const C of FIGHTERS) if (C !== ACTIVE && C.ft.state === 'ledge' && Math.abs(C.ft.ledgePhi - e.phi) < 0.01 && Math.abs(C.ft.ledgeT - e.t) < 1.5) return false;
  FT.ledgePhi = e.phi; FT.ledgeT = Math.max(-HALF + 0.5, Math.min(HALF - 0.5, e.t));
  setState('ledge'); FT.move = null; FT.vel.set(0, 0, 0); FT.kbN = 0; FT.yaw = e.phi + Math.PI;
  FT.jumps = S.FA.maxJumps; FT.sideUsed = false; FT.ff = false;
  FT.ledgeInv = FT.ledgeFresh === false ? 0 : 30; FT.ledgeFresh = false;
  ledgePos(0); sfxScuff(); say('Ledge');
  return true;
}
function drop() { setState('air'); FT.airAnim = 'fall'; FT.airF = 99; FT.ledgeCD = 30; FT.vel.set(0, 0, 0); }
function climb(kind) { FT.climb = kind; FT.climbN = kind === 'stand' ? 30 : kind === 'attack' ? 20 : 16; setState('ledgeClimb'); }
// Hanging: after a moment, toward the stage (or up) climbs, attack climbs into an attack, shield rolls in, jump leaps
// up off it, away (or down / crouch) lets go. Left hanging for 5 seconds, the fighter drops.
export function ledgeTick(f) {
  FT.vel.set(0, 0, 0); ledgePos(0);
  if (f < 8) return;
  const toward = IN.mag > 0.5 ? Math.cos(wrap(IN.ang - (FT.ledgePhi + Math.PI))) : 0;
  if (took('jump')) {
    ledgePos(0.35); setState('air'); FT.airAnim = 'jump'; FT.airF = 0; FT.jumps = S.FA.maxJumps - 1; FT.ledgeCD = 20;
    FT.vel.set(-Math.sin(FT.ledgePhi) * 0.06, S.FA.fullHop, -Math.cos(FT.ledgePhi) * 0.06); dustRing(6, 1.2);
  }
  else if (took('atk') || took('smash')) climb('attack');
  else if (took('shield')) climb('roll');
  else if (took('crouch') || took('down') || toward < -0.6) drop();
  else if (toward > 0.6 || took('up')) climb('stand');
  else if (f > 300) drop();
}
export function climbTick(f) {
  FT.vel.set(0, 0, 0); ledgePos(Math.min(1, f / FT.climbN));
  if (f < FT.climbN) return;
  FT.pos.y = 0; FT.grounded = true; FT.ledgeCD = 0; FT.ledgeFresh = true;
  const inward = FT.ledgePhi + Math.PI;
  if (FT.climb === 'attack') startMove('ledgeAttack');
  else if (FT.climb === 'roll') { FT.yaw = inward; FT.rollDir = inward; FT.rollFlip = 1; FT.rollEnd = inward + Math.PI; setState('roll'); sfxScuff(); }
  else setState('idle');
}

// ---------- Knockdown and teching ----------
// Shield within 20 frames before meeting a surface while tumbling or reeling is a tech: on the floor, in place or
// rolling the way the stick points; on a wall or ceiling the fighter stops against it. Missing it, a tumbling or
// hard-hitting fighter goes into knockdown.
const TECH = 20;
const teched = () => FT.t - (FT.techAt ?? -999) <= TECH;
// The fighter (in hitstun, or tumbling) hit the floor at vy. Returns true when it handled the landing.
export function hitGround(vy) {
  FT.kbN = 0; FT.jumps = S.FA.maxJumps; FT.ledgeFresh = true;
  if (teched()) {
    FT.grounded = true; FT.vel.set(0, 0, 0); FT.techAt = -999; say('Tech!');
    if (IN.mag > 0.5) startRoll(); else setState('tech');
    return true;
  }
  if (FT.tumble || -vy > 0.12) {
    FT.grounded = true; FT.vel.set(FT.vel.x * 0.3, 0, FT.vel.z * 0.3); FT.downStick = IN.mag < 0.3;
    setState('down'); dustRing(12, 2.2);
    return true;
  }
  return false;
}
export function wallTech(ceiling) {
  if (FT.state !== 'hitstun' && !(FT.state === 'air' && FT.airAnim === 'tumble') || !teched()) return false;
  FT.vel.set(0, ceiling ? -0.02 : 0, 0); FT.kbN = 0; FT.techAt = -999; FT.inv = Math.max(FT.inv, TECH);
  setState('air'); FT.airAnim = 'fall'; FT.airF = 99; say(ceiling ? 'Ceiling tech!' : 'Wall tech!');
  return true;
}
// Lying down: after the bounce, attack gets up attacking, shield or a stick push rolls (shield alone rolls back),
// jump or up stands; left alone, the fighter stands up after two seconds
export function downTick(f) {
  friction(S.FA.friction * 2);
  if (IN.mag < 0.3) FT.downStick = true;
  if (f < 26) return;
  if (took('atk') || took('smash')) startMove('getupAttack');
  else if (took('shield') || FT.downStick && IN.mag > 0.6) {
    if (IN.mag > 0.6) startRoll();
    else { FT.rollDir = FT.yaw + Math.PI; FT.rollFlip = -1; FT.rollEnd = FT.yaw; setState('roll'); }
    sfxScuff();
  }
  else if (took('jump') || took('up') || f > 26 + 120) setState('getup');
}
// Intangible spells: hanging (first 30 frames of a fresh grab), climbing, a tech, a get-up, and any move's `intang`
export function recoveryIntangible() {
  const s = FT.state, f = FT.f, m = FT.move;
  return s === 'ledge' && f <= (FT.ledgeInv || 0) || s === 'ledgeClimb' || s === 'tech' && f <= TECH || s === 'getup' && f <= 22
    || (s === 'attack' || s === 'aerial') && m && m.intang && f >= m.intang[0] && f <= m.intang[1];
}
// The get-up attack (front, then back) and the ledge attack, the same for everyone (frame-data shape, model units)
const H = (x, dmg) => ({ bone: 0, x, y: 6, z: 0, size: 6, damage: dmg, angle: 361, baseKb: 80, kbGrowth: 50, weightDepKb: 0, element: 'normal', shieldDamage: 0, sfx: 33, hitGrounded: true, hitAirborne: true, hitboxInteraction: 3 });
const mk = (clip, clipAlt, total, hitFrames, intang) => ({ clip, clipAlt, total, iasa: total, hb: boxes({ hitFrames }).hb, keys: [[0, { ...STAND }]], intang, lagSet: true });
export const recoveryMoves = () => ({
  getupAttack: mk('getup_attack', 'dsmash', 50, [{ start: 16, end: 18, hitboxes: [H(8, 6)] }, { start: 22, end: 24, hitboxes: [H(-8, 6)] }], [1, 22]),
  ledgeAttack: mk('ledge_attack', 'ftilt_m', 40, [{ start: 10, end: 14, hitboxes: [H(9, 8)] }], [1, 12]),
});
