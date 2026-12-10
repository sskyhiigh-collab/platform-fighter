// Melee-themed arena maps: FPS-style layouts blocked out from basic shapes, sized for their player counts, then dressed
// as the Melee stages: surfaces use each stage's own textures (models/arena/melee-<stage>-materials.glb, ripped by
// tools/melee-rip/mstagetex.py, one named quad per texture) mapped in world space, and a few parts are the stages' own
// models (models/arena/melee-<stage>.glb, tools/melee-rip/mstage.py: one node per stage joint, g<GObj>_j<joint>, in
// Melee units), such as the backdrops and Whispy Woods. Each map is built on first use, far from the others, into the
// shared collision world; arena/map.js swaps it in. The blockout collides at once (only decoration waits on a model).
//   Battlefield (2-8): a floating ruin deck. A raised dais in the middle under Melee's three platforms, a bunker with a
//     roof at each end, cover walls and pillars on the flanks, jump pads up to the top platform.
//   Final Destination (2-4): a small octagon, flat but for a raised ledge each side (with a health pack).
//   Yoshi's Story (2): a papercraft duel board: a hill in the middle under three platforms, cardboard crates, Randall the
//     cloud looping round it (randall.js).
//   Dreamland 64 (8-16, teams): floating islands in Dreamland's own textures, under an original Kirby-style sky. A base island at each end (a fort), a middle
//     island with Whispy Woods (whispy.js: he blows toward the busier side) between scaffold platforms, two lanes of
//     small islands between, flank islands reached by jump pads.
//   Pokémon Stadium (8-16, teams): floating platforms inside the stadium (its outer section from the stage model, scaled
//     up to wrap round). The stage on its own in the middle, a team platform each end with a fort, low and high bridges.
// Maps carry hills (King of the Hill spots), bases (a team's flag spot) and teamSpawns for the arena gametypes.
import * as THREE from 'three';
import { camera, scene } from '../core/renderer.js';
import { addMeshCollider, addPlatform, buildCollision } from '../world/collision.js';
import { brighten, loadGlb } from '../fighter/rig.js';
import { loadBg, battlefieldBg, finalDestinationBg } from './melee-bg.js';
import { whispy, whispyFrame } from './whispy.js';
import { randall, randallFrame } from './randall.js';
import { ammoPack, packY, snapAmmo } from './ammo.js';

// ---------- materials: a stage texture by name, tinted, tile metres per repeat (mapped in world space) ----------
const lam = (color, tex, tile = 4) => { const m = new THREE.MeshLambertMaterial({ color }); m.userData.tex = tex; m.userData.tile = tile; return m; };
// a band: the texture once over a face h metres tall whose top edge is at local y `top`, repeating sideways every h * aspect
// metres (the texture's own width / height), the right way up (glTF textures load with flipY off)
const band = (tex, h, top, aspect = 1, color = 0xffffff) => { const m = lam(color, tex, 1); m.userData.rep = [1 / (h * aspect), -1 / h]; m.userData.off = [0, top / h]; return m; };
const glow = (color, tex, tile = 2) => { const m = new THREE.MeshBasicMaterial({ color }); m.userData.tex = tex; m.userData.tile = tile; return m; };
// World-space box mapping (as Red Mesa's): each triangle takes the two axes across its facing
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();
function worldUV(m, tile) {
  let g = m.geometry; if (g.index) { g = g.toNonIndexed(); m.geometry = g; }
  m.updateMatrix(); const S = 1 / tile, p = g.attributes.position, uv = new Float32Array(p.count * 2), w = [], l = [];
  const mats = [].concat(m.material), groups = g.groups.length ? g.groups : [{ start: 0, count: p.count, materialIndex: 0 }];
  g.computeBoundingBox(); const bb = g.boundingBox;
  for (const gr of groups) {
    const f = (mats[gr.materialIndex] || mats[0]).userData.uvf;
    for (let i = gr.start; i < gr.start + gr.count; i += 3) {
      for (let k = 0; k < 3; k++) { l[k] = new THREE.Vector3().fromBufferAttribute(p, i + k); w[k] = l[k].clone().applyMatrix4(m.matrix); }
      const q = f ? l : w;   // (a material's own mapping works in the mesh's local space; the default in world space)
      _n.crossVectors(_a.subVectors(q[1], q[0]), _b.subVectors(q[2], q[0]));
      const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z), face = ay >= ax && ay >= az ? 'y' : ax >= az ? 'x' : 'z';
      for (let k = 0; k < 3; k++) {
        const v = q[k], j = (i + k) * 2;
        if (f) { const t = f(v, face, bb); uv[j] = t[0]; uv[j + 1] = t[1]; }
        else if (face === 'y') { uv[j] = v.x * S; uv[j + 1] = v.z * S; } else if (face === 'x') { uv[j] = v.z * S; uv[j + 1] = v.y * S; } else { uv[j] = v.x * S; uv[j + 1] = v.y * S; }
      }
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
// the textures, onto every material that names one
function loadTextures(M, file) {
  loadGlb('models/arena/' + file, g => {
    const maps = {}; g.scene.traverse(o => { if (o.isMesh && o.material.map) { const t = o.material.map; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; brighten(o.material); maps[o.name] = t; } });
    M.group.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material)) if (m.userData.tex && maps[m.userData.tex] && !m.map) {
      let t = maps[m.userData.tex];
      if (m.userData.rep) { t = t.clone(); t.repeat.set(...m.userData.rep); if (m.userData.off) t.offset.set(...m.userData.off); if (m.userData.mirror) t.wrapS = THREE.MirroredRepeatWrapping; t.needsUpdate = true; }   // its own repeat (a side band fitted to its height; -y: the right way up)
      if (m.userData.wrap) { t = t.clone(); t.wrapS = t.wrapT = m.userData.wrap === 'clamp' ? THREE.ClampToEdgeWrapping : THREE.MirroredRepeatWrapping; t.needsUpdate = true; }   // (Melee's own wrap: mirrored, or clamped to one copy)
      m.map = t; m.needsUpdate = true;
    } });
  }, () => console.info(file + ' not loaded'));
}

// ---------- blockout shapes (local metres; y0 the bottom) ----------
function add(M, m, col, tile) {
  worldUV(m, tile); m.castShadow = m.receiveShadow = true; m.userData.col = col; M.group.add(m);
  if (col) { M.group.updateMatrixWorld(true); addMeshCollider(m); }
  return m;
}
const tileOf = mat => { const l = [].concat(mat); return l[Math.min(2, l.length - 1)].userData.tile || 4; };
// a box: centre x, z; size w (x), h (y), d (z); turned ry. mat: one material, or [sides, top]
function box(M, x, y0, z, w, h, d, mat, col = true, ry = 0) {
  const mats = Array.isArray(mat) ? [mat[0], mat[0], mat[1], mat[0], mat[0], mat[0]] : mat;
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats); m.position.set(x, y0 + h / 2, z); m.rotation.y = ry;
  return add(M, m, col, tileOf(mat));
}
// a cylinder (n sides, a flat side facing each axis when n is a multiple of 4), top at y0 + h, bottom radius r0. mat: one, or [sides, top]
function cyl(M, x, y0, z, r, h, n, mat, col = true, r0 = r) {   // (mat [sides, top, bottom]: the bottom is the sides' unless given)
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r0, h, n), Array.isArray(mat) ? [mat[0], mat[1], mat[2] || mat[0]] : mat);
  m.position.set(x, y0 + h / 2, z); m.rotation.y = Math.PI / n; return add(M, m, col, tileOf(mat));
}
// a ramp from (x0, y0, z0) up h metres to (x1, y0 + h, z1), w wide
function ramp(M, x0, z0, x1, z1, y0, h, w, mat) {
  // a solid wedge down to y0 (a slab left a low gap under it that players walked into and clipped through): the slope,
  // its two sides, the back wall under the high end and the floor. The slope runs 0.05 past each end, so it laps onto
  // the floor and the landing.
  const L = Math.hypot(x1 - x0, z1 - z0), hw = w / 2, e = 0.05;
  const A = [-hw, 0, -e], B = [hw, 0, -e], C = [hw, h, L + e], D = [-hw, h, L + e], E = [hw, 0, L + e], Fv = [-hw, 0, L + e];
  const tris = [A, C, B, A, D, C, B, C, E, A, Fv, D, Fv, E, C, Fv, C, D, A, B, E, A, E, Fv];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3)); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(tris.length * 2), 2));
  const m = new THREE.Mesh(g, [].concat(mat)[0]);
  m.rotation.y = Math.atan2(x1 - x0, z1 - z0); m.position.set(x0, y0, z0);
  return add(M, m, true, tileOf(mat));
}
// a soft platform (drop through it, jump up through it): top at y
function soft(M, x, y, z, w, d, mat, th = 0.4) {
  box(M, x, y - th, z, w, th, d, mat, false);
  addPlatform(M.o.x + x, M.o.y + y, M.o.z + z, w / 2, d / 2, 0);
}
// a floating island: a grass-topped slab (top y 0), its sides, a tapered underside (decoration)
function island(M, x, z, r, T, n = 16) {
  cyl(M, x, -1.2, z, r, 1.2, n, T.ledge ? [T.side, T.grass, T.ledge] : [T.side, T.grass]);
  cyl(M, x, -1.2 - r * 0.8, z, r * 0.94, r * 0.8, n, T.under, false, r * 0.15);
}
// a glowing edge strip (no collision)
const trim = (M, x, y, z, w, d, mat) => box(M, x, y, z, w, 0.06, d, mat, false);
// Jump pads (as Foundry's): stepping on one throws you to `to`, apexing `arc` metres above the higher end
const padGeo = new THREE.CylinderGeometry(1.2, 1.35, 0.16, 20);
function pad(M, x, y, z, to, arc) {
  const c = M.padColor, mat = new THREE.MeshBasicMaterial({ color: c }), beamMat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
  const m = new THREE.Mesh(padGeo, mat); m.position.set(x, y + 0.08, z); M.group.add(m);
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 3, 20, 1, true), beamMat); b.position.set(x, y + 1.5, z); M.group.add(b);
  M.pads.push({ x: M.o.x + x, y: M.o.y + y, z: M.o.z + z, to: V(M, ...to), arc, beam: b });
}
// Health packs: +heal, back 15 s after being taken
const crossMat = new THREE.MeshBasicMaterial({ color: 0x5fdc7a });
function pack(M, x, y, z, heal = 50) {
  const m = new THREE.Group(); m.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.22), crossMat), new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.22), crossMat));
  m.position.set(x, y + 0.9, z); M.group.add(m);
  M.packs.push({ x: M.o.x + x, y: M.o.y + y, z: M.o.z + z, heal, t: 0, m });
}
const ammo = (M, x, y, z) => ammoPack(M, M.group, x, y, z);   // ammo packs: away from the health packs (ammo.js)
const V = (M, x, y, z) => new THREE.Vector3(M.o.x + x, M.o.y + y, M.o.z + z);
const spawn = (M, x, y, z, team) => { const p = V(M, x, y, z); M.spawns.push(p); if (team != null) M.teamSpawns[team].push(p); };
const hill = (M, x, y, z) => M.hills.push(V(M, x, y, z)), flag = (M, x, y, z) => M.bases.push(V(M, x, y, z));

