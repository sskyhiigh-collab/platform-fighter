// Bot navigation: a walkable grid baked from the collision world the first time a CPU needs it on a map (then cached).
// Each grid column (a metre apart; two on the big maps) holds a node per floor in it with room to stand (1.7 m of
// headroom, nothing within 0.35 m sideways). Neighbouring nodes link by:
//   walk  a step of at most STEP up or down, with floor under the midpoint and no wall in between
//   jump  up to JUMP_UP higher (a jump, then a double jump if needed)
//   drop  down off a ledge (one way)
//   pad   a jump pad's throw, from the pad to where it lands (cheap: it's the quick way round)
// Nodes at a drop into nothing are "lips" (paths keep off them), and walking onto a pad by accident costs a lot.
// path() is A* over that, from and to world positions; walkLine() says whether a straight run stays on the floor.
import { grid, CELL, cellKey, TA, PLATS, sphereVsWorld } from '../world/collision.js';

const STEP = 0.6, JUMP_UP = 2.2, DROP = 10, HEAD = 1.7, WALLR = 0.35;
const T_WALK = 0, T_JUMP = 1, T_DROP = 2, T_PAD = 3;
export const NAV_T = { walk: T_WALK, jump: T_JUMP, drop: T_DROP, pad: T_PAD };
const F_LIP = 1, F_PAD = 2;
const cache = new Map();

// Every surface in the column at (x, z): floors (facing up) and ceilings (facing down), as [y, up]
const _seen = new Set();
function column(x, z, out) {
  out.length = 0; _seen.clear();
  const list = grid.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (list) for (let i = 0; i < list.length; i++) {
    const id = list[i]; if (_seen.has(id)) continue; _seen.add(id);
    const o = id * 12, ny = TA[o + 10];
    if (Math.abs(ny) < 0.55) continue;
    const ax = TA[o], az = TA[o + 2], bx = TA[o + 3], bz = TA[o + 5], cx = TA[o + 6], cz = TA[o + 8];
    const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz);
    const d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz);
    const d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
    if ((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)) continue;
    out.push(TA[o + 1] - ((x - ax) * TA[o + 9] + (z - az) * TA[o + 11]) / ny, ny > 0 ? 1 : 0);
  }
  for (const q of PLATS) {   // soft platforms: floors only (no headroom taken from them)
    if (q.mv) continue;   // (a moving one: Randall)
    const dx = x - q.x, dz = z - q.z;
    if (Math.abs(dx * q.c - dz * q.s) <= q.hw && Math.abs(dx * q.s + dz * q.c) <= q.hd) out.push(q.y, 2);
  }
  return out;
}
const _c = { x: 0, y: 0, z: 0 };
function nearWall(x, y, z, r) {   // a wall (a steep face) within r of a point
  let hit = false; _c.x = x; _c.y = y; _c.z = z;
  sphereVsWorld(_c, r, (nx, ny) => { if (Math.abs(ny) < 0.55) hit = true; });
  return hit;
}

