// Melee-style hit maths, for hitboxes that carry Melee knockback values (kbg: knockback growth, bkb: base knockback,
// wdsk: weight-dependent set knockback). Knockback is in Melee's units; MU converts Melee distance units to metres
// (about the ratio of a fighter's height and run speed here to Melee's).
import { S } from '../state.js';
export const MU = 0.115;
export const KB_DECAY = 0.051 * MU;          // launch speed lost per frame (Melee: 0.051 units/frame)
export const meleeWeight = FA => 100 * (FA.weight || 1);
// pct: the target's damage before this hit; d: this hit's damage; w: the target's weight (100 is average)
export function meleeKnockback(h, d, pct, w) {
  const p = pct + d, wf = 200 / (w + 100) * 1.4;
  const kb = h.wdsk ? ((1 + h.wdsk * 10 / 20) * wf + 18) * h.kbg / 100 + h.bkb
                    : ((p / 10 + p * d / 20) * wf + 18) * h.kbg / 100 + h.bkb;
  return Math.min(2500, kb);
}
// 361 (the "Sakurai angle"): flat for weak hits on the ground, 44 degrees for strong ones, 45 in the air
export const meleeAngle = (a, kb, grounded) => a !== 361 ? a : grounded ? (kb < 32 ? 0 : 44) : 45;
export const launchSpeed = kb => kb * 0.03 * MU;                       // metres per frame
// Hitstun tuning for the whole game: every hit's hitstun is scaled by HITSTUN_MUL (Melee's kb * 0.4 felt too short
// here, where gravity and launches are scaled up), and throws get THROW_HITSTUN_MUL on top, so they lead into follow-ups
// 2D mode uses Melee's own hitstun (x1, throws x1): the 3D boost felt far too long side-on.
export const HITSTUN_MUL = 1.5, THROW_HITSTUN_MUL = 2;
const stunMul = () => S.d2 ? 1 : HITSTUN_MUL;
export const throwStunMul = () => S.d2 ? 1 : THROW_HITSTUN_MUL;
export const meleeHitstun = kb => Math.max(1, Math.floor(kb * 0.4 * stunMul()));
// The old (non-Melee) knockback's hitstun, scaled the same way
export const oldHitstun = kb => Math.round((8 + kb * 60) * stunMul());
// A slam that bounces off the floor (knockdown): pops the target up at least this fast (m/frame), tumbling
export const BOUNCE_VY = 0.2;
export const meleeHitlag = (d, el) => Math.min(20, Math.floor((d / 3 + 3) * (el === 'electric' ? 1.5 : 1)));
export const meleeShieldstun = d => Math.floor((d + 4.45) / 2.235);
export const TUMBLE_KB = 80;
// Crouch cancel: a crouching fighter takes 2/3 of the knockback (Melee)
export const CC_MUL = 2 / 3;
// DI: at the end of hitlag the victim's stick turns the launch by up to DI_MAX, scaled by how much of the stick is
// perpendicular to it (Melee: 18 degrees). In 3D the stick lies flat, so on a sideways launch it swings the launch left /
// right, and on an upward launch it tilts it toward the stick.
export const DI_MAX = 18 * Math.PI / 180;
// In 2D the stick is up / down / left / right in the plane (sy: up), as in Melee.
export function applyDI(vel, dir, sx, sz, sy = 0) {
  const m = Math.hypot(sx, sy, sz); if (m < 0.2) return;
  const d = sx * dir.x + sy * dir.y + sz * dir.z, px = sx - d * dir.x, py = sy - d * dir.y, pz = sz - d * dir.z, pm = Math.hypot(px, py, pz);
  if (pm < 1e-4) return;
  const th = DI_MAX * Math.min(1, pm), c = Math.cos(th), s = Math.sin(th) / pm, sp = vel.length();
  dir.set(dir.x * c + px * s, dir.y * c + py * s, dir.z * c + pz * s).normalize();
  vel.copy(dir).multiplyScalar(sp);
}
// What's left of a launch's vertical speed (it slows by KB_DECAY a frame along its direction). Melee's fall-speed cap
// only limits a fighter's own falling, not the launch, so a spike can send someone down faster than they can fall.
export const launchVY = (dir, n) => n > 0 ? dir.y * n * KB_DECAY : 0;
// Gravity with that cap: vy is the whole vertical speed, ky the launch's share of it
export const fallWithLaunch = (vy, ky, g, term) => Math.max(-term, vy - ky - g) + ky;
// The victim's flinch: how hard (1-3) and where on the body (by the hit's height up the target)
export const flinchLevel = kb => kb < 30 ? 1 : kb < 60 ? 2 : 3;
export const flinchHeight = rel => rel < 0.4 ? 'low' : rel < 0.7 ? 'mid' : 'high';
