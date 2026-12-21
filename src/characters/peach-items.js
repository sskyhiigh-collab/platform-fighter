// Peach's own Melee items, kept in the bolt pool (projectiles.js XK, rollback-safe): PlPe.dat articles, by the decomp
// (it/kinds/itpeachturnip.c, itpeachexplode.c, itpeachtoadspore.c) and their attributes / item-state hitboxes
// (tools/melee-rip/art.py). Sizes are Melee units (the scripts' /255), speeds units a frame (x MUm: metres).
//   20 the thrown turnip (article 1): falls at 0.051 to 1.8 (its common attrs), lives 140 frames; its hit is the face's
//      damage (it_802BD4AC's table, b.c), 361 degrees, 60 growth, 25 base, size 600. As itpeachturnip.c: a hit spends
//      it (it bounces off the one it hit, state 1: no hitbox and no collision, it falls through the floor until its
//      life runs out); a wall bounces it back, spent the same way; the floor destroys it (Item_80269978: its
//      collision callback returns true). Peach can catch it (peachCatch) while it lasts.
//   23-25 the rare pulls (1 in 128, PlPe.dat attrs +0x14 / +0x18: Bob-omb 2, Mr. Saturn 3, Beam Sword 1 in 6), thrown
//      as Melee's common items (ItCo.dat itPublicData x4[6 / 7 / 12], tools/melee-rip/itco.py): see pullTick.
//   21 Peach Bomber's explosion (article 0): 16 % 70 degrees 40 / 80, size 1600; with a smash input 18 % 55 degrees,
//      100 base, size 1536. Hits each one once over its first 4 frames.
//   22 a Toad spore (article 4): 3 % 80 degrees 50 / 80, size 900. Hits each one once in its 12 frames.
import * as THREE from 'three';
import { S } from '../state.js';
import { FT } from '../fighter/state.js';
import { XK, SHOTS, freeBolt, boltModel, hitsWall, gearHit, ssDir, MUm } from '../fighter/projectiles.js';
import { targets, touches } from '../fighter/targets.js';
import { groundAt } from '../world/collision.js';
import { npcPoint } from '../arena/world.js';
import { spawnRing, emit, spawnExplosion } from '../core/particles.js';
import { rnd } from '../core/util.js';

export const TURNIP = 20, EXPLODE = 21, SPORE = 22, BOBOMB = 23, SATURN = 24, SWORD = 25;
export const TURNIP_GLB = 'models/peach-turnip.glb';
const v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
// a target's bit in b.st (who it has hit already)
const bit = T => 1 << (((T.slot ?? 29) | 0) % 30);
const gone = b => { b.life = 0; b.m.visible = false; };
const reach = sz => sz * MUm + 0.42 + (S.arena ? 0.25 : 0);

// ---------- The turnip's faces (its TexAnim's 8 images, textures/peach/turnip-face<n>.png; mtexanim.py) ----------
// Odds and damage by face (it_802BD4AC's table, PlPe.dat article 1): smile .. the dot-eyed 30 % one
export const FACES = [[35, 2], [6, 2], [5, 2], [3, 2], [3, 2], [4, 6], [1, 12], [1, 30]];
const FACE_TEX = [];
const texLoader = new THREE.TextureLoader();
export function faceTex(i) {
  if (!FACE_TEX[i]) {
    const t = texLoader.load('textures/peach/turnip-face' + i + '.png');
    t.flipY = false; t.encoding = THREE.sRGBEncoding; FACE_TEX[i] = t;
  }
  return FACE_TEX[i];
}
for (let i = 0; i < 8; i++) faceTex(i);
// the face DObj (dobj_7) of a turnip model copy shows face i
export function turnipFace(o, i) {
  let m = o.userData.face;
  if (m === undefined) { m = null; o.traverse(x => { if (x.isMesh && [].concat(x.material)[0].name === 'dobj_7') m = x; }); o.userData.face = m; }
  if (!m || o.userData.faceI === i) return;
  if (!m.userData.own) { m.material = [].concat(m.material)[0].clone(); m.userData.own = true; }
  m.material.map = faceTex(i); m.material.transparent = true; m.material.alphaTest = 0.5; m.material.needsUpdate = true; o.userData.faceI = i;
}

