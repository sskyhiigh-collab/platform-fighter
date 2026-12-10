// Marth's Shield, his secondary (GUNS.marth.shield). Out (weapon 2 / the wheel), he moves faster than with his sword
// alone (G.outK); holding right click (block) raises it; left click is the parry (marth.js PARRY) (FT.guard), and every hit from the front is blocked in full: no damage,
// no knockback, only a push. Each blocked hit costs the gauge (FT.mg, out of GUARD.max) its damage in health. At 0 it
// breaks: he's forced back to his sword, slowed for GUARD.slowT frames, then the gauge refills over GUARD.regenT
// frames and only then can he take the shield out again. Damage he deals puts GUARD.gain of it back (arenaDamage).
// The model: models/marth-shield.glb (the user's Fire Emblem shield, tools/props/dae2glb.py), on his left forearm.
import * as THREE from 'three';
import { S } from '../state.js';
import { FT, say } from '../fighter/state.js';
import { held } from '../core/input.js';
import { SOUNDS_COMMON, sfx, sfxHit } from '../core/audio.js';
import { ACTIVE, LOCAL } from '../fighter/context.js';
import { jointWorld, loadGlb } from '../fighter/rig.js';
import { HOLDS } from './holds.js';
import { fRoot } from '../fighter/body.js';
import { CHARS } from '../fighter/registry.js';

export const GUARD = { max: 90, slowT: 150, slowK: 0.75, regenT: 300, outK: 1.15, upK: 0.75, gain: 0.3, front: -0.15, inF: 5 };
export function guardReset() { FT.mg = GUARD.max; FT.mgBreak = 0; FT.mgSlow = 0; FT.guard = false; FT.guardF = 0; }
export const guardBroken = () => FT.mgBreak > 0;
// Each tick (arena.js), the bound fighter. out: Marth's shield is out and he's free to act
export function guardTick(out) {
  if (FT.mg == null) guardReset();
  if (FT.mgSlow > 0) FT.mgSlow--;
  if (FT.mgBreak > 0 && FT.mgSlow <= 0) {   // broken: after the slow, the gauge comes back over regenT
    FT.mg = Math.min(GUARD.max, FT.mg + GUARD.max / GUARD.regenT);
    if (FT.mg >= GUARD.max) { FT.mgBreak = 0; if (ACTIVE === LOCAL) say('Shield ready'); }
  }
  FT.guard = !!out && !FT.mgBreak && FT.mg > 0 && held('block');
  FT.guardF = Math.max(0, Math.min(GUARD.inF, (FT.guardF || 0) + (FT.guard ? 1 : -1)));
}
// The speed multiplier: shield out is faster than the sword alone, a raised guard a little slower than that; a break slows him
export function guardSpeed() {
  if (S.charId !== 'marth') return 1;
  return (FT.wpn === 1 ? GUARD.outK * (FT.guard ? GUARD.upK : 1) : 1) * (FT.mgSlow > 0 ? GUARD.slowK : 1);
}
// A hit on the bound fighter (takeHit.js through arenaBlock). cost: the hit's damage in health. Returns 'shield' if blocked.
export function guardBlock(m, cost) {
  if (!FT.guard || FT.dying) return null;
  const front = -(Math.sin(FT.yaw) * (m.hx || 0) + Math.cos(FT.yaw) * (m.hz || 0));
  if ((m.hx || m.hz) && front < GUARD.front) return null;   // from behind: it lands
  FT.mg -= cost;
  FT.vel.x += (m.hx || 0) * 0.04; FT.vel.z += (m.hz || 0) * 0.04;
  if (!m.ns) S.hitstop = Math.max(S.hitstop || 0, 3);
  if (!sfx(SOUNDS_COMMON['punch hit medium'], 0.3, 1.6)) sfxHit(0.2);
  if (FT.mg <= 0) {   // broken: back to the sword, slowed, then the regen
    FT.mg = 0; FT.mgBreak = 1; FT.mgSlow = GUARD.slowT; FT.guard = false; FT.guardF = 0; FT.wpn = 0;
    if (ACTIVE === LOCAL) say('Shield broken!');
    sfx(SOUNDS_COMMON['punch hit medium'], 0.7, 0.55);
  }
  return 'shield';
}
// The attacker (bound) dealt `dealt` health of damage: a little of it back into the gauge
export function guardGain(dealt) { if (S.charId === 'marth' && !FT.mgBreak && FT.mg != null) FT.mg = Math.min(GUARD.max, FT.mg + dealt * GUARD.gain); }

