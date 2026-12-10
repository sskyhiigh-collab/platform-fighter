// Rollback session (online matches). Every machine simulates every player from the same input frames.
// - My input for frame f is captured DELAY frames early and sent to everyone (unreliable, repeated until acknowledged).
// - A remote input that hasn't arrived yet is predicted: the last one received, held (sticks and buttons), no new presses.
// - The state before every frame is saved. When a remote input arrives that differs from what was predicted,
//   the game loads the state from that frame and re-simulates up to now, silently (rollback).
// - Nobody runs more than MAX_RB frames past the inputs they have; a machine that's ahead also waits a frame now and
//   then so both sides stay level.
// - Every HASH_EVERY frames each machine sends a checksum of a state every input is known for; a mismatch is a desync.
import { NET } from './net.js';
import { FIGHTERS } from '../fighter/context.js';
import { NO_AIM, arenaHooks, captureInput } from '../core/input.js';
import { pollPads } from '../core/controllers.js';
import { simTick } from '../fighter/fighter.js';
import { decodeState, encodeState, hashParts, loadState, saveState, stateHash } from './rollback.js';
import { resimMute } from '../core/audio.js';
import { setQuiet } from '../core/particles.js';
import { S } from '../state.js';

export let DELAY = 2;   // input delay in frames; 3 in rooms of more than 8 (re-simulating 30 fighters costs more, so roll back less)
export const MAX_RB = 8, RING = 32, SEND_MAX = 24, HASH_EVERY = 120;
export const RB = { on: false, frame: 0, stalls: 0, rollbacks: 0, resimmed: 0, maxRb: 0, desync: -1, adv: 0 };
// Input frames travel as [x, z, held, press, aim, lock, quit, ay, ap, tpx, tpy, tpz, sx, sz]: ay to tpz are arena mode's
// crosshair (yaw and pitch in milliradians, the world point under it in centimetres), sx / sz its stick not turned by the
// camera (vehicles steer by it), whole numbers so every machine reads exactly the same values
export const N = 14;
export const NEUTRAL = [0, 0, 0, 0, NO_AIM, 0, 0, 0, 0, 0, 0, 0, 0, 0], QUIT = [0, 0, 0, 0, NO_AIM, 0, 1, 0, 0, 0, 0, 0, 0, 0];
const q = (v, k) => v == null || !Number.isFinite(v) ? 0 : Math.round(v * k) | 0;
export const toA = F => [F.x, F.z, F.held, F.press, F.aim, F.lock, 0, q(F.ay, 1000), q(F.ap, 1000), ...(F.tp ? F.tp.map(v => q(v, 100)) : [0, 0, 0]), F.sx | 0, F.sz | 0];
export const toF = a => {
  const F = { x: a[0], z: a[1], held: a[2], press: a[3], aim: a[4], lock: a[5], quit: a[6] };
  if (S.arena) { F.ay = a[7] / 1000; F.ap = a[8] / 1000; F.tp = [a[9] / 100, a[10] / 100, a[11] / 100]; F.sx = a[12] | 0; F.sz = a[13] | 0; }
  return F;
};
const same = (a, b) => { for (let i = 0; i < N; i++) if (a[i] !== b[i]) return false; return true; };

let slots = [], IN = [], conf = [], gone = [], used = [], ack = [], lastFr = [], theirAdv = [], states = [];
let rbTo = Infinity;
// Bots (online.js): their inputs are made on the host (arenaHooks.botIn) and sent like a player's ('in' with bot: slot).
// acts: bots joining mid-match, { s, f }: brought into play as frame f starts (arenaHooks.botActivate), re-run by rollbacks.
let bots = new Set(), acts = [], akAll = [], first = [];
let swaps = [];   // fighter switches (K): { s, f, char, skin }, applied as frame f starts
const pendH = new Map(), myH = new Map(), theirH = new Map();

export function rbStart(active, botSlots = []) {
  slots = active.slice(); bots = new Set(botSlots); acts = []; akAll = []; first = []; DELAY = slots.length > 8 ? 3 : 2; RB.on = true; RB.frame = 0; RB.stalls = RB.rollbacks = RB.resimmed = RB.maxRb = 0; RB.desync = -1; RB.syncs = 0; RB.corr = 0;
  rbTo = Infinity; swaps = []; states = []; stateF.length = 0; pendH.clear(); myH.clear(); theirH.clear(); pendSync.clear(); lastSyncG = -1;
  for (let s = 0; s < 32; s++) { IN[s] = []; used[s] = []; conf[s] = -1; gone[s] = Infinity; ack[s] = -1; lastFr[s] = 0; theirAdv[s] = 0; }
  for (const s of slots) { for (let f = 0; f < DELAY; f++) IN[s][f] = NEUTRAL; conf[s] = DELAY - 1; }   // everyone starts with DELAY empty frames
}
export function rbStop() { RB.on = false; }

