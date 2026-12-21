// Primid Horde's final boss: Master Hand, on the Research Facility's floating boss stage (melee-maps.js bossStage).
// On a capped difficulty with the Exit open, the final round is the boss fight instead of a wave:
//   gather  a portal over the Exit's pedestal; stepping into it takes you to the boss stage (CPU teammates and the
//           Assist Trophy's ally go with the first player through). After GATHER frames everyone left is pulled through.
//   p1      Master Hand circles the stage, untouchable and not attacking, while Primids warp in (horde.js bossSpawn) with
//           power-ups dropping often (horde.js onKill). Clearing them ends it.
//   clear   the stage's structures sink away (their colliders out: collision.js hideTris) and the stage is flat.
//   gkin    phase 2, the fake-out (2026-12-20, the user's design): Giga Bowser (characters/gigabowser.js, Melee's own) crashes
//   gk      down from the sky and fights as a CPU with boss rules (gk* below: a health pool, heavy armour, no falling off,
//           a stomp against a swarm, angrier as he's hurt). Melee's Giga Bowser music (sp_giga.hps).
//   gkdown  beaten: he goes down, the music stops, a victory as if the run were won... then Master Hand tears in:
//   entry   Master Hand flies in (Brawl's Entry) through the rift, then
//   p2      phase 3, the true fight: his Brawl attacks one after another, a health bar that runs off past the screen's edge
//           (Ganondorf's in Tears of the Kingdom). Down at 0 health: he falls (Yarare) and the match is won.
// (Online the host brings him in through the mid-match bot handshake: arena.js NETBOT, gkFrame.)
// Players have STOCKS stocks on the boss stage: falling off costs one (a K.O., back on the stage), 0 health still
// downs you (revivable), and with none left you're out (horde.js hordeDown).
// Master Hand is Brawl's own (models/enemies/masterhand.glb, tools/brawl-rip/mh2glb.py: EnmMasterhand, his 37 clips,
// the finger gun's bullet) at K metres per Brawl unit. His attacks follow his boss script (masterhand-data.js,
// tools/brawl-rip/mhdata.py): each clip's hitboxes (frames, bone, offset, size, angle, knockback), the grab / squeeze /
// throw frames, and the sounds at their frames (snd_se_boss_Masterhand_00-44). Brawl plays them on a 2D stage; here:
//   - his model faces along local +z (his slaps, sweeps, pokes and finger walk run that way), local +x is Brawl's depth
//     (the background attacks come in along it), so each attack is placed round its target: the clip's own motion
//     carries the hand to the spot (contact, in Brawl units) where it lands, turned to face the target;
//   - each clip of an attack has its own height (lift: the clip's lowest point onto the floor);
//   - the hand vanishes while it's off in Brawl's "offscreen" (high above, OFF units), as it does in Brawl;
//   - knockback angles point away from the hand in 3D (a backwards angle is mirrored forward); damage is the hitbox's
//     rate x DMG (Brawl scales boss damage by difficulty: one value here).
// His state (H.boss) is simulation state (saved / loaded with H); the pose is evaluated from it each tick.
import * as THREE from 'three';
import { S } from '../state.js';
import { scene, camera } from '../core/renderer.js';
import { srnd } from '../core/util.js';
import { sfxAt, stageMusic, narrate, fanfare, sfxStop } from '../core/audio.js';
import { STAGE_CLEAR } from '../fighter/sounds.js';
import { isQuiet, spawnRing } from '../core/particles.js';
import { FT, setState } from '../fighter/state.js';
import { voice } from '../fighter/sounds.js';
import { fighterSpawnAt } from '../fighter/fighter.js';
import { loadGlb } from '../fighter/rig.js';
import { ACTIVE, FIGHTERS, LOCAL, withFighter } from '../fighter/context.js';
import { applyHit, HIT_HOOK } from '../fighter/takeHit.js';
import { SPAWN_HOOK, arenaLook, arenaDamage, addBot, removeBot, BOSS_FT, NETBOT, CAM_HOOK } from './arena.js';
import { startMove } from '../fighter/actions.js';
import { FOE } from '../fighter/targets.js';
import { hitSpark } from '../fighter/efspawn.js';
import { NET } from '../net/net.js';
import { CHARS } from '../fighter/registry.js';
import { ARENA } from './map.js';
import { NAV_ZONE } from './nav.js';
import { hideTris, restoreTris } from '../world/collision.js';
import { PR } from './primid.js';
import { MH_DATA } from './masterhand-data.js';

const SIZE = 1.65 * 1.5;          // (bigger than Brawl's, against 3D fighters: the user's call, twice over)
const K = 0.115 * SIZE;           // metres per Brawl unit (his hand: 72 units, 8.3 m at 1x, 13.7 m now; a fighter ~15 units at 1x)
const DMG = 10;                   // damage per point of a hitbox's rate
const DMG_MUL = 2.5;              // (arena.js: a hit's damage to health)
export const STOCKS = 3;
const GATHER = 2700;              // 45 s, then everyone still in the facility is pulled through
const OFF = 175;                  // above this (Brawl units, his hand's own height) he's offscreen: hidden, untouchable
// Master Hand's health: about 4-5 minutes for four players (HP_PER x players). A geared player keeps up roughly 30 health
// a second on him (a Deagle: 20 a shot every 38 frames; melee 1.2x), about 4.5 minutes each: 8000 per player. Cut to a
// third (2026-12-21, the user's call: hits felt weak; the same as 3x damage without touching player values). The Smash
// Ball still triples damage on top.
const HP_PER = 8000 / 3;
export const DROP_EVERY_P2 = 1200;   // (phase 2: a power-up drops on the stage every 20 s, in turn: DROPS_P2; horde.js)
const DROPS_P2 = ['ammo', 'heart', 'smash', 'ammo', 'assist', 'heart'];
// the clips' lengths (frames)
const LEN = { DrillAttack: 21, DrillEnd: 170, DrillStart: 91, Entry: 476, GooTsubusuDown: 158, GooTsubusuLoop: 21, GooTsubusuUp: 71, Harau: 161,
  Hippataku: 61, Nigiru: 186, NigiruCancel: 89, NigiruEnd1: 106, NigiruEnd2: 91, NigiruLoop: 21, NigiruMiss: 46, NigiruStart: 50, OkuHikouki: 121,
  OkuHikoukiEnd: 120, OkuHikoukiStart: 121, OkuKei: 51, OkuPunch: 112, OkuPunchEnd: 70, OkuTsubushi: 47, OkuTsubushiEnd: 70, PaaTsubushi: 184,
  Tsutsuku: 145, TsutsukuLoop: 21, TsutsukuStart: 37, Wait: 1561, Walk: 209, WalkShoot: 61, Yarare: 721, YubiBeam: 821, Yubideppou: 58,
  YubideppouEnd: 22, YubideppouLoop: 17, YubideppouStart: 31 };
// His attacks: steps [clip, lift (units above the floor his origin sits), how many times]; at: the contact point
// (Brawl units, his local x / z) placed on the target; w: weight; near / far: the distance (m) it suits; track: the
// step follows the target (the fist hovering over you); kb: his knockback scaled up past Brawl's (on a 3D stage with no
// walls the big hits should send players flying: a chaotic fight); push: base knockback added to its hitboxes' (Brawl
// gives the slaps, sweeps and punches growth only, too weak against a player still at full health).
// Reworked for 3D (2026-12-13): steer: he turns towards the target as he goes (a rate per frame), pivoting round his
// hand (the walk keeps walking, now at you; the poke follows you, tracking); stretch: his hand's travel along his facing
// multiplied (the sweep's three lunges cross the whole stage, not a third of it); lead: placed that fraction of the
// stretched travel short of the target, so the sweep runs through you. The punch's hand comes in low for about 375
// units along his depth (x) then rises: placed with you in the middle of that, not at its end, so it crosses the stage.
const ATKS = {
  slap:  { steps: [['Hippataku', 18]], at: [0, 60], kb: 1.7, push: 70, w: 3, far: 18 },
  sweep: { steps: [['Harau', 10]], at: [-15, -12], lead: 0.35, stretch: 2.4, kb: 1.6, push: 65, w: 2, far: 22 },
  walk:  { steps: [['Walk', 16]], at: [0, 40], steer: 0.025, kb: 1.35, push: 30, w: 1.5, far: 22 },
  poke:  { steps: [['TsutsukuStart', 0, 1, 'track'], ['Tsutsuku', 0, 1, 'track']], at: [3, 30], steer: 0.05, kb: 1.45, push: 20, w: 2, far: 14 },
  flick: { steps: [['WalkShoot', 0]], at: [-4, 15], kb: 1.6, push: 55, w: 1, far: 10 },
  fist:  { steps: [['GooTsubusuUp', 14], ['GooTsubusuLoop', 65, 3, 'track'], ['GooTsubusuDown', 66]], at: [-3, -2], place: 1, kb: 1.8, w: 2.5 },
  palm:  { steps: [['PaaTsubushi', 70]], at: [-14, -5], kb: 1.6, push: 60, w: 2 },
  drill: { steps: [['DrillStart', 0], ['DrillAttack', 139, 1, 'track'], ['DrillEnd', 0]], at: [0, 0], place: 1, kb: 1.35, w: 1.5 },
  gun:   { steps: [['YubideppouStart', 0], ['Yubideppou', 0, 3], ['YubideppouEnd', 0]], at: [0, 110], kb: 1.1, w: 2, near: 8 },   // (the finger points down his +z: he stands off in front of you)
  beam:  { steps: [['YubiBeam', 0]], at: [0, -40], kb: 1.25, w: 1.5 },   // (laser fingers: from the start of the fight, the user's call)
  grab:  { steps: [['NigiruStart', 2]], at: [0, 55], kb: 1.9, push: 40, w: 2, far: 16 },
  punch: { steps: [['OkuKei', 0], ['OkuPunch', 15], ['OkuPunchEnd', 0]], at: [-150, 0], place: 1, kb: 2.1, push: 90, w: 1.5 },
  slam:  { steps: [['OkuKei', 0], ['OkuTsubushi', 10], ['OkuTsubushiEnd', 10]], at: [-12, 0], place: 1, kb: 1.9, push: 80, w: 1.5 },
  plane: { steps: [['OkuHikoukiStart', 0], ['OkuHikouki', 65], ['OkuHikoukiEnd', 0]], at: [-370, 0], place: 1, kb: 1.9, push: 80, w: 1, from: 0.6 },
};
// a stretched clip's hand: where it starts along his facing, and how far it travels (units; tools: its HandN track)
const Z0 = { Harau: -12 }, LEN_Z = { Harau: 151 };
const HURT_MUL = 1.6;   // (his hurt spheres, bigger than the bones': he's meant to be easy to hit, dangerous to get near)
// his hurtbox: spheres on his bones [bone, offset (units), radius (units)]
const HURT = [['HandN', [0, -15, 0], 17], ['HandN', [0, 0, 0], 14], ['WristN', [0, 0, 0], 11], ['F1stNb', [0, 0, 0], 6], ['F1stNc', [0, -4, 0], 6],
  ['F2ndNb', [0, 0, 0], 6], ['F2ndNc', [0, -4, 0], 6], ['F3rdNb', [0, 0, 0], 6], ['F3rdNc', [0, -4, 0], 6], ['F4thNb', [0, 0, 0], 6], ['F4thNc', [0, -4, 0], 6], ['ThumbNb', [0, 0, 0], 6]];

let H = null, CB = null, ST = null;   // the horde's state, its callbacks ({ cue, vo, players, coins }), the stage (melee-maps.js M.boss)
export function bossBind(h, cb) { H = h; CB = cb; }
const B = () => H && H.boss;
export const bossOn = () => !!(H && H.on && H.phase === 'boss' && H.boss);
const onStage = C => !!(B() && B().in[C.slot]);
const fightOn = () => { const b = B(); return !!b && b.st !== 'gather'; };   // (phase 1 on: the portal's been taken)
const standing = C => !C.ft.dead && !C.ft.dying && !H.down[C.slot] && !H.out[C.slot];

