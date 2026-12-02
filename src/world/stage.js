// Stage: a floating Battlefield-style arena (main platform + soft platforms) and the blastzones
import * as THREE from 'three';
import { scene } from '../core/renderer.js';
import { rnd } from '../core/util.js';
import { addMeshCollider, addPlatform, buildCollision } from './collision.js';
import { S } from '../state.js';
import { outside2D } from './stage2d.js';

// ---------- Main platform: an octagonal slab with a tapered rock underside ----------
export const STAGE_R = 14;           // radius of the walkable top (y = 0)
const flat = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
export const STAGE_G = new THREE.Group(); scene.add(STAGE_G);   // everything shown here (hidden in arena mode)
function solid(geo, mat, y, collide) {
  const m = new THREE.Mesh(geo, mat);
  m.position.y = y; m.rotation.y = Math.PI / 8; m.receiveShadow = true; m.castShadow = true;
  STAGE_G.add(m); if (collide) addMeshCollider(m); return m;
}
solid(new THREE.CylinderGeometry(STAGE_R, STAGE_R, 1.2, 8), [flat(0x6c7385), flat(0x9aa2b1), flat(0x6c7385)], -0.6, true);
{ // rock underside, jittered so it reads as stone
  const g = new THREE.CylinderGeometry(STAGE_R - 0.3, 2.5, 8, 8, 4).toNonIndexed();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 3.9) { const k = 1 + (Math.sin(p.getX(i) * 1.7 + p.getY(i) * 2.3) * 0.08); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  g.computeVertexNormals();
  solid(g, flat(0x4e4a5c), -5.2, true);
}
// Top trim: a lighter inlay and a glowing edge line so the ledge reads clearly
solid(new THREE.CylinderGeometry(STAGE_R * 0.62, STAGE_R * 0.62, 0.02, 8), flat(0xb3bac7), 0.01, false);
solid(new THREE.CylinderGeometry(STAGE_R + 0.03, STAGE_R + 0.03, 0.12, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x8fe3ff }), -0.06, false);

// ---------- Soft platforms: three low ones around the centre and one high in the middle ----------
// Pass through from below; crouch on one to drop through.
const PW = 5.5, PD = 3, PT = 0.35, LOW = 3.2, HIGH = 6.4, RING = 7.5;
const platMat = flat(0xb7c0cf), platEdge = new THREE.MeshBasicMaterial({ color: 0x8fe3ff });
function softPlat(x, y, z, rot) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot;
  const slab = new THREE.Mesh(new THREE.BoxGeometry(PW, PT, PD), platMat); slab.position.y = -PT / 2; slab.castShadow = slab.receiveShadow = true;
  const edge = new THREE.Mesh(new THREE.BoxGeometry(PW + 0.06, 0.05, PD + 0.06), platEdge); edge.position.y = -0.14;
  g.add(slab, edge); STAGE_G.add(g);
  addPlatform(x, y, z, PW / 2, PD / 2, rot);
}
for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + Math.PI; softPlat(Math.sin(a) * RING, LOW, Math.cos(a) * RING, a); }
softPlat(0, HIGH, 0, 0);
buildCollision();

export const SPAWN = new THREE.Vector3(0, 0, 5);
export const SPAWNS = [[0, 6], [0, -6], [6, 0], [-6, 0]];   // online: each slot's corner (x, z); respawns come in halfway to the middle

// ---------- Blastzones: leave this cylinder (sides, top or bottom) and you're K.O.'d ----------
export const BLAST = { r: 34, top: 30, bottom: -20 };
export const outsideBlast = p => S.d2 ? outside2D(p) : p.y < BLAST.bottom || p.y > BLAST.top || Math.hypot(p.x, p.z) > BLAST.r;
// Debug view (H, with the hitboxes): the blastzone outline
export const blastMesh = new THREE.Mesh(new THREE.CylinderGeometry(BLAST.r, BLAST.r, BLAST.top - BLAST.bottom, 32, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xff5a4a, wireframe: true, transparent: true, opacity: 0.25, depthWrite: false }));
blastMesh.position.y = (BLAST.top + BLAST.bottom) / 2; blastMesh.visible = false; scene.add(blastMesh);

// ---------- Backdrop: distant floating rocks below the horizon ----------
const rockMat = flat(0x3d3a4d);
for (let i = 0; i < 22; i++) {
  const a = rnd() * Math.PI * 2, d = 55 + rnd() * 60;
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5 + rnd() * 4, 0), rockMat);
  m.position.set(Math.sin(a) * d, -14 + rnd() * 22, Math.cos(a) * d); m.scale.y = 0.6 + rnd() * 0.6;
  m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); STAGE_G.add(m);
}