// Whose inputs I wait for (the host makes its bots' itself; the others wait for them like players) and who sends acks
const remotes = () => slots.filter(s => s !== NET.me && gone[s] === Infinity && !(NET.host && bots.has(s)));
const humans = () => slots.filter(s => s !== NET.me && gone[s] === Infinity && !bots.has(s));
function minConf() { let m = Infinity; for (const s of remotes()) m = Math.min(m, conf[s]); return m === Infinity ? RB.frame + DELAY : m; }
function predict(s) { const a = IN[s][conf[s]] || NEUTRAL; return [a[0], a[1], a[2], 0, NO_AIM, a[5], 0, a[7], a[8], a[9], a[10], a[11], a[12] | 0, a[13] | 0]; }   // held, no new presses, same aim
// Inputs for frame f, one per fighter (FIGHTERS is in slot order on every machine)
function inputsFor(f) {
  return FIGHTERS.map(C => {
    const s = C.slot, a = f >= gone[s] ? QUIT : f <= conf[s] ? IN[s][f] || NEUTRAL : predict(s);   // (a bot's frames before it joins: neutral)
    used[s][f % RING] = a;
    return toF(a);
  });
}
// ---------- Corrections from the host ----------
// Machines can drift apart by a hair (different browsers round some maths differently), and a hair grows. So every
// SYNC_EVERY frames the host sends its saved state for the newest frame every input is known for; the others put it
// in place of their own copy of that frame and re-simulate from there (a rollback). A correction for a frame not
// reached yet waits in pendSync and is loaded when that frame comes.
const SYNC_EVERY = 60, pendSync = new Map();
let lastSyncG = -1;
// stateF[i]: which frame states[i] holds (the ring reuses its slots every RING frames)
const stateF = [];
function sendSync() {
  // every input before frame g is known, so the state at g is final; the newest saved one is RB.frame - 1
  const g = Math.min(minConf() + 1, conf[NET.me] + 1, RB.frame - 1);
  if (g <= lastSyncG || g <= RB.frame - RING + 1 || stateF[g % RING] !== g) return;
  lastSyncG = g;
  NET.send({ t: 'sync', g, st: encodeState(states[g % RING]) });
}
export function rbOnSync(m) {
  if (!RB.on || NET.host || m.from !== 0) return;
  RB.syncs++;
  if (m.g >= RB.frame) { pendSync.set(m.g, m.st); return; }   // not simulated yet: loaded as that frame starts (save)
  if (m.g <= RB.frame - RING + 1 || stateF[m.g % RING] !== m.g) return;   // too old to roll back to
  const st = decodeState(m.st), old = states[m.g % RING];
  // RB.corr: the biggest distance a correction has moved any fighter (0 while the machines agree)
  st.fs.forEach((f, i) => { const o = old.fs[i]; if (o) RB.corr = Math.max(RB.corr || 0, f.ft.pos.distanceTo(o.ft.pos)); });
  states[m.g % RING] = st;
  rbTo = Math.min(rbTo, m.g);
}
function save(f) {
  if (pendSync.has(f)) {                                     // a correction for this frame
    const st = decodeState(pendSync.get(f)); pendSync.delete(f);
    st.fs.forEach(s => { const C = FIGHTERS.find(c => c.slot === s.s); if (C) RB.corr = Math.max(RB.corr || 0, s.ft.pos.distanceTo(C.ft.pos)); });
    loadState(st);
  }
  for (const g of pendSync.keys()) if (g < f) pendSync.delete(g);                                     // ones that were passed by
  states[f % RING] = saveState(); stateF[f % RING] = f; if (f > 0 && f % HASH_EVERY === 0) { pendH.set(f, stateHash()); if (RB.debug) RB.debug.set(f, hashParts()); } }   // not frame 0: the models are posed on the first tick