// ---------- the model ----------
const root = new THREE.Group(); root.visible = false; scene.add(root);
let model = null, mixer = null, acts = {}, bones = {}, bullet = null, curAct = null; const mats = [], allMats = [];
// TransN: his root-motion bone (Brawl's bones: TopN the anchor, TransN the move's offset from it). Each clip moves it
// (the sweep ends 131 units forward, the walk 130, the drill's rise 127 up) and the next starts it afresh, often at 0,
// so a clip change used to snap him back. At each change his origin takes up the difference, TransN where the old clip
// ended less where the new one starts, so his hand carries on from where it was (setClip). Inside a clip the bone plays
// as it is: placements (ATKS at / lift) are unchanged.
const trans = {};
const _t0 = new THREE.Vector3();
function transAt(clip, f, out) { const I = trans[clip]; if (!I) return out.set(0, 0, 0); const v = I.evaluate(Math.max(0, Math.min(f, (LEN[clip] || 1) - 1)) / 60); return out.set(v[0], v[1], v[2]); }
const shotsG = new THREE.Group(); scene.add(shotsG);
const beams = [];
function loadModel() {
  if (model) return;
  model = 'loading';
  loadGlb('models/enemies/masterhand.glb', g => {
    const m = g.scene; m.scale.setScalar(K);
    m.traverse(o => {
      if (!o.isMesh) { if (o.name && !(o.name in bones)) bones[o.name] = o; return; }
      o.castShadow = true; o.frustumCulled = false; for (const x of [].concat(o.material)) { x.fog = false; allMats.push(x); }   // (no fog: from 140 m out at his entrance it shrouded him dark purple)
      for (const x of [].concat(o.material)) if (x.emissive) { x.emissive.setScalar(0.16); mats.push(x); }
    });
    const b = m.getObjectByName('Bullet'); if (b) { b.parent.remove(b); bullet = b; }
    for (const n of ['Bullet_0', 'Bullet_1']) { const o = m.getObjectByName(n); if (o && o.parent) o.parent.remove(o); }
    mixer = new THREE.AnimationMixer(m);
    for (const c of g.animations) { const a = mixer.clipAction(c); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; acts[c.name] = a;
      const tr = c.tracks.find(t => t.name === 'TransN.position'); if (tr) trans[c.name] = tr.createInterpolant(new Float32Array(3)); }
    root.add(m); model = m;
    for (let i = 0; i < 4; i++) beams.push(laserMesh());
  }, () => { console.info('masterhand.glb not loaded'); model = null; });
}
// his pose: clip at frame f, his origin at (x, y, z) turned yaw
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();
function pose(b) {
  if (!model || model === 'loading') return false;
  const a = acts[b.clip]; if (!a) return false;
  const p = b.bl > 0 && b.pc !== b.clip ? acts[b.pc] : null, w = p ? b.bl / BLEND : 0, key = b.clip + '|' + (p ? b.pc : '');
  if (curAct !== key) { mixer.stopAllAction(); curAct = key; }
  a.reset(); a.play(); a.time = Math.min(b.f, LEN[b.clip] - 1) / 60; a.setEffectiveWeight(1 - w);
  if (p) { p.reset(); p.play(); p.time = b.pf / 60; p.setEffectiveWeight(w); }
  mixer.update(0);
  if (p && bones.TransN) { const v = transAt(b.clip, b.f, _t0); bones.TransN.position.copy(v); }   // (TransN out of the blend: his position is setClip's)
  root.position.set(b.x, b.y, b.z); root.rotation.set(0, b.yaw, 0); root.updateMatrixWorld(true);
  return true;
}
const boneAt = (name, off, out) => { const o = bones[name]; if (!o) return null; return out.set(off[0], off[1], off[2]).applyMatrix4(o.matrixWorld); };
// how high his hand is in his own frame (Brawl units): offscreen above OFF
function handY() { const h = bones.HandN; if (!h) return 0; _u.setFromMatrixPosition(h.matrixWorld); return (_u.y - root.position.y) / K; }

// ---------- start, stop ----------
export function bossBegin() {
  ST = ARENA.boss; if (!ST) return false;
  loadModel();
  H.boss = { st: 'gather', t: 0, tick: 0, in: {}, stocks: {}, hp: 0, hpMax: 1, x: ST.o.x, y: ST.o.y + 12, z: ST.o.z - 50, yaw: 0, clip: 'Wait', f: 0,
    atk: null, step: 0, rep: 0, tgt: -1, hitT: {}, grab: -1, shots: [], circ: 0, idle: 90, quota: 0, spawned: 0, killed: 0, spawnT: 60, every: 4, drops: 0, dealt: 0, t0: 0 };
  SPAWN_HOOK.pool = () => bossOn() && (onStage(ACTIVE) || fightOn()) ? ST.spawns : null; SPAWN_HOOK.c = ST.o; CAM_HOOK.fn = resCam;   // (pool: once phase 1 starts, everyone (re)spawns on the stage, a CPU added mid-fight too)
  PR.extra = [BODY];
  BOSS_FT.fall = gkFall; BOSS_FT.dmg = gkDmg; HIT_HOOK.fn = gkHit;   // (Giga Bowser's rules: set here, at run time; arena.js and horde-boss.js import each other)
  CB.cue('The Exit portal is open: step through it to face the boss!', true, 'hWarp'); if (!isQuiet()) stageMusic(null);   // (silence until phase 1)
  return true;
}
export function bossStop() {
  S.hordeArenaCam = false; const b = B(); if (b) unpose(b); resCam(0, true); CAM_HOOK.fn = null;
  SPAWN_HOOK.pool = SPAWN_HOOK.c = null; NAV_ZONE.A = null; PR.extra = [];
  if (ST && ST.hidden) { restoreTris(ST.tris[0], ST.hidden); ST.hidden = null; }
  if (ST) { ST.structs.visible = true; ST.structs.position.y = 0; }
  showFacility(true); root.visible = false; shotsG.clear(); for (const c of beams) c.visible = c.userData.tip.visible = c.userData.hit.visible = false; portalM.visible = false;
  if (lookOn) { lookOn = false; if (ARENA.look0) { ARENA.look = ARENA.look0; arenaLook(ARENA.look); } }
  hud.hidden = true; hideFar(false); entryOff(); gkStop(); resScreen(null); BOSS_FT.fall = BOSS_FT.dmg = HIT_HOOK.fn = null;
}

// ---------- the simulation (horde.js hordeTick, while H.phase is 'boss') ----------
export function bossTick() {
  const b = B(); if (!b) return;
  b.tick++; b.t++; if (b.bl > 0) b.bl--;
  if (b.st === 'gather') {
    if (b.t >= GATHER) for (const C of FIGHTERS) if (!onStage(C) && !H.out[C.slot]) enter(C);
    if (CB.players().every(C => onStage(C) || H.out[C.slot])) startP1();
  } else if (b.st === 'p1') {
    if (b.killed >= b.quota || b.skip) { b.to3 = b.skip === 3; b.skip = 0; b.killed = b.spawned = b.quota; b.st = 'clear'; b.t = 0; if (b.to3) clearStage(); }   // (Giga Bowser fights on the stage as it is: it flattens for Master Hand)
  } else if (b.st === 'clear') {
    if (b.t >= 150) { if (b.to3) startEntry(b); else { b.st = 'gkin'; b.t = 0; b.gkSeat = -1; } }   // (Giga Bowser joins from bossFrame)
  } else if (b.st === 'gk') {
    const C = gkFighter(); if (!C) { b.st = 'gkdown'; b.t = 0; }
  } else if (b.st === 'gkdown') {
    if (b.t === GK_WIN) { CB.vo('won'); poseLine(b); clearStage(); }   // (the structures sink as the results screen comes up: its low camera would sit in the near ridge)   // (the fake-out: the real win's voicelines; the results screen is fakeRes, bossFrame)
    if (b.t === GK_RIFT - GK_PEEK) peekEntry(b);
    if (b.t >= GK_RIFT) { unpose(b); if (!ST.hidden) clearStage(); startEntry(b); }   // (the results screen tears: Master Hand comes in, and the stage sinks flat)
  } else if (b.st === 'entry') {
    if (b.f >= LEN.Entry - 1) { b.st = 'p2'; b.t = 0; b.t0 = b.tick; idle(b, 40); if (!isQuiet()) stageMusic('final-destination.brstm'); }   // (phase 2's music, Brawl's Final Destination with its own loop points: after his entrance)
  }
  if (b.st !== 'gather') for (const C of FIGHTERS)   // (a fighter who joined after the portal (a CPU added, an Assist Trophy) and isn't on the stage yet: onto it)
    if (!onStage(C) && !H.out[C.slot] && !C.ft.dead && C !== gkC && C.netKind !== 'boss') enter(C);
  if (b.st !== 'gather') for (const C of FIGHTERS)   // (anyone of the fight who's somehow far from the stage, standing: back on it)
    if (onStage(C) && !C.ft.dying && !C.ft.dead && !H.out[C.slot] && Math.hypot(C.pos.x - ST.o.x, C.pos.z - ST.o.z) > 150) { delete b.in[C.slot]; enter(C); }
  hand(b);
}
// Boss test (main menu): everyone straight onto the stage; phase 2 (Giga Bowser) or 3 (Master Hand): phase 1 skipped too
// (the stage clears at once)
export function bossSkip(phase) {
  const b = B(); if (!b) return;
  for (const C of FIGHTERS) if (!onStage(C) && !H.out[C.slot]) enter(C);
  if (phase >= 2) b.skip = phase;
}
// Master Hand's entrance (phase 3): his Entry clip runs at the first player's spawn, straight ahead (it travels along
// his local x); the music fades to silence, and phase 3's starts once it's over (bossFrame's effects)
function startEntry(b) {
  const f = b.pk ? b.f : 0; b.pk = 0;   // (already under way behind the results screen: peekEntry)
  if (f && !isQuiet()) for (const [sf, n] of MH_DATA.Entry.snd) if (sf < f) sfxAt('mh' + String(n).padStart(2, '0'), LOCAL ? LOCAL.pos : root.position, 1.3);   // (the laugh it skipped: now, as he tears back in)
  b.st = 'entry'; b.t = 0; b.atk = null; setClip(b, 'Entry', f); b.yaw = -Math.PI / 2; b.x = ST.o.x; b.z = ST.o.z - 22; b.y = ST.o.y; b.bl = 0;
  if (!isQuiet()) stageMusic(null);
}
function peekEntry(b) { b.pk = 1; b.atk = null; setClip(b, 'Entry'); b.yaw = -Math.PI / 2; b.x = ST.o.x; b.z = ST.o.z - 22; b.y = ST.o.y; b.bl = 0; }
const peeking = b => b.st === 'gkdown' && !!b.pk;
// one player (or CPU) through the portal
function enter(C) {
  const b = B(); if (!b || onStage(C)) return;
  b.in[C.slot] = 1; if (b.stocks[C.slot] == null) b.stocks[C.slot] = STOCKS;
  const n = Object.keys(b.in).length, p = ST.spawns[(n - 1) % ST.spawns.length], yaw = Math.atan2(ST.o.x - p.x, ST.o.z - p.z);
  withFighter(C, () => { fighterSpawnAt(p.x, p.y + 0.4, p.z, yaw); FT.kbN = 0; if (C === LOCAL) { S.camYaw = yaw + Math.PI; S.camPitch = 0.08; } });
  if (!isQuiet()) { sfxAt('hWarp', p, 0.9); spawnRing(p, 2); }
}
// per fighter (horde.js hordeFighter): the portal
export function bossFighter(C) {
  const b = B(); if (!b || b.st !== 'gather' || onStage(C)) return;
  const q = ST.portal;
  if (Math.hypot(C.pos.x - q.x, C.pos.z - q.z) < 1.6 && Math.abs(C.pos.y - q.y) < 2.5) {
    enter(C);
    if (!C.botName) for (const D of FIGHTERS) if (D.botName && !onStage(D) && !H.out[D.slot]) enter(D);   // (CPUs come along with the first player through)
  }
}
function startP1() {
  const b = B(); b.st = 'p1'; b.t = 0;
  NAV_ZONE.A = { id: 'research-boss', o: ST.o, half: 46, spawns: [], pads: [], killY: ARENA.killY };
  const n = CB.players().length;
  b.quota = 22 + 12 * (n - 1); b.every = Math.max(3, Math.floor(b.quota / 10));   // (a power-up every `every` K.O.s: plenty)
  b.circ = 0; setClip(b, 'Wait');
  CB.cue('Clear out the Primids!', true, 'hMatchStart'); CB.vo('final');
  if (!isQuiet()) stageMusic('boss-battle.brstm');   // (phase 1: Brawl's Boss Battle; phase 2 has Final Destination)
}
function clearStage() {
  ST.hidden = hideTris(ST.tris[0], ST.tris[1]);
  NAV_ZONE.A = { id: 'research-boss-flat', o: ST.o, half: 46, spawns: [], pads: [], killY: ARENA.killY };
  const b = B(); b.hp = b.hpMax = HP_PER * Math.max(1, CB.players().length);
  if (!isQuiet() && LOCAL) sfxAt('hStructFall', LOCAL.pos, 0.8);   // (no banner: just the sound)
}
// Primids for phase 1 (horde.js spawns them): where the next one warps in
export const bossDropAt = () => { const b = B(); if (!b || b.st !== 'p2' && b.st !== 'gk' || b.tick <= b.t0 || (b.tick - b.t0) % DROP_EVERY_P2) return null; const n = (b.tick - b.t0) / DROP_EVERY_P2 | 0;
  return { kind: DROPS_P2[(n - 1) % DROPS_P2.length], at: ST.spawns[(n * 3) % ST.spawns.length] }; };
