// Ganondorf (character index 13, skin13): ripped from the user's Melee files (PlGnNr.dat and costumes, PlGnAJ.dat /
// GmRstMGn.dat motions; tools/melee-rip mrip.py). Frame data and attributes come straight from PlGn.dat's subaction
// scripts and attributes (tools/melee-rip/fd_game.py), then tools/gen-data.py and mevents.py. His / her rig is Melee's
// own (joint_NN = the JObj index, as the frame data's bones).
// Specials: Melee runs Ganondorf's specials through Captain Falcon's code (decomp ftGanon/ftganon.c's motion table
// points at ftCaptain/ftcaptainspecial*.c). Warlock Punch and Wizard's Foot are ported from that C with PlGn.dat's own
// special attributes (GN below); Gerudo Dragon and Dark Dive copy falcon.js's Comet Rush and Skyhook logic directly.
import { S } from '../state.js';
import { IN } from '../core/input.js';
import { FT, fwdX, fwdZ } from '../fighter/state.js';
import { RIGS, jointWorld } from '../fighter/rig.js';
import { v1 } from '../core/util.js';
import { spawnRing } from '../core/particles.js';
import { sfxHop } from '../core/audio.js';
import { targets } from '../fighter/targets.js';
import { grabSet, seize } from '../fighter/grabs.js';
import { airDrift, startMove } from '../fighter/actions.js';
import { MU } from '../fighter/melee.js';
import { fromFD as buildMove, nameMoves, pummelFD, hit, addHits } from '../fighter/framedata.js';
import { GANONDORF_FD as FD } from './ganondorf-frames.js';
import { GANONDORF_SWORD_FD as SFD, GANONDORF_SWORD_SND } from './ganondorf-sword-frames.js';
import { MELEE_SOUNDS } from './melee-sounds.js';

// PlCo.dat's parts table for kind 25
RIGS.ganondorf = { hips: 'joint_02', spine: ['joint_17'], torso: 'joint_17', head: 'joint_19', shL: 'joint_21', elL: 'joint_22', fistL: 'joint_23', shR: 'joint_65', elR: 'joint_66', fistR: 'joint_67', hipL: 'joint_06', knL: 'joint_07', footL: 'joint_09', toeL: 'joint_10', hipR: 'joint_12', knR: 'joint_13', footR: 'joint_15', toeR: 'joint_16' };
// PlGn.dat common attributes: walk accel +0x4, run accel +0x20, jump h +0x3C, max +0x48, air jump h multiplier +0x54
export const GANONDORF_FA = { walkAccel: 0.08 * MU,   // (his +0x4 walk accel is 0 in Melee: he walks on +0x0's 0.08 initial speed; the engine needs an accel)
  runAccel: 0.08 * MU, wdSpeed: 0.2, jumpH: 0.9 * MU, jumpHMax: 1.8 * MU, djumpH: 1.0 * MU, maxJumps: 2 };

