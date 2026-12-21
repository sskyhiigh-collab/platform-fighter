// Host-authoritative session for online Arena (NETCODE-PLAN.md steps 3 and 4). Platform and 2D matches keep rollback
// (session.js).
// - The host runs the only real match. Each tick it takes the next input from every player's queue (the newest held if
//   none has arrived: it never waits for anyone), simulates, and every SNAP_EVERY ticks sends a snapshot: the whole
//   simulation state, the last input it used from each player (ak: by that player's own input count) and that input.
// - A client plays its own inputs at once (no input delay), sending each with the last few repeated (lost packets cost
//   nothing). Other fighters are predicted from their last known input, held.
// - On a snapshot the client puts the host's state in place of its own and re-plays the inputs of its own the host
//   hadn't used yet (silently), so the client is back where it was, now agreeing with the host. Whatever moved in the
//   process is drawn where it was and eased to where it is over a few frames (C.sOff, fighter.js renderOne).
// - Hits, damage, K.O.s and the world are the host's: a client's own guesses at them only last until the next snapshot.
import * as THREE from 'three';
import { NET } from './net.js';
import { FIGHTERS, withFighter } from '../fighter/context.js';
import { NO_AIM, arenaHooks, captureInput } from '../core/input.js';
import { pollPads } from '../core/controllers.js';
import { simTick } from '../fighter/fighter.js';
import { decodeState, encodeState, loadState, saveState } from './rollback.js';
import { resimMute, sfx } from '../core/audio.js';
import { fxMark, fxSeen, setFx, setQuiet, setReplayFx } from '../core/particles.js';
import { arenaCue, tracer } from '../arena/arena.js';
import { achKO } from '../achievements.js';
import { vehEase, vehEaseTick, vehPos, worldNetFx } from '../arena/world.js';
import { S } from '../state.js';
import { NEUTRAL, QUIT, N, toA, toF } from './session.js';

export const SNAP_EVERY = 2, REDUND = 8, MAX_REPLAY = 45;
// frame: the host's frame (a client: the newest snapshot's). The rest feed the network readout (netstats.js).
export const AU = { on: false, frame: 0, snaps: 0, replayed: 0, maxReplay: 0, bytes: 0, corr: 0, buf: 0, held: 0, skip: 0, ack: -1 };

let bots = new Set(), gone = new Set();
const held = a => a ? [a[0], a[1], a[2], 0, NO_AIM, a[5], a[6], a[7], a[8], a[9], a[10], a[11], a[12] | 0, a[13] | 0] : NEUTRAL;   // sticks and buttons kept, no new presses
// Host: per player slot, inputs waiting (by their input count), the next one due, the newest that arrived, the last used
const Q = new Map(), nx = [], hi = [], last = [], low = [], lowT = [];
// Client: my inputs by count, how many I've made, the others' last known inputs, the newest snapshot not yet applied
const mine = [], know = [];
let n = 0, pend = null, snapF = -1;
const before = new Map(), v = new THREE.Vector3(), va = new THREE.Vector3(), vb = new THREE.Vector3();
// Host: sounds, tracers and hit cues of the ticks since the last snapshot, and of the ones before (sent twice: a lost
// snapshot loses none; the client plays each once)
let fxCur = [], fxPrev = [];

export function auStart(botSlots = []) {
  AU.on = true; AU.frame = 0; AU.snaps = AU.replayed = AU.maxReplay = AU.bytes = AU.corr = AU.buf = AU.held = AU.skip = 0; AU.ack = -1;
  bots = new Set(botSlots); gone = new Set();
  Q.clear(); nx.length = hi.length = last.length = know.length = mine.length = low.length = lowT.length = 0;
  n = 0; pend = null; snapF = -1; setReplayFx(false); fxCur = []; fxPrev = [];
  for (const C of FIGHTERS) C.sOff = null;
}
export function auStop() { AU.on = false; }

// Snapshot size: numbers to 4 decimals (0.1 mm; the next snapshot corrects any drift that makes), and a shot that isn't
// out (each fighter has 27 kept ready) as 0
const pack = v => typeof v === 'number' ? (Number.isInteger(v) ? v : Math.round(v * 1e4) / 1e4)
  : Array.isArray(v) ? v.map(pack) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)])) : v;
