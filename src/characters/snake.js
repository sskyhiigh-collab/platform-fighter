// Snake (character index 16, skin16): the user's own m-ex Snake mod (a Smash REX port), ripped from their modded Melee
// dump: PlSnk.dat (fighter data, scripts, ext_attr), PlSnkAJ.dat (motions), PlSnk{Nr,Re,Bu,Gr,Br,Wh}_001.dat (costumes).
// Frame data and attributes come from PlSnk.dat's scripts (tools/melee-rip/fd_game.py), then gen-data.py and mevents.py.
// Rig: the mod's own skeleton (joint_NN = JObj index); its common-bone table is m-ex's (data/fighters/065.json).
// Specials follow the mod's C code (Snake/src/snake.c), with its SnakeAttr values from PlSnk.dat:
//   Hand Grenade (pin at frame 18, cooked while B is held, walk while cooking, thrown on frame 9 of the throw by the stick),
//   Nikita (launched at frame 30, steered while the remote is held, B / shield lets go), Cypher (rises 70 frames, one air
//   use per airtime, act after 18, B after 8 lets go, never helpless), C4 (placed / stuck on frame 8, second press blows it).
// His forward smash's RPG blast and up smash's mortar shell are the mod's too (OnFrame). Items: snake-items.js.
import * as THREE from 'three';
import { S } from '../state.js';
import { IN, held, took, BUF } from '../core/input.js';
import { FT, fwdX, fwdZ, setState, turnToward } from '../fighter/state.js';
import { SNAKE_ATTR } from './snake-attrs.js';
import { RIGS } from '../fighter/rig.js';
import { grabSet } from '../fighter/grabs.js';
import { startMove, airActions } from '../fighter/actions.js';
import { tryLedge } from '../fighter/recovery.js';
import { arenaAirCancel } from '../arena/arena.js';
import { MU } from '../fighter/melee.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { targets } from '../fighter/targets.js';
import { SNAKE_FD as FD } from './snake-frames.js';
import { SA, GRENADE, NIKITA, C4, count, find, throwGrenade, grenadeInHand, launchNikita, placeC4, fireShell, boomFx, explode, touching } from './snake-items.js';

// m-ex's bone table for Snake (065.json): hip 4, waist 5, bust 6, head 25, arms 8 / 9 / 11 and 36 / 37 / 39, legs 52-54
// and 56-58 (toes the joint after each foot); RHaveN 48 holds the grenade, RHandN 39 the RPG, launcher, detonator, Cypher
RIGS.snake = { hips: 'joint_02', spine: ['joint_06'], torso: 'joint_06', head: 'joint_25', shL: 'joint_08', elL: 'joint_09', fistL: 'joint_11', shR: 'joint_36', elR: 'joint_37', fistR: 'joint_39', hipL: 'joint_52', knL: 'joint_53', footL: 'joint_54', toeL: 'joint_55', hipR: 'joint_56', knR: 'joint_57', footR: 'joint_58', toeR: 'joint_59' };
export const SNAKE_FA = { walkAccel: 0.1 * MU, runAccel: 0.1 * MU, wdSpeed: 0.2, jumpH: 1.0 * MU, jumpHMax: 1.0 * MU, djumpH: 0.9 * MU, maxJumps: 2 };

const U = v => v * MU, SC = 1.02;   // (SC: his model scale, attr.model_scaling: the mod's offsets are scaled by it)
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 4 };
const specHeld = () => held('spec') || held('specDown') || held('specUp');
// a ground / air swap keeps the frame and the move's own counters (the mod's state_var1 and SnakeData carry over)
const KEEP = ['snCook', 'snPin', 'snThr', 'snNk', 'snPut', 'snBl'];
const keep = n => () => { const f = FT.f, k = KEEP.map(x => FT[x]); startMove(n); FT.f = f; KEEP.forEach((x, i) => { FT[x] = k[i]; }); };
// The mod's SnakeAttr (PlSnk.dat ext_attr; the item numbers are in snake-items.js SA)
const SN = { pin: 18, throwF: 9, walk: 0.75, nkLaunch: 30, nkY: 13, cyRise: 2.9, cyFrames: 70, cyDrift: 0.06, cyAct: 18, c4Radius: 7, c4Blast: 10,
  shFire: 28, shX: 7, shY: 6, shVx: 0.48, shVy: 4.95, fsX: 16, fsY: 3, fsBoom: 10 };