export const bossP2 = () => { const b = B(); return !!b && (b.st === 'p2' || b.st === 'gk'); };   // (a boss to fight: Giga Bowser or Master Hand)
export const bossName = () => { const b = B(); return b && /^gk/.test(b.st) ? 'Giga Bowser' : 'Master Hand'; };
export function bossSpawnAt() { const b = B(); return ST.pspawns[(b.spawned * 7 + b.tick) % ST.pspawns.length]; }

// ---------- Master Hand ----------
function setClip(b, c, f = 0) {
  if (b.clip && model && model !== 'loading') {   // (root motion: see trans)
    transAt(b.clip, b.f, _t0); transAt(c, f, _u); _t0.sub(_u).multiplyScalar(K);
    const s = Math.sin(b.yaw), co = Math.cos(b.yaw), dx = co * _t0.x + s * _t0.z, dz = -s * _t0.x + co * _t0.z;   // (local +x: (cos, -sin); +z: (sin, cos))
    b.x += dx; b.y += _t0.y; b.z += dz;
    if (b.gx != null) { b.gx += dx; b.gz += dz; } if (b.gy != null) b.gy += _t0.y;
  }
  if (b.clip && b.clip !== c) { b.pc = b.clip; b.pf = Math.min(b.f, (LEN[b.clip] || 1) - 1); b.bl = BLEND; }   // (a crossfade from the old pose: pose)
  b.clip = c; b.f = f;
}
const BLEND = 8;   // frames: one clip's pose fades into the next (Brawl blends its animations; played straight, the hand jumped)
function idle(b, n) { b.atk = null; setClip(b, 'Wait', b.f % LEN.Wait); b.idle = n; }
const live = () => FIGHTERS.filter(C => onStage(C) && standing(C));
function target(b) {
  const L = live(); if (!L.length) return null;
  let best = L[0], bd = Infinity;
  for (const C of L) { const d = Math.hypot(C.pos.x - b.x, C.pos.z - b.z) * (0.6 + srnd() * 0.8) * (C.hAssist ? 1.5 : 1); if (d < bd) { bd = d; best = C; } }
  return best;
}
// his origin so that a contact point (units, local) lands on p, facing yaw
function placeFor(b, at, p, lift) {
  const yw = b.gyaw ?? b.yaw, s = Math.sin(yw), c = Math.cos(yw), x = at[0] * K, z = at[1] * K;   // (gyaw: the facing he's turning to)   // (local +z is along (sin yaw, cos yaw); +x is (cos yaw, -sin yaw))
  return { x: p.x - (c * x + s * z), z: p.z - (-s * x + c * z), y: ST.o.y + lift * K };
}
const MH_AWAY = { gather: 1, p1: 1, clear: 1, gkin: 1, gk: 1, gkdown: 1 };   // (states before he's here: he first appears with his entrance)
function hand(b) {
  if (peeking(b)) { b.f = Math.min(b.f + 1, LEN.Entry - 1); pose(b); hurtSpheres(false); return; }   // (behind the results screen: his script's sound, the laugh, waits for the tear: startEntry)
  if (MH_AWAY[b.st]) { hurtSpheres(false); return; }   // (not here yet: he first appears with his phase 2 entrance)
  if (b.st === 'entry' || b.st === 'dead') {
    b.f = Math.min(b.f + 1, LEN[b.clip] - 1); sounds(b);
    if (pose(b)) hurtSpheres(false);
    if (b.st === 'dead' && b.t === MH_RES) { poseLine(b); H.phase = 'won'; CB.vo('won'); }   // (the real results screen: resScreen; it says the rest)
    return;
  }
  // p2
  let T = null;
  if (!b.atk) {   // waiting: floating, strafing round the target (fast, with a big ease: dodging fire)
    T = FIGHTERS.find(C => C.slot === b.tgt && onStage(C) && standing(C)) || target(b);
    float(b, T);
    b.f = (b.f + 1) % LEN.Wait;
    if (--b.idle <= 0 && T) pick(b, T);
  } else step(b);
  if (pose(b)) { hurtSpheres(handY() < OFF); if (b.atk) hits(b); sounds(b); }
  else hurtSpheres(false);
  shots(b);
}
// between attacks: a velocity eased towards a strafing goal (sideways round the target at ~11 m, the side flipping every
// second or so and at once when he's hit), bobbing up and down; slow to start and stop, fast at full tilt (~25 m/s)
const STRAFE = { speed: 0.42, ease: 0.035, dist: 11 * SIZE, bob: 1.6 * SIZE };
function float(b, T) {
  b.vx = b.vx || 0; b.vy = b.vy || 0; b.vz = b.vz || 0;
  if (--b.sideT <= 0 || !b.side) { b.side = !b.side ? (srnd() < 0.5 ? -1 : 1) : srnd() < 0.8 ? -b.side : b.side; b.sideT = 45 + (srnd() * 60 | 0); }
  let gx = 0, gz = 0;
  if (T) {
    b.tgt = T.slot; const dx = T.pos.x - b.x, dz = T.pos.z - b.z, d = Math.hypot(dx, dz) || 1;
    b.yaw = turn(b.yaw, Math.atan2(dx, dz), 0.05);
    const r = Math.max(-1, Math.min(1, (d - STRAFE.dist) / 6));   // (in or out to his distance, sideways the rest)
    gx = dx / d * r + -dz / d * b.side * (1 - Math.abs(r) * 0.5); gz = dz / d * r + dx / d * b.side * (1 - Math.abs(r) * 0.5);
  }
  // (keep over the deck: steer back in near its edges)
  const ex = (b.x - ST.o.x) / (ST.hx - 6), ez = (b.z - ST.o.z) / (ST.hz - 6);
  if (Math.abs(ex) > 1) gx = -Math.sign(ex); if (Math.abs(ez) > 1) gz = -Math.sign(ez);
  const gl = Math.hypot(gx, gz) || 1, sp = STRAFE.speed * Math.min(1, Math.hypot(gx, gz));
  b.vx += (gx / gl * sp - b.vx) * STRAFE.ease; b.vz += (gz / gl * sp - b.vz) * STRAFE.ease;
  const gy = ST.o.y + 2.5 * SIZE + Math.sin(b.tick * 0.045) * STRAFE.bob + Math.sin(b.tick * 0.017) * STRAFE.bob * 0.6;
  b.vy += ((gy - b.y) * 0.06 - b.vy) * 0.05;
  b.x += b.vx; b.y += b.vy; b.z += b.vz;
}
function turn(a, to, k) { let d = to - a; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; return a + Math.max(-k, Math.min(k, d)); }
function pick(b, T) {
  const d = Math.hypot(T.pos.x - b.x, T.pos.z - b.z), hpk = b.hp / b.hpMax;
  let tot = 0; const L = [];
  for (const [n, A] of Object.entries(ATKS)) {
    if (A.from != null && hpk > A.from) continue;   // (the biggest ones once he's been worn down)
    if (n === b.last) continue;
    let w = A.w; if (A.far && d > A.far * SIZE) w *= 0.4; if (A.near && d < A.near * SIZE) w *= 0.4;
    L.push([n, w]); tot += w;
  }
  let r = srnd() * tot, n = L[0][0]; for (const [m, w] of L) if ((r -= w) < 0) { n = m; break; }
  b.vx = b.vy = b.vz = 0;
  b.atk = n; b.last = n; b.step = 0; b.rep = 0; b.tgt = T.slot; b.hitT = {}; b.gyaw = Math.atan2(T.pos.x - b.x, T.pos.z - b.z);   // (turned to over a few frames: step)
  begin(b, T);
}
// a step of the attack begins: its clip, and where he has to be
function begin(b, T) {
  const A = ATKS[b.atk], [clip, lift] = A.steps[b.step];
  setClip(b, clip); b.hitT = {};
  T = T || FIGHTERS.find(C => C.slot === b.tgt);
  if (T && b.step === (A.place || 0)) {
    let q = T.pos;
    if (A.lead) { const L = A.lead * LEN_Z[clip] * K * A.stretch; const yw = b.gyaw ?? b.yaw; q = { x: T.pos.x - Math.sin(yw) * L, z: T.pos.z - Math.cos(yw) * L }; }
    const p = placeFor(b, A.at, q, lift); b.gx = p.x; b.gz = p.z;
  }
  b.ext = 0;
  b.gy = ST.o.y + lift * K;
  if (b.gx == null) { b.gx = b.x; b.gz = b.z; }
}
function step(b) {
  const A = ATKS[b.atk], s = A.steps[b.step], T = FIGHTERS.find(C => C.slot === b.tgt);
  if (b.gyaw != null) {   // turning to the attack's facing: eased (snapped, his whole hand swung round in a frame); offscreen at once
    let d = b.gyaw - b.yaw; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    b.yaw += handY() > OFF ? d : Math.max(-0.2, Math.min(0.2, d * 0.2));
  }
  if (A.steer && T && standing(T) && boneAt('HandN', [0, 0, 0], _u)) {   // turning towards the target round his hand
    const dx = T.pos.x - _u.x, dz = T.pos.z - _u.z;
    if (dx * dx + dz * dz > 4) {
      const ny = turn(b.yaw, Math.atan2(dx, dz), A.steer), d = ny - b.yaw, c = Math.cos(d), sn = Math.sin(d);
      const ox = b.x - _u.x, oz = b.z - _u.z, nx = ox * c + oz * sn, nz = oz * c - ox * sn;   // (the origin swung round the hand)
      b.x += nx - ox; b.z += nz - oz; b.gx += nx - ox; b.gz += nz - oz; b.yaw = b.gyaw = ny;
    }
  }
  if (b.clip === 'YubiBeam' && b.f >= 60 && b.f <= 650) beamTrack(b, T);
  if (s[3] === 'track' && T && standing(T)) { const p = placeFor(b, A.at, T.pos, s[1]); b.gx += (p.x - b.gx) * 0.12; b.gz += (p.z - b.gz) * 0.12; }
  if (A.stretch && b.clip === s[0] && boneAt('HandN', [0, 0, 0], _u)) {   // his hand's travel along his facing, stretched
    const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), lz = (_u.x - b.x) * fx + (_u.z - b.z) * fz;
    const e = Math.max(0, (A.stretch - 1) * (lz - Z0[s[0]] * K)), de = e - (b.ext || 0); b.ext = e;
    b.x += fx * de; b.z += fz * de; b.gx += fx * de; b.gz += fz * de;
  }
  // glide to where this step wants him (fast: offscreen moves are instant)
  // (on screen: eased, 12% of the way a frame and at most 0.9 m, so he swings into place rather than snapping there)
  const off = handY() > OFF, cap = off ? Infinity : 0.9, k = off ? 1 : 0.12;
  const mx = (b.gx - b.x) * k, mz = (b.gz - b.z) * k, ml = Math.hypot(mx, mz), mk = ml > cap ? cap / ml : 1;
  b.x += mx * mk; b.z += mz * mk; b.y += Math.max(-cap, Math.min(cap, (b.gy - b.y) * (off ? 1 : 0.15)));
  if (b.grab >= 0) grabHold(b);
  if (++b.f < LEN[b.clip]) return;
  // the clip's done: again, the next step, or back to waiting
  if (b.clip === 'NigiruStart') { setClip(b, b.grab >= 0 ? 'Nigiru' : 'NigiruMiss'); b.hitT = {}; return; }
  if (b.clip === 'Nigiru') { setClip(b, srnd() < 0.5 ? 'NigiruEnd1' : 'NigiruEnd2'); return; }
  if (b.clip === 'NigiruEnd1' || b.clip === 'NigiruEnd2' || b.clip === 'NigiruMiss') { b.grab = -1; return done(b); }
  if (++b.rep < (s[2] || 1)) { b.f = 0; b.hitT = {}; return; }
  b.rep = 0;
  if (++b.step < A.steps.length) return begin(b);
  done(b);
}
function done(b) {
  const hpk = b.hp / b.hpMax;
  b.gx = b.gz = b.gyaw = null; idle(b, Math.round((50 + srnd() * 60) * (0.55 + 0.45 * hpk)));   // (quicker as he wears down)
}

