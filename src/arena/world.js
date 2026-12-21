// Red Mesa's world (arena maps with `world: true`): power-up runes, weapon pickups, rockets, vehicles, citizens.
// It is simulation state, ticked once a frame from the first fighter's arena tick (worldTick), and per fighter for
// touching, riding and firing (fighterWorld, rideLogic). Online it rolls back with the fighters: saveWorld /
// loadWorld / hashWorld (net/rollback.js) cover the pickups, vehicles (seats by slot), props, rockets and citizens; the
// citizens' choices use the simulation RNG (srnd). Ragdolls, gibs and decals are only looks: online they don't stop
// shots, and a citizen's body is keyed by their life (N.i:N.life) so a re-run death doesn't drop a second one.
// - Runes (TF2 Mannpower pickups): none at the start; each pedestal's first one appears after its own delay (`first`),
//   then again `respawn` frames after it's taken (King the longest). A rune lasts 30 s (FT.runeT) and is lost, not
//   dropped, on a K.O. Crit: extra damage. Reflect: projectiles and bullets bounce back at the shooter. Agility: faster
//   running. Strength: more knockback. King: all four (on top of the spire).
// - Weapons (3, or the wheel past 2): Rocket Launcher (4 rockets, no reload: very fast rockets, a huge blast; it
//   throws you too, so rocket-jump) and the Ham (a joke spawn, rarer: a melee swing with huge knockback, for wall
//   splats; 4 hits, misses don't count).
// - Vehicles (G: get in / out, the nearest free seat): Jeep (HL2: one seat, the driver aims and fires the tau cannon;
//   right click holds a charged shot), Warthog (Halo: driver, passenger, gunner on the chaingun), Mongoose (one seat,
//   fast). The stick drives toward where you look (Halo style), Space brakes. Fast vehicles run people over.
// - Citizens (HL2 male01): wander the town, talk; gunfire or explosions nearby send them running; any hit gibs them.
import * as THREE from 'three';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { S } from '../state.js';
import { camera, scene } from '../core/renderer.js';
import { rnd, srnd, texUrl, wrap } from '../core/util.js';
import { NET } from '../net/net.js';
import { ac, master, sfxAt, spatial } from '../core/audio.js';
import { emit, fxNote, isQuiet, matSpark, spawnRing } from '../core/particles.js';
import { BUF, IN, held, took } from '../core/input.js';
import { FT, SIM, hsp, say, setState } from '../fighter/state.js';
import { applyGlbPose, armIK, brighten, loadGlb } from '../fighter/rig.js';
import { pose } from '../fighter/poses.js';
import { fRoot } from '../fighter/body.js';
import { gearHit } from '../fighter/projectiles.js';
import { ACTIVE, FIGHTERS, LOCAL, withFighter } from '../fighter/context.js';
import { allies } from '../fighter/targets.js';
import { CHARS } from '../fighter/registry.js';
import { groundAt, sphereVsWorld } from '../world/collision.js';
import { ARENA } from './map.js';
import { RAGNET, RAGS, RHIT, makeRagdoll, ragBlast, ragClear, ragHips, ragHurt, ragPoint, ragPush, ragRay, ragRemove } from './ragdoll.js';
import { arenaDamage, arenaReflect, mapColliders, rayHits, tracer } from './arena.js';
import { PR, primidAt, primidBlast, primidHit, primidRay } from './primid.js';
import { H, hordeFighter, hordeFrame, hordeHash, hordeLoad, hordePrompt, hordeSave, hordeStop, hordeTick } from './horde.js';
import { FAR_GROUPS } from './horde-boss.js';

export const W = { on: false, runes: [], weps: [], vehicles: [], npcs: [], rockets: [], gibs: [], decals: [], props: [], tick: 0, nid: 0, lastT: 0 };
// Ragdolls block and take shots offline and on the online host. They aren't in the snapshots (looks, not state): the host
// sends each citizen's death and each hit on a body as an event (netGib), and the other machines play those instead
const ragSim = () => !NET.on || NET.host;
const G = new THREE.Group(); scene.add(G); G.visible = false; FAR_GROUPS.push(G);   // (horde-boss.js: hidden far from Master Hand's stage)
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const bySlot = s => FIGHTERS.find(C => C.slot === s);
const height = C => (CHARS[C.charId] || {}).height || 1.72;

// ---------- models (loaded once, cloned per use) ----------
const MODELS = {}, WAIT = {};
function model(path, cb) {
  if (MODELS[path]) { cb(MODELS[path]); return; }
  if (WAIT[path]) { WAIT[path].push(cb); return; }
  WAIT[path] = [cb];
  loadGlb(path, g => { g.scene.traverse(o => { if (o.isMesh) [].concat(o.material).forEach(brighten); }); MODELS[path] = g; for (const f of WAIT[path]) f(g); }, () => console.info(path + ' not loaded'));
}
const clone = g => SkeletonUtils.clone(g.scene);
function shadows(o) { o.traverse(m => { if (m.isMesh) { m.castShadow = true; if (m.isSkinnedMesh) m.frustumCulled = false; } }); return o; }

// ---------- runes ----------
export const RUNES = {
  crit: { name: 'Crit', color: 0xff4040, model: 'models/arena/powerup-crit.glb' },
  reflect: { name: 'Reflect', color: 0x44d8ff, model: 'models/arena/powerup-reflect.glb' },
  agility: { name: 'Agility', color: 0x7dff5a, model: 'models/arena/powerup-agility.glb' },
  strength: { name: 'Strength', color: 0xff9a2a, model: 'models/arena/powerup-strength.glb' },
  king: { name: 'King', color: 0xffd23a, model: 'models/arena/powerup-king.glb' },
};
export const runeHas = (F, k) => !!F && (F.rune === k || F.rune === 'king');
const CRIT_MUL = 1.75, STRENGTH_MUL = 1.6;
export const AGILITY_MUL = 1.35;
export const RUNE_LIFE = 1800;   // a rune lasts 30 s
// A rune's look: the golden symbol, tinted, standing up and spinning, with a glow
function runeMesh(id, scale = 1) {
  const g = new THREE.Group(), R = RUNES[id];
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), new THREE.MeshBasicMaterial({ color: R.color, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
  g.add(glow);
  model(R.model, m => {
    const o = m.scene.clone(); o.traverse(x => { if (x.isMesh) { x.material = x.material.clone(); x.material.color = new THREE.Color(R.color).lerp(new THREE.Color(0xffffff), 0.45); x.castShadow = true; } });
    const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3());
    const piv = new THREE.Group(); o.position.sub(c); piv.add(o); piv.rotation.x = Math.PI / 2; g.add(piv);
  });
  g.scale.setScalar(scale); return g;
}
function emitterBase(color) {
  const g = new THREE.Group();
  model('models/arena/powerup-emitter.glb', m => { const o = m.scene.clone(); o.traverse(x => { if (x.isMesh) x.receiveShadow = true; }); g.add(o); });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.36; g.add(ring); g.userData.ring = ring;
  return g;
}

// ---------- weapon pickups ----------
export const WEAPONS = {
  rocket: { name: 'Rocket Launcher', uses: 4, model: 'models/arena/rocket-launcher.glb', len: 1.15, color: 0xff7a3a },
  ham: { name: 'Ham', uses: 4, model: 'models/arena/ham.glb', len: 0.55, color: 0xffa0b4 },
  // Star Fox Assault's guns (Corneria City), fired by arena.js sfaWeapon. Models: s_07_01.fpc entry 40 (textures 39), meshes 188
  // (Blaster), 197 (Machine Gun), 189 (Gatling Gun), 196 (Sniper Rifle), 190 (Homing Launcher). Shots: SFA_SHOT.
  // Ammo: the game's (Machine Gun 200, Gatling 100, Sniper 10, Homing 10; the Blaster never runs out).
  sfaBlaster: { name: 'Blaster', uses: 999, inf: true, model: 'models/arena/sfa-blaster.glb', len: 0.6, color: 0x6fd0ff, sfa: 'charge', cd: 10, charge: [30, 60, 90], shots: [1, 2, 3, 4] },
  sfaMachineGun: { name: 'Machine Gun', uses: 200, model: 'models/arena/sfa-machinegun.glb', len: 0.9, color: 0xc0c8d0, sfa: 'auto', cd: 6, shots: [5] },
  sfaGatling: { name: 'Gatling Gun', uses: 100, model: 'models/arena/sfa-gatling.glb', len: 0.7, color: 0x4f8cff, sfa: 'auto', cd: 4, shots: [6] },
  sfaSniper: { name: 'Sniper Rifle', uses: 10, model: 'models/arena/sfa-sniper.glb', len: 1.2, color: 0x6fe07a, sfa: 'semi', cd: 45, shots: [7] },
  sfaHoming: { name: 'Homing Launcher', uses: 10, model: 'models/arena/sfa-homing.glb', len: 0.9, color: 0xff5a3a, sfa: 'homing', cd: 50, shots: [11] },
};
// Star Fox Assault's VS shot table (the disc's _vs_shot.bin: 0x28-byte records of s16, the shot's id at +0x22), read as
// speed (+0x00, 0.1 m/s), life (+0x02, frames), turn (+0x06, homing), spread (+0x08, f32 degrees), damage to a pilot
// (+0x0E; a Landmaster, an Arwing next). Ids: 1 the Blaster, 2-4 its yellow, blue and red charge, 5 the Machine Gun,
// 6 the Gatling Gun, 7 the Sniper Rifle (8 the Demon Sniper), 11 the Homing Launcher (10 the Demon Launcher).
// Damage here is SFA's x SFA_DMG, then arena.js DMG_MUL (2.5): 0.3 in all, a pilot's health against ours (175 or so), so
// the Sniper Rifle still kills in one shot (660 -> 198), a Blaster bolt takes 18 and a homing missile up to 54.
export const SFA_DMG = 0.12;
const sfaRec = (v, life, dmg, spread = 0, turn = 0) => ({ sp: v / 600, life, dmg: Math.round(dmg * SFA_DMG * 10) / 10, spread: spread * Math.PI / 180, turn });
export const SFA_SHOT = { 1: sfaRec(600, 80, 60), 2: sfaRec(600, 160, 120), 3: sfaRec(600, 160, 180), 4: sfaRec(600, 160, 240),
  5: sfaRec(700, 80, 15, 0.6), 6: sfaRec(700, 80, 60, 1.2), 7: sfaRec(4000, 500, 660), 11: sfaRec(270, 220, 180, 0, 10) };
// A weapon model lined up along +z (longest side), centred; grip a third from the back
export function weaponMesh(id) {
  const g = new THREE.Group(), D = WEAPONS[id];
  model(D.model, m => {
    const o = m.scene.clone(); shadows(o);
    const piv = new THREE.Group(); piv.add(o); o.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(o), s = b.getSize(new THREE.Vector3());
    if (s.x >= s.y && s.x >= s.z) piv.rotation.y = Math.PI / 2; else if (s.y >= s.z) piv.rotation.x = Math.PI / 2;
    const outer = new THREE.Group(); outer.add(piv); outer.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(outer), s2 = b2.getSize(new THREE.Vector3()), k = D.len / Math.max(1e-6, s2.z);
    piv.scale.setScalar(k); piv.position.set(-(b2.min.x + b2.max.x) / 2 * k, -(b2.min.y + b2.max.y) / 2 * k, -(b2.min.z + s2.z * 0.33) * k);
    g.add(outer);
  });
  return g;
}

// A held SFA gun (sfaHold): the pickup's model as on the disc, in the pilot's gun-joint frame as the game draws it (no
// turn of ours), sized as the pickups are: its longest side D.len. Pickups lying about still use weaponMesh.
// SFA_GUN_TURN: a pickup model whose file is not in the gun joint's frame (+x barrel, +z up), as rows of the turn: the
// Homing Launcher and the Gatling lie along their own z (their holds point the joint's x forward: unturned they stood on end).
const _zFwd = [[0, 0, 1], [1, 0, 0], [0, 1, 0]];
export const SFA_GUN_TURN = { sfaHoming: _zFwd, sfaGatling: _zFwd };
export function sfaGunTurn(o, id) {
  const t = SFA_GUN_TURN[id]; if (t) o.quaternion.setFromRotationMatrix(new THREE.Matrix4().set(...t[0], 0, ...t[1], 0, ...t[2], 0, 0, 0, 0, 1));
}
function sfaGunMesh(id) {
  const g = new THREE.Group(), D = WEAPONS[id];
  model(D.model, m => { const o = m.scene.clone(); shadows(o); sfaGunTurn(o, id); const z = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()); o.scale.setScalar(D.len / Math.max(1e-6, z.x, z.y, z.z)); g.add(o); });
  return g;
}

// ---------- start / stop ----------
export function worldStart() {
  worldStop();
  if (!ARENA.world) return;
  W.on = true; G.visible = true; W.tick = 0; W.nid = 0;
  for (const r of ARENA.runes) {
    const base = emitterBase(RUNES[r.id].color), m = runeMesh(r.id);
    base.position.copy(r.at); m.position.copy(r.at).y += 1.4; G.add(base, m);
    W.runes.push({ def: r, id: r.id, t: r.first ?? r.respawn, base, m });   // none at the start
  }
  for (const w of ARENA.weapons) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.12, 20), new THREE.MeshLambertMaterial({ color: 0x3a3330 }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 26), new THREE.MeshBasicMaterial({ color: WEAPONS[w.id].color, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07; base.add(ring);
    const m = weaponMesh(w.id); base.position.copy(w.at).y += 0.06; m.position.copy(w.at).y += 1.1; G.add(base, m);
    W.weps.push({ def: w, id: w.id, t: w.chance ? 600 : 0, base, m });
  }
  ARENA.vehicles.forEach((v, i) => W.vehicles.push(makeVehicle(v, i)));
  for (const p of ARENA.props || []) W.props.push(makeProp(p));
  startNpcs(); loadDecals();
}
export function worldStop() {
  W.on = false; G.visible = false; hordeStop();
  for (const o of [...G.children]) G.remove(o);
  for (const V of W.vehicles) if (V.eng) { try { V.eng.o.stop(); } catch (e) {} }
  W.runes = []; W.weps = []; W.vehicles = []; W.npcs = []; W.rockets = []; W.gibs = []; W.decals = []; W.props = [];
  ragClear();
  for (const C of FIGHTERS) { C.ft.rune = null; C.ft.runeT = 0; C.ft.pick = null; if (C.ft.wpn === 2) C.ft.wpn = 0; withFighter(C, () => setMetal(false)); }
}

// ---------- once a frame (first fighter's tick) ----------
export function worldTick() {
  if (!W.on) return;
  W.tick++; W.lastT = performance.now();
  for (const r of W.runes) if (r.t > 0) r.t--;
  for (const w of W.weps) if (w.t > 0 && --w.t === 0 && w.def.chance && srnd() > w.def.chance) w.t = w.def.respawn;   // the Ham: only sometimes
  rocketsTick();
  for (const V of W.vehicles) vehicleTick(V);
  vehiclesBump();
  propsTick();
  npcsTick();
  hordeTick();   // Primid Horde (horde.js): its rounds and Primids
}