const _p = new THREE.Vector3();
function boneW(name, out) {   // a joint's world position (the rig's named joints aren't all of his)
  const j = S.GLB.ready && S.GLB.model && S.GLB.model.getObjectByName(name);
  if (j) j.getWorldPosition(out); else out.copy(FT.pos).setY(FT.pos.y + 1.2);
  return out;
}
const at = (x, y) => _p.set(FT.pos.x + fwdX() * U(x * SC), FT.pos.y + U(y * SC), FT.pos.z + fwdZ() * U(x * SC));

export const SNAKE_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 3, 20] }), jab2: fromFD('jab2', { next: ['jab3', 4, 22] }), jab3: fromFD('jab3'),
  dashattack: fromFD('dashattack'),
  // (his five forward tilt scripts are one and the same)
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_m', 'ftilt_l'] }), ftilt_h: fromFD('ftilt_h'), ftilt_m: fromFD('ftilt_m'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash', angled: ['fsmash_h', 'fsmash_m', 'fsmash_l'] }),
  fsmash_h: fromFD('fsmash_h', { chargeKey: 'smash' }), fsmash_m: fromFD('fsmash_m', { chargeKey: 'smash' }), fsmash_l: fromFD('fsmash_l', { chargeKey: 'smash' }),
  usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Hand Grenade: draw (pin pulled at 18), cook (hold B; walking on the ground), throw (forward / up / down by the stick)
  nspecial: fromFD('nspecial_start', sp), nspecialAir: fromFD('nspecial_start_air', asp),
  nspecialHold: fromFD('nspecial_hold', sp), nspecialHoldAir: fromFD('nspecial_hold_air', asp),
  nspecialWalkF: fromFD('nspecial_walk_f', sp), nspecialWalkB: fromFD('nspecial_walk_b', sp),
  nspecialThrow: fromFD('nspecial_throw', sp), nspecialThrowAir: fromFD('nspecial_throw_air', asp),
  nspecialThrowHi: fromFD('nspecial_throw_hi', sp), nspecialThrowHiAir: fromFD('nspecial_throw_hi_air', asp),
  nspecialThrowLw: fromFD('nspecial_throw_lw', sp), nspecialThrowLwAir: fromFD('nspecial_throw_lw_air', asp),
  // Nikita: launch, the remote (steering), putting it away
  sspecial: fromFD('sspecial_start', sp), sspecialAir: fromFD('sspecial_start_air', asp),
  sspecialOp: fromFD('sspecial_op', sp), sspecialOpAir: fromFD('sspecial_op_air', asp),
  sspecialAway: fromFD('sspecial_away', sp), sspecialAwayAir: fromFD('sspecial_away_air', asp),
  // Cypher: grab it (5 frames), the rise (70), letting go (a normal fall after: no helpless)
  uspecial: fromFD('uspecial_start', sp), uspecialAir: fromFD('uspecial_start_air', asp),
  uspecialHang: fromFD('uspecial_hang', { ...asp, total: SN.cyFrames, iasa: SN.cyFrames }),
  uspecialCut: fromFD('uspecial_cut', asp),
  // C4: the reach (7), then placing it on the floor, sticking it on someone, or (one already out) the detonator
  dspecial: fromFD('dspecial_start', sp), dspecialAir: fromFD('dspecial_start_air', asp),
  dspecialGround: fromFD('dspecial_ground', sp), dspecialGroundAir: fromFD('dspecial_ground_air', asp),
  dspecialEnemy: fromFD('dspecial_enemy', sp), dspecialEnemyAir: fromFD('dspecial_enemy_air', asp),
  dspecialBlast: fromFD('dspecial_blast', sp), dspecialBlastAir: fromFD('dspecial_blast_air', asp),
};
const M = SNAKE_MOVES;
const swap = (g, a) => { M[g].offEdge = keep(a); M[a].onLand = () => { keep(g)(); FT.vel.y = 0; }; };

