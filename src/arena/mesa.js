// Arena map: "Red Mesa", a wide open desert basin at sunset, for vehicles, pickups and wandering citizens.
// Built on first use (buildMesa) far from the other stages, into the shared collision world; arena/map.js swaps it in.
// Style: flat-shaded low-poly terrain banded in sandstone strata, a violet-to-orange sky dome with a low sun, distant
// mesa silhouettes, warm haze and drifting dust.
// Layout (local metres, floor ~y 0, playable to about r 135, cliffs beyond):
// - The Crown (centre): a sheer rock shelf (top y 12) reached by a jump pad, and on it a spire (top y 27) holding the
//   King rune. Two floating stone fins between the shelf and the spire top: wall-run the first, kick off to the second,
//   kick off again onto the spire. (Or rocket-jump.)
// - Dust Hollow (south): a little adobe town, main street, water tower (Crit on top), gas station (Strength on its
//   canopy), citizens walking the streets.
// - The Gulch (east): two long, tall parallel walls, 9 m apart, for wall-running and driving through (Reflect inside).
// - Sun Gate (north): a rock arch (Agility on top, jump pad at its foot).
// - The motor pool (west): a shed with the Warthog; the Jeep in town, Mongooses north and east.
// - A ring road (r 95) with dirt kickers to jump vehicles.
import * as THREE from 'three';
import { scene } from '../core/renderer.js';
import { addMeshCollider, buildCollision } from '../world/collision.js';
import { brighten, loadGlb } from '../fighter/rig.js';
import { ammoPack, packY } from './ammo.js';

const O = new THREE.Vector3(-1100, 0, 1100);
export const MESA = {
  id: 'mesa', name: 'Red Mesa', o: O, group: new THREE.Group(), spawns: [], pads: [], packs: [], killY: -30, half: 140, world: true,
  runes: [], weapons: [], vehicles: [], npcNodes: [], npcLinks: [], props: [], built: false,   // props: physics props (world.js)
  look: { bg: 0xe58a5a, fog: 0xe29a72, near: 90, far: 560, camFar: 1600, sun: 0xffa060, sunI: 1.15, hemiSky: 0xffc090, hemiGround: 0x6a2c40, hemiI: 0.8, fill: 0x6a70d8, fillI: 0.35 },
};
const G = MESA.group; G.visible = false; G.position.copy(O);

// ---------- noise ----------
function hash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, z) => vnoise(x, z) * 0.55 + vnoise(x * 2.1, z * 2.1) * 0.3 + vnoise(x * 4.3, z * 4.3) * 0.15;
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Flat areas (towns, pads, the road): blend the ground toward a height
const FLATS = [];   // { x, z, r (full), f (falloff), y }
const flat = (x, z, r, f, y = 0) => FLATS.push({ x, z, r, f, y });
const RING = 95, ROAD_W = 7;
function roadK(x, z) {   // 1 on the ring road and the town street, 0 off them
  const d = Math.abs(Math.hypot(x, z) - RING);
  const street = Math.abs(x) < 46 && Math.abs(z + 60) < 5 ? 1 : 0;
  const spur = Math.abs(x) < 5 && z < -60 && z > -RING ? 1 : 0;   // town to the ring road
  return Math.max(1 - sstep(ROAD_W * 0.6, ROAD_W, d), street, spur);
}
// The ground height at local (x, z)
function H(x, z) {
  const r = Math.max(Math.hypot(x, z), Math.max(Math.abs(x), Math.abs(z)) * 0.93);
  let h = (Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.039 - 0.4) * 1.7 + Math.sin((x + z) * 0.071) * 0.8 + (fbm(x * 0.03, z * 0.03) - 0.5) * 3.2);
  h *= 1 - 0.85 * roadK(x, z);
  for (const F of FLATS) { const d = Math.hypot(x - F.x, z - F.z), k = 1 - sstep(F.r, F.r + F.f, d); if (k > 0) h += (F.y - h) * k; }
  // the basin rim: cliffs from r 132, jagged
  const e = sstep(128, 150, r + (fbm(x * 0.05, z * 0.05) - 0.5) * 14);
  h += e * (38 + fbm(x * 0.02 + 9, z * 0.02) * 30);
  return h;
}