// ---------- per fighter (arena tick, the fighter bound) ----------
export function fighterWorld() {
  if (!W.on) return;
  if (FT.seatV != null && FT.state !== 'ride') freeSeat();   // knocked out of the seat
  if (FT.rune && --FT.runeT <= 0) { FT.rune = null; FT.runeT = 0; if (ACTIVE === LOCAL) say('Power-up worn off'); }
  const hordeUsed = hordeFighter();   // (the horde: downs, revives, repairs, buying; true when it took the G press)
  if (FT.dying) return;
  const p = FT.pos;
  const near = (at, r, dy) => (p.x - at.x) ** 2 + (p.z - at.z) ** 2 < r * r && p.y > at.y - 0.6 && p.y < at.y + dy;
  if (!FT.rune && FT.state !== 'ride') {
    for (const r of W.runes) if (r.t === 0 && near(r.def.at, 1.5, 2.6)) { takeRune(r.id); r.t = r.def.respawn; break; }
  }
  for (const w of W.weps) if (w.t === 0 && FT.state !== 'ride' && !(FT.pick && FT.pick.id === w.id) && near(w.def.at, 1.5, 2.6)) {
    FT.pick = { id: w.id, n: WEAPONS[w.id].uses }; FT.wpn = 2; w.t = w.def.respawn;
    sfxAt('aHealth', p, 0.55, 0.8); if (ACTIVE === LOCAL) say(WEAPONS[w.id].name + (w.id === 'ham' ? '!?' : ''));
  }
  if (FT.pick && FT.wpn === 2 && FT.pick.n <= 0) dropPick();
  if (!hordeUsed && took('use')) { if (FT.state === 'ride') leaveSeat(true); else enterNearest(); }
  if (FT.state !== 'ride') { for (const V of W.vehicles) pushOut(V); for (const B of W.props) propPush(B); }
}
function takeRune(id) {
  FT.rune = id; FT.runeT = RUNE_LIFE; sfxAt('aKO', FT.pos, 0.7, id === 'king' ? 0.85 : 1.1);
  if (ACTIVE === LOCAL) say(RUNES[id].name + (id === 'king' ? ': every power!' : ''));
  spawnRing(FT.pos, 2);
}
export function dropPick() { FT.pick = null; if (FT.wpn === 2) FT.wpn = 0; FT.hamSwing = false; }
// Dying: the rune and the weapon are lost (nothing drops), and you leave any vehicle
export function worldDeath() {
  if (!W.on) return;
  FT.rune = null; FT.runeT = 0;
  dropPick();
  if (FT.seatV != null) freeSeat();
}

// ---------- hits: runes and the Ham (takeHit.js, the victim bound) ----------
export function worldHitMod(m) {
  if (!W.on) return null;
  const A = m.from != null ? bySlot(m.from) : null, AF = A && A.ft;
  if (runeHas(FT, 'reflect') && (m.proj || m.ns && m.from != null) && A && A !== ACTIVE) { arenaReflect(m); spawnRing(FT.pos, 1.2); return 'counter'; }
  if (AF && A !== ACTIVE) {
    if (AF.hamSwing && AF.wpn === 2 && AF.pick && AF.pick.id === 'ham' && m.mel) {   // the Ham: huge, flat knockback (wall splats)
      m.mel = { ...m.mel, bkb: (m.mel.bkb || 0) + 85, kbg: (m.mel.kbg || 0) * 1.9 + 45 }; m.a = 16; m.dmg = (m.dmg || 0) + 6;
      if (!AF.hamUsed) { AF.hamUsed = true; AF.pick = { ...AF.pick, n: AF.pick.n - 1 }; sfxAt('hHam', FT.pos, 0.9); }
    }
    if (runeHas(AF, 'crit') && m.dmg) { m.dmg *= CRIT_MUL; for (let i = 0; i < 12; i++) emit(_v.copy(FT.pos).setY(FT.pos.y + 1.2), _v2.set(rnd() - 0.5, rnd(), rnd() - 0.5).multiplyScalar(7), critMat, 0.35, 0.35, 0.2); }
    if (runeHas(AF, 'strength')) m.kbMul = (m.kbMul || 1) * STRENGTH_MUL;
  }
  return null;
}
const critMat = new THREE.MeshBasicMaterial({ color: 0xff3030 });

// ---------- rockets ----------
const ROCKET_SPEED = 1.5, ROCKET_R = 7, ROCKET_DMG = 38;   // m/frame (90 m/s), blast radius m, damage at the centre
const rocketGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.6, 8).rotateX(Math.PI / 2), rocketMat = new THREE.MeshLambertMaterial({ color: 0x6a6f60 });
const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb040 }), smokeMat = new THREE.MeshLambertMaterial({ color: 0x9a9088, transparent: true, opacity: 0.55 });
function rocketMesh(o) {
  const g = new THREE.Group();
  model('models/arena/rocket.glb', m => { const r = m.scene.clone(); r.rotation.y = -Math.PI / 2; r.scale.setScalar(0.8); g.add(r); });
  const fl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), flameMat); fl.position.z = -0.35; g.add(fl);
  g.position.copy(o); G.add(g); return g;
}
// H (optional): a homing missile (the SFA Homing Launcher): { sp, life, dmg, R, turn (rad/frame), tgt (a fighter's slot) }
export function fireRocket(o, d, slot, H = null) {
  W.rockets.push({ id: W.nid++, pos: o.clone(), vel: d.clone().normalize().multiplyScalar(H ? H.sp : ROCKET_SPEED), owner: slot, life: H ? H.life : 140, age: 0, H, m: rocketMesh(o) });
  sfxAt('aPad', o, 0.8, 0.9); sfxAt('hRocketFly', o, 0.35);
  npcAlarm(o, 20);
}
const ray = new THREE.Raycaster();
function rocketsTick() {
  for (let i = W.rockets.length - 1; i >= 0; i--) {
    const R = W.rockets[i]; R.age++;
    if (R.H && R.H.tgt != null) {   // homing: turn toward the target's chest, at most H.turn a frame
      const T = bySlot(R.H.tgt);
      if (T && !T.ft.dead && !T.ft.dying) {
        const sp = R.vel.length(), want = _v2.set(T.pos.x - R.pos.x, T.pos.y + height(T) * 0.5 - R.pos.y, T.pos.z - R.pos.z).normalize(), cur = _v3.copy(R.vel).divideScalar(sp);
        const ang = Math.acos(Math.max(-1, Math.min(1, cur.dot(want))));
        if (ang > 1e-4) { cur.lerp(want, Math.min(1, R.H.turn / ang)).normalize(); R.vel.copy(cur).multiplyScalar(sp); }
      }
    }
    const len = R.vel.length(), dir = _v.copy(R.vel).divideScalar(len);
    ray.set(R.pos, dir); ray.far = len;
    const hw = ray.intersectObjects(mapColliders(), false)[0];
    let best = hw ? hw.distance : Infinity, hitF = null;
    for (const C of FIGHTERS) {
      if (C.ft.dead || C.ft.dying || C.slot === R.owner && R.age < 8 || allies(C.slot, R.owner)) continue;   // (Teams: through teammates)
      const t = rayHits(C, R.pos, dir, Math.min(best, len)); if (t < best) { best = t; hitF = C; }
    }
    const nt = npcRay(R.pos, dir, Math.min(best, len), false); if (nt < best) { best = nt; hitF = null; }
    for (const V of W.vehicles) if (!V.dead) { const t = vehicleRay(V, R.pos, dir, Math.min(best, len)); if (t < best && !(V.seats.some(c => c && c.slot === R.owner) && R.age < 8)) { best = t; hitF = null; } }
    if (hitF && runeHas(hitF.ft, 'reflect')) {   // Reflect: it turns round, now the target's
      const back = bySlot(R.owner); R.owner = hitF.slot; R.age = 0;
      if (back) R.vel.set(back.pos.x - R.pos.x, back.pos.y + 1 - R.pos.y, back.pos.z - R.pos.z).normalize().multiplyScalar(R.vel.length()); else R.vel.negate();
      if (R.H) R.H = { ...R.H, tgt: null };
      sfxAt('aReflector', R.pos, 0.7); spawnRing(R.pos, 1); continue;
    }
    if (best <= len || --R.life <= 0) {
      const at = R.pos.clone().addScaledVector(dir, Math.min(best, len) - 0.15);
      if (R.H) explode(at, R.owner, R.H.R, R.H.dmg); else explode(at, R.owner); G.remove(R.m); W.rockets.splice(i, 1); continue;
    }
    R.pos.add(R.vel); R.m.position.copy(R.pos); R.m.lookAt(_v2.copy(R.pos).add(R.vel));
    if (!isQuiet()) for (let k = 0; k < 2; k++) emit(_v3.copy(R.pos).addScaledVector(dir, -0.4 - k * 0.7), _v2.set(rnd() - 0.5, rnd() * 0.6, rnd() - 0.5), smokeMat, 0.7, 0.32, -0.05);
  }
}
// An explosion: damage and knockback falling off over ROCKET_R (the owner gets a third, and a big push: rocket jumps)
const fireMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
const BOOMS = [];
export function explode(at, ownerSlot, R = ROCKET_R, dmg = ROCKET_DMG) {
  const owner = bySlot(ownerSlot);
  for (const C of FIGHTERS) {
    if (C.ft.dead || C.ft.dying) continue;
    const d = _v.set(C.pos.x - at.x, C.pos.y + height(C) * 0.5 - at.y, C.pos.z - at.z), dist = d.length();
    if (dist > R) continue;
    const k = 1 - dist / R, hd = Math.hypot(d.x, d.z) || 1;
    if (C === owner) {   // rocket jump: the push is full, the damage a third
      withFighter(C, () => {
        if (FT.state === 'ride' || FT.inv > 0) return;
        const pw = 0.25 + 0.42 * k, n = dist > 0.05 ? d.clone().normalize() : _v2.set(0, 1, 0);
        FT.vel.x += n.x * pw; FT.vel.z += n.z * pw; FT.vel.y = Math.max(FT.vel.y, 0) + Math.max(0.15, n.y + 0.55) * pw * 1.15;
        FT.grounded = false; if (FT.state !== 'air') { FT.move = null; setState('air'); FT.airAnim = 'jump'; FT.airF = 0; }
        arenaDamage(dmg * 0.3 * k, null);
      });
      continue;
    }
    const hit = { dmg: Math.round(dmg * (0.4 + 0.6 * k) * 10) / 10, bkb: 40 + 40 * k, kbg: 70, a: Math.round(25 + 45 * Math.max(0, Math.min(1, (C.pos.y + 1 - at.y + 0.6) / 2))), el: 'fire', dir: [d.x / hd, d.z / hd], g: 97 };
    withFighter(owner || C, () => { if (owner) gearHit(C, { pos: at }, hit); });
    if (!owner) withFighter(C, () => arenaDamage(hit.dmg, null));
  }
  if (PR.list.length || PR.extra.length) primidBlast(at, R, dmg, ownerSlot);
  for (const N of W.npcs) if (N.alive && N.pos.distanceTo(at) < R + 0.5) killNpc(N, _v.copy(N.pos).sub(at).setY(1).normalize(), 0);
  if (!isQuiet()) ragBlast(at, R + 0.5, dmg * 1.2);   // bodies thrown, corpses' parts torn off
  for (const B of W.props) if (!B.dead) { const d = _v.subVectors(B.pos, at), l = d.length(); if (l < R + B.r) { const k = 1 - l / (R + B.r); d.y = Math.max(d.y, 0) + 0.6; d.normalize(); kickProp(B, d.x * 0.55 * k, d.y * 0.45 * k, d.z * 0.55 * k, dmg * k, ownerSlot, true); } }
  for (const V of W.vehicles) if (!V.dead) { const dist = V.pos.distanceTo(at); if (dist < R + V.def.hl) damageVehicle(V, dmg * 5 * Math.max(0.2, 1 - dist / (R + V.def.hl)), ownerSlot, _v.copy(V.pos).sub(at).normalize()); }
  npcAlarm(at, 35);
  sfxAt('hExplode', at, 1);
  if (isQuiet()) return;
  const b = BOOMS.find(b => b.t <= 0) || (BOOMS.length < 6 ? (BOOMS.push({ m: new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), fireMat.clone()), t: 0, l: new THREE.PointLight(0xff8a3a, 0, 30) }), scene.add(BOOMS[BOOMS.length - 1].m, BOOMS[BOOMS.length - 1].l), BOOMS[BOOMS.length - 1]) : null);
  if (b) { b.m.position.copy(at); b.l.position.copy(at); b.t = 1; b.R = R; b.m.visible = true; }
  spawnRing(at, R * 0.7);
  for (let i = 0; i < 50; i++) emit(at, _v.set(rnd() - 0.5, rnd() * 0.9 - 0.15, rnd() - 0.5).normalize().multiplyScalar(6 + rnd() * 14), i & 1 ? matSpark : flameMat, 0.5 + rnd() * 0.4, 0.5, 0.5);
  for (let i = 0; i < 14; i++) emit(at, _v.set(rnd() - 0.5, rnd() * 0.6, rnd() - 0.5).multiplyScalar(5), smokeMat, 1.4, 1.2, -0.12);
}
function boomsFrame(dt) {
  for (const b of BOOMS) {
    if (b.t <= 0) continue;
    b.t -= dt * 2.6; const k = 1 - Math.max(0, b.t);
    b.m.scale.setScalar(0.6 + b.R * 0.75 * Math.sqrt(k)); b.m.material.opacity = Math.max(0, b.t) * 0.85; b.l.intensity = Math.max(0, b.t) * 6;
    if (b.t <= 0) { b.m.visible = false; b.l.intensity = 0; }
  }
}