// ---------- parts copied from the stage models (decoration: no collision) ----------
const base = n => (n.match(/^g\d+_j\d+/) || [''])[0];
function pick(root, want, not = []) {   // 'g6' (a whole GObj) or 'g6_j12' (one joint), minus `not`
  const has = (list, b) => list.includes(b) || list.includes(b.split('_')[0]);
  const out = []; root.traverse(o => { if (!o.isMesh) return; const b = base(o.name) || base(o.parent.name); if (has(want, b) && !has(not, b)) out.push(o); });
  return out;
}
// s: n / not (the meshes), k (metres per Melee unit), at (local: where the top centre of their box goes; with bottom,
// the bottom centre; with origin, Melee's origin), ref (centre on these meshes' box instead), keepY (Melee's y 0 at
// at's y), ry, bg (a backdrop: no fog, no shadows), unlit (textures as they are, no lighting), layers (coplanar layers, drawn over each other in Melee's order),
// fill (a ring missing a side: see fillGap), glow (texels brighter than this glow: see glowMap; glowSize: only textures this size, e.g. the stadium's lamps),
// mirror ('z': a box open on its +z side, as Melee's backdrops are toward the camera: a copy mirrored front to back fills it;
// each half is clipped at the box's middle, so the two meet with no overlap), fix (c => ...: a change to each copied mesh),
// to (the parent, if not the map's group)
function part(M, src, s) {
  const ms = pick(src, s.n, s.not); if (!ms.length) { console.info(M.id + ': no meshes for', s.n); return; }
  const inner = new THREE.Group(), outer = new THREE.Group();
  ms.forEach((m, i) => {
    const c = m.clone(), mats = [].concat(m.material).map(x => {
      let y = s.bg || s.layers ? x.clone() : x; brighten(y); if (s.bg) y.fog = false;
      if (s.unlit) y = new THREE.MeshBasicMaterial({ map: y.map, color: y.color, vertexColors: y.vertexColors, transparent: y.transparent, opacity: y.opacity, alphaTest: y.alphaTest, side: y.side, depthWrite: y.depthWrite, fog: false });
      if (s.glow && y.map && y.emissive && (!s.glowSize || s.glowSize === y.map.image.width + 'x' + y.map.image.height)) { y.emissiveMap = glowMap(y.map, s.glow); y.emissive.set(0xffffff); y.emissiveIntensity = 1; }
      if (s.layers) { y.polygonOffset = true; y.polygonOffsetFactor = -i; y.polygonOffsetUnits = -4 * i; }
      return y;
    });
    c.material = mats.length === 1 ? mats[0] : mats; c.castShadow = !s.bg; c.receiveShadow = !s.bg; if (s.fix) s.fix(c); inner.add(c);
  });
  if (s.fill) fillGap(inner);
  const bx = new THREE.Box3().setFromObject(s.ref ? (() => { const r = new THREE.Group(); for (const m of pick(src, s.ref)) r.add(m.clone()); return r; })() : inner), ctr = bx.getCenter(new THREE.Vector3());
  if (!s.origin) inner.position.set(-ctr.x, s.keepY ? 0 : s.bottom ? -bx.min.y : -bx.max.y, -ctr.z);
  outer.add(inner); outer.scale.setScalar(s.k); outer.rotation.y = s.ry || 0; outer.position.set(...s.at); (s.to || M.group).add(outer);
  if (s.mirror === 'z') {
    const twin = outer.clone(true); twin.scale.z *= -1; M.group.add(twin);
    outer.updateMatrixWorld(true); const zc = new THREE.Vector3().setFromMatrixPosition(outer.matrixWorld).z;
    const clip = (g, n) => g.traverse(o => {
      if (!o.isMesh) return;
      const l = [].concat(o.material).map(m => { const c = m.clone(); c.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, n), -n * zc)]; c.side = THREE.DoubleSide; return c; });
      o.material = l.length === 1 ? l[0] : l;
    });
    clip(outer, -1); clip(twin, 1);   // the original keeps z < zc, the mirrored copy z > zc
  }
}
// Lights in a texture (stadium lamps, lit windows): its texels brighter than thr, the rest black, as an emissive map
const glowMaps = new Map();
function glowMap(t, thr) {
  const key = t.uuid + thr; if (glowMaps.has(key)) return glowMaps.get(key);
  const im = t.image, c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) if ((0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]) / 255 < thr) p[i] = p[i + 1] = p[i + 2] = 0;
  g.putImageData(d, 0, 0);
  const e = t.clone(); e.image = c; e.needsUpdate = true; glowMaps.set(key, e); return e;
}
// A ring (a regular polygon round a centre) missing one side: copy the side next to the gap one side round, about the
// ring's own centre, so its edges meet the panels either side
function fillGap(G) {
  const box = new THREE.Box3().setFromObject(G), cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  const ang = (x, z) => Math.atan2(x - cx, z - cz), all = [];
  for (const c of G.children) { const p = c.geometry.attributes.position; for (let i = 0; i < p.count; i++) all.push(ang(p.getX(i), p.getZ(i))); }
  all.sort((a, b) => a - b);
  let a0 = all[all.length - 1], w = all[0] + 2 * Math.PI - a0;   // the widest gap between neighbouring vertices (wrapping round)
  for (let i = 1; i < all.length; i++) if (all[i] - all[i - 1] > w) { w = all[i] - all[i - 1]; a0 = all[i - 1]; }
  const inSide = a => { let d = a - (a0 - w); d -= Math.floor(d / (2 * Math.PI)) * 2 * Math.PI; return d <= w + 1e-3; };
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), w), v = new THREE.Vector3();
  for (const c of [...G.children]) {
    const g = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry, p = g.attributes.position, keep = [];
    for (let t = 0; t < p.count / 3; t++) if (inSide(ang((p.getX(t * 3) + p.getX(t * 3 + 1) + p.getX(t * 3 + 2)) / 3, (p.getZ(t * 3) + p.getZ(t * 3 + 1) + p.getZ(t * 3 + 2)) / 3))) keep.push(t);   // by the triangle's centre
    if (!keep.length) continue;
    const out = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) {
      const n = a.itemSize, arr = new Float32Array(keep.length * 3 * n);
      keep.forEach((t, j) => { for (let k = 0; k < 3; k++) for (let e = 0; e < n; e++) arr[(j * 3 + k) * n + e] = a.getComponent ? a.getComponent(t * 3 + k, e) : a.array[(t * 3 + k) * n + e]; });
      out.setAttribute(name, new THREE.BufferAttribute(arr, n));
    }
    const P = out.attributes.position, N = out.attributes.normal, mid = a0 + w / 2;
    for (let i = 0; i < P.count; i++) {
      v.set(P.getX(i) - cx, P.getY(i), P.getZ(i) - cz).applyQuaternion(q);
      let d = Math.atan2(v.x, v.z) - mid; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;   // stretched 3% about the gap's middle: no seam at its edges
      const r = Math.hypot(v.x, v.z), a = mid + d * 1.03; P.setXYZ(i, Math.sin(a) * r + cx, v.y, Math.cos(a) * r + cz);
      if (N) { v.fromBufferAttribute(N, i).applyQuaternion(q); N.setXYZ(i, v.x, v.y, v.z); }
    }
    const m = new THREE.Mesh(out, c.material); m.renderOrder = c.renderOrder; G.add(m);
  }
}
function loadParts(M, file, parts) {
  loadGlb('models/arena/' + file, g => { for (const s of parts) part(M, g.scene, s); }, () => console.info(file + ' not loaded'));
}

