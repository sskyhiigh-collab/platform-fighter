// Randall (Yoshi's Story): Melee's moving cloud platform. In Melee he is a 2D sprite (GrdStoryPRiftA, GObj 2) on a
// spline path that loops through the stage's lower half, one lap per 1200 frames (the GObj's anim length).
// Here, in 3D, his track goes round the board instead: a rounded rectangle 3 m out from its edges, rising to just under
// the board's top at each end and dipping 6 m below it along the long sides, so he carries recovering fighters back up.
// His model is original (3D puffs, with the face from textures/randallface.png); a yellow dotted line (the rail's
// flattened dots, as GrdStoryRailA) shows his whole track.
// Simulation state: R.f (the frame in his lap), ticked once a frame in arenaTick, saved and hashed by rollback.
import * as THREE from 'three';
import { addPlatform, PLATS } from '../world/collision.js';

const LAP = 2000;                     // frames per lap (Melee's is 1200, GrSt GObj 2's anim end: slowed, ~4 m/s, so he's easy to land on)
const K = 1.6;                        // his size (the model is built ~3 m wide; drawn K times that)
const TOP = 0.75 * K;                 // the platform's top above his centre
// the track (local metres, relative to the map): half sizes X (x) and Z (z), corner radius r; heights: yMid +- yAmp
// (high at the x ends, low at the z sides)
export function randall(M, X = 20.5, Z = 14.5, r = 3, yMid = -4.5, yAmp = 3) {
  const a = 2 * X - 2 * r, b = 2 * Z - 2 * r, q = Math.PI * r / 2, L = 2 * a + 2 * b + 4 * q;
  // position at s metres along the loop (anticlockwise seen from above): the +z side (+x), the +x end (-z), the -z
  // side (-x), the -x end (+z)
  const at = (s, o) => {
    s = ((s % L) + L) % L;
    const arc = (cx, cz, a0) => { const t = a0 - s / r; o.x = cx + Math.cos(t) * r; o.z = cz + Math.sin(t) * r; };
    if (s < a) { o.x = -X + r + s; o.z = Z; }
    else if ((s -= a) < q) arc(X - r, Z - r, Math.PI / 2);
    else if ((s -= q) < b) { o.x = X; o.z = Z - r - s; }
    else if ((s -= b) < q) arc(X - r, -Z + r, 0);
    else if ((s -= q) < a) { o.x = X - r - s; o.z = -Z; }
    else if ((s -= a) < q) arc(-X + r, -Z + r, -Math.PI / 2);
    else if ((s -= q) < b) { o.x = -X; o.z = -Z + r + s; }
    else { s -= b; arc(-X + r, Z - r, Math.PI); }
    o.y = yMid + yAmp * Math.cos(2 * Math.atan2(o.z / Z, o.x / X));
    return o;
  };
  addPlatform(M.o.x, M.o.y, M.o.z, 1.9, 1.9, 0);   // (square: his long side turns with the track)
  const plat = PLATS[PLATS.length - 1]; plat.mv = true;   // (moving: the CPUs' nav leaves it out)
  const R = M.randall = { f: 0, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, plat, M, at, L, model: null };
  place(R);
  // the dotted line: flattened yellow dots every 0.55 m
  const n = Math.round(L / 0.55), geo = new THREE.SphereGeometry(0.1, 10, 6);
  const dots = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xf2c418, emissive: 0x6a4a00 }), n);
  const m4 = new THREE.Matrix4(), p = {}, sc = new THREE.Vector3(1, 0.75, 1), qt = new THREE.Quaternion();
  for (let i = 0; i < n; i++) { at(i * L / n, p); m4.compose(new THREE.Vector3(p.x, p.y, p.z), qt, sc); dots.setMatrixAt(i, m4); }
  M.group.add(dots);
  R.model = cloud(); M.group.add(R.model);
  return R;
}
// his place on the track for frame R.f: the platform (world) and the deltas since the last frame
function place(R) {
  const p = R.at(R.f / LAP * R.L, {}), ox = R.x, oy = R.y, oz = R.z;
  R.x = p.x; R.y = p.y; R.z = p.z; R.dx = R.x - ox; R.dy = R.y - oy; R.dz = R.z - oz;
  R.plat.x = R.M.o.x + R.x; R.plat.y = R.M.o.y + R.y + TOP; R.plat.z = R.M.o.z + R.z;
}
export function randallReset(R) { R.f = 0; place(R); place(R); }
export function randallTick(R) { R.f = (R.f + 1) % LAP; place(R); }
export const randallSave = R => R.f;
export function randallLoad(R, f) { R.f = (f + LAP - 1) % LAP; place(R); R.f = f; place(R); }
// a fighter standing on him rides along (the floor snap follows him up and down; this adds the sideways part)
export function randallCarry(R, FT) {
  const q = R.plat;
  if (FT.grounded && Math.abs(FT.pos.y - q.y) < 0.06 && Math.abs(FT.pos.x - q.x) <= q.hw + 0.1 && Math.abs(FT.pos.z - q.z) <= q.hd + 0.1) { FT.pos.x += R.dx; FT.pos.z += R.dz; }
}
// drawn: his centre on the track, a gentle bob, his face turned out from the board
export function randallFrame(R, t) {
  const m = R.model; if (!m) return;
  m.position.set(R.x, R.y + Math.sin(t * 2.2) * 0.05, R.z);
  let d = Math.atan2(R.x, R.z) - m.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); m.rotation.y += d * 0.08;
  const s = 1 + Math.sin(t * 3.1) * 0.025; m.scale.set(s * K, (2 - s) * K, s * K);
}

// His model: soft white puffs (bluish underneath, as the sprite's shading), and the face texture over the front puff
// (multiplied: its white leaves the cloud as it is, the eyes and smile draw on it)
function cloud() {
  const g = new THREE.Group();
  const top = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x3c4658 }), low = new THREE.MeshLambertMaterial({ color: 0xcfe0ff, emissive: 0x2a3a5a });
  const ball = new THREE.SphereGeometry(1, 20, 14);
  for (const [x, y, z, r, lo] of [[0, 0, 0, 0.75], [-0.72, -0.08, 0, 0.55], [0.72, -0.08, 0, 0.55], [0.28, 0.48, -0.05, 0.5], [-0.34, 0.42, -0.05, 0.46],
    [-0.42, -0.42, 0.08, 0.44, 1], [0.42, -0.44, 0.08, 0.44, 1], [0, -0.5, -0.1, 0.45, 1], [0, 0.05, -0.38, 0.62], [-1.15, -0.28, 0, 0.32, 1], [1.15, -0.28, 0, 0.32, 1],
    [-0.9, 0.3, -0.1, 0.36], [0.9, 0.28, -0.1, 0.38]]) {
    const b = new THREE.Mesh(ball, lo ? low : top); b.position.set(x, y, z); b.scale.setScalar(r); b.castShadow = true; g.add(b);
  }
  const tex = new THREE.TextureLoader().load('textures/randallface.png');
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.762, 32, 16, Math.PI / 2 - 0.8, 1.6, Math.PI / 2 - 0.62, 1.1),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.MultiplyBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  g.add(face);
  return g;
}
