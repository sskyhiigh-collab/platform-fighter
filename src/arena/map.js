// Arena mode map: "Foundry", an arena-shooter battleground. It's built once at load, far from the platform stage
// (ARENA.o), into the same collision world, and only shown while arena mode is on.
// Layout (local metres, floor at y 0, walls at +-32): a raised centre plateau with ramps north and south and a launch
// pad on top; four corner towers reached by jump pads; catwalks along the east and west walls (launch pads beside the
// plateau throw you up onto them); two floating mid platforms; cover pillars; health packs on the high ground.
import { whispyReset } from './whispy.js';
import { randallReset } from './randall.js';
import * as THREE from 'three';
import { scene } from '../core/renderer.js';
import { addMeshCollider, buildCollision } from '../world/collision.js';
import { MESA, buildMesa, mesaFrame } from './mesa.js';
import { MELEE_MAPS } from './melee-maps.js';
import { CORNERIA, buildCorneria } from './corneria.js';
import { TESTRANGE, buildTestRange } from './testrange.js';
import { ammoPack, packY, snapAmmo } from './ammo.js';

const O = new THREE.Vector3(600, 0, 600);
// ARENA: the map in play (its fields are swapped by useMap); Foundry is built here, Red Mesa (mesa.js) on first use
export const ARENA = { id: 'foundry', name: 'Foundry', o: O, group: new THREE.Group(), spawns: [], pads: [], packs: [], killY: -20, half: 32 };
const G = ARENA.group; G.visible = false; G.position.copy(O); scene.add(G);

// Floor texture: a dark tile grid with a lighter seam
function gridTex(c0, c1, n) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const x = cv.getContext('2d'); x.fillStyle = c0; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = c1; x.lineWidth = 3; x.strokeRect(1.5, 1.5, 125, 125);
  x.globalAlpha = 0.35; x.lineWidth = 1; x.beginPath(); x.moveTo(64, 0); x.lineTo(64, 128); x.moveTo(0, 64); x.lineTo(128, 64); x.stroke();
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(n, n); t.anisotropy = 4;
  return t;
}
const lam = (c, map) => new THREE.MeshLambertMaterial({ color: c, map: map || null });
const M = {
  floor: lam(0xffffff, gridTex('#3a3f4c', '#596173', 16)),
  wall: lam(0x4a4f5e), wallDark: lam(0x353946), block: lam(0x6b7183), tower: lam(0x585e70), top: lam(0x7d8496),
  trimA: new THREE.MeshBasicMaterial({ color: 0xff7a1a }), trimB: new THREE.MeshBasicMaterial({ color: 0x3fd8ff }),
};
// A solid box: centre x, z; bottom y0; size w (x), h (y), d (z). Collides unless told not to.
function box(x, y0, z, w, h, d, mat, collide = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = true; m.userData.col = collide; G.add(m);
  if (collide) { G.updateMatrixWorld(true); addMeshCollider(m); }
  return m;
}
// A glowing edge strip (no collision) along the top of something
const trim = (x, y, z, w, d, mat = M.trimB) => box(x, y, z, w, 0.08, d, mat, false);
// A ramp from (x, 0, z0) up to (x, h, z1), w wide
function ramp(x, z0, z1, h, w) {
  const len = Math.hypot(z1 - z0, h), t = 0.5, m = new THREE.Mesh(new THREE.BoxGeometry(w, t, len), M.top);
  const th = Math.atan2(-h, z1 - z0), s = Math.cos(th) < 0 ? -1 : 1, ny = Math.cos(th) * s, nz = Math.sin(th) * s;   // the up-facing side's normal
  m.rotation.x = th; m.position.set(x, h / 2 - ny * t / 2, (z0 + z1) / 2 - nz * t / 2);
  m.castShadow = m.receiveShadow = true; m.userData.col = true; G.add(m); G.updateMatrixWorld(true); addMeshCollider(m);
}
const W = ARENA.half;
// floor and outer walls (tall: hard launches into them are wall-splat kills)
box(0, -1, 0, W * 2 + 4, 1, W * 2 + 4, M.floor);
for (const s of [-1, 1]) {
  box(0, 0, s * (W + 1), W * 2 + 4, 16, 2, M.wall); box(s * (W + 1), 0, 0, 2, 16, W * 2 + 4, M.wall);
  trim(0, 0.02, s * (W - 0.05), W * 2, 0.1, M.trimA); trim(s * (W - 0.05), 0.02, 0, 0.1, W * 2, M.trimA);
  // wall panels for scale
  for (let i = -3; i <= 3; i++) { box(i * 9, 0, s * (W - 0.2), 6, 9, 0.4, M.wallDark, false); box(s * (W - 0.2), 0, i * 9, 0.4, 9, 6, M.wallDark, false); }
}
// centre plateau (top y 3) with ramps north and south
box(0, 0, 0, 12, 3, 12, M.block); trim(0, 3, 6, 12, 0.12); trim(0, 3, -6, 12, 0.12); trim(6, 3, 0, 0.12, 12); trim(-6, 3, 0, 0.12, 12);
ramp(0, 14, 6, 3, 5); ramp(0, -14, -6, 3, 5);
// corner towers (top y 6)
for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
  box(sx * 24, 0, sz * 24, 9, 6, 9, M.tower);
  trim(sx * 24, 6, sz * 19.5, 9, 0.12, M.trimA); trim(sx * 19.5, 6, sz * 24, 0.12, 9, M.trimA);
}
// catwalks along the east and west walls (y 6), joining the towers
for (const s of [-1, 1]) { box(s * 29.5, 5.5, 0, 5, 0.5, 39, M.top); trim(s * 27, 6, 0, 0.12, 39); }
// floating mid platforms north and south (top y 3.6)
for (const s of [-1, 1]) { box(0, 3, s * 24, 10, 0.6, 4, M.top); trim(0, 3.6, s * 22, 10, 0.12); }
// cover pillars
for (const s of [-1, 1]) { box(s * 16, 0, s * 8, 2.5, 6, 2.5, M.block); box(s * 8, 0, 20, 2, 5, 2, M.block); box(s * 8, 0, -20, 2, 5, 2, M.block); }
buildCollision();

