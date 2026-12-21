// Brawl fighters' cloth (Ike's cape, bandana, belt flaps and shin plates): Brawl simulates them with a Havok ragdoll
// (Fit<Name>MotionEtc.pac; data: brawl-cloth-data.js, tools/brawl-rip/hkcloth.py). Ported as a chain of links, each a
// rigid capsule hanging from its parent at the constraint's pivot:
//   - the anchors (Havok's keyframed bodies) follow the clip; the links' own clip keys are ignored, as in Brawl
//   - each link's tail point is integrated (Verlet) under gravity, then
//   - pushed out of the keyframed bodies' capsules and the head's sphere (the ragdoll's colliders), then
//   - held by the ragdoll constraint's limits: its x (twist axis) within `cone` of the rest x (transformB's x in the
//     parent's frame), and its angle off the plane normal to the rest y within [pmin, pmax]; twist locked (0..0)
//   - the bone turns from its rest by the shortest arc to the new direction (no twist).
// Not in the file: the world's gravity and step (Brawl's code sets them). Gravity is Earth's at Brawl's scale (Ike's
// head at 19 units for about 1.8 m), the joints' friction (maxFrictionTorque 5) a damping of the swing.
import * as THREE from 'three';
import { S } from '../state.js';
import { FT } from './state.js';
import { isQuiet } from '../core/particles.js';
import { BRAWL_CLOTH } from './brawl-cloth-data.js';

const GRAV = 9.8 / (1.8 / 19) / 3600;   // units a frame squared
const KEEP = 0.9;                        // velocity kept a frame (joint friction and angular damping)
const _m = new THREE.Matrix4(), _mi = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const head = new THREE.Vector3(), rest = new THREE.Vector3(), pn = new THREE.Vector3(), dir = new THREE.Vector3(), v = new THREE.Vector3();
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), dl = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);

function build(G, D) {
  const bone = n => G.model.getObjectByName('joint_' + String(n).padStart(2, '0'));
  G.model.updateMatrixWorld(true);
  const L = [];
  for (const d of D.links) {
    const B = bone(d.bone); if (!B || !B.parent) continue;
    // rest turn in the parent's frame, from transformB's columns (x the twist axis, y the planes' reference)
    const x = new THREE.Vector3(...d.axis).normalize(), y = new THREE.Vector3(...d.plane).normalize(), z = new THREE.Vector3().crossVectors(x, y).normalize();
    y.crossVectors(z, x).normalize();
    const restQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    L.push({ d, B, restQ, axis: x, plane: y, pos: B.position.clone(), solved: B.quaternion.clone(), q: new THREE.Vector3(), qp: new THREE.Vector3(), init: false });
  }
  const C = D.colliders.map(d => ({ d, B: bone(d.bone), A: new THREE.Vector3(), Bp: new THREE.Vector3(), r: 0 })).filter(o => o.B);
  return { L, C, t: -1, hp: new THREE.Vector3(), has: false };
}

// closest point to p on the segment a-b
const closest = (p, a0, b0, out) => { c.subVectors(b0, a0); const l2 = c.lengthSq(); const t = l2 ? Math.max(0, Math.min(1, _p.subVectors(p, a0).dot(c) / l2)) : 0; return out.copy(a0).addScaledVector(c, t); };

function step(Y) {
  for (const o of Y.C) {   // the colliders where the clip has put them
    o.B.updateWorldMatrix(true, false);
    const u = _s.setFromMatrixScale(o.B.matrixWorld).x || 1;
    o.A.set(...o.d.a).applyMatrix4(o.B.matrixWorld); o.Bp.set(...o.d.b).applyMatrix4(o.B.matrixWorld); o.r = o.d.r * u;
  }
  for (const n of Y.L) {
    const P = n.B.parent; P.updateWorldMatrix(true, false);
    _m.copy(P.matrixWorld); const u = _s.setFromMatrixScale(_m).x || 1, len = n.d.len * u;
    head.copy(n.pos).applyMatrix4(_m);
    _q.setFromRotationMatrix(_mi.extractRotation(_m));
    rest.copy(n.axis).applyQuaternion(_q).normalize(); pn.copy(n.plane).applyQuaternion(_q).normalize();
    if (!n.init || n.q.distanceTo(head) > len * 4) {   // (first tick, or a teleport: start at rest)
      n.q.copy(head).addScaledVector(rest, len); n.qp.copy(n.q); n.init = true;
    }
    v.subVectors(n.q, n.qp).multiplyScalar(KEEP); n.qp.copy(n.q);
    n.q.add(v); n.q.y -= GRAV * u;
    dir.subVectors(n.q, head).normalize();
    for (const o of Y.C) {   // out of the anchors' capsules (link and collider radii)
      for (const k of [0.5, 1]) {
        _p.copy(head).addScaledVector(dir, len * k); closest(_p, o.A, o.Bp, a);
        const rr = o.r + n.d.r * u; b.subVectors(_p, a); const dd = b.length();
        if (dd < rr && dd > 1e-6) { _p.addScaledVector(b, (rr - dd) / dd); dir.subVectors(_p, head).normalize(); }
      }
    }
    // cone: the twist axis within `cone` of its rest
    const ca = Math.acos(Math.max(-1, Math.min(1, dir.dot(rest))));
    if (ca > n.d.cone) { a.crossVectors(rest, dir); if (a.lengthSq() < 1e-12) a.copy(pn); a.normalize(); dir.copy(rest).applyAxisAngle(a, n.d.cone); }
    // planes: its angle off the plane normal to the rest y within [pmin, pmax]
    const s = Math.max(-1, Math.min(1, dir.dot(pn))), pa = Math.asin(s);
    if (pa < n.d.pmin || pa > n.d.pmax) {
      const t = Math.max(n.d.pmin, Math.min(n.d.pmax, pa));
      b.copy(dir).addScaledVector(pn, -s); if (b.lengthSq() < 1e-12) b.copy(rest); b.normalize();
      dir.copy(b).multiplyScalar(Math.cos(t)).addScaledVector(pn, Math.sin(t)).normalize();
    }
    n.q.copy(head).addScaledVector(dir, len);
    // the bone: its rest turn, then the shortest arc from the rest x to the new direction (in the parent's frame)
    dl.copy(dir).applyQuaternion(_q.invert()).normalize();
    n.solved.setFromUnitVectors(n.axis, dl).multiply(n.restQ);
    n.B.quaternion.copy(n.solved); n.B.position.copy(n.pos);
    n.B.updateMatrixWorld(true);
  }
}

// The bound fighter's cloth, after its pose is final (dynamics.js dynamicsTick), stepped once a game tick
export function brawlClothTick() {
  const G = S.GLB, D = BRAWL_CLOTH[S.charId];
  if (!D || !G || !G.ready || !G.model) return;
  if (!G.bcloth || G.bcloth.model !== G.model) { G.bcloth = build(G, D); G.bcloth.model = G.model; }
  const Y = G.bcloth;
  for (const n of Y.L) { n.B.quaternion.copy(n.solved); n.B.position.copy(n.pos); }   // (the clip wrote its keys over them)
  if (isQuiet() || Y.t === FT.t) return;
  Y.t = FT.t;
  step(Y);
}
