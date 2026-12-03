// Projectiles: Spark's Pulse Shot bolts, Dave's fireballs and Boy From Pluto's gear (arrows, boomerang, bombs)
import * as THREE from 'three';
import { S } from '../state.js';
import { scene } from '../core/renderer.js';
import { rnd, v1, v2 } from '../core/util.js';
import { groundAt, sphereVsWorld } from '../world/collision.js';
import { arenaAimDir } from '../arena/arena.js';
import { npcPoint } from '../arena/world.js';
import { sfxAt } from '../core/audio.js';
import { LOCAL } from './context.js';
// Arena: shots stop at walls too
const hitsWall = p => { let h = false; sphereVsWorld(p, 0.06, () => { h = true; }); return h; };
import { emit } from '../core/particles.js';
import { SOUNDS_COMMON, ac, out, sfx, sfxHit, sfxHop } from '../core/audio.js';
import { matCyan } from '../core/materials.js';
import { FT, fwdX, fwdZ, targetAng } from './state.js';
import { jointWorld, loadGlb } from './rig.js';
import { CHARS } from './registry.js';
import { CH_SND, charSfx } from './sounds.js';
import { DM } from './dummy.js';
import { lockTarget, targets, touches } from './targets.js';
import { queueHit } from './takeHit.js';
import { hitDummy } from './hitboxes.js';
import { spawnRing, matSpark } from '../core/particles.js';

