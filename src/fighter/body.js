// Fighter stand-in body (Feebling) built from primitives, plus mesh helpers
import * as THREE from 'three';
import { scene } from '../core/renderer.js';
import { eyeGeo, eyeMat, glintGeo, glintMat } from '../core/materials.js';

// --- Model: round orange body, cream belly, stubby limbs, a sprout on top ---
export const lam = c => new THREE.MeshLambertMaterial({ color: c });   // Lambert is per-vertex lit in r128, so low-poly geometry already reads faceted
export const M_CREAM = lam(0xf6e6c8), M_LEAF = lam(0x6fbf4a), M_BLUSH = lam(0xff9e8a);
export function part(geo, mat, parent, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; }
export function joint(parent, x, y, z, order) { const g = new THREE.Group(); g.position.set(x, y, z); if (order) g.rotation.order = order; parent.add(g); return g; }
const cyl = (r0, r1, h) => new THREE.CylinderGeometry(r0, r1, h, 6);
export const ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
// Each simulated fighter gets its own copy of the body (its root, joints, shield and field shells, tint materials).
// The fighter code works on the bound one: fighter/context.js calls bindBody() to switch.
export const FIELD_UD = {};   // shared userData of every Static Field shell (spark.js tags its tick here)
export let fRoot, J, fEyes, shieldMesh, fieldMesh, SWORD_MESHES, M_SKIN, M_DARK, BODY;
export function bindBody(b) { BODY = b; ({ fRoot, J, fEyes, shieldMesh, fieldMesh, SWORD_MESHES, M_SKIN, M_DARK } = b); }
export function makeBody() {
  const M_SKIN = lam(0xff8a1f), M_DARK = lam(0xd2611a);   // tinted per fighter
    const fRoot = new THREE.Group(); fRoot.visible = false; scene.add(fRoot);
  const J = {};
  J.hips = joint(fRoot, 0, 0.62, 0, 'YXZ');
  part(ico(0.17), M_DARK, J.hips, 0, 0.02, 0).scale.set(1.15, 0.8, 0.95);
  J.torso = joint(J.hips, 0, 0.04, 0, 'YXZ');
  part(ico(0.3), M_SKIN, J.torso, 0, 0.26, 0).scale.set(1.1, 1.05, 0.95);
  part(ico(0.2), M_CREAM, J.torso, 0, 0.22, 0.13).scale.set(1, 1.1, 0.6);
  J.head = joint(J.torso, 0, 0.52, 0, 'YXZ');
  part(ico(0.27), M_SKIN, J.head, 0, 0.2, 0);
  const fEyes = [];
  for (const side of [-1, 1]) {
    const e = joint(J.head, side * 0.1, 0.25, 0.22);
    part(eyeGeo, eyeMat, e, 0, 0, 0).scale.set(0.75, 0.9, 0.6);
    part(glintGeo, glintMat, e, 0.025, 0.03, 0.05);
    fEyes.push(e);
    part(ico(0.045, 0), M_BLUSH, J.head, side * 0.17, 0.13, 0.19).scale.set(1, 0.6, 0.5);
  }
  part(cyl(0.015, 0.02, 0.14), M_LEAF, J.head, 0, 0.52, 0);
  for (const side of [-1, 1]) { const l = part(ico(0.07, 0), M_LEAF, J.head, side * 0.06, 0.58, 0); l.scale.set(1, 0.35, 0.6); l.rotation.z = side * 0.5; }
  for (const [side, k] of [[1, 'L'], [-1, 'R']]) {          // the character's left is +X when facing +Z
    const sh = J['sh' + k] = joint(J.torso, side * 0.31, 0.4, 0, 'ZXY');
    part(cyl(0.065, 0.06, 0.22), M_SKIN, sh, 0, -0.1, 0);
    const el = J['el' + k] = joint(sh, 0, -0.21, 0);
    part(cyl(0.06, 0.055, 0.18), M_SKIN, el, 0, -0.09, 0);
    J['fist' + k] = joint(el, 0, -0.2, 0);
    part(ico(0.085), M_CREAM, J['fist' + k], 0, 0, 0);
    const hp = J['hip' + k] = joint(J.hips, side * 0.13, -0.02, 0, 'ZXY');
    part(cyl(0.08, 0.07, 0.24), M_DARK, hp, 0, -0.12, 0);
    const kn = J['kn' + k] = joint(hp, 0, -0.24, 0);
    part(cyl(0.07, 0.065, 0.28), M_DARK, kn, 0, -0.14, 0);
    J['foot' + k] = joint(kn, 0, -0.3, 0);
    part(new THREE.BoxGeometry(0.15, 0.08, 0.24), M_CREAM, J['foot' + k], 0, 0, 0.05);
  }
  const shieldMesh = new THREE.Mesh(ico(0.85, 2), new THREE.MeshBasicMaterial({ color: 0x8fe3ff, transparent: true, opacity: 0.32, depthWrite: false }));
  shieldMesh.position.y = 0.85; shieldMesh.visible = false; fRoot.add(shieldMesh);

  // Static Field shell
  const fieldMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 0), new THREE.MeshBasicMaterial({ color: 0x8fe3ff, transparent: true, opacity: 0.45, depthWrite: false }));
  fieldMesh.position.y = 0.8; fieldMesh.visible = false; fieldMesh.userData = FIELD_UD; fRoot.add(fieldMesh);

  // --- The Baron's sword: a stand-in blade in the right hand until his model (and its sword) load. tipR is the tip, so hitboxes run along fistR -> tipR ---
  const SWORD_MESHES = [];
  {
    const steel = new THREE.MeshLambertMaterial({ color: 0xdfe6f2, emissive: 0x1a2030 }), gold = lam(0xd9a72a), wrapM = lam(0x2a2140);
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.visible = false; J.fistR.add(m); SWORD_MESHES.push(m); return m; };
    add(new THREE.BoxGeometry(0.045, 0.82, 0.014), steel, 0, -0.55, 0.06).rotation.x = 0.1;
    add(new THREE.BoxGeometry(0.2, 0.035, 0.05), gold, 0, -0.13, 0.015);
    add(new THREE.CylinderGeometry(0.022, 0.022, 0.14, 6), wrapM, 0, -0.04, 0);
    J.tipR = new THREE.Object3D(); J.tipR.position.set(0, -0.97, 0.1); J.fistR.add(J.tipR);
  }
  return { fRoot, J, fEyes, shieldMesh, fieldMesh, SWORD_MESHES, M_SKIN, M_DARK };
}
bindBody(makeBody());