function build(A) {
  let half = A.half;   // (some maps reach past their `half`: cover every spawn and pad with room to spare)
  for (const p of [...A.spawns, ...A.pads]) half = Math.max(half, Math.abs(p.x - A.o.x) + 20, Math.abs(p.z - A.o.z) + 20);
  const h = half > 110 ? 2 : 1, n = Math.ceil(half * 2 / h) + 1, x0 = A.o.x - half, z0 = A.o.z - half;
  const yTop = A.o.y + 60, yBot = A.killY + 1;
  const X = [], Y = [], Z = [], FL = [], colStart = new Int32Array(n * n + 1), cols = [];
  const surf = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const ci = i * n + j; colStart[ci] = X.length;
    const x = x0 + i * h, z = z0 + j * h;
    column(x, z, surf);
    const S = []; for (let k = 0; k < surf.length; k += 2) S.push([surf[k], surf[k + 1]]);
    S.sort((a, b) => b[0] - a[0]);
    const solid = S.filter(s => s[1] !== 2);
    let lastY = Infinity;
    for (const [y, up] of S) {
      if (!up || y > yTop || y < yBot || lastY - y < 0.3) continue;
      if (solid.some(s => s[0] > y + 0.1 && s[0] < y + HEAD)) continue;   // no headroom
      if (nearWall(x, y + 0.75, z, WALLR) || nearWall(x, y + 1.35, z, WALLR)) continue;
      X.push(x); Y.push(y); Z.push(z); FL.push(0); lastY = y;
    }
    cols.push(S);
  }
  colStart[n * n] = X.length;
  const N = X.length;
  const nav = { h, n, x0, z0, N, X: Float32Array.from(X), Y: Float32Array.from(Y), Z: Float32Array.from(Z), FL: Uint8Array.from(FL), colStart, cols };
  // pads and lips
  for (let a = 0; a < N; a++) {
    for (const p of A.pads) if ((X[a] - p.x) ** 2 + (Z[a] - p.z) ** 2 < 2.6 && Math.abs(Y[a] - p.y) < 0.7) nav.FL[a] |= F_PAD;
    const i = Math.round((X[a] - x0) / h), j = Math.round((Z[a] - z0) / h);
    for (let di = -1; di <= 1 && !(nav.FL[a] & F_LIP); di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= n || jj >= n) { nav.FL[a] |= F_LIP; break; }
      const S = cols[ii * n + jj];
      if (!S.some(s => s[1] && s[0] < Y[a] + 0.8 && s[0] > Y[a] - DROP)) { nav.FL[a] |= F_LIP; break; }
    }
  }
  // links
  const adj = [];
  for (let a = 0; a < N; a++) {
    const L = [], i = Math.round((X[a] - x0) / h), j = Math.round((Z[a] - z0) / h);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
      const cb = ii * n + jj, d = h * Math.hypot(di, dj);
      for (let b = colStart[cb]; b < colStart[cb + 1]; b++) {
        const dy = Y[b] - Y[a], step = STEP * h;
        let t = -1;
        if (Math.abs(dy) <= step) {
          const mx = (X[a] + X[b]) / 2, mz = (Z[a] + Z[b]) / 2, my = (Y[a] + Y[b]) / 2;
          column(mx, mz, surf); let ok = false;
          for (let k = 0; k < surf.length; k += 2) if (surf[k + 1] && Math.abs(surf[k] - my) < step * 0.75 + 0.1) ok = true;
          if (ok && !nearWall(mx, my + 0.9, mz, 0.25)) t = T_WALK;
        } else if (dy > 0 && dy <= JUMP_UP) {
          if (!cols[i * n + j].some(s => s[1] !== 2 && s[0] > Y[a] + 0.1 && s[0] < Y[b] + HEAD)) t = T_JUMP;
        } else if (dy < 0 && dy >= -DROP) {
          if (!cols[cb].some(s => s[1] !== 2 && s[0] > Y[b] + 0.1 && s[0] < Y[a] + HEAD)) t = T_DROP;
        }
        if (t < 0) continue;
        const cost = d + (t === T_JUMP ? 3 + dy : t === T_DROP ? 1 + -dy * 0.15 : 0) + (nav.FL[b] & F_LIP ? 4 : 0) + (nav.FL[b] & F_PAD ? 60 : 0);
        L.push(b, cost, t);
      }
    }
    adj.push(L);
  }
  // pad throws: from each pad node to the landing spot
  for (const p of A.pads) {
    const to = nearest(nav, p.to.x, p.to.y, p.to.z, 4); if (to < 0) continue;
    for (let a = 0; a < N; a++) if (nav.FL[a] & F_PAD && (X[a] - p.x) ** 2 + (Z[a] - p.z) ** 2 < 1.0) adj[a].push(to, 2 + Math.hypot(X[to] - X[a], Z[to] - Z[a]) * 0.3, T_PAD);
  }
  nav.adj = adj;
  nav.g = new Float32Array(N); nav.came = new Int32Array(N); nav.ct = new Uint8Array(N); nav.seen = new Uint32Array(N); nav.closed = new Uint32Array(N); nav.run = 0;
  return nav;
}

// The node nearest a point (preferring floors at or just below it); -1 if none within r columns
function nearest(nav, x, y, z, r = 3, avoid = 0) {
  const { h, n, x0, z0, colStart, X, Y, Z, FL } = nav;
  const i0 = Math.round((x - x0) / h), j0 = Math.round((z - z0) / h);
  let best = -1, bs = Infinity;
  for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
    const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= n || j >= n) continue;
    const c = i * n + j;
    for (let a = colStart[c]; a < colStart[c + 1]; a++) {
      if (FL[a] & avoid) continue;
      const dy = Y[a] - y, s = Math.hypot(X[a] - x, Z[a] - z) + (dy > 0.8 ? dy * 3 : -dy * 0.6);
      if (s < bs) { bs = s; best = a; }
    }
  }
  return best;
}

export const NAV_ZONE = { A: null };   // (set: every navFor(ARENA) gets this area's grid instead)
export function navFor(A) {
  if (!TA) return null;
  if (NAV_ZONE.A) A = NAV_ZONE.A;
  let nav = cache.get(A.id);
  if (!nav) { nav = build(A); cache.set(A.id, nav); }
  return nav;
}
export const navNearest = (nav, x, y, z, r, avoid) => nearest(nav, x, y, z, r, avoid);
export const navLip = (nav, a) => (nav.FL[a] & F_LIP) !== 0;
export const navPad = (nav, a) => (nav.FL[a] & F_PAD) !== 0;
export const NAV_LIP = F_LIP, NAV_PAD = F_PAD;