function frame(M, t) {
  for (const p of M.packs) { p.m.visible = p.t <= 0; p.m.rotation.y = t * (p.ammo ? 0.9 : 1.8); p.m.position.y = p.y - M.o.y + packY(p, t); }
  for (const p of M.pads) p.beam.material.opacity = 0.14 + 0.08 * Math.sin(t * 5);
  if (M.bgFrame) M.bgFrame(t);   // the animated background (melee-bg.js)
  if (M.whispy) whispyFrame(M.whispy);
  if (M.skyFrame) M.skyFrame(t);
  if (M.randall) randallFrame(M.randall, t);
}
// A map: o (world offset); def { stage (file name stem), killY, look, padColor, build(M) (the blockout), parts (from the stage model),
//   bg (its animated background: k, copies or at, make(bg) -> the frame step; melee-bg.js),
//   music ({ main, alt, chance }: the stage's VS row of grGroundParam's stage params; see pickMusic in map.js) }
function meleeMap(id, name, o, def) {
  const M = { id, name, o: new THREE.Vector3(...o), group: new THREE.Group(), spawns: [], pads: [], packs: [], hills: [], bases: [], teamSpawns: [[], []],
    killY: def.killY, half: 60, look: def.look, padColor: def.padColor || 0x3fd8ff, music: def.music, built: false };
  M.frame = t => frame(M, t);
  M.build = () => {
    if (M.built) return M;
    M.built = true; M.group.visible = false; M.group.position.copy(M.o); scene.add(M.group);
    def.build(M); buildCollision(); snapAmmo(M);
    for (const f of [def.stage, ...(def.moreTex || [])]) loadTextures(M, 'melee-' + f + '-materials.glb');
    if (def.parts) {   // (a part with its own file: another stage's model)
      const by = new Map(); for (const s of def.parts) { const f = s.file || 'melee-' + def.stage + '.glb'; if (!by.has(f)) by.set(f, []); by.get(f).push(s); }
      for (const [f, l] of by) loadParts(M, f, l);
    }
    if (def.bg) loadBg(M, 'melee-' + def.stage + '-bg.glb', def.bg, bg => def.bg.make(bg, M));
    return M;
  };
  return M;
}

// ---------- Battlefield (2-8): a floating ruin deck, 64 x 44 m ----------
export const BATTLEFIELD = meleeMap('battlefield', 'Battlefield', [1400, 0, 0], {
  stage: 'battlefield', killY: -30,
  music: { main: 'sp_zako', alt: 'hyaku', chance: 12 },
  look: { bg: 0x241d4a, fog: 0x2c2556, near: 140, far: 700, camFar: 2600, sun: 0xffd2b0, sunI: 0.85, hemiSky: 0xb49cff, hemiGround: 0x40285a, hemiI: 0.75, fill: 0x7a5cff, fillI: 0.4 },
  // Melee's backgrounds round the map (two copies, back to back), swapping as on the stage (melee-bg.js)
  bg: { k: 1.5, copies: [[0, 0, 0, 0], [0, 0, 0, Math.PI]], make: bg => battlefieldBg(bg) },
  build(M) {
    // Textured as Melee's stage is (GrNBa g6_j12 and the platforms g6_j13-15: their UVs and wrap modes, measured from
    // the rip), at 0.15 m per Melee unit:
    //   GrdBattleYuka, the top: one copy of its gradient stretched front to back across each top (clamped), under an
    //     untextured 75% dark grey layer (here a dark tint plus that layer's grey as emissive)
    //   GrdBattleGround, the rim: mirrored, both u and v running along the edge (0.2 and 0.8 a unit): gold and black dashes
    //   GrdBattleWall0 / Wall1 / Wall2 / Bit, the bands: mirrored, at Melee's density along the face and down from its top
    //   GrdBattleWall4 / Wall5, the grimy stone: one copy per piece (clamped); large faces mirror them every 4.5 m, so
    //     they join without seams; Wall7, Core0, Core1: one copy (clamped)
    const F = 1 / 0.15;
    const along = (p, face) => face === 'x' ? p.z : p.x;
    const mat = (c, name, wrap, uvf, basic) => { const m = basic ? glow(c, name) : lam(c, name, 1); m.userData.wrap = wrap; m.userData.uvf = uvf; return m; };
    const strip = (name, du, dv, c = 0xffffff) => mat(c, name, 'mirror', (p, f, b) => [along(p, f) * du * F, (b.max.y - p.y) * dv * F]);
    const big = (c, name, size = 4.5) => mat(c, name, 'mirror', (p, f, b) => f === 'y' ? [p.x / size, p.z / size] : [along(p, f) / size, (b.max.y - p.y) / size]);
    const once = (c, name) => mat(c, name, 'clamp', (p, f, b) => {
      const u = f === 'x' ? (p.z - b.min.z) / (b.max.z - b.min.z) : (p.x - b.min.x) / (b.max.x - b.min.x);
      return [u, f === 'y' ? (p.z - b.min.z) / (b.max.z - b.min.z) : (b.max.y - p.y) / (b.max.y - b.min.y)];
    });
    const round = (c, name, wrap, reps = 1, basic) => mat(c, name, wrap, (p, f, b) => f === 'y' ? [0.5 + p.x / (b.max.x - b.min.x), 0.5 + p.z / (b.max.z - b.min.z)]
      : [(Math.atan2(p.x, p.z) / Math.PI * 0.5 + 0.5) * reps, (b.max.y - p.y) / (b.max.y - b.min.y)], basic);
    const top = mat(0x57525e, 'GrdBattleYuka', 'clamp', (p, f, b) => [0.5, (p.z - b.min.z) / (b.max.z - b.min.z)]); top.emissive.set(0x1e1a24);
    const T = {
      top, rim: mat(0xffffff, 'GrdBattleGround', 'mirror', (p, f) => { const a = along(p, f); return [a * 0.2 * F, a * 0.8 * F]; }),
      w0: strip('GrdBattleWall0', 0.106, 0.334, 0xb4acc8), w1: strip('GrdBattleWall1', 0.11, 0.45, 0xb4acc8), w2: strip('GrdBattleWall2', 0.14, 0.4, 0xb4acc8),
      bit: strip('GrdBattleBit', 0.55, 1.09), stone: big(0x8a84a0, 'GrdBattleWall5'), stone4: big(0x8a84a0, 'GrdBattleWall4'),
      w7: once(0xffffff, 'GrdBattleWall7'), core0: round(0xffffff, 'GrdBattleCore0', 'mirror', 4), core: round(0xffffff, 'GrdBattleCore1', 'clamp', 1, true),
      orange: glow(0xff8c00),
    };
    const slab = [once(0x7a7490, 'GrdBattleWall4'), once(0x7a7490, 'GrdBattleWall5')];
    // the deck (top 0): the rim, the circuit band (Wall0), grimy stone; orange strips round it
    box(M, 0, -0.4, 0, 64, 0.4, 44, [T.rim, T.top]);
    box(M, 0, -1.6, 0, 64, 1.2, 44, T.w0);
    box(M, 0, -3, 0, 64, 1.4, 44, T.stone);
    for (const s of [-1, 1]) { box(M, 0, -1.74, s * 22.03, 64.06, 0.1, 0.06, T.orange, false); box(M, s * 32.03, -1.74, 0, 0.06, 0.1, 44.06, T.orange, false); }
    // the deck's top: rim-dashed lines down the walkway's sides, and grimy stone slabs on the flanks (each one copy of
    // Wall4 or Wall5, as Melee's stone pieces are)
    for (const s of [-1, 1]) {
      box(M, 0, 0, s * 7.2, 64, 0.03, 0.3, T.rim, false);
      for (let i = 0; i < 14; i++) for (let r = 0; r < 4; r++) box(M, -28.6 + i * 4.4, 0, s * (9.6 + r * 3.1), 4.2, 0.02, 2.9, slab[(i + r) % 2], false);
    }
    // the ruin hanging under it: a Wall1 band, stone, orange strips, a Bit band, and the crystal core
    box(M, 0, -4.2, 0, 46, 1.2, 30, T.w1, false);
    box(M, 0, -9, 0, 44, 4.8, 28, T.stone4, false);
    for (const s of [-1, 1]) { box(M, 0, -6.6, s * 14.03, 44.06, 0.12, 0.06, T.orange, false); box(M, s * 22.03, -6.6, 0, 0.06, 0.12, 28.06, T.orange, false); }
    box(M, 0, -9.6, 0, 26, 0.6, 16, T.bit, false);
    box(M, 0, -15, 0, 22, 5.4, 14, T.stone, false);
    cyl(M, 0, -15.8, 0, 5, 0.8, 16, T.core0, false);
    cyl(M, 0, -19, 0, 4, 3.2, 16, T.core, false, 1.2);
    // the dais (top 1.5): the Wall0 band under the rim, ramps north and south; Melee's three platforms over it
    box(M, 0, 0, 0, 18, 1.1, 8, [T.w0, T.top]); box(M, 0, 1.1, 0, 18, 0.4, 8, [T.rim, T.top]);
    for (const s of [-1, 1]) ramp(M, 0, s * 9, 0, s * 4, 0, 1.5, 6, T.stone);
    for (const [x, y] of [[-7.5, 4.6], [7.5, 4.6], [0, 7.7]]) {   // (Melee's platform: the Yuka top, the rim, a Wall1 band, Bit studs under it)
      soft(M, x, y, 0, 7, 3.5, [T.rim, T.top], 0.3);
      box(M, x, y - 0.75, 0, 6.8, 0.45, 3.3, T.w1, false); box(M, x, y - 1.05, 0, 6.4, 0.3, 2.9, T.bit, false);
    }
    for (const s of [-1, 1]) {
      // a bunker at each end: walls round a room with a door toward the middle; its roof (y 4) up a ramp alongside
      const x = s * 25;
      box(M, x + s * 4.5, 0, 0, 1, 4, 12, T.w0); box(M, x, 0, 5.5, 10, 4, 1, T.w0); box(M, x, 0, -5.5, 10, 4, 1, T.w0);
      box(M, x - s * 4.5, 0, 3.75, 1, 4, 4.5, T.w0); box(M, x - s * 4.5, 0, -3.75, 1, 4, 4.5, T.w0);
      box(M, x, 4, 0, 10, 0.5, 12, [T.rim, T.stone4]);
      ramp(M, x, -19, x, -6, 0, 4.5, 4, T.stone);
      // flank cover: a long low wall (Wall2) and two stone pillars (Wall7 caps) each side, a low wall by each bunker door
      box(M, 0, 0, s * 14, 14, 1.4, 1, T.w2);
      for (const px of [-13, 13]) { box(M, px, 0, s * 17, 2.2, 3.6, 2.2, T.stone); box(M, px, 3.6, s * 17, 2.3, 0.4, 2.3, [T.w7, T.top]); }
      box(M, s * 14, 0, 0, 1, 1.4, 6, T.w2);
      pad(M, s * 18, 0, s * 9, [0, 7.7, 0], 2);
      pack(M, x, 4.5, 0); flag(M, x, 0, 0); hill(M, x, 4.5, 0); ammo(M, s * 14, 0, -s * 8);
      for (const [px, pz] of [[s * 25, 0], [s * 28, s * 15], [s * 20, -s * 15], [s * 28, -s * 17]]) spawn(M, px, 0, pz);
    }
    pack(M, 0, 7.7, 0); hill(M, 0, 1.5, 0);
  },
});