// ---------- vehicles ----------
// Local frame: +z forward, +x left, y up from the ground under the middle. Speeds in m/frame.
// Seats: `at` is where the hips go (pose 'drive', 'sit', 'straddle') or the feet ('gun': standing at the turret);
// wheel: the steering wheel's centre and radius; bars: the handlebar grips; grips: the turret's handles (gun pivot space);
// arm: a passenger who can use their own ranged weapon (else the body takes SEAT_LOOKS[look || pose]);
// legs: [forward, down] reach of an armed passenger's feet, in leg lengths
const VEH = {
  jeep: { name: 'Jeep', model: 'models/arena/jeep.glb', rot: 0, max: 0.42, acc: 0.0115, turn: 0.042, grip: 0.86, hp: 380, hl: 1.85, hw: 1.05, top: 1.3, camD: 7.5, camH: 2.4, wheelR: 0.45,
    seats: [{ at: [0.2, 0.55, -0.72], pose: 'drive', look: 'recline', legs: [1.25, 0.35], wheel: { c: [0.19, 0.92, 0.1], r: 0.15 }, drive: true, gun: 'tau' }] },   // low and laid back (the model's view bone: the eye at 1.14)
  warthog: { name: 'Warthog', model: 'models/arena/warthog.glb', rot: -Math.PI / 2, max: 0.46, acc: 0.0105, turn: 0.038, grip: 0.84, hp: 520, hl: 2.3, hw: 1.15, top: 1.4, camD: 9, camH: 2.8, wheelR: 0.55,
    seats: [{ at: [0.38, 1.2, -0.22], pose: 'drive', wheel: { c: [0.4, 1.35, 0.36], r: 0.17 }, drive: true },
      { at: [-0.38, 1.2, -0.25], pose: 'sit', arm: true },
      { at: [0, 1.07, -1.45], pose: 'gun', gun: 'chaingun', grips: [[0.15, 1.0, -0.45], [-0.15, 1.0, -0.45]] }] },
  mongoose: { name: 'Mongoose', model: 'models/arena/mongoose.glb', rot: -Math.PI / 2, max: 0.53, acc: 0.015, turn: 0.05, grip: 0.87, hp: 220, hl: 1.25, hw: 0.7, top: 1.0, camD: 6.2, camH: 2.1, wheelR: 0.42,
    seats: [{ at: [0, 1.15, -0.25], pose: 'straddle', bars: [[0.3, 1.2, 0.35], [-0.3, 1.2, 0.35]], drive: true }] },
};
const GUNS_V = {
  tau: { cd: 14, dmg: 7, hit: { bkb: 22, kbg: 32, a: 25 }, spread: 0.004, tracer: 0xffb060, snd: 'hGauss', chargeMax: 60 },
  chaingun: { cd: 4, dmg: 2.4, hit: { bkb: 8, kbg: 14, a: 20 }, spread: 0.028, tracer: 0xffe27a, snd: 'hChaingun' },
};
const VGRAV = 0.016;
function makeVehicle(sp, i) {
  const def = VEH[sp.id], root = new THREE.Group(); root.rotation.order = 'YXZ'; G.add(root);
  const V = { i, id: sp.id, def, sp, root, pos: sp.at.clone(), prev: sp.at.clone(), vel: new THREE.Vector3(), yaw: sp.yaw, prevYaw: sp.yaw, grounded: true,
    up: new THREE.Vector3(0, 1, 0), upVel: new THREE.Vector3(), q: new THREE.Quaternion(), prevQ: new THREE.Quaternion(), steer: 0,
    hp: def.hp, dead: 0, idle: 0, seats: def.seats.map(() => null), ctl: null, aimY: sp.yaw, aimP: 0, fire: false, alt: false, gunCD: 0, charge: 0, spin: 0, wheel: 0, hitCD: new Map(), lastDriver: null };
  orient(V); V.prevQ.copy(V.q);
  model(def.model, g => {
    const inner = clone(g); inner.rotation.y = def.rot; shadows(inner); root.add(inner); V.inner = inner;
    root.updateMatrixWorld(true);
    // the Warthog's chaingun and wheels on their own pivots (OBJ groups); the Jeep's are bones
    V.parts = { gun: null, wheels: [], bones: {} };
    const pivotAt = meshes => {
      const b = new THREE.Box3(); meshes.forEach(m => b.expandByObject(m));
      const p = new THREE.Group(); root.worldToLocal(b.getCenter(p.position)); root.add(p); root.updateMatrixWorld(true);
      meshes.forEach(m => p.attach(m)); return p;
    };
    const named = re => { const out = []; inner.traverse(o => { if (o.isMesh && re.test(o.name)) out.push(o); }); return out; };
    if (sp.id === 'warthog') {
      const mount = named(/gun_mount_base/), gun = named(/frame_gun$|frame_gun_|barrels|frame_chain|ChainBlur/i).filter(m => !/mount/.test(m.name));
      if (mount.length && gun.length) {
        const b = new THREE.Box3(); mount.forEach(m => b.expandByObject(m));
        const piv = new THREE.Group(); root.worldToLocal(b.getCenter(piv.position)); piv.rotation.order = 'YXZ'; root.add(piv); root.updateMatrixWorld(true);
        gun.forEach(m => piv.attach(m)); V.parts.gun = piv;
      }
      V.parts.wheels = ['left_front', 'right_front', 'left_back', 'right_back'].map(n => named(new RegExp(n + '_tire'))).filter(a => a.length).map(pivotAt);
    } else if (sp.id === 'jeep') {
      inner.traverse(o => { if (o.isBone) V.parts.bones[o.name] = { b: o, q: o.quaternion.clone() }; });
    }
  });
  return V;
}
// The vehicle's orientation (V.q) from its yaw and its up vector (the ground's normal, or its attitude in the air)
const _F = new THREE.Vector3(), _X = new THREE.Vector3(), _m4 = new THREE.Matrix4(), UPV = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);
function orient(V) {
  _F.set(Math.sin(V.yaw), 0, Math.cos(V.yaw)); _F.addScaledVector(V.up, -_F.dot(V.up)).normalize();
  _X.crossVectors(V.up, _F); V.q.setFromRotationMatrix(_m4.makeBasis(_X, V.up, _F));
}
const toWorld = (V, a, out) => out.set(a[0], a[1], a[2]).applyQuaternion(V.q).add(V.pos);
// The vehicle's transform this render frame (a: 0..1 between the last two ticks; 1: the latest tick)
function vehMatrix(V, a, out) { _v2.lerpVectors(V.prev, V.pos, a); if (V.sOff) _v2.add(V.sOff); _q.slerpQuaternions(V.prevQ, V.q, a); return out.compose(_v2, _q, ONE); }
const seatWorld = (V, s, out) => toWorld(V, V.def.seats[s].at, out);
function enterNearest() {
  let best = null, bd = 3.4 * 3.4;
  for (const V of W.vehicles) {
    if (V.dead) continue;
    V.def.seats.forEach((st, s) => {
      if (V.seats[s]) return;
      seatWorld(V, s, _v); const d = (FT.pos.x - _v.x) ** 2 + (FT.pos.z - _v.z) ** 2;
      if (d < bd && Math.abs(FT.pos.y - V.pos.y) < 2.5) { bd = d; best = [V, s]; }
    });
  }
  if (!best) return;
  const [V, s] = best;
  V.seats[s] = ACTIVE; FT.seatV = V.i; FT.seat = s; FT.move = null; FT.blocking = false; FT.kbN = 0; FT.bow = 0;
  setState('ride'); FT.rideClip = 'idle';
  if (V.def.seats[s].arm) { FT.wpnPrev = FT.wpn; FT.wpn = 1; }   // the passenger seat: their own ranged weapon out
  if (V.def.seats[s].drive) V.lastDriver = ACTIVE.slot;
  if (ACTIVE === LOCAL) say(V.def.name + (V.def.seats[s].drive ? (V.def.seats[s].gun ? ': drive + gun' : ': driving') : V.def.seats[s].gun ? ': gunner' : ': passenger'));
  sfxAt('hVehHit', V.pos, 0.35, 1.3);
}
function freeSeat() { const V = W.vehicles[FT.seatV]; if (FT.wpnPrev != null) { FT.wpn = FT.wpnPrev; FT.wpnPrev = null; } if (V && V.seats[FT.seat] === ACTIVE) { V.seats[FT.seat] = null; if (V.def.seats[FT.seat].drive) V.ctl = null; if (V.def.seats[FT.seat].gun) { V.fire = false; V.alt = false; } } FT.seatV = null; FT.seat = null; }
export function leaveSeat(place) {
  const V = W.vehicles[FT.seatV];
  freeSeat();
  if (V && place) {   // step off to the side (the driver's side first), keeping some of the speed
    const side = (V.def.seats[0].at[0] >= 0 ? 1 : -1), c = Math.cos(V.yaw), n = Math.sin(V.yaw);
    FT.pos.copy(V.pos);
    for (const sd of [side, -side]) {
      const x = V.pos.x + c * sd * (V.def.hw + 1), z = V.pos.z - n * sd * (V.def.hw + 1), g = groundAt(x, z, V.pos.y + 2.5, V.pos.y - 4);
      if (g) { FT.pos.set(x, g.y + 0.05, z); break; }
    }
    FT.vel.set(V.vel.x * 0.6, 0.05, V.vel.z * 0.6); FT.prev.copy(FT.pos);
  }
  FT.grounded = false; setState('air'); FT.airAnim = 'fall'; FT.airF = 99;
}
// The ride state (arena.js calls this from its state machine): sit in the seat, drive or aim the gun
export function rideLogic() {
  const V = W.vehicles[FT.seatV];
  if (!W.on || !V || V.dead || V.seats[FT.seat] !== ACTIVE) { FT.seatV = null; leaveSeat(false); return; }
  const st = V.def.seats[FT.seat];
  const a = st.at; toWorld(V, st.pose === 'gun' ? a : [a[0], a[1] - 0.55, a[2]], FT.pos);   // (the feet, roughly, for hits and the camera)
  FT.vel.copy(V.vel); FT.grounded = true; FT.kbN = 0; FT.blocking = false; FT.stun = 0;
  FT.yaw = st.gun && !st.drive || st.arm ? IN.ay : V.yaw;
  if (st.drive) { V.ctl = { sx: IN.sx || 0, sz: IN.sz || 0, brake: held('jump') }; V.lastDriver = ACTIVE.slot; }   // W / S: throttle and reverse, A / D: steer (not turned by the camera)
  if (st.gun) { V.aimY = IN.ay; V.aimP = IN.ap || 0; V.tp = IN.tp; V.fire = held('atk'); V.alt = held('block'); V.gunner = ACTIVE.slot; }
  BUF.atk = 0; BUF.smash = 0;
}
// ---------- riders' poses ----------
// Every tick after the fighter is posed (arena.js arenaHoldGun): the body goes into its seat in the vehicle's frame
// (turned to the aim for the gunner, and within reason for an armed passenger), then the limbs reach for the vehicle
// by two-bone IK: seated legs bent at the knee with the feet down in the footwell (astride on the Mongoose), the
// driver's hands on the wheel as it turns with the steering, the Mongoose rider's on the bars, the gunner's on the
// turret's handles. The body's place in the vehicle is kept (ACTIVE.rideM) so every render frame puts it back on the
// interpolated vehicle (renderRider) and the posed limbs stay exactly where they reached.
// Seat poses (the procedural pose set: lean forward +, thighs lLf / lRf forward +, knees lLk / lRk bent +, arms aLf / aRf
// raised forward +, elbows aLe / aRe bent +, aLo / aRo out to the side)
let SEAT_LOOKS, _look;   // built on first use: poses.js imports in a cycle with this module
const seatLooks = () => SEAT_LOOKS || (_look = pose({}), SEAT_LOOKS = {
  drive: pose({ lean: 0.08, hP: -0.05, lLf: 1.5, lRf: 1.5, lLk: 1.45, lRk: 1.45, lLo: 0.14, lRo: 0.14, aLf: 1.0, aRf: 1.0, aLe: 0.55, aRe: 0.55, aLo: 0.2, aRo: 0.2 }),
  recline: pose({ lean: -0.45, hP: -0.35, lLf: 1.15, lRf: 1.15, lLk: 0.55, lRk: 0.55, lLo: 0.18, lRo: 0.18, aLf: 1.1, aRf: 1.1, aLe: 0.45, aRe: 0.45, aLo: 0.2, aRo: 0.2 }),
  sit: pose({ lean: 0.05, lLf: 1.5, lRf: 1.5, lLk: 1.5, lRk: 1.5, lLo: 0.12, lRo: 0.12, aLf: 0.55, aRf: 0.55, aLe: 1.0, aRe: 1.0, aLo: 0.15, aRo: 0.15 }),
  straddle: pose({ lean: 0.4, hP: -0.35, lLf: 1.25, lRf: 1.25, lLk: 1.8, lRk: 1.8, lLo: 0.45, lRo: 0.45, aLf: 1.25, aRf: 1.25, aLe: 0.35, aRe: 0.35, aLo: 0.12, aRo: 0.12 }),
  gun: pose({ y: -0.04, lean: 0.18, hP: -0.12, lLf: 0.35, lLk: 0.35, lRf: -0.2, lRk: 0.3, lLo: 0.12, lRo: 0.12, aLf: 1.35, aRf: 1.35, aLe: 0.55, aRe: 0.55, aLo: 0.1, aRo: 0.1 }),
});
function seatLook(V, st) {   // the seat's pose, alive: breathing, leaning into turns, braced in the air, the turret's pitch and kick
  seatLooks(); const P = Object.assign(_look, SEAT_LOOKS[st.look || st.pose] || SEAT_LOOKS.sit), t = W.tick;
  P.lean += Math.sin(t * 0.06) * 0.012; P.hP += Math.sin(t * 0.06 + 1) * 0.01;
  if (!V.grounded) { P.lean -= 0.08; P.aLe += 0.15; P.aRe += 0.15; }
  if (st.drive) { P.tY = -V.steer * 0.16; P.roll = V.steer * 0.06; P.hP -= Math.abs(V.steer) * 0.04; }
  if (st.pose === 'gun') {
    const gp = Math.max(-0.35, Math.min(0.9, V.aimP));
    P.lean -= gp * 0.45; P.hP -= gp * 0.35; P.aLf += gp * 0.4; P.aRf += gp * 0.4;
    if (V.fire && V.spin > 0.55) P.lean -= 0.05 * Math.random();
  }
  return P;
}
export const rideArmed = () => FT.state === 'ride' && FT.seatV != null && !!(W.vehicles[FT.seatV] && W.vehicles[FT.seatV].def.seats[FT.seat].arm);
const _seatP = new THREE.Vector3(), _vm = new THREE.Matrix4(), _sq = new THREE.Quaternion(), _tg = new THREE.Vector3(), _pl = new THREE.Vector3(), _ax = new THREE.Vector3();
const _U = new THREE.Vector3(), _Fw = new THREE.Vector3(), _Xl = new THREE.Vector3(), _ge = new THREE.Euler(0, 0, 0, 'YXZ');
export function ridePose() {
  const V = FT.seatV != null ? W.vehicles[FT.seatV] : null, G = S.GLB;
  if (FT.state !== 'ride' || !V || !G.ready || !G.legs || !G.arms || !G.hipBone) {
    if (ACTIVE.rideM) { ACTIVE.rideM = null; fRoot.rotation.set(0, FT.yaw, 0); fRoot.updateMatrixWorld(true); }   // out of the seat: upright again
    return;
  }
  const st = V.def.seats[FT.seat], pose = st.pose || 'sit', k = (CHARS[S.charId].height || 1.72) / 1.8;
  let yo = 0;
  if (pose === 'gun') yo = wrap(V.aimY - V.yaw);
  else if (st.arm) yo = Math.max(-0.9, Math.min(0.9, wrap((IN.ay ?? V.yaw) - V.yaw)));
  _sq.setFromAxisAngle(UPV, yo).premultiply(V.q);
  toWorld(V, st.at, _seatP);
  fRoot.position.copy(_seatP); fRoot.quaternion.copy(_sq); fRoot.updateMatrixWorld(true);
  _U.set(0, 1, 0).applyQuaternion(V.q); _Fw.set(0, 0, 1).applyQuaternion(V.q); _Xl.set(1, 0, 0).applyQuaternion(V.q);
  if (!st.arm) {   // its own seat pose, procedural, from the bind pose (none of the idle clip under it)
    for (const an of G.an || []) { an.b.quaternion.copy(an.rq); an.b.position.copy(an.rp); }
    G.fist = 1; applyGlbPose(seatLook(V, st)); fRoot.updateMatrixWorld(true);
  }
  if (pose !== 'gun') {   // seated: the hips onto the seat point
    G.hipBone.getWorldPosition(_tg); fRoot.position.add(_v.subVectors(_seatP, _tg)); fRoot.updateMatrixWorld(true);
  }
  if (st.arm) G.legs.forEach((l, i) => {   // the armed passenger's upper body plays the weapon hold: the legs are bent into the seat by IK
    const sd = i === 0 ? 1 : -1, h = l.h.getWorldPosition(_v), l1 = h.distanceTo(l.k.getWorldPosition(_v2)), l2 = _v2.distanceTo(l.a.getWorldPosition(_v3)), L = st.legs || [0.7, 0.75];
    _tg.copy(h).addScaledVector(_Fw, l1 * 0.95 + l2 * L[0] - l2 * 0.35).addScaledVector(_U, -l2 * L[1]).addScaledVector(_Xl, sd * 0.05 * k);
    armIK(l, _tg, _pl.copy(_Fw).addScaledVector(_U, 0.8).addScaledVector(_Xl, sd * 0.15));
  });
  const hands = [];
  if (st.wheel) {   // both hands on the rim, a quarter turn apart, turning with the steering
    toWorld(V, st.wheel.c, _a);
    _ax.copy(_Fw).multiplyScalar(-0.75).addScaledVector(_U, 0.66).normalize();   // the column, tipped back toward the driver
    for (const sd of [1, -1]) hands.push(_Xl.clone().multiplyScalar(sd * st.wheel.r).applyAxisAngle(_ax, -V.steer * 1.4).add(_a));
  } else if (st.bars) for (const b of st.bars) hands.push(toWorld(V, b, new THREE.Vector3()));
  else if (st.grips && V.parts && V.parts.gun) {
    const gy = wrap(V.aimY - V.yaw), gp = Math.max(-0.35, Math.min(0.9, V.aimP)), kick = V.fire && V.spin > 0.55 ? 0.03 * Math.random() : 0;
    _ge.set(-gp, gy, 0);
    for (const g of st.grips) { _v3.set(g[0], g[1], g[2] - kick).applyEuler(_ge).add(V.parts.gun.position); hands.push(toWorld(V, _v3.toArray(), new THREE.Vector3())); }
  }
  if (hands.length === 2) G.arms.forEach((arm, i) => {
    _pl.copy(_U).multiplyScalar(-1).addScaledVector(_Xl, (i === 0 ? 1 : -1) * 0.6).addScaledVector(_Fw, -0.2);   // elbows down and out
    armIK(arm, hands[i], _pl);
  });
  if (!ACTIVE.rideM) ACTIVE.rideM = new THREE.Matrix4();
  ACTIVE.rideM.copy(vehMatrix(V, 1, _vm).invert()).multiply(fRoot.matrixWorld);
}
// Each render frame (arena.js arenaRenderWeapon): the rider on the vehicle as drawn
export function renderRider() {
  const V = FT.state === 'ride' && FT.seatV != null ? W.vehicles[FT.seatV] : null;
  if (!V || !ACTIVE.rideM) return;
  vehMatrix(V, Math.max(0, Math.min(1, S.facc / SIM)), _vm).multiply(ACTIVE.rideM).decompose(fRoot.position, fRoot.quaternion, _v);
}
// Fighters walk round vehicles, not through them
function pushOut(V) {
  if (V.dead) return;
  const dx = FT.pos.x - V.pos.x, dz = FT.pos.z - V.pos.z, c = Math.cos(V.yaw), n = Math.sin(V.yaw);
  const lx = dx * c - dz * n, lz = dx * n + dz * c, dy = FT.pos.y - V.pos.y;
  const ex = V.def.hw + 0.35 - Math.abs(lx), ez = V.def.hl + 0.35 - Math.abs(lz);
  if (ex <= 0 || ez <= 0 || dy < -0.6 || dy > V.def.top) return;
  let px = 0, pz = 0;
  if (ex < ez) px = Math.sign(lx || 1) * ex; else pz = Math.sign(lz || 1) * ez;
  FT.pos.x += px * c + pz * n; FT.pos.z += -px * n + pz * c;
}
// Driving: the body rests on a plane fitted through the ground under its four wheels; the velocity is kept along that
// plane, so gravity pulls it down slopes (and the tyres let go on very steep ones), climbing a ramp carries it off the
// top, and in the air it keeps turning the way it was turning as it left the ground.
const _P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], _ok = [false, false, false, false];
const _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _u0 = new THREE.Vector3();
function groundPlane(V) {   // fills _n (the normal) and returns the plane's height under V.pos, or null
  const D = V.def, hw = D.hw * 0.85, hl = D.hl * 0.72, C = [[hw, hl], [-hw, hl], [hw, -hl], [-hw, -hl]];   // FL FR BL BR
  let k = 0;
  for (let i = 0; i < 4; i++) {
    toWorld(V, [C[i][0], 0, C[i][1]], _a);
    const g = groundAt(_a.x, _a.z, _a.y + 1.3, _a.y - 1.6);
    _ok[i] = !!g; if (g) { _P[i].set(_a.x, g.y, _a.z); k++; }
  }
  if (!k) return null;
  if (k === 4) { _a.subVectors(_P[0], _P[3]); _b.subVectors(_P[1], _P[2]); _n.crossVectors(_a, _b); }
  else if (k === 3) { const q = [0, 1, 2, 3].filter(i => _ok[i]); _a.subVectors(_P[q[1]], _P[q[0]]); _b.subVectors(_P[q[2]], _P[q[0]]); _n.crossVectors(_a, _b); }
  else _n.copy(V.up);
  if (_n.y < 0) _n.negate();
  _n.normalize(); if (_n.y < 0.3) _n.copy(V.up);
  _c.set(0, 0, 0); for (let i = 0; i < 4; i++) if (_ok[i]) _c.add(_P[i]); _c.divideScalar(k);
  if (k < 3) return Math.max(...[0, 1, 2, 3].filter(i => _ok[i]).map(i => _P[i].y));
  return _c.y - (_n.x * (V.pos.x - _c.x) + _n.z * (V.pos.z - _c.z)) / _n.y;
}
function vehicleTick(V) {
  V.prev.copy(V.pos); V.prevYaw = V.yaw; V.prevQ.copy(V.q);
  if (V.dead) { if (--V.dead === 0) respawnVehicle(V); return; }
  const D = V.def, c = V.ctl, driven = V.seats.some((s, i) => s && D.seats[i].drive);
  if (!driven) V.ctl = null;
  let thr = 0, steer = 0;
  if (c) {   // W / S throttle and reverse, A / D steer, whichever way the camera looks
    thr = Math.max(-1, Math.min(1, -c.sz)); steer = Math.max(-1, Math.min(1, c.sx));
    if (Math.abs(thr) < 0.15) thr = 0; if (Math.abs(steer) < 0.15) steer = 0;
  }
  V.steer += (steer - V.steer) * 0.25;
  const U = V.up;
  const dirs = () => { _F.set(Math.sin(V.yaw), 0, Math.cos(V.yaw)); _F.addScaledVector(U, -_F.dot(U)).normalize(); _X.crossVectors(U, _F); };
  dirs();
  let fwd = V.vel.dot(_F);
  if (V.grounded) {
    let lat = V.vel.dot(_X); const nrm = V.vel.dot(U);
    if (thr) fwd += thr * D.acc * (thr > 0 && fwd < -0.02 || thr < 0 && fwd > 0.02 ? 2.2 : thr < 0 ? 0.8 : 1);
    else fwd *= 0.985;
    if (c && c.brake) fwd *= 0.93;
    fwd = Math.max(-D.max * 0.45, Math.min(D.max, fwd));
    lat *= U.y > 0.8 ? D.grip : D.grip + (1 - D.grip) * Math.min(1, (0.8 - U.y) / 0.2);   // steep ground: the tyres let go and it slides
    V.yaw -= V.steer * D.turn * Math.min(1, Math.abs(fwd) / 0.12) * Math.sign(fwd || 1);
    dirs();
    V.vel.copy(_F).multiplyScalar(fwd).addScaledVector(_X, lat).addScaledVector(U, nrm);
  }
  V.vel.y -= VGRAV;
  V.pos.add(V.vel);
  orient(V);
  const gy = groundPlane(V);
  if (gy != null && V.pos.y <= gy + (V.grounded ? 0.2 : 0.04)) {
    const vn = V.vel.dot(_n);
    if (!V.grounded && vn < -0.3) { sfxAt('hVehHit', V.pos, 0.6); damageVehicle(V, (-vn - 0.3) * 120, null); }
    V.pos.y = gy; if (vn < 0) V.vel.addScaledVector(_n, -vn);   // the part going into the ground is stopped: the rest runs along it
    V.grounded = true;
    _u0.copy(U); U.lerp(_n, 0.3).normalize(); V.upVel.subVectors(U, _u0);
  } else {   // in the air: keep turning as it was, slowly; righted if it tips past ~60 degrees
    V.grounded = false;
    U.add(V.upVel).normalize(); V.upVel.multiplyScalar(0.97);
    U.lerp(UPV, U.y < 0.5 ? 0.06 : 0.004).normalize();
  }
  orient(V);
  const nfx = Math.sin(V.yaw), nfz = Math.cos(V.yaw), nlx = Math.cos(V.yaw), nlz = -Math.sin(V.yaw);
  // walls: spheres along the body
  for (const k of [-0.65, 0, 0.65]) {
    _v.set(V.pos.x + nfx * D.hl * k, V.pos.y + 0.9, V.pos.z + nfz * D.hl * k);
    sphereVsWorld(_v, D.hw, (nx, ny, nz, pen) => {
      if (ny > 0.55) return;
      if (ny < -0.55) { V.pos.y -= pen; if (V.vel.y > 0) V.vel.y = 0; return; }
      const hl = Math.hypot(nx, nz); if (hl < 1e-4) return;
      const hx = nx / hl, hz = nz / hl, vn = V.vel.x * hx + V.vel.z * hz;
      V.pos.x += hx * pen; V.pos.z += hz * pen; _v.x += hx * pen; _v.z += hz * pen;
      if (vn < 0) { V.vel.x -= vn * hx * 1.3; V.vel.z -= vn * hz * 1.3; if (vn < -0.22 && V.bumpT !== W.tick) { V.bumpT = W.tick; sfxAt(vn < -0.38 ? 'hVehHitHard' : 'hVehHit', V.pos, 0.7); damageVehicle(V, (-vn - 0.22) * 160, null); } }
    });
  }
  if (V.pos.y < ARENA.killY) { destroyVehicle(V, null); return; }
  fwd = V.vel.dot(_F);
  V.wheel += fwd / D.wheelR;
  // running people over
  const sp = Math.hypot(V.vel.x, V.vel.z);
  for (const [k, t] of V.hitCD) if (t < W.tick) V.hitCD.delete(k);
  if (sp > 0.12) {
    for (const C of FIGHTERS) {
      if (C.ft.dead || C.ft.dying || C.ft.state === 'ride' || V.hitCD.has(C)) continue;
      const dx = C.pos.x - V.pos.x, dz = C.pos.z - V.pos.z, ax = dx * nlx + dz * nlz, az = dx * nfx + dz * nfz, dy = C.pos.y - V.pos.y;
      if (Math.abs(ax) > D.hw + 0.45 || Math.abs(az) > D.hl + 0.45 || dy < -1 || dy > D.top + 0.4) continue;
      V.hitCD.set(C, W.tick + 30);
      const A = bySlot(V.lastDriver) || C, l = sp || 1, hit = { dmg: Math.round((6 + sp * 55) * 10) / 10, bkb: 30 + sp * 110, kbg: 70, a: 35, el: 'normal', dir: [V.vel.x / l, V.vel.z / l], g: 98 };
      if (A !== C) withFighter(A, () => gearHit(C, { pos: C.pos }, hit)); else withFighter(C, () => arenaDamage(hit.dmg, null));
      sfxAt('hVehHitHard', C.pos, 0.8);
    }
    for (const N of W.npcs) {
      if (!N.alive) continue;
      const dx = N.pos.x - V.pos.x, dz = N.pos.z - V.pos.z;
      if (Math.abs(dx * nlx + dz * nlz) < D.hw + 0.4 && Math.abs(dx * nfx + dz * nfz) < D.hl + 0.4 && Math.abs(N.pos.y - V.pos.y) < 2) {
        const R = killNpc(N, _v.copy(V.vel).normalize().setY(0.5), sp * 90); if (R) ragPush(R, _v.copy(V.vel).setY(Math.max(0, V.vel.y) + sp * 0.3), 1.1);
      }
    }
    if (sp > 0.05 && !isQuiet()) for (const R of RAGS) {   // bodies on the ground: knocked along (and, fast, torn apart)
      if (R.hitT > W.tick) continue;
      ragHips(R, _v); const dx = _v.x - V.pos.x, dz = _v.z - V.pos.z;
      if (Math.abs(dx * nlx + dz * nlz) < D.hw + 0.3 && Math.abs(dx * nfx + dz * nfz) < D.hl + 0.3 && Math.abs(_v.y - V.pos.y - 0.5) < 1.5) {
        R.hitT = W.tick + 15; ragPush(R, _v.copy(V.vel).setY(Math.max(0, V.vel.y) + sp * 0.3), 1.1);
        if (sp > 0.2 && R.parts) ragHurt(R, 'torso', sp * 60, null);
      }
    }
    if (sp > 0.2) npcAlarm(V.pos, 9);
  }
  if (sp > 0.03) for (const B of W.props) {   // props in the way: knocked aside, harder the faster
    if (B.dead || B.hitT > W.tick) continue;
    const dx = B.pos.x - V.pos.x, dz = B.pos.z - V.pos.z;
    if (Math.abs(dx * nlx + dz * nlz) > D.hw + B.r || Math.abs(dx * nfx + dz * nfz) > D.hl + B.r || Math.abs(B.pos.y - V.pos.y - 0.6) > 1.6) continue;
    B.hitT = W.tick + 15; kickProp(B, V.vel.x * 1.4, 0.04 + sp * 0.5, V.vel.z * 1.4, sp > 0.2 ? sp * 60 : 0, V.lastDriver);
    V.vel.multiplyScalar(1 - 0.08 * 30 / B.mass);
  }
  // abandoned far from home: back to its spawn after a while
  if (!ARENA.vehStay && !V.seats.some(Boolean) && V.pos.distanceTo(V.sp.at) > 25) { if (++V.idle > 2700) respawnVehicle(V); } else V.idle = 0;
  vehicleGun(V);
}
function vehiclesBump() {
  const L = W.vehicles.filter(V => !V.dead);
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const A = L[i], B = L[j], r = (A.def.hl + B.def.hl) * 0.6, d = _v.subVectors(B.pos, A.pos); d.y = 0; const l = d.length();
    if (l > r || l < 1e-4 || Math.abs(A.pos.y - B.pos.y) > 1.6) continue;
    d.divideScalar(l); const push = (r - l) / 2;
    A.pos.addScaledVector(d, -push); B.pos.addScaledVector(d, push);
    const rv = (B.vel.x - A.vel.x) * d.x + (B.vel.z - A.vel.z) * d.z;
    if (rv < 0) { A.vel.addScaledVector(d, rv * 0.6); B.vel.addScaledVector(d, -rv * 0.6); if (rv < -0.15) sfxAt('hVehHitHard', A.pos, 0.7); }
  }
}
// The gun seat's weapon: aimed with the gunner's crosshair
const _mz = new THREE.Vector3(), _ad = new THREE.Vector3();
function muzzle(V, out) {
  return toWorld(V, V.id === 'jeep' ? [-0.4, 1.1, 1.3] : [0, 2.15, -1.0], out);   // the Jeep's gun is on its right
}
function vehicleGun(V) {
  const gs = V.def.seats.findIndex(s => s.gun); if (gs < 0) return;
  const C = V.seats[gs], GN = GUNS_V[V.def.seats[gs].gun];
  if (V.gunCD > 0) V.gunCD--;
  if (!C) { V.fire = V.alt = false; V.spin = Math.max(0, V.spin - 0.02); V.charge = 0; return; }
  muzzle(V, _mz);
  const aimDir = () => {
    if (V.tp && (V.tp[0] || V.tp[2])) _ad.set(V.tp[0] - _mz.x, V.tp[1] - _mz.y, V.tp[2] - _mz.z).normalize();
    else _ad.set(Math.cos(V.aimP) * Math.sin(V.aimY), Math.sin(V.aimP), Math.cos(V.aimP) * Math.cos(V.aimY));
    _mz.addScaledVector(_ad, 0.9); return _ad;
  };
  if (V.def.seats[gs].gun === 'chaingun') {
    V.spin = V.fire ? Math.min(1, V.spin + 0.04) : Math.max(0, V.spin - 0.03);
    if (V.fire && V.spin > 0.55 && V.gunCD <= 0) {
      V.gunCD = GN.cd; const d = aimDir();
      vShot(V, C, _mz, d, GN, GN.dmg, GN.hit);
      if (W.tick - (V.sndT || -99) > 36) { V.sndT = W.tick; sfxAt('hChaingun', _mz, 0.55); }
    }
    if (!V.fire && V.sndT && W.tick - V.sndT < 40 && V.spin > 0.5 && !V.endT) { V.endT = 1; sfxAt('hChaingunEnd', _mz, 0.45); }
    if (V.fire) V.endT = 0;
  } else {   // the tau cannon: click fires, right click holds a charge, letting go fires it
    if (V.alt) { V.charge = Math.min(GN.chargeMax, V.charge + 1); if (V.charge % 20 === 1) sfxAt('hGaussCharge', _mz, 0.45, 0.8 + V.charge / 60); }
    else if (V.charge > 0) {
      const k = V.charge / GN.chargeMax, d = aimDir(); V.charge = 0; V.gunCD = GN.cd * 2;
      vShot(V, C, _mz, d, { ...GN, spread: 0 }, 8 + 30 * k, { bkb: 30 + 60 * k, kbg: 70 + 50 * k, a: 30 }, 2);
      sfxAt('hGauss', _mz, 0.9, 0.8);
    } else if (V.fire && V.gunCD <= 0) { V.gunCD = GN.cd; vShot(V, C, _mz, aimDir(), GN, GN.dmg, GN.hit); }
  }
}
function vShot(V, C, o, d, GN, dmg, hitK, thick = 1) {
  const sx = (srnd() - 0.5) * 2 * GN.spread, sy = (srnd() - 0.5) * 2 * GN.spread, rx = -d.z, rz = d.x;
  const dir = _v3.set(d.x + rx * sx, d.y + sy, d.z + rz * sx).normalize();
  const h = castShot(o, dir, 140, V);
  if (h.T) { const l = Math.hypot(dir.x, dir.z) || 1; withFighter(C, () => gearHit(h.T, { pos: h.at }, { dmg: Math.round(dmg * 10) / 10, ...hitK, el: 'normal', dir: [dir.x / l, dir.z / l], g: 96 })); }
  else if (h.npc) killNpc(h.npc, dir, dmg * 2, { o, d: dir });
  else if (h.rag) ragHurt(h.rag, h.part, dmg * 2, dir);
  else if (h.veh) damageVehicle(h.veh, dmg * 2.5, C.slot, dir);
  else if (h.prop) kickProp(h.prop, dir.x * 0.08, 0.02, dir.z * 0.08, dmg, C.slot);
  for (let i = 0; i < thick; i++) tracer(o, h.at, GN.tracer);
  if (GN.snd && GN.snd !== 'hChaingun' && thick === 1) sfxAt(GN.snd, o, 0.55);
  npcAlarm(o, 25);
  if (!isQuiet()) for (let i = 0; i < 3; i++) emit(h.at, _v.set(rnd() - 0.5, rnd(), rnd() - 0.5).multiplyScalar(4), matSpark, 0.2, 0.3, 0.3);
}
// A ray against the map, the fighters (not the vehicle's own riders), the citizens and the other vehicles
const _hit = { at: new THREE.Vector3(), T: null, npc: null, veh: null, prop: null };
export function castShot(o, d, max, skipV) {
  ray.set(o, d); ray.far = max;
  const w = ray.intersectObjects(mapColliders(), false)[0];
  let best = w ? w.distance : max; _hit.T = _hit.npc = _hit.veh = _hit.prop = _hit.rag = null;
  for (const C of FIGHTERS) {
    if (C.ft.dead || C.ft.dying || skipV && skipV.seats.includes(C)) continue;
    const t = rayHits(C, o, d, best); if (t < best) { best = t; _hit.T = C; }
  }
  for (const N of W.npcs) if (N.alive) { const t = capsuleRay(N.pos, 0.45, 1.8, o, d, best); if (t < best) { best = t; _hit.T = null; _hit.npc = N; } }
  for (const V of W.vehicles) if (V !== skipV && !V.dead) { const t = vehicleRay(V, o, d, best); if (t < best) { best = t; _hit.T = _hit.npc = null; _hit.veh = V; } }
  for (const B of W.props) if (!B.dead) { const t = propRay(B, o, d, best); if (t < best) { best = t; _hit.T = _hit.npc = _hit.veh = null; _hit.prop = B; } }
  if (ragSim()) { const t = ragRay(o, d, best); if (t < best) { best = t; _hit.T = _hit.npc = _hit.veh = _hit.prop = null; _hit.rag = RHIT.R; _hit.part = RHIT.part; } }
  _hit.at.copy(o).addScaledVector(d, best); return _hit;
}
function vehicleRay(V, o, d, max) {   // the body as a sphere round its middle
  const r = V.def.hl * 0.75, cx = V.pos.x - o.x, cy = V.pos.y + 0.9 - o.y, cz = V.pos.z - o.z, t = cx * d.x + cy * d.y + cz * d.z;
  if (t < 0) return Infinity;
  const q = cx * cx + cy * cy + cz * cz - t * t; if (q > r * r) return Infinity;
  const te = t - Math.sqrt(r * r - q); return te < max ? Math.max(0, te) : Infinity;
}
export function damageVehicle(V, dmg, from, dir) {
  if (V.dead || !(dmg > 0)) return;
  V.hp -= dmg; if (dir) V.vel.addScaledVector(dir, Math.min(0.25, dmg * 0.0015));
  if (from != null) V.lastHit = from;
  if (V.hp <= 0) destroyVehicle(V, from ?? V.lastHit);
}
function destroyVehicle(V, from) {
  const at = V.pos.clone().setY(V.pos.y + 1);
  V.seats.forEach((C, s) => { if (C) withFighter(C, () => { leaveSeat(true); FT.vel.y = 0.35; }); });
  V.dead = ARENA.vehRespawn || 1200; V.root.visible = false; V.seats.fill(null);   // (the Test Range: 3 s)
  explode(at, from ?? -1, 8, 30);
}
function respawnVehicle(V) {
  V.seats.forEach((C, s) => { if (C) withFighter(C, () => leaveSeat(true)); });
  V.seats.fill(null); V.dead = 0; V.hp = V.def.hp; V.pos.copy(V.sp.at); V.prev.copy(V.pos); V.vel.set(0, 0, 0); V.yaw = V.prevYaw = V.sp.yaw; V.up.set(0, 1, 0); V.upVel.set(0, 0, 0); V.steer = 0; orient(V); V.prevQ.copy(V.q); V.idle = 0; V.root.visible = true;
}
export const vehicleOf = F => F && F.state === 'ride' && F.seatV != null ? W.vehicles[F.seatV] : null;