// his hitboxes this frame (masterhand-data.js), on the players on the stage
const _h = new THREE.Vector3();
function hits(b) {
  const D = MH_DATA[b.clip]; if (!D) return;
  for (let i = 0; i < D.hit.length; i++) {
    const h = D.hit[i];
    let on = b.f >= h.f0 && b.f <= h.f1;
    if (b.clip === 'Harau') for (const o of [40, 80]) if (b.f >= h.f0 + o && b.f <= h.f1 + o) on = true;   // (his script loops the sweep three times)
    if (!on) continue;
    if (!boneAt(h.bone, h.off, _h)) continue;
    const r = Math.max(h.r, 3) * K;
    for (const C of live()) {
      if (C.ft.inv > 0 || C.slot === b.grab) continue;
      const cy = C.pos.y + 0.9, d = Math.hypot(C.pos.x - _h.x, cy - _h.y, C.pos.z - _h.z);
      if (d > r + 0.45) continue;
      const long = h.f1 - h.f0 > 20, last = b.hitT[C.slot];
      if (last != null && (!long || b.tick - last < 30)) continue;
      b.hitT[C.slot] = b.tick;
      strike(C, _h, h.dmg * DMG, h.ang, h.bkb + (ATKS[b.atk].push || 0), h.kbg, ATKS[b.atk].kb);
    }
  }
  if (b.clip === 'YubiBeam' && b.f >= 79 && b.f <= 650) lasers(b);
  if (b.clip === 'NigiruStart' && b.f === 28 && b.grab < 0) {   // the grab: whoever's in his closing hand
    boneAt('HandN', [0, -15, 0], _h);
    for (const C of live()) if (Math.hypot(C.pos.x - _h.x, C.pos.y + 0.9 - _h.y, C.pos.z - _h.z) < 17 * K + 0.5) { b.grab = C.slot; sfxAt('punch hit medium', C.pos, 0.6); break; }
  }
  if (b.clip === 'Nigiru' && (b.f === 20 || b.f === 70 || b.f === 134)) { const C = FIGHTERS.find(c => c.slot === b.grab); if (C) withFighter(C, () => arenaDamage(5, null)); }   // the squeezes
  if ((b.clip === 'NigiruEnd1' && b.f === 34 || b.clip === 'NigiruEnd2' && b.f === 33) && b.grab >= 0) {   // the throw
    const C = FIGHTERS.find(c => c.slot === b.grab); b.grab = -1;
    if (C) { boneAt('HandN', [0, 0, 0], _h); _h.y -= 3; strike(C, _h, 14, b.clip === 'NigiruEnd1' ? 50 : 80, 90 + ATKS.grab.push, 70, ATKS.grab.kb); }
  }
  if (b.clip === 'Yubideppou' && b.f === 4 && boneAt('Shot01N', [0, 0, 0], _h)) {   // the finger gun: a bullet at the target
    const T = FIGHTERS.find(C => C.slot === b.tgt) || live()[0];
    if (T) { _w.set(T.pos.x - _h.x, T.pos.y + 0.9 - _h.y, T.pos.z - _h.z).normalize().multiplyScalar(0.75); b.shots.push({ x: _h.x, y: _h.y, z: _h.z, vx: _w.x, vy: _w.y, vz: _w.z, life: 150 }); }
  }
}
function strike(C, at, dmg, ang, bkb, kbg, kbMul = 1) {
  let a = ang; if (a !== 361 && a > 90 && a < 270) a = 180 - a; if (a < 0) a += 360;
  let hx = C.pos.x - at.x, hz = C.pos.z - at.z, l = Math.hypot(hx, hz);
  if (l < 0.05) { hx = Math.sin(B().yaw); hz = Math.cos(B().yaw); l = 1; }
  withFighter(C, () => applyHit({ dmg: Math.max(1, dmg), a, hx: hx / l, hz: hz / l, hy: at.y, mel: { bkb, kbg, wdsk: 0, el: 'normal', sd: 0 }, kbMul, from: null, how: 'masterhand' }));
}
// YubiBeam: a laser from each fingertip, out along the finger (its EfN bone's -y) to the floor. Drawn as Brawl's: a
// white-hot core in a wide blue glow, a flare at the fingertip and a burst where it meets the floor; sized with him.
const BEAM_R = 0.13 * SIZE, BEAM_HIT = 0.42 * SIZE;
let flareTex = null;
function flareMap() {
  if (flareTex) return flareTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(200,230,255,0.85)'); g.addColorStop(0.6, 'rgba(80,150,255,0.3)'); g.addColorStop(1, 'rgba(40,90,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return (flareTex = new THREE.CanvasTexture(c));
}
function laserMesh() {
  const m = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const cyl = (r, mat) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 16, 1, true), mat);
  const g = new THREE.Group(); g.visible = false;
  const core = cyl(BEAM_R, m(0xffffff, 1)), mid = cyl(BEAM_R * 2.2, m(0x9fd2ff, 0.5)), glow = cyl(BEAM_R * 5, m(0x3a7dff, 0.22));
  const sp = (s) => { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareMap(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); o.scale.setScalar(s); return o; };
  const tip = sp(BEAM_R * 16), hit = sp(BEAM_R * 26);
  g.add(core, mid, glow); scene.add(g, tip, hit); tip.visible = hit.visible = false;
  g.userData = { core, mid, glow, tip, hit }; return g;
}
const BEAMS = [['Shot01N', 0], ['Shot02N', 1], ['F3rdEfN', 2], ['F4thEfN', 3]];
function laserLine(name, a, d) {
  const o = bones[name]; if (!o) return false;
  a.setFromMatrixPosition(o.matrixWorld); d.set(0, -1, 0).transformDirection(o.matrixWorld);
  return true;
}
const _a = new THREE.Vector3(), _d = new THREE.Vector3();
function lasers(b) {
  for (const [n] of BEAMS) {
    if (!laserLine(n, _a, _d)) continue;
    const L = d2floor(_a, _d);
    for (const C of live()) {
      if (C.ft.inv > 0) continue;
      const wx = C.pos.x - _a.x, wy = C.pos.y + 0.9 - _a.y, wz = C.pos.z - _a.z, t = Math.max(0, Math.min(L, wx * _d.x + wy * _d.y + wz * _d.z));
      if (Math.hypot(wx - _d.x * t, wy - _d.y * t, wz - _d.z * t) > BEAM_HIT) continue;
      const last = b.hitT['L' + C.slot]; if (last != null && b.tick - last < 24) continue;
      b.hitT['L' + C.slot] = b.tick; strike(C, _w.copy(_a).addScaledVector(_d, t), 1.6 * DMG, 85, 75, 100, ATKS.beam.kb);
    }
  }
}
// Laser fingers follow the players (the user's call: he stood where he started them, easy to walk out of): slowly, he
// turns round his hand toward his target (the nearest one standing, if his has gone) and drifts after it
const BEAM_TURN = 0.006, BEAM_DRIFT = 0.04;   // (radians a frame; metres a frame, 2.4 m/s)
function beamTrack(b, T) {
  if (!T || !standing(T)) { let bd = Infinity; T = null; for (const C of live()) { const d = Math.hypot(C.pos.x - b.x, C.pos.z - b.z); if (d < bd) { bd = d; T = C; } } }
  if (!T) return;
  if (boneAt('HandN', [0, 0, 0], _u)) {
    const ny = turn(b.yaw, Math.atan2(T.pos.x - _u.x, T.pos.z - _u.z), BEAM_TURN), d = ny - b.yaw, c = Math.cos(d), sn = Math.sin(d);
    const ox = b.x - _u.x, oz = b.z - _u.z, nx = ox * c + oz * sn, nz = oz * c - ox * sn;   // (swung round the hand, as steer does)
    b.x += nx - ox; b.z += nz - oz; b.gx += nx - ox; b.gz += nz - oz; b.yaw = ny; if (b.gyaw != null) b.gyaw = ny;
  }
  const p = placeFor(b, ATKS.beam.at, T.pos, 0), dx = p.x - b.gx, dz = p.z - b.gz, l = Math.hypot(dx, dz);
  if (l > 0.01) { const k = Math.min(1, BEAM_DRIFT / l); b.gx += dx * k; b.gz += dz * k; }
}
const d2floor = (a, d) => d.y < -0.05 ? Math.min(90, (a.y - ST.o.y) / -d.y) : 90;
// the finger gun's bullets
function shots(b) {
  for (let i = b.shots.length - 1; i >= 0; i--) {
    const s = b.shots[i]; s.x += s.vx; s.y += s.vy; s.z += s.vz;
    let hit = --s.life <= 0;
    if (!hit) for (const C of live()) {
      if (C.ft.inv > 0 || Math.hypot(C.pos.x - s.x, C.pos.y + 0.9 - s.y, C.pos.z - s.z) > 1.1) continue;
      strike(C, _h.set(s.x - s.vx * 3, s.y, s.z - s.vz * 3), 12, 361, 40, 70, ATKS.gun.kb); hit = true; break;
    }
    if (hit) b.shots.splice(i, 1);
  }
}
// held in his fist (Nigiru): kept at his palm, helpless (also after physics: horde.js afterBody)
function grabHold(b) {
  const C = FIGHTERS.find(c => c.slot === b.grab); if (!C || !boneAt('HandN', [0, -10, 0], _h)) return;
  if (!standing(C) && !H.down[C.slot]) { b.grab = -1; return; }
  withFighter(C, () => pin(_h));
}
function pin(p) {
  FT.pos.set(p.x, p.y - 0.9, p.z); FT.prev.copy(FT.pos); FT.vel.set(0, 0, 0); FT.kbN = 0; FT.grounded = false;
  FT.stun = Math.max(FT.stun || 0, 8); if (FT.state !== 'hitstun') { FT.tumble = false; FT.hitClip = 'hitstun_air2'; setState('hitstun'); }
}
export function bossAfterBody() { const b = B(); if (b && b.grab === ACTIVE.slot && bones.HandN) { boneAt('HandN', [0, -10, 0], _h); pin(_h); } }
// his sounds this frame (his script's: masterhand-data.js)
function sounds(b) {
  if (isQuiet()) return; const D = MH_DATA[b.clip]; if (!D) return;
  for (const [f, n] of D.snd) if (f === b.f) sfxAt('mh' + String(n).padStart(2, '0'), heard(root.position), b.clip === 'Entry' ? 1.3 : 0.9);
}
// Where to play one of his sounds from: heard at full from anywhere on the stage (the user's call: his were too quiet
// across it), still panned his way (a point HEARD_R m from this machine's player, toward him)
const HEARD_R = 2, _hp = new THREE.Vector3();
function heard(p) {
  if (!LOCAL) return p;
  _hp.copy(p).sub(LOCAL.pos); const l = _hp.length();
  return l <= HEARD_R ? p : _hp.multiplyScalar(HEARD_R / l).add(LOCAL.pos);
}