// ---------- Hand Grenade ----------
// FT.snCook: frames since the pin came out (-1: none in hand); FT.snPin: the pin's frame has passed; FT.snThr: thrown
function cook() {
  if (FT.snCook < 0) return;
  if (++FT.snCook >= SA.grFuse) { grenadeInHand(boneW('joint_48', _p)); FT.snCook = -1; }   // held too long: it goes off in his hand
}
const kind = () => {   // Grenade_Kind: the stick past 0.5 up or down (arena: the crosshair's pitch)
  const y = S.arena ? IN.ap || 0 : held('upMod') || held('up') ? 1 : held('crouch') || held('downMod') ? -1 : 0;
  return y > 0.5 ? 'Hi' : y < -0.5 ? 'Lw' : '';
};
const throwName = () => 'nspecialThrow' + kind() + (FT.grounded ? '' : 'Air');
const endGr = () => { if (FT.grounded) setState('idle'); else { setState('air'); FT.airAnim = 'fall'; FT.airF = 99; } };
for (const n of ['nspecial', 'nspecialAir']) {
  M[n].pick = () => { FT.snCook = -1; FT.snPin = 0; return n; };
  M[n].tick = f => {
    if (!FT.snPin && f >= SN.pin) { FT.snPin = 1; if (count(GRENADE) < 2) FT.snCook = 0; }   // (two out already: he draws nothing)
    cook(); return false;
  };
  M[n].then = () => FT.snCook < 0 ? null : specHeld() ? (FT.grounded ? 'nspecialHold' : 'nspecialHoldAir') : throwName();
}
swap('nspecial', 'nspecialAir');
// cooking on the ground: he moves at his full run speed, turning to the stick, and plays his run motion (the mod's
// own cook-walk motions are not used)
function holdTick(name) {
  return () => {
    cook();
    if (FT.snCook < 0) { endGr(); return true; }
    if (!specHeld()) { if (S.arena) FT.yaw = IN.ay ?? FT.yaw; startMove(throwName()); return true; }
    if (!FT.grounded) return false;
    const on = IN.mag > 0.25, sp = U(SNAKE_ATTR.runSpeed) * Math.min(1, IN.mag), tx = on ? IN.x / IN.mag * sp : 0, tz = on ? IN.z / IN.mag * sp : 0;
    FT.vel.x += (tx - FT.vel.x) * 0.3; FT.vel.z += (tz - FT.vel.z) * 0.3;
    if (on) turnToward(IN.ang, 0.3);
    const want = on ? 'nspecialWalkF' : 'nspecialHold';
    if (want !== name) startMove(want);
    return true;
  };
}
for (const n of ['nspecialHold', 'nspecialHoldAir', 'nspecialWalkF', 'nspecialWalkB']) { M[n].tick = holdTick(n); M[n].then = () => n; }
Object.assign(M.nspecialWalkF, { clip: 'run', clipLoop: true, blendIn: 4 });
M.nspecialHold.offEdge = M.nspecialWalkF.offEdge = M.nspecialWalkB.offEdge = 'nspecialHoldAir';
M.nspecialHoldAir.onLand = () => { startMove('nspecialHold'); FT.vel.y = 0; };
const GR_V = { '': [SA.grVx, SA.grVy], Hi: [SA.grVxHi, SA.grVyHi], Lw: [SA.grVxLw, SA.grVyLw] };
for (const k of ['', 'Hi', 'Lw']) {
  const g = 'nspecialThrow' + k, a = g + 'Air';
  M[g].tick = M[a].tick = f => {
    if (f === 1) FT.snThr = 0;
    if (!FT.snThr && f >= SN.throwF) { FT.snThr = 1; if (FT.snCook >= 0) throwGrenade(boneW('joint_48', _p), ...GR_V[k], FT.snCook); FT.snCook = -1; }
    return false;
  };
  swap(g, a);
}

