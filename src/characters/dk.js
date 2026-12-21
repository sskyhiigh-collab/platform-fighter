// Donkey Kong: frame data, poses and look, rig bone map, moves, throws
import { S } from '../state.js';
import { IN, held, took } from '../core/input.js';
import { startMove } from '../fighter/actions.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { DK_FD as FD } from './dk-frames.js';
import { CUR, FT, friction, hsp, say, setState } from '../fighter/state.js';
import { chargeSparks } from './falcon.js';
import { CROUCH, LOOKS, STAND, pose } from '../fighter/poses.js';
import { RIGS } from '../fighter/rig.js';
import { ARM, LEG, airCopy, finishMoves } from '../fighter/moves.js';
import { GRAB_KEYS, grabSet } from '../fighter/grabs.js';

// Melee's own rig (75 joints, joint_NN = the JObj index, as the frame data's bones), mapped from PlCo.dat's parts table (elbow / fist: the joints at the elbow and wrist)
RIGS.dk = { hips: 'joint_02', spine: ['joint_25'], torso: 'joint_25', head: 'joint_43', shL: 'joint_28', elL: 'joint_30', fistL: 'joint_31', shR: 'joint_50', elR: 'joint_52', fistR: 'joint_53', hipL: 'joint_06', knL: 'joint_07', footL: 'joint_09', toeL: 'joint_10', hipR: 'joint_16', knR: 'joint_17', footR: 'joint_19', toeR: 'joint_20' };
// His face at rest (lips and teeth, joints 45-48; the user's pose: Melee's clips purse his lips open, with his teeth through them), held in every
// clip (rig.js applyFace)
RIGS.dk.face = {"joint_45":{"q":[-0.042936,0.000302,-0.002215,0.999075],"p":[0.002,1.90162,4.73546],"s":[1.0,1.0,1.0]},"joint_46":{"q":[-0.12086,-0.0,0.0,0.99267],"p":[0.0,0.17807,0.48717],"s":[1.0,1.0,1.0]},"joint_47":{"q":[0.037817,0.000141,0.000891,0.999284],"p":[0.0,-0.16623,4.73828],"s":[1.0,1.0,1.0]},"joint_48":{"q":[-0.188859,-0.0,0.0,0.982004],"p":[0.00791,1.02813,3.94999],"s":[1.0,1.0,1.0]}};
// (His tie hangs by Melee's dynamics now, fighter/dynamics.js: the idle's temporary turn-down, RIGS.dk.trim, is gone.)
// Donkey Kong: a huge mythical sun-powered ape with long arms, a storable wind-up punch and a carry throw
// Donkey Kong's look: chest pitched far forward over bent legs, weight on his knuckles. The arm angles here are only a starting
// point: on the ground his hands are planted on the floor (plantHands), and when he runs they alternate, lifting and slamming down.
const G_STAND = pose({ y: -0.12, flip: 0.25, lean: 1.0, hP: -1.15, aLf: 1.3, aRf: 1.3, aLo: 0.3, aRo: 0.3, aLe: 0.2, aRe: 0.2, lLf: 0.75, lLo: 0.25, lLk: 1.1, lRf: 0.55, lRo: 0.25, lRk: 1.0 });
const G_CROUCH = pose({ ...G_STAND, y: -0.3, lean: 1.2, hP: -1.3, lLf: 1.1, lLk: 1.8, lRf: 1.0, lRk: 1.8, aLe: 0.6, aRe: 0.6 });
const G_SQUAT = pose({ y: -0.3, flip: 0.3, lean: 1.0, hP: -0.9, aLf: 0.4, aRf: 0.4, aLo: 0.5, aRo: 0.5, aLe: 0.3, aRe: 0.3, lLf: 1.2, lLk: 2.0, lRf: 1.1, lRk: 1.9 });
const G_RISE = pose({ lean: 0.4, hP: -0.4, aLf: 2.2, aRf: 2.2, aLo: 0.8, aRo: 0.8, aLe: 0.6, aRe: 0.6, lLf: 1.2, lLk: 1.6, lRf: 0.8, lRk: 1.3 });   // arms flung up
const G_FALL = pose({ lean: 0.5, hP: -0.5, aLf: 0.6, aRf: 0.6, aLo: 1.2, aRo: 1.2, aLe: 0.5, aRe: 0.5, lLf: 0.9, lLk: 1.2, lRf: 0.6, lRk: 1.0 });
const G_LAND = pose({ ...G_STAND, y: -0.32, lean: 1.2, lLk: 1.9, lRk: 1.9, lLf: 1.2, lRf: 1.1 });
const G_SKID = pose({ ...G_STAND, lean: 0.6, flip: 0, hP: -0.6, aLf: 1.6, aRf: 1.6, lLf: 1.0, lLk: 0.5, lRf: -0.2, lRk: 1.2 });
const G_RUN = pose({ ...G_STAND, y: -0.08, lean: 1.15, flip: 0.3, hP: -1.6 });
function dkGait(out, ph, amp) {   // legs drive under the body while the fists (planted separately) take the weight in front
  Object.assign(out, G_RUN);
  const sn = Math.sin(ph), c = Math.cos(ph);
  out.lLf = 0.7 + 0.8 * amp * sn; out.lRf = 0.7 - 0.8 * amp * sn;
  out.lLk = 1.0 + 0.9 * amp * Math.max(0, Math.cos(ph + 1)); out.lRk = 1.0 + 0.9 * amp * Math.max(0, -Math.cos(ph + 1));
  out.tY = 0.14 * amp * sn; out.roll = 0.07 * amp * sn; out.y -= 0.07 * amp * Math.abs(c); out.lean += 0.08 * amp * Math.abs(sn);
}
LOOKS.dk = { b: 0.4, quad: true, stand: G_STAND, crouch: G_CROUCH, squat: G_SQUAT, rise: G_RISE, fall: G_FALL, land: G_LAND, skid: G_SKID,
  dash: (o, f) => dkGait(o, FT.phase, f < 4 ? 0.6 : 0.9), run: o => dkGait(o, FT.phase, 1), walk: o => dkGait(o, FT.phase, 0.5),
  idle: o => {   // heavy breathing, shoulders rolling
    Object.assign(o, G_STAND);
    const t = FT.t * 0.06, sn = Math.sin(t);
    o.y += 0.025 * sn; o.lean += 0.04 * sn; o.hP -= 0.05 * sn; o.tY = 0.1 * Math.sin(t * 0.5); o.roll = 0.04 * Math.sin(t * 0.5);
  } };
