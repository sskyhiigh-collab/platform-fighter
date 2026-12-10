// Particles (pooled low-poly shards) and shockwave rings
import * as THREE from 'three';
import { scene } from './renderer.js';
import { rnd, tmp, tmp2 } from './util.js';
import { groundAt } from '../world/collision.js';
import { BLAST } from '../world/stage.js';
import { FT } from '../fighter/state.js';
import { sfxAt } from './audio.js';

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
// Online Arena (net/authority.js) re-plays frames after each host snapshot with effects off. Another player's shot or hit
// usually first happens in such a re-play (it reaches you in the snapshot), so an event marked with fxEvent plays its
// effects and sounds the first time it is seen, re-play or not, and never again (key: who, what and their tick).
let replayFx = false, muteFn = null; const shown = new Map();
export function setReplayFx(on, mute) { replayFx = on; if (mute) muteFn = mute; if (!on && !mute) shown.clear(); }
export function fxEvent(key, fn) {
  const fresh = !shown.has(key);
  if (fresh && (!quiet || replayFx)) { shown.set(key, 1); if (shown.size > 800) shown.delete(shown.keys().next().value); }
  if (!quiet || !replayFx || !fresh) return fn();
  quiet = false; muteFn(false);
  try { return fn(); } finally { quiet = true; muteFn(true); }
}
// Online Arena: the simulation's sounds, tracers and hit cues are noted while a tick runs (fxOn), by key (whose tick, what).
// The host collects them (rec) and sends them with its snapshots; a client marks the ones it made itself and plays the
// rest when the snapshot comes (another player's shot that happened on the host before the client could predict it).
let fxOn = false, fxRec = null;
export function setFx(on, rec = null) { fxOn = on; fxRec = rec; }
export const fxIsOn = () => fxOn;
export function fxNote(key, ev) { if (!fxOn || quiet) return; fxMark(key); if (fxRec) { ev.k = key; fxRec.push(ev); } }
// the host's word on something only it decides (an achievement's K.O.: arena.js die), sent to the clients unmarked
export function fxSend(key, ev) { if (fxOn && fxRec && !quiet) { ev.k = key; fxRec.push(ev); } }
export function fxMark(key) { shown.set(key, 1); if (shown.size > 800) shown.delete(shown.keys().next().value); }
export const fxSeen = key => shown.has(key);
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

// ---------- Explosions: a bright red fireball that darkens into a rising black cloud ----------
// (a stand-in until Melee's own explosion effect is ripped). Pooled puffs, each with its own material to fade.
const puffGeo = new THREE.IcosahedronGeometry(1, 1), PUFFS = [];
for (let i = 0; i < 72; i++) {
  const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: 0xff2a10, transparent: true, opacity: 0, depthWrite: false }));
  m.visible = false; m.frustumCulled = false; scene.add(m);
  PUFFS.push({ m, t: 0, max: 1, v: new THREE.Vector3(), s0: 0, s1: 1, hot: true });
}
let puffI = 0;
const _ec = new THREE.Color(), RED = new THREE.Color(0xff2a10), HOT = new THREE.Color(0xffd27a), BLACK = new THREE.Color(0x120606);
function puff(p, v, life, s0, s1, hot) {
  const q = PUFFS[puffI = (puffI + 1) % PUFFS.length];
  q.m.position.copy(p); q.v.copy(v); q.t = q.max = life; q.s0 = s0; q.s1 = s1; q.hot = hot; q.m.visible = true;
  q.m.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6); q.m.renderOrder = hot ? 3 : 2;
}
// size: the blast's radius in metres; snd: play arena/explosion.wav (default on)
export function spawnExplosion(p, size = 1, snd = true) {
  if (snd) sfxAt('aExplosion', p, 0.9);
  if (quiet) return;
  for (let i = 0; i < 10; i++) {   // the fireball: red, bright at the start
    tmp.set(rnd() - 0.5, rnd() - 0.3, rnd() - 0.5).normalize().multiplyScalar(size * (1.2 + rnd() * 1.6));
    puff(p, tmp, 0.45 + rnd() * 0.2, size * 0.25, size * (0.55 + rnd() * 0.3), true);
  }
  for (let i = 0; i < 9; i++) {    // the smoke: black, rising and lingering
    tmp.set((rnd() - 0.5) * 1.4, 0.6 + rnd() * 0.8, (rnd() - 0.5) * 1.4).multiplyScalar(size * 0.9);
    tmp2.copy(p).addScaledVector(tmp, 0.15);
    puff(tmp2, tmp, 1.1 + rnd() * 0.6, size * 0.3, size * (0.7 + rnd() * 0.4), false);
  }
  for (let i = 0; i < 16; i++) emit(p, tmp.set(rnd() - 0.5, rnd(), rnd() - 0.5).normalize().multiplyScalar(size * (5 + rnd() * 6)), matSpark, 0.4, 0.5 + size * 0.2, 0.4);
}
export function updateExplosions(dt) {
  for (const q of PUFFS) {
    if (q.t <= 0) continue;
    q.t -= dt;
    if (q.t <= 0) { q.m.visible = false; continue; }
    const k = 1 - q.t / q.max, e = 1 - (1 - k) * (1 - k);   // eased growth
    q.m.position.addScaledVector(q.v, dt); q.v.multiplyScalar(1 - 3 * dt);
    q.m.scale.setScalar(q.s0 + (q.s1 - q.s0) * e);
    if (q.hot) { _ec.copy(HOT).lerp(RED, Math.min(1, k * 2.5)).lerp(BLACK, Math.max(0, k - 0.55) / 0.45); q.m.material.opacity = 0.95 * (1 - k * k); }
    else { q.v.y += 0.6 * dt; _ec.copy(BLACK); q.m.material.opacity = 0.85 * Math.min(1, k * 4) * (1 - k); }
    q.m.material.color.copy(_ec);
  }
}