// ---------- physics props (HL2): oil drums, explosive drums, wooden crates ----------
// Values from the models' own HL2 data (.phy mass, prop_data): drums are Metal.Medium (unbreakable, mass 30); the red
// drum (mass 35) has 20 health, ignites at half health (then burns down and blows up), takes blasts by igniting
// rather than blowing up at once (explosive_resist: chain reactions go off one after another), and its blast does 120
// over 256 units (6.5 m); crates are Wooden.Medium (breakable, mass 30). A drum knocked hard enough topples and then
// rolls about its long axis; crates slide and spin. Everything ticks on plain state (no Math.random).
const PROP = {
  oildrum: { kind: 'drum', r: 0.37, h: 0.57, mass: 30, hp: Infinity },
  'oildrum-explosive': { kind: 'drum', r: 0.37, h: 0.57, mass: 35, hp: 20, boom: true },
  crate: { kind: 'crate', r: 0.51, h: 0.51, mass: 30, hp: 40 },
};
const BOOM_R = 256 * 0.0254, BOOM_DMG = 60, BURN = 3 / 60;   // (120 HL2 damage, on this game's health scale), fire damage per frame
const Yax = new THREE.Vector3(0, 1, 0), _up = new THREE.Vector3(), _pq = new THREE.Quaternion();
function makeProp(sp) {
  const D = PROP[sp.id], m = new THREE.Group(); G.add(m);
  model('models/arena/' + sp.id + '.glb', g => { const o = g.scene.clone(); shadows(o); o.traverse(c => { if (c.isMesh) { c.receiveShadow = true; [].concat(c.material).forEach(brighten); } }); if (D.kind === 'drum') o.position.y = -D.h; m.add(o); });
  const B = { sp, id: sp.id, D, kind: D.kind, r: D.r, mass: D.mass, m, pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), q: new THREE.Quaternion(), prevQ: new THREE.Quaternion(),
    ext: () => D.kind === 'drum' ? D.h * Math.cos(B.tilt) + D.r * Math.sin(B.tilt) : D.h };
  resetProp(B); return B;
}
function resetProp(B) {
  B.pos.copy(B.sp.at); B.pos.y += B.D.h; B.prev.copy(B.pos); B.vel.set(0, 0, 0);
  B.yaw = B.sp.ry || 0; B.yawV = 0; B.tilt = 0; B.tiltV = 0; B.tdx = 0; B.tdz = 1; B.roll = 0;
  B.hp = B.D.hp; B.burn = 0; B.by = null; B.hitT = 0; B.dead = false; B.deadT = 0;
  propQ(B); B.prevQ.copy(B.q);
}
function propQ(B) {   // orientation: the long axis tipped toward (tdx, tdz) by tilt, turned about itself by yaw (+ roll)
  const s = Math.sin(B.tilt);
  _up.set(B.tdx * s, Math.cos(B.tilt), B.tdz * s);
  B.q.setFromUnitVectors(Yax, _up).multiply(_pq.setFromAxisAngle(Yax, B.yaw + B.roll));
}
// A push (m/frame, scaled by mass) and damage. blast: an explosion's (the red drum ignites instead of going off)
export function kickProp(B, vx, vy, vz, dmg = 0, from = null, blast = false) {
  if (B.dead) return;
  const k = 30 / B.mass; B.vel.x += vx * k; B.vel.y += vy * k; B.vel.z += vz * k;
  if (from != null && from >= 0) B.by = from;
  const hs = Math.hypot(vx, vz) * k;
  if (B.kind === 'drum' && B.tilt === 0 && B.tiltV === 0 && hs > 0.09) { B.tdx = vx / Math.hypot(vx, vz); B.tdz = vz / Math.hypot(vx, vz); B.tiltV = 0.03 + hs * 0.2; }   // tips over the way it was pushed
  if (B.kind === 'crate') B.yawV += (hs * 0.6) * (((W.tick + B.sp.at.x * 7) | 0) & 1 ? 1 : -1);
  if (hs > 0.05) sfxAt('hVehHit', B.pos, Math.min(0.6, 0.15 + hs), B.kind === 'crate' ? 1.25 : 1.6);
  if (dmg > 0 && B.hp !== Infinity) {
    if (B.D.boom && blast) { if (!B.burn) { B.burn = 1; B.hp = Math.min(B.hp, B.D.hp / 2); } }
    else { B.hp -= dmg; if (B.D.boom && B.hp <= B.D.hp / 2) B.burn = 1; }   // ignites at half health
    if (B.hp <= 0) breakProp(B);
  }
}
const woodMat = new THREE.MeshLambertMaterial({ color: 0x8a6a44 });
function breakProp(B) {
  if (B.dead) return;
  B.dead = true; B.deadT = 1800;
  const at = B.pos.clone();
  if (B.D.boom) explode(at, B.by ?? -1, BOOM_R, BOOM_DMG);
  else { sfxAt('hVehHitHard', at, 0.6, 1.3); if (!isQuiet()) for (let i = 0; i < 26; i++) emit(at, _v.set(rnd() - 0.5, rnd() * 0.8, rnd() - 0.5).multiplyScalar(6), woodMat, 0.9, 0.22, 1); }
}
function propsTick() {
  const L = W.props;
  for (const B of L) {
    B.prev.copy(B.pos); B.prevQ.copy(B.q);
    if (B.dead) { if (--B.deadT <= 0 && !FIGHTERS.some(C => C.pos.distanceTo(B.sp.at) < 3)) resetProp(B); continue; }
    if (B.burn) { B.hp -= BURN; if (!isQuiet() && (W.tick & 1)) emit(_v.copy(B.pos).setY(B.pos.y + B.ext()), _v2.set(rnd() - 0.5, 2 + rnd() * 2, rnd() - 0.5), (W.tick & 2) ? flameMat : fireMat, 0.4, 0.4, -0.5); if (B.hp <= 0) { breakProp(B); continue; } }
    if (B.tiltV) { B.tilt += B.tiltV; B.tiltV += 0.01; if (B.tilt >= Math.PI / 2) { B.tilt = Math.PI / 2; B.tiltV = 0; sfxAt('hVehHit', B.pos, 0.35, 1.5); } }
    B.vel.y -= 0.016; B.pos.add(B.vel);
    const e = B.ext(), g = groundAt(B.pos.x, B.pos.z, B.pos.y + 0.8, B.pos.y - e - 1.5);
    if (g && B.pos.y - e <= g.y) {
      B.pos.y = g.y + e;
      if (B.vel.y < -0.12) { B.vel.y *= -0.3; sfxAt('hVehHit', B.pos, 0.3, 1.5); } else B.vel.y = 0;
      if (B.kind === 'drum' && B.tilt === Math.PI / 2) {   // lying: rolls across its axis, slides along it
        const al = B.vel.x * B.tdx + B.vel.z * B.tdz, px = B.vel.x - al * B.tdx, pz = B.vel.z - al * B.tdz;
        B.vel.x = al * 0.9 * B.tdx + px * 0.993; B.vel.z = al * 0.9 * B.tdz + pz * 0.993;
        B.roll += (B.vel.z * B.tdx - B.vel.x * B.tdz) / B.r;
      } else { B.vel.x *= 0.85; B.vel.z *= 0.85; }
      B.yawV *= 0.85;
    }
    B.yaw += B.yawV;
    _v.copy(B.pos);
    sphereVsWorld(_v, B.r, (nx, ny, nz, pen) => {
      if (ny > 0.55 || ny < -0.55) return;
      const hl = Math.hypot(nx, nz); if (hl < 1e-4) return;
      const hx = nx / hl, hz = nz / hl, vn = B.vel.x * hx + B.vel.z * hz;
      B.pos.x += hx * pen; B.pos.z += hz * pen; _v.x += hx * pen; _v.z += hz * pen;
      if (vn < 0) { B.vel.x -= vn * hx * 1.4; B.vel.z -= vn * hz * 1.4; if (vn < -0.15) sfxAt('hVehHit', B.pos, 0.4, 1.5); }
    });
    if (B.pos.y < ARENA.killY) { B.dead = true; B.deadT = 600; continue; }
    propQ(B);
  }
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {   // props push each other apart
    const A = L[i], B = L[j]; if (A.dead || B.dead) continue;
    const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z, r = A.r + B.r, d2 = dx * dx + dz * dz;
    if (d2 > r * r || d2 < 1e-8 || Math.abs(A.pos.y - B.pos.y) > A.ext() + B.ext()) continue;
    const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, push = (r - d) / 2;
    A.pos.x -= nx * push; A.pos.z -= nz * push; B.pos.x += nx * push; B.pos.z += nz * push;
    const rv = (B.vel.x - A.vel.x) * nx + (B.vel.z - A.vel.z) * nz;
    if (rv < 0) { A.vel.x += nx * rv * 0.5; A.vel.z += nz * rv * 0.5; B.vel.x -= nx * rv * 0.5; B.vel.z -= nz * rv * 0.5; }
  }
}
// The bound fighter walking into a prop: it gets shoved (running into an upright drum tips it), the fighter stops short
function propPush(B) {
  if (B.dead) return;
  const dx = B.pos.x - FT.pos.x, dz = B.pos.z - FT.pos.z, r = B.r + 0.38, d2 = dx * dx + dz * dz, e = B.ext();
  if (d2 > r * r || d2 < 1e-8 || FT.pos.y > B.pos.y + e - 0.1 || FT.pos.y + 1.6 < B.pos.y - e) return;
  const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, pen = r - d, into = FT.vel.x * nx + FT.vel.z * nz;
  FT.pos.x -= nx * pen * 0.6; FT.pos.z -= nz * pen * 0.6;
  B.pos.x += nx * pen * 0.4; B.pos.z += nz * pen * 0.4;
  if (into > 0) { const k = 30 / B.mass; B.vel.x += nx * into * 0.5 * k; B.vel.z += nz * into * 0.5 * k; if (B.kind === 'drum' && B.tilt === 0 && into > 0.22) kickProp(B, nx * into * 0.4, 0, nz * into * 0.4); }
}
function propRay(B, o, d, max) {   // a drum or crate as an upright capsule (a lying drum: a low one)
  const e = B.ext(); _v3.set(B.pos.x, B.pos.y - e, B.pos.z);
  return capsuleRay(_v3, B.kind === 'drum' && B.tilt > 0.8 ? B.D.h : B.r + 0.05, e * 2, o, d, max);
}

