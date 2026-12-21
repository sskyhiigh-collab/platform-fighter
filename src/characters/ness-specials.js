// Ness's specials, ported from Melee's code (decomp ft/kinds/ftNess: ftnessspecialn.c, specials.c, specialhi.c,
// speciallw.c) with his special attributes (PlNs.dat, ftNessAttributes; units a frame, x MU for metres). His items are
// in ness-items.js.
//   PK Flash: the flash comes out as he starts (at his left hand, L2ndNa, 3 units up). He holds on (SpecialNHold) while
//     it charges; once 30 frames have passed, letting go of special lets it go (it blows up 20 frames later), and he
//     plays SpecialNRelease. 30 / 25-frame timers (its loop attributes) then end it. In the air: no fall for 10 frames,
//     then 0.017 gravity to 0.6; helpless after, 30 frames' landing lag.
//   PK Fire: on the script's throw (frame 20), from his right hand (R2ndNa) 3.2 forward and 1.1 up: on the ground
//     -0.0628 rad at 2.0 a frame, in the air -0.6632 rad at 2.5. 30 frames' landing lag in the air.
//   PK Thunder: the ball comes out at his left hand as the start ends; he holds (SpecialHiHold) while it flies (timers
//     30 / 24; in the air no fall for 30 frames, then 0.017). The ball coming back within 8.33 across and 12.33 up of
//     his middle (5 units up; it must have left that box first) launches him: PK Thunder 2, 3.6 a frame from the ball
//     through him, slowing 0.072 a frame; from flag 0 he also drops by a growing 0.017 a frame (to 3.6). Helpless after,
//     24 frames' landing lag (+0x70). Not ported: the wall bounce, the ground slide, his body turned along the flight.
//   PSI Magnet: held while special is; it soaks up projectiles and shots (takeHit.js absorb) and heals him twice their
//     damage (SpecialLwHit, then back to holding). In the air no fall for 4 frames, then 0.026667. Not helpless.
import * as THREE from 'three';
import { S } from '../state.js';
import { held, IN, BUF } from '../core/input.js';
import { arenaAimDir } from '../arena/arena.js';
import { FT, friction, fwdX, fwdZ, setState } from '../fighter/state.js';
import { startMove, gravity } from '../fighter/actions.js';
import { cmdVar } from '../fighter/events.js';
import { charSfx } from '../fighter/sounds.js';
import { MU } from '../fighter/melee.js';
import { SHOTS } from '../fighter/projectiles.js';
import { FLASH, BALL, spawnFlash, spawnFire, spawnBall, boltIndex, killBall } from './ness-items.js';

const U = v => v * MU;
const _p = new THREE.Vector3(), _d = new THREE.Vector3();
const specHeld = () => held('spec') || held('specDown') || held('specUp');
const boneW = (n, out) => { const o = S.GLB.model && S.GLB.model.getObjectByName(n); return o ? o.getWorldPosition(out) : out.set(FT.pos.x, FT.pos.y + 1, FT.pos.z); };
const air = () => /Air$/.test(FT.moveName || '');
const mine = (i, h) => { const b = i > 0 && SHOTS.bolts[i - 1]; return b && b.life > 0 && b.h === h ? b : null; };
// his fall while holding a special in the air: none for FT.nsG frames, then g a frame to t (units)
const holdFall = (g, t) => { if (FT.nsG > 0) { FT.nsG--; FT.vel.y = 0; } else FT.vel.y = Math.max(FT.vel.y - U(g), -t); friction(S.FA.airFriction); return true; };
const timers = (t1, t2, g) => { FT.nsT1 = t1; FT.nsT2 = t2; FT.nsG = g; };

