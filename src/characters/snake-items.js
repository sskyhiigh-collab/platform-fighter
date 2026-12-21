// Snake's own items (the user's m-ex Snake mod: Snake/src/snake.c, its Port_* projectiles in common/port.h, the values
// in PlSnk.dat's ext_attr, SnakeAttr), kept in the bolt pool (projectiles.js XK, rollback-safe). Units: Melee units and
// units a frame, x MUm for metres. The mod's projectiles are 2D; here they fly along the facing (and the stick / crosshair).
//   40 hand grenade: fuse 200 frames less what was cooked in hand (at least 10); gravity 0.085 to 2.5; bounces off the
//      floor at 0.45 (x0.6 along); blows up on a fighter after its 6th frame, or when the fuse runs out
//   41 Nikita: 0.9 -> 1.9 a frame over 40 frames, turned 0.055 a frame by the stick while Snake holds the remote
//      (snake.js sspecialOp); blows up on a fighter, the floor or after 240 frames
//   42 C4: placed, dropped (gravity 0.12 to 2 until the floor) or stuck to the one it was put on (9 up); blown by Snake
//   43 up smash mortar shell: gravity 0.105 to 3; blows up on a fighter (after 3 frames), the floor on the way down, or at 200
//   44 an explosion (Explode: the burst hitbox, boom_hit with each one's damage and size, 4 frames; its model grows x1.15)
//   45 forward smash's RPG blast, graphic only (Port_Boom: life boom_frames + 6, grows x1.12; the hit is the move's own)
// Explosions: boom_hit = 70 degrees, growth 70, base 45, fire. Grenade 12 % size 11, Nikita 13 % size 10, C4 17 % size 14,
// shell 15 % size 12. They never hurt Snake himself (the hitbox is his own).
import * as THREE from 'three';
import { S } from '../state.js';
import { FT, fwdX, fwdZ } from '../fighter/state.js';
import { IN, held } from '../core/input.js';
import { XK, freeBolt, boltModel, hitsWall, gearHit, ssDir, MUm, SHOTS, itemPreload } from '../fighter/projectiles.js';
import { arenaAimDir } from '../arena/arena.js';
import { targets, touches, lockCode } from '../fighter/targets.js';
import { DM } from '../fighter/dummy.js';
import { groundAt } from '../world/collision.js';
import { spawnExplosion } from '../core/particles.js';
import { charSfx } from '../fighter/sounds.js';
import { CHARS } from '../fighter/registry.js';

export const GRENADE = 40, NIKITA = 41, C4 = 42, SHELL = 43, BOOM = 44, FX = 45;
export const SA = {
  grFuse: 200, grVx: 1.6, grVy: 1.2, grVxHi: 0.6, grVyHi: 2.6, grVxLw: 0.9, grVyLw: -0.4, grGrav: 0.085, grBounce: 0.45, grDmg: 12, grSize: 11,
  nkSpeed0: 1.35, nkSpeed1: 2.85, nkTurn: 0.055, nkLife: 240, nkDmg: 26, nkSize: 10,
  c4Grav: 0.12, c4Dmg: 17, c4Size: 14,
  shGrav: 0.236, shDmg: 30, shSize: 12,
  boomFrames: 4, boomSfx: '5034',
};
const GLB = { grenade: 'models/snake-grenade.glb', nikita: 'models/snake-nikita.glb', c4: 'models/snake-c4.glb', shell: 'models/snake-shell.glb', boom: 'models/snake-explosion.glb' };
for (const p of Object.values(GLB)) itemPreload(p);
const U = v => v * MUm;
const v3 = new THREE.Vector3(), _a = new THREE.Vector3();
const gone = b => { b.life = 0; b.m.visible = false; };
const bit = T => 1 << (((T.slot ?? 29) | 0) % 30);
const reach = sz => sz * MUm + 0.42 + (S.arena ? 0.25 : 0);
const floorY = (x, z, y0, y1) => { const g = groundAt(x, z, y0, y1); return g == null || g === -Infinity ? null : g.y ?? g; };
// Port_Touching: an opponent's body near the point (the mod's box: radius + 3.5 across, radius + 7 up and down from mid-body)
export const touching = (p, r) => targets().find(T => {
  const k = T.ft && T.charId && CHARS[T.charId] ? (CHARS[T.charId].height || 1.72) / 1.72 : 1;
  return Math.hypot(T.pos.x - p.x, T.pos.z - p.z) < U(r + 3.5) && Math.abs(T.pos.y + U(7) * k - p.y) < U(r + 7 * k);
});
const show = (b, k, s) => { const o = boltModel(b, GLB[k]); if (o) { o.visible = true; o.scale.setScalar(s); } return o; };
// the model's x axis along its flight (the mod's 2D facing), turned by `roll` about its own z (the mod's rot)
const aim = (o, vx, vz, roll) => o.rotation.set(0, Math.atan2(vx, vz) - Math.PI / 2, roll);
// the Nikita's and the shell's models lie along z (nose: the Nikita's -z, the shell's +z): the nose along the flight
const aimZ = (o, v, nose) => { const yaw = Math.atan2(v.x, v.z), p = Math.atan2(v.y, Math.hypot(v.x, v.z)); if (nose > 0) o.rotation.set(-p, yaw, 0, 'YXZ'); else o.rotation.set(p, yaw + Math.PI, 0, 'YXZ'); };
export const count = h => SHOTS.bolts.filter(b => b.life > 0 && b.h === h).length;
export const find = h => SHOTS.bolts.find(b => b.life > 0 && b.h === h) || null;
function spawn(h, at, life) {
  const b = freeBolt(); if (!b) return null;
  b.pos.copy(at); b.prev.copy(at); b.vel.set(0, 0, 0); b.life = life; b.h = h; b.t = 0; b.st = 0; b.d = 0; b.c = 0; b.m.visible = true; b.m.quaternion.identity();
  return b;
}

