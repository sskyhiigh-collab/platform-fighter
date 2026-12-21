// Collision world: triangles in a uniform grid, closest-point and sphere queries
import * as THREE from 'three';
import { S } from '../state.js';

// ---------- Collision world: triangles in a uniform grid ----------
const T = [];               // per tri: ax ay az bx by bz cx cy cz nx ny nz
export const grid = new Map();
export const CELL = 4;
export const cellKey = (cx, cz) => (cx + 512) * 1024 + (cz + 512);
function addTri(a, b, c) {
  const e1x = b.x - a.x, e1y = b.y - a.y, e1z = b.z - a.z;
  const e2x = c.x - a.x, e2y = c.y - a.y, e2z = c.z - a.z;
  let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
  const l = Math.hypot(nx, ny, nz); if (l < 1e-8) return;
  nx /= l; ny /= l; nz /= l;
  const id = T.length / 12;
  T.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, nx, ny, nz);
  const x0 = Math.floor(Math.min(a.x, b.x, c.x) / CELL), x1 = Math.floor(Math.max(a.x, b.x, c.x) / CELL);
  const z0 = Math.floor(Math.min(a.z, b.z, c.z) / CELL), z1 = Math.floor(Math.max(a.z, b.z, c.z) / CELL);
  for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
    const k = cellKey(cx, cz); let list = grid.get(k); if (!list) grid.set(k, list = []); list.push(id);
  }
}
export function addMeshCollider(mesh) {
  mesh.updateMatrixWorld(true);
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const p = g.attributes.position;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(p, i + 1).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(p, i + 2).applyMatrix4(mesh.matrixWorld);
    addTri(a, b, c);
  }
}

// Packed triangle data, built by buildCollision() once the stage has added its triangles
export let TA = null, triCount = 0, stamp = null;

export function buildCollision() { TA = new Float32Array(T); triCount = TA.length / 12; stamp = new Uint32Array(triCount); }
// The triangles added so far (mark a range before adding a mesh's), and taking a range out of the world for good (moved
// far below everything, so no query meets them again: horde-boss.js clears its stage's structures)
export const triTotal = () => T.length / 12;
export function hideTris(a, b) {   // (returns what restoreTris needs to put them back)
  const keep = T.slice(a * 12, b * 12);
  for (let t = a; t < b; t++) for (let k = 0; k < 3; k++) T[t * 12 + k * 3 + 1] = -1e5 - k;   // (each vertex a metre apart: no flat, degenerate triangles)
  buildCollision(); return keep;
}
export function restoreTris(a, keep) { for (let i = 0; i < keep.length; i++) T[a * 12 + i] = keep[i]; buildCollision(); }