const NO_SHOT = { pos: { $v: [0, 0, 0] }, prev: { $v: [0, 0, 0] }, vel: { $v: [0, 0, 0] }, life: 0, q: { $q: [0, 0, 0, 1] } };
function shrink(st) { for (const f of st.fs) if (f.shots) f.shots = f.shots.map(b => b.life > 0 ? b : 0); return pack(st); }
function grow(st) { for (const f of st.fs) if (f.shots) f.shots = f.shots.map(b => b || NO_SHOT); return st; }

const charOf = C => withFighter(C, () => [S.charId, S.skin | 0]);

// ---------- Host ----------
// A client's inputs ('ai', to the host only): i holds inputs n0, n0+1, ...
export function auOnInput(m) {
  if (!AU.on || !NET.host) return;
  const s = m.from; if (gone.has(s)) return;
  let q = Q.get(s); if (!q) { q = new Map(); Q.set(s, q); nx[s] = m.n0 + m.i.length / N - 1; hi[s] = -1; low[s] = 99; lowT[s] = 0; }   // (their first: start at their newest, whatever they played before my match started)
  for (let k = 0, c = m.n0; k + N - 1 < m.i.length; k += N, c++) {
    if (c < nx[s] || q.has(c)) continue;
    q.set(c, m.i.slice(k, k + N)); if (c > hi[s]) hi[s] = c;
  }
}
// The input player s plays this tick
function nextIn(s) {
  const q = Q.get(s); if (!q) return held(last[s]);
  let press = 0;
  // Inputs waiting add their age to that player's delay, but each one skipped is a frame of their movement the host never
  // plays: they get pulled back on their own screen (felt as "sticky"). So skip only when the queue has stayed 3 or more
  // deep for a whole second (their clock runs a little fast), one input at a time, keeping its button presses. Up to 2
  // waiting is a cushion against uneven arrival (each input that arrives too late costs a correction too).
  const depth = hi[s] - nx[s] + 1;
  low[s] = Math.min(low[s], depth);
  if (++lowT[s] >= 60) {
    if (low[s] >= 3 && q.has(nx[s])) { press |= q.get(nx[s])[3]; q.delete(nx[s]); nx[s]++; AU.skip++; }
    low[s] = depth; lowT[s] = 0;
  }
  if (!q.has(nx[s]) && hi[s] > nx[s] + 2) nx[s]++;   // lost beyond the repeats: move on
  let a = q.get(nx[s]);
  if (!a) { AU.held++; const h = held(last[s]); if (press) h[3] = press; return h; }
  q.delete(nx[s]); nx[s]++;
  if (press) { a = a.slice(); a[3] |= press; }
  return (last[s] = a);
}
function hostTick() {
  const used = {};
  const frames = FIGHTERS.map(C => {
    const s = C.slot; let a;
    if (gone.has(s)) a = QUIT;
    else if (s === NET.me) a = toA(captureInput());
    else if (bots.has(s)) a = C.ft.dead || !arenaHooks.botIn ? NEUTRAL : toA(arenaHooks.botIn(C));
    else a = nextIn(s);
    used[s] = a;
    return toF(a);
  });
  setFx(true, fxCur); try { simTick(frames); } finally { setFx(false); } AU.frame++;
  let buf = 0; for (const [s, q] of Q) buf = Math.max(buf, q.size); AU.buf = buf;
  if (AU.frame % SNAP_EVERY) return;
  const ak = {}, ch = {};
  for (const [s] of Q) ak[s] = nx[s] - 1;
  for (const C of FIGHTERS) ch[C.slot] = charOf(C);
  const st = shrink(encodeState(saveState()));
  if (AU.frame % 60 === 0) AU.bytes = JSON.stringify(st).length;   // (now and then: it costs a stringify)
  NET.send({ t: 'snap', f: AU.frame, ak, in: used, ch, st, fx: fxPrev.concat(fxCur) }, true);
  fxPrev = fxCur; fxCur = [];
}
// A player left: from now on they play a 'quit' input, which takes them out of the match
export function auGone(s) { gone.add(s); Q.delete(s); }
// A bot joining mid-match (online.js 'botGo'): the host brings it into play; the others get it in the snapshots
export function auBotGo(s) {
  if (!NET.host || bots.has(s)) return;
  bots.add(s); const C = FIGHTERS.find(c => c.slot === s); if (C && arenaHooks.botActivate) arenaHooks.botActivate(C);
}
// A CPU the horde brought in has gone (online.js 'botLeave'): its seat is free for the next one
export function auBotLeave(s) { bots.delete(s); gone.delete(s); Q.delete(s); }
// A fighter switch (K, 'swap'): the host switches them now; the others when a snapshot names the new fighter
export function auSwap(m) {
  if (!AU.on || !NET.host || gone.has(m.from)) return;
  const C = FIGHTERS.find(c => c.slot === m.from); if (C && arenaHooks.swapNow) arenaHooks.swapNow(C, m.char, m.skin | 0);
}