// ---------- citizens ----------
const NPC_N = 12, WALK = 2.032 / 60, RUN = 5.665 / 60;   // m/frame, from the animations' own movement (male_shared)
const CIT_MODELS = ['male01', 'male03', 'male04', 'male07', 'male09'].map(n => 'models/arena/citizen-' + n + '.glb');
let animClips = null;
function startNpcs() {
  if (!ARENA.npcNodes || !ARENA.npcNodes.length) return;
  model('models/arena/citizen-anims.glb', g => { animClips = g.animations; for (const N of W.npcs) dressNpc(N); });
  let s = 7919; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < NPC_N; i++) W.npcs.push(newNpc(i, R));
}
function newNpc(i, rnd) {   // (rnd: a fixed-seed generator, the same start on every machine)
  const node = (rnd() * ARENA.npcNodes.length) | 0;
  const N = { i, life: 0, pos: ARENA.npcNodes[node].clone(), prev: null, yaw: rnd() * 6.28, node, to: node, state: 'idle', t: 30 + (rnd() * 200 | 0), talkT: 120 + (rnd() * 900 | 0), alive: true, respawnT: 0, flee: null, m: null, mixer: null, acts: {}, cur: null, variant: i % CIT_MODELS.length };
  N.pos.x += (rnd() - 0.5) * 3; N.pos.z += (rnd() - 0.5) * 3; N.prev = N.pos.clone();
  dressNpc(N); return N;
}
function dressNpc(N) {
  if (N.m || !animClips) return;
  model(CIT_MODELS[N.variant], g => {
    if (N.m || !W.npcs.includes(N)) return;
    N.m = shadows(clone(g)); G.add(N.m); N.m.position.copy(N.pos); N.m.visible = N.alive;
    N.mixer = new THREE.AnimationMixer(N.m);
    for (const c of animClips) N.acts[c.name] = N.mixer.clipAction(c);
    play(N, N.state === 'walk' ? 'walk' : 'idle');
    N.mixer.setTime(Math.random() * 5);
  });
}
function play(N, name) {
  if (!N.mixer || N.cur === name) return;
  const a = N.acts[name]; if (!a) return;
  const old = N.cur && N.acts[N.cur];
  a.reset(); a.setLoop(name === 'fear' ? THREE.LoopOnce : THREE.LoopRepeat); a.clampWhenFinished = true; a.play();
  if (old) a.crossFadeFrom(old, 0.25, false);
  N.cur = name;
}
const linksOf = n => ARENA.npcLinks.filter(l => l[0] === n || l[1] === n).map(l => l[0] === n ? l[1] : l[0]);
function npcsTick() {
  for (const N of W.npcs) {
    N.prev.copy(N.pos);
    if (!N.alive) { if (--N.respawnT <= 0) reviveNpc(N); continue; }
    if (--N.talkT <= 0) { N.talkT = 500 + (srnd() * 900 | 0); if (N.state !== 'flee' && camera.position.distanceTo(N.pos) < 40) sfxAt('cTalk', N.pos, 0.7); }
    if (N.state === 'flee') {
      if (--N.t <= 0) { N.state = 'walk'; N.flee = null; N.to = N.node; }
      else if (N.pos.distanceTo(ARENA.npcNodes[N.to]) < 1) {   // keep running: the next node away from the danger
        N.node = N.to; let best = N.to, bd = -1;
        for (const k of linksOf(N.node)) { const d = ARENA.npcNodes[k].distanceTo(N.flee); if (d > bd) { bd = d; best = k; } }
        N.to = best;
      }
      moveNpc(N, RUN); play(N, 'panic'); continue;
    }
    if (N.state === 'fear') { if (--N.t <= 0) { N.state = 'flee'; N.t = 300 + (srnd() * 200 | 0); } continue; }
    if (N.state === 'idle') {
      if (--N.t <= 0) { const ls = linksOf(N.node); N.to = ls.length ? ls[(srnd() * ls.length) | 0] : N.node; N.state = 'walk'; }
      play(N, N.idleAnim || 'idle'); continue;
    }
    // walking along the graph, now and then stopping (to talk, to wave)
    if (N.pos.distanceTo(ARENA.npcNodes[N.to]) < 0.8) {
      N.node = N.to;
      if (srnd() < 0.45) { N.state = 'idle'; N.t = 120 + (srnd() * 400 | 0); N.idleAnim = srnd() < 0.15 ? 'wave' : 'idle'; play(N, N.idleAnim); continue; }
      const ls = linksOf(N.node); N.to = ls.length ? ls[(srnd() * ls.length) | 0] : N.node;
    }
    moveNpc(N, WALK); play(N, 'walk');
  }
}
function moveNpc(N, sp) {
  const T = ARENA.npcNodes[N.to], dx = T.x - N.pos.x, dz = T.z - N.pos.z, d = Math.hypot(dx, dz);
  if (d < 1e-3) return;
  N.yaw += wrap(Math.atan2(dx, dz) - N.yaw) * 0.15;
  N.pos.x += Math.sin(N.yaw) * sp; N.pos.z += Math.cos(N.yaw) * sp;
  const g = groundAt(N.pos.x, N.pos.z, N.pos.y + 1, N.pos.y - 2); if (g) N.pos.y = g.y;
}
// Danger nearby: citizens within r of p cower for a moment, then run
export function npcAlarm(p, r) {
  if (!W.on) return;
  for (const N of W.npcs) {
    if (!N.alive || N.pos.distanceTo(p) > r) continue;
    N.flee = p.clone ? p.clone() : new THREE.Vector3(p.x, p.y, p.z);
    if (N.state !== 'flee' && N.state !== 'fear') {
      N.state = srnd() < 0.5 ? 'fear' : 'flee'; N.t = N.state === 'fear' ? 30 : 300 + (srnd() * 200 | 0);
      if (N.state === 'fear') play(N, 'fear');
      if (rnd() < 0.6) sfxAt('cPanic', N.pos, 0.8);
      let best = N.node, bd = -1; for (const k of [N.node, ...linksOf(N.node)]) { const d = ARENA.npcNodes[k].distanceTo(N.flee); if (d > bd) { bd = d; best = k; } }
      N.to = best;
    } else N.t = Math.max(N.t, 240);
  }
}
function capsuleRay(P, r, h, o, d, max) {
  const wx = o.x - P.x, wz = o.z - P.z, dh = d.x * d.x + d.z * d.z;
  if (dh < 1e-6) return Infinity;
  const t = -(wx * d.x + wz * d.z) / dh, cx = wx + d.x * t, cz = wz + d.z * t, q = cx * cx + cz * cz;
  if (q > r * r || t < 0) return Infinity;
  const te = Math.max(0, t - Math.sqrt(r * r - q) / Math.sqrt(dh)), y = o.y + d.y * te;
  return te < max && y > P.y && y < P.y + h ? te : Infinity;
}
// Hitscan: the nearest citizen along a ray (gibbed when kill), or Infinity
export function npcRay(o, d, max, kill = true, dmg = 8) {
  if (!W.on) return Infinity;
  let best = max, hit = null, rh = null;
  const pr = PR.list.length || PR.extra.length ? primidRay(o, d, best) : null; if (pr) best = pr.t;
  for (const N of W.npcs) if (N.alive) { const t = capsuleRay(N.pos, 0.45, 1.8, o, d, best); if (t < best) { best = t; hit = N; } }
  let hp = null; for (const B of W.props) if (!B.dead) { const t = propRay(B, o, d, best); if (t < best) { best = t; hp = B; hit = null; } }
  if (ragSim()) { const t = ragRay(o, d, best); if (t < best) { best = t; rh = { R: RHIT.R, part: RHIT.part }; hit = hp = null; } }   // a body on the ground
  if ((hit || rh) && kill && !isQuiet()) { const hx = o.x + d.x * (best + 0.4), hz = o.z + d.z * (best + 0.4); bloodDecal(hx, hz, o.y + d.y * best, false); }   // sprayed behind the hit
  if (hit && kill) killNpc(hit, d, dmg, { o, d });
  if (rh && kill) ragHurt(rh.R, rh.part, dmg, d);
  if (pr && !hit && !hp && !rh) { if (kill) primidHit(pr.P, dmg / 2, d, ACTIVE ? ACTIVE.slot : -1, pr.head ? 'head' : 'gun', o.y + d.y * best); return best; }   // (the hit's height: primid.js zoneOf, the head the only full-damage spot)
  if (hp && kill) kickProp(hp, d.x * 0.08, 0.02, d.z * 0.08, 6, ACTIVE && ACTIVE.slot);   // a bullet: a nudge and some damage
  return hit || hp || rh ? best : Infinity;
}
// A point with reach r (a projectile, a melee hitbox): gibs a citizen it touches
export function npcPoint(p, r, dir, dmg = 5, how = 'shot') {   // how: 'melee' from a hitbox (the horde's coins)
  if (!W.on) return false;
  const P = PR.list.length || PR.extra.length ? primidAt(p, r) : null;
  if (P) { PR.at = p; primidHit(P, dmg, dir, ACTIVE ? ACTIVE.slot : -1, how, p.y); PR.at = null; return true; }   // (PR.at: where it landed, for Master Hand's hit spark)
  for (const B of W.props) {   // props: knocked the way the hit goes (once per 12 frames)
    if (B.dead || B.hitT > W.tick) continue;
    const dx = p.x - B.pos.x, dz = p.z - B.pos.z, e = B.ext();
    if (dx * dx + dz * dz < (r + B.r) ** 2 && p.y > B.pos.y - e - r && p.y < B.pos.y + e + r) {
      B.hitT = W.tick + 12; const d = dir ? _v2.copy(dir) : _v2.set(-dx, 0, -dz); d.y = 0; d.normalize();
      const k = 0.1 + dmg * 0.012; kickProp(B, d.x * k, 0.05 + k * 0.3, d.z * k, dmg, ACTIVE && ACTIVE.slot); return true;
    }
  }
  for (const N of W.npcs) {
    if (!N.alive) continue;
    const dx = p.x - N.pos.x, dz = p.z - N.pos.z;
    if (dx * dx + dz * dz < (r + 0.4) ** 2 && p.y > N.pos.y - r && p.y < N.pos.y + 1.85 + r) { killNpc(N, dir ? _v2.copy(dir).normalize() : _v2.set(-dx, 0.5, -dz).normalize().negate(), dmg, { p }); return true; }
  }
  const R = ragSim() && ragPoint(p, r);   // a body: the part it touches (once per 10 frames)
  if (R && R.hitT <= W.tick) { R.hitT = W.tick + 10; ragHurt(R, RHIT.part, dmg, dir ? _v2.copy(dir) : _v2.set(0, -1, 0)); return true; }
  return false;
}
// ---------- gibs: a burst of blood and bones ----------
const GIB_MODELS = ['skull', 'rib', 'rib', 'scapula', 'spine'].map(n => 'models/arena/gib-' + n + '.glb');
const bloodMat = new THREE.MeshBasicMaterial({ color: 0x9a0a0a }), bloodMat2 = new THREE.MeshBasicMaterial({ color: 0xd01818 });
const mistMat = new THREE.MeshBasicMaterial({ color: 0xb01010, transparent: true, opacity: 0.6, depthWrite: false });
// HL2's blood decals (models/arena/blood-decals.glb): DecalModulate, i.e. the ground times twice the texture (grey leaves it be)
const DECAL_GEO = new THREE.PlaneGeometry(1, 1), DECALS = {}, BIG = [1, 2, 3, 4, 5, 6].map(i => 'blood' + i), SMALL = [1, 2, 3, 4, 5].map(i => 'flesh-blood' + i);
function loadDecals() {
  if (Object.keys(DECALS).length) return;
  model('models/arena/blood-decals.glb', g => g.scene.traverse(o => {
    if (!o.isMesh) return;
    const t = o.material.map; t.encoding = THREE.LinearEncoding; t.needsUpdate = true;
    DECALS[o.material.name] = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, polygonOffset: true, polygonOffsetFactor: -2 });
  }));
}
// A blood decal on the ground at (x, z) (big: a splat, 128 px at $decalscale 0.25; else a hit, 64 px at 0.1; Source units)
function bloodDecal(x, z, y, big) {
  const L = big ? BIG : SMALL, mat = DECALS[L[(rnd() * L.length) | 0]]; if (!mat) return;
  const g = groundAt(x, z, y + 0.5, y - 3); if (!g) return;
  const m = new THREE.Mesh(DECAL_GEO, mat); m.rotation.set(-Math.PI / 2, 0, rnd() * 6.28);
  m.scale.setScalar((big ? 128 * 0.25 : 64 * 0.1) * 0.0254 * (0.85 + rnd() * 0.3)); m.position.set(x, g.y + 0.02, z); m.renderOrder = 2; G.add(m);
  W.decals.push({ m, life: 3600 });
  if (W.decals.length > 60) { const o = W.decals.shift(); G.remove(o.m); }
}
// Citizens' skeleton (Source's ValveBiped; the loader drops the dot), by the ragdoll's joint names
const CIT_RIG = (() => { const b = n => 'ValveBipedBip01_' + n; return { hips: b('Pelvis'), spine: [b('Spine'), b('Spine1'), b('Spine2')], torso: b('Spine4'), head: b('Head1'),
  shL: b('L_UpperArm'), elL: b('L_Forearm'), fistL: b('L_Hand'), shR: b('R_UpperArm'), elR: b('R_Forearm'), fistR: b('R_Hand'),
  hipL: b('L_Thigh'), knL: b('L_Calf'), footL: b('L_Foot'), toeL: b('L_Toe0'), hipR: b('R_Thigh'), knR: b('R_Calf'), footR: b('R_Foot'), toeR: b('R_Toe0') }; })();