// A* from one world point to another: [{x, y, z, t (how it's reached)}...], or null
export function navPath(nav, fx, fy, fz, tx, ty, tz, maxN = 6000, blocked = null, noJump = false) {   // noJump: no jump links (horde.js: Primids before they learn to jump)   // blocked: a Uint8Array over the nodes it may not use (horde.js: closed doors)
  const s = nearest(nav, fx, fy, fz, 3), e = nearest(nav, tx, ty, tz, 4);
  if (s < 0 || e < 0) return null;
  const { X, Y, Z, adj, g, came, ct, seen, closed } = nav, run = ++nav.run;
  const H = a => Math.hypot(X[a] - X[e], Y[a] - Y[e], Z[a] - Z[e]);
  const heap = [], fs = [];   // a binary heap of node ids, keyed by fs
  const push = (a, f) => { heap.push(a); fs.push(f); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (fs[p] <= fs[i]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; [fs[p], fs[i]] = [fs[i], fs[p]]; i = p; } };
  const pop = () => {
    const top = heap[0], lh = heap.pop(), lf = fs.pop();
    if (heap.length) { heap[0] = lh; fs[0] = lf; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && fs[l] < fs[m]) m = l; if (r < heap.length && fs[r] < fs[m]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; [fs[m], fs[i]] = [fs[i], fs[m]]; i = m; } }
    return top;
  };
  g[s] = 0; came[s] = -1; ct[s] = T_WALK; seen[s] = run; push(s, H(s));
  let found = false, it = 0, bestA = s, bestH = H(s);
  while (heap.length && it++ < maxN) {
    const a = pop(); if (closed[a] === run) continue; closed[a] = run;
    if (a === e) { found = true; break; }
    const ha = H(a); if (ha < bestH) { bestH = ha; bestA = a; }
    const L = adj[a];
    for (let k = 0; k < L.length; k += 3) {
      const b = L[k], gb = g[a] + L[k + 1];
      if (closed[b] === run || blocked && blocked[b] || noJump && L[k + 2] === T_JUMP) continue;
      if (seen[b] !== run || gb < g[b]) { seen[b] = run; g[b] = gb; came[b] = a; ct[b] = L[k + 2]; push(b, gb + H(b)); }
    }
  }
  let a = found ? e : bestA;   // out of budget: as near as it got
  const out = [];
  while (a >= 0) { out.push({ x: X[a], y: Y[a], z: Z[a], t: ct[a], i: a }); a = came[a]; }
  out.reverse();
  return out;
}

// Does a straight run from a to b stay on floor (no gap, no step over STEP, no pad)? Checked a column at a time.
export function walkLine(nav, ax, ay, az, bx, by, bz) {
  const { h, n, x0, z0, colStart, Y, FL } = nav, d = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.ceil(d / (h * 0.5)));
  let y = ay;
  for (let s = 1; s <= k; s++) {
    const x = ax + (bx - ax) * s / k, z = az + (bz - az) * s / k;
    const i = Math.round((x - x0) / h), j = Math.round((z - z0) / h); if (i < 0 || j < 0 || i >= n || j >= n) return false;
    const c = i * n + j; let ok = false;
    for (let a = colStart[c]; a < colStart[c + 1]; a++) if (Math.abs(Y[a] - y) <= STEP * h && !(FL[a] & F_PAD)) { y = Y[a]; ok = true; break; }
    if (!ok) return false;
  }
  return Math.abs(y - by) < 1.2;
}
// Is there safe standing floor (not a lip or pad) under a point near height y?
export function navSafe(nav, x, y, z) {
  const { h, n, x0, z0, colStart, Y, FL } = nav, i = Math.round((x - x0) / h), j = Math.round((z - z0) / h);
  if (i < 0 || j < 0 || i >= n || j >= n) return false;
  const c = i * n + j;
  for (let a = colStart[c]; a < colStart[c + 1]; a++) if (Math.abs(Y[a] - y) < 1.0) return !(FL[a] & (F_LIP | F_PAD));
  return false;
}
// Random nodes in a ring round a point (for picking a firing spot)
export function navSample(nav, x, z, rMin, rMax, count, rnd) {
  const out = [];
  for (let k = 0; k < count * 4 && out.length < count; k++) {
    const a = rnd() * Math.PI * 2, r = rMin + rnd() * (rMax - rMin);
    const i = nearest(nav, x + Math.sin(a) * r, 999, z + Math.cos(a) * r, 1, F_LIP | F_PAD);
    if (i >= 0) out.push(i);
  }
  return out;
}