// Closest point on triangle (Ericson, Real-Time Collision Detection 5.1.5); o is the triangle's offset into TA
export const cp = { x: 0, y: 0, z: 0 };
export function closestOnTri(o, px, py, pz) {
  const ax = TA[o], ay = TA[o + 1], az = TA[o + 2], bx = TA[o + 3], by = TA[o + 4], bz = TA[o + 5], cx = TA[o + 6], cy = TA[o + 7], cz = TA[o + 8];
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { cp.x = ax; cp.y = ay; cp.z = az; return; }
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { cp.x = bx; cp.y = by; cp.z = bz; return; }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); cp.x = ax + v * abx; cp.y = ay + v * aby; cp.z = az + v * abz; return; }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { cp.x = cx; cp.y = cy; cp.z = cz; return; }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); cp.x = ax + w * acx; cp.y = ay + w * acy; cp.z = az + w * acz; return; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); cp.x = bx + w * (cx - bx); cp.y = by + w * (cy - by); cp.z = bz + w * (cz - bz); return; }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  cp.x = ax + abx * v + acx * w; cp.y = ay + aby * v + acy * w; cp.z = az + abz * v + acz * w;
}
// All triangle ids whose grid cells overlap an XZ box (each id once)
const triBuf = [];
function trisInBox(x0, x1, z0, z1, out) {
  S.stampId++; out.length = 0;
  const cx0 = Math.floor(x0 / CELL), cx1 = Math.floor(x1 / CELL), cz0 = Math.floor(z0 / CELL), cz1 = Math.floor(z1 / CELL);
  for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
    const list = grid.get(cellKey(cx, cz)); if (!list) continue;
    for (let i = 0; i < list.length; i++) { const id = list[i]; if (stamp[id] !== S.stampId) { stamp[id] = S.stampId; out.push(id); } }
  }
  return out;
}
// Soft platforms: flat rectangles you can stand on but pass through from below (no triangles, so walls and ceilings ignore them)
export const PLATS = [];
export function addPlatform(x, y, z, hw, hd, rot) { PLATS.push({ x, y, z, hw, hd, s: Math.sin(rot), c: Math.cos(rot) }); }
// Highest walkable surface straight below (x, z) between yTop and yBot, or null; gHit.soft says it's a soft platform.
// noSoft skips the soft platforms (dropping through one).
const gHit = { y: 0, soft: false };
export function groundAt(x, z, yTop, yBot, noSoft) {
  trisInBox(x, x, z, z, triBuf);
  let best = -Infinity;
  for (let i = 0; i < triBuf.length; i++) {
    const o = triBuf[i] * 12, ny = TA[o + 10];
    if (Math.abs(ny) < 0.55) continue;
    const ax = TA[o], az = TA[o + 2], bx = TA[o + 3], bz = TA[o + 5], cx = TA[o + 6], cz = TA[o + 8];
    const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz);
    const d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz);
    const d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
    if ((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)) continue;
    const y = TA[o + 1] - ((x - ax) * TA[o + 9] + (z - az) * TA[o + 11]) / ny;
    if (y <= yTop && y >= yBot && y > best) best = y;
  }
  let soft = false;
  if (!noSoft) for (const q of PLATS) {
    if (q.y > yTop || q.y < yBot || q.y <= best) continue;
    const dx = x - q.x, dz = z - q.z;
    if (Math.abs(dx * q.c - dz * q.s) <= q.hw && Math.abs(dx * q.s + dz * q.c) <= q.hd) { best = q.y; soft = true; }
  }
  if (best === -Infinity) return null;
  gHit.y = best; gHit.soft = soft; return gHit;
}
// Inside something solid? Up the column from just above the feet, the first surface met faces up (a top seen from below
// it, inside the block) rather than down (a ceiling over open space). Returns that top's height, or null. Only up to
// `reach` metres: a floor further above is somewhere else (the stage over someone recovering under it).
export function insideSolid(x, z, y, reach = 2.5) {
  trisInBox(x, x, z, z, triBuf);
  let best = Infinity, up = false;
  for (let i = 0; i < triBuf.length; i++) {
    const o = triBuf[i] * 12, ny = TA[o + 10];
    if (Math.abs(ny) < 0.55) continue;
    const ax = TA[o], az = TA[o + 2], bx = TA[o + 3], bz = TA[o + 5], cx = TA[o + 6], cz = TA[o + 8];
    const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz);
    const d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz);
    const d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
    if ((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)) continue;
    const ty = TA[o + 1] - ((x - ax) * TA[o + 9] + (z - az) * TA[o + 11]) / ny;
    if (ty <= y + 0.1 || ty > y + reach) continue;
    if (ty < best - 1e-4 || Math.abs(ty - best) <= 1e-4 && ny < 0) { best = ty; up = ny > 0; }   // (a tie: a ceiling wins, the safe answer)
  }
  return up ? best : null;
}
// Sphere against the world: calls onHit(nx, ny, nz, depth) per touching triangle; the callback moves c
export function sphereVsWorld(c, r, onHit) {
  trisInBox(c.x - r, c.x + r, c.z - r, c.z + r, triBuf);
  for (let i = 0; i < triBuf.length; i++) {
    const o = triBuf[i] * 12;
    const pd = (c.x - TA[o]) * TA[o + 9] + (c.y - TA[o + 1]) * TA[o + 10] + (c.z - TA[o + 2]) * TA[o + 11];
    if (pd > r || pd < -r) continue;
    closestOnTri(o, c.x, c.y, c.z);
    let nx = c.x - cp.x, ny = c.y - cp.y, nz = c.z - cp.z;
    const d2 = nx * nx + ny * ny + nz * nz;
    if (d2 >= r * r) continue;
    let d = Math.sqrt(d2);
    if (d < 1e-6) { nx = TA[o + 9]; ny = TA[o + 10]; nz = TA[o + 11]; d = 0; } else { nx /= d; ny /= d; nz /= d; }
    onHit(nx, ny, nz, r - d);
  }
}
