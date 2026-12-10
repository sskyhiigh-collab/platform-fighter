// Test Range: a flat world map (world.js) for trying vehicles, power-ups, weapon pickups and movement.
// - North: every weapon pickup in a row, and every rune in the row behind; both come back 1 s after they're taken.
// - West: the garage, two bays for each vehicle. A bay gets a new vehicle only once its own has been destroyed (3 s
//   later), so there are never more than two of a kind; abandoned ones stay where they were left (ARENA.vehStay).
// - East: three ramps (1.5, 3 and 5 m) to jump on foot or in a vehicle.
// - South: steps up to a high platform (1, 2, 3.5, 5 m, then a floating one at 8 m) and the wall-run lane: two long
//   walls 7 m apart (wall-run one, kick across to the other) and a lone wall beside them.
import * as THREE from 'three';
import { scene } from '../core/renderer.js';
import { addMeshCollider, buildCollision } from '../world/collision.js';
import { RUNES, WEAPONS } from './world.js';

const O = new THREE.Vector3(0, 0, -1800), HALF = 100;
export const TESTRANGE = {
  id: 'testrange', name: 'Test Range', o: O, group: new THREE.Group(), spawns: [], pads: [], packs: [], killY: -30, half: HALF, built: false,
  world: true, runes: [], weapons: [], vehicles: [], npcNodes: [], npcLinks: [], props: [],
  vehRespawn: 180, vehStay: true,   // world.js: a destroyed vehicle's bay refills after 3 s; abandoned ones aren't taken home
  look: { bg: 0x9cc4e8, fog: 0xa8cbe8, near: 150, far: 600, camFar: 1200, sun: 0xffffff, sunI: 1.0, hemiSky: 0xdfeeff, hemiGround: 0x6a7060, hemiI: 0.85, fill: 0xa0b8e0, fillI: 0.3 },
};
const G = TESTRANGE.group; G.visible = false; G.position.copy(O);
const W3 = (x, y, z) => new THREE.Vector3(O.x + x, O.y + y, O.z + z);

function gridTex(c0, c1, n) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = c0; g.fillRect(0, 0, 256, 256); g.strokeStyle = c1; g.lineWidth = 3;
  for (let i = 0; i <= n; i++) { const p = i * 256 / n; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.moveTo(0, p); g.lineTo(256, p); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const lam = (c, map) => new THREE.MeshLambertMaterial({ color: c, map: map || null });
const floorTex = gridTex('#6c7480', '#8a929e', 4); floorTex.repeat.set(HALF / 2, HALF / 2);   // a line every 2 m
const M = { floor: lam(0xffffff, floorTex), wall: lam(0x8c8f9a), ramp: lam(0xd08a3a), step: lam(0x5a8ad0), run: lam(0x6fbf73), garage: lam(0x50545e), roof: lam(0x3c4048),
  bayA: new THREE.MeshBasicMaterial({ color: 0xffd23a }) };

function addCol(m) { G.add(m); G.updateMatrixWorld(true); addMeshCollider(m); }
// a box: centre x, z, bottom y0, size w (x) h (y) d (z)
function box(x, y0, z, w, h, d, mat, collide = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = true;
  if (collide) addCol(m); else G.add(m);
  return m;
}
// a wedge rising h over len along +z (turned ry), w wide
function wedge(x, z, len, w, h, ry, mat) {
  const g = new THREE.BufferGeometry(), hw = w / 2, hl = len / 2;
  const v = [[-hw, 0, -hl], [hw, 0, -hl], [hw, 0, hl], [-hw, 0, hl], [-hw, h, hl], [hw, h, hl]];
  const f = [[0, 2, 1], [0, 3, 2], [0, 1, 5], [0, 5, 4], [3, 4, 5], [3, 5, 2], [0, 4, 3], [1, 2, 5]];
  const p = []; for (const t of f) for (const i of t) p.push(...v[i]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); mat.side = THREE.DoubleSide; m.position.set(x, -0.02, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; addCol(m);
}

export function buildTestRange() {
  if (TESTRANGE.built) return TESTRANGE;
  TESTRANGE.built = true; scene.add(G);
  // the floor and a low wall round it
  box(0, -1, 0, HALF * 2, 1, HALF * 2, M.floor);
  for (const s of [-1, 1]) { box(0, 0, s * (HALF + 0.5), HALF * 2 + 2, 4, 1, M.wall); box(s * (HALF + 0.5), 0, 0, 1, 4, HALF * 2 + 2, M.wall); }
  // spawns: a ring round the middle
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; TESTRANGE.spawns.push(W3(Math.sin(a) * 16, 0, Math.cos(a) * 16)); }

  // north: the weapon pickups, then the runes (world.js draws their stands); back 1 s after they're taken
  const weps = Object.keys(WEAPONS), runes = Object.keys(RUNES);
  weps.forEach((id, i) => TESTRANGE.weapons.push({ id, at: W3((i - (weps.length - 1) / 2) * 6, 0, 40), respawn: 60 }));
  runes.forEach((id, i) => TESTRANGE.runes.push({ id, at: W3((i - (runes.length - 1) / 2) * 7, 0, 52), first: 0, respawn: 60 }));

  // west: the garage, open to the east, a bay every 9 m (two of each vehicle, facing out)
  const kinds = ['jeep', 'jeep', 'warthog', 'warthog', 'mongoose', 'mongoose'], z0 = -(kinds.length - 1) * 4.5;
  box(-78, 0, 0, 1, 6, kinds.length * 9 + 2, M.garage);                                               // back wall
  for (const s of [-1, 1]) box(-68, 0, s * (kinds.length * 4.5 + 0.5), 21, 6, 1, M.garage);           // side walls
  box(-68, 6, 0, 21, 0.4, kinds.length * 9 + 2, M.roof);                                              // roof
  kinds.forEach((id, i) => {
    const z = z0 + i * 9;
    if (i) box(-74, 0, z - 4.5, 7, 0.06, 0.2, M.bayA, false);                                          // the bay lines
    TESTRANGE.vehicles.push({ id, at: W3(-68, 0, z), yaw: Math.PI / 2 });
  });

  // east: ramps up toward the east wall
  wedge(40, -20, 8, 6, 1.5, Math.PI / 2, M.ramp); wedge(40, 0, 12, 7, 3, Math.PI / 2, M.ramp); wedge(40, 22, 18, 8, 5, Math.PI / 2, M.ramp);

  // south: steps to a high platform, then a floating one
  [[1, -20], [2, -12], [3.5, -4], [5, 4]].forEach(([h, x]) => box(x, 0, -40, 7, h, 7, M.step));
  box(14, 8, -40, 7, 0.6, 7, M.step);
  // the wall-run lane: two parallel walls 7 m apart, 40 m long, 8 m tall, and a lone wall beside them
  box(-40, 0, -45, 40, 8, 1, M.run); box(-40, 0, -52, 40, 8, 1, M.run);
  box(-40, 0, -66, 40, 6, 1, M.run);

  buildCollision();
  return TESTRANGE;
}
