// Reading depth in the arena (render only, never in the rolled-back state). Over the shoulder it's hard to judge where a
// fighter in the air is, and when a launched one will come down, so:
// - a drop mark, always, straight under every fighter: a filled circle in the player's colour and a thin ring around it
//   that grows with their height off the ground (RING_PER_M), so how high someone is reads at a glance;
// - a landing ring: for a launched fighter (hitstun, or a launch still carrying them), the spot where the launch puts them
//   down, worked out by running the same launch, decay and gravity forward (fighter.js, actions.js gravity()). The ring
//   shrinks as the landing nears (RING_T frames out: full size), so it also times the tech for the one in the air.
//   Their own steering, walls and bounces aren't predicted.
// fighter.js calls landmarkBegin() before rendering the fighters, landmark(on) in each one's render (bound), landmarkEnd() after.
import * as THREE from 'three';
import { scene } from '../core/renderer.js';
import { S } from '../state.js';
import { FT } from '../fighter/state.js';
import { ACTIVE } from '../fighter/context.js';
import { COLORS } from '../fighter/targets.js';
import { groundAt } from '../world/collision.js';
import { KB_DECAY, fallWithLaunch, launchVY } from '../fighter/melee.js';

const SIM_MAX = 240, RING_T = 50;   // frames simulated at most; frames out at which the landing ring is full size
const DOT_R = 0.42, HR0 = 0.52, RING_PER_M = 0.16, HR_MAX = 4;   // the drop mark: circle radius; height ring radius on the ground, its growth per metre up, its largest

const flat = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.renderOrder = 2; m.frustumCulled = false; m.visible = false; scene.add(m); return m; };
const decal = o => Object.assign({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, o);
function parts(C) {
  if (C.lm) return C.lm;
  const sh = flat(new THREE.CircleGeometry(DOT_R, 32), new THREE.MeshBasicMaterial(decal({ opacity: 0.6 })));
  const hr = flat(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial(decal({ opacity: 0.8, side: THREE.DoubleSide })));
  const ring = flat(new THREE.RingGeometry(0.82, 1, 48), new THREE.MeshBasicMaterial(decal({ color: 0xffe14a, opacity: 0.85, side: THREE.DoubleSide })));
  const dot = flat(new THREE.CircleGeometry(0.18, 20), new THREE.MeshBasicMaterial(decal({ color: 0xffe14a, opacity: 0.85 })));
  // the arc: the launch's path from the fighter down to the landing ring (a point a frame)
  const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SIM_MAX + 1) * 3), 3));
  const arc = new THREE.Line(ag, new THREE.LineBasicMaterial({ color: 0xffe14a, transparent: true, opacity: 0.75, depthWrite: false }));
  arc.renderOrder = 2; arc.frustumCulled = false; arc.visible = false; scene.add(arc);
  return (C.lm = { sh, hr, ring, dot, arc, used: false, t: -1, hit: null });
}

const LIVE = new Set();
export function landmarkBegin() { for (const L of LIVE) L.used = false; }
export function landmarkEnd() {   // fighters no longer rendered (removed, a new match): their marks go
  for (const L of LIVE) if (!L.used) { L.sh.visible = L.hr.visible = L.ring.visible = L.dot.visible = L.arc.visible = false; LIVE.delete(L); }
}

const _g = { x: 0, y: 0, z: 0, n: 0 };
// Where (and in how many frames) the bound fighter's launch sets them down; null if not within SIM_MAX frames
function predict(pts) {   // pts: the arc's points, written in (one a frame, from the fighter to the landing)
  const d = FT.kbDir, g = S.FA.gravity, term = S.FA.terminal;
  let x = FT.pos.x, y = FT.pos.y, z = FT.pos.z, vx = FT.vel.x, vy = FT.vel.y, vz = FT.vel.z, n = FT.kbN || 0;
  pts[0] = x; pts[1] = y; pts[2] = z;
  for (let i = 1; i <= SIM_MAX; i++) {
    if (n > 0 && d) { n--; vx -= d.x * KB_DECAY; vy -= d.y * KB_DECAY; vz -= d.z * KB_DECAY; }
    vy = fallWithLaunch(vy, d ? launchVY(d, n) : 0, g, term);
    x += vx; z += vz; const y2 = y + vy;
    if (vy < 0) { const h = groundAt(x, z, y + 0.05, y2 - 0.05); if (h) { _g.x = x; _g.y = h.y; _g.z = z; _g.n = i; pts[i * 3] = x; pts[i * 3 + 1] = h.y + 0.05; pts[i * 3 + 2] = z; return _g; } }
    y = y2; pts[i * 3] = x; pts[i * 3 + 1] = y; pts[i * 3 + 2] = z;
  }
  return null;
}

export function landmark(on) {
  const L = parts(ACTIVE); L.used = true; LIVE.add(L);
  const live = on && !FT.dying && FT.state !== 'ride', air = live && !FT.grounded;
  // the drop mark: the player's colour, under them; the ring's size says how high they are
  const h = live ? groundAt(FT.pos.x, FT.pos.z, FT.pos.y + 0.1, FT.pos.y - 80) : null;
  L.sh.visible = L.hr.visible = !!h;
  if (h) {
    const up = Math.max(0, FT.pos.y - h.y), col = COLORS[ACTIVE.slot] || '#ffffff';
    L.sh.material.color.set(col); L.hr.material.color.set(col);
    L.sh.position.set(FT.pos.x, h.y + 0.03, FT.pos.z); L.hr.position.set(FT.pos.x, h.y + 0.035, FT.pos.z);
    L.hr.scale.setScalar(Math.min(HR_MAX, HR0 + up * RING_PER_M));
  }
  // the landing ring: launched fighters only (worked out once a game frame)
  const launched = air && (FT.state === 'hitstun' || (FT.kbN || 0) * KB_DECAY > 0.05);
  if (launched && L.t !== FT.t) {
    L.t = FT.t; const pa = L.arc.geometry.attributes.position, p = predict(pa.array);
    L.hit = p ? { x: p.x, y: p.y, z: p.z, n: p.n } : null;
    if (p) { L.arc.geometry.setDrawRange(0, p.n + 1); pa.needsUpdate = true; }
  }
  const P = launched ? L.hit : null;
  L.ring.visible = L.dot.visible = L.arc.visible = !!P;
  if (P) {
    const s = 0.6 + 1.1 * Math.min(1, P.n / RING_T);
    L.ring.position.set(P.x, P.y + 0.05, P.z); L.ring.scale.setScalar(s);
    L.dot.position.set(P.x, P.y + 0.05, P.z);
  }
}
