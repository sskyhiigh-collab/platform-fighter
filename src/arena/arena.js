// Arena mode: a third-person, over-the-shoulder arena brawler on the "Foundry" map (arena/map.js), built on the same
// fighters, clips and frame data as the platform fighter.
// - Movement first: the body always faces the crosshair; WASD moves relative to the camera at full speed, also while
//   jabbing / tilting (the legs keep running: clips.js plays the attack on the upper body and the run on the legs).
//   Jumps are instant and keep their speed (hold Space to bunny-hop on landing), air strafing builds speed past the run
//   cap (Quake-style), double jumps redirect, walls can be jumped off, jump pads throw you around the map.
// - Controls: left click attack (melee, or the weapon for Spark and Boy From Pluto: 1 / 2 or the wheel swap), Q smash
//   (aimed: up / forward / down by where you look; in the air, the strong aerials), right click block (while moving,
//   slower), Shift dodge (a roll; in the air an air dodge), F grab (then click pummels, Q / F throws by aim),
//   E / R / X / C the four abilities: neutral, side, up and down special, with their normal timing.
// - Cut from the movesets: down tilt, dash attack, back air, crouch, shield, spot dodge, ledges, lock-on.
// - Health instead of percent: a hit takes its damage off your health, and knockback and hitstun grow as health drops
//   (they're worked out from an effective percent, arenaPct). At zero you're out; a launch into a wall hard enough
//   is an instant "wall splat" kill. Dodge just before hitting a wall to tech it.
// - Melee hits put you in arena hitstun (no attacks, specials, weapons, jumps or dodges; a slight drift), kept separate
//   from knockback: a jab string's early hits hold you until the next one if it comes fast enough, and the rest last
//   less than the launch, so you're often still flying but free to act (arenaKnock).
import * as THREE from 'three';
import { S } from '../state.js';
import { camera, scene, sun } from '../core/renderer.js';
import { rnd, srnd, wrap } from '../core/util.js';
import { NET } from '../net/net.js';
import { KB_DECAY } from '../fighter/melee.js';
import { emit, koBurst, matSpark, spawnRing } from '../core/particles.js';
import { SOUNDS_COMMON, sfx, sfxAt, sfxHit, sfxHop, sfxRespawn, sfxScuff } from '../core/audio.js';
import { armIK, loadGlb } from '../fighter/rig.js';
import { makePoseClip } from '../fighter/clips.js';
import { DONNY_GUN_HOLD } from '../characters/donny-hold.js';
import { ACTS, BUF, IN, NO_AIM, arenaHooks, held, took } from '../core/input.js';
import { CUR, FT, hsp, say, setState } from '../fighter/state.js';
import { dustRing, gravity, kickDust, startMove, startRoll, wavedash } from '../fighter/actions.js';
import { fireArrow, fireBolt, fireShot, gearHit } from '../fighter/projectiles.js';
import { queueHit } from '../fighter/takeHit.js';
import { jointWorld } from '../fighter/rig.js';
import { targets } from '../fighter/targets.js';
import { isQuiet } from '../core/particles.js';
import { matCyan } from '../core/materials.js';
import { ACTIVE, FIGHTERS, LOCAL, addFighter, primaryFighter, removeFighter, removeOthers, withFighter } from '../fighter/context.js';
import { addTag, fighterSpawnAt } from '../fighter/fighter.js';
import { CHARS, CHAR_IDS, setCharacter } from '../fighter/registry.js';
import { dRoot, dmgEl } from '../fighter/dummy.js';
import { fRoot } from '../fighter/body.js';
import { clipLen } from '../fighter/clips.js';
import { voice } from '../fighter/sounds.js';
import { STAGE_G } from '../world/stage.js';
import { sphereVsWorld } from '../world/collision.js';
import { ARENA, arenaMapFrame, useMap } from './map.js';
import { ragFrame } from './ragdoll.js';
import { AGILITY_MUL, RUNES, WEAPONS, dropPick, fighterWorld, fireRocket, npcAlarm, npcRay, renderCarrier, renderPick, renderRider, rideArmed, rideLogic, ridePose, runeHas, usePrompt, vehicleHud, vehicleOf, worldDeath, worldFrame, worldStart, worldStop, worldTick } from './world.js';

const RUN = 1.15;            // arena run speed, times the fighter's own
const SPLAT = 0.4;            // m/frame of launch into a wall for a splat...
const SPLAT_KB = 0.5;         // ...and the launch itself at least this fast (about kb 145)
const BOUNCE_KB = 0.25;       // in hitstun, a launch this fast (about kb 72) bounces off a surface it misses the tech on
const BOUNCE_MUL = 1.25;      // ...and the first bounce sends it further
const BOW_FULL = 30;         // frames to a full bow draw in arena mode           // m/frame into a wall while launched: a wall splat
// Each fighter's secondary weapon (1 / 2 or the wheel). scan: hitscan rounds (pellets per shot, spread in radians,
// range in m, falloff from `near` m down to 40% at range), burst: flame bolts. mag / reload: rounds, frames; cd: frames
// between shots; hit: the knockback of one shot (all of a shot's pellets on one target land as one hit).
// Models are placeholders built in code (gunModel); hand: which hand holds it.
export const GUNS = {
  spark: { name: 'Laser gun', kind: 'scan', hand: 'fistR', mag: 24, cd: 7, reload: 90, pellets: 1, spread: 0.003, range: 60, near: 60, dmg: 3.6, dmgOnly: true, hit: { bkb: 6, kbg: 12, a: 361 }, tracer: 0x9ff0ff, snd: 'aLaser', rsnd: 'aLaserReload', csnd: 'aLaserGun' },
  pluto: { name: 'Bow' },
  donny: { name: 'Shotgun', kind: 'scan', hand: 'fistR', mag: 6, cd: 36, reload: 100, pellets: 8, spread: 0.04, range: 16, near: 5, dmg: 3, hit: { bkb: 34, kbg: 55, a: 28 }, tracer: 0xffc46b, snd: 'aShotgun', rsnd: 'aShotgunReload', pump: true, model: 'models/donny-shotgun.glb',
    // pose: an authored hold (a pose for the upper body, and the gun's place on the right hand bone), from Blender
    pose: DONNY_GUN_HOLD },
  baron: { name: 'Revolver', kind: 'scan', hand: 'fistL', mag: 6, cd: 14, reload: 80, pellets: 1, spread: 0.006, range: 70, near: 30, dmg: 7, hit: { bkb: 12, kbg: 30, a: 361 }, tracer: 0xfff0b0, snd: 'aRevolver', rsnd: 'aRevolverReload' },
  ganno: { name: 'Elephant rifle', kind: 'scan', hand: 'fistR', mag: 2, cd: 24, reload: 120, pellets: 1, spread: 0, range: 90, near: 90, dmg: 24, hit: { bkb: 50, kbg: 95, a: 25 }, tracer: 0xffe08a, snd: 'aRifle', rsnd: 'aReload' },
  dave: { name: 'Green flame', kind: 'burst', burst: 3, gap: 4, cd: 20, speed: 1.4, life: 45, dmg: 4.5, snd: 'aFlame' },   // flames home in a little (projectiles.js)
};
const LOCO = new Set(['idle', 'walk', 'run', 'dash', 'turn', 'skid', 'crouch', 'air']);
const BIT = a => 1 << ACTS.indexOf(a);

// ---------- Health ----------
export const hpFor = FA => Math.round(120 + 55 * (FA.weight || 1));
// Effective percent for knockback and hitstun: 0 at full health, 110 at none
export const arenaPct = () => FT.hpMax ? (1 - FT.hp / FT.hpMax) * 110 : 0;
function initFT() {
  FT.hpMax = FT.hp = hpFor(S.FA); FT.kills = FT.kills || 0; FT.deaths = FT.deaths || 0; FT.wpn = 0; FT.shield = 60;
  FT.dying = 0; FT.bow = 0; FT.shotT = -99; FT.wallT = -99; FT.wallJ = 0; FT.padT = 0; FT.gunCD = 0; FT.legW = 0; FT.legY = 0; FT.upC = null;
}
const nameOf = C => !C ? '?' : C === LOCAL ? 'You' : (C.label || 'CPU') + ' ' + (CHARS[C.charId] || {}).name;
const bySlot = s => FIGHTERS.find(C => C.slot === s);
// A hit's damage comes off health, times DMG_MUL (the bound fighter is the one hit; from: the attacker's slot).
// Knockback still uses the hit's own damage, so the multiplier only speeds up kills.
const DMG_MUL = 2.5;
export function arenaDamage(dmg, from) {
  if (FT.dying) return;
  FT.hp = Math.max(0, FT.hp - dmg * DMG_MUL);
  if (from != null) { FT.lastBy = from; FT.lastByT = FT.t; }
  if (LOCAL && from === LOCAL.slot && ACTIVE !== LOCAL) hitMarker(FT.hp <= 0);
  if (FT.hp <= 0) die(from, false);
}
// Blocking (right click): hits from the front take a fifth of their damage and no knockback, and wear the guard down
export function arenaBlock(m) {
  if (!FT.blocking || FT.dying) return null;
  const front = -(Math.sin(FT.yaw) * (m.hx || 0) + Math.cos(FT.yaw) * (m.hz || 0));
  if (front < 0.17) return null;                       // from behind or the side: it lands
  FT.shield -= m.dmg * 1.6;
  arenaDamage(m.dmg * 0.2, m.from);
  FT.vel.x += (m.hx || 0) * 0.05; FT.vel.z += (m.hz || 0) * 0.05; S.hitstop = 3; sfxHit(0.2);
  if (FT.shield <= 0) {                                // guard break: stunned, wide open
    FT.shield = 25; FT.blocking = false; FT.stun = 100; FT.vel.set(0, 0.25, 0); FT.grounded = false; FT.tumble = false; FT.hitClip = 'hitstun_high3';
    setState('hitstun'); say('Guard break!');
  }
  return 'shield';
}
const seenDeaths = new Set();
function die(from, splat) {
  worldDeath();
  FT.dying = splat ? 55 : 80; FT.deaths++;
  if (FT.state !== 'hitstun') { FT.vel.set(FT.vel.x, 0.18, FT.vel.z); FT.grounded = false; FT.tumble = true; FT.kbHard = false; FT.hitClip = 'hitstun_air3'; setState('hitstun'); }
  FT.stun = Math.max(FT.stun || 0, FT.dying + 5);
  const me = ACTIVE, src = from != null && from >= 0 && from !== me.slot ? from : FT.lastBy != null && FT.t - FT.lastByT < 300 ? FT.lastBy : null;
  const K = src != null ? bySlot(src) : null;
  if (K && K !== me) K.ft.kills++;
  if (K && K === LOCAL && K !== me) sfx(SOUNDS_COMMON.aKO, 0.55);
  voice('die', 0.7);
  const key = me.slot + ':' + FT.t;                  // online, a rollback re-runs the same death: show it once
  if (!seenDeaths.has(key)) {
    seenDeaths.add(key); if (seenDeaths.size > 200) seenDeaths.clear();
    feed(K && K !== me ? nameOf(K) : null, nameOf(me), splat ? 'WALL SPLAT' : null);
    if (K === LOCAL && splat) banner('Wall splat!');
  }
}
// Physics: a wall touched this frame (n: its normal, vn: speed into it, negative). Launched hard into it: a splat.
// Only the launch counts, never the fighter's own speed (a fast bunny-hop into a wall is just a wall): its part going
// into the wall. Hard enough (SPLAT_KB): a splat. In hitstun, past BOUNCE_KB: a bounce off it (arenaBounce).
export function arenaWall(hx, hz, vn) {
  FT.wallIn = FT.t - FT.wallT > 8 ? Math.max(0, -vn) : Math.max(-vn, (FT.wallIn || 0) * 0.9);   // how fast it came at the wall (a wall jump gives it back)
  FT.wallT = FT.t; FT.wallNx = hx; FT.wallNz = hz;
  const k = launch();
  if (!k || FT.dying || FT.inv > 0 || vn >= 0) return;
  const lv = -(FT.kbDir.x * hx + FT.kbDir.z * hz) * k;   // the launch's own speed into the wall
  if (lv < 0.1) return;
  if (k > 0.12 && FT.t - (FT.techAt ?? -99) < 20) { FT.kbN = 0; FT.vel.set(0, Math.max(FT.vel.y, 0), 0); FT.techAt = -99; FT.inv = Math.max(FT.inv, 10); say('Wall tech!'); return; }   // dodged just in time
  if (k < SPLAT_KB || lv < SPLAT) { if (FT.state === 'hitstun') arenaBounce(hx, 0, hz); return; }
  FT.hp = 0; S.hitstop = 14;
  const at = FT.pos.clone(); at.y += 1; koBurst(at); spawnRing(at, 2.4);
  for (let i = 0; i < 40; i++) emit(at, new THREE.Vector3(hx + rnd() - 0.5, rnd() - 0.2, hz + rnd() - 0.5).multiplyScalar(6 + rnd() * 6), matSpark, 0.4, 0.9, 0.4);
  if (!sfx(SOUNDS_COMMON['punch hit strong'], 0.9, 0.7)) sfxHit(1);
  die(FT.comboBy != null && FT.comboBy >= 0 ? FT.comboBy : FT.lastBy, true);
  FT.vel.set(0, 0, 0); FT.kbN = 0;
  say('Wall splat!');
}
// Fell out of the map (below ARENA.killY)
export function arenaFall() { FT.hp = 0; die(null, false); FT.dying = 20; }
function respawn(first) {
  // the spawn point farthest from everyone else still in
  let best = ARENA.spawns[0], bd = -1;
  for (const p of ARENA.spawns) {
    let d = 1e9; for (const C of FIGHTERS) if (C !== ACTIVE && !C.ft.dying) d = Math.min(d, C.pos.distanceToSquared(p));
    d += srnd() * 30; if (d > bd) { bd = d; best = p; }   // the simulation's RNG: the same on every machine online
  }
  const yaw = Math.atan2(ARENA.o.x - best.x, ARENA.o.z - best.z);
  fighterSpawnAt(best.x, best.y + 0.5, best.z, yaw);
  FT.hp = FT.hpMax = hpFor(S.FA); FT.dying = 0; FT.inv = first ? 0 : 90; FT.bow = 0; FT.blocking = false; FT.shield = 60; FT.stun = 0; FT.kbN = 0; FT.bomb = 0;
  FT.pct = 0; FT.lastBy = null;
  if (ACTIVE === LOCAL) { S.camYaw = yaw + Math.PI; S.camPitch = 0.08; }
  if (!first) sfxRespawn();
}