// ---------- 20: the thrown turnip ----------
// from: where it leaves (world); dir: unit vector it flies along; sp: units a frame; face 0-7
export function throwTurnip(from, dir, sp, face) {
  const b = freeBolt(); if (!b) return null;
  b.pos.copy(from); b.prev.copy(from); b.vel.copy(dir).multiplyScalar(sp * MUm);
  b.life = 140; b.h = TURNIP; b.d = face; b.c = FACES[face][1]; b.st = 0; b.t = 0; b.m.visible = true;
  return b;
}
XK[TURNIP] = {
  tick(b) {
    b.prev.copy(b.pos); b.t++;
    b.vel.y = Math.max(b.vel.y - 0.051 * MUm, -1.8 * MUm);
    b.pos.add(b.vel);
    if (--b.life <= 0) { gone(b); return; }
    if (b.st) return;                             // spent (state 1): no hitbox, no collision
    const n = Math.max(1, Math.ceil(b.vel.length() / 0.25)), r = reach(600 / 255);
    let T = null, wall = false, floor = false;
    for (let k = 1; k <= n && !T && !wall && !floor; k++) {
      v3.lerpVectors(b.prev, b.pos, k / n);
      T = targets().find(T => touches(T, v3, r));
      if (!T && S.arena && (hitsWall(v3) || npcPoint(v3, 0.2, b.vel))) wall = true;
      else if (!T && groundAt(v3.x, v3.z, v3.y + 0.2, v3.y - 0.05) != null) floor = true;
    }
    if (T) {
      b.pos.copy(v3); gearHit(T, b, { dmg: b.c, a: 361, kbg: 60, bkb: 25, wdsk: 0, el: 'normal', dir: ssDir(b.vel) });
      bounceOff(b);                               // itColl_BounceOffVictim, then state 1
    } else if (wall) { b.pos.copy(b.prev); b.vel.x *= -0.5; b.vel.z *= -0.5; b.st = 1; }   // it_80276FC4: off the wall, state 1
    else if (floor) { spawnRing(v3, 0.3); gone(b); }
  },
  render(b, alpha) {
    const o = boltModel(b, TURNIP_GLB); if (!o) return;
    o.visible = true; o.scale.setScalar(MUm); turnipFace(o, b.d | 0);
    o.rotation.set((b.t + alpha) * 0.35, Math.atan2(b.vel.x, b.vel.z), 0, 'YXZ');   // end over end along its way
  },
};

const bounceOff = b => { b.st = 1; b.vel.set(-b.vel.x * 0.3, 1.2 * MUm, -b.vel.z * 0.3); };

