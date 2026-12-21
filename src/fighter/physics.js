// Fighter physics: body collision, leaving the ground, landing (L-cancel), movement integration
import * as THREE from 'three';
import { S } from '../state.js';
import { groundAt, insideSolid, sphereVsWorld } from '../world/collision.js';
import { SOUNDS_COMMON, sfx, sfxLand } from '../core/audio.js';
import { IN } from '../core/input.js';
import { WD_SLIDE_T, FT, hsp, say, setState } from './state.js';
import { dustRing, startMove, wdLag } from './actions.js';
import { hitGround, wallTech } from './recovery.js';
import { arenaBounce, arenaLand, arenaLCancel, arenaWall } from '../arena/arena.js';

// --- Collision: ground probe under the feet, three body spheres for walls and ceilings ---
const BODY = [[0.4, 0.3], [0.95, 0.3], [1.35, 0.24]];
const bc = new THREE.Vector3();
// BODY_HOOK.after(): run once the body's been pushed out of the walls (horde.js: closed doors and barrier windows, so a
// fast move never shows through one for a frame)
export const BODY_HOOK = { after: null };
function resolveBody() {
  for (let k = 0; k < BODY.length; k++) {
    const h = BODY[k][0], r = BODY[k][1];
    bc.set(FT.pos.x, FT.pos.y + h, FT.pos.z);
    sphereVsWorld(bc, r, (nx, ny, nz, pen) => {
      if (ny > 0.55) return;                                   // floors belong to the ground probe
      if (ny < -0.55) { if (!FT.grounded) { bc.y -= pen; if (FT.vel.y > 0) FT.vel.y = 0; wallTech(true); FT.ceilHitT = FT.t; } return; }   // (ceilHitT: the last ceiling touched, Ness's PK Thunder 2)
      const hl = Math.hypot(nx, nz); if (hl < 1e-4) return;
      if (!FT.grounded) wallTech(false);
      const hx = nx / hl, hz = nz / hl, push = Math.min(r, pen / hl);
      FT.wallHitT = FT.t; FT.wallHx = hx; FT.wallHz = hz;      // the last wall touched (Rollout bounces off it)
      bc.x += hx * push; bc.z += hz * push;
      const vn = FT.vel.x * hx + FT.vel.z * hz;
      if (S.arena) arenaWall(hx, hz, vn);                     // wall jumps, wall splats, bounces
      const vn2 = FT.vel.x * hx + FT.vel.z * hz;              // (a bounce has turned it round)
      if (vn2 < 0) { FT.vel.x -= vn2 * hx; FT.vel.z -= vn2 * hz; }
    });
    FT.pos.set(bc.x, bc.y - h, bc.z);
  }
  if (S.arena && BODY_HOOK.after) BODY_HOOK.after();
}
function leaveGround() {
  FT.grounded = false; FT.vel.y = 0; FT.jumps = S.FA.maxJumps - 1; FT.ff = false; FT.airAnim = 'fall'; FT.airF = 99;
  // a tech roll (arena, sped up 4x) off an edge: not flung across the map. Only tech rolls: a dodge roll off an edge keeps
  // all its speed (slidedashing, the user's movement tech: dodge forward at a platform's edge)
  if (S.arena && FT.state === 'roll' && FT.rollClip && FT.rollClip.startsWith('tech_roll_')) { const h = Math.hypot(FT.vel.x, FT.vel.z), cap = 0.3; if (h > cap) { FT.vel.x *= cap / h; FT.vel.z *= cap / h; } FT.rollClip = null; FT.rollSp = 1; }
  if (FT.state === 'attack' && FT.move && FT.move.offEdge) { if (typeof FT.move.offEdge === 'function') FT.move.offEdge(); else startMove(FT.move.offEdge); }   // e.g. sliding off the edge mid-move (a function: its own swap)
  else if (FT.state !== 'airdodge' && FT.state !== 'hitstun' && FT.state !== 'carry') setState('air');   // (cargo: falls still holding them)
}
function landNow() {
  const vy = FT.vel.y, s = FT.state;
  if (s === 'hitstun' || s === 'air' && FT.airAnim === 'tumble') {   // a tech, or knockdown (recovery.js)
    if (S.arena && s === 'hitstun' && arenaBounce(0, 1, 0)) return;   // arena: a hard launch bounces off the floor
    if (hitGround(vy)) return;
    if (s === 'hitstun') { FT.vel.y = 0; FT.grounded = true; FT.ff = false; FT.jumps = S.FA.maxJumps; return; }   // reeling: stays stunned on its feet
  }
  FT.ledgeFresh = true; FT.landN = (FT.landN || 0) + 1;   // (landings counted: a once-per-air-trip move compares against it)
  if (S.arena && (s === 'air' || s === 'airdodge' || s === 'wallrun' || s === 'wallclimb')) { arenaLand(); return; }   // arena: no landing lag
  FT.vel.y = 0; FT.grounded = true; FT.ff = false; FT.jumps = S.FA.maxJumps; FT.kbN = 0;
  if (s === 'carry') { dustRing(8, 1.5); if (!sfx(SOUNDS_COMMON.land, 0.4)) sfxLand(0.4); return; }   // cargo: lands back in carry, no lag
  let lag = S.FA.landLag, clip = 'land', fit = false;
  FT.sideUsed = false;
  if (s === 'aerial' && FT.move.onLand && FT.move.onLand(vy) !== false) return;   // vy: the speed it came down at; the move turns into its landing move (false: it only noted the landing, which goes on as normal)
  if (s === 'aerial' && FT.move.special) lag = FT.move.acFrom && FT.f >= FT.move.acFrom ? S.FA.landLag : FT.move.landLag ?? 20;   // acFrom: landing in the end lag auto-cancels
  else if (s === 'aerial') {
    const m = FT.move;
    if (FT.f >= m.ac[0] && FT.f <= m.ac[1]) {   // lcLag: the move's own L-cancelled lag (frame data); else a third
      if (FT.lc > 0 || FT.hf) { lag = m.lcLag ?? Math.max(S.FA.landLag, Math.round(m.landLag / 3)); say(FT.lc > 0 ? 'L-cancel' : 'Hitfall'); FT.lcFlash = 8; if (S.arena) arenaLCancel(); } else lag = m.landLag;
      if (m.landClip) { clip = m.landClip; fit = true; }
    }
  } else if (s === 'airdodge' || s === 'fallspecial') {
    lag = s === 'fallspecial' && FT.helpLag || 10;   // helpLag: the move's own FallSpecial landing lag
    if (s === 'airdodge' && hsp() > 0.1) { say('Wavedash'); FT.slideT = WD_SLIDE_T; FT.slideHold = IN.mag > 0.25; lag = wdLag(lag); }
  }
  setState('land'); FT.lag = lag; FT.landClip = clip; FT.landFit = fit;
  const st = Math.min(1, -vy / 0.3);
  dustRing(Math.round(6 + 12 * st), 1 + 3 * st); if (!sfx(SOUNDS_COMMON.land, 0.3 + st * 0.4)) sfxLand(0.25 + st * 0.6);
}
export function fighterPhysics() {
  if (FT.state === 'grabbed' || FT.state === 'ledge' || FT.state === 'ledgeClimb' || FT.state === 'ride') return;   // placed by the holder / by the ledge
  const p = FT.pos, v = FT.vel;
  // fast movement (a hard launch) goes in steps of at most 0.25 m, each checked against walls, so it can't pass through one
  const n = Math.max(1, Math.min(12, Math.ceil(Math.hypot(v.x, v.z) / 0.25)));
  for (let k = 1; k < n; k++) { p.x += v.x / n; p.z += v.z / n; resolveBody(); }
  p.x += v.x / n; p.z += v.z / n;
  if (FT.dropT > 0) FT.dropT--;
  if (FT.grounded && v.y > 0.02 && FT.state === 'attack') FT.grounded = false;   // a move's own clip lifting off (Marth's and Luigi's up specials)
  if (FT.grounded) {
    resolveBody();
    const g = groundAt(p.x, p.z, p.y + 0.4, p.y - 0.45, FT.dropT > 0);
    if (g && g.soft && FT.state === 'crouch' && FT.f >= 3) { FT.dropT = 14; p.y -= 0.05; leaveGround(); }   // crouch on a soft platform: fall through it
    else if (g) { p.y = g.y; v.y = 0; }
    else if (FT.state === 'attack' && FT.move && FT.move.edgeStop && FT.move.edgeStop()) { p.x -= v.x; p.z -= v.z; v.x = v.z = 0; }   // a move that stops at the ledge (Melee's ft_80084104)
    else leaveGround();
  } else {
    const y0 = p.y; p.y += v.y;
    resolveBody();
    if (v.y <= 0) { const g = groundAt(p.x, p.z, Math.max(y0, p.y) + 0.3, p.y - 0.02, FT.dropT > 0); if (g) { p.y = g.y; landNow(); } }
  }
  unstick();
}
// Stuck inside a block (the body spheres leave a top edge to the ground probe, so a fall past a wall's lip can sink the
// feet below its top, and inside it they touch nothing): within a metre of its top, stand on it; deeper, step out
// sideways to the nearest spot that isn't inside anything
const DIRS = [...Array(8)].map((_, i) => [Math.sin(i * Math.PI / 4), Math.cos(i * Math.PI / 4)]);
function unstick() {
  if (!S.arena) return;
  const p = FT.pos, top = insideSolid(p.x, p.z, p.y);
  if (top == null) return;
  if (top - p.y <= 1.0) { p.y = top; if (!FT.grounded) landNow(); else FT.vel.y = 0; return; }
  for (let d = 0.3; d <= 3.01; d += 0.3) for (const [sx, sz] of DIRS)
    if (insideSolid(p.x + sx * d, p.z + sz * d, p.y) == null) { p.x += sx * (d + 0.3); p.z += sz * (d + 0.3); FT.vel.x = FT.vel.z = 0; return; }
  p.y = top; if (!FT.grounded) landNow();   // boxed in all round: out the top
}