// ---------- No hitstun: a hit only knocks you back (takeHit.js) ----------
// A launch's remaining speed (m/frame). While it's strong you can't jump or dodge out of it, but you can still act.
export const launch = () => FT.kbN > 0 ? FT.kbN * KB_DECAY : 0;
// Melee hits (m.melee) stun, but hitstun is its own number, not knockback's: a jab string's early hits stun until the
// next hit can land if it's thrown quickly (m.link, worked out by the attacker), and anything else stuns
// STUN_K * kb - STUN_FREE frames (at least STUN_MIN), well short of how long the launch carries them. So most launches
// leave the victim still flying but free to act again; only big knockback (low health) keeps them stunned for long.
const STUN_K = 0.32, STUN_FREE = 6, STUN_MIN = 8, LINK_SLACK = 6;
export function arenaLink(m, f) {   // (attacker) frames from this hit until the string's next hit lands, at its quickest
  const s = jabString(), nx = S.MOVES[s[(FT.jabI | 0) + 1]];
  if (!nx || !nx.hb || !nx.hb.length) return 0;
  const from = m.next ? m.next[1] : Math.ceil((m.iasa || m.total) * 0.5);
  return Math.max(0, from - f) + Math.min(...nx.hb.map(h => h.f[0])) + LINK_SLACK;
}
export function arenaKnock(m) {
  FT.stun = 0;
  if (FT.state === 'ride') { FT.kbN = 0; FT.grounded = true; FT.tumble = false; return; }   // in a vehicle: the damage lands, the seat holds them
  FT.bounced = false;
  if (m.melee && !FT.dying) {
    FT.stun = Math.max(STUN_MIN, Math.round((FT.hitKb || 0) * STUN_K) - STUN_FREE, m.link || 0);
    FT.move = null; FT.charge = 0; FT.jabOn = false; FT.jabFin = false; FT.blocking = false;   // (an interrupted string doesn't cool down)
    if (m.hx || m.hz) FT.yaw = Math.atan2(-m.hx, -m.hz);
    setState('hitstun'); return;
  }
  FT.tumble = false;
  if (FT.vel.y > 0.02 || !FT.grounded) {   // launched into the air: ground moves end there
    FT.grounded = false;
    if (FT.state !== 'aerial' && FT.state !== 'airdodge') { FT.move = null; setState('air'); FT.airAnim = 'fall'; FT.airF = 99; }
  }
}
// In hitstun: a slight drift of the fighter's own (the launch still carries them)
export function arenaStunDrift() {
  if (IN.mag < 0.2) return;
  withLaunch(() => {
    const s0 = hsp(), cap = Math.max(s0, runMax() * 0.3), a = 0.004;
    FT.vel.x += IN.x * a; FT.vel.z += IN.z * a;
    const s1 = hsp(); if (s1 > cap) { FT.vel.x *= cap / s1; FT.vel.z *= cap / s1; }
  });
}
// A launch in hitstun meeting a surface (normal n) it didn't tech: fast enough, it bounces off and carries on (the first
// bounce harder: BOUNCE_MUL); otherwise false (the floor: knockdown; a wall: it just stops against it).
export function arenaBounce(nx, ny, nz) {
  const k = launch(), v = FT.vel, vn = v.x * nx + v.y * ny + v.z * nz;
  if (k < BOUNCE_KB || vn >= 0 || FT.t - (FT.techAt ?? -999) <= 20) return false;
  v.x -= 2 * vn * nx; v.y -= 2 * vn * ny; v.z -= 2 * vn * nz;
  FT.kbDir.copy(v).normalize();
  if (ny > 0.5 && FT.kbDir.y < 0.35) { FT.kbDir.y = 0.35; FT.kbDir.normalize(); }   // off the floor: always back up
  const k2 = k * (FT.bounced ? 0.8 : BOUNCE_MUL); FT.bounced = true;
  FT.kbN = Math.floor(k2 / KB_DECAY); v.copy(FT.kbDir).multiplyScalar(k2);
  FT.grounded = false; FT.stun = Math.max(FT.stun, 14); S.hitstop = Math.max(S.hitstop || 0, 4);
  dustRing(10, 2); if (!sfx(SOUNDS_COMMON['punch hit medium'], 0.45, 0.8)) sfxHit(0.5);
  return true;
}
// Movement control works on the fighter's own velocity: the launch part is set aside while steering, then added back
function withLaunch(fn) {
  const k = launch(), lx = k ? FT.kbDir.x * k : 0, lz = k ? FT.kbDir.z * k : 0;
  FT.vel.x -= lx; FT.vel.z -= lz; fn(); FT.vel.x += lx; FT.vel.z += lz;
}
// ---------- Movement ----------
const GUN_SLOW = 0.7;   // with the ranged weapon out, everyone moves slower (switching back to melee is faster)
const SPEED_K = { pluto: 1.4 };   // per fighter: Boy From Pluto's own run is the game's slowest
const runMax = () => S.FA.runMax * RUN * (SPEED_K[S.charId] || 1) * (FT.wpn === 1 ? GUN_SLOW : 1) * (runeHas(FT, 'agility') ? AGILITY_MUL : 1);
// Ground: accelerate toward the stick's direction at run speed (block: slower); extra speed from a hop or a pad bleeds off slowly
export function arenaDrive(mul, stride) {
  if (stride) { const s = hsp(); FT.phase += s * Math.PI * 2 / (s > S.FA.walkMax * 1.05 ? 2.6 : 1.1); }   // a moving attack: the legs keep striding
  withLaunch(() => drive(mul));
}
function drive(mul) {
  const max = runMax() * mul * (FT.blocking ? 0.45 : 1), sp = hsp();
  if (sp > max * 1.02 && IN.mag > 0.2) {
    const ns = Math.max(max, sp - S.FA.friction * 0.6), cur = Math.atan2(FT.vel.x, FT.vel.z), a = cur + Math.max(-0.1, Math.min(0.1, wrap(IN.ang - cur)));
    FT.vel.x = Math.sin(a) * ns; FT.vel.z = Math.cos(a) * ns; return;
  }
  const tx = IN.x * max, tz = IN.z * max, dx = tx - FT.vel.x, dz = tz - FT.vel.z, dl = Math.hypot(dx, dz), a = max / (IN.mag > 0.2 ? 6 : 4);
  if (dl > a) { FT.vel.x += dx / dl * a; FT.vel.z += dz / dl * a; } else { FT.vel.x = tx; FT.vel.z = tz; }
}
const BHOP_CAP = 5;   // strafing (circling) can build speed up to this many times the run (Source-style)
// Air: normal control up to run speed; past it, Quake-style strafing (only speed along the wish direction is capped,
// so turning while strafing builds speed). No air friction.
export function arenaAirMove() { if (IN.mag >= 0.2) withLaunch(airMove); }
function airMove() {
  const wx = IN.x / IN.mag, wz = IN.z / IN.mag, max = runMax() * (FT.blocking ? 0.6 : 1), sp = hsp();
  if (sp < max) {
    const tx = wx * max, tz = wz * max, dx = tx - FT.vel.x, dz = tz - FT.vel.z, dl = Math.hypot(dx, dz), a = max / 14;
    if (dl > a) { FT.vel.x += dx / dl * a; FT.vel.z += dz / dl * a; } else { FT.vel.x = tx; FT.vel.z = tz; }
  } else {
    const add = max * 0.14 - (FT.vel.x * wx + FT.vel.z * wz);
    if (add > 0) { const a = Math.min(add, max * 0.1); FT.vel.x += wx * a; FT.vel.z += wz * a; }
  }
  const s2 = hsp(), cap = max * BHOP_CAP; if (s2 > cap) { FT.vel.x *= cap / s2; FT.vel.z *= cap / s2; }
}
// Jumps: a short jump squat (keeps the speed you had). Space still held when it ends: a full hop, else a short hop;
// letting go early in the rise also cuts it to a short hop. A dodge during the squat is a wavedash.
const JSQ = () => Math.min(4, S.FA.jumpSquat || 3);
function jump() { setState('jumpsquat'); }
function hop() {
  FT.vel.y = held('jump') ? S.FA.fullHop : S.FA.shortHop; FT.shCut = !held('jump'); FT.grounded = false; FT.jumps = S.FA.maxJumps - 1; FT.ff = false;
  setState('air'); FT.airAnim = 'jump'; FT.airF = 0;
  dustRing(8, 1.5); if (!sfx(SOUNDS_COMMON.jump, 0.4)) sfxHop(1);
}
const DJ_TURN = 0.6;
function djump() {
  FT.vel.y = S.FA.djump; FT.jumps--; FT.ff = false;
  if (IN.mag > 0.2) withLaunch(() => {   // never slows you: below 0.9x run it redirects to the stick, faster it only turns DJ_TURN toward it
    const sp = hsp(), base = runMax() * 0.9;
    const a = sp < base ? IN.ang : Math.atan2(FT.vel.x, FT.vel.z) + Math.max(-DJ_TURN, Math.min(DJ_TURN, wrap(IN.ang - Math.atan2(FT.vel.x, FT.vel.z))));
    const s = Math.max(sp, base); FT.vel.x = Math.sin(a) * s; FT.vel.z = Math.cos(a) * s;
  });
  FT.shCut = false; setState('air'); FT.airAnim = FT.wpn === 1 ? 'jump' : 'djump'; FT.airF = 0;   // weapon out: the plain jump, not the flip (it spins the legs under the aimed torso)
  dustRing(10, 2); if (!sfx(SOUNDS_COMMON.jump, 0.4, 1.12)) sfxHop(1.35); voice('djump', 0.5);
}
// GunZ-style wall movement. Jumping at a wall in the air: moving along it, a wall-run (the body tips sideways, gravity
// eases for up to 80 frames); into it or standing still, a wall-climb (up to 30 frames, vaulting over the top if it
// gets there). Jump again during either to kick off: away from the wall, high, keeping the run's speed. Three per air
// time (reset on landing).
const _wp = new THREE.Vector3();
function wallProbe() {   // a wall within about half a metre of the body (running alongside it, not pressed into it)
  let best = 0; _wp.set(FT.pos.x, FT.pos.y + 1, FT.pos.z);
  sphereVsWorld(_wp, 0.9, (nx, ny, nz, pen) => { const hl = Math.hypot(nx, nz); if (Math.abs(ny) > 0.55 || hl < 1e-4 || pen <= best) return; best = pen; FT.wallNx = nx / hl; FT.wallNz = nz / hl; });
  return best > 0;
}
// Running along the wall (moving within WR_INTO of its line, not facing into it): a wall-run at the full speed you came
// in with. Moving or facing at it: a wall jump instead. (The wall has already taken the speed into it off the velocity
// when touching: FT.wallIn remembers it.)
const WR_INTO = 0.64, WR_FACE = 0.82;
function wallStart() {
  const nx = FT.wallNx, nz = FT.wallNz, vn = FT.vel.x * nx + FT.vel.z * nz, tx = FT.vel.x - vn * nx, tz = FT.vel.z - vn * nz, ts = Math.hypot(tx, tz);
  const vIn = Math.max(-vn, FT.t - FT.wallT < 8 ? FT.wallIn || 0 : 0), sp = Math.hypot(ts, vIn);
  const faceIn = -(Math.sin(FT.yaw) * nx + Math.cos(FT.yaw) * nz);
  if (ts < 0.03 || vIn / Math.max(sp, 1e-6) > WR_INTO || faceIn > WR_FACE) { FT.move = null; wallJump(); return; }
  FT.wallJ++; FT.ff = false; FT.move = null; FT.wallT = FT.t;
  FT.wrDx = tx / ts; FT.wrDz = tz / ts; FT.wrS = Math.max(sp, runMax() * 1.05); FT.vel.y = 0.15; setState('wallrun');
  FT.wrRoll = (nx * Math.cos(FT.yaw) - nz * Math.sin(FT.yaw)) > 0 ? -0.75 : 0.75;
  sfxScuff(); dustRing(6, 1.2);
}
function wallLogic() {
  const nx = FT.wallNx, nz = FT.wallNz, run = FT.state === 'wallrun';
  const toAir = () => { setState('air'); FT.airAnim = 'fall'; FT.airF = 99; };
  if (took('jump')) {   // kick off
    const k = run ? 1 : 0;   // a wall-run's kick keeps all its speed
    FT.vel.set(nx * 0.3 + (run ? FT.wrDx * FT.wrS * k : 0), S.FA.djump * 1.05, nz * 0.3 + (run ? FT.wrDz * FT.wrS * k : 0));
    FT.wallT = -99; setState('air'); FT.airAnim = run ? 'djump' : 'walljump'; FT.airF = 0;
    dustRing(8, 1.6); sfxScuff(); if (!sfx(SOUNDS_COMMON.jump, 0.4, 1.1)) sfxHop(1.2);
    return;
  }
  if (FT.t - FT.wallT > 3) {   // off the end of the wall (a climb: over the top)
    if (!run) FT.vel.set(-nx * 0.14, 0.17, -nz * 0.14);
    toAir(); return;
  }
  if (run) {
    FT.yaw = Math.atan2(FT.wrDx, FT.wrDz);
    FT.vel.x = FT.wrDx * FT.wrS - nx * 0.04; FT.vel.z = FT.wrDz * FT.wrS - nz * 0.04;   // (a little into the wall: stays on it)
    FT.vel.y -= S.FA.gravity * 0.22;
    FT.phase += FT.wrS * Math.PI * 2 / 2.6;
    if (FT.f >= 80 || FT.vel.y < -0.14) toAir();
  } else {
    FT.yaw = Math.atan2(-nx, -nz);
    FT.vel.set(-nx * 0.05, Math.max(0.04, 0.2 - FT.f * 0.0055), -nz * 0.05);
    if (FT.f >= 30) toAir();
  }
  if ((FT.t & 3) === 0) kickDust(1, 0.6);
}
function wallJump() {   // off the wall at the speed you hit it with (at least a small push), keeping the speed along it
  const k = IN.mag > 0.2 ? 0.08 : 0, nx = FT.wallNx, nz = FT.wallNz, vn = FT.vel.x * nx + FT.vel.z * nz;
  const out = Math.max(0.24, Math.abs(vn), FT.t - FT.wallT < 8 ? (FT.wallIn || 0) * 0.9 : 0);
  FT.vel.set(FT.vel.x - vn * nx + nx * out + IN.x * k, S.FA.djump * 0.95, FT.vel.z - vn * nz + nz * out + IN.z * k);
  FT.wallJ++; FT.wallT = -99; FT.ff = false;
  setState('air'); FT.airAnim = 'walljump'; FT.airF = 0;
  dustRing(8, 1.6); sfxScuff(); say('Wall jump');
}
// Dodges: they go far, but 50 frames apart at least, at most 3 in any 8 seconds, and attacks stay locked for a while
// after (DODGE_LOCK frames from the start; moving is free). Wavedashes don't count.
const DODGE_CD = 50, DODGE_WIN = 480, DODGE_LOCK = 36;
export const dodgesLeft = F => 3 - [F.dg0, F.dg1, F.dg2].filter(t => t != null && F.t - t < DODGE_WIN).length;
const canDodge = () => !(FT.dodgeCD > 0) && dodgesLeft(FT) > 0;
function useDodge() { FT.dodgeCD = DODGE_CD; FT.dg0 = FT.dg1; FT.dg1 = FT.dg2; FT.dg2 = FT.t; FT.atkLock = DODGE_LOCK; }
function airDodge() {
  FT.adUsed = true; useDodge();
  const a = IN.mag > 0.2 ? IN.ang : FT.yaw;
  FT.vel.set(Math.sin(a) * 0.52, 0.05, Math.cos(a) * 0.52); FT.ff = false;
  setState('airdodge'); sfxScuff();
}
function dodge() {   // a roll in the stick's direction (none: a backstep), ending facing the crosshair
  if (IN.mag < 0.2) IN.ang = FT.yaw + Math.PI;
  startRoll(); FT.rollEnd = IN.ay; useDodge();
}
// An L-cancelled or hitfallen aerial (physics.js): every melee cooldown is gone, straight into a jab or a smash
export function arenaLCancel() { FT.jabOn = false; FT.jabFin = false; FT.hamSwing = false; FT.meleeCD = 0; }
// Landing from a jump, a fall or an air dodge: straight back to running (no landing lag); Space held hops again
export function arenaLand() {
  FT.vel.y = 0; FT.grounded = true; FT.ff = false; FT.jumps = S.FA.maxJumps; FT.kbN = 0; FT.adUsed = false; FT.wallJ = 0; FT.sideUsed = false;
  if (held('jump')) { jump(); return; }
  setState(hsp() > 0.02 ? 'run' : 'idle');
  const v = Math.min(1, hsp() / 0.3); if (!sfx(SOUNDS_COMMON.land, 0.2 + v * 0.2)) sfxScuff();
}
function launchPad(p) {
  const g = S.FA.gravity, dy = p.to.y - FT.pos.y, H = Math.max(0, dy) + p.arc, vy = Math.sqrt(2 * g * H);
  const T = vy / g + Math.sqrt(2 * Math.max(0.01, H - dy) / g);
  FT.vel.set((p.to.x - FT.pos.x) / T, vy, (p.to.z - FT.pos.z) / T);
  FT.grounded = false; FT.jumps = S.FA.maxJumps; FT.adUsed = false; FT.padT = 30; FT.kbN = 0;
  setState('air'); FT.airAnim = 'jump'; FT.airF = 0;
  spawnRing(FT.pos, 1.2); if (!sfxAt('aPad', FT.pos, 0.35)) sfxHop(0.7);
}