// Jump pads: stepping on one throws you to `to` (local), apexing `arc` metres above the higher end
const padGeo = new THREE.CylinderGeometry(1.2, 1.35, 0.16, 20), padMat = new THREE.MeshBasicMaterial({ color: 0x3fd8ff });
const beamMat = new THREE.MeshBasicMaterial({ color: 0x3fd8ff, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
function pad(x, y, z, to, arc) {
  const m = new THREE.Mesh(padGeo, padMat); m.position.set(x, y + 0.08, z); G.add(m);
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 3, 20, 1, true), beamMat); b.position.set(x, y + 1.5, z); G.add(b);
  ARENA.pads.push({ x: O.x + x, y: O.y + y, z: O.z + z, to: new THREE.Vector3(O.x + to[0], O.y + to[1], O.z + to[2]), arc, beam: b });
}
for (const sx of [-1, 1]) for (const sz of [-1, 1]) pad(sx * 16, 0, sz * 16, [sx * 23.5, 6, sz * 23.5], 2.5);   // up onto the towers
for (const s of [-1, 1]) pad(s * 10.5, 0, 0, [s * 29.5, 6, 0], 3);                                           // up onto the catwalks
pad(0, 3, 0, [0, 3, 0], 10);                                                                                // the plateau: straight up, high

// Health packs: +50 health, back 15 s after being taken
const crossMat = new THREE.MeshBasicMaterial({ color: 0x5fdc7a });
function pack(x, y, z, heal) {
  const m = new THREE.Group(); m.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.22), crossMat), new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.22), crossMat));
  m.position.set(x, y + 0.9, z); G.add(m);
  ARENA.packs.push({ x: O.x + x, y: O.y + y, z: O.z + z, heal, t: 0, m });
}
for (const s of [-1, 1]) { pack(s * 29.5, 6, 0, 50); pack(0, 3.6, s * 24, 50); ammoPack(ARENA, G, s * 20, 0, s * 6); }
snapAmmo(ARENA);

// Spawn points (world): tower tops, the ground east and west, the north and south ends
for (const [x, y, z] of [[-24, 6, -24], [24, 6, 24], [24, 6, -24], [-24, 6, 24], [-24, 0, 0], [24, 0, 0], [0, 0, -29], [0, 0, 29]]) ARENA.spawns.push(new THREE.Vector3(O.x + x, O.y + y, O.z + z));

// Per-frame visuals: spin the packs, pulse the pad beams
function foundryFrame(t) {
  for (const p of ARENA.packs) { p.m.visible = p.t <= 0; p.m.rotation.y = t * (p.ammo ? 0.9 : 1.8); p.m.position.y = p.y - O.y + packY(p, t); }
  for (const p of ARENA.pads) p.beam.material.opacity = 0.14 + 0.08 * Math.sin(t * 5);
}

// ---------- Maps ----------
const FOUNDRY = { ...ARENA, frame: foundryFrame };
export const TEST_MAPS = new Set(['foundry', 'mesa', 'testrange', 'corneria', 'fortress']);   // test maps: the stage select's lower row; never in lobby votes
export const MAPS = { foundry: FOUNDRY, mesa: MESA, ...MELEE_MAPS, corneria: CORNERIA, testrange: TESTRANGE };   // the Melee-themed maps: melee-maps.js; Star Fox Assault's: corneria.js
export function useMap(id) {
  const M = id === 'mesa' ? buildMesa() : id === 'corneria' ? buildCorneria() : id === 'testrange' ? buildTestRange() : MELEE_MAPS[id] ? MELEE_MAPS[id].build() : FOUNDRY;
  for (const m of Object.values(MAPS)) m.group.visible = false;
  for (const k of Object.keys(ARENA)) delete ARENA[k];
  Object.assign(ARENA, M);
  if (ARENA.whispy) whispyReset(ARENA.whispy);   // (each match starts him over)
  if (ARENA.randall) randallReset(ARENA.randall);
  return ARENA;
}
// The stage's song for a match, from r (0-1; online the host's, so every machine plays the same one): Melee's rule
// (Ground_801C28CC, behaviour 6) takes the alternate when chance > a roll of 0-99
export function pickMusic(M, r) { const m = M.music; return !m ? null : m.alt && Math.floor(r * 100) < m.chance ? m.alt : m.main; }
export function arenaMapFrame(t, cam) { if (ARENA.id === 'mesa') mesaFrame(t, cam); else if (ARENA.frame) ARENA.frame(t); }