// ---------- materials ----------
// Surfaces use Half-Life 2 textures (tools/source/props.py packs them into models/arena/mesa-materials.glb), tinted
// toward the sunset palette and mapped in world space (worldUV): tex is the texture, tile its size in metres
const lam = (c, o = {}, tex = null, tile = 4) => { const m = new THREE.MeshLambertMaterial({ color: c, ...o }); if (tex) m.userData.tex = tex; m.userData.tile = tile; return m; };
const M = {
  ground: lam(0xffffff, { vertexColors: true }, 'sandfloor009a', 6), rockFace: lam(0xffffff, { vertexColors: true }, 'rockwall015a', 7), road: lam(0xffffff, { vertexColors: true }, 'dirtfloor003a', 5),
  rock: lam(0xffa577, {}, 'rockwall015a', 6), rockDark: lam(0xd07a5c, {}, 'rockwall015a', 6), rockLight: lam(0xffc495, {}, 'rockwall015a', 6),
  adobe: lam(0xffe6c8, {}, 'plasterwall005a', 3), adobeB: lam(0xf6caa0, {}, 'plasterwall005a', 3), adobeC: lam(0xecb8a0, {}, 'plasterwall005a', 3), roof: lam(0xd8a080, {}, 'metalroof005a', 3), trim: lam(0x8a6050, {}, 'woodwall009a', 2),
  concrete: lam(0xfff0e0, {}, 'concretewall001a', 4), concreteDark: lam(0xe8d8c8, {}, 'concretewall008a', 4), metal: lam(0xffffff, {}, 'metalwall021a', 3), rust: lam(0xffc8a0, {}, 'metalroof005a', 3), wood: lam(0xffe0c8, {}, 'woodwall009a', 2),
  sign: new THREE.MeshBasicMaterial({ color: 0xffe3a0 }), neon: new THREE.MeshBasicMaterial({ color: 0x5ff0ff }), neonB: new THREE.MeshBasicMaterial({ color: 0xff5f9a }),
  cactus: lam(0x5e8a4a, { flatShading: true }), glow: new THREE.MeshBasicMaterial({ color: 0xffd36a }),
};
// Tints over the rock texture: close sandstone shades, blended smoothly band to band so the cliffs read as one rock
const STRATA = [0xffa476, 0xffb888, 0xf59a6e, 0xffc496, 0xf09068, 0xffae80].map(h => new THREE.Color(h));
const _c = new THREE.Color(), _c2 = new THREE.Color(), _c3 = new THREE.Color();
function groundColor(x, y, z, ny) {   // per vertex (ny from the smooth normal), so colours blend across triangles
  _c.setHex(0xffc8a0).lerp(_c2.setHex(0xf0a07a), fbm(x * 0.06, z * 0.06)).multiplyScalar(1.15 + 0.08 * fbm(x * 0.2, z * 0.2));   // sand
  if (roadK(x, z) > 0.5) _c.setHex(0xffd0b0).multiplyScalar(1.15);
  const rock = Math.max(sstep(2.4, 4.2, y), sstep(0.88, 0.62, ny));
  if (rock <= 0) return _c;
  const t = (y + fbm(x * 0.03, z * 0.03) * 4) / 3.2, i = Math.floor(t), L = STRATA.length;
  _c3.copy(STRATA[((i % L) + L) % L]).lerp(STRATA[(((i + 1) % L) + L) % L], sstep(0.25, 0.75, t - i)).multiplyScalar(1.12 + 0.12 * ny);
  return _c.lerp(_c3, rock);
}
function smoothN(x, z, out) {   // the heightfield's own normal, for smooth shading
  const e = STEP * 0.5; return out.set(H(x - e, z) - H(x + e, z), 2 * e, H(x, z - e) - H(x, z + e)).normalize();
}

