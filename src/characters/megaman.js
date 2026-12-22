// Mega Man, ported straight from Smash Ultimate (tools/ultimate-rip: the model, motions, game scripts, params and
// sounds of the user's own dump; Ultimate name rockman). Frame data: megaman-frames.js (u_acmd.py + gen-data.py), raw
// Ultimate values. His weapons are articles: their hits are the article scripts in his module (OpenSmash's ACMD
// decompile, game_regular / _fly / _explode ... of rockbuster, chargeshot, airshooter, hardknuckle, crashbomb,
// leafshield), their numbers his vl.prc (param_rockbuster ...), sizes and speeds in Ultimate units (~Melee's MU: MUm):
//   Mega Buster (jab, forward tilt, neutral air: ROCKBUSTER_SHOOT): a pellet, 2.5 a frame for 24 frames, at most 3 out;
//     2 % (361, size 3.3 to frame 3, 2.2 to 7, 1.8 after). Held A keeps shooting.
//   Charge Shot (forward smash, frame 19): by the charge 2.0 -> 2.9 a frame, 24 -> 30 frames, x1 -> x2.7 in size;
//     11.5 % (361, 102 growth, 25 base) x the smash charge.
//   Air Shooter (up air, frame 11): rises from 0.1 a frame (0.07 up to 1.5) for 51 frames; hits every 3-5 frames: 3 %,
//     2 %, 1 %, then 2 % (260 growth) to launch.
//   Hard Knuckle (down air, frame 23): 4.2 a frame down for 13 frames; 14 % (frames 0-2), then 12 % at 270 (air: a
//     meteor) / 45 (ground).
//   Metal Blade (neutral special, frame 16): 1.9 a frame for 50, toward the aim (8 ways by the stick off the arena);
//     goes through. It then sticks where it stopped for 160 frames. Its hit is the item's own script, which isn't in the
//     fighter module (items aren't decompiled yet): 4.6 % here, SSBWiki's figure for it.
//   Crash Bomber (side special, frame 19): 2.4 a frame for 51; it sticks to whoever it touches (4 units) or a wall, and
//     goes off 60 frames later (or at the end of its flight): 1.5 % every 5 frames for 19, then 4 % (70, 65 / 70).
//   Rush Coil (up special): Rush under him; the spring launches him at 9.0 a frame up (x1.03 in the air), slowing by 1.3
//     for 6 frames, then normal gravity. Not helpless; no second Rush Coil until he lands.
//   Leaf Shield (down special, frame 10): 4 leaves round him, 1.5 % each (every 11 frames). Any attack or special
//     throws it: 2.3 a frame for 50, 3.8 % a leaf (65, 70 / 50), through everyone.
// The arm cannon: Ultimate's buster meshes (shown by his code there, not by the motions) for the buster moves.
import * as THREE from 'three';
import { S } from '../state.js';
import { IN, held, took } from '../core/input.js';
import { FT, fwdX, fwdZ, setState, say } from '../fighter/state.js';
import { RIGS, jointWorld } from '../fighter/rig.js';
import { charSfx } from '../fighter/sounds.js';
import { grabSet } from '../fighter/grabs.js';
import { startMove } from '../fighter/actions.js';
import { MU } from '../fighter/melee.js';
import { fromFD as buildMove, nameMoves, pummelFD, ultGroups } from '../fighter/framedata.js';
import { XK, freeBolt, boltModel, itemPreload, hitsWall, gearHit, ssDir, MUm, SHOTS } from '../fighter/projectiles.js';
import { arenaAimDir } from '../arena/arena.js';
import { targets, touches, lockTarget } from '../fighter/targets.js';
import { groundAt } from '../world/collision.js';
import { npcPoint } from '../arena/world.js';
import { spawnRing, spawnExplosion } from '../core/particles.js';
import { MEGAMAN_FD as FD } from './megaman-frames.js';

