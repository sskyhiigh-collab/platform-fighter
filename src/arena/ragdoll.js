// Ragdolls: verlet particles at a skeleton's main joints, held together by distance constraints, with the bones turned
// to follow them. Visual only (not part of the rolled-back game state, like the citizens): fighters' bodies on a K.O.
// (pulled a little toward the K.O. animation's pose while the fighter is down), and citizens' corpses (Red Mesa), whose
// parts take damage and burst off one by one; the body stays until its torso goes.
import * as THREE from 'three';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { S } from '../state.js';
import { camera, scene } from '../core/renderer.js';
import { groundAt, sphereVsWorld } from '../world/collision.js';
import { FIGHTERS, withFighter } from '../fighter/context.js';
import { RIGS } from '../fighter/rig.js';

export const RAGS = [];
const GRP = new THREE.Group(); scene.add(GRP);
const STEP = 1 / 60, GRAV = 0.0042, DAMP = 0.996;   // m per step squared (a bit over 9.8 m/s², for weight), velocity kept per step

// Particles: the rig joints (rig.js RIGS keys), plus a point above the head that gives it a direction
const K = ['hips', 'torso', 'head', 'headTop', 'shL', 'elL', 'fistL', 'shR', 'elR', 'fistR', 'hipL', 'knL', 'footL', 'hipR', 'knR', 'footR', 'toeL', 'toeR'];
const [H, C, HD, HT, SL, EL, FL, SR, ER, FR, HL, KL, FTL, HR, KR, FTR, TL, TR] = K.map((_, i) => i), N = K.length;
// Collision radii: how far each joint sits inside the body's surface (a body lying flat rests on all of them at once)
const RAD = [0.1, 0.1, 0.1, 0.09, 0.07, 0.06, 0.05, 0.07, 0.06, 0.05, 0.08, 0.07, 0.06, 0.08, 0.07, 0.06, 0.04, 0.04];
const TORSO = [H, C, SL, SR, HL, HR];   // one rigid block (shape-matched each iteration), so the limbs leave it where the bones do
const LINKS = [];   // [a, b, stiffness]: the head a stiff-ish block on the torso, the limbs chains
// (the chest and shoulders are nearly in a line, so the hips hold the head from swinging round it)
LINKS.push([C, HD, 1], [SL, HD, 0.5], [SR, HD, 0.5], [H, HD, 0.8], [HD, HT, 1], [C, HT, 0.6], [SL, HT, 0.4], [SR, HT, 0.4], [H, HT, 0.6],
  [SL, EL, 1], [EL, FL, 1], [SR, ER, 1], [ER, FR, 1],
  [HL, KL, 1], [KL, FTL, 1], [FTL, TL, 1], [KL, TL, 1], [HR, KR, 1], [KR, FTR, 1], [FTR, TR, 1], [KR, TR, 1]);
// [a, mid, b, f]: a and b stay at least f of the chain's length apart (no limb folds flat through itself)
const MINS = [[SL, EL, FL, 0.35], [SR, ER, FR, 0.35], [HL, KL, FTL, 0.45], [HR, KR, FTR, 0.45], [C, HL, KL, 0.7], [C, HR, KR, 0.7]];
// Bone directions: [from, to, parent rotation]; p: the pelvis's frame, c: the chest's
const SEGS = [['head', HD, HT, 'c'], ['uaL', SL, EL, 'c'], ['faL', EL, FL, 'uaL'], ['uaR', SR, ER, 'c'], ['faR', ER, FR, 'uaR'],
  ['thL', HL, KL, 'p'], ['caL', KL, FTL, 'thL'], ['ftL', FTL, TL, 'caL'], ['thR', HR, KR, 'p'], ['caR', KR, FTR, 'thR'], ['ftR', FTR, TR, 'caR']];
