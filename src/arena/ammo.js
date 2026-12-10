// Ammo packs: TF2's medium ammo pack (models/arena/ammopack-medium.glb, converted from the user's ammopack_medium.dae by
// tools/props/dae2glb.py). They share the health packs' list (M.packs, with `ammo: true`), so they respawn, spin and
// reset the same way; arena.js gives the reserve back on touch (AMMO_PACK of the gun's full reserve, every gun but Link's bow).
import * as THREE from 'three';
import { loadGlb } from '../fighter/rig.js';
import { groundAt } from '../world/collision.js';

export const AMMO_PACK = 0.5;   // a pack refills half of a gun's full reserve (TF2's medium pack)
// Ammo packs are scarce, to push fights into melee: none for the first AMMO_FIRST frames of a match, and each one
// taken is back only after AMMO_BACK frames
export const AMMO_FIRST = 2700, AMMO_BACK = 2700;   // 45 s each
let src = null; const waiting = [];
function model(g) {
  if (src) { g.add(src.clone()); return; }
  waiting.push(g);
  if (waiting.length > 1) return;
  loadGlb('models/arena/ammopack-medium.glb', G => {
    src = G.scene; src.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
    for (const w of waiting.splice(0)) w.add(src.clone());
  }, () => console.info('ammopack-medium.glb not loaded'));
}
// M: the map ({ o, packs }); group: what the model joins (in the map's local space); x, y, z: the floor spot, map-local
export function ammoPack(M, group, x, y, z) {
  const m = new THREE.Group(); m.scale.setScalar(1.25); m.position.set(x, y, z); group.add(m); model(m);
  M.packs.push({ x: M.o.x + x, y: M.o.y + y, z: M.o.z + z, ammo: true, t: 0, m });
}
// After the map's collision is built: sit each ammo pack on the floor under its spot (within 3 m)
export function snapAmmo(M) {
  for (const p of M.packs) {
    if (!p.ammo) continue;
    const g = groundAt(p.x, p.z, p.y + 2, p.y - 3);
    if (g) { p.y = g.y; p.m.position.y = g.y - M.o.y; }
  }
}
// The visuals each frame (map frame functions): packs float and spin; ammo packs sit low, turning slowly
export const packY = (p, t) => p.ammo ? 0.05 + Math.sin(t * 2.4) * 0.05 : 0.9 + Math.sin(t * 2.4) * 0.12;
