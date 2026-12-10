// Rollback groundwork: save and restore the whole simulation, hash it, and re-simulate frames quietly.
// Rollback netcode keeps a saved state per recent frame; when a late input arrives that differs from the guess,
// it loads the state from that frame and re-runs the frames since with the corrected inputs (see resimulate()).
// What counts as simulation state: the fighter (FT), its pose (CUR / TGT), the input buffers (BUF, IN, AIM),
// the model's blend weights, the dummy, the shots, the grab, hitstop and the simulation RNG.
import * as THREE from 'three';
import { S } from '../state.js';
import { NET } from './net.js';
import { FT, CUR, TGT } from '../fighter/state.js';
import { DM } from '../fighter/dummy.js';
import { BUF, IN, NO_AIM } from '../core/input.js';
import { AIM } from '../core/controllers.js';
import { GRIP } from '../fighter/grabs.js';
import { setShotState, shotState } from '../fighter/projectiles.js';
import { jointWorld } from '../fighter/rig.js';
import { getSeed, setSeed, v1 } from '../core/util.js';
import { resimMute } from '../core/audio.js';
import { setQuiet } from '../core/particles.js';
import { simTick, toggleSparring } from '../fighter/fighter.js';
import { FIGHTERS, primaryFighter, withFighter } from '../fighter/context.js';
import { ARENA } from '../arena/map.js';
import { hashWorld, loadWorld, saveWorld } from '../arena/world.js';
import { whispyLoad, whispySave } from '../arena/whispy.js';
import { ctfLoad, ctfSave } from '../arena/ctf.js';
import { randallLoad, randallSave } from '../arena/randall.js';