RIGS.megaman = { hips: 'Rot', spine: ['Bust'], torso: 'Bust', head: 'Head', shL: 'ShoulderL', elL: 'ArmL', fistL: 'HandL', shR: 'ShoulderR', elR: 'ArmR', fistR: 'HandR', hipL: 'LegL', knL: 'KneeL', footL: 'FootL', toeL: 'ToeL', hipR: 'LegR', knR: 'KneeR', footR: 'FootR', toeR: 'ToeR' };
export const MEGAMAN_FA = { walkAccel: 0.1 * MU, runAccel: 0.1 * MU, wdSpeed: 0.2, jumpH: 1.0 * MU, jumpHMax: 1.0 * MU, djumpH: 0.9 * MU, maxJumps: 2 };

const U = v => v * MU;
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true };
// vl.prc
const P = {
  buster: { life: 24, speed: 2.5, max: 3 },
  charge: { lifeMin: 24, lifeMax: 30, scaleMin: 1.0, scaleMax: 2.7, speedMin: 2.0, speedMax: 2.9 },
  shooter: { life: 51, speed: 0.1, accel: 0.07, limit: 1.5, y: 3 },
  knuckle: { life: 13, speed: 4.2 },
  blade: { life: 50, speed: 1.9, stick: 160 },
  bomb: { life: 51, speed: 2.4, stickKeep: 60, explode: 22, search: 4 },
  rush: { speedY: 9.0, accelY: 1.3, recover: 6, airMul: 1.03, xMul: 0.8, life: 60 },
  leaf: { speed: 2.3, life: 50, radius: 13, keep: 600 },
};
// the articles' hits (game_* of each article; size in units)
const H = (dmg, a, kbg, bkb, size, wdsk = 0, el = 'normal') => ({ dmg, a, kbg, bkb, size, wdsk, el });
const HIT = {
  pellet: [H(2, 361, 30, 22, 3.3), H(2, 361, 10, 12, 2.2), H(2, 361, 10, 8, 1.8)],
  charge: H(11.5, 361, 102, 25, 2.6, 0, 'electric'),
  shooter: [[0, 3, H(3, 92, 100, 0, 5, 70, 'slash')], [8, 5, H(2, 92, 100, 0, 7, 70, 'slash')], [22, 5, H(1, 92, 100, 0, 10, 80, 'slash')], [45, 5, H(2, 92, 260, 5, 9, 0, 'slash')]],
  knuckle: [H(14, 361, 90, 5, 4.2), H(12, 270, 90, 5, 3), H(12, 45, 70, 40, 3)],
  blade: H(4.6, 361, 30, 15, 3, 0, 'slash'),
  bombTick: H(1.5, 361, 15, 16, 7, 0, 'fire'), bombBlast: H(4, 70, 65, 70, 10, 0, 'fire'),
  leafOrbit: H(1.5, 361, 20, 35, 1.3, 0, 'slash'), leafThrown: H(3.8, 65, 70, 50, 1.8, 0, 'slash'),
};

