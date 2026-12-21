// What a fighter's hitboxes and shots can hit, and what lock-on aims at: the training dummy and the other simulated fighters
import { NET } from '../net/net.js';
import { FT } from './state.js';
import { DM } from './dummy.js';
import { ACTIVE, FIGHTERS, LOCAL, withFighter } from './context.js';
import { isIntangible } from './fighter.js';
import { CHARS } from './registry.js';
import { S } from '../state.js';
import { say } from './state.js';

export const COLORS = ['#ff5a4a', '#4aa3ff', '#ffd23f', '#5fdc7a', '#ff8c2a', '#b77cff', '#3fe0d0', '#ff6fb5'];   // player colours by slot (tags, lobby, cards)
for (let i = 4; i < 32; i++) COLORS.push(`hsl(${(i * 137.5 + 20) % 360}, ${i % 2 ? 70 : 85}%, ${i % 3 ? 62 : 52}%)`);   // Arena slots 5-32
// Teams (online Teams mode): NET.teams holds a team per slot for the match (0 Red, 1 Blue, -1 none), set from the host's
// 'start' (and 'botAdd' for a CPU joining mid-match), so every machine agrees. Teammates can't hit, grab or lock on to
// each other; outlines, name tags and the scoreboard take the team's colour.
export const TEAM_COLORS = ['#ff3b30', '#2f86ff'], TEAM_NAMES = ['Red', 'Blue'];
export const teamOf = s => NET.on && NET.teams && NET.phase !== 'lobby' && s != null && NET.teams[s] >= 0 ? NET.teams[s] : -1;
// FOE.slot: the Primid Horde's boss fighter (arena/horde-boss.js, Giga Bowser): on nobody's side
export const FOE = { slot: -1 };
export const allies = (a, b) => a != null && b != null && a !== b && (S.horde ? a !== FOE.slot && b !== FOE.slot : teamOf(a) >= 0 && teamOf(a) === teamOf(b));   // (Primid Horde: everyone's on one side)
export const HORDE_PC = '#26282d';   // (Primid Horde: every player near-black grey)
export const colorOf = s => { if (S.horde) return HORDE_PC; const t = teamOf(s); return t >= 0 ? TEAM_COLORS[t] : COLORS[s]; };
// The other fighters count unless they're intangible (dodging, respawning) or out; the dummy only offline
import { hurtGap } from './hurtboxes.js';
export function targets() {
  const out = NET.on || S.arena ? [] : [DM];
  if (NET.on && NET.phase !== 'match') return out;
  for (const C of FIGHTERS) if (C !== ACTIVE && !C.ft.dead && !allies(ACTIVE.slot, C.slot) && !withFighter(C, isIntangible)) out.push(C);
  return out;
}
// A point (with reach r) against a target's body: an upright capsule from 0.4 m to 1.4 m above its feet
// The hurtbox: a vertical segment through the body (0.4-1.4 m on a 1.72 m fighter), scaled with the fighter's height
// and widened in step, so a big fighter is hittable all the way up
export function touches(T, p, r, grab) {
  if (T.hurt) return hurtGap(T, p, grab) < r - 0.42;   // a fighter with Melee hurtboxes (hurtboxes.js): its bone capsules; r carries the old body radius (0.42) on top of the hitbox's own reach
  const k = T.ft && T.charId && CHARS[T.charId] ? (CHARS[T.charId].height || 1.72) / 1.72 : 1;
  const hy = Math.max(T.pos.y + 0.4 * k, Math.min(T.pos.y + 1.4 * k, p.y));
  const dx = p.x - T.pos.x, dy = p.y - hy, dz = p.z - T.pos.z, rr = r + 0.42 * (k - 1);
  return dx * dx + dy * dy + dz * dz < rr * rr;
}
// Lock-on target: the one picked (FT.lockT, from the input frame: 1 the dummy, slot + 2 a fighter) while it's still in,
// else the nearest one still in (the dummy counts offline); the dummy's spot if nobody is left
export const lockCode = T => T === DM ? 1 : T.slot + 2;
export function lockTarget() {
  const want = FT.lockT | 0;
  if (want === 1 && !NET.on) return DM;
  if (want >= 2) { const C = FIGHTERS.find(c => c.slot === want - 2 && c !== ACTIVE && !(c.ft && c.ft.dead) && !allies(ACTIVE.slot, c.slot)); if (C) return C; }
  let best = null, bd = Infinity;
  for (const T of NET.on ? FIGHTERS : [DM, ...FIGHTERS]) {
    if (T === ACTIVE || T.ft && T.ft.dead || T.ft && allies(ACTIVE.slot, T.slot)) continue;
    const d = T.pos.distanceToSquared(FT.pos); if (d < bd) { bd = d; best = T; }
  }
  return best || DM;
}
// ---------- Picking the lock-on target (this machine's player; S.lockT goes out in every input frame) ----------
const lockables = () => (NET.on ? FIGHTERS : [DM, ...FIGHTERS]).filter(T => T !== LOCAL && !(T.ft && T.ft.dead) && !(T.ft && LOCAL && allies(LOCAL.slot, T.slot))).sort((a, b) => lockCode(a) - lockCode(b));
const nameOf = T => T === DM ? 'Dummy' : (CHARS[T.charId] || {}).name || 'P' + (T.slot + 1);
function lockOn(T) { if (!T) return; S.lockOn = true; S.lockT = lockCode(T); say('Lock-on: ' + nameOf(T)); }
export function lockClosest() {
  const me = LOCAL ? LOCAL.pos : FT.pos;
  lockOn(lockables().reduce((b, T) => !b || T.pos.distanceToSquared(me) < b.pos.distanceToSquared(me) ? T : b, null));
}
// dir: 1 the next one, -1 the previous; not locked on yet, it picks the closest
export function lockCycle(dir) {
  const L = lockables(); if (!L.length) return;
  if (!S.lockOn) { lockClosest(); return; }
  const i = L.findIndex(T => lockCode(T) === S.lockT);
  lockOn(L[(i + dir + L.length * 2) % L.length]);
}
export function lockLastHit() { const T = lockables().find(T => lockCode(T) === S.lastHitT); if (T) lockOn(T); else lockClosest(); }
export function lockOff() { if (S.lockOn) { S.lockOn = false; say('Lock-on off'); } }