// Vectors and quaternions are copied, sets duplicated; everything else (numbers, strings, the current move) by value or reference
const cloneOf = o => { const r = {}; for (const k in o) { const v = o[k]; r[k] = v && (v.isVector3 || v.isQuaternion) ? v.clone() : v instanceof Set ? new Set(v) : v; } return r; };
function restore(dst, src) {
  for (const k in dst) if (!(k in src)) delete dst[k];     // fields created after the save didn't exist then
  for (const k in src) {
    const v = src[k], d = dst[k];
    if (v && (v.isVector3 || v.isQuaternion)) { if (d && d.copy) d.copy(v); else dst[k] = v.clone(); }
    else if (v instanceof Set) { if (d instanceof Set) { d.clear(); for (const x of v) d.add(x); } else dst[k] = new Set(v); }
    else dst[k] = v;
  }
}
// One fighter's part of the state (run with that fighter bound)
function saveOne() {
  const G = S.GLB;
  return {
    ft: cloneOf(FT), cur: { ...CUR }, tgt: { ...TGT }, buf: { ...BUF }, inp: { ...IN }, aim: { ...AIM },
    glb: G.ready ? { fist: G.fist, plantW: G.plantW, handW: G.handW, lifts: (G.arms || []).map(a => a.prevLift), cape: G.rig.map(r => r.last) } : null,
    shots: shotState(), grip: { P: GRIP.P, gp: GRIP.gp.clone() }, hitstop: S.hitstop,
  };
}
function loadOne(st) {
  restore(FT, st.ft); Object.assign(CUR, st.cur); Object.assign(TGT, st.tgt);
  for (const k in BUF) delete BUF[k]; Object.assign(BUF, st.buf); Object.assign(IN, st.inp); Object.assign(AIM, st.aim);
  const G = S.GLB;
  if (st.glb && G.ready) { G.fist = st.glb.fist; G.plantW = st.glb.plantW; G.handW = st.glb.handW; (G.arms || []).forEach((a, i) => { a.prevLift = st.glb.lifts[i]; }); G.rig.forEach((r, i) => { r.last = st.glb.cape[i]; }); }
  setShotState(st.shots); GRIP.P = st.grip.P; GRIP.gp.copy(st.grip.gp);
  S.hitstop = st.hitstop;
}
// Every simulated fighter, plus the dummy and the simulation RNG
export function saveState() {
  primaryFighter();
  return { fs: FIGHTERS.map(C => withFighter(C, () => ({ s: C.slot, ...saveOne() }))), dm: cloneOf(DM), seed: getSeed(), packs: ARENA.packs.map(p => p.t), w: saveWorld(), wh: ARENA.whispy ? whispySave(ARENA.whispy) : null, rd: ARENA.randall ? randallSave(ARENA.randall) : null, cf: ctfSave() };   // cf: Capture the Flag's flags and score   // packs: arena health-pack timers; w: Red Mesa's world; wh: Dreamland's Whispy
}
export function loadState(st) {
  // by slot: a fighter added after this state was saved (an online bot joining mid-match) goes back to waiting out of play
  for (const C of FIGHTERS) { const f = st.fs.find(f => f.s === C.slot); withFighter(C, () => { if (f) loadOne(f); else { FT.dead = true; FT.pos.set(0, -50, 0); FT.prev.copy(FT.pos); } }); }
  restore(DM, st.dm); setSeed(st.seed);
  if (st.packs) st.packs.forEach((t, i) => { if (ARENA.packs[i]) ARENA.packs[i].t = t; });
  if (st.wh && ARENA.whispy) whispyLoad(ARENA.whispy, st.wh);
  if (st.rd != null && ARENA.randall) randallLoad(ARENA.randall, st.rd);
  if (st.w) loadWorld(st.w);
  if (st.cf) ctfLoad(st.cf);
}
// ---------- A saved state as plain JSON, for sending over the network (the host's corrections, net/session.js) ----------
// Vectors, quaternions and sets are tagged; references become names: a fighter by its slot, the dummy, a move by its
// name in that fighter's move table (resolved on arrival, with that fighter bound). Functions and other objects drop out.
function enc(v) {
  if (v == null || typeof v === 'boolean' || typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : { $n: String(v) };
  if (typeof v === 'function') return undefined;
  if (v.isVector3) return { $v: [v.x, v.y, v.z] };
  if (v.isQuaternion) return { $q: [v.x, v.y, v.z, v.w] };
  if (v instanceof Set) return { $s: [...v].map(enc) };
  if (Array.isArray(v)) return v.map(enc);
  if (v === DM) return { $d: 1 };
  if (v.ft && v.slot != null) return { $c: v.slot };
  if (v.total != null && Array.isArray(v.hb)) return { $m: v.name || '' };
  if (Object.getPrototypeOf(v) !== Object.prototype) return undefined;   // anything else (DOM, three.js objects): not state
  const o = {}; for (const k in v) { const e = enc(v[k]); if (e !== undefined) o[k] = e; } return o;
}
function dec(v) {
  if (v == null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(dec);
  if (v.$n) return Number(v.$n);
  if (v.$v) return new THREE.Vector3(...v.$v);
  if (v.$q) return new THREE.Quaternion(...v.$q);
  if (v.$s) return new Set(v.$s.map(dec));
  if (v.$d) return DM;
  if (v.$c != null) return FIGHTERS.find(C => C.slot === v.$c) || null;
  if (v.$m != null) return S.MOVES[v.$m] || null;              // S.MOVES is the bound fighter's
  const o = {}; for (const k in v) o[k] = dec(v[k]); return o;
}
export const encodeState = st => enc(st);
export function decodeState(o) {
  return { fs: o.fs.map(f => { const C = FIGHTERS.find(C => C.slot === f.s); return C ? withFighter(C, () => dec(f)) : null; }).filter(Boolean), dm: dec(o.dm), seed: o.seed, packs: o.packs, w: o.w ? dec(o.w) : null, wh: o.wh, rd: o.rd };   // (rd: Randall's frame; without it every host correction pushed him ahead)
}
// A checksum of the state: equal on two machines (or two runs) means they agree.
export function stateHash() {
  let h = 2166136261;
  const add = x => { h ^= Math.round(x * 1e5) | 0; h = Math.imul(h, 16777619); };
  const addS = s => { for (let i = 0; i < s.length; i++) add(s.charCodeAt(i)); };
  for (const C of FIGHTERS) withFighter(C, () => {
    if (FT.dead) return;   // (out of play: an online bot still waiting to join exists on some machines before others)
    add(C.slot); add(FT.pos.x); add(FT.pos.y); add(FT.pos.z); add(FT.vel.x); add(FT.vel.y); add(FT.vel.z); add(FT.yaw);
    add(FT.f); add(FT.t); add(FT.jumps); add(FT.shield); add(FT.pct); addS(FT.state); addS(FT.moveName || '');
    if (S.arena) { add(FT.hp || 0); add(FT.kills || 0); add(FT.deaths || 0); add(FT.dying || 0); add(FT.seatV ?? -1); add(FT.runeT || 0); }
    for (const k of Object.keys(CUR).sort()) { addS(k); add(CUR[k]); }
    for (const k of Object.keys(BUF).sort()) { addS(k); add(BUF[k]); }
    add(S.hitstop);
    // (no bone positions: between ticks the renderer has moved the model to an in-between spot; each tick re-poses it)
  });
  if (!NET.on) { add(DM.pos.x); add(DM.pos.y); add(DM.pos.z); add(DM.pct); add(DM.stun || 0); }   // offline only: online it sits unused
  add(getSeed());
  if (S.arena) { for (const p of ARENA.packs) add(p.t); hashWorld(add); if (ARENA.whispy) { const w = ARENA.whispy.s; add(w.ev); add(w.ph); add(w.c); add(w.t); add(w.anim); } if (ARENA.randall) add(ARENA.randall.f); }
  return h >>> 0;
}
// Re-run frames from a saved state with no sounds or particles (what a rollback does)
export function resimulate(st, frames) {
  resimMute(true); setQuiet(true);
  try { loadState(st); for (const F of frames) simTick(Array.isArray(F) ? F : [F]); }
  finally { resimMute(false); setQuiet(false); }
}

// Determinism check (training mode): play N frames of scripted inputs, then replay them from the start and from the
// middle. All three end states must hash the same. Also times a typical rollback: restore + 8 frames re-simulated.
// Run from the console: (await import('/src/net/rollback.js')).determinismTest()
export function determinismTest(N = 600) {
  let r = 99; const R = () => (r = (r * 48271) % 2147483647) / 2147483647;
  if (FIGHTERS.length < 2) toggleSparring();
  const n = FIGHTERS.length, st = [];
  for (let j = 0; j < n; j++) st.push({ x: 0, z: 0, held: 0 });
  const frames = [];
  for (let i = 0; i < N; i++) {
    const row = [];
    for (let j = 0; j < n; j++) {
      const s = st[j];
      if (R() < 0.08) { const a = R() * Math.PI * 2, m = R() < 0.3 ? 0 : R(); s.x = Math.round(Math.sin(a) * m * 127); s.z = Math.round(Math.cos(a) * m * 127); }
      if (R() < 0.04) s.held = R() < 0.5 ? 0 : 1 << Math.floor(R() * 16);
      row.push({ x: s.x, z: s.z, held: s.held, press: R() < 0.12 ? 1 << Math.floor(R() * 16) : 0, aim: NO_AIM, lock: 1 });
    }
    frames.push(row);
  }
  const mid = N >> 1, S0 = saveState();
  let S1 = null;
  resimMute(true); setQuiet(true);
  try { for (let i = 0; i < N; i++) { if (i === mid) S1 = saveState(); simTick(frames[i]); } }
  finally { resimMute(false); setQuiet(false); }
  const H1 = stateHash(), pcts = FIGHTERS.map(C => Math.round(C.ft.pct));
  resimulate(S0, frames); const H2 = stateHash();
  resimulate(S1, frames.slice(mid)); const H3 = stateHash();
  const t0 = performance.now();
  for (let k = 0; k < 20; k++) resimulate(S1, frames.slice(mid, mid + 8));
  const ms = (performance.now() - t0) / 20;
  resimulate(S1, frames.slice(mid));      // leave the game where the run ended
  return { ok: H1 === H2 && H2 === H3, H1, H2, H3, fighters: n, pcts, rollback8ms: Math.round(ms * 100) / 100 };
}
// Debugging a desync: the same values stateHash() reads, by name, per fighter (compare two machines' output)
export function hashParts() {
  return FIGHTERS.map(C => withFighter(C, () => {
    jointWorld('fistR', v1);
    return { slot: C.slot, pos: FT.pos.toArray(), vel: FT.vel.toArray(), yaw: FT.yaw, f: FT.f, t: FT.t, jumps: FT.jumps, shield: FT.shield, pct: FT.pct,
      state: FT.state, move: FT.moveName, cur: { ...CUR }, buf: { ...BUF }, hitstop: S.hitstop, fist: v1.toArray(), glb: S.GLB.ready };
  }));
}
