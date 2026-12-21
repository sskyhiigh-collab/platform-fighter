// Melee's sword trails (ft/ftafterimage.c): the scripts' Sword Trail event ([f, 'trail', n]: 0 starts it, 255 = -1 stops)
// sets how many samples are kept (fp->x2100). Each frame the sword joint's position and its X axis are sampled into a
// ring of three (ftCo_800C2FD8); with two or more, a strip is drawn from the newest to the oldest (ftCo_800C2600): its
// inner and outer edges at the attributes' lengths, narrowing toward x0 / x4 of the way along, alpha from x8 to x9,
// inner colour xA-xC and outer xE-x10, with extra steps every 5 degrees the sword turned between two samples. A new
// action ends it (Fighter_ChangeMotionState without Ft_MF_KeepSwordTrail). Values: the fighters' special attributes
// (Marth +0x78, Link +0x64), joint = fp->parts[x14]. Visual only: kept on the model record, not in the rollback state.
import * as THREE from 'three';
import { S } from '../state.js';
import { scene } from '../core/renderer.js';
import { isQuiet } from '../core/particles.js';
import { onPtclFrame } from './ptcl.js';

const ATTR = {
  marth: { j: 75, x0: 0.2, x4: 1.0, a0: 255, a1: 0, ci: [0, 255, 255], co: [255, 255, 255], l0: 1.75, l1: 9.63 },
  pluto: { j: 25, x0: 0.6, x4: 0.8, a0: 255, a1: 0, ci: [0, 255, 255], co: [255, 255, 255], l0: 1.59, l1: 8.59 },
};
const STEP = 5 * Math.PI / 180, MAXV = 152;
const live = new Set();
export function trailSet(v, G = S.GLB, charId = S.charId) {
  if (!G || !G.model || isQuiet()) return;
  const A = ATTR[charId]; if (!A) return;
  if (!G.trail) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXV * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAXV * 4), 4));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, fog: false }));
    mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh);
    G.trail = { n: -1, idx: 0, ring: [0, 1, 2].map(() => ({ p: new THREE.Vector3(), a: new THREE.Vector3() })), A, mesh };
  }
  G.trail.A = A;
  G.trail.n = v >= 128 ? v - 256 : v;
  if (G.trail.n >= 0) live.add(G);
}
export function trailStop(G = S.GLB) { if (G && G.trail && G.trail.n !== -1) { G.trail.n = -1; G.trail.mesh.visible = false; } }

const _m = new THREE.Matrix4();
function sample(G, T) {   // ftCo_800C2FD8
  const j = G.byIdx && G.byIdx[T.A.j]; if (!j) { T.n = -1; return; }
  j.updateWorldMatrix(true, false); const e = j.matrixWorld.elements, r = T.ring[T.idx];
  r.p.set(e[12], e[13], e[14]); r.a.set(e[0], e[1], e[2]);   // the joint's X axis (with its scale: Melee units to the world)
  T.idx = T.idx === 2 ? 0 : T.idx + 1;
  if (T.n < 3) T.n++;
}
const _c = new THREE.Vector3(), _d = new THREE.Vector3(), _bp = new THREE.Vector3(), _sp = new THREE.Vector3(), _q = new THREE.Quaternion();
function build(T) {   // ftCo_800C2600
  const { A, ring, mesh } = T, pos = mesh.geometry.attributes.position.array, col = mesh.geometry.attributes.color.array;
  const back = i => (i === 0 ? 2 : i - 1), newest = back(T.idx);
  // the tips' path length, newest to oldest
  const cum = [0]; let tot = 0, k = newest;
  for (let i = 1; i < T.n; i++) { const nx = back(k); tot += _c.copy(ring[k].a).multiplyScalar(A.l1).add(ring[k].p).distanceTo(_d.copy(ring[nx].a).multiplyScalar(A.l1).add(ring[nx].p)); cum.push(tot); k = nx; }
  if (tot < 1e-5) tot = 1;
  const span = A.l1 - A.l0, bi = A.x0 * span + A.l0, bo = A.x4 * span + A.l0, di = A.l0 - bi, dout = A.l1 - bo;
  let v = 0;
  const put = (p, a, li, lo, al) => {
    if (v >= MAXV - 1) return;
    for (const [len, c] of [[li, A.ci], [lo, A.co]]) {
      pos[v * 3] = p.x + a.x * len; pos[v * 3 + 1] = p.y + a.y * len; pos[v * 3 + 2] = p.z + a.z * len;
      col[v * 4] = c[0] / 255; col[v * 4 + 1] = c[1] / 255; col[v * 4 + 2] = c[2] / 255; col[v * 4 + 3] = Math.max(0, al) / 255; v++;
    }
  };
  let t = 1; k = newest;
  for (let i = 0; i < T.n; i++) {
    const cur = ring[k], li = t * di + bi, lo = t * dout + bo, al = Math.trunc(t * (A.a0 - A.a1) + A.a1);
    put(cur.p, cur.a, li, lo, al);
    if (i === T.n - 1) break;
    const nx = back(k), nxt = ring[nx];
    _c.crossVectors(cur.a, nxt.a);
    const tn = 1 - cum[i + 1] / tot;
    if (_c.lengthSq() > 1e-12) {
      _c.normalize();
      const ang = cur.a.angleTo(nxt.a), ns = Math.trunc(ang / STEP);
      if (ns) {
        const fr = 1 / (ns + 1), li2 = tn * di + bi, lo2 = tn * dout + bo, al2 = Math.trunc(tn * (A.a0 - A.a1) + A.a1);
        for (let s = 1; s <= ns; s++) {
          _bp.lerpVectors(cur.p, nxt.p, s * fr); _q.setFromAxisAngle(_c, ang * fr * s); _sp.copy(cur.a).applyQuaternion(_q);
          put(_bp, _sp, li + (li2 - li) * s * fr, lo + (lo2 - lo) * s * fr, al + Math.trunc((al2 - al) * fr) * s);
        }
      }
    }
    t = tn; k = nx;
  }
  // a strip of (inner, outer) pairs as triangles
  const idx = []; for (let i = 0; i + 3 < v; i += 2) idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  mesh.geometry.setIndex(idx); mesh.geometry.attributes.position.needsUpdate = true; mesh.geometry.attributes.color.needsUpdate = true;
  mesh.visible = idx.length > 0;
}
onPtclFrame(() => {
  for (const G of live) {
    const T = G.trail;
    if (T.n < 0 || !G.model || !G.model.parent) { T.mesh.visible = false; live.delete(G); continue; }
    sample(G, T);
    if (T.n > 1) build(T); else T.mesh.visible = false;
  }
});
