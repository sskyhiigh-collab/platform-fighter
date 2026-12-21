// Fighter stand-in body (Feebling) built from primitives, plus mesh helpers
import * as THREE from 'three';
import { scene } from '../core/renderer.js';

// --- Model: a plain low-poly mannequin (tapered chest, belt, gloves, boots); the joints are what the moves and hitboxes use ---
export const lam = c => new THREE.MeshLambertMaterial({ color: c });   // Lambert is per-vertex lit in r128, so low-poly geometry already reads faceted
export const M_CREAM = lam(0xf6e6c8), M_LEAF = lam(0x6fbf4a), M_BLUSH = lam(0xff9e8a);
const M_GEAR = lam(0x2b2f38), M_FACE = lam(0x15171c);   // gloves, boots, belt; eye slits
export function part(geo, mat, parent, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; }
export function joint(parent, x, y, z, order) { const g = new THREE.Group(); g.position.set(x, y, z); if (order) g.rotation.order = order; parent.add(g); return g; }
const cyl = (r0, r1, h) => new THREE.CylinderGeometry(r0, r1, h, 6);
export const ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
// The shield bubble, as Smash draws it: a smooth glowing sphere in the player's colour, nearly clear in the middle and
// bright at its edge (a fresnel rim going white at the very edge), with a slow shimmer drifting over it. Alpha
// blended, not additive: added light vanished against bright skies (the Test Range). Uniforms: col (fighter.js: the player's colour), t (seconds), hp (0-1,
// the shield left: a weaker shield is a little dimmer and flickers faster), a (overall strength).
const SHIELD_GEO = new THREE.SphereGeometry(0.85, 48, 32);
export function shieldMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { col: { value: new THREE.Color(0x8fe3ff) }, t: { value: 0 }, hp: { value: 1 }, a: { value: 1 } },
    vertexShader: `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); vP = position;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 col; uniform float t; uniform float hp; uniform float a;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float rim = pow(f, 2.6), edge = pow(f, 7.0);
        vec3 p = normalize(vP);
        float sh = 0.5 + 0.5 * sin(p.x * 5.0 + p.y * 3.0 + t * (1.6 + (1.0 - hp) * 4.0)) * sin(p.z * 4.0 - p.y * 5.0 - t * 1.3);
        float s = a * (0.75 + 0.25 * hp);
        vec3 c = mix(col * (1.15 + 0.25 * sh), vec3(1.0), clamp(edge * 1.2 + 0.15 * sh * rim, 0.0, 1.0));
        float al = (0.16 + 0.07 * sh) + rim * 0.62 + edge * 0.3;
        gl_FragColor = vec4(c, clamp(al * s, 0.0, 0.95));
      }`,
    transparent: true, depthWrite: false, side: THREE.FrontSide,
  });
}
// Each simulated fighter gets its own copy of the body (its root, joints, shield and field shells, tint materials).
// The fighter code works on the bound one: fighter/context.js calls bindBody() to switch.
export const FIELD_UD = {};   // shared userData of every Static Field shell (fox.js tags its tick here)
export let fRoot, J, fEyes, shieldMesh, fieldMesh, SWORD_MESHES, M_SKIN, M_DARK, BODY;
export function bindBody(b) { BODY = b; ({ fRoot, J, fEyes, shieldMesh, fieldMesh, SWORD_MESHES, M_SKIN, M_DARK } = b); }
export function makeBody() {
  const M_SKIN = lam(0xff8a1f), M_DARK = lam(0xd2611a);   // tinted per fighter
    const fRoot = new THREE.Group(); fRoot.visible = false; scene.add(fRoot);
  const J = {};
  J.hips = joint(fRoot, 0, 0.62, 0, 'YXZ');
  part(cyl(0.15, 0.13, 0.16), M_DARK, J.hips, 0, 0.0, 0).scale.set(1, 1, 0.7);               // pelvis
  part(cyl(0.155, 0.155, 0.045), M_GEAR, J.hips, 0, 0.08, 0).scale.set(1, 1, 0.72);         // belt
  J.torso = joint(J.hips, 0, 0.04, 0, 'YXZ');
  part(cyl(0.13, 0.135, 0.16), M_SKIN, J.torso, 0, 0.12, 0).scale.set(1, 1, 0.68);          // waist
  part(cyl(0.23, 0.14, 0.24), M_SKIN, J.torso, 0, 0.32, 0).scale.set(1, 1, 0.62);           // chest, wide at the shoulders
  part(cyl(0.05, 0.06, 0.1), M_SKIN, J.torso, 0, 0.48, 0);                                    // neck
  J.head = joint(J.torso, 0, 0.52, 0, 'YXZ');
  part(ico(0.13, 1), M_SKIN, J.head, 0, 0.12, 0).scale.set(0.95, 1.18, 1.02);
  const fEyes = [];
  for (const side of [-1, 1]) {
    const e = joint(J.head, side * 0.045, 0.15, 0.115);
    part(new THREE.BoxGeometry(0.05, 0.018, 0.02), M_FACE, e, 0, 0, 0).rotation.z = side * -0.12;
    fEyes.push(e);
  }
  for (const [side, k] of [[1, 'L'], [-1, 'R']]) {          // the character's left is +X when facing +Z
    const sh = J['sh' + k] = joint(J.torso, side * 0.31, 0.4, 0, 'ZXY');
    part(ico(0.075, 0), M_SKIN, sh, 0, -0.01, 0).scale.set(1, 0.85, 0.9);                   // shoulder
    part(cyl(0.055, 0.047, 0.22), M_SKIN, sh, 0, -0.1, 0);
    const el = J['el' + k] = joint(sh, 0, -0.21, 0);
    part(cyl(0.047, 0.04, 0.18), M_SKIN, el, 0, -0.09, 0);
    J['fist' + k] = joint(el, 0, -0.2, 0);
    part(new THREE.BoxGeometry(0.085, 0.1, 0.09), M_GEAR, J['fist' + k], 0, -0.01, 0);       // glove
    const hp = J['hip' + k] = joint(J.hips, side * 0.13, -0.02, 0, 'ZXY');
    part(cyl(0.075, 0.06, 0.25), M_DARK, hp, 0, -0.12, 0);
    const kn = J['kn' + k] = joint(hp, 0, -0.24, 0);
    part(cyl(0.058, 0.048, 0.25), M_DARK, kn, 0, -0.12, 0);
    J['foot' + k] = joint(kn, 0, -0.3, 0);
    part(new THREE.BoxGeometry(0.11, 0.11, 0.14), M_GEAR, J['foot' + k], 0, 0.04, 0);        // boot shaft
    part(new THREE.BoxGeometry(0.12, 0.06, 0.24), M_GEAR, J['foot' + k], 0, -0.01, 0.05);
  }
  const shieldMesh = new THREE.Mesh(SHIELD_GEO, shieldMaterial());
  shieldMesh.position.y = 0.85; shieldMesh.visible = false; shieldMesh.renderOrder = 5; fRoot.add(shieldMesh);

  // Static Field shell
  const fieldMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 0), new THREE.MeshBasicMaterial({ color: 0x8fe3ff, transparent: true, opacity: 0.45, depthWrite: false }));
  fieldMesh.position.y = 0.8; fieldMesh.visible = false; fieldMesh.userData = FIELD_UD; fRoot.add(fieldMesh);

  // --- Marth's sword: a stand-in blade in the right hand until his model (and its sword) load. tipR is the tip, so hitboxes run along fistR -> tipR ---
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