// ---------- being hit (primid.js PR.extra: player hits through the Primids' queries) ----------
const BODY = { extra: true, sph: [], hit(dmg, dir, slot, how, at) {
  const b = B(); if (!b || b.st !== 'p2' || dmg <= 0) { if (b && !isQuiet() && dmg > 0 && b.st !== 'dead') sfxAt('hDeny', heard(root.position), 0.3); return true; }   // (untouchable: a dull clink)
  if (slot != null && slot >= 0) { const k = 'h' + slot; if ((b.hitT[k] || 0) > b.tick) return true; b.hitT[k] = b.tick + 8; }
  const d = dmg * DMG_MUL * (how === 'melee' ? 1.2 : 1) * (PR.insta ? 3 : 1);   // (the Smash Ball: triple damage on him, not a K.O.)
  b.hp = Math.max(0, b.hp - d); b.dealt += d;
  if (slot != null && slot >= 0) { const D = b.dealtBy || (b.dealtBy = {}); D[slot] = (D[slot] || 0) + d; }   // (the results screen's damage column)
  if (!b.atk && b.sideT > 12) b.sideT = 4 + (srnd() * 8 | 0);   // (shot while floating: he swerves the other way soon)
  if (CB.coins) CB.coins(slot, b.hp <= 0);
  const mel = how === 'melee' && ACTIVE && slot === ACTIVE.slot;
  if (mel) S.hitstop = Math.max(S.hitstop || 0, Math.min(16, Math.floor(5 + dmg / 2.5)));   // (a melee hit lands with weight: the attacker's hitstop, a little over Melee's own 3 + dmg/3)
  if (!isQuiet()) {
    if (mel) {   // a hit sound by its strength, and Melee's spark where it landed
      const p = at || nearSph(FT.pos), tier = dmg < 6 ? 'medium' : 'strong';
      sfxAt('punch hit ' + tier, heard(p), 0.75, 0.9); hitSpark(p, 'normal', dmg, 40 + dmg * 4, dmg < 6 ? 1 : 2);
    } else sfxAt('punch hit light', heard(root.position), 0.35, 0.8);
    if (LOCAL && slot === LOCAL.slot) sfxAt('aHitSnd', root.position, 0.5); flash = 1;
  }
  if (b.hp <= 0) die(b);
  return true;
} };
const _ns = new THREE.Vector3();
function nearSph(p) {   // the point on his nearest hurt sphere toward p
  let best = null, bd = Infinity;
  for (const s of BODY.sph) { const d = Math.hypot(p.x - s[0], p.y + 1 - s[1], p.z - s[2]) - s[3]; if (d < bd) { bd = d; best = s; } }
  if (!best) return _ns.copy(root.position);
  _ns.set(p.x - best[0], p.y + 1 - best[1], p.z - best[2]); const l = _ns.length() || 1;
  return _ns.multiplyScalar(best[3] / l).add(_hp.set(best[0], best[1], best[2]));
}
function die(b) {
  b.mhLen = b.tick - b.t0;   // (the results screen: how long he took)
  b.st = 'dead'; b.t = 0; b.atk = null; b.grab = -1; b.shots = []; setClip(b, 'Yarare');
  CB.cue('Master Hand is going down!', true, null);
  if (!isQuiet()) console.info(`Master Hand fell after ${((b.tick - b.t0) / 60).toFixed(0)} s of fighting (${b.hpMax} health, ${CB.players().length} players)`);
}
function hurtSpheres(on) {
  BODY.sph.length = 0; if (!on) return;
  for (const [n, off, r] of HURT) if (boneAt(n, off, _h)) BODY.sph.push([_h.x, _h.y, _h.z, r * K * HURT_MUL]);
}
// Melee homing (arena.js pickTarget / assist / the lunge): his nearest hurt sphere as a target. Its height is the
// fighter's own, within the sphere, so a jump or a ground attack homes in on whichever part of him is near.
const aimT = { id: 'mh', st: 'live', extra: true, r: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3() };
BODY.aim = p => {
  const b = B(); if (!b || b.st !== 'p2' || !BODY.sph.length) return null;
  let best = null, bd = Infinity;
  for (const s of BODY.sph) { const d = Math.hypot(p.x - s[0], p.z - s[2]) - s[3]; if (d < bd) { bd = d; best = s; } }
  aimT.pos.set(best[0], Math.max(best[1] - best[3], Math.min(best[1] + best[3], p.y)), best[2]); aimT.r = best[3];
  aimT.vel.set(b.vx || 0, 0, b.vz || 0); aimT.pos.y -= 0.8; return aimT;   // (the lunge aims at 0.45 of a Primid's height above pos: about the sphere's level)
};
// a stand-in for CPUs to go after (horde.js primidTargets): one per CPU, at the hurt sphere nearest it (a ground fighter
// goes for his fingers when he's low, shoots his palm when he's up), aimed at its middle (arena.js aims at pos + 1 m), its
// velocity his own so their shots lead him
const stands = new Map();
export function bossTarget(C) {
  const b = B(); if (!b || b.st !== 'p2' || !BODY.sph.length) return null;
  const k = C ? C.slot : -1;
  let T = stands.get(k); if (!T) stands.set(k, T = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), charId: null, ft: { dying: 0, state: 'attack', dead: false }, tk: -1 });
  if (T.tk === b.tick) return T;
  let best = BODY.sph[0], bd = Infinity;
  if (C) for (const s of BODY.sph) { const d = Math.hypot(C.pos.x - s[0], C.pos.y + 1 - s[1], C.pos.z - s[2]) - s[3]; if (d < bd) { bd = d; best = s; } }
  const x = best[0], y = Math.max(ST.o.y, best[1] - 1), z = best[2];
  if (T.tk === b.tick - 1) T.vel.set(x - T.pos.x, y - T.pos.y, z - T.pos.z).clampLength(0, 1.5); else T.vel.set(0, 0, 0);
  T.pos.set(x, y, z); T.tk = b.tick; return T;
}
// A CPU's dodge (horde.js botJob): while he's attacking and his hand (or a laser's line) is near it, somewhere away from
// him on the stage; null when it's safe
const DODGE_R = 4, _dg = new THREE.Vector3();
export function bossDodge(C) {
  const b = B(); if (!b || b.st !== 'p2' || !b.atk || !BODY.sph.length) return null;
  let nx = 0, nz = 0, near = false;
  for (const s of BODY.sph) { const dx = C.pos.x - s[0], dz = C.pos.z - s[2], d = Math.hypot(dx, dz); if (d < s[3] + DODGE_R && C.pos.y + 1 > s[1] - s[3] - 3) { near = true; nx += dx / (d || 1); nz += dz / (d || 1); } }
  if (b.clip === 'YubiBeam' && b.f >= 40 && b.f <= 650) for (const [n] of BEAMS) {
    if (!laserLine(n, _a, _d)) continue; const L = d2floor(_a, _d), e = _dg.copy(_a).addScaledVector(_d, L);   // (where it meets the floor)
    const dx = C.pos.x - e.x, dz = C.pos.z - e.z, d = Math.hypot(dx, dz); if (d < 5) { near = true; nx += dx / (d || 1); nz += dz / (d || 1); }
  }
  if (!near) return null;
  const l = Math.hypot(nx, nz) || 1; let gx = C.pos.x + nx / l * 9, gz = C.pos.z + nz / l * 9;
  const ox = gx - ST.o.x, oz = gz - ST.o.z, r = Math.hypot(ox, oz), R = 26; if (r > R) { gx = ST.o.x + ox / r * R; gz = ST.o.z + oz / r * R; }   // (kept on the stage)
  return { x: gx, y: ST.o.y, z: gz };
}


