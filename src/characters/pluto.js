// Boy From Pluto: a blue alien swordsman with a bag of tools (character index 6, skin6). Moves, rig bone map, props, throws.
// Model models/pluto.glb, clips models/pluto-anims.glb, data pluto-frames.js / pluto-attrs.js (tools/gen-data.py, from
// "work folder (temp files)/boy from pluto"). Held props are separate models (models/pluto-<prop>.glb) on their bones.
import { S } from '../state.js';
import { sfxHop } from '../core/audio.js';
import { IN, held } from '../core/input.js';
import { FT, friction, hsp } from '../fighter/state.js';
import { RIGS } from '../fighter/rig.js';
import { grabSet } from '../fighter/grabs.js';
import { airDrift, startMove } from '../fighter/actions.js';
import { fireArrow, throwRang, pullBomb, throwBomb } from '../fighter/projectiles.js';
import { fromFD as buildMove, nameMoves, pummelFD } from '../fighter/framedata.js';
import { PLUTO_FD as FD } from './pluto-frames.js';

// The rig (48 joints, T-pose facing +z): spine 01-03, neck 04, head 05, cap 06-08; left arm 09 (collar) 10-12 with the
// sword bone 13 and fingers 14-23; right arm 24 (collar) 25-27 with the item bone 28 and fingers 29-38; 39 on the back
// (the sheath); legs 40-43 left, 44-47 right. He's left-handed: the sword is in his left hand, the shield in his right.
RIGS.pluto = { hips: 'joint_01', spine: ['joint_02', 'joint_03'], torso: 'joint_03', head: 'joint_05', shL: 'joint_10', elL: 'joint_11', fistL: 'joint_12', shR: 'joint_25', elR: 'joint_26', fistR: 'joint_27',
  hipL: 'joint_40', knL: 'joint_41', footL: 'joint_42', toeL: 'joint_43', hipR: 'joint_44', knR: 'joint_45', footR: 'joint_46', toeR: 'joint_47' };

// Movement the attributes file doesn't cover (accelerations, wavedash, jump drift); the rest comes from pluto-attrs.js
export const PLUTO_FA = {
  walkMax: 0.13, walkAccel: 0.014, dashInit: 0.15, dashMax: 0.15, dashFrames: 12, runMax: 0.15, runAccel: 0.012, wdSpeed: 0.17,
  friction: 0.0115, jumpSquat: 6, fullHop: 0.3, shortHop: 0.18, jumpH: 0.05, jumpHMax: 0.12, djump: 0.27, djumpH: 0.08,
  gravity: 0.0127, terminal: 0.245, fastFall: 0.34, airAccel: 0.009, airMax: 0.115, airFriction: 0.0006, maxJumps: 2, landLag: 4,
};

// ---------- Held props: which one shows when ----------
const doing = re => (FT.state === 'attack' || FT.state === 'aerial') && FT.move && re.test(FT.move.name || '');
// RANG_AT: the frame the boomerang leaves his right hand (the clips' throwing swing). The frame data says 5, which is
// before the wind-up, so it's set here; until then the boomerang shows in his hand
const RANG_AT = 24;
const bowOut = () => doing(/^nspecial/) || FT.wpn === 1 && FT.state !== 'attack' && FT.state !== 'aerial',   /* arena: the bow as his weapon */ hooking = () => doing(/^(dash)?grab$/), bombInHand = () => FT.bomb > 0,
  rangInHand = () => doing(/^sspecial(N|Alt|AirN|AirAlt)$/) && FT.f < RANG_AT;
export const PLUTO_PROPS = [
  { model: 'models/pluto-sword.glb', bone: 'joint_13', show: () => !bowOut() },
  { model: 'models/pluto-sword-sheathed.glb', bone: 'joint_39', show: bowOut },
  { model: 'models/pluto-bow.glb', bone: 'joint_13', show: bowOut },
  { model: 'models/pluto-shield.glb', bone: 'joint_28', show: () => !bowOut() && !hooking() && !bombInHand() && !rangInHand() },
  { model: 'models/pluto-hookshot.glb', bone: 'joint_28', show: hooking },
  { model: 'models/pluto-bomb.glb', bone: 'joint_28', show: bombInHand },
  { model: 'models/pluto-boomerang.glb', bone: 'joint_28', show: rangInHand },
];
export const PLUTO_GEAR = { arrow: 'models/pluto-arrow.glb', rang: 'models/pluto-boomerang.glb', bomb: 'models/pluto-bomb.glb' };

