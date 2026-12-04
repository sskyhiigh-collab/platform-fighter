// Whispy Woods on Dreamland: Green Greens' own 3D, animated Whispy (GrGr.dat GObj 5, ripped by
// tools/melee-rip/mstagebg.py into models/arena/melee-whispy.glb, sets g5_a0-a16) standing on the middle island, run by
// Green Greens' logic (decomp gr/grgreens.c grGreens_80213C88) with its parameters (GrGr.dat yakumono_param):
//   Events in turn from grGr_803E7734 [0,1,0,1,0,2,0,1,0,2]: 0 idle, 1 blow, 2 apples.
//   Idle: one of grGr_803E775C's loops (set 0, or 14 two times in eight) at random each time it loops, until a counter
//     of randrange(1800, 800) frames runs out (here 2200, 1000: he blows a little less often).
//   Blow: toward the side with more fighters (ftLib_GetOpponentsDir: the sum of sign(their x - his x), a tie at random);
//     phases grGr_803E777C [phase][dir]: 0 inhale (1/8) and 1 (15/16) once, 2 (2/9) held for 5 loops (x50), 3 (3/10)
//     once, 4 (4/11) blowing for 35 loops (x54; x58's early stop when the crowd moves is 70, so never first), 5 (5/12)
//     and 6 (6/13) once. While blowing, fighters on that side within 90 units of him (x44) and 10 below to 40 above
//     (x4C, x48) are carried 0.24 units a frame (x3C) away from him.
//   Apples: set 7 played once more for each apple (randrange(5, 1) of them, one each 16 frames from frame 40). This
//     arena has no items, so the apples themselves don't fall: his motion and timing do.
// Here his left-right is the map's z (toward the team bases), and the wind's box is scaled up to the map: it reaches to
// the bases (WIND_REACH), at Melee's speed in metres (MU). The state is the simulation's: ticked once a frame, drawn
// from srnd, saved with rollback (save / load). The model only follows it.
import * as THREE from 'three';
import { Bg } from './melee-bg.js';
import { loadGlb } from '../fighter/rig.js';
import { srnd } from '../core/util.js';
import { FIGHTERS } from '../fighter/context.js';
import { sfx, SOUNDS_COMMON } from '../core/audio.js';

const MU = 0.115;
const SEQ = [0, 1, 0, 1, 0, 2, 0, 1, 0, 2], IDLE = [0, 0, 0, 14, 0, 0, 0, 14];
const BLOW = [[1, 8], [15, 16], [2, 9], [3, 10], [4, 11], [5, 12], [6, 13]];
const END = [100, 30, 10, 20, 10, 30, 30, 48, 30, 10, 20, 10, 30, 30, 100, 20, 20], LOOP = new Set([0, 2, 4, 9, 11, 14]);
const P = { tMin: 1000, tMax: 2200,   // (the idle counter: Melee's 800-1800, lengthened so he blows a little less often)
  speed: 0.24, holdLoops: 5, blowLoops: 35, turnLoops: 70, appleMin: 2, appleMax: 5, appleAt: 40, appleEvery: 16 };
const WIND_REACH = 95, WIND_LO = -10, WIND_HI = 30;   // metres: along the axis from him, and below / above his feet
const randi = n => Math.floor(srnd() * n), randrange = (max, min) => min + randi(max - min);

// The hazard for map M at local (x, y, z), k metres per Melee unit
export function whispy(M, x, y, z, k) {
  const W = M.whispy = { x: M.o.x + x, y: M.o.y + y, z: M.o.z + z, s: null, bg: null, shown: -1 };
  whispyReset(W);
  loadGlb('models/arena/melee-whispy.glb', gltf => {
    W.bg = new Bg(M, gltf, { at: [x, y, z], ry: -Math.PI / 2, k });   // (his +x, the way he blows, along the map's +z)
    W.bg.roots[0].traverse(o => { if (o.isMesh) o.castShadow = true; });
  }, () => console.info('melee-whispy.glb not loaded'));
  return W;
}
// grGreens_802136D4: the first event idle, set 0 (its first frame rolls the idle's loop and counter; no rolls here, as a
// match may start before the machines share a seed)
export function whispyReset(W) { W.s = { ev: 0, kind: 0, fresh: 1, ph: 0, c: 0, dir: 0, wind: 0, anim: 0, t: 0, apples: 0, side: 0 }; }
const play = (s, n) => { s.anim = n; s.t = 0; };
const looped = s => LOOP.has(s.anim) && s.t > 0 && s.t % END[s.anim] === 0;   // grAnime_801C84A4: it has come round
const done = s => s.t >= END[s.anim];                                         // grAnime_801C83D0: played through
function next(s) { s.ev = (s.ev + 1) % 10; s.kind = SEQ[s.ev]; s.fresh = 1; }
function crowd(W) {   // ftLib_GetOpponentsDir: 1 if more fighters are on his +z side
  let r = 0; for (const C of FIGHTERS) if (C.ft && !(C.ft.dying > 0)) r += Math.sign(C.ft.pos.z - W.z);
  if (r === 0) r = randi(2) ? 1 : -1;
  return r > 0 ? 1 : 0;
}

