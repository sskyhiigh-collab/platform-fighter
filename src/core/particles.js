// Particles (pooled low-poly shards) and shockwave rings
import * as THREE from 'three';
import { scene } from './renderer.js';
import { rnd, tmp, tmp2 } from './util.js';
import { groundAt } from '../world/collision.js';
import { BLAST } from '../world/stage.js';
import { FT } from '../fighter/state.js';

// ---------- Particles (pooled low-poly shards) ----------
const shardGeo = new THREE.TetrahedronGeometry(0.12, 0);
export const matDust = new THREE.MeshLambertMaterial({ color: 0xd9cbb2, flatShading: true });
export const matSpark = new THREE.MeshBasicMaterial({ color: 0xffc04a });
const POOL = 360, parts = [];
for (let i = 0; i < POOL; i++) {
  const m = new THREE.Mesh(shardGeo, matDust); m.visible = false; scene.add(m);
  parts.push({ m, v: new THREE.Vector3(), life: 0, max: 1, size: 1, grav: 1, spin: new THREE.Vector3() });
}
let pIdx = 0;
let quiet = false;
export function setQuiet(q) { quiet = q; }
export const isQuiet = () => quiet;   // a rollback re-run is under way: no new effects   // rollback re-simulation: no new particles
export function emit(p, v, mat, life, size, grav) {
  if (quiet) return;
  const q = parts[pIdx = (pIdx + 1) % POOL];
  q.m.material = mat; q.m.position.copy(p); q.v.copy(v);
  q.life = q.max = life; q.size = size; q.grav = grav; q.m.visible = true;
  q.spin.set(rnd() * 10 - 5, rnd() * 10 - 5, rnd() * 10 - 5);
}
export function updateParticles(dt) {
  for (const q of parts) {
    if (q.life <= 0) continue;
    q.life -= dt;
    if (q.life <= 0) { q.m.visible = false; continue; }
    q.v.y -= 14 * q.grav * dt;
    q.v.multiplyScalar(1 - 2.5 * dt);
    q.m.position.addScaledVector(q.v, dt);
    if (q.v.y < 0) { const g = groundAt(q.m.position.x, q.m.position.z, q.m.position.y + 0.3, q.m.position.y - 0.02); if (g) { q.m.position.y = g.y + 0.02; q.v.y *= -0.3; } }
    q.m.rotation.x += q.spin.x * dt; q.m.rotation.y += q.spin.y * dt;
    q.m.scale.setScalar(q.size * (q.life / q.max));
  }
}

// Shockwave rings for big hits
export const matVolt = new THREE.MeshBasicMaterial({ color: 0x3a6bff });
const rings = [];
for (let i = 0; i < 4; i++) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 6, 28), new THREE.MeshBasicMaterial({ color: 0x8fe3ff, transparent: true, opacity: 0, depthWrite: false }));
  m.visible = false; scene.add(m); rings.push({ m, t: 0, max: 0.35, s: 1 });
}
let ringI = 0;
export function spawnRing(p, size) {
  if (quiet) return;
  const r = rings[ringI = (ringI + 1) % rings.length];
  r.m.position.copy(p); r.m.rotation.set(0, FT.yaw, 0); r.t = r.max; r.s = size; r.m.visible = true;
}
export function updateRings(dt) {
  for (const r of rings) {
    if (r.t <= 0) continue;
    r.t -= dt;
    if (r.t <= 0) { r.m.visible = false; continue; }
    const k = 1 - r.t / r.max;
    r.m.scale.setScalar(r.s * (0.3 + k)); r.m.material.opacity = 0.8 * (1 - k);
  }
}

// K.O.: a bright blast where the fighter left, pulled back inside the blastzone so it's on screen
const koP = new THREE.Vector3();
export function koBurst(p) {
  const d = Math.hypot(p.x, p.z), k = d > BLAST.r - 3 ? (BLAST.r - 3) / d : 1;
  koP.set(p.x * k, Math.max(BLAST.bottom + 3, Math.min(BLAST.top - 3, p.y)), p.z * k);
  for (let i = 0; i < 60; i++) {
    tmp2.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(8 + rnd() * 18);
    tmp2.x -= koP.x * 0.4; tmp2.y -= koP.y * 0.4; tmp2.z -= koP.z * 0.4;   // spray back toward the stage
    emit(koP, tmp2, rnd() > 0.4 ? matSpark : matVolt, 0.7 + rnd() * 0.6, 1.5 + rnd() * 2, 0.1);
  }
  spawnRing(koP, 6);
}