// ---------- Final Destination (2-4): an octagon 44 m across, open in the middle ----------
export const FINAL_DESTINATION = meleeMap('fd', 'Final Destination', [1400, 0, -700], {
  stage: 'final-destination', killY: -30, padColor: 0xff5fd8,
  music: { main: 'sp_end', alt: 'hyaku2', chance: 12 },
  look: { bg: 0x07040f, fog: 0x0b0718, near: 160, far: 900, camFar: 8000, sun: 0xf0e8ff, sunI: 1.0, hemiSky: 0xc8b8ff, hemiGround: 0x201830, hemiI: 0.8 },
  // Melee's background phases round the map (two copies, back to back) (melee-bg.js)
  bg: { k: 0.3, copies: [[0, 0, 0, 0], [0, 0, 0, Math.PI]], make: bg => finalDestinationBg(bg, 0x07040f) },
  build(M) {
    // Melee's stage top: dark grey noise (GrdLastTile2, tinted in-engine, at a fine scale) in sections, with the
    // chevron "lightning" inlays (GrdLastYuka1) and dashed bands (GrdLastYuka0), all edged in bright pink
    const T = { floor: lam(0x3c3c46, 'GrdLastTile2', 1.4), floor2: lam(0x2a2a33, 'GrdLastTile2', 1.4), side: lam(0x3a52c8, 'GrdLastRipple1', 4), wall: lam(0x4a4a5a, 'GrdLastWall1', 2),
      chev: lam(0x9a90e8, 'GrdLastYuka1', 1.6), dash: lam(0x8a8aa0, 'GrdLastYuka0', 1.2),
      edge: glow(0xff3fd2, 'GrdLastLine2', 1.5), pink: glow(0xff3fd2), under: lam(0x2a3a9a, 'GrdLastRipple3', 6) };
    cyl(M, 0, -2, 0, 23.8, 2, 8, [T.side, T.floor]);                 // the stage (octagon, 22 m to a flat side)
    cyl(M, 0, -0.45, 0, 23.95, 0.35, 8, T.edge, false);             // its pink rim, a band round the edge
    cyl(M, 0, -0.16, 0, 24.0, 0.08, 8, T.edge, false);              // ...and a second, thinner pink line just under the top (a disc: only its rim shows)
    cyl(M, 0, -14, 0, 21, 12, 8, T.under, false, 6);                 // the underside
    // floor sections: a darker octagon band round the outside, inside a pink ring
    cyl(M, 0, -0.04, 0, 23.75, 0.05, 8, T.floor2, false); cyl(M, 0, -0.03, 0, 19.2, 0.05, 8, T.floor, false);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = 17.75, L = 2 * r * Math.tan(Math.PI / 8) + 0.12;
      box(M, Math.sin(a) * r, 0, Math.cos(a) * r, L, 0.03, 0.14, T.pink, false, a); }
    // the lightning: two chevron bands crossing the middle at a slant, each edged in pink
    for (const [z, ry] of [[1.6, 0.22], [-1.6, 0.22]]) {
      const c = Math.cos(ry), s = Math.sin(ry), L = 26, w = 1.6;
      box(M, s * z, 0, c * z, L, 0.025, w, T.chev, false, ry);
      for (const e of [-1, 1]) box(M, s * (z + e * (w / 2 + 0.06)), 0, c * (z + e * (w / 2 + 0.06)), L, 0.035, 0.1, T.pink, false, ry);
    }
    // dashed bands front and back, pink-edged
    for (const z of [-12, 12]) {
      box(M, 0, 0, z, 16, 0.025, 1.4, T.dash, false);
      for (const e of [-1, 1]) box(M, 0, 0, z + e * 0.76, 16, 0.035, 0.1, T.pink, false);
    }
    for (const s of [-1, 1]) {   // a ledge each side (top 2.5), ramps up from the middle
      box(M, s * 17, 0, 0, 7, 2.5, 10, [T.wall, T.floor]); trim(M, s * 13.45, 2.5, 0, 0.1, 10, T.edge);
      ramp(M, s * 9, 6.5, s * 13.5, 6.5, 0, 2.5, 3, T.floor); ramp(M, s * 9, -6.5, s * 13.5, -6.5, 0, 2.5, 3, T.floor);
      spawn(M, s * 17, 2.5, 0); spawn(M, 0, 0, s * 17); pack(M, s * 17, 2.5, 0); ammo(M, s * 6, 0, -s * 12);
    }
    hill(M, 0, 0, 0);
  },
});