// ---------- Client ----------
export function auOnSnap(m) {
  if (!AU.on || NET.host || m.from !== 0 || m.f <= snapF) return;
  snapF = m.f; pend = m;
}
function clientFrames(own) {
  return FIGHTERS.map(C => toF(C.slot === NET.me ? own : held(know[C.slot])));
}
function reconcile(m) {
  AU.snaps++; AU.frame = m.f;
  for (const k in m.in) know[k] = m.in[k];
  for (const C of FIGHTERS) {   // a fighter switched on the host: switch here before reading its state
    const c = m.ch && m.ch[C.slot], h = c && charOf(C);
    if (c && (c[0] !== h[0] || c[1] !== h[1]) && arenaHooks.swapNow) arenaHooks.swapNow(C, c[0], c[1]);
  }
  before.clear(); for (const C of FIGHTERS) before.set(C, C.ft.pos.clone()); const vb = vehPos();
  const ak = m.ak[NET.me] ?? -1; AU.ack = ak;
  loadState(decodeState(grow(m.st)));
  const from = Math.max(ak + 1, n - MAX_REPLAY), k = n - from;
  AU.replayed += k; AU.maxReplay = Math.max(AU.maxReplay, k);
  resimMute(true); setQuiet(true); setReplayFx(true, resimMute); setFx(true);
  try { for (let c = from; c < n; c++) simTick(clientFrames(mine[c % 128] || NEUTRAL)); }
  finally { setFx(false); setReplayFx(false, resimMute); resimMute(false); setQuiet(false); }
  playFx(m.fx); vehEase(vb);
  // drawn where it was, eased to where it is (a jump of 3 m or more is a respawn or a teleport: no easing)
  for (const C of FIGHTERS) {
    const b = before.get(C); v.subVectors(b, C.ft.pos); const d = v.length();
    if (d > 0.001) AU.corr = Math.max(AU.corr, d);
    if (d >= 3 || C.ft.dead) { C.sOff = null; continue; }
    if (d > 0.001) C.sOff = (C.sOff || new THREE.Vector3()).add(v);
  }
}
// The host's sounds, tracers and hit cues this machine didn't make itself: another fighter's (mine I predicted), and
// hits on me or by me
function playFx(list) {
  if (!list) return;
  for (const e of list) {
    if (fxSeen(e.k)) continue;
    fxMark(e.k);
    if (e.ty === 'd') arenaCue(e, NET.me);
    else if (e.ty === 'k') achKO(e);   // a K.O., for achievements (achievements.js)
    else if (e.ty === 'g') worldNetFx(e);   // citizens' bodies and gibs (world.js)
    else if (e.s === NET.me) continue;
    else if (e.ty === 's') sfx(e.f, e.v, e.r, e.p ? v.fromArray(e.p) : null);
    else if (e.ty === 't') tracer(va.fromArray(e.a), vb.fromArray(e.b), e.c);
  }
}
function clientTick() {
  if (pend) { const m = pend; pend = null; reconcile(m); }
  const a = toA(captureInput()); mine[n % 128] = a;
  const n0 = Math.max(0, n - REDUND + 1, AU.ack + 1), i = [];
  for (let c = n0; c <= n; c++) i.push(...mine[c % 128]);
  NET.send({ t: 'ai', to: 0, n0, i }, true);
  setFx(true); try { simTick(clientFrames(a)); } finally { setFx(false); } n++;
}

// One 60 Hz step
export function auTick() {
  if (!AU.on) return;
  pollPads();
  if (NET.host) hostTick(); else clientTick();
  for (const C of FIGHTERS) if (C.sOff) { C.sOff.multiplyScalar(0.8); if (C.sOff.lengthSq() < 1e-6) C.sOff = null; }
  vehEaseTick();
}

// K (a fighter switch) asks for a frame to switch at (session.js); here any frame will do, the host switches on arrival
const rbSwapFrame = arenaHooks.swapFrame;
arenaHooks.swapFrame = () => AU.on ? AU.frame : rbSwapFrame ? rbSwapFrame() : -1;