// ---------- helpers ----------
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const fwd = () => FT.vel.x * fwdX() + FT.vel.z * fwdZ();
const setFwd = v => { FT.vel.x = fwdX() * v; FT.vel.z = fwdZ() * v; };
const grav = (a, max) => { FT.vel.y = Math.max(FT.vel.y - (a == null ? S.FA.gravity : U(a)), -(max == null ? S.FA.terminal : U(max))); };
const fall = () => { setState('air'); FT.airAnim = 'fall'; FT.airF = 99; };
const keep = n => () => { const f = FT.f, c = FT.charge; startMove(n); FT.f = f; FT.charge = c; };
const reach = sz => sz * MUm + 0.42 + (S.arena ? 0.25 : 0);
const gone = b => { b.life = 0; b.m.visible = false; };
const bit = T => 1 << (((T.slot ?? 29) | 0) % 30);
const tkey = T => T.ft ? 's' + T.slot : 'dm';
const floorAt = p => { const g = groundAt(p.x, p.z, p.y + 0.2, p.y - 0.05); return g != null && g !== -Infinity; };
const blocked = (p, v) => floorAt(p) || S.arena && (hitsWall(p) || npcPoint(p, 0.2, v));
const flagAt = (n, s) => ((FD[n].ev || []).find(e => e[1] === 'uflag' && e[2].endsWith(s)) || [null])[0];
// where a shot goes: the arena crosshair, else the lock-on target, else straight ahead
function aim(from, out) {
  if (S.arena && arenaAimDir(from, out)) return out.normalize();
  if (FT.lock) { const L = lockTarget(); if (L) return out.set(L.pos.x, L.pos.y + 0.8, L.pos.z).sub(from).normalize(); }
  return out.set(fwdX(), 0, fwdZ());
}
// a hit on T with h, pushed along dir ([x, z])
const hitT = (T, b, h, dir) => gearHit(T, b, { dmg: h.dmg, a: h.a, kbg: h.kbg, bkb: h.bkb, wdsk: h.wdsk, el: h.el, dir });
// each one touched, at most once every `every` frames (0: once only)
function hitAround(b, h, at, r, every, dirFn) {
  const HT = b.hitT || (b.hitT = {});
  let any = false;
  for (const T of targets()) {
    if (!touches(T, at, r)) continue;
    const k = tkey(T);
    if (every === 0) { if (b.st & bit(T)) continue; b.st |= bit(T); }
    else if (HT[k] != null && b.t - HT[k] < every) continue;
    HT[k] = b.t; any = true;
    hitT(T, b, h, dirFn ? dirFn(T) : ssDir(b.vel.lengthSq() > 1e-8 ? b.vel : v3.set(fwdX(), 0, fwdZ())));
  }
  return any;
}
// the first one touched along this frame's step (fast shots)
function sweepHit(b, r) {
  const n = Math.max(1, Math.ceil(b.vel.length() / 0.3)), ts = targets();
  for (let k = 1; k <= n; k++) { v3.lerpVectors(b.prev, b.pos, k / n); const T = ts.find(T => touches(T, v3, r)); if (T) return T; if (blocked(v3, b.vel)) return 'wall'; }
  return null;
}
const count = h => SHOTS.bolts.filter(b => b.life > 0 && b.h === h).length;
function spawn(h, at, life) {
  const b = freeBolt(); if (!b) return null;
  b.pos.copy(at); b.prev.copy(at); b.vel.set(0, 0, 0); b.life = life; b.h = h; b.t = 0; b.st = 0; b.d = 0; b.c = 0; b.hitT = {}; b.tgt = null; b.m.visible = true; b.m.quaternion.identity();
  return b;
}
const GLB = { buster: 'models/megaman-rockbuster.glb', knuckle: 'models/megaman-hardknuckle.glb', bomb: 'models/megaman-crashbomb.glb', leaf: 'models/megaman-leafshield.glb', rush: 'models/megaman-rushcoil.glb' };
for (const p of Object.values(GLB)) itemPreload(p);
const unlit = o => o.traverse(m => { if (m.isMesh) { m.frustumCulled = false; m.material = new THREE.MeshBasicMaterial({ map: m.material.map, skinning: !!m.isSkinnedMesh, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }); } });
const lit = o => o.traverse(m => { if (m.isMesh) m.frustumCulled = false; });
const show = (b, k, s, look = lit) => { const o = boltModel(b, GLB[k], look); if (o) { o.visible = true; o.scale.setScalar(s); } return o; };
const face = (o, v) => o.rotation.set(0, Math.atan2(v.x, v.z), 0);
// procedural looks for the effect-only ones (Ultimate draws them as effects): Air Shooter, Metal Blade
const tornadoGeo = new THREE.CylinderGeometry(0.55, 0.2, 1.2, 10, 1, true), tornadoMat = new THREE.MeshBasicMaterial({ color: 0xcfefff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
const bladeGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.03, 8), bladeMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.6, roughness: 0.35 });
const pelletGeo = new THREE.SphereGeometry(0.11, 8, 6), pelletMat = new THREE.MeshBasicMaterial({ color: 0xfff27a });
const chargeMat = new THREE.MeshBasicMaterial({ color: 0x8ff3ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });

