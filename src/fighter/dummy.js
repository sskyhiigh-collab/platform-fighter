// Training dummy: body, knockback flight and recovery
import * as THREE from 'three';
import { scene } from '../core/renderer.js';
import { rnd, v2 } from '../core/util.js';
import { groundAt, sphereVsWorld } from '../world/collision.js';
import { eyeMat } from '../core/materials.js';
import { emit, koBurst, matDust } from '../core/particles.js';
import { sfxBump, sfxHit, soundAt } from '../core/audio.js';
import { outsideBlast } from '../world/stage.js';
import { Z2 } from '../world/stage2d.js';
import { S } from '../state.js';
import { FT, fwdX, fwdZ, say } from './state.js';
import { ico, joint, lam, part } from './body.js';

// --- Training dummy: an original wobbly punching bag that takes damage and knockback ---
export const M_BAG = lam(0xd9483b), M_BAG2 = lam(0xf3ede4);
export const dRoot = new THREE.Group(); dRoot.visible = false; scene.add(dRoot);
export const dBody = joint(dRoot, 0, 0.8, 0);
part(ico(0.45), M_BAG, dBody, 0, -0.35, 0).scale.set(1, 0.9, 1);
part(new THREE.CylinderGeometry(0.33, 0.42, 0.62, 8), M_BAG2, dBody, 0, 0.15, 0);
part(new THREE.CylinderGeometry(0.35, 0.37, 0.1, 8), M_BAG, dBody, 0, 0.2, 0);
part(ico(0.27), M_BAG2, dBody, 0, 0.62, 0);
for (const side of [-1, 1]) part(ico(0.04, 0), eyeMat, dBody, side * 0.09, 0.66, 0.24);
export const DM = { held: false, pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), q: new THREE.Quaternion(), spinAxis: new THREE.Vector3(1, 0, 0), spinRate: 0, pct: 0, stun: 0, grounded: true, flash: 0, kbDir: new THREE.Vector3(), kbN: 0 };
const KB_DECAY = 0.051 * 0.115;   // melee.js: a Melee-style launch slows by this much each frame
const QI = new THREE.Quaternion(), qa = new THREE.Quaternion(), dc = new THREE.Vector3();
export const dmgEl = document.getElementById('dmg');
// ko: drop back in from above the stage, the way a K.O.'d fighter returns
export function placeDummy(ko) {
  DM.held = false;
  if (ko) DM.pos.set(0, S.d2 ? 10 : 14, S.d2 ? Z2 : 0);
  else {
    DM.pos.set(FT.pos.x + fwdX() * 3.2, FT.pos.y + 3, FT.pos.z + fwdZ() * 3.2);
    const g = groundAt(DM.pos.x, DM.pos.z, DM.pos.y + 3, DM.pos.y - 40);
    if (g) DM.pos.y = g.y; else DM.pos.set(S.d2 ? 2 : 0, 0, S.d2 ? Z2 : -4);
  }
  DM.prev.copy(DM.pos); DM.vel.set(0, 0, 0); DM.pct = 0; DM.stun = 0; DM.bury = 0; DM.kbN = 0; DM.q.identity(); DM.grounded = true;
}
export function dummyTick() {
  if (DM.flash > 0) DM.flash--;
  if (DM.held) { DM.q.slerp(QI, 0.2); return; }
  if (DM.bury > 0) {                    // buried: stuck until it pops out
    DM.prev.copy(DM.pos);
    if (--DM.bury === 0) { DM.vel.set(0, 0.16, 0); DM.grounded = false; DM.stun = 10; } else { if (DM.stun > 0) DM.stun--; return; }
  }
  DM.prev.copy(DM.pos);
  if (DM.stun > 0 && --DM.stun === 0) FT.combo = 0;
  const v = DM.vel;
  const ky = DM.kbN > 0 ? DM.kbDir.y * DM.kbN * KB_DECAY : 0;   // the fall-speed cap leaves the launch alone (melee.js)
  v.y = Math.max(-0.35, v.y - ky - 0.014) + ky;
  if (DM.kbN > 0) { DM.kbN--; v.addScaledVector(DM.kbDir, -KB_DECAY); }
  else if (!DM.grounded) { v.x *= 0.99; v.z *= 0.99; }
  DM.pos.add(v);
  if (S.d2) { DM.pos.z = Z2; v.z = 0; }   // 2D: on the plane
  DM.grounded = false;
  dc.set(DM.pos.x, DM.pos.y + 0.45, DM.pos.z);
  sphereVsWorld(dc, 0.45, (nx, ny, nz, pen) => {
    dc.x += nx * pen; dc.y += ny * pen; dc.z += nz * pen;
    const vn = v.x * nx + v.y * ny + v.z * nz;
    if (vn < 0) {
      DM.kbN = 0;
      const e = DM.stun > 0 && -vn > 0.1 ? 0.55 : ny > 0.5 ? 0 : 0.3;
      v.x -= (1 + e) * vn * nx; v.y -= (1 + e) * vn * ny; v.z -= (1 + e) * vn * nz;
      if (e > 0.4) { soundAt(DM.pos, () => sfxBump(-vn * 4)); for (let i = 0; i < 8; i++) { v2.set(rnd() - 0.5, rnd(), rnd() - 0.5).multiplyScalar(4); emit(dc, v2, matDust, 0.4, 0.7, 0.6); } }
    }
    if (ny > 0.5) DM.grounded = true;
  });
  DM.pos.set(dc.x, dc.y - 0.45, dc.z);
  if (v.y <= 0) {                       // soft platforms catch it only from above
    const g = groundAt(DM.pos.x, DM.pos.z, DM.prev.y + 0.05, DM.pos.y - 0.02);
    if (g && g.soft) { DM.pos.y = g.y; v.y = DM.stun > 0 && -v.y > 0.1 ? -v.y * 0.55 : 0; DM.grounded = true; }
  }
  if (DM.grounded) {
    const s = Math.hypot(v.x, v.z), a = DM.stun > 0 ? 0.008 : 0.02;
    if (s <= a) { v.x = 0; v.z = 0; } else { v.x *= (s - a) / s; v.z *= (s - a) / s; }
  }
  if (DM.stun > 0 && !DM.grounded) DM.q.premultiply(qa.setFromAxisAngle(DM.spinAxis, DM.spinRate));
  else DM.q.slerp(QI, 0.12);
  if (outsideBlast(DM.pos)) { koBurst(DM.pos); soundAt(DM.pos, () => sfxHit(1)); FT.kos++; FT.combo = 0; placeDummy(true); say('K.O.!'); }
}