// A remote input for frame f, in order. If that frame was already simulated with a different guess, roll back to it.
function accept(s, f, a) {
  if (f !== conf[s] + 1) return false;
  IN[s][f] = a; conf[s] = f;
  if (f < RB.frame) { const u = used[s][f % RING]; if (!u || !same(u, a)) rbTo = Math.min(rbTo, f); }
  return true;
}
export function rbOnInput(m) {
  const s = m.bot != null ? m.bot : m.from;
  if (m.bot != null && (m.from !== 0 || NET.host || !bots.has(s))) return;   // bots' inputs come from the host only
  if (!RB.on || s === NET.me || gone[s] !== Infinity || !slots.includes(s)) return;
  if (m.bot == null) {
    if (m.ak) { ack[s] = m.ak[NET.me] ?? -1; akAll[s] = m.ak; }
    if (m.fr != null) { lastFr[s] = m.fr; theirAdv[s] = m.adv || 0; }
  }
  for (let k = 0, f = m.f; k + N - 1 < m.i.length; k += N, f++) {
    if (f <= conf[s]) continue;
    if (!accept(s, f, Array.from(m.i.slice(k, k + N)))) break;
  }
}
function sendInputs() {
  const me = NET.me; let from = conf[me] + 1;
  for (const s of humans()) from = Math.min(from, ack[s] + 1);
  from = Math.max(0, from);
  const to = Math.min(conf[me], from + SEND_MAX - 1), flat = [];
  for (let f = from; f <= to; f++) flat.push(...IN[me][f]);
  const ak = {}; for (const s of slots) if (gone[s] === Infinity) ak[s] = conf[s];   // by slot: how far I have everyone's inputs
  NET.send({ t: 'in', f: from, i: flat, ak, fr: RB.frame, adv: RB.adv }, true);
  if (NET.host) for (const b of bots) {   // my bots' inputs, from the oldest frame someone hasn't confirmed
    if (gone[b] !== Infinity || !slots.includes(b) || conf[b] < (first[b] || 0)) continue;
    let bf = conf[b] + 1;
    for (const h of humans()) { const a = akAll[h] && akAll[h][b]; bf = Math.min(bf, (a == null ? -1 : a) + 1); }
    bf = Math.max(bf, first[b] || 0);
    const bt = Math.min(conf[b], bf + SEND_MAX - 1), bi = [];
    for (let f = bf; f <= bt; f++) bi.push(...(IN[b][f] || NEUTRAL));
    if (bi.length) NET.send({ t: 'in', f: bf, i: bi, bot: b }, true);
  }
}
// Frame advantage: how far ahead of the others I run. Both sides see each other's frame late by the same latency,
// so half the difference between my view and theirs is the real lead; a lead of 2+ frames waits one frame in four.
function ahead() {
  let lead = 0;
  for (const s of humans()) lead = Math.max(lead, ((RB.frame - lastFr[s]) - theirAdv[s]) / 2);
  RB.adv = humans().reduce((m, s) => Math.max(m, RB.frame - lastFr[s]), 0);
  return lead >= 2 && RB.frame % 4 === 0;
}

// One 60 Hz step of the session
export function rbTick() {
  if (!RB.on) return;
  pollPads();
  if (RB.frame - minConf() > MAX_RB || ahead()) { RB.stalls++; sendInputs(); return; }
  const me = NET.me, f = RB.frame + DELAY;
  IN[me][f] = toA(captureInput()); conf[me] = f;
  if (NET.host) for (const b of bots) if (gone[b] === Infinity && f === conf[b] + 1) {   // my bots decide from the state I'm at now
    const C = FIGHTERS.find(c => c.slot === b);
    IN[b][f] = C && arenaHooks.botIn ? toA(arenaHooks.botIn(C)) : NEUTRAL; conf[b] = f;
  }
  sendInputs();
  if (rbTo < RB.frame) rollback();
  save(RB.frame); doSwaps(RB.frame); doActs(RB.frame); simTick(inputsFor(RB.frame)); RB.frame++;
  if (NET.host && RB.frame % SYNC_EVERY === 0) sendSync();
  checkHashes();
}
function rollback() {
  const from = Math.max(rbTo, RB.frame - RING + 1); rbTo = Infinity;
  RB.rollbacks++; RB.resimmed += RB.frame - from; RB.maxRb = Math.max(RB.maxRb, RB.frame - from);
  loadState(states[from % RING]);
  resimMute(true); setQuiet(true);
  try { for (let f = from; f < RB.frame; f++) { save(f); doSwaps(f); doActs(f); simTick(inputsFor(f)); } }
  finally { resimMute(false); setQuiet(false); }
}