// ---------- Moves from the frame data ----------
const fromFD = (n, o) => buildMove(FD, n, o);
const air = { air: true }, sp = { special: true, noRoot: true }, asp = { air: true, special: true, noRoot: true };   // specials stand in place
export const PLUTO_MOVES = {
  jab1: fromFD('jab1', { next: ['jab2', 3, 23] }),
  jab2: fromFD('jab2', { next: ['jab3', 3, 20], rapid: 9 }),
  jab3: fromFD('jab3'),
  rapidA: fromFD('rapidjabs_start', { loop: 'rapidLoop', loopEnd: 'rapidEnd' }),   // hold attack after jab 2: start, loop while held, end
  rapidLoop: fromFD('rapidjabs_loop', { loop: 'rapidLoop', loopEnd: 'rapidEnd' }),
  rapidEnd: fromFD('rapidjabs_end'),
  dashattack: fromFD('dashattack'),
  ftilt: fromFD('ftilt_m'), utilt: fromFD('utilt'), dtilt: fromFD('dtilt'),
  // forward smash; press attack again during it for the second slash (fsmash_m_2)
  fsmash: fromFD('fsmash_m', { chargeKey: 'smash', next: ['fsmash2', 20, 40] }),
  usmash: fromFD('usmash', { chargeKey: 'usmash' }), dsmash: fromFD('dsmash', { chargeKey: 'smash' }),
  nair: fromFD('nair', air), fair: fromFD('fair', air), bair: fromFD('bair', air), uair: fromFD('uair', air), dair: fromFD('dair', air),
  // Neutral: the bow. Draw, hold special to pull (a full pull in a second), let go to loose the arrow
  nspecial: fromFD('nspecial_start', sp), nspecialLoop: fromFD('nspecial_loop', sp), nspecialEnd: fromFD('nspecial_end', sp),
  nspecialAir: fromFD('nspecial_start_air', asp), nspecialLoopAir: fromFD('nspecial_loop_air', asp), nspecialEndAir: fromFD('nspecial_end_air', asp),
  // Side: the boomerang. Smash held (Q) throws the faster, farther one. It comes back to his hand; caught standing
  // still or in the air, he plays the catch
  sspecialN: fromFD('sspecial', { ...sp, shots: [RANG_AT] }), sspecialAlt: fromFD('sspecial_alt', { ...sp, shots: [RANG_AT] }),
  sspecialAirN: fromFD('sspecial_air', { ...asp, shots: [RANG_AT] }), sspecialAirAlt: fromFD('sspecial_air_alt', { ...asp, shots: [RANG_AT] }),
  sspecialCatch: fromFD('sspecial_catch', sp), sspecialCatchAir: fromFD('sspecial_catch_air', asp),
  // Up: the spin. On the ground one big spinning slash; in the air a rising multi-hit spin, helpless after
  uspecial: fromFD('uspecial', { ...sp, landLag: 20 }), uspecialAir: fromFD('uspecial_air', { ...asp, helpless: true, landLag: 20 }),
  // Down: pulls out a bomb (on the data's projectile frame) and holds it; any attack, special or grab then throws it
  // toward the stick or the lock-on target (up / down with E / C, harder with smash). It bounces, rolls and goes off
  // on contact or when the fuse runs out. The throw borrows the boomerang clip's swing (from frame 16, let go on 24)
  dspecial: fromFD('dspecial', sp), dspecialAir: fromFD('dspecial_air', asp),
  itemThrow: fromFD('sspecial', { ...sp, clipFrom: 16, total: 22, iasa: 18, shots: [RANG_AT - 16] }),
  itemThrowAir: fromFD('sspecial_air', { ...asp, clipFrom: 16, total: 22, iasa: 18, shots: [RANG_AT - 16] }),
};
const M = PLUTO_MOVES;
// The second forward smash slash has a clip (fsmash_m_2) but no frame data yet: it uses the first slash's boxes,
// moved to the second clip's swing (FSM2_AT) and made a little stronger
const FSM2_AT = 22;
M.fsmash2 = fromFD('fsmash_m', { clip: 'fsmash_m_2', total: 60, iasa: 60 });
delete M.fsmash2.charge; delete M.fsmash2.chargeClip;
for (const h of M.fsmash2.hb) { const d = FSM2_AT - h.f[0]; h.f = [h.f[0] + d, h.f[1] + d]; h.dmg += 2; }
M.sspecial = { pick: () => held('smash') ? 'sspecialAlt' : 'sspecialN' };
M.sspecialAir = { pick: () => held('smash') ? 'sspecialAirAlt' : 'sspecialAirN' };
M.sspecialN.fire = M.sspecialAirN.fire = () => throwRang(false);
M.sspecialAlt.fire = M.sspecialAirAlt.fire = () => throwRang(true);
export function plutoCatch() {   // the boomerang is back in his hand
  if (FT.state === 'idle' || FT.state === 'walk') startMove('sspecialCatch');
  else if (FT.state === 'air') startMove('sspecialCatchAir');
}
// The bow: the draw leads into the pull while special is held, or straight to the shot once it's let go
for (const s of ['', 'Air']) {
  M['nspecial' + s].tick = f => {
    if (f === 1) FT.bow = 0;
    FT.bow++;
    if (f >= 12 && !held('spec')) { startMove('nspecialEnd' + s); return true; }
    return bowDrift();
  };
  M['nspecial' + s].then = () => held('spec') ? 'nspecialLoop' + s : 'nspecialEnd' + s;
  M['nspecialLoop' + s].tick = () => {
    FT.bow++;
    if (!held('spec')) { startMove('nspecialEnd' + s); return true; }
    return bowDrift();
  };
  M['nspecialLoop' + s].then = () => 'nspecialLoop' + s;   // holds the pull as long as special is held
  M['nspecialEnd' + s].tick = () => bowDrift();
  M['nspecialEnd' + s].shots = [2];
  M['nspecialEnd' + s].fire = () => fireArrow(Math.min(1, FT.bow / 60));
}
function bowDrift() {   // a slow, controlled fall while aiming
  if (FT.grounded) { friction(0.02); return true; }
  FT.vel.y = Math.max(FT.vel.y - S.FA.gravity, -S.FA.terminal * 0.8); airDrift(0.6);
  return true;
}
M.dspecial.fire = M.dspecialAir.fire = () => pullBomb();
M.itemThrow.fire = M.itemThrowAir.fire = () => throwBomb(FT.throwDir, FT.throwHard);
M.itemThrowAir.tick = () => bowDrift();
// Air spin: rises from frame 5, steerable; mild height (it's a horizontal recovery more than a vertical one)
M.uspecialAir.tick = f => {
  if (f < 5) { FT.vel.multiplyScalar(0.8); return true; }
  if (f === 5) { FT.vel.y = S.arena ? 0.33 : 0.22; sfxHop(0.6); return true; }   // rises about 2 m (arena: about 4.5 m)
  FT.vel.y = Math.max(-S.FA.terminal, FT.vel.y - 0.012);
  FT.vel.x += IN.x * 0.006; FT.vel.z += IN.z * 0.006;
  const h = hsp(), cap = 0.1; if (h > cap) { FT.vel.x *= cap / h; FT.vel.z *= cap / h; }
  return true;
};
// Ground spin: he stays put, sliding a little with his momentum
M.uspecial.tick = () => { if (FT.grounded) friction(0.02); return FT.grounded; };
// Throws: launched with the frame data's throw values, released on the frame each throw's hit window starts
Object.assign(PLUTO_MOVES, grabSet({
  // the hookshot: its claw flies out on a chain (m.hook, hitboxes.js), from the data's first grab frame, about 2.2 m
  grab: fromFD('grab', { hook: { from: 10, out: 17, hold: 20, back: 44, max: 2.2 } }),
  dashgrab: fromFD('dashgrab', { fric: 0.45, hook: { from: 11, out: 17, hold: 20, back: 46, max: 2.2 } }),
  pummel: pummelFD(FD),
  fthrow: fromFD('fthrow', { grip: 'fistR' }), bthrow: fromFD('bthrow', { grip: 'fistR' }),
  uthrow: fromFD('uthrow', { grip: 'fistR' }), dthrow: fromFD('dthrow', { grip: 'fistR', slam: true }),
}));
M.fthrow.throw.f = 12; M.bthrow.throw.f = 11; M.uthrow.throw.f = 26; M.dthrow.throw.f = 22;
nameMoves(PLUTO_MOVES);
export const PLUTO_ROOTV = { uspecial_air: 'strip' };