// A citizen killed: they drop as a ragdoll that stays 30 s; the hit's damage goes to the part it struck (hit: a ray { o, d }
// or a point { p }; none: the torso), so a big enough hit tears it off at once. Returns the body (null: burst whole).
function killNpc(N, dir, dmg = 0, hit = null) {
  if (!N.alive) return null;
  N.alive = false; N.respawnT = 1500;
  npcAlarm(N.pos, 18);
  const key = N.i + ':' + N.life;
  let R = RAGS.find(r => r.key === key);
  if (R) return R;   // a rollback re-running this death: the body is already down
  netGib({ ty: 'g', w: 'k', i: N.i, l: N.life, d: dir ? arr(dir) : null });
  R = npcBody(N, key, dir);
  if (!R) return null;
  if (dmg > 0) {
    let part = 'torso';
    if (hit && hit.d && ragRay(hit.o, hit.d, 999) < Infinity && RHIT.R === R) part = RHIT.part;
    else if (hit && hit.p && ragPoint(hit.p, 0.6) === R) part = RHIT.part;
    ragHurt(R, part, dmg, dir);
  } else if (dir) ragPush(R, dir, 0.05);
  return R;
}
// The body a citizen drops (none, the model not loaded: a burst of gibs instead)
function npcBody(N, key, dir) {
  let R = null;
  if (N.m) {
    N.m.position.copy(N.pos); N.m.updateMatrixWorld(true);
    R = makeRagdoll(N.m, CIT_RIG, { kind: 'npc', life: 1800, parts: true, vel: _v.subVectors(N.pos, N.prev), onGib: npcGib });
    N.m.visible = false; if (R) R.key = key;
  }
  if (!R) { gibBurst(_v.copy(N.pos).setY(N.pos.y + 1.1), dir, true, GIB_MODELS); return null; }
  sfxAt('cPain', N.pos, 0.8);
  const old = RAGS.filter(r => r.kind === 'npc'); if (old.length > 14) ragRemove(old[0]);
  return R;
}
// ---------- online: bodies and gibs from the host ----------
// The host notes each citizen's death (w: 'k') and each hit on a body's part (w: 'h') with its snapshot's effects
// (authority.js playFx); the other machines make the same body and take the same parts off it. Their own simulation
// still drops a body the moment they kill a citizen themselves, but only the host's hits tear parts off.
let gibN = 0;
const arr = v => [v.x, v.y, v.z].map(x => Math.round(x * 1000) / 1000);
function netGib(ev) { if (NET.on && NET.host) fxNote('g' + gibN++, ev); }
RAGNET.gate = (R, part, dmg, dir) => {
  if (!NET.on) return true;
  if (!NET.host) return RAGNET.apply;
  if (R.key) netGib({ ty: 'g', w: 'h', key: R.key, part, dmg, d: dir ? arr(dir) : null });
  return true;
};
export function worldNetFx(e) {
  if (!W.on || NET.host) return;
  const d = e.d ? new THREE.Vector3().fromArray(e.d) : null;
  if (e.w === 'k') {
    const N = W.npcs[e.i], key = e.i + ':' + e.l;
    if (!N || RAGS.some(r => r.key === key)) return;   // (my own kill: the body is down already)
    npcBody(N, key, d);
  } else if (e.w === 'h') {
    const R = RAGS.find(r => r.key === e.key); if (!R) return;
    RAGNET.apply = true; try { ragHurt(R, e.part, e.dmg, d); } finally { RAGNET.apply = false; }
  }
}
// Online, a client: vehicles a host snapshot moved are drawn where they were and eased to where they are (like the
// fighters, net/authority.js)
export const vehPos = () => W.on ? W.vehicles.map(V => V.pos.clone()) : null;
export function vehEase(b) {
  if (!b) return;
  W.vehicles.forEach((V, i) => {
    if (!b[i]) return;
    _v.subVectors(b[i], V.pos); const d = _v.length();
    if (d >= 4 || V.dead) { V.sOff = null; return; }   // (a respawn or a teleport: no easing)
    if (d > 0.001) V.sOff = (V.sOff || new THREE.Vector3()).add(_v);
  });
}
export function vehEaseTick() { for (const V of W.vehicles) if (V.sOff) { V.sOff.multiplyScalar(0.8); if (V.sOff.lengthSq() < 1e-6) V.sOff = null; } }
const PART_GIBS = { head: ['skull'], armL: ['scapula'], armR: ['scapula'], handL: ['rib'], handR: ['rib'], legL: ['spine'], legR: ['spine'], footL: ['rib'], footR: ['rib'] };
function npcGib(R, part, at, dir) {
  if (part === 'torso') gibBurst(at, dir, true, GIB_MODELS);
  else gibBurst(at, dir, false, PART_GIBS[part].map(n => 'models/arena/gib-' + n + '.glb'));
}
// A burst of blood and bones at `at` (big: a whole body, with a pool on the ground; else a part)
function gibBurst(at, dir, big, models) {
  at = at.clone(); const push = dir ? _v3.copy(dir).normalize() : _v3.set(0, 0, 0);
  sfxAt(big ? 'hGib' : 'hGibSplat', at, big ? 0.9 : 0.75); if (big) sfxAt('hGibSplat', at, 0.7);
  if (isQuiet()) return;
  const n = big ? 90 : 30, sp = big ? 1 : 0.6;
  for (let i = 0; i < n; i++) emit(at, _v2.set(rnd() - 0.5, rnd() * 1.1 - 0.2, rnd() - 0.5).normalize().multiplyScalar((4 + rnd() * 11) * sp).addScaledVector(push, 5 * sp), i % 3 ? bloodMat : bloodMat2, 0.6 + rnd() * 0.7, (0.16 + rnd() * 0.22) * (big ? 1 : 0.7), 1);
  for (let i = 0; i < (big ? 16 : 5); i++) emit(at, _v2.set(rnd() - 0.5, rnd() * 0.5, rnd() - 0.5).multiplyScalar(4 * sp).addScaledVector(push, 2 * sp), mistMat, 0.9, (0.9 + rnd() * 0.8) * (big ? 1 : 0.6), 0.05);
  if (big) spawnRing(at, 1.6);
  const pv = push.clone();
  models.forEach(p => model(p, g => {
    const o = g.scene.clone(); shadows(o); o.position.copy(at); G.add(o);
    W.gibs.push({ m: o, vel: new THREE.Vector3(rnd() - 0.5, 0.15 + rnd() * 0.25, rnd() - 0.5).multiplyScalar(0.5).addScaledVector(pv, 0.12), spin: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.5), life: 480 });
  }));
  for (let i = 0; i < (big ? 5 : 2); i++) { const a = rnd() * 6.28, d = rnd() * (big ? 0.8 : 0.3); bloodDecal(at.x + Math.cos(a) * d + pv.x * 0.3 * i, at.z + Math.sin(a) * d + pv.z * 0.3 * i, at.y, true); }
}
function reviveNpc(N) {   // somewhere along the graph away from everyone
  let best = 0, bd = -1;
  ARENA.npcNodes.forEach((p, k) => { let d = 1e9; for (const C of FIGHTERS) d = Math.min(d, C.pos.distanceTo(p)); if (d > bd) { bd = d; best = k; } });
  N.node = N.to = best; N.pos.copy(ARENA.npcNodes[best]); N.prev.copy(N.pos); N.alive = true; N.life++; N.state = 'idle'; N.t = 60; N.flee = null;
  if (N.m) N.m.visible = true; N.cur = null; play(N, 'idle');
}