// ---------- Desync check ----------
function checkHashes() {
  const mc = Math.min(minConf(), conf[NET.me]);
  for (const [g, h] of pendH) {
    if (g > RB.frame || g - 1 > mc) continue;     // not final until every input before frame g is known
    pendH.delete(g); myH.set(g, h);
    NET.send({ t: 'hash', g, h });
    compare(g);
  }
}
export function rbOnHash(m) { if (RB.on && m.from !== NET.me) { theirH.set(m.g + ':' + m.from, m.h); compare(m.g); } }
function compare(g) {
  const h = myH.get(g); if (h == null) return;
  for (const s of remotes()) {
    const t = theirH.get(g + ':' + s);
    if (t != null && t !== h && RB.desync < 0) { RB.desync = g; console.warn(`Rollback: desync with P${s + 1} at frame ${g}`); }
  }
}

// ---------- A fighter switch mid-match (K) ----------
// Asked for at a frame a little ahead ('swap' through the host), so every machine switches that fighter as the same frame
// starts; one that hears late rolls back to it. Re-run on every re-simulation of that frame (the saved state holds the
// fighter's FT, not which fighter it is).
arenaHooks.swapFrame = () => RB.on ? RB.frame + DELAY + 6 : -1;
export function rbSwap(m) {
  if (!RB.on || !slots.includes(m.from) || gone[m.from] !== Infinity) return;
  swaps.push({ s: m.from, f: m.f, char: m.char, skin: m.skin | 0 });
  if (m.f < RB.frame) rbTo = Math.min(rbTo, Math.max(m.f, RB.frame - RING + 1));
}
function doSwaps(f) {
  for (const w of swaps) if (w.f === f || (w.f < f && !w.done && f === RB.frame)) {   // (too late to roll back to: now)
    w.done = true; const C = FIGHTERS.find(c => c.slot === w.s); if (C && arenaHooks.swapNow) arenaHooks.swapNow(C, w.char, w.skin);
  }
  if (swaps.length > 16) swaps = swaps.filter(w => w.f > RB.frame - RING);
}

// ---------- A bot joining mid-match ----------
// 'botGo' (from the host, once every machine has the bot's model): its inputs start at frame f, and it comes into play as
// frame f starts. Heard late: roll back to f.
export function rbBotGo(m) {
  if (!RB.on || slots.includes(m.s)) return;
  const s = m.s; bots.add(s); slots.push(s);
  IN[s] = []; used[s] = []; gone[s] = Infinity; conf[s] = m.f - 1; first[s] = m.f;
  acts.push({ s, f: m.f });
  if (m.f < RB.frame) rbTo = Math.min(rbTo, Math.max(m.f, RB.frame - RING + 1));
}
function doActs(f) {
  for (const a of acts) if (a.f === f || (a.f < f && !a.done && f === RB.frame)) {   // (too late to roll back to: now)
    a.done = true; const C = FIGHTERS.find(c => c.slot === a.s); if (C && arenaHooks.botActivate) arenaHooks.botActivate(C);
  }
}
export const rbFrame = () => RB.frame;

// ---------- A player left mid-match ----------
// The host (who relays everything, so it has the most of their inputs) sends what it has and the frame they quit at;
// from that frame on everyone simulates them with a 'quit' input, which takes them out of the match.
export function rbGoneInfo(s) {
  const f = conf[s] + 1, i0 = Math.max(0, f - 30), i = [];
  for (let g = i0; g < f; g++) i.push(...(IN[s][g] || NEUTRAL));
  return { s, f, i0, i };
}
export function rbGone(m) {
  const s = m.s; if (!RB.on || gone[s] !== Infinity) return;
  for (let k = 0, f = m.i0; k + N - 1 < m.i.length; k += N, f++) if (f > conf[s]) accept(s, f, Array.from(m.i.slice(k, k + N)));
  while (conf[s] + 1 < m.f) accept(s, conf[s] + 1, predict(s));   // anything still missing (shouldn't happen)
  gone[s] = m.f;
  if (m.f < RB.frame) for (let f = m.f; f < RB.frame; f++) { const u = used[s][f % RING]; if (!u || !u[6]) { rbTo = Math.min(rbTo, f); break; } }
}