// ---------- 44: explosion (Explode + Port_Burst) ----------
// b.d: damage, b.c: size, b.st: who it has hit (each one once)
export function explode(b, dmg, size) {
  if (b.h === BOOM) return;
  b.h = BOOM; b.d = dmg; b.c = size; b.st = 0; b.t = 0; b.life = SA.boomFrames + 1; b.vel.set(0, 0, 0);
  spawnExplosion(b.pos, size / 12, false);
  if (!charSfx(SA.boomSfx, 0.8)) spawnExplosion(b.pos, 0.01, true);   // (the mod's own boom; the game's if it's missing)
}
XK[BOOM] = {
  tick(b) {
    b.prev.copy(b.pos); b.t++;
    if (b.life > 1) for (const T of targets()) {
      const k = bit(T); if (b.st & k || !touches(T, b.pos, reach(b.c))) continue;
      b.st |= k; gearHit(T, b, { dmg: b.d, a: 70, kbg: 70, bkb: 45, wdsk: 0, el: 'fire', dir: ssDir(v3.subVectors(T.pos, b.pos)) });
    }
    if (--b.life <= 0) gone(b);
  },
  render(b, alpha) { show(b, 'boom', MUm * b.c * 0.6 * Math.pow(1.15, b.t + alpha)); },
};
// ---------- 45: the RPG's blast, graphic only ----------
export function boomFx(at, size) { const b = spawn(FX, at, SA.boomFrames + 6); if (b) { b.c = size; spawnExplosion(at, size / 12, false); } return b; }
XK[FX] = {
  tick(b) { b.prev.copy(b.pos); b.t++; if (--b.life <= 0) gone(b); },
  render(b, alpha) { show(b, 'boom', MUm * b.c * 0.6 * Math.pow(1.12, b.t + alpha)); },
};

// ---------- 40: hand grenade ----------
// b.c: fuse left; b.d: its roll (the mod's rot)
export function throwGrenade(at, vx, vy, cook) {
  const b = spawn(GRENADE, at, 9999); if (!b) return null;
  const hx = FT.vel.x * 0.5, hz = FT.vel.z * 0.5;
  b.vel.set(fwdX() * U(vx) + hx, U(vy), fwdZ() * U(vx) + hz);
  b.c = Math.max(10, SA.grFuse - cook);
  return b;
}
export function grenadeInHand(at) { const b = spawn(GRENADE, at, 9999); if (b) b.c = 1; return b; }   // held too long: it goes off in his hand
XK[GRENADE] = {
  tick(b) {
    b.prev.copy(b.pos); b.t++; b.pos.add(b.vel);
    if (--b.c <= 0) { explode(b, SA.grDmg, SA.grSize); return; }
    if (b.t > 6 && touching(b.pos, 2.5)) { explode(b, SA.grDmg, SA.grSize); return; }
    b.vel.y = Math.max(b.vel.y - U(SA.grGrav), -U(2.5));
    if (b.vel.y <= 0) {
      const fy = floorY(b.pos.x, b.pos.z, b.pos.y + U(1.5), b.pos.y + b.vel.y - U(0.5));
      if (fy != null) {
        b.pos.y = fy + U(0.6); b.vel.y = -b.vel.y * SA.grBounce; if (b.vel.y < U(0.3)) b.vel.y = 0;
        b.vel.x *= 0.6; b.vel.z *= 0.6;
      }
    }
    if (S.arena && hitsWall(b.pos)) { b.pos.x = b.prev.x; b.pos.z = b.prev.z; b.vel.x *= -0.6; b.vel.z *= -0.6; }   // (arena walls: it bounces back)
    b.d += Math.hypot(b.vel.x, b.vel.z) / MUm * 0.3;
  },
  render(b) { const o = show(b, 'grenade', MUm * 1.02); if (o) aim(o, b.vel.x || fwdX(), b.vel.z || fwdZ(), -b.d); },
};