// ---------- The yo-yo smashes' charge (ftnessattackhi4.c, ftnessattacklw4.c; PlNs.dat attrs +0xAC 60, +0xB0 350, +0xB4 30) ----------
// Their own charge, not the common smash charge: still holding the attack on the 13th frame (yoyoCurrentFrame; let go
// at any frame before it, isChargeDisable, and there's none), Ness holds motion frame 12 (anim rate 0) with the
// spinning yo-yo's hit out, until his yo-yo count reaches the charge length (60: 47 frames) or he lets go; then the
// release plays on from frame 13, its hit x (1 + (350 / 256 - 1) x charge / 60) (YoyoApplyDamage: 1.37 at most).
// A yo-yo that hits can hit again 30 frames later (YoyoStartTimedRehit: the hit list cleared).
const YOYO_LEN = 60, YOYO_REHIT = 30;
function nessYoyo(M) {
  const rehit = () => { if (FT.yyRe > 0 && --FT.yyRe === 0) FT.hit.clear(); };
  for (const [n, key] of [['usmash', 'usmash'], ['dsmash', 'smash']]) {
    const m = M[n], ch = M[n + 'Charge'], rel = M[n + 'Release'];
    for (const x of [m, ch, rel]) { delete x.charge; delete x.chargeClip; x.onHit = () => { FT.yyRe = YOYO_REHIT; }; }
    m.pick = () => { FT.yyOff = 0; FT.yyRe = 0; return n; };
    m.tick = f => {
      if (!held(key)) FT.yyOff = 1;
      rehit();
      if (f === 12 && !FT.yyOff) { startMove(n + 'Charge'); FT.yyF = 13; FT.yyRe = 0; return true; }
      return false;
    };
    ch.tick = () => {
      FT.yyF++; FT.charge = Math.min(YOYO_LEN, FT.charge + 1); FT.hold = true; rehit();
      if (FT.yyF >= YOYO_LEN || !held(key)) { const c = FT.charge; startMove(n + 'Release'); FT.charge = c; FT.f = 13; FT.yyRe = 0; return true; }
      friction(S.FA.friction); return true;
    };
    rel.tick = () => { rehit(); return false; };
  }
}