// ---------- Attacks and abilities ----------
// Moves the legs keep running through (and that keep the fighter moving): jabs, tilts, rapid jabs
export const arenaMobile = () => S.arena && FT.grounded && /^(jab|ftilt|utilt|rapid)/.test(FT.moveName || '');
const usable = n => S.MOVES[n] && !(S.MOVES[n].hb && S.MOVES[n].hb.length === 0 && !S.MOVES[n].tick);   // (only for the jab string: specials and grabs often carry no hitboxes of their own)
// Melee in arena (left click): a jab string, three hits (Ganno and the Baron: two). The last hit knocks back harder
// (hitboxes.js, FT.jabFin), and when the string ends melee cools down: JAB_CD_HIT if any of it connected, JAB_CD_MISS if
// it whiffed. An air attack (neutral air) counts as a one-hit string.
const JAB_CD_HIT = 45, JAB_CD_MISS = 62;
const STRING = { baron: ['jab1', 'jab2'], ganno: ['jab1', 'jab2'] };
function jabString() {
  const s = STRING[S.charId]; if (s) return s.filter(n => S.MOVES[n]);
  return ['jab1', 'jab2', usable('jab3') ? 'jab3' : 'ftilt'].filter(n => S.MOVES[n]);
}
function startString(n) { FT.jabOn = true; FT.jabHit = false; FT.jabI = 0; const s = jabString(); FT.jabFin = n !== 'nair' && s.length === 1; return go(n); }
// Ability cooldowns in arena mode (frames, from when it's used), on top of the move's own timing
const ABIL_CD = { spark: { sspecial: 90 } };
const HOP_UP = new Set();   // fighters whose grounded up special is swapped for the air one (none: the ground versions play on the ground)
// Aim assist for melee: snap to someone close in front
function assist() {
  let best = null, bd = 2.8 * 2.8;
  for (const C of FIGHTERS) {
    if (C === ACTIVE || C.ft.dying || C.ft.dead) continue;
    const dx = C.pos.x - FT.pos.x, dz = C.pos.z - FT.pos.z, d = dx * dx + dz * dz;
    if (d < bd && Math.abs(C.pos.y - FT.pos.y) < 2 && Math.abs(wrap(Math.atan2(dx, dz) - FT.yaw)) < 0.8) { bd = d; best = C; }
  }
  if (best) FT.yaw = Math.atan2(best.pos.x - FT.pos.x, best.pos.z - FT.pos.z);
}
function go(n) {
  if (!S.MOVES[n]) return false; FT.yaw = IN.ay; BUF.spec = 0; assist(); startMove(n); lungeStart(n);
  if (S.charId === 'spark' && /^dspecial/.test(n)) sfxAt('aReflector', FT.pos, 0.5);
  return true;
}
// Spark's Static Field, held, sends a projectile or bullet back at whoever fired it (takeHit.js), as an energy shot
// with that hit's damage
export function arenaReflect(m) {
  const A = m.from != null ? bySlot(m.from) : null;
  _o.copy(FT.pos).y += 1;
  if (A) _dir.set(A.pos.x - _o.x, A.pos.y + 1 - _o.y, A.pos.z - _o.z).normalize(); else _dir.set(Math.sin(FT.yaw), 0, Math.cos(FT.yaw));
  _o.addScaledVector(_dir, 0.8);
  fireShot(_o, _dir, 1.1, 60, Math.max(3, m.dmg || 0), 2);
  sfxAt('aReflector', FT.pos, 0.6);
}
// ---------- Homing for aerials and dash specials ----------
// Lining up an aerial with someone strafing in 3D is near impossible, so an aerial started with someone in a cone in
// front (within AER_R) steers toward where they'll be when its hitbox comes out: the facing turns (a capped rate) and
// the drift bends (capped acceleration) to arrive about a metre from them, with a little vertical correction. Once
// the hitbox is out it stops: anyone who moves sharply enough still gets away. Dash specials (Donny's Comet Rush,
// Dave's rocket) turn toward their target at a capped rate for the whole dash, bending their flight with them.
const AER_R = 5.5, AER_CONE = 1.1, DASH_R = 16, DASH_CONE = 0.75;
const DASHES = { donny: /^sspecial/, dave: /^sspecial/ };
function pickTarget(range, cone) {
  let best = null, bs = Infinity;
  for (const C of FIGHTERS) {
    if (C === ACTIVE || C.ft.dying || C.ft.dead) continue;
    const dx = C.pos.x - FT.pos.x, dz = C.pos.z - FT.pos.z, d = Math.hypot(dx, dz), a = Math.abs(wrap(Math.atan2(dx, dz) - FT.yaw));
    if (d > range || a > cone || Math.abs(C.pos.y - FT.pos.y) > 4) continue;
    const s = d * (1 + a); if (s < bs) { bs = s; best = C; }
  }
  return best;
}
function lungeStart(n) {
  FT.lungeS = null;
  const m = S.MOVES[n]; if (!m) return;
  const dash = DASHES[S.charId] && DASHES[S.charId].test(n);
  if (!(m.air && !m.special) && !dash) return;
  const T = pickTarget(dash ? DASH_R : AER_R, dash ? DASH_CONE : AER_CONE); if (!T) return;
  FT.lungeS = T.slot; FT.lungeD = dash;
  FT.lungeF = m.hb && m.hb.length ? Math.min(...m.hb.map(h => h.f[0])) : 8;   // the first active frame
  FT.lungeE = m.hb && m.hb.length ? Math.min(FT.lungeF + 14, Math.max(...m.hb.map(h => h.f[1]))) : FT.lungeF;   // homes while the hitbox is out
}
export function arenaLunge(f) {
  if (FT.lungeS == null) return;
  const T = bySlot(FT.lungeS), mv = FT.moveName || '';
  if (!T || T.ft.dying || (FT.state !== 'attack' && FT.state !== 'aerial') || (FT.lungeD ? !DASHES[S.charId].test(mv) : f > FT.lungeE || FT.hit.size > 0)) { FT.lungeS = null; return; }   // (stops once it connects)
  const left = Math.max(1, FT.lungeF - f), k = FT.lungeD ? 6 : left;   // frames until the hit
  const px = T.pos.x + T.vel.x * k, pz = T.pos.z + T.vel.z * k, dx = px - FT.pos.x, dz = pz - FT.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return;
  const turn = Math.max(-0.22, Math.min(0.22, wrap(Math.atan2(dx, dz) - FT.yaw))) * (FT.lungeD ? 0.25 : 1);
  FT.yaw += turn;
  if (FT.lungeD) { const c = Math.cos(turn), s = Math.sin(turn), x = FT.vel.x, z = FT.vel.z; FT.vel.x = x * c + z * s; FT.vel.z = -x * s + z * c; return; }
  // aerial: drift to arrive ~1 m short of where they'll be, and nudge the height toward theirs
  const want = Math.max(0, d - 1.0), vmax = Math.max(runMax() * 1.6, Math.hypot(T.vel.x, T.vel.z) + 0.08), tx = dx / d * Math.min(vmax, want / left), tz = dz / d * Math.min(vmax, want / left);
  const ex = tx - FT.vel.x, ez = tz - FT.vel.z, el = Math.hypot(ex, ez), acc = 0.07;
  if (el > acc) { FT.vel.x += ex / el * acc; FT.vel.z += ez / el * acc; } else { FT.vel.x = tx; FT.vel.z = tz; }
  const h = (CHARS[T.charId] || {}).height || 1.72, py = T.pos.y + T.vel.y * left + h * 0.45, dy = py - (FT.pos.y + 0.9);
  FT.vel.y += Math.max(-0.03, Math.min(0.03, dy / left * 0.4));
}
function setWeapon(w) {
  if (w === FT.wpn) return;
  if (w === 2 && !FT.pick) { if (ACTIVE === LOCAL) say('No pickup'); return; }
  if (w === 1 && !GUNS[S.charId]) { if (ACTIVE === LOCAL) say('No weapon: melee only'); return; }
  FT.wpn = w; FT.bow = 0; FT.burstN = 0; if (ACTIVE === LOCAL) say(w === 2 ? WEAPONS[FT.pick.id].name : w ? GUNS[S.charId].name : 'Melee');
}
function actions(ground) {
  if (took('wpn0')) setWeapon(0); if (took('wpn1')) setWeapon(1); if (took('wpn2')) setWeapon(2);
  if (FT.atkLock > 0) return false;   // just dodged: no attacks yet
  if (FT.bomb > 0 && (BUF.ab4 > 0 || BUF.atk > 0 || BUF.smash > 0) && S.MOVES.itemThrow) {   // holding a bomb: throw it where you look
    FT.throwHard = BUF.smash > 0; BUF.ab4 = BUF.atk = BUF.smash = 0;
    FT.throwDir = IN.ap > 0.6 ? 'up' : IN.ap < -0.6 ? 'down' : 'fwd'; FT.yaw = IN.ay;
    startMove(!ground && S.MOVES.itemThrowAir ? 'itemThrowAir' : 'itemThrow'); return true;
  }
  const ab = took('ab1') ? 'nspecial' : took('ab2') ? 'sspecial' : took('ab3') ? 'uspecial' : took('ab4') ? 'dspecial' : null;
  if (ab && (FT['cd_' + ab] > 0)) { if (ACTIVE === LOCAL) say('Not ready'); }   // still cooling down (ABIL_CD)
  else if (ab && !(ab === 'sspecial' && !ground && FT.sideUsed)) {
    const cd = (ABIL_CD[S.charId] || {})[ab]; if (cd) FT['cd_' + ab] = cd;
    if (ab === 'sspecial' && !ground) FT.sideUsed = true;
    if (ab === 'uspecial' && ground && HOP_UP.has(S.charId) && S.MOVES.uspecialAir) {   // a ground spin that stays put: hop into the air version, which rises
      FT.grounded = false; FT.vel.y = Math.max(FT.vel.y, 0.1); FT.pos.y += 0.05; FT.ff = false;
      return go('uspecialAir');
    }
    if (go(!ground && S.MOVES[ab + 'Air'] ? ab + 'Air' : ab)) return true;
  }
  if (ground && took('grab')) return go(hsp() > runMax() * 0.7 && S.MOVES.dashgrab ? 'dashgrab' : 'grab');
  if (took('smash')) return go(ground ? (IN.ap > 0.5 ? 'usmash' : IN.ap < -0.55 ? 'dsmash' : 'fsmash') : (IN.ap > 0.45 ? 'uair' : IN.ap < -0.45 ? 'dair' : 'fair'));
  if (FT.wpn === 2 && FT.pick && FT.pick.id === 'ham' && took('atk')) {   // the Ham: one big swing (a one-hit string for the cooldown)
    if (FT.jabOn || FT.meleeCD > 0) return false;
    const n = ground ? 'ftilt' : S.MOVES.fair ? 'fair' : 'nair';
    FT.jabOn = true; FT.jabHit = false; FT.jabI = 99; FT.jabFin = true; FT.hamSwing = true; FT.hamUsed = false;
    return go(n);
  }
  if (FT.wpn !== 1 && took('atk')) {
    if (FT.jabOn || FT.meleeCD > 0) return false;   // mid-string, or cooling down
    return ground ? startString(jabString()[0] || 'jab1') : startString('nair');
  }
  return false;
}
// During a ground attack: the jab string (jab, jab, jab / forward tilt) on repeated clicks
export function arenaAttack(m, f) {
  if (!FT.jabOn || FT.wpn === 1) return false;
  const s = jabString(), i = FT.jabI | 0, nx = s[i + 1];
  if (!nx || FT.moveName !== s[i]) return false;
  const from = m.next ? m.next[1] : Math.ceil((m.iasa || m.total) * 0.5);
  if (f >= from && took('atk')) { if (FT.hit.size) FT.jabHit = true; FT.jabI = i + 1; FT.jabFin = i + 1 === s.length - 1; startMove(nx); return true; }
  return false;
}
// Past a move's interruptible frame: jump, dodge, the next attack or ability, or just run off
export function arenaCancel(m) {
  if (took('jump')) { jump(); return true; }
  if (took('dodge')) { dodge(); return true; }
  if (actions(true)) return true;
  if (IN.mag > 0.25 && !m.then && !m.loop && (!m.special || m.arenaIasa)) { setState('run'); return true; }   // moves that lead on (a dash's strike, a charge) play out
  return false;
}
export function arenaAirCancel() {
  if (took('jump')) { if (FT.wallJ < 3 && (FT.t - FT.wallT < 8 || wallProbe())) { wallStart(); return true; } if (FT.jumps > 0) { djump(); return true; } }
  if (BUF.dodge > 0 && !FT.adUsed && canDodge()) { BUF.dodge = 0; airDodge(); return true; }
  return actions(false);
}