// ---------- 41: Nikita ----------
// b.vel: its heading (unit) x speed; b.st 1: steered this frame
export function launchNikita(at) {
  const b = spawn(NIKITA, at, 9999); if (!b) return null;
  b.vel.set(fwdX(), 0, fwdZ()).multiplyScalar(U(SA.nkSpeed0));
  return b;
}
const steering = () => /^sspecialOp/.test(FT.moveName || '') && (FT.state === 'attack' || FT.state === 'aerial');
XK[NIKITA] = {
  tick(b) {
    b.prev.copy(b.pos); b.t++;
    v3.copy(b.vel).normalize();
    if (steering()) {   // the remote: the stick turns it 0.055 a frame (up / down: its climb; across: its heading); arena: toward the crosshair
      let ok = false;
      if (S.arena) ok = !!arenaAimDir(b.pos, _a);
      else {
        const up = held('upMod') || held('up') ? 1 : held('crouch') ? -1 : 0;
        _a.set(IN.mag > 0.3 ? IN.x : v3.x, 0, IN.mag > 0.3 ? IN.z : v3.z).normalize();
        const hz = Math.hypot(v3.x, v3.z), pitch = Math.atan2(v3.y, hz) + up * SA.nkTurn;
        if (up || IN.mag > 0.3) { ok = true; _a.multiplyScalar(Math.cos(pitch)); _a.y = Math.sin(pitch); }
      }
      if (ok) {
        _a.normalize(); const ang = Math.acos(Math.max(-1, Math.min(1, v3.dot(_a))));
        if (ang > 1e-4) v3.lerp(_a, Math.min(1, SA.nkTurn / ang)).normalize();
      }
    }
    const t = Math.min(1, b.t / 40), sp = SA.nkSpeed0 + (SA.nkSpeed1 - SA.nkSpeed0) * t;
    b.vel.copy(v3).multiplyScalar(U(sp)); b.pos.add(b.vel);
    if (b.t > 4 && (touching(b.pos, 2.0) || floorY(b.pos.x, b.pos.z, b.pos.y + U(1), b.pos.y - U(1.5)) != null || S.arena && hitsWall(b.pos) || b.t >= SA.nkLife)) explode(b, SA.nkDmg, SA.nkSize);
  },
  render(b) {
    const o = show(b, 'nikita', MUm * 1.02); if (!o) return;
    aimZ(o, b.vel, -1);
  },
};

// ---------- 42: C4 ----------
// b.st: 0 falling, 1 resting, 2 stuck (b.d: who it's on, lockCode)
export function placeC4(at, onT) {
  const b = spawn(C4, at, 99999); if (!b) return null;
  if (onT) { b.st = 2; b.d = lockCode(onT); b.pos.set(onT.pos.x, onT.pos.y + U(9), onT.pos.z); b.prev.copy(b.pos); }
  return b;
}
XK[C4] = {
  tick(b) {
    b.prev.copy(b.pos); b.t++;
    if (b.st === 2) {
      const T = b.d === 1 ? DM : targets().find(T => lockCode(T) === b.d);
      if (T && !(T.ft && T.ft.dead)) { b.pos.set(T.pos.x, T.pos.y + U(9), T.pos.z); return; }
      b.st = 0;   // its carrier is gone: it drops
    }
    if (b.st === 1) return;
    b.vel.y = Math.max(b.vel.y - U(SA.c4Grav), -U(2)); b.pos.add(b.vel);
    const fy = floorY(b.pos.x, b.pos.z, b.pos.y - b.vel.y + U(1.5), b.pos.y - U(0.5));
    if (fy != null) { b.pos.y = fy + U(0.3); b.vel.set(0, 0, 0); b.st = 1; }
    if (b.pos.y < -200) gone(b);
  },
  render(b) { const o = show(b, 'c4', MUm * 1.02); if (o) o.rotation.set(0, FT.yaw, 0); },
};

// ---------- 43: up smash mortar shell ----------
export function fireShell(at, vx, vy) {
  const b = spawn(SHELL, at, 9999); if (!b) return null;
  b.vel.set(fwdX() * U(vx), U(vy), fwdZ() * U(vx));
  return b;
}
XK[SHELL] = {
  tick(b) {
    b.prev.copy(b.pos); b.t++; b.pos.add(b.vel);
    b.vel.y = Math.max(b.vel.y - U(SA.shGrav), -U(4.5));
    if (b.t > 3 && touching(b.pos, 2.5) || b.vel.y < 0 && floorY(b.pos.x, b.pos.z, b.pos.y + U(1), b.pos.y + b.vel.y - U(0.5)) != null || b.t > 200 || b.pos.y < -200) explode(b, SA.shDmg, SA.shSize);
  },
  render(b) { const o = show(b, 'shell', MUm * 1.02); if (o) aimZ(o, b.vel, 1); },
};