// World-space UVs: each triangle is projected along its normal's main axis (box mapping), tile metres per repeat
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
function worldUV(m) {
  if (m.userData.uv) return; m.userData.uv = true;
  let g = m.geometry; if (g.index) { g = g.toNonIndexed(); m.geometry = g; }
  m.updateMatrix(); const S = 1 / (m.material.userData.tile || 4), p = g.attributes.position, uv = new Float32Array(p.count * 2), w = [];
  for (let i = 0; i < p.count; i += 3) {
    for (let k = 0; k < 3; k++) w[k] = new THREE.Vector3().fromBufferAttribute(p, i + k).applyMatrix4(m.matrix);
    _n.crossVectors(_a.subVectors(w[1], w[0]), _b.subVectors(w[2], w[0]));
    const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
    for (let k = 0; k < 3; k++) {
      const v = w[k], j = (i + k) * 2;
      if (ay >= ax && ay >= az) { uv[j] = v.x * S; uv[j + 1] = v.z * S; } else if (ax >= az) { uv[j] = v.z * S; uv[j + 1] = v.y * S; } else { uv[j] = v.x * S; uv[j + 1] = v.y * S; }
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
// The HL2 textures, onto every material that names one
function loadTextures() {
  loadGlb('models/arena/mesa-materials.glb', g => {
    const maps = {}; g.scene.traverse(o => { if (o.isMesh && o.material.map) { const t = o.material.map; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; brighten(o.material); maps[o.name] = t; } });
    G.traverse(o => { if (o.isMesh && o.material.userData && maps[o.material.userData.tex] && o.material.map !== maps[o.material.userData.tex]) { o.material.map = maps[o.material.userData.tex]; o.material.needsUpdate = true; } });
  }, () => console.info('mesa-materials.glb not loaded'));
}
// A converted HL2 prop (models/arena/<name>.glb), static: at local (x, y, z), turned ry, scaled s. collide: its own mesh
// joins the collision world (once every prop has loaded, the grid is rebuilt)
let propsPending = 0;
export const mesaReady = () => MESA.built && propsPending === 0;
function prop(name, x, y, z, ry = 0, s = 1, collide = true) {
  propsPending++;
  loadGlb('models/arena/' + name + '.glb', g => {
    const o = g.scene.clone(); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s);
    o.traverse(c => { if (c.isMesh) { c.castShadow = c.receiveShadow = true; [].concat(c.material).forEach(m => { brighten(m); if (/^rock/.test(name)) m.color.setHex(0xffa27a); }); } });   // grey coast rock, warmed to the desert
    G.add(o); G.updateMatrixWorld(true);
    if (collide) o.traverse(c => { if (c.isMesh) { c.userData.col = true; addMeshCollider(c); } });
    if (--propsPending === 0) buildCollision();
  }, () => { console.info(name + '.glb not loaded'); if (--propsPending === 0) buildCollision(); });
}
// A physics prop (world.js runs it): oildrum, oildrum-explosive, crate
const phys = (id, x, z, ry = 0) => MESA.props.push({ id, at: new THREE.Vector3(O.x + x, O.y + H(x, z), O.z + z), ry });

// ---------- building helpers ----------
function addCol(m) { m.userData.col = true; G.add(m); G.updateMatrixWorld(true); addMeshCollider(m); }
// A box: centre x, z; bottom y0; size w (x), h (y), d (z); turned ry about its centre
function box(x, y0, z, w, h, d, mat, collide = true, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y0 + h / 2, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true;
  if (collide) addCol(m); else G.add(m);
  return m;
}
// A sloped slab (ramp / kicker) along its own z: rises h over length len; ry turns it
function wedge(x, z, len, w, h, ry, mat = M.concrete) {
  const g = new THREE.BufferGeometry(), hw = w / 2, hl = len / 2;
  const v = [[-hw, 0, -hl], [hw, 0, -hl], [hw, 0, hl], [-hw, 0, hl], [-hw, h, hl], [hw, h, hl]];
  const f = [[0, 2, 1], [0, 3, 2], [0, 1, 5], [0, 5, 4], [3, 4, 5], [3, 5, 2], [0, 4, 3], [1, 2, 5]];
  const p = []; for (const t of f) for (const i of t) p.push(...v[i]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat.side === THREE.DoubleSide ? mat : mat.userData.ds || (mat.userData.ds = Object.assign(mat.clone(), { side: THREE.DoubleSide }))); m.position.set(x, H(x, z) - 0.05, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; addCol(m);
  return m;
}
// A flat-shaded rock: a squashed, jittered icosahedron
function rock(x, z, s, sy = 0.8, mat = M.rock, collide = true, seed = 1) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 0.75 + 0.5 * hash(i * 3.1 + seed, seed * 7.7); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.scale.set(s, s * sy, s * (0.8 + 0.4 * hash(seed, 2))); m.position.set(x, H(x, z) + s * sy * 0.35, z); m.rotation.y = hash(seed, 5) * 6;
  m.castShadow = m.receiveShadow = true;
  if (collide) addCol(m); else G.add(m);
  return m;
}
// A tall sheer-sided rock column (a prism with jittered sides), from y0 to y1
function column(x, z, r, y0, y1, sides = 9, mat = M.rock, seed = 3) {
  const g = new THREE.CylinderGeometry(r * 0.92, r, y1 - y0, sides, 3), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + (hash(Math.round(a * 10) + seed, Math.round(p.getY(i))) - 0.5) * 0.14; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.position.set(x, (y0 + y1) / 2, z); m.castShadow = m.receiveShadow = true; addCol(m);
  // a lighter cap so the top reads
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.92, 0.3, sides), M.rockLight); cap.position.set(x, y1 - 0.12, z); G.add(cap);
  return m;
}
function cactus(x, z, s = 1, seed = 1) {
  const y = H(x, z), g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.26 * s, 3 * s, 7), M.cactus); trunk.position.y = 1.5 * s; g.add(trunk);
  for (const side of [-1, 1]) if (hash(seed, side) > 0.3) {
    const h0 = (1 + hash(seed, side + 4)) * s, arm = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.18 * s, 1.2 * s, 6), M.cactus);
    arm.position.set(side * 0.55 * s, h0 + 0.6 * s, 0); g.add(arm);
    const j = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.16 * s, 0.55 * s, 6), M.cactus); j.rotation.z = Math.PI / 2; j.position.set(side * 0.3 * s, h0, 0); g.add(j);
  }
  g.position.set(x, y, z); g.rotation.y = hash(seed, 9) * 6; g.traverse(o => { o.castShadow = true; }); G.add(g);
}
// An adobe house: walls with a door gap on the street side, a flat roof you can stand on, a parapet
function house(x, z, w, d, h, face, mat) {   // face: +1 door on +z side, -1 on -z side
  const y = 0, t = 0.5;
  box(x, y, z - face * (d / 2 - t / 2), w, h, t, mat);                     // back
  box(x - w / 2 + t / 2, y, z, t, h, d, mat); box(x + w / 2 - t / 2, y, z, t, h, d, mat);   // sides
  const dz = z + face * (d / 2 - t / 2), gap = 2.2;
  box(x - (w + gap) / 4, y, dz, (w - gap) / 2, h, t, mat); box(x + (w + gap) / 4, y, dz, (w - gap) / 2, h, t, mat);
  box(x, y + 2.8, dz, gap, h - 2.8, t, mat);                                  // over the door
  box(x, y + h, z, w + 0.4, 0.35, d + 0.4, M.roof);                           // roof
  for (const s of [-1, 1]) { box(x, y + h + 0.35, z + s * (d / 2), w + 0.4, 0.6, 0.25, mat, false); box(x + s * (w / 2), y + h + 0.35, z, 0.25, 0.6, d + 0.4, mat, false); }
  for (let i = 0; i < 3; i++) box(x - w / 2 + 0.8 + i * (w - 1.6) / 2, y + h - 0.6, dz + face * 0.45, 0.18, 0.18, 0.9, M.wood, false);   // vigas
}