export function nessSpecials(M) {
  nessYoyo(M);
  // ---------- PK Flash ----------
  const flashStart = n => () => {
    timers(30, 25, 10); FT.nsRel = 30;
    const b = spawnFlash(boneW('joint_13', _p).setY(_p.y + U(3)));
    FT.nsFlash = b ? boltIndex(b) + 1 : 0;
    if (n === 'nspecialAir') FT.vel.y = 0;
    return n;
  };
  M.nspecial.pick = flashStart('nspecial'); M.nspecialAir.pick = flashStart('nspecialAir');
  M.nspecial.then = () => 'nspecialHold'; M.nspecialAir.then = () => 'nspecialHoldAir';
  for (const s of ['', 'Air']) {
    const hold = 'nspecialHold' + s, rel = 'nspecialRelease' + s, end = 'nspecialEnd' + s;
    const run = () => {
      const B = mine(FT.nsFlash, FLASH);
      if (B && B.st === 0 && --FT.nsRel <= 0 && !specHeld()) { B.st = 1; B.d = 20; }   // let go
      const free = !B || B.st !== 0;
      if (FT.nsT1 > 0) FT.nsT1--;
      if (free && FT.nsT2 > 0) FT.nsT2--;
      if (free) {
        FT.nsFlash = 0;
        if (FT.nsT1 <= 0 && FT.nsT2 <= 0) { startMove(end); return true; }
        if (FT.moveName === hold) { const f = FT.f; startMove(rel); FT.f = f; }
      }
      return s ? holdFall(0.017, U(0.6)) : false;
    };
    M[hold].tick = M[rel].tick = run;
    M[hold].then = () => hold; M[rel].then = () => rel;
  }
  M.nspecialAir.tick = () => holdFall(0.017, U(0.6));
  M.nspecialEndAir.tick = () => holdFall(0.017, U(0.6));
  // ---------- PK Fire ----------
  for (const n of ['sspecial', 'sspecialAir']) M[n].tick = () => {
    if (!FT.evThrow) return false;
    FT.evThrow = 0;
    const inAir = n === 'sspecialAir', a = inAir ? -0.6632 : -0.0628, sp = inAir ? 2.5 : 2.0;
    const p = boneW('joint_35', _p); p.x += fwdX() * U(3.2); p.z += fwdZ() * U(3.2); p.y += U(1.1);
    spawnFire(p, _d.set(fwdX() * Math.cos(a), Math.sin(a), fwdZ() * Math.cos(a)), sp);
    return false;
  };
  // Arena (the user's call): he keeps running while he throws PK Fire on the ground, a little slower (stateMachine.js
  // arenaMobile / arenaDrive, at 0.6 of his run)
  M.sspecial.arenaMob = true; M.sspecial.mobK = 0.6;
  // ---------- PK Thunder ----------
  // The user's control (not Melee's): a single tap is a Firefox-like recovery, PK Thunder 2 at once (no ball) the way
  // the camera aims (Arena: at the crosshair; elsewhere along the stick, tipped up; no stick: straight up). Pressing
  // up special again during the start-up (FT.nsTap 0) is Melee's PK Thunder: the ball, steered, and PKT2 by hitting him.
  const thunderStart = n => () => { timers(30, 24, 30); FT.nsBall = 0; FT.nsColl = 1; FT.nsTap = 1; FT.nsGo = 0; if (n === 'uspecialAir') FT.vel.y = 0; return n; };
  M.uspecial.pick = thunderStart('uspecial'); M.uspecialAir.pick = thunderStart('uspecialAir');
  const again = f => { if (f >= 2 && (BUF.ab3 > 0 || BUF.spec > 0 || BUF.specUp > 0)) { if (FT.nsTap) charSfx('210084', 0.6); FT.nsTap = 0; BUF.ab3 = BUF.spec = BUF.specUp = 0; } };   // (the second press answers with his PSI sound, as the start does: the user's double tap, not Melee)
  M.uspecial.tick = f => { again(f); return false; };
  M.uspecialAir.tick = f => { again(f); return holdFall(0.017, S.FA.terminal); };
  function aimLaunch() {   // the tap: PK Thunder 2 straight out the aimed way
    _p.set(FT.pos.x, FT.pos.y + U(5), FT.pos.z);
    if (!(S.arena && arenaAimDir(_p, _d))) {
      if (IN.mag > 0.2) _d.set(IN.x, 0.7, IN.z); else _d.set(0, 1, 0);
    }
    _d.normalize(); _p.sub(_d); pkt2({ pos: _p }, true);
  }
  for (const s of ['', 'Air']) {
    M['uspecial' + s].then = () => {
      FT.jumps = 0;   // (Melee: every jump spent)
      if (FT.nsTap) { FT.nsGo = 1; return 'uspecialHold' + s; }   // (launched on the hold's first frame: aimLaunch)
      const b = spawnBall(boneW('joint_13', _p)); FT.nsBall = b ? boltIndex(b) + 1 : 0;
      return 'uspecialHold' + s;
    };
    const hold = 'uspecialHold' + s;
    M[hold].tick = () => {
      if (FT.nsGo) { FT.nsGo = 0; aimLaunch(); return true; }
      const B = mine(FT.nsBall, BALL);
      if (FT.nsT1 > 0) FT.nsT1--;
      if (!B) {
        FT.nsBall = 0; if (FT.nsT2 > 0) FT.nsT2--;
        if (FT.nsT1 <= 0 && FT.nsT2 <= 0) { startMove('uspecialEnd' + s); return true; }
      } else {   // the ball back at him: PK Thunder 2 (it must have left the box first)
        const dx = Math.hypot(B.pos.x - FT.pos.x, B.pos.z - FT.pos.z), dy = Math.abs(B.pos.y - (FT.pos.y + U(5)));
        const inBox = dx < U(8.333333) && dy < U(12.333333);
        if (FT.nsColl === 1) { if (!inBox) FT.nsColl = 0; }
        else if (inBox) { pkt2(B); return true; }
      }
      return s ? holdFall(0.017, S.FA.terminal) : false;
    };
    M[hold].then = () => hold;
  }
  M.uspecialEndAir.tick = () => holdFall(0.017, S.FA.terminal);
  // PK Thunder 2 (ftnessspecialhi.c). The launch: along the ball-to-Ness line (Ness + 5 units up). On the ground
  // (ftNs_SpecialHi_Enter): pointing up off the floor, he flies (SpecialAirHi); into it at over 155 degrees from the
  // floor's normal (90 + attrs +0x60, 65), he crashes (DownBound, ftCo_80097D40); between, he slides along the floor
  // (SpecialHi) at 3.6. Flying (SpecialAirHi_Phys): 3.6 slowing 0.072 a frame, his fall (cmd var 0) added on top.
  // SpecialAirHi_Coll: landing at over 150 degrees from the floor's normal (90 + wallhug +0x64, 60) crashes him, else he
  // slides on (keeping the motion's frame); a wall or the ceiling met at over 150 degrees rebounds him (the velocity
  // mirrored off it, halved, its horizontal part capped at his air speed: SpecialAirHiRebound, DamageFall's motion,
  // gravity and air friction, then helpless; landing from it crashes him), a glancing one turns him along it. The
  // slide (SpecialHi_Phys / _Coll): slowing 0.072 to its end (SpecialHiEnd), a wall crashes him, off an edge he flies
  // on. His body turns with his flight (ftPartSetRotX of TopN, facing * atan2(vx, vy) - pi / 2: move.pitch below).
  const HEAD_ON = Math.cos(150 * Math.PI / 180), CRASH = Math.cos(155 * Math.PI / 180);
  const crash = () => {   // DownBound: on the floor, face down (he went in head first)
    FT.downU = false; FT.grounded = true; FT.vel.set(0, 0, 0); FT.downStick = true; FT.nsFall = 0; setState('down');
  };
  const setDir = (x, y, z) => { _d.set(x, y, z).normalize(); FT.pkDx = _d.x; FT.pkDy = _d.y; FT.pkDz = _d.z; if (Math.hypot(_d.x, _d.z) > 0.05) FT.yaw = Math.atan2(_d.x, _d.z); };
  function pkt2(B, noBall) {
    _d.set(FT.pos.x - B.pos.x, FT.pos.y + U(5) - B.pos.y, FT.pos.z - B.pos.z).normalize();
    if (!noBall) killBall(B); FT.nsBall = 0; FT.nsFall = 0; FT.pkW = FT.t;
    if (FT.grounded && _d.y <= 0) {
      if (_d.y < CRASH) { crash(); return; }
      setDir(_d.x, 0, _d.z); startMove('uspecialPKT2Ground'); FT.vel.set(FT.pkDx * U(3.6), 0, FT.pkDz * U(3.6)); return;
    }
    setDir(_d.x, _d.y, _d.z);
    FT.grounded = false; FT.pos.y += 0.02;
    startMove('uspecialPKT2'); FT.vel.copy(_d).multiplyScalar(U(3.6));
  }
  const slow = () => { const v = FT.vel.length(); return v - U(0.072) <= U(0.0001) ? v : v - U(0.072); };
  // a wall or the ceiling touched last frame (physics.js resolveBody: FT.wallHitT / FT.ceilHitT)
  const wallNow = () => FT.wallHitT != null && FT.t - FT.wallHitT <= 1 && FT.wallHitT > FT.pkW;
  const ceilNow = () => FT.ceilHitT != null && FT.t - FT.ceilHitT <= 1 && FT.ceilHitT > FT.pkW;
  function rebound(nx, ny, nz) {
    const sp = FT.vel.length(); _p.set(FT.pkDx * sp, FT.pkDy * sp + (FT.nsFall || 0), FT.pkDz * sp);
    const dn = _p.x * nx + _p.y * ny + _p.z * nz;
    _p.set(_p.x - 2 * dn * nx, _p.y - 2 * dn * ny, _p.z - 2 * dn * nz).multiplyScalar(0.5);   // lbVector_Mirror, x 0.5
    const h = Math.hypot(_p.x, _p.z), cap = S.FA.airMax; if (h > cap) { _p.x *= cap / h; _p.z *= cap / h; }
    if (h > 1e-4) FT.yaw = Math.atan2(_p.x, _p.z);
    FT.vel.copy(_p); FT.nsFall = 0; FT.pkW = FT.t; startMove('uspecialRebound');
  }
  M.uspecialPKT2.tick = () => {
    if (wallNow() || ceilNow()) {
      const [nx, ny, nz] = ceilNow() ? [0, -1, 0] : [FT.wallHx, 0, FT.wallHz];
      const dot = FT.pkDx * nx + FT.pkDy * ny + FT.pkDz * nz;   // cos of the angle from the surface's normal to his way
      if (dot < HEAD_ON) { rebound(nx, ny, nz); return true; }
      if (dot < 0) setDir(FT.pkDx - dot * nx, FT.pkDy - dot * ny, FT.pkDz - dot * nz);   // glancing: along it
      FT.pkW = Math.max(FT.wallHitT ?? -1, FT.ceilHitT ?? -1);   // (that touch handled)
    }
    const sp = slow();
    FT.vel.set(FT.pkDx * sp, FT.pkDy * sp, FT.pkDz * sp);
    if (cmdVar(0) === 1) { FT.nsFall = Math.max((FT.nsFall || 0) - U(0.017), -U(3.6)); FT.pos.y += FT.nsFall; }
    return true;
  };
  M.uspecialPKT2.then = () => { FT.vel.y = -Math.abs(FT.nsFall || 0); return null; };
  M.uspecialPKT2.onLand = () => {
    if (FT.pkDy < HEAD_ON) { crash(); return true; }   // straight into the floor
    const f = FT.f; setDir(FT.pkDx, 0, FT.pkDz); const sp = FT.vel.length();
    startMove('uspecialPKT2Ground'); FT.f = f; FT.vel.set(FT.pkDx * sp, 0, FT.pkDz * sp); FT.nsFall = 0; return true;
  };
  M.uspecialPKT2.pitch = () => -Math.atan2(FT.pkDy, Math.hypot(FT.pkDx, FT.pkDz));
  M.uspecialPKT2Ground.tick = () => {
    if (wallNow()) { crash(); return true; }
    const sp = slow(); FT.vel.set(FT.pkDx * sp, 0, FT.pkDz * sp); return true;
  };
  M.uspecialPKT2Ground.offEdge = () => { const f = FT.f, sp = FT.vel.length(); FT.pkDy = 0; startMove('uspecialPKT2'); FT.f = f; FT.vel.set(FT.pkDx * sp, 0, FT.pkDz * sp); };
  M.uspecialPKT2Ground.then = () => 'uspecialEnd';
  M.uspecialRebound.tick = () => { gravity(); const k = Math.max(0, 1 - S.FA.airFriction / Math.max(1e-4, Math.hypot(FT.vel.x, FT.vel.z))); FT.vel.x *= k; FT.vel.z *= k; return true; };
  M.uspecialRebound.onLand = () => { crash(); return true; };
  // ---------- PSI Magnet ----------
  M.dspecialAir.pick = () => { FT.nsG = 4; FT.vel.y = 0; return 'dspecialAir'; };
  M.dspecial.then = () => 'dspecialHold'; M.dspecialAir.then = () => 'dspecialHoldAir';
  for (const s of ['', 'Air']) {
    const hold = M['dspecialHold' + s], hit = M['dspecialHit' + s];
    hold.tick = () => { if (!specHeld()) { startMove('dspecialEnd' + s); return true; } return s ? holdFall(0.026667, S.FA.terminal) : false; };
    hold.then = () => 'dspecialHold' + s;
    hit.then = () => specHeld() ? 'dspecialHold' + s : 'dspecialEnd' + s;
    if (s) hit.tick = M.dspecialEndAir.tick = M.dspecialAir.tick = () => holdFall(0.026667, S.FA.terminal);
    hold.onAbsorb = hit.onAbsorb = dmg => {   // twice the damage back
      if (S.arena && FT.hpMax) FT.hp = Math.min(FT.hpMax, FT.hp + 2 * dmg); else FT.pct = Math.max(0, FT.pct - 2 * dmg);
      startMove(FT.grounded ? 'dspecialHit' : 'dspecialHitAir');
    };
  }
}