// ---------- The state machine's arena states (stateMachine.js calls this first; true: handled) ----------
export function arenaLogic() {
  const st = FT.state;
  switch (st) {
    case 'idle': case 'walk': case 'run': case 'dash': case 'turn': case 'skid': case 'crouch': {
      FT.yaw = IN.ay;                                   // the body faces the crosshair
      FT.blocking = held('block') && FT.shield > 4;
      const kb = launch() > 0.12;                        // being knocked back: no jumping or dodging out of it
      if (!kb && took('jump')) { jump(); return true; }
      if (!kb && BUF.dodge > 0 && canDodge()) { BUF.dodge = 0; dodge(); return true; }
      if (actions(true)) return true;
      arenaDrive(1);
      const s = hsp(), want = s < 0.01 && IN.mag < 0.2 ? 'idle' : s < S.FA.walkMax * 1.05 ? 'walk' : 'run';
      if (want !== st) setState(want);
      FT.phase += s * Math.PI * 2 / (want === 'run' ? 2.6 : 1.1);
      if (want === 'run' && (FT.t & 7) === 0) kickDust(1, 0.8);
      return true;
    }
    case 'air': {
      const kb = launch() > 0.12;
      if (kb && took('dodge')) FT.techAt = FT.t;        // knocked back: dodge just before a wall to tech it
      FT.yaw = IN.ay;
      FT.blocking = held('block') && FT.shield > 4;
      if (!(kb ? actions(false) : arenaAirCancel())) { arenaAirMove(); gravity(); }
      return true;
    }
    case 'airdodge': {
      if (FT.f > 3) { FT.vel.x *= 0.93; FT.vel.z *= 0.93; }
      FT.vel.y -= S.FA.gravity * 0.4;
      if (FT.f >= 18) { setState('air'); FT.airAnim = 'fall'; FT.airF = 99; }
      return true;
    }
    case 'roll': if (!FT.rollClip && FT.f >= 18) { setState('idle'); return true; } return false;
    case 'jumpsquat': {                                  // keeps its speed; a dodge now is a wavedash
      FT.yaw = IN.ay;
      if (took('dodge')) { wavedash(); return true; }
      if (FT.f >= JSQ()) hop();
      return true;
    }
    case 'ride': rideLogic(); return true;                                    // in a vehicle (world.js)
    case 'wallrun': case 'wallclimb': wallLogic(); return true;
    case 'hitstun': if (took('dodge')) FT.techAt = FT.t; return false;     // dodge = tech (floor or wall)
    case 'down': if (took('dodge')) BUF.shield = 6; return false;          // getting up: dodge rolls
    case 'hold': {                                                          // Q or F throws, by where you look
      if (FT.pf > 0 || !(took('smash') || took('grab'))) return false;
      const back = IN.mag > 0.3 && Math.abs(wrap(IN.ang - FT.yaw)) > 1.95;
      startMove(IN.ap > 0.5 ? 'uthrow' : IN.ap < -0.5 ? 'dthrow' : back ? 'bthrow' : 'fthrow');
      return true;
    }
  }
  return false;
}