// ---------- jump pads, packs, spawns (same shapes as Foundry's) ----------
const padGeo = new THREE.CylinderGeometry(1.3, 1.45, 0.18, 22), padMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
const beamMat = new THREE.MeshBasicMaterial({ color: 0xffc46a, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
function pad(x, z, to, arc, y = null) {
  const py = y ?? H(x, z);
  const m = new THREE.Mesh(padGeo, padMat); m.position.set(x, py + 0.09, z); G.add(m);
  const b = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.3, 3.5, 20, 1, true), beamMat); b.position.set(x, py + 1.75, z); G.add(b);
  MESA.pads.push({ x: O.x + x, y: O.y + py, z: O.z + z, to: new THREE.Vector3(O.x + to[0], O.y + to[1], O.z + to[2]), arc, beam: b });
}
const crossMat = new THREE.MeshBasicMaterial({ color: 0x5fdc7a });
function pack(x, y, z, heal = 50) {
  const m = new THREE.Group(); m.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.22), crossMat), new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.22), crossMat));
  m.position.set(x, y + 0.9, z); G.add(m);
  MESA.packs.push({ x: O.x + x, y: O.y + y, z: O.z + z, heal, t: 0, m });
}
const W3 = (x, y, z) => new THREE.Vector3(O.x + x, O.y + y, O.z + z);