export const PELLET = 50, CSHOT = 51, SHOOTER = 52, KNUCKLE = 53, BLADE = 54, BOMB = 55, LEAF = 56, RUSH = 57;

// ---------- 50: Mega Buster pellet ----------
function firePellet() {
  if (count(PELLET) >= P.buster.max) return;
  jointWorld('fistL', v1); const b = spawn(PELLET, v1, P.buster.life); if (!b) return;
  b.vel.copy(aim(v1, v2)).multiplyScalar(U(P.buster.speed));
  charSfx('se_rockman_rockbuster', 0.45);
}
XK[PELLET] = {
  tick(b) {
    b.prev.copy(b.pos); b.pos.add(b.vel); const h = HIT.pellet[b.t < 4 ? 0 : b.t < 8 ? 1 : 2]; b.t++;
    const T = sweepHit(b, reach(h.size));
    if (T && T !== 'wall') { b.pos.copy(v3); hitT(T, b, h, ssDir(b.vel)); }
    if (T || --b.life <= 0) { if (T) spawnRing(b.pos, 0.25); gone(b); }
  },
  render(b) { b.m.geometry = pelletGeo; b.m.material = pelletMat; b.m.scale.setScalar(1); },
};
// ---------- 51: Charge Shot (b.c: the charge 0-1) ----------
function fireCharge(c) {
  jointWorld('fistL', v1); const C = P.charge, b = spawn(CSHOT, v1, Math.round(C.lifeMin + (C.lifeMax - C.lifeMin) * c)); if (!b) return;
  b.c = c; b.vel.copy(aim(v1, v2)).multiplyScalar(U(C.speedMin + (C.speedMax - C.speedMin) * c));
  charSfx('se_rockman_smash_S02', 0.6);
}
XK[CSHOT] = {
  tick(b) {
    b.prev.copy(b.pos); b.pos.add(b.vel); b.t++;
    const C = P.charge, s = C.scaleMin + (C.scaleMax - C.scaleMin) * b.c, h = { ...HIT.charge, dmg: Math.round(HIT.charge.dmg * (1 + 0.4 * b.c) * 10) / 10, size: HIT.charge.size * s };
    const T = sweepHit(b, reach(h.size));
    if (T && T !== 'wall') { b.pos.copy(v3); hitT(T, b, h, ssDir(b.vel)); }
    if (T || --b.life <= 0) { spawnRing(b.pos, 0.4 + 0.4 * b.c); gone(b); }
  },
  render(b) { const C = P.charge, s = C.scaleMin + (C.scaleMax - C.scaleMin) * b.c; b.m.geometry = pelletGeo; b.m.material = chargeMat; b.m.scale.setScalar(2.4 * s * (0.9 + 0.2 * Math.random())); },
};
// ---------- 52: Air Shooter ----------
function fireShooter() {
  const b = spawn(SHOOTER, v1.set(FT.pos.x, FT.pos.y + (S.GLB.ready ? 1.9 : 1.7) + U(P.shooter.y), FT.pos.z), P.shooter.life); if (!b) return;
  b.vel.set(0, U(P.shooter.speed), 0);
  charSfx('se_rockman_attackair_H01', 0.5);
}
XK[SHOOTER] = {
  tick(b) {
    b.prev.copy(b.pos); b.vel.y = Math.min(U(P.shooter.limit), b.vel.y + U(P.shooter.accel)); b.pos.add(b.vel);
    const w = HIT.shooter.filter(x => b.t >= x[0]).pop();
    hitAround(b, w[2], b.pos, reach(w[2].size), w[1], () => [0, 0]);
    b.t++;
    if (--b.life <= 0 || S.arena && hitsWall(b.pos)) gone(b);
  },
  render(b) { b.m.geometry = tornadoGeo; b.m.material = tornadoMat; b.m.rotation.set(0, b.t * 0.9, 0); b.m.scale.setScalar(1 + Math.min(1, b.t / 30)); },
};
// ---------- 53: Hard Knuckle ----------
function fireKnuckle() {
  jointWorld('fistR', v1); const b = spawn(KNUCKLE, v1, P.knuckle.life); if (!b) return;
  const t = IN.mag > 0.3 ? 0.25 : 0;   // the stick leans it a little (Ultimate steers it)
  b.vel.set(IN.x * t, -1, IN.z * t).normalize().multiplyScalar(U(P.knuckle.speed));
}
XK[KNUCKLE] = {
  tick(b) {
    b.prev.copy(b.pos); b.pos.add(b.vel);
    const T = sweepHit(b, reach(4.2));
    if (T && T !== 'wall') { const h = b.t < 3 ? HIT.knuckle[0] : T.grounded ? HIT.knuckle[2] : HIT.knuckle[1]; b.pos.copy(v3); hitT(T, b, h, ssDir(v2.set(fwdX(), 0, fwdZ()))); }
    b.t++;
    if (T || --b.life <= 0) { spawnRing(b.pos, 0.5); gone(b); }
  },
  render(b) { const o = show(b, 'knuckle', MUm * 1.3); if (o) { o.rotation.set(Math.PI / 2, Math.atan2(fwdX(), fwdZ()), 0); } },
};
// ---------- 54: Metal Blade (b.d 1: stuck where it stopped) ----------
function throwBlade() {
  jointWorld('fistR', v1); const b = spawn(BLADE, v1, P.blade.life); if (!b) return;
  if (S.arena || FT.lock) aim(v1, v2);
  else { const x = IN.mag > 0.3 ? IN.x : fwdX(), z = IN.mag > 0.3 ? IN.z : fwdZ(), y = held('upMod') ? 1 : held('crouch') ? -1 : 0; v2.set(x, y, z).normalize(); }
  b.vel.copy(v2).multiplyScalar(U(P.blade.speed));
  charSfx('se_rockman_special_N01', 0.5);
}
XK[BLADE] = {
  tick(b) {
    b.prev.copy(b.pos); b.t++;
    if (b.d) { if (--b.life <= 0) gone(b); return; }
    b.pos.add(b.vel);
    hitAround(b, HIT.blade, b.pos, reach(HIT.blade.size), 0);
    if (blocked(b.pos, b.vel) || --b.life <= 0) { b.d = 1; b.life = P.blade.stick; b.vel.set(0, 0, 0); if (blocked(b.pos, b.vel)) b.pos.copy(b.prev); }
  },
  render(b) { b.m.geometry = bladeGeo; b.m.material = bladeMat; b.m.scale.setScalar(1); if (!b.d) b.m.rotation.set(Math.PI / 2, 0, b.t * 0.7); },
};
// ---------- 55: Crash Bomber (b.d 0 flying, 1 stuck, 2 blowing up; b.c frames stuck) ----------
function fireBomb() {
  jointWorld('fistL', v1); const b = spawn(BOMB, v1, P.bomb.life); if (!b) return;
  b.vel.copy(aim(v1, v2)).multiplyScalar(U(P.bomb.speed));
  charSfx('se_rockman_special_S01', 0.55);
}
function bombBlast(b) { b.d = 2; b.t = 0; b.life = P.bomb.explode; b.st = 0; b.hitT = {}; b.vel.set(0, 0, 0); spawnExplosion(b.pos, 0.6); }
XK[BOMB] = {
  tick(b) {
    b.prev.copy(b.pos);
    if (b.d === 0) {
      b.pos.add(b.vel); b.t++;
      const T = targets().find(T => touches(T, b.pos, reach(P.bomb.search)));
      if (T) { b.d = 1; b.c = 0; b.tgt = T; b.ox = b.pos.x - T.pos.x; b.oy = b.pos.y - T.pos.y; b.oz = b.pos.z - T.pos.z; return; }
      if (blocked(b.pos, b.vel)) { b.pos.copy(b.prev); b.d = 1; b.c = 0; return; }
      if (--b.life <= 0) bombBlast(b);
      return;
    }
    if (b.d === 1) {
      if (b.tgt) b.pos.set(b.tgt.pos.x + b.ox, b.tgt.pos.y + b.oy, b.tgt.pos.z + b.oz);
      if (++b.c >= P.bomb.stickKeep) bombBlast(b);
      return;
    }
    if (b.tgt) b.pos.set(b.tgt.pos.x + b.ox, b.tgt.pos.y + b.oy, b.tgt.pos.z + b.oz);
    const out = d => T => { const dx = T.pos.x - b.pos.x, dz = T.pos.z - b.pos.z, l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
    if (b.t < 19) hitAround(b, HIT.bombTick, b.pos, reach(HIT.bombTick.size), 5, out());
    else if (b.t === 19) { b.hitT = {}; hitAround(b, HIT.bombBlast, b.pos, reach(HIT.bombBlast.size), 99, out()); spawnExplosion(b.pos, 1.0); }
    b.t++;
    if (--b.life <= 0) gone(b);
  },
  render(b) { if (b.d === 2) { b.m.visible = false; return; } const o = show(b, 'bomb', MUm * 1.2); if (o) { face(o, b.vel.lengthSq() > 1e-8 ? b.vel : v2.set(fwdX(), 0, fwdZ())); if (b.d === 1 && b.c % 8 < 4) o.scale.multiplyScalar(1.2); } },
};
// ---------- 56: Leaf Shield (b.d 0 round him, 1 thrown) ----------
const leafOut = () => SHOTS.bolts.find(b => b.life > 0 && b.h === LEAF && b.d === 0 && b.own === FT) || null;
function raiseLeaves() {
  const old = leafOut(); if (old) gone(old);
  const b = spawn(LEAF, v1.set(FT.pos.x, FT.pos.y + 0.9, FT.pos.z), P.leaf.keep); if (!b) return;
  b.own = FT; charSfx('se_rockman_special_L01', 0.5);
}
function throwLeaves() {
  const b = leafOut(); if (!b) return;
  b.d = 1; b.t = 0; b.life = P.leaf.life; b.hitT = {}; b.vel.copy(aim(b.pos, v2)).setY(S.arena ? v2.y : 0).normalize().multiplyScalar(U(P.leaf.speed));
  charSfx('se_rockman_special_L03', 0.5);
}
XK[LEAF] = {
  tick(b) {
    b.prev.copy(b.pos); b.t++;
    if (b.d === 0) {
      const F = b.own || FT;
      if (F.dead || F.state === 'hitstun' || F.state === 'grabbed') { gone(b); return; }
      b.pos.set(F.pos.x, F.pos.y + 0.9, F.pos.z);
      // the four leaves' ring: whoever touches it
      for (const T of targets()) {
        const dx = T.pos.x - b.pos.x, dz = T.pos.z - b.pos.z, d = Math.hypot(dx, dz);
        if (Math.abs(d - U(P.leaf.radius)) > reach(HIT.leafOrbit.size) || Math.abs(T.pos.y + 0.8 - b.pos.y) > 1.2) continue;
        const k = tkey(T); if (b.hitT[k] != null && b.t - b.hitT[k] < 11) continue;
        b.hitT[k] = b.t; hitT(T, b, HIT.leafOrbit, [dx / (d || 1), dz / (d || 1)]);
      }
      if (--b.life <= 0) gone(b);
      return;
    }
    b.pos.add(b.vel);
    hitAround(b, HIT.leafThrown, b.pos, U(P.leaf.radius) + reach(HIT.leafThrown.size) - 0.42, 11);
    if (--b.life <= 0 || S.arena && hitsWall(b.pos)) gone(b);
  },
  render(b) { const o = show(b, 'leaf', MUm, unlit); if (o) o.rotation.set(0, b.t * 0.12, 0); },
};
// ---------- 57: Rush (a look only) ----------
function rushAt() { const b = spawn(RUSH, v1.set(FT.pos.x, FT.pos.y, FT.pos.z), P.rush.life); if (b) b.vel.set(fwdX(), 0, fwdZ()); }
XK[RUSH] = {
  tick(b) { b.prev.copy(b.pos); b.t++; if (--b.life <= 0) gone(b); },
  render(b) { const o = show(b, 'rush', MUm); if (o) face(o, b.vel); },
};

export const MEGAMAN_MOVES = {
  // Mega Buster: held A keeps shooting (Ultimate's attack_11 loop)
  jab1: fromFD('jab1', { loop: 'jab1', loopKey: 'atk' }),
  ftilt: fromFD('ftilt', { loop: 'ftilt', loopKey: 'atk' }),
  dashattack: fromFD('dashattack'), utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash' }),
  usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  nspecial: fromFD('nspecial', sp), nspecialAir: fromFD('nspecial_air', asp),
  sspecial: fromFD('sspecial', sp), sspecialAir: fromFD('sspecial_air', asp),
  uspecial: fromFD('uspecial_squat', sp), uspecialJump: fromFD('uspecial', asp), uspecialAir: fromFD('uspecial_air', asp),
  dspecial: fromFD('dspecial', sp), dspecialAir: fromFD('dspecial_air', asp),
  dspecialShoot: fromFD('dspecial_shoot', sp), dspecialShootAir: fromFD('dspecial_shoot_air', asp),
};
const M = MEGAMAN_MOVES;
const swap = (g, a) => { M[g].offEdge = keep(a); M[a].onLand = () => { keep(g)(); FT.vel.y = 0; }; };
// fire on a frame (the article's generate / shoot frame), keeping the move's own tick
const at = (n, f, fn) => { const prev = M[n].tick; M[n].tick = (g, rm) => { if (g === f) fn(); return prev ? prev(g, rm) : false; }; };

// ---------- Mega Buster ----------
for (const [n, clip] of [['jab1', 'jab1'], ['ftilt', 'ftilt'], ['nair', 'nair']]) at(n, flagAt(clip, 'ROCKBUSTER_SHOOT') ?? 2, firePellet);
M.ftilt.mobK = 0.5;   // (walks while it shoots: Ultimate's walking buster)
M.nair.then = () => held('atk') ? 'nair' : null;
// ---------- Charge Shot, Air Shooter, Hard Knuckle ----------
at('fsmash', 19, () => fireCharge(Math.min(1, FT.charge / (M.fsmash.chargeMax || 60))));
at('uair', 11, fireShooter);
at('dair', 23, fireKnuckle);
// ---------- Metal Blade ----------
for (const n of ['nspecial', 'nspecialAir']) at(n, 16, throwBlade);
swap('nspecial', 'nspecialAir');
// ---------- Crash Bomber ----------
for (const n of ['sspecial', 'sspecialAir']) at(n, 19, fireBomb);
swap('sspecial', 'sspecialAir');
// ---------- Rush Coil ----------
function spring(mul) { FT.grounded = false; FT.pos.y += 0.02; FT.vel.y = U(P.rush.speedY * mul); FT.mmRushF = 0; FT.mmSpringOn = true; FT.mmRush = true; rushAt(); charSfx('se_rockman_special_H02', 0.55); }
M.uspecial.pick = () => { FT.vel.x *= 0.5; FT.vel.z *= 0.5; return 'uspecial'; };
M.uspecial.then = () => { if (!FT.mmRush) spring(1); return 'uspecialJump'; };
M.uspecialAir.pick = () => { if (!FT.mmRush) spring(P.rush.airMul); return 'uspecialAir'; };
// the spring's first frames slow by 1.3 (on top of gravity); drift and air control as normal (the move returns false)
const rushTick = () => { if (FT.mmSpringOn) { if (++FT.mmRushF <= P.rush.recover) FT.vel.y -= U(P.rush.accelY); else FT.mmSpringOn = false; } return false; };
for (const n of ['uspecialJump', 'uspecialAir']) { M[n].tick = rushTick; M[n].mobK = P.rush.xMul; }
// ---------- Leaf Shield ----------
for (const n of ['dspecial', 'dspecialAir']) at(n, 10, raiseLeaves);
for (const n of ['dspecialShoot', 'dspecialShootAir']) at(n, 12, throwLeaves);
swap('dspecial', 'dspecialAir'); swap('dspecialShoot', 'dspecialShootAir');

Object.assign(MEGAMAN_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
for (const n of ['fthrow', 'bthrow', 'uthrow', 'dthrow']) if (M[n].throw) M[n].throw.f = Math.min(FD[n].throwRelease || M[n].total, M[n].total - 1);
nameMoves(MEGAMAN_MOVES);
ultGroups(MEGAMAN_MOVES);   // (Ultimate's hit records: framedata.js)
for (const h of M.bair.hb) h.g = h.f[0] >= 9 ? 2 : h.f[0] >= 6 ? 1 : 0;   // (Slash Claw: AttackModule::clear_all at 6 and 9, three hits)
export const MEGAMAN_ROOTV = {};

// ---------- each frame (CHARS heldTick): Rush Coil's landing reset, the Leaf Shield throw, the arm cannon ----------
const BUSTER_MOVES = new Set(['jab1', 'ftilt', 'nair', 'fsmash', 'sspecial', 'sspecialAir']);
export function megaTick() {
  if (FT.grounded) FT.mmRush = false;
  // with the leaves out, any attack or special throws them (Ultimate: the attack buttons fire the shield)
  if (leafOut() && (FT.state === 'attack' || FT.state === 'aerial') && FT.f <= 1 && !/^dspecial/.test(FT.moveName || '') && !/grab|throw|pummel/.test(FT.moveName || '')) startMove(FT.grounded ? 'dspecialShoot' : 'dspecialShootAir');
  const G = S.GLB; if (!G || !G.ready || !G.model) return;
  if (!G.mmParts) {   // the meshes: hidden by default (the idle's visibility, u_model.py extras.hidden), the arm pieces
    G.mmParts = { busL: [], busR: [], armL: [], armR: [] };
    G.model.traverse(o => {
      if (!o.isMesh) return;
      const n = o.name || '';
      if (o.userData && o.userData.hidden) o.visible = false;
      if (/buster_l/.test(n)) G.mmParts.busL.push(o); else if (/buster_r/.test(n)) G.mmParts.busR.push(o);
      else if (/(hand|arm)_l/.test(n)) G.mmParts.armL.push(o); else if (/(hand|arm)_r/.test(n)) G.mmParts.armR.push(o);
    });
  }
  const on = (FT.state === 'attack' || FT.state === 'aerial') && BUSTER_MOVES.has(FT.moveName);
  if (G.mmOn === on) return; G.mmOn = on;
  for (const o of G.mmParts.busL) o.visible = on;
  for (const o of G.mmParts.armL) o.visible = !on;
}

// ---------- Sounds: each move takes its clip's sounds ----------
export function megaSounds(t) {
  const src = t.moves, out = { ...src };
  for (const [n, m] of Object.entries(MEGAMAN_MOVES)) if (m && m.clip && src[m.clip] && n !== m.clip) out[n] = src[m.clip].map(e => [...e]);
  return { ...t, moves: out };
}