const DRIVE = { head: 'head', shL: 'uaL', elL: 'faL', fistL: 'faL', shR: 'uaR', elR: 'faR', fistR: 'faR', hipL: 'thL', knL: 'caL', footL: 'ftL', hipR: 'thR', knR: 'caR', footR: 'ftR' };
// Parts that can be shot off: the segment that is hit, the bone that collapses, the particles that go with it
export const PARTS = {
  head: { seg: [HD, HT], r: 0.13, bone: 'head', ps: [HD, HT], hp: 10 },
  armL: { seg: [SL, EL], r: 0.075, bone: 'shL', ps: [EL, FL], hp: 10, kids: ['handL'] },
  handL: { seg: [EL, FL], r: 0.065, bone: 'elL', ps: [FL], hp: 7 },
  armR: { seg: [SR, ER], r: 0.075, bone: 'shR', ps: [ER, FR], hp: 10, kids: ['handR'] },
  handR: { seg: [ER, FR], r: 0.065, bone: 'elR', ps: [FR], hp: 7 },
  legL: { seg: [HL, KL], r: 0.1, bone: 'hipL', ps: [KL, FTL, TL], hp: 14, kids: ['footL'] },
  footL: { seg: [KL, FTL], r: 0.08, bone: 'knL', ps: [FTL, TL], hp: 10 },
  legR: { seg: [HR, KR], r: 0.1, bone: 'hipR', ps: [KR, FTR, TR], hp: 14, kids: ['footR'] },
  footR: { seg: [KR, FTR], r: 0.08, bone: 'knR', ps: [FTR, TR], hp: 10 },
  torso: { seg: [H, C], r: 0.2, hp: 45 },
};

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _F = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const P = (R, i, out) => out.set(R.p[i * 3], R.p[i * 3 + 1], R.p[i * 3 + 2]);
const dist = (R, a, b) => P(R, a, _a).distanceTo(P(R, b, _b));
function basis(R, a, b, c, d, out) {   // x along a->b (left to right), y along c->d (up) made square to it
  P(R, b, _a).sub(P(R, a, _b)).normalize();
  P(R, d, _c).sub(P(R, c, _d)); _c.addScaledVector(_a, -_a.dot(_c)).normalize();
  _d.crossVectors(_a, _c); _m.makeBasis(_a, _c, _d); return out.setFromRotationMatrix(_m);
}