// ---------- the sky ----------
function sky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: new THREE.Vector3(-0.62, 0.1, -0.78).normalize() } },
    vertexShader: 'varying vec3 vd; void main(){ vd = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vd; uniform vec3 sunDir;
      void main(){
        float h = vd.y;
        vec3 top = vec3(0.17, 0.11, 0.34), mid = vec3(0.86, 0.42, 0.42), hor = vec3(1.0, 0.66, 0.38), low = vec3(0.55, 0.28, 0.25);
        vec3 c = h > 0.0 ? mix(hor, mix(mid, top, smoothstep(0.12, 0.65, h)), smoothstep(0.0, 0.14, h)) : mix(hor, low, smoothstep(0.0, -0.2, h));
        float s = max(dot(vd, sunDir), 0.0);
        c += vec3(1.0, 0.55, 0.25) * pow(s, 9.0) * 0.55 + vec3(1.0, 0.85, 0.6) * smoothstep(0.9985, 0.9993, s);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), mat); m.renderOrder = -10; m.frustumCulled = false;
  MESA.skyDome = m; G.add(m);
  // distant mesas: dark violet silhouettes in the haze
  const sil = lam(0x7a4058, { flatShading: true });
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2 + hash(i, 1) * 0.2, r = 330 + hash(i, 2) * 220, w = 30 + hash(i, 3) * 70, h = 25 + hash(i, 4) * 70;
    const g = new THREE.CylinderGeometry(w * 0.7, w, h, 7, 1); const m2 = new THREE.Mesh(g, sil);
    m2.position.set(Math.cos(a) * r, h / 2 - 4, Math.sin(a) * r); m2.rotation.y = hash(i, 5) * 3; G.add(m2);
  }
}

// ---------- terrain ----------
const STEP = 3, EXT = 174;
function terrain() {
  const n = Math.round(EXT * 2 / STEP), CH = 12;
  for (let cx = 0; cx < n; cx += CH) for (let cz = 0; cz < n; cz += CH) {
    const B = [[[], [], []], [[], [], []], [[], [], []]];   // sand, rock faces, road: positions, colours, normals
    for (let i = cx; i < Math.min(n, cx + CH); i++) for (let j = cz; j < Math.min(n, cz + CH); j++) {
      const x0 = -EXT + i * STEP, z0 = -EXT + j * STEP, x1 = x0 + STEP, z1 = z0 + STEP;
      const a = [x0, H(x0, z0), z0], b = [x1, H(x1, z0), z0], c = [x1, H(x1, z1), z1], d = [x0, H(x0, z1), z1];
      const tris = (i + j) & 1 ? [[a, d, b], [b, d, c]] : [[a, d, c], [a, c, b]];
      for (const t of tris) {
        const ux = t[1][0] - t[0][0], uy = t[1][1] - t[0][1], uz = t[1][2] - t[0][2], vx = t[2][0] - t[0][0], vy = t[2][1] - t[0][1], vz = t[2][2] - t[0][2];
        const ny = (uz * vx - ux * vz) / Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        const mx = (t[0][0] + t[1][0] + t[2][0]) / 3, my = (t[0][1] + t[1][1] + t[2][1]) / 3, mz = (t[0][2] + t[1][2] + t[2][2]) / 3;
        const b = B[my > 3.2 || Math.abs(ny) < 0.75 ? 1 : roadK(mx, mz) > 0.5 ? 2 : 0];
        for (const v of t) {
          const N = smoothN(v[0], v[2], _n), k = groundColor(v[0], v[1], v[2], N.y);
          b[0].push(v[0], v[1], v[2]); b[1].push(k.r, k.g, k.b); b[2].push(N.x, N.y, N.z);
        }
      }
    }
    B.forEach(([pos, col, nor], i) => {
      if (!pos.length) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      const m = new THREE.Mesh(g, [M.ground, M.rockFace, M.road][i]); m.receiveShadow = true; addCol(m);
    });
  }
}

// ---------- dust: motes drifting around the camera (moved by the map's frame) ----------
let dust = null;
function makeDust() {
  const N = 500, p = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { p[i * 3] = (Math.random() - 0.5) * 120; p[i * 3 + 1] = Math.random() * 30; p[i * 3 + 2] = (Math.random() - 0.5) * 120; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffe0b8, size: 0.14, transparent: true, opacity: 0.55, depthWrite: false }));
  dust.frustumCulled = false; G.add(dust);
}