// ---------- Giga Bowser: phase 2's fake-out final boss (characters/gigabowser.js, driven by arena.js's CPU AI) ----------
// He's a real fighter (FIGHTERS, C.hBoss; targets.js FOE.slot: on nobody's side) with boss rules on top:
//   health    GK_HP_PER x players, not a damage percent (his FT.hp: arena.js arenaDamage through BOSS_FT.dmg). At 0 he's
//             beaten (horde.js hordeDown -> gkDown): launched, knocked down and kept down (Melee has no defeat motion of
//             his own: DamageFly and the knockdown, as in his Adventure fight).
//   armour    (takeHit.js HIT_HOOK) weak hits only do damage: no hitstun, a tiny shove. Strong ones (a charged smash, an
//             explosive, anything under the Smash Ball, any hit of GK_FLINCH.any or more) make him flinch: a short hitstun
//             and a short shove. He can't be grabbed (gigabowser.js: his hurtboxes' grab flag off).
//   no falls  off the deck in the air he leaps back to the middle (gigabowser.js gkLeap: Bowser Bomb's drop on an arc),
//             landing with the ground shaking (gkStomp); arenaFall is cut off (BOSS_FT.fall). No stocks.
//   swarm     2+ players within GK_SWARM.r for GK_SWARM.t[tier] frames: Bowser Bomb (his own down special, ported from
//             ftkoopaspeciallw.c), whose landing sends a shockwave over the deck that drives them back.
//   anger     at 2/3 and 1/3 of his health he gets faster (GK_TIER.speed: his movement) and sharper (his CPU's reaction,
//             skill, turning); the swarm wait shortens.
// Tuning (the user's calls): GK_HP_PER, GK_FLINCH, GK_SWARM, GK_TIER, GK_STOMP. His own attacks are Melee's (his frame
// data: Giga Bowser's moves hit very hard as they are), so he's deadly up close and, at 5 m tall, easy to hit.
const GK_HP_PER = 3000;   // (about 1.5 minutes a player: a third of Master Hand's HP_PER)
const GK_FLINCH = { smash: 16, any: 24 };   // a smash of at least this damage flinches him; any hit of at least this
const GK_EXPLO = /explo|bomb|blast|rocket|grenade|missile|nikita|mortar|pkflash|smashball/i;   // (what landed it: arenaDamage's how)
const GK_SWARM = { r: 7, n: 2, t: [150, 105, 70], cd: 300 };   // radius (m), players, frames close by (per anger tier), cooldown
const GK_TIER = { speed: [1, 1.15, 1.3], react: [16, 10, 5], skill: [1, 1.25, 1.5], turn: [0.11, 0.15, 0.2] };
const GK_STOMP = { r: 10, dmg: 9, a: 35, bkb: 90, kbg: 50 };   // the landing's shockwave (Melee % and knockback units): out across the deck
// gkdown: frames to the fake victory (GAME!), until he's gone (behind the results screen), the screen's glitch, and Master Hand's rift
// (GK_GONE: he's gone as the results screen starts: its left half shows the stage, the players lined up)
const GK_WIN = 120, GK_GONE = GK_WIN, GK_GLITCH = 780, GK_RIFT = 840;
// GK_PEEK: his entrance starts behind the results screen this many frames before the tear, silently (the rift opening
// over the players' shoulders, him fading in: easy to miss at first), and carries on from there at GK_RIFT
const GK_PEEK = 180;   // (the user's calls: held longer, then cut by 5 s)
const GK_SLOW = 2.2;   // seconds (real time) of slow motion on the hit that beats him
let gkC = null, gkBase = null;
// (online every machine finds him by his seat in the synced state: b.gk.slot, a CPU online.js built as the 'boss')
const gkFighter = () => {
  if (!(gkC && FIGHTERS.includes(gkC)) && NET.on) { const b = B(), C = b && b.gk && FIGHTERS.find(F => F.slot === b.gk.slot && F.netKind === 'boss'); if (C) gkAttach(C); }
  return gkC && FIGHTERS.includes(gkC) ? gkC : null;
};
let gkMusic = -1;   // (the fight his music last started for: b.gk.t0)
export const gkFoe = () => { const b = B(), C = gkFighter(); return b && b.st === 'gk' && C && !C.ft.dying && !C.ft.dead ? C : null; };
export const gkTargets = () => { const b = B(); return b && b.st === 'gk' ? live() : []; };
function gkStop() {
  if (gkC) { if (FIGHTERS.includes(gkC)) { if (!NET.on) removeBot(gkC.slot); else NETBOT.leave(gkC.slot); } gkC = null; }
  gkMusic = -1;
  FOE.slot = -1; gkShock.visible = false; gkShockT = 0;
  if (gkBase) Object.assign(CHARS.gigabowser.fa, gkBase);
}
// he joins (bossFrame, outside the simulation, as the Assist Trophy's CPU): down from the sky onto the middle. Offline
// addBot; online the host asks online.js for him (arena.js NETBOT: every machine builds him, he comes into play together)
// and places him once he's in play (gkJoined).
function gkJoin(b) {
  const C = addBot('gigabowser', 0); if (!C) return;
  gkAttach(C); gkSetup(b, C);
}
// every machine: he's the boss (built online: gkAdded, before he's in play)
export function gkAdded(C) { C.hBoss = true; C.botName = C.label = 'Giga Bowser'; }
function gkAttach(C) {
  CHARS.gigabowser.onStomp = gkStomp;   // (gigabowser.js: his landings shake the deck)
  gkC = C; gkAdded(C); if (C.tag) C.tag.style.display = 'none';   // (his bar is the HUD's)
  FOE.slot = C.slot;
  const fa = CHARS.gigabowser.fa; if (!gkBase) gkBase = { walkMax: fa.walkMax, runMax: fa.runMax, dashInit: fa.dashInit, dashMax: fa.dashMax, airMax: fa.airMax }; else Object.assign(fa, gkBase);
}
// the host (online) or this machine: in play (online.js 'botGo')
export function gkJoined(C) { const b = B(); if (b && b.st === 'gkin') { gkAttach(C); gkSetup(b, C); } }
function gkSetup(b, C) {
  const o = ST.o, hp = 1;   // TEMPORARY (user test of the fake results screen): restore GK_HP_PER * Math.max(1, CB.players().length)
  withFighter(C, () => {
    FT.hpMax = FT.hp = hp; FT.inv = 0; FT.pos.set(o.x, o.y + 45, o.z); FT.prev.copy(FT.pos); FT.vel.set(0, 0, 0); FT.grounded = false;
    FT.yaw = Math.atan2(ST.spawns[0].x - o.x, ST.spawns[0].z - o.z);   // (facing the first player's spawn)
    FT.gkArc = [o.x, o.y + 45, o.z, o.x, o.y, o.z, 70, 0]; startMove('gkLeap');
  });
  b.gk = { slot: C.slot, tier: 0, swT: 0, cd: 180, dealt: {}, t0: b.tick };   // (dealt: damage per player, for the results screen)
  b.st = 'gk'; b.t = 0; b.t0 = b.tick;   // (the power-ups' clock: bossDropAt)
}
// per tick, his own (horde.js hordeFighter, the boss bound)
const ACTIONABLE = { idle: 1, walk: 1, dash: 1, run: 1, turn: 1, skid: 1, land: 1, crouch: 1 };
export function gkTick(C) {
  const b = B(); if (!b || C !== gkC) return;
  if (b.st === 'gkdown') {   // beaten: down and kept there
    FT.hDown = 1; FT.hp = 0; FT.techAt = -999; FT.techQ = false; FT.blocking = false;
    if (FT.state !== 'down' && FT.state !== 'hitstun') { if (FT.grounded) { setState('down'); FT.f = 26; FT.vel.set(0, FT.vel.y, 0); } else { FT.tumble = true; FT.hitClip = 'hitstun_air3'; setState('hitstun'); } }
    if (FT.state === 'hitstun') FT.stun = Math.max(FT.stun || 0, 30);
    return;
  }
  if (b.st !== 'gk') return;
  const g = b.gk;
  // anger: faster and sharper at 2/3 and 1/3 of his health
  const k = FT.hp / Math.max(1, FT.hpMax), tier = k < 1 / 3 ? 2 : k < 2 / 3 ? 1 : 0;
  if (tier > g.tier) {
    g.tier = tier; const fa = CHARS.gigabowser.fa, sp = GK_TIER.speed[tier];
    for (const n in gkBase) fa[n] = gkBase[n] * sp;
    if (!isQuiet()) { CB.cue(tier === 1 ? 'Giga Bowser is getting angry!' : 'Giga Bowser is furious!', false, null); sfxAt('hStructFall', FT.pos, 0.6, 1.3); }
  }
  if (C.bot) { C.bot.react = GK_TIER.react[g.tier]; C.bot.skill = GK_TIER.skill[g.tier]; C.bot.turn = GK_TIER.turn[g.tier]; }
  // off the deck: a leap back to the middle
  const o = ST.o, off = Math.abs(FT.pos.x - o.x) > ST.hx - 0.5 || Math.abs(FT.pos.z - o.z) > ST.hz - 0.5 || FT.pos.y < o.y - 1.5;
  if (!FT.grounded && off && FT.moveName !== 'gkLeap') { gkLeap(); return; }
  // a swarm: Bowser Bomb
  if (g.cd > 0) g.cd--;
  let n = 0; for (const D of live()) if (Math.hypot(D.pos.x - FT.pos.x, D.pos.z - FT.pos.z) < GK_SWARM.r && D.pos.y - FT.pos.y < 3) n++;
  g.swT = n >= GK_SWARM.n ? g.swT + 1 : Math.max(0, g.swT - 2);
  if (g.swT >= GK_SWARM.t[g.tier] && g.cd <= 0 && FT.grounded && ACTIONABLE[FT.state]) { g.swT = 0; g.cd = GK_SWARM.cd; startMove('dspecial'); }
}
function gkLeap() {
  const o = ST.o, x0 = FT.pos.x, y0 = FT.pos.y, z0 = FT.pos.z, d = Math.hypot(o.x - x0, o.z - z0);
  FT.stun = 0; FT.kbN = 0; FT.tumble = false; FT.move = null;
  FT.gkArc = [x0, y0, z0, o.x, o.y, o.z, Math.round(40 + d * 0.8), Math.max(6, o.y - y0 + 8)];
  startMove('gkLeap');
}
function gkFall() { if (!ACTIVE.hBoss || ACTIVE !== gkC) return false; const b = B(); if (b && b.st === 'gk' && FT.moveName !== 'gkLeap') gkLeap(); return true; }   // (never falls out)
// his health: hits come off his pool (the Smash Ball triples them, as on Master Hand); coins as for Master Hand
function gkDmg(dmg, from, how) {
  if (!ACTIVE.hBoss) return dmg;
  const b = B(); if (!b || b.st !== 'gk' || ACTIVE !== gkC) return 0;
  const d = dmg * (PR.insta ? 3 : 1);
  if (from != null && b.gk) b.gk.dealt[from] = (b.gk.dealt[from] || 0) + Math.min(d, Math.max(0, FT.hp));
  if (CB.coins && from != null && from !== ACTIVE.slot) CB.coins(from, FT.hp - d * 2.5 <= 0);
  return d;
}
// his armour (takeHit.js applyHit): weak hits only hurt; strong ones flinch him, a short shove; never a launch
function gkHit(m) {
  if (!ACTIVE.hBoss) return null;
  const b = B(); if (!b || b.st !== 'gk' || ACTIVE !== gkC) return 'miss';
  arenaDamage(m.dmg, m.from, m.hs, m.how);
  if (m.ns) return 'damage';
  const strong = PR.insta || GK_EXPLO.test(m.how || '') || m.dmg >= GK_FLINCH.any || /smash/.test(m.how || '') && m.dmg >= GK_FLINCH.smash;
  _h.copy(FT.pos); _h.y += 2.6; hitSpark(m.sp ? _w.fromArray(m.sp) : _h, (m.mel && m.mel.el) || 'normal', m.dmg, strong ? 120 : 30, m.mel && m.mel.lv);
  if (!isQuiet()) sfxAt(strong ? 'punch hit strong' : 'punch hit light', FT.pos, strong ? 0.7 : 0.4, strong ? 0.8 : 0.9);
  if (FT.hDown || b.st !== 'gk') return 'hit';
  if (!strong) {   // a tiny shove on the ground, a moment's hitlag
    S.hitstop = Math.max(S.hitstop || 0, Math.min(6, 2 + (m.dmg / 4 | 0)));
    if (FT.grounded) { FT.vel.x += (m.hx || 0) * 0.02; FT.vel.z += (m.hz || 0) * 0.02; }
    return 'hit';
  }
  if (FT.moveName === 'gkLeap' || /^dspecial/.test(FT.moveName || '')) return 'hit';   // (no flinch out of a leap or a stomp)
  FT.stun = 14; FT.move = null; FT.charge = 0; FT.jabOn = false; FT.kbN = 0; FT.tumble = false; FT.mel = true; FT.hitKb = 40; FT.topF = 0;
  FT.vel.set((m.hx || 0) * 0.12, FT.grounded ? 0 : FT.vel.y, (m.hz || 0) * 0.12);   // (a short shove)
  FT.hitClip = FT.grounded ? 'hitstun_mid2' : 'hitstun_air2'; S.hitstop = Math.max(S.hitstop || 0, 8);
  setState('hitstun');
  return 'hit';
}
// beaten (horde.js hordeDown, from arena.js die at 0 health): launched up and away, then down for good
export function gkDown(C) {
  const b = B(); if (!b || C !== gkC) return true;
  if (b.st !== 'gk') return true;
  b.st = 'gkdown'; b.t = 0; if (b.gk) b.gk.len = b.tick - b.gk.t0;
  C.dummy = true;   // (his CPU stops: arena.js botInput)
  const A = FIGHTERS.find(D => D.slot === FT.lastBy); let hx = A ? FT.pos.x - A.pos.x : 1, hz = A ? FT.pos.z - A.pos.z : 0; const l = Math.hypot(hx, hz) || 1;
  FT.hp = 0; FT.hDown = 1; FT.move = null; FT.vel.set(hx / l * 0.18, 0.42, hz / l * 0.18); FT.grounded = false; FT.tumble = true; FT.kbN = 0;
  FT.hitClip = 'hitstun_air3'; setState('hitstun'); FT.stun = 90; S.hitstop = Math.max(S.hitstop || 0, 20);
  if (!isQuiet()) { stageMusic(null); sfxAt('punch hit strong', FT.pos, 1, 0.6); voice('damageFly', 0.95); }   // (his Melee cry, launched)
  if (!NET.on && !isQuiet()) S.slowT = GK_SLOW;   // (the last hit in slow motion, main.js; solo only: online can't slow its clock)
  return true;
}
// The fake victory (gkdown): Melee's ending, played straight. "GAME!", "This game's winner is... <fighter>!" and its victory
// fanfare, then a results screen recapping the run (per player: K.O.s, coins, stocks left, damage dealt to Giga Bowser;
// the run: difficulty, rounds, the boss's time) with its numbers counting up. At GK_GLITCH it glitches, the fanfare cuts,
// and at GK_RIFT it tears apart as Master Hand comes in. Visual only (bossFrame, from b.t); nothing in it is simulated.
// The line-up (simulated, so every machine has it): the players posed side by side in front of the middle, between the
// dais and the near ridge, playing their victory animations, backs to where Master Hand's rift opens (beyond the far
// ridge, startEntry); the best scorers a step nearer the camera. FT.posed holds their input neutral (fighter.js). At
// GK_RIFT they're let go facing the rift, the camera back behind each player.
const POSE = { z: 12, dx: 1.8, dz: 0.45, cam: [-1.4, 1.5, 21], look: [-1.4, 3.0, -8], fov: 46 };   // (lower, a little left so the line isn't cut off at the edge, a flatter field of view)
function poseLine(b) {
  const o = ST.o, cx = o.x + POSE.cam[0], cz = o.z + POSE.cam[2];
  const ps = CB.players().filter(C => !H.out[C.slot]).sort((x, y) => (H.kills[y.slot] || 0) - (H.kills[x.slot] || 0) || x.slot - y.slot);
  b.pose = ps.map(C => C.slot);
  ps.forEach((C, i) => withFighter(C, () => {
    const x = o.x + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * POSE.dx, z = o.z + POSE.z - i * POSE.dz;
    FT.dead = false; FT.dying = 0; FT.inv = 9999; FT.hp = Math.max(FT.hp, 1);
    fighterSpawnAt(x, o.y + 0.5, z, Math.atan2(cx - x, cz - z)); setState('victory'); FT.posed = 1;
  }));
}
function unpose(b) {
  if (!b.pose) return;
  for (const s of b.pose) { const C = FIGHTERS.find(F => F.slot === s); if (C) withFighter(C, () => {
    FT.posed = 0; FT.inv = 60; FT.yaw = Math.PI; setState(FT.grounded ? 'idle' : 'air');   // (facing the rift: -z)
    if (C === LOCAL) { S.camYaw = FT.yaw + Math.PI; S.camPitch = 0.1; }
  }); }
  b.pose = null;
}
// its camera (arena.js CAM_HOOK; this machine's): in front of the line, looking over it toward the rift, the stage drawn in
// the screen's left half (a view offset: the results panel is on the right)
let camOn = false;
function resCam(dt, off) {
  const b = B(), on = !off && resNow(b) >= RES_LEAD && b.pose;
  if (!on) { if (camOn) { camOn = false; camera.clearViewOffset(); camera.updateProjectionMatrix(); } return false; }
  const o = ST.o, w = innerWidth, h = innerHeight;
  camera.position.set(o.x + POSE.cam[0], o.y + POSE.cam[1], o.z + POSE.cam[2]);
  camera.lookAt(o.x + POSE.look[0], o.y + POSE.look[1], o.z + POSE.look[2]);
  camera.fov = POSE.fov; camera.setViewOffset(w, h, w * 0.24, 0, w, h); camera.updateProjectionMatrix(); camOn = true;
  return true;
}
// The results screen: the fake one after Giga Bowser (from b.t, simulated, until Master Hand tears it at GK_RIFT) and the
// real one once Master Hand is beaten (2026-12-21: the same screen; from the clock, as the horde stops ticking at 'won';
// its countdown is real and goes back to the main menu). resNow: frames into it, or -1 when it's not up.
// GAME! comes first, RES_LEAD frames before the line-up, while everyone's still in the fight (the user's call); the line-up,
// its camera and the panel come up at RES_LEAD, the winner's call and the stage clear with them.
const RES_LEAD = 100;
const RES_SONG = Math.round(5.59 * 60);   // (Melee's stage clear, ff_1p01, then results.brstm, looping)
const RES_END = RES_LEAD + 15 * 60;       // (the real one: 15 s from when it's shown, then the main menu)
const MH_RES = 300;                       // (b.t in 'dead' when the real line-up comes: bossTick)
let realT0 = 0;
function resNow(b) {
  if (!b || !S.arena || !LOCAL || !onStage(LOCAL)) return -1;
  if (b.st === 'gkdown' && b.t >= GK_WIN - RES_LEAD) return b.t - (GK_WIN - RES_LEAD);
  if (b.st === 'dead' && !b.pose && b.t >= MH_RES - RES_LEAD) { realT0 = 0; return b.t - (MH_RES - RES_LEAD); }
  if (b.st === 'dead' && b.pose) { if (!realT0) realT0 = performance.now(); return RES_LEAD + (performance.now() - realT0) * 0.06; }
  realT0 = 0; return -1;
}
const resTime = f => { const s = Math.round((f || 0) / 60); return (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); };
function resLeave() { const el = document.getElementById('gmLeave'); if (el) el.click(); }   // (the pause menu's own Leave: offline, back to the main menu)
let fres = null;
const resEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function resScreen(b) {
  const rt = resNow(b), real = !!b && b.st === 'dead';
  if (rt < 0) {
    if (fres && !fres.gone) { fres.gone = true; if (fres.fan) sfxStop(fres.fan); const el = fres.el; el.classList.add('tear'); setTimeout(() => el.remove(), 700); }
    if (!b || b.st !== 'gkdown' && b.st !== 'dead') fres = null;
    return;
  }
  const q = isQuiet(), t = b.t;
  if (!fres) {
    const el = document.createElement('div'); el.className = 'fake-res';
    const ps = CB.players().slice().sort((x, y) => (H.kills[y.slot] || 0) - (H.kills[x.slot] || 0));
    const win = ps.includes(LOCAL) ? LOCAL : ps[0], W = CHARS[win.ft.charId || win.charId] || {};
    const tm = resTime(b.gk && b.gk.len);
    const nm = C => C.botName ? C.botName : C === LOCAL ? 'You' : 'P' + (C.slot + 1);
    const cid = C => C.ft.charId || C.charId;
    el.innerHTML = `<div class="fr-game"><img src="textures/hud/call-game.png" alt="GAME!"></div>
      <div class="fr-panel"><div class="fr-head"><b>RESULTS</b><span>Primid Horde · ${resEsc((H.diff || '').toUpperCase())} · cleared</span></div>
      <div class="fr-run"><div><i>Rounds</i><em data-n="${H.round || 0}">0</em></div><div><i>Final wave K.O.s</i><em data-n="${b.killed || 0}">0</em></div><div><i>Giga Bowser</i><em>${tm}</em></div>${real ? `<div><i>Master Hand</i><em>${resTime(b.mhLen)}</em></div>` : ''}</div>
      <div class="fr-rows">${ps.map((C, i) => `<div class="fr-row${C === LOCAL ? ' me' : ''}" style="--d:${i * 0.12}s"><span class="fr-rank">${i + 1}</span>
        <img src="textures/css-${resEsc(cid(C))}.png" alt="" onerror="this.style.visibility='hidden'"><span class="fr-name">${resEsc(nm(C))}<small>${resEsc((CHARS[cid(C)] || {}).name || '')}</small></span>
        <span><i>K.O.s</i><em data-n="${H.kills[C.slot] || 0}">0</em></span><span><i>Coins</i><em data-n="${H.coins[C.slot] || 0}">0</em></span>
        <span><i>Stocks</i><em data-n="${b.stocks[C.slot] != null ? b.stocks[C.slot] : STOCKS}">0</em></span><span><i>${real ? 'Damage to Master Hand' : 'Damage to Giga'}</i><em data-n="${Math.round(((real ? b.dealtBy : b.gk && b.gk.dealt) || {})[C.slot] || 0)}">0</em></span></div>`).join('')}</div>
      <div class="fr-cont">Returning to the main menu in <b>${real ? 15 : 10}</b>...</div></div>`;
    document.body.append(el);
    fres = { el, ems: [...el.querySelectorAll('em[data-n]')], cd: el.querySelector('.fr-cont b'), win, W, said: 0, fan: null, gone: false, real, left: false };
  }
  const f = fres, el = f.el;
  if (!q && f.said === 0) { f.said = 1; narrate('game'); }
  if (!q && f.said === 1 && rt >= RES_LEAD) {   // the winner's call and Melee's 1P stage-clear jingle (ff_1p01) together; then the results song, looping
    f.said = 2; const an = f.W.announce; narrate('this games winner is', an ? () => narrate(an) : null);
    f.fan = fanfare(STAGE_CLEAR); f.songAt = rt + RES_SONG;
  }
  if (!q && f.said === 2 && rt >= f.songAt) { f.said = 3; f.fan = null; stageMusic('results.brstm'); }
  el.classList.toggle('show', rt >= RES_LEAD);
  const k = Math.min(1, Math.max(0, (rt - RES_LEAD - 40) / 150));   // (the numbers count up)
  for (const e of f.ems) e.textContent = Math.round(+e.dataset.n * k);
  if (f.real) {   // the real countdown: back to the main menu at 0
    f.cd.textContent = Math.max(0, Math.ceil((RES_END - rt) / 60));
    if (rt >= RES_END && !f.left) { f.left = true; resLeave(); }
    return;
  }
  f.cd.textContent = Math.max(2, Math.ceil((GK_RIFT + 60 - t) / 60));   // (the countdown: Master Hand tears in just before it reaches 1)
  if (t >= GK_GLITCH && !el.classList.contains('glitch')) {
    el.classList.add('glitch'); if (f.fan) { sfxStop(f.fan); f.fan = null; }
    f.said = 3; if (!q) stageMusic(null);   // (the portal's sound cuts the results song off)
    if (!q) { sfxAt('hWarp', LOCAL.pos, 1.3, 0.35); sfxAt('hStructFall', LOCAL.pos, 0.7, 0.5); }
  }
}
// the ground shaking (gigabowser.js CHARS.gigabowser.onStomp: Bowser Bomb's or a leap's landing): a shockwave out over the deck,
// driving back whoever's standing on it near him
const gkShock = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffb070, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
gkShock.rotation.x = -Math.PI / 2; gkShock.visible = false; scene.add(gkShock);
let gkShockT = 0;
function gkStomp(leap) {
  const b = B(), C = ACTIVE; if (!b || C !== gkC || b.st !== 'gk' && b.st !== 'gkin') return;
  const p = FT.pos;
  for (const D of live()) {
    const dx = D.pos.x - p.x, dz = D.pos.z - p.z, d = Math.hypot(dx, dz);
    if (d > GK_STOMP.r || D.pos.y - p.y > 2.2 || D.ft.inv > 0) continue;
    const l = d || 1, k = 1 - d / GK_STOMP.r * 0.5;   // (weaker toward the edge of it)
    withFighter(D, () => applyHit({ dmg: Math.round(GK_STOMP.dmg * k), a: GK_STOMP.a, hx: d ? dx / l : 1, hz: d ? dz / l : 0, hy: D.pos.y + 0.3, mel: { bkb: GK_STOMP.bkb * k, kbg: GK_STOMP.kbg, wdsk: 0, el: 'normal', sd: 0 }, kbMul: 1, from: C.slot, how: 'gkstomp' }));
  }
  if (!isQuiet()) { gkShockT = 1; gkShock.position.set(p.x, ST.o.y + 0.15, p.z); sfxAt('hStructFall', LOCAL ? LOCAL.pos : p, leap ? 1 : 0.8, 0.75); spawnRing(p, 4); }
}
function gkFrame(b, dt) {
  if (gkShockT > 0) { gkShockT = Math.max(0, gkShockT - dt * 1.4); const k = 1 - gkShockT; gkShock.scale.setScalar(1 + k * GK_STOMP.r * 1.4); gkShock.material.opacity = gkShockT * 0.9; gkShock.visible = gkShockT > 0; }
  if (b.st === 'gkin' && !gkFighter()) {
    if (!NET.on) gkJoin(b);
    else if (NET.host && b.gkSeat < 0) {   // (online: once; he comes in when every machine has his model)
      b.gkSeat = NETBOT.join('gigabowser', 0, 'Giga Bowser', 'boss');
      if (b.gkSeat < 0) { clearStage(); startEntry(b); }   // (no seat free: straight to Master Hand)
    }
  }
  const C = gkFighter();
  if (b.st === 'gk' && C && gkMusic !== b.gk.t0 && !isQuiet()) { gkMusic = b.gk.t0; stageMusic('sp_giga'); sfxAt('hWarp', LOCAL ? LOCAL.pos : ST.o, 1.2, 0.5); }   // (Melee's Giga Bowser music; Master Hand keeps Final Destination)
  // beaten: gone (behind the results screen) before Master Hand's rift opens
  if (b.st === 'gkdown' && b.t >= GK_GONE && C) { if (!NET.on) removeBot(C.slot); else if (NET.host) NETBOT.leave(C.slot); }
  if (gkC && !FIGHTERS.includes(gkC)) { gkC = null; FOE.slot = -1; if (gkBase) Object.assign(CHARS.gigabowser.fa, gkBase); }
}

