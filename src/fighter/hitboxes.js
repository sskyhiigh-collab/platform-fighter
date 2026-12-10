// Hitboxes and knockback: hitbox processing, debug view, hitting the dummy
import * as THREE from 'three';
import { S } from '../state.js';
import { scene } from '../core/renderer.js';
import { rnd, v2 } from '../core/util.js';
import { glintMat, matCyan } from '../core/materials.js';
import { emit, fxEvent, matSpark, spawnRing } from '../core/particles.js';
import { SOUNDS_COMMON, sfx, sfxHit, sfxZap } from '../core/audio.js';
import { FT, fwdX, fwdZ, say } from './state.js';
import { J } from './body.js';
import { jointWorld } from './rig.js';
import { GRIP, startHold } from './grabs.js';
import { charSfx, swingSfx } from './sounds.js';
import { dustRing } from './actions.js';
import { DM } from './dummy.js';
import { targets, touches } from './targets.js';
import { queueHit } from './takeHit.js';
import { ACTIVE, LOCAL } from './context.js';
import { npcPoint } from '../arena/world.js';
import { arenaThrowLink } from '../arena/arena.js';
import { BOUNCE_VY, throwStunMul, oldHitstun, KB_DECAY, TUMBLE_KB, launchSpeed, meleeAngle, meleeHitlag, meleeHitstun, meleeKnockback } from './melee.js';
import { CHARS } from './registry.js';

