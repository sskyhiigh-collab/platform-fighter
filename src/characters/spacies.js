// Fox's and Falco's specials, ported from Melee's own code (decomp ft/kinds/ftFox: ftfoxspecialn.c, ftfoxspecials.c,
// ftfoxspecialhi.c, ftfoxspeciallw.c; Falco runs the same code with his own attributes). A = PlFx.dat / PlFc.dat's
// special attributes (ftFox_DatAttrs, dumped with tools/melee-rip/mattr.py); values in Melee units, U() to metres.
//
// Blaster (N): Start, then Loop, which fires on its script's flag 2 (frame 5) at 0x14 units a frame (item kind 0x1C).
//   A B press once the script's flag 0 is up (start frame 4, loop frame 1) queues another loop; otherwise End.
//   Ground: friction; air: the normal fall with drift. The air End falls (0x18 landing lag = 0); landing is normal.
// Illusion / Phantasm (S): Start divides the speed by 0x28; in the air vy = 0, the jumps are used up and gravity
//   (0x30, after 0x24 frames) and air friction 0x2C apply. The dash is the motion's own travel (anim-driven); B cuts it
//   to End. End: ground speed 0x34 slowing by 0x38 a frame, then Wait; air vx = 0x3C, vy = 0, gravity 0x48 after 0x44
//   frames, air friction 0x40, then helpless (landing lag 0x50).
// Fire Fox / Fire Bird (Up): Hold divides the speed by 0x58; in the air vy = 0, gravity 0x60 after 0x54 frames, air
//   friction 0x5C. Its end launches at 0x74 units a frame along the stick (straight up inside 0x64; facing turns past
//   0x88) for 0x68 frames, losing 0x78 a frame after 0x70; on the ground, with the stick level or down, it runs along
//   the floor. Its script's hitbox is live the whole way. Hitting the floor: steeper than 0x94 degrees below level it
//   bounds (vx * 0x84; Bound, then Wait), shallower it carries on along the floor. Travel over: Fall, then helpless
//   (landing lag 0x90; landing in Fall cuts to frame 13 of the landing).
// Reflector (Down): Start; Loop reflects (ReflectDesc 0xB0) until B is up and its 0x98 = 18 frame release lag is
//   spent; a reflection plays Hit, then Loop or End. Loop jump-cancels and turns (0x9C frames). Air: vy = 0, vx / 0xA8,
//   gravity 0xAC after 0xA4 frames.
import { S } from '../state.js';
import { IN, held, took } from '../core/input.js';
import { FT, friction, fwdX, fwdZ, setState } from '../fighter/state.js';
import { doubleJump, startMove } from '../fighter/actions.js';
import { addHits, hit } from '../fighter/framedata.js';
import { fireBolt } from '../fighter/projectiles.js';
import { cmdVar } from '../fighter/events.js';
import { MU } from '../fighter/melee.js';

const U = v => v * MU;
export const FOX_SP = { blastV: 7, sGrav: 15, sDiv: 1.5, sAirFr: 0.05, sG: 0.0166667, sEndV: 4, sEndFr: 0.1, sAirEndV: 2, sAirEndFr: 0.07, sEndDelay: 5, sEndG: 0.08, sMob: 0.4, sLag: 20,
  hGrav: 15, hDiv: 1.25, hAirFr: 0.02, hG: 0.015, hMin: 0.5, hTravel: 30, hDecelAt: 6, hSpeed: 3.8, hDecel: 0.1, hLandFr: 1.5, hBoundV: 0.8, hFace: 0.125, hMob: 0.4, hLag: 18, hBound: 20,
  rLag: 18, rTurn: 4, rDiv: 2, rGrav: 4, rG: 0.0266667, launchHit: [41, 14, 60] };
export const FALCO_SP = { ...FOX_SP, blastV: 5, sEndV: 2, hG: 0.016, hTravel: 22, hDecelAt: 4, hSpeed: 4.2, hDecel: 0.17, hBound: 40, launchHit: [39, 16, 80] };