// ---------- drawing (horde.js hordeFrame) ----------
const portalM = new THREE.Group(); portalM.visible = false; scene.add(portalM);
{
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.09, 8, 40), new THREE.MeshBasicMaterial({ color: 0xc89aff }));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.2, 40), new THREE.MeshBasicMaterial({ color: 0x8a5aff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  portalM.add(ring, disc); portalM.userData = { ring, disc };
}
let lookOn = false, flash = 0, hidFac = false;
// His entrance (phase 2's 'entry', the Entry clip: he glides in from the side for ~400 frames, laughs at 120, settles at
// ~395): a rift tears open where he starts, he comes out of it glowing violet-white and faded in, the rift closes behind
// him, the glow fades as he settles, and a shockwave rolls over the deck as he lands. Drawing only (bossFrame).
const RIFT = { open: 30, hold: 230, shut: 280, fade: [200, 380], land: 395 };
const addMat = (c, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
const riftG = new THREE.Group(); riftG.visible = false; scene.add(riftG);
const riftCore = new THREE.Mesh(new THREE.CircleGeometry(1, 48), addMat(0x6a2cff, 0.55));
const riftRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.08, 64), addMat(0xe8d8ff));
const riftRing2 = new THREE.Mesh(new THREE.RingGeometry(1.08, 1.3, 64, 1), addMat(0xa070ff, 0.35));   // (a soft outer halo)
riftG.add(riftCore, riftRing, riftRing2);
const riftLight = new THREE.PointLight(0x9a6aff, 0, 120); riftG.add(riftLight);
const shock = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 64), addMat(0xd8c8ff)); shock.rotation.x = -Math.PI / 2; shock.visible = false; scene.add(shock);
let eGlow = 0, eFade = 1, eLast = -1, shockT = 0, riftAt = null;
function setFade(o) {
  if (o === eFade) return; const was = eFade < 1; eFade = o;
  for (const m of allMats) { if (m.userData.op0 == null) { m.userData.op0 = m.opacity; m.userData.tr0 = m.transparent; } m.opacity = m.userData.op0 * o; if ((o < 1) !== was) { m.transparent = o < 1 || m.userData.tr0; m.needsUpdate = true; } }
}
function entryOff() { riftG.visible = false; shock.visible = false; shockT = 0; eGlow = 0; setFade(1); eLast = -1; riftAt = null; }
function entryFx(b, dt) {
  if (shockT > 0) {   // the landing's shockwave, out across the deck
    shockT = Math.max(0, shockT - dt); const k = 1 - shockT / 0.9;
    shock.scale.setScalar(2 + k * 60); shock.material.opacity = (1 - k) * 0.9; shock.visible = shockT > 0;
  }
  if (b.st !== 'entry' && !peeking(b) || !model || model === 'loading' || !bones.HandN) { if (riftG.visible || eGlow || eFade < 1) { riftG.visible = false; eGlow = 0; setFade(1); riftAt = null; eLast = -1; } return; }
  const f = b.f;
  if (!riftAt) { bones.HandN.updateMatrixWorld(true); riftAt = new THREE.Vector3().setFromMatrixPosition(bones.HandN.matrixWorld); }   // (where he comes out: his hand at the clip's start)
  const R = 13 * SIZE / 1.65;   // (the rift: tall enough for him)
  const o = f < RIFT.open ? f / RIFT.open : f < RIFT.hold ? 1 : Math.max(0, 1 - (f - RIFT.hold) / (RIFT.shut - RIFT.hold));
  riftG.visible = o > 0; riftG.position.copy(riftAt); riftG.rotation.set(0, b.yaw + Math.PI / 2, 0);   // (facing along his travel: his local x)
  const t = performance.now() / 1000, ease = o * o * (3 - 2 * o);
  riftG.scale.set(R * ease * 0.75, R * (0.3 + 0.7 * ease) * 1.25, 1);
  riftRing.rotation.z = t * 1.6; riftRing2.rotation.z = -t * 0.9; riftCore.material.opacity = 0.45 + 0.15 * Math.sin(t * 9);
  riftLight.intensity = 4 * ease;
  setFade(Math.min(1, f / 60));
  eGlow = f < RIFT.fade[0] ? 1 : Math.max(0, 1 - (f - RIFT.fade[0]) / (RIFT.fade[1] - RIFT.fade[0]));
  if (!isQuiet()) {   // (behind the results screen too: the rift and landing sound as they happen)
    if (eLast < 0 && f < 10) sfxAt('hWarp', LOCAL ? LOCAL.pos : riftAt, 1.4, 0.55);   // (the rift tearing open: the warp, low)
    if (eLast < RIFT.land && f >= RIFT.land) { shockT = 0.9; shock.position.set(b.x, ST.o.y + 0.15, b.z); sfxAt('hStructFall', LOCAL ? LOCAL.pos : root.position, 1, 0.7); }
  }
  eLast = f;
}
let facN = -1;
function showFacility(on) {
  const M = ARENA; if (!M.group || !M.boss) return;
  if (hidFac === !on && facN === M.group.children.length) return; hidFac = !on; facN = M.group.children.length;   // (again when one is added: the pod and suit load late)
  for (const c of M.group.children) if (c !== M.boss.group) c.visible = on;
}
// the horde's and the world's props (doors, barriers, the crate, wall buys: groups of their own, CB.groups) far from the
// stage (FAR_GROUPS: horde.js and world.js add theirs): hidden every frame while you're on it (some are re-shown each
// frame by their own code), shown again after
export const FAR_GROUPS = [];
const farHid = new Set();
function hideFar(on) {
  if (!on) { for (const c of farHid) c.visible = true; farHid.clear(); return; }
  for (const G of FAR_GROUPS) for (const c of G.children) {
    if (!c.visible) continue;
    const dx = c.position.x - ST.o.x, dz = c.position.z - ST.o.z;
    if (dx * dx + dz * dz > 160 * 160) { c.visible = false; farHid.add(c); }
  }
}
export function bossFrame(dt, t) {
  const b = B(); ST = ARENA.boss || ST;
  S.hordeArenaCam = !!(b && H.on && (b.st === 'p2' || b.st === 'dead' || /^gk/.test(b.st)) && LOCAL && onStage(LOCAL));   // (arena.js: the horde camera eases back to Arena's for the fight)
  if (!b || !ST || !H.on) { if (root.visible || portalM.visible) { root.visible = false; portalM.visible = false; } hud.hidden = true; return; }
  // the portal over the Exit's pedestal
  portalM.visible = b.st === 'gather';
  if (portalM.visible) {
    const q = ST.portal; portalM.position.set(q.x, q.y + 1.6, q.z); portalM.rotation.y = t * 0.6;
    portalM.userData.disc.material.opacity = 0.45 + 0.15 * Math.sin(t * 5); portalM.userData.ring.rotation.z = t * 2;
  }
  // the stage's look while you're on it, and the facility hidden
  const me = !!(LOCAL && b.in[LOCAL.slot]);
  if (me !== lookOn) {
    lookOn = me; if (!ARENA.look0) ARENA.look0 = ARENA.look;
    ARENA.look = me ? ST.look : ARENA.look0; arenaLook(ARENA.look); showFacility(!me); if (!me) hideFar(false);
  }
  if (me) { hideFar(true); showFacility(false); }   // (each frame: hides what loads after, e.g. the pod and suit)
  // the structures sinking
  if (ST.hidden) { const y = Math.max(-8, ST.structs.position.y - dt * 4); ST.structs.position.y = y; ST.structs.visible = y > -7.9; }
  // the hand
  root.visible = !!model && model !== 'loading' && (!MH_AWAY[b.st] || peeking(b)) && handY() < OFF * 1.4;
  gkFrame(b, dt); resScreen(b);
  if (root.visible && flash > 0) { flash = Math.max(0, flash - dt * 6); }
  entryFx(b, dt);
  const e = 0.16 + flash * 0.5; for (const x of mats) x.emissive.setRGB(e + eGlow * 0.75, e + eGlow * 0.45, e + eGlow);   // (eGlow: his entrance, a violet-white glow)
  // lasers
  for (const [n, i] of BEAMS) {
    const c = beams[i]; if (!c) continue;
    const U = c.userData; c.visible = root.visible && b.clip === 'YubiBeam' && b.f >= 79 && b.f <= 650 && laserLine(n, _a, _d);
    U.tip.visible = U.hit.visible = c.visible; if (!c.visible) continue;
    const L = d2floor(_a, _d), fl = 0.85 + 0.15 * Math.sin(t * 47 + i * 1.7), on = Math.min(1, (b.f - 79) / 6);   // (a flicker; a few frames to fire up)
    c.position.copy(_a).addScaledVector(_d, L / 2); c.quaternion.setFromUnitVectors(_u.set(0, 1, 0), _d);
    U.core.scale.set(on * fl, L, on * fl); U.mid.scale.set(on, L, on); U.glow.scale.set(fl, L, fl);
    U.tip.position.copy(_a); U.tip.material.opacity = on * fl;
    U.hit.position.copy(_a).addScaledVector(_d, L); U.hit.material.opacity = L < 89 ? on * (0.75 + 0.25 * Math.sin(t * 31 + i)) : 0;
  }
  // bullets
  while (shotsG.children.length < b.shots.length && bullet) { const m = bullet.clone(); m.scale.setScalar(K); shotsG.add(m); }
  shotsG.children.forEach((m, i) => { const s = b.shots[i]; m.visible = !!s; if (s) { m.position.set(s.x, s.y, s.z); m.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz); } });
  drawHud(b);
}