// ---------- Yoshi's Story (2): a papercraft board 34 x 28 m ----------
const YS_D = 14, YS_HILL = YS_D + 3.2;   // the board's half depth; the hills' centres (10.4 m deep at k 0.15: 2 m of each on the board)
const YS_SEA = ['g3_j12', 'g3_j13', 'g3_j14', 'g3_j15', 'g3_j17', 'g3_j19', 'g3_j20'];
const dropFront = c => { c.geometry.computeBoundingBox(); if (c.geometry.boundingBox.min.z > 30) { c.geometry = new THREE.BufferGeometry(); c.visible = false; } };   // (g3_j3's strip in front of Melee's stage)
// a hedge of Melee's bushes (the lower row of GrdStoryFabGrsA, 2:1): an upright strip from (x0, z0) to (x1, z1), h tall, its foot at y
function hedge(M, x0, z0, x1, z1, y, h, mat) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = L / (h * 2), g = new THREE.PlaneGeometry(L, h), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * n, uv.getY(i) > 0.5 ? 0.5 : 1);   // (flipY off: v 0.5 is the row's top)
  const m = new THREE.Mesh(g, mat); m.position.set((x0 + x1) / 2, y + h / 2, (z0 + z1) / 2); m.rotation.y = -Math.atan2(z1 - z0, x1 - x0); M.group.add(m); return m;
}
export const YOSHIS_STORY = meleeMap('yoshi', "Yoshi's Story", [1400, 0, 700], {
  stage: 'yoshis-story', killY: -30, padColor: 0xff8fb0,
  music: { main: 'ystory' },
  look: { bg: 0x7fb8dc, fog: 0x9cc8e4, near: 150, far: 700, camFar: 1600, sun: 0xfff0c0, sunI: 0.9, hemiSky: 0xbfe4ff, hemiGround: 0x7aa050, hemiI: 0.72, fill: 0xffa0c8, fillI: 0.25 },
  // the box round it (Melee leaves its camera side open: mirrored to close it), the sea behind with Melee's two far
  // islands of trees in it (g3_j16 / j18), and Melee's back hill with its paper trees, the hand sign and the watering-can
  // elephant (g3_j3 / j6 / j7, its foreground strip dropped) on the board's back edge, and a copy on its front edge, each on a
  // shelf of the board under it
  parts: [{ n: ['g1'], k: 0.15, at: [0, 40, 0], bg: true, unlit: true, mirror: 'z' },
    { n: [...YS_SEA, 'g3_j16', 'g3_j18'], ref: YS_SEA, k: 0.15, at: [0, -4, -30], bg: true, unlit: true },
    { n: ['g3_j3', 'g3_j6', 'g3_j7'], k: 0.15, at: [0, -0.6, -YS_HILL], bottom: true, fix: dropFront },
    { n: ['g3_j3', 'g3_j6', 'g3_j7'], k: 0.15, at: [0, -0.6, YS_HILL], bottom: true, ry: Math.PI, fix: dropFront }],
  build(M) {
    // As Melee's stage (GrSt g3_j4): a felt top (GrdStoryPE green, GrdStoryPK lime in the middle, GrdStoryPB dark green
    // to front and back), the wavy cardboard rim (GrdStoryPC) over cardboard sides (PA), the quilted body hanging under
    // it (PGrdA) on a cardboard foot, Melee's grass bushes (FabGrsA) round its edge, and the red zig-zag platforms
    // (GrdStoryStandA). Randall (randall.js) loops round it.
    const red = lam(0xffffff, 'GrdStoryStandA', 1); red.userData.rep = [0.02, 0.02]; red.userData.off = [0, 0.1];   // (the platform's top: the texture's red)
    const T = { felt: lam(0xffffff, 'GrdStoryPE', 3), lime: lam(0xffffff, 'GrdStoryPK', 3), dkfelt: lam(0xffffff, 'GrdStoryPB', 3),
      card: lam(0xffffff, 'GrdStoryPA', 2.5), quilt: lam(0xffffff, 'GrdStoryPGrdA', 4), foot: lam(0xffffff, 'GrdStoryTPA', 2),
      paper: lam(0xffffff, 'GrdStoryPTreeA', 3), crate: lam(0xffffff, 'GrdStoryPL', 2), grass: leafy('GrdStoryFabGrsA') };
    const D = YS_D, W = 2 * D;
    box(M, 0, -1.2, 0, 34, 1.2, W, [band('GrdStoryPC', 1.2, 0, 2), T.felt]);    // the board: felt top, wavy rim
    box(M, 0, -4, 0, 34, 2.8, W, T.card);                                        // its cardboard sides
    box(M, 0, -14, 0, 33.6, 10, W - 0.4, T.quilt, false);                        // the quilted body
    box(M, 0, -14.6, 0, 34.2, 0.6, W + 0.2, band('GrdStoryPC', 0.6, -14, 2), false);
    box(M, 0, -20, 0, 28, 5.4, W - 5, T.card, false); box(M, 0, -20.6, 0, 22, 0.6, W - 10, T.foot, false);
    box(M, 0, 0, 0, 24, 0.02, W - 8, T.lime, false);                             // the felt's lime middle and dark green ends
    for (const s of [-1, 1]) box(M, 0, 0, s * (D - 1.4), 34, 0.025, 2.8, T.dkfelt, false);
    for (const s of [-1, 1]) {   // a felt lip, Melee's bushes along the outside of it (not where a hill's shelf joins)
      box(M, 0, 0, s * (D - 0.5), 34, 0.5, 1, T.felt); box(M, s * 16.5, 0, 0, 1, 0.5, W - 2, T.felt);
      for (const e of [-1, 1]) hedge(M, e * 17, s * (D + 0.03), e * 11.6, s * (D + 0.03), -0.9, 1.6, T.grass);
      hedge(M, s * 17.03, -D, s * 17.03, D, -0.9, 1.6, T.grass);
      // the hill's shelf: the board carried out under it (its top just under the hill's ground), with the board's rim and
      // sides; shallow, so Randall passes under it
      box(M, 0, -2.2, s * (YS_HILL + 0.2), 23, 1.6, 2 * (YS_HILL - D) + 6.4, [band('GrdStoryPC', 1.6, -0.6, 2), T.felt]);
    }
    // the hill in the middle (top 1.5), slopes to east and west
    box(M, 0, 0, 0, 6, 1.5, 10, [band('GrdStoryPC', 1.5, 1.5, 2), T.lime]);
    for (const s of [-1, 1]) ramp(M, s * 9, 0, s * 3, 0, 0, 1.5, 10, T.felt);
    for (const [x, y] of [[-8.5, 4.4], [8.5, 4.4], [0, 6.6]]) soft(M, x, y, 0, 6, 3, [band('GrdStoryStandA', 0.7, y, 4), red], 0.7);
    for (const s of [-1, 1]) {   // crates and a paper wall for cover
      box(M, s * 11, 0, s * 6, 2, 2, 2, T.crate); box(M, s * 13, 0, -s * 5, 2, 2, 2, T.crate); box(M, s * 13, 2, -s * 5, 1.4, 1.4, 1.4, T.crate);
      box(M, s * 5, 0, -s * 7.5, 3, 1.2, 1, T.paper);
      spawn(M, s * 14, 0, 0);
    }
    pack(M, 0, 6.6, 0); hill(M, 0, 1.5, 0); for (const s of [-1, 1]) ammo(M, s * 8.5, 4.4, 0);   // (the side platforms)
    randall(M, 20.5, D + 3.5);   // (round the board; along the long sides he dips under the hills' shelves)
  },
});