function tbasis(R, out) {   // the torso's frame from all six of its points: across both pairs, up the middle
  P(R, HR, _a).sub(P(R, HL, _b)).add(P(R, SR, _c).sub(P(R, SL, _b))).normalize();
  P(R, C, _c).sub(P(R, H, _b)).add(P(R, SL, _d).add(P(R, SR, _b)).sub(P(R, HL, _b)).sub(P(R, HR, _b)).multiplyScalar(0.5));
  _c.addScaledVector(_a, -_a.dot(_c)).normalize();
  _d.crossVectors(_a, _c); _m.makeBasis(_a, _c, _d); return out.setFromRotationMatrix(_m);
}
// A ragdoll copied from src (a posed model) and its bones (map: RIGS-style names). Returns null when the rig lacks a joint.
// opt: kind, vel (m/step), life (frames; null: until let go), drive() ({ bones } of the live pose, or null when done),
// parts (true: parts that can be shot off), onGib(R, part, at, dir)
export function makeRagdoll(src, map, opt = {}) {
  src.updateMatrixWorld(true);
  const m = SkeletonUtils.clone(src);
  src.matrixWorld.decompose(m.position, m.quaternion, m.scale);
  GRP.add(m); m.updateMatrixWorld(true);
  const B = {};
  for (const k of K) if (k !== 'headTop') { B[k] = map[k] && m.getObjectByName(map[k]); if (!B[k]) { GRP.remove(m); return null; } }
  m.traverse(o => { if (!o.isMesh) return; o.frustumCulled = false; if (o.userData.lod) o.visible = false; else if (o.isSkinnedMesh) { o.castShadow = true; o.layers.set(0); } });   // the bones roam away from the mesh's own bounds; (the copy keeps the hi model, casting its own shadow)
  const R = { m, B, p: new Float32Array(N * 3), o: new Float32Array(N * 3), on: new Uint8Array(N).fill(1), kind: opt.kind || 'npc', life: opt.life ?? null,
    drive: opt.drive || null, onGib: opt.onGib || null, parts: null, sleep: 0, still: 0, posed: 0, hitT: 0, rot: {}, d0: {} };
  K.forEach((k, i) => { if (B[k]) { B[k].getWorldPosition(_a); R.p[i * 3] = _a.x; R.p[i * 3 + 1] = _a.y; R.p[i * 3 + 2] = _a.z; } });
  R.sc = Math.max(0.6, Math.min(2.5, dist(R, H, HD) / 0.6));   // the body's size against a person's (radii scale with it)
  P(R, HD, _e).sub(P(R, C, _c)).normalize().multiplyScalar(0.2 * R.sc).add(P(R, HD, _c));
  R.p[HT * 3] = _e.x; R.p[HT * 3 + 1] = _e.y; R.p[HT * 3 + 2] = _e.z;
  R.o.set(R.p);
  if (opt.vel) for (let i = 0; i < N; i++) { R.o[i * 3] -= opt.vel.x; R.o[i * 3 + 1] -= opt.vel.y; R.o[i * 3 + 2] -= opt.vel.z; }
  R.toff = TORSO.map(i => P(R, i, new THREE.Vector3()));
  { const c0 = R.toff.reduce((c, v) => c.add(v), new THREE.Vector3()).multiplyScalar(1 / TORSO.length); R.toff.forEach(v => v.sub(c0)); }
  R.rest = LINKS.map(([a, b]) => dist(R, a, b));
  R.mins = MINS.map(([a, md, b, f]) => f * (dist(R, a, md) + dist(R, md, b)));
  R.q0p = basis(R, HL, HR, H, C, new THREE.Quaternion()).invert();
  R.q0c = basis(R, SL, SR, H, C, new THREE.Quaternion()).invert();
  for (const [k, a, b] of SEGS) R.d0[k] = P(R, b, new THREE.Vector3()).sub(P(R, a, _a)).normalize();
  // facing: up x (left to right), checked against the toes; kept in the pelvis's frame (knees bend forward, elbows back)
  P(R, SR, _a).sub(P(R, SL, _b)); P(R, C, _c).sub(P(R, H, _b)); R.F0 = new THREE.Vector3().crossVectors(_c, _a).normalize();
  P(R, TL, _a).sub(P(R, FTL, _b)).add(P(R, TR, _c).sub(P(R, FTR, _b)));
  if (_a.dot(R.F0) < 0) R.F0.negate();
  R.F0.applyQuaternion(R.q0p);
  const q0t = tbasis(R, new THREE.Quaternion()).invert(); R.toff.forEach(v => v.applyQuaternion(q0t));   // kept in the torso's frame
  const q0 = b => b.getWorldQuaternion(new THREE.Quaternion());
  R.hips = { b: B.hips, q0: q0(B.hips) };
  R.spine = [...new Set([...(map.spine || []), map.torso])].filter(n => n && n !== map.hips).map(n => m.getObjectByName(n)).filter(Boolean).map(b => ({ b, q0: q0(b) }));
  R.drv = Object.entries(DRIVE).map(([k, s]) => ({ b: B[k], s, q0: q0(B[k]) }));
  if (opt.parts) { R.parts = {}; for (const k in PARTS) R.parts[k] = PARTS[k].hp; }
  RAGS.push(R); return R;
}
export function ragRemove(R) {
  const i = RAGS.indexOf(R); if (i >= 0) RAGS.splice(i, 1);
  GRP.remove(R.m);
}
export function ragClear(kind) { for (const R of [...RAGS]) if (!kind || R.kind === kind) ragRemove(R); }
export const ragHips = (R, out) => P(R, H, out);
function wake(R) { R.sleep = 0; R.still = 0; }
export function ragPush(R, v, k = 1) {   // a velocity change for the whole body
  wake(R); for (let i = 0; i < N; i++) { R.o[i * 3] -= v.x * k; R.o[i * 3 + 1] -= v.y * k; R.o[i * 3 + 2] -= v.z * k; }
}
const kick = (R, i, d, k) => { R.o[i * 3] -= d.x * k; R.o[i * 3 + 1] -= d.y * k; R.o[i * 3 + 2] -= d.z * k; };