// ---------- build ----------
export function buildMesa() {
  if (MESA.built) return MESA;
  MESA.built = true; scene.add(G);
  // flat ground for the town, the pads under buildings, the Gulch floor, the motor pool, the arch
  flat(0, -60, 44, 10); flat(-30, -88, 14, 6); flat(62, 0, 8, 6); flat(62, 32, 7, 5); flat(62, -32, 7, 5); flat(-78, 18, 16, 8); flat(0, 88, 14, 8);
  flat(0, 0, 22, 8);
  sky(); terrain(); makeDust(); loadTextures();

  // ---- The Crown: the shelf (top y 12) and the spire (top y 27) ----
  const shelf = column(0, 0, 17, -2, 12, 11, M.rock, 5);
  column(9, 6, 4.6, 11, 22, 8, M.rockDark, 8);                                   // the spire (centre (9, 6) on the shelf)
  box(9, 22, 6, 7.5, 0.4, 7.5, M.concrete);                                       // a stone platform on top (the King's)
  // the fins: floating sandstone slabs, wall-run the low one (y 14-22) and kick to the high one (y 18-26), then the spire
  box(-6, 14, 12, 12, 8, 1.2, M.rockLight, true, 0.35);
  box(3.5, 18, 16, 10, 8, 1.2, M.rockLight, true, -0.55);
  for (const [a, r] of [[0.5, 17.5], [2.2, 17.8], [3.9, 17.4], [5.4, 17.6]]) { const x = Math.cos(a) * r, z = Math.sin(a) * r; prop('rock-c', x, H(x, z) + 1.2, z, a * 2, 0.55); }   // boulders round the base (HL2)
  pad(-24, 0, [-9, 12, 0], 3.5);                                                  // ground -> the shelf
  pack(-6, 12, -6);

  // ---- Dust Hollow (town, south): the main street runs along x at z -60 ----
  const mats = [M.adobe, M.adobeB, M.adobeC];
  [[-36, -51, 10, 9, 6], [-22, -52, 9, 10, 5], [-8, -51, 11, 9, 7], [8, -52, 9, 10, 5], [24, -51, 12, 9, 6], [38, -52, 8, 9, 8]].forEach(([x, z, w, d, h], i) => house(x, z, w, d, h, -1, mats[i % 3]));
  [[-34, -69, 11, 9, 7], [-19, -70, 9, 10, 5], [-5, -69, 8, 9, 6], [12, -69, 11, 9, 5], [36, -69, 10, 9, 6]].forEach(([x, z, w, d, h], i) => house(x, z, w, d, h, 1, mats[(i + 1) % 3]));
  // the water tower (Crit on top, y 15.5), legs and a tank you can stand on
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) box(25 + dx, 0, -80 + dz, 0.45, 12, 0.45, M.wood);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 3.4, 14), M.rust); tank.position.set(25, 13.7, -80); tank.castShadow = true; addCol(tank);
  box(25, 15.4, -80, 3, 0.2, 3, M.wood);                                          // the lid's flat top
  pad(25, -72, [25, 15.6, -79], 2.2);
  // the gas station by the ring road (Strength on the canopy, y 6.2)
  for (const [dx, dz] of [[-6, -3], [6, -3], [-6, 3], [6, 3]]) box(-30 + dx, 0, -88 + dz, 0.5, 5.6, 0.5, M.concreteDark, true);
  box(-30, 5.6, -88, 15, 0.6, 9, M.concrete); box(-30, 5.5, -92.6, 15, 0.7, 0.2, M.neonB, false); box(-30, 5.5, -83.4, 15, 0.7, 0.2, M.neonB, false);
  for (const dx of [-3, 3]) prop('gaspump', -30 + dx, 0, -88, Math.PI / 2);         // pumps (HL2)
  house(-30, -78, 10, 7, 4.5, -1, M.concrete);
  pad(-21, -94, [-28, 6.2, -88], 2.5);
  // town clutter (HL2 props): dumpsters in the gaps, a fence along the west edge, crates and drums (physics, world.js)
  prop('dumpster', 32, 0.68, -50, Math.PI / 2); prop('dumpster', -11.7, 0.68, -71, Math.PI / 2);
  for (const z of [-47, -50.3, -66.7, -70, -73.3]) prop('fence', -50, H(-50, z) + 1.6, z, Math.PI / 2);
  for (const [x, z, r] of [[-14, -57, 0.3], [-13, -63.5, 0], [30, -63, 0.7], [2, -64, 0.2], [-82, 24, 0], [-82, 22.8, 0.4]]) phys('crate', x, z, r);
  for (const [x, z] of [[16, -57.5], [16.8, -58.3], [-40, -62], [-39.2, -62.6], [-35, -84], [-35.8, -84.7], [-24, -84], [60, -20], [60.5, -21], [64, 10], [-84, 10], [-84.8, 10.8]]) phys('oildrum', x, z);
  for (const [x, z] of [[-37.5, -92.5], [-22.5, -92.5], [63, -8], [61, 16], [-72, 12], [20, 8]]) phys('oildrum-explosive', x, z);
  box(-46, 0, -60, 0.6, 7, 0.6, M.wood); box(-46, 0, -56, 0.6, 7, 0.6, M.wood); box(-46, 6.5, -58, 0.5, 1.4, 6, M.wood, false); box(-46.3, 6.6, -58, 0.1, 1.1, 5.2, M.sign, false);
  pack(0, 0, -60); pack(-9, 7, -51);

  // ---- The Gulch (east): two walls, x 57.5 and 66.5, z -32..32, 12 m tall, 2 m thick ----
  for (const s of [-1, 1]) {
    box(62 + s * 5.5, 0, 0, 2, 12, 64, M.concrete);
    box(62 + s * 4.45, 0, 0, 0.12, 0.6, 64, M.neon, false);                      // a glowing strip along the foot
    for (let i = -3; i <= 3; i++) box(62 + s * 4.42, 3, i * 9, 0.08, 6, 0.4, M.concreteDark, false);
  }
  box(62, 0, 0, 2.4, 1, 2.4, M.concreteDark);                                     // the pedestal (Reflect)
  for (const s of [-1, 1]) wedge(62 + s * 12.5, 0, 12, 4, 12, s > 0 ? -Math.PI / 2 : Math.PI / 2, M.concreteDark);   // ramps up onto the walls' tops from outside
  for (const [x, z, r] of [[55, 35, 0.2], [69, -35, -0.2], [54, -36, 0.4], [70, 36, -0.4]]) prop('barrier', x, H(x, z), z, r);   // concrete barriers at the ends
  pack(62, 12, 28);

  // ---- Sun Gate (north): a rock arch, pillars at x +-9, span y 14-17 (Agility on top) ----
  column(-9, 92, 3.4, -1, 15, 8, M.rock, 12); column(9, 92, 3.4, -1, 15, 8, M.rock, 13);
  box(0, 14, 92, 22, 3, 6, M.rockLight);
  pad(-14, 84, [-4, 17, 92], 2.5);

  // ---- The motor pool (west): a shed ----
  box(-86, 0, 18, 0.6, 7, 22, M.metal); box(-78, 0, 7.3, 16, 7, 0.6, M.metal); box(-78, 0, 28.7, 16, 7, 0.6, M.metal);
  box(-78, 7, 18, 17, 0.4, 22.5, M.rust);
  for (const dz of [-10.4, 10.4]) box(-71, 0, 18 + dz, 0.4, 7, 0.4, M.metal);
  prop('container', -64, H(-64, 4) + 1.53, 4, 0.3); prop('container', -92, H(-92, 36) + 1.53, 36, 1.4);   // cargo containers for cover
  pack(-84, 0, 26);

  // ---- the ring road: kickers ----
  for (const a of [0.6, 2.2, 3.9, 5.3]) wedge(Math.cos(a) * RING, Math.sin(a) * RING, 9, 6, 1.6, -a, M.rockLight);
  // telegraph poles along the road
  for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2, r = RING + 9; box(Math.cos(a) * r, H(Math.cos(a) * r, Math.sin(a) * r) - 0.3, Math.sin(a) * r, 0.3, 7, 0.3, M.wood, false); }

  // ---- rocks and cacti scattered over the open ground (kept off the roads and buildings) ----
  for (let i = 0; i < 70; i++) {
    const a = hash(i, 11) * Math.PI * 2, r = 26 + hash(i, 12) * 100, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (roadK(x, z) > 0.05 || FLATS.some(F => Math.hypot(x - F.x, z - F.z) < F.r + 4) || Math.abs(x - 62) < 12 && Math.abs(z) < 40) continue;
    if (i % 3 === 1) { if (i % 2) prop(hash(i, 15) < 0.5 ? 'tree-dead1' : 'tree-dead3', x, H(x, z) - 0.2, z, hash(i, 16) * 6, 0.45 + hash(i, 13) * 0.25, false); }   // dead trees (HL2)
    else if (i % 3 === 0) { const s = 0.18 + hash(i, 14) * 0.22; prop('rock-c', x, H(x, z) + 1.5 * s, z, hash(i, 16) * 6, s); }   // HL2 coast rocks
  }
  // big boulder clusters for cover (HL2 coast rocks)
  for (const [x, z] of [[40, 50], [-48, 52], [-52, -20], [32, -28], [-30, 40], [80, -60], [-82, -50], [70, 78]]) prop(hash(x, z) < 0.5 ? 'rock-a' : 'rock-e', x, H(x, z) + 1.2 * 0.55, z, hash(z, x) * 6, 0.55);

  // ---- pickups (world.js places their models) ----
  // first: frames until the first one appears (none at the start, then one after another); respawn: after it's taken
  MESA.runes.push({ id: 'crit', at: W3(25, 15.6, -80), first: 1200, respawn: 2700 });       // 20 s, then every 45 s
  MESA.runes.push({ id: 'agility', at: W3(0, 17, 92), first: 1800, respawn: 2700 });
  MESA.runes.push({ id: 'strength', at: W3(-30, 6.2, -88), first: 2400, respawn: 2700 });
  MESA.runes.push({ id: 'reflect', at: W3(62, 1, 0), first: 3000, respawn: 2700 });
  MESA.runes.push({ id: 'king', at: W3(9, 22.4, 6), first: 7200, respawn: 9000 });          // 2 min, then every 2.5 min: the rarest
  MESA.weapons.push({ id: 'rocket', at: W3(-6, 12, -9), respawn: 1800 });
  MESA.weapons.push({ id: 'rocket', at: W3(-62, H(-62, -40), -40), respawn: 1800 });
  MESA.weapons.push({ id: 'ham', at: W3(0, 7.35, -51), respawn: 3600, chance: 0.5 });   // on a rooftop in town; spawns less often
  // vehicles (forward along +z at yaw 0)
  MESA.vehicles.push({ id: 'warthog', at: W3(-78, 0, 18), yaw: Math.PI / 2 });
  MESA.vehicles.push({ id: 'jeep', at: W3(-20, 0, -60), yaw: Math.PI / 2 });
  MESA.vehicles.push({ id: 'mongoose', at: W3(14, H(14, 84), 84), yaw: -Math.PI / 2 });
  MESA.vehicles.push({ id: 'mongoose', at: W3(84, H(84, 10), 10), yaw: Math.PI });
  // the citizens' walking graph: town streets and the paths around it
  const nodes = [[-40, -60], [-26, -60], [-12, -60], [0, -60], [12, -60], [26, -60], [40, -60], [0, -76], [0, -88], [-20, -88], [-42, -82], [20, -88], [40, -82], [-6, -60], [6, -60], [50, -60], [-52, -60]];
  MESA.npcNodes = nodes.map(([x, z]) => W3(x, H(x, z), z));
  const link = (a, b) => MESA.npcLinks.push([a, b]);
  for (let i = 0; i < 6; i++) link(i, i + 1); link(3, 7); link(7, 8); link(8, 9); link(9, 10); link(8, 11); link(11, 12); link(2, 13); link(4, 14); link(6, 15); link(0, 16); link(10, 0); link(12, 6);
  // spawn points (world)
  for (const [x, z] of [[-60, 60], [60, 60], [-60, -40], [100, -20], [-100, 0], [0, 110], [0, -110], [45, -100], [-45, 100], [-110, -60], [110, 60]]) MESA.spawns.push(W3(x, H(x, z), z));
  MESA.spawns.push(W3(-8, 12, 6));
  for (const [x, z] of [[18, -40], [40, 20], [-60, 10], [-20, -88], [80, -30]]) ammoPack(MESA, G, x, H(x, z), z);   // ammo packs (ammo.js), away from the health packs
  G.traverse(o => { if (o.isMesh && o.material.userData && o.material.userData.tex) worldUV(o); });   // (terrain and buildings)
  buildCollision();
  return MESA;
}
// Ground height at a world point (for things the map places: vehicles, citizens)
export const mesaGround = (wx, wz) => O.y + H(wx - O.x, wz - O.z);

