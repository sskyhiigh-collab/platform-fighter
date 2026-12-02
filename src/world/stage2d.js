// 2D mode's stage: a Battlefield-style stage on the plane z = Z2, where every fighter, the dummy and the camera stay.
// It's built once at load, far from the 3D stage, into the same collision world, and only shown in 2D mode.
// Sizes are Melee's Battlefield converted with MU (0.115 m per Melee unit), the same conversion the fighters' movement
// and knockback use, so jumps, recoveries and K.O. percents line up the way they do in Melee:
//   main stage edges +-68.4 -> +-7.87 m; side platforms x 20..57.6 at y 27.2 -> 2.3..6.62 m at 3.13 m;
//   top platform +-18.8 at 54.4 -> +-2.16 m at 6.26 m; blastzones +-224, top 200, bottom -108.8 -> +-25.76, 23, -12.5 m.
import * as THREE from 'three';
import { scene } from '../core/renderer.js';
import { rnd } from '../core/util.js';
import { addMeshCollider, addPlatform, buildCollision } from './collision.js';

export const Z2 = -600;                       // the plane everything lives on in 2D
export const D2 = { edge: 7.87, blastX: 25.76, top: 23, bottom: -12.5 };
export const SPAWN2 = new THREE.Vector3(-3, 0, Z2);
export const SPAWNS2 = [-4.5, 4.5, -1.5, 1.5];   // online: each slot's x (respawns come in halfway to the middle)
export const outside2D = p => p.y < D2.bottom || p.y > D2.top || Math.abs(p.x) > D2.blastX;
export const STAGE2_G = new THREE.Group(); STAGE2_G.visible = false; scene.add(STAGE2_G);

const flat = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
const DEPTH = 6, E = D2.edge;
// A 2D outline extruded along z (centred on the plane)
function prism(pts, mats, depth, y = 0, collide = true) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  const m = new THREE.Mesh(g, mats); m.position.set(0, y, Z2); m.castShadow = m.receiveShadow = true;
  STAGE2_G.add(m); if (collide) addMeshCollider(m);
  return m;
}
// Main stage: straight sides under the ledges for 1.2 m, then a rock underside tapering in
prism([[-E, 0], [-E, -1.2], [-3.4, -5.6], [3.4, -5.6], [E, -1.2], [E, 0]], [flat(0x4e4a5c), flat(0x9aa2b1)], DEPTH);
const glow = new THREE.MeshBasicMaterial({ color: 0x8fe3ff });
{ const t = new THREE.Mesh(new THREE.BoxGeometry(2 * E + 0.04, 0.1, 0.06), glow); t.position.set(0, -0.06, Z2 + DEPTH / 2 + 0.02); STAGE2_G.add(t); }
// Soft platforms: stand on them from above, jump up through them, hold down to drop through
const PT = 0.3, PD = 2.4;
function soft(x0, x1, y) {
  const w = x1 - x0, x = (x0 + x1) / 2;
  const slab = new THREE.Mesh(new THREE.BoxGeometry(w, PT, PD), flat(0xb7c0cf)); slab.position.set(x, y - PT / 2, Z2); slab.castShadow = slab.receiveShadow = true;
  const edge = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.05, 0.04), glow); edge.position.set(x, y - 0.12, Z2 + PD / 2 + 0.02);
  STAGE2_G.add(slab, edge);
  addPlatform(x, y, Z2, w / 2, PD / 2, 0);
}
soft(-6.62, -2.3, 3.13); soft(2.3, 6.62, 3.13); soft(-2.16, 2.16, 6.26);
buildCollision();

// Backdrop: floating rocks well behind the plane
const rockMat = flat(0x3d3a4d);
for (let i = 0; i < 18; i++) {
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(2 + rnd() * 5, 0), rockMat);
  m.position.set((rnd() - 0.5) * 180, -22 + rnd() * 30, Z2 - 60 - rnd() * 80); m.scale.y = 0.6 + rnd() * 0.6;
  m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); STAGE2_G.add(m);
}
// Debug view (H): the blastzone rectangle
export const blast2Mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * D2.blastX, D2.top - D2.bottom),
  new THREE.MeshBasicMaterial({ color: 0xff5a4a, wireframe: true, transparent: true, opacity: 0.35, depthWrite: false }));
blast2Mesh.position.set(0, (D2.top + D2.bottom) / 2, Z2); blast2Mesh.visible = false; scene.add(blast2Mesh);