// ---------- The pose: the user's raised guard (HOLDS.marthGuard, from marth_shield_pose.blend; tools/gun-poses/gen_guard.py),
// eased in over inF frames: the chest turned as posed relative to the model (the hips and legs keep their clip), every
// joint under it as posed ----------
const _gq = new THREE.Quaternion(), _gq2 = new THREE.Quaternion();
function guardBones(GL) {
  if (GL._gd) return GL._gd;
  const MH = HOLDS.marthGuard, T = GL.model.getObjectByName('joint_21'), L = [];
  for (const n in MH.upper) { const b = GL.model.getObjectByName(n); if (b) L.push([b, new THREE.Quaternion().fromArray(MH.upper[n]), MH.pos[n] ? new THREE.Vector3().fromArray(MH.pos[n]) : null]); }
  // bones no clip keys join the clip player's list, so they go back to rest when the guard drops (as heldReset, arena.js)
  if (GL.an) for (const b of [T, ...L.map(e => e[0])]) if (b && !GL.an.some(a => a.b === b)) GL.an.push({ b, rq: b.quaternion.clone(), rp: b.position.clone(), rs: b.scale.clone(), q: [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()], p: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], s: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] });
  GL._upper = null; GL.legSet = null; GL._anSet = null;   // (the legs / spine split is cached by index of that list: rebuilt with them in, or the upper body was left twisted on the hips)
  return (GL._gd = { T, L });
}
export function guardPose() {
  const k = (FT.guardF || 0) / GUARD.inF, GL = S.GLB; if (!GL.model || !HOLDS.marthGuard) return;
  const { T, L } = guardBones(GL); if (k <= 0 || !T) return;
  fRoot.updateMatrixWorld(); GL.model.updateMatrixWorld(true);
  GL.model.getWorldQuaternion(_gq).multiply(_gq2.fromArray(HOLDS.marthGuard.chest));   // the chest: its posed turn relative to the model
  T.parent.getWorldQuaternion(_gq2).invert(); T.quaternion.slerp(_gq2.multiply(_gq), k);
  for (const [b, q, p] of L) { b.quaternion.slerp(q, k); if (p) b.position.lerp(p, k); }
}

// ---------- The model, on the left forearm: its long side along the forearm, its face out from the body; raised, where
// the user's guard pose puts it (HOLDS.marthGuard.shield, relative to the forearm joint) ----------
// (models/marth-shield.glb: top +z, face +y, about 5.2 units tall)
const SH_LEN = 0.6, _e = new THREE.Vector3(), _h = new THREE.Vector3(), _c = new THREE.Vector3(), _a = new THREE.Vector3(), _n = new THREE.Vector3(), _x = new THREE.Vector3(), _m = new THREE.Matrix4(), _mi = new THREE.Matrix4(), _mp = new THREE.Matrix4(),
  _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _s1 = new THREE.Vector3(), _s2 = new THREE.Vector3(), _r1 = new THREE.Quaternion(), _r2 = new THREE.Quaternion();
let src = null, loading = false;
export function renderShield(show) {
  const U = fRoot.userData;
  if (!show) { if (U.shield) U.shield.visible = false; return; }
  if (!U.shield) {
    U.shield = new THREE.Group(); U.shield.matrixAutoUpdate = false; U.shield.visible = false; fRoot.add(U.shield);
    const add = () => { const o = src.clone(); o.traverse(c => { c.userData.glb = true; if (c.isMesh) { c.castShadow = true; c.frustumCulled = false; } }); U.shield.add(o); };
    if (src) add();
    else { const w = U.shield; (renderShield.wait = renderShield.wait || []).push(() => { if (!w.children.length) { const o = src.clone(); o.traverse(c => { c.userData.glb = true; if (c.isMesh) { c.castShadow = true; c.frustumCulled = false; } }); w.add(o); } });
      if (!loading) { loading = true; loadGlb('models/marth-shield.glb', g => { src = g.scene; for (const f of renderShield.wait.splice(0)) f(); }, () => console.info('marth-shield.glb not loaded')); } }
  }
  jointWorld('elL', _e); jointWorld('fistL', _h); jointWorld('torso', _c);
  _a.subVectors(_h, _e); const fl = _a.length() || 1; _a.divideScalar(fl);                    // along the forearm (elbow to wrist)
  _n.subVectors(_h, _c); _n.y *= 0.3; _n.addScaledVector(_a, -_n.dot(_a));                       // out from the body, square to the forearm
  const k = (FT.guardF || 0) / GUARD.inF;                                                          // raised: facing ahead
  _x.set(Math.sin(FT.yaw), 0, Math.cos(FT.yaw)); _x.addScaledVector(_a, -_x.dot(_a));
  if (_n.lengthSq() < 1e-6) _n.copy(_x);
  _n.normalize(); if (_x.lengthSq() > 1e-6) _n.lerp(_x.normalize(), k).normalize();
  _x.crossVectors(_n, _a).normalize();                                                             // model x = y x z, with y = -n
  const s = SH_LEN / 5.2 * ((CHARS.marth && CHARS.marth.height) || 1.8) / 1.8;
  _m.makeBasis(_x.multiplyScalar(-s), _n.clone().multiplyScalar(s), _a.multiplyScalar(-s));   // (top toward the elbow, face out: once upside down and back to front)
  _m.setPosition(_h.lerp(_e, 0.45).addScaledVector(_n, 0.06));                                      // mid-forearm, just off it
  const F = S.GLB.model && S.GLB.model.getObjectByName(HOLDS.marthGuard ? HOLDS.marthGuard.arm : '');
  if (k > 0 && F) {   // raised: toward the posed place
    F.updateMatrixWorld(true); _mp.multiplyMatrices(F.matrixWorld, _mi.fromArray(HOLDS.marthGuard.shield));
    _m.decompose(_p1, _r1, _s1); _mp.decompose(_p2, _r2, _s2);
    _m.compose(_p1.lerp(_p2, k), _r1.slerp(_r2, k), _s1.lerp(_s2, k));
  }
  fRoot.updateMatrixWorld(); U.shield.matrix.copy(_mi.copy(fRoot.matrixWorld).invert().multiply(_m)); U.shield.matrixWorldNeedsUpdate = true;
  U.shield.visible = true;
}