// Per-frame visuals
const _cam = new THREE.Vector3();
export function mesaFrame(t, camera) {
  for (const p of MESA.packs) { p.m.visible = p.t <= 0; p.m.rotation.y = t * (p.ammo ? 0.9 : 1.8); p.m.position.y = p.y - O.y + packY(p, t); }
  for (const p of MESA.pads) p.beam.material.opacity = 0.16 + 0.08 * Math.sin(t * 5);
  if (camera) {
    _cam.copy(camera.position).sub(O);
    MESA.skyDome.position.copy(_cam);
    if (dust) {   // the motes wrap round the camera and drift with the wind
      const p = dust.geometry.attributes.position, a = p.array;
      for (let i = 0; i < a.length; i += 3) {
        a[i] += 0.04; a[i + 1] += Math.sin(t + i) * 0.004; a[i + 2] += 0.015;
        if (a[i] - _cam.x > 60) a[i] -= 120; else if (a[i] - _cam.x < -60) a[i] += 120;
        if (a[i + 2] - _cam.z > 60) a[i + 2] -= 120; else if (a[i + 2] - _cam.z < -60) a[i + 2] += 120;
        if (a[i + 1] - _cam.y > 25) a[i + 1] -= 35; else if (a[i + 1] - _cam.y < -10) a[i + 1] += 35;
      }
      p.needsUpdate = true;
    }
  }
}
