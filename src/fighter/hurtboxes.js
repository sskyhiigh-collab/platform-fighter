// Melee's hurtboxes: capsules on the bones (characters/hurtboxes.js, from each fighter's ftData), placed every tick at
// the end of the fighter's own tick (fighter.js), from the sim's pose only, so every machine gets the same ones.
// ACTIVE.hurt: [ax, ay, az, bx, by, bz, r, grabbable] x n, world metres. targets.js touches() tests against them.
import * as THREE from 'three';
import { S } from '../state.js';
import { scene } from '../core/renderer.js';
import { HURT } from '../characters/hurtboxes.js';
import { ACTIVE, FIGHTERS } from './context.js';
import { CHARS } from './registry.js';
import { PR, rad, tallOf } from '../arena/primid.js';
import { W } from '../arena/world.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
export function computeHurt() {
  const G = S.GLB, L = HURT[S.charId];
  if (!L || !G.ready || !G.byIdx || !G.model) { ACTIVE.hurt = null; return; }
  const s = G.model.scale.x, out = ACTIVE.hurt && ACTIVE.hurt.length === L.length * 8 ? ACTIVE.hurt : (ACTIVE.hurt = new Float64Array(L.length * 8));
  let n = 0;
  for (const h of L) {
    const b = G.byIdx[h[0]]; if (!b) continue;
    b.localToWorld(_a.set(h[3], h[4], h[5])); b.localToWorld(_b.set(h[6], h[7], h[8]));
    out[n++] = _a.x; out[n++] = _a.y; out[n++] = _a.z; out[n++] = _b.x; out[n++] = _b.y; out[n++] = _b.z; out[n++] = h[9] * s; out[n++] = h[2];
  }
  ACTIVE.hurtN = n / 8;
}
// The gap from point p to the nearest hurtbox's surface (negative: inside); grab: only the grabbable ones (Melee: a
// grab box ignores hurtboxes without the flag). Infinity when the fighter has none.
export function hurtGap(T, p, grab) {
  const H = T.hurt; if (!H) return Infinity;
  let best = Infinity;
  for (let i = 0, n = T.hurtN | 0; i < n; i++) {
    const o = i * 8; if (grab && !H[o + 7]) continue;
    const ax = H[o], ay = H[o + 1], az = H[o + 2], dx = H[o + 3] - ax, dy = H[o + 4] - ay, dz = H[o + 5] - az;
    const px = p.x - ax, py = p.y - ay, pz = p.z - az, L2 = dx * dx + dy * dy + dz * dz;
    const t = L2 > 1e-9 ? Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / L2)) : 0;
    const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t, d = Math.sqrt(qx * qx + qy * qy + qz * qz) - H[o + 6];
    if (d < best) best = d;
  }
  return best;
}

// The debug view (S.showHurt: the viewer's Hurtboxes box; in a match, the H key with the hitboxes, main.js): yellow
// capsules, as Melee's. Also the shapes the hits are tested against where there are no Melee hurtboxes: a fighter's
// stand-in capsule (targets.js touches), the Primids' and citizens' upright cylinders (primid.js primidAt, world.js
// npcPoint) and Master Hand's spheres (horde-boss.js BODY.sph)
const yel = new THREE.MeshBasicMaterial({ color: 0xffe000, transparent: true, opacity: 0.4, depthWrite: false });
const sph = new THREE.SphereGeometry(1, 14, 10), cyl = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true), col = new THREE.CylinderGeometry(1, 1, 1, 14, 1), pool = [];
const UP = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
function piece(i, geo) { let m = pool[i]; if (!m || m.geometry !== geo) { if (m) scene.remove(m); m = pool[i] = new THREE.Mesh(geo, yel); m.renderOrder = 2; scene.add(m); } m.visible = true; return m; }
let k = 0;
function capsule(r) {   // _a to _b
  piece(k++, sph).position.copy(_a); pool[k - 1].scale.setScalar(r);
  piece(k++, sph).position.copy(_b); pool[k - 1].scale.setScalar(r);
  _d.subVectors(_b, _a); const len = _d.length();
  if (len > 1e-4) { const c = piece(k++, cyl); c.position.copy(_a).addScaledVector(_d, 0.5); c.scale.set(r, len, r); c.quaternion.setFromUnitVectors(UP, _d.multiplyScalar(1 / len)); }
}
function column(x, y0, y1, z, r) { const c = piece(k++, col); c.position.set(x, (y0 + y1) / 2, z); c.scale.set(r, y1 - y0, r); c.quaternion.identity(); }
export function drawHurt(on = S.showHurt) {
  k = 0;
  if (on) {
    for (const C of FIGHTERS) {
      if (C.ft.dead) continue;
      const H = C.hurt;
      if (H) for (let i = 0; i < (C.hurtN | 0); i++) { const o = i * 8; _a.set(H[o], H[o + 1], H[o + 2]); _b.set(H[o + 3], H[o + 4], H[o + 5]); capsule(H[o + 6]); }
      else {   // the stand-in: 0.4-1.4 m up, 0.42 m round, scaled with the fighter's height
        const s = (CHARS[C.charId] && CHARS[C.charId].height || 1.72) / 1.72;
        _a.set(C.pos.x, C.pos.y + 0.4 * s, C.pos.z); _b.set(C.pos.x, C.pos.y + 1.4 * s, C.pos.z); capsule(0.42 * s);
      }
    }
    for (const P of PR.list) if (P.st !== 'dead' && P.st !== 'spawn') column(P.pos.x, P.pos.y, P.pos.y + tallOf(P), P.pos.z, rad(P));
    for (const X of PR.extra) for (const s of X.sph) { piece(k++, sph).position.set(s[0], s[1], s[2]); pool[k - 1].scale.setScalar(s[3]); }
    if (W.on) for (const N of W.npcs) if (N.alive) column(N.pos.x, N.pos.y, N.pos.y + 1.85, N.pos.z, 0.4);
  }
  for (let i = k; i < pool.length; i++) if (pool[i]) pool[i].visible = false;
}