// ---------- 23-25: the rare pulls, thrown (ItCo.dat; b.d: the FT.veg code, 9 / 10 / 11) ----------
// b.st: 0 thrown (its hitbox out), 1 spent (bounced off someone or a wall: falls, lands), 2 on the floor, 3 walking.
//   Bob-omb (ItCo item 6; itbombhei.c): thrown, it hits 25 % (361, 90 / 30, size 800) and any touch sets it off; it
//     lands without going off only slower than its special attrs +0x20 / +0x24 (0.8 across, 0.7 down: fn_80280974),
//     else goes off. On the floor it sits 160 frames (+0x10), then walks (0.1 a frame, +0x1C) and goes off at 480
//     (+0x14) or on touching someone. Its explosion: 25 % 361 degrees 90 / 30, size 2000, fire (item state 3).
//   Mr. Saturn (item 7): thrown, 3 % 361 50 / 10, size 1000; a hit bounces it off. On the floor it wanders.
//   Beam Sword (item 12): thrown, 5 % 361 100 / 10 slash, size 1100; a hit bounces it off. On the floor it lies.
// Falls (common attrs +0x10 / +0x14): Bob-omb and Mr. Saturn 0.074 to 2 / 1.2, the sword 0.08 to 2. Left lying, they
// last 1200 frames (the sword's own +0x00; used for all three). Peach picks them up (peachCatch).
export const PULL_KIND = { 9: BOBOMB, 10: SATURN, 11: SWORD };
export const PULL_GLB = { 9: 'models/item-bobomb.glb', 10: 'models/item-mr-saturn.glb', 11: 'models/item-beam-sword.glb' };
export const PULL_SCALE = { 9: 0.78, 10: 1.12, 11: 1.2 };   // (each item's common +0x60)
const PULL = {
  [BOBOMB]: { fall: [0.074, 2], hit: { dmg: 25, a: 361, kbg: 90, bkb: 30, size: 800 / 255, el: 'normal' } },
  [SATURN]: { fall: [0.074, 1.2], hit: { dmg: 3, a: 361, kbg: 50, bkb: 10, size: 1000 / 255, el: 'normal' } },
  [SWORD]: { fall: [0.08, 2], hit: { dmg: 5, a: 361, kbg: 100, bkb: 10, size: 1100 / 255, el: 'slash' } },
};
const LIE = 1200, BOMB_SIT = 160, BOMB_WALK = 480, BOMB_SP = 0.1, SATURN_SP = 0.25;
export function throwPull(from, dir, sp, veg) {
  const b = freeBolt(); if (!b) return null;
  b.pos.copy(from); b.prev.copy(from); b.vel.copy(dir).multiplyScalar(sp * MUm);
  b.life = 300; b.h = PULL_KIND[veg]; b.d = veg; b.st = 0; b.t = 0; b.c = Math.atan2(dir.x, dir.z); b.m.visible = true;
  return b;
}
const gy = g => g ? g.y : null;   // (groundAt gives { y, soft } or null)
const onFloor = b => gy(groundAt(b.pos.x, b.pos.z, b.pos.y + 0.3, b.pos.y - 0.05));
function land(b, gy) { b.pos.y = gy; b.vel.set(0, 0, 0); b.st = 2; b.t = 0; b.life = LIE; }
function bombGo(b) { bombExplode(b.pos); spawnExplosion(b.pos, 1.1); gone(b); }
function pullTick(b) {
  const P = PULL[b.h];
  b.prev.copy(b.pos); b.t++;
  if (--b.life <= 0) { if (b.h === BOBOMB) bombGo(b); else gone(b); return; }
  if (b.st >= 2) {                                // on the floor: sits, walks, falls off edges
    if (b.h === BOBOMB && b.st === 2 && b.t >= BOMB_SIT) { b.st = 3; b.t = 0; }
    if (b.h === BOBOMB && b.st === 3 && b.t >= BOMB_WALK) { bombGo(b); return; }
    const sp = b.h === BOBOMB ? (b.st === 3 ? BOMB_SP : 0) : b.h === SATURN ? SATURN_SP : 0;
    if (sp) { b.pos.x += Math.sin(b.c) * sp * MUm; b.pos.z += Math.cos(b.c) * sp * MUm; if (S.arena && hitsWall(v3.copy(b.pos).setY(b.pos.y + 0.3))) { b.pos.copy(b.prev); b.c += Math.PI; } }   // (tested above its feet: the floor isn't a wall)
    const fy = onFloor(b);
    if (fy == null) { b.vel.y = Math.max(b.vel.y - P.fall[0] * MUm, -P.fall[1] * MUm); b.pos.y += b.vel.y; }
    else { b.pos.y = fy; b.vel.y = 0; }
    if (b.h === BOBOMB && b.st === 3 && targets().some(T => touches(T, b.pos, reach(P.hit.size)))) bombGo(b);
    return;
  }
  b.vel.y = Math.max(b.vel.y - P.fall[0] * MUm, -P.fall[1] * MUm);
  b.pos.add(b.vel);
  const n = Math.max(1, Math.ceil(b.vel.length() / 0.25)), r = reach(P.hit.size);
  let T = null, wall = false, fy = null;
  for (let k = 1; k <= n && !T && !wall && fy == null; k++) {
    v3.lerpVectors(b.prev, b.pos, k / n);
    if (!b.st) T = targets().find(T => touches(T, v3, r));
    if (!T && S.arena && (hitsWall(v3) || npcPoint(v3, 0.2, b.vel))) wall = true;
    else if (!T && b.vel.y <= 0) fy = gy(groundAt(v3.x, v3.z, v3.y + 0.2, v3.y - 0.05));
  }
  if (T) {
    b.pos.copy(v3);
    if (b.h === BOBOMB) { bombGo(b); return; }   // it_3F14_Logic6_DmgDealt: it goes off
    const h = P.hit; gearHit(T, b, { dmg: h.dmg, a: h.a, kbg: h.kbg, bkb: h.bkb, wdsk: 0, el: h.el, dir: ssDir(b.vel) });
    bounceOff(b);
  } else if (wall) {
    if (b.h === BOBOMB && !b.st) { b.pos.copy(b.prev); bombGo(b); return; }
    b.pos.x = b.prev.x; b.pos.z = b.prev.z; b.vel.x *= -0.5; b.vel.z *= -0.5; b.st = 1;   // off the wall (it keeps falling), spent
    const g = b.vel.y <= 0 ? gy(groundAt(b.pos.x, b.pos.z, b.pos.y + 0.2, b.pos.y - 0.05)) : null; if (g != null) land(b, g);
  } else if (fy != null) {
    b.pos.copy(v3);
    // the Bob-omb goes off landing faster than 0.8 across or 0.7 down (units a frame)
    if (b.h === BOBOMB && !b.st && (Math.hypot(b.vel.x, b.vel.z) > 0.8 * MUm || -b.vel.y > 0.7 * MUm)) { bombGo(b); return; }
    land(b, fy);
  }
}
function pullRender(b, alpha) {
  const o = boltModel(b, PULL_GLB[b.d]); if (!o) return;
  o.visible = true; o.scale.setScalar(MUm * PULL_SCALE[b.d]);
  const spin = b.st < 2 ? (b.t + alpha) * 0.3 : 0;
  o.rotation.set(b.h === SWORD && b.st >= 2 ? Math.PI / 2 : spin, b.c, 0, 'YXZ');   // (a sword on the floor lies flat)
}
XK[BOBOMB] = XK[SATURN] = XK[SWORD] = { tick: pullTick, render: pullRender };