// ---------- one physics step ----------
const _p0 = new Float32Array(N * 3);
function step(R) {
  const p = R.p, o = R.o, on = R.on; _p0.set(p);
  for (let i = 0; i < N; i++) {
    if (!on[i]) continue;
    for (let a = i * 3; a < i * 3 + 3; a++) { const v = (p[a] - o[a]) * DAMP; o[a] = p[a]; p[a] += v; }
    p[i * 3 + 1] -= GRAV;
  }
  if (R.drive) driveStep(R);
  _F.copy(R.F0).applyQuaternion(basis(R, HL, HR, H, C, _q));
  for (let it = 0; it < 6; it++) {
    for (let l = 0; l < LINKS.length; l++) { const [a, b, k] = LINKS[l]; if (on[a] && on[b]) fit(p, a, b, R.rest[l], k, false); }
    for (let l = 0; l < MINS.length; l++) { const [a, , b] = MINS[l]; if (on[a] && on[b]) fit(p, a, b, R.mins[l], 1, true); }
    hinge(R, HL, KL, FTL, 0.5); hinge(R, HR, KR, FTR, 0.5); hinge(R, SL, EL, FL, -0.3); hinge(R, SR, ER, FR, -0.3);
    rigid(R);
    if (it >= 3) collide(R, it === 5);   // last, so the step ends with nothing in the ground
  }
  let mv = 0;
  for (let i = 0; i < N * 3; i++) mv = Math.max(mv, Math.abs(p[i] - _p0[i]));   // how far it really went (the solver cancels a lot)
  if (!R.drive && mv < 2e-3) { if (++R.still > 40) R.sleep = 1; }   // barely moving for 2/3 s: at rest else R.still = 0;
}
function rigid(R) {   // the torso's points back to their shape, round where they are now
  const p = R.p; _e.set(0, 0, 0);
  for (const i of TORSO) { _e.x += p[i * 3]; _e.y += p[i * 3 + 1]; _e.z += p[i * 3 + 2]; }
  _e.multiplyScalar(1 / TORSO.length); tbasis(R, _q2);
  TORSO.forEach((i, n) => { _a.copy(R.toff[n]).applyQuaternion(_q2).add(_e); p[i * 3] = _a.x; p[i * 3 + 1] = _a.y; p[i * 3 + 2] = _a.z; });
}
function fit(p, a, b, L, k, minOnly) {
  const ax = a * 3, bx = b * 3, dx = p[bx] - p[ax], dy = p[bx + 1] - p[ax + 1], dz = p[bx + 2] - p[ax + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (l < 1e-6 || minOnly && l >= L) return;
  const f = (l - L) / l * 0.5 * k;
  p[ax] += dx * f; p[ax + 1] += dy * f; p[ax + 2] += dz * f; p[bx] -= dx * f; p[bx + 1] -= dy * f; p[bx + 2] -= dz * f;
}
// A knee (s > 0) stays in front of its hip-to-foot line, an elbow (s < 0) behind its shoulder-to-hand line
function hinge(R, a, m, b, s) {
  if (!R.on[a] || !R.on[m] || !R.on[b]) return;
  P(R, a, _a).add(P(R, b, _b)).multiplyScalar(0.5); P(R, m, _c).sub(_a);
  const e = _c.dot(_F) * Math.sign(s);
  if (e >= 0) return;
  const k = -e * Math.abs(s) * Math.sign(s);   // the joint one way, its two ends half as far the other (no push on the body)
  for (const [i, f] of [[m, k], [a, -k / 2], [b, -k / 2]]) { R.p[i * 3] += _F.x * f; R.p[i * 3 + 1] += _F.y * f; R.p[i * 3 + 2] += _F.z * f; }
}
let hitN = 0; const _n = new THREE.Vector3();
function collide(R, last) {
  const p = R.p, o = R.o;
  for (let i = 0; i < N; i++) {
    if (!R.on[i]) continue;
    const j = i * 3; _a.set(p[j], p[j + 1], p[j + 2]); _n.set(0, 0, 0); hitN = 0;
    const r = RAD[i] * R.sc;
    sphereVsWorld(_a, r, (nx, ny, nz, pen) => {
      if (ny > 0.6) { const up = pen / ny; _a.y += up; _n.y += up; }   // ground: straight up, so a body doesn't creep down slopes
      else { _a.x += nx * pen; _a.y += ny * pen; _a.z += nz * pen; _n.x += nx * pen; _n.y += ny * pen; _n.z += nz * pen; }
      hitN++;
    });
    if (last) {   // deeper than its radius (shoved in by the joints): the ground's height lifts it out
      const g = groundAt(_a.x, _a.z, _a.y + 1, _a.y - 2);
      if (g && _a.y < g.y + r * 0.6) { const up = g.y + r * 0.6 - _a.y; _a.y += up; _n.y += up; hitN++; }
    }
    if (!hitN) continue;
    p[j] = _a.x; p[j + 1] = _a.y; p[j + 2] = _a.z;
    o[j] += _n.x; o[j + 1] += _n.y; o[j + 2] += _n.z;   // no bounce off the push-out
    if (last) {   // friction: a slow contact sticks
      const vx = p[j] - o[j], vy = p[j + 1] - o[j + 1], vz = p[j + 2] - o[j + 2], k = vx * vx + vy * vy + vz * vz < 1e-4 ? 1 : 0.7;
      o[j] += vx * k; o[j + 1] += vy * k; o[j + 2] += vz * k;
    }
  }
}
// A fighter still down: the body is drawn toward the K.O. animation's pose (the live model's joints, round the body's
// own hips) and, loosely, toward where the fighter's knockback takes them
function driveStep(R) {
  const D = R.drive(); if (!D) { R.drive = null; return; }
  const live = D.bones.hips.getWorldPosition(_e), p = R.p;
  P(R, H, _b); _c.subVectors(live, _b).multiplyScalar(0.02);
  for (let i = 0; i < N; i++) if (R.on[i]) { p[i * 3] += _c.x; p[i * 3 + 1] += _c.y; p[i * 3 + 2] += _c.z; }
  P(R, H, _b);
  for (let i = 0; i < N; i++) {
    const b = i !== HT && R.on[i] && D.bones[K[i]]; if (!b) continue;
    b.getWorldPosition(_a).sub(live).add(_b);
    const j = i * 3; p[j] += (_a.x - p[j]) * 0.05; p[j + 1] += (_a.y - p[j + 1]) * 0.05; p[j + 2] += (_a.z - p[j + 2]) * 0.05;
  }
}

// ---------- the bones, from the particles ----------
function setBone(b, r, q0) { b.parent.getWorldQuaternion(_q); b.quaternion.copy(_q.invert()).multiply(_q3.copy(r).multiply(q0)); }
function pose(R) {
  const rot = R.rot;
  rot.p = basis(R, HL, HR, H, C, rot.p || new THREE.Quaternion()).multiply(R.q0p);
  rot.c = basis(R, SL, SR, H, C, rot.c || new THREE.Quaternion()).multiply(R.q0c);
  for (const [k, a, b, par] of SEGS) {
    const q = rot[k] || (rot[k] = new THREE.Quaternion());
    if (!R.on[a] || !R.on[b]) { q.copy(rot[par]); continue; }
    _a.copy(R.d0[k]).applyQuaternion(rot[par]); P(R, b, _b).sub(P(R, a, _c)).normalize();
    q.setFromUnitVectors(_a, _b).multiply(rot[par]);
  }
  setBone(R.hips.b, rot.p, R.hips.q0);
  R.hips.b.parent.updateWorldMatrix(true, false); R.hips.b.position.copy(R.hips.b.parent.worldToLocal(P(R, H, _a)));
  R.spine.forEach((s, i) => { _q2.copy(rot.p).slerp(rot.c, (i + 1) / R.spine.length); setBone(s.b, _q2, s.q0); });
  for (const d of R.drv) setBone(d.b, rot[d.s], d.q0);
}

// ---------- per render frame: fighters' bodies, the steps, the poses ----------
let acc = 0;
export function ragFrame(dt) {
  fighterRagdolls();
  if (!RAGS.length) return;
  acc = Math.min(acc + dt, STEP * 3);
  while (acc >= STEP) { acc -= STEP; for (const R of RAGS) if (!R.sleep) step(R); }
  for (let i = RAGS.length - 1; i >= 0; i--) {
    const R = RAGS[i];
    if (R.life != null) {
      R.life -= dt * 60;
      if (R.life < 45) { R.sleep = 1; R.posed = 0; for (let j = 1; j < N * 3; j += 3) R.p[j] -= dt * 0.6; }   // sinks away
      if (R.life <= 0) { ragRemove(R); continue; }
    }
    if (P(R, H, _a).y < -150) { ragRemove(R); continue; }
    if (R.sleep && R.posed || camera.position.distanceToSquared(_a) > 150 * 150) continue;
    pose(R); R.posed = 1;
  }
}
// Fighters: a body that falls the moment they go down (the live model hides until the respawn); it stays 3 s after
function fighterRagdolls() {
  for (let i = RAGS.length - 1; i >= 0; i--) if (RAGS[i].owner && !FIGHTERS.includes(RAGS[i].owner)) ragRemove(RAGS[i]);   // a removed bot's body goes with it
  for (const Cf of FIGHTERS) {
    const F = Cf.ft; if (!F) continue;
    if (F.dying > 0 && !Cf._ragOn) {
      Cf._ragOn = true;
      let G = null, id = null; withFighter(Cf, () => { G = S.GLB; id = S.charId; });
      if (!G || !G.ready || !G.model || !G.bones) continue;
      const R = makeRagdoll(G.model, RIGS[id] || RIGS.falcon, { kind: 'fighter', vel: F.vel, drive: () => Cf.ft.dying > 0 ? { bones: G.bones } : null });
      if (R) {
        Cf._rag = R; Cf._ragM = G.model; R.owner = Cf;
        const hs = []; R.m.traverse(o => { if (o.material === G.outline) hs.push(o); }); hs.forEach(o => o.parent.remove(o));   // a body has no player outline
      }
    }
    if (Cf._rag && Cf._rag.drive) Cf._ragM.visible = false;
    if (!(F.dying > 0) && Cf._ragOn) {
      Cf._ragOn = false;
      if (Cf._rag) { Cf._rag.drive = null; Cf._rag.life = 180; Cf._ragM.visible = true; Cf._rag = null; }
    }
  }
}

// ---------- hits on the parts (corpses with parts) ----------
export const RHIT = { R: null, part: null, at: new THREE.Vector3() };
function segRay(R, a, b, r, o, d, max) {   // a ray against a capsule round a segment: the distance in, or Infinity
  P(R, a, _a); P(R, b, _b).sub(_a); _c.subVectors(o, _a);
  const A = d.dot(d), Bq = d.dot(_b), Cq = _b.dot(_b), D = d.dot(_c), E = _b.dot(_c), den = A * Cq - Bq * Bq;
  let t = den > 1e-9 ? (Bq * E - Cq * D) / den : 0, s = den > 1e-9 ? (A * E - Bq * D) / den : 0;
  s = Math.max(0, Math.min(1, s)); t = Math.max(0, (Bq * s - D) / A);
  _d.copy(o).addScaledVector(d, t).sub(_a).addScaledVector(_b, -s);
  const q = _d.lengthSq(); if (q > r * r) return Infinity;
  t -= Math.sqrt(r * r - q) / Math.sqrt(A);
  return t >= 0 && t < max ? t : Infinity;
}
export function ragRay(o, d, max) {
  let best = max; RHIT.R = null;
  for (const R of RAGS) {
    if (!R.parts) continue;
    P(R, H, _e).sub(o); const t0 = _e.dot(d) / d.lengthSq();
    if (t0 < -2 || t0 > best + 2 || _e.addScaledVector(d, -t0).lengthSq() > 4 * R.sc * R.sc) continue;   // nowhere near
    for (const k in PARTS) {
      if (!(R.parts[k] > 0)) continue;
      const D = PARTS[k], t = segRay(R, D.seg[0], D.seg[1], D.r * R.sc, o, d, best);
      if (t < best) { best = t; RHIT.R = R; RHIT.part = k; }
    }
  }
  if (RHIT.R) RHIT.at.copy(o).addScaledVector(d, best);
  return RHIT.R ? best : Infinity;
}
export function ragPoint(p, r) {   // the nearest part within reach r of p
  let best = Infinity; RHIT.R = null;
  for (const R of RAGS) {
    if (!R.parts || P(R, H, _e).distanceToSquared(p) > (r + 1.5 * R.sc) ** 2) continue;
    for (const k in PARTS) {
      if (!(R.parts[k] > 0)) continue;
      const D = PARTS[k]; P(R, D.seg[0], _a); P(R, D.seg[1], _b).sub(_a);
      const s = Math.max(0, Math.min(1, _c.subVectors(p, _a).dot(_b) / Math.max(1e-9, _b.lengthSq())));
      const q = _a.addScaledVector(_b, s).distanceTo(p) - D.r * R.sc;
      if (q < r && q < best) { best = q; RHIT.R = R; RHIT.part = k; }
    }
  }
  if (RHIT.R) RHIT.at.copy(p);
  return RHIT.R;
}
const partMid = (R, k, out) => P(R, PARTS[k].seg[0], out).add(P(R, PARTS[k].seg[1], _b)).multiplyScalar(0.5);
// Damage to one part: it is knocked the way the hit goes, and bursts off at 0 (the torso: the whole body). True if it burst.
// Online (world.js): gate(R, part, dmg, dir) false skips the hit (a client: only the host's hits count, applied with apply set)
export const RAGNET = { gate: null, apply: false };
export function ragHurt(R, part, dmg, dir) {
  if (!R.parts || !(R.parts[part] > 0)) return false;
  if (RAGNET.gate && !RAGNET.gate(R, part, dmg, dir)) return false;
  wake(R);
  if (dir) {
    _e.copy(dir).normalize(); const k = Math.min(0.14, 0.012 + dmg * 0.004), [a, b] = PARTS[part].seg;
    kick(R, a, _e, k); kick(R, b, _e, k); for (let i = 0; i < N; i++) kick(R, i, _e, k * 0.15);
  }
  R.parts[part] -= dmg;
  if (R.parts[part] > 0) return false;
  burst(R, part, dir); return true;
}
function burst(R, part, dir) {
  const at = partMid(R, part, new THREE.Vector3()), D = PARTS[part];
  R.parts[part] = 0;
  if (part === 'torso') { if (R.onGib) R.onGib(R, part, at, dir); ragRemove(R); return; }
  for (const i of D.ps) R.on[i] = 0;
  R.B[D.bone].scale.setScalar(1e-3);   // the limb folds away into its joint
  for (const kid of D.kids || []) R.parts[kid] = 0;
  if (R.onGib) R.onGib(R, part, at, dir);
}
// A blast: every body near it is thrown outward; corpses' parts take damage by distance
export function ragBlast(at, rad, dmg) {
  for (const R of [...RAGS]) {
    if (P(R, H, _e).distanceTo(at) > rad + 2 * R.sc) continue;
    wake(R);
    for (let i = 0; i < N; i++) {
      if (!R.on[i]) continue;
      P(R, i, _a).sub(at); const l = _a.length(); if (l >= rad) continue;
      _a.multiplyScalar(1 / Math.max(l, 1e-3)); _a.y += 0.5; _a.normalize(); kick(R, i, _a, 0.22 * (1 - l / rad));
    }
    if (!R.parts || !(dmg > 0)) continue;
    for (const k in PARTS) {
      if (!(R.parts[k] > 0) || !RAGS.includes(R)) continue;
      const l = partMid(R, k, _a).distanceTo(at);
      if (l < rad) ragHurt(R, k, dmg * (1 - l / rad), null);
    }
  }
}