// One frame of the simulation (once a frame, before the fighters)
export function whispyTick(W) {
  const s = W.s; s.wind = 0; s.t++;
  if (s.kind === 0) {
    if (s.fresh) { s.fresh = 0; s.ph = randi(8); s.c = randrange(P.tMax, P.tMin); play(s, IDLE[s.ph]); return; }
    s.c--;
    if (looped(s)) { if (s.c > 0) { s.ph = randi(8); play(s, IDLE[s.ph]); } else next(s); }
  } else if (s.kind === 1) {
    const go = () => { s.ph++; play(s, BLOW[s.ph][s.dir]); };
    if (s.fresh) { s.fresh = 0; s.ph = 0; s.dir = crowd(W); s.c = 0; play(s, BLOW[0][s.dir]); return; }
    switch (s.ph) {
      case 0: case 1: case 3: case 5: if (done(s)) go(); break;
      case 2: if (looped(s) && ++s.c > P.holdLoops) { s.c = 0; go(); } break;
      case 4:
        s.wind = s.dir + 1;
        if (looped(s) && (++s.c > P.blowLoops || (s.c > P.turnLoops && s.dir !== crowd(W)))) { s.c = 0; go(); }
        break;
      case 6: if (done(s)) next(s); break;
    }
  } else {
    if (s.fresh) { s.fresh = 0; s.ph = 0; s.c = 0; play(s, 7); s.apples = randrange(P.appleMax, P.appleMin - 1); s.side = randi(2); }
    else if (done(s)) { if (s.apples < 0) next(s); else play(s, 7); }
    else if (s.apples >= 0 && s.c >= P.appleAt && (s.c - P.appleAt) % P.appleEvery === 0) { srnd(); srnd(); s.apples--; s.side ^= 1; }   // (an apple's place: its two rolls)
    s.c++;
  }
}
// The wind on one fighter (grGreens_80213B1C): metres to move this frame along z
export function whispyWind(W, pos) {
  const w = W.s.wind; if (!w) return 0;
  const d = pos.z - W.z, h = pos.y - W.y, sg = w === 2 ? 1 : -1;
  return d * sg >= 0 && d * sg < WIND_REACH && h > WIND_LO && h < WIND_HI ? sg * P.speed * MU : 0;
}
// Drawn: the set and frame the simulation is on
export function whispyFrame(W) {
  const b = W.bg, s = W.s; if (!b) return;
  // his blowing sound, as Dreamland 64 plays it (groldpupupu.c: 0x72BF0 or 0x72BF1 by the way he blows, unpanned, once
  // each blow), here when the blowing starts. Drawn, not simulated, so a rollback's re-run frames don't repeat it
  const blowing = s.kind === 1 && s.ph === 4;
  if (blowing && !W.blew) sfx(SOUNDS_COMMON[s.dir ? 'wBlow1' : 'wBlow0'], 0.8, 1, null, false);
  W.blew = blowing;
  if (W.shown !== s.anim || !W.q) { W.q = b.play(5, s.anim, 0, true, LOOP.has(s.anim)); W.shown = s.anim; }
  const q = W.q, f = LOOP.has(s.anim) ? s.t % END[s.anim] : Math.min(s.t, END[s.anim]);
  if (q.t === f) return;
  q.t = f; for (const a of q.acts) { a.enabled = true; a.paused = false; a.time = f / 60; }
  for (const m of b.mixers) m.update(0);
  b.apply(q);
}
export const whispySave = W => ({ ...W.s });
export const whispyLoad = (W, s) => { W.s = { ...s }; };