// Peach picks up (on the floor, LightGet) or catches (in the air) one of her own items within reach: the turnip (any
// state, once it has flown 10 frames), the rare pulls. Returns the FT.veg code it gives her (0: nothing in reach).
export function peachCatch() {
  v4.set(FT.pos.x, FT.pos.y + 0.8, FT.pos.z);
  for (const b of SHOTS.bolts) {
    if (!(b.life > 0) || !(b.h === TURNIP || b.h === BOBOMB || b.h === SATURN || b.h === SWORD)) continue;
    if (b.st === 0 && b.t < 10 || b.pos.distanceTo(v4) > 1.4) continue;
    const veg = b.h === TURNIP ? (b.d | 0) + 1 : b.d; gone(b); return veg;
  }
  return 0;
}

// ---------- 21: Peach Bomber's explosion ----------
const EXP_HIT = [{ dmg: 16, a: 70, kbg: 40, bkb: 80, size: 1600 / 255 }, { dmg: 18, a: 55, kbg: 40, bkb: 100, size: 1536 / 255 },
  { dmg: 25, a: 361, kbg: 90, bkb: 30, size: 2000 / 255, el: 'fire' }];   // (2: a Bob-omb's)
export function bomberBlast(at, smash) {
  const b = freeBolt(); if (!b) return null;
  b.pos.copy(at); b.prev.copy(at); b.vel.set(0, 0, 0);
  b.life = 4; b.h = EXPLODE; b.d = smash ? 1 : 0; b.st = 0; b.t = 0; b.m.visible = true;
  return b;
}
// a Bob-omb's explosion (item state 3: out 3 frames)
export function bombExplode(at) {
  const b = freeBolt(); if (!b) return null;
  b.pos.copy(at); b.prev.copy(at); b.vel.set(0, 0, 0);
  b.life = 3; b.h = EXPLODE; b.d = 2; b.st = 0; b.t = 0; b.m.visible = true;
  return b;
}
// ---------- 22: a Toad spore ----------
export function toadSpore(at) {
  const b = freeBolt(); if (!b) return null;
  b.pos.copy(at); b.prev.copy(at); b.vel.set(0, 0, 0);
  b.life = 12; b.h = SPORE; b.d = 0; b.st = 0; b.t = 0; b.m.visible = true;
  return b;
}
const SPORE_HIT = { dmg: 3, a: 80, kbg: 50, bkb: 80, size: 900 / 255 };
const sporeMat = new THREE.MeshBasicMaterial({ color: 0xffa8d8, transparent: true, opacity: 0.85 });
function areaTick(b, h) {
  b.prev.copy(b.pos); b.t++;
  const r = reach(h.size);
  for (const T of targets()) {
    const k = bit(T); if (b.st & k || !touches(T, b.pos, r)) continue;
    b.st |= k; gearHit(T, b, { dmg: h.dmg, a: h.a, kbg: h.kbg, bkb: h.bkb, wdsk: 0, el: h.el || 'normal', dir: ssDir(v4.subVectors(T.pos, b.pos)) });
  }
  if (--b.life <= 0) gone(b);
}
XK[EXPLODE] = { tick: b => areaTick(b, EXP_HIT[b.d | 0]), render: b => { b.m.visible = false; } };
XK[SPORE] = {
  tick(b) { if (b.t % 3 === 0) emit(b.pos, v3.set(rnd() - 0.5, rnd() * 0.6, rnd() - 0.5), sporeMat, 0.14, 0.4, 0); areaTick(b, SPORE_HIT); },
  render: b => { b.m.visible = false; },
};
