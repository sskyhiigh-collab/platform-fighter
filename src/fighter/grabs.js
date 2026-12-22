// Grabs and throws: grab keyframes, grabSet(), grab/hold/release, grab hitbox tick
import * as THREE from 'three';
import { S } from '../state.js';
import { srnd, v1 } from '../core/util.js';
import { spawnRing } from '../core/particles.js';
import { sfxHit, sfxScuff } from '../core/audio.js';
import { IN, took } from '../core/input.js';
import { FT, faceTarget, fwdX, fwdZ, hsp, say, setState } from './state.js';
import { HOLD, STAND } from './poses.js';
import { jointWorld } from './rig.js';
import { CHARS } from './registry.js';
import { dustRing, startMove } from './actions.js';
import { DM } from './dummy.js';
import { hitDummy } from './hitboxes.js';
import { ACTIVE, withFighter } from './context.js';
import { beGrabbed, releasedFrom } from './takeHit.js';

// ======================= Grabs and throws (shared shape, per-fighter numbers) =======================
// grab: [first, last] active frames; reach: how far in front the grab box sits. A caught dummy is held in front;
// throw: the release frame (f) and the launch it gets (same fields as a hitbox). grip: the joint carrying the dummy.
export const GRAB_KEYS = [[0, {}], [4, { lean: 0.3, aLf: 0.5, aRf: 0.5, aLe: 1.4, aRe: 1.4, y: -0.03 }], [7, { lean: 0.42, hP: -0.25, aLf: 1.45, aRf: 1.45, aLe: 0.1, aRe: 0.1, aLo: -0.05, aRo: -0.05, lLf: 0.6, lLk: 0.7, lRf: -0.45, lRk: 0.3, y: -0.08 }], [12, { lean: 0.42, hP: -0.25, aLf: 1.4, aRf: 1.4, aLe: 0.15, aRe: 0.15, lLf: 0.6, lLk: 0.7, lRf: -0.45, lRk: 0.3, y: -0.08 }], [28, {}]];
export function grabSet(t) {
  const set = {
    grab: { total: 30, iasa: 30, grab: [7, 8], reach: 0.85, hb: [], keys: GRAB_KEYS },
    dashgrab: { total: 40, iasa: 40, grab: [11, 12], reach: 1.05, fric: 0.45, hb: [], keys: GRAB_KEYS.map(([f, o]) => [f === 0 ? 0 : f + 4, { ...o, lean: (o.lean || 0) * 1.3 }]) },
    ...t,
  };
  for (const [n, m] of Object.entries(set)) {
    m.name = n; if (!m.keys) continue;
    const base = n.endsWith('grab') ? STAND : HOLD;   // grabs start from standing, throws from the hold
    m.keys = m.keys.map(([f, o], i) => [f, i === 0 ? { ...base } : { ...base, ...o }]);
  }
  return set;
}
export function tryGrab(ctx) {
  if (!took('grab')) return false;
  if (FT.lock) { faceTarget(); const sp = hsp(); if (ctx === 'dash' || ctx === 'run') { FT.vel.x = fwdX() * sp; FT.vel.z = fwdZ() * sp; } }
  else if (IN.mag > 0.3 && ctx !== 'dash' && ctx !== 'run') FT.yaw = IN.ang;
  startMove('grab'); return true;   // the standing grab from a dash or run too (no dash grab, the user's choice)
}
// What I'm holding: the dummy (DM.held) or another player (GRIP.P). gp: where the held one goes this tick.
export let GRIP = { P: null, gp: new THREE.Vector3() };
let GP = GRIP.gp;
export function bindGrip(g) { GRIP = g; GP = g.gp; }
// GRIP.P: the other fighter I'm holding (null: nobody, or the dummy if DM.held)
export function freeHeld(hx, hz) {
  const P = GRIP.P; GRIP.P = null;
  if (!P) { DM.held = false; return; }
  withFighter(P, () => releasedFrom(hx, hz));
}
function letGo() { if (GRIP.P) GRIP.P = null; else DM.held = false; }
// Take hold of T (a fighter or the dummy) without changing my own state (a command grab carries on with its move)
export function seize(T = DM) {
  if (T.ft) { GRIP.P = T; GP.set(FT.pos.x + fwdX() * 0.75, FT.pos.y, FT.pos.z + fwdZ() * 0.75); const by = ACTIVE.slot; withFighter(T, () => beGrabbed(by)); }
  else { DM.held = true; DM.vel.set(0, 0, 0); DM.kbN = 0; DM.stun = 0; DM.grounded = true; }
}
export function startHold(T = DM) {
  setState('hold');
  seize(T);
  FT.reel = 0; FT.holdT = 90 + Math.round(T.pct); FT.pf = 0; FT.pmN = 0; FT.stickReset = IN.mag < 0.3; FT.move = null;
  sfxScuff(); sfxHit(0.1); S.hitstop = 3;
}
export function grabRelease() {
  if (GRIP.P) freeHeld(fwdX(), fwdZ());
  else { DM.held = false; DM.vel.set(fwdX() * 0.12, 0.1, fwdZ() * 0.12); DM.grounded = false; }
  FT.vel.x = -fwdX() * 0.08; FT.vel.z = -fwdZ() * 0.08;
  if (!FT.grounded) { setState('air'); FT.airAnim = 'fall'; FT.airF = 99; say('Grab release'); return; }   // (out of a falling cargo carry)
  setState('land'); FT.lag = 14; FT.landClip = 'grab_release'; FT.landFit = false; say('Grab release');
}
// A pummel: damage only
export function pummelHit(dmg) {
  if (GRIP.P) withFighter(GRIP.P, () => { FT.pct += dmg; FT.pumT = 20; });
  else { DM.pct += dmg; DM.flash = 8; }
}
export const heldPos = () => GRIP.P ? GRIP.P.pos : DM.pos;
// Keeps the held target in front of the fighter (or in the throwing hand) and launches it on the throw's release frame
export function grabTick() {
  const T = GRIP.P || (DM.held ? DM : null); if (!T) return;
  const m = FT.move, throwing = (FT.state === 'attack' || FT.state === 'aerial') && m && (m.throw || m.carry || m.grip);
  const put = () => { if (T === DM) DM.pos.copy(GP); };
  if (FT.state === 'carry') { GP.set(FT.pos.x, FT.pos.y + 1.35 * (S.GLB.ready ? (CHARS[S.charId].height || 1.72) / 1.72 : CHARS[S.charId].scale || 1), FT.pos.z); put(); return; }
  if (FT.state !== 'hold' && !throwing) { freeHeld(0, 0); return; }
  if (!throwing) {
    const sh = FT.pf > 8 ? (srnd() - 0.5) * 0.06 : 0;
    const r = FT.reel > 0 ? FT.reel : 0;   // caught by a tether claw: reeled in from where it caught them
    if (r) FT.reel = Math.max(0, r - 0.18);
    GP.set(FT.pos.x + fwdX() * (0.75 + r) + sh, FT.pos.y, FT.pos.z + fwdZ() * (0.75 + r) + sh); put();
    return;
  }
  if (m.gpAt) { m.gpAt(GP); put(); return; }   // the move places the held one itself (Incineroar's Alolan Whip: thrown out and back)
  jointWorld(m.grip || 'fistR', GP); GP.y = FT.grounded ? Math.max(FT.pos.y, GP.y - 0.75) : GP.y - 0.75; put();   // the target's middle sits at the hand
  if (m.throw && FT.f >= m.throw.f) {
    letGo(); FT.hit.clear(); FT.charge = 0; FT.thrownT = T;   // thrownT: what a throw's shots aim at
    if (m.slam) { GP.y = FT.pos.y; put(); spawnRing(v1.set(GP.x, GP.y + 0.1, GP.z), 0.9); dustRing(10, 2.5); }
    v1.copy(GP).y += 0.8;
    hitDummy({ g: 0, ...m.throw, thr: true }, v1, T);   // thr: throws get extra hitstun (melee.js)
    if (m.onThrow) m.onThrow();
  }
}
