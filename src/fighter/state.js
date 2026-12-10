// Fighter shared state: the FT object, pose targets, movement helpers, lock-on
import * as THREE from 'three';
import { S } from '../state.js';
import { wrap } from '../core/util.js';
import { STAND } from './poses.js';
import { lockTarget } from './targets.js';

// ---------- The fighter ----------
// Runs on its own fixed 60 Hz tick with frame-counted states, the way platform fighters do it:
// jump squat, short/full hop, double jump, fast fall, dash dance, wavedash, L-cancel, landing lag, hitlag.
// Velocities here are metres per frame.
export const SIM = 1 / 60;

// --- Fighter state ---
export const newFT = () => ({
  pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), rp: new THREE.Vector3(), rv: new THREE.Vector3(),
  yaw: 0, state: 'idle', f: 0, t: 0, hold: false, grounded: true, jumps: 2, ff: false, airAnim: 'fall', airF: 99,
  move: null, moveName: '', hit: new Set(), charge: 0, swish: false, lc: 0, hf: false, lag: 0, turnTo: 0, skidTurn: false,
  lock: false, shield: 60, phase: 0, msg: '', msgT: 0, combo: 0, bestCombo: 0, kos: 0, dropT: 0, blinkT: 2,
  kbDir: new THREE.Vector3(), kbN: 0, diPend: false,   // a Melee-style launch: its direction and the frames it keeps slowing down for
  pct: 0, inv: 0, stocks: 3, dead: false,   // damage taken, respawn invincibility frames, stocks left (online), out of the match
});
// The bound fighter (see fighter/context.js): every simulated fighter has its own FT, CUR and TGT
export let FT = newFT(), TGT = { ...STAND }, CUR = { ...STAND };
export function bindState(ft, cur, tgt) { FT = ft; CUR = cur; TGT = tgt; }

export const fwdX = () => Math.sin(FT.yaw), fwdZ = () => Math.cos(FT.yaw);
export const hsp = () => Math.hypot(FT.vel.x, FT.vel.z);
// 2D (Melee): on the ground, faster than the fighter's walking speed, traction works twice as hard
export function friction(a) {
  const s = hsp();
  if (S.d2 && FT.grounded && s > S.FA.walkMax) a *= 2;
  if (s <= a) { FT.vel.x = 0; FT.vel.z = 0; } else { const k = (s - a) / s; FT.vel.x *= k; FT.vel.z *= k; }
}
// Ground speed along facing approaches target; sideways slide is gripped away
export function groundDrive(target, accel) {
  const fx = fwdX(), fz = fwdZ();
  let along = FT.vel.x * fx + FT.vel.z * fz;
  const px = (FT.vel.x - along * fx) * 0.7, pz = (FT.vel.z - along * fz) * 0.7;
  along = along < target ? Math.min(target, along + accel) : Math.max(target, along - S.FA.friction);
  FT.vel.x = fx * along + px; FT.vel.z = fz * along + pz;
}
export function rotateVel(d) { const c = Math.cos(d), s = Math.sin(d), x = FT.vel.x, z = FT.vel.z; FT.vel.x = x * c + z * s; FT.vel.z = -x * s + z * c; }
export function turnToward(a, rate) {
  if (S.d2) { const d = wrap(a - FT.yaw); if (Math.abs(d) > 0.01) turnFace(a); return d; }   // 2D: facing flips at once (the body swings round)
  const d = Math.max(-rate, Math.min(rate, wrap(a - FT.yaw))); FT.yaw += d; return d; }
export function setState(s) { FT.state = s; FT.f = 0; FT.hold = false; if (s !== 'attack') FT.wdVx = FT.wdVz = 0; }   // (wdVx/z: a wavedash slide carried by a ground move, stateMachine.js)
// A wavedash slide's traction, as a share of the fighter's own (every fighter; their attributes stay as they are)
export const WD_FRIC = 0.62, WD_SLIDE_T = 56;   // WD_SLIDE_T: frames the slide is kept up for (FT.slideT)
export function say(m) { FT.msg = m; FT.msgT = 50; }
// Lock-on: the camera holds both fighters in view; neutral attacks and grabs turn to face the target

export const lockEl = document.getElementById('lockMark');
export function setLock(on) { S.lockOn = on; say(on ? 'Lock-on' : 'Free camera'); }
export const targetAng = () => { const T = lockTarget().pos; return Math.atan2(T.x - FT.pos.x, T.z - FT.pos.z); };
export function turnFace(a) { CUR.spin += wrap(FT.yaw - a); FT.yaw = a; }   // snap the facing, let the body swing round over a few frames
export function faceTarget() { const T = lockTarget().pos, dx = T.x - FT.pos.x, dz = T.z - FT.pos.z; if (dx * dx + dz * dz > 0.01) turnFace(targetAng()); }