const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 10 };
export const GANONDORF_MOVES = {
  jab1: fromFD('jab1'),   // Melee: one hit (frames 3-5), no follow-up; jab2 is an unused motion with no hitboxes
  jab2: fromFD('jab2'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_m', 'ftilt_l'] }), ftilt_h: fromFD('ftilt_h'), ftilt_m: fromFD('ftilt_m'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash' }), usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Warlock Punch
  nspecial: fromFD('nspecial', sp), nspecialAir: fromFD('nspecial_air', air),
  // Gerudo Dragon and Dark Dive: Captain Falcon's Comet Rush and Skyhook logic (falcon.js), on Ganondorf's own clips and frame data
  sspecial: fromFD('sspecial_start', sp), sspecialHit: fromFD('sspecial', sp),
  sspecialAir: fromFD('sspecial_start_air', { ...asp, landLag: 20 }), sspecialAirHit: fromFD('sspecial_air', { ...asp, helpless: true, landLag: 20 }),
  uspecial: fromFD('uspecial', { ...sp, helpless: true, landLag: 20, noRoot: true }), uspecialAir: fromFD('uspecial_air', { ...asp, helpless: true, landLag: 20, noRoot: true }),
  uspecialCatch: fromFD('uspecial_catch', { ...asp, grip: 'fistL', landLag: 10 }),
  uspecialThrow: fromFD('uspecial_throw', { ...asp, grip: 'fistL', landLag: 10 }),
  // Wizard's Foot: the kick, then its end on the ground or in the air
  dspecial: fromFD('dspecial', sp), dspecialOff: fromFD('dspecial', { ...air, special: true }), dspecialEnd: fromFD('dspecial_end', sp), dspecialEndAir: fromFD('dspecial_end_air', air),
  dspecialAir: fromFD('dspecial_air', { ...air, special: true }), dspecialAirEnd: fromFD('dspecial_air_end', sp), dspecialAirEndAir: fromFD('dspecial_air_end_air', air),
};
const M = GANONDORF_MOVES;
const U = v => v * MU;
const keep = n => () => { const f = FT.f, c = [FT.cmd0, FT.cmd1, FT.cmd2, FT.cmd3]; startMove(n); FT.f = f; [FT.cmd0, FT.cmd1, FT.cmd2, FT.cmd3] = c; };   // Melee's ground / air swap keeps the frame and the script's flags
const fall = () => { FT.vel.y = Math.max(FT.vel.y - S.FA.gravity, -S.FA.terminal); };
// ftCaptain_DatAttrs from PlGn.dat (ftData+4)
const GN = {
  nStickNeg: 0.125, nStickPos: 0.7, nAngle: 45, nVel: 0.8, nVelMul: 0.92,
  lHitSpd: 0.7, lHitMax: 0, lGroundLag: 0.8, lLandLag: 0.8, lGroundTraction: 1.6, lAirLandTraction: 3.0,
};

// ---------- Warlock Punch: ftcaptainspecialn.c ----------
// Ground: the motion and friction. Air: at the script's flag 0 (frame 65) he lunges at 0.8 (+0xC) along his facing,
// angled by the stick up to 45 degrees (+0x8; the stick counts from 0.125 to 0.7, +0x0 / +0x4: 2D only, where the
// stick has an up and down); flag 1 then picks his physics: 1 (frames 65-72) the lunge slows by x0.92 (+0x10) a frame,
// 2 (from 73) he falls with no drift; before it, normal air physics. Ground and air swap mid-move, frame kept.
function lungeAngle() {
  if (!S.d2) return 0;
  const y = IN.y || 0, a = Math.max(0, Math.min(Math.abs(y), GN.nStickPos) - GN.nStickNeg);
  return Math.sign(y) * a * GN.nAngle / (GN.nStickPos - GN.nStickNeg) * Math.PI / 180;
}
M.nspecialAir.tick = () => {
  if (FT.cmd0) { FT.cmd0 = 0; const a = lungeAngle(), v = U(GN.nVel); FT.vel.set(fwdX() * v * Math.cos(a), v * Math.sin(a), fwdZ() * v * Math.cos(a)); }
  if (FT.cmd1 === 1) { FT.vel.multiplyScalar(GN.nVelMul); return true; }
  if (FT.cmd1 === 2) { fall(); return true; }
  return false;
};
M.nspecial.offEdge = keep('nspecialAir'); M.nspecialAir.onLand = () => { keep('nspecial')(); FT.vel.y = 0; };

// ---------- Gerudo Dragon: Falcon's Comet Rush (falcon.js cometTick) ----------
// The start clip carries him forward; the strike comes when someone is right in front, or at the end. Off an edge it
// has no swap of its own, so running off cancels it into a normal fall (as Falcon's).
const inReach = T => {
  const dx = T.pos.x - FT.pos.x, dz = T.pos.z - FT.pos.z, along = dx * fwdX() + dz * fwdZ();
  const a = S.arena ? 1.4 : 1;   // arena: a wider strike window
  return along > 0 && along < 1.6 * a && Math.abs(dx * fwdZ() - dz * fwdX()) < 0.9 * a && Math.abs(T.pos.y - FT.pos.y) < 1.6 * a;
};
const dragonTick = f => {
  if (f > 6 && targets().some(inReach)) { startMove(FT.grounded ? 'sspecialHit' : 'sspecialAirHit'); return true; }
  if (!FT.grounded) { FT.vel.y = Math.max(FT.vel.y - 0.004, -0.05); return true; }   // a slow glide in the air
  return false;
};
M.sspecial.tick = M.sspecialAir.tick = dragonTick;
// no one in reach by the end: no strike (and none of its end lag)
M.sspecial.then = () => targets().some(inReach) ? (FT.grounded ? 'sspecialHit' : 'sspecialAirHit') : null;
M.sspecialAir.then = () => targets().some(inReach) ? 'sspecialAirHit' : null;
M.sspecialHit.onHit = M.sspecialAirHit.onHit = () => { FT.vel.x *= 0.1; FT.vel.z *= 0.1; };
M.sspecial.arenaK = M.sspecialAir.arenaK = 2.2;   // arena mode: covers much more ground (as Comet Rush)