// Pulse Shot bolts
const boltGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.8, 5); boltGeo.rotateX(Math.PI / 2);
const boltMat = new THREE.MeshBasicMaterial({ color: 0x9ff0ff });
const BOLT_SPEED = 1.5, ZAX = new THREE.Vector3(0, 0, 1), v3 = new THREE.Vector3();
// A shot's hitbox from the frame data (the firing move's projectileHitboxes, by state; framedata.js), its reach in
// metres (size in model units, plus the 0.42 m body allowance the melee hitboxes get), and its Melee hit
const shotBox = (n, st = 0) => { const l = S.MOVES[n] && S.MOVES[n].shotHb; return l ? l.find(b => b.st === st) || l[0] : null; };
const reach = (b, def) => b ? b.size * (S.GLB.model ? S.GLB.model.scale.x : 0.11) + 0.42 : def;
const shotHit = (b, dir, dmg) => ({ dmg: dmg ?? b.dmg, a: b.a, bkb: b.bkb, kbg: b.kbg, wdsk: b.wdsk, el: b.el, dir });
// at: a target to shoot straight at (e.g. the one just thrown); otherwise the lock-on target, led, or straight ahead
export function fireBolt(at) {
  const b = bolts.find(b => b.life <= 0); if (!b) return;
  jointWorld('fistR', b.pos); b.prev.copy(b.pos);
  if (!at && S.arena && arenaAimDir(b.pos, v1)) b.vel.copy(v1).normalize().multiplyScalar(BOLT_SPEED);   // arena: at the crosshair
  else if (at) b.vel.set(at.pos.x, at.pos.y + 0.6, at.pos.z).sub(b.pos).normalize().multiplyScalar(BOLT_SPEED);
  else if (FT.lock) {   // auto-aim: lead the target by where it will be when the shot arrives
    const L = lockTarget(), T = v1.set(L.pos.x, L.pos.y + 0.8, L.pos.z);
    for (let i = 0, t = T.distanceTo(b.pos) / BOLT_SPEED; i < 3; i++, t = T.distanceTo(b.pos) / BOLT_SPEED)
      T.set(L.pos.x + L.vel.x * t, Math.max(L.pos.y + 0.4, L.pos.y + 0.8 + L.vel.y * t - (L.grounded ? 0 : 0.007 * t * t)), L.pos.z + L.vel.z * t);
    b.vel.subVectors(T, b.pos).normalize().multiplyScalar(BOLT_SPEED);
  } else b.vel.set(fwdX() * BOLT_SPEED, 0, fwdZ() * BOLT_SPEED);
  b.life = 34; b.h = 0;
  b.m.quaternion.setFromUnitVectors(ZAX, v2.copy(b.vel).normalize()); b.m.visible = true;
  if (!(S.arena && sfxAt('aLaser', b.pos, 0.45)) && !charSfx(CH_SND().bolt, 0.45)) sfxPew();
}
export function boltsTick() {
  for (const b of bolts) {
    if (b.life <= 0) continue;
    b.prev.copy(b.pos); b.pos.add(b.vel);
    if (--b.life <= 0) { b.m.visible = false; continue; }
    const g = groundAt(b.pos.x, b.pos.z, b.pos.y + 0.5, b.pos.y - 0.05);
    if (g || S.arena && hitsWall(b.pos)) { b.life = 0; b.m.visible = false; continue; }
    let hitT = null;
    const ts = targets(), hb = shotBox('nspecialLoop'), r = (b.h === 1 ? 0.6 : reach(hb, 0.5)) + (S.arena ? 0.25 : 0), dmg = hb ? hb.dmg : 3;   // arena: easier to hit
    if (b.h === 1 && (FT.t & 1)) emit(b.pos, v2.set((rnd() - 0.5), 0.6, (rnd() - 0.5)), matCyan, 0.2, 0.45, 0);
    if (b.h === 1) flameHoming(b);
    for (let k = 1; k <= 6 && !hitT; k++) { v3.lerpVectors(b.prev, b.pos, k / 6); hitT = ts.find(T => touches(T, v3, r)); }
    if (!hitT && S.arena && npcPoint(b.pos, r, b.vel)) { b.life = 0; b.m.visible = false; continue; }
    if (hitT && b.h) {   // a green flame (a small fiery knock) or a reflected shot (a jolt)
      const l = Math.hypot(b.vel.x, b.vel.z) || 1;
      gearHit(hitT, b, b.h === 2 ? { dmg: b.d, a: 361, bkb: 22, kbg: 40, el: 'normal', dir: [b.vel.x / l, b.vel.z / l] } : { dmg: b.d, a: 45, bkb: 14, kbg: 35, el: 'fire', dir: [b.vel.x / l, b.vel.z / l] });
      b.life = 0; b.m.visible = false;
    } else if (hitT) {
      if (hitT.ft && S.arena) { const l = Math.hypot(b.vel.x, b.vel.z) || 1; gearHit(hitT, b, { dmg, a: 361, bkb: 12, kbg: 25, el: 'normal', dir: [b.vel.x / l, b.vel.z / l] }); }   // arena: his special's laser knocks back a little
      else if (hitT.ft) queueHit(hitT, { dmg, ns: 1 }); else { DM.pct += dmg; DM.flash = 4; }   // damage only: no knockback, no hitstun
      b.life = 0; b.m.visible = false;
      for (let i = 0; i < 6; i++) { v2.set(rnd() - 0.5, rnd(), rnd() - 0.5).multiplyScalar(4); emit(b.pos, v2, matCyan, 0.25, 0.5, 0.3); }
      sfxHit(0.1);
    }
  }
}
export function renderBolts(alpha) {
  for (const b of bolts) if (b.life > 0) {
    b.m.position.lerpVectors(b.prev, b.pos, alpha);
    const fl = b.h > 0; b.m.material = b.h === 2 ? energyMat : fl ? flameMat : boltMat; b.m.geometry = fl ? flameGeo : boltGeo;
    if (fl) { b.m.rotation.x += 0.4; b.m.rotation.y += 0.3; b.m.scale.setScalar(0.8 + 0.4 * Math.random()); } else b.m.scale.setScalar(1);
  }
}
function sfxPew() {
  if (!ac) return;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'square'; o.frequency.setValueAtTime(2400, t); o.frequency.exponentialRampToValueAtTime(500, t + 0.1);
  g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g).connect(out()); o.start(t); o.stop(t + 0.13);
}

