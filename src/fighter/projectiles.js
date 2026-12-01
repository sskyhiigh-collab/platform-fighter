// Projectiles: Spark's Pulse Shot bolts and Dave's fireballs
import * as THREE from 'three';
import { S } from '../state.js';
import { scene } from '../core/renderer.js';
import { rnd, v1, v2 } from '../core/util.js';
import { groundAt } from '../world/collision.js';
import { emit } from '../core/particles.js';
import { SOUNDS_COMMON, ac, master, sfx, sfxHit } from '../core/audio.js';
import { matCyan } from '../core/materials.js';
import { FT, fwdX, fwdZ, targetAng } from './state.js';
import { jointWorld } from './rig.js';
import { CH_SND, charSfx } from './sounds.js';
import { DM } from './dummy.js';
import { lockTarget, targets, touches } from './targets.js';
import { queueHit } from './takeHit.js';

// Pulse Shot bolts
const boltGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.8, 5); boltGeo.rotateX(Math.PI / 2);
const boltMat = new THREE.MeshBasicMaterial({ color: 0x9ff0ff });
const BOLT_SPEED = 1.5, ZAX = new THREE.Vector3(0, 0, 1), v3 = new THREE.Vector3();
// at: a target to shoot straight at (e.g. the one just thrown); otherwise the lock-on target, led, or straight ahead
export function fireBolt(at) {
  const b = bolts.find(b => b.life <= 0); if (!b) return;
  jointWorld('fistR', b.pos); b.prev.copy(b.pos);
  if (at) b.vel.set(at.pos.x, at.pos.y + 0.6, at.pos.z).sub(b.pos).normalize().multiplyScalar(BOLT_SPEED);
  else if (FT.lock) {   // auto-aim: lead the target by where it will be when the shot arrives
    const L = lockTarget(), T = v1.set(L.pos.x, L.pos.y + 0.8, L.pos.z);
    for (let i = 0, t = T.distanceTo(b.pos) / BOLT_SPEED; i < 3; i++, t = T.distanceTo(b.pos) / BOLT_SPEED)
      T.set(L.pos.x + L.vel.x * t, Math.max(L.pos.y + 0.4, L.pos.y + 0.8 + L.vel.y * t - (L.grounded ? 0 : 0.007 * t * t)), L.pos.z + L.vel.z * t);
    b.vel.subVectors(T, b.pos).normalize().multiplyScalar(BOLT_SPEED);
  } else b.vel.set(fwdX() * BOLT_SPEED, 0, fwdZ() * BOLT_SPEED);
  b.life = 34;
  b.m.quaternion.setFromUnitVectors(ZAX, v2.copy(b.vel).normalize()); b.m.visible = true;
  if (!charSfx(CH_SND().bolt, 0.45)) sfxPew();
}
export function boltsTick() {
  for (const b of bolts) {
    if (b.life <= 0) continue;
    b.prev.copy(b.pos); b.pos.add(b.vel);
    if (--b.life <= 0) { b.m.visible = false; continue; }
    const g = groundAt(b.pos.x, b.pos.z, b.pos.y + 0.5, b.pos.y - 0.05);
    if (g) { b.life = 0; b.m.visible = false; continue; }
    let hitT = null;
    const ts = targets();
    for (let k = 1; k <= 6 && !hitT; k++) { v3.lerpVectors(b.prev, b.pos, k / 6); hitT = ts.find(T => touches(T, v3, 0.5)); }
    if (hitT) {
      if (hitT.ft) queueHit(hitT, { dmg: 3, ns: 1 }); else { DM.pct += 3; DM.flash = 4; }   // damage only: no knockback, no hitstun
      b.life = 0; b.m.visible = false;
      for (let i = 0; i < 6; i++) { v2.set(rnd() - 0.5, rnd(), rnd() - 0.5).multiplyScalar(4); emit(b.pos, v2, matCyan, 0.25, 0.5, 0.3); }
      sfxHit(0.1);
    }
  }
}
export function renderBolts(alpha) { for (const b of bolts) if (b.life > 0) b.m.position.lerpVectors(b.prev, b.pos, alpha); }
function sfxPew() {
  if (!ac) return;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'square'; o.frequency.setValueAtTime(2400, t); o.frequency.exponentialRampToValueAtTime(500, t + 0.1);
  g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g).connect(master); o.start(t); o.stop(t + 0.13);
}