// ---------- Dark Dive: Falcon's Skyhook ----------
// Wind up, then a rising arc at frame 13 (the script's flag 0; the catch window runs through the rise, grab boxes 13-33)
M.uspecial.tick = M.uspecialAir.tick = f => {
  if (f < 13) { if (FT.grounded) return false; FT.vel.multiplyScalar(0.7); return true; }
  if (f === 13) { FT.grounded = false; FT.state = 'aerial'; FT.ff = false; FT.vel.y = 0.44; FT.vel.x = fwdX() * 0.07; FT.vel.z = fwdZ() * 0.07; sfxHop(0.8); return true; }
  FT.vel.y = Math.max(-S.FA.terminal, FT.vel.y - 0.014);
  airDrift(0.5);
  return true;
};
M.uspecial.onGrab = M.uspecialAir.onGrab = T => { seize(T); FT.grounded = false; startMove('uspecialCatch'); jointWorld('fistL', v1); spawnRing(v1, 1.0); };
M.uspecialCatch.tick = () => { FT.vel.set(0, 0, 0); return true; };   // hang there for the catch
M.uspecialCatch.then = () => 'uspecialThrow';
M.uspecialCatch.onHit = () => { jointWorld('fistL', v1); spawnRing(v1, 1.4); };
M.uspecialThrow.throw.f = 1;          // released on the throw's first frame (its clip carries him)