export const DK_FA = {
  walkMax: 0.1, walkAccel: 0.016, dashInit: 0.19, dashMax: 0.2, dashFrames: 14, runMax: 0.19, runAccel: 0.016, wdSpeed: 0.17,
  friction: 0.012, jumpSquat: 5, fullHop: 0.34, shortHop: 0.17, jumpH: 0.07, jumpHMax: 0.21, djump: 0.33, djumpH: 0.12,
  gravity: 0.024, terminal: 0.36, fastFall: 0.5, airAccel: 0.009, airMax: 0.12, airFriction: 0.004, maxJumps: 2, landLag: 5, weight: 1.3,
};
export const both = (f, o, g = 0) => [...ARM('R', f, o, g), ...ARM('L', f, o, g)];
const QUAKE = (lead, y) => ({ y, lean: 0.85, aRf: lead === 'R' ? 0.6 : 2.6, aLf: lead === 'R' ? 2.6 : 0.6, aRe: lead === 'R' ? 0 : 0.3, aLe: lead === 'R' ? 0.3 : 0, lLf: 1.0, lLk: 1.5, lRf: 1.0, lRk: 1.5, lLo: 0.4, lRo: 0.4 });
// ---------- Moves from the frame data (dk-frames.js; see fighter/framedata.js) ----------
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true }, asp = { air: true, special: true, landLag: 18 };
const A = n => FT.grounded ? n : n + 'Air';
const specHeld = () => held('spec') || held('specDown') || held('specUp');
export const DK_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 3, 25] }), jab2: fromFD('jab2'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m', { angled: ['ftilt_h', 'ftilt_m', 'ftilt_l'] }), ftilt_h: fromFD('ftilt_h'), ftilt_m: fromFD('ftilt_m'), ftilt_l: fromFD('ftilt_l'),
  utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash' }), usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Neutral: Sun Punch. Wind up while special is held; let go to punch, at full charge (88 frames) the full punch.
  // Shield while winding up stores the charge for next time.
  nspecial: fromFD('nspecial_start', { ...sp, then: () => 'nspecialLoop' }), nspecialLoop: fromFD('nspecial_loop', { ...sp, then: () => 'nspecialLoop' }),
  nspecialCancel: fromFD('nspecial_cancel', sp), nspecialEnd: fromFD('nspecial_end', sp), nspecialEndFull: fromFD('nspecial_end_full', sp),
  nspecialAir: fromFD('nspecial_start_air', { ...asp, then: () => 'nspecialLoopAir' }), nspecialLoopAir: fromFD('nspecial_loop_air', { ...asp, then: () => 'nspecialLoopAir' }),
  nspecialCancelAir: fromFD('nspecial_cancel_air', asp), nspecialEndAir: fromFD('nspecial_end_air', asp), nspecialEndFullAir: fromFD('nspecial_end_full_air', asp),
  // Side: Crown Butt, a headbutt that buries a grounded target
  sspecial: fromFD('sspecial', sp), sspecialAir: fromFD('sspecial_air', asp),
  // Up: Solar Cyclone, a spinning rise with the arms out; helpless after
  uspecial: fromFD('uspecial', { ...sp, helpless: true, landLag: 20 }), uspecialAir: fromFD('uspecial_air', { ...asp, helpless: true, landLag: 20 }),
  // Down: Quake Slap, alternating slaps on the floor while special is held
  dspecial: fromFD('dspecial_start', { ...sp, then: () => 'dspecialLoop' }), dspecialLoop: fromFD('dspecial_loop', sp),
  dspecialEnd: fromFD('dspecial_end', sp), dspecialEndAlt: fromFD('dspecial_end_alt', sp),
  // (no air version in the data: in the air he just winds up and drops out of it)
  dspecialAir: fromFD('dspecial_start', { ...asp, landLag: 10 }),
};
const M = DK_MOVES;
// Sun Punch: the charge lives in FT.gp (frames); a stored charge (FT.gStore) picks up where it left off
const FULL = 88;
M.nspecial.tick = M.nspecialAir.tick = f => { if (f === 1) { FT.gp = FT.gStore || 0; FT.gStore = 0; } if (!FT.grounded) { FT.vel.y = Math.max(FT.vel.y * 0.85, -0.03); return true; } return false; };
for (const s of ['', 'Air']) M['nspecialLoop' + s].tick = () => {
  FT.gp = Math.min(FULL, (FT.gp || 0) + 1);
  if (FT.gp % 4 === 0) chargeSparks(FT.gp >= FULL ? 3 : 1);
  if (took('shield')) { FT.gStore = FT.gp; say('Charge stored'); startMove(A('nspecialCancel')); return true; }
  if (!held('spec')) { startMove(A(FT.gp >= FULL ? 'nspecialEndFull' : 'nspecialEnd')); return true; }
  if (!FT.grounded) { FT.vel.y = Math.max(FT.vel.y - 0.004, -0.05); FT.vel.x *= 0.95; FT.vel.z *= 0.95; return true; }
  return false;
};
// Solar Cyclone: steer while spinning, a lift through the first part
function cycloneTick(f) {
  if (f < 6) { if (!FT.grounded) FT.vel.multiplyScalar(0.8); return !FT.grounded; }
  const cap = FT.grounded ? 0.09 : 0.14;
  FT.vel.x += IN.x * 0.012; FT.vel.z += IN.z * 0.012;
  const h = hsp(); if (h > cap) { FT.vel.x *= cap / h; FT.vel.z *= cap / h; }
  if (FT.grounded) { if (IN.mag < 0.25) friction(0.01); }
  else if (f <= 60) FT.vel.y = Math.max(FT.vel.y * 0.9 + (f < 30 ? 0.012 : 0.004), -0.04);
  else FT.vel.y = Math.max(FT.vel.y - S.FA.gravity, -S.FA.terminal);
  return true;
}
M.uspecial.tick = M.uspecialAir.tick = cycloneTick;
M.sspecialAir.tick = f => { if (f < 15) { FT.vel.multiplyScalar(0.85); FT.vel.y = Math.max(FT.vel.y, -0.02); return true; } return false; };
// Quake Slap: loops while special is held; ends on whichever hand slapped last
M.dspecial.tick = f => { if (f === 1) FT.slaps = 0; return false; };
M.dspecialLoop.then = () => { FT.slaps = (FT.slaps || 0) + 1; return specHeld() ? 'dspecialLoop' : FT.slaps % 2 ? 'dspecialEndAlt' : 'dspecialEnd'; };
// Throws: the forward throw lifts them onto his shoulders (cargo: walk with them, then throw any way); the back, up
// and down throws are ordinary. Cargo throws have their own clips; with no frame data of their own they borrow the
// back, up and down throws' launches (the forward one sends them forward at 45 degrees).
const cargo = (clip, total, f, t) => ({ clip, total, iasa: total, hb: [], keys: [[0, { ...STAND }]], grip: 'fistR', lagSet: true, throw: { ...t, f } });
Object.assign(DK_MOVES, grabSet({
  grab: fromFD('grab'), dashgrab: fromFD('dashgrab', { fric: 0.45 }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR', carry: true, tick: f => { if (f >= 15) { setState('carry'); FT.carryT = 0; } return false; } }),
  bthrow: fromFD('bthrow', { grip: 'fistR' }), uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
// Release frames: each throw script's release command (PlDk.dat; ftcmd's "Reverse Direction", index 0: ftAction_800718A4
// sets the throw flag and the throw code lets go) (fthrow is the carry). grabs.js lets go before a move's last frame, so at most total - 1
for (const [n, f] of Object.entries({ bthrow: 14, uthrow: 13, dthrow: 40 })) M[n].throw.f = Math.min(f, M[n].total - 1);
Object.assign(DK_MOVES, {   // (not through grabSet, which would put the default grabs back)
  cthrow: cargo('carry_fthrow', 40, 15, { ...M.bthrow.throw, a: 45 }), cbthrow: cargo('carry_bthrow', 40, 16, M.bthrow.throw),
  cuthrow: cargo('carry_uthrow', 30, 15, M.uthrow.throw), cdthrow: cargo('carry_dthrow', 40, 16, M.dthrow.throw),
});
nameMoves(DK_MOVES);