// Ember Orbs: slow, straight, gravity-free fireballs
const orbGeo = new THREE.IcosahedronGeometry(0.2, 1), orbMat = new THREE.MeshBasicMaterial({ color: 0x8dff6a, transparent: true, opacity: 0.88 });
// Each fighter has its own pools of shots (fighter/context.js binds them)
const shot = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.visible = false; scene.add(m); return { m, pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0 }; };
export function makeShots() { const s = { bolts: [], orbs: [] }; for (let i = 0; i < 8; i++) s.bolts.push(shot(boltGeo, boltMat)); for (let i = 0; i < 4; i++) s.orbs.push(shot(orbGeo, orbMat)); return s; }
let bolts, orbs;
export let SHOTS;
export function bindShots(s) { SHOTS = s; bolts = s.bolts; orbs = s.orbs; }
bindShots(makeShots());
export function fireOrb() {
  const o = orbs.find(o => o.life <= 0); if (!o) return;
  jointWorld('fistR', o.pos); o.prev.copy(o.pos);
  const a = FT.lock ? targetAng() : FT.yaw;
  o.vel.set(Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2); o.life = 80; o.m.visible = true;
  sfxPew();
}
export function orbsTick() {
  for (const o of orbs) {
    if (o.life <= 0) continue;
    o.prev.copy(o.pos); o.pos.add(o.vel); o.m.rotation.y += 0.3; o.m.rotation.x += 0.2;
    if (--o.life <= 0 || groundAt(o.pos.x, o.pos.z, o.pos.y + 0.3, o.pos.y - 0.05)) { o.life = 0; o.m.visible = false; continue; }
    if (rnd() < 0.5) emit(o.pos, v2.set((rnd() - 0.5) * 0.6, 0.5, (rnd() - 0.5) * 0.6), matCyan, 0.18, 0.4, 0);
    const hitT = targets().find(T => touches(T, o.pos, 0.6));
    if (hitT) {
      const l = Math.hypot(o.vel.x, o.vel.z) || 1;
      if (hitT.ft) queueHit(hitT, { dmg: 6, kb: 0.1, kg: 0, a: 60, hx: o.vel.x / l, hz: o.vel.z / l });
      else {
        DM.pct += 6; DM.flash = 6; DM.stun = 14; DM.grounded = false;
        DM.vel.set(o.vel.x / l * 0.05, 0.09, o.vel.z / l * 0.05);
      }
      o.life = 0; o.m.visible = false;
      for (let i = 0; i < 10; i++) { v2.set(rnd() - 0.5, rnd(), rnd() - 0.5).multiplyScalar(4); emit(o.pos, v2, matCyan, 0.3, 0.6, 0.3); }
      if (!sfx(SOUNDS_COMMON['punch hit light'], 0.5)) sfxHit(0.3);
    }
  }
}
// Rollback: every shot's state, and putting it back
export function shotState() { return [...bolts, ...orbs].map(b => ({ pos: b.pos.clone(), prev: b.prev.clone(), vel: b.vel.clone(), life: b.life, q: b.m.quaternion.clone() })); }
export function setShotState(st) {
  [...bolts, ...orbs].forEach((b, i) => { const o = st[i]; b.pos.copy(o.pos); b.prev.copy(o.prev); b.vel.copy(o.vel); b.life = o.life; b.m.quaternion.copy(o.q); b.m.visible = o.life > 0; });
}
export function renderOrbs(alpha) { for (const o of orbs) if (o.life > 0) o.m.position.lerpVectors(o.prev, o.pos, alpha); }