// ---------- Nikita ----------
// The air versions fall at a quarter of his gravity to 0.6 and lose 5% of their drift a frame (SAir_Phys)
const sAir = () => { FT.vel.y = Math.max(FT.vel.y - S.FA.gravity * 0.25, -U(0.6)); FT.vel.x *= 0.95; FT.vel.z *= 0.95; return true; };
M.sspecialAir.pick = () => { if (FT.vel.y < 0) FT.vel.y *= 0.3; return 'sspecialAir'; };
for (const n of ['sspecial', 'sspecialAir']) {
  M[n].tick = f => {
    if (f === 1) FT.snNk = 0;
    if (!FT.snNk && f >= SN.nkLaunch) { FT.snNk = 1; if (!find(NIKITA)) launchNikita(at(6 / SC, SN.nkY / SC)); }
    return n === 'sspecialAir' ? sAir() : false;
  };
  M[n].then = () => (find(NIKITA) ? 'sspecialOp' : 'sspecialAway') + (n === 'sspecialAir' ? 'Air' : '');
}
for (const n of ['sspecialOp', 'sspecialOpAir']) {
  const air = n === 'sspecialOpAir';
  M[n].tick = () => {   // SOp_Anim: let go when it's gone or blown, or on B / shield
    const b = find(NIKITA);
    if (!b || took('shield') || took('spec') || took('specUp') || took('specDown')) { startMove(air ? 'sspecialAwayAir' : 'sspecialAway'); return true; }
    return air ? sAir() : false;
  };
  M[n].then = () => air ? 'sspecialAwayAir' : 'sspecialAway';
}
for (const [g, a] of [['sspecial', 'sspecialAir'], ['sspecialOp', 'sspecialOpAir'], ['sspecialAway', 'sspecialAwayAir']]) swap(g, a);

// ---------- Cypher ----------
// One air use per airtime (FT.snCy: the landing count, FT.landN, it was used in; a second one in the air is the let-go,
// HiCut). On the ground the mod's OnFrame clears the flag each frame, so a grounded Cypher leaves one for the air.
const used = () => FT.snCy === (FT.landN || 0);
M.uspecialAir.pick = () => { if (used()) return 'uspecialCut'; FT.snCy = FT.landN || 0; FT.vel.y = 0; return 'uspecialAir'; };
// The take-off keeps a hair of upward speed: lifted 0.02 m at a standstill, the landing check (0.02 m down) caught the
// floor on some surfaces by float rounding and landed him at once
const takeOff = () => { if (FT.grounded) { FT.grounded = false; FT.pos.y += 0.02; FT.ff = false; FT.vel.y = Math.max(FT.vel.y, 0.001); } return 'uspecialHang'; };
M.uspecial.then = takeOff; M.uspecialAir.then = takeOff;
M.uspecialHang.tick = f => {
  if (tryLedge()) return true;   // (both ledges: Fighter_CollAir_GrabBothLedgesWalljump)
  if (f > SN.cyAct && !(BUF.jump > 0) && (S.arena ? arenaAirCancel() : airActions())) return true;   // aerials and the air dodge (no jump)
  if (f > 8 && (took('spec') || took('specUp'))) { startMove('uspecialCut'); return true; }
  const t = Math.min(1, f / SN.cyFrames);
  FT.vel.y = U(SN.cyRise * (1 - t) * (1 - t));
  if (IN.mag > 0.2) { FT.vel.x += IN.x * U(SN.cyDrift); FT.vel.z += IN.z * U(SN.cyDrift); }
  const h = Math.hypot(FT.vel.x, FT.vel.z), c = U(0.9); if (h > c) { FT.vel.x *= c / h; FT.vel.z *= c / h; }
  return true;
};
M.uspecialHang.then = () => 'uspecialCut';