// ---------- Dreamland 64 (8-16, teams): floating islands ----------
// Dressed in Dreamland's own textures (GrdOldpupupu*, StgKirbywgrassfloor1) and plants, with Green Greens' 3D Whispy
// Woods on the middle (whispy.js). Round it an original Kirby-style sky (kirbySky: a blue dome with soft clouds and
// star-shaped islands far off), a bed of clouds under the map, and King Dedede and Meta Knight (the mod's PlDe / PlMk,
// models/arena/melee-dedede.glb / melee-metaknight.glb, tools/melee-rip/mrip_deco.py) flying round far off in their
// multi-jump. All of that is render-time decoration (no collision, no rollback).
// a cross of two quads (bushes, flowers, trees): w x h metres, its foot at (x, y, z). The UVs are turned over: glTF
// textures load with flipY off, so PlaneGeometry's would draw them upside down
const plantGeo = new Map();
function plant(M, x, y, z, mat, w, h, ry = 0) {
  const key = w + 'x' + h;
  if (!plantGeo.has(key)) { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); plantGeo.set(key, g); }
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry;
  for (const r of [0, Math.PI / 2]) { const q = new THREE.Mesh(plantGeo.get(key), mat); q.position.y = h / 2; q.rotation.y = r; g.add(q); }
  M.group.add(g); return g;
}
const leafy = tex => { const m = new THREE.MeshBasicMaterial({ color: 0xffffff, alphaTest: 0.5, side: THREE.DoubleSide }); m.userData.tex = tex; return m; };   // (unlit, as the stages draw them)
// a material whose texture keeps its own repeat (rep [u, v]), not the mesh's world tiling
const lamRep = (color, tex, rep) => { const m = lam(color, tex); m.userData.rep = rep; return m; };
// a seeded random 0-1 (Park-Miller), the same every build
const rng = seed => { let x = Math.floor(seed * 2147483646) + 1; return () => (x = x * 16807 % 2147483647) / 2147483647; };
// soft cloud puffs, drawn on a canvas (the bed under the map)
function puffTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const r = rng(0.83);
  for (let i = 0; i < 26; i++) {
    const x = 50 + r() * 156, y = 70 + r() * 116, rr = 26 + r() * 40;
    const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.6, 'rgba(250,246,255,0.8)'); gr.addColorStop(1, 'rgba(240,236,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
  }
  return new THREE.CanvasTexture(c);
}
function cloudBed(M, y) {
  const tex = puffTex(), r = rng(0.37);
  // layers of puffs under the map (the sky's lower half is cloud too, so their edge meets it)
  const mats = [0xffffff, 0xe4ecff, 0xfff2fb, 0xd6e2fa].map(c => new THREE.MeshBasicMaterial({ map: tex, color: c, transparent: true, depthWrite: false, fog: false }));
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2, d = Math.pow(r(), 0.6) * 420, s = 50 + r() * 80;
    const q = new THREE.Mesh(new THREE.PlaneGeometry(s, s), mats[i % 4]);
    q.rotation.x = -Math.PI / 2; q.rotation.z = r() * 6.28; q.position.set(Math.sin(a) * d, y - 25 + r() * 22, Math.cos(a) * d); q.renderOrder = -1; M.group.add(q);
  }
}
// An original Kirby-style sky: a dome round the camera (a shader: deep blue overhead, pale at the horizon, soft fbm
// clouds; below the horizon a sea of cloud), the same every way, unlit and unfogged, behind everything. Far off in it,
// star-shaped floating islands (grassy tops, golden sides) bob slowly. Returns the frame step.
const SKY_VS = `varying vec3 vDir; void main() { vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.99999; }`;
const SKY_FS = `
varying vec3 vDir; uniform float uT;
float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n3(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir); float y = d.y;
  vec3 top = vec3(0.14, 0.52, 1.0), mid = vec3(0.36, 0.70, 1.0), hor = vec3(0.80, 0.92, 1.0);
  vec3 col = mix(hor, mix(mid, top, smoothstep(0.25, 0.9, y)), smoothstep(0.0, 0.3, y));
  // soft clouds: heavier toward the horizon, a few high ones
  vec3 q = d * 3.2 + vec3(uT * 0.004, 0.0, uT * 0.002);
  float c = fbm(q * vec3(1.0, 2.2, 1.0));
  float band = mix(0.62, 0.5, exp(-abs(y) * 6.0));
  float a = smoothstep(band, band + 0.16, c) * smoothstep(-0.02, 0.06, y + 0.04);
  vec3 cc = mix(vec3(0.90, 0.88, 1.0), vec3(1.0), smoothstep(band, band + 0.3, fbm(q * vec3(1.0, 2.2, 1.0) + vec3(0.0, 0.05, 0.0))));
  col = mix(col, cc, a * 0.95);
  // below the horizon: a sea of cloud (white, faintly lilac in its hollows)
  float lo = smoothstep(0.02, -0.08, y), s = fbm(d * 6.0 + vec3(uT * 0.003, 0.0, 0.0));
  col = mix(col, mix(vec3(0.86, 0.88, 1.0), vec3(1.0, 1.0, 1.0), smoothstep(0.35, 0.7, s)), lo);
  gl_FragColor = vec4(col, 1.0);
}`;
// Dreamland's own trees and fence (melee-dreamland.glb GObj 5, the grove behind the stage), taken off their patch of
// ground: the tree is its three trunks (j4 j5 j7), the crown (j13, its underside j3), the stars in it (j14-19) and the
// plants at its feet (j8-11); the fence is j1's first mesh (its second is the ground's underside). Both are half-hulls
// built to be seen from Melee's camera, +z: turned so that side faces the middle of the map. ~216 x 127 units.
const DL_TREE = ['g5_j3', 'g5_j4', 'g5_j5', 'g5_j7', 'g5_j8', 'g5_j9', 'g5_j10', 'g5_j11', 'g5_j13', 'g5_j14', 'g5_j15', 'g5_j16', 'g5_j17', 'g5_j18', 'g5_j19'];
const flatOnly = c => { c.geometry.computeBoundingBox(); const z = c.geometry.boundingBox.getSize(new THREE.Vector3()); if (Math.min(z.x, z.y, z.z) > 1) { c.geometry = new THREE.BufferGeometry(); c.visible = false; } };   // (the fence is flat; the underside isn't, and is dropped: out of the box `bottom` sits on)
const dlTree = (x, y, z, k, ry, extra = {}) => ({ n: DL_TREE, k, at: [x, y, z], bottom: true, ry, ...extra });
const dlFence = (x, y, z, k, ry) => ({ n: ['g5_j1'], k, at: [x, y, z], bottom: true, ry, fix: flatOnly });
// a star-shaped floating island (points r0, notches r1): a slab h thick, its top at y 0, and a point of earth under it.
// Groups: 0 the grass top, 1 the sides, 2 the underside
function starGeo(r0, r1, h, spin) {
  const pts = []; for (let i = 0; i < 10; i++) { const a = spin + i / 10 * Math.PI * 2, r = i % 2 ? r1 : r0; pts.push([Math.sin(a) * r, Math.cos(a) * r]); }
  const P = [], G = [[], [], []], tri = (g, ...v) => { for (const p of v) P.push(...p); G[g].push(P.length / 3 - 3); };
  const low = [0, -h * 3.2, 0];
  for (let i = 0; i < 10; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % 10];
    tri(0, [0, 0, 0], [x0, 0, z0], [x1, 0, z1]);
    tri(1, [x0, 0, z0], [x0, -h, z0], [x1, -h, z1]); tri(1, [x0, 0, z0], [x1, -h, z1], [x1, 0, z1]);
    tri(2, [x0 * 0.9, -h, z0 * 0.9], low, [x1 * 0.9, -h, z1 * 0.9]);
    tri(2, [x0, -h, z0], [x0 * 0.9, -h, z0 * 0.9], [x1 * 0.9, -h, z1 * 0.9]); tri(2, [x0, -h, z0], [x1 * 0.9, -h, z1 * 0.9], [x1, -h, z1]);
  }
  // reorder by group (three.js draws a group as one range)
  const g = new THREE.BufferGeometry(), out = []; let at = 0;
  G.forEach((l, gi) => { for (const t of l) out.push(...P.slice(t * 3, t * 3 + 9)); g.addGroup(at, l.length * 3, gi); at += l.length * 3; });
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.computeVertexNormals();
  return g;
}
// distance haze for the sky's islands (the scene's fog would hide them whole): the material tinted toward the sky's
// horizon blue by f (0-1), and as much of that blue added as light, so their shadowed sides fade too
const HAZE = new THREE.Color(0x9cc8ff);
function haze(m, f) { m.color.lerp(HAZE, f * 0.6); if (m.emissive) m.emissive.copy(HAZE).multiplyScalar(f * 0.75); return m; }
function kirbySky(M) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), new THREE.ShaderMaterial({
    vertexShader: SKY_VS, fragmentShader: SKY_FS, uniforms: { uT: { value: 0 } }, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false }));
  sky.renderOrder = -10; sky.frustumCulled = false; M.group.add(sky);
  // in the platforms' Dreamland textures: grass on top, the grass-and-earth band round the sides (fitted to their
  // height: the islands' tile is their thickness), earth under. Lit, not fogged (they are far past the fog)
  const nofog = m => { m.fog = false; return m; };
  const mats = [nofog(lam(0xbcd8b4, 'StgKirbywgrassfloor1')), nofog(lamRep(0xffffff, 'GrdOldpupupuWwall3', [1, -1])), nofog(lam(0xffffff, 'GrdOldpupupuWwall2n'))], isl = [], trees = [];
  const r = rng(0.29);
  // 24 islands round the map, spread evenly: one per slice of the circle (a little jitter) and their distances from a
  // golden-ratio sequence, so near and far alternate round it. 350 m (still well past the arena) to 2150 m out; up to
  // 250 m below the map, and never far above it (those that would be, x0.25). Most 15-90 m across the points; every
  // fourth one huge (90-230 m, further out). All hazed toward the sky's blue with distance (haze), even the nearest.
  // Some have a lake (Dreamland's pond: a blue surface under its Wpond2 ripples) running off a point and falling into
  // the clouds below (water(): cheap, unlit, the ripples' textures scrolled).
  const N = 24, W = water(M); let lakes = 0;
  for (let i = 0; i < N; i++) {
    const huge = i % 4 === 1, a = (i + 0.2 + r() * 0.6) / N * Math.PI * 2, u = (0.37 + i * 0.618034) % 1;
    const d = huge ? 1000 + u * 1150 : 350 + u * 1500, k = huge ? 90 + r() * 140 : 15 + r() * 75;
    const h = k * 0.3, hz = Math.min(0.85, 0.25 + (d - 350) / 2200), spin = r() * 6.28;
    const m = new THREE.Mesh(starGeo(k, k * 0.5, h, spin), mats.map(x => haze(x.clone(), hz)));
    worldUV(m, h);   // (mapped in its own space, before it is placed. Tile = its thickness: the side band fits it once)
    let y = -250 + r() * 600; if (y > 0) y *= 0.25;
    m.position.set(Math.sin(a) * d, y, Math.cos(a) * d);
    // its local +z points away from the map; tipped toward it when above the map (the top shows), less when below
    m.rotation.set(0, Math.atan2(m.position.x, m.position.z), 0); m.rotateX((y > 0 ? -0.25 : -0.08) - r() * 0.15);
    M.group.add(m);
    const lake = lakes < 6 && y > -170 && r() < 0.45; if (lake) lakes++;
    const o = { m, hz, y, ph: r() * 6.28, sp: 0.35 + r() * 0.3, amp: 3 + d * 0.012, rx: m.rotation.x, rz: m.rotation.z, sw: 0.012 + r() * 0.012 };   // (bob: a few metres near, ~25 far, so it reads at any distance; a slight sway)
    if (lake) o.fall = W.lake(m, k, spin, hz);
    // Dreamland's trees on some, facing the middle (behind the lake, if it has one)
    if (r() < (huge ? 0.9 : 0.5)) for (let j = (huge ? 2 : 1) + (r() * (huge ? 3 : 2) | 0); j > 0; j--)
      trees.push(dlTree((r() - 0.5) * k * 0.7, 0, lake ? k * (0.15 + r() * 0.3) : (r() - 0.5) * k * 0.5, k / 300 * (0.7 + r() * 0.5), Math.PI, { to: m, bg: true }));
    isl.push(o);
  }
  loadGlb('models/arena/melee-dreamland.glb', g => {
    for (const s of trees) part(M, g.scene, s);
    for (const o of isl) o.m.traverse(c => { if (c !== o.m && c.isMesh && !c.userData.water) [].concat(c.material).forEach(x => haze(x, o.hz)); });   // (their trees' materials are their own: bg parts clone them)
  }, () => {});
  const _c = new THREE.Vector3();
  return t => {
    sky.position.copy(camera.getWorldPosition(_c)).sub(M.o); sky.material.uniforms.uT.value = t;
    for (const o of isl) {
      const b = Math.sin(t * o.sp + o.ph) * o.amp; o.m.position.y = o.y + b; if (o.fall) o.fall.position.y = o.fall.userData.y + b;
      if (!o.fall) { o.m.rotation.x = o.rx + Math.sin(t * o.sp * 0.7 + o.ph * 2) * o.sw; o.m.rotation.z = o.rz + Math.cos(t * o.sp * 0.6 + o.ph) * o.sw; }   // (the lake islands only bob: their falls stay joined)
    }
    W.frame(t);
  };
}
// The sky islands' water: a lake on an island's top with a river out to the star point facing the map, and a waterfall
// from that point down past the clouds, out of sight (a vertical strip, paling a little as it falls).
// Two layers each: a plain blue surface, and Dreamland's pond ripples (GrdOldpupupuWpond2, alpha-tested) over it, their
// texture scrolled: slowly on the lakes, fast down the falls. Unlit; four shared materials (the surface's hazed per
// island); the frame step moves two texture offsets.
function water(M) {
  const BLUE = new THREE.Color(0x4f9cf0), CLOUD = new THREE.Color(0xf2f4ff), TILE = 8;
  const ripple = (rep, col) => { const m = new THREE.MeshBasicMaterial({ color: col, alphaTest: 0.5, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); m.userData.tex = 'GrdOldpupupuWpond2'; m.userData.rep = rep; return m; };
  const lakeRip = ripple([1, 1], 0xd8f4ff), fallRip = ripple([1, 1], 0xffffff); fallRip.vertexColors = true; fallRip.side = THREE.DoubleSide;
  const two = (g, base, rip) => { const G = new THREE.Group(), a = new THREE.Mesh(g, base), b = new THREE.Mesh(g, rip); a.userData.water = b.userData.water = true; G.add(a, b); return G; };
  const scaleUV = (g, su, sv) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; };
  return {
    lake(m, k, spin, hz) {
      const surf = new THREE.MeshBasicMaterial({ color: BLUE.clone().lerp(HAZE, hz * 0.6), fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      // the star point most toward the map (local -z), and the lake between it and the middle
      let best = 0, bd = 9; for (let i = 0; i < 5; i++) { const ang = spin + i / 5 * Math.PI * 2, dd = Math.abs(Math.atan2(Math.sin(ang - Math.PI), Math.cos(ang - Math.PI))); if (dd < bd) { bd = dd; best = ang; } }
      const dx = Math.sin(best), dz = Math.cos(best), lr = k * 0.26, lc = k * 0.3, y = 0.05;
      const disc = two(scaleUV(new THREE.CircleGeometry(lr, 20), lr * 2 / TILE, lr * 2 / TILE), surf, lakeRip);
      disc.rotation.x = -Math.PI / 2; disc.position.set(dx * lc, y, dz * lc); m.add(disc);
      const len = k - lc, w = k * 0.07;   // the river: from the lake's middle out over the point
      const riv = two(scaleUV(new THREE.PlaneGeometry(w, len), w / TILE, len / TILE), surf, lakeRip);
      riv.rotation.y = best; riv.children.forEach(c => c.rotation.x = -Math.PI / 2);
      riv.position.set(dx * (lc + len / 2), y, dz * (lc + len / 2)); m.add(riv);
      // the fall: from the point (world space, kept upright), down well under the horizon, facing the map
      const top = new THREE.Vector3(dx * k * 1.005, y, dz * k * 1.005).applyQuaternion(m.quaternion).add(m.position);   // (in the map's space)
      const dist = Math.hypot(top.x, top.z), bottom = -0.8 * dist - 400, H = top.y - bottom;   // (on down past the clouds, out of sight)
      const g = scaleUV(new THREE.PlaneGeometry(w, H, 1, 4), w / TILE, H / TILE), P = g.attributes.position, C = new Float32Array(P.count * 3), c = new THREE.Color();
      for (let i = 0; i < P.count; i++) { const f = Math.min(0.55, Math.max(0, (0.2 - (P.getY(i) / H)) * 0.8)); c.copy(surf.color).lerp(CLOUD, f); C.set([c.r, c.g, c.b], i * 3); }   // (its colour, paling a little lower down, into the haze of the cloud sea)
      g.setAttribute('color', new THREE.BufferAttribute(C, 3));
      const fsurf = surf.clone(); fsurf.color.set(0xffffff); fsurf.vertexColors = true; fsurf.side = THREE.DoubleSide;
      const fall = two(g, fsurf, fallRip); fall.position.set(top.x, top.y - H / 2, top.z); fall.rotation.y = Math.atan2(top.x, top.z);
      fall.userData.y = fall.position.y;
      M.group.add(fall); return fall;
    },
    frame(t) {
      if (lakeRip.map) lakeRip.map.offset.set(t * 0.02, t * 0.013);
      if (fallRip.map) fallRip.map.offset.y = t * 1.2;   // (its UVs run TILE metres a repeat)
    },
  };
}
// King Dedede and Meta Knight, far off: each loops its multi-jump ('flap') round the map, bobbing up and down
function floaters(M) {
  const F = [];
  for (const [file, R, h, k, sp, a0] of [['melee-dedede.glb', 380, 70, 0.7, 0.035, 0.5], ['melee-metaknight.glb', 330, 95, 0.8, -0.05, 3.4]]) {
    loadGlb('models/arena/' + file, g => {
      const o = g.scene; o.scale.setScalar(k);
      o.traverse(c => { if (c.isMesh) { c.frustumCulled = false; for (const m of [].concat(c.material)) brighten(m); } });
      const mixer = new THREE.AnimationMixer(o), clip = g.animations.find(a => a.name === 'flap') || g.animations[0];
      if (clip) mixer.clipAction(clip).play();
      M.group.add(o); F.push({ o, mixer, R, h, sp, a0, ph: a0 * 2 });
    }, () => console.info(file + ' not loaded'));
  }
  let last = 0;
  return t => {
    const dt = Math.min(0.1, Math.max(0, t - last)); last = t;
    for (const f of F) {
      const a = f.a0 + t * f.sp;
      f.o.position.set(Math.sin(a) * f.R, f.h + Math.sin(t * 0.9 + f.ph) * 6, Math.cos(a) * f.R);
      f.o.rotation.y = a + (f.sp > 0 ? Math.PI / 2 : -Math.PI / 2);   // facing the way it flies
      f.mixer.update(dt);
    }
  };
}
export const DREAMLAND = meleeMap('dreamland', 'Dreamland 64', [-1100, 0, -1300], {
  stage: 'dreamland', killY: -30, padColor: 0xffe25f, moreTex: ['green-greens'],   // (Green Greens' grass tufts and bushes)
  music: { main: 'old_kb' },
  // Dreamland's trees and fences (GObj 5's, off their ground; dlTree / dlFence), their seen side toward the middle
  // (ry PI: facing -z, 0: +z, -PI/2: -x, PI/2: +x). A tree at the back of each team base, and on each flank island;
  // fences along the outer edges of the lane and flank islands, and behind the bases' scaffolds
  parts: [-1, 1].flatMap(s => [
    dlTree(0, 0, s * 86, 0.11, s > 0 ? Math.PI : 0), dlTree(s * 48, 0, -4, 0.045, s > 0 ? -Math.PI / 2 : Math.PI / 2),
    dlFence(-12, 0, s * 41, 0.09, s > 0 ? Math.PI : 0), dlFence(12, 0, s * 41, 0.09, s > 0 ? Math.PI : 0),
    dlFence(s * 52, 0, 0, 0.09, s > 0 ? -Math.PI / 2 : Math.PI / 2),
    dlFence(-13, 0, s * 83, 0.07, s > 0 ? Math.PI : 0), dlFence(13, 0, s * 83, 0.07, s > 0 ? Math.PI : 0)]),   // (every fence well inside its island's edge)
  look: { bg: 0x4aa8ff, fog: 0xbfe0ff, near: 220, far: 1100, camFar: 3200, sun: 0xffe8b8, sunI: 0.95, hemiSky: 0xa8d4ff, hemiGround: 0x6fa050, hemiI: 0.72, fill: 0x8cc0ff, fillI: 0.3 },
  build(M) {
    const T = { grass: lam(0xbcd8b4, 'StgKirbywgrassfloor1', 3), top: lam(0xbcd8b4, 'StgKirbywgrassfloor1', 3),
      side: lamRep(0xffffff, 'GrdOldpupupuWwall3', [2.5, -2.5]),   // (a 1.2 m band at the island's tile of 3 m: grass at the top, earth below)
      ring: lamRep(0xffffff, 'GrdOldpupupuWwall3', [2.5, -2]),   // (the same band fitted to Whispy's 1.5 m ring: once from its top to its foot)
      ledge: lam(0xffffff, 'GrdOldpupupuWwall2n', 3),   // (the ring under the ledge, round the underside's top: rocky earth)
      under: lam(0xffffff, 'GrdOldpupupuWwall2n', 4), wood: lam(0xffffff, 'GrdOldpupupuWwood3', 2), wall: lam(0xffffff, 'GrdOldpupupuWwall2', 3),
      scaf: lam(0xffffff, 'GrdOldpupupuScaffold4', 1.5), fence: lam(0xffffff, 'GrdOldpupupuWwood2', 1.5) };
    const L = { flowers: leafy('GrdOldpupupuBuilding5'), bush: leafy('GrdOldpupupuWgrass4'), grassA: leafy('GrdGreensGrassA'), grassB: leafy('GrdGreensGrassB'),
      bushA: leafy('GrdGreensWGrassA'), bushB: leafy('GrdGreensWGrassB') };
    L.bush.userData.rep = [2, 1]; L.bush.userData.mirror = true;   // (the flower bush is half a bush: Melee mirrors it across its trunk edge)
    const r = rng(0.61);
    // grass tufts and flowers over an island (r), clear of its middle (r0); bushes round its edge and a few inside
    const dress = (x, z, rad, r0 = 0, bushes = 4) => {
      const at = d => { const a = r() * 6.28; return [x + Math.sin(a) * d, z + Math.cos(a) * d]; };
      for (let i = 0; i < Math.round(rad * 1.6); i++) {
        const [px, pz] = at(r0 + (rad - 1 - r0) * Math.sqrt(r())), k = r();
        const [mt, w, h] = k < 0.4 ? [L.grassA, 1.1, 0.9] : k < 0.75 ? [L.grassB, 1.6, 0.6] : [L.flowers, 1.6, 0.8];
        plant(M, px, 0, pz, mt, w, h, r() * 3);
      }
      for (let i = 0; i < bushes * 2; i++) {
        const [px, pz] = at(i < bushes * 1.5 ? rad - 1.4 - r() * 0.8 : r0 + (rad - 2 - r0) * Math.sqrt(r()));
        plant(M, px, 0, pz, [L.bushA, L.bushB, L.bush][i % 3], 2.2, 1.8, r() * 3);
      }
    };
    // the middle (r 22): a raised ring (top 1.5) with Whispy Woods on it, scaffold platforms either side of him
    island(M, 0, 0, 22, T);
    cyl(M, 0, 0, 0, 6, 1.5, 12, [T.ring, T.top]);
    whispy(M, -45 * 0.12, 1.5, 0, 0.12);   // (Melee has him 45 units behind the stage's middle: brought back over the ring)
    const trunk = cyl(M, 0, 1.5, 0, 2.4, 6, 12, T.wood); trunk.visible = false;   // his trunk's collision
    soft(M, -9, 4.4, 0, 6, 3, T.scaf); soft(M, 9, 4.4, 0, 6, 3, T.scaf);
    dress(0, 0, 22, 7, 6);
    for (const s of [-1, 1]) {
      box(M, s * 13, 0, 8, 1, 1.4, 5, T.fence); box(M, s * 13, 0, -8, 1, 1.4, 5, T.fence);   // cover on the middle
      // the lanes: two small islands each side, with a little cover
      island(M, -12, s * 35, 8, T); island(M, 12, s * 35, 8, T);
      box(M, -12, 0, s * 35, 3, 1.6, 1, T.fence); box(M, 12, 0, s * 35, 3, 1.6, 1, T.fence);
      dress(-12, s * 35, 8, 1.5, 2); dress(12, s * 35, 8, 1.5, 2);
      ammo(M, -12, 0, s * 38); ammo(M, 12, 0, s * 38);   // (behind the lane islands' fences)
      // a flank island east and west (a stump on it), jump pads to and from it
      island(M, s * 45, 0, 9, T); cyl(M, s * 45, 0, 0, 2, 2.5, 8, [T.wood, T.top]);
      dress(s * 45, 0, 9, 3, 3);
      pad(M, s * 17, 0, 0, [s * 42, 0, 0], 4); pad(M, s * 42, 0, 5, [s * 12, 0, 4], 4);
      ammo(M, s * 48, 0, -s * 5);   // (on the flank island, beside the stump)
      // the team base (r 22, centre at z 70): a fort round the flag, its roof (y 4) up two ramps
      const z = s * 70;
      island(M, 0, z, 22, T);
      box(M, -6, 0, z, 1, 4, 10, T.wall); box(M, 6, 0, z, 1, 4, 10, T.wall); box(M, 0, 0, z + s * 5, 13, 4, 1, T.wall);
      box(M, -4.5, 0, z - s * 5, 4, 4, 1, T.wall); box(M, 4.5, 0, z - s * 5, 4, 4, 1, T.wall);
      box(M, 0, 4, z, 13, 0.5, 11, [T.wood, T.top]);
      ramp(M, -13, z + s * 2, -6.5, z + s * 2, 0, 4.5, 3, T.wood); ramp(M, 13, z + s * 2, 6.5, z + s * 2, 0, 4.5, 3, T.wood);
      soft(M, -12, 3.4, z - s * 10, 6, 3, T.scaf); soft(M, 12, 3.4, z - s * 10, 6, 3, T.scaf);
      box(M, -9, 0, z - s * 13, 1, 1.4, 4, T.fence); box(M, 9, 0, z - s * 13, 1, 1.4, 4, T.fence);
      dress(0, z, 22, 15, 5);
      pack(M, -12, 3.4, z - s * 10); pack(M, 12, 3.4, z - s * 10); pack(M, s * 45, 2.5, 0);
      flag(M, 0, 0, z); hill(M, s * 45, 2.5, 0); ammo(M, 0, 4.5, z);   // (on the fort's roof)
      for (let i = 0; i < 8; i++) spawn(M, -17.5 + i * 5, 0, z + s * (i % 2 ? 12 : 9), s < 0 ? 0 : 1);
    }
    pack(M, 9, 4.4, 0); hill(M, -9, 4.4, 0); ammo(M, -9, 4.4, 0);   // (the middle's: on the scaffolds beside Whispy)
    cloudBed(M, -60);
    const sky = kirbySky(M), fl = floaters(M);
    M.skyFrame = t => { sky(t); fl(t); };
  },
});

// ---------- Pokémon Stadium (8-16, teams): floating platforms 112 x 64 m inside the stadium ----------
export const POKEMON_STADIUM = meleeMap('stadium', 'Pokémon Stadium', [600, 0, 1700], {
  stage: 'pokemon-stadium', killY: -25, padColor: 0xff6a4a,
  music: { main: 'pstadium', alt: 'pokesta', chance: 12 },
  look: { bg: 0x000000, fog: 0x000000, near: 900, far: 4000, camFar: 7000, sun: 0xe0ecff, sunI: 0.8, hemiSky: 0x6f88d8, hemiGround: 0x2a3550, hemiI: 0.65, fill: 0xff7a50, fillI: 0.35,
    bloom: { strength: 0.55, radius: 0.35, threshold: 0.85 } },
  // the stadium (its bowl of stands, the big screen on it) round the platforms, as in Melee; far out, the skyline ring
  // (its open camera side patched) with the city between, scaled up so the mountains show over the stadium
  parts: [
    { n: ['g2_j1'], ref: ['g2_j1'], keepY: true, k: 0.75, at: [0, 0, 0], layers: true, glow: 0.85, glowSize: '64x64' },
    { n: ['g1_j1', 'g1_j3'], ref: ['g2_j1'], keepY: true, k: 0.75, at: [0, 0, 0], layers: true },
    { n: ['g1_j11'], ref: ['g1_j11'], keepY: true, k: 2.25, at: [0, 100, 0], bg: true, unlit: true, layers: true, fill: true },
    { n: ['g1_j10'], ref: ['g1_j11'], keepY: true, k: 2.25, at: [0, 100, 0], bg: true, glow: 0.7 },
  ],
  build(M) {
    const T = { field: lam(0xc8dcc8, 'GrdPSNormalBaseA', 6), steel: lam(0xd8dce4, 'GrdPStadiumSteelB', 4), wall: lam(0xe8eaf0, 'GrdPStadiumWallC', 4),
      wallD: lam(0xdfe2ea, 'GrdPStadiumWallD', 3), floor: lam(0xc8ccd4, 'GrdPStadiumFloorB', 3),
      ball: lam(0xffffff, 'GrdPSNormalBaseB', 12), dark: lam(0x9098a8, 'GrdPStadiumSteelJ', 3), pit: lam(0x707880, 'GrdPStadiumFloorB', 6), ground: lam(0x404848, 'GrdPStadiumOVBase', 40) };
    // the stadium's floor, under the platforms (below the kill height), and the ground out to the skyline
    cyl(M, 0, -78, 0, 350, 1, 32, T.pit, false); cyl(M, 0, -140, 0, 2600, 1, 48, T.ground, false);
    // the stage, on its own in the middle (top 2), its two platforms over it, the Poké Ball on top, its drum below
    box(M, 0, 0, 0, 26, 2, 14, [T.wallD, T.field]); // the Poké Ball: a disc with the texture's own UVs (it holds the whole ball; world-space tiling cut it in four)
    const ball = new THREE.Mesh(new THREE.CircleGeometry(6, 48), T.ball); ball.rotation.x = -Math.PI / 2; ball.position.set(0, 2.03, 0); ball.receiveShadow = true; M.group.add(ball);
    cyl(M, 0, -10, 0, 9, 10, 16, T.dark, false, 4);
    soft(M, -6.5, 5.4, 0, 8, 3, T.steel); soft(M, 6.5, 5.4, 0, 8, 3, T.steel);
    for (const s of [-1, 1]) {
      // the team's platform (x 19 to 56), its underside, a low bridge past the stage each side
      box(M, s * 37.5, -1.5, 0, 37, 1.5, 64, [T.steel, T.field]); box(M, s * 37.5, -7.5, 0, 30, 6, 52, T.dark, false);
      box(M, 0, -1, s * 20, 38, 1, 4, [T.steel, T.floor]);
      pad(M, s * 22, 0, -5, [s * 9, 2, -3], 2); pad(M, s * 22, 0, 5, [s * 9, 2, 3], 2);   // up onto the stage
      // a fort (x +-44): walls round the flag, its roof (y 4) up a ramp, doors to the middle
      const x = s * 44;
      box(M, x + s * 5, 0, 0, 1, 4, 16, T.wall); box(M, x, 0, 8, 11, 4, 1, T.wall); box(M, x, 0, -8, 11, 4, 1, T.wall);
      box(M, x - s * 5, 0, 5, 1, 4, 6, T.wall); box(M, x - s * 5, 0, -5, 1, 4, 6, T.wall);
      box(M, x, 4, 0, 11, 0.5, 17, [T.steel, T.floor]);
      ramp(M, x - s * 2, 19, x - s * 2, 8.5, 0, 4.5, 4, T.floor);
      // the high bridges along the long sides (y 4), ramps up on the team platforms
      box(M, 0, 3.5, s * 29.5, 60, 0.5, 5, [T.dark, T.floor]);
      ramp(M, -40, s * 29.5, -30, s * 29.5, 0, 4, 5, T.floor); ramp(M, 40, s * 29.5, 30, s * 29.5, 0, 4, 5, T.floor);
      // cover
      box(M, -24, 0, s * 12, 3, 3, 3, T.steel); box(M, 24, 0, -s * 12, 3, 3, 3, T.steel);
      box(M, -30, 0, -s * 18, 6, 1.4, 1, T.wallD); box(M, 30, 0, s * 18, 6, 1.4, 1, T.wallD);
      box(M, s * 30, 0, 0, 1, 1.4, 8, T.wallD);
      pack(M, 0, 4, s * 29.5); pack(M, x, 4.5, 0);
      flag(M, x, 0, 0); hill(M, 0, 4, s * 29.5); ammo(M, s * 30, 0, s * 10); ammo(M, s * 30, 0, -s * 10);   // (either side of the low wall)
      ammo(M, -s * 10, 0, s * 20); ammo(M, s * 52, 0, -s * 24);   // (the low bridge; the platform's back corner)
      for (const sx of [40, 47]) for (const sz of [-15, -11.5, 11.5, 15]) spawn(M, s * sx, 0, sz, s < 0 ? 0 : 1);   // beside the fort
    }
    pack(M, 0, 2, 0); hill(M, 0, 2, 0);
  },
});

export const MELEE_MAPS = { battlefield: BATTLEFIELD, fd: FINAL_DESTINATION, yoshi: YOSHIS_STORY, dreamland: DREAMLAND, stadium: POKEMON_STADIUM };