// --- Hitboxes ---
const hbMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.38, depthWrite: false });
export const hbGeo = new THREE.SphereGeometry(1, 14, 10), hbPool = [];
for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(hbGeo, hbMat); m.visible = false; scene.add(m); hbPool.push(m); }
const hbP = new THREE.Vector3(), hbA = new THREE.Vector3();
const grabMat = new THREE.MeshBasicMaterial({ color: 0xc86bff, transparent: true, opacity: 0.38, depthWrite: false });
// The debug view is shared by every fighter: cleared once per sim tick, then each fighter adds its hitboxes
let used = 0;
export function clearHitboxViews() { used = 0; for (const h of hbPool) { h.visible = false; h.material = hbMat; } }
// Bone hitboxes (frame data with `bone`): an offset from a model bone, in model units. Limb bones: z runs along the
// bone toward its child. Bone 0 (the root, on the floor): x forward, y up. Bone 1 (the hips): z forward, y up, in the
// fighter's facing. Returns the world radius. Without a model, the stand-in body's matching joint is used.
const BONE_J = { 1: 'hips', 4: 'head', 7: 'shL', 8: 'elL', 9: 'fistL', 21: 'shR', 22: 'elR', 23: 'fistR', 34: 'hipL', 35: 'knL', 36: 'footL', 37: 'toeL', 38: 'hipR', 39: 'knR', 40: 'footR', 41: 'toeR' };
const UP = new THREE.Vector3(0, 1, 0), hbO = new THREE.Vector3(), SU = 0.078;   // SU: model units to metres for the stand-in
export function boneBox(hb, out) {
  const G = S.GLB, o = hb.o;
  if (G.ready && G.byIdx && G.byIdx[hb.bone]) {
    const s = G.model.scale.x, b = G.byIdx[hb.bone];
    if (CHARS[S.charId].meleeBones && hb.bone > 1) { b.localToWorld(out.set(o[0], o[1], o[2])); return hb.size * s; }   // a rig ripped from Melee (Jigglypuff): the data's own bone axes
    if (hb.bone === 1) { b.getWorldPosition(out); out.add(hbO.set(o[0], o[1], o[2]).multiplyScalar(s).applyAxisAngle(UP, FT.yaw)); }
    else b.localToWorld(out.set(o[2], o[1], o[0]));
    return hb.size * s;
  }
  if (hb.bone === 0) out.copy(FT.pos).add(hbO.set(o[2], o[1], o[0]).multiplyScalar(SU).applyAxisAngle(UP, FT.yaw));
  else jointWorld(BONE_J[hb.bone] || 'hips', out);
  return hb.size * SU;
}
const heldNow = T => T === GRIP.P || (T === DM && DM.held);
let matFire = null;   // made on first use (particles.js may not be loaded yet when this module runs)
const fireMat = () => { if (!matFire) { matFire = matSpark.clone(); if (matFire.color) matFire.color.setHex(0xff7a1a); } return matFire; };
// A tether grab's claw (m.hook: { from, out, hold, back, max }): how far it is past the gun on frame f (0: not out).
// It flies out from `from` to `out`, stays out until `hold`, and is reeled back in by `back`.
export const HOOK_Y = 0.9, HOOK_GUN = 0.3, HOOK_R = 0.35;
export function hookOut(m, f) {
  const h = m && m.hook; if (!h || f < h.from || f >= h.back) return 0;
  return h.max * (f < h.out ? (f - h.from + 1) / (h.out - h.from + 1) : f <= h.hold ? 1 : (h.back - f) / (h.back - h.hold));
}
export function processHitboxes() {
  if (FT.state !== 'attack' && FT.state !== 'aerial') return;
  const m = FT.move;
  if (m.hook && !m.hook.noGrab && FT.f >= m.hook.from && FT.f <= m.hook.hold) {   // the claw grabs (noGrab: only drawn, Sheik's chain) whoever it touches on its way out
    const d = HOOK_GUN + hookOut(m, FT.f);
    hbP.set(FT.pos.x + fwdX() * d, FT.pos.y + HOOK_Y, FT.pos.z + fwdZ() * d);
    if (S.showHB && used < hbPool.length) { const h = hbPool[used++]; h.material = grabMat; h.position.copy(hbP); h.scale.setScalar(HOOK_R); h.visible = true; }
    const T = DM.held || GRIP.P ? null : targets().find(T => touches(T, hbP, HOOK_R + 0.42));
    if (T) { startHold(T); FT.reel = Math.max(0, d - 0.75); return; }   // reeled in (grabs.js)
  }
  if (m.gb) for (const gb of m.gb) {      // grab boxes from frame data
    if (FT.f < gb.f[0] || FT.f > gb.f[1] || gb.det && !m.onDetect) continue;
    const r = boneBox(gb, hbP);
    if (S.showHB && used < hbPool.length) { const h = hbPool[used++]; h.material = grabMat; h.position.copy(hbP); h.scale.setScalar(r); h.visible = true; }
    const T = DM.held || GRIP.P ? null : targets().find(T => touches(T, hbP, r + 0.42 + (S.arena ? ARENA_REACH + 0.2 : 0)));
    if (T) { if (gb.det) m.onDetect(T); else if (m.onGrab) m.onGrab(T); else startHold(T); return; }
  }
  if (m.grab && FT.f >= m.grab[0] && FT.f <= m.grab[1]) {
    hbP.set(FT.pos.x + fwdX() * m.reach, FT.pos.y + 0.9, FT.pos.z + fwdZ() * m.reach);
    if (S.showHB && used < hbPool.length) { const h = hbPool[used++]; h.material = grabMat; h.position.copy(hbP); h.scale.setScalar(0.45); h.visible = true; }
    const T = DM.held || GRIP.P ? null : targets().find(T => touches(T, hbP, 0.45 + 0.42));
    if (T) { startHold(T); return; }
  }
  for (const hb of m.hb) {
    if (FT.f < hb.f[0] || FT.f > hb.f[1] || hb.off) continue;   // off: switched off by its move (Rollout too slow to hit)
    if (!hb.quiet && (!FT.swish || hb.f[0] === FT.f) && FT.swishF !== FT.t) { FT.swish = true; FT.swishF = FT.t; if (ACTIVE === LOCAL) swingSfx(hb); else fxEvent('s' + ACTIVE.slot + ':' + FT.t, () => swingSfx(hb)); }   // (online: once, even if first seen in a re-play)
    if (hb.bone != null) hb.r = boneBox(hb, hbP);
    else if (hb.s) { jointWorld(hb.s[0], hbA); jointWorld(hb.s[1], hbP); hbP.sub(hbA).multiplyScalar(hb.t).add(hbA); }
    else if (hb.o && !(S.GLB.ready && S.GLB.bones)) { hbP.fromArray(hb.o); J[hb.j].localToWorld(hbP); }
    else jointWorld(hb.j, hbP);
    if (S.showHB && used < hbPool.length) { const h = hbPool[used++]; h.position.copy(hbP); h.scale.setScalar(hb.r); h.visible = true; }
    if (hb.hi && FT.state === 'attack' && FT.grounded) (ACTIVE.live || (ACTIVE.live = [])).push({ x: hbP.x, y: hbP.y, z: hbP.z, r: hb.r, dmg: hb.dmg });   // for clanks (takeHit.js)
    if (hb.fx && hb.f[0] === FT.f) spawnRing(hbP, 0.5 * hb.fx);
    if (!hb.quiet && rnd() < 0.6) { v2.set((rnd() - 0.5) * 2, rnd() * 1.5, (rnd() - 0.5) * 2); emit(hbP, v2, hb.fx || m.special ? matCyan : matSpark, 0.18, 0.45, 0.2); }
    const g = hb.g || 0;
    if (S.arena) npcPoint(hbP, hb.r + 0.3, v2.set(fwdX(), 0.4, fwdZ()), hb.dmg || 5);   // citizens (Red Mesa) burst at a touch
    let ended = false;
    for (const T of targets()) {
      if (hb.groundOnly && !T.grounded) continue;            // ground shockwaves miss airborne targets
      if (hb.hg === false && T.grounded || hb.ha === false && !T.grounded) continue;
      if (FT.hit.has(g + (T.k || 0) * 100)) continue;        // each hitbox group connects once per move, per target
      // arena: aiming in 3D is harder, so every hit is much bigger and also reaches a metre further ahead (a wide arc in front)
      const rr = S.arena ? hb.r * 1.5 + 0.42 + ARENA_REACH : hb.r + 0.42;
      if (!touches(T, hbP, rr) && !(S.arena && touches(T, hbF.set(hbP.x + fwdX() * ARENA_AHEAD, hbP.y, hbP.z + fwdZ() * ARENA_AHEAD), rr))) continue;
      hitDummy(hb, hbP, T);
      if (m.onHit) m.onHit();
      if (FT.move !== m || (FT.state !== 'attack' && FT.state !== 'aerial')) { ended = true; break; }
    }
    if (ended) break;
  }
}
const ARENA_REACH = 0.45, ARENA_AHEAD = 1.0, hbF = new THREE.Vector3();
// A landed hit. On the dummy it applies here; on another fighter it's queued (see queueHit in takeHit.js).
export function hitDummy(hb, at, T = DM) {
  FT.hit.add((hb.g || 0) + (T.k || 0) * 100); FT.lastHitK = T.k || 0; FT.lastHitF = FT.f;   // (who and when: arena.js arenaLunge2)
  if (ACTIVE === LOCAL) S.lastHitT = T === DM ? 1 : T.slot + 2;   // who this player last hit (lock-on: D-pad up)
  const cm = FT.move || {};
  const dmg = Math.round(hb.dmg * (1 + FT.charge / (cm.chargeMax || 60) * (cm.chargeMul ?? 0.4)) * 10) / 10;   // a full smash charge is 1.4x
  let hx = fwdX(), hz = fwdZ(), buried = false;
  if (hb.radial) { const dx = T.pos.x - FT.pos.x, dz = T.pos.z - FT.pos.z, l = Math.hypot(dx, dz); if (l > 0.05) { hx = dx / l; hz = dz / l; } }
  if (hb.dir) { hx = hb.dir[0]; hz = hb.dir[1]; }                   // a shot: pushed the way it was flying
  if (hb.pull) { hx = -hx; hz = -hz; }                                // pulls the target in toward the attacker
  const mel = hb.kbg != null ? { bkb: hb.bkb || 0, kbg: hb.kbg, wdsk: hb.wdsk || 0, el: hb.el, sd: hb.sd || 0 } : null;
  if (mel && S.arena && FT.jabFin && FT.state === 'attack') { mel.bkb = mel.bkb * 1.3 + 25; mel.kbg *= 1.15; }   // arena: a jab string's last hit knocks back harder
  const lag = mel ? meleeHitlag(dmg, hb.el) : Math.min(14, Math.floor(3 + dmg / 3));
  if (heldNow(T)) {                                                   // hitting the one you're holding: damage only
    if (T.ft) queueHit(T, { dmg, ns: true }); else { DM.pct += dmg; DM.flash = 8; }
    S.hitstop = Math.min(lag, 6);
  } else if (T.ft) {                                                  // another fighter: it takes the hit once every fighter has moved
    const melee = S.arena && !hb.proj && !hb.dir, link = melee && hb.thr ? arenaThrowLink(cm, FT.f) : 0;   // (jab strings: no guaranteed stun, only their knockback's)   // arena hitstun (arena.js arenaKnock)
    queueHit(T, { dmg, proj: hb.proj, kb: hb.kb, kg: hb.kg, a: hb.a, hx, hz, hy: at.y, mel, thr: hb.thr, bounce: hb.bounce, melee, link, sweet: hb.sweet });
    S.hitstop = lag;
  } else if (mel && /^sleep/.test(mel.el || '')) {                    // Sing on the dummy: asleep (still) for 95 + 2 x percent frames
    if (DM.grounded) { DM.vel.set(0, 0, 0); DM.kbN = 0; DM.stun = 95 + 2 * Math.round(DM.pct); DM.flash = 8; }
  } else if (mel) {                                                   // the dummy, with Melee knockback (weight 100)
    DM.pct += dmg;
    const kb = meleeKnockback(mel, dmg, DM.pct - dmg, 100), a = meleeAngle(hb.a, kb, DM.grounded) * Math.PI / 180, sp = launchSpeed(kb);
    DM.kbDir.set(hx * Math.cos(a), Math.sin(a), hz * Math.cos(a));
    DM.vel.copy(DM.kbDir).multiplyScalar(sp); DM.kbN = Math.floor(sp / KB_DECAY);
    if (hb.bounce) { DM.vel.y = Math.max(Math.abs(DM.vel.y), BOUNCE_VY); DM.kbDir.copy(DM.vel).normalize(); DM.kbN = Math.floor(DM.vel.length() / KB_DECAY); }   // slammed: bounces up
    if (DM.grounded && DM.vel.y < 0) { DM.vel.y = -DM.vel.y * 0.7; DM.kbDir.y = -DM.kbDir.y; }   // spiked on the ground: it pops up
    if (DM.vel.y > 0) DM.grounded = false;
    FT.combo = DM.stun > 0 ? FT.combo + 1 : 1; FT.bestCombo = Math.max(FT.bestCombo, FT.combo);
    DM.stun = Math.round(meleeHitstun(kb) * (hb.thr ? throwStunMul() : 1));
    DM.spinAxis.set(hz, 0, -hx).normalize(); DM.spinRate = kb > TUMBLE_KB ? 0.1 + sp * 0.8 : 0.02;
    DM.flash = 8; S.hitstop = lag;
  } else {
    const wasGrounded = DM.grounded;
    DM.pct += dmg;
    const kb = hb.kb + hb.kg * DM.pct / 100;
    const a = hb.a * Math.PI / 180;
    DM.vel.set(hx * Math.cos(a) * kb, Math.sin(a) * kb, hz * Math.cos(a) * kb);
    if (DM.grounded && DM.vel.y < 0) DM.vel.y = -DM.vel.y * 0.7;      // spiked on the ground: it pops up
    if (hb.bury && wasGrounded) { DM.vel.set(0, 0, 0); DM.bury = Math.round(30 + DM.pct * 0.5); buried = true; }   // driven into the floor
    if (DM.vel.y > 0) DM.grounded = false;
    FT.combo = DM.stun > 0 ? FT.combo + 1 : 1;
    FT.bestCombo = Math.max(FT.bestCombo, FT.combo);
    DM.stun = Math.round(oldHitstun(kb) * (hb.thr ? throwStunMul() : 1));
    DM.spinAxis.set(hz, 0, -hx).normalize(); DM.spinRate = 0.12 + kb * 0.8;
    DM.flash = 8;
    S.hitstop = Math.min(14, Math.floor(3 + dmg / 3));
  }
  const spark = hb.el === 'fire' ? fireMat() : hb.el === 'electric' ? matCyan : matSpark;
  for (let i = 0; i < 10 + dmg * 1.5; i++) { v2.set(rnd() - 0.5, rnd() - 0.3, rnd() - 0.5).normalize().multiplyScalar(4 + rnd() * 6); emit(at, v2, rnd() > 0.4 ? spark : glintMat, 0.3 + rnd() * 0.2, 0.7 + rnd() * 0.6, 0.3); }
  { // frame-data sfx ids: the low bits pick punch (1) or kick (2), the high bits the strength (0, 32, 64)
    const tier = hb.sfx != null ? ['light', 'medium', 'strong'][Math.min(2, hb.sfx >> 5)] : dmg < 6 ? 'light' : dmg < 13 ? 'medium' : 'strong';
    if (!sfx(SOUNDS_COMMON[(hb.snd || 'punch') + ' hit ' + tier], 0.5 + 0.3 * Math.min(1, dmg / 14))) sfxHit(Math.min(1, dmg / 14));
    if (hb.el === 'electric') sfxZap(); }
  if (FT.move && FT.move.onHitSnd) charSfx(FT.move.onHitSnd, 0.6);
  if (buried) { DM.stun = DM.bury; say('Buried!'); dustRing(12, 2.5); }
  if (hb.sweet) { say(hb.msg || 'Clean hit!'); sfxZap(); spawnRing(at, 1.2); S.hitstop += 4; }
  else if (dmg >= 18) spawnRing(at, 1 + dmg / 25);
}