// ---------- C4 ----------
M.dspecial.pick = () => find(C4) ? 'dspecialBlast' : 'dspecial';
M.dspecialAir.pick = () => find(C4) ? 'dspecialBlastAir' : 'dspecialAir';
for (const n of ['dspecial', 'dspecialAir']) M[n].then = () => {   // LwStart_Anim: someone within its reach (6 ahead, 7 up, radius 7) gets it
  const T = touching(at(6 / SC, 7 / SC), SN.c4Radius); FT.snC4 = T || null;
  return (T ? 'dspecialEnemy' : 'dspecialGround') + (n === 'dspecialAir' ? 'Air' : '');
};
for (const n of ['dspecialGround', 'dspecialGroundAir', 'dspecialEnemy', 'dspecialEnemyAir']) {
  const airN = /Air$/.test(n), enemy = /Enemy/.test(n);
  M[n].tick = f => {
    if (f === 1) FT.snPut = 0;
    if (!FT.snPut && f >= 8) {
      FT.snPut = 1;
      const T = enemy && FT.snC4 && targets().includes(FT.snC4) ? FT.snC4 : null;
      const b = placeC4(airN ? _p.set(FT.pos.x, FT.pos.y + U(5), FT.pos.z) : at(5, 0.3 / SC), T);
      if (b && !T && !airN) b.st = 1;   // set down on the floor: it rests
    }
    return false;
  };
}
for (const n of ['dspecialBlast', 'dspecialBlastAir']) M[n].tick = f => {
  if (f === 1) FT.snBl = 0;
  if (!FT.snBl && f >= SN.c4Blast) { FT.snBl = 1; const b = find(C4); if (b) explode(b, SA.c4Dmg, SA.c4Size); }
  return false;
};
for (const [g, a] of [['dspecial', 'dspecialAir'], ['dspecialGround', 'dspecialGroundAir'], ['dspecialEnemy', 'dspecialEnemyAir'], ['dspecialBlast', 'dspecialBlastAir']]) swap(g, a);

// ---------- Forward smash (RPG) and up smash (mortar) ----------
// The RPG's blast shows in front of him (16 ahead, 3 up, size 10) as its hitbox comes out, hit or miss; the mortar
// launches its shell on frame 28 (7 ahead, 6 up; 0.32 along, 3.3 up)
for (const n of ['fsmash_h', 'fsmash_m', 'fsmash_l']) {
  const first = Math.min(...M[n].hb.map(h => h.f[0]));
  M[n].tick = f => { if (f === 1) FT.snFs = 0; if (!FT.snFs && f >= first) { FT.snFs = 1; boomFx(at(SN.fsX, SN.fsY).clone(), SN.fsBoom); } return false; };
}
M.usmash.tick = f => { if (f === 1) FT.snUs = 0; if (!FT.snUs && f >= SN.shFire) { FT.snUs = 1; fireShell(at(SN.shX, SN.shY).clone(), SN.shVx, SN.shVy); } return false; };

Object.assign(SNAKE_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
// Release frames: each throw script's release command (0x14, ftAction_800718A4's throw flag), on the throw's own last
// frame at the latest (dthrow's comes on 40 of 39)
for (const n of ['fthrow', 'bthrow', 'uthrow', 'dthrow']) M[n].throw.f = Math.min(FD[n].throwRelease || M[n].total, M[n].total - 1);   // (grabs.js lets go on the move's last frame without a throw: a release on or past it comes one frame sooner)
nameMoves(SNAKE_MOVES);
export const SNAKE_ROOTV = {};
// held props (the mod's Port_Prop slots, each pinned to its bone as the mod does: the prop's root takes the bone's matrix)
const mv = F => (F.state === 'attack' || F.state === 'aerial') ? F.moveName || '' : '';
export const SNAKE_PROPS = [
  { model: 'models/snake-rpg.glb', bone: 'joint_39', article: 1, attach: 0, show: F => /^fsmash/.test(mv(F)) },
  { model: 'models/snake-nikita-launcher.glb', bone: 'joint_39', article: 1, attach: 0, show: F => /^sspecial/.test(mv(F)) },
  { model: 'models/snake-detonator.glb', bone: 'joint_39', article: 1, attach: 0, show: F => /^dspecialBlast/.test(mv(F)) },
  { model: 'models/snake-mortar.glb', bone: 'joint_00', article: 1, attach: 0, show: F => mv(F) === 'usmash', look: o => { o.position.set(0, 0, 7); } },   // (mortar_z: 7 along TopN's z)
  { model: 'models/snake-grenade.glb', bone: 'joint_48', article: 1, attach: 0, show: F => { const n = mv(F); return /^nspecial/.test(n) && (F.snCook >= 0 || n === 'nspecial' || n === 'nspecialAir'); } },
  { model: 'models/snake-cypher.glb', bone: 'joint_39', article: 1, attach: 0, show: F => /^uspecial(Air|Hang)?$/.test(mv(F)) },
];