// ---------- Wizard's Foot: ftcaptainspeciallw.c ----------
// The kick travels by its motion, ground or air (sliding off or landing swaps freely). Its first hit cuts the slide
// to x0.7 (+0x74, once: +0x78 is 0). It ends in dspecial_end (on the ground: 0.8 speed, +0x7C, flag 2 then brakes at
// traction x1.6, +0x84) or dspecial_end_air. The air kick lands into dspecial_air_end (traction x3.0, +0x88, while
// flag 2 is up), or ends in the air with dspecial_air_end_air.
M.dspecial.tick = M.dspecialOff.tick = f => { if (f === 1) FT.gnLw = 1; FT.vel.x *= FT.gnLw; FT.vel.z *= FT.gnLw; return true; };
M.dspecial.onHit = M.dspecialOff.onHit = () => { if (FT.gnLw === 1) FT.gnLw = GN.lHitSpd; };
M.dspecial.offEdge = keep('dspecialOff'); M.dspecialOff.onLand = () => { keep('dspecial')(); FT.vel.y = 0; };   // (dspecialOff: the ground kick carried off the ledge)
M.dspecial.then = () => 'dspecialEnd'; M.dspecialOff.then = () => 'dspecialEndAir';
M.dspecialEnd.tick = () => { if (FT.cmd2) { const k = Math.max(0, 1 - S.FA.friction * GN.lGroundTraction / Math.max(1e-6, Math.hypot(FT.vel.x, FT.vel.z))); FT.vel.x *= k; FT.vel.z *= k; return true; } return false; };
M.dspecialAir.onLand = () => { startMove('dspecialAirEnd'); FT.vel.y = 0; };
M.dspecialAir.then = () => 'dspecialAirEndAir';
M.dspecialAirEnd.tick = () => { if (FT.cmd2) { const k = Math.max(0, 1 - S.FA.friction * GN.lAirLandTraction / Math.max(1e-6, Math.hypot(FT.vel.x, FT.vel.z))); FT.vel.x *= k; FT.vel.z *= k; return true; } return false; };
Object.assign(GANONDORF_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
// PlGn.dat's four throw scripts are Captain Falcon's command for command, so his dthrow's knockdown bounce (falcon.js)
M.dthrow.throw.bounce = true;
// Release frames: each throw script's release command (PlGn.dat; ftcmd's "Reverse Direction", index 0: ftAction_800718A4
// sets the throw flag and the throw code lets go). grabs.js lets go before a move's last frame, so at most total - 1
for (const [n, f] of Object.entries({ fthrow: 18, bthrow: 20, uthrow: 15, dthrow: 20 })) M[n].throw.f = Math.min(f, M[n].total - 1);
// ---------- Sword of Power (arena secondary, arena.js GUNS.ganondorf.sword) ----------
// His own sword (model set 1, on joint_78; blade along its +y, 3.6 to 15.3 units), swung with Melee's beam sword
// motions from PlGnAJ.dat (mspec.json: sword_jab = Swing1, sword_ftilt = Swing3, sword_fsmash = Swing41; sword_jab_air:
// Swing1 over his fall's legs). Hit windows, damage and knockback are his own PlGn.dat Swing scripts' (Create Hitbox:
// Swing1 frames 6-8, 7 dmg, bkb 10; Swing3 6-9, 11, bkb 15; Swing41 22-25, 15, bkb 28; all 361, kbg 100, slash);
// the boxes run along the blade. Left click: Swing3, then (a beat later) Swing1; right click: Swing41, slowed and
// strengthened past Melee. In the air: Swing1, or a slow, brutal forward air (his fair clip, start-up and end lag x2).
// Arena: he keeps running through them (arenaMob; the heavy swing at 0.7x his speed). Swings: Marth's Melee sword swings
// pitched down (swingSfx: [frame, files, rate, vol], sounds.js); grunts: sounds.grunt (index.js), m.grunt the chance.
// The blade's boxes (1.2x Melee's beam sword sizes), plus two on his sword arm (upper arm joint_66, hand joint_67), as
// Marth's swings carry boxes on his arm and hilt: close-in hits connect too
const BOX_K = 1.2, HIT_EXT = 3;   // HIT_EXT: engine frames each sword hit window stays out past its clip frames
const blade = (dmg, a, bkb, kbg) => [hit(78, 0, 5, 0, 3.2 * BOX_K, dmg, a, bkb, kbg, 'slash'), hit(78, 0, 9.5, 0, 3.6 * BOX_K, dmg, a, bkb, kbg, 'slash'), hit(78, 0, 14, 0, 3.6 * BOX_K, dmg, a, bkb, kbg, 'slash'), hit(78, 0, 17.5, 0, 3.6 * BOX_K, dmg, a, bkb, kbg, 'slash'),   // (the last a little past the tip, 15.3: more reach)
  hit(67, 0, 0, 0, 3.4, dmg, a, bkb, kbg, 'slash'), hit(66, 0, 0, 0, 3.4, dmg, a, bkb, kbg, 'slash'), hit(17, 0, 0, 0, 4.5, dmg, a, bkb, kbg, 'slash')];   // (joint_17: his torso)
const SW = n => ['marth/melee/' + n], SW_RATE = 0.85;   // Marth's swings: 160 light, 159 medium, 158 strong
const swordMove = (clip, total, f0, f1, dmg, bkb, kbg, o = {}) => addHits({ clip, total, iasa: total, hb: [], keys: M.jab1.keys, lagSet: true, arenaMob: true, mobK: 1, ...o }, [{ start: f0, end: f1 + HIT_EXT, hitboxes: blade(dmg, 361, bkb, kbg) }]);
// A clip played at varying speed: segs [[up to clip frame, engine frames per clip frame], ...]. Returns clipT (engine
// frame from 0 -> clip frame), with .f(c): the engine frame (1-based, as FT.f) showing clip frame c, and .total
const stretch = segs => {
  const P = [[0, 0]]; let e = 0, c = 0;
  for (const [c1, k] of segs) { e += (c1 - c) * k; c = c1; P.push([e, c]); }
  const T = x => { for (let i = 1; i < P.length; i++) if (x <= P[i][0]) return P[i - 1][1] + (x - P[i - 1][0]) * (P[i][1] - P[i - 1][1]) / (P[i][0] - P[i - 1][0]); return c; };
  T.f = cf => { for (let i = 1; i < P.length; i++) if (cf <= P[i][1]) return Math.round(P[i - 1][0] + (cf - P[i - 1][1]) * (P[i][0] - P[i - 1][0]) / (P[i][1] - P[i - 1][1])) + 1; return Math.round(e) + 1; };
  T.total = Math.ceil(e) + 1; return T;
};
const fairT = stretch([[13, 1.6], [19, 1], [44, 1.6]]);   // fair: Melee's hit on clip frames 13-18; start-up and end lag slowed
const smashT = stretch([[21, 1.25], [62, 1.05]]);
// The light swings, all of each (start-up, hit and end lag) slowed: LIGHT_K on the ground (Swing3, Swing1), AIR_K in the air
const LIGHT_K = 0.75, AIR_K = 0.65;
const ftiltT = stretch([[42, 1 / LIGHT_K]]), jabT = stretch([[24, 1 / LIGHT_K]]), airT = stretch([[24, 1 / AIR_K]]);   // (hits: Swing3 clip 5-8, Swing1 5-7)           // Swing41: the start-up at 1/1.5 speed, the rest at 1/1.25 (hit on clip 21-24)
Object.assign(GANONDORF_MOVES, {
  swordFtilt: swordMove('sword_ftilt', ftiltT.total, ftiltT.f(5), ftiltT.f(8), 14, 15, 100, { clipT: ftiltT, next: ['swordJab', ftiltT.f(23), ftiltT.f(39)], hitNext: true, grunt: 0.7, swingSfx: [[ftiltT.f(5), SW(159), SW_RATE, 0.55]] }),   // (the second hit from clip frame 23: a 1-2, not a rapid jab)
  swordJab: swordMove('sword_jab', jabT.total, jabT.f(5), jabT.f(7), 10, 10, 100, { clipT: jabT, skipTo: jabT.f(5) - 1, grunt: 0.7, swingSfx: [[jabT.f(5), SW(159), SW_RATE, 0.55]] }),
  swordSmash: swordMove('sword_fsmash', smashT.total, smashT.f(21), smashT.f(24), 26, 45, 105, { clipT: smashT, mobK: 0.7, grunt: 1, swingSfx: [[smashT.f(21), SW(158), SW_RATE, 0.65]] }),
  swordAir: swordMove('sword_jab_air', airT.total, airT.f(5), airT.f(7), 10, 10, 100, { clipT: airT, air: true, landLag: 10, ac: [1, airT.total], grunt: 0.7, swingSfx: [[airT.f(5), SW(160), SW_RATE, 0.55]] }),
  swordFair: addHits({ clip: 'fair', clipT: fairT, total: fairT.total, iasa: fairT.total, hb: [], keys: M.jab1.keys, lagSet: true, air: true, landLag: 40, ac: [1, fairT.total], landClip: 'fair_landing', grunt: 1, swingSfx: [[fairT.f(13), SW(158), SW_RATE, 0.65]] },
    [{ start: fairT.f(13), end: fairT.f(18) + HIT_EXT, hitboxes: [...blade(36, 361, 90, 110), hit(67, 0, 0, 4.7, 5.1 * BOX_K, 36, 361, 90, 110)] }]),
});
// Sword smashes (Q with the sword out, arena.js): the user's "Sword Ganon" Melee mod's (his Smash Ultimate sword smashes
// on his Melee rig): its animations (ult_* clips) and its frame data, events and sounds as its scripts have them
// (ganondorf-sword-frames.js). No added grunt: the scripts play his voice.
Object.assign(GANONDORF_MOVES, {
  swordFsmash: buildMove(SFD, 'ult_fsmash', { chargeKey: 'smash', grunt: 0 }),
  swordUsmash: buildMove(SFD, 'ult_usmash', { chargeKey: 'usmash', grunt: 0 }),
  swordDsmash: buildMove(SFD, 'ult_dsmash', { chargeKey: 'smash', grunt: 0 }),
});
if (MELEE_SOUNDS.ganondorf && MELEE_SOUNDS.ganondorf.moves) Object.assign(MELEE_SOUNDS.ganondorf.moves, GANONDORF_SWORD_SND);
// The sword shows while it's the weapon out (arena, and the menu's look at it), otherwise as Melee sets it (hidden)
// part group 1, state 0: his sword. Out with his secondary, and in victory3 (Melee's Win3 / Win3Wait set it with Change
// Model State at their start and leave it: hands folded on the hilt)
// (no sword while he floats, in any arena mode: arena/float.js)
export const GANONDORF_PARTSEL = g => g === '1' && !(FT.flt > 0) && ((S.arena || S.wpnPreview) && FT.wpn === 1 || FT.state === 'victory' && FT.winN === 3) ? 0 : undefined;
// His stance with the sword out (arena.js swordStance): the user's poses (2026-12-07, work folder (temp files)/gun poses/,
// read back with tools/gun-poses/read_clip.py), each joint's local rotation (glTF x, y, z, w) set over the clip.
// idle (ganondorf_sword_idle.blend, from idle frame 0): standing, the arms. run (ganondorf_sword_run.blend, from run
// frame 0; re-posed 2026-12-07 19:21): walking and running, the sword arm held still (joint_66 upper arm, 67 hand,
// 69 in the hand, as posed). A fifth value is the joint's weight (default 1): the shoulder (joint_64, which swings
// 44 degrees in the run) is pulled ARM_HOLD of the way to its value at the posed frame, so it only sways a little and
// the sword looks heavy.
const ARM_HOLD = 0.8;
export const GANONDORF_SWORD_POSE = { run: { joint_64: [0.0079, -0.1447, 0.1479, 0.9783, ARM_HOLD],
  joint_66: [-0.4025, -0.3024, -0.1752, 0.8461], joint_67: [-0.0291, 0.1206, -0.1073, 0.9865], joint_69: [0.4941, 0.0964, 0.1372, 0.8531] }, idle: { joint_22: [0.0600, 0.4983, 0.1555, 0.8509], joint_23: [-0.0988, -0.1297, -0.4953, 0.8533], joint_65: [0.3110, -0.6384, 0.6910, 0.1352],
  joint_66: [-0.4636, -0.4308, 0.0774, 0.7704], joint_67: [0.1392, -0.0087, -0.3357, 0.9316], joint_69: [0.3834, -0.0917, -0.0096, 0.9190] } };
// His float (arena/float.js): the user's pose (2026-12-08, work folder (temp files)/gun poses/ganondorf_float_rig.blend, read back
// with tools/gun-poses/read_clip.py into ganondorf_float_pose.json), each joint's local glTF rotation (x, y, z, w) and, where
// the pose moved it, its local position; float.js holds him in it with a slight bob.
export const GANONDORF_FLOAT_POSE = { joint_06: [-0.0461, -0.0047, 0.0590, 0.9972],
  joint_07: [-0.0002, -0.0023, 0.1377, 0.9905],
  joint_09: [-0.1656, -0.0379, 0.3404, 0.9248],
  joint_12: [0.0558, 0.0060, 0.0589, 0.9967],
  joint_13: [0.0001, 0.0037, 0.1379, 0.9904],
  joint_15: [0.1647, 0.0315, 0.3416, 0.9247],
  joint_18: [-0.1862, 0.0015, 0.0003, 0.9825],
  joint_22: [0.1449, 0.1384, -0.7871, 0.5834],
  joint_23: [-0.0061, 0.2172, -0.6310, 0.7447],
  joint_25: [-0.5591, 0.2444, -0.6192, 0.4941],
  joint_26: [0.0000, 0.5765, 0.0000, 0.8171, [1.6897, -0.5400, 0.1396]],
  joint_27: [0.0000, 0.2925, -0.0000, 0.9563, [0.6336, -0.0070, -0.1079]],
  joint_28: [0.0000, 0.5765, 0.0000, 0.8171, [1.7226, -0.1600, 0.0770]],
  joint_29: [-0.0000, 0.2925, 0.0000, 0.9563, [0.6507, 0.0400, -0.1051]],
  joint_30: [0.0000, 0.5765, 0.0000, 0.8171, [1.7086, 0.2500, 0.1463]],
  joint_31: [0.0000, 0.2925, 0.0000, 0.9563, [0.5923, 0.0200, -0.0015]],
  joint_32: [0.0000, 0.5765, 0.0000, 0.8171, [1.6091, 0.6000, 0.2171]],
  joint_33: [0.0000, 0.2925, -0.0000, 0.9563, [0.4484, 0.0400, 0.1004]],
  joint_34: [0.0466, 0.2374, 0.0524, 0.9689],
  joint_35: [-0.0477, -0.0588, 0.3882, 0.9184],
  joint_37: [-0.4170, -0.0000, 0.0000, 0.9089, [-0.0004, 0.5422, -2.5989]],
  joint_38: [0.0012, 0.0000, 0.0000, 1.0000, [-0.0000, 0.0763, -2.8542]],
  joint_39: [-0.1451, 0.0000, 0.0000, 0.9894, [0.0000, 0.0018, -3.2035]],
  joint_40: [-0.0362, 0.0000, 0.0000, 0.9993, [0.0000, 0.0262, -3.3135]],
  joint_42: [-0.4129, -0.0580, 0.1265, 0.9001, [2.1323, 0.8574, -2.8032]],
  joint_43: [0.0012, 0.0698, -0.0001, 0.9976, [-0.0706, 0.0765, -3.1948]],
  joint_44: [-0.1431, 0.0522, 0.0169, 0.9882, [-0.0309, -0.0004, -3.3173]],
  joint_45: [-0.0362, 0.0349, 0.0013, 0.9987, [-0.0143, 0.0245, -3.3045]],
  joint_47: [-0.4129, 0.0580, -0.1265, 0.9001, [-2.1332, 0.8574, -2.8032]],
  joint_48: [0.0012, -0.0698, 0.0001, 0.9976, [-0.0789, 0.0765, -3.1948]],
  joint_49: [-0.1431, -0.0522, -0.0169, 0.9882, [-0.0240, 0.0133, -3.3266]],
  joint_50: [-0.0362, -0.0349, -0.0013, 0.9987, [-0.0184, 0.0282, -3.3046]],
  joint_54: [0.2029, 0.0000, 0.0000, 0.9792],
  joint_66: [-0.1543, -0.1155, -0.7698, 0.6085, [0.0012, 0.0008, 0.0003]],
  joint_67: [0.0053, -0.1845, -0.5450, 0.8179, [3.1447, 0.0023, -0.0008]],
  joint_69: [0.3590, -0.4586, -0.5230, 0.6223, [3.5609, 0.1012, 0.0495]],
  joint_70: [0.0023, -0.5765, 0.0003, 0.8171, [1.6891, -0.5400, -0.1408]],
  joint_71: [-0.0019, -0.2925, 0.0124, 0.9562, [0.5983, 0.0047, 0.1019]],
  joint_72: [-0.0032, -0.5765, -0.0035, 0.8171, [1.7230, -0.1602, -0.0777]],
  joint_73: [-0.0001, -0.2925, -0.0028, 0.9563, [0.6501, 0.0391, 0.1061]],
  joint_74: [-0.0028, -0.5765, -0.0032, 0.8171, [1.7101, 0.2499, -0.1465]],
  joint_75: [-0.0001, -0.2925, -0.0025, 0.9563, [0.5931, 0.0200, 0.0012]],
  joint_76: [0.0023, -0.5765, 0.0003, 0.8171, [1.6116, 0.6003, -0.2168]],
  joint_77: [-0.0001, -0.2925, 0.0011, 0.9563, [0.4496, 0.0391, -0.1007]],
  joint_79: [-0.0465, -0.2376, 0.0524, 0.9688],
  joint_80: [0.0478, 0.0583, 0.3883, 0.9184, [0.6511, 0.0237, -0.0090]] };
nameMoves(GANONDORF_MOVES);
export const GANONDORF_ROOTV = { uspecial_throw: 'apply', uspecial: 'strip', uspecial_air: 'strip', dspecial: 'apply', dspecial_air: 'apply' };   // (as Falcon's: Dark Dive's rise is physics, the throw's flip is its clip)
// Melee's model sets (PlGn.dat FtPartsDesc; rig.js setPartGroups): set 1 is his sword, hidden at spawn (ftganon.c
// OnDeath: ftParts_80074A4C(gobj, 1, -1)); lo: its low-poly copy, never drawn up close. Same numbering in every costume.
export const GANONDORF_PARTS = { def: { lo: -1, 1: -1 }, rows: { _: { lo: [[86, 87, 88, 89]], 1: [[82, 83, 84, 85]] } } };