// ---------- Per-fighter tick (fighter.js, before the state machine) ----------
export function arenaTick() {
  if (!FT.hpMax) initFT();
  if (ACTIVE === FIGHTERS[0]) worldTick();   // Red Mesa's pickups, rockets, vehicles, citizens (once a frame)
  fighterWorld();
  if (FT.dying > 0) {
    FT.inv = Math.max(FT.inv, 2);
    if (--FT.dying === 0) { const at = FT.pos.clone(); at.y += 1; koBurst(at); respawn(false); return; }
  }
  if (ACTIVE === FIGHTERS[0]) for (const k of ARENA.packs) if (k.t > 0) k.t--;   // once a frame, in the same place on every machine
  if (FT.padT > 0) FT.padT--;
  if (FT.gunCD > 0) FT.gunCD--;
  if (FT.dodgeCD > 0) FT.dodgeCD--;
  for (const k of ['cd_nspecial', 'cd_sspecial', 'cd_uspecial', 'cd_dspecial']) if (FT[k] > 0) FT[k]--;
  if (FT.atkLock > 0) FT.atkLock--;
  if (FT.meleeCD > 0) FT.meleeCD--;
  if (FT.jabOn) {   // the jab string: note any hit; when it ends, melee cools down (longer after a whiff)
    if (FT.hit.size) FT.jabHit = true;
    const s = jabString(), inString = (FT.state === 'attack' || FT.state === 'aerial') && (s.includes(FT.moveName) || FT.moveName === 'nair');
    if (!inString && !(FT.hamSwing && (FT.state === 'attack' || FT.state === 'aerial'))) { FT.jabOn = false; FT.jabFin = false; FT.hamSwing = false; FT.meleeCDmax = FT.meleeCD = FT.jabHit ? JAB_CD_HIT : JAB_CD_MISS; }
  }
  if (FT.shCut && FT.state === 'air' && FT.airAnim === 'jump' && FT.vel.y > 0 && !held('jump') && FT.airF <= 8) {   // let go early: a short hop
    FT.vel.y = Math.min(FT.vel.y, Math.max(0, S.FA.shortHop - S.FA.gravity * FT.airF)); FT.shCut = false;
  }
  const loco = LOCO.has(FT.state);
  if (!loco) FT.blocking = false;
  if (FT.blocking) FT.shield = Math.max(0, FT.shield - 0.05);
  if (FT.grounded && FT.padT <= 0 && !FT.dying) for (const p of ARENA.pads)
    if ((FT.pos.x - p.x) ** 2 + (FT.pos.z - p.z) ** 2 < 1.7 && Math.abs(FT.pos.y - p.y) < 0.5) { launchPad(p); break; }
  for (const k of ARENA.packs)
    if (k.t <= 0 && FT.hp < FT.hpMax && !FT.dying && (FT.pos.x - k.x) ** 2 + (FT.pos.z - k.z) ** 2 < 1.6 && Math.abs(FT.pos.y - k.y) < 1.3) {
      FT.hp = Math.min(FT.hpMax, FT.hp + k.heal); k.t = 900; if (!sfxAt('aHealth', FT.pos, 0.55)) sfx(SOUNDS_COMMON.jump, 0.3, 1.6); if (ACTIVE === LOCAL) say('+' + k.heal + ' health');
    }
  // the upper body's own clip over the running legs: the guard, or the weapon
  FT.upC = null;
  if (FT.blocking && loco) { FT.upC = 'shield'; FT.upT = FT.t % Math.max(1, clipLen('shield')); }
  weapon(loco || rideArmed());   // (the Warthog's passenger seat: their own weapon, aimed from the seat)
}
// The weapons, at full speed: Spark's laser gun (hold to fire), Boy From Pluto's bow (hold to draw, let go to shoot),
// and the guns in GUNS (hold to fire; they reload on their own when empty, or after a pause)
function weapon(loco) {
  if (FT.wpn === 2) { pickWeapon(loco); return; }
  if (FT.wpn !== 1) return;
  const G = GUNS[S.charId] || {};
  if (G.mag && FT.ammo == null) FT.ammo = G.mag;
  if (FT.reloadT > 0 && --FT.reloadT === 0) { FT.ammo = G.mag; if (G.csnd) sfxAt(G.csnd, FT.pos, 0.5); }   // cocked once reloaded
  if (!loco) { FT.bow = 0; FT.burstN = 0; return; }
  BUF.atk = 0;
  const M = S.MOVES, cl = n => M[n] && M[n].clip;
  if (G.kind) {
    const a = aimPose(G); FT.upC = a.c; FT.upT = a.t;
    if (G.mag) {
      const reload = () => { FT.reloadT = G.reload; if (G.rsnd) sfxAt(G.rsnd, FT.pos, 0.5); };
      if (BUF.reload > 0 && FT.ammo < G.mag && !(FT.reloadT > 0)) { BUF.reload = 0; reload(); }   // T: reload now
      else if (FT.ammo <= 0 && !(FT.reloadT > 0)) reload();
      else if (FT.ammo < G.mag && !(FT.reloadT > 0) && !held('atk') && FT.t - FT.shotT > 150) reload();
      if (G.pump && FT.ammo > 0 && !(FT.reloadT > 0)) { const d = FT.t - FT.shotT; if (d === 12) sfxAt('aPumpBack', FT.pos, 0.45); else if (d === 20) sfxAt('aPumpFwd', FT.pos, 0.45); }   // topping up
      if (held('atk') && !(FT.atkLock > 0) && FT.gunCD <= 0 && !(FT.reloadT > 0) && FT.ammo > 0) { FT.ammo--; FT.gunCD = G.cd; FT.shotT = FT.t; fireScan(G); }
    } else {
      if (held('atk') && !(FT.atkLock > 0) && FT.gunCD <= 0 && !(FT.burstN > 0)) { FT.burstN = G.burst; FT.gunCD = G.cd; FT.shotT = FT.t - G.gap; }
      if (FT.burstN > 0 && FT.t - FT.shotT >= G.gap) { FT.burstN--; FT.shotT = FT.t; fireFlame(G); }
    }
  } else if (S.charId === 'spark') {
    if (held('atk') && FT.gunCD <= 0) { FT.gunCD = 9; FT.shotT = FT.t; fireBolt(); }
    const c = cl('nspecialLoop');
    if (c) { FT.upC = c; FT.upT = FT.t - FT.shotT < 20 ? (FT.t - FT.shotT) % Math.max(1, clipLen(c)) : 0; }   // held up, aimed
  } else if (S.charId === 'pluto') {
    const c0 = cl('nspecial'), c1 = cl('nspecialLoop'), c2 = cl('nspecialEnd'), n0 = clipLen(c0);
    if (held('atk') && (FT.bow > 0 || FT.gunCD <= 0)) {   // a short draw: full in half a second, a new arrow every 10 frames at most
      FT.bow = Math.min(BOW_FULL, (FT.bow || 0) + 1);
      if (FT.bow === 1) sfxAt('aBowPull', FT.pos, 0.45);
      if (FT.bow < n0) { FT.upC = c0; FT.upT = FT.bow; } else { FT.upC = c1; FT.upT = (FT.bow - n0) % Math.max(1, clipLen(c1)); }
    } else if (FT.bow > 0) { fireArrow(Math.min(1, FT.bow / BOW_FULL)); FT.bow = 0; FT.shotT = FT.t; FT.gunCD = 10; }
    if (!FT.bow && c2 && FT.t - FT.shotT < clipLen(c2)) { FT.upC = c2; FT.upT = FT.t - FT.shotT; }
  }
}
// The picked-up weapon (world.js). The Rocket Launcher: click fires (4 rockets, then it's gone). The Ham swings in actions().
const ROCKET_CD = 48;
function pickWeapon(loco) {
  const P = FT.pick;
  if (!P) { FT.wpn = 0; return; }
  if (P.id !== 'rocket' || !loco) return;
  BUF.atk = 0;
  const a = aimPose({}); FT.upC = a.c; FT.upT = a.t;
  if (held('atk') && !(FT.atkLock > 0) && FT.gunCD <= 0 && P.n > 0) {
    P.n--; FT.gunCD = ROCKET_CD; FT.shotT = FT.t;
    jointWorld('fistR', _o); _o.y += 0.25;
    if (IN.tp && (IN.tp[0] || IN.tp[2])) _dir.set(IN.tp[0] - _o.x, IN.tp[1] - _o.y, IN.tp[2] - _o.z).normalize();
    else _dir.set(Math.cos(IN.ap || 0) * Math.sin(FT.yaw), Math.sin(IN.ap || 0), Math.cos(IN.ap || 0) * Math.cos(FT.yaw));
    fireRocket(_o.clone().addScaledVector(_dir, 0.6), _dir.clone(), ACTIVE.slot);
    if (P.n <= 0) { dropPick(); if (ACTIVE === LOCAL) say('Out of rockets'); }
  }
}
// The upper body's pose with a gun out (placeholder): the arm out from a jab's strike (Dave: his fireball push)
function aimPose(G) {
  if (G.pose && S.GLB.clips) {   // an authored hold: its pose plays on the upper body (made into a one-frame clip on first use)
    const c = 'hold_' + S.charId; if (!S.GLB.clips[c]) S.GLB.clips[c] = makePoseClip(S.GLB, c, G.pose.bones);
    return { c, t: 0 };
  }
  if (G.hold) return { c: 'idle', t: FT.t % Math.max(1, clipLen('idle')) };   // held in both hands: the arms are placed by arenaHoldGun
  if (S.charId === 'spark' && S.MOVES.nspecialLoop) {   // his laser: the blaster pose, flickering on each shot
    const c = S.MOVES.nspecialLoop.clip; return { c, t: FT.t - FT.shotT < 12 ? (FT.t - FT.shotT) % Math.max(1, clipLen(c)) : 0 };
  }
  const m = S.charId === 'dave' && S.MOVES.nspecial ? S.MOVES.nspecial : S.MOVES.jab1;
  const c = m && m.clip, f = m ? (m.shots && m.shots[0]) || (m.hb && m.hb[0] && m.hb[0].f[0]) || 4 : 0;
  const kick = FT.t - FT.shotT < 6 ? 2 - (FT.t - FT.shotT) / 3 : 0;   // a little recoil
  return { c, t: Math.max(0, f - 1 - kick) };
}
const _o = new THREE.Vector3(), _dir = new THREE.Vector3(), _end = new THREE.Vector3(), scanRay = new THREE.Raycaster();
const handOf = G => G.hand === 'both' ? (FT.t & 1 ? 'fistL' : 'fistR') : G.hand || 'fistR';
// A point on a held gun (G.hold), in world space, from the fighter's current transform and aim
const _he = new THREE.Euler();
function holdPoint(G, p, out, local) {
  const gs = (CHARS[S.charId].height || 1.72) / 1.8, H = G.hold, pitch = Math.max(-0.6, Math.min(0.6, (IN.ap || 0) * H.pitch));
  _he.set(-pitch, 0, 0);
  out.set(p[0], p[1], p[2]).multiplyScalar(gs).applyEuler(_he).add(_hp2.set(H.at[0], H.at[1], H.at[2]).multiplyScalar(gs));
  if (!local) { fRoot.updateMatrixWorld(); fRoot.localToWorld(out); }
  return pitch;
}
const _hp = new THREE.Vector3(), _hp2 = new THREE.Vector3(), _pole = new THREE.Vector3();
// Each tick after posing (fighter.js): both arms reach for the held gun's grip and back
export function arenaHoldGun() {
  ridePose();   // in a vehicle: into the seat first (world.js)
  const G = GUNS[S.charId];
  if (!G || !G.hold || FT.wpn !== 1 || !(LOCO.has(FT.state) || rideArmed()) || FT.dying || !S.GLB.ready || !S.GLB.arms) return;
  S.GLB.model.updateMatrixWorld(true);
  const [aL, aR] = S.GLB.arms, c = Math.cos(FT.yaw), s = Math.sin(FT.yaw);
  holdPoint(G, G.hold.grip, _hp); armIK(aR, _hp, _pole.set(-c * 0.8 + s * -0.2, -1, s * 0.8 + c * -0.2));   // right elbow out to his right and down
  holdPoint(G, G.hold.front, _hp); armIK(aL, _hp, _pole.set(c * 0.8 + s * -0.2, -1, -s * 0.8 + c * -0.2));   // left hand on the front grip
}
function aimFrom(hand) {
  const G = GUNS[S.charId];
  if (G && G.hold) holdPoint(G, G.hold.muzzle, _o); else jointWorld(hand, _o);
  if (IN.tp && (IN.tp[0] || IN.tp[2])) _dir.set(IN.tp[0] - _o.x, IN.tp[1] - _o.y, IN.tp[2] - _o.z).normalize();
  else _dir.set(Math.cos(IN.ap || 0) * Math.sin(FT.yaw), Math.sin(IN.ap || 0), Math.cos(IN.ap || 0) * Math.cos(FT.yaw));
  aimAssist(_o, _dir);
}
// A light aim assist for shots: a target whose chest is within a small cone of the aim (wider up close, a few degrees
// far away) pulls the shot most of the way onto it
const _t = new THREE.Vector3();
function aimAssist(o, d) {
  let best = null, bs = 1;
  for (const T of targets()) {
    const h = (CHARS[T.charId] || {}).height || 1.72;
    _t.set(T.pos.x - o.x, T.pos.y + h * 0.55 - o.y, T.pos.z - o.z);
    const dist = _t.length(); if (dist < 0.5 || dist > 60) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, _t.dot(d) / dist))), cone = Math.min(0.14, 0.045 + 0.7 / dist), s = ang / cone;
    if (s < bs) { bs = s; best = _t.clone().divideScalar(dist); }
  }
  if (best) d.lerp(best, 0.75).normalize();
}
// Where a ray from o along d meets a fighter's body (a vertical capsule), or Infinity
export function rayHits(T, o, d, max) {
  const h = ((CHARS[T.charId] || {}).height || 1.72), r = 0.75;   // generous: a bullet's "size"
  const wx = o.x - T.pos.x, wz = o.z - T.pos.z, dh = d.x * d.x + d.z * d.z;
  if (dh < 1e-6) return Infinity;
  const t = -(wx * d.x + wz * d.z) / dh, cx = wx + d.x * t, cz = wz + d.z * t, q = cx * cx + cz * cz;
  if (q > r * r || t < 0) return Infinity;
  const te = Math.max(0, t - Math.sqrt(r * r - q) / Math.sqrt(dh)), y = o.y + d.y * te;
  return te < max && y > T.pos.y + 0.15 && y < T.pos.y + h ? te : Infinity;
}
function fireScan(G) {
  aimFrom(handOf(G));
  mapColliders(); npcAlarm(_o, 25);
  const per = new Map(), ts = targets(), rx = -_dir.z, rz = _dir.x;   // right-ish and up, for the spread
  for (let i = 0; i < G.pellets; i++) {
    const sx = (srnd() - 0.5) * 2 * G.spread, sy = (srnd() - 0.5) * 2 * G.spread;
    const d = _end.set(_dir.x + rx * sx, _dir.y + sy, _dir.z + rz * sx).normalize().clone();
    scanRay.set(_o, d); scanRay.far = G.range;
    const w = scanRay.intersectObjects(colliders, false)[0];
    let best = w ? w.distance : G.range, hitT = null;
    for (const T of ts) { const t = rayHits(T, _o, d, best); if (t < best) { best = t; hitT = T; } }
    { const t = npcRay(_o, d, best, true, G.dmg * 2); if (t < best) { best = t; hitT = null; } }   // a citizen (or a body) in the way
    if (hitT) {
      const k = best <= G.near ? 1 : Math.max(0.4, 1 - 0.6 * (best - G.near) / Math.max(1, G.range - G.near));
      const e = per.get(hitT) || { dmg: 0, at: _o.clone().addScaledVector(d, best), d };
      e.dmg += G.dmg * k; per.set(hitT, e);
    }
    tracer(_o, _end.copy(_o).addScaledVector(d, best), G.tracer);
    if (i === 0 && LOCAL && LOCAL !== ACTIVE && hitT !== LOCAL && !isQuiet()) {   // a near miss whizzes past you
      const cx = LOCAL.pos.x - _o.x, cy = LOCAL.pos.y + 1 - _o.y, cz = LOCAL.pos.z - _o.z, t = Math.max(0, Math.min(best, cx * d.x + cy * d.y + cz * d.z));
      if (Math.hypot(cx - d.x * t, cy - d.y * t, cz - d.z * t) < 2.5) sfxAt('aWhiz', _t.set(_o.x + d.x * t, _o.y + d.y * t, _o.z + d.z * t), 0.55);
    }
  }
  for (const [T, e] of per) {
    const l = Math.hypot(e.d.x, e.d.z) || 1;
    if (G.dmgOnly && T.ft) queueHit(T, { dmg: Math.round(e.dmg * 10) / 10, ns: 1, proj: true });   // damage only (Spark's laser gun)
    else gearHit(T, { pos: e.at }, { dmg: Math.round(e.dmg * 10) / 10, ...G.hit, el: 'normal', dir: [e.d.x / l, e.d.z / l], g: 96 });
  }
  if (!isQuiet()) { for (let i = 0; i < 8; i++) emit(_o, new THREE.Vector3(_dir.x * 4 + rnd() - 0.5, _dir.y * 4 + rnd() - 0.5, _dir.z * 4 + rnd() - 0.5), matSpark, 0.12, 0.5, 0); }
  if (!(G.snd && sfxAt(G.snd, _o, 0.6))) { sfxHit(Math.min(1, 0.25 + G.dmg * G.pellets / 30)); sfxScuff(); }
}
function fireFlame(G) {
  aimFrom(FT.burstN & 1 ? 'fistL' : 'fistR');
  fireShot(_o, _dir, G.speed, G.life, G.dmg);
  if (!(G.snd && sfxAt(G.snd, _o, 0.4))) sfxScuff();
  sfxScuff();
}
// Effects only: bullet tracers that fade over a few frames (skipped while a rollback re-runs frames)
const TRACERS = [];
export function tracer(a, b, color) {
  if (isQuiet()) return;
  let t = TRACERS.find(t => t.life <= 0);
  if (!t) {
    if (TRACERS.length >= 24) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
    t = { m: new THREE.Line(g, new THREE.LineBasicMaterial({ transparent: true, depthWrite: false })), life: 0 }; scene.add(t.m); TRACERS.push(t);
  }
  const p = t.m.geometry.attributes.position; p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y, b.z); p.needsUpdate = true; t.m.geometry.computeBoundingSphere();
  t.m.material.color.setHex(color || 0xffffff); t.life = 1; t.m.visible = true;
}
// ---------- Weapon models (placeholders, built in code; +z is the muzzle, the grip at the origin) ----------
const gm = c => new THREE.MeshLambertMaterial({ color: c });
const MAT = { steel: gm(0x8a919e), dark: gm(0x40444d), wood: gm(0x7a4a22), brass: gm(0xc9a04a) };
function part(g, geo, mat, x, y, z, rx) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (rx) m.rotation.x = rx; m.castShadow = true; g.add(m); return m; }
const barrel = (len, r) => { const g = new THREE.CylinderGeometry(r, r, len, 10); g.rotateX(Math.PI / 2); return g; };
// A weapon from a .glb (GUNS[id].model): turned so its longest side runs along +z, sized to `len` metres, the grip
// about a third of the way from the back. FLIP: weapons that come out facing backwards (checked by eye).
// FIT: per weapon model, turned round (flip, about the vertical) and/or rolled over (roll, about the barrel)
const FIT = { donny: {} };   // as modelled: the striped end is the muzzle (forward), handles down
function fitGun(o, len, fit = {}) {
  const flip = fit.flip;
  const pivot = new THREE.Group(); pivot.add(o); o.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(o), s = b.getSize(new THREE.Vector3());
  if (s.x >= s.y && s.x >= s.z) pivot.rotation.y = Math.PI / 2; else if (s.y >= s.z) pivot.rotation.x = Math.PI / 2;
  // (after the model is lined up along z: flip turns it round about the vertical, roll turns it over about the barrel)
  const rollG = new THREE.Group(); rollG.add(pivot); rollG.rotation.set(0, flip ? Math.PI : 0, fit.roll ? Math.PI : 0);
  const outer = new THREE.Group(); outer.add(rollG); outer.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(outer), s2 = b2.getSize(new THREE.Vector3()), k = len / Math.max(1e-6, s2.z);
  pivot.scale.setScalar(k);
  rollG.position.set(-(b2.min.x + b2.max.x) / 2 * k, -(b2.min.y + b2.max.y) / 2 * k, -(b2.min.z + s2.z * (fit.grip ?? 0.33)) * k);   // grip: where the hand holds it, from the back
  return outer;
}
function gunModel(id) {
  const g = new THREE.Group(), G = GUNS[id] || {};
  if (G.model) {
    loadGlb(G.model, gg => {
      const o = fitGun(gg.scene, id === 'donny' ? 0.95 : 0.8, FIT[id]);
      o.traverse(m => { m.userData.glb = true; if (m.isMesh) m.castShadow = true; }); g.add(o);
    }, () => console.info(G.model + ' not loaded'));
    return g;
  }
  if (id === 'spark') {                       // compact blaster
    part(g, barrel(0.22, 0.022), MAT.steel, 0, 0.04, 0.14); part(g, new THREE.BoxGeometry(0.05, 0.07, 0.14), MAT.dark, 0, 0.03, 0.02);
    part(g, new THREE.BoxGeometry(0.035, 0.08, 0.04), MAT.dark, 0, -0.03, -0.02, -0.3); part(g, barrel(0.05, 0.026), new THREE.MeshBasicMaterial({ color: 0x9ff0ff }), 0, 0.04, 0.26);
  } else if (id === 'donny') {                       // pump shotgun
    part(g, barrel(0.75, 0.032), MAT.steel, 0, 0.06, 0.38); part(g, barrel(0.6, 0.026), MAT.steel, 0, 0.01, 0.34);
    part(g, new THREE.BoxGeometry(0.07, 0.09, 0.22), MAT.dark, 0, 0.03, 0.05);
    part(g, new THREE.BoxGeometry(0.06, 0.06, 0.18), MAT.wood, 0, 0.0, 0.33);
    part(g, new THREE.BoxGeometry(0.06, 0.12, 0.34), MAT.wood, 0, -0.03, -0.2, 0.15);
  } else if (id === 'baron') {                // small revolver
    part(g, barrel(0.16, 0.014), MAT.steel, 0, 0.05, 0.12);
    part(g, new THREE.CylinderGeometry(0.03, 0.03, 0.05, 8), MAT.steel, 0, 0.04, 0.03, Math.PI / 2);
    part(g, new THREE.BoxGeometry(0.03, 0.09, 0.04), MAT.wood, 0, -0.02, -0.02, -0.3);
    part(g, new THREE.BoxGeometry(0.008, 0.02, 0.008), MAT.brass, 0, 0.075, 0.19);
  } else if (id === 'ganno') {                // big wooden two-shot rifle
    part(g, barrel(1.1, 0.045), MAT.steel, -0.05, 0.08, 0.6); part(g, barrel(1.1, 0.045), MAT.steel, 0.05, 0.08, 0.6);
    part(g, new THREE.BoxGeometry(0.2, 0.12, 0.7), MAT.wood, 0, 0.02, 0.28);
    part(g, new THREE.BoxGeometry(0.16, 0.24, 0.6), MAT.wood, 0, -0.06, -0.3, 0.18);
    part(g, new THREE.BoxGeometry(0.21, 0.05, 0.1), MAT.brass, 0, 0.1, 0.0);
  }
  g.traverse(o => { o.userData.glb = true; });
  return g;
}
// Dave's burning green hands
const glowMat = new THREE.MeshBasicMaterial({ color: 0x7dff4a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
const glowGeo = new THREE.IcosahedronGeometry(0.13, 1);
// Each frame (fighter.js renderOne, the fighter bound): the weapon in the hand, aimed with the crosshair
export function arenaRenderWeapon() {
  renderCarrier(); renderPick(jointWorld); renderRider();
  const U = fRoot.userData, G = GUNS[S.charId] || {}, out = FT.wpn === 1 && (LOCO.has(FT.state) || rideArmed()) && !FT.dying && S.GLB.ready;
  U.guns = U.guns || {};
  for (const k in U.guns) U.guns[k].visible = false;
  if (S.GLB.heldGun) S.GLB.heldGun.visible = false;
  if (U.glow) U.glow.forEach(m => { m.visible = false; });
  if (!out || !G.kind) return;
  if (G.kind === 'burst') {
    if (!U.glow) { U.glow = [new THREE.Mesh(glowGeo, glowMat), new THREE.Mesh(glowGeo, glowMat)]; U.glow.forEach(m => fRoot.add(m)); }
    ['fistL', 'fistR'].forEach((h, i) => {
      const m = U.glow[i]; jointWorld(h, _end); if (rnd() < 0.35 && !isQuiet()) emit(_end, new THREE.Vector3((rnd() - 0.5) * 0.6, 1 + rnd(), (rnd() - 0.5) * 0.6), matCyan, 0.12, 0.5, -0.5);
      fRoot.worldToLocal(_end); m.position.copy(_end); m.scale.setScalar(0.8 + 0.5 * Math.random()); m.visible = true;
    });
    return;
  }
  if (G.pose) {   // an authored hold: the gun rides the hand bone where it was placed in Blender (kept with this model instance)
    const M = S.GLB;
    if (!M.heldGun) {
      M.heldGun = new THREE.Group(); M.heldGun.matrixAutoUpdate = false; M.heldGun.matrix.fromArray(G.pose.gun); M.heldGun.visible = false;
      const hb = M.model.getObjectByName(G.pose.hand); if (hb) hb.add(M.heldGun);
      loadGlb(G.model, gg => {
        let mesh = null; gg.scene.traverse(o => { if (!mesh && o.isMesh) mesh = o; });
        const node = mesh && (mesh.parent && mesh.parent !== gg.scene ? mesh.parent : mesh); if (!node) return;
        node.position.set(0, 0, 0); node.quaternion.identity(); node.scale.set(1, 1, 1);   // its transform is in G.pose.gun
        node.traverse(o => { o.userData.glb = true; if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } }); M.heldGun.add(node);
      }, () => console.info(G.model + ' not loaded'));
    }
    M.heldGun.visible = true;
    return;
  }
  let gun = U.guns[S.charId];
  if (!gun) { gun = U.guns[S.charId] = gunModel(S.charId); fRoot.add(gun); }
  const h = CHARS[S.charId].height || 1.72; gun.scale.setScalar(S.charId === 'ganno' ? 1.25 : h / 1.8);
  if (G.hold) { const p = holdPoint(G, [0, 0, 0], _end, true); gun.position.copy(_end); gun.rotation.set(-p, 0, 0, 'YXZ'); gun.visible = true; return; }
  jointWorld(G.hand, _end); fRoot.updateMatrixWorld(); fRoot.worldToLocal(_end); gun.position.copy(_end);
  gun.rotation.set(-(IN.ap || 0), 0, 0, 'YXZ'); gun.visible = true;
}
export function arenaTracers(dt) {
  for (const t of TRACERS) if (t.life > 0) { t.life -= dt * 7; t.m.material.opacity = Math.max(0, t.life); if (t.life <= 0) t.m.visible = false; }
}
// Arrows and bolts aim at the crosshair's point (projectiles.js)
export function arenaAimDir(from, out) {
  if (!IN.tp || !IN.tp[0] && !IN.tp[2]) return null;
  out.set(IN.tp[0] - from.x, IN.tp[1] - from.y, IN.tp[2] - from.z);
  const l = out.length() || 1; out.divideScalar(l); aimAssist(from, out); return out.multiplyScalar(l);
}

// ---------- Bots: CPU fighters that chase the nearest fighter, strafe, attack, block, use abilities ----------
export function botInput() {
  const C = ACTIVE, B = C.bot || (C.bot = { side: rnd() < 0.5 ? 1 : -1, sideT: 0, hold: 0, holdK: '', blockT: 0, stuck: 0, jumpT: 0 });
  const F = { x: 0, z: 0, held: 0, press: 0, aim: NO_AIM, lock: 0, ay: FT.yaw, ap: 0, tp: null };
  let T = null, bd = 1e9;
  for (const D of FIGHTERS) if (D !== C && !D.ft.dead && !D.ft.dying) { const d = D.pos.distanceToSquared(FT.pos); if (d < bd) { bd = d; T = D; } }
  if (!T || FT.dying) return F;
  const dx = T.pos.x - FT.pos.x, dz = T.pos.z - FT.pos.z, dy = T.pos.y - FT.pos.y, dist = Math.hypot(dx, dz), ang = Math.atan2(dx, dz);
  F.ay = ang; F.ap = Math.atan2(dy, Math.max(1, dist)); F.tp = [T.pos.x, T.pos.y + 1, T.pos.z];
  const press = a => { F.press |= BIT(a); }, hold = a => { F.held |= BIT(a); };
  if (--B.sideT <= 0) { B.side = -B.side; B.sideT = 60 + (rnd() * 90 | 0); }
  let mx = 0, mz = 0;
  if (dist > 2.4) { mx = dx / dist; mz = dz / dist; }
  else { const k = dist < 1.1 ? -0.6 : 0.2; mx = dx / dist * k + dz / dist * B.side * 0.8; mz = dz / dist * k - dx / dist * B.side * 0.8; }
  const l = Math.hypot(mx, mz) || 1; F.x = Math.round(mx / l * 127) | 0; F.z = Math.round(mz / l * 127) | 0;
  // stuck against something: hop
  if (FT.grounded && hsp() < 0.02 && dist > 2.4) B.stuck++; else B.stuck = 0;
  if (B.stuck > 20 || FT.grounded && dy > 2 && dist < 8 && rnd() < 0.05 || rnd() < 0.004) { press('jump'); hold('jump'); B.jumpT = 12; B.stuck = 0; }
  if (B.jumpT > 0) { B.jumpT--; hold('jump'); if (B.jumpT === 4 && !FT.grounded && dy > 1) press('jump'); }
  if (B.hold > 0) { B.hold--; hold(B.holdK); if (B.holdK === 'ab1' || B.holdK === 'ab2' || B.holdK === 'ab4') hold('spec'); }
  if (B.blockT > 0) { B.blockT--; hold('block'); }
  const busy = FT.state !== 'idle' && FT.state !== 'run' && FT.state !== 'walk' && FT.state !== 'air';
  if (FT.state === 'hold') { if (FT.f > 25) press('smash'); else if (rnd() < 0.1) press('atk'); return F; }
  if (busy || B.hold > 0) { if (FT.state === 'attack' && dist < 2.4 && rnd() < 0.25) press('atk'); return F; }
  const theyAttack = T.ft.state === 'attack' || T.ft.state === 'aerial';
  if (theyAttack && dist < 2.8 && rnd() < 0.06) { B.blockT = 18; hold('block'); return F; }
  if (theyAttack && dist < 2.8 && rnd() < 0.02) { press('dodge'); return F; }
  if (dist < 2.3 && rnd() < 0.14) { press('atk'); return F; }
  if (dist < 2.6 && rnd() < 0.015) { press('smash'); B.hold = 6 + (rnd() * 20 | 0); B.holdK = 'smash'; return F; }
  if (dist < 1.6 && rnd() < 0.01) { press('grab'); return F; }
  if (rnd() < (dist > 5 ? 0.008 : 0.005)) {
    const k = dist > 6 ? (rnd() < 0.6 ? 'ab1' : 'ab2') : ['ab1', 'ab2', 'ab4'][rnd() * 3 | 0];
    press(k); press('spec'); B.hold = 10 + (rnd() * 30 | 0); B.holdK = k;
  }
  if (!FT.grounded && dy > 1.5 && FT.jumps === 0 && FT.vel.y < 0 && rnd() < 0.05) press('ab3');   // recover upward
  return F;
}

// ---------- Mode on / off, bots, swap ----------
const hudEl = document.getElementById('arenaHud'), keysF = document.getElementById('keysFighter'), keysA = document.getElementById('keysArena');
let bots = 0;
function addBot() {
  const slot = [1, 2, 3].find(s => !bySlot(s)); if (slot == null) return;
  const others = CHAR_IDS.filter(id => id !== S.charId), id = others[(rnd() * others.length) | 0];
  const C = addFighter(slot, id, (rnd() * Math.max(1, (CHARS[id].skins || []).length)) | 0); addTag(C, 'CPU ' + slot);   // bots wear a random skin
  withFighter(C, () => { initFT(); respawn(true); fRoot.visible = true; });
  bots++;
}
// Sky, fog, view distance and light per place
const hemi = scene.children.find(o => o.isHemisphereLight);
const STAGE_LOOK = { bg: 0x2b3a55, fog: 0x2b3a55, near: 45, far: 120, camFar: 300, sun: sun.color.getHex(), sunI: sun.intensity, hemiSky: hemi && hemi.color.getHex(), hemiGround: hemi && hemi.groundColor.getHex(), hemiI: hemi && hemi.intensity };
const FOUNDRY_LOOK = { ...STAGE_LOOK, bg: 0x1b1f2c, fog: 0x1b1f2c, near: 70, far: 220 };
function setLook(L) {
  scene.fog.near = L.near; scene.fog.far = L.far; scene.background.setHex(L.bg); scene.fog.color.setHex(L.fog);
  if (camera.far !== L.camFar) { camera.far = L.camFar; camera.updateProjectionMatrix(); }
  sun.color.setHex(L.sun); sun.intensity = L.sunI;
  if (hemi && L.hemiSky != null) { hemi.color.setHex(L.hemiSky); hemi.groundColor.setHex(L.hemiGround); hemi.intensity = L.hemiI; }
}
// Show the arena (map, sky, HUD) instead of the platform stage
function enterView() {
  S.arena = true; S.lockOn = false; ARENA.group.visible = true; STAGE_G.visible = false; dRoot.visible = false; dmgEl.hidden = true;
  setLook(ARENA.look || FOUNDRY_LOOK);
  hudEl.hidden = false; hudEl.classList.toggle('net', NET.on); keysF.hidden = true; keysA.hidden = true; document.body.classList.add('arena');
  arenaHooks.keys = () => { keysA.hidden = !keysA.hidden; }; document.getElementById('fStat').hidden = true;
  feedEl.textContent = ''; seenDeaths.clear();
}
// Back to the platform stage (leaving an online arena match)
export function arenaExit() {
  if (!S.arena) return;
  S.arena = false; ARENA.group.visible = false; STAGE_G.visible = true; worldStop();
  setLook(STAGE_LOOK);
  hudEl.hidden = true; keysF.hidden = false; keysA.hidden = true; fRoot.visible = true; document.body.classList.remove('arena');
}
// Offline: you and two bots (B adds more)
export function startArena(mapId = 'foundry') {
  useMap(mapId); colliders = null;
  primaryFighter();
  enterView();
  removeOthers(); bots = 0;
  initFT(); FT.kills = FT.deaths = 0; respawn(true); fRoot.visible = true;
  addBot(); addBot();
  arenaHooks.reset = () => { if (NET.on) return; FT.kills = FT.deaths = 0; respawn(false); };
  arenaHooks.bot = () => { if (NET.on) return; if (bots >= 3) { removeOthers(); bots = 0; say('Bots gone'); } else { addBot(); say('Bots: ' + bots); } };
  arenaHooks.swap = () => { if (NET.on) return; setCharacter(CHAR_IDS[(CHAR_IDS.indexOf(S.charId) + 1) % CHAR_IDS.length]); FT.hpMax = FT.hp = hpFor(S.FA); FT.wpn = 0; say(CHARS[S.charId].name); };
  worldStart();
  say('Arena: ' + ARENA.name);
}
// Online (net/online.js, once every fighter is built and reset): each player on their own tower, facing the middle
export const ARENA_KILLS = 10;
export function arenaOnlineStart() {
  useMap('foundry'); colliders = null; worldStop();
  enterView();
  for (const k of ARENA.packs) k.t = 0;
  for (const C of FIGHTERS) withFighter(C, () => {
    initFT(); FT.kills = FT.deaths = 0;
    const p = ARENA.spawns[C.slot % ARENA.spawns.length], yaw = Math.atan2(ARENA.o.x - p.x, ARENA.o.z - p.z);
    fighterSpawnAt(p.x, p.y + 0.5, p.z, yaw); fRoot.visible = true;
    if (C === LOCAL) { S.camYaw = yaw + Math.PI; S.camPitch = 0.08; }
  });
  say(`Arena: first to ${ARENA_KILLS} K.O.s`);
}
// The match is over: the winner on the centre plateau, seen with the orbit camera
export function arenaWinSpot(out) { return out.set(ARENA.o.x, ARENA.o.y + 3, ARENA.o.z + 3.5); }

// ---------- Camera: over the right shoulder, aimed by the mouse ----------
const ray = new THREE.Raycaster(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _r = new THREE.Vector3(), _c = new THREE.Vector3();
let colliders = null, camD = 4, aimPt = [0, 0, 0];
export const mapColliders = () => colliders || (colliders = ARENA.group.children.filter(o => o.userData.col));
export function updateArenaCamera(dt) {
  mapColliders();
  const V = vehicleOf(FT), h = CHARS[S.charId].height || 1.72, root = V ? V.root.position : fRoot.position;
  const a = S.camYaw + Math.PI, e = -S.camPitch;
  _d.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
  _r.set(-Math.cos(a), 0, Math.sin(a));
  _p.copy(root).y += V ? V.def.camH : h * 0.88; if (!V) _p.addScaledVector(_r, 0.42 + 0.18 * h);
  const want = V ? V.def.camD : 1.5 + 1.15 * h;
  ray.set(_p, _c.copy(_d).negate()); ray.far = want + 0.3;
  const hit = ray.intersectObjects(colliders, false)[0];
  const lim = hit ? Math.max(0.5, hit.distance - 0.3) : want;
  camD = lim < camD ? lim : camD + (lim - camD) * Math.min(1, dt * 6);
  camera.position.copy(_p).addScaledVector(_d, -camD); camera.position.y += 0.12;
  camera.rotation.set(e, a + Math.PI, 0, 'YXZ');
  fRoot.visible = camD > 0.9 || !!FT.dying;
  const fov = 74 + Math.min(14, Math.max(0, hsp() * 60 - runMax() * 60) * 0.8);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix(); }
  // the crosshair's point: the nearest wall or fighter along the camera's centre line
  ray.set(camera.position, _d); ray.far = 150;
  const w = ray.intersectObjects(colliders, false)[0];
  let best = w ? w.distance : 150;
  const o = camera.position, hl = Math.hypot(_d.x, _d.z);
  for (const C of FIGHTERS) {
    if (C === LOCAL || C.ft.dead || hl < 1e-3) continue;
    const ch = (CHARS[C.charId] || {}).height || 1.72, px = C.pos.x - o.x, pz = C.pos.z - o.z;
    const t = (px * _d.x + pz * _d.z) / (hl * hl); if (t < camD || t > best) continue;
    const qx = o.x + _d.x * t - C.pos.x, qz = o.z + _d.z * t - C.pos.z, y = o.y + _d.y * t;
    if (qx * qx + qz * qz < 0.5 * 0.5 && y > C.pos.y + 0.1 && y < C.pos.y + ch) best = t;
  }
  aimPt[0] = o.x + _d.x * best; aimPt[1] = o.y + _d.y * best; aimPt[2] = o.z + _d.z * best;
  S.aimYaw = a; S.aimPitch = e; S.aimPt = aimPt.slice();
  sun.position.set(root.x + 14, root.y + 28, root.z + 10); sun.target.position.copy(root);
}

// ---------- HUD ----------
const dodgeEl = document.getElementById('dodgeTxt'), ammoEl = document.getElementById('ammoX');
const hpFill = document.getElementById('hpFill'), hpNum = document.getElementById('hpNum'), guardFill = document.getElementById('guardFill');
const abEls = [...document.querySelectorAll('#abil [data-ab]')], wpnEl = document.getElementById('wpnName'), scoreEl = document.getElementById('ascore');
const meleeEl = document.getElementById('meleeX'), runeEl = document.getElementById('runeTag'), useEl = document.getElementById('usePrompt');
const feedEl = document.getElementById('feed'), xhair = document.getElementById('xhair'), bannerEl = document.getElementById('banner');
const AB_MOVES = { ab1: /^nspecial/, ab2: /^sspecial/, ab3: /^uspecial/, ab4: /^dspecial/ };
function feed(killer, victim, how) {
  const li = document.createElement('li');
  li.textContent = killer ? `${killer}  ${how ? '✖ ' + how : '✖'}  ${victim}` : `${victim} ${how ? 'got splatted' : 'is out'}`;
  feedEl.prepend(li); setTimeout(() => li.remove(), 6000);
  while (feedEl.children.length > 6) feedEl.lastChild.remove();
}
let bannerT = 0;
function banner(t) { bannerEl.textContent = t; bannerEl.hidden = false; clearTimeout(bannerT); bannerT = setTimeout(() => { bannerEl.hidden = true; }, 1300); }
function hitMarker(kill) { xhair.classList.remove('hit', 'kill'); void xhair.offsetWidth; xhair.classList.add(kill ? 'kill' : 'hit'); }
let lastNow = 0;
export function arenaFrame(now) { arenaMapFrame(now / 1000, camera); worldFrame(now); ragFrame(Math.min(0.05, (now - lastNow) / 1000 || 0)); arenaTracers(Math.min(0.05, (now - lastNow) / 1000 || 0)); lastNow = now; }
export function updateArenaHud() {
  const P = LOCAL || primaryFighter(), F = P.ft;
  if (!F.hpMax) return;
  hpFill.style.width = (100 * F.hp / F.hpMax).toFixed(1) + '%'; hpFill.classList.toggle('low', F.hp < F.hpMax * 0.3);
  hpNum.textContent = Math.ceil(F.hp) + ' / ' + F.hpMax;
  guardFill.style.width = (100 * F.shield / 60).toFixed(0) + '%';
  const doing = (F.state === 'attack' || F.state === 'aerial') && F.moveName;
  for (const el of abEls) {
    const k = el.dataset.ab, active = doing && AB_MOVES[k].test(F.moveName);
    const cdKey = 'cd_' + { ab1: 'nspecial', ab2: 'sspecial', ab3: 'uspecial', ab4: 'dspecial' }[k], cd = F[cdKey] > 0;
    const locked = cd || F.state === 'fallspecial' || k === 'ab2' && !F.grounded && F.sideUsed || F.dying > 0;
    el.querySelector('span').textContent = cd ? (F[cdKey] / 60).toFixed(1) + 's' : el.dataset.label || (el.dataset.label = el.querySelector('span').textContent);
    el.classList.toggle('on', !!active); el.classList.toggle('off', !active && (locked || !!doing));
  }
  dodgeEl.textContent = '●'.repeat(dodgesLeft(F)) + '○'.repeat(3 - dodgesLeft(F));
  const G = GUNS[P.charId] || {}, gun = F.wpn === 1, pk = F.wpn === 2 && F.pick;
  wpnEl.textContent = pk ? WEAPONS[pk.id].name : gun ? G.name : 'Melee';
  wpnEl.title = gun ? '1: melee' : '2: ' + (G.name || '');
  // melee's cooldown, right by the crosshair (like the ammo)
  const mcd = F.meleeCD > 0 && !gun && F.state !== 'ride';
  meleeEl.hidden = !mcd;
  if (mcd) meleeEl.firstElementChild.style.width = (100 * (1 - F.meleeCD / (F.meleeCDmax || JAB_CD_MISS))).toFixed(0) + '%';
  // the rune you carry, and vehicles: what's near, what you're in
  runeEl.hidden = !F.rune;
  if (F.rune) { runeEl.textContent = RUNES[F.rune].name; runeEl.style.color = '#' + RUNES[F.rune].color.toString(16).padStart(6, '0'); }
  const up = usePrompt(F), vh = vehicleHud(F); useEl.hidden = !up && !vh; if (!useEl.hidden) useEl.textContent = [vh, up].filter(Boolean).join('   ·   ');
  // the ammo, right by the crosshair
  if (pk) { ammoEl.hidden = false; ammoEl.textContent = pk.id === 'ham' ? `${pk.n} / 4 hits` : `${pk.n} / 4`; ammoEl.classList.toggle('low', pk.n <= 1); ammoEl.classList.remove('rl'); }
  else ammoEl.hidden = !gun || !G.mag;
  if (!ammoEl.hidden && !pk) {
    const a = F.ammo ?? G.mag, rl = F.reloadT > 0;
    ammoEl.textContent = rl ? 'Reloading' : `${a} / ${G.mag}`; ammoEl.classList.toggle('low', !rl && a <= Math.max(1, Math.floor(G.mag / 4)));
    ammoEl.classList.toggle('rl', rl);
  }
  scoreEl.textContent = FIGHTERS.map(C => `${C === P ? 'You' : C.label}  ${C.ft.kills || 0}/${C.ft.deaths || 0}`).join('   ·   ');
}