const specHeld = () => held('spec') || held('specDown') || held('specUp') || held('specSide');
const stickY = () => S.d2 ? IN.y || 0 : held('up') || held('jump') ? 1 : held('crouch') || held('down') ? -1 : 0;
const stickH = () => S.d2 ? Math.abs(IN.x || 0) : IN.mag || 0;
const fwdSpeed = () => FT.vel.x * fwdX() + FT.vel.z * fwdZ();
const setFwd = v => { FT.vel.x = fwdX() * v; FT.vel.z = fwdZ() * v; };
const decel = d => { const v = fwdSpeed(), n = Math.max(0, Math.abs(v) - U(d)) * Math.sign(v); setFwd(n); };   // CalcGroundAccel_Deaccel
const fall = (g, fr) => { FT.vel.y = Math.max(FT.vel.y - U(g), -S.FA.terminal); friction(U(fr)); return true; };   // ftCommon_Fall + air deaccel
const quickAir = () => S.FA.airFriction;
const helpless = (mob, lag) => { setState('fallspecial'); FT.helpClip = 'uspecial_fall'; FT.helpLag = lag; FT.airAnim = 'fall'; FT.airF = 99; };   // (fallspecial's drift stands in for mobility 0x8C)

export function spacieSpecials(M, A, fromFD) {
  const keep = n => () => { const f = FT.f; startMove(n); FT.f = f; };
  const air = { air: true, special: true }, gr = { special: true };

  // ---------- Blaster ----------
  for (const s of ['', 'Air']) {
    const st = M['nspecial' + s], lp = M['nspecialLoop' + s], en = M['nspecialEnd' + s];
    delete lp.loop; delete lp.loopKey; delete lp.loopEnd;
    const queue = () => { if (cmdVar(0) && took('spec')) FT.fxLoop = 1; };
    st.tick = f => { if (f === 1) { FT.fxLoop = 0; if (!s) FT.vel.set(0, 0, 0); } queue(); return false; };
    st.then = () => 'nspecialLoop' + s;
    lp.tick = f => {
      if (f === 1) FT.fxLoop = 0;
      if (cmdVar(2)) { FT.cmd2 = 0; fireBolt(); }
      queue(); return false;
    };
    lp.then = () => FT.fxLoop ? 'nspecialLoop' + s : 'nspecialEnd' + s;
    en.tick = () => false;
    if (s) { st.acFrom = lp.acFrom = en.acFrom = 1; st.landLag = lp.landLag = en.landLag = undefined; }
  }

  // ---------- Illusion / Phantasm ----------
  M.sspecial.tick = f => { if (f === 1) setFwd(fwdSpeed() / A.sDiv); return false; };
  M.sspecialAir.tick = f => {
    if (f === 1) { setFwd(fwdSpeed() / A.sDiv); FT.vel.y = 0; FT.jumps = 0; }
    if (f <= A.sGrav) { friction(U(A.sAirFr)); return true; }
    return fall(A.sG, A.sAirFr);
  };
  M.sspecial.offEdge = keep('sspecialAir'); M.sspecialAir.onLand = keep('sspecial');
  for (const s of ['', 'Air']) {
    const d = M['sspecialDash' + s], prev = d.tick;
    d.tick = f => {
      if (f > 1 && took('spec') || f > 1 && took('specSide')) { startMove(FT.grounded ? 'sspecialEnd' : 'sspecialEndAir'); return true; }
      return prev(f);
    };
    d.then = () => FT.grounded ? 'sspecialEnd' : 'sspecialEndAir';
  }
  M.sspecialDash.offEdge = keep('sspecialDashAir'); M.sspecialDashAir.onLand = keep('sspecialDash');
  M.sspecialEnd.tick = f => { if (f === 1) setFwd(U(A.sEndV)); decel(A.sEndFr); return true; };
  M.sspecialEndAir.tick = f => {
    if (f === 1) { setFwd(U(A.sAirEndV)); FT.vel.y = 0; }
    if (f <= A.sEndDelay) { friction(U(A.sAirEndFr)); return true; }
    return fall(A.sEndG, A.sAirEndFr);
  };
  Object.assign(M.sspecialEndAir, { helpless: true, helpLag: A.sLag, landLag: A.sLag });

  // ---------- Fire Fox / Fire Bird ----------
  M.uspecial.tick = f => { if (f === 1) setFwd(fwdSpeed() / A.hDiv); return false; };
  M.uspecialAir.tick = f => {
    if (f === 1) { setFwd(fwdSpeed() / A.hDiv); FT.vel.y = 0; }
    if (f <= A.hGrav) { friction(U(A.hAirFr)); return true; }
    return fall(A.hG, A.hAirFr);
  };
  M.uspecial.offEdge = keep('uspecialAir'); M.uspecialAir.onLand = keep('uspecial');
  M.uspecialLaunchG = fromFD('uspecial', { ...gr, clipLoop: true });
  M.uspecialFall = fromFD('uspecial_fall', { ...air, helpless: true, helpClip: 'uspecial_fall', helpLag: A.hLag });
  M.uspecialBounce.air = false; M.uspecialBounce.helpless = false;
  M.uspecialBounceAir = fromFD('uspecial_bounce', { ...air, helpless: true, helpClip: 'uspecial_fall', helpLag: A.hLag });
  const L = M.uspecialLaunch, LG = M.uspecialLaunchG;
  Object.assign(L, { clipLoop: true, helpless: false, total: A.hTravel, iasa: A.hTravel });
  LG.total = LG.iasa = A.hTravel;
  if (!L.hb.length) for (const m of [L, LG]) addHits(m, [{ start: 1, end: A.hTravel, hitboxes: [hit(A.launchHit[0], 0, 0, 0, 1024 / 255, A.launchHit[1], 80, A.launchHit[2], 60, 'fire', 8)] }]);   // the script's looping hitbox
  const launchPick = () => {   // ftFx_SpecialAirHi_Enter / _AirToGround: the stick picks the angle (and whether it stays on the floor)
    const h = stickH(), y = stickY(), aim = h + Math.abs(y) >= A.hMin;
    if (S.arena) { FT.yaw = IN.ay; FT.fxAng = Math.max(-0.6, Math.min(Math.PI / 2, (IN.ap || 0) + 0.45)); }   // arena: along the camera
    else {
      if (aim && h > A.hFace) FT.yaw = S.d2 ? (IN.x < 0 ? -Math.PI / 2 : Math.PI / 2) : IN.ang;
      FT.fxAng = aim ? Math.atan2(y, h) : Math.PI / 2;
    }
    if (FT.grounded && aim && FT.fxAng <= 0) { FT.fxAng = 0; return 'uspecialLaunchG'; }
    FT.jumps = 0; return 'uspecialLaunch';
  };
  M.uspecial.then = M.uspecialAir.then = launchPick;
  L.tick = f => {
    if (f === 1) { const v = U(A.hSpeed); FT.grounded = false; setFwd(v * Math.cos(FT.fxAng)); FT.vel.y = v * Math.sin(FT.fxAng); }
    else if (f > A.hDecelAt) { setFwd(fwdSpeed() - U(A.hDecel) * Math.cos(FT.fxAng)); FT.vel.y -= U(A.hDecel) * Math.sin(FT.fxAng); }
    return true;
  };
  L.then = () => 'uspecialFall';
  L.onLand = () => {   // ftFx_SpecialAirHi_Coll: steeper than the bound angle bounds, shallower carries on along the floor
    const v = Math.hypot(fwdSpeed(), FT.vel.y);
    if (FT.vel.y < -v * Math.sin(A.hBound * Math.PI / 180)) { setFwd(fwdSpeed() * A.hBoundV); FT.vel.y = 0; startMove('uspecialBounce'); }
    else { const f = FT.f; FT.fxSpd = Math.abs(fwdSpeed()); FT.fxAng = 0; startMove('uspecialLaunchG'); FT.f = f; FT.vel.y = 0; }
  };
  LG.tick = f => {
    if (f === 1) FT.fxSpd = U(A.hSpeed);
    else if (f > A.hDecelAt) FT.fxSpd = Math.max(0, FT.fxSpd - U(A.hDecel));
    setFwd(FT.fxSpd); return true;
  };
  LG.then = () => 'uspecialLand';
  LG.offEdge = () => { const f = FT.f; startMove('uspecialLaunch'); FT.f = f; FT.fxAng = 0; };   // runs on off the edge (keeps its speed)
  M.uspecialLand.tick = () => { decel(A.hLandFr); return true; };
  M.uspecialLand.offEdge = () => helpless(A.hMob, A.hLag);
  M.uspecialFall.onLand = () => { startMove('uspecialLand'); FT.f = 13; };
  M.uspecialFall.tick = () => false;
  M.uspecialBounce.tick = () => { friction(S.FA.friction); return true; };
  M.uspecialBounce.offEdge = keep('uspecialBounceAir');
  M.uspecialBounceAir.tick = f => { if (cmdVar(0)) { helpless(A.hMob, A.hLag); return true; } FT.vel.y = Math.max(FT.vel.y - S.FA.gravity, -S.FA.terminal); friction(quickAir()); return true; };
  M.uspecialBounceAir.onLand = keep('uspecialBounce');

  // ---------- Reflector ----------
  const rAir = () => { if (FT.fxG > 0) FT.fxG--; else FT.vel.y = Math.max(FT.vel.y - U(A.rG), -S.FA.terminal); friction(quickAir()); return true; };
  const rel = () => { if (!specHeld()) FT.fxUp = 1; };
  const lagTick = () => { if (FT.fxRL > 0) FT.fxRL--; return FT.fxRL <= 0 && FT.fxUp; };
  const field = fn => { fn.field = true; return fn; };   // fighterRender shows the field mesh while a tick marked .field runs
  for (const s of ['', 'Air']) {
    const st = M['dspecial' + s], lp = M['dspecialLoop' + s], ht = M['dspecialHit' + s], en = M['dspecialEnd' + s];
    st.tick = field(f => {
      if (f === 1) { FT.fxRL = A.rLag; FT.fxUp = 0; FT.fxG = A.rGrav; if (s) { FT.vel.y = 0; setFwd(fwdSpeed() / A.rDiv); } }
      rel(); return s ? rAir(f) : false;
    });
    st.then = () => 'dspecialLoop' + s;
    Object.assign(lp, { total: 1e9, iasa: 1e9, clipLoop: true, counter: [1, 1e9] });
    lp.tick = field(f => {
      rel();
      if (lagTick()) { startMove('dspecialEnd' + s); return true; }
      if (took('jump')) {   // the loop's IASA: a jump (or, in the air, a double jump)
        if (FT.grounded) { setState('jumpsquat'); return true; }
        if (FT.jumps > 0) { doubleJump(); return true; }
      }
      const h = stickH();   // turn (ftFx_SpecialLwTurn): a stick held back flips her facing
      if (h > 0.5 && (S.d2 ? Math.sign(IN.x) === -Math.sign(fwdX() || 1) : Math.cos(IN.ang - FT.yaw) < -0.5)) FT.yaw += Math.PI;
      return s ? rAir(f) : false;
    });
    ht.counter = [1, 1e9];
    ht.tick = field(f => { rel(); if (FT.fxRL > 0) FT.fxRL--; return s ? rAir(f) : false; });
    ht.then = () => FT.fxRL <= 0 && FT.fxUp ? 'dspecialEnd' + s : 'dspecialLoop' + s;
    en.tick = field(f => s ? rAir(f) : false);
    for (const m of [lp, ht]) Object.assign(m, { reflect: true, onCounter: () => startMove('dspecialHit' + s) });
    if (s) for (const m of [st, lp, ht, en]) { m.acFrom = 1; m.landLag = undefined; }
  }
  for (const n of ['dspecial', 'dspecialLoop', 'dspecialHit', 'dspecialEnd']) { M[n].offEdge = keep(n + 'Air'); M[n + 'Air'].onLand = keep(n); }
}