// ---------- the HUD: his health bar (not over him), your stocks ----------
const hud = document.createElement('div'); hud.className = 'mh-hud'; hud.hidden = true;
hud.innerHTML = '<b>MASTER HAND</b><div class="mh-bar"><i class="mh-lag"></i><i class="mh-fill"></i></div><p class="mh-stocks"></p>';
document.body.append(hud);
const hFill = hud.querySelector('.mh-fill'), hLag = hud.querySelector('.mh-lag'), hStocks = hud.querySelector('.mh-stocks'), hName = hud.querySelector('b');
let lagK = 1, hpLast = -1;
const hBar = hud.querySelector('.mh-bar');
// Giga Bowser's bar (phase 2) is the usual one. Master Hand's (phase 3) is Ganondorf's in Tears of the Kingdom: the box is
// the usual size, but at full health the meter inside runs on past the box's end to MH_PAD px short of the screen's right edge,
// so it breaks the layout but every hit shows (the fill is the
// same fraction of his real health, HP_PER x players). It comes up as he does, behind the results screen (peekEntry; drawn over
// that screen), and fills in one straight go through his Entry clip, through the box and on past its end, full on the
// fight's first frame: so it never fills while he can be hit (the user's call; it used to fill over 22.4 s
// from the fight's start). Each hit flashes it, so damage reads off screen too.
const MH_PAD = 8;   // px left between the full meter's end and the screen's right edge (the user's call: on screen, so damage shows)
const mhFill = b => Math.max(0, Math.min(1, b.f / (LEN.Entry - 1)));   // (his Entry clip's frame -> the meter's fill: straight, no easing)
function drawHud(b) {
  const gk = b.st === 'gk' || b.st === 'gkdown' && b.t < GK_WIN, G = gk && gkFighter();
  const intro = peeking(b) || b.st === 'entry';
  const show = S.arena && (b.st === 'p2' || b.st === 'dead' || gk || intro);
  const stk = LOCAL && b.in[LOCAL.slot] ? b.stocks[LOCAL.slot] : null;
  hud.hidden = !S.arena || !show && stk == null;
  if (hud.hidden) return;
  hud.classList.toggle('nobar', !show);
  hud.classList.toggle('totk', show && !gk); hud.classList.toggle('over', peeking(b));   // (over the results screen)
  const nm = gk ? 'GIGA BOWSER' : 'MASTER HAND'; if (hName.textContent !== nm) { hName.textContent = nm; lagK = 1; hpLast = -1; }
  let over = 1, k;
  if (gk) { k = G ? Math.max(0, G.ft.hp) / Math.max(1, G.ft.hpMax) : 0; }
  else {
    const r = hBar.getBoundingClientRect(); over = r.width > 0 ? Math.max(1, (innerWidth - r.left - MH_PAD) / r.width) : 1;   // (full: out past the box to just short of the screen's edge)
    if (intro) lagK = 0;   // (lagK 0: the damage trail starts empty; left at 1 it drained from the far end and met the fill at the box's end, which read as a change of speed)
    k = intro ? mhFill(b) : b.hp / Math.max(1, b.hpMax);
  }
  if (hpLast >= 0 && k < hpLast - 1e-6) { hud.classList.remove('hit'); void hud.offsetWidth; hud.classList.add('hit'); }   // (a hit: the bar flashes)
  hpLast = k;
  lagK = Math.max(k, lagK - 0.004); if (lagK < k) lagK = k;
  hFill.style.width = (k * over * 100).toFixed(2) + '%'; hLag.style.width = (lagK * over * 100).toFixed(2) + '%';
  const s = stk == null ? '' : 'Stocks ' + '●'.repeat(Math.max(0, stk)) + '○'.repeat(Math.max(0, STOCKS - stk));
  if (hStocks.textContent !== s) hStocks.textContent = s;
}