// ---------- per render frame ----------
const _e = new THREE.Euler(0, 0, 0, 'YXZ'), UP = new THREE.Vector3(0, 1, 0);
function boneTurn(B, axisW, ang) {   // a bone turned about a world axis through its origin, from its rest pose
  if (!B) return;
  B.b.parent.getWorldQuaternion(_q2); _v.copy(axisW).applyQuaternion(_q2.invert());
  _q.setFromAxisAngle(_v, ang); B.b.quaternion.copy(_q).multiply(B.q);
}
let lastNow = 0;
export function worldFrame(now) {
  const dt = Math.min(0.05, (now - lastNow) / 1000 || 0); lastNow = now;
  boomsFrame(dt);
  if (!W.on) return;
  hordeFrame(dt, now / 1000);
  const t = now / 1000, a = Math.max(0, Math.min(1, S.facc / SIM));   // the same in-between as the fighters (fighter.js)
  for (const r of W.runes) { const v = r.t === 0; r.m.visible = v; r.m.rotation.y = t * 1.6; r.m.position.y = r.def.at.y + 1.4 + Math.sin(t * 2) * 0.12; r.base.userData.ring && (r.base.userData.ring.material.opacity = v ? 0.5 + 0.3 * Math.sin(t * 4) : 0.15); }
  for (const w of W.weps) { w.m.visible = w.t === 0; w.m.rotation.y = t * 1.4; w.m.position.y = w.def.at.y + 1.1 + Math.sin(t * 2.2) * 0.1; }
  for (const V of W.vehicles) {
    V.root.visible = !V.dead;
    if (V.dead) continue;
    vehMatrix(V, a, V.root.matrix); V.root.matrix.decompose(V.root.position, V.root.quaternion, V.root.scale);
    const P = V.parts; if (!P) continue;
    P.wheels.forEach((p, i) => { p.rotation.order = 'YXZ'; p.rotation.x = V.wheel; p.rotation.y = i < 2 ? -V.steer * 0.45 : 0; });   // the front pair steers
    const gy = V.aimY - V.yaw, gp = Math.max(-0.35, Math.min(0.9, V.aimP));
    if (P.gun) { P.gun.rotation.y = gy; P.gun.rotation.x = -gp; if (V.spin > 0.3) { const bl = P.gun.getObjectByName('barrels'); if (bl) bl.rotation.z += V.spin * 0.8; } }
    if (P.bones && V.id === 'jeep') {
      V.root.updateMatrixWorld(true);
      boneTurn(P.bones.Rig_BuggyGun_Parent || P.bones['Rig_Buggy.Gun_Parent'], UP, gy);
      V.root.updateMatrixWorld(true);
      _v3.set(Math.cos(V.aimY), 0, -Math.sin(V.aimY));
      boneTurn(P.bones.Rig_BuggyGun || P.bones['Rig_Buggy.Gun'], _v3, -gp);
      _v3.set(Math.cos(V.yaw), 0, -Math.sin(V.yaw));
      for (const k of ['FL', 'FR']) boneTurn(P.bones['Rig_BuggyWheel_' + k + '_Rotate'], _v3, V.wheel);
      for (const k of ['RL', 'RR']) boneTurn(P.bones['Rig_BuggyWheel_' + k], _v3, V.wheel);
    }
    engineSound(V);
  }
  for (const B of W.props) { B.m.visible = !B.dead; if (B.dead) continue; B.m.position.lerpVectors(B.prev, B.pos, a); B.m.quaternion.slerpQuaternions(B.prevQ, B.q, a); }
  for (const N of W.npcs) {
    if (!N.m) continue;
    N.m.position.lerpVectors(N.prev, N.pos, a); N.m.rotation.y = N.yaw + Math.PI;   // animated, the citizens face -z (the clips' pelvis track)
    if (N.alive) {   // (after a rollback: the clip that fits the state, and no body left from a death that was taken back)
      const R = RAGS.length && RAGS.find(r => r.key === N.i + ':' + N.life); if (R) ragRemove(R);
      N.m.visible = true; play(N, N.state === 'flee' ? 'panic' : N.state === 'fear' ? 'fear' : N.state === 'walk' ? 'walk' : N.idleAnim || 'idle');
    } else N.m.visible = false;
    if (N.alive && N.mixer && camera.position.distanceTo(N.pos) < 140) N.mixer.update(dt);
  }
  for (let i = W.gibs.length - 1; i >= 0; i--) {
    const g = W.gibs[i]; g.life -= dt * 60;
    if (g.life <= 0) { G.remove(g.m); W.gibs.splice(i, 1); continue; }
    g.vel.y -= 0.6 * dt; g.m.position.addScaledVector(g.vel, dt * 60);
    const gr = groundAt(g.m.position.x, g.m.position.z, g.m.position.y + 0.5, g.m.position.y - 0.5);
    if (gr && g.m.position.y < gr.y + 0.08) { g.m.position.y = gr.y + 0.08; g.vel.y = Math.abs(g.vel.y) * 0.35; g.vel.x *= 0.7; g.vel.z *= 0.7; g.spin.multiplyScalar(0.7); }
    else g.m.rotation.set(g.m.rotation.x + g.spin.x, g.m.rotation.y + g.spin.y, g.m.rotation.z + g.spin.z);
    if (g.life < 60) g.m.position.y -= dt * 0.3;
  }
  for (let i = W.decals.length - 1; i >= 0; i--) { const d = W.decals[i]; d.life -= dt * 60; if (d.life <= 0) { G.remove(d.m); W.decals.splice(i, 1); } }
}
// Strength's look, like Melee's Metal Box: every mesh of the fighter's model (body, held props) swaps to one chrome
// material, Melee's metal sphere-map (textures/metal_effect.png, as a matcap: the reflection follows the view) plus a
// bright rim sheen. The usual materials come back when the rune runs out, on a K.O. or when the arena ends.
let metalMat = null;
function metalMaterial() {
  if (metalMat) return metalMat;
  const t = new THREE.TextureLoader().load(texUrl('textures/metal_effect.png'));
  metalMat = new THREE.MeshMatcapMaterial({ matcap: t, color: 0xdfe6f0, skinning: true });
  metalMat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
      float rim = 1.0 - abs(dot(normalize(normal), normalize(-vViewPosition)));
      gl_FragColor.rgb = gl_FragColor.rgb * 1.15 + vec3(0.85, 0.92, 1.0) * (pow(rim, 3.0) * 0.55 + pow(max(gl_FragColor.r, 0.0), 6.0) * 0.6);`);
  };
  return metalMat;
}
export function setMetal(on) {
  const G = S.GLB;
  if (!G || !G.model || !!G.metal === on) return;
  G.metal = on;
  G.model.traverse(o => {
    if (!o.isMesh) return;
    if (on) { o.userData.mat0 = o.material; o.material = metalMaterial(); }
    else if (o.userData.mat0) { o.material = o.userData.mat0; delete o.userData.mat0; }
  });
}
// The carrier's look: a ring at the feet and their rune over the head (fighter.js render, fighter bound); Strength: metal
export function renderCarrier() {
  const U = fRoot.userData;
  setMetal(W.on && FT.rune === 'strength' && !FT.dying && !FT.dead);
  if (!FT.rune || !W.on) { if (U.rune) U.rune.visible = false; return; }
  if (!U.rune || U.runeId !== FT.rune) {
    if (U.rune) fRoot.remove(U.rune);
    const g = new THREE.Group(), m = runeMesh(FT.rune, 0.42); m.position.y = (CHARS[S.charId].height || 1.72) + 0.55; g.add(m);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.85, 30), new THREE.MeshBasicMaterial({ color: RUNES[FT.rune].color, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring); g.userData.m = m;
    fRoot.add(g); U.rune = g; U.runeId = FT.rune;
  }
  U.rune.visible = true; U.rune.userData.m.rotation.y = performance.now() / 600;
  if (FT.t % 5 === 0 && !isQuiet()) emit(_v.copy(FT.pos).setY(FT.pos.y + 0.2 + rnd() * 1.5), _v2.set(rnd() - 0.5, 1.2, rnd() - 0.5), U.rune.children[1].material, 0.6, 0.12, -0.2);
}
// Held weapon size per fighter: the pickup's own size (D.len) times the fighter's arm (shoulder to hand) over Fox's, so
// bigger fighters hold bigger guns, times WPN_SCALE (per fighter, the user's tuning: Fox's a touch up). Cached per model.
export const WPN_SCALE = { fox: 1.15 };
const FOX_ARM = 0.39;   // (Fox's arm at rest, fRoot metres: shoulder 0.19 m to the elbow, 0.20 m on to the hand)
function wpnScale() {
  const G = S.GLB; if (G.wpnK != null) return G.wpnK;
  const B = G.bones; if (!B || !B.shR || !B.elR || !B.fistR) return 1;
  const p = b => fRoot.worldToLocal(b.getWorldPosition(new THREE.Vector3()));
  fRoot.updateMatrixWorld(true);
  return (G.wpnK = (p(B.shR).distanceTo(p(B.elR)) + p(B.elR).distanceTo(p(B.fistR))) / FOX_ARM * (WPN_SCALE[S.charId] || 1));
}
// The picked-up weapon in the right hand (fighter.js render)
const _hp = new THREE.Vector3(), _hs = new THREE.Vector3(), _hm = new THREE.Matrix4();
export function renderPick(jointWorld) {
  const U = fRoot.userData;
  if (U.pickM) for (const k in U.pickM) U.pickM[k].visible = false;
  if (U.pickH) for (const k in U.pickH) U.pickH[k].visible = false;
  if (!W.on && !S.view || FT.wpn !== 2 || !FT.pick || FT.dying || FT.state === 'ride' || !S.GLB.ready) return;
  U.pickM = U.pickM || {};
  let m = U.pickM[FT.pick.id];
  if (!m) { m = U.pickM[FT.pick.id] = weaponMesh(FT.pick.id); fRoot.add(m); }
  jointWorld('fistR', _hp); fRoot.updateMatrixWorld(); fRoot.worldToLocal(_hp); m.position.copy(_hp);
  const H = S.GLB.sfaH && S.GLB.sfaH[FT.pick.id];
  if (H && FT.upC === H.c) {   // retargeted SFA hold (arena.js sfaHold): the gun where the pilot's gun joint is on the hand
    m.visible = false; let g = U.pickH && U.pickH[FT.pick.id];
    if (!g) { (U.pickH = U.pickH || {})[FT.pick.id] = g = sfaGunMesh(FT.pick.id); fRoot.add(g); }
    H.hand.updateWorldMatrix(true, false); _hm.copy(fRoot.matrixWorld).invert().multiply(H.hand.matrixWorld).multiply(H.gun);
    _hm.decompose(g.position, g.quaternion, _hs); g.scale.setScalar(wpnScale()); g.visible = true; return;
  }
  if (FT.pick.id === 'ham' && (FT.state === 'attack' || FT.state === 'aerial')) { m.rotation.set(-0.6 - Math.min(1.6, FT.f * 0.12), 0, 0, 'YXZ'); }
  else m.rotation.set(-(IN.ap || 0) - (FT.pick.id === 'ham' ? 0.9 : 0), 0, 0, 'YXZ');
  m.scale.setScalar(wpnScale()); m.visible = true;
}
// Engine sound: a growling synth per occupied vehicle, louder and higher with speed, quieter with distance
function engineSound(V) {
  if (!ac) return;
  const on = V.seats.some(Boolean) && !V.dead, sp = Math.hypot(V.vel.x, V.vel.z) / V.def.max, at = spatial(V.pos);
  if (!V.eng && on) {
    const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0;
    const pn = ac.createStereoPanner ? ac.createStereoPanner() : null;
    o.connect(f); o2.connect(f); f.connect(g); (pn ? g.connect(pn) : g).connect(master); o.start(); o2.start(); V.eng = { o, o2, f, g, pn };
  }
  if (!V.eng) return;
  const base = V.id === 'mongoose' ? 62 : V.id === 'jeep' ? 44 : 38;
  V.eng.o.frequency.setTargetAtTime(base + sp * base * 2.2, ac.currentTime, 0.08); V.eng.o2.frequency.setTargetAtTime((base + sp * base * 2.2) * 0.5, ac.currentTime, 0.08);
  V.eng.f.frequency.setTargetAtTime(300 + sp * 900, ac.currentTime, 0.1);
  V.eng.g.gain.setTargetAtTime(on ? 0.09 * at.gain * (0.5 + sp) : 0, ac.currentTime, 0.15);
  if (V.eng.pn) V.eng.pn.pan.setTargetAtTime(at.pan, ac.currentTime, 0.05);
}
// ---------- rollback (online): the world's part of the saved state ----------
const VKEYS = ['pos', 'prev', 'vel', 'yaw', 'prevYaw', 'grounded', 'up', 'upVel', 'q', 'prevQ', 'steer', 'hp', 'dead', 'idle', 'ctl', 'aimY', 'aimP', 'tp', 'fire', 'alt',
  'gunCD', 'charge', 'spin', 'wheel', 'lastDriver', 'lastHit', 'gunner', 'bumpT', 'sndT', 'endT'];
const PKEYS = ['pos', 'prev', 'vel', 'q', 'prevQ', 'yaw', 'yawV', 'tilt', 'tiltV', 'tdx', 'tdz', 'roll', 'hp', 'burn', 'by', 'hitT', 'dead', 'deadT'];
const NKEYS = ['pos', 'prev', 'yaw', 'node', 'to', 'state', 't', 'talkT', 'alive', 'respawnT', 'flee', 'idleAnim', 'life'];
const cp = v => v && (v.isVector3 || v.isQuaternion) ? v.clone() : Array.isArray(v) ? v.slice() : v && typeof v === 'object' ? { ...v } : v;
const snap = (o, keys) => { const r = {}; for (const k of keys) r[k] = cp(o[k]); return r; };
function unsnap(o, s, keys) { for (const k of keys) { const v = s[k], d = o[k]; if (v && (v.isVector3 || v.isQuaternion) && d && d.copy) d.copy(v); else o[k] = cp(v); } }
export function saveWorld() {
  if (!W.on) return null;
  return { tick: W.tick, nid: W.nid, runes: W.runes.map(r => r.t), weps: W.weps.map(w => w.t),
    veh: W.vehicles.map(V => ({ ...snap(V, VKEYS), seats: V.seats.map(C => C ? C.slot : -1), hitCD: [...V.hitCD].map(([C, t]) => [C.slot, t]) })),
    props: W.props.map(B => snap(B, PKEYS)), npcs: W.npcs.map(N => snap(N, NKEYS)),
    rockets: W.rockets.map(R => ({ id: R.id, pos: R.pos.clone(), vel: R.vel.clone(), owner: R.owner, life: R.life, age: R.age, H: R.H })), hd: hordeSave() };
}
export function loadWorld(s) {
  if (!s || !W.on) return;
  W.tick = s.tick; W.nid = s.nid;
  s.runes.forEach((t, i) => { if (W.runes[i]) W.runes[i].t = t; });
  s.weps.forEach((t, i) => { if (W.weps[i]) W.weps[i].t = t; });
  s.veh.forEach((v, i) => {
    const V = W.vehicles[i]; if (!V) return;
    unsnap(V, v, VKEYS); V.seats = v.seats.map(sl => sl < 0 ? null : bySlot(sl) || null);
    V.hitCD = new Map(v.hitCD.map(([sl, t]) => [bySlot(sl), t]).filter(e => e[0]));
  });
  s.props.forEach((p, i) => { if (W.props[i]) unsnap(W.props[i], p, PKEYS); });
  s.npcs.forEach((n, i) => { if (W.npcs[i]) unsnap(W.npcs[i], n, NKEYS); });
  const old = new Map(W.rockets.map(R => [R.id, R]));   // rockets keep their meshes by id
  W.rockets = s.rockets.map(r => { const R = old.get(r.id); old.delete(r.id); const m = R ? R.m : rocketMesh(r.pos); m.position.copy(r.pos); return { ...r, pos: r.pos.clone(), vel: r.vel.clone(), m }; });
  for (const R of old.values()) G.remove(R.m);
  if (s.hd) hordeLoad(s.hd);
}
export function hashWorld(add) {
  if (!W.on) return;
  add(W.tick); add(W.nid);
  for (const r of W.runes) add(r.t);
  for (const w of W.weps) add(w.t);
  for (const V of W.vehicles) { add(V.pos.x); add(V.pos.y); add(V.pos.z); add(V.yaw); add(V.hp); add(V.dead); for (const C of V.seats) add(C ? C.slot : -1); }
  for (const B of W.props) { add(B.pos.x); add(B.pos.y); add(B.pos.z); add(B.dead ? 1 : 0); add(B.hp === Infinity ? -1 : B.hp); }
  for (const N of W.npcs) { add(N.pos.x); add(N.pos.z); add(N.alive ? 1 : 0); add(N.life); }
  for (const R of W.rockets) { add(R.pos.x); add(R.pos.y); add(R.pos.z); }
  hordeHash(add);
}
// HUD helpers
export function vehicleHud(F) {
  const V = vehicleOf(F); if (!V) return null;
  const st = V.def.seats[F.seat];
  return `${V.def.name} ${Math.max(0, Math.ceil(V.hp))}/${V.def.hp}` + (st.gun === 'tau' ? (V.charge > 0 ? `  ·  charge ${Math.round(100 * V.charge / GUNS_V.tau.chargeMax)}%` : '  ·  LMB fire, hold RMB charge') : st.gun ? '  ·  LMB chaingun' : '');
}
export function usePrompt(F) {
  if (H.on) return hordePrompt(F);
  if (!W.on || F.dying) return null;
  if (F.state === 'ride') return 'G: get out';
  const P = FIGHTERS.find(C => C.ft === F); if (!P) return null;
  for (const V of W.vehicles) {
    if (V.dead) continue;
    for (let s = 0; s < V.def.seats.length; s++) {
      if (V.seats[s]) continue;
      seatWorld(V, s, _v); if ((P.pos.x - _v.x) ** 2 + (P.pos.z - _v.z) ** 2 < 3.4 * 3.4 && Math.abs(P.pos.y - V.pos.y) < 2.5) return `G: ${V.def.name} (${V.def.seats[s].drive ? 'drive' : V.def.seats[s].gun ? 'gun' : 'ride'})`;
    }
  }
  return null;
}