// Ember Orbs: slow, straight, gravity-free fireballs
const orbGeo = new THREE.IcosahedronGeometry(0.2, 1), orbMat = new THREE.MeshBasicMaterial({ color: 0x8dff6a, transparent: true, opacity: 0.88 });
// Each fighter has its own pools of shots (fighter/context.js binds them)
const shot = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.visible = false; scene.add(m); return { m, pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0 }; };
export function makeShots() {
  const s = { bolts: [], orbs: [], gear: [] }; for (let i = 0; i < 8; i++) s.bolts.push(shot(boltGeo, boltMat)); for (let i = 0; i < 4; i++) s.orbs.push(shot(orbGeo, orbMat));
  for (const k of GEAR_KINDS) s.gear.push(gearShot(k));
  return s;
}
let bolts, orbs, gear;
export let SHOTS;
export function bindShots(s) { SHOTS = s; bolts = s.bolts; orbs = s.orbs; gear = s.gear; }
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
    const hb = shotBox('nspecial'), hitT = targets().find(T => touches(T, o.pos, reach(hb, 0.6)));
    if (hitT) {
      const l = Math.hypot(o.vel.x, o.vel.z) || 1;
      if (hb) gearHit(hitT, o, shotHit(hb, [o.vel.x / l, o.vel.z / l]));   // the frame data's fireball
      else if (hitT.ft) queueHit(hitT, { dmg: 6, kb: 0.1, kg: 0, a: 60, hx: o.vel.x / l, hz: o.vel.z / l });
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
export function shotState() { return [...bolts, ...orbs, ...gear].map(b => ({ pos: b.pos.clone(), prev: b.prev.clone(), vel: b.vel.clone(), life: b.life, q: b.m.quaternion.clone(), t: b.t, d: b.d, h: b.h })); }
export function setShotState(st) {
  [...bolts, ...orbs, ...gear].forEach((b, i) => { const o = st[i]; b.pos.copy(o.pos); b.prev.copy(o.prev); b.vel.copy(o.vel); b.life = o.life; b.m.quaternion.copy(o.q); b.m.visible = o.life > 0; if (o.t != null) { b.t = o.t; b.d = o.d; b.h = o.h; } });
}
export function renderOrbs(alpha) { for (const o of orbs) if (o.life > 0) o.m.position.lerpVectors(o.prev, o.pos, alpha); }

// ---------- Boy From Pluto's gear: bow arrows, the boomerang and bombs ----------
// Each fighter has 3 arrows, 1 boomerang and 2 bombs. They hit with Melee knockback through hitDummy (hb.dir: pushed
// the way the shot flies), without charging the thrower's hitlag on another fighter. t: frames alive; d: damage
// (arrows) or 1 once the boomerang turns back; h: what it has already hit (boomerang: 1 out, 2 back).
const arrowGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.75, 4); arrowGeo.rotateX(Math.PI / 2);
const rangGeo = new THREE.TorusGeometry(0.2, 0.045, 4, 10, Math.PI * 1.2), bombGeo = new THREE.SphereGeometry(0.19, 10, 8);
const GEAR_KINDS = ['arrow', 'arrow', 'arrow', 'arrow', 'arrow', 'arrow', 'rang', 'bomb', 'bomb'];   // (six arrows: the arena bow fires fast)
const GEAR_GEO = { arrow: arrowGeo, rang: rangGeo, bomb: bombGeo };
const GEAR_MAT = { arrow: new THREE.MeshBasicMaterial({ color: 0xd8c39a }), rang: new THREE.MeshLambertMaterial({ color: 0x9a6b3a }), bomb: new THREE.MeshLambertMaterial({ color: 0x23284a }) };
// A gear shot is a group holding a stand-in shape (prim), or the character's own model of it (CHARS[id].gear: { arrow,
// rang, bomb: model paths }; arrows point along +z, the boomerang lies in its model's y-z plane), sized like the fighter
function gearShot(k) {
  const m = new THREE.Group(), prim = new THREE.Mesh(GEAR_GEO[k], GEAR_MAT[k]);
  if (k === 'rang') prim.rotation.x = Math.PI / 2;
  m.add(prim); m.visible = false; scene.add(m);
  return { m, prim, pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, kind: k, t: 0, d: 0, h: 0, dress: null };
}
const TPL = {};
function dress(g) {
  let path = (CHARS[S.charId].gear || {})[g.kind] || null;
  const SK = (CHARS[S.charId].skins || [])[S.skin]; if (path && SK && SK.parts && SK.parts[path]) path = SK.parts[path];   // the thrower's skin's own arrows, boomerang, bombs
  if (path && TPL[path] === undefined) { TPL[path] = null; loadGlb(path, gg => { TPL[path] = gg.scene; }, () => console.info(path + ' not loaded')); }
  const want = path && TPL[path] ? path : null;
  if (g.dress === want) return;
  if (g.model) { g.m.remove(g.model); g.model = null; }
  g.dress = want; g.prim.visible = !want;
  if (!want) return;
  g.model = TPL[want].clone(); g.model.scale.setScalar(S.GLB.model ? S.GLB.model.scale.x : 0.11);
  if (g.kind === 'rang') g.model.rotation.z = Math.PI / 2;   // lies flat, spinning about the vertical
  g.m.add(g.model);
}
const hand = () => CHARS[S.charId].shotHand || 'fistR';
const itemHand = () => CHARS[S.charId].itemHand || hand();   // the boomerang and bombs (Pluto: the right hand; the bow is in the left)
bindShots(makeShots());
const aimAng = () => FT.lock ? targetAng() : FT.yaw;
const freeGear = k => gear.find(g => g.kind === k && g.life <= 0);
const hasGround = h => h != null;
// A shot's hit: no smash charge, no hitlag for the shooter, and the next shot can hit the same target again
export function gearHit(T, g, hb) {
  const hs = S.hitstop, ch = FT.charge, mv = FT.move; FT.charge = 0;
  if (FT.state !== 'attack' && FT.state !== 'aerial') FT.move = null;
  hitDummy(Object.assign({ wdsk: 0, sd: 0, g: 90, snd: 'punch', proj: true }, hb), g.pos, T);   // proj: a reflector can send it back
  FT.charge = ch; FT.move = mv; FT.hit.delete((hb.g ?? 90) + (T.k || 0) * 100); if (T.ft) S.hitstop = hs;
}
// Arena weapons' projectiles (Dave's green flame bursts): bolts with a hit of their own (h 1) and their own look
const flameMat = new THREE.MeshBasicMaterial({ color: 0x7dff4a, transparent: true, opacity: 0.9 });
const flameGeo = new THREE.IcosahedronGeometry(0.16, 1);
// Dave's flames home in lightly: an enemy within 25 m and about 20 degrees of the flight line bends it toward their chest
// by at most HOME_TURN radians a frame, so a target moving sideways quickly still gets out of the way
const HOME_TURN = 0.022, HOME_CONE = 0.3, _hv = new THREE.Vector3(), _ht = new THREE.Vector3();
function flameHoming(b) {
  const sp = b.vel.length(); if (sp < 1e-4) return;
  _hv.copy(b.vel).divideScalar(sp);
  let best = null, ba = HOME_CONE;
  for (const T of targets()) {
    const h = T.charId && CHARS[T.charId] ? CHARS[T.charId].height || 1.72 : 1.72;
    _ht.set(T.pos.x - b.pos.x, T.pos.y + h * 0.55 - b.pos.y, T.pos.z - b.pos.z);
    const d = _ht.length(); if (d < 0.3 || d > 25) continue;
    const a = Math.acos(Math.max(-1, Math.min(1, _ht.dot(_hv) / d)));
    if (a < ba) { ba = a; best = _ht.clone().divideScalar(d); }
  }
  if (!best) return;
  const t = Math.min(1, HOME_TURN / Math.max(ba, 1e-4));   // turn by at most HOME_TURN
  _hv.lerp(best, t).normalize(); b.vel.copy(_hv).multiplyScalar(sp);
}
// kind 1: a green flame (Dave), 2: a reflected energy shot (Spark's Static Field)
export function fireShot(from, dir, sp, life, dmg, kind = 1) {
  const b = bolts.find(b => b.life <= 0); if (!b) return;
  b.pos.copy(from); b.prev.copy(from); b.vel.copy(dir).normalize().multiplyScalar(sp); b.life = life; b.d = dmg; b.h = kind; b.m.visible = true;
}
const energyMat = new THREE.MeshBasicMaterial({ color: 0x8ff6ff, transparent: true, opacity: 0.95 });
// c: the bow's charge, 0 to 1 (faster, flatter and harder hitting when full): the data's damage plus 3 to 11
export function fireArrow(c) {
  const g = freeGear('arrow'); if (!g) return;
  dress(g); jointWorld(hand(), g.pos); g.prev.copy(g.pos);
  const a = aimAng(), sp = S.arena ? 2.6 + 0.8 * c : 0.5 + 0.6 * c;   // arena: nearly as fast as a bullet (156-204 m/s)
  g.vel.set(Math.sin(a) * sp, 0.02, Math.cos(a) * sp);
  if (S.arena && arenaAimDir(g.pos, v1)) { const d = v1.length() || 1; g.vel.copy(v1).multiplyScalar(sp / d); g.vel.y += 0.003 * d / sp; }   // arena: at the crosshair, lifted for the drop
  g.life = S.arena ? 40 : 70; g.t = 0; g.d = Math.round(S.arena ? 7 + 9 * c : 4 + 8 * c); g.h = 0; g.m.visible = true; g.nm = 0;
  if (S.arena) sfxAt('aBowShoot', g.pos, 0.55);
  sfxPew();
}
export function throwRang() {
  const g = freeGear('rang'); if (!g) return;
  dress(g); jointWorld(itemHand(), g.pos); g.prev.copy(g.pos);
  const a = aimAng(); g.vel.set(Math.sin(a), 0, Math.cos(a)); g.life = 160; g.t = 0; g.d = 0; g.h = 0; g.m.visible = true;
}
// Bombs: pulled out into the hand (FT.bomb: fuse frames left; the hand's prop shows it), held until thrown. The fuse burns
// in the hand too: it goes off there if held too long, and he drops it if he's hit or grabbed.
export const BOMB_FUSE = 240;
export function pullBomb() { if (!(FT.bomb > 0) && freeGear('bomb')) FT.bomb = BOMB_FUSE; }
// dir: 'fwd' (the way he faces), 'up' or 'down'; hard: a smash throw. Grounded down sets it at his feet.
export function throwBomb(dir, hard) {
  const g = freeGear('bomb'), fuse = FT.bomb; FT.bomb = 0; if (!g || !(fuse > 0)) return;
  dress(g); jointWorld(itemHand(), g.pos); g.prev.copy(g.pos);
  const a = FT.yaw, s = Math.sin(a), c = Math.cos(a), k = hard ? 1.3 : 1;
  if (dir === 'up') g.vel.set(s * 0.02 + FT.vel.x * 0.5, 0.28 * k, c * 0.02 + FT.vel.z * 0.5);
  else if (dir === 'down') g.vel.set(FT.vel.x * 0.5, FT.grounded ? 0 : -0.3 * k, FT.vel.z * 0.5);
  else g.vel.set(s * 0.3 * k + FT.vel.x * 0.5, 0.1, c * 0.3 * k + FT.vel.z * 0.5);
  g.life = fuse; g.t = 0; g.h = 0; g.m.visible = true; sfxHop(0.5);
}
function dropBomb() { const d = FT.vel.clone(); FT.vel.set(0, 0, 0); throwBomb('down', false); FT.vel.copy(d); }
function heldBombTick() {
  if (!(FT.bomb > 0)) return;
  if (FT.state === 'hitstun' || FT.state === 'grabbed' || FT.dead) { dropBomb(); return; }
  if (--FT.bomb <= 0) { const g = freeGear('bomb'); if (g) { dress(g); jointWorld(itemHand(), g.pos); boom(g); } }   // goes off in his hand
}
function boom(g) {
  g.life = 0; g.m.visible = false; spawnRing(g.pos, 2.2);
  for (let i = 0; i < 24; i++) { v2.set(rnd() - 0.5, rnd(), rnd() - 0.5).normalize().multiplyScalar(5 + rnd() * 5); emit(g.pos, v2, matSpark, 0.4, 0.9, 0.2); }
  const hb = shotBox('dspecial', 2);   // the blast (state 2)
  for (const T of targets()) if (touches(T, g.pos, reach(hb, 1.4))) {
    const dx = T.pos.x - g.pos.x, dz = T.pos.z - g.pos.z, l = Math.hypot(dx, dz) || 1;
    gearHit(T, g, hb ? shotHit(hb, [dx / l, dz / l]) : { dmg: 8, a: 75, bkb: 40, kbg: 60, el: 'fire', dir: [dx / l, dz / l] });
  }
  sfxHit(0.9);
}
export function gearTick() {
  heldBombTick();
  for (const g of gear) {
    if (g.life <= 0) continue;
    g.prev.copy(g.pos); g.t++;
    if (g.kind === 'arrow') {
      g.vel.y -= 0.006; g.pos.add(g.vel);
      g.m.quaternion.setFromUnitVectors(ZAX, v2.copy(g.vel).normalize());
      if (S.arena && !g.nm && LOCAL && LOCAL.ft !== FT && g.t > 3 && LOCAL.pos.distanceTo(v3.set(g.pos.x, g.pos.y - 1, g.pos.z)) < 1.8) { g.nm = 1; sfxAt('aArrowNear', g.pos, 0.6); }   // whizzing past you
      if (S.arena) {   // fast arrows: step along the flight, a fighter checked before a wall at each step; a hitbox twice the size
        const hb = shotBox('nspecialEnd'), r = reach(hb, 0.4) * 2 + 0.25, ts = targets(), n = Math.max(4, Math.ceil(g.vel.length() / 0.4));
        let T = null, blocked = false;
        for (let k = 1; k <= n && !T && !blocked; k++) {
          v3.lerpVectors(g.prev, g.pos, k / n); T = ts.find(T => touches(T, v3, r));
          if (!T && npcPoint(v3, 0.3, g.vel)) blocked = true;
          if (!T && (hitsWall(v3) || hasGround(groundAt(v3.x, v3.z, v3.y + 0.4, v3.y - 0.05)))) blocked = true;
        }
        if (T) {
          g.pos.copy(v3); sfxAt('aArrowFlesh', g.pos, 0.6);
          const l = Math.hypot(g.vel.x, g.vel.z) || 1, dir = [g.vel.x / l, g.vel.z / l];
          gearHit(T, g, hb ? shotHit(hb, dir, hb.dmg + g.d - 1) : { dmg: g.d, a: 361, bkb: 10, kbg: 50, el: 'normal', dir }); g.life = 0; g.m.visible = false; continue;
        }
        if (blocked) { g.pos.copy(v3); sfxAt('aArrowWall', g.pos, 0.5); g.life = 0; g.m.visible = false; continue; }
        if (--g.life <= 0) { g.m.visible = false; }
        continue;
      }
      if (--g.life <= 0 || hasGround(groundAt(g.pos.x, g.pos.z, g.pos.y + 0.4, g.pos.y - 0.05)) || S.arena && hitsWall(g.pos)) {
        if (S.arena && g.life > 0) sfxAt('aArrowWall', g.pos, 0.5); g.life = 0; g.m.visible = false; continue; }
      let T = null; const ts = targets(), hb = shotBox('nspecialEnd'), r = reach(hb, 0.4) + (S.arena ? 0.25 : 0);
      for (let k = 1; k <= 4 && !T; k++) { v3.lerpVectors(g.prev, g.pos, k / 4); T = ts.find(T => touches(T, v3, r)); }
      if (T && S.arena) sfxAt('aArrowFlesh', g.pos, 0.6);
      if (T) { const l = Math.hypot(g.vel.x, g.vel.z) || 1, dir = [g.vel.x / l, g.vel.z / l]; gearHit(T, g, hb ? shotHit(hb, dir, hb.dmg + g.d - 1) : { dmg: g.d, a: 361, bkb: 10, kbg: 50, el: 'normal', dir }); g.life = 0; g.m.visible = false; }
    } else if (g.kind === 'rang') {
      // flies out, slowing, then homes back to the thrower's hand and is caught
      if (!g.d) { const sp = Math.max(0, 0.42 - 0.012 * g.t), l = Math.hypot(g.vel.x, g.vel.z) || 1; g.vel.x *= sp / l; g.vel.z *= sp / l; if (sp <= 0.02) g.d = 1; }
      else { jointWorld(itemHand(), v3); v3.sub(g.pos); const l = v3.length(); if (l < 0.7) { g.life = 0; g.m.visible = false; const c = CHARS[S.charId].onRangCatch; if (c) c(); continue; } g.vel.copy(v3).multiplyScalar(Math.min(0.36, 0.08 + g.t * 0.004) / l); }
      g.pos.add(g.vel); g.m.rotation.y += 0.5;
      if (--g.life <= 0) { g.life = 0; g.m.visible = false; continue; }
      const bit = g.d ? 2 : 1; if (g.h & bit) continue;
      // frame data states: 0 fresh (the first 18 frames out), 1 later on the way out, 2 coming back
      const early = !g.d && g.t < 18, hb = shotBox('sspecialN', g.d ? 2 : early ? 0 : 1);
      const T = targets().find(T => touches(T, g.pos, reach(hb, 0.45)));
      if (T) {
        const l = Math.hypot(g.vel.x, g.vel.z) || 1, dir = [g.vel.x / l, g.vel.z / l];
        gearHit(T, g, hb ? shotHit(hb, dir) : { dmg: g.d ? 5 : early ? 10 : 7, a: 361, bkb: g.d ? 5 : 20, kbg: g.d ? 40 : 60, el: 'normal', dir });
        g.h |= bit; g.d = 1;   // turns back once it hits
      }
    } else {   // bomb: arcs, bounces, rolls to a stop; goes off on a fighter or when the fuse runs out
      g.vel.y -= 0.012; g.pos.add(g.vel);
      const gy = groundAt(g.pos.x, g.pos.z, g.pos.y + 0.3, g.pos.y - 0.3);
      if (hasGround(gy) && g.vel.y < 0 && g.pos.y < gy.y + 0.19) { g.pos.y = gy.y + 0.19; g.vel.y = g.vel.y < -0.06 ? -g.vel.y * 0.35 : 0; g.vel.x *= 0.85; g.vel.z *= 0.85; }
      g.m.rotation.x += g.vel.z * 2; g.m.rotation.z -= g.vel.x * 2;
      if (g.pos.y < -25) { g.life = 0; g.m.visible = false; continue; }
      const hb = shotBox('dspecial', 1), T = g.t > 6 ? targets().find(T => touches(T, g.pos, reach(hb, 0.4))) : null;
      if (T && hb) { const l = Math.hypot(g.vel.x, g.vel.z) || 1; gearHit(T, g, shotHit(hb, [g.vel.x / l, g.vel.z / l])); }   // the bomb itself (state 1), then the blast
      if (--g.life <= 0 || T) boom(g);
      else if (g.life < 50 && g.life % 6 === 0) emit(g.pos, v2.set(0, 1.5, 0), matSpark, 0.15, 0.3, 0);
    }
  }
}
// Arrows leave a fading streak behind them (effects only): a thin cone along the flight, longer the faster it flies
const trailGeo = new THREE.CylinderGeometry(0.035, 0.0, 1, 6, 1, true); trailGeo.rotateX(-Math.PI / 2); trailGeo.translate(0, 0, -0.5);
const trailMat = new THREE.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
export function renderGear(alpha) {
  for (const g of gear) {
    if (g.life <= 0) continue;
    g.m.position.lerpVectors(g.prev, g.pos, alpha);
    if (g.kind !== 'arrow') continue;
    if (!g.trail) { g.trail = new THREE.Mesh(trailGeo, trailMat); g.trail.frustumCulled = false; g.m.add(g.trail); }
    const sp = g.vel.length(), len = Math.min(g.t * sp, S.arena ? 5 : 1.4, sp * 2.2);
    g.trail.scale.set(1, 1, Math.max(0.05, len)); g.trail.visible = len > 0.1;
  }
}
